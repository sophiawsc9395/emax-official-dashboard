/**
 * Invoice engine — builds the EMAX TAX INVOICE (Aeon / JCL / Chailease / Cash)
 * as a flat list of drawing "ops" (text, lines, QR) laid out on a Letter page
 * (612 x 792 pt). The same ops feed BOTH the on-screen preview (SVG, real
 * selectable text) and the PDF (jsPDF, real text), so what Sophia checks is
 * exactly what gets posted.
 *
 * Positions / sizes / fonts were measured from the four sample invoices.
 * Arial -> Helvetica. Tahoma -> real Tahoma if /fonts/tahoma.ttf + tahomabd.ttf
 * exist in /public/fonts, otherwise Helvetica spaced out to Tahoma's width.
 */
import { loadData, saveData } from "./storage/index.js";
import qrcode from "qrcode-generator";

export const SOPHIA_EMAIL = "sophiawsc9395@gmail.com";
export const INVOICE_SETTINGS_KEY = "emax_v5_invoice_settings";   // numbering
export const INVOICE_PRODUCTS_KEY = "emax_v5_invoice_products";   // item list
export const SOPHIA_TODO_KEY = "emax_v5_sophia_todos";
export const INVOICE_CHANGED_EVENT = "invoice-data-changed";
export const WHATSAPP_NO = "601149595377";

export const PROCESSING_FEE = { Aeon: 50, JCL: 54 };
export const CHAILEASE_AGREEMENT_FEE = 108;
export const JCL_BILL_TO = ["JCL CREDIT LEASING SDN BHD", "15TH FLOOR, SUNWAY V2 TOWER,", "NO. 158, JALAN PEEL,", "SUNWAY VELOCITY", "55100 KUALA LUMPUR"];

const TAHOMA_K = 1.08; // Tahoma is ~8% wider than Helvetica/Arial

/* ───────────────────────── helpers ───────────────────────── */
const num = v => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return isNaN(n) ? 0 : n; };
export const money = n => (Math.round((n + Number.EPSILON) * 100) / 100).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const upper = s => String(s ?? "").trim().replace(/\s+/g, " ").toUpperCase();
export function fmtDate(s) {
  if (!s) return "";
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s);
}
export function yyMMOf(dateStr) {
  const m = String(dateStr || "").match(/^(\d{4})-(\d{2})/);
  if (m) return m[1].slice(2) + m[2];
  const d = new Date();
  return String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0");
}
export const invoiceNoFor = (yyMM, n) => `EM/IN-${yyMM}/${String(n).padStart(5, "0")}`;
function phoneIntl(raw) {
  const d = String(raw || "").replace(/[^\d+]/g, "");
  if (!d) return "";
  if (d.startsWith("+")) return d;
  if (d.startsWith("60")) return "+" + d;
  if (d.startsWith("0")) return "+60" + d.slice(1);
  return d;
}

const ONES = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
const TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
function words(n) {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " HUNDRED" + (n % 100 ? " " + words(n % 100) : "");
  if (n < 1e6) return words(Math.floor(n / 1000)) + " THOUSAND" + (n % 1000 ? " " + words(n % 1000) : "");
  return words(Math.floor(n / 1e6)) + " MILLION" + (n % 1e6 ? " " + words(n % 1e6) : "");
}
export function amountInWords(amount) {
  const total = Math.round(amount * 100);
  const rm = Math.floor(total / 100), sen = total % 100;
  let s = "RINGGIT MALAYSIA " + (rm ? words(rm) : "ZERO");
  if (sen) s += " AND " + words(sen) + " SEN";
  return s + " ONLY";
}

export function requestEInvoiceUrl(invoiceNo) {
  return `https://wa.me/${WHATSAPP_NO}?text=${encodeURIComponent(`I want to request e-Invoice for ${invoiceNo}`)}`;
}

