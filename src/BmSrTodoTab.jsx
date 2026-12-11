/**
 * BM / SR To-Do List
 *
 * Admin (EMAX HR, Boon Theng, Sophia) assigns tasks to active SRs / Branch
 * Managers. The branch account completes them and uploads proof (screenshots),
 * then admin reviews the proof and approves or sends it back. Wingfei can see
 * every branch but cannot assign, upload or review.
 *
 * Storage: one key-value row (KEY) holding an array of tasks. Every change
 * re-reads the latest array first, so two people editing at once don't wipe
 * each other out. Screenshots go in the existing private "order-files" bucket
 * (same as order proof) under a `todo_<taskId>/` folder, so no new SQL needed.
 */
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { loadData, saveData } from "./storage/index.js";
import AlertPanel from "./AlertPanel.jsx";
import { uploadOrderFile, removeOrderFile, signOrderFiles } from "./storage/ordersApi.js";

export const BMSR_TODO_KEY = "emax_v5_bmsr_todos";
const CHANGED_EVENT = "bmsr-todo-changed";

export const BMSR_ADMIN_EMAILS = ["emaxhr@gmail.com", "sophiawsc9395@gmail.com", "boontheng2004@gmail.com"];
export const BMSR_VIEWER_EMAILS = ["wingfeii@gmail.com"];

// "admin" = assign + review, "viewer" = look only, "branch" = do the tasks.
export function bmsrRoleFor(email, hasBranch) {
  const e = (email || "").toLowerCase();
  if (BMSR_ADMIN_EMAILS.includes(e)) return "admin";
  if (BMSR_VIEWER_EMAILS.includes(e)) return "viewer";
  return hasBranch ? "branch" : "viewer";
}

export const NEW_SR_TITLE = "New SR – Introduce yourself";
export const NEW_SR_TARGET = 50;
export const DEFAULT_SR_MESSAGE = `Hai [Nama], apa khabar? 😊

Saya [Nama SR] dari EMAX Network. Saya kini bekerja sebagai Sales Executive di EMAX Network.

Syarikat kami fokus kepada pembiayaan telefon pintar melalui CCM. Jika anda memerlukan apa-apa bantuan, jangan segan untuk hubungi saya ya!

Kalau anda ada kawan atau saudara yang berminat, boleh rujuk kepada saya. Saya akan kongsikan komisen RM50 seunit jika kes CCM mereka diluluskan. 🙏

Terima kasih banyak-banyak!`;

// Ready-made "Other" tasks: staff must upload photo proof (at least 1).
export const PRESET_TASKS = {
  price:   { title: "Price Adjustment – Update price tag", todo: "Update the price tag for the price change, print it and put it on display. Then upload a photo of the printed price tag on display as proof." },
  newprod: { title: "New Product – Print price tag",       todo: "Print the price tag for the new product and put it on display. Then upload a photo of the printed price tag on display as proof." },
};

const STATUS = {
  todo:   { label: "To do",              tag: "o" },
  review: { label: "Waiting for review", tag: "" },
  done:   { label: "Approved",           tag: "g" },
  redo:   { label: "Needs redo",         tag: "r" },
};

const pretty = n => (n || "").toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const newId = () => "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const ini = n => (n || "?").split(" ").filter(Boolean).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const fmtDue = d => { if (!d) return "—"; const [y, m, dd] = d.split("-"); return `${dd}/${m}/${y}`; };
const todayStr = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
const isOpen = s => s === "todo" || s === "redo";
const needsProofCount = t => t.kind === "newsr" ? (t.target || NEW_SR_TARGET) : (t.proofType === "none" ? 0 : 1);

const WEEK = 7 * 86400000;
const approvedAt = t => Date.parse(t.reviewedAt || t.submittedAt || t.createdAt || "") || 0;
const isExpired = t => t.status === "done" && approvedAt(t) && Date.now() - approvedAt(t) > WEEK;

/** Note text: keeps line breaks (so 1. 2. 3. lists work) and makes links clickable. */
function NoteText({ text }) {
  const parts = String(text || "").split(/(https?:\/\/[^\s]+)/g);
  return <>{parts.map((p, i) => /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer" style={{ color: "#1F3A5F", wordBreak: "break-all" }}>{p}</a> : <span key={i}>{p}</span>)}</>;
}
/** In the note box, pressing Enter after "3. something" starts the next line with "4. ". */
function numberedEnter(e, value, setValue) {
  if (e.key !== "Enter" || e.shiftKey) return;
  const el = e.target, pos = el.selectionStart;
  const lineStart = value.lastIndexOf("\n", pos - 1) + 1;
  const m = value.slice(lineStart, pos).match(/^(\s*)(\d+)[.)]\s+(.*)$/);
  if (!m) return;
  e.preventDefault();
  if (!m[3].trim()) { setValue(value.slice(0, lineStart) + value.slice(pos)); return; } // empty numbered line + Enter ends the list
  const ins = "\n" + m[1] + (Number(m[2]) + 1) + ". ";
  // insertText edits the box natively (keeps the cursor and undo history, and fires onChange).
  if (!document.execCommand || !document.execCommand("insertText", false, ins)) setValue(value.slice(0, pos) + ins + value.slice(pos));
}

async function loadTasks() {
  const v = await loadData(BMSR_TODO_KEY);
  return Array.isArray(v) ? v : [];
}
function announce() { try { window.dispatchEvent(new Event(CHANGED_EVENT)); } catch {} }

/** Red-number badge count for a branch's side menu: tasks that are new (not yet opened), sent back, or overdue. */
export function useBmSrTodoBadge(branchId, enabled = true) {
  const [n, setN] = useState(0);
  const refresh = useCallback(async () => {
    if (!enabled || !branchId) { setN(0); return; }
    const all = await loadTasks();
    setN(all.filter(t => t.branch === branchId && isOpen(t.status) && (!t.seen || (t.due && t.due < todayStr()))).length);
  }, [branchId, enabled]);
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 60000);
    window.addEventListener(CHANGED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(id); window.removeEventListener(CHANGED_EVENT, refresh); window.removeEventListener("focus", refresh); };
  }, [refresh]);
  return n;
}

