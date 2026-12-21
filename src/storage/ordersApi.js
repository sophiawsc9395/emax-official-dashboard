/**
 * Orders data layer — Supabase-backed, ERP-style (v2).
 *
 * Replaces the old "one giant JSON blob in app_storage" model with:
 *   - `orders`         one row per order (header/current-state, no history, no files)
 *   - `order_history`  one row per tracking event (append-only, fetched lazily per order)
 *   - Storage bucket `order-files` for every uploaded file (no more base64 in JSON)
 *
 * The rest of the app (OrderTab.jsx and everything under it) still works with
 * plain JS order objects shaped like `{...fields, history:[...]}` — this module
 * is the only place that knows about the underlying tables, so the 1200+ lines
 * of existing UI/business logic did not need to be rewritten.
 */

import { supabase } from "./index.js";

const ORDERS_TABLE = "orders";
const HISTORY_TABLE = "order_history";
const BUCKET = "order-files";

/* ── Row <-> order object mapping ─────────────────────────────────────── */

const CORE_COLUMNS = [
  "id","step","branch","orderType","stockStatus","cancelled","cancelledReason",
  "customerName","phoneModel","agreementNumber","invoiceNo","merchant",
  "shortPaymentPending","pendingBranchAction","lastHistoryDate","lastHistoryTime",
  "stepDates","lastVerification","pickUpBranch",
];

function rowToOrder(row) {
  const o = {
    ...(row.data || {}),
    id: row.id,
    step: row.step,
    branch: row.branch,
    orderType: row.order_type,
    stockStatus: row.stock_status,
    cancelled: row.cancelled,
    cancelledReason: row.cancelled_reason || undefined,
    customerName: row.customer_name,
    phoneModel: row.phone_model,
    agreementNumber: row.agreement_number || undefined,
    invoiceNo: row.invoice_no || undefined,
    merchant: row.merchant || undefined,
    shortPaymentPending: row.short_payment_pending,
    pendingBranchAction: row.pending_branch_action,
    lastHistoryDate: row.last_history_date || undefined,
    lastHistoryTime: row.last_history_time || undefined,
    stepDates: row.step_dates || {},
    lastVerification: row.last_verification || undefined,
    pickUpBranch: row.pick_up_branch || undefined,
  };
  // First Monthly Installment knock-off used to be tracked under
  // upfront1KnockOff2Date (a confusingly-named field shared with a
  // different concept) before being split out into its own
  // firstInstallmentKnockOffDate field. Orders knocked off under the old
  // name still only have the old field set — backfilling it here, at the
  // single point every order passes through on read, means every place
  // downstream that checks firstInstallmentKnockOffDate just sees the
  // right value automatically, without needing this same fallback
  // repeated at every individual read site.
  if (!o.firstInstallmentKnockOffDate && o.upfront1KnockOff2Date) {
    o.firstInstallmentKnockOffDate = o.upfront1KnockOff2Date;
  }
  return o;
}

function orderToRow(order) {
  const rest = {};
  for (const k of Object.keys(order)) {
    if (k === "history" || CORE_COLUMNS.includes(k)) continue;
    rest[k] = order[k];
  }
  return {
    id: String(order.id),
    step: order.step || 1,
    branch: order.branch || null,
    order_type: order.orderType || "ccm",
    stock_status: order.stockStatus || null,
    cancelled: !!order.cancelled,
    cancelled_reason: order.cancelledReason || null,
    customer_name: order.customerName || null,
    phone_model: order.phoneModel || null,
    agreement_number: order.agreementNumber || null,
    invoice_no: order.invoiceNo || null,
    merchant: order.merchant || null,
    short_payment_pending: !!order.shortPaymentPending,
    pending_branch_action: !!order.pendingBranchAction,
    last_history_date: order.lastHistoryDate || null,
    last_history_time: order.lastHistoryTime || null,
    step_dates: order.stepDates || {},
    last_verification: order.lastVerification || null,
    pick_up_branch: order.pickUpBranch || null,
    data: rest,
  };
}