/* ───────────────────────── text measuring (jsPDF) ───────────────────────── */
let _jspdfPromise = null;
const loadJsPdf = () => (_jspdfPromise ||= import("jspdf"));
async function makeMeasurer() {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  return (t, size, fam, bold) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.getTextWidth(t) * (fam === "T" ? TAHOMA_K : 1);
  };
}
function wrapText(text, maxW, size, fam, bold, measure) {
  const out = [];
  let line = "";
  for (const w of String(text).split(" ")) {
    const t = line ? line + " " + w : w;
    if (line && measure(t, size, fam, bold) > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/* ───────────────────────── Product list (AutoCount Excel) ───────────────────────── */
/** Reads the AutoCount "Inventory Physical Worksheet" export: item code in
 *  column A, description = first text cell after it. Repeated rows (one per
 *  branch location) collapse into one item. */
export async function parseProductExcel(arrayBuffer) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(arrayBuffer, { type: "array", dense: true });
  const rows = wb.SheetNames.flatMap(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, blankrows: false, defval: null }));
  const items = {};
  for (const r of rows) {
    const code = r[0];
    if (typeof code !== "string" && typeof code !== "number") continue;
    const c = String(code).trim();
    if (!c || !/^[A-Za-z0-9][A-Za-z0-9\-\/.+_]*$/.test(c)) continue;
    let desc = null;
    for (let i = 1; i < Math.min(r.length, 16); i++) {
      if (typeof r[i] === "string" && r[i].trim()) { desc = r[i].trim(); break; }
    }
    if (!desc) continue;
    if (!items[c]) items[c] = desc;
  }
  return items;
}

/** Finds an item code tolerant of case, spaces and dash/slash differences ("ip16 pro" = "IP16-PRO"). */
const codeKey = c => String(c || "").toUpperCase().replace(/[\s\-_/.]+/g, "");
export function lookupItem(items, code) {
  if (!code) return null;
  if (items[code]) return items[code];
  const k = codeKey(code);
  for (const key of Object.keys(items)) if (codeKey(key) === k) return items[key];
  return null;
}
function similarCodes(items, code) {
  const k = codeKey(code); if (k.length < 3) return [];
  return Object.keys(items).filter(x => { const y = codeKey(x); return y.includes(k) || k.includes(y); }).slice(0, 5);
}

export async function loadProducts() {
  const v = await loadData(INVOICE_PRODUCTS_KEY);
  return v && v.items ? v : { items: {}, count: 0, uploadedAt: null };
}
export async function saveProducts(items, by) {
  const value = { items, count: Object.keys(items).length, uploadedAt: new Date().toISOString(), uploadedBy: by || "" };
  const r = await saveData(INVOICE_PRODUCTS_KEY, value);
  window.dispatchEvent(new Event(INVOICE_CHANGED_EVENT));
  return r.ok ? value : null;
}

/* ───────────────────────── Numbering ───────────────────────── */
export async function loadInvoiceSettings() {
  const v = await loadData(INVOICE_SETTINGS_KEY);
  return v && typeof v === "object" ? { numbering: {}, ...v } : { numbering: {} };
}
export async function saveInvoiceSettings(s) {
  const r = await saveData(INVOICE_SETTINGS_KEY, s);
  window.dispatchEvent(new Event(INVOICE_CHANGED_EVENT));
  return r.ok;
}
/** Takes the next number for a month and advances the counter. */
export async function allocateInvoiceNumber(yyMM) {
  const s = await loadInvoiceSettings();
  const n = parseInt(s.numbering?.[yyMM], 10) || 1;
  s.numbering = { ...(s.numbering || {}), [yyMM]: n + 1 };
  const ok = await saveInvoiceSettings(s);
  if (!ok) throw new Error("Could not save invoice numbering");
  return { n, invoiceNo: invoiceNoFor(yyMM, n) };
}
/** Gives a number back if the very next one is still unused (post failed). */
export async function releaseInvoiceNumber(yyMM, n) {
  const s = await loadInvoiceSettings();
  if (parseInt(s.numbering?.[yyMM], 10) === n + 1) {
    s.numbering[yyMM] = n;
    await saveInvoiceSettings(s);
  }
}

/* ───────────────────────── Sophia's To-Do ───────────────────────── */
export async function loadSophiaTodos() {
  const v = await loadData(SOPHIA_TODO_KEY);
  return Array.isArray(v) ? v : [];
}
export async function mutateSophiaTodos(fn) {
  const cur = await loadSophiaTodos();
  const next = fn(cur);
  await saveData(SOPHIA_TODO_KEY, next);
  window.dispatchEvent(new Event(INVOICE_CHANGED_EVENT));
  return next;
}

