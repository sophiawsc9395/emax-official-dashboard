/**
 * Invoice UI — Sophia's split view (invoice left / real Order page right),
 * branch "check before download", Invoice Settings (Product List Excel +
 * monthly numbering), Invoice Actions page, Sophia's To-Do, and the badges.
 */
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { supabase, loadData, saveData } from "./storage/index.js";
import { uploadOrderFile, listInvoiceActionOrders, listPortalPendingOrders, getOrder } from "./storage/ordersApi.js";
import { listCustomers, getPaymentsForCustomers } from "./storage/rtoApi.js";
import { genSchedule } from "./RTOTab.jsx";
import {
  SOPHIA_EMAIL, INVOICE_CHANGED_EVENT, SOPHIA_TODO_KEY,
  buildInvoice, withInvoiceNo, renderInvoicePdf, pdfFileFor, invoiceFileName, qrModules,
  loadProducts, saveProducts, lookupItem, itemDescFromOps, parseProductExcel,
  loadInvoiceSettings, saveInvoiceSettings, allocateInvoiceNumber, releaseInvoiceNumber,
  loadSophiaTodos, mutateSophiaTodos, autoCancelStalePending, invoiceNoFor, yyMMOf, invoiceTypeOf,
} from "./invoiceGen.js";

const C = { navy: "#0A1628", navyLight: "#162B52", blue: "#1B3F72", surface: "#F7F9FC", border: "#E4EAF2", text: "#0A1628", textMid: "#4A5568", textLight: "#8A96A8", red: "#DC2626", green: "#15803D", amber: "#B45309" };
const nowDate = () => new Date().toISOString().split("T")[0];
const nowTime = () => new Date().toTimeString().slice(0, 5);
const newId = () => "I" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const isSophiaEmail = e => (e || "").toLowerCase() === SOPHIA_EMAIL;

const btn = (bg, fg, extra = {}) => ({ background: bg, color: fg, border: "none", borderRadius: 8, padding: "9px 14px", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "Inter,sans-serif", ...extra });
const ghost = { ...btn("#fff", C.navy), border: `1px solid ${C.border}` };
const chip = (bg, fg) => ({ display: "inline-block", background: bg, color: fg, borderRadius: 20, padding: "2px 10px", fontSize: 10.5, fontWeight: 700 });

function useWide(px = 1100) {
  const [w, setW] = useState(() => window.innerWidth >= px);
  useEffect(() => { const f = () => setW(window.innerWidth >= px); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, [px]);
  return w;
}

/* ───────────── eligibility / snapshot helpers ───────────── */
/** Orders that show Sophia's invoice split view. */
export function isInvoiceOrder(o) {
  if (!o || o.cancelled) return false;
  // A posted invoice is recognised by its saved snapshot too, so the split view still shows if the header flag is ever missing.
  return !!o.invoiceGen || (o.step === 6 && !!o.billingData) || (!!o.billingData && !!latestSnapshot(o));
}
export function latestSnapshot(order) {
  const h = (order?.history || []).filter(x => x.invoiceSnapshot);
  return h.length ? h[h.length - 1].invoiceSnapshot : null;
}
/** Only the newest generated-invoice file is offered; older versions are superseded. */
export function latestInvoiceHistoryIdx(order) {
  const hs = order?.history || [];
  for (let i = hs.length - 1; i >= 0; i--) if (hs[i].invoiceSnapshot) return i;
  return -1;
}
/** Branch users can't open a generated invoice until they've checked it. */
export function invoiceLockedForBranch(order, isAdmin, userBranch) {
  return !!order?.invoiceGen && !isAdmin && !!userBranch && order.invoiceGen.status !== "agreed";
}

/* ───────────── SVG invoice (real selectable text) ───────────── */
export function InvoiceSvg({ ops }) {
  const els = useMemo(() => {
    const out = [];
    ops.forEach((o, i) => {
      if (o.k === "l") out.push(<line key={i} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} stroke="#000" strokeWidth={o.w} />);
      else if (o.k === "r") out.push(<rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} fill="#000" />);
      else if (o.k === "qr") {
        const { n, rows } = qrModules(o.url);
        const c = o.size / n;
        out.push(<g key={i} fill="#000">{rows.flatMap((runs, r) => runs.map(([s, len], j) => <rect key={r + "_" + j} x={o.x + s * c} y={o.y + r * c} width={len * c + 0.1} height={c + 0.1} />))}</g>);
      } else if (o.k === "t") {
        out.push(<text key={i} x={o.x} y={o.y} fontSize={o.s} fontWeight={o.b ? 700 : 400} textAnchor={o.a === "r" ? "end" : o.a === "c" ? "middle" : "start"}
          fontFamily={o.f === "A" ? "Arial,'Liberation Sans',Helvetica,sans-serif" : "Tahoma,Verdana,'DejaVu Sans',Arial,sans-serif"} style={{ whiteSpace: "pre", userSelect: "text" }}>{o.t}</text>);
      }
    });
    return out;
  }, [ops]);
  return <svg viewBox="0 0 612 792" width="100%" style={{ display: "block", background: "#fff", userSelect: "text" }}>{els}</svg>;
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { /* */ } ta.remove(); return ok;
  }
}
function CopyBtn({ text, label = "Copy", style }) {
  const [done, setDone] = useState(false);
  return <button onClick={async e => { e.stopPropagation(); if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1200); } }}
    style={{ border: `1px solid ${C.border}`, background: done ? "#DCFCE7" : "#fff", color: done ? C.green : C.navy, borderRadius: 6, padding: "2px 8px", fontSize: 10.5, fontWeight: 700, cursor: "pointer", marginLeft: 8, flexShrink: 0, ...style }}>{done ? "Copied" : label}</button>;
}
export { CopyBtn };