// Mirrors isShortPaymentPending / isPendingBranchAction in OrderTab.jsx —
// keep in sync if that logic ever changes.
function applyHistoryEntry(order, entry) {
  const patch = {};
  if (entry.date) patch.lastHistoryDate = entry.date;
  if (entry.time) patch.lastHistoryTime = entry.time;
  // Entries logged at order.step without actually advancing the order
  // there (an informational note attached to whatever step the order is
  // already sitting at, purely so it displays in the right section of the
  // timeline) must NOT update stepDates for that step — stepDates is what
  // "Reached Step On" / "Days Waiting" is computed from, and overwriting it
  // on every incidental note would make an order look like it just freshly
  // reached a step every time something unrelated happens while it's
  // sitting there. skipStepDate marks exactly that case.
  if (!entry.skipStepDate) {
    patch.stepDates = { ...(order.stepDates || {}), [String(entry.step)]: { date: entry.date, time: entry.time } };
  }
  if (entry.step === 9) patch.lastVerification = { ...entry };
  if (entry.shortPayment || entry.collectionChecked !== undefined) {
    patch.shortPaymentPending = !!entry.shortPayment;
  }
  if (entry.issueItems || entry.checklistItems) {
    patch.pendingBranchAction = !!entry.issueItems; // truthy on the *key*, matches original (empty array still "pending")
  }
  return patch;
}

/* ── Reads ─────────────────────────────────────────────────────────────── */

// List order headers — no history, no files. This is the ONLY query the
// Order page's list/board view needs, regardless of how much history piles up.
// Pass `branch` to scope the query itself (not just the client-side filter)
// for branch viewers, so they never download other branches' headers. A
// branch sees an order if it's THEIR order (branch column, visible from the
// moment it's created) OR if their branch was picked as the customer's
// pickup location — but only once the order has actually reached
// "Dispatched to Branch" (step 4+); before that there's nothing for the
// pickup branch to do yet, so it stays out of their list.
// In-memory cache of the last full list per scope, so reopening the Order page
// paints instantly and refreshes quietly in the background.
const ordersCache = new Map();
export const getCachedOrders = (branch = null) => ordersCache.get(branch || "__all") || null;

// activeOnly: just orders that are not Completed (step < 14) — a much smaller
// download, used for the first paint. The full list follows in the background.
export async function listOrders(branch = null, { activeOnly = false } = {}) {
  let q = supabase.from(ORDERS_TABLE).select("*").order("id", { ascending: false });
  if (activeOnly) q = q.lt("step", 14);
  if (branch) q = q.or(`branch.eq.${branch},and(pick_up_branch.eq.${branch},step.gte.4)`);
  const { data, error } = await q;
  if (error) { console.error("listOrders error:", error); return []; }
  const list = (data || []).map(rowToOrder);
  if (!activeOnly) ordersCache.set(branch || "__all", list);
  return list;
}

// Expected Profit table only ever shows orders that are still pending billing
// (steps 1-5, not cancelled). Filtering in the database means it no longer
// downloads every completed order that ever existed just to throw it away.
export async function listPendingBillingOrders() {
  const { data, error } = await supabase
    .from(ORDERS_TABLE)
    .select("*")
    .gte("step", 1)
    .lte("step", 5)
    .eq("cancelled", false)
    .order("id", { ascending: false });
  if (error) { console.error("listPendingBillingOrders error:", error); return []; }
  return (data || []).map(rowToOrder);
}