/* ───────────────────────── Invoice build ───────────────────────── */
export function invoiceTypeOf(order) {
  if (order.orderType === "cash") return "CASH";
  const m = order.merchant;
  if (m === "Aeon") return "AEON";
  if (m === "JCL") return "JCL";
  if (m === "Chailease") return "CHAILEASE";
  return null;
}

/** Live values — corrections made on the Order itself win over the original
 *  Billing Request, same rule the Billing Request card already uses. */
function liveVal(order, bd, k) {
  const o = order[k];
  return o != null && o !== "" ? o : bd?.[k];
}

/**
 * @returns {Promise<{ok:boolean, errors:string[], warnings:string[], type, invoiceNo, ops, copyBlock, total}>}
 */
/** Rebuilds the main item description from a posted invoice's drawing ops (item 1 text lines in the Description column). */
export function itemDescFromOps(ops) {
  const out = []; let on = false;
  for (const o of ops || []) {
    if (o.k !== "t") continue;
    if (!on) { if (o.t === "1." && Math.abs(o.x - 50.9) < 0.5) on = true; continue; }
    if (Math.abs(o.x - 50.9) < 0.5 && /^\d+\.$/.test(o.t)) break;
    if (Math.abs(o.x - 100.1) < 0.5) { if (/^Serial No\.:/.test(o.t)) break; out.push(o.t); }
  }
  return out.join(" ").trim();
}
export async function buildInvoice({ order, products, invoiceNo, ignoreItemMissing = false, fallbackDesc = "" }) {
  const errors = [], warnings = [];
  let itemMissing = false;
  const bd = order.billingData;
  const type = invoiceTypeOf(order);
  if (!bd) errors.push("No Billing Request on this order yet.");
  if (!type) errors.push(`Unknown merchant "${order.merchant || "—"}" — cannot choose an invoice layout.`);
  if (errors.length) return { ok: false, errors, warnings };

  const items = products?.items || {};
  const itemCode = String(bd.itemCode || "").trim();
  let mainDesc = itemCode ? lookupItem(items, itemCode) : null;
  if (!itemCode) errors.push("Item Code is empty in the Billing Request.");
  else if (!mainDesc && ignoreItemMissing) { mainDesc = fallbackDesc || itemCode.toUpperCase(); warnings.push(`Item code "${itemCode}" is not in the Product List — ignored. ${fallbackDesc ? "The description is kept from the previously posted invoice." : "The item code is printed as the description."}`); }
  else if (!mainDesc) { itemMissing = true; errors.push(`Item code "${itemCode}" not found in the Product List (${Object.keys(items).length.toLocaleString()} items, uploaded ${products?.uploadedAt ? new Date(products.uploadedAt).toLocaleDateString("en-GB") : "never"}).${similarCodes(items, itemCode).length ? " Similar codes: " + similarCodes(items, itemCode).join(", ") + "." : " No similar code either — check the code typed in the Billing Request, or that the item exists in the AutoCount export."}`); }

  const isNA = v => /^(n\/?a|nil|none|no|-+|—|0)?$/i.test(String(v || "").trim());
  const rawGiftCode = String(bd.freeGiftItemCode || "").trim();
  const rawGiftName = String(bd.freeGiftItemName || "").trim();
  const giftCode = isNA(rawGiftCode) ? "" : rawGiftCode;
  const giftName = isNA(rawGiftName) ? "" : rawGiftName;
  // Several free gifts can be typed in one box: "FG00396 & FG00397", "FG00396, FG00397", "FG00396 + FG00397", "FG00396 FG00397".
  const splitMulti = v => String(v || "").split(/\s*(?:&|,|\+|;|\/|\band\b|\n)\s*/i).map(x => x.trim()).filter(Boolean);
  const gifts = []; // [{desc, code}]
  if (giftCode) {
    const parts = [];
    (lookupItem(items, giftCode) ? [giftCode] : splitMulti(giftCode)).forEach(pc => {
      const toks = pc.split(/\s+/).filter(Boolean);
      if (toks.length > 1 && !lookupItem(items, pc) && toks.every(t => lookupItem(items, t))) parts.push(...toks); else parts.push(pc);
    });
    parts.forEach(pc => {
      const d = lookupItem(items, pc);
      if (d) gifts.push({ desc: d, code: pc });
      else warnings.push(`Free gift item code "${pc}" not found in the Product List — invoice generated WITHOUT this free gift. Add it to the Excel or fix the code, then check again.`);
    });
    if (gifts.length > 1) warnings.push(`${gifts.length} free gifts read from "${rawGiftCode}".`);
  } else if (giftName) {
    gifts.push({ desc: giftName, code: "" });
    warnings.push("Free gift has a name but no item code — the typed name is used on the invoice.");
  } else if (rawGiftCode || rawGiftName) {
    warnings.push(`Free gift was filled as "${rawGiftCode || rawGiftName}" — Free Gift not found, invoice generated WITHOUT a free gift.`);
  }

  // Cash orders have no "Cash Price on Listing" — the Retail Price on the order is the unit price.
  const price = type === "CASH"
    ? (num(order.retailPrice) || num(bd.cashPriceOnListing) || num(order.financePrice))
    : (num(bd.cashPriceOnListing) || num(order.financePrice));
  if (!(price > 0)) errors.push(type === "CASH" ? "Retail Price is empty / zero on this cash order." : "Cash Price on Listing is empty / zero.");

  const customerName = upper(bd.customerFullName || order.customerName);
  const addrParts = [bd.customerAddress, [bd.customerPostCode, bd.customerCity].filter(Boolean).join(" ")].filter(Boolean).map(upper);
  const agreementNo = String(liveVal(order, bd, "agreementNumber") || "").trim();
  const stamping = num(liveVal(order, bd, "stampingFee"));
  const deposit = num(liveVal(order, bd, "deposit"));
  const monthly = num(liveVal(order, bd, "monthlyInstallment"));
  const serial = String(bd.imeiSerial || "").trim();
  // A serial can itself contain "/" or spaces (e.g. "73670/CEAGDF6SP35247"), so with ONE gift the whole text is its serial.
  // With several gifts, serials are split only on & , + ; or new lines.
  const rawGiftSerial = String(bd.freeGiftSerialNo || "").trim();
  const giftSerials = gifts.length && !isNA(rawGiftSerial)
    ? (gifts.length > 1 ? rawGiftSerial.split(/\s*(?:&|,|\+|;|\n)\s*/).map(x => x.trim()).filter(Boolean) : [rawGiftSerial])
    : [];
  if (gifts.length > 1 && giftSerials.length === 1 && String(bd.freeGiftSerialNo).trim() !== "") warnings.push("Several free gifts but only one Free Gift Serial No. — it is printed under the first gift.");

  if (!customerName) errors.push("Customer name is empty.");
  if ((type === "AEON" || type === "JCL" || type === "CHAILEASE") && !agreementNo) errors.push("Agreement No. / Case ID No. is empty on the order.");
  if (type === "JCL" && !bd.customerIC) warnings.push("Customer IC is empty (shown as NRIC NO on the JCL invoice).");
  if (!serial) warnings.push("IMEI / Serial No. is empty.");
  if (errors.length) return { ok: false, errors, warnings, itemMissing };

  const measure = await makeMeasurer();
  const ops = [];
  const T = (x, y, size, t, o = {}) => ops.push({ k: "t", x, y, s: size, f: o.f || "T", b: !!o.b, a: o.a || "l", t });
  const L = (x1, y1, x2, y2, w = 0.75) => ops.push({ k: "l", x1, y1, x2, y2, w });
  const R = (x, y, w, h) => ops.push({ k: "r", x, y, w, h });

  /* ── header ── */
  T(202.6, 38.8, 13.9, "EMAX NETWORK SDN BHD ", { f: "A", b: true });
  T(390, 38.8, 7.9, "(202001019565)", { f: "A" });
  T(325.35, 51.3, 10, "LOT NO.2, HM PENAMPANG,", { f: "A", a: "c" });
  T(325.35, 62.8, 10, "KG PELUDUK, JALAN PENAMPANG LAMA,", { f: "A", a: "c" });
  T(325.35, 74.3, 10, "PENAMPANG, SABAH.", { f: "A", a: "c" });
  L(39.6, 99.8, 583.9, 99.8);
  T(264, 116, 14, "TAX  INVOICE", { b: true });
  T(430.4, 116.3, 10, "No.", { b: true });
  T(455, 115.6, 10, ":", { b: true });
  const invNoShown = invoiceNo || "EM/IN-0000/00000";
  T(469.4, 116.3, 10, invNoShown, { b: true });

  /* ── customer box ── */
  let nameLine, addrLines, tel;
  if (type === "JCL") {
    nameLine = JCL_BILL_TO[0];
    addrLines = JCL_BILL_TO.slice(1);
    tel = "";
  } else {
    nameLine = customerName;
    addrLines = [];
    addrParts.forEach(p => wrapText(p, 262, 10, "T", false, measure).forEach(l => addrLines.push(l)));
    addrLines = addrLines.slice(0, 4);
    tel = phoneIntl(bd.customerHP);
  }
  T(54.7, 139.8, 10, nameLine);
  addrLines.forEach((l, i) => T(54.7, 166.3 + i * 14.85, 10, l));
  const telY = Math.max(221.6, 166.3 + (addrLines.length - 1) * 14.85 + 15);
  const dy = telY - 221.6;
  T(54.7, telY, 10, tel ? "TEL : " + tel : "TEL :");
  T(208.8, telY, 10, "FAX :");
  // corner brackets
  L(45.4, 126.2, 66.2, 126.2); L(46.1, 126.2, 46.1, 142); L(350.6, 126.2, 350.6, 142); L(326.2, 126.2, 351.4, 126.2);
  L(351.4, 210.9 + dy, 351.4, 229.6 + dy); L(326.2, 229.5 + dy, 351.4, 229.5 + dy); L(45.4, 229.5 + dy, 67, 229.5 + dy); L(46.1, 212.3 + dy, 46.1, 228.9 + dy);

  /* ── right block ── */
  const rb = [["Your Ref.", 141.2, ""], ["Our D/O No.", 160.5, ""], ["Terms", 179.9, "C.O.D."], ["Date", 197.9, fmtDate(bd.billingDate) || fmtDate(new Date().toISOString().slice(0, 10))]];
  rb.forEach(([lab, y, v]) => { T(395.3, y, 10, lab); T(455.1, y, 10, ":"); if (v) T(469.4, y, 10, v); });
  T(395.3, 217.2, 10, "Page"); T(455.1, 217.2, 10, ":"); T(468.7, 217.7, 9.8, "1 of 1");

  /* ── item table ── */
  L(39.6, 241.7 + dy, 583.9, 241.7 + dy); L(39.6, 270.8 + dy, 583.9, 270.8 + dy);
  const th = 251.5 + dy;
  T(45, th, 9, "Item"); T(74.6, th, 9, "Tax"); T(71.4, th + 10.8, 9, "Code"); T(188.1, th, 9, "Description"); T(340.1, th, 9, "Qty"); T(381.4, th, 9, "UOM");
  T(448.2, th, 9, "U/ Price"); T(487.3, th, 9, "Disc."); T(561.8, th, 9, "Total"); T(467, th + 13.8, 9, "RM"); T(569.2, th + 13.8, 9, "RM");

  let y = 282.7 + dy;
  const itemRow = (no, desc, unit, serialNo) => {
    T(50.9, y, 9, no + "."); T(344.6, y, 9, "1"); T(380.7, y, 9, "UNIT");
    T(479.5, y, 9, money(unit), { a: "r" }); T(581.8, y, 9, money(unit), { a: "r" });
    wrapText(upper(desc), 232, 9, "T", false, measure).forEach((l, i) => { T(100.1, y + i * 10.8, 9, l); if (i) y += 10.8; });
    y += 13.1;
    if (serialNo) { T(100.1, y, 9, "Serial No.: " + serialNo); }
    return !!serialNo;
  };
  itemRow(1, mainDesc, price, serial || "");
  let hadSerial = !!serial;
  gifts.forEach((g, gi) => {
    y += hadSerial ? 15 : 2;
    hadSerial = itemRow(2 + gi, g.desc, 0, giftSerials[gi] || "");
  });
  if (!hadSerial) y -= 0; // no serial line printed — block starts right after

  /* ── description extras (Arial 10, value column) ── */
  let y2 = y + 15.5;
  const col = type === "AEON" ? 243.4 : 207.4;
  const lines = []; // [label,value] | null (blank) | {raw}
  const copy = []; // same, for the AutoCount copy block
  const rm2 = n => "RM " + money(n);
  if (type === "AEON") {
    lines.push(["AEON AGREEMENT NO.", agreementNo], null, ...(deposit > 0 ? [["DEPOSIT", rm2(deposit)]] : []), ["PROCESSING FEE", rm2(PROCESSING_FEE.Aeon)], ["STAMPING FEE", rm2(stamping)]);
    if (monthly > 0) lines.push(["MONTHLY INSTALLMENT", rm2(monthly)]); // Aeon: printed on the invoice and in the copy block
  } else if (type === "JCL") {
    lines.push(["CUSTOMER NAME", customerName], ["NRIC NO", String(bd.customerIC || "").replace(/-/g, "")], ["NO. HP", String(bd.customerHP || "")], null, ["CASE ID", agreementNo], null, ...(deposit > 0 ? [["DEPOSIT", rm2(deposit)]] : []), ["PROCESSING FEE", rm2(PROCESSING_FEE.JCL)], ["STAMPING FEE", rm2(stamping)]);
  } else if (type === "CHAILEASE") {
    lines.push({ raw: `CASE NUMBER: ${agreementNo}` }, null, { raw: `AGREEMENT FEE: RM ${CHAILEASE_AGREEMENT_FEE}` });
    if (deposit > 0) lines.push({ raw: `DEPOSIT: ${rm2(deposit)}` });
  } else if (type === "CASH" && deposit > 0) {
    lines.push({ raw: `DEPOSIT : ${rm2(deposit)}` });
  }
  lines.forEach(ln => {
    if (ln === null) { y2 += 11.5; return; }
    if (ln.raw) T(99.4, y2, 10, ln.raw, { f: "A" });
    else { T(99.4, y2, 10, ln[0], { f: "A" }); T(col, y2, 10, ": " + ln[1], { f: "A" }); }
    y2 += 11.5;
  });
  // AutoCount "Further Description" block (adds Monthly Installment for financing)
  {
    const fin = type !== "CASH";
    const labeled = lines.filter(l => l && !l.raw);
    const maxLen = Math.max(0, ...labeled.map(l => l[0].length), fin ? "MONTHLY INSTALLMENT".length : 0);
    const stop = (Math.floor(maxLen / 8) + 1) * 8;
    const tabs = lab => "\t".repeat(Math.max(1, Math.ceil((stop - lab.length) / 8)));
    const out = [];
    lines.forEach(ln => {
      if (ln === null) out.push("");
      else if (ln.raw) out.push(ln.raw);
      else out.push(ln[0] + tabs(ln[0]) + ": " + ln[1]);
    });
    if (fin && type !== "CHAILEASE" && type !== "AEON" && monthly > 0) {
      out.push("MONTHLY INSTALLMENT" + tabs("MONTHLY INSTALLMENT") + ": " + rm2(monthly));
    } else if (fin && type !== "CHAILEASE" && !(type === "AEON" && monthly > 0)) warnings.push("Monthly Installment is empty — it will not be in the AutoCount copy block.");
    copy.push(...out);
  }

  /* ── totals ── */
  L(40.3, 545.3, 584.6, 545.3);
  const wl = wrapText(amountInWords(price), 302, 9, "T", false, measure);
  wl.forEach((l, i) => T(43.9, 559.3 + i * 10.8, 9, l));
  const box = (yy, h) => { R(497.5, yy, 0.8, h); R(583.2, yy, 0.7, h); R(497.5, yy, 86.4, 0.8); R(497.5, yy + h - 0.8, 86.4, 0.8); };
  box(551.7, 14.8); box(570.8, 14.8); box(592.1, 14.7);
  T(495.3, 561.5, 9, "Sub Total (Excluding GST)", { b: true, a: "r" }); T(581.8, 563, 9.8, money(price), { b: true, a: "r" });
  T(495.3, 580.6, 9, "Tax @ 0% on 0.00", { b: true, a: "r" }); T(581.8, 582.1, 9.8, "0.00", { b: true, a: "r" });
  T(495.3, 601.8, 9, "Total (Inclusive of GST)", { b: true, a: "r" }); T(581.8, 603.3, 9.8, money(price), { b: true, a: "r" });

  /* ── footer ── */
  L(40.3, 637.1, 584.6, 637.1);
  T(41.8, 649.1, 8, "Notes :", { f: "A" });
  T(296.6, 654.5, 9, "GST Summary", { b: true }); T(454.3, 654.5, 9, "Amount(RM)", { b: true }); T(545.6, 654.5, 9, "Tax(RM)", { b: true });
  T(41.8, 658.3, 8, "1. All cheques should be crossed and made payable to", { f: "A" });
  T(49.7, 669, 8, "EMAX NETWORK SDN. BHD.  PBB: 3217607733", { f: "A" });
  T(41.8, 685.6, 8, "2. Goods sold are neither returnable nor refundable.", { f: "A" });
  T(46.8, 725.6, 8, "This is a computer generated invoice, no signature is required.", { f: "A" });
  ops.push({ k: "qr", x: 306.1, y: 677.9, size: 72, url: requestEInvoiceUrl(invNoShown) });
  T(342.1, 759.6, 8.2, "Scan to Request e-Invoice", { b: true, a: "c" });
  L(45.4, 750.6, 217.4, 750.6); L(410.4, 750.6, 582.5, 750.6);
  T(83.1, 764.7, 9, "Authorised Signature", { b: true }); T(462.3, 764.7, 9, "Received By", { b: true });

  return { ok: true, errors, warnings, type, invoiceNo: invNoShown, ops, copyBlock: copy.join("\n"), total: price, gifts: gifts.map((g, i) => ({ code: g.code, desc: g.desc, serial: giftSerials[i] || "" })) };
}