/** Small red number used in the side menus. */
export function TodoBadge({ n }) {
  if (!n) return null;
  return <span style={{ minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "#DC2626", color: "#fff", fontSize: 9.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, lineHeight: 1 }}>{n}</span>;
}

// Image → JPEG (max 1600px) so 50 screenshots don't eat Storage.
function compress(file) {
  return new Promise((res) => {
    if (!file.type || !file.type.startsWith("image/")) { res({ blob: file, name: file.name }); return; }
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const MAX = 1600; let { width: w, height: h } = img;
      if (w > MAX || h > MAX) { const s = MAX / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      c.toBlob(b => { URL.revokeObjectURL(url); res(b ? { blob: b, name: file.name.replace(/\.(png|jpe?g|webp|heic|heif)$/i, "") + ".jpg" } : { blob: file, name: file.name }); }, "image/jpeg", 0.75);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res({ blob: file, name: file.name }); };
    img.src = url;
  });
}

const CSS = `
.bst *{box-sizing:border-box}
.bst{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#111827;font-size:14px}
.bst .card{background:#fff;border:1px solid #E5E7EB;border-radius:12px;box-shadow:0 1px 2px rgba(17,24,39,.05)}
.bst .hd{display:flex;align-items:center;gap:10px;padding:22px 24px 0}.bst .hd h1{margin:0;font-size:20px;font-weight:800}.bst .sub{font-size:13px;color:#6B7280;margin-top:3px}
.bst .btn{padding:9px 15px;font-size:13.5px;font-weight:600;border-radius:8px;border:1px solid #D1D5DB;background:#fff;color:#111827;cursor:pointer;font-family:inherit;white-space:nowrap}
.bst .btn:disabled{opacity:.5;cursor:not-allowed}
.bst .btn.pri{background:#1F3A5F;border-color:#1F3A5F;color:#fff}.bst .btn.red{background:#fff;color:#991B1B;border-color:#FCA5A5}.bst .btn.sm{padding:6px 11px;font-size:13px}
.bst select,.bst input,.bst textarea{font-family:inherit;font-size:13.5px;color:#111827;border:1px solid #D1D5DB;border-radius:8px;padding:9px 11px;background:#fff;width:100%}
.bst .filters{display:flex;flex-wrap:wrap;gap:8px;padding:14px 24px}.bst .filters select,.bst .filters input{width:auto;flex:1 1 150px}
.bst table{width:100%;border-collapse:collapse}
.bst .tw{margin:0 24px 18px;border-radius:10px;overflow:hidden;border:1px solid #E5E7EB}
.bst th{text-align:left;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#fff;padding:13px 14px;background:linear-gradient(90deg,#0A1628,#14243F)}
.bst th:first-child,.bst td:first-child{padding-left:20px}.bst th:last-child,.bst td:last-child{padding-right:20px;text-align:right}
.bst td{padding:13px 14px;border-bottom:1px solid #EEF0F3;vertical-align:middle}.bst tbody tr:nth-child(even) td{background:#FAFBFC}.bst tbody tr:hover td{background:#F3F6FA}.bst tbody tr:last-child td{border-bottom:none}
.bst .tag{font-size:11px;font-weight:600;padding:2px 8px;border-radius:4px;border:1px solid #D1D5DB;background:#fff;color:#374151;white-space:nowrap;display:inline-block}
.bst .tag.o{background:#FFF4E5;border-color:#F0C27B;color:#9A5B00}.bst .tag.g{background:#ECFDF3;border-color:#A7E3BD;color:#157347}.bst .tag.r{background:#FEF2F2;border-color:#F5B5B5;color:#B91C1C}
.bst .pc{padding:16px 24px 4px}.bst .pch{display:flex;align-items:center;gap:9px;margin-bottom:10px}.bst .pch i{width:4px;height:15px;border-radius:2px;background:#1F3A5F}.bst .pch b{font-size:13px}
.bst .pill{font-size:12px;border:1px solid #E5E7EB;border-radius:20px;padding:2px 9px;color:#4B5563;background:#fff}
.bst .pg{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.bst .pcard{background:#fff;border:1px solid #E5E7EB;border-top:3px solid #CBD5E1;border-radius:10px;padding:12px 14px 11px;display:flex;flex-direction:column;gap:9px;cursor:pointer;box-shadow:0 1px 2px rgba(17,24,39,.04);text-align:left;font-family:inherit}
.bst .pcard.on{border-color:#1F3A5F;border-top-color:#1F3A5F;box-shadow:0 0 0 1.5px #1F3A5F}
.bst .pic{width:30px;height:30px;border-radius:8px;background:#F3F4F6;color:#4B5563;display:flex;align-items:center;justify-content:center;font-size:14px}
.bst .pl{font-size:9.5px;font-weight:700;color:#6B7280;text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px}.bst .pn{font-size:21px;font-weight:800;line-height:1}
.bst .who{display:flex;gap:11px;align-items:center}.bst .av{width:34px;height:34px;border-radius:50%;background:#E5E7EB;color:#4B5563;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.bst .nm{font-weight:600}.bst .mut{font-size:12px;color:#6B7280}
.bst .bar{height:6px;background:#E5E7EB;border-radius:3px;width:110px;overflow:hidden;margin-top:5px}.bst .bar i{display:block;height:100%;background:#1F3A5F}
.bst .note{display:flex;gap:9px;margin:10px 24px 0;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:8px;padding:10px 13px;font-size:13px;color:#4B5563}
.bst .empty{padding:36px 24px;text-align:center;color:#6B7280;font-size:13.5px}
.bst .mob{display:none}
.bst-ov{position:fixed;inset:0;background:rgba(17,24,39,.5);display:flex;align-items:center;justify-content:center;padding:16px;z-index:1000;font-family:Inter,system-ui,sans-serif;color:#111827;font-size:14px}
.bst-ov *{box-sizing:border-box}
.bst-dlg{background:#fff;border-radius:12px;width:100%;max-width:560px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(17,24,39,.25)}
.bst-ov .dh{padding:20px 22px 14px;border-bottom:1px solid #E5E7EB;flex-shrink:0}.bst-ov .dh b{font-size:16px}
.bst-ov .db{padding:2px 22px 18px;overflow:auto;flex:1}.bst-ov .df{padding:13px 22px;border-top:1px solid #E5E7EB;display:flex;justify-content:flex-end;gap:8px;background:#F9FAFB;border-radius:0 0 12px 12px;flex-shrink:0}
.bst-ov .lb{font-size:13px;font-weight:600;margin:16px 0 6px}.bst-ov .hint{font-size:12px;color:#6B7280;font-weight:400;margin-top:1px}.bst-ov .mut{font-size:12px;color:#6B7280}
.bst-ov select,.bst-ov input[type=date],.bst-ov input[type=text],.bst-ov textarea{font-family:inherit;font-size:13.5px;color:#111827;border:1px solid #D1D5DB;border-radius:8px;padding:9px 11px;background:#fff;width:100%}
.bst-ov .btn{padding:9px 15px;font-size:13.5px;font-weight:600;border-radius:8px;border:1px solid #D1D5DB;background:#fff;color:#111827;cursor:pointer;font-family:inherit;white-space:nowrap}
.bst-ov .btn:disabled{opacity:.5;cursor:not-allowed}.bst-ov .btn.pri{background:#1F3A5F;border-color:#1F3A5F;color:#fff}.bst-ov .btn.red{background:#fff;color:#991B1B;border-color:#FCA5A5}.bst-ov .btn.sm{padding:6px 11px;font-size:13px}
.bst-ov .tag{font-size:11px;font-weight:600;padding:2px 8px;border-radius:4px;border:1px solid #D1D5DB;background:#fff;color:#374151;white-space:nowrap;display:inline-block}
.bst-ov .tag.o{background:#FFF4E5;border-color:#F0C27B;color:#9A5B00}.bst-ov .tag.g{background:#ECFDF3;border-color:#A7E3BD;color:#157347}.bst-ov .tag.r{background:#FEF2F2;border-color:#F5B5B5;color:#B91C1C}
.bst-ov .msg{background:#F9FAFB;border:1px solid #E5E7EB;border-radius:8px;padding:12px 14px;font-size:13.5px;line-height:1.6;color:#374151;white-space:pre-wrap}
.bst-ov .note{display:flex;gap:9px;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:8px;padding:10px 13px;font-size:13px;color:#4B5563}
.bst-ov .cnt{display:flex;justify-content:space-between;font-size:12.5px;color:#4B5563;margin:4px 0 6px}
.bst-ov .bar{height:8px;background:#E5E7EB;border-radius:4px;overflow:hidden;width:100%}.bst-ov .bar i{display:block;height:100%;background:#1F3A5F}
.bst-ov .shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:8px;margin-top:8px}
.bst-ov .shot{position:relative;aspect-ratio:3/4;border:1px solid #E5E7EB;border-radius:8px;background:#F3F4F6 center/cover no-repeat;display:flex;align-items:flex-end;justify-content:center;font-size:11px;color:#6B7280;padding:4px;overflow:hidden}
.bst-ov .shot.img{cursor:zoom-in}.bst-ov .shot .n{background:rgba(255,255,255,.85);border-radius:4px;padding:0 4px;font-size:10.5px;color:#374151}
.bst-ov .add{border:1.5px dashed #9CA3AF;background:#fff;color:#4B5563;cursor:pointer;align-items:center;flex-direction:column;justify-content:center;line-height:1.35;font-weight:600;font-size:12px;text-align:center}
.bst-ov .x{position:absolute;top:3px;right:3px;width:18px;height:18px;border-radius:50%;background:#fff;border:1px solid #D1D5DB;font-size:11px;line-height:16px;text-align:center;color:#4B5563;cursor:pointer;padding:0}
.bst-ov .plist{border:1px solid #E5E7EB;border-radius:8px;max-height:230px;overflow:auto}
.bst-ov .prow{display:flex;gap:10px;align-items:center;padding:8px 11px;border-bottom:1px solid #F1F2F4;font-size:13.5px;cursor:pointer}.bst-ov .prow:last-child{border-bottom:none}
.bst-ov .prow input{width:auto;margin:0}
.bst-ov .tinfo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr)}
@media(max-width:520px){.bst-ov .tinfo{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.bst-ov .tinfo .br{grid-column:1/-1;order:3;border-left:0!important;border-top:1px solid #E5E7EB}}
.bst-lb{position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1100;display:flex;align-items:center;justify-content:center;padding:16px}
.bst-lb img{max-width:100%;max-height:88vh;border-radius:6px}
.bst-lb button{position:absolute;background:rgba(255,255,255,.15);border:none;color:#fff;font-size:22px;width:44px;height:44px;border-radius:22px;cursor:pointer}
@media(max-width:760px){
.bst .pc{padding:12px 16px 0}.bst .pg{grid-template-columns:1fr 1fr}.bst .tw{margin:0}.bst .dsk{display:none}.bst .mob{display:block}.bst .hd{padding:16px 16px 0}.bst .filters{padding-left:16px;padding-right:16px}.bst .note{margin:10px 16px 0}
.bst .row{padding:14px 16px;border-top:1px solid #E5E7EB;display:flex;gap:10px;align-items:center}.bst .row .meta{margin:7px 0 0 45px;font-size:12.5px;color:#4B5563;display:flex;flex-wrap:wrap;gap:3px 12px;align-items:center}
}`;