// Sophia's "Invoice Actions": orders whose Billing Request is in but no invoice
// has been posted yet (step 6), plus orders where a branch reported a mistake
// on the posted invoice (small status flag kept in the order's data JSON).
export async function listInvoiceActionOrders() {
  const [a, b] = await Promise.all([
    supabase.from(ORDERS_TABLE).select("*").eq("step", 6).eq("cancelled", false),
    supabase.from(ORDERS_TABLE).select("*").eq("cancelled", false).filter("data->invoiceGen->>status", "eq", "reported"),
  ]);
  const rows = [...(a.data || []), ...(b.data || [])];
  const seen = new Set();
  const uniq = rows.filter(r => (seen.has(r.id) ? false : (seen.add(r.id), true)));
  // Self-heal: the Billing Request is written to the history first; if the order header save was lost, the header has no
  // billingData and the order never reaches "Invoices to post". Rebuild it from the history entry and save it back.
  const lost = uniq.filter(r => r.step === 6 && !r.data?.billingData);
  if (lost.length) {
    try {
      const { data: hs } = await supabase.from(HISTORY_TABLE).select("order_id,id,data").in("order_id", lost.map(r => r.id)).eq("step", 6).order("id", { ascending: true });
      for (const r of lost) {
        const h = [...(hs || [])].reverse().find(x => String(x.order_id) === String(r.id) && x.data?.billingData);
        if (!h) continue;
        r.data = { ...(r.data || {}), billingData: h.data.billingData };
        supabase.from(ORDERS_TABLE).update({ data: r.data }).eq("id", r.id).then(() => {}, () => {});
      }
    } catch (e) { console.error("listInvoiceActionOrders heal error:", e); }
  }
  return uniq.map(rowToOrder);
}

// Chailease orders sitting at step 9 = waiting for the "Chailease Portal Submission".
export async function listPortalPendingOrders() {
  const { data, error } = await supabase.from(ORDERS_TABLE).select("*").eq("step", 9).eq("cancelled", false);
  if (error) { console.error("listPortalPendingOrders error:", error); return []; }
  return (data || []).map(rowToOrder).filter(o => o.merchant === "Chailease" && o.orderType !== "cash");
}

// Purchase Order page only ever cares about orders that were originally
// marked Stock Request — filtering at the database level here (rather than
// fetching every order that ever existed and filtering client-side, which
// is what the page used to do) means this stops growing more expensive
// over time as the orders table accumulates months of unrelated Ready
// Stock/completed history that this page never displays anyway.
export async function listStockRequestOrders() {
  const { data, error } = await supabase.from(ORDERS_TABLE).select("*").eq("stock_status", "stock_request").order("id", { ascending: false });
  if (error) { console.error("listStockRequestOrders error:", error); return []; }
  return (data || []).map(rowToOrder);
}

// Fetch one order's full timeline — called only when opening Order Detail.
export async function getOrderHistory(orderId) {
  const { data, error } = await supabase
    .from(HISTORY_TABLE)
    .select("*")
    .eq("order_id", String(orderId))
    .order("id", { ascending: true });
  if (error) { console.error("getOrderHistory error:", error); return []; }
  return (data || []).map(r => ({ _rowId: r.id, step: r.step, date: r.date, time: r.time, ...(r.data || {}) }));
}

// Directly targets one history row by its real database id — reconcile()
// only ever appends new rows (it diffs by array length), so editing or
// removing an existing entry needs its own path rather than going through
// reconcile with a modified/shortened history array, which would silently
// do nothing to rows that already exist in the database.
export async function updateHistoryRow(rowId, patch) {
  const { data: row, error: fetchErr } = await supabase.from(HISTORY_TABLE).select("*").eq("id", rowId).single();
  if (fetchErr) { console.error("updateHistoryRow fetch error:", fetchErr); return { ok: false, error: fetchErr }; }
  const { step, date, time, ...restPatch } = patch;
  const newData = { ...(row.data || {}), ...restPatch };
  const update = { data: newData };
  if (step !== undefined) update.step = step;
  if (date !== undefined) update.date = date;
  if (time !== undefined) update.time = time;
  const { error } = await supabase.from(HISTORY_TABLE).update(update).eq("id", rowId);
  if (error) { console.error("updateHistoryRow error:", error); return { ok: false, error }; }
  return { ok: true };
}