/** Same invoice, different number (used when the real number is allocated at Post). */
export function withInvoiceNo(inv, invoiceNo) {
  const ops = inv.ops.map(o => {
    if (o.k === "t" && o.t === inv.invoiceNo && o.b && o.x === 469.4) return { ...o, t: invoiceNo };
    if (o.k === "qr") return { ...o, url: requestEInvoiceUrl(invoiceNo) };
    return o;
  });
  return { ...inv, ops, invoiceNo };
}

/* ───────────────────────── QR modules ───────────────────────── */
export function qrModules(url) {
  const q = qrcode(0, "M");
  q.addData(url);
  q.make();
  const n = q.getModuleCount();
  const rows = [];
  for (let r = 0; r < n; r++) {
    const runs = [];
    let s = null;
    for (let c = 0; c <= n; c++) {
      const on = c < n && q.isDark(r, c);
      if (on && s === null) s = c;
      if (!on && s !== null) { runs.push([s, c - s]); s = null; }
    }
    rows.push(runs);
  }
  return { n, rows };
}

/* ───────────────────────── PDF ───────────────────────── */
async function tryEmbedTahoma(doc) {
  try {
    const get = async f => {
      const r = await fetch(f, { cache: "force-cache" });
      if (!r.ok || !(r.headers.get("content-type") || "").match(/font|octet|ttf/i)) return null;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.length < 10000) return null;
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const [reg, bold] = await Promise.all([get("/fonts/tahoma.ttf"), get("/fonts/tahomabd.ttf")]);
    if (!reg || !bold) return false;
    doc.addFileToVFS("tahoma.ttf", reg); doc.addFont("tahoma.ttf", "Tahoma", "normal");
    doc.addFileToVFS("tahomabd.ttf", bold); doc.addFont("tahomabd.ttf", "Tahoma", "bold");
    return true;
  } catch { return false; }
}

