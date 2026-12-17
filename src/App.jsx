// ============================================================
// EMAX NETWORK SDN BHD — Sales Performance Dashboard
// Enterprise Analytics Platform
// ============================================================
import { useState, useEffect, useMemo, useRef, Fragment } from "react";
import { TargetReportStrip, computeSRTiers, SRCardHeader, BMCardHeader, BranchBreakdownRow, buildBranchBreakdown, BranchHeroCard, SRPerformanceHeading } from "./TargetReport.jsx";
import { loadData, saveData, supabase } from "./storage/index.js";
import { listOrders, listStockRequestOrders, reconcile } from "./storage/ordersApi.js";
import { listCustomers, getPaymentsForCustomers } from "./storage/rtoApi.js";
import ExpectedProfitTable from "./ExpectedProfitTable.jsx";
import RTOTab from "./RTOTab.jsx";
import {RTOLatePaymentTodoList} from "./RTOSummary.jsx";
import OrderTab, {PickupTodoList} from "./OrderTab.jsx";
import DailySalesTab from "./DailySalesTab.jsx";
import JCLTab from "./JCLTab.jsx";
import ChaileaseTab from "./ChaileaseTab.jsx";
import PurchaseOrderTab from "./PurchaseOrderTab.jsx";
import DailyPaymentTab, {COMPANIES as DAILY_PAYMENT_COMPANIES, keyFor as dailyPaymentKeyFor} from "./DailyPaymentTab.jsx";
import StockProfitTab from "./StockProfitTab.jsx";
import StockTransferTab from "./StockTransferTab.jsx";
import DailyReportPanel from "./DailyReportPanel.jsx";
import WarrantyTab from "./WarrantyTab.jsx";
import StockWriteOffTab from "./StockWriteOffTab.jsx";
import AttendanceTab, { BranchAttendanceCards } from "./AttendanceTab.jsx";
import BmSrTodoTab from "./BmSrTodoTab.jsx";
import {InvoiceActionsPage,SophiaTodoPage,useInvoiceBadges,useRtoInvoiceCount,SideBadge,stageOrderOpen} from "./InvoiceUI.jsx";

