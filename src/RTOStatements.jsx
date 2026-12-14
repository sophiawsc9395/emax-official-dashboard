/**
 * Rent-to-Own: Rental Statement of Account (PDF) for every customer.
 * Visible to EMAX HR, Boon Theng and Sophia only (see canDownloadStatements).
 *
 * The PDF is drawn directly with jsPDF (vector text, small files, no CDN) and
 * the library is loaded only when someone clicks a download button.
 */
import { useState, useEffect, useMemo } from "react";
import { listCustomers, getPaymentsForCustomers } from "./storage/rtoApi.js";

export const STATEMENT_EMAILS = ["emaxhr@gmail.com", "boontheng2004@gmail.com", "sophiawsc9395@gmail.com"];
export const canDownloadStatements = (email) => STATEMENT_EMAILS.includes((email || "").toLowerCase());

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const BRANCH_ORDER = ["KM", "T1", "TW2", "TW1", "LD", "KB", "T5", "ITCC", "TENOM", "HQ"];
const fRM = (n = 0) => "RM " + (parseFloat(n) || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fDate = (s) => { if (!s) return "—"; const [y, m, d] = String(s).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const received = (amount, p) => p?.paid ? (p.amount || amount) : (p?.partialPayments || []).reduce((a, x) => a + (parseFloat(x.amount) || 0), 0);

function schedule(c) {
  const { autoDebitMonth, autoDebitYear, tenure, monthlyInstallment } = c;
  if (!autoDebitMonth || !autoDebitYear || !tenure || !monthlyInstallment) return [];
  const out = []; let m = parseInt(autoDebitMonth), y = parseInt(autoDebitYear);
  for (let i = 0; i < parseInt(tenure); i++) {
    out.push({ key: `${y}-${String(m).padStart(2, "0")}`, m, y, amount: parseFloat(monthlyInstallment) || 0 });
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Works out everything printed on one customer's statement. */
export function computeStatement(c, payments = {}, now = new Date()) {
  const sch = schedule(c);
  const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const rows = [], overdueMonths = [];
  let paidCount = 0, outstanding = 0, next = null;
  sch.forEach((s, i) => {
    const p = payments[s.key];
    const got = received(s.amount, p);
    const label = `${MS[s.m - 1]} ${s.y}`;
    if (p?.paid) {
      paidCount++;
      rows.push({ no: i + 1, label, date: fDate(p.date), status: "PAID", tone: "g" });
    } else {
      if (!next) next = `${MONTHS[s.m - 1]} ${s.y}`;
      const partials = p?.partialPayments || [];
      if (got > 0) {
        rows.push({ no: i + 1, label, date: fDate(partials[partials.length - 1]?.date), status: "PARTIAL PAID", sub: `Paid ${fRM(got)} · Balance ${fRM(Math.max(0, s.amount - got))}`, tone: "a" });
      } else if (s.key < curKey) {
        rows.push({ no: i + 1, label, date: "—", status: "OVERDUE", tone: "r" });
      }
      if (s.key < curKey) { overdueMonths.push(`${MONTHS[s.m - 1]} ${s.y}`); outstanding += Math.max(0, s.amount - got); }
    }
  });
  const tenure = sch.length;
  const completed = tenure > 0 && paidCount === tenure;
  const status = overdueMonths.length ? `OVERDUE (${overdueMonths.length} MONTH${overdueMonths.length > 1 ? "S" : ""})` : completed ? "COMPLETED" : "UP TO DATE";
  const tone = overdueMonths.length ? "r" : "g";
  const paidRows = rows.filter(r => r.tone === "g");
  let note;
  if (overdueMonths.length) {
    const span = overdueMonths.length > 3 ? `${overdueMonths[0]} to ${overdueMonths[overdueMonths.length - 1]}` : overdueMonths.join(", ");
    note = [`Rental payments for ${span} are outstanding as at the statement date.`, "Please settle the outstanding rental to keep the account up to date."];
  } else if (completed) note = ["All rental payments for the full rental tenure have been received.", "This rental account is fully settled."];
  else if (!paidRows.length) note = ["No rental payment has been received as at the statement date."];
  else note = [`All rental payments due up to the statement date have been received.`, "The rental account is up to date as at the statement date."];
  return {
    name: (c.name || "").toUpperCase(), memberId: c.memberId, branch: c.branch,
    date: `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`,
    tenure, period: sch.length ? `${MONTHS[sch[0].m - 1]} ${sch[0].y} – ${MONTHS[sch[sch.length - 1].m - 1]} ${sch[sch.length - 1].y}` : "—",
    rows, paidCount, remaining: tenure - paidCount, outstanding, next: next || "—", status, tone, note,
  };
}

const NAVY = [20, 58, 107], ZEBRA = [238, 243, 250], GREEN = [30, 123, 60], RED = [220, 38, 38], AMBER = [180, 83, 9], GREY = [122, 134, 153], INK = [27, 27, 27];
const TONE = { g: GREEN, r: RED, a: AMBER };

function drawStatement(doc, st) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), L = 44, R = W - 44;
  let y = 0;
  const topBar = () => { doc.setFillColor(...NAVY); doc.rect(0, 0, W, 13, "F"); };
  const newPage = () => {
    doc.addPage(); topBar(); y = 46;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
    doc.text(`Rental Statement of Account · ${st.name} (continued)`, L, y); y += 20;
  };
  const need = (h) => { if (y + h > H - 50) { newPage(); return true; } return false; };
  const tableHead = () => {
    doc.setFillColor(...NAVY); doc.rect(L, y, R - L, 24, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(255, 255, 255);
    [["No.", L + 12], ["Rental Month", L + 60], ["Payment Date", L + 190], ["Status", L + 320]].forEach(([t, x]) => doc.text(t, x, y + 16));
    y += 24;
  };

  topBar(); y = 52;
  doc.setFont("helvetica", "bold"); doc.setFontSize(23); doc.setTextColor(...NAVY); doc.text("EMAX NETWORK SDN BHD", L, y); y += 20;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor(...INK);
  ["Company No.: 1375885-X", "Lot 2, HM Penampang, Jalan Penampang Lama,", "88300 Kota Kinabalu, Sabah."].forEach(t => { doc.text(t, L, y); y += 14; });
  y += 4; doc.setDrawColor(...NAVY); doc.setLineWidth(1.4); doc.line(L, y, R, y); y += 28;
  doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(...NAVY); doc.text("RENTAL STATEMENT OF ACCOUNT", L, y); y += 26;
  doc.setFontSize(11);
  [["Customer Name", st.name], ["Statement Date", st.date], ["Rental Tenure", `${st.tenure} Months`], ["Rental Period", st.period]].forEach(([k, v]) => {
    doc.setFont("helvetica", "normal"); doc.setTextColor(...INK); doc.text(k, L, y);
    doc.setFont("helvetica", "bold"); doc.text(v, L + 150, y); y += 19;
  });
  y += 10;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY); doc.text("PAYMENT RECORD", L, y); y += 10;
  tableHead();
  if (!st.rows.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor(...GREY); doc.text("No payment has fallen due yet.", L + 12, y + 17); y += 26; }
  st.rows.forEach((r, i) => {
    const h = r.sub ? 34 : 24, ty = r.sub ? y + 14 : y + 16;
    if (need(h)) tableHead();
    if (i % 2 === 0) { doc.setFillColor(...ZEBRA); doc.rect(L, y, R - L, h, "F"); }
    doc.setFontSize(11); doc.setFont("helvetica", "normal"); doc.setTextColor(...INK);
    doc.text(String(r.no), L + 12, ty); doc.text(r.label, L + 60, ty); doc.text(r.date, L + 190, ty);
    doc.setFont("helvetica", "bold"); doc.setTextColor(...TONE[r.tone]); doc.text(r.status, L + 320, ty);
    if (r.sub) { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...INK); doc.text(r.sub, L + 320, ty + 12); }
    y += h;
  });
  y += 24; need(230);
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...NAVY); doc.text("ACCOUNT SUMMARY", L, y); y += 8;
  const sum = [["Total Rental Tenure", `${st.tenure} Months`], ["Rental Months Paid", `${st.paidCount} Months`], ["Remaining Rental Tenure", `${st.remaining} Months`],
    ["Outstanding Rental", st.outstanding > 0 ? fRM(st.outstanding) : "NIL"], ["Next Rental Month", st.next], ["Account Status", st.status]];
  sum.forEach(([k, v], i) => {
    doc.setDrawColor(225, 230, 238); doc.setLineWidth(0.6); doc.line(L, y + 24, R, y + 24);
    doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(k, L + 8, y + 16);
    doc.setFont("helvetica", "bold"); if (i === 5) doc.setTextColor(...TONE[st.tone]); else doc.setTextColor(...INK);
    if (i === 3 && st.outstanding > 0) doc.setTextColor(...RED);
    doc.text(v, L + 300, y + 16); y += 24;
  });
  y += 22; need(90);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor(...INK);
  st.note.forEach(t => doc.splitTextToSize(t, R - L).forEach(line => { doc.text(line, L, y); y += 15; }));
  y += 14;
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text("EMAX NETWORK SDN BHD", L, y); y += 15;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GREY); doc.text("This is a computer-generated statement. No signature is required.", L, y);
}