export async function renderInvoicePdf(ops, invoiceNo = "") {
  const { jsPDF } = await loadJsPdf();
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true });
  doc.setProperties({ title: invoiceNo || "Tax Invoice", subject: "Tax Invoice", author: "EMAX NETWORK SDN BHD", creator: "EMAX NETWORK SDN BHD" });
  const realTahoma = await tryEmbedTahoma(doc);
  doc.setLineWidth(0.75);
  for (const o of ops) {
    if (o.k === "l") { doc.setLineWidth(o.w); doc.setDrawColor(0); doc.line(o.x1, o.y1, o.x2, o.y2); }
    else if (o.k === "r") { doc.setFillColor(0); doc.rect(o.x, o.y, o.w, o.h, "F"); }
    else if (o.k === "qr") {
      const { n, rows } = qrModules(o.url);
      const c = o.size / n;
      doc.setFillColor(0);
      rows.forEach((runs, r) => runs.forEach(([s, len]) => doc.rect(o.x + s * c, o.y + r * c, len * c + 0.1, c + 0.1, "F")));
    } else if (o.k === "t") {
      const tahoma = o.f === "T";
      if (tahoma && realTahoma) doc.setFont("Tahoma", o.b ? "bold" : "normal");
      else doc.setFont("helvetica", o.b ? "bold" : "normal");
      doc.setFontSize(o.s);
      let cs = 0;
      if (tahoma && !realTahoma && o.t.length > 1) cs = (doc.getTextWidth(o.t) * (TAHOMA_K - 1)) / o.t.length;
      const w = doc.getTextWidth(o.t) + cs * o.t.length;
      const x = o.a === "r" ? o.x - w : o.a === "c" ? o.x - w / 2 : o.x;
      doc.text(o.t, x, o.y, cs ? { charSpace: cs } : undefined);
    }
  }
  return hidePdfProducer(doc, invoiceNo);
}