const T = {
  navy:"#0A1628", navyMid:"#0F2040", navyLight:"#162B52",
  blue:"#1E6FDB", blueBright:"#2D85F0",
  success:"#00C896", successBg:"#00C89612",
  warning:"#F5A623", warningBg:"#F5A62312",
  danger:"#F0354B", dangerBg:"#F0354B12",
  purple:"#7C5CFC", purpleBg:"#7C5CFC12",
  white:"#FFFFFF", surface:"#F7F9FC", border:"#E4EAF2",
  borderDark:"#CDD5E0", text:"#0A1628", textMid:"#4A5568", textLight:"#8A96A8",
  tier1:"#00C896", tier2:"#F5A623", tier3:"#F0794B", tier4:"#F0354B",
};

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:'Inter',-apple-system,sans-serif;background:#F7F9FC;color:#0A1628;}
  ::-webkit-scrollbar{width:5px;height:5px;}
  ::-webkit-scrollbar-thumb{background:#CDD5E0;border-radius:3px;}
  
  .card{background:#fff;border:1px solid #E4EAF2;border-radius:12px;box-shadow:0 1px 3px rgba(10,22,40,.06),0 4px 12px rgba(10,22,40,.04);transition:box-shadow .2s,transform .2s;}
  .card:hover{box-shadow:0 4px 16px rgba(10,22,40,.10);}
  .btn{border:none;cursor:pointer;font-family:'Inter',sans-serif;font-weight:600;letter-spacing:.01em;transition:all .15s;display:inline-flex;align-items:center;gap:6px;}
  .btn-primary{background:linear-gradient(135deg,#1E6FDB,#2D85F0);color:#fff;padding:9px 20px;border-radius:8px;font-size:13px;box-shadow:0 2px 8px rgba(30,111,219,.30);}
  .btn-primary:hover{box-shadow:0 4px 16px rgba(30,111,219,.45);transform:translateY(-1px);}
  .btn-ghost{background:transparent;color:#4A5568;padding:8px 16px;border-radius:8px;font-size:13px;border:1px solid #E4EAF2;}
  .btn-ghost:hover{background:#F7F9FC;color:#0A1628;}
  .btn-success{background:linear-gradient(135deg,#00B87A,#00C896);color:#fff;padding:9px 20px;border-radius:8px;font-size:13px;box-shadow:0 2px 8px rgba(0,200,150,.25);}
  .btn-danger{background:transparent;color:#F0354B;padding:5px 12px;border-radius:6px;font-size:11px;border:1px solid rgba(240,53,75,.3);}
  .btn-danger:hover{background:rgba(240,53,75,.08);}
  .input{width:100%;padding:8px 12px;border:1.5px solid #E4EAF2;border-radius:8px;font-size:13px;font-family:'Inter',sans-serif;color:#0A1628;outline:none;transition:border-color .15s;background:#fff;}
  .input:focus{border-color:#1E6FDB;box-shadow:0 0 0 3px rgba(30,111,219,.12);}
  .select{appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%238A96A8'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;padding-right:28px;}
  .tag{display:inline-flex;align-items:center;padding:2px 10px;border-radius:20px;font-size:11px;font-weight:600;letter-spacing:.02em;white-space:nowrap;}
  .tag-online{background:#EFF6FF;color:#1D4ED8;}
  .tag-offline{background:#FEFCE8;color:#854D0E;}
  .tag-confirmed{background:#F0FDF4;color:#15803D;}
  .tag-probation{background:#EFF6FF;color:#1D4ED8;}
  .tag-director{background:#F5F3FF;color:#6D28D9;}
  .shine-row:hover{background:#F7F9FC!important;}
  .nav-item{transition:all .15s;}
  @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
  .fade-in{animation:fadeIn .25s ease backwards;}
  .progress-bar-fill{transition:width .8s cubic-bezier(.4,0,.2,1);}
  .modal-overlay{position:fixed;inset:0;background:rgba(10,22,40,.65);backdrop-filter:blur(4px);z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;}
  tfoot td{white-space:nowrap!important;}
  thead th{white-space:nowrap!important;}
  .order-info-grid{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;}
  .order-info-grid .oi-full{grid-column:1/-1;}
  .order-info-grid .oi-value{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  @media (max-width:640px){
    .order-info-grid{grid-template-columns:1fr;}
    .order-info-grid .oi-value{white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word;}
  }
  .detail-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:16px;}
  .detail-topbar-back{order:1;}
  .detail-topbar-title{order:3;flex-basis:100%;}
  .detail-topbar-actions{order:2;}
  .detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start;}
  .rto-grid{display:grid;grid-template-columns:460px 1fr;gap:20px;align-items:start;}
  @media (max-width:768px){
    .rto-grid{grid-template-columns:1fr;}
  }
  .pb-row{display:flex;align-items:flex-start;gap:0;margin-bottom:12px;}
  .pb-label{font-size:9px;}
  @media (max-width:640px){
    .detail-grid{grid-template-columns:1fr;}
  }
  @media (max-width:480px){
    .pb-label{display:none;}
    .pb-circle{width:18px!important;height:18px!important;}
  }
`;

function daysInMonth(m,y){return new Date(y,m,0).getDate();}
const BRANCH_ORDER=["KM","T1","TW2","TW1","LD","KB","T5","ITCC","TENOM","HQ"];

// Directors who hold a Branch Manager slot in the data (for their branch's
// own commission/monthly-report/target tracking, which must never be
// touched by this list) but are not regular staff and should never appear
// in the Reward Point Ranking — per Sophia: "Max siew and EC (both
// director) no need attendance, point reward." Matched by name,
// case-insensitively. Keep this in sync by hand with the matching list in
// AttendanceTab.jsx (the two files don't share a lookup module for this one
// narrow case).
const DIRECTOR_EXCLUDED_NAMES=["MAX SIEW","EC","SIEW WING FEI","WING FEI","KHOR BOON THENG","BOON THENG"];
const isDirectorExcluded=name=>DIRECTOR_EXCLUDED_NAMES.includes((name||"").trim().toUpperCase());

// managerId is no longer auto-assigned by the app — it's a manually-entered
// field Sophia/emaxhr set themselves (same ID format as SR ids, e.g.
// "EM0360"), editable from the Manage Staff panel. Left blank here on
// purpose so the UI prompts for it; whatever's saved in Supabase (branchMeta)
// overrides these seed defaults once set.
const DEFAULT_BRANCH_META={
  KM:{name:"EMAX Kota Marudu",manager:"SUHAINIZAM",mStatus:"Confirmed (P5 F0)",address:"1st Flr, EG Mall CL225317046, Jalan Goshen, Kota Marudu"},
  T1:{name:"EMAX Tuaran 1",manager:"REX WENMIN",mStatus:"Confirmed (P5 F0)",address:"G Flr, Lot 10, Teo Ee Teh Shopping Complex, Tuaran"},
  TW2:{name:"EMAX Tawau 2",manager:"TONY YONG",mStatus:"Confirmed (P5 F0)",address:"TB 313, Block 37, Fajar Complex, Tawau"},
  TW1:{name:"EMAX Tawau 1",manager:"MAX SIEW",mStatus:"Director",address:"TB250, Bangunan Hajjah Mastura Ali, Tawau"},
  LD:{name:"EMAX Lahad Datu",manager:"SHAHRUL",mStatus:"Confirmed (P3 F0)",address:"Lot No.8, G Flr, Linear Blok A, Harbour Town, Lahad Datu"},
  KB:{name:"EMAX Kota Belud",manager:"MAHADI",mStatus:"Confirmed (P2 F3)",address:"No 9, Blk A, G Flr, Bangunan Centenary, Kota Belud"},
  T5:{name:"EMAX CKS",manager:"SUHAIDI",mStatus:"Confirmed (P0 F2)",address:"Lot 23-1, Lorong Plaza CKS 2B, Plaza CKS, Tuaran"},
  ITCC:{name:"EMAX ITCC",manager:"SUHAIDI",mStatus:"Confirmed (P0 F1)",address:"Lot G-48 & G-49, G Flr, ITCC Mall, Penampang"},
  TENOM:{name:"EMAX Tenom",manager:"AZIQIL",mStatus:"Probation (P1 F1)",address:"Lot 26, Blk E, Jln Toh Puah Hajjah Khusnah, Tenom"},
  HQ:{name:"EMAX HQ",manager:"MIKE PANG",mStatus:"Confirmed (P0 F1)",address:"Lot 2, HM Penampang, Kota Kinabalu"},
  SDK:{name:"EC SDK",manager:"",mStatus:""},
};

export const DEFAULT_SR=[
  {id:"EM0285",canon:"ESTHER",branch:"KM",type:"Online",status:"Confirmed (P4 F0)"},
  {id:"EM0264",canon:"LYFIE MIEHCHIE",branch:"KM",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0069",canon:"EFFIEARZERRA",branch:"KM",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0243",canon:"SITI NORDIANA",branch:"KM",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0187",canon:"ROSE",branch:"KM",type:"Online",status:"Probation (P0 F0)"},
  {id:"EM0033",canon:"KEVIN CHIN",branch:"T1",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0045",canon:"INJJIE",branch:"T1",type:"Online",status:"Confirmed (P5 F0)"},
  {id:"EM0056",canon:"EVVY",branch:"T1",type:"Online",status:"Confirmed (P5 F0)"},
  {id:"EM0078",canon:"FRISHIKA",branch:"T1",type:"Online",status:"Confirmed (P3 F1)"},
  {id:"EM0089",canon:"ADRINA",branch:"T1",type:"Online",status:"Probation (P3 F1)"},
  {id:"EM0090",canon:"MASDANIAR",branch:"TW2",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0103",canon:"ZAHARAH",branch:"TW2",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0112",canon:"SHAHRIL",branch:"TW2",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0121",canon:"ERNITA",branch:"TW2",type:"Online",status:"Confirmed (P5 F0)"},
  {id:"EM0197",canon:"NURUL ZIANA",branch:"TW1",type:"Offline",status:"Confirmed (P1 F1)"},
  {id:"EM0229",canon:"NURSHAFATIN",branch:"TW1",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0231",canon:"MIRA SABRINA",branch:"TW1",type:"Online",status:"Probation (P0 F0)"},
  {id:"EM0232",canon:"NUR ATIKAH",branch:"TW1",type:"Online",status:"Probation (P1 F0)"},
  {id:"EM0233",canon:"NUR DIANA",branch:"TW1",type:"Online",status:"Probation (P0 F0)"},
  {id:"EM0282",canon:"NURUL FARAH",branch:"LD",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0299",canon:"NURHIKMAH",branch:"LD",type:"Offline",status:"Confirmed (P3 F0)"},
  {id:"EM0300",canon:"ALIF FARHAD",branch:"LD",type:"Offline",status:"Confirmed (P3 F0)"},
  {id:"EM0301",canon:"MAZWANIE",branch:"LD",type:"Offline",status:"Confirmed (P4 F1)"},
  {id:"EM0204",canon:"MOHD FAID",branch:"KB",type:"Offline",status:"Confirmed (P2 F3)"},
  {id:"EM0236",canon:"AERON SEAN",branch:"KB",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0267",canon:"MUAZAM",branch:"KB",type:"Offline",status:"Confirmed (P2 F3)"},
  {id:"EM0199",canon:"SHAHMIRUL",branch:"T5",type:"Offline",status:"Confirmed (P1 F4)"},
  {id:"EM0306",canon:"AIMAN",branch:"T5",type:"Online",status:"Probation (P1 F1)"},
  {id:"EM0253",canon:"NAZRIN",branch:"ITCC",type:"Online",status:"Probation (P0 F0)"},
  {id:"EM0281",canon:"SAHRIZAN",branch:"ITCC",type:"Offline",status:"Probation (P3 F2)"},
  {id:"EM0305",canon:"O'DONELL",branch:"ITCC",type:"Online",status:"Probation (P1 F1)"},
  {id:"EM0240",canon:"JENIAH",branch:"TENOM",type:"Offline",status:"Confirmed (P5 F0)"},
  {id:"EM0263",canon:"MARDIANA",branch:"TENOM",type:"Offline",status:"Confirmed (P4 F1)"},
  {id:"EM0270",canon:"SHERAIN",branch:"TENOM",type:"Online",status:"Probation (P2 F1)"},
  {id:"EM0290",canon:"ABD FERHAN",branch:"TENOM",type:"Online",status:"Probation (P0 F0)"},
];

export const DEFAULT_TARGETS = {
  bm:{KM:50000,T1:50000,TW2:50000,TW1:55000,LD:45000,KB:50000,T5:38000,ITCC:50000,TENOM:45000,HQ:36000},
  bmBonus:{KM:0,T1:0,TW2:0,TW1:0,LD:0,KB:0,T5:0,ITCC:0,TENOM:0,HQ:0},
  bmBasic:{KM:0,T1:0,TW2:0,TW1:0,LD:0,KB:0,T5:0,ITCC:0,TENOM:0,HQ:0},
  sr:{
    EM0285:{target:12250,bonus:500},EM0264:{target:12250,bonus:500},EM0069:{target:12250,bonus:500},EM0243:{target:12250,bonus:500},EM0187:{target:6000,bonus:0},
    EM0033:{target:27000,bonus:600},EM0045:{target:7000,bonus:400},EM0056:{target:7000,bonus:400},EM0078:{target:7000,bonus:300},EM0089:{target:7000,bonus:300},
    EM0090:{target:16000,bonus:500},EM0103:{target:16000,bonus:500},EM0112:{target:16000,bonus:500},EM0121:{target:7000,bonus:500},
    EM0197:{target:21000,bonus:600},EM0229:{target:21000,bonus:600},EM0231:{target:6000,bonus:0},EM0232:{target:6000,bonus:300},EM0233:{target:6000,bonus:0},
    EM0282:{target:12500,bonus:500},EM0299:{target:12500,bonus:500},EM0300:{target:12500,bonus:500},EM0301:{target:12500,bonus:500},
    EM0204:{target:18334,bonus:500},EM0236:{target:18334,bonus:500},EM0267:{target:18334,bonus:500},
    EM0199:{target:21500,bonus:500},EM0306:{target:21500,bonus:500},
    EM0253:{target:18300,bonus:500},EM0281:{target:18400,bonus:500},EM0305:{target:18300,bonus:500},
    EM0240:{target:18000,bonus:700},EM0263:{target:18000,bonus:700},EM0270:{target:7000,bonus:300},EM0290:{target:7000,bonus:300},
  }
};


export const STORE_KEY="emax_v5_records",SR_KEY="emax_v5_sr_list",BM_KEY="emax_v5_branch_meta",REPAIR_KEY="emax_v5_repair";

// Resolves which branch/role/status applied to an SR during a SPECIFIC
// month, using their progressionHistory (if any) — walks backward to the
// latest entry whose effectiveFrom is on or before that month. Falls back
// to the SR's own current flat fields for records with no history yet
// (existing data, or an SR who's never had a progression change), so this
// is fully backward compatible. This is what makes progression changes
// (resignation, confirmation, SR↔BM moves) NOT retroactively rewrite how
// past months are read — only the month a change was made effective from
// onward sees the new branch/role/status; everything before it keeps
// reading whatever was actually true at the time.
export function resolveSRForMonth(sr,year,month){
  const ym=`${year}-${String(month).padStart(2,"0")}`;
  const hist=sr.progressionHistory||[];
  const applicable=hist.filter(h=>h.effectiveFrom<=ym).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
  const latest=applicable[applicable.length-1];
  // Branch = the most recent applicable entry that actually recorded a branch
  // (status-only entries leave branch undefined and must not reset it).
  const brEntry=[...applicable].reverse().find(h=>h.branch!==undefined&&h.branch!==null);
  if(!latest)return{branch:sr.branch,role:sr.role||"sr",status:sr.status};
  return{branch:brEntry?brEntry.branch:sr.branch,role:latest.role??(sr.role||"sr"),status:latest.status==="continue"?(applicable.slice(0,-1).reverse().find(h=>h.status&&h.status!=="continue")?.status??sr.status):latest.status};
}
// ─── MONTH ROSTER FREEZE ───────────────────────────────────
// For every month BEFORE the current one, who was in which branch (and who
// counted in that month's report) is frozen in a saved snapshot, so later
// resignations, transfers, removals or status edits can never alter a past
// monthly report or the Overview branch performance. The current month stays
// live (and keeps refreshing its snapshot until the month ends).
const rosterSnaps={};
// SR ids that actually have sales recorded in a given month (ground truth).
// Anyone with recorded sales always counts in that month's branch totals,
// whatever their resigned / roster flags say.
const recordedSRs={};
function noteRecordedSRs(y,m,records){
  const set=new Set();
  Object.values(records||{}).forEach(day=>{if(day&&typeof day==='object')Object.keys(day).forEach(id=>{const v=day[id];if(v&&((v.walkin||0)!==0||(v.aeon||0)!==0))set.add(id);});});
  recordedSRs[`${y}-${m}`]=set;
}
const hasRecordedSales=(sr,m,y)=>!!recordedSRs[`${y}-${m}`]?.has(sr.id);
const rosterKeyFor=(y,m)=>`emax_v5_roster_${y}_${m}`;
function frozenRosterEntry(sr,m,y){
  const n=new Date();
  if(y===n.getFullYear()&&m===n.getMonth()+1)return undefined;
  return rosterSnaps[`${y}-${m}`]?.[sr.id];
}
function srBranchLive(sr,m,y){return resolveSRForMonth(sr,y,m).branch;}
// Branch an SR belonged to during a specific month.
function srBranchIn(sr,m,y){
  const e=frozenRosterEntry(sr,m,y);
  return(e&&e.branch)?e.branch:srBranchLive(sr,m,y);
}

// Targets are stored per-month so each month keeps its own targets independently
// Status snapshot key pattern: emax_v5_status_{year}_{month}

// ─── BONUS CALCULATORS ─────────────────────────────────────
function calcAchievementBonus(pct, role="sr") {
  if(pct<120) return 0;
  const tier=Math.floor((pct-120)/10);
  return role==="bm"?500+tier*500:300+tier*50;
}
function calcRewardPoints(pct, branchPct) {
  if(branchPct<100||pct<110) return 0;
  const TIERS=[[200,12000],[190,9000],[180,7500],[170,6000],[160,4500],[150,3000],[140,2000],[130,1500],[120,1000],[110,500]];
  for(const[t,p] of TIERS){ if(pct>=t) return p; }
  return 0;
}

// ─── EMPLOYMENT STATUS HELPERS (module-level, shared) ────────
const statusBaseOptions=["Training","Probation","Confirmed","Resigned"];
function parseStatus(s){
  if(!s)return{base:"Probation",p:0,f:0};
  // Match base status
  const baseM=s.match(/^(Training|Probation|Confirmed|Director|Resigned)/i);
  if(!baseM)return{base:"Probation",p:0,f:0};
  const base=baseM[1].charAt(0).toUpperCase()+baseM[1].slice(1).toLowerCase();
  if(base==="Director"||base==="Resigned")return{base,p:0,f:0};
  // Try new format: P5 F0
  const newFmt=s.match(/P(\d+)\s*F(\d+)/i);
  if(newFmt)return{base,p:parseInt(newFmt[1]),f:parseInt(newFmt[2])};
  // Try old format: Passed 5, Failed 1  OR  Passed 5
  const passedM=s.match(/Passed\s+(\d+)/i);
  const failedM=s.match(/Failed\s+(\d+)/i);
  return{base,p:passedM?parseInt(passedM[1]):0,f:failedM?parseInt(failedM[1]):0};
}
function buildStatus(base,p,f){
  return(base==="Director"||base==="Resigned")?base:`${base} (P${p} F${f})`;
}

// Undo one pass/fail count from an employment status string.
// delta: {p:-1} / {f:-1} — never goes below 0, leaves Director/Resigned alone.
function adjustPassFail(status,dp,df){
  const ps=parseStatus(status);
  if(ps.base==="Director"||ps.base==="Resigned")return status;
  return buildStatus(ps.base,Math.max(0,ps.p+dp),Math.max(0,ps.f+df));
}
// Which count did an "Auto-updated on lock" history entry add? (+1 pass if the target was hit, else +1 fail)
const lockEntryWasHit=(entry)=>!!(entry&&entry.note&&entry.note.includes("target hit"));

// ─── HELPERS ───────────────────────────────────────────────
const fRM=(n=0)=>{const v=parseFloat(n)||0;return"RM "+v.toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});};
const f2=(n=0)=>Number(n||0).toFixed(2);
const pctN=(p,t)=>t>0?(p/t)*100:0;
const pctS=(p,t)=>t>0?((p/t)*100).toFixed(2)+"%":"—";
const nc=(n)=>Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
function achColor(p,t){const r=pctN(p,t);return r>=100?"#00C896":r>=80?"#F5A623":r>=50?"#F0794B":"#F0354B";}
function achBg(p,t){const r=pctN(p,t);return r>=100?"#00C89612":r>=80?"#F5A62312":r>=50?"#F0794B12":"#F0354B12";}

// ─── STORAGE ───────────────────────────────────────────────
function fileToB64(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result.split(",")[1]);r.onerror=rej;r.readAsDataURL(file);});}

// ─── PDF PARSING ───────────────────────────────────────────
async function parsePDF(b64,type){
  const sys=type==="walkin"
    ?`Parse "Product Sales Margin Report" PDF from EMAX NETWORK SDN BHD.
CRITICAL RULES:
1. Process each Promoter line item individually.
2. EXCLUDE item codes: S00005, S00006, S00007, M00894 entirely.
3. "profit": sum Profit of items NOT in excluded list.
4. "repair_profit": sum Profit of S00005,S00006,S00007 only.
5. Do NOT use Promoter Count summary line. Recalculate from individual lines.
6. Return ONLY JSON array: [{"promoter_id":"EM0XXX","name":"FULL NAME","profit":123.45,"repair_profit":0.00}]`
    :`Parse "Profit & Loss of Document" PDF (AEON) from EMAX NETWORK SDN BHD.
CRITICAL RULES:
1. Process each Sales Agent line item individually.
2. EXCLUDE item codes: S00005, S00006, S00007, M00894.
3. "profit": sum Profit of non-excluded items. "repair_profit": sum of S00005,S00006,S00007.
4. Return ONLY JSON array: [{"promoter_id":"EM0XXX","name":"FULL NAME","profit":123.45,"repair_profit":0.00}]`;
  let res,data;
  try{
    res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","anthropic-dangerous-direct-browser-access":"true"},
      body:JSON.stringify({model:"claude-sonnet-4-6",max_tokens:4000,system:sys,
        messages:[{role:"user",content:[{type:"document",source:{type:"base64",media_type:"application/pdf",data:b64}},{type:"text",text:"Extract all promoter profits as JSON only."}]}]})});
    data=await res.json();
  }catch(e){throw new Error("PDF parsing requires the admin dashboard to be opened from the Claude artifact link. Error: "+e.message);}
  if(data.error) throw new Error(data.error.message||"API error");
  const raw=(data.content||[]).filter(c=>c.type==="text"&&c.text).map(c=>c.text).join("").replace(/```json|```/g,"").trim();
  if(!raw) throw new Error("No response from Claude. Try again.");
  const s=raw.indexOf("["),e=raw.lastIndexOf("]");
  if(s===-1||e===-1) throw new Error("Claude did not return valid JSON. Response: "+raw.slice(0,200));
  return JSON.parse(raw.slice(s,e+1));
}
function matchSR(item,srList){
  const byId=srList.find(s=>s.id===item.promoter_id);if(byId)return byId;
  const up=(item.name||"").toUpperCase();
  return srList.find(s=>up.includes(s.canon.toUpperCase())||s.canon.toUpperCase().split(" ").some(w=>up.startsWith(w)&&w.length>3))||null;
}

// ─── PRIMITIVE COMPONENTS ──────────────────────────────────
function ProgressBar({pct:p,color,height=6}){
  return <div style={{height,background:"#E4EAF2",borderRadius:height,overflow:"hidden"}}>
    <div className="progress-bar-fill" style={{height:"100%",width:Math.min(p,100)+"%",background:color,borderRadius:height}}/>
  </div>;
}
function AchBadge({profit,target,size="sm",binary,showZero}){
  if(!target&&!showZero) return <span style={{color:"#8A96A8",fontSize:11}}>—</span>;
  const p=pctN(profit,target),color=binary?(target>0&&profit>=target?"#00C896":"#F0354B"):achColor(profit,target),bg=binary?(target>0&&profit>=target?"#00C89612":"#F0354B12"):achBg(profit,target);
  return <span className="tag" style={{background:bg,color,fontSize:size==="lg"?14:size==="md"?12:size==="xs"?11:11,fontWeight:700}}>{p.toFixed(2)}%</span>;
}
function StatusTag({status}){
  if(!status) return null;
  const s = status.toLowerCase();
  const isDir = s.includes("director");
  const isConf = s.includes("confirmed");
  const bg    = isDir?"#F5F3FF":isConf?"#F0FDF4":"#EFF6FF";
  const color = isDir?"#6D28D9":isConf?"#15803D":"#1D4ED8";
  const base  = isDir?"Director":isConf?"Confirmed":"Probation";
  const pm = status.match(/\bP(\d+)\b/) || status.match(/Passed\s*(\d+)/i);
  const fm = status.match(/\bF(\d+)\b/) || status.match(/Failed\s*(\d+)/i);
  const passed = pm ? parseInt(pm[1]) : null;
  const failed = fm ? parseInt(fm[1]) : null;
  return <span style={{display:"inline-flex",alignItems:"center",gap:5,background:bg,color,padding:"2px 10px",borderRadius:20,fontSize:10,fontWeight:600,whiteSpace:"nowrap"}}>
    {base}
    {(passed!==null||failed!==null)&&<span style={{display:"flex",gap:3,alignItems:"center"}}>
      <span style={{width:1,height:10,background:color+"50"}}/>
      {passed!==null&&<span style={{color:"#00C896",fontWeight:700}}>P{passed}</span>}
      {failed!==null&&<span style={{color:"#F0354B",fontWeight:700}}>F{failed}</span>}
    </span>}
  </span>;
}

function TypeTag({type}){return <span className={`tag tag-${(type||"").toLowerCase()}`}>{type}</span>;}
function RankMedal({rank}){
  if(rank===1)return <span style={{fontSize:13,fontWeight:900,color:"#D97706"}}>1st</span>;
  if(rank===2)return <span style={{fontSize:13,fontWeight:900,color:"#64748B"}}>2nd</span>;
  if(rank===3)return <span style={{fontSize:13,fontWeight:900,color:"#B45309"}}>3rd</span>;
  return <span style={{fontSize:12,fontWeight:700,color:"#8A96A8"}}>#{rank}</span>;
}
function KpiCard({label,value,sub,accent="#1E6FDB"}){
  return <div className="card fade-in" style={{padding:"18px 20px",borderTop:`3px solid ${accent}`}}>
    <div style={{fontSize:10,fontWeight:700,color:"#8A96A8",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:5}}>{label}</div>
    <div style={{fontSize:16,fontWeight:700,color:"#0A1628",letterSpacing:"-0.01em",lineHeight:1.2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{value}</div>
    {sub&&<div style={{fontSize:11,color:"#8A96A8",marginTop:4}}>{sub}</div>}
  </div>;
}
function SectionHeader({title,subtitle,action}){
  return <div style={{display:"flex",alignItems:"flex-end",justifyContent:"space-between",marginBottom:16,gap:12,flexWrap:"wrap"}}>
    <div>
      <h2 style={{fontSize:15,fontWeight:800,color:"#0A1628",letterSpacing:"-0.01em",marginBottom:2}}>{title}</h2>
      {subtitle&&<p style={{fontSize:12,color:"#8A96A8",margin:0}}>{subtitle}</p>}
    </div>
    {action&&<div>{action}</div>}
  </div>;
}

// ─── EDITABLE CELL ─────────────────────────────────────────
function EC({value,onSave,color="#4A5568"}){
  const [editing,setEditing]=useState(false);
  const [val,setVal]=useState("");
  if(editing)return <td style={{padding:"2px 6px",background:"#FFFBEB",textAlign:"right"}}>
    <input autoFocus type="number" value={val} step="0.01" onChange={e=>setVal(e.target.value)}
      onBlur={()=>{onSave(isNaN(parseFloat(val))?0:parseFloat(val));setEditing(false);}}
      onKeyDown={e=>{if(e.key==="Enter"){onSave(isNaN(parseFloat(val))?0:parseFloat(val));setEditing(false);}if(e.key==="Escape")setEditing(false);}}
      style={{width:80,padding:"3px 8px",border:"1.5px solid #F5A623",borderRadius:6,fontSize:11,outline:"none",fontFamily:"'Inter',sans-serif",textAlign:"right"}}/></td>;
  return <td onClick={()=>{setVal(value!==0?value:"");setEditing(true);}} title="Click to edit"
    style={{padding:"6px 12px",textAlign:"right",cursor:"pointer",color:value>0?color:value<0?"#F0354B":"#E4EAF2",fontWeight:value!==0?600:400,fontSize:11,whiteSpace:"nowrap"}}
    onMouseEnter={e=>e.currentTarget.style.background="#EFF6FF"}
    onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
    {value!==0?f2(value):"—"}</td>;
}

// ─── SR TABLE ──────────────────────────────────────────────
function SRTable({sr,records,targets,branchPct,onEdit,printMode,month,year,days,rewardBalance=0,pointsAsOf="",onStatusHistory}){
  const target=targets?.sr?.[sr.id]?.target||0,bonus=targets?.sr?.[sr.id]?.bonus||0;
  const rows=days.map(d=>{const k=`${d}/${month}/${year}`,v=records[k]?.[sr.id]||{};return{day:d,wi:v.walkin||0,ae:v.aeon||0};});
  const tWI=rows.reduce((s,r)=>s+r.wi,0),tAE=rows.reduce((s,r)=>s+r.ae,0),total=tWI+tAE;
  const p=pctN(total,target),color=(target>0&&total>=target)?"#00C896":"#F0354B";
  const bonusEarned=branchPct>=100&&total>=target&&bonus>0;
  const achBonus=calcAchievementBonus(p),points=calcRewardPoints(p,branchPct);
  const thS={padding:"6px 12px",fontSize:10,fontWeight:700,color:"#5A6472",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right",background:"#F7F9FC",borderBottom:"1px solid #E4EAF2",whiteSpace:"nowrap"};
  return <div style={{border:"1px solid #E4EAF2",borderRadius:10,overflow:"hidden",background:"#fff",boxShadow:printMode?"none":"0 1px 4px rgba(10,22,40,.05)"}}>
    <SRCardHeader sr={sr} branchName={DEFAULT_BRANCH_META[sr.branch]?.name} onStatusHistory={onStatusHistory}/>
    <TargetReportStrip target={target} actual={total} tiers={computeSRTiers({p,branchPct,calcBonus:calcAchievementBonus,calcPoints:calcRewardPoints})}/>
    <table style={{width:"100%",borderCollapse:"collapse"}}>
      <thead><tr>
        <th style={{...thS,textAlign:"center",width:48}}>Date</th>
        <th style={{...thS,color:"#4A5568"}}>Walk In</th>
        <th style={{...thS,color:"#4A5568"}}>Invoice</th>
        <th style={{...thS,color:"#4A5568"}}>Total</th>
      </tr></thead>
      <tbody>{rows.map(({day,wi,ae})=>{
        const dk=`${day}/${month}/${year}`,rt=wi+ae;
        return <tr key={day} className="shine-row" style={{borderBottom:"1px solid rgba(228,234,242,.8)",background:day%2===0?"#fff":"#F7F9FC"}}>
          <td style={{padding:"4px 8px",color:"#4A5568",fontWeight:600,textAlign:"center",fontSize:11,borderRight:"1px solid rgba(228,234,242,.6)"}}>{day}/{month}</td>
          {printMode
            ?<><td style={{padding:"4px 12px",textAlign:"right",fontSize:11,color:wi!==0?"#4A5568":"#E4EAF2",fontWeight:wi!==0?500:300}}>{wi!==0?f2(wi):"—"}</td>
               <td style={{padding:"4px 12px",textAlign:"right",fontSize:11,color:ae!==0?"#4A5568":"#E4EAF2",fontWeight:ae!==0?500:300}}>{ae!==0?f2(ae):"—"}</td></>
            :<><EC value={wi} color="#4A5568" onSave={v=>onEdit(dk,sr.id,"walkin",v)}/>
               <EC value={ae} color="#4A5568" onSave={v=>onEdit(dk,sr.id,"aeon",v)}/></>
          }
          <td style={{padding:"4px 12px",textAlign:"right",fontWeight:rt!==0?600:300,fontSize:11,color:rt>0?"#0A1628":rt<0?"#F0354B":"#E4EAF2"}}>{rt!==0?f2(rt):"—"}</td>
        </tr>;
      })}</tbody>
    </table>
    <div style={{padding:"10px 14px",background:"#F7F9FC",borderTop:"2px solid #E4EAF2"}}>
      {[["Walk In",fRM(tWI),"#4A5568"],["Invoice",fRM(tAE),"#4A5568"],["Total Profit",fRM(total),"#0A1628"]].map(([l,v,c])=>(
        <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"2px 0",fontSize:11}}>
          <span style={{color:"#5A6472"}}>{l}</span>
          <span style={{color:c,fontSize:11}}>{v}</span>
        </div>
      ))}
      <div style={{height:1,background:"#E4EAF2",margin:"7px 0"}}/>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2}}>
        <span style={{color:"#5A6472"}}>Target</span>
        <span style={{fontSize:11,color:"#4A5568"}}>{target>0?fRM(target):"Not set"}</span>
      </div>
      {<>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}>
          <span style={{color:"#5A6472"}}>Personal Achievement</span>
          <AchBadge profit={total} target={target} binary showZero/>
        </div>
        <ProgressBar pct={p} color={color}/>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginTop:5}}>
          <span style={{color:"#5A6472"}}>Balance to Hit</span>
          <span style={{color:(Math.max(target-total,0)>0||!(target>0))?"#F0354B":"#00C896",fontSize:11}}>
            {(Math.max(target-total,0)>0||!(target>0))?fRM(Math.max(target-total,0)):"Target Met"}
          </span>
        </div>
      </>}
      {/* ── BRANCH ACHIEVEMENT BONUS & REWARD POINTS ── */}
      <div style={{height:1,background:"#E4EAF2",margin:"8px 0"}}/>
      <div style={{fontSize:9,fontWeight:700,color:"#5A6472",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:6}}>Incentives</div>

      {/* Personal Achievement Bonus */}
      {bonus>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:11,marginBottom:4}}>
        <span style={{color:"#5A6472"}}>Personal Achievement Bonus</span>
        <span style={{fontSize:11,color:"#0A1628",whiteSpace:"nowrap"}}>
          {bonusEarned?fRM(bonus):`${fRM(bonus)} (Pending)`}
        </span>
      </div>}

      {/* Branch Achievement Bonus */}
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2}}>
        <span style={{color:"#5A6472"}}>Branch Achievement Bonus</span>
        {(branchPct>=120&&p>=100)
          ? <span style={{fontSize:11,color:"#0A1628"}}>{fRM(calcAchievementBonus(branchPct,"sr"))}</span>
          : <span style={{color:"#5A6472"}}>—</span>
        }
      </div>

      {/* Reward Points */}
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2,marginTop:2}}>
        <span style={{color:"#5A6472"}}>Reward Points (This Month)</span>
        {(branchPct>=100&&p>=110)
          ? <span style={{fontSize:11,color:"#0A1628"}}>{calcRewardPoints(p,branchPct).toLocaleString()} pts</span>
          : <span style={{color:"#5A6472"}}>—</span>
        }
      </div>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:6}}>
        <span style={{color:"#5A6472"}}>Earned Reward Points{pointsAsOf?` (as at ${pointsAsOf})`:""}</span>
        <span style={{fontSize:11,color:"#0A1628"}}>{rewardBalance.toLocaleString()} pts</span>
      </div>

    </div>
  </div>;
}

// ─── BM TABLE ──────────────────────────────────────────────
function BMTable({branchId,records,targets,srList,branchMeta,onEdit,printMode,month,year,days,rewardBalance=0,pointsAsOf="",onStatusHistory}){
  const meta=branchMeta[branchId]||{},bSRs=srList.filter(s=>s.branch===branchId);
  const managerId=meta.managerId||branchId;
  const target=targets?.bm?.[branchId]||0,bmBonus=targets?.bmBonus?.[branchId]||0,bmBasic=targets?.bmBasic?.[branchId]||0;
  const rows=days.map(d=>{
    const k=`${d}/${month}/${year}`,day=records[k]||{},bm=day[`BM_${branchId}`]||{};
    let wi=bm.walkin||0,ae=bm.aeon||0,ua=bm.unalloc||0;
    bSRs.forEach(sr=>{wi+=(day[sr.id]?.walkin||0);ae+=(day[sr.id]?.aeon||0);});
    return{day:d,wi,ae,ua};
  });
  const tWI=rows.reduce((s,r)=>s+r.wi,0),tAE=rows.reduce((s,r)=>s+r.ae,0),tUA=rows.reduce((s,r)=>s+r.ua,0),total=tWI+tAE+tUA;
  const p=pctN(total,target),color=(target>0&&total>=target)?"#00C896":"#F0354B";
  const bmBonusEarned=target>0&&total>=target&&bmBonus>0;
  const achBonus=calcAchievementBonus(p,"bm"),points=calcRewardPoints(p,p);
  const thS={padding:"6px 10px",fontSize:10,fontWeight:700,color:"#5A6472",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right",background:"#F7F9FC",borderBottom:"1px solid #E4EAF2",whiteSpace:"nowrap"};
  return <div style={{border:"1px solid #E4EAF2",borderRadius:10,overflow:"hidden",background:"#fff",boxShadow:printMode?"none":"0 1px 4px rgba(10,22,40,.05)"}}>
    <BMCardHeader name={meta.manager} branchName={meta.name} status={meta.mStatus} onHistory={onStatusHistory?()=>onStatusHistory(`BM_${branchId}`):null}/>
    <TargetReportStrip target={target} actual={total} tiers={computeSRTiers({p,branchPct:p,calcBonus:calcAchievementBonus,calcPoints:calcRewardPoints,role:"bm"})}/>
    <table style={{width:"100%",borderCollapse:"collapse"}}>
      <thead><tr>
        <th style={{...thS,textAlign:"center",width:48}}>Date</th>
        <th style={{...thS,fontSize:9}}>Unalloc.</th>
        <th style={{...thS,color:"#4A5568"}}>Walk In</th>
        <th style={{...thS,color:"#4A5568"}}>Invoice</th>
        <th style={{...thS,color:"#4A5568"}}>Total</th>
      </tr></thead>
      <tbody>{rows.map(({day,wi,ae,ua})=>{
        const dk=`${day}/${month}/${year}`,rt=wi+ae+ua;
        return <tr key={day} className="shine-row" style={{borderBottom:"1px solid rgba(228,234,242,.8)",background:day%2===0?"#fff":"#F7F9FC"}}>
          <td style={{padding:"4px 8px",color:"#4A5568",fontWeight:600,textAlign:"center",fontSize:11,borderRight:"1px solid rgba(228,234,242,.6)"}}>{day}/{month}</td>
          {printMode
            ?<td style={{padding:"4px 10px",textAlign:"right",fontSize:11,color:ua<0?"#F0354B":"#8A96A8"}}>{ua!==0?f2(ua):"—"}</td>
            :<EC value={ua} color="#8A96A8" onSave={v=>onEdit(dk,`BM_${branchId}`,"unalloc",v)}/>
          }
          <td style={{padding:"4px 10px",textAlign:"right",fontSize:11,color:wi!==0?"#4A5568":"#E4EAF2",fontWeight:wi!==0?500:300}}>{wi!==0?f2(wi):"—"}</td>
          <td style={{padding:"4px 10px",textAlign:"right",fontSize:11,color:ae!==0?"#4A5568":"#E4EAF2",fontWeight:ae!==0?500:300}}>{ae!==0?f2(ae):"—"}</td>
          <td style={{padding:"4px 10px",textAlign:"right",fontWeight:rt!==0?600:300,fontSize:11,color:rt>0?"#0A1628":rt<0?"#F0354B":"#E4EAF2"}}>{rt!==0?f2(rt):"—"}</td>
        </tr>;
      })}</tbody>
    </table>
    <div style={{padding:"10px 14px",background:"#F7F9FC",borderTop:"2px solid #E4EAF2"}}>
      {[["Unallocated",fRM(tUA),"#4A5568"],["Walk In",fRM(tWI),"#4A5568"],["Invoice",fRM(tAE),"#4A5568"],["Total Profit",fRM(total),"#0A1628"]].map(([l,v,c])=>(
        <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"2px 0",fontSize:11}}>
          <span style={{color:"#5A6472"}}>{l}</span><span style={{color:c,fontSize:11}}>{v}</span>
        </div>
      ))}
      <div style={{height:1,background:"#E4EAF2",margin:"7px 0"}}/>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2}}>
        <span style={{color:"#5A6472"}}>Target</span><span style={{fontSize:11,color:"#4A5568"}}>{target>0?fRM(target):"Not set"}</span>
      </div>
      {<>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}>
          <span style={{color:"#5A6472"}}>Personal Achievement</span><AchBadge profit={total} target={target} binary showZero/>
        </div>
        <ProgressBar pct={p} color={color}/>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginTop:5}}>
          <span style={{color:"#5A6472"}}>Balance to Hit</span>
          <span style={{color:(Math.max(target-total,0)>0||!(target>0))?"#F0354B":"#00C896",fontSize:11}}>
            {(Math.max(target-total,0)>0||!(target>0))?fRM(Math.max(target-total,0)):"Target Met"}
          </span>
        </div>
      </>}
      {/* ── BM INCENTIVES ── */}
      <div style={{height:1,background:"#E4EAF2",margin:"8px 0"}}/>
      <div style={{fontSize:9,fontWeight:700,color:"#5A6472",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:6}}>Incentives</div>

      {/* Monthly Basic — always shown if set */}
      {bmBasic>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:11,marginBottom:4}}>
        <span style={{color:"#5A6472"}}>Monthly Basic</span>
        <span style={{fontSize:11,color:"#0A1628",whiteSpace:"nowrap"}}>{fRM(bmBasic)}</span>
      </div>}
      {/* Personal Achievement Bonus — only if set, only earned when branch target hit */}
      {bmBonus>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:11,marginBottom:4}}>
        <span style={{color:"#5A6472"}}>Personal Achievement Bonus</span>
        <span style={{fontSize:11,color:"#0A1628",whiteSpace:"nowrap"}}>
          {bmBonusEarned?fRM(bmBonus):`${fRM(bmBonus)} (Pending)`}
        </span>
      </div>}



      {/* Branch Achievement Bonus — BM qualifies when branch >=120% */}
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2}}>
        <span style={{color:"#5A6472"}}>Branch Achievement Bonus</span>
        {p>=120
          ? <span style={{fontWeight:700,fontSize:11,color:"#0A1628"}}>{fRM(calcAchievementBonus(p,"bm"))}</span>
          : <span style={{color:"#5A6472"}}>—</span>
        }
      </div>
      {/* Reward Points */}
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2,marginTop:2}}>
        <span style={{color:"#5A6472"}}>Reward Points (This Month)</span>
        {(p>=100&&p>=110)
          ? <span style={{fontWeight:700,fontSize:11,color:"#0A1628"}}>{calcRewardPoints(p,p).toLocaleString()} pts</span>
          : <span style={{color:"#5A6472"}}>—</span>
        }
      </div>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:6}}>
        <span style={{color:"#5A6472"}}>Earned Reward Points{pointsAsOf?` (as at ${pointsAsOf})`:""}</span>
        <span style={{fontSize:11,color:"#0A1628"}}>{rewardBalance.toLocaleString()} pts</span>
      </div>

    </div>
  </div>;
}

// ─── AEON TABLE ────────────────────────────────────────────
function AeonTable({sr,records,printMode,month,year,days}){
  const rows=days.map(d=>({day:d,ae:records[`${d}/${month}/${year}`]?.[sr.id]?.aeon||0}));
  const total=rows.reduce((s,r)=>s+r.ae,0),active=rows.filter(r=>r.ae>0);
  return <div style={{border:"1px solid rgba(124,92,252,.25)",borderRadius:10,overflow:"hidden",background:"#fff"}}>
    <div style={{background:"#3D1A78",padding:"8px 14px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
      <span style={{fontWeight:800,fontSize:11,color:"#fff",letterSpacing:"0.02em"}}>AEON — {sr.canon}</span>
      <span style={{fontSize:10,color:"rgba(255,255,255,.45)"}}>{active.length} days</span>
    </div>
    <table style={{width:"100%",borderCollapse:"collapse"}}>
      <thead><tr style={{background:"#F7F9FC"}}>
        <th style={{padding:"5px 10px",fontSize:10,fontWeight:700,color:"#5A6472",textTransform:"uppercase",textAlign:"center",borderBottom:"1px solid #E4EAF2",width:48}}>Date</th>
        <th style={{padding:"5px 10px",fontSize:10,fontWeight:700,color:"#7C5CFC",textTransform:"uppercase",textAlign:"right",borderBottom:"1px solid #E4EAF2"}}>Amount</th>
      </tr></thead>
      <tbody>{active.map(({day,ae})=>(
        <tr key={day} style={{borderBottom:"1px solid rgba(228,234,242,.6)"}}>
          <td style={{padding:"4px 10px",fontSize:11,textAlign:"center",fontWeight:600,color:"#4A5568"}}>{day}/{month}</td>
          <td style={{padding:"4px 10px",fontSize:11,textAlign:"right",fontWeight:700,color:"#7C5CFC"}}>{f2(ae)}</td>
        </tr>
      ))}</tbody>
    </table>
    <div style={{padding:"8px 14px",background:"#F7F9FC",borderTop:"1px solid #E4EAF2",display:"flex",justifyContent:"space-between",fontSize:11}}>
      <span style={{color:"#5A6472",fontWeight:600}}>Total</span>
      <span style={{fontWeight:800,color:"#7C5CFC"}}>{fRM(total)}</span>
    </div>
  </div>;
}

// ─── BRANCH PERFORMANCE TABLE ──────────────────────────────
const TH=(e={})=>({padding:"10px 10px",fontWeight:700,fontSize:10,background:"#0A1628",color:"rgba(255,255,255,.75)",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right",whiteSpace:"nowrap",...e});
const TD=(e={})=>({padding:"9px 10px",fontSize:12,whiteSpace:"nowrap",borderBottom:"1px solid rgba(228,234,242,.7)",...e});
function BranchPerfTable({branchTotals,targets,branchMeta,printRef,month,year,startDay=1,endDay=30,onChangeStartDay,onChangeEndDay,maxDay,breakdownFor}){
  const bt = branchTotals;
  const [openB,setOpenB]=useState({});

  const grandWI=BRANCH_ORDER.reduce((s,b)=>s+(bt[b]?.wi||0),0);
  const grandAE=BRANCH_ORDER.reduce((s,b)=>s+(bt[b]?.ae||0),0);
  const grandT=grandWI+grandAE;
  const grandTgt=BRANCH_ORDER.reduce((s,b)=>s+(targets?.bm?.[b]||0),0);
  return <div ref={printRef} style={{background:"#fff",borderRadius:12,overflow:"hidden",border:"1px solid #E4EAF2",boxShadow:"0 2px 8px rgba(10,22,40,.06)"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"16px 20px",borderBottom:"1px solid #E4EAF2"}}>
      <div>
        <h3 style={{fontWeight:800,fontSize:14,color:"#0A1628",margin:0}}>Branch Performance Report</h3>
        <div style={{display:"flex",alignItems:"center",gap:4,marginTop:2,flexWrap:"wrap"}}>
          <span style={{fontSize:11,color:"#5A6472"}}>Period:</span>
          {onChangeStartDay
            ? <select value={startDay} onChange={e=>onChangeStartDay(Number(e.target.value))}
                style={{fontSize:11,color:"#1E6FDB",fontWeight:700,border:"none",background:"transparent",outline:"none",cursor:"pointer",padding:0,fontFamily:"Inter,sans-serif"}}>
                {Array.from({length:maxDay||daysInMonth(month,year)},(_,i)=>i+1).filter(d=>d<=endDay).map(d=>(
                  <option key={d} value={d}>{d}/{month}/{year}</option>
                ))}
              </select>
            : <span style={{fontSize:11,color:"#5A6472"}}>{startDay}/{month}/{year}</span>
          }
          <span style={{fontSize:11,color:"#5A6472"}}>–</span>
          {onChangeEndDay
            ? <select value={endDay} onChange={e=>onChangeEndDay(Number(e.target.value))}
                style={{fontSize:11,color:"#1E6FDB",fontWeight:700,border:"none",background:"transparent",outline:"none",cursor:"pointer",padding:0,fontFamily:"Inter,sans-serif"}}>
                {Array.from({length:maxDay||daysInMonth(month,year)},(_,i)=>i+1).filter(d=>d>=startDay).map(d=>(
                  <option key={d} value={d}>{d}/{month}/{year}</option>
                ))}
              </select>
            : <span style={{fontSize:11,color:"#5A6472"}}>{endDay}/{month}/{year}</span>
          }
        </div>
      </div>
      <div style={{textAlign:"right"}}>
        <div style={{fontSize:10,color:"#5A6472"}}>Total</div>
        <div style={{fontWeight:700,fontSize:14,color:"#0A1628"}}>{fRM(grandT)}</div>
      </div>
    </div>
    <div style={{overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",minWidth:920,tableLayout:"fixed"}}>
        <colgroup><col style={{width:"22%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/><col style={{width:"13%"}}/></colgroup>
        <thead><tr>
          <th style={TH({textAlign:"left"})}>Branch</th>
          <th style={TH()}>Achievement</th>
          <th style={TH()}>Total Profit</th>
          <th style={TH()}>Walk In</th>
          <th style={TH()}>Invoice</th>
          <th style={TH()}>Balance</th>
          <th style={TH()}>Monthly Target</th>
        </tr></thead>
        <tbody>{[...BRANCH_ORDER].filter(b=>(targets?.bm?.[b]||0)>0||(bt[b]?.total||0)>0).sort((a,b2)=>{
            const pa=pctN(bt[a]?.total||0,targets?.bm?.[a]||0);
            const pb=pctN(bt[b2]?.total||0,targets?.bm?.[b2]||0);
            return pb-pa;
          }).map((b,i)=>{
          const wi=bt[b]?.wi||0,ae=bt[b]?.ae||0,total=wi+ae;
          const target=targets?.bm?.[b]||0,bal=target>0?total-target:null,over=target>0&&total>=target;
          const isOpen=!!(breakdownFor&&openB[b]);
          return <Fragment key={b}><tr className="shine-row" onClick={breakdownFor?()=>setOpenB(o=>({...o,[b]:!o[b]})):undefined} style={{background:isOpen?"#F7F9FC":"#fff",cursor:breakdownFor?"pointer":"default"}}>
            <td style={{...TD({textAlign:"left"})}}>
              <div style={{fontWeight:700,color:"#0A1628",fontSize:12,textTransform:"uppercase"}}>{breakdownFor&&<span style={{display:"inline-block",width:14,color:"#8A96A8",transition:"transform .15s",transform:isOpen?"rotate(90deg)":"none"}}>▸</span>}{branchMeta[b]?.name||b}</div>
              <div style={{fontSize:10,color:"#5A6472",marginTop:1}}>{branchMeta[b]?.manager}</div>
            </td>
            <td style={{...TD(),textAlign:"right"}}>
              {target>0?<AchBadge profit={total} target={target} size="xs" binary/>:<span style={{color:"#4A5568",fontSize:12}}>—</span>}
            </td>
            <td style={{...TD(),textAlign:"right"}}>
              <span style={{color:"#4A5568",fontSize:12}}>{total>0?`RM ${nc(total)}`:"—"}</span>
            </td>
            <td style={{...TD(),textAlign:"right"}}>
              <span style={{color:"#4A5568",fontSize:12}}>{wi!==0?`RM ${nc(wi)}`:"—"}</span>
            </td>
            <td style={{...TD(),textAlign:"right"}}>
              <span style={{color:"#4A5568",fontSize:12}}>{ae>0?`RM ${nc(ae)}`:"—"}</span>
            </td>
            <td style={{...TD(),textAlign:"right"}}>
              {bal===null?<span style={{color:"#4A5568",fontSize:12}}>—</span>
                :bal>=0?<span style={{color:"#4A5568",fontSize:12}}>+RM {nc(bal)}</span>
                :<span style={{color:"#4A5568",fontSize:12}}>RM {nc(Math.abs(bal))}</span>}
            </td>
            <td style={{...TD(),textAlign:"right"}}><span style={{color:"#4A5568",fontSize:12}}>{target>0?`RM ${nc(target)}`:"—"}</span></td>
          </tr>{isOpen&&<BranchBreakdownRow rows={breakdownFor(b)} colSpan={7} title={branchMeta[b]?.name||b}/>}</Fragment>;
        })}</tbody>
        <tfoot><tr style={{background:"#0A1628",fontSize:11}}>
          <td style={{padding:"9px 10px",fontWeight:600,color:"rgba(255,255,255,.6)",whiteSpace:"nowrap"}}>Total</td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}><AchBadge profit={grandT} target={grandTgt} size="xs" binary/></td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}><span style={{color:"rgba(255,255,255,.6)"}}>{grandT>0?`RM ${nc(grandT)}`:"—"}</span></td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}><span style={{color:"rgba(255,255,255,.6)"}}>{grandWI!==0?`RM ${nc(grandWI)}`:"—"}</span></td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}><span style={{color:"rgba(255,255,255,.6)"}}>{grandAE>0?`RM ${nc(grandAE)}`:"—"}</span></td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}>
            <span style={{color:"rgba(255,255,255,.6)"}}>
              {grandTgt>0?(grandT-grandTgt>=0?"+RM "+nc(grandT-grandTgt):"RM "+nc(Math.abs(grandT-grandTgt))):"—"}
            </span>
          </td>
          <td style={{padding:"9px 10px",textAlign:"right",whiteSpace:"nowrap"}}><span style={{color:"rgba(255,255,255,.6)"}}>{grandTgt>0?`RM ${nc(grandTgt)}`:"—"}</span></td>
        </tr></tfoot>
      </table>
    </div>
  </div>;
}

// ─── RANKING TABLE ─────────────────────────────────────────
function RankingTable({title,rows,showBonus,showPoints,branchMeta,period}){
  const StatusTagR=({status})=>{
    if(!status)return null;
    const s=status.toLowerCase(),isDir=s.includes("director"),isConf=s.includes("confirmed");
    const bg=isDir?"#F5F3FF":isConf?"#F0FDF4":"#EFF6FF",color=isDir?"#6D28D9":isConf?"#15803D":"#1D4ED8";
    const base=isDir?"Director":isConf?"Confirmed":"Probation";
    const pm=status.match(/\bP(\d+)\b/)||status.match(/Passed\s*(\d+)/i),fm=status.match(/\bF(\d+)\b/)||status.match(/Failed\s*(\d+)/i);
    const passed=pm?parseInt(pm[1]):null,failed=fm?parseInt(fm[1]):null;
    return <span style={{display:"inline-flex",alignItems:"center",gap:4,background:bg,color,padding:"1px 8px",borderRadius:20,fontSize:9,fontWeight:700,whiteSpace:"nowrap"}}>
      {base}
      {(passed!==null||failed!==null)&&<span style={{display:"flex",gap:2}}>
        <span style={{width:1,height:9,background:color+"50"}}/>
        {passed!==null&&<span style={{color:"#00C896",fontWeight:800}}>P{passed}</span>}
        {failed!==null&&<span style={{color:"#F0354B",fontWeight:800}}>F{failed}</span>}
      </span>}
    </span>;
  };

  const medals=["🥇","🥈","🥉"];
  return <div style={{marginBottom:24,display:"flex",flexDirection:"column",height:"100%"}}>
    <div style={{marginBottom:10,minHeight:36,flexShrink:0}}>
      <h3 style={{fontSize:13,fontWeight:800,color:"#0A1628",textTransform:"uppercase",letterSpacing:"0.05em",margin:0}}>{title}</h3>
      <div style={{fontSize:10,color:"#8A96A8",fontWeight:500,marginTop:3,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{period?`Period: ${period}`:"\u00A0"}</div>
    </div>
    <div style={{display:"flex",flexDirection:"column",gap:6,flex:1}}>
      {rows.map((r,i)=>{
        const p=pctN(r.profit,r.target),branchPct=r.branchPct||p,color=achColor(r.profit,r.target);
        const achBonus=branchPct>=120&&p>=100?calcAchievementBonus(branchPct,r.role||"sr"):0;
        const pts=calcRewardPoints(p,branchPct);
        const isTop=i<3;
        return <div key={i} style={{
          background:isTop?"linear-gradient(135deg,#0A1628,#162B52)":"#fff",
          border:isTop?"none":"1px solid #E4EAF2",
          borderRadius:10,padding:"10px 14px",
          boxShadow:isTop?"0 2px 8px rgba(10,22,40,.2)":"0 1px 3px rgba(10,22,40,.04)",
          display:"flex",alignItems:"center",gap:12,
          minHeight:60,
        }}>
          {/* Rank */}
          <div style={{flexShrink:0,width:32,textAlign:"center"}}>
            {i<3
              ? <span style={{fontSize:20,lineHeight:1}}>{medals[i]}</span>
              : <span style={{fontWeight:800,fontSize:13,color:"#8A96A8"}}>#{i+1}</span>}
          </div>
          {/* Name + status */}
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontWeight:700,fontSize:12,color:isTop?"#fff":"#0A1628",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{r.name}</div>
            <div style={{marginTop:2,display:"flex",gap:4,alignItems:"center",flexWrap:"wrap"}}>
              <StatusTagR status={r.status}/>
              {r.branch&&branchMeta&&<span style={{fontSize:9,color:isTop?"rgba(255,255,255,.4)":"#8A96A8",textTransform:"uppercase"}}>{(branchMeta[r.branch]?.name||r.branch).replace("EMAX ","")}</span>}
            </div>
          </div>
          {/* Achievement */}
          <div style={{flexShrink:0,textAlign:"right",display:"flex",flexDirection:"column",gap:2,minWidth:64}}>
            <div style={{fontWeight:800,fontSize:14,color:isTop?color:color,lineHeight:1.2}}>{r.target>0?pctN(r.profit,r.target).toFixed(1)+"%":"—"}</div>
            {showBonus&&<div style={{fontSize:10,fontWeight:700,lineHeight:1.2,color:achBonus>0?"#F5A623":(isTop?"rgba(255,255,255,.25)":"#CDD5E0")}}>{achBonus>0?fRM(achBonus):"—"}</div>}
            {showPoints&&<div style={{fontSize:10,fontWeight:700,lineHeight:1.2,color:pts>0?(isTop?"#93C5FD":"#1E6FDB"):(isTop?"rgba(255,255,255,.25)":"#CDD5E0")}}>{pts>0?pts.toLocaleString()+" pts":"—"}</div>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

// ─── BONUS REFERENCE ───────────────────────────────────────
function BonusReference(){
  const srTiers=[["120% – 129%","RM 300"],["130% – 139%","RM 350"],["140% – 149%","RM 400"],["150% – 159%","RM 450"],["160% +","RM 500+ (RM50/tier)"]];
  const bmTiers=[["120% – 129%","RM 500"],["130% – 139%","RM 1,000"],["140% – 149%","RM 1,500"],["150% – 159%","RM 2,000"],["160% +","RM 2,500+ (RM500/tier)"]];
  const ptsTiers=[["110%–119%","500"],["120%–129%","1,000"],["130%–139%","1,500"],["140%–149%","2,000"],["150%–159%","3,000"],["160%–169%","4,500"],["170%–179%","6,000"],["180%–189%","7,500"],["190%–199%","9,000"],["200%+","12,000"]];
  const TableCard=({title,rows,accent,note})=>(
    <div className="card" style={{padding:0,overflow:"hidden",borderTop:`3px solid ${accent}`}}>
      <div style={{padding:"12px 16px",borderBottom:"1px solid #E4EAF2"}}>
        <h4 style={{fontWeight:800,fontSize:12,color:"#0A1628",margin:0}}>{title}</h4>
        {note&&<p style={{fontSize:10,color:"#8A96A8",margin:"2px 0 0"}}>{note}</p>}
      </div>
      <table style={{width:"100%",borderCollapse:"collapse"}}>
        <thead><tr style={{background:"#F7F9FC"}}>
          <th style={{padding:"7px 14px",fontSize:10,fontWeight:700,color:"#8A96A8",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"left",borderBottom:"1px solid #E4EAF2"}}>Achievement</th>
          <th style={{padding:"7px 14px",fontSize:10,fontWeight:700,color:accent,textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right",borderBottom:"1px solid #E4EAF2"}}>Reward</th>
        </tr></thead>
        <tbody>{rows.map(([tier,reward],i)=>(
          <tr key={i} style={{borderBottom:"1px solid rgba(228,234,242,.6)",background:i%2===0?"#fff":"#F7F9FC"}}>
            <td style={{padding:"6px 14px",fontSize:11,color:"#4A5568"}}>{tier}</td>
            <td style={{padding:"6px 14px",fontSize:11,fontWeight:800,color:accent,textAlign:"right",}}>{reward}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
  return <div className="fade-in">
    <div style={{marginBottom:16,padding:"14px 18px",background:"#0F2040",borderRadius:10,border:"1px solid #162B52"}}>
      <h3 style={{fontWeight:800,fontSize:13,color:"#fff",margin:0,marginBottom:6}}>Eligibility Rules</h3>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,.6)",lineHeight:1.7}}>
          <span style={{color:"#F5A623",fontWeight:700}}>Achievement Bonus:</span> Branch must exceed 120% target. SR must achieve 100%+ personal target. BM qualifies on branch performance.
        </div>
        <div style={{fontSize:11,color:"rgba(255,255,255,.6)",lineHeight:1.7}}>
          <span style={{color:"#00C896",fontWeight:700}}>Reward Points:</span> Branch must hit 100%+. SR and BM must achieve 110%+ of their respective targets.
        </div>
      </div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:16}}>
      <TableCard title="SR Achievement Bonus" accent="#F5A623" note="Branch must exceed 120% to activate" rows={srTiers}/>
      <TableCard title="BM Achievement Bonus" accent="#F0354B" note="Branch must exceed 120% to activate" rows={bmTiers}/>
      <TableCard title="Reward Points (SR & BM)" accent="#1E6FDB" note="Branch 100%+ required; individual must hit 110%+" rows={ptsTiers}/>
    </div>
  </div>;
}

// ─── REPAIR TAB ─────────────────────────────────────────────
function RepairTab({month,year,endDay,refreshKey=0}){
  const [repairData,setRepairData]=useState({});
  const [loading,setLoading]=useState(true);
  const [editing,setEditing]=useState(null);
  const [editVal,setEditVal]=useState("");
  const days=Array.from({length:daysInMonth(month,year)},(_,i)=>i+1);
  const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  useEffect(()=>{
    setRepairData({});
    loadData(`emax_v5_repair_${year}_${month}`).then(d=>{setRepairData(d||{});setLoading(false);});
  },[month,year,refreshKey]);

  const handleSave=async(day,val)=>{
    const v=parseFloat(val)||0;
    const updated={...repairData};
    if(v!==0)updated[day]=v; else delete updated[day];
    setRepairData(updated);setEditing(null);
    await saveData(`emax_v5_repair_${year}_${month}`,updated);
  };

  const total=Object.values(repairData).reduce((s,v)=>s+(parseFloat(v)||0),0);
  const activeDays=Object.keys(repairData).filter(d=>repairData[d]!==0).length;

  if(loading)return <div style={{padding:32,textAlign:"center",color:"#8A96A8",fontSize:12}}>Loading...</div>;

  return <div className="fade-in" style={{maxWidth:520}}>
    <div className="card" style={{overflow:"hidden",padding:0}}>
      <div style={{background:"linear-gradient(135deg,#0A1628,#162B52)",padding:"12px 16px"}}>
        <div style={{fontSize:9,fontWeight:700,color:"rgba(255,255,255,.4)",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:4}}>EMAX NETWORK SDN BHD</div>
        <div style={{fontWeight:800,fontSize:16,color:"#fff",letterSpacing:"0.01em"}}>Repair & Service</div>
      </div>
      <div style={{padding:"5px 14px",background:"#0F2040",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,.55)"}}>{MONTHS[month-1]} {year} · {activeDays} {activeDays===1?"entry":"entries"}</div>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:10,color:"rgba(255,255,255,.4)",textTransform:"uppercase",letterSpacing:"0.06em"}}>Total</span>
          <span style={{fontWeight:700,fontSize:13,color:"#fff"}}>{total!==0?fRM(total):"—"}</span>
        </div>
      </div>
      <table style={{width:"100%",borderCollapse:"collapse"}}>
        <thead><tr style={{background:"#F7F9FC",borderBottom:"1px solid #E4EAF2"}}>
          <th style={{padding:"8px 16px",fontSize:10,fontWeight:700,color:"#8A96A8",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"left"}}>Date</th>
          <th style={{padding:"8px 16px",fontSize:10,fontWeight:700,color:"#8A96A8",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right"}}>Amount (RM)</th>
        </tr></thead>
        <tbody>
          {days.map(d=>{
            const val=repairData[d]||0;
            const isEditing=editing===d;
            return <tr key={d} style={{borderBottom:"1px solid rgba(228,234,242,.6)"}}>
              <td style={{padding:"7px 16px",fontSize:12,color:"#4A5568",fontWeight:val!==0?500:400}}>{d}/{month}/{year}</td>
              {isEditing
                ?<td style={{padding:"4px 12px",textAlign:"right"}}>
                  <input autoFocus type="number" step="0.01" value={editVal}
                    onChange={e=>setEditVal(e.target.value)}
                    onBlur={()=>handleSave(d,editVal)}
                    onKeyDown={e=>{if(e.key==="Enter")handleSave(d,editVal);if(e.key==="Escape")setEditing(null);}}
                    style={{width:120,padding:"4px 8px",border:"1.5px solid #0A1628",borderRadius:6,fontSize:12,outline:"none",textAlign:"right",fontFamily:"Inter,sans-serif"}}/>
                </td>
                :<td onClick={()=>{setEditVal(val!==0?val:"");setEditing(d);}}
                    style={{padding:"7px 16px",textAlign:"right",cursor:"pointer",fontSize:12,
                      color:val>0?"#0A1628":val<0?"#F0354B":"#CDD5E0",fontWeight:val!==0?600:400}}
                    title="Click to edit">
                    {val!==0?f2(val):"—"}
                  </td>
              }
            </tr>;
          })}
        </tbody>
        <tfoot><tr style={{background:"#0A1628"}}>
          <td style={{padding:"9px 16px",fontWeight:700,color:"rgba(255,255,255,.7)",fontSize:12}}>Total</td>
          <td style={{padding:"9px 16px",textAlign:"right",fontWeight:700,color:total!==0?"#fff":"rgba(255,255,255,.3)",fontSize:12}}>{total!==0?fRM(total):"—"}</td>
        </tr></tfoot>
      </table>
    </div>
    <p style={{fontSize:11,color:"#8A96A8",marginTop:8}}>Click any amount to edit. Press Enter or click away to save.</p>
  </div>;
}

// ─── PRINT BRANCH REPORT ───────────────────────────────────
function PrintBranchReport({branchId,records,targets,srList,branchMeta,onClose,month,year,days}){
  const ref=useRef();
  const bSRs=srList.filter(s=>s.branch===branchId&&!(s.status||'').toLowerCase().includes('resigned'));
  const bTarget=targets?.bm?.[branchId]||0;
  const bTotal=days.reduce((s,d)=>{
    const k=`${d}/${month}/${year}`,day=records[k]||{};
    let t=0;bSRs.forEach(sr=>t+=(day[sr.id]?.walkin||0)+(day[sr.id]?.aeon||0));
    return s+t;
  },0);
  const branchPct=pctN(bTotal,bTarget);
  const print=()=>{
    const w=window.open("","_blank");
    w.document.write(`<html><head><title>${branchMeta[branchId]?.name} Branch Report</title>
    <style>*{box-sizing:border-box;margin:0;padding:0;font-family:Inter,system-ui,sans-serif;}body{background:#fff;padding:16px;}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}
    @page{size:A3 landscape;margin:10mm;}</style></head><body>
    <div style="text-align:center;margin-bottom:12px;padding-bottom:10px;border-bottom:2px solid #0A1628">
      <div style="font-size:10px;color:#8A96A8;text-transform:uppercase;letter-spacing:.1em;font-weight:700">EMAX NETWORK SDN BHD</div>
      <div style="font-size:16px;font-weight:900;color:#0A1628">${branchMeta[branchId]?.name} — Monthly Report</div>
      <div style="font-size:11px;color:#4A5568">June ${year}</div>
    </div>`);
    w.document.write('<div class="grid">');
    w.document.write(ref.current.innerHTML);
    w.document.write('</div></body></html>');
    w.document.close();setTimeout(()=>w.print(),400);
  };

  return <div className="modal-overlay">
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:1200,maxHeight:"90vh",overflow:"auto",boxShadow:"0 24px 80px rgba(0,0,0,.4)"}}>
      <div style={{padding:"16px 24px",borderBottom:"1px solid #E4EAF2",display:"flex",justifyContent:"space-between",alignItems:"center",position:"sticky",top:0,background:"#fff",zIndex:1}}>
        <div>
          <h2 style={{fontSize:15,fontWeight:800,color:"#0A1628",margin:0}}>{branchMeta[branchId]?.name} — Branch Report</h2>
          <p style={{fontSize:11,color:"#8A96A8",margin:0,marginTop:1}}>June {year} · Preview before printing</p>
        </div>
        <div style={{display:"flex",gap:10}}>
          <button className="btn btn-success" onClick={print}>Print / Save PDF</button>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
      <div style={{padding:20,display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:14,alignItems:"start"}} ref={ref}>
        {bSRs.map(sr=><SRTable key={sr.id} sr={sr} records={records} targets={targets} branchPct={branchPct} onEdit={()=>{}} printMode={true} month={month} year={year} days={days}/>)}
        <BMTable branchId={branchId} records={records} targets={targets} srList={srList} branchMeta={branchMeta} onEdit={()=>{}} printMode={true} month={month} year={year} days={days}/>
      </div>

    </div>
  </div>;
}

// ─── UPLOAD PANEL ──────────────────────────────────────────
function UploadPanel({records,setRecords,srList,defaultBranch,recordsKey:rKey}){
  const [file,setFile]=useState(null);
  const [date,setDate]=useState(()=>{const d=new Date();return`${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()}`;});
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const [err,setErr]=useState("");

  const save=async()=>{
    if(!file){setErr("Please select a PDF file.");return;}
    setErr("");setSaving(true);
    try{
      const b64=await fileToB64(file);
      const pdfKey=`emax_v5_pdf_${defaultBranch}_${date.replace(/\//g,"_")}_${Date.now()}`;
      await saveData(pdfKey,{name:file.name,date,b64,branch:defaultBranch});
      const idxKey="emax_v5_pdf_index";
      const existing=await loadData(idxKey)||[];
      const arr=Array.isArray(existing)?existing:[];
      if(!arr.includes(pdfKey))arr.push(pdfKey);
      await saveData(idxKey,[...new Set(arr)]);
      setSaved(true);setTimeout(()=>{setSaved(false);setFile(null);},2000);
    }catch(e){setErr(e.message);}
    setSaving(false);
  };

  return <div style={{maxWidth:560,background:"#fff",border:"1px solid #E4EAF2",borderRadius:10,padding:16,marginTop:16}}>
    <div style={{fontWeight:700,fontSize:12,color:"#0A1628",marginBottom:12,textTransform:"uppercase",letterSpacing:"0.06em"}}>Daily AEON Profit Report — Upload PDF</div>
    <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end"}}>
      <div>
        <label style={{display:"block",fontSize:10,fontWeight:600,color:"#8A96A8",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.06em"}}>Report Date</label>
        <input className="input" type="text" value={date} onChange={e=>setDate(e.target.value)} placeholder="D/M/YYYY" style={{width:130,fontSize:12}}/>
      </div>
      <div style={{flex:1,minWidth:200}}>
        <label style={{display:"block",fontSize:10,fontWeight:600,color:"#8A96A8",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.06em"}}>PDF File</label>
        <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",border:`1.5px solid ${file?"#0A1628":"#E4EAF2"}`,borderRadius:7,cursor:"pointer",background:"#F7F9FC",fontSize:12,color:file?"#0A1628":"#8A96A8"}}>
          <input type="file" accept=".pdf" style={{display:"none"}} onChange={e=>setFile(e.target.files[0])}/>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          {file?file.name:"Choose PDF file"}
        </label>
      </div>
      <button onClick={save} disabled={saving||!file} style={{padding:"9px 18px",background:saved?"#00C896":"#0A1628",color:"#fff",border:"none",borderRadius:7,fontSize:12,fontWeight:700,fontFamily:"Inter,sans-serif",cursor:saving||!file?"not-allowed":"pointer",opacity:!file?0.5:1}}>
        {saved?"Saved!":saving?"Saving...":"Upload"}
      </button>
    </div>
    {err&&<div style={{color:"#F0354B",fontSize:11,marginTop:8}}>{err}</div>}
    {saved&&<div style={{color:"#00C896",fontSize:11,marginTop:8}}>PDF saved — viewers can now download it</div>}
  </div>;
}

// ─── TARGET MODAL ──────────────────────────────────────────
export function TargetModal({targets,setTargets,srList,branchMeta,onClose,currentMonth,currentYear,onSaveForMonth,isHR=false}){
  const MONTHS_LABEL=["January","February","March","April","May","June","July","August","September","October","November","December"];
  const [tgtMonth,setTgtMonth]=useState(currentMonth);
  const [tgtYear,setTgtYear]=useState(currentYear);
  const realNow=new Date();
  const hrLocked=isHR&&(tgtYear<realNow.getFullYear()||(tgtYear===realNow.getFullYear()&&tgtMonth<realNow.getMonth()+1));
  const [selBranch,setSelBranch]=useState("ALL");
  const [local,setLocal]=useState(JSON.parse(JSON.stringify(targets)));
  const [loading,setLoading]=useState(false);
  const [saved,setSaved]=useState(false);

  // When month/year changes, load that month's targets
  const loadMonthTargets=async(m,y)=>{
    setLoading(true);
    setTgtMonth(m);setTgtYear(y);
    const {loadData:ld}=await import("./storage/index.js");
    const t=await ld(`emax_v5_targets_${y}_${m}`);
    const tPrev=await ld(`emax_v5_targets_${m===1?y-1:y}_${m===1?12:m-1}`);
    const tUse=t||tPrev||targets;
    if(tUse?.bm)setLocal({bm:{...targets.bm,...tUse.bm},bmBonus:{...targets.bmBonus,...(tUse.bmBonus||{})},bmBasic:{...DEFAULT_TARGETS.bmBasic,...(tUse.bmBasic||{})},sr:{...targets.sr,...tUse.sr},bmName:{...tUse.bmName},bmStatus:{...tUse.bmStatus}});
    else setLocal({...JSON.parse(JSON.stringify(targets)),bmName:{},bmStatus:{},bmBasic:{}});
    setLoading(false);
  };

  const save=async()=>{
    if(onSaveForMonth)await onSaveForMonth(local,tgtMonth,tgtYear);
    else setTargets(local);
    setSaved(true);setTimeout(()=>setSaved(false),1500);
  };

  const setBM=(b,v)=>setLocal(p=>({...p,bm:{...p.bm,[b]:parseFloat(v)||0}}));
  const setBMB=(b,v)=>setLocal(p=>({...p,bmBonus:{...p.bmBonus,[b]:parseFloat(v)||0}}));
  const setBMBasic=(b,v)=>setLocal(p=>({...p,bmBasic:{...(p.bmBasic||{}),[b]:parseFloat(v)||0}}));
  const setSR=(id,field,v)=>setLocal(p=>({...p,sr:{...p.sr,[id]:{...p.sr?.[id],[field]:parseFloat(v)||0}}}));

  const branches=selBranch==="ALL"?BRANCH_ORDER:[selBranch];
  const [openB,setOpenB]=useState({});
  const [vw,setVw]=useState(typeof window!=="undefined"?window.innerWidth:1100);
  useEffect(()=>{const f=()=>setVw(window.innerWidth);window.addEventListener("resize",f);return()=>window.removeEventListener("resize",f);},[]);
  const wide=vw>=760;
  const fmRM=n=>"RM "+Number(n||0).toLocaleString();
  const [dirty,setDirty]=useState(false);
  const mark=()=>setDirty(true);
  const fieldS={padding:"9px 11px 9px 38px",fontSize:13.5,border:"1px solid #D1D5DB",borderRadius:8,background:hrLocked?"#F3F4F6":"#fff",color:"#111827",fontFamily:"inherit",width:"100%",boxSizing:"border-box",textAlign:"right"};
  const numBox=(v,on)=><div style={{position:"relative",width:"100%"}}><span style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)",fontSize:12.5,color:"#6B7280",pointerEvents:"none"}}>RM</span><input type="number" value={v||""} onChange={e=>{on(e.target.value);mark();}} placeholder="0" disabled={hrLocked} style={fieldS}/></div>;
  const Lbl=({children})=><div style={{fontSize:12,fontWeight:600,color:"#4B5563",marginBottom:5}}>{children}</div>;
  const selS={padding:"8px 30px 8px 11px",fontSize:13,border:"1px solid #D1D5DB",borderRadius:8,background:"#fff",color:"#111827",fontFamily:"inherit"};
  const totalBranch=branches.reduce((s,b)=>s+(+local.bm?.[b]||0),0);
  const monthLabel=`${MONTHS_LABEL[tgtMonth-1]} ${tgtYear}`;

  return <div className="modal-overlay">
    <div style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:1000,maxHeight:"92vh",overflow:"auto",border:"1px solid #E5E7EB",fontFamily:"Inter,system-ui,sans-serif",color:"#111827"}}>
      {/* Header */}
      <div style={{padding:wide?"22px 24px 0":"16px 16px 0",display:"flex",alignItems:"center",gap:10}}>
        <div style={{flex:1}}>
          <div style={{fontSize:wide?20:18,fontWeight:700}}>Set Targets</div>
          {wide&&<div style={{fontSize:13,color:"#6B7280",marginTop:3}}>Each month has its own targets. Choose a month, then edit by branch.</div>}
        </div>
        {saved&&<span style={{fontSize:13,color:"#047857",fontWeight:600}}>Saved</span>}
        <button onClick={onClose} style={{padding:"9px 14px",fontSize:13.5,fontWeight:600,borderRadius:8,border:"1px solid #D1D5DB",background:"#fff",color:"#111827",cursor:"pointer"}}>Close</button>
      </div>
      <div style={{padding:wide?"16px 24px 6px":"12px 16px 4px",display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
        <select value={tgtMonth} onChange={e=>{loadMonthTargets(parseInt(e.target.value),tgtYear);setDirty(false);}} style={{...selS,flex:wide?"0 0 auto":1}}>
          {MONTHS_LABEL.map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
        </select>
        <select value={tgtYear} onChange={e=>{loadMonthTargets(tgtMonth,parseInt(e.target.value));setDirty(false);}} style={{...selS,flex:wide?"0 0 auto":"0 0 92px"}}>
          {[2024,2025,2026,2027,2028].map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        <select value={selBranch} onChange={e=>setSelBranch(e.target.value)} style={{...selS,flex:wide?"0 0 auto":"1 1 100%"}}>
          <option value="ALL">All branches</option>
          {BRANCH_ORDER.map(b=><option key={b} value={b}>{b} — {branchMeta[b]?.name}</option>)}
        </select>
        <div style={{flex:1}}/>
        {wide&&<div style={{fontSize:13,color:"#6B7280"}}>Total branch targets <b style={{color:"#111827",fontSize:15,marginLeft:4}}>{fmRM(totalBranch)}</b></div>}
      </div>
      <div style={{margin:wide?"8px 24px 16px":"8px 16px 12px",fontSize:wide?13:12,color:hrLocked?"#4B5563":"#6B7280",lineHeight:1.45,background:hrLocked?"#F3F4F6":"transparent",padding:hrLocked?"10px 12px":0,borderRadius:8}}>
        {hrLocked?`${monthLabel} is a past month, so it is view only.`:(wide?"Changing targets only affects the month you have chosen. Other months are not touched.":"Only the chosen month changes.")}
      </div>

      <div style={{padding:wide?"0 24px 8px":"0 12px 8px"}}>
        {loading&&<div style={{textAlign:"center",padding:"32px 0",color:"#6B7280",fontSize:13}}>Loading targets for {monthLabel}…</div>}
        {!loading&&<>
          {!wide&&<div style={{fontSize:12.5,color:"#6B7280",margin:"0 4px 10px"}}>Total branch targets <b style={{color:"#111827"}}>{fmRM(totalBranch)}</b></div>}
          {branches.map(b=>{
            const bSRs=srList.filter(s=>srBranchIn(s,tgtMonth,tgtYear)===b&&srVisibleInMonth(s,tgtMonth,tgtYear));
            const bmName=branchMeta[b]?.manager??"";
            const open=selBranch!=="ALL"||!!openB[b];
            const srTotal=bSRs.reduce((s,x)=>s+(+local.sr?.[x.id]?.target||0),0);
            return <div key={b} style={{border:"1px solid #E5E7EB",borderRadius:10,marginBottom:12,background:"#fff"}}>
              <div onClick={()=>selBranch==="ALL"&&setOpenB(o=>({...o,[b]:!o[b]}))} style={{display:"flex",alignItems:"center",gap:12,padding:"14px 18px",cursor:selBranch==="ALL"?"pointer":"default"}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:15,fontWeight:700}}>{branchMeta[b]?.name||b}</div>
                  <div style={{fontSize:12.5,color:"#6B7280",marginTop:1}}>{bmName?`${bmName} · `:""}{bSRs.length} SR{bSRs.length!==1?"s":""}</div>
                </div>
                <div style={{textAlign:"right"}}><div style={{fontSize:11.5,color:"#6B7280"}}>Branch target</div><div style={{fontSize:14,fontWeight:700}}>{fmRM(local.bm?.[b])}</div></div>
                {selBranch==="ALL"&&<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0,transform:open?"rotate(180deg)":"none",transition:".15s"}}><path d="M6 9l6 6 6-6"/></svg>}
              </div>
              {open&&<div style={{borderTop:"1px solid #E5E7EB"}}>
                <div style={{padding:"16px 18px"}}>
                  <div style={{fontSize:13,fontWeight:700,marginBottom:10}}>Branch manager</div>
                  <div style={{display:"grid",gridTemplateColumns:wide?"repeat(3,1fr)":"1fr",gap:12}}>
                    <div><Lbl>Branch target</Lbl>{numBox(local.bm?.[b],v=>setBM(b,v))}</div>
                    <div><Lbl>Personal achievement bonus</Lbl>{numBox(local.bmBonus?.[b],v=>setBMB(b,v))}</div>
                    <div><Lbl>Monthly basic</Lbl>{numBox(local.bmBasic?.[b],v=>setBMBasic(b,v))}</div>
                  </div>
                </div>
                <div style={{borderTop:"1px solid #E5E7EB",padding:"16px 18px 6px",display:"flex",justifyContent:"space-between",alignItems:"baseline"}}>
                  <div style={{fontSize:13,fontWeight:700}}>Sales representatives</div>
                  {bSRs.length>0&&<div style={{fontSize:12.5,color:"#6B7280"}}>SR targets total <b style={{color:"#111827"}}>{fmRM(srTotal)}</b></div>}
                </div>
                {bSRs.length===0&&<div style={{padding:"6px 18px 16px",fontSize:12.5,color:"#6B7280"}}>No active SR for this branch in {monthLabel}.</div>}
                {bSRs.length>0&&(wide
                  ?<table style={{width:"100%",borderCollapse:"collapse"}}>
                    <thead><tr>{["Name","Type","Target","Personal bonus"].map((h,i)=><th key={h} style={{textAlign:i>1?"right":"left",fontSize:12,fontWeight:600,color:"#6B7280",padding:i===0?"9px 10px 9px 18px":"9px 10px",background:"#F9FAFB",borderTop:"1px solid #E5E7EB",borderBottom:"1px solid #E5E7EB"}}>{h}</th>)}</tr></thead>
                    <tbody>{bSRs.map(sr=><tr key={sr.id} style={{borderBottom:"1px solid #E5E7EB"}}>
                      <td style={{padding:"10px 10px 10px 18px"}}><div style={{fontSize:14,fontWeight:600}}>{sr.canon}</div><div style={{fontSize:12,color:"#6B7280"}}>{sr.id}</div></td>
                      <td style={{padding:10,fontSize:12,color:"#4B5563"}}>{sr.type}</td>
                      <td style={{padding:10,width:170}}>{numBox(local.sr?.[sr.id]?.target,v=>setSR(sr.id,"target",v))}</td>
                      <td style={{padding:"10px 18px 10px 10px",width:170}}>{numBox(local.sr?.[sr.id]?.bonus,v=>setSR(sr.id,"bonus",v))}</td>
                    </tr>)}</tbody>
                  </table>
                  :<div>{bSRs.map(sr=><div key={sr.id} style={{padding:"14px 18px",borderTop:"1px solid #E5E7EB"}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
                      <div><div style={{fontSize:14,fontWeight:600}}>{sr.canon}</div><div style={{fontSize:12,color:"#6B7280"}}>{sr.id}</div></div>
                      <span style={{fontSize:12,color:"#4B5563"}}>{sr.type}</span>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                      <div><Lbl>Target</Lbl>{numBox(local.sr?.[sr.id]?.target,v=>setSR(sr.id,"target",v))}</div>
                      <div><Lbl>Personal bonus</Lbl>{numBox(local.sr?.[sr.id]?.bonus,v=>setSR(sr.id,"bonus",v))}</div>
                    </div>
                  </div>)}</div>)}
              </div>}
            </div>;
          })}
        </>}
      </div>
      <div style={{position:"sticky",bottom:0,padding:wide?"13px 24px":"12px 16px",borderTop:"1px solid #E5E7EB",background:"#fff",borderRadius:"0 0 12px 12px",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <div style={{flex:wide?"1 1 160px":"1 1 100%",fontSize:13,color:dirty&&!hrLocked?"#92400E":"#6B7280"}}>{hrLocked?"View only":dirty?"You have unsaved changes":"No changes yet"}</div>
        <button onClick={onClose} style={{flex:wide?"0 0 auto":1,padding:"9px 16px",borderRadius:8,border:"1px solid #D1D5DB",background:"#fff",fontWeight:600,fontSize:13.5,color:"#111827",cursor:"pointer"}}>{hrLocked?"Close":"Cancel"}</button>
        {!hrLocked&&<button onClick={async()=>{await save();setDirty(false);}} disabled={!dirty} style={{flex:wide?"0 0 auto":2,padding:"9px 18px",borderRadius:8,border:"none",background:"#1F3A5F",color:"#fff",fontWeight:600,fontSize:13.5,cursor:dirty?"pointer":"default",opacity:dirty?1:.55}}>{wide?`Save ${monthLabel} targets${selBranch!=="ALL"?` · ${selBranch}`:""}`:"Save targets"}</button>}
      </div>
    </div>
  </div>;
}

// ─── SR/BM MANAGEMENT MODAL ────────────────────────────────
function StatusEditWidget({status,onSave,onViewHistory}){
  const [editing,setEditing]=useState(false);
  const ps=parseStatus(status);
  const [base,setBase]=useState(ps.base);
  const [p,setP]=useState(ps.p);
  const [f,setF]=useState(ps.f);
  const [desc,setDesc]=useState("");
  // resignDate must be declared before any early return (React hooks rule)
  const today=new Date();
  const todayStr=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  const [resignDate,setResignDate]=useState(todayStr);

  const startEdit=()=>{const cur=parseStatus(status);setBase(cur.base);setP(cur.p);setF(cur.f);setDesc("");setEditing(true);};

  if(!editing){
    return <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
      <span style={{fontSize:11,fontWeight:600,color:"#0A1628"}}>{status||"—"}</span>
      <button onClick={startEdit} style={{padding:"3px 8px",fontSize:10,fontWeight:700,border:"1px solid #E4EAF2",borderRadius:6,background:"#F7F9FC",color:"#4A5568",cursor:"pointer",fontFamily:"Inter,sans-serif",whiteSpace:"nowrap"}}>
        Edit
      </button>
      {onViewHistory&&<button onClick={onViewHistory} style={{padding:"3px 8px",fontSize:10,fontWeight:700,border:"1px solid #E4EAF2",borderRadius:6,background:"#fff",color:"#1E6FDB",cursor:"pointer",fontFamily:"Inter,sans-serif",whiteSpace:"nowrap"}}>
        History
      </button>}
    </div>;
  }

  const save=()=>{
    if(!desc.trim()){return;}
    const newStatus=buildStatus(base,p,f);
    // Pass resignDate along when saving Resigned status
    onSave(newStatus,desc.trim(),base==="Resigned"?resignDate:null);
    setEditing(false);
  };

  return <div style={{padding:10,background:"#F7F9FC",border:"1px solid #E4EAF2",borderRadius:8}}>
    <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6,flexWrap:"wrap"}}>
      <select className="input select" value={base} onChange={e=>setBase(e.target.value)} style={{width:"auto",minWidth:96,padding:"4px 22px 4px 8px",fontSize:11}}>
        {statusBaseOptions.map(s=><option key={s} value={s}>{s}</option>)}
      </select>
      {base!=="Director"&&base!=="Resigned"&&<>
        <label style={{fontSize:10,color:"#8A96A8"}}>P</label>
        <input type="number" min="0" className="input" value={p} onChange={e=>setP(Math.max(0,parseInt(e.target.value)||0))} style={{width:42,padding:"4px 4px",fontSize:11,textAlign:"center"}}/>
        <label style={{fontSize:10,color:"#8A96A8"}}>F</label>
        <input type="number" min="0" className="input" value={f} onChange={e=>setF(Math.max(0,parseInt(e.target.value)||0))} style={{width:42,padding:"4px 4px",fontSize:11,textAlign:"center"}}/>
      </>}
    </div>
    {base==="Resigned"&&<div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
      <label style={{fontSize:11,color:"#4A5568",whiteSpace:"nowrap"}}>Resignation Date:</label>
      <input type="date" className="input" value={resignDate} onChange={e=>setResignDate(e.target.value)} style={{fontSize:11,flex:1}}/>
    </div>}
    <input type="text" className="input" placeholder="Reason for change (required)" value={desc} onChange={e=>setDesc(e.target.value)} style={{fontSize:11,marginBottom:8}}/>
    <div style={{display:"flex",gap:6}}>
      <button onClick={()=>setEditing(false)} style={{flex:1,padding:"6px 0",fontSize:11,fontWeight:700,border:"1px solid #E4EAF2",borderRadius:6,background:"#fff",color:"#8A96A8",cursor:"pointer",fontFamily:"Inter,sans-serif"}}>Cancel</button>
      <button onClick={save} disabled={!desc.trim()} style={{flex:1,padding:"6px 0",fontSize:11,fontWeight:700,border:"none",borderRadius:6,background:!desc.trim()?"#E4EAF2":"#0A1628",color:!desc.trim()?"#8A96A8":"#fff",cursor:!desc.trim()?"not-allowed":"pointer",fontFamily:"Inter,sans-serif"}}>Save</button>
    </div>
  </div>;
}

// Small pencil affordance reused wherever a field is click-to-edit inline
// (same visual language as AttendanceTab.jsx's extra-staff edit icon), so
// clicking a name/ID isn't a hidden interaction.
const EDIT_PENCIL=<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;

function AdjustBalanceWidget({personId,balance,adjustBalance}){
  const [open,setOpen]=useState(false);
  const [amount,setAmount]=useState("");
  const [note,setNote]=useState("");
  const [mode,setMode]=useState("add"); // "add" | "subtract"
  const [submitting,setSubmitting]=useState(false);
  const popRef=useRef(null);

  const submit=async()=>{
    if(submitting)return; // guard against a double-click firing this twice before the first write finishes, which was crediting/debiting the same entry twice
    const n=Math.abs(Number(amount)||0);
    if(n===0||!note.trim()){return;}
    setSubmitting(true);
    await adjustBalance(personId,mode==="add"?n:-n,note.trim());
    setSubmitting(false);
    setAmount("");setNote("");setOpen(false);
  };

  // Click-outside and Escape both close the popover without submitting.
  useEffect(()=>{
    if(!open)return;
    const onDown=e=>{if(popRef.current&&!popRef.current.contains(e.target))setOpen(false);};
    const onKey=e=>{if(e.key==="Escape")setOpen(false);};
    document.addEventListener("mousedown",onDown);
    document.addEventListener("keydown",onKey);
    return()=>{document.removeEventListener("mousedown",onDown);document.removeEventListener("keydown",onKey);};
  },[open]);

  return <div style={{position:"relative"}} ref={popRef}>
    <div style={{display:"flex",alignItems:"center",gap:6}}>
      <span style={{fontWeight:700,fontSize:11,color:"#0A1628",whiteSpace:"nowrap"}}>{balance.toLocaleString()} pts</span>
      <button onClick={()=>setOpen(o=>!o)} style={{padding:"3px 8px",fontSize:10,fontWeight:700,border:"1px solid #E4EAF2",borderRadius:6,background:open?"#0A1628":"#F7F9FC",color:open?"#fff":"#4A5568",cursor:"pointer",fontFamily:"Inter,sans-serif",whiteSpace:"nowrap"}}>
        {open?"Cancel":"Adjust ±"}
      </button>
    </div>
    {open&&<div style={{position:"absolute",top:"100%",right:0,marginTop:6,padding:10,background:"#fff",border:"1px solid #E4EAF2",borderRadius:8,boxShadow:"0 4px 16px rgba(10,22,40,.15)",width:220,zIndex:50}}>
      <div style={{display:"flex",gap:6,marginBottom:6}}>
        <button onClick={()=>setMode("add")} style={{flex:1,padding:"5px 0",fontSize:11,fontWeight:700,border:"1px solid "+(mode==="add"?"#00C896":"#E4EAF2"),borderRadius:6,background:mode==="add"?"#00C89615":"#fff",color:mode==="add"?"#00C896":"#8A96A8",cursor:"pointer",fontFamily:"Inter,sans-serif"}}>+ Add</button>
        <button onClick={()=>setMode("subtract")} style={{flex:1,padding:"5px 0",fontSize:11,fontWeight:700,border:"1px solid "+(mode==="subtract"?"#F0354B":"#E4EAF2"),borderRadius:6,background:mode==="subtract"?"#F0354B15":"#fff",color:mode==="subtract"?"#F0354B":"#8A96A8",cursor:"pointer",fontFamily:"Inter,sans-serif"}}>− Subtract</button>
      </div>
      <input type="number" min="0" className="input" placeholder="Points amount" value={amount} onChange={e=>setAmount(e.target.value)} style={{fontSize:12,marginBottom:6}}/>
      <input type="text" className="input" placeholder="Reason / description (required)" value={note} onChange={e=>setNote(e.target.value)} style={{fontSize:12,marginBottom:8}}/>
      <button onClick={submit} disabled={!amount||!note.trim()||submitting} style={{width:"100%",padding:"7px 0",fontSize:12,fontWeight:700,border:"none",borderRadius:6,background:(!amount||!note.trim()||submitting)?"#E4EAF2":"#0A1628",color:(!amount||!note.trim()||submitting)?"#8A96A8":"#fff",cursor:(!amount||!note.trim()||submitting)?"not-allowed":"pointer",fontFamily:"Inter,sans-serif"}}>
        {submitting?"Saving…":`Confirm ${mode==="add"?"+":"−"}${amount||0} pts`}
      </button>
    </div>}
  </div>;
}

// ─── RECOVER REMOVED STAFF ───────────────────────────────────
// Sales records are saved per SR id, so deleting an SR from the roster never
// deletes their sales — it only hides them. This scans every saved month for
// SR ids that have records but are no longer in the roster, so they can be
// restored (as Resigned) and the old reports add up again.
function RecoverStaffModal({srList,onRestore,onClose}){
  const [rows,setRows]=useState(null);
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState("");
  const scan=async()=>{
    setBusy(true);setRows(null);
    const now=new Date(),cy=now.getFullYear(),cm=now.getMonth()+1;
    const known=new Set(srList.map(x=>x.id));
    const stats={};
    for(let y=2024;y<=cy;y++){
      for(let m=1;m<=(y===cy?cm:12);m++){
        setMsg(`Scanning ${m}/${y}…`);
        let r=null;try{r=await loadData(`emax_v5_records_${y}_${m}`);}catch(e){}
        if(!r)continue;
        const ym=`${y}-${String(m).padStart(2,"0")}`;
        Object.values(r).forEach(day=>{
          if(!day||typeof day!=="object")return;
          Object.keys(day).forEach(id=>{
            if(known.has(id)||id.startsWith("BM_"))return;
            const v=day[id]||{},amt=(v.walkin||0)+(v.aeon||0);
            if(!amt)return;
            const st=stats[id]||(stats[id]={id,total:0,first:ym,last:ym,months:{}});
            st.total+=amt;st.months[ym]=(st.months[ym]||0)+amt;
            if(ym<st.first)st.first=ym;if(ym>st.last)st.last=ym;
          });
        });
      }
    }
    const out=Object.values(stats).map(st=>{
      const d=DEFAULT_SR.find(x=>x.id===st.id);
      return{...st,name:d?.canon||"",branch:d?.branch||"",type:d?.type||"Online",pick:true};
    }).sort((a,b)=>b.last.localeCompare(a.last)||b.total-a.total);
    setRows(out);setBusy(false);setMsg(out.length?"":"No removed staff with sales found — every SR id in the sales records is already in the roster.");
  };
  const upd=(id,k,v)=>setRows(rs=>rs.map(r=>r.id===id?{...r,[k]:v}:r));
  const restore=async()=>{
    const pick=rows.filter(r=>r.pick);
    if(!pick.length){alert("Tick at least one person to restore.");return;}
    const bad=pick.find(r=>!r.name.trim()||!r.branch);
    if(bad){alert(`Please fill in the name and branch for ${bad.id} (or untick them).`);return;}
    const list=pick.map(r=>{const[y,m]=r.last.split("-").map(Number);const ld=new Date(y,m,0).getDate();return{id:r.id,canon:r.name.trim().toUpperCase(),branch:r.branch,type:r.type,status:"Resigned",joinDate:`${r.first}-01`,resignDate:`${r.last}-${String(ld).padStart(2,"0")}`,restoredFromRecords:true};});
    setBusy(true);await onRestore(list);setBusy(false);
    alert(`Restored ${list.length} staff as Resigned. Their sales now count again in the months they sold.`);onClose();
  };
  const inp={padding:"4px 7px",fontSize:12,border:"1px solid #D5DCE8",borderRadius:6,fontFamily:"Inter,sans-serif"};
  return <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:860,maxHeight:"88vh",display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{padding:"16px 22px",borderBottom:"1px solid #E4EAF2",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div><h2 style={{fontSize:15,fontWeight:800,margin:0,color:"#0A1628"}}>Recover Removed Staff</h2>
          <div style={{fontSize:11,color:"#8A96A8",marginTop:3}}>Finds staff who still have sales in the records but are missing from the roster.</div></div>
        <button className="btn btn-ghost" onClick={onClose}>Close</button>
      </div>
      <div style={{padding:"14px 22px",overflowY:"auto",flex:1}}>
        {!rows&&<button className="btn btn-success" disabled={busy} onClick={scan} style={{fontSize:13,padding:"9px 18px"}}>{busy?"Scanning…":"Scan all months"}</button>}
        {msg&&<div style={{fontSize:12,color:"#5A6472",marginTop:10}}>{msg}</div>}
        {rows&&rows.length>0&&<>
          <div style={{fontSize:12,color:"#5A6472",marginBottom:10}}>Names are filled in where the ID is known. Fill in the rest (name + branch) from your own knowledge, then restore. They come back as <b>Resigned</b>, effective their last month with sales.</div>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
            <thead><tr style={{textAlign:"left",color:"#8A96A8",fontSize:10,textTransform:"uppercase"}}><th></th><th>ID</th><th>Name</th><th>Branch</th><th>Type</th><th>Sales months</th><th style={{textAlign:"right"}}>Total sales</th></tr></thead>
            <tbody>{rows.map(r=><tr key={r.id} style={{borderTop:"1px solid #F0F2F5"}}>
              <td><input type="checkbox" checked={r.pick} onChange={e=>upd(r.id,"pick",e.target.checked)}/></td>
              <td style={{fontWeight:700,padding:"7px 6px"}}>{r.id}</td>
              <td><input style={{...inp,width:170}} value={r.name} placeholder="Full name" onChange={e=>upd(r.id,"name",e.target.value)}/></td>
              <td><select style={inp} value={r.branch} onChange={e=>upd(r.id,"branch",e.target.value)}><option value="">Branch…</option>{BRANCH_ORDER.map(b=><option key={b} value={b}>{b}</option>)}</select></td>
              <td><select style={inp} value={r.type} onChange={e=>upd(r.id,"type",e.target.value)}><option>Online</option><option>Offline</option></select></td>
              <td style={{color:"#5A6472"}}>{r.first} → {r.last}</td>
              <td style={{textAlign:"right",fontWeight:700}}>RM {Math.round(r.total).toLocaleString()}</td>
            </tr>)}</tbody>
          </table>
        </>}
      </div>
      {rows&&rows.length>0&&<div style={{padding:"12px 22px",borderTop:"1px solid #E4EAF2",display:"flex",justifyContent:"flex-end",gap:8}}>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-success" disabled={busy} onClick={restore}>{busy?"Restoring…":"Restore ticked staff"}</button>
      </div>}
    </div>
  </div>;
}

// ─── CORRECT PAST BRANCH ─────────────────────────────────────
// For an SR whose past months were recorded under the wrong branch (e.g. they
// moved branch but history says otherwise): sets the branch they really were
// in up to a given month, in their history AND in the frozen month snapshots,
// so those past months report under the right branch. From the next month
// onwards they stay in their current branch.
function CorrectBranchModal({srList,onSave,onClose}){
  const [id,setId]=useState("");
  const [was,setWas]=useState("");
  const [until,setUntil]=useState("");
  const [busy,setBusy]=useState(false);
  const sr=srList.find(x=>x.id===id);
  const go=async()=>{
    if(!sr||!was||!/^\d{4}-\d{2}$/.test(until)){alert("Choose the SR, the branch they were in, and the last month they were in it.");return;}
    if(was===sr.branch&&!confirm(`${sr.canon} is already in ${was} now. Continue anyway?`))return;
    setBusy(true);
    const[uy,um]=until.split("-").map(Number);
    let ny=uy,nm=um+1;if(nm>12){nm=1;ny++;}
    const nextYM=`${ny}-${String(nm).padStart(2,"0")}`;
    const kept=(sr.progressionHistory||[]).filter(h=>h.effectiveFrom!=="0000-00").map(h=>h.effectiveFrom<=until&&h.branch?{...h,branch:was}:h);
    const hasNext=kept.some(h=>h.effectiveFrom===nextYM&&h.branch);
    const hist=[{effectiveFrom:"0000-00",branch:was,status:sr.status,loggedAt:new Date().toISOString()},...kept,...(hasNext?[]:[{effectiveFrom:nextYM,branch:sr.branch,status:sr.status,loggedAt:new Date().toISOString()}])];
    // overwrite saved month snapshots up to `until`
    for(let y=2024;y<=uy;y++){
      for(let m=1;m<=(y===uy?um:12);m++){
        let snap=null;try{snap=await loadData(rosterKeyFor(y,m));}catch(e){}
        if(snap&&snap[sr.id]){snap={...snap,[sr.id]:{...snap[sr.id],branch:was}};rosterSnaps[`${y}-${m}`]=snap;await saveData(rosterKeyFor(y,m),snap);}
      }
    }
    await onSave(sr.id,hist);
    setBusy(false);
    alert(`${sr.canon}: reports up to ${until} now count under ${was}; from ${nextYM} they stay in ${sr.branch}. Reload the dashboard to see it.`);onClose();
  };
  const inp={padding:"7px 9px",fontSize:13,border:"1px solid #D5DCE8",borderRadius:8,fontFamily:"Inter,sans-serif",width:"100%"};
  return <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:440,padding:22}}>
      <h2 style={{fontSize:15,fontWeight:800,margin:0,color:"#0A1628"}}>Correct Past Branch</h2>
      <div style={{fontSize:11,color:"#8A96A8",margin:"4px 0 14px"}}>Fixes which branch a staff member's earlier months are reported under.</div>
      <label style={{fontSize:11,fontWeight:700,color:"#5A6472"}}>Staff</label>
      <select style={{...inp,marginBottom:10}} value={id} onChange={e=>setId(e.target.value)}><option value="">Choose…</option>{[...srList].sort((a,b)=>a.canon.localeCompare(b.canon)).map(x=><option key={x.id} value={x.id}>{x.canon} — now {x.branch} ({x.id})</option>)}</select>
      <label style={{fontSize:11,fontWeight:700,color:"#5A6472"}}>Branch they were really in</label>
      <select style={{...inp,marginBottom:10}} value={was} onChange={e=>setWas(e.target.value)}><option value="">Branch…</option>{BRANCH_ORDER.map(b=><option key={b} value={b}>{b}</option>)}</select>
      <label style={{fontSize:11,fontWeight:700,color:"#5A6472"}}>Last month in that branch</label>
      <input type="month" style={{...inp,marginBottom:16}} value={until} onChange={e=>setUntil(e.target.value)}/>
      <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-success" disabled={busy} onClick={go}>{busy?"Saving…":"Apply"}</button>
      </div>
    </div>
  </div>;
}

// ─── CORRECT PAST BRANCH MANAGER ─────────────────────────────
// Which manager's name a branch shows in a given month is stored in that
// month's targets (bmName). This sets it for a range of past months, so a
// manager who later moved branch is still shown at the branch they managed.
function CorrectBMModal({branchMeta,onClose,onDone}){
  const [branch,setBranch]=useState("");
  const [name,setName]=useState("");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [busy,setBusy]=useState(false);
  const go=async()=>{
    const re=/^\d{4}-\d{2}$/;
    if(!branch||!name.trim()||!re.test(from)||!re.test(to)||from>to){alert("Choose the branch, type the manager's name, and set the first and last month (first month must not be after the last).");return;}
    setBusy(true);
    const done=[],skipped=[];
    let[y,m]=from.split("-").map(Number);const[ty,tm]=to.split("-").map(Number);
    while(y<ty||(y===ty&&m<=tm)){
      const key=`emax_v5_targets_${y}_${m}`;
      let doc=null;try{doc=await loadData(key);}catch(e){}
      if(doc&&typeof doc==="object"&&Object.keys(doc).length){
        await saveData(key,{...doc,bmName:{...(doc.bmName||{}),[branch]:name.trim().toUpperCase()}});
        done.push(`${m}/${y}`);
      }else skipped.push(`${m}/${y}`);
      m++;if(m>12){m=1;y++;}
    }
    setBusy(false);
    alert(`${branchMeta[branch]?.name||branch}: manager set to ${name.trim().toUpperCase()} for ${done.length?done.join(", "):"no months"}.`+(skipped.length?`\nSkipped (no saved targets for that month): ${skipped.join(", ")}`:"")+"\nReload the dashboard to see it.");
    if(onDone)onDone();onClose();
  };
  const inp={padding:"7px 9px",fontSize:13,border:"1px solid #D5DCE8",borderRadius:8,fontFamily:"Inter,sans-serif",width:"100%"};
  const lb={fontSize:11,fontWeight:700,color:"#5A6472"};
  return <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:440,padding:22}}>
      <h2 style={{fontSize:15,fontWeight:800,margin:0,color:"#0A1628"}}>Correct Past Branch Manager</h2>
      <div style={{fontSize:11,color:"#8A96A8",margin:"4px 0 14px"}}>Sets who is shown as a branch's manager in past months.</div>
      <label style={lb}>Branch</label>
      <select style={{...inp,marginBottom:10}} value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Branch…</option>{BRANCH_ORDER.map(b=><option key={b} value={b}>{branchMeta[b]?.name||b} ({b})</option>)}</select>
      <label style={lb}>Manager in those months</label>
      <input style={{...inp,marginBottom:10}} value={name} placeholder="e.g. MUHAMMAD SUHAIDI" onChange={e=>setName(e.target.value)}/>
      <div style={{display:"flex",gap:10,marginBottom:16}}>
        <div style={{flex:1}}><label style={lb}>From month</label><input type="month" style={inp} value={from} onChange={e=>setFrom(e.target.value)}/></div>
        <div style={{flex:1}}><label style={lb}>To month</label><input type="month" style={inp} value={to} onChange={e=>setTo(e.target.value)}/></div>
      </div>
      <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-success" disabled={busy} onClick={go}>{busy?"Saving…":"Apply"}</button>
      </div>
    </div>
  </div>;
}

// ─── MANAGE STAFF (HR-style UI helpers) ────────────────────
const SM={ink:"#111827",mid:"#4B5563",light:"#6B7280",line:"#E5E7EB",soft:"#F9FAFB",navy:"#1F3A5F"};
const SM_MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const smField={width:"100%",padding:"9px 11px",fontSize:13.5,border:"1px solid #D1D5DB",borderRadius:8,background:"#fff",color:SM.ink,fontFamily:"inherit",boxSizing:"border-box"};
const SmIco=({d,c="currentColor",s=15})=><svg width={s} height={s} style={{flexShrink:0}} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>;
const SMI={role:"M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5",hist:"M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5M12 7v5l3 2",edit:"M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",swap:"M7 7h13l-4-4M17 17H4l4 4",out:"M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9",search:"M21 21l-4.3-4.3M11 18a7 7 0 110-14 7 7 0 010 14z",plus:"M12 5v14M5 12h14",info:"M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01",type:"M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8",tool:"M14.7 6.3a4 4 0 005 5L21 13l-8 8-4-4 8-8z",chev:"M6 9l6 6 6-6",user:"M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z"};
const smInitials=n=>(n||"?").trim().split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase();
const smDot=s=>/^resigned/i.test(s||"")?"#9CA3AF":/^(probation|training)/i.test(s||"")?"#D97706":"#059669";
const SmLbl=({children,hint})=><div style={{margin:"16px 0 6px"}}><div style={{fontSize:13,fontWeight:600,color:SM.ink}}>{children}</div>{hint&&<div style={{fontSize:12,color:SM.light,marginTop:1}}>{hint}</div>}</div>;
const smPad=n=>String(n).padStart(2,"0");

// One dialog for every staff action. It only collects the choices; the actual
// saving is done by SRBMModal (saveStaffUpdate etc.), so all existing rules
// (month-aware history, point burning, frozen past reports) stay in one place.
function StaffActionDialog({kind,p,branchMeta,month,year,onClose,onConfirm}){
  const branches=BRANCH_ORDER.filter(b=>branchMeta[b]);
  const nowYM=`${year}-${smPad(month)}`;
  const [m,setM]=useState(month),[y,setY]=useState(year);
  const [busy,setBusy]=useState(false);
  const [to,setTo]=useState(branches.find(b=>b!==p?.branch)||branches[0]);
  const [rb,setRb]=useState(p?.branch||branches[0]);
  const [ty,setTy]=useState(p?.type==="Offline"?"Offline":"Online");
  const [nm,setNm]=useState(p?.name||"");
  const [nid,setNid]=useState(p?.id||"");
  const [add,setAdd]=useState({id:"",canon:"",branch:branches[0]||"KM",type:"Online"});
  const ym=`${y}-${smPad(m)}`;
  const future=ym>nowYM;
  const nextM=m===12?1:m+1,nextY=m===12?y+1:y;
  const toBM=p?.kind==="sr";
  const replaced=kind==="role"&&toBM?branchMeta[rb]?.manager:"";
  const titles={transfer:"Transfer branch",role:toBM?"Change to Branch Manager":"Change to SR",type:"Change SR type",resign:"Record resignation",edit:"Edit name and ID",add:"Add staff"};
  const okLabel={transfer:"Confirm transfer",role:"Confirm change",type:"Save type",resign:"Confirm resignation",edit:"Save",add:"Add staff"}[kind];
  const needsMonth=kind!=="edit"&&kind!=="add";
  const blockFuture=(kind==="resign"||kind==="role")&&future;
  const invalid=blockFuture||(kind==="transfer"&&to===p.branch)||(kind==="edit"&&!nm.trim())||(kind==="add"&&(!add.id.trim()||!add.canon.trim()));
  const go=async()=>{
    if(invalid||busy)return;
    setBusy(true);
    try{
      if(kind==="transfer")await onConfirm({effectiveFrom:ym,newRole:"sr",newBranch:to,newType:p.type,status:"continue"});
      else if(kind==="role")await onConfirm({effectiveFrom:ym,newRole:toBM?"bm":"sr",newBranch:toBM?rb:p.branch,newType:ty,status:"continue"});
      else if(kind==="type")await onConfirm({type:ty,month:m,year:y});
      else if(kind==="resign")await onConfirm({effectiveFrom:ym,newRole:p.kind,newBranch:p.branch,newType:p.type,status:"Resigned"});
      else if(kind==="edit")await onConfirm({name:nm.trim(),id:nid.trim()});
      else if(kind==="add")await onConfirm({...add,id:add.id.trim().toUpperCase(),canon:add.canon.trim().toUpperCase(),status:"Training (P0 F0)",joinDate:ym});
      onClose();
    }catch(err){console.warn("staff action not saved",err);}finally{setBusy(false);}
  };
  const typeBtns=(val,set)=><div style={{display:"flex",gap:8}}>{["Online","Offline"].map(t=><button key={t} onClick={()=>set(t)} style={{flex:1,padding:"9px 10px",fontSize:13.5,fontWeight:600,borderRadius:8,cursor:"pointer",border:`1px solid ${val===t?SM.navy:"#D1D5DB"}`,background:val===t?"#EEF2F7":"#fff",color:SM.ink}}>{t}</button>)}</div>;
  const B=({children})=><b style={{color:SM.ink}}>{children}</b>;
  const bn=b=>branchMeta[b]?.name||b;
  return <div onMouseDown={e=>e.target===e.currentTarget&&onClose()} style={{position:"fixed",inset:0,background:"rgba(17,24,39,.5)",display:"flex",alignItems:"center",justifyContent:"center",padding:16,zIndex:2100,fontFamily:"Inter,system-ui,sans-serif"}}>
    <div style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:460,boxShadow:"0 20px 50px rgba(17,24,39,.25)",maxHeight:"92vh",overflowY:"auto"}}>
      <div style={{padding:"20px 22px 14px",borderBottom:`1px solid ${SM.line}`}}>
        <div style={{fontSize:16,fontWeight:700,color:SM.ink}}>{titles[kind]}</div>
        {p&&<div style={{fontSize:13,color:SM.light,marginTop:3}}>{p.name} · {p.role} · {bn(p.branch)}</div>}
      </div>
      <div style={{padding:"2px 22px 20px"}}>
        {kind==="add"&&<>
          <SmLbl>Staff ID</SmLbl><input style={smField} placeholder="EM0311" value={add.id} onChange={e=>setAdd(a=>({...a,id:e.target.value.toUpperCase()}))}/>
          <SmLbl>Full name</SmLbl><input style={smField} placeholder="FULL NAME" value={add.canon} onChange={e=>setAdd(a=>({...a,canon:e.target.value.toUpperCase()}))}/>
          <SmLbl>Branch</SmLbl><select style={smField} value={add.branch} onChange={e=>setAdd(a=>({...a,branch:e.target.value}))}>{branches.map(b=><option key={b} value={b}>{bn(b)}</option>)}</select>
          <SmLbl>SR type</SmLbl>{typeBtns(add.type,t=>setAdd(a=>({...a,type:t})))}
        </>}
        {kind==="edit"&&<>
          <SmLbl>Name</SmLbl><input style={smField} value={nm} onChange={e=>setNm(e.target.value)}/>
          <SmLbl hint="Changing an ID that already exists merges the two records. You will be asked to confirm.">Staff ID</SmLbl><input style={smField} value={nid} onChange={e=>setNid(e.target.value.toUpperCase())} placeholder={p.kind==="bm"?"e.g. EM0360":""}/>
        </>}
        {kind==="type"&&<><SmLbl>SR type</SmLbl>{typeBtns(ty,setTy)}</>}
        {kind==="role"&&<>
          {toBM
            ?<><SmLbl>Branch to manage</SmLbl><select style={smField} value={rb} onChange={e=>setRb(e.target.value)}>{branches.map(b=><option key={b} value={b}>{bn(b)}</option>)}</select></>
            :<><SmLbl>SR type</SmLbl>{typeBtns(ty,setTy)}</>}
        </>}
        {kind==="transfer"&&<><SmLbl>New branch</SmLbl><select style={smField} value={to} onChange={e=>setTo(e.target.value)}>{branches.filter(b=>b!==p.branch).map(b=><option key={b} value={b}>{bn(b)}</option>)}</select></>}
        {needsMonth&&<>
          <SmLbl hint="Any month can be chosen.">{kind==="type"?"Month":kind==="resign"?"Last working month":"Effective from"}</SmLbl>
          <div style={{display:"flex",gap:8}}>
            <select style={{...smField,flex:1}} value={m} onChange={e=>setM(+e.target.value)}>{SM_MONTHS.map((x,i)=><option key={i} value={i+1}>{x}</option>)}</select>
            <select style={{...smField,flex:"0 0 96px"}} value={y} onChange={e=>setY(+e.target.value)}>{[2024,2025,2026,2027,2028].map(x=><option key={x}>{x}</option>)}</select>
          </div>
        </>}
        {kind==="add"&&<>
          <SmLbl hint="Every new SR starts at Training (P0 F0).">Start month</SmLbl>
          <div style={{display:"flex",gap:8}}>
            <select style={{...smField,flex:1}} value={m} onChange={e=>setM(+e.target.value)}>{SM_MONTHS.map((x,i)=><option key={i} value={i+1}>{x}</option>)}</select>
            <select style={{...smField,flex:"0 0 96px"}} value={y} onChange={e=>setY(+e.target.value)}>{[2024,2025,2026,2027,2028].map(x=><option key={x}>{x}</option>)}</select>
          </div>
        </>}
        {blockFuture&&<div style={{marginTop:14,fontSize:13,color:"#991B1B"}}>Please choose the current month or an earlier month. A future date cannot be applied yet.</div>}
        {kind!=="edit"&&kind!=="add"&&<div style={{display:"flex",gap:10,background:SM.soft,border:`1px solid ${SM.line}`,borderRadius:8,padding:"11px 13px",marginTop:16,fontSize:13,color:SM.mid,lineHeight:1.55}}>
          <SmIco d={SMI.info} c={SM.light} s={16}/>
          <div>
            {kind==="role"&&<>From <B>{SM_MONTHS[m-1]} {y}</B>, {p.name} is a <B>{toBM?"Branch Manager":"SR"}</B> at <B>{bn(toBM?rb:p.branch)}</B>. Status restarts at Probation (P0 F0). The reward points balance carries over; the points history starts fresh.{replaced?<> This replaces the current manager, <B>{replaced}</B>.</>:null}</>}
            {kind==="type"&&<>{p.name} is shown as <B>{ty}</B> for <B>{SM_MONTHS[m-1]} {y}</B> only. Nothing else changes.</>}
            {kind==="resign"&&<>Counted in reports up to <B>{SM_MONTHS[m-1]} {y}</B>, removed from <B>{SM_MONTHS[nextM-1]} {nextY}</B>. Reward points ({(p.pts||0).toLocaleString()}){p.kind==="bm"?" are burned unless this person also works as an SR":" will be burned"}.</>}
            {kind==="transfer"&&<>Reports under <B>{bn(to)}</B> from <B>{SM_MONTHS[m-1]} {y}</B>. Earlier months stay under <B>{bn(p.branch)}</B>.</>}
            {kind!=="type"&&<div style={{marginTop:4}}>Past monthly reports and the Overview will not change.</div>}
          </div>
        </div>}
      </div>
      <div style={{padding:"13px 22px",borderTop:`1px solid ${SM.line}`,display:"flex",justifyContent:"flex-end",gap:8,background:SM.soft,borderRadius:"0 0 12px 12px"}}>
        <button onClick={onClose} style={{padding:"9px 16px",borderRadius:8,border:"1px solid #D1D5DB",background:"#fff",fontWeight:600,fontSize:13.5,color:SM.ink,cursor:"pointer"}}>Cancel</button>
        <button onClick={go} disabled={invalid||busy} style={{padding:"9px 18px",borderRadius:8,border:"none",background:kind==="resign"?"#991B1B":SM.navy,color:"#fff",fontWeight:600,fontSize:13.5,cursor:invalid||busy?"default":"pointer",opacity:invalid||busy?.5:1}}>{busy?"Saving…":okLabel}</button>
      </div>
    </div>
  </div>;
}

// One "Actions" button per row: dropdown on desktop, bottom sheet on mobile.
function StaffActionsMenu({p,wide,resignedTab,onPick}){
  const [pos,setPos]=useState(null);
  const btnRef=useRef(null);
  const isBM=p.kind==="bm";
  const groups=resignedTab
    ?[[{l:"Update status",d:SMI.edit,k:"status"},{l:"Employment history",d:SMI.hist,k:"hist"}]]
    :[
      [...(isBM?[]:[{l:"Transfer branch",d:SMI.swap,k:"transfer"}]),{l:isBM?"Change to SR":"Change to Branch Manager",d:SMI.role,k:"role"},...(isBM?[]:[{l:"Change SR type",d:SMI.type,k:"type"}])],
      [{l:"Edit name and ID",d:SMI.user,k:"edit"},{l:"Update status",d:SMI.edit,k:"status"},{l:"Employment history",d:SMI.hist,k:"hist"}],
      [{l:"Resign",d:SMI.out,k:"resign",danger:true}],
    ];
  const open=()=>{
    const r=btnRef.current.getBoundingClientRect();
    const h=groups.reduce((s,g)=>s+g.length*38+10,0)+8;
    const below=window.innerHeight-r.bottom;
    setPos({top:below<h+12?Math.max(8,r.top-h-4):r.bottom+4,left:Math.max(8,r.right-240)});
  };
  const pick=k=>{setPos(null);onPick(k,p);};
  const list=<div>{groups.map((g,gi)=><div key={gi} style={{padding:"4px 0",borderTop:gi?`1px solid ${SM.line}`:"none"}}>{g.map(it=><div key={it.k} onClick={()=>pick(it.k)} style={{display:"flex",alignItems:"center",gap:11,padding:wide?"9px 12px":"13px 16px",fontSize:wide?13:15,color:it.danger?"#991B1B":SM.ink,cursor:"pointer",borderRadius:6}} onMouseEnter={e=>wide&&(e.currentTarget.style.background="#F3F4F6")} onMouseLeave={e=>wide&&(e.currentTarget.style.background="transparent")}><SmIco d={it.d} c={it.danger?"#991B1B":SM.light} s={wide?15:18}/>{it.l}</div>)}</div>)}</div>;
  return <div>
    <button ref={btnRef} onClick={()=>pos?setPos(null):open()} style={{display:"flex",alignItems:"center",gap:6,padding:"7px 11px",fontSize:13,fontWeight:600,color:SM.navy,background:"#fff",border:"1px solid #D1D5DB",borderRadius:8,cursor:"pointer",whiteSpace:"nowrap",fontFamily:"inherit"}}>Actions<SmIco d={SMI.chev} c={SM.light} s={13}/></button>
    {pos&&wide&&<><div onClick={()=>setPos(null)} style={{position:"fixed",inset:0,zIndex:2000}}/><div style={{position:"fixed",top:pos.top,left:pos.left,background:"#fff",border:`1px solid ${SM.line}`,borderRadius:10,boxShadow:"0 10px 30px rgba(17,24,39,.15)",padding:4,zIndex:2001,width:240,fontFamily:"Inter,system-ui,sans-serif"}}>{list}</div></>}
    {pos&&!wide&&<div onClick={()=>setPos(null)} style={{position:"fixed",inset:0,background:"rgba(17,24,39,.45)",zIndex:2000,display:"flex",alignItems:"flex-end",fontFamily:"Inter,system-ui,sans-serif"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#fff",width:"100%",borderRadius:"16px 16px 0 0",paddingBottom:18,maxHeight:"85vh",overflowY:"auto"}}>
        <div style={{width:38,height:4,borderRadius:2,background:"#D1D5DB",margin:"9px auto 4px"}}/>
        <div style={{padding:"8px 16px 10px"}}><div style={{fontSize:15,fontWeight:700,color:SM.ink}}>{p.name}</div><div style={{fontSize:12.5,color:SM.light}}>{p.role} · {p.branchName}</div></div>
        <div style={{borderTop:`1px solid ${SM.line}`}}>{list}</div>
      </div></div>}
  </div>;
}

export function SRBMModal({canRecover=false,srList,setSrList,branchMeta,setBranchMeta,onClose,rewardBalances={},setRewardBalances=()=>{},rewardHistory={},setRewardHistory=()=>{},adjustBalance,statusHistory,setStatusHistory,month,year,setShowStatusHistoryModal,setStatusModalPerson,renameSRId,isHR=false}){
  const MONTHS_LABEL=["January","February","March","April","May","June","July","August","September","October","November","December"];
  const [localBM,setLocalBM]=useState(JSON.parse(JSON.stringify(branchMeta)));
  const [localSR,setLocalSR]=useState(JSON.parse(JSON.stringify(srList)));
  const [editSR,setEditSR]=useState(null);
  const [showRecover,setShowRecover]=useState(false);
  const [showFixBranch,setShowFixBranch]=useState(false);
  const [showFixBM,setShowFixBM]=useState(false);
  const [updatePerson,setUpdatePerson]=useState(null);
  const [expandedResigned,setExpandedResigned]=useState({});
  const [editSRId,setEditSRId]=useState(null); // {oldId, value} — separate from editSR (name) since renaming an ID needs its own validation/migration path
  const [srIdError,setSrIdError]=useState(null);
  const trySaveSRId=async(oldId,value)=>{
    const newId=value.trim();
    let res=await renameSRId(oldId,newId);
    if(!res.ok&&res.reason==="duplicate"){
      const proceed=confirm(`"${newId}" is already used by ${res.conflictName}. Since one agent should only have one ID, continuing will merge that record into this one — ${res.conflictName}'s existing entry will be removed and this SR will take over the ID. Continue?`);
      if(proceed)res=await renameSRId(oldId,newId,true);
      else return;
    }
    if(res.ok){
      // renameSRId already updated the parent's srList/Supabase — this
      // modal keeps its own separate local copy (localSR) for editing,
      // which doesn't refresh on its own, so mirror the same result here
      // too or the table won't visibly update.
      if(res.newSRList)setLocalSR(res.newSRList);
      setEditSRId(null);setSrIdError(null);
    }
    else if(res.reason!=="unchanged")setSrIdError("Could not save");
    else setEditSRId(null);
  };
  // Manager ID is a manually-entered field (Sophia/emaxhr set it themselves,
  // same ID format as SR ids) — the app never auto-generates one. This is
  // the BM-side equivalent of editSRId/trySaveSRId above: inline edit with
  // its own validation, since setting/changing a manager's ID also means
  // migrating their reward balance/points history (never status history —
  // that always stays branch-scoped) onto whatever key they're changing to.
  const [editBMId,setEditBMId]=useState(null); // {branch, value}
  const [bmIdError,setBmIdError]=useState(null);
  const renameManagerId=(branch,newManagerIdRaw)=>{
    const newManagerId=(newManagerIdRaw||"").trim().toUpperCase();
    const oldManagerId=localBM[branch]?.managerId||"";
    if(newManagerId===oldManagerId)return{ok:false,reason:"unchanged"};
    if(!newManagerId){
      // Clearing the id — nothing to migrate, their reward data (if any)
      // just stays parked under the old BM_<oldManagerId> key until a new
      // id is set.
      const updatedMeta={...localBM,[branch]:{...localBM[branch],managerId:undefined}};
      setLocalBM(updatedMeta);setBranchMeta(updatedMeta);saveData(BM_KEY,updatedMeta);
      return{ok:true};
    }
    // Sharing an id with another branch's manager (one person running two
    // branches) or reusing an existing SR's id (that SR is/was also this
    // manager) is both valid and expected — just confirm so a typo doesn't
    // silently merge reward identities.
    const usedByBranch=Object.keys(localBM).find(ob=>ob!==branch&&localBM[ob]?.managerId===newManagerId);
    const usedBySR=localSR.find(s=>s.id===newManagerId);
    if(usedByBranch||usedBySR){
      const who=usedByBranch?`${localBM[usedByBranch]?.manager||usedByBranch}'s branch (${usedByBranch})`:`SR ${usedBySR.canon} (${usedBySR.id})`;
      if(!confirm(`"${newManagerId}" is already used by ${who}. Assigning it here means this manager shares the same reward balance/points identity. Continue?`))return{ok:false,reason:"cancelled"};
    }
    const updatedMeta={...localBM,[branch]:{...localBM[branch],managerId:newManagerId}};
    setLocalBM(updatedMeta);setBranchMeta(updatedMeta);saveData(BM_KEY,updatedMeta);
    // Migrate this branch's reward balance/points history (NOT status
    // history — that stays branch-keyed forever) from the old key to the
    // new one. Non-destructive merge, same additive policy used elsewhere.
    const oldKey=`BM_${oldManagerId||branch}`,newKey=`BM_${newManagerId}`;
    if(oldKey!==newKey){
      const hasSourceData=rewardBalances[oldKey]!==undefined||(rewardHistory[oldKey]&&rewardHistory[oldKey].length);
      if(hasSourceData){
        const alreadyMerged=(rewardHistory[newKey]||[]).some(e=>e.mergedFromKey===oldKey);
        if(!alreadyMerged){
          const mergedBalance=((rewardBalances[oldKey]?.balance)||0)+((rewardBalances[newKey]?.balance)||0);
          const rb={...rewardBalances,[newKey]:{...(rewardBalances[newKey]||{}),balance:mergedBalance}};
          const mergedHist=[...(rewardHistory[newKey]||[]),...((rewardHistory[oldKey]||[]).map(e=>e.mergedFromKey?e:{...e,mergedFromKey:oldKey}))].sort((a,b)=>new Date(a.date)-new Date(b.date));
          const rh={...rewardHistory,[newKey]:mergedHist};
          setRewardBalances(rb);setRewardHistory(rh);
          saveData("emax_v5_reward_balance",rb);
          saveData("emax_v5_reward_history",rh);
        }
      }
    }
    return{ok:true};
  };
  const trySaveBMId=(branch,value)=>{
    const res=renameManagerId(branch,value);
    if(res.ok){setEditBMId(null);setBmIdError(null);}
    else if(res.reason==="cancelled"){/* leave the field open so they can retry */}
    else if(res.reason!=="unchanged")setBmIdError("Could not save");
    else setEditBMId(null);
  };
  const [newSR,setNewSR]=useState({id:"",canon:"",branch:"KM",type:"Online",status:"Training (P0 F0)",joinDate:`${year}-${String(month).padStart(2,"0")}`});
  const [filterBranch,setFilterBranch]=useState("ALL");
  const [searchQuery,setSearchQuery]=useState("");
  const [saved,setSaved]=useState(false);
  const [srSaved,setSRSaved]=useState(false);
  // Monthly type overrides — per month, per SR
  const typeMonth=month,typeYear=year;
  // HR may now pick any effective month inside each action's own dialog, and
  // every change is month-aware (past reports never change), so there is no
  // longer a blanket past-month lock on this screen.
  const hrLocked=false;
  const [typeOverrides,setTypeOverrides]=useState({});

  // Load type overrides whenever month/year changes
  useEffect(()=>{
    loadData(`emax_v5_sr_types_${typeYear}_${typeMonth}`).then(d=>setTypeOverrides(d||{}));
  },[typeMonth,typeYear]);

  // Get effective type for a given SR in the selected month
  const getType=(sr)=>typeOverrides[sr.id]||sr.type;

  // Save type override for a specific SR in the selected month
  const setTypeOverride=async(srId,newType)=>{
    const updated={...typeOverrides,[srId]:newType};
    setTypeOverrides(updated);
    await saveData(`emax_v5_sr_types_${typeYear}_${typeMonth}`,updated);
    setSRSaved(true);setTimeout(()=>setSRSaved(false),1500);
  };
  const saveBM=async()=>{setBranchMeta(localBM);await saveData(BM_KEY,localBM);setSaved(true);setTimeout(()=>setSaved(false),1500);};
  const saveSR=async(list)=>{setSrList(list);await saveData(SR_KEY,list);setSRSaved(true);setTimeout(()=>setSRSaved(false),1500);};
  const addSR=async(srIn)=>{
    const srToAdd={...(srIn||newSR)};
    if(!srToAdd.id||!srToAdd.canon){alert("SR ID and Name are required.");throw new Error("missing");}
    if(localSR.find(s=>s.id===srToAdd.id)){alert("SR ID already exists.");throw new Error("dup");}
    // joinDate already set in newSR state — store as "YYYY-MM"
    const updated=[...localSR,srToAdd];setLocalSR(updated);setEditSR(null);
    setNewSR({id:"",canon:"",branch:"KM",type:"Online",status:"Training (P0 F0)",joinDate:`${year}-${String(month).padStart(2,"0")}`});
    await saveSR(updated);
  };
  const updateSR=async(id,field,val)=>{const updated=localSR.map(s=>s.id===id?{...s,[field]:val}:s);setLocalSR(updated);await saveSR(updated);};
  const saveSRStatus=async(id,newStatus,desc,resignDate=null)=>{
    // If resigned, store resignDate on the SR object so monthly report can filter by it
    if(resignDate){
      const updated=srList.map(s=>s.id===id?{...s,status:newStatus,resignDate}:s);
      setSrList(updated);
      await saveData(SR_KEY,updated);
    } else {
      await updateSR(id,"status",newStatus);
    }
    if(resignDate||/^resigned/i.test(newStatus||"")){
      const bal=rewardBalances?.[id]?.balance||0;
      if(bal>0&&adjustBalance)await adjustBalance(id,-bal,`Resigned — ${bal.toLocaleString()} reward points burned`);
    }
    const hist=statusHistory[id]||[];
    const noteStr=resignDate?`${desc} (Resignation date: ${resignDate})`:desc;
    const newHist={...statusHistory,[id]:[...hist,{date:new Date().toISOString(),status:newStatus,event:isResignedStatus(newStatus)?"Resigned":"Status Change",note:noteStr}]};
    setStatusHistory(newHist);
    await saveData("emax_v5_status_history",newHist);
  };
  // Handles every kind of staff update from the unified panel: a plain
  // status/branch/type change, or a role change bridging SR list and
  // branchMeta correctly in either direction (SR promoted to Branch
  // Manager, or Branch Manager moved back to a regular SR) — something the
  // two data structures never automatically kept in sync before. Only
  // touches the "current" flat state if effectiveFrom is now or in the
  // past; a future-dated change is recorded in history only, same
  // now-vs-past-vs-future rule as everything else here.
  const saveStaffUpdate=async(person,{effectiveFrom,newRole,newBranch,newType,status})=>{
    const nowYM=`${year}-${String(month).padStart(2,"0")}`;
    const isNowOrPast=effectiveFrom<=nowYM;
    const isSR=person.kind==="sr";
    const roleChanging=newRole!==(isSR?"sr":"bm");
    // Employment/status history is always branch-scoped for a Branch
    // Manager (BM_<branch>), never managerId-scoped — even a manager who
    // runs multiple branches (e.g. one person managing both T5 and ITCC)
    // keeps a separate status log per branch. Only reward balance/points
    // history are shared across a manager's branches, via BM_<managerId>.
    const historyKey=isSR?person.sr.id:`BM_${person.branch}`;
    // A role change (SR↔BM) never carries forward employment/status
    // history, reward balance or reward-points history — it's a fresh
    // start in the new role/position, always at Probation (P0 F0),
    // regardless of what the update panel's status picker was set to.
    const resolvedStatus=roleChanging?"Probation (P0 F0)":(status==="continue"?(isSR?person.sr.status:person.status):status);
    // Employment history entry. `event` is the headline shown in the log
    // (Resigned / Branch Transfer / Promoted ... / Status Change). For role
    // changes the same entry is also written to the person's NEW history key,
    // so the log follows them into their new position.
    const logNote=(parts,event,altKey)=>{
      const note=`${event||"Staff update"} (effective ${effectiveFrom}): ${parts.join(", ")}`;
      const entry={date:new Date().toISOString(),status:status==="continue"?"—":status,event:event||"Status Change",effectiveFrom,note};
      const newHist={...statusHistory,[historyKey]:[...(statusHistory[historyKey]||[]),entry]};
      if(altKey&&altKey!==historyKey)newHist[altKey]=[...(statusHistory[altKey]||[]),entry];
      setStatusHistory(newHist);
      saveData("emax_v5_status_history",newHist);
    };
    let altHistoryKey=null;

    if(isSR&&!roleChanging){
      const sr=person.sr;
      const entry={effectiveFrom,branch:newBranch!==sr.branch?newBranch:undefined,status:resolvedStatus,loggedAt:new Date().toISOString()};
      // First recorded change for this SR: store a baseline of where they were
      // BEFORE it, so older months keep reading their original branch/status.
      const baseline=(sr.progressionHistory&&sr.progressionHistory.length)?[]:[{effectiveFrom:"0000-00",branch:sr.branch,status:sr.status,loggedAt:new Date().toISOString()}];
      const updated=localSR.map(s=>s.id!==sr.id?s:{
        ...s,
        progressionHistory:[...baseline,...(s.progressionHistory||[]),entry],
        ...(isNowOrPast?{branch:newBranch,status:resolvedStatus}:{}),
        ...(isNowOrPast&&/^resigned/i.test(resolvedStatus||"")&&!s.resignDate?{resignDate:`${effectiveFrom}-01`}:{}),
      });
      setLocalSR(updated);
      await saveSR(updated);
      if(isNowOrPast&&/^resigned/i.test(resolvedStatus||"")){
        const bal=rewardBalances?.[sr.id]?.balance||0;
        if(bal>0&&adjustBalance)await adjustBalance(sr.id,-bal,`Resigned — ${bal.toLocaleString()} reward points burned`);
      }
      if(isNowOrPast&&newType&&newType!==sr.type){
        const typeKey=`emax_v5_sr_types_${nowYM.split("-")[0]}_${parseInt(nowYM.split("-")[1])}`;
        const curTypes=(await loadData(typeKey))||{};
        await saveData(typeKey,{...curTypes,[sr.id]:newType});
      }
      logNote([newBranch!==sr.branch?`branch ${sr.branch} → ${newBranch}`:null,`status → ${resolvedStatus}`].filter(Boolean),isResignedStatus(resolvedStatus)?"Resigned":(newBranch!==sr.branch?"Branch Transfer":"Status Change"));

    }else if(isSR&&roleChanging){
      // SR → Branch Manager. Role change only resets STATUS and HISTORY —
      // it never resets the reward POINTS BALANCE. Status always starts
      // fresh at Probation (P0 F0) (see resolvedStatus above), and neither
      // status history nor reward-points history carry forward (historyKey
      // is the branch-scoped BM_<branch> key, which the promoted person's
      // SR-era statusHistory[sr.id] never fed into, and rewardHistory below
      // is deliberately left untouched). But the current balance NUMBER is
      // carried over so it doesn't silently look reset to 0 — just the
      // running total, not the log of how it got there.
      const sr=person.sr;
      if(isNowOrPast){
        const updatedMeta={...localBM,[newBranch]:{...localBM[newBranch],manager:sr.canon,managerId:sr.id,mStatus:resolvedStatus}};
        setLocalBM(updatedMeta);
        setBranchMeta(updatedMeta);
        await saveData(BM_KEY,updatedMeta);
        // Carry the reward balance NUMBER only (never rewardHistory) from
        // the SR identity key to the new BM identity key. If the new key
        // already somehow has a balance, we overwrite/set it to the old
        // key's number rather than summing — a role change is a single
        // continuous identity here (the managerId is just set to the SR's
        // own id), so there's no legitimate "reactivating a separate old
        // identity" case to add on top of.
        {
          const oldKey=sr.id,newKey=`BM_${sr.id}`;
          if(oldKey!==newKey){
            const carried=rewardBalances[oldKey]?.balance||0;
            const rb={...rewardBalances,[newKey]:{...(rewardBalances[newKey]||{}),balance:carried}};
            setRewardBalances(rb);
            await saveData("emax_v5_reward_balance",rb);
          }
        }
        const updated=localSR.map(s=>s.id!==sr.id?s:{
          ...s,
          status:"Promoted to Branch Manager",
          progressionHistory:[...(s.progressionHistory||[]),{effectiveFrom,role:"bm",branch:newBranch,status:resolvedStatus,loggedAt:new Date().toISOString()}],
        });
        setLocalSR(updated);
        await saveSR(updated);
      }else{
        const updated=localSR.map(s=>s.id!==sr.id?s:{...s,progressionHistory:[...(s.progressionHistory||[]),{effectiveFrom,role:"bm",branch:newBranch,status:resolvedStatus,loggedAt:new Date().toISOString()}]});
        setLocalSR(updated);
        await saveSR(updated);
      }
      logNote([`SR → Branch Manager (${branchMeta[newBranch]?.name||newBranch})`,`status → ${resolvedStatus}`],"Promoted to Branch Manager",`BM_${newBranch}`);

    }else if(!isSR&&!roleChanging){
      const b=person.branch;
      if(isNowOrPast){
        const updatedMeta={...localBM,[b]:{...localBM[b],mStatus:resolvedStatus}};
        setLocalBM(updatedMeta);
        setBranchMeta(updatedMeta);
        await saveData(BM_KEY,updatedMeta);
        if(isResignedStatus(resolvedStatus)){
          const bmKey=`BM_${localBM[b]?.managerId||b}`;
          const bal=rewardBalances?.[bmKey]?.balance||0;
          if(bal>0&&!isStillActiveSR(localSR,localBM[b]?.managerId,localBM[b]?.manager)&&adjustBalance)await adjustBalance(bmKey,-bal,`Resigned — ${bal.toLocaleString()} reward points burned`);
        }
      }
      logNote([`status → ${resolvedStatus}`],isResignedStatus(resolvedStatus)?"Resigned":"Status Change");

    }else{
      // Branch Manager → SR. Role change only resets STATUS and HISTORY —
      // it never resets the reward POINTS BALANCE. Status always starts
      // fresh at Probation (P0 F0) (see resolvedStatus above; the demoted
      // person's status history stays behind under BM_<branch> and reward
      // history is deliberately left untouched below), but the current
      // balance NUMBER is carried over to the new SR id so it doesn't
      // silently look reset to 0.
      const b=person.branch;
      if(isNowOrPast){
        const existingManagerId=localBM[b]?.managerId;
        let newId;
        if(existingManagerId&&!localSR.find(s=>s.id===existingManagerId)){
          newId=existingManagerId;
        }else{
          newId="BM"+b+nowYM.replace("-","");
          let suffix=1;
          while(localSR.find(s=>s.id===newId)){newId="BM"+b+nowYM.replace("-","")+"_"+suffix;suffix++;}
        }
        const newSR={id:newId,canon:person.name,branch:b,type:newType||"Online",status:resolvedStatus,joinDate:effectiveFrom};
        altHistoryKey=newId;
        const updatedSRList=[...localSR,newSR];
        setLocalSR(updatedSRList);
        await saveSR(updatedSRList);
        const updatedMeta={...localBM,[b]:{...localBM[b],manager:"",managerId:undefined,mStatus:""}};
        setLocalBM(updatedMeta);
        setBranchMeta(updatedMeta);
        await saveData(BM_KEY,updatedMeta);
        // Carry the reward balance NUMBER only (never rewardHistory) from
        // the manager's BM identity key to their new SR id. Overwrite/set
        // rather than sum at the new key, for the same reason as the SR→BM
        // direction above — see that comment.
        {
          const oldKey=`BM_${existingManagerId||b}`,newKey=newId;
          if(oldKey!==newKey){
            const carried=rewardBalances[oldKey]?.balance||0;
            const rb={...rewardBalances,[newKey]:{...(rewardBalances[newKey]||{}),balance:carried}};
            setRewardBalances(rb);
            await saveData("emax_v5_reward_balance",rb);
          }
        }
      }
      logNote([`Branch Manager → SR (${b})`,`status → ${resolvedStatus}`],"Changed from Branch Manager to SR",altHistoryKey);
    }
  };
  const saveBMStatus=async(b,newStatus,desc)=>{
    const updatedMeta={...branchMeta,[b]:{...branchMeta[b],mStatus:newStatus}};
    setBranchMeta(updatedMeta);
    await saveData(BM_KEY,updatedMeta);
    setLocalBM(p=>({...p,[b]:{...p[b],mStatus:newStatus}}));
    if(isResignedStatus(newStatus)){
      const bmKey=`BM_${branchMeta[b]?.managerId||b}`;
      const bal=rewardBalances?.[bmKey]?.balance||0;
      if(bal>0&&!isStillActiveSR(srList,branchMeta[b]?.managerId,branchMeta[b]?.manager)&&adjustBalance)await adjustBalance(bmKey,-bal,`Resigned — ${bal.toLocaleString()} reward points burned`);
    }
    const key=`BM_${b}`; // status/employment history is always branch-scoped, not managerId-scoped
    const hist=statusHistory[key]||[];
    const newHist={...statusHistory,[key]:[...hist,{date:new Date().toISOString(),status:newStatus,event:isResignedStatus(newStatus)?"Resigned":"Status Change",note:desc}]};
    setStatusHistory(newHist);
    await saveData("emax_v5_status_history",newHist);
  };
  const removeSR=async(sr)=>{
    if(!confirm(`Remove ${sr.canon} (${sr.id}) from the roster? They will be marked Resigned as of today (their sales stay in every report up to this month and are never deleted from past reports), and any reward points balance will be burned. Continue?`))return;
    const today=new Date();
    const rd=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
    const updated=localSR.map(s=>s.id===sr.id?{...s,status:"Resigned",resignDate:s.resignDate||rd,removedFromRoster:true}:s);
    setLocalSR(updated);await saveSR(updated);
    const bal=rewardBalances?.[sr.id]?.balance||0;
    if(bal>0&&adjustBalance)await adjustBalance(sr.id,-bal,`Removed from roster — ${bal.toLocaleString()} reward points burned`);
  };
  // All staff for this branch: BM + SRs (active + resigned)
  const allStaffForBranch=(b)=>{
    const active=localSR.filter(s=>s.branch===b&&srActiveInMonth(s,month,year)&&!(s.status||'').toLowerCase().includes('resigned'));
    const resigned=localSR.filter(s=>s.branch===b&&(s.status||'').toLowerCase().includes('resigned'));
    return{active,resigned};
  };
  // Real branch filter + name/ID search (item 2 of the Manage Staff UX
  // review) — filterBranch existed before but was never actually wired to
  // anything rendered; searchQuery is new.
  const matchesSearch=(nameOrIdHolder)=>{
    if(!searchQuery.trim())return true;
    const q=searchQuery.trim().toLowerCase();
    return (nameOrIdHolder?.canon||"").toLowerCase().includes(q)||(nameOrIdHolder?.id||"").toLowerCase().includes(q);
  };
  const visibleBranches=BRANCH_ORDER.filter(b=>filterBranch==="ALL"||b===filterBranch).filter(b=>{
    if(!searchQuery.trim())return true;
    const bm=localBM[b];
    const {active,resigned}=allStaffForBranch(b);
    const bmMatch=matchesSearch({canon:bm?.manager,id:bm?.managerId});
    return bmMatch||active.some(matchesSearch)||resigned.some(matchesSearch);
  });

  // ── New HR-style screen state ──
  const [tab,setTab]=useState("Active");
  const [posFilter,setPosFilter]=useState("ALL");
  const [adminOpen,setAdminOpen]=useState(false);
  const [dlg,setDlg]=useState(null); // {kind,p}
  const [vw,setVw]=useState(typeof window!=="undefined"?window.innerWidth:1100);
  useEffect(()=>{const f=()=>setVw(window.innerWidth);window.addEventListener("resize",f);return()=>window.removeEventListener("resize",f);},[]);
  const wide=vw>=760;
  const branchName=b=>branchMeta[b]?.name||localBM[b]?.name||b;
  const ptsOf=id=>rewardBalances?.[id]?.balance||0;
  const buildRows=()=>{
    const rows=[];
    BRANCH_ORDER.forEach(b=>{
      const bm=localBM[b];
      if(bm?.manager){
        const bmKey=`BM_${bm.managerId||b}`;
        rows.push({key:`BM_${b}`,kind:"bm",branch:b,branchName:branchName(b),name:bm.manager,id:bm.managerId||"",role:"Branch Manager",status:bm.mStatus||"",pts:ptsOf(bmKey),ptsId:bmKey,resigned:isResignedStatus(bm.mStatus)});
      }
      localSR.filter(s=>s.branch===b&&srActiveInMonth(s,month,year)).forEach(sr=>{
        const st=(sr.status||"");
        if(/^promoted/i.test(st))return;
        rows.push({key:sr.id,kind:"sr",sr,branch:b,branchName:branchName(b),name:sr.canon,id:sr.id,type:getType(sr),role:`SR · ${getType(sr)}`,status:st,pts:ptsOf(sr.id),ptsId:sr.id,resigned:/resigned/i.test(st),resignDate:sr.resignDate});
      });
    });
    return rows;
  };
  const allRows=buildRows();
  const activeAllRows=allRows.filter(r=>!r.resigned),resignedAllRows=allRows.filter(r=>r.resigned);
  const q=searchQuery.trim().toLowerCase();
  const passFilters=r=>(filterBranch==="ALL"||r.branch===filterBranch)&&(posFilter==="ALL"||(posFilter==="BM"?r.kind==="bm":r.kind==="sr"))&&(!q||(r.name||"").toLowerCase().includes(q)||(r.id||"").toLowerCase().includes(q));
  const shownRows=(tab==="Active"?activeAllRows:resignedAllRows).filter(passFilters);

  const doPick=(k,p)=>{
    if(k==="hist"){if(setShowStatusHistoryModal){setStatusModalPerson(p.kind==="bm"?`BM_${p.branch}`:p.id);setShowStatusHistoryModal(true);}return;}
    if(k==="status"){setUpdatePerson(p.kind==="bm"?{kind:"bm",branch:p.branch,name:p.name,status:p.status}:{kind:"sr",sr:p.sr});return;}
    setDlg({kind:k,p});
  };
  const handleDialog=async(payload)=>{
    const {kind,p}=dlg;
    if(kind==="add"){await addSR(payload);return;}
    if(kind==="type"){
      const key=`emax_v5_sr_types_${payload.year}_${payload.month}`;
      const cur=(await loadData(key))||{};
      const upd={...cur,[p.id]:payload.type};
      await saveData(key,upd);
      if(payload.year===typeYear&&payload.month===typeMonth)setTypeOverrides(upd);
      setSRSaved(true);setTimeout(()=>setSRSaved(false),1500);
      return;
    }
    if(kind==="edit"){
      if(p.kind==="sr"){
        if(payload.name!==p.name)await updateSR(p.id,"canon",payload.name);
        if(payload.id!==p.id&&payload.id)await trySaveSRId(p.id,payload.id);
      }else{
        if(payload.name!==p.name){
          const upd={...localBM,[p.branch]:{...localBM[p.branch],manager:payload.name}};
          setLocalBM(upd);setBranchMeta(upd);await saveData(BM_KEY,upd);
          setSRSaved(true);setTimeout(()=>setSRSaved(false),1500);
        }
        if(payload.id!==p.id)trySaveBMId(p.branch,payload.id);
      }
      return;
    }
    // transfer / role / resign → the same month-aware save used everywhere
    await saveStaffUpdate(p.kind==="bm"?{kind:"bm",branch:p.branch,name:p.name,status:p.status}:{kind:"sr",sr:p.sr},payload);
    setSRSaved(true);setTimeout(()=>setSRSaved(false),1500);
  };

  const Tab=({t,n})=><button onClick={()=>setTab(t)} style={{padding:"10px 2px",marginRight:22,fontSize:14,fontWeight:tab===t?700:500,color:tab===t?SM.ink:SM.light,background:"none",border:"none",borderBottom:`2px solid ${tab===t?SM.navy:"transparent"}`,cursor:"pointer",fontFamily:"inherit"}}>{t} <span style={{color:SM.light,fontWeight:500}}>({n})</span></button>;
  const selS={...smField,width:"auto",padding:"8px 30px 8px 11px",fontSize:13};
  const person=r=><div style={{display:"flex",alignItems:"center",gap:11,minWidth:0}}>
    <div style={{width:34,height:34,borderRadius:"50%",background:"#E5E7EB",color:SM.mid,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,flexShrink:0}}>{smInitials(r.name)}</div>
    <div style={{minWidth:0}}><div style={{fontSize:14,fontWeight:600,color:SM.ink,whiteSpace:"nowrap"}}>{r.name}</div><div style={{fontSize:12,color:SM.light,whiteSpace:"nowrap"}}>{r.role}{r.id?` · ${r.id}`:""}</div></div>
  </div>;
  const statusEl=r=><span style={{display:"inline-flex",alignItems:"center",gap:7,fontSize:13,color:SM.mid,whiteSpace:"nowrap"}}><span style={{width:7,height:7,borderRadius:"50%",background:smDot(r.status)}}/>{r.status||"No status set"}</span>;
  const ptsEl=r=>!isHR?<AdjustBalanceWidget personId={r.ptsId} balance={r.pts} adjustBalance={adjustBalance}/>:<span style={{fontSize:13,fontWeight:600,color:SM.ink}}>{r.pts.toLocaleString()}</span>;
  const resignedDate=r=>r.resignDate?r.resignDate.split("-").reverse().join("/"):"—";

  return <div className="modal-overlay">
    <div style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:1000,maxHeight:"92vh",overflow:"auto",border:`1px solid ${SM.line}`,fontFamily:"Inter,system-ui,sans-serif",color:SM.ink}}>
      <div style={{padding:wide?"22px 24px 0":"16px 16px 0",display:"flex",gap:10,alignItems:"center"}}>
        <div style={{flex:"1 1 auto",minWidth:0}}>
          <div style={{fontSize:wide?20:17,fontWeight:700,whiteSpace:"nowrap"}}>Manage Staff</div>
          {wide&&<div style={{fontSize:13,color:SM.light,marginTop:3}}>Add staff, transfer branches and record resignations.</div>}
        </div>
        {(saved||srSaved)&&<span style={{fontSize:13,color:"#047857",fontWeight:600}}>Saved</span>}
        <div style={{position:"relative",display:"flex",gap:wide?8:6,flexShrink:0}}>
          {canRecover&&<>
            <button onClick={()=>setAdminOpen(a=>!a)} style={{display:"flex",alignItems:"center",gap:7,padding:"9px 13px",fontSize:13,fontWeight:600,borderRadius:8,border:"1px solid #D1D5DB",background:"#fff",color:SM.ink,cursor:"pointer",fontFamily:"inherit"}}><SmIco d={SMI.tool} c={SM.mid}/>{wide&&<>Admin tools<SmIco d={SMI.chev} c={SM.light} s={13}/></>}</button>
            {adminOpen&&<><div onClick={()=>setAdminOpen(false)} style={{position:"fixed",inset:0,zIndex:20}}/><div style={{position:"absolute",right:0,top:42,background:"#fff",border:`1px solid ${SM.line}`,borderRadius:8,boxShadow:"0 8px 24px rgba(17,24,39,.12)",padding:4,zIndex:21,width:240}}>
              <div style={{fontSize:11,fontWeight:600,color:SM.light,padding:"7px 10px 3px"}}>Visible to Sophia only</div>
              {[["Recover removed staff",()=>setShowRecover(true)],["Correct past branch",()=>setShowFixBranch(true)],["Correct past manager",()=>setShowFixBM(true)]].map(([l,fn])=><div key={l} onClick={()=>{setAdminOpen(false);fn();}} style={{padding:"9px 10px",fontSize:13,color:SM.ink,borderRadius:6,cursor:"pointer"}} onMouseEnter={e=>e.currentTarget.style.background="#F3F4F6"} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>{l}</div>)}
            </div></>}
          </>}
          <button onClick={()=>setDlg({kind:"add",p:null})} style={{display:"flex",alignItems:"center",gap:wide?7:5,whiteSpace:"nowrap",padding:wide?"9px 15px":"9px 11px",fontSize:wide?13.5:13,fontWeight:600,borderRadius:8,border:"none",background:SM.navy,color:"#fff",cursor:"pointer",fontFamily:"inherit"}}><SmIco d={SMI.plus} c="#fff"/>{wide?"Add staff":"Add"}</button>
          <button onClick={onClose} style={{whiteSpace:"nowrap",padding:wide?"9px 14px":"9px 11px",fontSize:wide?13.5:13,fontWeight:600,borderRadius:8,border:"1px solid #D1D5DB",background:"#fff",color:SM.ink,cursor:"pointer",fontFamily:"inherit"}}>Close</button>
        </div>
      </div>
      <div style={wide?{margin:"16px 24px 0",display:"flex",gap:10,background:SM.soft,border:`1px solid ${SM.line}`,borderRadius:8,padding:"10px 13px",fontSize:13,color:SM.mid}:{margin:"10px 16px 0",display:"flex",gap:7,fontSize:12,color:SM.light,lineHeight:1.45}}><SmIco d={SMI.info} c={SM.light} s={14}/><div>{wide?"Changes apply from the effective month you choose. Past monthly reports and the Overview never change.":"Changes apply from the month you choose. Past reports never change."}</div></div>
      <div style={{padding:wide?"6px 24px 0":"2px 16px 0",borderBottom:`1px solid ${SM.line}`,marginTop:10}}>
        <Tab t="Active" n={activeAllRows.length}/><Tab t="Resigned" n={resignedAllRows.length}/>
      </div>
      <div style={{padding:wide?"14px 24px":"12px 16px",display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
        <div style={{flex:"1 1 220px",display:"flex",alignItems:"center",gap:8,border:"1px solid #D1D5DB",borderRadius:8,padding:"8px 11px"}}><SmIco d={SMI.search} c={SM.light}/><input value={searchQuery} onChange={e=>setSearchQuery(e.target.value)} placeholder="Search by name or ID" style={{flex:1,border:"none",outline:"none",fontSize:13.5,fontFamily:"inherit",minWidth:0,background:"transparent"}}/></div>
        <select value={filterBranch} onChange={e=>setFilterBranch(e.target.value)} style={wide?selS:{...selS,flex:1}}><option value="ALL">All branches</option>{BRANCH_ORDER.map(b=><option key={b} value={b}>{branchName(b)}</option>)}</select>
        <select value={posFilter} onChange={e=>setPosFilter(e.target.value)} style={wide?selS:{...selS,flex:1}}><option value="ALL">All positions</option><option value="BM">Branch Manager</option><option value="SR">SR</option></select>
      </div>
      {wide
        ?<table style={{width:"100%",borderCollapse:"collapse"}}>
          <thead><tr>{(tab==="Active"?["Employee","Branch","Status","Points",""]:["Employee","Branch","Resigned","Points",""]).map((h,i)=><th key={i} style={{textAlign:i===3?"right":"left",fontSize:12,fontWeight:600,color:SM.light,padding:i===0?"9px 14px 9px 24px":"9px 14px",background:SM.soft,borderTop:`1px solid ${SM.line}`,borderBottom:`1px solid ${SM.line}`}}>{h}</th>)}</tr></thead>
          <tbody>{shownRows.map(r=><tr key={r.key} style={{borderBottom:`1px solid ${SM.line}`}}>
            <td style={{padding:"12px 10px 12px 24px"}}>{person(r)}</td>
            <td style={{fontSize:13,color:SM.mid,padding:"12px 10px",whiteSpace:"nowrap"}}>{r.branchName}</td>
            <td style={{padding:"12px 10px"}}>{tab==="Active"?statusEl(r):<span style={{fontSize:13,color:SM.mid}}>{resignedDate(r)}</span>}</td>
            <td style={{textAlign:"right",padding:"12px 10px"}}><div style={{display:"flex",justifyContent:"flex-end"}}>{ptsEl(r)}</div></td>
            <td style={{padding:"12px 24px 12px 10px",textAlign:"right"}}><div style={{display:"flex",justifyContent:"flex-end"}}><StaffActionsMenu p={r} wide resignedTab={tab==="Resigned"} onPick={doPick}/></div></td>
          </tr>)}</tbody>
        </table>
        :<div>{shownRows.map(r=><div key={r.key} style={{padding:"14px 16px",borderTop:`1px solid ${SM.line}`,display:"flex",alignItems:"center",gap:10}}>
          <div style={{flex:1,minWidth:0}}>
            {person(r)}
            <div style={{margin:"8px 0 0 45px",display:"flex",flexWrap:"wrap",gap:"3px 12px",alignItems:"center",fontSize:12.5,color:SM.mid}}>
              <span>{r.branchName}</span>{tab==="Active"?statusEl(r):<span>Resigned {resignedDate(r)}</span>}{ptsEl(r)}
            </div>
          </div>
          <StaffActionsMenu p={r} wide={false} resignedTab={tab==="Resigned"} onPick={doPick}/>
        </div>)}</div>}
      {shownRows.length===0&&<div style={{padding:"28px 24px",textAlign:"center",color:SM.light,fontSize:13,borderTop:`1px solid ${SM.line}`}}>{q||filterBranch!=="ALL"||posFilter!=="ALL"?"No staff match these filters.":`No ${tab.toLowerCase()} staff.`}</div>}
      <div style={{padding:"12px 24px",fontSize:12.5,color:SM.light}}>Showing {shownRows.length} of {(tab==="Active"?activeAllRows:resignedAllRows).length} {tab.toLowerCase()} staff</div>
    </div>
    {canRecover&&showFixBM&&<CorrectBMModal branchMeta={branchMeta} onClose={()=>setShowFixBM(false)}/>}
    {canRecover&&showFixBranch&&<CorrectBranchModal srList={localSR} onClose={()=>setShowFixBranch(false)} onSave={async(sid,hist)=>{const updated=localSR.map(x=>x.id===sid?{...x,progressionHistory:hist}:x);setLocalSR(updated);await saveSR(updated);}}/>}
    {canRecover&&showRecover&&<RecoverStaffModal srList={localSR} onClose={()=>setShowRecover(false)} onRestore={async(list)=>{const updated=[...localSR,...list];setLocalSR(updated);await saveSR(updated);}}/>}
    {dlg&&<StaffActionDialog kind={dlg.kind} p={dlg.p} branchMeta={branchMeta} month={month} year={year} onClose={()=>setDlg(null)} onConfirm={handleDialog}/>}
    {updatePerson&&<StaffUpdatePanel person={updatePerson} branchMeta={branchMeta} year={year} month={month} isHR={isHR} onClose={()=>setUpdatePerson(null)} onSave={saveStaffUpdate}/>}
  </div>;
}

function StaffUpdatePanel({person,branchMeta,year,month,isHR=false,onClose,onSave}){
  // person: {kind:'sr', sr} for a sales rep, or {kind:'bm', branch, name, status} for a branch manager
  const isSR=person.kind==="sr";
  const currentBranch=isSR?person.sr.branch:person.branch;
  const currentName=isSR?person.sr.canon:person.name;
  const currentStatus=isSR?person.sr.status:(person.status||"Training (P0 F0)");
  const currentStatusBase=parseStatus(currentStatus).base;
  const nowYM=`${year}-${String(month).padStart(2,"0")}`;
  const [effectiveFrom,setEffectiveFrom]=useState(nowYM);
  const [roleChoice,setRoleChoice]=useState(isSR?"sr":"bm"); // sr | bm — the role AFTER this update
  const [newBranch,setNewBranch]=useState(currentBranch);
  const [newType,setNewType]=useState(isSR?person.sr.type:"Online");
  const [statusMode,setStatusMode]=useState("continue"); // continue | set
  const [statusBase,setStatusBase]=useState(["Training","Probation"].includes(currentStatusBase)?currentStatusBase:"Training");
  const [statusP,setStatusP]=useState(()=>parseStatus(currentStatus).p);
  const [statusF,setStatusF]=useState(()=>parseStatus(currentStatus).f);
  const [saving,setSaving]=useState(false);
  const roleChanging=roleChoice!==(isSR?"sr":"bm");
  const branchChanging=isSR&&newBranch!==currentBranch;

  // Employment only ever moves forward — Training → Probation → Confirmed
  // — through a normal status update; it can't drop back a step (e.g.
  // Confirmed can't be set back to Probation). A role change is the one
  // exception, since that's specifically meant to start fresh in the new
  // role. Director isn't offered here at all — the company only has two
  // Directors and that status never changes for them.
  const PROGRESSION=["Training","Probation","Confirmed"];
  const availableStatusOptions=(()=>{
    if(roleChanging)return[...PROGRESSION.slice(1),"Resigned"]; // skip Training — a role change starts at Probation, not from scratch
    const curIdx=PROGRESSION.indexOf(currentStatusBase);
    if(curIdx===-1)return[...PROGRESSION,"Resigned"]; // unrecognized/legacy status (e.g. old "Director") — allow any
    return[...PROGRESSION.slice(curIdx),"Resigned"];
  })();

  const save=async()=>{
    if(roleChanging){
      const target=roleChoice==="bm"?`Branch Manager of ${branchMeta[newBranch]?.name||newBranch}`:"a regular Sales Rep";
      const confirmed=confirm(
        `Change ${currentName} to ${target}, effective ${effectiveFrom}?\n\n`+
        `This WILL reset:\n`+
        `• Employment status → Probation (P0 F0), starting fresh in the new role\n`+
        `• Status history and reward-points history → start empty under the new role/ID\n\n`+
        `This will NOT reset:\n`+
        `• Their reward points balance — the current total carries over unchanged, only the history log resets\n\n`+
        `This cannot be undone from here. Continue?`
      );
      if(!confirmed)return;
    }
    setSaving(true);
    const status=statusMode==="continue"?"continue":buildStatus(statusBase,statusP,statusF);
    await onSave(person,{effectiveFrom,newRole:roleChoice,newBranch,newType,status});
    setSaving(false);
    onClose();
  };

  return<div className="modal-overlay" style={{zIndex:1000}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:460,maxHeight:"90vh",overflow:"auto"}}>
      <div style={{padding:"18px 22px",borderBottom:"1px solid #E4EAF2"}}>
        <h3 style={{fontSize:15,fontWeight:800,color:"#0A1628",margin:"0 0 3px"}}>Update Staff</h3>
        <div style={{fontSize:12,color:"#8A96A8"}}>{currentName} — currently {branchMeta[currentBranch]?.name||currentBranch}, {isSR?"Sales Rep":"Branch Manager"}</div>
      </div>

      <div style={{padding:"18px 22px"}}>
        <label style={{fontSize:10,fontWeight:700,color:"#4A5568",display:"block",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.05em"}}>Effective Month</label>
        <input type="month" className="input" value={effectiveFrom} onChange={e=>setEffectiveFrom(e.target.value)} style={{fontSize:13,marginBottom:6,width:"100%",boxSizing:"border-box"}}/>
        <div style={{fontSize:10,color:"#8A96A8",marginBottom:18}}>Only this month onward is affected — every earlier month's report keeps reading whatever was true at the time.</div>

        <div style={{background:"#F7F9FC",borderRadius:10,padding:14,marginBottom:14}}>
          <label style={{fontSize:10,fontWeight:700,color:"#4A5568",display:"block",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.05em"}}>Role</label>
          <div style={{display:"flex",gap:8,marginBottom:branchChanging||roleChanging?10:0}}>
            <button onClick={()=>{setRoleChoice("sr");if("sr"!==(isSR?"sr":"bm")&&statusBase==="Training")setStatusBase("Probation");}} style={{flex:1,padding:"8px",borderRadius:8,border:`1.5px solid ${roleChoice==="sr"?"#1E6FDB":"#E4EAF2"}`,background:roleChoice==="sr"?"#EFF6FF":"#fff",color:roleChoice==="sr"?"#1E6FDB":"#4A5568",fontWeight:700,fontSize:12,cursor:"pointer"}}>Sales Rep</button>
            <button onClick={()=>{setRoleChoice("bm");if("bm"!==(isSR?"sr":"bm")&&statusBase==="Training")setStatusBase("Probation");}} style={{flex:1,padding:"8px",borderRadius:8,border:`1.5px solid ${roleChoice==="bm"?"#1E6FDB":"#E4EAF2"}`,background:roleChoice==="bm"?"#EFF6FF":"#fff",color:roleChoice==="bm"?"#1E6FDB":"#4A5568",fontWeight:700,fontSize:12,cursor:"pointer"}}>Branch Manager</button>
          </div>
          {roleChanging&&<div style={{fontSize:11,color:"#B45309",background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:6,padding:"6px 8px",marginBottom:isSR?10:0}}>
            {isSR?`This moves ${currentName} from SR to Branch Manager of the branch below, effective ${effectiveFrom}.`:`This moves ${currentName} from Branch Manager to a regular SR, effective ${effectiveFrom}. Their branch manager slot will be cleared.`}
          </div>}
          {isSR&&<>
            <label style={{fontSize:10,fontWeight:700,color:"#4A5568",display:"block",marginBottom:4,marginTop:roleChanging?0:4,textTransform:"uppercase",letterSpacing:"0.05em"}}>Branch</label>
            <select className="input select" value={newBranch} onChange={e=>setNewBranch(e.target.value)} style={{fontSize:13,width:"100%"}}>
              {Object.keys(branchMeta).map(b=><option key={b} value={b}>{branchMeta[b]?.name||b}</option>)}
            </select>
          </>}
          {roleChoice==="sr"&&<div style={{marginTop:10}}>
            <label style={{fontSize:10,fontWeight:700,color:"#4A5568",display:"block",marginBottom:4,textTransform:"uppercase",letterSpacing:"0.05em"}}>Type</label>
            <select className="input select" value={newType} onChange={e=>setNewType(e.target.value)} style={{fontSize:13,width:"100%"}}>
              <option value="Online">Online</option><option value="Offline">Offline</option>
            </select>
          </div>}
        </div>

        <div style={{background:"#F7F9FC",borderRadius:10,padding:14}}>
          <label style={{fontSize:10,fontWeight:700,color:"#4A5568",display:"block",marginBottom:8,textTransform:"uppercase",letterSpacing:"0.05em"}}>Employment Status</label>
          {roleChanging
            ?<div style={{fontSize:11,color:"#B45309",background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:6,padding:"6px 8px"}}>
              A role change never carries employment/status history or reward-points history forward — this always starts fresh at Probation (P0 F0) in the new role, regardless of their status before. Their reward points <b>balance</b> is the one exception: the current total carries over unchanged.
            </div>
            :<>
              <label style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,cursor:"pointer"}}>
                <input type="radio" name="empstatus" checked={statusMode==="continue"} onChange={()=>setStatusMode("continue")}/>
                <span style={{fontSize:12,color:"#0A1628"}}>Continue current status ({currentStatus})</span>
              </label>
              <label style={{display:"flex",alignItems:"center",gap:8,marginBottom:statusMode==="set"?8:0,cursor:"pointer"}}>
                <input type="radio" name="empstatus" checked={statusMode==="set"} onChange={()=>setStatusMode("set")}/>
                <span style={{fontSize:12,color:"#0A1628"}}>Set status</span>
              </label>
              {statusMode==="set"&&<div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",paddingLeft:26}}>
                <select className="input select" value={statusBase} onChange={e=>setStatusBase(e.target.value)} style={{width:"auto",minWidth:100,padding:"5px 22px 5px 8px",fontSize:12}}>
                  {availableStatusOptions.map(s=><option key={s} value={s}>{s}</option>)}
                </select>
                {!isHR&&statusBase!=="Confirmed"&&statusBase!=="Resigned"&&<>
                  <span style={{fontSize:11,color:"#8A96A8"}}>P</span>
                  <input type="number" min="0" className="input" value={statusP} onChange={e=>setStatusP(Math.max(0,parseInt(e.target.value)||0))} style={{width:44,padding:"5px 6px",fontSize:12,textAlign:"center"}}/>
                  <span style={{fontSize:11,color:"#8A96A8"}}>F</span>
                  <input type="number" min="0" className="input" value={statusF} onChange={e=>setStatusF(Math.max(0,parseInt(e.target.value)||0))} style={{width:44,padding:"5px 6px",fontSize:12,textAlign:"center"}}/>
                </>}
                {isHR&&statusBase!=="Confirmed"&&statusBase!=="Resigned"&&<span style={{fontSize:11,color:"#8A96A8"}}>P{statusP} F{statusF}</span>}
              </div>}
            </>
          }
        </div>
      </div>

      <div style={{display:"flex",gap:8,justifyContent:"flex-end",padding:"14px 22px",borderTop:"1px solid #E4EAF2"}}>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
        {roleChanging
          ?<button className="btn" onClick={save} disabled={saving} style={{background:"linear-gradient(135deg,#D97706,#F59E0B)",color:"#fff",padding:"9px 20px",borderRadius:8,fontSize:13,boxShadow:"0 2px 8px rgba(217,119,6,.30)"}}>{saving?"Saving…":"Save & Change Role"}</button>
          :<button className="btn btn-success" onClick={save} disabled={saving}>{saving?"Saving…":"Save Update"}</button>}
      </div>
    </div>
  </div>;
}


// A BM's reward points are only burned when they are fully out of the company,
// i.e. they are NOT also still working as an SR somewhere.
function isStillActiveSR(srList,managerId,managerName){
  const nm=(managerName||"").trim().toUpperCase();
  return (srList||[]).some(s=>{
    if(!((managerId&&s.id===managerId)||(nm&&(s.canon||"").trim().toUpperCase()===nm)))return false;
    const st=(s.status||"").toLowerCase();
    return !st.includes("resigned")&&!st.includes("promoted");
  });
}
// SR / BM statuses that mean the person has left the company.
const isResignedStatus=st=>/^resigned/i.test((st||"").trim());

// ─── SR VISIBILITY (joined + resigned filters) ────────────
function srActiveInMonth(sr,m,y){
  // Not yet joined: hide before joinDate month
  if(sr.joinDate){
    const [jy,jm]=sr.joinDate.split("-").map(Number);
    if(y<jy||(y===jy&&m<jm))return false;
  }
  return true;
}
function srVisibleInMonth(sr,m,y){
  if(hasRecordedSales(sr,m,y))return true;
  const fe=frozenRosterEntry(sr,m,y);
  if(fe&&typeof fe.visible==="boolean")return fe.visible;
  return srVisibleLive(sr,m,y);
}
function srVisibleLive(sr,m,y){
  if(!srActiveInMonth(sr,m,y))return false;
  if(!(sr.status||'').toLowerCase().includes('resigned'))return true;
  // A resigned SR stays in the report for the month they resigned and every
  // month before it, and only drops out of LATER months — so a resignation
  // never rewrites past reports. The resignation month comes from resignDate;
  // if that is missing (e.g. set through the Staff Update panel on older
  // data) it falls back to the effective month recorded in progressionHistory,
  // and as a last resort to the current month — never "hidden everywhere".
  let ry,rm;
  if(sr.resignDate){[ry,rm]=sr.resignDate.split("-").map(Number);}
  else{
    const ent=[...(sr.progressionHistory||[])].reverse().find(h=>/^resigned/i.test(h.status||""));
    if(ent?.effectiveFrom){[ry,rm]=ent.effectiveFrom.split("-").map(Number);}
    else{const n=new Date();ry=n.getFullYear();rm=n.getMonth()+1;}
  }
  return ry>y||(ry===y&&rm>=m);
}

// ─── DAILY ENTRY ──────────────────────────────────────────
export function DailyEntry({records,setRecords,srList,branchMeta,month,year,days,recordsKey,onRepairSave}){
  const now = new Date();
  const defaultDay = days.includes(now.getDate())?now.getDate():days[days.length-1];
  const [selDay,setSelDay]         = useState(defaultDay);
  const [saving,setSaving]         = useState(false);
  const [saved,setSaved]           = useState(false);
  const [localInputs,setLocalInputs] = useState({});
  const [repairInput,setRepairInput] = useState(0); // single company-wide figure for this day
  const [fileInputs,setFileInputs] = useState({}); // { [branch]: File } — staged, uploaded on Save All
  const [existingPdf,setExistingPdf] = useState({}); // { [branch]: {name,key} } — already-uploaded file for this date

  const dateKey = `${selDay}/${month}/${year}`;
  const visibleSRs = srList.filter(s=>srVisibleInMonth(s,month,year));

  // Load every branch's data for this date in one go.
  useEffect(()=>{
    const d = records[dateKey]||{};
    const init = {};
    visibleSRs.forEach(sr=>{
      init[sr.id]={walkin:d[sr.id]?.walkin||0, aeon:d[sr.id]?.aeon||0};
    });
    BRANCH_ORDER.forEach(b=>{
      init[`BM_${b}`]={unalloc:d[`BM_${b}`]?.unalloc||0};
    });
    setLocalInputs(init);
    setFileInputs({});
    // Repair & Service is one company-wide figure per day (same store the
    // Repair tab reads/writes — kept as a plain number, not per-branch).
    const repKey=`emax_v5_repair_${year}_${month}`;
    (async()=>{
      try{
        const rd=await loadData(repKey)||{};
        setRepairInput(rd[selDay]||0);
      }catch{setRepairInput(0);}
    })();
    // Check which branches already have a report file uploaded for this date
    (async()=>{
      try{
        const idx=await loadData("emax_v5_pdf_index")||[];
        const list=Array.isArray(idx)?idx:[];
        const entries=await Promise.all(list.map(k=>loadData(k).then(p=>({key:k,pdf:p}))));
        const found={};
        entries.forEach(e=>{if(e.pdf&&e.pdf.date===dateKey&&e.pdf.branch&&BRANCH_ORDER.includes(e.pdf.branch))found[e.pdf.branch]={name:e.pdf.name,key:e.key};});
        setExistingPdf(found);
      }catch{setExistingPdf({});}
    })();
  },[selDay,month,year]);

  const set=(id,field,val)=>setLocalInputs(p=>({...p,[id]:{...p[id],[field]:parseFloat(val)||0}}));
  const setFile=(branch,file)=>setFileInputs(p=>({...p,[branch]:file}));

  const save=async()=>{
    setSaving(true);
    const latest=(await loadData(recordsKey))||records;
    const nr={...latest};
    if(!nr[dateKey])nr[dateKey]={};
    visibleSRs.forEach(sr=>{
      if(!nr[dateKey][sr.id])nr[dateKey][sr.id]={walkin:0,aeon:0,repair:0};
      nr[dateKey][sr.id].walkin=localInputs[sr.id]?.walkin||0;
      nr[dateKey][sr.id].aeon=localInputs[sr.id]?.aeon||0;
    });
    BRANCH_ORDER.forEach(b=>{
      const bmKey=`BM_${b}`;
      if(!nr[dateKey][bmKey])nr[dateKey][bmKey]={walkin:0,aeon:0,unalloc:0};
      nr[dateKey][bmKey].unalloc=localInputs[bmKey]?.unalloc||0;
    });
    await saveData(recordsKey,nr);
    // Auto-snapshot current SR statuses for this month
    const snapKey=`emax_v5_status_${year}_${month}`;
    const existingSnap=await loadData(snapKey)||{};
    srList.forEach(sr=>{if(!existingSnap[sr.id])existingSnap[sr.id]={status:sr.status,active:true};});
    await saveData(snapKey,existingSnap);
    // Repair — single company-wide figure for this day
    const repairStoreKey=`emax_v5_repair_${year}_${month}`;
    try{
      const rd=await loadData(repairStoreKey)||{};
      if(repairInput>0)rd[selDay]=repairInput; else delete rd[selDay];
      await saveData(repairStoreKey,rd);
      if(onRepairSave)onRepairSave();
    }catch{}
    // Report files — one PDF per branch for this date, staged in fileInputs.
    // Reuses the exact same storage the Monthly Report's "AEON Profit Reports"
    // downloads already read from, so anything uploaded here shows up there.
    const branchesWithFiles=Object.keys(fileInputs).filter(b=>fileInputs[b]);
    if(branchesWithFiles.length){
      try{
        const idx=await loadData("emax_v5_pdf_index")||[];
        const idxArr=Array.isArray(idx)?idx:[];
        for(const b of branchesWithFiles){
          const file=fileInputs[b];
          const b64=await fileToB64(file);
          const pdfKey=`emax_v5_pdf_${b}_${dateKey.replace(/\//g,"_")}_${Date.now()}`;
          await saveData(pdfKey,{name:file.name,date:dateKey,b64,branch:b});
          if(!idxArr.includes(pdfKey))idxArr.push(pdfKey);
        }
        await saveData("emax_v5_pdf_index",[...new Set(idxArr)]);
      }catch(e){console.error("Report file upload failed:",e);}
    }
    setRecords(nr);setSaving(false);setSaved(true);setFileInputs({});
    setTimeout(()=>setSaved(false),2000);
  };

  // NumInput keeps own string state so typing is smooth (no float re-parse mid-keystroke)
  const NumInput=({value,onChange,accent="#E4EAF2"})=>{
    const [str,setStr]=useState(value===0?"":String(value));
    // Sync if parent value changes (e.g. switching day)
    const prev=useRef(value);
    useEffect(()=>{
      if(prev.current!==value){
        prev.current=value;
        setStr(value===0?"":String(value));  // negative values: String(-15.51) = "-15.51"
      }
    },[value]);
    return <input type="number" step="0.01"
      value={str}
      onChange={e=>{setStr(e.target.value);}}
      onBlur={e=>{
        const v=isNaN(parseFloat(e.target.value))?0:parseFloat(e.target.value);
        prev.current=v;
        setStr(v===0?"":String(v));
        onChange(String(v));
        e.target.style.borderColor=v>0?"#F5A623":accent;
        e.target.style.background=v>0?"#FFFBEB":"#F7F9FC";
        e.target.style.boxShadow="none";
      }}
      placeholder="0.00"
      style={{width:"100%",padding:"7px 10px",border:`1.5px solid ${value>0?"#F5A623":accent}`,borderRadius:7,fontSize:12,
        outline:"none",textAlign:"right",fontFamily:"Inter,sans-serif",
        background:value>0?"#FFFBEB":"#F7F9FC"}}
      onFocus={e=>{e.target.style.borderColor="#1E6FDB";e.target.style.background="#fff";e.target.style.boxShadow="0 0 0 3px rgba(30,111,219,.1)";}}
    />;
  };

  const branchWalkinTotal=(b)=>visibleSRs.filter(s=>srBranchIn(s,month,year)===b).reduce((s,sr)=>s+(localInputs[sr.id]?.walkin||0),0)+(localInputs[`BM_${b}`]?.unalloc||0);
  const branchInvoiceTotal=(b)=>visibleSRs.filter(s=>srBranchIn(s,month,year)===b).reduce((s,sr)=>s+(localInputs[sr.id]?.aeon||0),0);
  const branchDayTotal=(b)=>branchWalkinTotal(b)+branchInvoiceTotal(b);
  const companyDayTotal=BRANCH_ORDER.reduce((s,b)=>s+branchDayTotal(b),0);
  const companyWalkinTotal=BRANCH_ORDER.reduce((s,b)=>s+branchWalkinTotal(b),0);
  const companyInvoiceTotal=BRANCH_ORDER.reduce((s,b)=>s+branchInvoiceTotal(b),0);

  const TH=(label,color="rgba(255,255,255,.7)")=>(
    <th style={{padding:"10px 14px",fontWeight:700,fontSize:10,color,textTransform:"uppercase",letterSpacing:"0.06em",whiteSpace:"nowrap",textAlign:label==="Walk In (RM)"||label==="Invoice (RM)"||label==="Day Total"?"right":"left"}}>{label}</th>
  );

  return <div className="fade-in">
    {/* Header */}
    <div style={{background:"#0A1628",borderRadius:12,padding:"14px 20px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10}}>
      <div>
        <h2 style={{fontWeight:800,fontSize:14,color:"#fff",margin:0}}>Daily Entry — All Branches</h2>
        <p style={{fontSize:11,color:"rgba(255,255,255,.45)",margin:0,marginTop:2}}>Enter every branch's figures for one date, then save once — auto-posts to Monthly Report</p>
      </div>
      <button onClick={save} disabled={saving}
        style={{padding:"9px 24px",border:"none",borderRadius:8,cursor:saving?"wait":"pointer",fontWeight:700,fontSize:13,fontFamily:"Inter,sans-serif",
          background:saved?"#00C896":"linear-gradient(135deg,#1E6FDB,#2D85F0)",color:"#fff",transition:"all .2s"}}>
        {saved?"Saved!":saving?"Saving...":"Save All to Monthly Report"}
      </button>
    </div>

    {/* Day selector */}
    <div style={{display:"flex",gap:12,marginBottom:14,flexWrap:"wrap",alignItems:"flex-end"}}>
      <div>
        <label style={{display:"block",fontSize:10,fontWeight:700,color:"#8A96A8",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:4}}>Date</label>
        <select value={selDay} onChange={e=>setSelDay(Number(e.target.value))} className="input select" style={{width:"auto",minWidth:130,fontSize:13}}>
          {days.map(d=><option key={d} value={d}>{d}/{month}/{year}</option>)}
        </select>
      </div>
      {/* Quick jump to a branch section further down the page */}
      <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
        {BRANCH_ORDER.map(b=>(
          <a key={b} href={`#daily-entry-${b}`} style={{padding:"6px 12px",borderRadius:6,fontWeight:700,fontSize:11,fontFamily:"Inter,sans-serif",
            background:"#fff",color:"#4A5568",outline:"1px solid #E4EAF2",textDecoration:"none",display:"inline-block"}}>
            {b}
          </a>
        ))}
      </div>
    </div>

    {/* Company-wide day total */}
    <div style={{background:"#EFF6FF",border:"1px solid #BFDBFE",borderRadius:8,padding:"10px 14px",marginBottom:20,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10,fontSize:12}}>
      <span style={{color:"#1E40AF",fontWeight:600}}>Company Day Total — {selDay}/{month}/{year}</span>
      <div style={{display:"flex",gap:18,alignItems:"center",flexWrap:"wrap"}}>
        <span style={{color:"#60AAFF",fontWeight:700}}>Walk In: {fRM(companyWalkinTotal)}</span>
        <span style={{color:"#7C3AED",fontWeight:700}}>Invoice: {fRM(companyInvoiceTotal)}</span>
        <span style={{fontWeight:800,color:"#1E6FDB",fontSize:14}}>{fRM(companyDayTotal)}</span>
      </div>
    </div>

    {/* One section per branch */}
    {BRANCH_ORDER.map(b=>{
      const bSRs=visibleSRs.filter(s=>srBranchIn(s,month,year)===b);
      const dayTotal=branchDayTotal(b);
      const wiTotal=branchWalkinTotal(b);
      const invTotal=branchInvoiceTotal(b);
      return <div key={b} id={`daily-entry-${b}`} style={{marginBottom:24,scrollMarginTop:16}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,flexWrap:"wrap",gap:8}}>
          <div style={{fontWeight:800,fontSize:13,color:"#0A1628"}}>{b} — {branchMeta[b]?.name||b}</div>
          <div style={{display:"flex",gap:14,alignItems:"center",fontSize:11,flexWrap:"wrap"}}>
            <span style={{color:"#60AAFF",fontWeight:700}}>Walk In: {fRM(wiTotal)}</span>
            <span style={{color:"#7C3AED",fontWeight:700}}>Invoice: {fRM(invTotal)}</span>
            <span style={{fontSize:12,fontWeight:800,color:dayTotal>0?"#1E6FDB":"#8A96A8"}}>{fRM(dayTotal)}</span>
          </div>
        </div>
        <div className="card" style={{overflow:"hidden"}}>
          {/* Horizontal scroll wrapper — table is wider than mobile screens */}
          <div style={{overflowX:"auto",WebkitOverflowScrolling:"touch"}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:640}}>
            <thead>
              <tr style={{background:"#0A1628"}}>
                {TH("SR / Entry")}
                {TH("Type")}
                {TH("Walk In (RM)","#60AAFF")}
                {TH("Invoice (RM)","#A78BFA")}
                {TH("Day Total")}
              </tr>
            </thead>
            <tbody>
              {bSRs.length===0&&<tr><td colSpan={5} style={{padding:"14px 16px",color:"#8A96A8",fontSize:12}}>No active SRs for {b} this month.</td></tr>}
              {bSRs.map((sr,i)=>{
                const wi=localInputs[sr.id]?.walkin||0;
                const ae=localInputs[sr.id]?.aeon||0;
                const dt=wi+ae;
                return <tr key={sr.id} style={{borderBottom:"1px solid #E4EAF2",background:i%2===0?"#fff":"#F7F9FC"}}>
                  <td style={{padding:"8px 16px"}}>
                    <div style={{fontWeight:700,color:"#0A1628"}}>{sr.canon}</div>
                    <div style={{fontSize:10,color:"#8A96A8",marginTop:1}}><StatusTag status={sr.status}/></div>
                  </td>
                  <td style={{padding:"8px 16px"}}>
                    <TypeTag type={sr.type}/>
                  </td>
                  <td style={{padding:"6px 10px"}}>
                    <NumInput value={wi} onChange={v=>set(sr.id,"walkin",v)}/>
                  </td>
                  <td style={{padding:"6px 10px"}}>
                    <NumInput value={ae} onChange={v=>set(sr.id,"aeon",v)}/>
                  </td>
                  <td style={{padding:"8px 14px",textAlign:"right",fontWeight:dt>0?700:400,color:dt>0?"#0A1628":"#CDD5E0"}}>{dt>0?fRM(dt):"—"}</td>
                </tr>;
              })}

              {/* BM Unallocated */}
              <tr style={{borderBottom:"2px solid #E4EAF2",background:"#F0FDF4"}}>
                <td style={{padding:"8px 16px"}}>
                  <div style={{fontWeight:700,color:"#052E20"}}>Branch Manager</div>
                  <div style={{fontSize:10,color:"#166534",marginTop:1}}>Unallocated Profit</div>
                </td>
                <td style={{padding:"8px 16px"}}>
                  <span style={{background:"#DCFCE7",color:"#15803D",padding:"2px 9px",borderRadius:20,fontSize:10,fontWeight:600}}>BM</span>
                </td>
                <td style={{padding:"6px 10px"}}>
                  <NumInput value={localInputs[`BM_${b}`]?.unalloc||0} onChange={v=>set(`BM_${b}`,"unalloc",v)} accent="#BBF7D0"/>
                </td>
                <td style={{padding:"8px 14px",textAlign:"right",color:"#CDD5E0"}}>—</td>
                <td style={{padding:"8px 14px",textAlign:"right",fontWeight:700,color:"#052E20"}}>
                  {(localInputs[`BM_${b}`]?.unalloc||0)>0?fRM(localInputs[`BM_${b}`]?.unalloc||0):"—"}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr style={{background:"#0A1628",fontSize:12}}>
                <td colSpan={2} style={{padding:"10px 16px",fontWeight:600,color:"rgba(255,255,255,.6)"}}>Branch Total</td>
                <td style={{padding:"10px 14px",textAlign:"right",color:"rgba(255,255,255,.5)",fontSize:11}}>{fRM(bSRs.reduce((s,sr)=>s+(localInputs[sr.id]?.walkin||0),0)+(localInputs[`BM_${b}`]?.unalloc||0))}</td>
                <td style={{padding:"10px 14px",textAlign:"right",color:"rgba(255,255,255,.5)",fontSize:11}}>{fRM(bSRs.reduce((s,sr)=>s+(localInputs[sr.id]?.aeon||0),0))}</td>
                <td style={{padding:"10px 14px",textAlign:"right",fontWeight:800,color:"#fff"}}>{fRM(dayTotal)}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
        {/* Per-branch report file upload — posted to storage when Save All is clicked */}
        <div style={{marginTop:8,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",padding:"8px 2px"}}>
          <label style={{display:"flex",alignItems:"center",gap:6,padding:"6px 12px",border:`1.5px solid ${fileInputs[b]?"#0A1628":"#E4EAF2"}`,borderRadius:7,cursor:"pointer",background:"#fff",fontSize:11,color:fileInputs[b]?"#0A1628":"#8A96A8"}}>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" style={{display:"none"}} onChange={e=>setFile(b,e.target.files[0]||null)}/>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            {fileInputs[b]?fileInputs[b].name:"Attach report file (PDF/image)"}
          </label>
          {fileInputs[b]&&<span style={{fontSize:10,color:"#8A96A8"}}>Will upload when you click "Save All to Monthly Report"</span>}
          {!fileInputs[b]&&existingPdf[b]&&<span style={{fontSize:10,color:"#15803D",fontWeight:600}}>{existingPdf[b].name} already uploaded for this date</span>}
        </div>
      </div>;
    })}

    {/* Repair & Service — one company-wide figure for this day, not per branch */}
    <div className="card" style={{overflow:"hidden",marginBottom:16}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",background:"#FAF5FF"}}>
        <div>
          <div style={{fontWeight:700,color:"#3D1A78",fontSize:13}}>Repair & Service</div>
          <div style={{fontSize:10,color:"#7C3AED",marginTop:1}}>Company-wide for this date · Excluded from targets</div>
        </div>
        <div style={{width:160}}>
          <NumInput value={repairInput} onChange={v=>setRepairInput(parseFloat(v)||0)} accent="#DDD6FE"/>
        </div>
      </div>
    </div>
    <p style={{fontSize:11,color:"#8A96A8",marginTop:10,textAlign:"center"}}>Click "Save All to Monthly Report" to post every branch's figures for this date at once. Data appears instantly in Overview and Monthly Report.</p>
  </div>;
}


// ─── MAIN APP ──────────────────────────────────────────────
// ─── PDF DOWNLOADS ───────────────────────────────────────────
function PdfDownloads({month,year,branch,allowDelete=false}){
  const [pdfList,setPdfList]=useState([]);
  const refresh=()=>{
    loadData("emax_v5_pdf_index").then(idx=>{
      const list=Array.isArray(idx)?idx:[];
      // The key itself already encodes branch/date
      // (emax_v5_pdf_<BRANCH>_<DD>_<MM>_<YYYY>_<timestamp>) — filter on
      // that FIRST so this only fetches the handful of PDFs that actually
      // belong to this month/branch, instead of downloading every PDF
      // ever uploaded (each one's full base64 content) just to throw most
      // of them away afterward. That full-index download was the main
      // reason the Monthly Report page lagged every time the month or
      // branch was switched.
      const matching=list.filter(k=>{
        const m=k.match(/^emax_v5_pdf_([A-Za-z0-9]+)_(\d{1,2})_(\d{1,2})_(\d{4})_\d+$/);
        if(!m)return true; // unrecognized key shape — fall back to loading it, same as before
        const[,kBranch,,kMonth,kYear]=m;
        if(parseInt(kMonth)!==month||parseInt(kYear)!==year)return false;
        if(branch&&kBranch!==branch)return false;
        return true;
      });
      Promise.all(matching.map(k=>loadData(k).then(p=>({key:k,pdf:p})))).then(entries=>{
        const valid=entries.filter(e=>e.pdf&&e.pdf.date&&e.pdf.b64);
        // Defensive re-check against the real date/branch inside the PDF
        // itself (covers the "unrecognized key shape" fallback above).
        let filtered=valid.filter(e=>{const parts=e.pdf.date.split("/");return parseInt(parts[1])===month&&parseInt(parts[2])===year;});
        if(branch)filtered=filtered.filter(e=>e.pdf.branch===branch);
        const seen=new Set();
        const deduped=filtered.filter(e=>{const k=e.pdf.name||e.pdf.date;if(seen.has(k))return false;seen.add(k);return true;});
        setPdfList(deduped);
      });
    });
  };
  useEffect(refresh,[month,year,branch]);
  const handleDelete=async(key)=>{
    if(!confirm("Delete this uploaded PDF? This cannot be undone."))return;
    await saveData(key,null);
    const idx=await loadData("emax_v5_pdf_index");
    const list=Array.isArray(idx)?idx:[];
    await saveData("emax_v5_pdf_index",list.filter(k=>k!==key));
    refresh();
  };
  if(!pdfList.length)return null;
  return <div style={{marginTop:16,padding:"14px 16px",background:"#fff",border:"1px solid #E4EAF2",borderRadius:10}}>
    <div style={{fontSize:11,fontWeight:700,color:"#0A1628",marginBottom:10,textTransform:"uppercase",letterSpacing:"0.06em"}}>AEON Profit Reports{branch?` — ${branch}`:""} — Click to Download</div>
    <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
      {pdfList.map((entry,idx)=>(
        <div key={idx} style={{display:"inline-flex",alignItems:"center",gap:0,borderRadius:7,overflow:"hidden"}}>
          <a href={`data:application/pdf;base64,${entry.pdf.b64}`} download={entry.pdf.name||`AEON_${entry.pdf.date}.pdf`}
            style={{display:"inline-flex",alignItems:"center",gap:6,padding:"7px 14px",background:"#0A1628",color:"#fff",fontSize:12,fontWeight:600,textDecoration:"none"}}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            {entry.pdf.name||`AEON ${entry.pdf.date}`}
          </a>
          {allowDelete&&<button onClick={()=>handleDelete(entry.key)} title="Delete this PDF"
            style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:30,alignSelf:"stretch",background:"#F0354B",color:"#fff",border:"none",cursor:"pointer",fontSize:13,fontWeight:700}}>
            ×
          </button>}
        </div>
      ))}
    </div>
  </div>;
}

function StatusHistoryModal({srList,branchMeta,statusHistory,onClose,initialPerson,onDeleteStatusEntry}){
  const isBM=initialPerson&&initialPerson.startsWith("BM_");
  const managerId=isBM?initialPerson.replace("BM_",""):null;
  // Legacy keys used the branch code directly (e.g. "BM_T5"); managerId keys
  // (e.g. "BM_BM0007") won't match any branch code, so fall back to treating
  // the suffix as a literal branch when no branchMeta entry has that managerId.
  const bmBranches=isBM?Object.keys(branchMeta).filter(b=>branchMeta[b]?.managerId===managerId):[];
  const branchId=isBM&&bmBranches.length===0?managerId:null;
  const displayBranch=isBM?(bmBranches.length?bmBranches.join(", "):branchId):null;
  const person=isBM
    ?{name:branchMeta[bmBranches[0]||branchId]?.manager||managerId,role:`${displayBranch} — Branch Manager`}
    :(()=>{const sr=srList.find(s=>s.id===initialPerson);return sr?{name:sr.canon,role:`${sr.branch} — ${sr.type} SR`}:null;})();
  const currentStatus=isBM?branchMeta[bmBranches[0]||branchId]?.mStatus:srList.find(s=>s.id===initialPerson)?.status;
  const raw=statusHistory[initialPerson]||[];
  // Keep original indices for deletion, display reversed
  const history=raw.map((h,origIdx)=>({...h,origIdx})).reverse();

  return <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:600,maxHeight:"85vh",display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"18px 24px",borderBottom:"1px solid #E4EAF2"}}>
        <div>
          <h2 style={{fontSize:15,fontWeight:800,color:"#0A1628",margin:0}}>Employment Status History</h2>
          <div style={{fontSize:11,color:"#8A96A8",marginTop:3}}>{person?.name} · {person?.role}</div>
        </div>
        <button className="btn btn-ghost" onClick={onClose} style={{padding:"6px 14px"}}>Close</button>
      </div>
      <div style={{padding:"16px 24px",background:"linear-gradient(135deg,#0A1628,#162B52)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,.35)"}}>Current Status</div>
        <div style={{fontSize:16,fontWeight:800,color:"#fff"}}>{currentStatus||"—"}</div>
      </div>
      <div style={{flex:1,overflowY:"auto",padding:"12px 24px"}}>
        {history.length===0
          ? <div style={{padding:"32px 0",textAlign:"center",color:"#8A96A8",fontSize:12}}>No status change history yet.</div>
          : history.map((h,i)=>(
            <div key={i} style={{padding:"10px 0",borderBottom:i<history.length-1?"1px solid #F0F2F5":"none",display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{flex:1}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span style={{fontSize:13,fontWeight:800,color:/^resigned/i.test(h.event||h.status||"")?"#DC2626":/transfer/i.test(h.event||"")?"#1D4ED8":/promoted|changed from/i.test(h.event||"")?"#7C3AED":"#0A1628"}}>{h.event||h.status}{h.event&&h.status&&h.status!=="—"&&h.status!==h.event?<span style={{fontWeight:600,color:"#8A96A8",fontSize:11}}> · {h.status}</span>:null}</span>
                  <span style={{fontSize:10,color:"#8A96A8"}}>{new Date(h.date).toLocaleString("en-MY",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}</span>
                </div>
                <div style={{fontSize:12,color:"#5A6472",marginTop:3}}>{h.note}</div>
              </div>
              {onDeleteStatusEntry&&<button onClick={()=>onDeleteStatusEntry(initialPerson,h.origIdx)} style={{flexShrink:0,padding:"3px 8px",fontSize:10,fontWeight:700,border:"1px solid #FECACA",borderRadius:5,background:"#FEF2F2",color:"#B91C1C",cursor:"pointer",fontFamily:"Inter,sans-serif",marginTop:2}}>×</button>}
            </div>
          ))
        }
      </div>
    </div>
  </div>;
}

function PointsHistoryModal({srList,branchMeta,rewardBalances,rewardHistory,onClose,initialPerson,onDeletePointsEntry}){
  const isBM=initialPerson&&initialPerson.startsWith("BM_");
  const managerId=isBM?initialPerson.replace("BM_",""):null;
  // Legacy keys used the branch code directly (e.g. "BM_T5"); managerId keys
  // (e.g. "BM_BM0007") won't match any branch code, so fall back to treating
  // the suffix as a literal branch when no branchMeta entry has that managerId.
  const bmBranches=isBM?Object.keys(branchMeta).filter(b=>branchMeta[b]?.managerId===managerId):[];
  const branchId=isBM&&bmBranches.length===0?managerId:null;
  const displayBranch=isBM?(bmBranches.length?bmBranches.join(", "):branchId):null;
  const person=isBM
    ?{name:branchMeta[bmBranches[0]||branchId]?.manager||managerId,role:`${displayBranch} — Branch Manager`}
    :(()=>{const sr=srList.find(s=>s.id===initialPerson);return sr?{name:sr.canon,role:`${sr.branch} — ${sr.type} SR`}:null;})();
  const balance=rewardBalances[initialPerson]?.balance||0;
  const rawHistory=rewardHistory[initialPerson]||[];
  // Rename "Manual balance adjustment" entries to "Opening balance as at 31/05/2026", track origIdx
  const history=rawHistory.map((h,origIdx)=>({
    ...h,
    origIdx,
    note:h.type==="adjustment"&&h.note==="Manual balance adjustment"?"Opening balance as at 31/05/2026":h.note
  })).reverse();

  return <div className="modal-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div style={{background:"#fff",borderRadius:16,width:"100%",maxWidth:600,maxHeight:"85vh",display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"18px 24px",borderBottom:"1px solid #E4EAF2"}}>
        <div>
          <h2 style={{fontSize:15,fontWeight:800,color:"#0A1628",margin:0}}>🏆 Reward Points Balance</h2>
          <div style={{fontSize:11,color:"#8A96A8",marginTop:3}}>{person?.name} · {person?.role}</div>
        </div>
        <button className="btn btn-ghost" onClick={onClose} style={{padding:"6px 14px"}}>Close</button>
      </div>
      <div style={{padding:"16px 24px",background:"linear-gradient(135deg,#0A1628,#162B52)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,.35)"}}>Current Balance</div>
        <div style={{fontSize:24,fontWeight:800,color:"#F5A623"}}>{balance.toLocaleString()} pts</div>
      </div>
      <div style={{flex:1,overflowY:"auto",padding:"12px 24px"}}>
        {history.length===0
          ? <div style={{padding:"32px 0",textAlign:"center",color:"#8A96A8",fontSize:12}}>No transaction history yet.</div>
          : history.map((h,i)=>(
            <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"10px 0",borderBottom:i<history.length-1?"1px solid #F0F2F5":"none"}}>
              <div style={{flex:1}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
                  <div style={{fontSize:12,fontWeight:600,color:"#0A1628"}}>{h.note}</div>
                  <div style={{fontSize:13,fontWeight:800,color:h.amount>=0?"#00C896":"#F0354B",whiteSpace:"nowrap"}}>
                    {h.amount>=0?"+":""}{h.amount.toLocaleString()} pts
                  </div>
                </div>
                <div style={{fontSize:10,color:"#8A96A8",marginTop:2}}>{new Date(h.date).toLocaleString("en-MY",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}</div>
              </div>
              {onDeletePointsEntry&&<button onClick={()=>onDeletePointsEntry(initialPerson,h.origIdx,h.amount)} style={{flexShrink:0,padding:"3px 8px",fontSize:10,fontWeight:700,border:"1px solid #FECACA",borderRadius:5,background:"#FEF2F2",color:"#B91C1C",cursor:"pointer",fontFamily:"Inter,sans-serif"}}>×</button>}
            </div>
          ))
        }
      </div>
    </div>
  </div>;
}

export default function App(){
  // Logged-in user's email — used only for edit-log attribution (Daily
  // Sales Report / Order Tracking), so an edit shows the specific role
  // relevant to the action rather than a generic capability-based guess.
  const [currentEmail,setCurrentEmail]=useState(null);
  useEffect(()=>{supabase.auth.getSession().then(({data})=>setCurrentEmail(data?.session?.user?.email||null));},[]);
  // Month/year selection — default to current month
  const now = new Date();
  // In-flight guard for lockBranchMonth — keyed by `${branchId}_${monthKeyStr}`,
  // prevents a fast double-click from crediting the same month's SR + BM
  // reward points twice (the component's own locked-state only updates once
  // the whole async lock finishes, which is too late to block a second click).
  const lockInFlightRef = useRef({});
  const [selMonth,setSelMonth]     = useState(now.getMonth()+1);
  const [selYear,setSelYear]       = useState(now.getFullYear());
  const month = selMonth;
  const year  = selYear;
  const days       = Array.from({length:daysInMonth(month,year)},(_,i)=>i+1);
  // Month-specific storage keys
  const recordsKey = `emax_v5_records_${year}_${month}`;
  const repairKey  = `emax_v5_repair_${year}_${month}`;
  const [records,setRecords]       = useState({});
  const [targets,setTargets]       = useState({bm:{},bmBonus:{},sr:{}});
  const [srList,setSrList]         = useState(DEFAULT_SR);
  const [branchMeta,setBranchMeta] = useState(DEFAULT_BRANCH_META);
  const [loading,setLoading]       = useState(true);
  const [tab,setTabRaw]             = useState(()=>{
    const h=window.location.hash.replace("#","");
    return ["overview","invoiceActions","sophiaTodo","todoPickup","todoRto","bmsrTodo","rankings","points","report","daily","repair","rto","orders","purchaseOrder","dailySales","jclApplications","chaileaseApplications","dailyPayment","stockProfit","stockTransfer","warranty","stockWriteOff","attendance"].includes(h)?h:"overview";
  });
  const setTab=(t)=>{setTabRaw(t);window.location.hash=t;};
  // Consolidated "To Do List" tab (Boon Theng/Sophia only) — combines the
  // Pickup Reminder To-Do (previously only reachable via emaxjcl's page)
  // and the RTO Monthly Payment Reminder To-Do (previously only on the RTO
  // Portfolio Summary page) in one place. Only fetched when that tab is
  // actually open — no point loading either dataset while looking at
  // something else. Declared here, after tab/setTab above, not earlier —
  // the dependency array below reads tab immediately as this line runs,
  // so tab has to already be declared by this point or it throws.
  const [todoOrders,setTodoOrders]=useState([]);
  const [todoRtoCustomers,setTodoRtoCustomers]=useState([]);
  useEffect(()=>{
    if(tab!=="todoPickup"&&tab!=="todoRto")return;
    listOrders().then(setTodoOrders).catch(()=>{});
    listCustomers().then(headers=>{
      getPaymentsForCustomers(headers.map(c=>c.id)).then(byId=>{
        setTodoRtoCustomers(headers.map(c=>({...c,payments:byId[c.id]||{}})));
      });
    }).catch(()=>{});
  },[tab]);
  const saveTodoOrder=async(updated)=>{
    const original=todoOrders.find(o=>o.id===updated.id);
    const result=await reconcile(original?[original]:[],[updated]);
    if(result.ok)setTodoOrders(p=>p.map(o=>o.id===updated.id?updated:o));
    return result.ok;
  };
  const [sidebarOpen,setSidebarOpen] = useState(false);
  const [showPointsModal,setShowPointsModal] = useState(false);
  const [showStatusHistoryModal,setShowStatusHistoryModal] = useState(false);
  const [publishedUntil,setPublishedUntil] = useState(null);
  const [showDailyReport,setShowDailyReport] = useState(false);
  const [srTypeOverrides,setSrTypeOverrides] = useState({});
  const [statusModalPerson,setStatusModalPerson] = useState(null);
  const [pointsModalPerson,setPointsModalPerson] = useState(null);
  const [selBranch,setSelBranch]   = useState("KM");
  const [reportSrView,setReportSrView] = useState("sales");
  const [selStartDay,setSelStartDay] = useState(1);
  const [selEndDay,setSelEndDay]   = useState(()=>daysInMonth(new Date().getMonth()+1,new Date().getFullYear()));
  const periodDays = days.filter(d=>d>=selStartDay&&d<=selEndDay);
  // Last day with any records entered (for ranking period label)
  // Find the last day in the month where ANY branch/SR has a non-zero walkin/aeon/unalloc value.
  // Days after this (even if a record key exists with all-zero values) are treated as "not yet filled".
  const lastDataDay = useMemo(()=>{
    for(let d=days[days.length-1];d>=1;d--){
      const k=`${d}/${month}/${year}`;
      const day=records[k];
      if(day){
        const hasValue=Object.values(day).some(entry=>(entry?.walkin||0)!==0||(entry?.aeon||0)!==0||(entry?.unalloc||0)!==0);
        if(hasValue) return d;
      }
    }
    return null;
  },[records,days,month,year]);
  const pad2=(n)=>String(n).padStart(2,"0");
  const rankingPeriod = lastDataDay ? `1/${month}/${year} — ${lastDataDay}/${month}/${year}` : `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][month-1]} ${year}`;
  const [repairRefresh,setRepairRefresh] = useState(0);
  const [rewardBalances,setRewardBalances] = useState({});
  const [rewardHistory,setRewardHistory] = useState({});
  const [statusHistory,setStatusHistory] = useState({});
  const [lockedMonths,setLockedMonths] = useState({});
  const [showTargetModal,setShowTargetModal] = useState(false);
  const [showSRModal,setShowSRModal]         = useState(false);
  const [printBranch,setPrintBranch]         = useState(null);
  const summaryRef = useRef();


  // ── Global (month-independent) reward/status data — loaded ONCE ─────────
  // emax_v5_reward_balance / _reward_history / _locked_months /
  // _status_history aren't scoped per month (they cover every month's
  // history at once, so reward_history in particular is one of the
  // largest blobs in the app). The month-switch effect below used to
  // re-fetch all four of these every single time Previous/Next Month was
  // clicked, even though nothing about them is month-specific — that was
  // the main reason switching months felt "very very lag". Every place
  // that changes this data (locking a month, adjusting a balance, deleting
  // a points entry, etc.) already updates this same local state directly
  // via its own setRewardBalances/setRewardHistory/etc. call right after
  // saving, so loading it once here and never refetching it stays correct.
  useEffect(()=>{
    Promise.all([
      loadData("emax_v5_reward_balance"),
      loadData("emax_v5_locked_months"),
      loadData("emax_v5_reward_history"),
      loadData("emax_v5_status_history"),
    ]).then(([rb,lm,rh,sh])=>{
      setRewardBalances(rb||{});
      setLockedMonths(lm||{});
      setRewardHistory(rh||{});
      setStatusHistory(sh||{});
      setRewardsLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  // ── Purge directors' reward balance + history (Sophia: "delete old balance
  // for Max Siew and EC"). Runs once after everything has loaded; removes the
  // BM / SR ids of anyone matching DIRECTOR_EXCLUDED_NAMES and saves.
  const [rewardsLoaded,setRewardsLoaded]=useState(false);
  const [metaLoaded,setMetaLoaded]=useState(false);
  const directorPurgeDone=useRef(false);
  useEffect(()=>{
    if(!rewardsLoaded||!metaLoaded||directorPurgeDone.current)return;
    if(!srList?.length||!branchMeta||!Object.keys(branchMeta).length)return;
    directorPurgeDone.current=true;
    const ids=new Set();
    srList.forEach(sr=>{if(isDirectorExcluded(sr.canon))ids.add(sr.id);});
    Object.keys(branchMeta).forEach(b=>{
      if(isDirectorExcluded(branchMeta[b]?.manager)||parseStatus(branchMeta[b]?.mStatus).base==="Director")
        ids.add(`BM_${branchMeta[b]?.managerId||b}`);
    });
    const hit=[...ids].filter(id=>rewardBalances[id]!==undefined||rewardHistory[id]!==undefined);
    if(!hit.length)return;
    const rb={...rewardBalances},rh={...rewardHistory};
    hit.forEach(id=>{delete rb[id];delete rh[id];});
    setRewardBalances(rb);setRewardHistory(rh);
    saveData("emax_v5_reward_balance",rb);
    saveData("emax_v5_reward_history",rh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[rewardsLoaded,metaLoaded,srList,branchMeta]);

  // ── Auto-remove AEON PDF reports older than 2 months ─────────────────────
  // Per Sophia — keeps the uploaded-PDF index from growing forever (it was
  // also the main cause of the Monthly Report page's lag, see
  // PdfDownloads above). Runs once each time this dashboard loads. A PDF's
  // branch/date is parsed straight from its storage key
  // (emax_v5_pdf_<BRANCH>_<DD>_<MM>_<YYYY>_<timestamp>); anything whose
  // month is 2 or more months before the current month is deleted — so at
  // any given time the current month and the previous month are kept.
  // A key that doesn't match the expected shape is left alone rather than
  // risk deleting something it can't actually identify.
  useEffect(()=>{
    (async()=>{
      const idx=await loadData("emax_v5_pdf_index");
      const list=Array.isArray(idx)?idx:[];
      if(list.length===0)return;
      const now=new Date();
      const curYM=now.getFullYear()*12+(now.getMonth()+1);
      const toDelete=[],toKeep=[];
      list.forEach(k=>{
        const m=k.match(/^emax_v5_pdf_([A-Za-z0-9]+)_(\d{1,2})_(\d{1,2})_(\d{4})_\d+$/);
        if(!m){toKeep.push(k);return;}
        const kYM=parseInt(m[4])*12+parseInt(m[3]);
        if(curYM-kYM>=2)toDelete.push(k);else toKeep.push(k);
      });
      if(toDelete.length===0)return;
      await Promise.all(toDelete.map(k=>saveData(k,null)));
      await saveData("emax_v5_pdf_index",toKeep);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  useEffect(()=>{
    setLoading(true);
    setRecords({});
    setSelStartDay(1);
    setSelEndDay(daysInMonth(selMonth,selYear));
    const snapKey=`emax_v5_status_${selYear}_${selMonth}`;
    const monthKey=`${selYear}_${selMonth}`;
    const targetKey=`emax_v5_targets_${selYear}_${selMonth}`;
    const prevM=selMonth===1?12:selMonth-1,prevY=selMonth===1?selYear-1:selYear;
    const prevTargetKey=`emax_v5_targets_${prevY}_${prevM}`;
    const publishKey=`emax_v5_published_${selYear}_${selMonth}`;
    const typeKey=`emax_v5_sr_types_${selYear}_${selMonth}`;
    Promise.all([loadData(recordsKey),loadData(targetKey),loadData(prevTargetKey),loadData(SR_KEY),loadData(BM_KEY),loadData(snapKey),loadData(publishKey),loadData(typeKey),loadData(rosterKeyFor(selYear,selMonth))]).then(([r,t,tPrev,srData,bmData,snap,pub,srTypes,roster])=>{
      if(roster&&typeof roster==='object')rosterSnaps[`${selYear}-${selMonth}`]=roster;
      noteRecordedSRs(selYear,selMonth,r);
      setRecords(r||{});
      setMetaLoaded(true); // batched with setSrList/setBranchMeta below
      const baseSR=(srData&&Array.isArray(srData)&&srData.length>0)?srData:DEFAULT_SR;
      // Overlay historical status snapshot if viewing a past month
      // Only apply status snapshot for PAST months — for the current month,
      // the sr_list itself is the source of truth (the snapshot could be stale)
      const now=new Date();
      const isCurrentMonth=(selMonth===now.getMonth()+1&&selYear===now.getFullYear());
      const applyTypes=(list)=>list.map(sr=>srTypes&&srTypes[sr.id]?{...sr,type:srTypes[sr.id]}:{...sr});
      if(!isCurrentMonth&&snap&&Object.keys(snap).length>0){
        const merged=baseSR.map(sr=>snap[sr.id]?{...sr,status:snap[sr.id].status,active:snap[sr.id].active!==false}:{...sr});
        setSrList(applyTypes(merged.filter(sr=>sr.active!==false)));
      } else {
        setSrList(applyTypes(baseSR));
      }
      if(bmData&&Object.keys(bmData).length>0){
        const merged0={...DEFAULT_BRANCH_META,...bmData};
        Object.keys(DEFAULT_BRANCH_META).forEach(b=>{merged0[b]={...DEFAULT_BRANCH_META[b],...merged0[b],name:b==="SDK"?DEFAULT_BRANCH_META[b]?.name:(merged0[b]?.name||DEFAULT_BRANCH_META[b]?.name)};});
        setBranchMeta(merged0);
      }
      // Use this month's saved targets; if none yet, fall back to previous month as starting point
      const tUse=t||(tPrev)||null;
      if(tUse&&tUse.bm){
        setTargets({bm:{...DEFAULT_TARGETS.bm,...tUse.bm},bmBonus:{...DEFAULT_TARGETS.bmBonus,...(tUse.bmBonus||{})},bmBasic:{...DEFAULT_TARGETS.bmBasic,...(tUse.bmBasic||{})},sr:{...DEFAULT_TARGETS.sr,...tUse.sr},bmName:tUse.bmName||{}});
      } else setTargets(DEFAULT_TARGETS);
      // Always rebuild branchMeta from global base + this month's bmName/bmStatus overrides only
      // Never let the global branchMeta get overwritten by monthly changes
      {
        const baseData=bmData&&Object.keys(bmData).length>0?{...DEFAULT_BRANCH_META,...bmData}:{...DEFAULT_BRANCH_META};
        const mergedMeta={};
        const monthBmName=(tUse&&tUse.bmName)||{};
        const monthBmStatus=(tUse&&tUse.bmStatus)||{};
        BRANCH_ORDER.forEach(b=>{mergedMeta[b]={
          ...baseData[b],
          name:b==="SDK"?DEFAULT_BRANCH_META[b]?.name:(baseData[b]?.name||DEFAULT_BRANCH_META[b]?.name),
          manager:monthBmName[b]||baseData[b]?.manager,
          mStatus:monthBmStatus[b]||baseData[b]?.mStatus,
        };});
        // SDK (EC SDK) is a pickup-only location, not a real branch — kept out
        // of BRANCH_ORDER entirely so it never appears in Branch Performance,
        // targets, BM, or SR. It still needs a name for the Order page's
        // Pick Up Branch dropdown, so it's added here directly.
        mergedMeta.SDK={name:DEFAULT_BRANCH_META.SDK?.name};
        setBranchMeta(mergedMeta);
      }
      setPublishedUntil(pub||null);
      setSrTypeOverrides(srTypes||{});
      setLoading(false);
    });
  },[selMonth,selYear]);

  // ── One-time BM reward-identity migration ────────────────────────────────
  // managerId is a manually-entered field (set by Sophia/emaxhr, same ID
  // format as SR ids) — this app never mints one on its own. When one person
  // manages multiple branches (e.g. SUHAIDI at both T5 and ITCC) and Sophia
  // has given them the same managerId on each branch, this merges any legacy
  // `BM_<branch>`-keyed reward balance/points history for those branches into
  // one shared record keyed `BM_<managerId>`, so their reward ranking doesn't
  // show duplicate cards. Employment/status history is deliberately NEVER
  // touched here — it always stays branch-scoped (`BM_<branch>`), even for a
  // manager running multiple branches; that's a separate log per branch by
  // design. Never deletes the old branch-keyed data — additive only.
  //
  // Each legacy source key is merged into its new key AT MOST ONCE EVER,
  // tracked permanently in "emax_v5_reward_merge_log" ({legacyKey:newKey}).
  // This used to instead compare entry COUNTS (new-key count vs legacy
  // count) to decide "already merged" — but deleting a duplicate/incorrect
  // entry from the merged (new) key lowers that count, which made this
  // effect think the merge was incomplete and re-run it on the next page
  // load, re-appending every legacy entry and resurrecting the one just
  // deleted. The merge log fixes that: once a legacy key has contributed
  // its entries, it's recorded as done and never re-merged, no matter what
  // happens to the new key afterwards.
  useEffect(()=>{
    (async()=>{
      const [bmRaw,rbRaw,rhRaw,mergeLogRaw]=await Promise.all([
        loadData(BM_KEY),loadData("emax_v5_reward_balance"),loadData("emax_v5_reward_history"),loadData("emax_v5_reward_merge_log"),
      ]);
      const bm={...DEFAULT_BRANCH_META,...(bmRaw||{})};
      const branchesToProcess=Object.keys(bm).filter(b=>b!=="SDK");
      // Merge legacy BM_<branch>-keyed reward balance/points history for
      // branches that already share a (manually assigned) managerId.
      const rb={...(rbRaw||{})},rh={...(rhRaw||{})};
      const mergeLog={...(mergeLogRaw||{})};
      let dataChanged=false,logChanged=false;
      const byManagerId={};
      branchesToProcess.forEach(b=>{
        const mid=bm[b]?.managerId;
        if(!mid)return;
        if(!byManagerId[mid])byManagerId[mid]=[];
        byManagerId[mid].push(b);
      });
      Object.entries(byManagerId).forEach(([mid,branches])=>{
        const newKey=`BM_${mid}`;
        const legacyKeys=branches.map(b=>`BM_${b}`).filter(k=>k!==newKey);
        // Only legacy keys never recorded as merged, and that actually hold data.
        const sourcesWithData=legacyKeys.filter(k=>!mergeLog[k]&&(rb[k]||(rh[k]&&rh[k].length)));
        if(sourcesWithData.length===0)return; // nothing new to merge
        // Sum balances
        const mergedBalance=sourcesWithData.reduce((s,k)=>s+((rb[k]?.balance)||0),(rb[newKey]?.balance)||0);
        rb[newKey]={...(rb[newKey]||{}),balance:mergedBalance};
        // Concat + tag + chronologically re-sort reward-points history
        const branchByKey={};
        branches.forEach(b=>{branchByKey[`BM_${b}`]=b;});
        let merged=[...(rh[newKey]||[])];
        sourcesWithData.forEach(k=>{
          const branchTag=branchByKey[k];
          (rh[k]||[]).forEach(entry=>{
            merged.push(entry.sourceBranch?entry:{...entry,sourceBranch:branchTag});
          });
          mergeLog[k]=newKey;
          logChanged=true;
        });
        merged.sort((a,b)=>new Date(a.date)-new Date(b.date));
        rh[newKey]=merged;
        dataChanged=true;
      });
      if(dataChanged){
        await saveData("emax_v5_reward_balance",rb);
        await saveData("emax_v5_reward_history",rh);
        setRewardBalances(p=>({...p,...rb}));
        setRewardHistory(p=>({...p,...rh}));
      }
      if(logChanged){
        await saveData("emax_v5_reward_merge_log",mergeLog);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  const handleEdit=async(dateKey,srId,field,value)=>{
    const latest=(await loadData(recordsKey))||records;
    const nr={...latest};
    if(!nr[dateKey])nr[dateKey]={};
    if(!nr[dateKey][srId])nr[dateKey][srId]={walkin:0,aeon:0,unalloc:0,repair:0};
    nr[dateKey][srId][field]=value;
    setRecords(nr);await saveData(recordsKey,nr);
  };

  // ─── REWARD POINTS: lock a branch's month, crediting all SR + BM earned points to balance ───
  const monthKeyStr=`${selYear}_${selMonth}`;
  const isBranchLocked=(branchId)=>!!lockedMonths[monthKeyStr]?.[branchId];
  // Delete a single employment status history entry
  const deleteStatusEntry=async(personId,origIdx)=>{
    const hist=[...(statusHistory[personId]||[])];
    const entry=hist[origIdx];
    if(!entry)return;
    const wasLast=origIdx===hist.length-1;
    hist.splice(origIdx,1);
    const newHist={...statusHistory,[personId]:hist};
    setStatusHistory(newHist);
    await saveData("emax_v5_status_history",newHist);

    // Keep the Pass / Fail count in step with the log:
    //  • an "Auto-updated on lock" entry added +1 Pass (target hit) or +1 Fail (missed) — take it back off
    //  • a manual status entry that was the latest one — go back to the status of the entry before it
    const isLockEntry=!!(entry.note&&entry.note.includes("Auto-updated on lock"));
    let before=null,after=null;
    const calc=(cur)=>{
      if(isLockEntry){const hit=lockEntryWasHit(entry);return adjustPassFail(cur,hit?-1:0,hit?0:-1);}
      if(wasLast){
        const prev=[...hist].reverse().find(h=>h.status&&h.status!=="—");
        return prev?prev.status:cur;
      }
      return cur;
    };
    if(personId.startsWith("BM_")){
      const key=personId.slice(3);
      const branches=branchMeta[key]?[key]:Object.keys(branchMeta).filter(b=>branchMeta[b]?.managerId===key);
      if(branches.length){
        const updated={...branchMeta};
        branches.forEach(b=>{before=updated[b]?.mStatus;after=calc(before);updated[b]={...updated[b],mStatus:after};});
        if(after!==before){setBranchMeta(updated);await saveData(BM_KEY,updated);}
      }
    } else {
      const sr=srList.find(x=>x.id===personId);
      if(sr){
        before=sr.status;after=calc(before);
        if(after!==before){
          const updated=srList.map(x=>x.id===personId?{...x,status:after}:x);
          setSrList(updated);await saveData(SR_KEY,updated);
        }
      }
    }
    if(after!==null&&before!==null&&after!==before)alert(`Employment status updated: ${before}  →  ${after}`);
  };

  // Delete a single reward points history entry and adjust balance
  const deletePointsEntry=async(personId,origIdx,amount)=>{
    const hist=[...(rewardHistory[personId]||[])];
    hist.splice(origIdx,1);
    const newRH={...rewardHistory,[personId]:hist};
    setRewardHistory(newRH);
    await saveData("emax_v5_reward_history",newRH);
    // Adjust balance
    const cur=rewardBalances[personId]?.balance||0;
    const newBal=Math.max(0,cur-(amount||0));
    const newRB={...rewardBalances,[personId]:{...(rewardBalances[personId]||{}),balance:newBal}};
    setRewardBalances(newRB);
    await saveData("emax_v5_reward_balance",newRB);
  };

  const pointsAsOfFor=(_branchId)=>{
    const today=new Date();
    return `${String(today.getDate()).padStart(2,"0")}/${String(today.getMonth()+1).padStart(2,"0")}/${today.getFullYear()}`;
  };

  // Returns true if this SR should appear in the monthly report for the given month/year
  // Resigned SRs only appear in the month they resigned (and all months before)
  const lockBranchMonth=async(branchId)=>{
    if(isBranchLocked(branchId)){alert("This branch's "+selMonth+"/"+selYear+" report is already locked.");return;}
    // Guard against a double-click (or a second click while the first save is
    // still in flight) crediting the same month's SR + BM reward points twice —
    // the state-driven isBranchLocked() check above only updates after this
    // whole async function finishes, so a fast second click could slip past it.
    if(lockInFlightRef.current[`${branchId}_${monthKeyStr}`])return;
    lockInFlightRef.current[`${branchId}_${monthKeyStr}`]=true;
    try{
    const bSRs=srList.filter(s=>srBranchIn(s,selMonth,selYear)===branchId&&!(s.status||'').toLowerCase().includes('resigned'));
    const bTarget=targets?.bm?.[branchId]||0,bTotal=fullMonthBranchTotals[branchId]?.total||0;
    const branchPct=pctN(bTotal,bTarget);
    const updates={...rewardBalances};
    const historyUpdates={...rewardHistory};
    const MONTHS_FULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
    const noteMonth=`${MONTHS_FULL[selMonth-1]} ${selYear}`;

    // SR points + employment status P/F update
    const statusUpdates={...statusHistory};
    const updatedSRList=srList.map(sr=>{
      if(sr.branch!==branchId)return sr;
      const srTarget=targets?.sr?.[sr.id]?.target||0;
      let wi=0,ae=0;
      days.forEach(d=>{const k=`${d}/${selMonth}/${selYear}`;wi+=(records[k]?.[sr.id]?.walkin||0);ae+=(records[k]?.[sr.id]?.aeon||0);});
      const srTotal=wi+ae,srPct=pctN(srTotal,srTarget);
      const earned=calcRewardPoints(srPct,branchPct);
      const hist=historyUpdates[sr.id]||[];
      // Guard: don't double-credit if this month already has a credit entry.
      // Checked against the "performance" note specifically (not just the
      // month prefix) so it can't be fooled by a same-month Ranker bonus
      // entry, which also starts with the month name.
      const alreadyCredited=hist.some(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} performance`));
      if(!alreadyCredited){
        const cur=updates[sr.id]||{balance:0,asOf:""};
        updates[sr.id]={...cur,balance:(cur.balance||0)+earned};
        historyUpdates[sr.id]=[...hist,{date:new Date().toISOString(),type:"credit",amount:earned,note:`${noteMonth} performance (${srPct.toFixed(1)}%)`}];
      }
      // Employment status: target hit -> P+1, not hit -> F+1 (skip Director/Resigned only)
      const ps=parseStatus(sr.status);
      if(ps.base==="Director"||ps.base==="Resigned")return sr;
      // If no target set, count as missed (F+1)
      const hit=srTarget>0&&srTotal>=srTarget;
      const newStatus=buildStatus(ps.base,hit?ps.p+1:ps.p,hit?ps.f:ps.f+1);
      const sHist=statusUpdates[sr.id]||[];
      const noteStr=srTarget>0
        ?`Auto-updated on lock: ${noteMonth} personal target ${hit?"hit":"missed"} (${srPct.toFixed(1)}%)`
        :`Auto-updated on lock: ${noteMonth} (no target set — counted as missed)`;
      statusUpdates[sr.id]=[...sHist,{date:new Date().toISOString(),status:newStatus,note:noteStr}];
      return{...sr,status:newStatus};
    });
    setSrList(updatedSRList);
    await saveData(SR_KEY,updatedSRList);

    // Save post-lock status as the NEXT month's opening snapshot.
    // e.g. locking June saves to July, so July report shows post-June statuses.
    const postLockSnap={};
    updatedSRList.forEach(sr=>{postLockSnap[sr.id]={status:sr.status,active:true};});
    const nextMonth=selMonth===12?1:selMonth+1;
    const nextYear=selMonth===12?selYear+1:selYear;
    await saveData(`emax_v5_status_${nextYear}_${nextMonth}`,postLockSnap);

    // BM points + employment status P/F update
    const bmEarned=calcRewardPoints(branchPct,branchPct);
    const bmManagerId=branchMeta[branchId]?.managerId||branchId;
    const bmKey=`BM_${bmManagerId}`;
    const bmHist=historyUpdates[bmKey]||[];
    // Guard: don't double-credit BM if already credited this month (see the
    // SR guard above for why this checks the specific "branch performance"
    // note rather than just the month prefix)
    const bmAlreadyCredited=bmHist.some(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} branch performance`));
    if(!bmAlreadyCredited){
      const curBM=updates[bmKey]||{balance:0,asOf:""};
      updates[bmKey]={...curBM,balance:(curBM.balance||0)+bmEarned};
      historyUpdates[bmKey]=[...bmHist,{date:new Date().toISOString(),type:"credit",amount:bmEarned,note:`${noteMonth} branch performance (${branchPct.toFixed(1)}%)`}];
    }

    {
      const bmMeta=branchMeta[branchId]||{};
      const bps=parseStatus(bmMeta.mStatus);
      if(bps.base!=="Director"&&bps.base!=="Resigned"){
        const bmHit=bTarget>0&&bTotal>=bTarget;
        const newBMStatus=buildStatus(bps.base,bmHit?bps.p+1:bps.p,bmHit?bps.f:bps.f+1);
        const newBranchMeta={...branchMeta,[branchId]:{...bmMeta,mStatus:newBMStatus}};
        setBranchMeta(newBranchMeta);
        await saveData(BM_KEY,newBranchMeta);
        const bmStatusKey=`BM_${branchId}`; // status/employment history is branch-scoped, not managerId-scoped
        const bmSHist=statusUpdates[bmStatusKey]||[];
        const bmNoteStr=bTarget>0
          ?`Auto-updated on lock: ${noteMonth} branch target ${bmHit?"hit":"missed"} (${branchPct.toFixed(1)}%)`
          :`Auto-updated on lock: ${noteMonth} (no branch target set — counted as missed)`;
        statusUpdates[bmStatusKey]=[...bmSHist,{date:new Date().toISOString(),status:newBMStatus,note:bmNoteStr}];
        postLockSnap[`BM_${branchId}`]={status:newBMStatus};
        await saveData(`emax_v5_status_${nextYear}_${nextMonth}`,postLockSnap);
      }
    }

    setRewardBalances(updates);
    await saveData("emax_v5_reward_balance",updates);
    setRewardHistory(historyUpdates);
    await saveData("emax_v5_reward_history",historyUpdates);
    setStatusHistory(statusUpdates);
    await saveData("emax_v5_status_history",statusUpdates);
    const newLocked={...lockedMonths,[monthKeyStr]:{...(lockedMonths[monthKeyStr]||{}),[branchId]:true}};
    setLockedMonths(newLocked);
    await saveData("emax_v5_locked_months",newLocked);
    alert(`${branchId} — ${selMonth}/${selYear} locked. Reward points credited and employment status updated.`);
    }finally{
      delete lockInFlightRef.current[`${branchId}_${monthKeyStr}`];
    }
  };

  // ─── Lock ALL branches at once + credit Top 1/2/3 Ranker bonus ─────────
  // Per Sophia: the "Lock Month" button should lock every branch in one
  // click (not one branch at a time), so from October 2026 onward it can
  // also safely award the Top 1/2/3 Ranker bonus right away — the ranking
  // it's based on (Branch Manager / Online SR / Offline SR) compares every
  // branch against each other, so it's only correct once every branch's
  // final figures are in.
  //
  // Branches already locked this month are left alone (no re-crediting of
  // their SR/BM performance points), but their figures still count toward
  // the Top 1/2/3 ranking — a branch shouldn't be excluded from "who's top"
  // just because it happened to get locked earlier. Bonus amounts: #1 =
  // 3,000 pts, #2 = 2,000 pts, #3 = 1,000 pts, each guarded so a repeat
  // click never credits the same rank twice for the same month.
  const RANKER_BONUS_POINTS=[3000,2000,1000];
  const lockAllBranchesAndCreditPoints=async()=>{
    if(lockInFlightRef.current[`ALL_${monthKeyStr}`])return;
    lockInFlightRef.current[`ALL_${monthKeyStr}`]=true;
    try{
      const MONTHS_FULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
      const noteMonth=`${MONTHS_FULL[selMonth-1]} ${selYear}`;
      const nextMonth=selMonth===12?1:selMonth+1;
      const nextYear=selMonth===12?selYear+1:selYear;

      const rewardBalAcc={...rewardBalances};
      const rewardHistAcc={...rewardHistory};
      const statusAcc={...statusHistory};
      const bmMetaAcc=JSON.parse(JSON.stringify(branchMeta));
      const lockedAcc={...lockedMonths,[monthKeyStr]:{...(lockedMonths[monthKeyStr]||{})}};
      const postLockSnap={};
      let updatedSRList=[...srList];
      const branchStats={}; // branchId -> {bTotal,bTarget,branchPct}
      const srStats={};     // sr.id -> {srTotal,srTarget,srPct}
      let anyNewLock=false;
      let anyPointsCredited=false;

      BRANCH_ORDER.forEach(branchId=>{
        const bTarget=targets?.bm?.[branchId]||0,bTotal=fullMonthBranchTotals[branchId]?.total||0;
        const branchPct=pctN(bTotal,bTarget);
        branchStats[branchId]={bTotal,bTarget,branchPct};

        // Always compute each SR's figures (needed for ranking even on an
        // already-locked branch).
        //
        // Points credit and employment-status P/F update are deliberately
        // on TWO SEPARATE guards here, not one:
        //  - Points credit is guarded only by its own note (did THIS month
        //    already get a "performance" credit entry) — so if the Reset
        //    All to Opening Balance button wiped that entry, re-clicking
        //    Lock Month correctly re-credits it even though the branch was
        //    already locked before.
        //  - Employment status P/F is guarded by alreadyLocked (branch
        //    locked before, at all) and ONLY runs on a branch's first-ever
        //    lock — so re-locking after a points reset never touches
        //    employment history a second time (no double P/F tally).
        const alreadyLocked=isBranchLocked(branchId);
        updatedSRList=updatedSRList.map(sr=>{
          if(sr.branch!==branchId)return sr;
          const srTarget=targets?.sr?.[sr.id]?.target||0;
          let wi=0,ae=0;
          days.forEach(d=>{const k=`${d}/${selMonth}/${selYear}`;wi+=(records[k]?.[sr.id]?.walkin||0);ae+=(records[k]?.[sr.id]?.aeon||0);});
          const srTotal=wi+ae,srPct=pctN(srTotal,srTarget);
          srStats[sr.id]={srTotal,srTarget,srPct};

          const earned=calcRewardPoints(srPct,branchPct);
          const hist=rewardHistAcc[sr.id]||[];
          const alreadyCredited=hist.some(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} performance`));
          if(!alreadyCredited&&!isDirectorExcluded(sr.canon)){ // directors never receive reward points
            const cur=rewardBalAcc[sr.id]||{balance:0,asOf:""};
            rewardBalAcc[sr.id]={...cur,balance:(cur.balance||0)+earned};
            rewardHistAcc[sr.id]=[...hist,{date:new Date().toISOString(),type:"credit",amount:earned,note:`${noteMonth} performance (${srPct.toFixed(1)}%)`}];
            anyPointsCredited=true;
          }

          if(alreadyLocked)return sr; // employment status already set on first lock — never touch it again
          const ps=parseStatus(sr.status);
          if(ps.base==="Director"||ps.base==="Resigned")return sr;
          const hit=srTarget>0&&srTotal>=srTarget;
          const newStatus=buildStatus(ps.base,hit?ps.p+1:ps.p,hit?ps.f:ps.f+1);
          const sHist=statusAcc[sr.id]||[];
          const noteStr=srTarget>0
            ?`Auto-updated on lock: ${noteMonth} personal target ${hit?"hit":"missed"} (${srPct.toFixed(1)}%)`
            :`Auto-updated on lock: ${noteMonth} (no target set — counted as missed)`;
          statusAcc[sr.id]=[...sHist,{date:new Date().toISOString(),status:newStatus,note:noteStr}];
          return{...sr,status:newStatus};
        });

        const bmEarned=calcRewardPoints(branchPct,branchPct);
        const bmManagerId=bmMetaAcc[branchId]?.managerId||branchId;
        const bmKey=`BM_${bmManagerId}`;
        const bmHist=rewardHistAcc[bmKey]||[];
        const bmAlreadyCredited=bmHist.some(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} branch performance`));
        const bmIsDirector=isDirectorExcluded(bmMetaAcc[branchId]?.manager)||parseStatus(bmMetaAcc[branchId]?.mStatus).base==="Director";
        if(!bmAlreadyCredited&&!bmIsDirector){ // directors never receive reward points
          const curBM=rewardBalAcc[bmKey]||{balance:0,asOf:""};
          rewardBalAcc[bmKey]={...curBM,balance:(curBM.balance||0)+bmEarned};
          rewardHistAcc[bmKey]=[...bmHist,{date:new Date().toISOString(),type:"credit",amount:bmEarned,note:`${noteMonth} branch performance (${branchPct.toFixed(1)}%)`}];
          anyPointsCredited=true;
        }

        if(alreadyLocked)return; // employment status + lock flag already set — nothing left to do for this branch

        const bmMeta=bmMetaAcc[branchId]||{};
        const bps=parseStatus(bmMeta.mStatus);
        if(bps.base!=="Director"&&bps.base!=="Resigned"){
          const bmHit=bTarget>0&&bTotal>=bTarget;
          const newBMStatus=buildStatus(bps.base,bmHit?bps.p+1:bps.p,bmHit?bps.f:bps.f+1);
          bmMetaAcc[branchId]={...bmMeta,mStatus:newBMStatus};
          const bmStatusKey=`BM_${branchId}`;
          const bmSHist=statusAcc[bmStatusKey]||[];
          const bmNoteStr=bTarget>0
            ?`Auto-updated on lock: ${noteMonth} branch target ${bmHit?"hit":"missed"} (${branchPct.toFixed(1)}%)`
            :`Auto-updated on lock: ${noteMonth} (no branch target set — counted as missed)`;
          statusAcc[bmStatusKey]=[...bmSHist,{date:new Date().toISOString(),status:newBMStatus,note:bmNoteStr}];
        }

        lockedAcc[monthKeyStr][branchId]=true;
        anyNewLock=true;
      });

      // ── Top 1/2/3 Ranker bonus — June 2026 onward ──────────────
      // Compares the SAME three categories shown on the Rankings tab
      // (Branch Manager / Online SR / Offline SR), using this month's full
      // figures (not the Rankings tab's own partial/"published-up-to" view,
      // since this runs once the month is being finalized), and only
      // branches/SRs that actually have a target set — ranking a 0%-vs-0%
      // tie among people with no target isn't a real "Top 3".
      const isOctOnward=(selYear>2026)||(selYear===2026&&selMonth>=6); // ranker bonus applies from June 2026 onward (name kept from earlier Oct-2026 rule)
      let rankerAwarded=false;
      if(isOctOnward){
        const awardRanker=(personKey,rank)=>{
          const hist=rewardHistAcc[personKey]||[];
          const noteText=`${noteMonth} #${rank+1} Ranker`;
          const already=hist.some(h=>h.type==="credit"&&h.note===noteText);
          if(already)return;
          const cur=rewardBalAcc[personKey]||{balance:0,asOf:""};
          rewardBalAcc[personKey]={...cur,balance:(cur.balance||0)+RANKER_BONUS_POINTS[rank]};
          rewardHistAcc[personKey]=[...hist,{date:new Date().toISOString(),type:"credit",amount:RANKER_BONUS_POINTS[rank],note:noteText}];
          rankerAwarded=true;
        };

        const bmTop3=BRANCH_ORDER
          .filter(b=>(targets?.bm?.[b]||0)>0)
          .filter(b=>!(isDirectorExcluded(bmMetaAcc[b]?.manager)||parseStatus(bmMetaAcc[b]?.mStatus).base==="Director")) // directors are not ranked for the bonus
          .map(b=>({branchId:b,pct:branchStats[b]?.branchPct||0}))
          .sort((a,b)=>b.pct-a.pct)
          .slice(0,3);
        bmTop3.forEach((row,i)=>{
          const mid=bmMetaAcc[row.branchId]?.managerId||row.branchId;
          awardRanker(`BM_${mid}`,i);
        });

        const srTop3For=(type)=>updatedSRList
          .filter(s=>s.type===type&&srVisibleInMonth(s,selMonth,selYear)&&!isDirectorExcluded(s.canon)&&(targets?.sr?.[s.id]?.target||0)>0)
          .map(s=>({srId:s.id,pct:srStats[s.id]?.srPct||0}))
          .sort((a,b)=>b.pct-a.pct)
          .slice(0,3);
        srTop3For("Online").forEach((row,i)=>awardRanker(row.srId,i));
        srTop3For("Offline").forEach((row,i)=>awardRanker(row.srId,i));
      }

      if(!anyNewLock&&!rankerAwarded&&!anyPointsCredited){
        alert(`All branches for ${selMonth}/${selYear} are already locked, with nothing new to credit.`);
        return;
      }

      setSrList(updatedSRList);
      await saveData(SR_KEY,updatedSRList);
      updatedSRList.forEach(sr=>{postLockSnap[sr.id]={status:sr.status,active:true};});
      BRANCH_ORDER.forEach(b=>{if(bmMetaAcc[b]?.mStatus)postLockSnap[`BM_${b}`]={status:bmMetaAcc[b].mStatus};});
      await saveData(`emax_v5_status_${nextYear}_${nextMonth}`,postLockSnap);
      setBranchMeta(bmMetaAcc);
      await saveData(BM_KEY,bmMetaAcc);
      setRewardBalances(rewardBalAcc);
      await saveData("emax_v5_reward_balance",rewardBalAcc);
      setRewardHistory(rewardHistAcc);
      await saveData("emax_v5_reward_history",rewardHistAcc);
      setStatusHistory(statusAcc);
      await saveData("emax_v5_status_history",statusAcc);
      setLockedMonths(lockedAcc);
      await saveData("emax_v5_locked_months",lockedAcc);
      alert(`${selMonth}/${selYear} — reward points credited${isOctOnward?" (including Top 1/2/3 Ranker bonus)":""}. Employment status was only updated for branches locked for the first time just now — already-locked branches keep their existing employment history untouched.`);
    }finally{
      delete lockInFlightRef.current[`ALL_${monthKeyStr}`];
    }
  };

  const unlockBranchMonth=async(branchId)=>{
    if(!isBranchLocked(branchId)){alert("This branch's "+selMonth+"/"+selYear+" report is not locked.");return;}
    if(!confirm(`Unlock ${branchId} for ${selMonth}/${selYear}? Points and employment status changes from this lock will be reversed.`))return;
    const MONTHS_FULL=["January","February","March","April","May","June","July","August","September","October","November","December"];
    const noteMonth=`${MONTHS_FULL[selMonth-1]} ${selYear}`;
    const updates={...rewardBalances};
    const historyUpdates={...rewardHistory};
    const statusUpdates={...statusHistory};

    // ── Reverse SR points and employment status ────────────────────────────
    const bSRs=srList.filter(s=>s.branch===branchId&&!(s.status||'').toLowerCase().includes('resigned'));
    const revertedSRList=srList.map(sr=>{
      if(sr.branch!==branchId)return sr;

      // Reverse reward points — remove the credit entry entirely so re-lock can credit cleanly.
      // Matched on the specific "performance" note so this can't pick up a
      // same-month Ranker bonus entry instead (both start with the month name).
      const hist=(historyUpdates[sr.id]||[]);
      const lockCreditIdx=hist.findLastIndex(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} performance`));
      if(lockCreditIdx>=0){
        const amt=hist[lockCreditIdx].amount||0;
        const cur=updates[sr.id]||{balance:0};
        updates[sr.id]={...cur,balance:Math.max(0,(cur.balance||0)-amt)};
        // Remove the credit entry (don't add a debit — clean slate for re-lock)
        historyUpdates[sr.id]=hist.filter((_,i)=>i!==lockCreditIdx);
      }

      // Reverse employment status — find this month's auto-lock entry, remove it and take its
      // +1 Pass / +1 Fail back off the CURRENT status (so later manual edits aren't lost).
      const sHist=statusUpdates[sr.id]||[];
      const lockEntryIdx=sHist.findLastIndex(h=>h.note&&h.note.includes(`Auto-updated on lock: ${noteMonth}`));
      if(lockEntryIdx>=0){
        const wasHit=lockEntryWasHit(sHist[lockEntryIdx]);
        statusUpdates[sr.id]=sHist.filter((_,i)=>i!==lockEntryIdx);
        return{...sr,status:adjustPassFail(sr.status,wasHit?-1:0,wasHit?0:-1)};
      }
      return sr;
    });

    // ── Reverse BM points and employment status ────────────────────────────
    const bmManagerId=branchMeta[branchId]?.managerId||branchId;
    const bmKey=`BM_${bmManagerId}`;
    const bmHist=(historyUpdates[bmKey]||[]);
    const bmLockCreditIdx=bmHist.findLastIndex(h=>h.type==="credit"&&h.note&&h.note.startsWith(`${noteMonth} branch performance`));
    if(bmLockCreditIdx>=0){
      const amt=bmHist[bmLockCreditIdx].amount||0;
      const curBM=updates[bmKey]||{balance:0};
      updates[bmKey]={...curBM,balance:Math.max(0,(curBM.balance||0)-amt)};
      // Remove the credit entry so re-lock credits cleanly
      historyUpdates[bmKey]=bmHist.filter((_,i)=>i!==bmLockCreditIdx);
    }

    const bmStatusKey=`BM_${branchId}`; // status/employment history is branch-scoped, not managerId-scoped
    const bmSHist=statusUpdates[bmStatusKey]||[];
    const bmLockIdx=bmSHist.findLastIndex(h=>h.note&&h.note.includes(`Auto-updated on lock: ${noteMonth}`));
    let revertedBMeta={...branchMeta};
    if(bmLockIdx>=0){
      const bmWasHit=lockEntryWasHit(bmSHist[bmLockIdx]);
      const prevBMStatus=adjustPassFail(branchMeta[branchId]?.mStatus,bmWasHit?-1:0,bmWasHit?0:-1);
      statusUpdates[bmStatusKey]=bmSHist.filter((_,i)=>i!==bmLockIdx);
      revertedBMeta={...branchMeta,[branchId]:{...branchMeta[branchId],mStatus:prevBMStatus}};
      setBranchMeta(revertedBMeta);
      await saveData(BM_KEY,revertedBMeta);
    }

    // Save all reversals
    setSrList(revertedSRList);
    await saveData(SR_KEY,revertedSRList);
    setRewardBalances(updates);
    await saveData("emax_v5_reward_balance",updates);
    setRewardHistory(historyUpdates);
    await saveData("emax_v5_reward_history",historyUpdates);
    setStatusHistory(statusUpdates);
    await saveData("emax_v5_status_history",statusUpdates);

    // Remove next month's opening snapshot created by this lock
    const nextMonthU=selMonth===12?1:selMonth+1;
    const nextYearU=selMonth===12?selYear+1:selYear;
    await saveData(`emax_v5_status_${nextYearU}_${nextMonthU}`,null);

    const newLocked={...lockedMonths};
    if(newLocked[monthKeyStr]){
      delete newLocked[monthKeyStr][branchId];
      if(Object.keys(newLocked[monthKeyStr]).length===0)delete newLocked[monthKeyStr];
    }
    setLockedMonths(newLocked);
    await saveData("emax_v5_locked_months",newLocked);
    alert(`${branchId} — ${selMonth}/${selYear} unlocked. Points and status changes have been fully reversed.`);
  };

  // Manually adjust a person's points balance by +/- delta, with a required description.
  // This appends a history entry instead of overwriting the balance.
  // Migrates one month's worth of daily sales records from oldId to newId.
  // Reused both by the automatic current+previous-month migration inside
  // renameSRId, and by the standalone "Fix Records" repair tool below for
  // manually fixing months an earlier rename didn't reach.
  const migrateRecordsForMonth=async(oldId,newId,year,month)=>{
    const key=`emax_v5_records_${year}_${month}`;
    const monthRecords=await loadData(key);
    if(!monthRecords)return false;
    let changed=false;
    const updated={...monthRecords};
    Object.keys(updated).forEach(dateKey=>{
      const day=updated[dateKey];
      if(day&&day[oldId]!==undefined){
        updated[dateKey]={...day,[newId]:day[oldId]};
        delete updated[dateKey][oldId];
        changed=true;
      }
    });
    if(changed){
      await saveData(key,updated);
      if(Number(year)===selYear&&Number(month)===selMonth)setRecords(updated);
    }
    return changed;
  };
  // Keeps the current month's roster snapshot fresh and, once, freezes the
  // previous 12 months that have no snapshot yet (as they read today).
  useEffect(()=>{noteRecordedSRs(selYear,selMonth,records);},[records,selMonth,selYear]);
  const rosterBackfillDone=useRef(false);
  const rosterLastWritten=useRef("");
  useEffect(()=>{
    const n=new Date(),cm=n.getMonth()+1,cy=n.getFullYear();
    if(!(selMonth===cm&&selYear===cy))return;
    if(!metaLoaded||!srList.length)return;
    const build=(m,y)=>{const o={};srList.forEach(sr=>{o[sr.id]={branch:srBranchLive(sr,m,y),visible:srVisibleLive(sr,m,y)};});return o;};
    const cur=build(cm,cy),curStr=JSON.stringify(cur);
    if(curStr!==rosterLastWritten.current){rosterLastWritten.current=curStr;saveData(rosterKeyFor(cy,cm),cur);}
    if(rosterBackfillDone.current)return;
    rosterBackfillDone.current=true;
    (async()=>{
      for(let k=1;k<=12;k++){
        let m=cm-k,y=cy;while(m<1){m+=12;y-=1;}
        const ex=await loadData(rosterKeyFor(y,m));
        if(ex&&typeof ex==='object'&&Object.keys(ex).length){rosterSnaps[`${y}-${m}`]=ex;continue;}
        const snapObj=build(m,y);
        rosterSnaps[`${y}-${m}`]=snapObj;
        await saveData(rosterKeyFor(y,m),snapObj);
      }
    })();
  },[metaLoaded,srList,selMonth,selYear]);

  // One-time catch-up (idempotent): anyone ALREADY marked Resigned keeps no
  // reward points — burn any leftover SR balance, and any BM balance when that
  // BM is fully out of the company (not still an SR).
  useEffect(()=>{
    const now=new Date();
    if(!(selMonth===now.getMonth()+1&&selYear===now.getFullYear()))return;
    if(!rewardsLoaded||!metaLoaded||!srList.length||!Object.keys(rewardBalances||{}).length)return;
    const burns=[];
    srList.forEach(sr=>{
      if(isResignedStatus(sr.status)&&(rewardBalances[sr.id]?.balance||0)>0)burns.push({key:sr.id,bal:rewardBalances[sr.id].balance});
    });
    Object.keys(branchMeta||{}).forEach(b=>{
      const m=branchMeta[b]||{};
      if(!isResignedStatus(m.mStatus))return;
      const key=`BM_${m.managerId||b}`;
      const bal=rewardBalances[key]?.balance||0;
      if(bal>0&&!isStillActiveSR(srList,m.managerId,m.manager)&&!burns.some(x=>x.key===key))burns.push({key,bal});
    });
    if(!burns.length)return;
    const rb={...rewardBalances},rh={...rewardHistory};
    burns.forEach(({key,bal})=>{
      rb[key]={...(rb[key]||{}),balance:0};
      rh[key]=[...(rh[key]||[]),{date:new Date().toISOString(),type:"adjustment",amount:-bal,note:`Resigned — ${bal.toLocaleString()} reward points burned`}];
    });
    setRewardBalances(rb);setRewardHistory(rh);
    saveData("emax_v5_reward_balance",rb);
    saveData("emax_v5_reward_history",rh);
  },[rewardsLoaded,metaLoaded,srList,branchMeta,rewardBalances,selMonth,selYear]);

  const adjustBalance=async(personId,delta,note)=>{
    const d=Number(delta)||0;
    if(d===0)return;
    const prevBalance=rewardBalances[personId]?.balance||0;
    const newBalance=prevBalance+d;
    const updates={...rewardBalances,[personId]:{...(rewardBalances[personId]||{}),balance:newBalance}};
    setRewardBalances(updates);
    await saveData("emax_v5_reward_balance",updates);
    const hist=rewardHistory[personId]||[];
    const newHist={...rewardHistory,[personId]:[...hist,{date:new Date().toISOString(),type:"adjustment",amount:d,note:note||"Manual adjustment"}]};
    setRewardHistory(newHist);
    await saveData("emax_v5_reward_history",newHist);
  };

  // Lets Sophia download every SR's and BM's full reward points history as
  // a CSV as a safety backup, since resets are
  // permanent and can't be recovered from here.
  const resolveRewardPersonLabel=(personId)=>{
    if(personId.startsWith("BM_")){
      const mid=personId.slice(3);
      const branches=BRANCH_ORDER.filter(b=>(branchMeta[b]?.managerId||b)===mid);
      const name=branchMeta[branches[0]]?.manager||mid;
      return{name,role:"Branch Manager",branch:branches.join(", ")||mid};
    }
    const sr=srList.find(s=>s.id===personId);
    if(sr)return{name:sr.canon,role:`${sr.type} SR`,branch:sr.branch};
    return{name:personId,role:"",branch:""};
  };
  const downloadRewardHistoryBackup=()=>{
    const rows=[["Person ID","Name","Role","Branch","Current Balance","Date","Type","Amount","Note"]];
    const allIds=new Set([...Object.keys(rewardHistory),...Object.keys(rewardBalances)]);
    Array.from(allIds).sort().forEach(personId=>{
      const{name,role,branch}=resolveRewardPersonLabel(personId);
      const balance=rewardBalances[personId]?.balance||0;
      const hist=rewardHistory[personId]||[];
      if(hist.length===0){
        rows.push([personId,name,role,branch,balance,"","","",""]);
      } else {
        hist.forEach(h=>{
          rows.push([personId,name,role,branch,balance,new Date(h.date).toLocaleString("en-MY"),h.type||"",h.amount||0,h.note||""]);
        });
      }
    });
    const csv=rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;
    a.download=`reward_points_backup_${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{document.body.removeChild(a);URL.revokeObjectURL(url);},1000);
  };

  // Employment status history is a SEPARATE record from reward points
  // (statusHistory, keyed "BM_<branchId>" for managers — branch-scoped, not
  // managerId-scoped, unlike reward points) and the Reset All to Opening
  // Balance button above never touches it. Still, per Sophia, offering a
  // download of it too right next to that reset button so she has a backup
  // of both before touching anything.
  const resolveEmploymentPersonLabel=(personId)=>{
    if(personId.startsWith("BM_")){
      const branchId=personId.slice(3);
      return{name:branchMeta[branchId]?.manager||branchId,role:"Branch Manager",branch:branchId};
    }
    const sr=srList.find(s=>s.id===personId);
    if(sr)return{name:sr.canon,role:`${sr.type} SR`,branch:sr.branch};
    return{name:personId,role:"",branch:""};
  };
  const downloadEmploymentHistoryBackup=()=>{
    const rows=[["Person ID","Name","Role","Branch","Current Status","Date","Status Recorded","Note"]];
    const allIds=new Set(Object.keys(statusHistory));
    srList.forEach(sr=>allIds.add(sr.id));
    BRANCH_ORDER.forEach(b=>allIds.add(`BM_${b}`));
    Array.from(allIds).sort().forEach(personId=>{
      const{name,role,branch}=resolveEmploymentPersonLabel(personId);
      const currentStatus=personId.startsWith("BM_")
        ?(branchMeta[personId.slice(3)]?.mStatus||"")
        :(srList.find(s=>s.id===personId)?.status||"");
      const hist=statusHistory[personId]||[];
      if(hist.length===0){
        rows.push([personId,name,role,branch,currentStatus,"","",""]);
      } else {
        hist.forEach(h=>{
          rows.push([personId,name,role,branch,currentStatus,new Date(h.date).toLocaleString("en-MY"),h.status||"",h.note||""]);
        });
      }
    });
    const csv=rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;
    a.download=`employment_history_backup_${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{document.body.removeChild(a);URL.revokeObjectURL(url);},1000);
  };

  // Renames an SR's ID everywhere this dashboard itself tracks it by ID —
  // the SR list, their points balance, points history, status history, and
  // their daily sales records (Monthly Report / Overview / Rankings data)
  // for the current and previous month specifically.
  // Does NOT (and can't from here) touch: sales records or Type overrides
  // from any month further back than last month — those are stored per
  // month/year and would need every historical month re-fetched and
  // re-saved individually; or the Order Tracking system's salesAgentId on
  // already-submitted orders, which lives in a separate Supabase table this
  // dashboard doesn't write to. Historical orders there will keep showing
  // the old ID/name after a rename.
  const renameSRId=async(oldId,newId,allowOverride=false)=>{
    if(!newId||newId===oldId)return{ok:false,reason:"unchanged"};
    const conflict=srList.find(s=>s.id===newId&&s.id!==oldId);
    if(conflict&&!allowOverride)return{ok:false,reason:"duplicate",conflictName:conflict.canon};
    const renaming=srList.find(s=>s.id===oldId);
    // If overriding onto an ID that already belongs to another SR record,
    // that record represents the SAME agent going forward (per Sophia: one
    // agent, one ID across every activity) — drop the duplicate entry rather
    // than end up with two SR records sharing one ID.
    const newSRList=srList.filter(s=>!(conflict&&s.id===newId)).map(s=>s.id===oldId?{...s,id:newId}:s);
    setSrList(newSRList);
    await saveData(SR_KEY,newSRList);
    if(rewardBalances[oldId]!==undefined){
      const rb={...rewardBalances};
      rb[newId]=rb[oldId];
      delete rb[oldId];
      setRewardBalances(rb);
      await saveData("emax_v5_reward_balance",rb);
    }
    if(rewardHistory[oldId]!==undefined){
      const rh={...rewardHistory};
      rh[newId]=rh[oldId];
      delete rh[oldId];
      setRewardHistory(rh);
      await saveData("emax_v5_reward_history",rh);
    }
    if(statusHistory[oldId]!==undefined){
      const sh={...statusHistory};
      sh[newId]=sh[oldId];
      delete sh[oldId];
      setStatusHistory(sh);
      await saveData("emax_v5_status_history",sh);
    }
    // Current month's Type override (Online/Offline), if any — same caveat
    // as above, only THIS loaded month is migrated, not every past month.
    const curTypeKey=`emax_v5_sr_types_${selYear}_${selMonth}`;
    const curTypes=await loadData(curTypeKey);
    if(curTypes&&curTypes[oldId]!==undefined){
      const t={...curTypes};
      t[newId]=t[oldId];
      delete t[oldId];
      await saveData(curTypeKey,t);
    }
    // Daily sales records — the actual dataset behind Monthly Report,
    // Overview, and Rankings. Stored per month/year, with each day keyed by
    // SR ID (records[date][srId] = {walkin, aeon, ...}). Migrates EVERY
    // month from the SR's join date through to the currently selected
    // month, not just current+previous — a rename now carries their full
    // sales history over on its own, no separate "Fix Missing Records" step
    // needed afterward. Falls back to checking the last 24 months if the SR
    // record has no joinDate on file, as a safety net.
    let startY=selYear,startM=selMonth;
    if(renaming?.joinDate&&/^\d{4}-\d{2}$/.test(renaming.joinDate)){
      const[jy,jm]=renaming.joinDate.split("-").map(Number);
      startY=jy;startM=jm;
    }else{
      for(let i=0;i<24;i++){startM--;if(startM<1){startM=12;startY--;}}
    }
    // Safety cap — never walk more than 10 years of months in one rename,
    // even if joinDate somehow predates that.
    const capMonths=120;
    let y=startY,m=startM,walked=0;
    while((y<selYear||(y===selYear&&m<=selMonth))&&walked<capMonths){
      await migrateRecordsForMonth(oldId,newId,y,m);
      m++;if(m>12){m=1;y++;}
      walked++;
    }
    return{ok:true,newSRList};
  };
  const handleSaveTargets=async(t)=>{setTargets(t);await saveData(`emax_v5_targets_${selYear}_${selMonth}`,t);};

  const branchTotals=useMemo(()=>{
    const t={};
    BRANCH_ORDER.forEach(b=>{
      const bSRs=srList.filter(s=>srBranchIn(s,selMonth,selYear)===b&&srVisibleInMonth(s,selMonth,selYear));let wi=0,ae=0;
      for(let d=selStartDay;d<=selEndDay;d++){
        const k=`${d}/${month}/${year}`,day=records[k]||{};
        bSRs.forEach(sr=>{wi+=(day[sr.id]?.walkin||0);ae+=(day[sr.id]?.aeon||0);});
        wi+=(day[`BM_${b}`]?.walkin||0);ae+=(day[`BM_${b}`]?.aeon||0);wi+=(day[`BM_${b}`]?.unalloc||0);
      }
      t[b]={wi,ae,total:wi+ae};
    });
    return t;
  },[records,srList,selStartDay,selEndDay,month,year]);

  // Full-month branch totals (NOT period-filtered) — Monthly Report always uses this
  const fullMonthBranchTotals=useMemo(()=>{
    const t={};
    BRANCH_ORDER.forEach(b=>{
      const bSRs=srList.filter(s=>srBranchIn(s,selMonth,selYear)===b&&srVisibleInMonth(s,selMonth,selYear));let wi=0,ae=0;
      days.forEach(d=>{
        const k=`${d}/${month}/${year}`,day=records[k]||{};
        bSRs.forEach(sr=>{wi+=(day[sr.id]?.walkin||0);ae+=(day[sr.id]?.aeon||0);});
        wi+=(day[`BM_${b}`]?.walkin||0);ae+=(day[`BM_${b}`]?.aeon||0);wi+=(day[`BM_${b}`]?.unalloc||0);
      });
      t[b]={wi,ae,total:wi+ae};
    });
    return t;
  },[records,srList,days,month,year]);

  const srTotals=useMemo(()=>{
    const t={};
    srList.forEach(sr=>{let wi=0,ae=0;Object.values(records).forEach(day=>{wi+=(day[sr.id]?.walkin||0);ae+=(day[sr.id]?.aeon||0);});t[sr.id]={wi,ae,total:wi+ae};});
    return t;
  },[records,srList]);

  // Ranking-specific totals: always 1 → lastDataDay (last day with real data), independent of the Overview period filter
  // Cap rankEndDay at publishedUntil so dashboard ranking matches viewer ranking
  const publishedDay=publishedUntil?(()=>{const[,, d]=publishedUntil.split("-");return parseInt(d);})():null;
  const rankEndDay=publishedDay?Math.min(publishedDay,lastDataDay||daysInMonth(month,year)):lastDataDay||daysInMonth(month,year);
  const rankBranchTotals=useMemo(()=>{
    const t={};
    BRANCH_ORDER.forEach(b=>{
      const bSRs=srList.filter(s=>srBranchIn(s,selMonth,selYear)===b&&srVisibleInMonth(s,selMonth,selYear));let wi=0,ae=0;
      for(let d=1;d<=rankEndDay;d++){
        const k=`${d}/${month}/${year}`,day=records[k]||{};
        bSRs.forEach(sr=>{wi+=(day[sr.id]?.walkin||0);ae+=(day[sr.id]?.aeon||0);});
        wi+=(day[`BM_${b}`]?.walkin||0);ae+=(day[`BM_${b}`]?.aeon||0);wi+=(day[`BM_${b}`]?.unalloc||0);
      }
      t[b]={wi,ae,total:wi+ae};
    });
    return t;
  },[records,srList,rankEndDay,month,year]);
  const rankSRTotals=useMemo(()=>{
    const t={};
    srList.forEach(sr=>{
      let wi=0,ae=0;
      for(let d=1;d<=rankEndDay;d++){const k=`${d}/${month}/${year}`;wi+=(records[k]?.[sr.id]?.walkin||0);ae+=(records[k]?.[sr.id]?.aeon||0);}
      t[sr.id]={wi,ae,total:wi+ae};
    });
    return t;
  },[records,srList,rankEndDay,month,year]);

  const grandTotal=BRANCH_ORDER.reduce((s,b)=>s+(branchTotals[b]?.total||0),0);
  const grandTarget=BRANCH_ORDER.reduce((s,b)=>s+(targets?.bm?.[b]||0),0);

  const bmRanking=useMemo(()=>[...BRANCH_ORDER].filter(b=>(targets?.bm?.[b]||0)>0).map(b=>{
    const profit=rankBranchTotals[b]?.total||0,target=targets?.bm?.[b]||0,bonus=targets?.bmBonus?.[b]||0;
    const bonusEarned=target>0&&profit>=target&&bonus>0,p=pctN(profit,target);
    return{name:branchMeta[b]?.manager,status:branchMeta[b]?.mStatus,branch:b,sub:null,wi:rankBranchTotals[b]?.wi||0,ae:rankBranchTotals[b]?.ae||0,profit,target,bonus,bonusEarned,branchPct:p,role:"bm",points:calcRewardPoints(p,p)};
  }).sort((a,b)=>pctN(b.profit,b.target)-pctN(a.profit,a.target)),[rankBranchTotals,targets,branchMeta]);

  const mkSRRank=type=>srList.filter(s=>s.type===type&&srVisibleInMonth(s,selMonth,selYear)).map(s=>{
    const profit=rankSRTotals[s.id]?.total||0,target=targets?.sr?.[s.id]?.target||0,bonus=targets?.sr?.[s.id]?.bonus||0;
    const bTarget=targets?.bm?.[s.branch]||0,bTotal=rankBranchTotals[s.branch]?.total||0;
    const branchHit=bTarget>0&&bTotal>=bTarget,p=pctN(profit,target),branchPct=pctN(bTotal,bTarget);
    return{name:s.canon,status:s.status,branch:s.branch,sub:null,wi:rankSRTotals[s.id]?.wi||0,ae:rankSRTotals[s.id]?.ae||0,profit,target,bonus,bonusEarned:branchHit&&profit>=target&&bonus>0,branchPct,role:"sr",points:calcRewardPoints(p,branchPct)};
  }).sort((a,b)=>pctN(b.profit,b.target)-pctN(a.profit,a.target));

  const goToOrder=(id)=>{
    const url=new URL(window.location.href);
    url.searchParams.set("orderId",id);
    url.searchParams.set("from","overview");
    window.history.replaceState({},"",url);
    setTab("orders");
  };

  const printSummary=()=>{
    const w=window.open("","_blank");
    w.document.write(`<!DOCTYPE html><html><head><title>Branch Performance Report</title>
    <style>*{box-sizing:border-box;margin:0;padding:0;font-family:Inter,system-ui,sans-serif;}body{padding:24px;}
    h2{font-size:15px;font-weight:800;color:#0A1628;margin-bottom:2px;}.period{font-size:11px;color:#8A96A8;margin-bottom:16px;}
    table{border-collapse:collapse;width:100%;font-size:12px;}
    th{background:#0A1628;color:rgba(255,255,255,.8);padding:9px 14px;font-weight:700;font-size:10px;text-transform:uppercase;letter-spacing:.06em;text-align:right;}
    th.L{text-align:left;}td{padding:8px 14px;border-bottom:1px solid #E4EAF2;text-align:right;}td.L{text-align:left;font-weight:700;}
    tfoot td{background:#0A1628;color:#fff;font-weight:800;}
    @page{size:A4 landscape;margin:12mm;}</style></head><body>
    <h2>Branch Performance Report — EMAX NETWORK SDN BHD</h2>
    <div class="period">Period: ${selStartDay}/${month}/${year} – ${selEndDay}/${month}/${year}</div>
    <table><thead><tr><th class="L">Branch</th><th class="L">Manager</th><th>Target</th><th>Total Profit</th><th>Walk In</th><th>Invoice</th><th>Balance</th><th>Achievement</th></tr></thead>
    <tbody>${BRANCH_ORDER.map(b=>{
      const wi=branchTotals[b]?.wi||0,ae=branchTotals[b]?.ae||0,tot=wi+ae,tgt=targets?.bm?.[b]||0,bal=tgt>0?tot-tgt:null,p=pctN(tot,tgt);
      return `<tr><td class="L">${branchMeta[b]?.name||b}</td><td class="L" style="font-weight:400;color:#4A5568">${branchMeta[b]?.manager||""}</td>
        <td>${tgt>0?nc(tgt):"—"}</td><td style="font-weight:800;color:${tot>=tgt?"#00C896":"#0A1628"}">${tot>0?"RM "+nc(tot):"—"}</td>
        <td style="color:#4A5568">${wi>0?"RM "+nc(wi):"—"}</td><td style="color:#4A5568">${ae>0?"RM "+nc(ae):"—"}</td>
        <td style="font-weight:700;color:${bal===null?"#8A96A8":bal>=0?"#00C896":"#F0354B"}">${bal===null?"—":bal>=0?"+"+nc(bal):nc(Math.abs(bal))}</td>
        <td style="font-weight:800;color:${tgt>0?achColor(tot,tgt):"#8A96A8"}">${tgt>0?p.toFixed(2)+"%":"—"}</td></tr>`;
    }).join("")}</tbody>
    <tfoot><tr><td class="L">Total</td><td class="L"></td><td>${grandTarget>0?nc(grandTarget):"—"}</td><td style="font-size:13px;color:#00C896">${fRM(grandTotal)}</td>
    <td style="color:#60AAFF">${fRM(BRANCH_ORDER.reduce((s,b)=>s+(branchTotals[b]?.wi||0),0))}</td>
    <td style="color:#A78BFA">${fRM(BRANCH_ORDER.reduce((s,b)=>s+(branchTotals[b]?.ae||0),0))}</td>
    <td></td><td style="color:${grandTotal>=grandTarget?"#00C896":"#F0354B"}">${grandTarget>0?pctN(grandTotal,grandTarget).toFixed(2)+"%":"—"}</td></tr></tfoot></table></body></html>`);
    w.document.close();setTimeout(()=>w.print(),400);
  };

  // Sidebar structure — a mix of flat top-level items and collapsible
  // groups. Each group's own tab ids are unchanged from before (routes,
  // permissions, and render logic elsewhere in this file all still key
  // off these same ids) — only the sidebar's visual grouping and a couple
  // of labels changed, nothing about what each page actually does.
  const canSeeTodoList=["boontheng2004@gmail.com","sophiawsc9395@gmail.com"].includes((currentEmail||"").toLowerCase());
  const isSophiaMe=(currentEmail||"").toLowerCase()==="sophiawsc9395@gmail.com";
  const SIDEBAR_STRUCTURE=[
    {id:"overview",label:"Overview"},
    ...(isSophiaMe?[{id:"invoiceActions",label:"Invoice Actions"}]:[]),
    ...(canSeeTodoList?[{group:"todoList",label:"To Do List",children:[
      {id:"todoPickup",label:"Pickup Reminder"},
      {id:"todoRto",label:"RTO Payment Reminder"},
      {id:"bmsrTodo",label:"BM/SR To-Do List"},
    ]}]:[]),
    {group:"ranking",label:"Ranking",children:[
      {id:"rankings",label:"Performance Rankings"},
      {id:"points",label:"Reward Point Ranking"},
    ]},
    {group:"monthlyReport",label:"Monthly Report",children:[
      {id:"report",label:"Branch Report"},
      {id:"repair",label:"Repair & Service"},
      {id:"daily",label:"Daily Entry"},
    ]},
    {id:"rto",label:"Rent to Own"},
    {id:"orders",label:"Order Tracking"},
    {id:"purchaseOrder",label:"Purchase Order"},
    {id:"warranty",label:"Warranty"},
    {id:"stockWriteOff",label:"Stock Write-off"},
    {id:"dailySales",label:"Daily Sales Report"},
    {group:"ccmApplication",label:"CCM Application",children:[
      {id:"jclApplications",label:"JCL Application"},
      {id:"chaileaseApplications",label:"Chailease Application"},
    ]},
    {id:"dailyPayment",label:"Daily Payment"},
    {id:"stockProfit",label:"Stock Profit Checker"},
    {id:"stockTransfer",label:"Stock Transfer"},
    // This whole page (index.html/main.jsx) is already gated to just
    // sophiawsc9395@gmail.com by AuthGate — unlike BossViewer.jsx (shared by
    // hr.html/boss.html/manager.html for several different accounts with
    // different Attendance permission levels), there's no one else who can
    // even reach this component, so Attendance is included unconditionally
    // here with full admin access, no separate email re-check needed.
    {id:"attendance",label:"Attendance"},
  ];
  const [expandedGroups,setExpandedGroups]=useState(()=>{
    const initial={};
    SIDEBAR_STRUCTURE.forEach(item=>{if(item.children)initial[item.group]=item.children.some(c=>c.id===tab);});
    return initial;
  });
  // Whenever the active tab changes to something inside a group, force
  // that group open — even if the person had previously collapsed it —
  // so the active page is never hidden inside a closed group.
  useEffect(()=>{
    SIDEBAR_STRUCTURE.forEach(item=>{
      if(item.children&&item.children.some(c=>c.id===tab))setExpandedGroups(p=>p[item.group]?p:{...p,[item.group]:true});
    });
  },[tab]);

  // Sidebar badge on Daily Payment — a count, not just a dot, of every
  // item needing someone's attention: "pending" (uploaded by Knock-off,
  // not yet reviewed by Sophia), "rejected" (Sophia sent it back,
  // Knock-off needs to re-upload), or "requested" (Sophia asked for a
  // file, Knock-off hasn't uploaded it yet) — tracked per company too, so
  // once inside the page each company tab can show its own count instead
  // of just the page-wide total. Checked once on load, then kept live via
  // a Supabase Realtime subscription scoped to these specific storage
  // keys, so the count updates without needing a refresh.
  const [pendingDailyPaymentByCompany,setPendingDailyPaymentByCompany]=useState({});
  useEffect(()=>{
    const dailyPaymentKeys=DAILY_PAYMENT_COMPANIES.map(c=>dailyPaymentKeyFor(c.key));
    const checkPending=async()=>{
      const results=await Promise.all(DAILY_PAYMENT_COMPANIES.map(async c=>{
        const entries=await loadData(dailyPaymentKeyFor(c.key));
        const count=Array.isArray(entries)?entries.filter(e=>["pending","rejected","requested"].includes(e.status)).length:0;
        return[c.key,count];
      }));
      setPendingDailyPaymentByCompany(Object.fromEntries(results));
    };
    checkPending();
    const channel=supabase.channel("daily-payment-notify")
      .on("postgres_changes",{event:"*",schema:"public",table:"app_storage",filter:`key=in.(${dailyPaymentKeys.join(",")})`},checkPending)
      .subscribe();
    return()=>{supabase.removeChannel(channel);};
  },[]);
  const pendingDailyPaymentCount=Object.values(pendingDailyPaymentByCompany).reduce((a,b)=>a+b,0);
  // Sophia-only: invoices to post / branch-reported mistakes, and her AutoCount To-Do.
  const invBadges=useInvoiceBadges(isSophiaMe);
  const rtoInvoiceCount=useRtoInvoiceCount(isSophiaMe,tab);

  // Sidebar badge on Purchase Order — count of orders currently sitting
  // in the Submitted stage (quotes in, waiting on the approver to proceed)
  // — the stage that actually needs someone's attention day to day.
  // "Submitted" here means still at Step 1 (not yet ordered) with
  // poStage:"submitted" — matching poStageOf's own logic in
  // PurchaseOrderTab.jsx. Kept live the same way as the Daily Payment
  // count, via a Realtime subscription on the orders table.
  const [submittedPurchaseOrderCount,setSubmittedPurchaseOrderCount]=useState(0);
  useEffect(()=>{
    const checkSubmitted=async()=>{
      const orders=await listStockRequestOrders();
      setSubmittedPurchaseOrderCount(orders.filter(o=>o.step<2&&o.poStage==="submitted"&&!o.cancelled).length);
    };
    checkSubmitted();
    const channel=supabase.channel("purchase-order-notify")
      .on("postgres_changes",{event:"*",schema:"public",table:"orders"},checkSubmitted)
      .subscribe();
    return()=>{supabase.removeChannel(channel);};
  },[]);

  if(loading)return <div style={{display:"flex",height:"100vh",alignItems:"center",justifyContent:"center",background:"#0A1628",fontFamily:"Inter,sans-serif"}}>
    <div style={{textAlign:"center"}}>
      <div style={{fontWeight:900,fontSize:18,color:"#fff",letterSpacing:"0.05em",marginBottom:8}}>EMAX NETWORK</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,.3)",letterSpacing:"0.15em",textTransform:"uppercase"}}>Loading Dashboard</div>
    </div>
  </div>;

  return <div style={{minHeight:"100vh",background:"#F7F9FC",fontFamily:"Inter,-apple-system,sans-serif"}}>
    <style>{CSS}</style>
    {/* NAV */}
    <div style={{background:"#0A1628",borderBottom:"1px solid #162B52",position:"sticky",top:0,zIndex:100}}>
      <div style={{maxWidth:1400,margin:"0 auto",padding:"0 12px"}}>
        {/* Row 1: Logo + Tabs + Controls */}
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",minHeight:48,gap:8,flexWrap:"wrap"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
          <div>
            <div style={{fontWeight:900,fontSize:12,color:"#fff",letterSpacing:"0.06em",lineHeight:1}}>EMAX NETWORK</div>
          </div>
        </div>
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",rowGap:6}}>
          {/* Month/Year Picker — only relevant on tabs that actually use it */}
          {["overview","report","rankings","points"].includes(tab)&&<div style={{display:"flex",gap:4,alignItems:"center"}}>
            <select value={selMonth} onChange={e=>setSelMonth(Number(e.target.value))}
              style={{padding:"4px 6px",border:"1px solid rgba(255,255,255,.2)",borderRadius:6,fontSize:11,
                background:"rgba(255,255,255,.1)",color:"#fff",outline:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600}}>
              {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].map((m,i)=>(
                <option key={i+1} value={i+1} style={{background:"#0A1628",color:"#fff"}}>{m}</option>
              ))}
            </select>
            <select value={selYear} onChange={e=>setSelYear(Number(e.target.value))}
              style={{padding:"4px 6px",border:"1px solid rgba(255,255,255,.2)",borderRadius:6,fontSize:11,
                background:"rgba(255,255,255,.1)",color:"#fff",outline:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600}}>
              {[2024,2025,2026,2027,2028].map(y=>(
                <option key={y} value={y} style={{background:"#0A1628",color:"#fff"}}>{y}</option>
              ))}
            </select>
          </div>}

          {isSophiaMe&&(()=>{const n=invBadges.todos+invBadges.daily+invBadges.actions+submittedPurchaseOrderCount+pendingDailyPaymentCount+rtoInvoiceCount;const on=tab==="sophiaTodo";return <button onClick={()=>setTab("sophiaTodo")} title="My To-Do"
            style={{display:"flex",alignItems:"center",gap:7,height:30,padding:"0 11px",border:`1px solid ${on?"rgba(255,255,255,.55)":"rgba(255,255,255,.2)"}`,borderRadius:7,background:on?"rgba(255,255,255,.18)":"rgba(255,255,255,.08)",color:"#fff",cursor:"pointer",fontSize:11.5,fontWeight:700,fontFamily:"Inter,sans-serif",flexShrink:0}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            My To-Do
            {n>0&&<span style={{minWidth:17,height:17,padding:"0 5px",borderRadius:9,background:"#DC2626",color:"#fff",fontSize:10,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center"}}>{n}</span>}
          </button>;})()}
          <button onClick={()=>setSidebarOpen(o=>!o)} title={sidebarOpen?"Collapse menu":"Expand menu"}
            style={{display:"flex",alignItems:"center",justifyContent:"center",width:30,height:30,border:"1px solid rgba(255,255,255,.15)",borderRadius:7,background:"rgba(255,255,255,.06)",cursor:"pointer",flexShrink:0}}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>
        </div>
        </div>{/* Row 1 end */}
      </div>
    </div>

    <div style={{display:"flex",maxWidth:1400,margin:"0 auto"}}>
      {/* MAIN CONTENT */}
      <div style={{flex:1,minWidth:0,padding:"20px",maxWidth:1180}}>
      {/* Period bar — shows actual data period, consistent across all tabs */}
      {/* Period bar */}
      {["overview","rankings","report","daily"].includes(tab)&&<div style={{padding:"7px 14px",background:"#F0F4FA",borderRadius:8,fontSize:11,color:"#4A5568",marginBottom:16,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
        <span style={{fontWeight:700,color:"#0A1628"}}>Report Period:</span>
        <span>{lastDataDay?`1/${month}/${year} — ${lastDataDay}/${month}/${year}`:`${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][month-1]} ${year} (no data yet)`}</span>
        {publishedUntil&&<span style={{marginLeft:8,color:"#15803D",fontWeight:600}}>Published up to {publishedUntil.replace(/(\d{4})-(\d{2})-(\d{2})/,(m,y,mo,d)=>`${d}/${mo}/${y}`)}</span>}
      </div>}
      {/* OVERVIEW */}
      {tab==="overview"&&<div className="fade-in">
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:12,marginBottom:20}}>
          <KpiCard label="Total Profit" value={fRM(grandTotal)} accent="#1E6FDB"/>
          <KpiCard label="Monthly Target" value={grandTarget>0?fRM(grandTarget):"Not Set"} accent="#162B52"/>
          <KpiCard label="Achievement" value={grandTarget>0?pctN(grandTotal,grandTarget).toFixed(1)+"%":"—"} accent={achColor(grandTotal,grandTarget)}/>
          <KpiCard label="Target Balance" value={grandTarget>0?(grandTotal-grandTarget>=0?"+"+fRM(grandTotal-grandTarget):fRM(grandTotal-grandTarget)):"—"} accent={grandTarget>0&&grandTotal>=grandTarget?"#00C896":"#F0354B"} sub={grandTarget>0&&grandTotal>=grandTarget?"Target exceeded":"Remaining"}/>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12,flexWrap:"wrap",gap:8}}>
          <h2 style={{fontSize:14,fontWeight:800,color:"#0A1628",margin:0}}>Branch Performance</h2>
          <button className="btn btn-primary" onClick={printSummary} style={{fontSize:12}}>Download Report</button>
        </div>
        <BranchPerfTable breakdownFor={b=>buildBranchBreakdown({branchId:b,branchMeta,srList,targets,records,month,year,startDay:selStartDay,endDay:Math.min(selEndDay,lastDataDay||daysInMonth(month,year)),bmTotal:branchTotals[b]?.total||0,isVisible:s=>srVisibleInMonth(s,selMonth,selYear),branchOf:s=>srBranchIn(s,selMonth,selYear)})} branchTotals={branchTotals} targets={targets} branchMeta={branchMeta} printRef={summaryRef} month={month} year={year} startDay={selStartDay} endDay={Math.min(selEndDay,lastDataDay||daysInMonth(month,year))} onChangeStartDay={setSelStartDay} onChangeEndDay={setSelEndDay} maxDay={lastDataDay||daysInMonth(month,year)}/>

        <h2 style={{fontSize:14,fontWeight:800,color:"#0A1628",margin:"24px 0 12px"}}>Expected Profit (Pending Billing)</h2>
        <ExpectedProfitTable branchMeta={branchMeta} onOrderClick={goToOrder}/>
      </div>}

      {/* RANKINGS */}
      {tab==="rankings"&&<div className="fade-in" style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(320px,1fr))",gap:20,alignItems:"stretch"}}>
        <RankingTable title="Branch Manager Ranking" rows={bmRanking} showBonus showPoints branchMeta={branchMeta} period={rankingPeriod}/>
        <RankingTable title="Online SR Ranking" rows={mkSRRank("Online")} showBonus showPoints branchMeta={branchMeta} period={rankingPeriod}/>
        <RankingTable title="Offline SR Ranking" rows={mkSRRank("Offline")} showBonus showPoints branchMeta={branchMeta} period={rankingPeriod}/>
      </div>}

      {/* REWARD POINT RANKING */}
      {tab==="points"&&<div className="fade-in">
        <div style={{marginBottom:14,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <h2 style={{fontSize:15,fontWeight:800,color:"#0A1628",margin:0}}>🏆 Reward Point Ranking</h2>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button className="btn btn-ghost" onClick={downloadRewardHistoryBackup} style={{fontSize:11,color:"#1E6FDB",borderColor:"#BFDBFE",background:"#EFF6FF"}}>Download Reward Points Backup (CSV)</button>
            <button className="btn btn-ghost" onClick={downloadEmploymentHistoryBackup} style={{fontSize:11,color:"#1E6FDB",borderColor:"#BFDBFE",background:"#EFF6FF"}}>Download Employment History Backup (CSV)</button>
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          {(()=>{
            const bmByManagerId={};
            BRANCH_ORDER.forEach(b=>{
              if(isDirectorExcluded(branchMeta[b]?.manager))return; // director, not staff — see DIRECTOR_EXCLUDED_NAMES
              const mid=branchMeta[b]?.managerId||b;
              if(!bmByManagerId[mid])bmByManagerId[mid]={id:`BM_${mid}`,name:branchMeta[b]?.manager||b,role:"Branch Manager",branches:[]};
              bmByManagerId[mid].branches.push(b);
            });
            const allPeople=[
              ...Object.values(bmByManagerId).map(p=>({...p,branch:p.branches.join(", ")})),
              ...srList.filter(sr=>srVisibleInMonth(sr,selMonth,selYear)&&!isDirectorExcluded(sr.canon)).map(sr=>({id:sr.id,name:sr.canon,role:`${sr.type} SR`,branch:sr.branch,branches:[sr.branch]})),
            ];
            const ranked=allPeople.map(p=>({...p,balance:rewardBalances[p.id]?.balance||0,asOf:pointsAsOfFor(p.branches[0])})).sort((a,b)=>b.balance-a.balance);
            const medals=["🥇","🥈","🥉"];
            return ranked.map((p,i)=>{
              const isTop=i<3;
              return <div key={p.id} onClick={()=>{setPointsModalPerson(p.id);setShowPointsModal(true);}} style={{
                background:isTop?"linear-gradient(135deg,#0A1628,#162B52)":"#fff",
                border:isTop?"none":"1px solid #E4EAF2",
                borderRadius:10,padding:"10px 14px",
                boxShadow:isTop?"0 2px 8px rgba(10,22,40,.2)":"0 1px 3px rgba(10,22,40,.04)",
                display:"flex",alignItems:"center",gap:12,cursor:"pointer",
              }}>
                <div style={{flexShrink:0,width:32,textAlign:"center"}}>
                  {isTop?<span style={{fontSize:20,lineHeight:1}}>{medals[i]}</span>
                        :<span style={{fontWeight:800,fontSize:13,color:"#8A96A8"}}>#{i+1}</span>}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:13,color:isTop?"#fff":"#0A1628",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{p.name}</div>
                  <div style={{fontSize:10,color:isTop?"rgba(255,255,255,.4)":"#8A96A8",marginTop:2}}>{p.role} · {p.branch} · As at {p.asOf}</div>
                </div>
                <div style={{fontWeight:800,fontSize:15,color:isTop?"#fff":"#0A1628",flexShrink:0,whiteSpace:"nowrap"}}>{p.balance.toLocaleString()} pts</div>
              </div>;
            });
          })()}
        </div>
      </div>}

      {/* MONTHLY REPORT */}
      {tab==="report"&&<div className="fade-in">
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12,alignItems:"center",justifyContent:"space-between"}}>
          <div style={{display:"flex",gap:4,flexWrap:"wrap",alignItems:"center"}}>
            <span style={{fontSize:11,fontWeight:700,color:"#8A96A8",marginRight:4,textTransform:"uppercase",letterSpacing:"0.06em"}}>Branch</span>
            <button onClick={()=>setSelBranch("ALL")} style={{padding:"4px 12px",cursor:"pointer",borderRadius:6,fontWeight:700,fontSize:11,fontFamily:"Inter,sans-serif",
              background:selBranch==="ALL"?"#1E6FDB":"#fff",color:selBranch==="ALL"?"#fff":"#4A5568",
              border:selBranch==="ALL"?"none":"1px solid #E4EAF2",transition:"all .15s"}}>
              All
            </button>
            {BRANCH_ORDER.map(b=>(
              <button key={b} onClick={()=>setSelBranch(b)} style={{padding:"4px 12px",cursor:"pointer",borderRadius:6,fontWeight:700,fontSize:11,fontFamily:"Inter,sans-serif",
                background:selBranch===b?"#0A1628":"#fff",color:selBranch===b?"#fff":"#4A5568",
                border:selBranch===b?"none":"1px solid #E4EAF2",transition:"all .15s"}}>
                {b}
              </button>
            ))}
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {selBranch!=="ALL"&&isBranchLocked(selBranch)&&
              <button className="btn btn-ghost" onClick={()=>unlockBranchMonth(selBranch)} style={{fontSize:11,color:"#F0354B",borderColor:"#F0354B22",background:"#FFF5F5"}}>Locked — Click to Unlock</button>}
            <button className="btn btn-ghost" onClick={()=>{
              const octOnward=(selYear>2026)||(selYear===2026&&selMonth>=6);
              if(confirm(`Lock ALL branches for ${selMonth}/${selYear}? This credits every branch's SR + BM reward points${octOnward?", plus the Top 1/2/3 Ranker bonus,":""} and updates employment status.`))lockAllBranchesAndCreditPoints();
            }} style={{fontSize:11}}>Lock Month (All Branches) &amp; Credit Points</button>
          </div>
        </div>
        {selBranch==="ALL"
          ? <div>
              <div style={{marginBottom:14,padding:"12px 16px",background:"#F7F9FC",borderRadius:10,border:"1px solid #E4EAF2"}}>
                <div style={{fontSize:12,fontWeight:700,color:"#0A1628",marginBottom:4}}>All Branches — {["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][month-1]} {year} Total Daily Performance</div>
                <div style={{fontSize:11,color:"#5A6472"}}>Showing combined totals for all branches</div>
              </div>
              <div style={{overflowX:"auto"}}>
                <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
                  <thead><tr style={{background:"#0A1628"}}>
                    <th style={{padding:"9px 12px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.75)",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"left"}}>Day</th>
                    {BRANCH_ORDER.map(b=><th key={b} style={{padding:"9px 12px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.75)",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right"}}>{b}</th>)}
                    <th style={{padding:"9px 12px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.9)",textTransform:"uppercase",letterSpacing:"0.06em",textAlign:"right"}}>Total</th>
                  </tr></thead>
                  <tbody>
                    {days.map((d,i)=>{
                      const k=`${d}/${month}/${year}`,day=records[k]||{};
                      const branchTotals=BRANCH_ORDER.map(b=>{
                        const bSRs=srList.filter(s=>srBranchIn(s,month,year)===b&&srVisibleInMonth(s,month,year));
                        let t=bSRs.reduce((s,sr)=>(s+(day[sr.id]?.walkin||0)+(day[sr.id]?.aeon||0)),0);
                        t+=(day[`BM_${b}`]?.walkin||0)+(day[`BM_${b}`]?.aeon||0)+(day[`BM_${b}`]?.unalloc||0);
                        return t;
                      });
                      const dayTotal=branchTotals.reduce((s,t)=>s+t,0);
                      if(dayTotal===0)return null;
                      return <tr key={d} style={{borderBottom:"1px solid #E4EAF2",background:i%2===0?"#fff":"#F7F9FC"}}>
                        <td style={{padding:"8px 12px",fontSize:12,fontWeight:600,color:"#0A1628"}}>{d}/{month}</td>
                        {branchTotals.map((t,bi)=><td key={bi} style={{padding:"8px 12px",fontSize:12,textAlign:"right",color:t>0?"#4A5568":"#CDD5E0",whiteSpace:"nowrap"}}>{t>0?fRM(t):"—"}</td>)}
                        <td style={{padding:"8px 12px",fontSize:12,fontWeight:700,textAlign:"right",color:"#0A1628",whiteSpace:"nowrap"}}>{fRM(dayTotal)}</td>
                      </tr>;
                    })}
                  </tbody>
                  <tfoot><tr style={{background:"#0A1628"}}>
                    <td style={{padding:"9px 12px",fontSize:11,fontWeight:700,color:"rgba(255,255,255,.7)",whiteSpace:"nowrap"}}>Total</td>
                    {BRANCH_ORDER.map(b=>{
                      const t=fullMonthBranchTotals[b]?.total||0;
                      return <td key={b} style={{padding:"9px 12px",fontSize:11,textAlign:"right",color:"rgba(255,255,255,.7)",whiteSpace:"nowrap"}}>{t>0?fRM(t):"—"}</td>;
                    })}
                    <td style={{padding:"9px 12px",fontSize:11,fontWeight:700,textAlign:"right",color:"#fff",whiteSpace:"nowrap"}}>{fRM(Object.values(fullMonthBranchTotals).reduce((s,b)=>s+(b?.total||0),0))}</td>
                  </tr></tfoot>
                </table>
              </div>
              <div style={{marginTop:22}}>
                <PdfDownloads month={month} year={year} allowDelete/>
              </div>
            </div>
          : (()=>{
              const bSRs=srList.filter(s=>srBranchIn(s,month,year)===selBranch&&srVisibleInMonth(s,month,year));
              const bTarget=targets?.bm?.[selBranch]||0,bTotal=fullMonthBranchTotals[selBranch]?.total||0;
              const branchPct=pctN(bTotal,bTarget);
              const selMeta=branchMeta[selBranch]||{};
              const selMgrId=selMeta.managerId||selBranch;
              return <div>
                <BranchHeroCard name={selMeta.name||selBranch} bmName={selMeta.manager} mStatus={selMeta.mStatus}
                  onHistory={()=>{setStatusModalPerson(`BM_${selBranch}`);setShowStatusHistoryModal(true);}}
                  branchPct={branchPct} bTarget={bTarget} bTotal={fullMonthBranchTotals[selBranch]||{total:0,wi:0,ae:0}} pointsAsOf={pointsAsOfFor(selBranch)}
                  pointsBalance={rewardBalances[`BM_${selMgrId}`]?.balance||0}
                  tiers={computeSRTiers({p:branchPct,branchPct,calcBonus:calcAchievementBonus,calcPoints:calcRewardPoints,role:"bm"})}/>
                <SRPerformanceHeading view={reportSrView} onView={setReportSrView} subtitle={reportSrView==="att"?`${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][month-1]} ${year} attendance`:`${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][month-1]} ${year} sales`}/>
                {reportSrView==="att"?<BranchAttendanceCards branchMeta={branchMeta} srList={srList.filter(s=>srBranchIn(s,month,year)===selBranch)} branchId={selBranch} year={year} month={month} canEdit={true}/>:
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:14,alignItems:"start"}}>
                  {bSRs.map(sr=><SRTable key={sr.id} sr={sr} records={records} targets={targets} branchPct={branchPct} onEdit={handleEdit} printMode={false} month={month} year={year} days={days} rewardBalance={rewardBalances[sr.id]?.balance||0} pointsAsOf={pointsAsOfFor(selBranch)} onStatusHistory={id=>{setStatusModalPerson(id);setShowStatusHistoryModal(true);}}/>)}
                  <BMTable branchId={selBranch} records={records} targets={targets} srList={srList} branchMeta={branchMeta} onEdit={handleEdit} printMode={false} month={month} year={year} days={days} rewardBalance={rewardBalances[`BM_${branchMeta[selBranch]?.managerId||selBranch}`]?.balance||0} pointsAsOf={pointsAsOfFor(selBranch)} onStatusHistory={id=>{setStatusModalPerson(id);setShowStatusHistoryModal(true);}}/>
                </div>}
                <div style={{marginTop:22}}>
                  <div style={{fontWeight:800,fontSize:12,color:"#0A1628",marginBottom:10,paddingBottom:7,borderBottom:"1px solid #E4EAF2",textTransform:"uppercase",letterSpacing:"0.06em"}}>Daily AEON Profit Report</div>
                  <UploadPanel records={records} setRecords={setRecords} srList={srList} defaultBranch={selBranch} recordsKey={recordsKey}/>
                  <PdfDownloads month={month} year={year} branch={selBranch} allowDelete/>
                </div>
              </div>;
            })()
        }
      </div>}



      {/* DAILY ENTRY */}
      {tab==="daily"&&<DailyEntry records={records} setRecords={setRecords} srList={srList} branchMeta={branchMeta} month={month} year={year} days={days} recordsKey={recordsKey} onRepairSave={()=>setRepairRefresh(p=>p+1)}/>}

      {/* REPAIR */}
      {tab==="repair"&&<RepairTab month={month} year={year} endDay={selEndDay} refreshKey={repairRefresh}/>}
      {tab==="todoPickup"&&<PickupTodoList orders={todoOrders} branchMeta={branchMeta} onUpdateOrder={saveTodoOrder}/>}
      {tab==="todoRto"&&<RTOLatePaymentTodoList customers={todoRtoCustomers} branchMeta={branchMeta} email={currentEmail}/>}
      {tab==="invoiceActions"&&isSophiaMe&&<InvoiceActionsPage email={currentEmail} onOpenOrder={id=>{stageOrderOpen(id);setTab("orders");}}/>}
      {tab==="sophiaTodo"&&isSophiaMe&&<SophiaTodoPage email={currentEmail} onOpenOrder={id=>{stageOrderOpen(id);setTab("orders");}} extras={{purchaseCount:submittedPurchaseOrderCount,rtoCount:rtoInvoiceCount,dailyPayments:DAILY_PAYMENT_COMPANIES.map(c=>({label:c.label||c.name||c.key,count:pendingDailyPaymentByCompany[c.key]||0})),branchMeta,onGo:t=>setTab(t),onOpenDailyReport:()=>setShowDailyReport(true)}}/>}
      {tab==="bmsrTodo"&&<BmSrTodoTab srList={srList} branchMeta={branchMeta} email={currentEmail}/>}
      {tab==="rto"&&<RTOTab branchMeta={branchMeta} email={currentEmail}/>}
      {tab==="orders"&&<OrderTab onReturnToOverview={()=>setTab("overview")} branchMeta={branchMeta} isAdmin={true} srList={srList} email={currentEmail}/>}
      {tab==="dailySales"&&<DailySalesTab branchMeta={branchMeta} isAdmin={true} canSubmit={true} canVerify={true} email={currentEmail}/>}
      {tab==="jclApplications"&&<JCLTab branchMeta={branchMeta} isAdmin={true} userBranch={null} srList={srList} email={currentEmail}/>}
      {tab==="chaileaseApplications"&&<ChaileaseTab branchMeta={branchMeta} isAdmin={true} userBranch={null} srList={srList} email={currentEmail}/>}
      {tab==="purchaseOrder"&&<PurchaseOrderTab branchMeta={branchMeta} isAdmin={true} email={currentEmail}/>}
      {tab==="warranty"&&<WarrantyTab branchMeta={branchMeta} isAdmin={true} email={currentEmail}/>}
      {tab==="stockWriteOff"&&<StockWriteOffTab branchMeta={branchMeta} isAdmin={true} email={currentEmail}/>}
      {tab==="dailyPayment"&&<DailyPaymentTab email={currentEmail} pendingByCompany={pendingDailyPaymentByCompany}/>}
      {tab==="stockProfit"&&<StockProfitTab email={currentEmail}/>}
      {tab==="stockTransfer"&&<StockTransferTab canCreate={true} branchMeta={branchMeta} email={currentEmail}/>}
      {tab==="attendance"&&<div className="fade-in"><AttendanceTab branchMeta={branchMeta} srList={srList} isAdmin={true} canManageHours={true} allowBranchSwitch={true} canViewAllBranch={true} email={currentEmail}/></div>}

      </div>{/* end main content */}

      {/* SIDEBAR — right side, collapsible */}
      <div style={{
        width:sidebarOpen?220:0,flexShrink:0,overflow:"hidden",
        transition:"width .2s ease",background:"#0F1B30",borderLeft:sidebarOpen?"1px solid #1C2D4A":"none",
        minHeight:"calc(100vh - 49px)",position:"sticky",top:49,alignSelf:"flex-start",
      }}>
        <div style={{width:220,padding:"16px 10px",visibility:sidebarOpen?"visible":"hidden"}}>
          {SIDEBAR_STRUCTURE.map(item=>{
            if(!item.children)return(
              <button key={item.id} onClick={()=>{setTab(item.id);setSidebarOpen(false);}} style={{
                display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
                border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
                background:tab===item.id?"rgba(255,255,255,.1)":"transparent",color:tab===item.id?"#fff":"rgba(255,255,255,.45)",
                transition:"background .15s",
              }}>
                <span>{item.label}</span>
                {item.id==="invoiceActions"&&<SideBadge n={invBadges.actions}/>}
                {item.id==="sophiaTodo"&&<SideBadge n={invBadges.todos+invBadges.daily+invBadges.actions+submittedPurchaseOrderCount+pendingDailyPaymentCount+rtoInvoiceCount}/>}
                {item.id==="dailyPayment"&&pendingDailyPaymentCount>0&&<span style={{minWidth:16,height:16,padding:"0 4px",borderRadius:8,background:"#DC2626",color:"#fff",fontSize:9.5,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,lineHeight:1}}>{pendingDailyPaymentCount}</span>}
                {item.id==="purchaseOrder"&&submittedPurchaseOrderCount>0&&<span style={{minWidth:16,height:16,padding:"0 4px",borderRadius:8,background:"#DC2626",color:"#fff",fontSize:9.5,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,lineHeight:1}}>{submittedPurchaseOrderCount}</span>}
              </button>
            );
            const isOpen=!!expandedGroups[item.group];
            return<div key={item.group}>
              <button onClick={()=>setExpandedGroups(p=>({...p,[item.group]:!p[item.group]}))} style={{
                display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
                border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
                background:"transparent",color:"rgba(255,255,255,.45)",transition:"background .15s",
              }}>
                <span>{item.label}</span>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{transform:isOpen?"rotate(90deg)":"rotate(0deg)",transition:"transform .15s",flexShrink:0}}>
                  <polyline points="9 18 15 12 9 6"/>
                </svg>
              </button>
              {isOpen&&item.children.map(c=>(
                <button key={c.id} onClick={()=>{setTab(c.id);setSidebarOpen(false);}} style={{
                  display:"flex",alignItems:"center",width:"100%",textAlign:"left",padding:"9px 12px 9px 26px",marginBottom:3,
                  border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
                  background:tab===c.id?"rgba(255,255,255,.1)":"transparent",color:tab===c.id?"#fff":"rgba(255,255,255,.45)",
                  transition:"background .15s",
                }}>
                  {c.label}
                </button>
              ))}
            </div>;
          })}
          <div style={{width:"100%",height:1,background:"rgba(255,255,255,.08)",margin:"10px 0"}}/>
          <button onClick={async()=>{
            const d=new Date();
            const ldd=lastDataDay||d.getDate();
            const ds=`${year}-${String(month).padStart(2,"0")}-${String(ldd).padStart(2,"0")}`;
            setPublishedUntil(ds);
            await saveData(`emax_v5_published_${year}_${month}`,ds);
            setSidebarOpen(false);
            alert(`Data up to ${ldd}/${month}/${year} published to viewers.`);
          }} style={{
            display:"flex",alignItems:"center",gap:8,width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
            border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
            background:"rgba(30,111,219,.25)",color:"#60A5FA",transition:"background .15s",
          }}>
            Publish to Viewers
          </button>
          <div style={{width:"100%",height:1,background:"rgba(255,255,255,.08)",margin:"10px 0"}}/>
          <button onClick={()=>{setShowTargetModal(true);setSidebarOpen(false);}} style={{
            display:"flex",alignItems:"center",width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
            border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
            background:"transparent",color:"rgba(255,255,255,.45)",transition:"background .15s",
          }}>
            Set Targets
          </button>
          <button onClick={()=>{setShowSRModal(true);setSidebarOpen(false);}} style={{
            display:"flex",alignItems:"center",width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
            border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
            background:"transparent",color:"rgba(255,255,255,.45)",transition:"background .15s",
          }}>
            Manage Staff
          </button>
          <div style={{width:"100%",height:1,background:"rgba(255,255,255,.08)",margin:"10px 0"}}/>
          <button onClick={()=>{setShowDailyReport(true);setSidebarOpen(false);}} style={{
            display:"flex",alignItems:"center",gap:8,width:"100%",textAlign:"left",padding:"9px 12px",marginBottom:3,
            border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
            background:"rgba(255,213,0,.1)",color:"#FFD500",transition:"background .15s",
          }}>
            Daily Financial Report
          </button>
          <button onClick={()=>supabase.auth.signOut()} style={{
            display:"flex",alignItems:"center",gap:8,width:"100%",textAlign:"left",padding:"9px 12px",
            border:"none",cursor:"pointer",fontFamily:"Inter,sans-serif",fontWeight:600,fontSize:12,borderRadius:8,
            background:"transparent",color:"rgba(255,255,255,.35)",transition:"background .15s",
          }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            Sign Out
          </button>

        </div>
      </div>
    </div>{/* end flex layout */}

    {showTargetModal&&<TargetModal targets={targets} setTargets={setTargets} srList={srList} branchMeta={branchMeta} onClose={()=>setShowTargetModal(false)} currentMonth={selMonth} currentYear={selYear} onSaveForMonth={async(t,m,y)=>{if(m===selMonth&&y===selYear){setTargets(t);handleSaveTargets(t);}else await saveData(`emax_v5_targets_${y}_${m}`,t);}}/>}
    {showSRModal&&<SRBMModal canRecover={currentEmail==="sophiawsc9395@gmail.com"} srList={srList} setSrList={setSrList} branchMeta={branchMeta} setBranchMeta={setBranchMeta} onClose={()=>setShowSRModal(false)} rewardBalances={rewardBalances} setRewardBalances={setRewardBalances} rewardHistory={rewardHistory} setRewardHistory={setRewardHistory} adjustBalance={adjustBalance} statusHistory={statusHistory} setStatusHistory={setStatusHistory} month={month} year={year} setShowStatusHistoryModal={setShowStatusHistoryModal} setStatusModalPerson={setStatusModalPerson} renameSRId={renameSRId}/>}
    {printBranch&&<PrintBranchReport branchId={printBranch} records={records} targets={targets} srList={srList} branchMeta={branchMeta} onClose={()=>setPrintBranch(null)} month={month} year={year} days={days}/>}
    {showPointsModal&&<PointsHistoryModal srList={srList} branchMeta={branchMeta} rewardBalances={rewardBalances} rewardHistory={rewardHistory} initialPerson={pointsModalPerson} onDeletePointsEntry={deletePointsEntry} onClose={()=>{setShowPointsModal(false);setPointsModalPerson(null);}}/>}
    {showStatusHistoryModal&&<StatusHistoryModal srList={srList} branchMeta={branchMeta} statusHistory={statusHistory} initialPerson={statusModalPerson} onDeleteStatusEntry={deleteStatusEntry} onClose={()=>{setShowStatusHistoryModal(false);setStatusModalPerson(null);}}/>}
  {showDailyReport&&<DailyReportPanel onClose={()=>setShowDailyReport(false)}/>}
  </div>;
}