export async function deleteHistoryRow(rowId) {
  const { error } = await supabase.from(HISTORY_TABLE).delete().eq("id", rowId);
  if (error) { console.error("deleteHistoryRow error:", error); return { ok: false, error }; }
  return { ok: true };
}

// Fetch history for MANY orders in one query — used by report generation,
// which needs a couple of history-derived fields (e.g. the Completed-report
// timestamp) across a whole filtered batch rather than one order.
export async function getHistoryForOrders(orderIds) {
  const ids = [...new Set((orderIds || []).map(String))];
  if (!ids.length) return {};
  const { data, error } = await supabase
    .from(HISTORY_TABLE)
    .select("*")
    .in("order_id", ids)
    .order("id", { ascending: true });
  if (error) { console.error("getHistoryForOrders error:", error); return {}; }
  const byId = {};
  for (const r of data || []) {
    (byId[r.order_id] ||= []).push({ step: r.step, date: r.date, time: r.time, ...(r.data || {}) });
  }
  return byId;
}

// Refresh a single order's header row — used after a write so the list/board
// state can be patched in place instead of re-listing every order.
export async function getOrder(id) {
  const { data, error } = await supabase.from(ORDERS_TABLE).select("*").eq("id", String(id)).maybeSingle();
  if (error) { console.error("getOrder error:", error); return null; }
  return data ? rowToOrder(data) : null;
}

/* ── File uploads (replaces base64-in-JSON) ──────────────────────────────
 * A "file ref" stored anywhere in an order/history object now looks like
 * {name, path} — never {name, data:"data:...base64"}. URLs are generated
 * on demand (signed, time-limited) rather than baked in, since these are
 * often sensitive documents (IC copies, payment slips, agreements).       */

function extForName(name) {
  const m = /\.([a-zA-Z0-9]+)$/.exec(name || "");
  return m ? m[1] : "bin";
}