function titleParts(t) {
  if (t.kind === "other") return ["Other", "Task from admin"];
  const [a, b] = (t.title || "").split(" – ");
  return b ? [a, b] : ["Task", a];
}
function whatToDo(t) {
  if (t.kind === "newsr") return `Share the message below with ${t.target || NEW_SR_TARGET} different people from your contacts (WhatsApp), then upload one screenshot for each.`;
  if (PRESET_TASKS[t.kind]) return PRESET_TASKS[t.kind].todo;
  return t.remark || "";
}
function dueChip(t) {
  if (!isOpen(t.status) || !t.due) return null;
  const d = Math.round((new Date(t.due) - new Date(todayStr())) / 86400000);
  return d < 0 ? { text: `Overdue ${-d} day${d === -1 ? "" : "s"}`, late: true } : { text: d === 0 ? "Due today" : `Due in ${d} day${d === 1 ? "" : "s"}`, late: false };
}
/** Navy header: small task-type label, big title, status badge. */
function TaskHeader({ t, label }) {
  const [a, b] = titleParts(t);
  return <div style={{ background: "linear-gradient(90deg,#0A1628,#14243F)", color: "#fff", padding: "18px 22px", borderRadius: "12px 12px 0 0", flexShrink: 0 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
      <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".07em", opacity: .65 }}>{label || a}</span>
      <StatusTag s={t.status} />
    </div>
    <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.25, marginTop: 6 }}>{b}</div>
  </div>;
}
/** Staff / Branch / Due strip, then the highlighted "What to do" box and admin note. */
function TaskInfo({ t, branchMeta }) {
  const chip = dueChip(t);
  const k = { fontSize: 10.5, fontWeight: 700, color: "#6B7280", textTransform: "uppercase", letterSpacing: ".06em" };
  const cellS = (first) => ({ padding: "12px 14px", borderLeft: first ? 0 : "1px solid #E5E7EB", minWidth: 0 });
  const note = t.kind !== "newsr" && t.kind !== "other" && t.remark;
  return <>
    <div className="tinfo" style={{ marginTop: 16, border: "1px solid #E5E7EB", borderRadius: 10 }}>
      <div style={cellS(true)}><div style={k}>Staff</div><div style={{ marginTop: 8, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{t.staffName}</div><div style={{ fontSize: 12, color: "#6B7280" }}>{t.role}</div></div></div>
      <div className="br" style={cellS()}><div style={k}>Branch</div><div style={{ fontSize: 14, fontWeight: 700, marginTop: 8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={branchMeta?.[t.branch]?.name || t.branch}>{branchMeta?.[t.branch]?.name || t.branch}</div></div>
      <div style={cellS()}><div style={k}>Due date</div><div style={{ fontSize: 15, fontWeight: 700, marginTop: 8, color: chip?.late ? "#B91C1C" : "#111827" }}>{fmtDue(t.due)}</div>
        {chip && <span style={{ display: "inline-block", marginTop: 3, fontSize: 11, fontWeight: 600, padding: "1px 7px", borderRadius: 10, background: chip.late ? "#FEF2F2" : "#F3F4F6", color: chip.late ? "#B91C1C" : "#4B5563" }}>{chip.text}</span>}</div>
    </div>
    <div style={{ marginTop: 16, borderLeft: "4px solid #1F3A5F", background: "#F3F6FA", borderRadius: "0 8px 8px 0", padding: "12px 14px" }}>
      <div style={k}>What to do</div><div style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.55, color: "#1F2937", whiteSpace: "pre-wrap" }}>{whatToDo(t)}</div>
    </div>
    {note && <div style={{ marginTop: 12, fontSize: 13.5, color: "#374151" }}><div style={k}>Note from admin</div><div style={{ marginTop: 4, whiteSpace: "pre-wrap", lineHeight: 1.6 }}><NoteText text={t.remark} /></div></div>}
  </>;
}
function StatusTag({ s }) {
  const m = STATUS[s] || STATUS.todo;
  return <span className={"tag " + m.tag}>{m.label}</span>;
}
function Overlay({ onClose, children }) {
  return <div className="bst-ov" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="bst-dlg">{children}</div></div>;
}
function Lightbox({ items, index, onClose }) {
  const [i, setI] = useState(index);
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") setI(v => Math.min(items.length - 1, v + 1)); if (e.key === "ArrowLeft") setI(v => Math.max(0, v - 1)); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [items.length, onClose]);
  const it = items[i];
  return <div className="bst-lb" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    {it?.url && <img src={it.url} alt={`Screenshot ${i + 1}`} />}
    <button style={{ top: 14, right: 14 }} onClick={onClose}>×</button>
    {i > 0 && <button style={{ left: 14, top: "50%" }} onClick={() => setI(i - 1)}>‹</button>}
    {i < items.length - 1 && <button style={{ right: 14, top: "50%" }} onClick={() => setI(i + 1)}>›</button>}
    <div style={{ position: "absolute", bottom: 14, color: "#fff", fontSize: 13 }}>{i + 1} / {items.length}</div>
  </div>;
}

/** Thumbnail grid of a task's proofs (signed URLs), click to enlarge. */
function ProofGrid({ proofs, onRemove, addTile }) {
  const [signed, setSigned] = useState([]);
  const [lb, setLb] = useState(null);
  const key = proofs.map(p => p.path).join("|");
  useEffect(() => {
    let live = true;
    if (!proofs.length) { setSigned([]); return; }
    signOrderFiles(proofs).then(r => { if (live) setSigned(r); }).catch(() => {});
    return () => { live = false; };
  }, [key]);
  const items = proofs.map((p, i) => signed.find(s => s.path === p.path) || p);
  return <>
    <div className="shots">
      {addTile}
      {items.map((p, i) => <div key={p.path} className={"shot" + (p.url ? " img" : "")} style={p.url ? { backgroundImage: `url("${p.url}")` } : undefined} onClick={() => p.url && setLb(i)}>
        <span className="n">#{i + 1}</span>
        {onRemove && <button className="x" title="Remove" onClick={e => { e.stopPropagation(); onRemove(p); }}>×</button>}
      </div>)}
    </div>
    {lb !== null && <Lightbox items={items} index={lb} onClose={() => setLb(null)} />}
  </>;
}

/* ───────────────────────── Assign dialog ───────────────────────── */
function AssignDialog({ people, branchMeta, lockBranch, email, onClose, onSave }) {
  const [kind, setKind] = useState("newsr");
  const [picked, setPicked] = useState({});
  const [bf, setBf] = useState(lockBranch || "all");
  const [message, setMessage] = useState(DEFAULT_SR_MESSAGE);
  const [remark, setRemark] = useState("");
  const [proofType, setProofType] = useState("photo");
  const [due, setDue] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
  const [saving, setSaving] = useState(false);
  const branches = [...new Set(people.map(p => p.branch))];
  const shown = people.filter(p => bf === "all" || p.branch === bf);
  const count = Object.values(picked).filter(Boolean).length;
  // Ticks everyone matching the rule within the branch currently shown in the list.
  const setAll = (rule, val) => setPicked(prev => { const n = { ...prev }; shown.filter(rule).forEach(p => { n[p.id] = val; }); return n; });
  const preset = PRESET_TASKS[kind];
  const ok = count > 0 && due && (kind === "newsr" ? message.trim() : preset ? true : remark.trim());
  const submit = async () => {
    setSaving(true);
    const chosen = people.filter(p => picked[p.id]);
    await onSave(chosen.map(p => ({
      id: newId(), staffId: p.id, staffName: p.name, role: p.role, branch: p.branch,
      kind, title: kind === "newsr" ? NEW_SR_TITLE : preset ? preset.title : "Other",
      remark: kind === "newsr" ? "" : remark.trim(), message: kind === "newsr" ? message : "",
      target: kind === "newsr" ? NEW_SR_TARGET : 0, proofType: kind === "newsr" || preset ? "photo" : proofType,
      due, status: "todo", proofs: [], seen: false, reviewNote: "",
      createdAt: new Date().toISOString(), createdBy: email || "",
    })));
    setSaving(false);
  };
  return <Overlay onClose={onClose}>
    <div className="dh"><b>Assign task</b><div className="mut" style={{ marginTop: 3 }}>The staff member must complete it and upload proof.</div></div>
    <div className="db">
      <div className="lb">Staff<div className="hint">Active SRs and Branch Managers only. Tick more than one to give everyone the same task.</div></div>
      {!lockBranch && <select value={bf} onChange={e => setBf(e.target.value)} style={{ marginBottom: 8 }}><option value="all">All branches</option>{branches.map(b => <option key={b} value={b}>{branchMeta?.[b]?.name || b}</option>)}</select>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        <button type="button" className="btn sm" onClick={() => setAll(p => p.role === "Branch Manager", true)}>Select all BMs</button>
        <button type="button" className="btn sm" onClick={() => setAll(p => p.role === "SR", true)}>Select all SRs</button>
        <button type="button" className="btn sm" onClick={() => setAll(() => true, true)}>Select all</button>
        <button type="button" className="btn sm" onClick={() => setPicked({})}>Clear</button>
      </div>
      <div className="plist">
        {shown.length === 0 && <div className="mut" style={{ padding: 12 }}>No active staff found.</div>}
        {shown.map(p => <label key={p.id} className="prow"><input type="checkbox" checked={!!picked[p.id]} onChange={e => setPicked(s => ({ ...s, [p.id]: e.target.checked }))} /><span style={{ flex: 1 }}><b style={{ fontWeight: 600 }}>{p.name}</b> <span className="mut">· {p.role} · {branchMeta?.[p.branch]?.name || p.branch}</span></span></label>)}
      </div>
      <div className="mut" style={{ marginTop: 6 }}>{count} selected</div>
      <div className="lb">Task</div>
      <select value={kind} onChange={e => setKind(e.target.value)}><option value="newsr">{NEW_SR_TITLE}</option><option value="price">{PRESET_TASKS.price.title}</option><option value="newprod">{PRESET_TASKS.newprod.title}</option><option value="other">Other</option></select>
      {kind === "newsr" ? <>
        <div className="lb">What the staff must do<div className="hint">Share the message below with <b>{NEW_SR_TARGET} people</b> from their contacts, then upload one screenshot for each.</div></div>
        <div className="lb" style={{ marginTop: 6 }}>Sample message (Bahasa Melayu)<div className="hint">Staff can copy this. You can edit it for this task.</div></div>
        <textarea rows={11} value={message} onChange={e => setMessage(e.target.value)} />
      </> : preset ? <>
        <div className="lb">What the staff must do<div className="hint">{preset.todo}</div></div>
        <div className="lb">Note for staff (optional)<div className="hint">Which products or the new prices. You can number them 1. 2. 3.</div></div>
        <textarea rows={5} value={remark} onChange={e => setRemark(e.target.value)} onKeyDown={e => numberedEnter(e, remark, setRemark)} placeholder={"e.g.\n1. Samsung A16 – new price RM 599\n2. Redmi 17 – new price RM 649"} />
        <div className="hint" style={{ marginTop: 4 }}>Tip: type “1. ” and press Enter. The next number is added for you.</div>
        <div className="lb">Proof needed</div><div className="mut" style={{ fontSize: 13 }}>Photo of the printed price tag on display (required)</div>
      </> : <>
        <div className="lb">Admin remark<div className="hint">Tell the staff exactly what to do and what proof to upload.</div></div>
        <textarea rows={4} value={remark} onChange={e => setRemark(e.target.value)} onKeyDown={e => numberedEnter(e, remark, setRemark)} placeholder="e.g. Take a photo of the shop display and upload it." />
        <div className="lb">Proof needed</div>
        <select value={proofType} onChange={e => setProofType(e.target.value)}><option value="photo">Photo (proof)</option><option value="none">No proof (admin checks it is done)</option></select>
      </>}
      <div className="lb">Due date</div>
      <input type="date" value={due} min={todayStr()} onChange={e => setDue(e.target.value)} />
    </div>
    <div className="df"><button className="btn" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok || saving} onClick={submit}>{saving ? "Saving…" : count > 1 ? `Assign to ${count} staff` : "Assign task"}</button></div>
  </Overlay>;
}

/* ───────────────────────── Branch upload dialog ───────────────────────── */
function UploadDialog({ task, mutate, onClose, branchMeta }) {
  const t = task;
  const fileRef = useRef(null);
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);
  const target = needsProofCount(t);
  const done = t.proofs.length;
  const complete = done >= target;
  const locked = t.status === "review" || t.status === "done";

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const room = t.kind === "newsr" ? Math.max(0, target - done) : 20 - done;
    const use = files.slice(0, room);
    if (!use.length) { setBusy(t.kind === "newsr" ? "Already enough screenshots." : "Maximum proof photos reached."); setTimeout(() => setBusy(""), 2000); return; }
    const added = [];
    let failed = 0;
    for (let i = 0; i < use.length; i += 4) {
      setBusy(`Uploading ${Math.min(i + 4, use.length)} of ${use.length}…`);
      const batch = use.slice(i, i + 4);
      const res = await Promise.allSettled(batch.map(async f => { const c = await compress(f); return uploadOrderFile("todo_" + t.id, c.blob, c.name); }));
      res.forEach(r => { if (r.status === "fulfilled") added.push(r.value); else failed++; });
    }
    if (added.length) await mutate(list => list.map(x => x.id === t.id ? { ...x, proofs: [...x.proofs, ...added] } : x));
    setBusy(failed ? `${failed} file(s) failed to upload. Please try again.` : files.length > use.length ? `Only ${use.length} added (limit reached).` : "");
    if (fileRef.current) fileRef.current.value = "";
    if (failed || files.length > use.length) setTimeout(() => setBusy(""), 3500);
  };
  const removeOne = async (p) => {
    await mutate(list => list.map(x => x.id === t.id ? { ...x, proofs: x.proofs.filter(y => y.path !== p.path) } : x));
    removeOrderFile(p.path);
  };
  const submit = async () => {
    await mutate(list => list.map(x => x.id === t.id ? { ...x, status: "review", submittedAt: new Date().toISOString() } : x));
    onClose();
  };
  const copyMsg = async () => { try { await navigator.clipboard.writeText(t.message || DEFAULT_SR_MESSAGE); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} };
  const noProof = t.kind === "other" && t.proofType === "none";

  const addTile = !locked && !noProof && <div className="shot add" onClick={() => fileRef.current?.click()}>{t.kind === "newsr" ? <>+ Add<br />screenshots</> : <>+ Add<br />proof</>}</div>;
  return <Overlay onClose={onClose}>
    <TaskHeader t={t} />
    <div className="db" style={{ paddingTop: 0 }}>
      <TaskInfo t={t} branchMeta={branchMeta} />
      {t.status === "redo" && t.reviewNote && <div className="note" style={{ margin: "14px 0 0", background: "#FEF2F2", borderColor: "#FECACA", color: "#991B1B" }}><div><b>Admin note:</b> {t.reviewNote}</div></div>}
      {t.status === "review" && <div className="note" style={{ margin: "14px 0 0" }}><div>Submitted. Admin is checking your proof.</div></div>}
      {t.status === "done" && <div className="note" style={{ margin: "14px 0 0", background: "#ECFDF3", borderColor: "#A7E3BD", color: "#157347" }}><div>Approved. Thank you!</div></div>}
      {t.kind === "newsr" ? <>
        <div className="lb">Step 1 · Copy this message<div className="hint">Send it to {target} different people from your contacts (WhatsApp).</div></div>
        <div className="msg">{t.message || DEFAULT_SR_MESSAGE}</div>
        <div style={{ marginTop: 8 }}><button className="btn sm" onClick={copyMsg}>{copied ? "Copied ✓" : "Copy message"}</button></div>
        <div className="lb">Step 2 · Upload proof<div className="hint">One screenshot per person shared.</div></div>
        <div className="cnt"><span><b>{done}</b> of {target} uploaded</span><span>{Math.max(0, target - done)} more needed</span></div>
        <div className="bar"><i style={{ width: Math.min(100, done / target * 100) + "%" }} /></div>
      </> : <>
        {!noProof && <><div className="lb">Upload proof<div className="hint">{PRESET_TASKS[t.kind] ? "Photo of the printed price tag on display. At least 1 photo is needed." : "At least 1 photo is needed."}</div></div></>}
      </>}
      {!noProof && <ProofGrid proofs={t.proofs} onRemove={locked ? null : removeOne} addTile={addTile} />}
      <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: "none" }} onChange={e => addFiles(e.target.files)} />
      {busy && <div className="mut" style={{ marginTop: 10 }}>{busy}</div>}
    </div>
    <div className="df">
      <button className="btn" onClick={onClose}>{locked ? "Close" : "Cancel"}</button>
      {!locked && <button className="btn pri" disabled={!complete || !!busy.startsWith("Uploading")} onClick={submit}>{noProof ? "Mark as done" : t.status === "redo" ? "Fix & resubmit" : "Submit for review"}</button>}
    </div>
  </Overlay>;
}

