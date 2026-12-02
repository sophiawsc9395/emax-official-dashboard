/**
 * Order-page-only role system.
 *
 * These five roles exist purely to give a handful of HQ staff restricted
 * access to the Order Tracking page (src/OrderTab.jsx) without giving them
 * the full admin dashboard (Rankings, Monthly Report, RTO, etc.) — they're
 * meant to be used from a dedicated entry point (order-main.jsx / order.html),
 * not from the main dashboard.
 *
 * A user can hold more than one role at once (e.g. one person covering both
 * billing and knock-off duties) — permissions from every role they hold are
 * merged together (union), so having more roles only ever grants more access,
 * never less.
 *
 *   adminSteps:   step numbers (per STEPS in OrderTab.jsx) this role can act
 *                 on — fill in forms, advance the order, etc. "all" = every
 *                 step (super admin).
 *   visibleSteps: step numbers this role is allowed to see orders for at all.
 *                 Orders currently sitting on a step outside this set are
 *                 hidden from the order list entirely. "all" = every order,
 *                 regardless of step (full order-flow visibility).
 *   reports:      which report types (matching the `type` values used by
 *                 downloadReport in OrderTab.jsx) this role can download.
 *                 "all" = every report.
 */

// Step numbers by phase, for reference (see PHASES/STEPS in OrderTab.jsx):
//   Stock Order:          1, 2, 3
//   Stock Transfer:       4, 5
//   Billing:              6, 7, 8, 9
//   Agreement Submission: 10
//   Agreement Received:   11
//   Claimed:              12, 13
//   Completed:            14

export const ORDER_ROLE_DEFS = {
  // Sees every step from Billing through Claimed. Billing Request (6),
  // Customer Collection (8), and Agreement Submission (10) are genuinely
  // done by the branch, so this role is view-only there — admin capability
  // is on Billed (7), Collection Verified (9), Agreement Received by HQ
  // (11), Claim Submitted (12), and Claim Released (13).
  billing: {
    adminSteps: [7, 9, 11, 12, 13],
    visibleSteps: [6, 7, 8, 9, 10, 11, 12, 13],
    // Knock-off report set added so emaxbilling can download the same reports
    // as the Knock-off role; "firstInstallmentKnockoff" is also what grants
    // verify / flag-short-payment access in Daily Sales Report.
    reports: ["agreementReceived", "claim", "knockoff", "collectionOverdue", "upfront", "firstInstallment", "firstInstallmentKnockoff", "upfront1Knockoff", "cashKnockoff"],
  },
  // Sees every step from Billing Request through Claim Released. Can
  // directly complete Step 13 (Claim Released) — this is where Knock-off
  // Date/Amount actually get entered, so without this she could view the
  // step but never act on it herself, only use the separate bulk report
  // actions (which pull from the full order set regardless of step-level
  // admin access).
  knockoff: {
    adminSteps: [13],
    visibleSteps: [6, 7, 8, 9, 10, 11, 12, 13],
    reports: ["upfront", "firstInstallment", "firstInstallmentKnockoff", "upfront1Knockoff", "knockoff", "cashKnockoff"],
  },
  // Only sees and only acts on Stock Order — once an order moves past step 3
  // it disappears from this role's order list entirely.
  purchase: {
    adminSteps: [1, 2, 3],
    visibleSteps: [1, 2, 3],
    reports: ["purchaseClaim"],
  },
  // Sees Arrived HQ (view-only — that's Purchase's finish line, not theirs)
  // through Arrived Branch, but only acts as admin on Dispatched to Branch
  // and Arrived Branch. Does NOT see New Order Request / Ordered — those are
  // Purchase's cards, not Stock's.
  stock: {
    adminSteps: [4, 5],
    visibleSteps: [3, 4, 5],
    reports: [],
  },
  // View-only. Sees orders from Billing Request (step 6) through Completed (14),
  // plus cancelled ones. Can't change anything. order-main.jsx also forces isReadOnly for this
  // role so every edit / bulk action / report button is hidden.
  billingRequestViewer: {
    adminSteps: [],
    visibleSteps: [6, 7, 8, 9, 10, 11, 12, 13, 14],
    reports: [],
    // Narrow exception to view-only: Chailease orders at Collection Verified
    // (step 9) can be pushed straight to Claim Submitted (step 12).
    chaileaseClaimSubmit: true,
  },
  // Full super-admin — everything, same as the main dashboard's order admin,
  // just scoped to this Order-page-only entry point.
  superAdmin: {
    adminSteps: "all",
    visibleSteps: "all",
    reports: "all",
  },
};

// Which roles each Supabase-authenticated email holds. A user with no entry
// here isn't allowed onto this page at all (see order-main.jsx's AuthGate).
export const ORDER_USER_ROLES = {
  "emaxbilling@gmail.com": ["billing"],
  "emaxknockoff@gmail.com": ["knockoff"],
  "emaxpurchase@gmail.com": ["purchase"],
  "emaxstock@gmail.com": ["stock"],
  "emaxjcl@gmail.com": ["billingRequestViewer"],
  "boontheng2004@gmail.com": ["superAdmin", "billing", "knockoff", "purchase", "stock"],
  "sophiawsc9395@gmail.com": ["billing", "knockoff", "purchase", "stock", "superAdmin"],
};