// blob: a Blob/File. name: original filename (for display + extension).
export async function uploadOrderFile(orderId, blob, name) {
  // Keep the readable file name as the last path segment so a saved/downloaded
  // file is named after it (e.g. EM_IN-2612_00155.pdf), not a random id.
  const safe = String(name || "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(-80);
  const path = safe
    ? `${orderId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}/${safe}`
    : `${orderId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extForName(name)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: false,
    contentType: blob.type || undefined,
  });
  if (error) { console.error("uploadOrderFile error:", error); throw error; }
  return { name: name || path.split("/").pop(), path };
}

export async function signFileUrl(path, expiresIn = 60 * 60 * 24 * 30) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn);
  if (error) { console.error("signFileUrl error:", error); return null; }
  return data?.signedUrl || null;
}

function isFileRef(v) {
  return !!v && typeof v === "object" && typeof v.path === "string" && typeof v.name === "string" && !v.url;
}

// Pure (no network) walk that just replaces every {name,path} file ref with
// a placeholder carrying its path, so the caller can collect all paths up
// front and sign them in one batched request instead of one round-trip per
// file. Structure/shape is otherwise identical to the old signDeep.
function collectFileRefs(obj, paths) {
  if (Array.isArray(obj)) return obj.map(item => collectFileRefs(item, paths));
  if (obj && typeof obj === "object") {
    if (isFileRef(obj)) { paths.push(obj.path); return { ...obj, _signPath: obj.path }; }
    const out = {};
    for (const k of Object.keys(obj)) out[k] = collectFileRefs(obj[k], paths);
    return out;
  }
  return obj;
}

// Second pass: swap each placeholder's `_signPath` for the resolved `url`
// looked up from the batch-signed map. Still no network calls here.
function applySignedUrls(obj, urlByPath) {
  if (Array.isArray(obj)) return obj.map(item => applySignedUrls(item, urlByPath));
  if (obj && typeof obj === "object") {
    if ("_signPath" in obj) {
      const { _signPath, ...rest } = obj;
      return { ...rest, url: urlByPath.get(_signPath) || null };
    }
    const out = {};
    for (const k of Object.keys(obj)) out[k] = applySignedUrls(obj[k], urlByPath);
    return out;
  }
  return obj;
}

// Signs every {name,path} file ref nested anywhere in an order/history
// object (history[].files, billingData.*, depositSlip, etc.) in ONE batched
// Storage request, regardless of how many files there are — instead of the
// old approach of awaiting createSignedUrl one file at a time, which meant
// an order with N files cost N sequential network round-trips (this is what
// made opening orders at/after Customer Collection — the step with multiple
// collection-proof photos plus every prior step's files — slow to load).
export async function signOrderFiles(orderOrHistory, expiresIn = 60 * 60 * 24 * 30) {
  const paths = [];
  const withPlaceholders = collectFileRefs(orderOrHistory, paths);
  if (paths.length === 0) return withPlaceholders;

  const uniquePaths = [...new Set(paths)];
  const urlByPath = new Map();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(uniquePaths, expiresIn);
  if (error) {
    console.error("signOrderFiles batch error:", error);
  } else {
    (data || []).forEach((r, i) => { if (r?.signedUrl) urlByPath.set(uniquePaths[i], r.signedUrl); });
  }
  return applySignedUrls(withPlaceholders, urlByPath);
}

/* ── Writes ────────────────────────────────────────────────────────────── */

// Core reconciliation engine. Compares `newList` against `oldList` (both the
// same shape the app already uses: order objects with an embedded `history`
// array) and issues only the *targeted* writes needed — new history rows for
// whatever got appended, an upsert of the order's current-state row, and
// deletes for any order removed from the list. Never rewrites the whole table.
export async function reconcile(oldList, newList) {
  const oldById = new Map((oldList || []).map(o => [String(o.id), o]));
  const newIds = new Set((newList || []).map(o => String(o.id)));
  const toDelete = (oldList || []).filter(o => !newIds.has(String(o.id))).map(o => String(o.id));

  // Existing orders vs. brand-new ones are written in different orders below
  // (see the comment above the writes), so they're kept in separate arrays
  // here rather than one combined orderRows list.
  const newOrderRows = [];
  const existingOrderRows = [];
  const historyRows = [];

  for (const order of newList || []) {
    const old = oldById.get(String(order.id));
    const newHist = Array.isArray(order.history) ? order.history : [];
    const oldHistLen = old && Array.isArray(old.history) ? old.history.length : 0;
    const entriesToInsert = newHist.slice(oldHistLen);

    let denorm = {};
    for (const entry of entriesToInsert) {
      denorm = { ...denorm, ...applyHistoryEntry({ ...order, ...denorm }, entry) };
    }
    const row = orderToRow({ ...order, ...denorm });
    (old ? existingOrderRows : newOrderRows).push(row);

    for (const entry of entriesToInsert) {
      const { step, date, time, ...data } = entry;
      historyRows.push({ order_id: String(order.id), step: step ?? order.step, date: date || null, time: time || null, data });
    }
  }

  try {
    if (toDelete.length) {
      const { error } = await supabase.from(ORDERS_TABLE).delete().in("id", toDelete);
      if (error) throw error;
    }
    // Brand-new orders must be written first — order_history has a foreign
    // key on order_id, so a new order's history rows can't be inserted
    // until its header row exists.
    if (newOrderRows.length) {
      const { error } = await supabase.from(ORDERS_TABLE).upsert(newOrderRows, { onConflict: "id" });
      if (error) throw error;
    }
    // For orders that already exist, history is written BEFORE the header
    // update. These are two separate writes, not one transaction, and the
    // live-updates subscription reacts to the `orders` table changing by
    // immediately re-fetching that order's header + history. If the header
    // commits first, that re-fetch can land in the gap before the history
    // row has committed — seeing a header that's already moved (e.g. reset
    // back to Step 1 by "Supplier Cancelled Order") without yet seeing the
    // history row that explains why, and "self-heal" logic elsewhere then
    // pushes the header straight back to where it was. Committing history
    // first means anyone reacting to the header change always sees the
    // history that justifies it.
    if (historyRows.length) {
      const { error } = await supabase.from(HISTORY_TABLE).insert(historyRows);
      if (error) throw error;
    }
    if (existingOrderRows.length) {
      const { error } = await supabase.from(ORDERS_TABLE).upsert(existingOrderRows, { onConflict: "id" });
      if (error) throw error;
    }
    return { ok: true };
  } catch (error) {
    console.error("reconcile error:", error);
    return { ok: false, error };
  }
}

export async function deleteOrder(id) {
  const { error } = await supabase.from(ORDERS_TABLE).delete().eq("id", String(id));
  if (error) { console.error("deleteOrder error:", error); return { ok: false, error }; }
  return { ok: true };
}

// Best-effort removal of a single file from Storage — used by bulk-cleanup
// actions (e.g. Daily Sales Report's monthly bank-in slip cleanup). Errors
// are logged but never thrown, since a missing/already-gone file shouldn't
// block the caller from clearing its own reference to it.
export async function removeOrderFile(path) {
  if (!path) return;
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) console.error("removeOrderFile error:", error);
}

export async function deleteOrders(ids) {
  const list = (ids || []).map(String);
  if (!list.length) return { ok: true };
  const { error } = await supabase.from(ORDERS_TABLE).delete().in("id", list);
  if (error) { console.error("deleteOrders error:", error); return { ok: false, error }; }
  return { ok: true };
}

/**
 * One Phone Collection Proof per order, for the bulk "Collection Proofs ZIP".
 * Reads the Customer Collection (step 8) history rows, takes the first proof file of the latest such entry
 * per order, joins the order header (customer, merchant, branch, invoice no.) and signs every file in one batch.
 */
export async function listCollectionProofs({ from = "", to = "", merchant = "" } = {}) {
  const rows = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await supabase.from(HISTORY_TABLE).select("id,order_id,step,date,data").eq("step", 8).order("id", { ascending: true }).range(off, off + 999);
    if (error) { console.error("listCollectionProofs history error:", error); throw error; }
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const byOrder = new Map();
  for (const r of rows) {
    const cp = r.data?.files?.collectionProof;
    const f = (Array.isArray(cp) ? cp : cp ? [cp] : []).find(x => x && x.path);
    if (!f) continue;
    byOrder.set(String(r.order_id), { file: f, date: r.date || "" });
  }
  const ids = [...byOrder.keys()];
  const orders = new Map();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from(ORDERS_TABLE).select("*").in("id", ids.slice(i, i + 150));
    if (error) { console.error("listCollectionProofs orders error:", error); throw error; }
    (data || []).forEach(r => orders.set(String(r.id), rowToOrder(r)));
  }
  const out = [];
  for (const [id, { file, date }] of byOrder) {
    const o = orders.get(id); if (!o || o.cancelled) continue;
    if (from && date && date < from) continue;
    if (to && date && date > to) continue;
    const m = o.orderType === "cash" ? "Cash" : (o.merchant || "");
    if (merchant && m !== merchant) continue;
    out.push({ orderId: id, customer: o.billingData?.customerFullName || o.customerName || "", invoiceNo: o.invoiceNo || "", merchant: m, branch: o.branch || "", date, name: file.name || "proof", path: file.path });
  }
  const urls = new Map();
  const paths = [...new Set(out.map(x => x.path))];
  for (let i = 0; i < paths.length; i += 200) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 200), 3600);
    (data || []).forEach((r, k) => { if (r?.signedUrl) urls.set(paths[i + k], r.signedUrl); });
  }
  return out.map(x => ({ ...x, url: urls.get(x.path) || null })).filter(x => x.url).sort((a, b) => (a.date < b.date ? 1 : -1));
}