/** Replaces the "Producer (jsPDF x.y.z)" file property with the company name
 *  (same byte length, so the PDF stays valid) and sets title / author. */
function hidePdfProducer(doc, invoiceNo) {
  const buf = new Uint8Array(doc.output("arraybuffer"));
  let txt = "";
  for (let i = 0; i < buf.length; i += 0x8000) txt += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const m = txt.match(/\/Producer \((jsPDF[^)]*)\)/);
  if (m) {
    const label = m[1].length >= 20 ? "EMAX NETWORK SDN BHD" : m[1].length >= 12 ? "EMAX NETWORK" : "EMAX";
    const name = label.padEnd(m[1].length, " ");
    const at = m.index + "/Producer (".length;
    for (let i = 0; i < name.length; i++) buf[at + i] = name.charCodeAt(i);
  }
  return new Blob([buf], { type: "application/pdf" });
}

/** File name = the invoice number ("/" is not allowed in file names, so EM/IN-2612/00155 becomes EM_IN-2612_00155.pdf). */
export const invoiceFileName = (invoiceNo) => String(invoiceNo || "invoice").replace(/[\/\\]+/g, "_") + ".pdf";

export async function pdfFileFor(ops, invoiceNo) {
  const blob = await renderInvoicePdf(ops, invoiceNo);
  const name = invoiceFileName(invoiceNo);
  return new File([blob], name, { type: "application/pdf" });
}