const safe = (s) => String(s || "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** items = [{customer, payments}] → one PDF, one statement per customer (new page each). */
export async function downloadStatements(items, filename) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const now = new Date();
  items.forEach((it, i) => { if (i) doc.addPage(); drawStatement(doc, computeStatement(it.customer, it.payments || {}, now)); });
  const one = items[0]?.customer;
  doc.save(filename || (items.length === 1 ? `Statement_${safe(one.memberId)}_${safe(one.name)}.pdf` : `Rental_Statements_${now.toISOString().slice(0, 10)}.pdf`));
}

/* ───────────────────────── Page (list + download) ───────────────────────── */
const C = { navy: "#0A1628", blue: "#1B3F72", surface: "#F7F9FC", border: "#E4EAF2", textLight: "#8A94A6" };
const DL = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>;
const btn = (pri, sm) => ({ padding: sm ? "6px 11px" : "9px 14px", fontSize: sm ? 12 : 12.5, fontWeight: 600, fontFamily: "Inter,sans-serif", borderRadius: 9, border: `1.5px solid ${pri ? C.navy : C.border}`, background: pri ? C.navy : "#fff", color: pri ? "#fff" : C.navy, cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center", whiteSpace: "nowrap" });
const fld = { padding: "9px 12px", border: `1.5px solid ${C.border}`, borderRadius: 10, fontSize: 12.5, fontFamily: "Inter,sans-serif", background: "#fff", flex: "1 1 160px", minWidth: 0 };
const TAG = { g: ["#DCFCE7", "#15803D"], r: ["#FEE2E2", "#DC2626"], b: ["#EEF1F7", "#1B3F72"] };
const tagEl = (t, text) => <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 9px", borderRadius: 4, background: TAG[t][0], color: TAG[t][1], whiteSpace: "nowrap", display: "inline-block" }}>{text}</span>;

export function StatementButton({ customer, payments, small = true, label = "Statement (PDF)" }) {
  const [busy, setBusy] = useState(false);
  return <button style={btn(false, small)} disabled={busy} onClick={async (e) => {
    e.stopPropagation(); setBusy(true);
    try { await downloadStatements([{ customer, payments }]); } catch (err) { alert("Could not create the statement: " + err.message); }
    setBusy(false);
  }}>{DL}{busy ? "Preparing…" : label}</button>;
}

export default function RTOStatementsPage({ branchMeta = {} }) {
  const [data, setData] = useState(null);
  const [q, setQ] = useState(""); const [br, setBr] = useState("ALL"); const [stf, setStf] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);
  useEffect(() => { const f = () => setIsMobile(window.innerWidth <= 760); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  useEffect(() => {
    listCustomers().then(async (cs) => {
      const by = await getPaymentsForCustomers(cs.map(c => c.id));
      setData(cs.map(c => ({ customer: c, payments: by[c.id] || {} })));
    });
  }, []);

  const items = useMemo(() => (data || []).map(d => ({ ...d, st: computeStatement(d.customer, d.payments) })), [data]);
  const rows = items.filter(d => (br === "ALL" || d.customer.branch === br)
    && (stf === "ALL" || (stf === "overdue" ? d.st.tone === "r" : stf === "done" ? d.st.status === "COMPLETED" : d.st.status === "UP TO DATE"))
    && (!q.trim() || `${d.customer.name} ${d.customer.memberId}`.toLowerCase().includes(q.trim().toLowerCase())));
  const branches = BRANCH_ORDER.filter(b => items.some(d => d.customer.branch === b)).concat([...new Set(items.map(d => d.customer.branch))].filter(b => !BRANCH_ORDER.includes(b)));
  const badge = (st) => st.tone === "r" ? tagEl("r", "Overdue · " + st.status.match(/\d+/)[0] + " mth" + (st.status.match(/\d+/)[0] > 1 ? "s" : "")) : st.status === "COMPLETED" ? tagEl("b", "Completed") : tagEl("g", "Up to date");
  const bar = (d) => <><div style={{ fontSize: 12.5 }}><b>{d.st.paidCount}</b> / {d.st.tenure} mths</div><div style={{ height: 5, background: C.border, borderRadius: 3, width: 90, marginTop: 5, overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: (d.st.tenure ? d.st.paidCount / d.st.tenure * 100 : 0) + "%", background: C.blue }} /></div></>;
  const downloadAll = async () => {
    if (!rows.length) return;
    if (rows.length > 60 && !window.confirm(`Create one PDF with ${rows.length} statements? This may take a moment.`)) return;
    setBusy(true);
    try { await downloadStatements(rows.map(d => ({ customer: d.customer, payments: d.payments }))); } catch (e) { alert("Could not create the PDF: " + e.message); }
    setBusy(false);
  };
  const th = { background: C.navy, color: "rgba(255,255,255,.8)", textAlign: "left", fontSize: 10, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", padding: "11px 14px", whiteSpace: "nowrap" };
  const td = { padding: "12px 14px", borderBottom: `1px solid ${C.border}`, verticalAlign: "middle" };

  return <div className="fade-in" style={{ fontFamily: "Inter,sans-serif", color: C.navy }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, paddingBottom: 16, marginBottom: 16, borderBottom: `1px solid ${C.border}` }}>
      <div><div style={{ fontSize: 19, fontWeight: 800 }}>Customer Statements</div>
        <div style={{ fontSize: 12, color: C.textLight, marginTop: 4 }}>{data ? `${items.length} customers on record · ` : ""}download a Rental Statement of Account for any customer</div></div>
      <button style={{ ...btn(true), opacity: busy || !rows.length ? .6 : 1 }} disabled={busy || !rows.length} onClick={downloadAll}>{DL}{busy ? "Preparing…" : `Download all (${rows.length}) as one PDF`}</button>
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
      <input style={fld} placeholder="Search by name or member ID" value={q} onChange={e => setQ(e.target.value)} />
      <select style={fld} value={br} onChange={e => setBr(e.target.value)}><option value="ALL">All branches</option>{branches.map(b => <option key={b} value={b}>{branchMeta[b]?.name || b}</option>)}</select>
      <select style={fld} value={stf} onChange={e => setStf(e.target.value)}><option value="ALL">All statuses</option><option value="ok">Up to date</option><option value="overdue">Overdue</option><option value="done">Completed</option></select>
    </div>
    {!data ? <div style={{ padding: 40, textAlign: "center", color: C.textLight, fontSize: 13 }}>Loading…</div>
      : !rows.length ? <div style={{ padding: 40, textAlign: "center", color: C.textLight, fontSize: 13 }}>No customers match.</div>
      : !isMobile ? <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 3px rgba(10,22,40,.06)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}><thead><tr>{["Customer", "Branch", "Tenure", "Paid", "Account status", ""].map((h, i) => <th key={i} style={{ ...th, textAlign: i === 5 ? "right" : "left" }}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((d, i) => <tr key={d.customer.id}>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff" }}><div style={{ fontWeight: 700 }}>{d.customer.name}</div><div style={{ fontSize: 11.5, color: C.textLight }}>{d.customer.memberId}</div></td>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff" }}>{d.customer.branch}</td>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff" }}>{d.st.tenure} months</td>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff" }}>{bar(d)}</td>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff" }}>{badge(d.st)}</td>
            <td style={{ ...td, background: i % 2 ? C.surface : "#fff", textAlign: "right" }}><StatementButton customer={d.customer} payments={d.payments} /></td></tr>)}</tbody></table>
      </div>
      : <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>{rows.map((d, i) => <div key={d.customer.id} style={{ padding: "13px 14px", borderTop: i ? `1px solid ${C.border}` : "none", display: "flex", gap: 10, alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700 }}>{d.customer.name}</div><div style={{ fontSize: 11.5, color: C.textLight }}>{d.customer.memberId} · {d.customer.branch} · {d.st.paidCount}/{d.st.tenure} mths</div><div style={{ marginTop: 6 }}>{badge(d.st)}</div></div>
        <StatementButton customer={d.customer} payments={d.payments} label="PDF" /></div>)}</div>}
  </div>;
}