async function downloadOps(ops, invoiceNo) {
  const blob = await renderInvoicePdf(ops, invoiceNo);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = invoiceFileName(invoiceNo);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ───────────── Edit invoice details (billing data) ───────────── */
const EDIT_FIELDS = [
  ["customerFullName", "Customer Full Name"], ["customerIC", "Customer IC No."], ["customerHP", "HP Number"],
  ["customerAddress", "Address"], ["customerPostCode", "Post Code"], ["customerCity", "City"],
  ["itemCode", "Item Code"], ["imeiSerial", "IMEI / Serial No."], ["freeGiftItemCode", "Free Gift Item Code"], ["freeGiftItemName", "Free Gift Item Name"],
  ["freeGiftSerialNo", "Free Gift Serial No."], ["cashPriceOnListing", "Cash Price on Listing (RM)"], ["billingDate", "Billing Date"],
];
// These live on the order itself (not inside the Billing Request) — saved straight to the order.
const ORDER_EDIT_FIELDS = [["monthlyInstallment", "Monthly Installment (RM)"], ["stampingFee", "Stamping Fee (RM)"], ["deposit", "Deposit (RM)"]];
function EditDetailsModal({ order, onSave, onClose }) {
  const [f, setF] = useState(() => ({ ...Object.fromEntries(EDIT_FIELDS.map(([k]) => [k, order.billingData?.[k] ?? ""])), ...Object.fromEntries(ORDER_EDIT_FIELDS.map(([k]) => [k, order[k] ?? order.billingData?.[k] ?? ""])) }));
  const inp = { width: "100%", boxSizing: "border-box", padding: "8px 10px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, fontFamily: "Inter,sans-serif" };
  return <div style={{ position: "fixed", inset: 0, background: "rgba(10,22,40,.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, width: 560, maxWidth: "100%", maxHeight: "90vh", overflow: "auto" }}>
      <div style={{ background: C.navy, color: "#fff", padding: "14px 18px", fontWeight: 800, fontSize: 14 }}>Edit invoice details</div>
      <div style={{ padding: 16, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {[...EDIT_FIELDS, ...ORDER_EDIT_FIELDS].map(([k, l]) => <div key={k} style={["customerAddress"].includes(k) ? { gridColumn: "1/-1" } : {}}>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.textLight, textTransform: "uppercase", marginBottom: 4 }}>{l}</div>
          <input style={inp} type={k === "billingDate" ? "date" : "text"} value={f[k]} onChange={e => setF(p => ({ ...p, [k]: e.target.value }))} />
        </div>)}
        <div style={{ gridColumn: "1/-1", fontSize: 11, color: C.textLight }}>Agreement No. / Case ID is changed with Edit Order.</div>
      </div>
      <div style={{ padding: "0 16px 16px", display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button style={ghost} onClick={onClose}>Cancel</button>
        <button style={btn(C.navy, "#fff")} onClick={() => onSave(f)}>Save</button>
      </div>
    </div>
  </div>;
}

/* ───────────── Sophia: split view ───────────── */
export function InvoiceSplit({ order, onUpdate, children }) {
  const wide = useWide();
  const snap = latestSnapshot(order);
  const g = order.invoiceGen || (snap ? { version: snap.version || 1, status: "pending" } : null);
  const [products, setProducts] = useState(null);
  const [settings, setSettings] = useState(null);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [todos, setTodos] = useState([]);
  const reload = useCallback(async () => {
    const [p, s, t] = await Promise.all([loadProducts(), loadInvoiceSettings(), loadSophiaTodos()]);
    setProducts(p); setSettings(s); setTodos(t);
  }, []);
  useEffect(() => { reload(); window.addEventListener(INVOICE_CHANGED_EVENT, reload); return () => window.removeEventListener(INVOICE_CHANGED_EVENT, reload); }, [reload]);

  const yyMM = yyMMOf(order.billingData?.billingDate);
  const autoNo = (g || order.invoiceNo) ? order.invoiceNo : invoiceNoFor(yyMM, parseInt(settings?.numbering?.[yyMM], 10) || 1);
  // Sophia can type a different invoice number before posting (or when posting a corrected version).
  const [ignoreItem, setIgnoreItem] = useState(false);
  const [customNo, setCustomNo] = useState("");
  const peekNo = customNo.trim() || autoNo;
  const depKey = JSON.stringify([order.billingData, order.agreementNumber, order.stampingFee, order.deposit, order.monthlyInstallment, order.financePrice, order.merchant, order.orderType, order.customerName, peekNo, products?.uploadedAt, ignoreItem]);
  useEffect(() => {
    if (!products || !settings) return;
    let dead = false;
    buildInvoice({ order, products, invoiceNo: peekNo, ignoreItemMissing: ignoreItem, fallbackDesc: snap ? itemDescFromOps(snap.ops) : "" }).then(r => { if (!dead) setLive(r); }).catch(e => { if (!dead) setLive({ ok: false, errors: [String(e.message || e)], warnings: [] }); });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depKey, !!products, !!settings]);

  const posted = !!g;
  const changed = posted && live?.ok && snap && JSON.stringify(live.ops) !== JSON.stringify(snap.ops);
  const showOps = posted && snap && !changed ? snap.ops : (live?.ok ? live.ops : (snap?.ops || null));
  const copyBlock = (changed || !snap) ? live?.copyBlock : snap.copyBlock;
  const myTodo = todos.find(t => t.orderId === order.id);

  const post = async () => {
    if (!live?.ok || busy) return;
    if (!confirm(posted ? "Post the corrected invoice? The branch will need to check it again." : `Post this invoice?\n\nThe invoice number is used when you post, and the branch will be asked to check it.`)) return;
    setBusy(true);
    let alloc = null;
    try {
      let invNo = order.invoiceNo;
      if (customNo.trim() && customNo.trim() !== autoNo) {
        // Her own number: use it as typed. If it is in the usual format for this month and at/above the counter, move the counter on after it.
        invNo = customNo.trim();
        const m = /^EM\/IN-(\d{4})\/(\d+)$/.exec(invNo);
        if (!posted && m && m[1] === yyMM) {
          const st = await loadInvoiceSettings(); const nxt = parseInt(st.numbering?.[yyMM], 10) || 1, n = parseInt(m[2], 10);
          if (n >= nxt) { st.numbering = { ...(st.numbering || {}), [yyMM]: n + 1 }; await saveInvoiceSettings(st); }
        }
      } else if (!posted && !order.invoiceNo) { alloc = await allocateInvoiceNumber(yyMM); invNo = alloc.invoiceNo; }
      const inv = withInvoiceNo(live, invNo);
      const file = await pdfFileFor(inv.ops, invNo);
      const ref = await uploadOrderFile(order.id, file, file.name);
      const version = (g?.version || 0) + 1;
      const d = nowDate(), t = nowTime();
      const h = { step: 7, date: d, time: t, note: posted ? "Billed — invoice updated" : "Billed", invoiceNo: invNo, files: { invoice: ref }, invoiceSnapshot: { ops: inv.ops, copyBlock: inv.copyBlock, version } };
      const updated = { ...order, invoiceNo: invNo, invoiceGen: { version, status: "pending", postedAt: new Date().toISOString(), postedBy: SOPHIA_EMAIL }, history: [...(order.history || []), h] };
      if (!posted) { updated.step = 7; updated.stepDates = { ...(order.stepDates || {}), 7: { date: d, time: t } }; }
      const ok = await onUpdate(updated);
      if (ok === false) throw new Error("save failed");
      if (!posted) {
        await mutateSophiaTodos(list => [{ id: newId(), orderId: order.id, invoiceNo: invNo, customer: order.billingData?.customerFullName || order.customerName, branch: order.branch, createdAt: new Date().toISOString(), status: "todo" }, ...list]);
      } else if (myTodo) {
        await mutateSophiaTodos(list => list.map(x => x.orderId === order.id ? { ...x, invoiceNo: invNo, ...(x.status === "done" ? { status: "todo", doneAt: null, note: `Invoice corrected (v${version}) — update the bill in AutoCount` } : (invNo !== x.invoiceNo ? { note: `Invoice number changed to ${invNo}` } : {})) } : x));
      }
    } catch (e) {
      console.error(e);
      if (alloc) await releaseInvoiceNumber(yyMM, alloc.n).catch(() => {});
      alert("Could not post the invoice. Nothing was changed — please try again.");
    }
    setBusy(false);
  };

  const saveDetails = async f => {
    setEditing(false);
    const top = {}; ORDER_EDIT_FIELDS.forEach(([k]) => { top[k] = f[k] === "" || f[k] == null ? "" : (parseFloat(f[k]) || 0); });
    const bdf = { ...f }; ORDER_EDIT_FIELDS.forEach(([k]) => delete bdf[k]);
    await onUpdate({ ...order, ...top, billingData: { ...order.billingData, ...bdf }, history: order.history });
  };
  const markDone = async () => { await mutateSophiaTodos(list => list.map(x => x.orderId === order.id ? { ...x, status: "done", doneAt: new Date().toISOString() } : x)); };

  const statusChip = !posted ? <span style={chip("#FEF3C7", "#92400E")}>Draft – not posted</span>
    : g.status === "agreed" ? <span style={chip("#DCFCE7", C.green)}>Branch checked & agreed</span>
    : g.status === "reported" ? <span style={chip("#FEE2E2", C.red)}>Branch reported a mistake</span>
    : <span style={chip("#FEF3C7", "#92400E")}>Waiting for branch to check</span>;

  const left = <div style={{ ...(wide ? { flex: "0 0 46%", position: "sticky", top: 8, maxHeight: "calc(100vh - 16px)", overflowY: "auto" } : { flex: "1 1 100%" }), background: "#E9ECF2", borderRadius: 12, padding: 10, boxSizing: "border-box", minWidth: 0 }}>
    <div style={{ background: "#fff", border: `1px solid ${customNo.trim() && customNo.trim() !== autoNo ? C.amber : C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 5 }}>
        <span style={{ fontSize: 10.5, fontWeight: 800, color: C.textMid, letterSpacing: .5 }}>INVOICE NUMBER{g ? ` · v${g.version}` : ""}</span>{statusChip}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <input value={customNo || autoNo || ""} onChange={e => setCustomNo(e.target.value)} spellCheck={false} title="Change the invoice number if needed" style={{ flex: "1 1 180px", minWidth: 0, padding: "7px 10px", fontSize: 15, fontWeight: 800, border: `1px solid ${C.border}`, borderRadius: 7, color: C.navy, background: "#F8FAFC" }} />
        {customNo.trim() && customNo.trim() !== autoNo && <button style={{ ...ghost, padding: "6px 10px", fontSize: 11 }} onClick={() => setCustomNo("")}>Reset</button>}
      </div>
      <div style={{ fontSize: 10.5, marginTop: 4, color: customNo.trim() && customNo.trim() !== autoNo ? C.amber : C.textMid, fontWeight: customNo.trim() && customNo.trim() !== autoNo ? 700 : 400 }}>
        {customNo.trim() && customNo.trim() !== autoNo ? `Custom number — the invoice will be posted as ${customNo.trim()}` : posted ? "Edit the number, then post the corrected invoice to apply it." : "This is the next number. Edit it here if needed before you post."}
      </div>
    </div>
    {g?.status === "reported" && <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 8, color: "#7F1D1D" }}>
      <b>{g.reportBy} · {g.reportAt ? new Date(g.reportAt).toLocaleString("en-GB") : ""}</b><br />{g.reportRemark}
      <div style={{ marginTop: 4, color: C.textMid }}>Fix the details (Edit invoice details / Edit Order), then post the corrected invoice.</div>
    </div>}
    {live && !live.ok && !snap && <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 8, color: "#7F1D1D" }}>
      <b>Cannot generate yet:</b><ul style={{ margin: "4px 0 0 16px", padding: 0 }}>{live.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>{live.itemMissing && <div style={{ marginTop: 6 }}><button onClick={() => setIgnoreItem(true)} style={{ ...ghost, padding: "5px 12px", fontSize: 11.5, fontWeight: 700 }}>Ignore item code error</button><span style={{ fontSize: 11, color: C.textMid, marginLeft: 8 }}>keeps the description from the previously posted invoice</span></div>}</div>}
    {live && !live.ok && snap && <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 8, color: "#7F1D1D" }}>
      <b>Current details cannot make a new invoice:</b><ul style={{ margin: "4px 0 0 16px", padding: 0 }}>{live.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>{live.itemMissing && <div style={{ marginTop: 6 }}><button onClick={() => setIgnoreItem(true)} style={{ ...ghost, padding: "5px 12px", fontSize: 11.5, fontWeight: 700 }}>Ignore item code error</button><span style={{ fontSize: 11, color: C.textMid, marginLeft: 8 }}>keeps the description from the previously posted invoice</span></div>}</div>}
    {live?.ok && live.warnings.length > 0 && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 10px", fontSize: 12, marginBottom: 8, color: "#78350F" }}>{live.warnings.map((w, i) => <div key={i}>• {w}</div>)}</div>}
    {!posted && settings && !settings.numbering?.[yyMM] && <div style={{ fontSize: 11, color: C.amber, marginBottom: 6 }}>No number set for {yyMM} in Invoice Settings — starting at 00001.</div>}
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
      {(!posted || changed || g?.status === "reported") && <button disabled={!live?.ok || busy || (posted && !changed)} onClick={post} style={btn(live?.ok && (!posted || changed) ? C.navy : "#CBD2DE", "#fff")}>{busy ? "Posting…" : posted ? `Post corrected invoice (v${(g.version || 1) + 1})` : "Post invoice"}</button>}
      <button style={ghost} onClick={() => setEditing(true)}>Edit invoice details</button>
      {copyBlock && <CopyBtn text={copyBlock} label="Copy Further Description" style={{ marginLeft: 0, padding: "9px 12px", fontSize: 12, borderRadius: 8 }} />}
      {showOps && <button style={ghost} onClick={() => downloadOps(showOps, peekNo)}>Download PDF</button>}
    </div>
    {changed && <div style={{ fontSize: 11, color: C.amber, marginBottom: 6 }}>Details changed since this invoice was posted — post the corrected invoice to update it.</div>}
    {myTodo && myTodo.status === "todo" && <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", marginBottom: 8, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
      <span><b>To-Do:</b> open this bill in EMAX AutoCount{myTodo.note ? ` — ${myTodo.note}` : ""}</span><button style={btn(C.green, "#fff")} onClick={markDone}>Mark as done</button></div>}
    {myTodo && myTodo.status === "done" && <div style={{ fontSize: 11, color: C.green, marginBottom: 6 }}>✓ Bill opened in AutoCount{myTodo.doneAt ? " · " + new Date(myTodo.doneAt).toLocaleDateString("en-GB") : ""}</div>}
    <div style={{ boxShadow: "0 2px 10px rgba(0,0,0,.2)" }}>{showOps ? <InvoiceSvg ops={showOps} /> : <div style={{ background: "#fff", padding: 40, textAlign: "center", color: C.textLight, fontSize: 12 }}>{live ? "No invoice to show yet." : "Building invoice…"}</div>}</div>
  </div>;
  return <>
    <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: wide ? "nowrap" : "wrap" }}>
      {left}<div style={{ flex: 1, minWidth: 0, width: wide ? undefined : "100%" }}>{children}</div>
    </div>
    {editing && <EditDetailsModal order={order} onSave={saveDetails} onClose={() => setEditing(false)} />}
  </>;
}

/* ───────────── Branch: check before download ───────────── */
/** Sophia: opens the invoice editor (Edit number / Edit invoice details / Post corrected) over the order page. */
export function InvoiceEditOverlay({ order, onUpdate, onClose }) {
  return <div style={{ position: "fixed", inset: 0, background: "rgba(10,22,40,.55)", zIndex: 350, overflowY: "auto", padding: 16 }}>
    <div style={{ maxWidth: 560, margin: "0 auto", background: "#fff", borderRadius: 14, padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontWeight: 800, color: C.navy, fontSize: 15 }}>Edit posted invoice</div>
        <button onClick={onClose} style={{ ...ghost, padding: "5px 12px" }}>Close</button>
      </div>
      <InvoiceSplit order={order} onUpdate={onUpdate}>{null}</InvoiceSplit>
    </div>
  </div>;
}

export function BranchInvoiceCheck({ order, email, onUpdate, onClose }) {
  const g = order.invoiceGen;
  const snap = latestSnapshot(order);
  const [agree, setAgree] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  if (!g || !snap) return null;
  const agreed = g.status === "agreed";
  const sendAgree = async () => {
    setBusy(true);
    const h = { step: 7, date: nowDate(), time: nowTime(), note: `Invoice checked & agreed by ${email || order.branch}` };
    await onUpdate({ ...order, invoiceGen: { ...g, status: "agreed", agreedBy: email || "", agreedAt: new Date().toISOString() }, history: [...(order.history || []), h] });
    setBusy(false);
  };
  const sendReport = async () => {
    if (!remark.trim()) return;
    setBusy(true);
    const h = { step: 7, date: nowDate(), time: nowTime(), note: "Invoice reported as incorrect", remark: remark.trim() };
    await onUpdate({ ...order, invoiceGen: { ...g, status: "reported", reportBy: email || order.branch, reportAt: new Date().toISOString(), reportRemark: remark.trim() }, history: [...(order.history || []), h] });
    setBusy(false);
    onClose();
  };
  return <div style={{ position: "fixed", inset: 0, background: "rgba(10,22,40,.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, width: 760, maxWidth: "100%", maxHeight: "94vh", overflow: "auto" }}>
      <div style={{ background: C.navy, color: "#fff", padding: "14px 18px", fontWeight: 800, fontSize: 14, display: "flex", justifyContent: "space-between" }}><span>Invoice {order.invoiceNo}</span><span style={{ cursor: "pointer" }} onClick={onClose}>✕</span></div>
      <div style={{ padding: 16 }}>
        <div style={{ marginBottom: 10 }}>{agreed ? <span style={chip("#DCFCE7", C.green)}>Checked & agreed</span> : g.status === "reported" ? <span style={chip("#FEE2E2", C.red)}>Mistake reported — waiting for correction</span> : <span style={chip("#FEF3C7", "#92400E")}>Please check before download</span>}</div>
        <div style={{ border: `1px solid ${C.border}`, maxHeight: "48vh", overflow: "auto" }}><InvoiceSvg ops={snap.ops} /></div>
        {g.status === "pending" && !reporting && <>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginTop: 12, fontSize: 13, lineHeight: 1.5, cursor: "pointer" }}>
            <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ width: 17, height: 17, marginTop: 2 }} />
            <span>I have checked this invoice. The customer name, address, device, serial no., amounts and agreement details are correct.</span></label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
            <button style={{ ...ghost, borderColor: C.red, color: C.red }} onClick={() => setReporting(true)}>Not correct – report a mistake</button>
            <button disabled={!agree || busy} style={btn(agree ? C.navy : "#CBD2DE", agree ? "#fff" : "#7B8496")} onClick={sendAgree}>{busy ? "Saving…" : "Agree & unlock download"}</button>
          </div></>}
        {g.status === "pending" && reporting && <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>What is wrong? <span style={{ color: C.red }}>(required)</span></div>
          <textarea value={remark} onChange={e => setRemark(e.target.value)} placeholder="Example: Serial number is wrong, should be …" style={{ width: "100%", boxSizing: "border-box", minHeight: 90, border: `1.5px solid ${C.border}`, borderRadius: 8, padding: 10, fontFamily: "Inter,sans-serif", fontSize: 13 }} />
          <div style={{ fontSize: 11, color: C.textLight, margin: "6px 0" }}>Download stays locked until the corrected invoice is posted and you check it again.</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}><button style={ghost} onClick={() => setReporting(false)}>Back</button>
            <button disabled={!remark.trim() || busy} style={btn(remark.trim() ? C.navy : "#CBD2DE", "#fff")} onClick={sendReport}>{busy ? "Sending…" : "Submit"}</button></div></div>}
        {g.status === "reported" && <div style={{ marginTop: 12, fontSize: 12, color: C.textMid }}>Your report: <b>{g.reportRemark}</b><br />The corrected invoice will appear here for you to check.</div>}
        {agreed && <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}><button style={btn(C.navy, "#fff")} onClick={() => downloadOps(snap.ops, order.invoiceNo)}>Download PDF</button></div>}
      </div>
    </div>
  </div>;
}

/* ───────────── Invoice Settings (Sophia) ───────────── */
export function InvoiceSettingsButton({ email }) {
  const [open, setOpen] = useState(false);
  if (!isSophiaEmail(email)) return null;
  return <>
    <button onClick={() => setOpen(true)} style={{ display: "inline-flex", alignItems: "center", height: 36, padding: "0 16px", background: "#fff", color: C.navy, border: `1px solid ${C.border}`, borderRadius: 10, fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "Inter,sans-serif" }}>Invoice Settings</button>
    {open && <InvoiceSettingsModal email={email} onClose={() => setOpen(false)} />}
  </>;
}
function InvoiceSettingsModal({ email, onClose }) {
  const [products, setProducts] = useState(null);
  const [settings, setSettings] = useState(null);
  const [edits, setEdits] = useState({});
  const [newMonth, setNewMonth] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const load = useCallback(async () => { const [p, s] = await Promise.all([loadProducts(), loadInvoiceSettings()]); setProducts(p); setSettings(s); }, []);
  useEffect(() => { load(); }, [load]);
  const months = useMemo(() => {
    const set = new Set(Object.keys(settings?.numbering || {}));
    const d = new Date(), cur = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0");
    const nx = new Date(d.getFullYear(), d.getMonth() + 1, 1), nxt = String(nx.getFullYear()).slice(2) + String(nx.getMonth() + 1).padStart(2, "0");
    set.add(cur); set.add(nxt); Object.keys(edits).forEach(k => set.add(k));
    return [...set].sort().reverse();
  }, [settings, edits]);
  const upload = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setBusy(true); setMsg("Reading Excel…");
    try {
      const items = await parseProductExcel(await f.arrayBuffer());
      const n = Object.keys(items).length;
      if (n < 1) { setMsg("No item codes found in that file. Please use the AutoCount “Inventory Physical Worksheet” export."); setBusy(false); return; }
      if (!confirm(`Found ${n.toLocaleString()} items. Replace the current Product List (${(products?.count || 0).toLocaleString()} items)?`)) { setMsg(""); setBusy(false); return; }
      const v = await saveProducts(items, email);
      setMsg(v ? `Product List updated — ${n.toLocaleString()} items.` : "Could not save the Product List. Please try again.");
      await load();
    } catch (err) { console.error(err); setMsg("Could not read that file."); }
    setBusy(false);
  };
  const saveNumbers = async () => {
    const cur = await loadInvoiceSettings();
    const numbering = { ...(cur.numbering || {}) };
    Object.entries(edits).forEach(([k, v]) => { const n = parseInt(v, 10); if (n >= 1) numbering[k] = n; });
    const ok = await saveInvoiceSettings({ ...cur, numbering });
    setMsg(ok ? "Numbering saved." : "Could not save numbering."); setEdits({}); await load();
  };
  const addMonth = () => {
    const m = newMonth.match(/^(\d{4})-(\d{2})$/);
    if (!m) return;
    const k = m[1].slice(2) + m[2];
    setEdits(p => ({ ...p, [k]: p[k] ?? settings?.numbering?.[k] ?? 1 })); setNewMonth("");
  };
  const inp = { padding: "7px 9px", border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 13, width: 100, fontFamily: "Inter,sans-serif" };
  return <div style={{ position: "fixed", inset: 0, background: "rgba(10,22,40,.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }} onClick={onClose}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, width: 620, maxWidth: "100%", maxHeight: "92vh", overflow: "auto" }}>
      <div style={{ background: C.navy, color: "#fff", padding: "14px 18px", fontWeight: 800, fontSize: 14, display: "flex", justifyContent: "space-between" }}><span>Invoice Settings</span><span style={{ cursor: "pointer" }} onClick={onClose}>✕</span></div>
      <div style={{ padding: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: C.textLight, letterSpacing: ".06em", marginBottom: 6 }}>PRODUCT LIST</div>
        <div style={{ border: `2px dashed ${C.border}`, borderRadius: 10, padding: 16, textAlign: "center", color: C.textMid, fontSize: 12 }}>
          Upload the AutoCount “Inventory Physical Worksheet” (.xlsx)<br /><br />
          <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={upload} style={{ display: "none" }} />
          <button disabled={busy} style={btn(C.navy, "#fff")} onClick={() => fileRef.current?.click()}>{busy ? "Please wait…" : "Choose Excel file"}</button>
        </div>
        <div style={{ fontSize: 12, color: C.textMid, marginTop: 8 }}>{products ? (products.count ? `${products.count.toLocaleString()} items loaded · last uploaded ${new Date(products.uploadedAt).toLocaleString("en-GB")}` : "No Product List uploaded yet.") : "Loading…"}<br />Uploading a newer file replaces the list.</div>
        <div style={{ fontSize: 11, fontWeight: 800, color: C.textLight, letterSpacing: ".06em", margin: "18px 0 6px" }}>INVOICE NUMBERING — NEXT NUMBER FOR EACH MONTH</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}><tbody>
          {months.map(k => { const v = edits[k] ?? settings?.numbering?.[k] ?? 1; return <tr key={k} style={{ borderBottom: `1px solid ${C.border}` }}>
            <td style={{ padding: "7px 4px", width: 90, color: C.textMid }}>20{k.slice(0, 2)}-{k.slice(2)}</td>
            <td style={{ padding: "7px 4px" }}><input style={inp} type="number" min="1" value={v} onChange={e => setEdits(p => ({ ...p, [k]: e.target.value }))} /></td>
            <td style={{ padding: "7px 4px", color: C.navy, fontWeight: 600 }}>→ {invoiceNoFor(k, parseInt(v, 10) || 1)}</td></tr>; })}
        </tbody></table>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
          <input type="month" value={newMonth} onChange={e => setNewMonth(e.target.value)} style={{ ...inp, width: 160 }} />
          <button style={ghost} onClick={addMonth}>Add month</button>
          <span style={{ flex: 1 }} />
          <button disabled={!Object.keys(edits).length} style={btn(Object.keys(edits).length ? C.navy : "#CBD2DE", "#fff")} onClick={saveNumbers}>Save numbering</button>
        </div>
        <div style={{ fontSize: 11, color: C.textLight, marginTop: 8 }}>Each posted invoice uses the next number and adds 1. A month with no number set starts at 00001. Only you can see or change this.</div>
        {msg && <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: C.navy }}>{msg}</div>}
      </div>
    </div>
  </div>;
}

/* ───────────── Daily Financial Report reminder (one task per day) ───────────── */
/** Standing task: the AutoCount "Inventory Physical Worksheet" export (used for invoice descriptions) is due when never uploaded or older than 7 days. */
export const worksheetDue = p => !p?.uploadedAt || (Date.now() - new Date(p.uploadedAt).getTime()) > 7 * 86400000;
const JCL_APPS_KEY = "emax_v5_jcl_applications", CHAILEASE_APPS_KEY = "emax_v5_chailease_applications";
/** What Sophia has to action in the JCL / Chailease application pages and in Order Tracking. */
async function loadWork() {
  await autoCancelStalePending().catch(() => 0);
  const [jcl, ch, portal] = await Promise.all([loadData(JCL_APPS_KEY), loadData(CHAILEASE_APPS_KEY), listPortalPendingOrders().catch(() => [])]);
  const cnt = list => {
    const a = Array.isArray(list) ? list : [];
    return {
      fresh: a.filter(x => x.step === 1 && !(x.amendmentRequestedDate && !x.amendmentRespondedDate)).length,
      amend: a.filter(x => x.step === 6).length,
      hq: a.filter(x => x.step === 2 && x.needsHqUpload).length, // branch asked HQ to upload follow-up documents
      pending: a.filter(x => x.step === 2).length, // Chailease: cases at "Submitted to Chailease"
    };
  };
  const j = cnt(jcl), c = cnt(ch);
  return { jclNew: j.fresh, jclAmend: j.amend, chNew: c.fresh, chAmend: c.amend, chPending: c.pending, chHq: c.hq, portal: portal.length };
}
const workTotal = w => (w ? w.jclNew + w.jclAmend + w.chNew + w.chAmend + w.chPending + (w.chHq || 0) + w.portal : 0);
export const DAILY_REPORT_KEY = "emax_v5_sophia_dailyreport_done";
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The task refreshes every day: only today's report is listed (nothing carries over). */
export function pendingReportDays(done) {
  const k = ymd(new Date());
  return (done || []).includes(k) ? [] : [k];
}
async function loadReportDone() { const v = await loadData(DAILY_REPORT_KEY); return Array.isArray(v) ? v : []; }
async function markReportDone(day) {
  const cur = await loadReportDone();
  if (!cur.includes(day)) await saveData(DAILY_REPORT_KEY, [...cur, day].sort().slice(-60));
  window.dispatchEvent(new Event(INVOICE_CHANGED_EVENT));
}

/* ───────────── Badges ───────────── */
export function useInvoiceBadges(enabled) {
  const [counts, setCounts] = useState({ actions: 0, todos: 0, daily: 0, work: null });
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const [orders, todos, done, prods, work] = await Promise.all([listInvoiceActionOrders(), loadSophiaTodos(), loadReportDone(), loadProducts(), loadWork().catch(() => null)]);
      setCounts({ daily: pendingReportDays(done).length, actions: orders.filter(o => o.step === 6 ? !!o.billingData && !o.invoiceGen : o.invoiceGen?.status === "reported").length, todos: todos.filter(t => t.status === "todo").length + (worksheetDue(prods) ? 1 : 0) + workTotal(work), work });
    } catch { /* keep last */ }
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    refresh();
    const ch = supabase.channel("invoice-actions-notify")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_storage", filter: `key=in.(${SOPHIA_TODO_KEY},${DAILY_REPORT_KEY},${JCL_APPS_KEY},${CHAILEASE_APPS_KEY})` }, refresh)
      .subscribe();
    const id = setInterval(refresh, 90000);
    window.addEventListener(INVOICE_CHANGED_EVENT, refresh);
    return () => { supabase.removeChannel(ch); clearInterval(id); window.removeEventListener(INVOICE_CHANGED_EVENT, refresh); };
  }, [enabled, refresh]);
  return counts;
}
/** RTO payments received whose invoice hasn't been opened yet (the RTO page's "View To-Do List"). */
export function useRtoInvoiceCount(enabled, tab) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    const run = async () => {
      try {
        const headers = await listCustomers();
        if (!headers.length) return; // not signed in yet / failed — keep last value
        const byId = await getPaymentsForCustomers(headers.map(c => c.id));
        if (!Object.keys(byId).length) return; // query failed or not ready — keep last value
        let c = 0;
        headers.forEach(h => { const cu = { ...h, payments: byId[h.id] || {} }; genSchedule(cu).forEach(s => { const p = cu.payments[s.key]; if (p?.paid && !p?.invOpened) c++; }); });
        if (!dead) setN(c);
      } catch { /* keep last */ }
    };
    run();
    const id = setInterval(run, 120000);
    const rch = supabase.channel("rto-invoice-notify").on("postgres_changes", { event: "*", schema: "public", table: "rto_payments" }, () => setTimeout(run, 600)).subscribe();
    const { data: sub } = supabase.auth.onAuthStateChange(() => { setTimeout(run, 400); });
    window.addEventListener("focus", run);
    window.addEventListener(INVOICE_CHANGED_EVENT, run);
    return () => { dead = true; clearInterval(id); supabase.removeChannel(rch); sub?.subscription?.unsubscribe?.(); window.removeEventListener("focus", run); window.removeEventListener(INVOICE_CHANGED_EVENT, run); };
  }, [enabled, tab]);
  return n;
}
export function SideBadge({ n }) {
  if (!n) return null;
  return <span style={{ minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "#DC2626", color: "#fff", fontSize: 9.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{n}</span>;
}

/* ───────────── Pages ───────────── */
const pageWrap = { maxWidth: 900, margin: "0 auto", padding: "4px 0" };
const rowCard = { background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" };

export function InvoiceActionsPage({ email, onOpenOrder }) {
  const [orders, setOrders] = useState(null);
  const refresh = useCallback(async () => { setOrders(await listInvoiceActionOrders()); }, []);
  useEffect(() => { refresh(); window.addEventListener(INVOICE_CHANGED_EVENT, refresh); return () => window.removeEventListener(INVOICE_CHANGED_EVENT, refresh); }, [refresh]);
  if (!isSophiaEmail(email)) return null;
  const newOnes = (orders || []).filter(o => o.step === 6 && o.billingData && !o.invoiceGen);
  const reported = (orders || []).filter(o => o.invoiceGen?.status === "reported");
  const Row = ({ o, tag, tagStyle, btnText }) => <div style={rowCard}>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.navy }}>{o.branch} · {o.billingData?.customerFullName || o.customerName}</div>
      <div style={{ fontSize: 12, color: C.textMid, margin: "2px 0 5px" }}>{o.phoneModel}{o.invoiceNo ? ` · ${o.invoiceNo}` : ""}</div>
      <span style={tagStyle}>{tag}</span>{o.invoiceGen?.reportRemark && <span style={{ fontSize: 12, color: C.textMid, marginLeft: 8 }}>“{o.invoiceGen.reportRemark}”</span>}
    </div>
    <button style={btn(C.navy, "#fff")} onClick={() => onOpenOrder(o.id)}>{btnText}</button>
  </div>;
  return <div style={pageWrap}>
    <div style={{ fontSize: 18, fontWeight: 800, color: C.navy, marginBottom: 4 }}>Invoice Actions</div>
    <div style={{ fontSize: 12, color: C.textLight, marginBottom: 14 }}>Billing requests waiting for their invoice, and invoices a branch reported as incorrect.</div>
    {orders === null && <div style={{ color: C.textLight, fontSize: 13 }}>Loading…</div>}
    {orders && !newOnes.length && !reported.length && <div style={{ ...rowCard, color: C.textLight, justifyContent: "center" }}>Nothing waiting. 🎉</div>}
    {reported.length > 0 && <><div style={{ fontSize: 11, fontWeight: 800, color: C.red, letterSpacing: ".06em", margin: "8px 0" }}>BRANCH REPORTED A MISTAKE ({reported.length})</div>
      {reported.map(o => <Row key={o.id} o={o} tag="Branch reported a mistake" tagStyle={chip("#FEE2E2", C.red)} btnText="Open order" />)}</>}
    {newOnes.length > 0 && <><div style={{ fontSize: 11, fontWeight: 800, color: C.amber, letterSpacing: ".06em", margin: "14px 0 8px" }}>NEW BILLING REQUEST — INVOICE TO POST ({newOnes.length})</div>
      {newOnes.map(o => <Row key={o.id} o={o} tag="Check & post invoice" tagStyle={chip("#FEF3C7", "#92400E")} btnText="Open" />)}</>}
  </div>;
}

const TD_CSS = `.td-kpi-click{transition:box-shadow .15s,border-color .15s}.td-kpi-click:hover{border-color:#9FB0CC!important;box-shadow:0 4px 14px rgba(10,22,40,.10)}.td-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:14px 0}.td-cols{display:grid;grid-template-columns:1fr;gap:14px;align-items:start}
@media(max-width:1000px){.td-kpis{grid-template-columns:repeat(2,1fr)}}@media(max-width:860px){.td-cols{grid-template-columns:1fr}.td-hero h1{font-size:24px!important}}@media(max-width:520px){.td-kpis{grid-template-columns:repeat(2,1fr)}}`;
const tdCard = { background: "#fff", border: "1px solid #E6EAF0", borderRadius: 18, padding: "20px 22px" };
function TdPri({ level, n }) {
  const m = { high: ["HIGH PRIORITY", "#B91C1C", "#FEF2F2", "#FECACA"], mid: ["MODERATE", "#B45309", "#FFFBEB", "#FDE68A"], low: ["NOT IMPORTANT", "#6B7689", "#F3F4F6", "#E5E7EB"] }[level];
  return <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "22px 0 4px", padding: "7px 12px", borderRadius: 9, background: m[2], border: `1px solid ${m[3]}`, color: m[1], fontSize: 11.5, fontWeight: 800, letterSpacing: ".08em" }}>
    <span style={{ width: 9, height: 9, borderRadius: "50%", background: m[1] }} />{m[0]}<span style={{ marginLeft: "auto", background: m[1], color: "#fff", borderRadius: 99, padding: "1px 9px", fontSize: 11 }}>{n}</span></div>;
}
function TdGroup({ title, children, id }) { return <div id={id}><TdSec>{title.toUpperCase()}</TdSec>{children}</div>; }
function TdSec({ children }) { return <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".09em", color: C.textLight, margin: "18px 0 6px" }}>{children}</div>; }
function TdRow({ n, alert, done, title, sub, note, onOpen, onDone }) {
  return <div onClick={onOpen} style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 0", borderTop: "1px solid #EEF1F6", cursor: onOpen ? "pointer" : "default" }}>
    <div style={{ width: 40, height: 40, borderRadius: 12, background: alert ? "#FDECEC" : done ? "#E7F6EC" : "#F1F3F7", color: alert ? "#B91C1C" : done ? C.green : C.navy, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 16, flexShrink: 0 }}>{n}</div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: done ? 600 : 700, color: done ? C.textMid : C.navy }}>{title}</div>
      {sub && <div style={{ fontSize: 12, color: "#6B7689", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</div>}
      {note && <div style={{ fontSize: 11, color: C.amber, fontWeight: 600, marginTop: 2 }}>{note}</div>}
    </div>
    {onDone && <button onClick={e => { e.stopPropagation(); onDone(); }} style={{ border: "1px solid #D8DEE8", background: "#fff", borderRadius: 8, padding: "6px 11px", fontSize: 11.5, fontWeight: 700, cursor: "pointer", color: C.navy, whiteSpace: "nowrap", fontFamily: "inherit" }}>Mark as done</button>}
    {onOpen && <span style={{ fontSize: 12.5, fontWeight: 700, color: C.navy, whiteSpace: "nowrap" }}>Open ›</span>}
  </div>;
}
function TdKpi({ label, value, sub, hot, onClick }) {
  return <div onClick={onClick} className={onClick ? "td-kpi-click" : undefined} title={onClick ? "Open" : undefined} style={{ background: "#fff", border: "1px solid #E6EAF0", borderRadius: 16, padding: "14px 16px", cursor: onClick ? "pointer" : "default" }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: C.textMid }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 800, margin: "6px 0 4px", color: hot && value > 0 ? "#B91C1C" : C.navy }}>{value}</div>
    <div style={{ fontSize: 11, color: C.textLight }}>{sub}</div></div>;
}

/** Sophia's To-Do — one tidy page: daily report, invoices, AutoCount bills,
 *  Purchase Order, RTO invoices, Daily Payment. */
export function SophiaTodoPage({ email, onOpenOrder, extras = {} }) {
  const [todos, setTodos] = useState(null);
  const [orders, setOrders] = useState(null);
  const [reportDone, setReportDone] = useState([]);
  const [prods, setProds] = useState(undefined);
  const [wsOpen, setWsOpen] = useState(false);
  const [work, setWork] = useState(null);
  const [billTask, setBillTask] = useState(null);
  const refresh = useCallback(async () => {
    const [t, d, o, pr] = await Promise.all([loadSophiaTodos(), loadReportDone(), listInvoiceActionOrders().catch(() => []), loadProducts().catch(() => null)]);
    setTodos(t); setReportDone(d); setOrders(o); setProds(pr);
    loadWork().then(setWork).catch(() => {});
  }, []);
  // Keep each open-bill task showing the order's CURRENT invoice number (it changes when Sophia corrects/renumbers an invoice).
  const syncedKey = useRef("");
  useEffect(() => {
    const open = (todos || []).filter(t => t.status === "todo");
    const key = open.map(t => t.id + t.invoiceNo).join("|");
    if (!open.length || key === syncedKey.current) return;
    syncedKey.current = key;
    let dead = false;
    (async () => {
      const fixes = {};
      await Promise.all(open.map(async t => { try { const o = await getOrder(t.orderId); if (o?.invoiceNo && o.invoiceNo !== t.invoiceNo) fixes[t.id] = o.invoiceNo; } catch {} }));
      if (dead || !Object.keys(fixes).length) return;
      setTodos(l => (l || []).map(t => fixes[t.id] ? { ...t, invoiceNo: fixes[t.id] } : t));
      mutateSophiaTodos(list => list.map(t => fixes[t.id] ? { ...t, invoiceNo: fixes[t.id] } : t)).catch(() => {});
    })();
    return () => { dead = true; };
  }, [todos]);
  const [, setTick] = useState(0);
  // Live page: refreshes the moment an order / to-do changes anywhere (like the Purchase Order page),
  // and rolls over at midnight so "today" items reset by themselves.
  useEffect(() => {
    refresh();
    window.addEventListener(INVOICE_CHANGED_EVENT, refresh);
    const ch = supabase.channel("sophia-todo-page")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_storage", filter: `key=in.(${SOPHIA_TODO_KEY},${DAILY_REPORT_KEY},${JCL_APPS_KEY},${CHAILEASE_APPS_KEY})` }, refresh)
      .subscribe();
    const id = setInterval(() => { setTick(x => x + 1); refresh(); }, 60000);
    return () => { window.removeEventListener(INVOICE_CHANGED_EVENT, refresh); supabase.removeChannel(ch); clearInterval(id); };
  }, [refresh]);
  if (!isSophiaEmail(email)) return null;
  const today = ymd(new Date());
  const isToday = iso => iso && ymd(new Date(iso)) === today;
  const repDays = pendingReportDays(reportDone);
  const reportDoneToday = reportDone.includes(today);
  const reported = (orders || []).filter(o => o.invoiceGen?.status === "reported");
  const toPost = (orders || []).filter(o => o.step === 6 && o.billingData && !o.invoiceGen);
  const openBills = (todos || []).filter(t => t.status === "todo");
  const doneToday = (todos || []).filter(t => t.status === "done" && isToday(t.doneAt));
  const po = extras.purchaseCount || 0;
  const rto = extras.rtoCount || 0;
  const dp = extras.dailyPayments || [];
  const dpTotal = dp.reduce((a, x) => a + x.count, 0);
  const wsDue = prods !== undefined && worksheetDue(prods);
  const dpIsHigh = x => /dojo|espace/i.test(x.label || "");
  const dpHigh = dp.filter(dpIsHigh), dpLow = dp.filter(x => !dpIsHigh(x));
  const dpHighN = dpHigh.reduce((a, x) => a + x.count, 0), dpLowN = dpLow.reduce((a, x) => a + x.count, 0);
  const appsN = work ? work.jclNew + work.jclAmend + work.chNew + work.chAmend + work.chPending + (work.chHq || 0) : 0;
  const portalN = work ? work.portal : 0;
  const highN = toPost.length + reported.length + appsN + portalN + dpHighN;
  const waiting = repDays.length + reported.length + toPost.length + openBills.length + (wsDue ? 1 : 0) + workTotal(work) + po + rto + dpTotal;
  const doneN = doneToday.length + (reportDoneToday ? 1 : 0);
  const pct = doneN + waiting ? Math.round((doneN / (doneN + waiting)) * 100) : 100;
  const h = new Date().getHours();
  const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const fin = id => mutateSophiaTodos(l => l.map(x => x.id === id ? { ...x, status: "done", doneAt: new Date().toISOString() } : x));
  const dateLong = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const loading = todos === null || orders === null;
  return <div style={{ maxWidth: 1240, margin: "0 auto" }}>
    <style>{TD_CSS}</style>
    <div className="td-hero" style={{ background: C.navy, color: "#fff", borderRadius: 20, padding: "26px 30px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
      <div><div style={{ color: "#AEB8C9", fontWeight: 600, fontSize: 13 }}>{dateLong}</div>
        <h1 style={{ margin: "6px 0 8px", fontSize: 30, letterSpacing: "-.5px", fontWeight: 800 }}>{greet}, Sophia.</h1>
        <div style={{ fontSize: 15, color: "#C9D2E1" }}><b style={{ color: "#fff" }}>{loading ? "…" : waiting} task{waiting === 1 ? "" : "s"}</b> waiting{!loading && highN > 0 && <> · <span style={{ color: "#FCA5A5", fontWeight: 800 }}>{highN} high priority</span></>}</div></div>
    </div>
    <div className="td-kpis">
      <TdKpi label="Invoices to post" value={toPost.length} sub="new billing requests" onClick={() => extras.onGo?.("invoiceActions")} />
      <TdKpi label="Branch reported mistake" value={reported.length} sub="fix & post again" hot onClick={() => extras.onGo?.("invoiceActions")} />
      <TdKpi label="Bills for AutoCount" value={openBills.length} sub="posted, not billed yet" onClick={() => document.getElementById("td-open-bills")?.scrollIntoView({ behavior: "smooth", block: "center" })} />
      <TdKpi label="Purchase Orders" value={po} sub="quotes waiting" onClick={() => extras.onGo?.("purchaseOrder")} />
      <TdKpi label="RTO invoices to open" value={rto} sub="paid, invoice not opened" onClick={() => { try { sessionStorage.setItem("rtoView", "todo"); } catch { /* */ } extras.onGo?.("rto"); }} />
      <TdKpi label="Daily Payments" value={dpTotal} sub="need attention" onClick={() => extras.onGo?.("dailyPayment")} />
      <TdKpi label="Applications" value={work ? work.jclNew + work.jclAmend + work.chNew + work.chAmend + work.chPending + (work.chHq || 0) : 0} sub="JCL & Chailease: new / device amendment" onClick={() => extras.onGo?.(work && work.jclNew + work.jclAmend > 0 ? "jclApplications" : "chaileaseApplications")} />
      <TdKpi label="Order page" value={work ? work.portal : 0} sub="Chailease portal submission" onClick={() => { try { sessionStorage.setItem("orderView", "list"); sessionStorage.setItem("orderFilter", "chaileasePortal"); } catch { /* */ } extras.onGo?.("orders"); }} />
    </div>
    <div className="td-cols">
      <div style={tdCard}>
        <div style={{ fontSize: 18, fontWeight: 800, color: C.navy, display: "flex", alignItems: "center", gap: 10 }}>To do <span style={{ background: "#EEF1F6", borderRadius: 99, fontSize: 11, padding: "3px 10px", fontWeight: 800 }}>{loading ? "…" : waiting}</span></div>
        {loading && <div style={{ color: C.textLight, fontSize: 13, marginTop: 14 }}>Loading…</div>}
        {!loading && waiting === 0 && <div style={{ color: "#6B7689", fontSize: 13.5, background: "#FAFBFC", borderRadius: 12, padding: 14, marginTop: 14 }}>All clear. Nothing waiting. 🎉</div>}
        {!loading && highN > 0 && <div style={{ marginTop: 12, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", borderRadius: 12, padding: "10px 14px", fontSize: 13, fontWeight: 800 }}>⚠ {highN} high priority task{highN === 1 ? "" : "s"} need you now</div>}
        {highN > 0 && <TdPri level="high" n={highN} />}
        {toPost.length > 0 && <TdGroup title="Invoices to post">{toPost.map((o, i) => <TdRow key={o.id} n={i + 1} alert title="Check & post invoice" sub={`${o.branch} · ${o.billingData?.customerFullName || o.customerName} · ${o.phoneModel || ""}`} onOpen={() => onOpenOrder(o.id)} />)}</TdGroup>}
        {reported.length > 0 && <TdGroup title="Branch reported mistake">{reported.map((o, i) => <TdRow key={o.id} n={i + 1} alert title="Branch reported a mistake" sub={`${o.branch} · ${o.billingData?.customerFullName || o.customerName} · ${o.invoiceNo || ""}`} note={o.invoiceGen?.reportRemark ? `“${o.invoiceGen.reportRemark}”` : null} onOpen={() => onOpenOrder(o.id)} />)}</TdGroup>}
        {appsN > 0 && <TdGroup title="JCL & Chailease applications">
          {work.jclNew > 0 && <TdRow n={work.jclNew} alert title="JCL — new application" sub="Review and submit to JCL" onOpen={() => extras.onGo?.("jclApplications")} />}
          {work.jclAmend > 0 && <TdRow n={work.jclAmend} alert title="JCL — device amendment" sub="Resubmit to JCL after the branch changed the device" onOpen={() => extras.onGo?.("jclApplications")} />}
          {work.chNew > 0 && <TdRow n={work.chNew} alert title="Chailease — new application" sub="Review and submit to Chailease" onOpen={() => extras.onGo?.("chaileaseApplications")} />}
          {work.chHq > 0 && <TdRow n={work.chHq} alert title="Chailease — HQ assist upload" sub="Branch needs you to upload follow-up documents to the Chailease portal, then press Mark as uploaded" onOpen={() => extras.onGo?.("chaileaseApplications")} />}
          {work.chPending > 0 && <TdRow n={work.chPending} alert title="Chailease — submitted, waiting for result" sub="Update each case: Approved, Rejected or Follow-Up" onOpen={() => extras.onGo?.("chaileaseApplications")} />}
          {work.chAmend > 0 && <TdRow n={work.chAmend} alert title="Chailease — device amendment" sub="Resubmit to Chailease after the branch changed the device" onOpen={() => extras.onGo?.("chaileaseApplications")} />}</TdGroup>}
        {portalN > 0 && <TdGroup title="Order page"><TdRow n={portalN} alert title="Chailease portal submission" sub="Upload the customer's collection proof to the Chailease portal" onOpen={() => { try { sessionStorage.setItem("orderView", "list"); sessionStorage.setItem("orderFilter", "chaileasePortal"); } catch { /* */ } extras.onGo?.("orders"); }} /></TdGroup>}
        {dpHighN > 0 && <TdGroup title="Daily payments — Dojo & Espace"><TdRow n={dpHighN} alert title="Payments need attention" sub={dpHigh.filter(x => x.count > 0).map(x => `${x.label}: ${x.count}`).join(" · ")} onOpen={() => extras.onGo?.("dailyPayment")} /></TdGroup>}

        {(openBills.length + (wsDue ? 1 : 0) + po) > 0 && <TdPri level="mid" n={openBills.length + (wsDue ? 1 : 0) + po} />}
        {openBills.length > 0 && <TdGroup id="td-open-bills" title="Open bill for AutoCount">{openBills.map((t, i) => <TdRow key={t.id} n={i + 1} title="Open bill in EMAX AutoCount" sub={`${t.customer} · ${t.branch} · ${t.invoiceNo}`} note={t.note} onOpen={() => setBillTask(t)} onDone={() => fin(t.id)} />)}</TdGroup>}
        {wsDue && <TdGroup title="Invoice descriptions"><TdRow n={1} title="Upload AutoCount “Inventory Physical Worksheet” export" sub={prods?.uploadedAt ? `Used for invoice descriptions · last uploaded ${new Date(prods.uploadedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "Used for invoice descriptions · not uploaded yet"} onOpen={() => setWsOpen(true)} /></TdGroup>}
        {po > 0 && <TdGroup title="Purchase order"><TdRow n={po} title="Submitted quotes waiting" sub="Purchase Order page" onOpen={() => extras.onGo?.("purchaseOrder")} /></TdGroup>}

        {(rto + dpLowN + repDays.length) > 0 && <TdPri level="low" n={rto + dpLowN + repDays.length} />}
        {rto > 0 && <TdGroup title="Rent to own"><TdRow n={rto} title="Open invoices in AutoCount" sub="Payment received, invoice not yet opened" onOpen={() => { try { sessionStorage.setItem("rtoView", "todo"); } catch { /* */ } extras.onGo?.("rto"); }} /></TdGroup>}
        {dpLowN > 0 && <TdGroup title="Daily payments — Emax & Mini Impian"><TdRow n={dpLowN} title="Payments need attention" sub={dpLow.filter(x => x.count > 0).map(x => `${x.label}: ${x.count}`).join(" · ")} onOpen={() => extras.onGo?.("dailyPayment")} /></TdGroup>}
        {repDays.length > 0 && <TdGroup title="Today">{repDays.map(d => <TdRow key={d} n={1} title="Complete the Daily Financial Report" sub={new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} onOpen={extras.onOpenDailyReport} onDone={() => markReportDone(d)} />)}</TdGroup>}
      </div>
    </div>
    {billTask && <OpenBillModal task={billTask} branchMeta={extras.branchMeta} onClose={() => setBillTask(null)} onDone={() => fin(billTask.id)} />}
    {wsOpen && <InvoiceSettingsModal email={email} onClose={() => { setWsOpen(false); refresh(); }} />}
  </div>;
}

/** Sophia: the details to key into AutoCount for one posted invoice — one copy button per field. */
function OpenBillModal({ task, branchMeta, onClose, onDone }) {
  const [rows, setRows] = useState(null);
  const [merchant, setMerchant] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [o, products] = await Promise.all([getOrder(task.orderId), loadProducts()]);
        if (!o) throw new Error("Order not found");
        if (o.invoiceNo && o.invoiceNo !== task.invoiceNo) mutateSophiaTodos(list => list.map(x => x.id === task.id ? { ...x, invoiceNo: o.invoiceNo } : x)).catch(() => {});
        const bd = o.billingData || {};
        let inv = await buildInvoice({ order: o, products, invoiceNo: o.invoiceNo || task.invoiceNo });
        if (!inv.ok && inv.itemMissing) inv = await buildInvoice({ order: o, products, invoiceNo: o.invoiceNo || task.invoiceNo, ignoreItemMissing: true, fallbackDesc: latestSnapshot(o) ? itemDescFromOps(latestSnapshot(o).ops) : "" });
        const d = String(bd.billingDate || "").split("-");
        const price = inv.ok ? inv.total : (parseFloat(bd.cashPriceOnListing) || parseFloat(o.retailPrice) || 0);
        const r = [
          ["IC", bd.customerIC], ["Customer name", bd.customerFullName || o.customerName], ["Phone number", bd.customerHP],
          ["Email address", bd.customerEmail], ["Address", bd.customerAddress], ["Postcode", bd.customerPostCode], ["City", bd.customerCity],
          ["Date of billing", d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : (bd.billingDate || "")],
          ["Branch", branchMeta?.[o.branch]?.name || o.branch], ["Pick up branch", o.pickUpBranch ? (branchMeta?.[o.pickUpBranch]?.name || o.pickUpBranch) : ""], ["Sales agent", o.salesAgentName || o.salesAgentId],
          ["Item code", bd.itemCode], ["IMEI number", bd.imeiSerial], ["Description", lookupItem(products?.items || {}, String(bd.itemCode || "").trim()) || ""],
        ];
        const gl = inv.ok ? (inv.gifts || []) : [];
        gl.forEach((g, i) => { const sfx = gl.length > 1 ? ` ${i + 1}` : ""; r.push([`Free gift item code${sfx}`, g.code], [`Free gift description${sfx}`, g.desc], [`Free gift serial no${sfx}`, g.serial]); });
        r.push(["Further description", inv.ok ? inv.copyBlock : ""], ["Price", price ? Number(price).toFixed(2) : ""]);
        if (!dead) { setRows(r); setMerchant(o.orderType === "cash" ? "Cash" : (o.merchant || "")); }
      } catch (e) { console.error(e); if (!dead) setErr("Could not load this order. Please try again."); }
    })();
    return () => { dead = true; };
  }, [task.orderId]);
  return <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(10,22,40,.5)", zIndex: 400, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
    <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "min(620px,100%)", maxHeight: "92vh", overflowY: "auto", padding: "18px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: C.navy }}>Open bill in EMAX AutoCount</div>
        <button onClick={onClose} style={{ border: "none", background: "none", fontSize: 20, cursor: "pointer", color: C.textMid }}>×</button>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#F4F6FA", borderRadius: 10, padding: "10px 12px", margin: "6px 0 8px" }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: C.textLight, textTransform: "uppercase", letterSpacing: ".04em" }}>Invoice No.</div>
        <div style={{ fontSize: 18, fontWeight: 800, color: C.navy, flex: 1 }}>{task.invoiceNo}</div>
        {task.invoiceNo ? <CopyBtn text={String(task.invoiceNo)} style={{ marginLeft: 0 }} /> : null}
      </div>
      {merchant && <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#F4F6FA", borderRadius: 10, padding: "8px 12px", margin: "0 0 8px" }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: C.textLight, textTransform: "uppercase", letterSpacing: ".04em" }}>Merchant</div>
        <div style={{ fontSize: 15, fontWeight: 800, color: C.navy, flex: 1 }}>{merchant}</div>
        <CopyBtn text={merchant} style={{ marginLeft: 0 }} />
      </div>}
      <div style={{ fontSize: 12, color: C.textLight, marginBottom: 6 }}>Copy each field one by one</div>
      {err && <div style={{ color: "#B91C1C", fontSize: 13 }}>{err}</div>}
      {!rows && !err && <div style={{ color: C.textLight, fontSize: 13 }}>Loading…</div>}
      {rows && rows.map(([l, v]) => <div key={l} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 0", borderTop: "1px solid #EEF1F6" }}>
        <div style={{ width: 130, flexShrink: 0, fontSize: 11, fontWeight: 700, color: C.textLight, textTransform: "uppercase", letterSpacing: ".04em", paddingTop: 2 }}>{l}</div>
        <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, color: v ? C.navy : "#C3CCDA", whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: l === "Further description" ? "ui-monospace,Menlo,Consolas,monospace" : undefined }}>{v || "—"}</div>
        {v ? <CopyBtn text={String(v)} style={{ marginLeft: 0 }} /> : null}
      </div>)}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <button style={ghost} onClick={onClose}>Close</button>
        <button style={btn(C.navy, "#fff")} onClick={() => { onDone(); onClose(); }}>Mark as done</button>
      </div>
    </div>
  </div>;
}

/** Opens an order's detail page in Order Tracking from another tab. */
export function stageOrderOpen(orderId) {
  sessionStorage.setItem("orderView", "detail");
  sessionStorage.setItem("orderSelected", JSON.stringify({ id: orderId }));
}