/* ───────── Chailease applications: auto-cancel "Pending Customer Submission" after 7 days ───────── */
const CHAILEASE_APPS_KEY = "emax_v5_chailease_applications";
export const AUTO_CANCEL_REMARK = "Customer didn't complete eKYC. Please reapply.";
export async function autoCancelStalePending() {
  const list = await loadData(CHAILEASE_APPS_KEY);
  if (!Array.isArray(list)) return 0;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const enteredOn = a => {
    const h = [...(a.history || [])].reverse().find(x => x.step === 7);
    // Cases bulk-moved from "Submitted to Chailease": count from their original submission date.
    if (h?.note === "Moved to Pending Customer Submission") {
      const firstSub = (a.history || []).find(x => x.step === 2)?.date;
      const orig = [a.submittedToChaileaseDate, firstSub].filter(Boolean).sort()[0];
      if (orig) return orig < h.date ? orig : h.date;
    }
    return h?.date || a.submittedAt?.slice(0, 10) || null;
  };
  const stale = list.filter(a => a.step === 7 && enteredOn(a) && Math.round((today - new Date(enteredOn(a) + "T00:00:00")) / 86400000) > 7);
  if (!stale.length) return 0;
  const ids = new Set(stale.map(a => a.id));
  const d = new Date().toISOString().split("T")[0], t = new Date().toTimeString().slice(0, 5);
  const next = list.map(a => ids.has(a.id) ? { ...a, step: 8, cancelledDate: d, cancelRemark: AUTO_CANCEL_REMARK, history: [...(a.history || []), { step: 8, date: d, time: t, note: `Auto-cancelled (over 7 days pending customer submission): ${AUTO_CANCEL_REMARK}` }] } : a);
  const r = await saveData(CHAILEASE_APPS_KEY, next);
  return r?.ok ? stale.length : 0;
}