/* ───────────────────────── Admin review / view dialog ───────────────────────── */
function ReviewDialog({ task, mutate, onClose, canReview, canDelete, branchMeta }) {
  const t = task;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (status) => {
    if (status === "redo" && !note.trim()) return;
    setBusy(true);
    await mutate(list => list.map(x => x.id === t.id ? { ...x, status, reviewNote: status === "redo" ? note.trim() : "", seen: status === "redo" ? false : x.seen, reviewedAt: new Date().toISOString() } : x));
    setBusy(false); onClose();
  };
  const del = async () => {
    if (!window.confirm(`Delete this task for ${t.staffName}? Uploaded proof will be removed too.`)) return;
    setBusy(true);
    await mutate(list => list.filter(x => x.id !== t.id));
    t.proofs.forEach(p => removeOrderFile(p.path));
    setBusy(false); onClose();
  };
  const target = needsProofCount(t);
  return <Overlay onClose={onClose}>
    <TaskHeader t={t} label={canReview && t.status === "review" ? "Review proof · " + titleParts(t)[0] : undefined} />
    <div className="db" style={{ paddingTop: 0 }}>
      <TaskInfo t={t} branchMeta={branchMeta} />
      {t.status === "redo" && t.reviewNote && <><div className="lb">Sent back with note</div><div className="msg">{t.reviewNote}</div></>}
      {t.proofs.length > 0 || target > 0 ? <>
        <div className="lb">{t.kind === "newsr" ? "Screenshots" : "Proof photos"}<div className="hint">{t.proofs.length}{target ? ` of ${target}` : ""} uploaded. Tap one to enlarge.</div></div>
        {target > 0 && <div className="bar"><i style={{ width: Math.min(100, t.proofs.length / target * 100) + "%" }} /></div>}
        <ProofGrid proofs={t.proofs} />
      </> : <div className="mut" style={{ marginTop: 12 }}>No proof needed for this task.</div>}
      {canReview && t.status === "review" && <><div className="lb">Remark<div className="hint">Required if you send it back.</div></div><textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Screenshots are blurry. Please upload again." /></>}
    </div>
    <div className="df">
      {canDelete && <button className="btn red" style={{ marginRight: "auto" }} disabled={busy} onClick={del}>Delete task</button>}
      {canReview && t.status === "review" ? <>
        <button className="btn red" disabled={busy || !note.trim()} onClick={() => decide("redo")}>Send back</button>
        <button className="btn pri" disabled={busy} onClick={() => decide("done")}>Approve</button>
      </> : <button className="btn" onClick={onClose}>Close</button>}
    </div>
  </Overlay>;
}

/* ───────────────────────── Page ───────────────────────── */
export default function BmSrTodoTab({ srList = [], branchMeta = {}, email = "", branchId = null, onClose }) {
  const role = bmsrRoleFor(email, !!branchId);
  const isAdmin = role === "admin", isBranch = role === "branch";
  const [tasks, setTasks] = useState(null);
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [bf, setBf] = useState("all");
  const [tf, setTf] = useState("all");
  const [dlg, setDlg] = useState(null); // {k:'add'} | {k:'open', id}
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);
  useEffect(() => { const f = () => setIsMobile(window.innerWidth <= 760); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  const reload = useCallback(async () => setTasks(await loadTasks()), []);
  useEffect(() => { reload(); const id = setInterval(reload, 60000); return () => clearInterval(id); }, [reload]);
  // Approved tasks disappear after 1 week. Everyone's list hides them; an admin's session also deletes them and their proof photos.
  useEffect(() => {
    if (!isAdmin || !tasks || !tasks.some(isExpired)) return;
    (async () => {
      const gone = [];
      const ok = await mutate(list => { list.filter(isExpired).forEach(t => gone.push(...t.proofs)); return list.filter(t => !isExpired(t)); });
      if (ok) gone.forEach(p => removeOrderFile(p.path));
    })();
  }, [tasks, isAdmin]);

  // Read-modify-write against the latest saved list so concurrent edits don't clobber each other.
  const mutate = useCallback(async (fn) => {
    const latest = await loadTasks();
    const next = fn(latest);
    const r = await saveData(BMSR_TODO_KEY, next);
    if (r && r.ok === false) { window.alert("Could not save. Please check your connection and try again."); return false; }
    setTasks(next); announce(); return true;
  }, []);

  // Everyone assignable: active SRs + each (non-director) branch manager.
  const people = useMemo(() => {
    const out = [];
    const bs = branchId ? [branchId] : Object.keys(branchMeta).filter(b => b !== "SDK");
    bs.forEach(b => {
      const m = branchMeta[b];
      if (!m?.manager || /director/i.test(m.mStatus || "")) return;
      out.push({ id: `BM_${b}`, name: pretty(m.manager), role: "Branch Manager", branch: b });
    });
    srList.filter(s => (!branchId || s.branch === branchId) && s.active !== false && !/resigned/i.test(s.status || "")).forEach(s => out.push({ id: s.id, name: pretty(s.canon), role: "SR", branch: s.branch }));
    const order = Object.keys(branchMeta);
    return out.sort((a, b) => order.indexOf(a.branch) - order.indexOf(b.branch) || (a.role === "SR") - (b.role === "SR") || a.name.localeCompare(b.name));
  }, [srList, branchMeta, branchId]);

  const base = useMemo(() => (tasks || []).filter(t => (!branchId || t.branch === branchId) && !isExpired(t)), [tasks, branchId]);
  const inTab = (t, k) => k === "all" || (k === "todo" ? isOpen(t.status) : t.status === k);
  const rows = base.filter(t => inTab(t, tab)
    && (bf === "all" || t.branch === bf)
    && (tf === "all" || t.kind === tf)
    && (!q.trim() || (t.staffName + " " + t.staffId + " " + (t.remark || "") + " " + (t.title || "")).toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const count = k => base.filter(t => inTab(t, k)).length;
  const overdueList = base.filter(t => isOpen(t.status) && t.due && t.due < todayStr()).sort((a, b) => a.due.localeCompare(b.due));
  const openTask = tasks && dlg?.k === "open" ? tasks.find(t => t.id === dlg.id) : null;

  const openRow = async (t) => {
    // The branch opening a task is what clears its red badge.
    if (isBranch && !t.seen) await mutate(l => l.map(x => x.id === t.id ? { ...x, seen: true } : x));
    setDlg({ k: "open", id: t.id });
  };

  const actionBtn = (t) => {
    if (isAdmin) return t.status === "review" ? <button className="btn sm pri" onClick={() => openRow(t)}>Review proof</button> : <button className="btn sm" onClick={() => openRow(t)}>View</button>;
    if (isBranch) return t.status === "done" || t.status === "review" ? <button className="btn sm" onClick={() => openRow(t)}>View</button> : <button className="btn sm pri" onClick={() => openRow(t)}>{t.status === "redo" ? "Fix & resubmit" : "Open task"}</button>;
    return <button className="btn sm" onClick={() => openRow(t)}>View</button>;
  };
  const prog = t => t.kind === "newsr"
    ? <><div className="mut">{t.proofs.length}/{t.target || NEW_SR_TARGET} screenshots</div><div className="bar"><i style={{ width: Math.min(100, t.proofs.length / (t.target || NEW_SR_TARGET) * 100) + "%" }} /></div></>
    : <div className="mut">{t.proofType === "none" ? "Admin task" : `${t.proofs.length} proof file${t.proofs.length === 1 ? "" : "s"}`}</div>;
  const overdue = t => isOpen(t.status) && t.due && t.due < todayStr();
  const dueEl = t => <span className="mut" style={{ fontSize: 13, color: overdue(t) ? "#B91C1C" : undefined, fontWeight: overdue(t) ? 600 : undefined }}>{fmtDue(t.due)}</span>;
  const taskLine = t => t.kind === "newsr" ? ["New SR", `Share to ${t.target || NEW_SR_TARGET} contacts`] : PRESET_TASKS[t.kind] ? [t.title.split(" – ")[0], (t.title.split(" – ")[1] || "") + (t.remark ? " · " + t.remark : "")] : ["Other", t.remark];

  const branchOpts = [...new Set((tasks || []).map(t => t.branch))];

  return <div className="bst">
    <style>{CSS}</style>
    <div className="card">
      <div className="hd">
        <div style={{ flex: 1 }}><h1>BM / SR To-Do List</h1></div>
        {isAdmin && <button className="btn pri" onClick={() => setDlg({ k: "add" })}>+ Assign task</button>}
        {onClose && <button className="btn" onClick={onClose}>Close</button>}
      </div>
      {overdueList.length > 0 && <div style={{ padding: isMobile ? "12px 16px 0" : "14px 24px 0" }}>
        <AlertPanel title="Overdue Tasks" color="#DC2626" orderHeader="Staff"
          items={overdueList.map(t => ({ key: t.id, title: t.staffName, sub: `${t.role} · ${branchMeta?.[t.branch]?.name || t.branch}`,
            days: Math.max(1, Math.round((new Date(todayStr()) - new Date(t.due)) / 86400000)),
            detail: `${t.title}${t.remark && t.kind !== "newsr" ? " (" + t.remark + ")" : ""} — was due ${fmtDue(t.due)}`, onClick: () => openRow(t) }))} />
      </div>}
      <div className="pc">
        <div className="pch"><i /><b>Task progress</b><span className="pill">{base.length} task{base.length !== 1 ? "s" : ""}</span></div>
        <div className="pg">{[["all", "All tasks", "☰"], ["todo", "To do", "○"], ["review", "Waiting for review", "⋯"], ["done", "Approved", "✓"]].map(([k, l, ic]) =>
          <button key={k} className={"pcard" + (tab === k ? " on" : "")} onClick={() => setTab(tab === k ? "all" : k)}>
            <div className="pic">{ic}</div><div><div className="pl">{l}</div><div className="pn" style={{ color: count(k) ? "#111827" : "#C3CCDA" }}>{count(k)}</div></div>
          </button>)}</div>
      </div>
      <div className="filters">
        <input placeholder="Search by name, ID or note" value={q} onChange={e => setQ(e.target.value)} />
        {!branchId && <select value={bf} onChange={e => setBf(e.target.value)}><option value="all">All branches</option>{branchOpts.map(b => <option key={b} value={b}>{b}</option>)}</select>}
        <select value={tf} onChange={e => setTf(e.target.value)}><option value="all">All tasks</option><option value="newsr">{NEW_SR_TITLE}</option><option value="price">{PRESET_TASKS.price.title}</option><option value="newprod">{PRESET_TASKS.newprod.title}</option><option value="other">Other</option></select>
      </div>
      {tasks === null ? <div className="empty">Loading…</div> : rows.length === 0 ? <div className="empty">{base.length ? "No tasks match this filter." : isAdmin ? "No tasks yet. Click “Assign task” to add one." : "No tasks yet."}</div> :
        !isMobile ? <div className="dsk"><div className="tw"><table><thead><tr><th>Staff</th><th>Task</th><th>Status</th><th>Due</th><th /></tr></thead><tbody>
          {rows.map(t => { const [a, b] = taskLine(t); return <tr key={t.id}>
            <td><div className="nm">{t.staffName}</div><div className="mut">{t.branch} · {t.role} · {t.staffId.replace(/^BM_/, "BM ")}</div></td>
            <td style={{ maxWidth: 240 }}><div className="nm">{a}</div><div className="mut" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b}</div></td>
            <td><StatusTag s={t.status} /></td><td>{dueEl(t)}</td><td>{actionBtn(t)}</td></tr>; })}
        </tbody></table></div></div>
        : <div className="mob">{rows.map(t => <div className="row" key={t.id}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="who"><div className="av">{ini(t.staffName)}</div><div><div className="nm">{t.staffName}</div><div className="mut">{t.role} · {t.branch}</div></div></div>
            <div className="meta"><span>{t.kind === "newsr" ? NEW_SR_TITLE : PRESET_TASKS[t.kind] ? t.title : "Other: " + t.remark.slice(0, 40)}</span><StatusTag s={t.status} /></div>
            <div className="meta">{t.kind === "newsr" && <span>{t.proofs.length}/{t.target || NEW_SR_TARGET} screenshots</span>}<span>Due {dueEl(t)}</span></div>
          </div>{actionBtn(t)}</div>)}</div>}
      <div style={{ height: 14 }} />
    </div>

    {dlg?.k === "add" && isAdmin && <AssignDialog people={people} branchMeta={branchMeta} lockBranch={branchId} email={email} onClose={() => setDlg(null)}
      onSave={async (list) => { const ok = await mutate(l => [...list, ...l]); if (ok) setDlg(null); }} />}
    {openTask && isBranch && <UploadDialog key={openTask.id} task={openTask} mutate={mutate} onClose={() => setDlg(null)} branchMeta={branchMeta} />}
    {openTask && !isBranch && <ReviewDialog key={openTask.id} task={openTask} mutate={mutate} onClose={() => setDlg(null)} canReview={isAdmin} canDelete={isAdmin} branchMeta={branchMeta} />}
  </div>;
}