/**
 * Merge every role a user holds into one permissions object, matching the
 * `orderPermissions` shape OrderTab.jsx expects. Returns null if the email
 * holds no roles at all.
 */
export function mergeOrderPermissions(email) {
  const normalizedEmail = (email || "").toLowerCase();
  const roleKey = Object.keys(ORDER_USER_ROLES).find(k => k.toLowerCase() === normalizedEmail);
  const roles = roleKey ? ORDER_USER_ROLES[roleKey] : [];
  if (!roles.length) return null;

  let adminAll = false, visibleAll = false, reportsAll = false;
  const adminSteps = new Set(), visibleSteps = new Set(), reports = new Set();

  roles.forEach(roleName => {
    const def = ORDER_ROLE_DEFS[roleName];
    if (!def) return;
    if (def.adminSteps === "all") adminAll = true; else def.adminSteps.forEach(s => adminSteps.add(s));
    if (def.visibleSteps === "all") visibleAll = true; else def.visibleSteps.forEach(s => visibleSteps.add(s));
    if (def.reports === "all") reportsAll = true; else def.reports.forEach(r => reports.add(r));
  });

  return {
    adminSteps: adminAll ? "all" : [...adminSteps],
    visibleSteps: visibleAll ? "all" : [...visibleSteps],
    reports: reportsAll ? "all" : [...reports],
    chaileaseClaimSubmit: roles.some(r => ORDER_ROLE_DEFS[r]?.chaileaseClaimSubmit),
  };
}

/**
 * Daily Sales Report access — submit is Billing-role territory (step 7 =
 * Billed, same step that gates the Billing role elsewhere), verify is
 * Knock-off Admin territory (same role that already owns the knock-off
 * reports). A true super admin (isAdmin with no orderPermissions object at
 * all — the main dashboard) gets both regardless. isReadOnly (view-only Boss
 * Viewer sessions without elevated access) blocks both no matter what.
 */
export function getDailySalesAccess(isAdmin, orderPermissions, isReadOnly = false) {
  const isSuperAdminOrder = isAdmin && (!orderPermissions || orderPermissions.adminSteps === "all");
  if (isReadOnly) return { isSuperAdminOrder: false, canSubmit: false, canVerify: false };
  const canAdminStep7 = !orderPermissions || orderPermissions.adminSteps === "all" || orderPermissions.adminSteps.includes(7);
  // "knockoff" alone isn't a safe proxy for "holds the Knock-off role" —
  // Billing also legitimately has that report type (for the Claim Released
  // Knock-off Report), which was incorrectly granting Billing verify access
  // in Daily Sales Report too. "firstInstallmentKnockoff" is unique to the
  // actual Knock-off role definition, so it's used as the real signal here.
  const canSeeKnockoffReport = !orderPermissions || orderPermissions.reports === "all" || orderPermissions.reports.includes("firstInstallmentKnockoff");
  return {
    isSuperAdminOrder,
    canSubmit: isSuperAdminOrder || (isAdmin && canAdminStep7),
    canVerify: isSuperAdminOrder || (isAdmin && canSeeKnockoffReport),
  };
}

/**
 * Resolve the display label for a specific email's edit-log attribution.
 * Named individuals (Sophia, the Manager) get their actual title directly —
 * checking PERSON_TITLES first means Sophia always shows as "Super Admin"
 * and boontheng2004 always shows as "Manager", regardless of which other
 * order-roles they also hold underneath. Shared/dedicated role accounts
 * (emaxbilling@gmail.com etc.) fall through to the role-priority inference,
 * which picks whichever held role is most relevant to the action —
 * priorityRoles lists which to prefer first, e.g. ["billing","knockoff"].
 * Returns null if the email isn't recognized at all (caller should fall
 * back to its own capability-based heuristic in that case).
 */
const PERSON_TITLES = {
  "sophiawsc9395@gmail.com": "Super Admin",
  "boontheng2004@gmail.com": "Manager",
  "wingfeii@gmail.com": "Boss",
};
const ROLE_DISPLAY_LABELS = { billing: "Billing", knockoff: "Knock-off", purchase: "Purchase", stock: "Stock", superAdmin: "Super Admin" };
export function resolveEditorRole(email, priorityRoles = ["billing", "knockoff", "purchase", "stock", "superAdmin"]) {
  const normalizedEmail = (email || "").toLowerCase();
  const personKey = Object.keys(PERSON_TITLES).find(k => k.toLowerCase() === normalizedEmail);
  if (personKey) return PERSON_TITLES[personKey];
  const roleKey = Object.keys(ORDER_USER_ROLES).find(k => k.toLowerCase() === normalizedEmail);
  const roles = roleKey ? ORDER_USER_ROLES[roleKey] : [];
  if (!roles.length) return null;
  const best = priorityRoles.find(r => roles.includes(r)) || roles[0];
  return ROLE_DISPLAY_LABELS[best] || best;
}

