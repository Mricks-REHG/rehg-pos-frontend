const SUPABASE_URL = "https://ruvyxmpokjdzkagbltac.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ1dnl4bXBva2pkemthZ2JsdGFjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NzMyNjQsImV4cCI6MjExMDQ0OTI2NH0.boILrcxFURxXBL6zvWgTaMZHFkO8QmfUMq2X1B1XugQ";

const _params = new URLSearchParams(window.location.search);
const _rawV = _params.get("v");
const _safeV = _rawV && !/^\d+(\.\d+)*$/.test(_rawV.trim()) ? _rawV.trim() : null;
const _params = new URLSearchParams(window.location.search);
const _rawV = _params.get("v");
const _safeV = _rawV && !/^\d+(\.\d+)*$/.test(_rawV.trim()) ? _rawV.trim() : null;
const _rawUrlVenue = (_params.get("venue") || _params.get("venue_id") || _safeV || "").trim();
const _rawStoredVenue = (() => {
  try {
    return (localStorage.getItem("carbon_pos_venue_code") || "").trim();
  } catch (_) {
    return "";
  }
})();
const VENUE_CODE = (_rawUrlVenue || _rawStoredVenue || "CARBON_HQ").toUpperCase();
try {
  localStorage.setItem("carbon_pos_venue_code", VENUE_CODE);
} catch (_) {}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let VENUE_ID = UUID_REGEX.test(VENUE_CODE)
  ? VENUE_CODE.toLowerCase()
  : (localStorage.getItem("carbon_pos_venue_uuid_" + VENUE_CODE) || localStorage.getItem("carbon_active_venue_uuid") || null);
if (VENUE_ID && UUID_REGEX.test(VENUE_ID)) {
  VENUE_ID = VENUE_ID.toLowerCase();
  localStorage.setItem("carbon_active_venue_uuid", VENUE_ID);
}

const DEFAULT_TAX_BUCKETS = [
  { id: "STATE_TAX", name: "State Tax", rate_pct: 6.0, applies_to: "ALL_TAXABLE", is_non_taxable: false },
  { id: "COUNTY_TAX", name: "County Tax", rate_pct: 1.0, applies_to: "ALL_TAXABLE", is_non_taxable: false },
  { id: "NON_TAXABLE", name: "Non Taxable", rate_pct: 0.0, applies_to: "NONE", is_non_taxable: true }
];

let venueTaxBuckets = (() => {
  try {
    const saved = localStorage.getItem("carbon_pos_tax_buckets_" + VENUE_CODE);
    return saved ? JSON.parse(saved) : JSON.parse(JSON.stringify(DEFAULT_TAX_BUCKETS));
  } catch (_) {
    return JSON.parse(JSON.stringify(DEFAULT_TAX_BUCKETS));
  }
})();

let customVenueCategories = (() => {
  try {
    const saved = localStorage.getItem("carbon_custom_cats_" + VENUE_CODE);
    return saved ? JSON.parse(saved) : [];
  } catch (_) {
    return [];
  }
})();

let activeOwnerSubSkin = "ALL";
const USD = "\x24";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function fmt(val) {
  return USD + Number(val || 0).toFixed(2);
}

function escHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;")
    .replace(/\x22/g, "&" + "quot;");
}

function getCurrentBillingCycleKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function setVenueTaxRate(ratePct) {
  const cleanRate = Math.max(0, Number(ratePct || 0));
  const nextBuckets = [
    { id: "VENUE_TAX", name: "Venue Tax (" + cleanRate + "%)", rate_pct: cleanRate, applies_to: "ALL_TAXABLE", is_non_taxable: false },
    { id: "NON_TAXABLE", name: "Non Taxable", rate_pct: 0, applies_to: "NONE", is_non_taxable: true }
  ];
  venueTaxBuckets = nextBuckets;
  localStorage.setItem("carbon_pos_tax_buckets_" + VENUE_CODE, JSON.stringify(nextBuckets));
  if (typeof showCarbonToast === "function") {
    showCarbonToast("Venue tax rate updated to " + cleanRate + "%.", "success");
  }
  return nextBuckets;
}
window.setVenueTaxRate = setVenueTaxRate;

function normalizeTaxBucketsFromVenue(vRec) {
  if (vRec && Array.isArray(vRec.tax_buckets) && vRec.tax_buckets.length) {
    return vRec.tax_buckets.map((tb, idx) => ({
      id: tb.id || ("TAX_" + (idx + 1)),
      name: String(tb.name || tb.label || ("Tax Rate " + (idx + 1))).trim(),
      rate_pct: Number(tb.rate_pct !== undefined ? tb.rate_pct : (tb.rate || 0)) || 0,
      is_non_taxable: Boolean(tb.is_non_taxable)
    }));
  }
  if (vRec && vRec.tax_rate_pct !== undefined && vRec.tax_rate_pct !== null && !isNaN(Number(vRec.tax_rate_pct))) {
    const pct = Number(vRec.tax_rate_pct);
    return [
      { id: "VENUE_TAX", name: "Venue Tax (" + pct + "%)", rate_pct: pct, is_non_taxable: false },
      { id: "NON_TAXABLE", name: "Non Taxable", rate_pct: 0, is_non_taxable: true }
    ];
  }
  return JSON.parse(JSON.stringify(DEFAULT_TAX_BUCKETS));
}

function computeDynamicTicketTax(subtotalAmt, linesArr) {
  const sub = Math.max(0, Number(subtotalAmt || 0));
  const buckets = (Array.isArray(venueTaxBuckets) && venueTaxBuckets.length) ? venueTaxBuckets : DEFAULT_TAX_BUCKETS;
  const items = Array.isArray(linesArr) ? linesArr.filter((i) => i && !i.voided) : [];
  const totalLinesAmt = items.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
  const nonTaxableAmtItems = items
    .filter((i) => Boolean(i.is_non_taxable) || String(i.category || "").toUpperCase().indexOf("NON_TAX") !== -1)
    .reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
  const nonTaxableRatio = totalLinesAmt > 0 ? Math.min(1, Math.max(0, nonTaxableAmtItems / totalLinesAmt)) : 0;
  const taxableBase = Math.max(0, Number((sub * (1 - nonTaxableRatio)).toFixed(2)));
  const nonTaxableBase = Math.max(0, Number((sub - taxableBase).toFixed(2)));

  let totalTax = 0;
  const lines = buckets.map((b) => {
    const isNonTax = Boolean(b.is_non_taxable) || Number(b.rate_pct || 0) <= 0;
    const base = isNonTax ? nonTaxableBase : taxableBase;
    const ratePct = isNonTax ? 0 : Number(b.rate_pct || 0);
    const amt = isNonTax ? 0 : Number((base * (ratePct / 100)).toFixed(2));
    totalTax = Number((totalTax + amt).toFixed(2));
    return {
      id: b.id || b.name,
      name: b.name || "Tax Bucket",
      rate_pct: ratePct,
      taxable_amount: Number(base.toFixed(2)),
      tax_amount: amt,
      is_non_taxable: isNonTax
    };
  });

  return { totalTax, taxableAmount: taxableBase, nonTaxableAmount: nonTaxableBase, lines };
}

function getCategoryBucketMapping(catName, itemOrSubgroup) {
  const cUpper = String(catName || "").toUpperCase();
  const subUpper = String((itemOrSubgroup && (itemOrSubgroup.subgroup_name || itemOrSubgroup.sub_skin || itemOrSubgroup.subcategory)) || "").toUpperCase();
  const custom = (customVenueCategories || []).find((c) =>
    String(c.code || c.name || "").toUpperCase() === cUpper || String(c.name || "").toUpperCase() === cUpper
  );
  if (custom) {
    return {
      code: String(custom.code || custom.name).toUpperCase(),
      label: custom.name,
      report_category: String(custom.report_category || custom.name || "Other").trim(),
      revenue_center: String(custom.revenue_center || (isFoodMenuItem({ department: custom.department, category: cUpper }) ? "Dining Room" : "Bar")).trim(),
      sub_groups: Array.isArray(custom.sub_groups) ? custom.sub_groups : []
    };
  }
  if (subUpper.indexOf("BOTTLED BEER") !== -1 || cUpper.indexOf("BEER") !== -1) {
    return { code: cUpper, label: catName, report_category: "Bottled Beer", revenue_center: "Bar", sub_groups: [] };
  }
  if (subUpper.indexOf("HOOKAH") !== -1 || cUpper.indexOf("HOOKAH") !== -1) {
    return { code: cUpper, label: catName, report_category: "Hookah", revenue_center: "Bar", sub_groups: [] };
  }
  if (subUpper.indexOf("LIQUOR") !== -1 || cUpper.indexOf("SPIRIT") !== -1 || cUpper.indexOf("LIQUOR") !== -1 || cUpper.indexOf("COCKTAIL") !== -1 || cUpper.indexOf("VIP") !== -1) {
    return { code: cUpper, label: catName, report_category: "Liquor", revenue_center: "Bar", sub_groups: [] };
  }
  if (isFoodMenuItem(itemOrSubgroup || { category: cUpper })) {
    return { code: cUpper, label: catName, report_category: "Food", revenue_center: "Dining Room", sub_groups: [] };
  }
  return { code: cUpper || "UNCATEGORIZED", label: catName || "No Sales Category Assigned", report_category: catName || "No Sales Category Assigned", revenue_center: "Bar", sub_groups: [] };
}

function normalizeCategoryCode(rawName) {
  return String(rawName || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function getAllActiveCategoryEntries() {
  const builtIn = [
    { code: "ALL", label: "⚡ ALL", builtIn: true },
    { code: "BAR", label: "🍹 BAR", builtIn: true },
    { code: "KITCHEN", label: "🍔 FOOD", builtIn: true },
    { code: "NA_BEV", label: "🥤 NA BEV", builtIn: true },
    { code: "VIP", label: "🍾 VIP", builtIn: true },
    { code: "OWNER_SKIN", label: "👑 OWNER'S SKIN", builtIn: true },
    { code: "FLOOR_MAP", label: "🪑 FLOOR MAP", builtIn: true }
  ];
  const customs = (Array.isArray(customVenueCategories) ? customVenueCategories : [])
    .filter((c) => c && c.name)
    .map((c) => {
      const code = normalizeCategoryCode(c.code || c.name);
      return {
        code,
        label: String(c.name).trim(),
        builtIn: false,
        department: String(c.department || "BAR").toUpperCase(),
        report_category: String(c.report_category || c.name).trim(),
        revenue_center: String(c.revenue_center || "Bar").trim()
      };
    })
    .filter((c) => c.code && !builtIn.some((b) => b.code === c.code));

  return { builtIn, customs };
}

async function triggerAutomaticReportingRefresh() {
  try {
    if (typeof currentActiveView !== "undefined" && currentActiveView === "reports" && typeof refreshCarbonReports === "function") {
      await refreshCarbonReports();
    } else if (typeof currentActiveView !== "undefined" && currentActiveView === "engines" && typeof loadExecutionEngines === "function") {
      await loadExecutionEngines();
    } else if (typeof latestReportSnapshot !== "undefined" && latestReportSnapshot && typeof refreshCarbonReports === "function") {
      await refreshCarbonReports();
    }
  } catch (_) {}
}

async function persistCustomCategoriesAndSync(eventKind, detailObj) {
  try {
    localStorage.setItem("carbon_custom_cats_" + VENUE_CODE, JSON.stringify(customVenueCategories || []));
  } catch (_) {}

  if (UUID_REGEX.test(String(VENUE_ID || "")) && typeof safeUpdateWithColumnFallback === "function") {
    await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
      custom_categories: customVenueCategories,
      updated_at: new Date().toISOString()
    });
  }

  renderDynamicCategoryButtons();
  if (typeof renderMenuGrid === "function") renderMenuGrid();
  if (typeof emitCarbonSuiteSyncEvent === "function") {
    await emitCarbonSuiteSyncEvent(eventKind, Object.assign({
      custom_categories: customVenueCategories
    }, detailObj || {}));
  }
  await triggerAutomaticReportingRefresh();
}

async function addDynamicCategory(rawName, deptOverride, reportBucketOverride) {
  if (typeof isCurrentUserMgmt !== "function" || !isCurrentUserMgmt()) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("🔒 Manager, MOD, Admin, or Owner access required to add categories.", "error");
    }
    return null;
  }

  const cleanLabel = String(rawName || "").trim();
  const code = normalizeCategoryCode(cleanLabel);
  if (!cleanLabel || !code) {
    if (typeof showCarbonToast === "function") showCarbonToast("Enter a valid category name.", "warn");
    return null;
  }

  const reserved = ["ALL", "BAR", "KITCHEN", "FOOD", "NA_BEV", "VIP", "OWNER_SKIN", "FLOOR_MAP"];
  if (reserved.includes(code)) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("'" + cleanLabel + "' uses a reserved system tab.", "warn");
    }
    return null;
  }

  if (!Array.isArray(customVenueCategories)) customVenueCategories = [];
  const existsIdx = customVenueCategories.findIndex(
    (c) => normalizeCategoryCode(c.code || c.name) === code || String(c.name || "").toLowerCase() === cleanLabel.toLowerCase()
  );

  const deptU = String(deptOverride || "BAR").toUpperCase();
  const entry = {
    code,
    name: cleanLabel,
    department: deptU,
    report_category: String(reportBucketOverride || cleanLabel).trim(),
    revenue_center: deptU === "FOOD" || deptU === "KITCHEN" ? "Dining Room" : "Bar",
    sub_groups: []
  };

  if (existsIdx >= 0) {
    customVenueCategories[existsIdx] = Object.assign({}, customVenueCategories[existsIdx], entry);
  } else {
    customVenueCategories.push(entry);
  }

  await persistCustomCategoriesAndSync("DYNAMIC_CATEGORY_ADDED", { category: entry });
  if (typeof showCarbonToast === "function") {
    showCarbonToast("➕ Added category '" + cleanLabel + "' & updated reporting.", "ok");
  }
  return entry;
}

async function deleteDynamicCategory(codeOrName) {
  if (typeof isCurrentUserMgmt !== "function" || !isCurrentUserMgmt()) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("🔒 Manager, MOD, Admin, or Owner access required to delete categories.", "error");
    }
    return false;
  }

  const targetCode = normalizeCategoryCode(codeOrName);
  const targetLower = String(codeOrName || "").trim().toLowerCase();
  if (!targetCode && !targetLower) return false;

  const beforeLen = (customVenueCategories || []).length;
  customVenueCategories = (customVenueCategories || []).filter((c) => {
    const cCode = normalizeCategoryCode(c.code || c.name);
    const cName = String(c.name || "").trim().toLowerCase();
    return cCode !== targetCode && cName !== targetLower;
  });

  if (customVenueCategories.length === beforeLen) return false;

  if (typeof activeMenuCategory !== "undefined" && normalizeCategoryCode(activeMenuCategory) === targetCode) {
    if (typeof setMenuCategory === "function") setMenuCategory("ALL");
  }

  await persistCustomCategoriesAndSync("DYNAMIC_CATEGORY_DELETED", { deleted_category: codeOrName });
  if (typeof showCarbonToast === "function") {
    showCarbonToast("🗑️ Deleted category '" + codeOrName + "' & updated reporting.", "ok");
  }
  return true;
}

function renderDynamicCategoryButtons() {
  const slot = document.getElementById("custom-category-buttons-slot");
  if (!slot) return;
  const canManage = typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt();
  const { customs } = getAllActiveCategoryEntries();

  slot.innerHTML = customs
    .map((c) => {
      const isActive = typeof activeMenuCategory !== "undefined" && String(activeMenuCategory).toUpperCase() === c.code;
      const btnCls = isActive
        ? "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition"
        : "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-200 border border-amber-500/40 hover:border-amber-300 transition";
      const delBtn = canManage
        ? '<button type="button" onclick="event.stopPropagation();deleteDynamicCategory(\'' +
          c.code.replace(/'/g, "\\'") +
          '\')" title="Delete category ' +
          escHtml(c.label) +
          '" class="ml-1.5 px-1.5 py-0.5 rounded bg-rose-950/80 hover:bg-rose-600 text-rose-200 hover:text-white text-[10px] font-black">✕</button>'
        : "";
      return (
        '<div class="inline-flex items-center">' +
        '<button type="button" id="cat-btn-' +
        c.code +
        '" onclick="setMenuCategory(\'' +
        c.code.replace(/'/g, "\\'") +
        '\')" class="' +
        btnCls +
        '">' +
        escHtml(c.label) +
        "</button>" +
        delBtn +
        "</div>"
      );
    })
    .join("");
}

window.addDynamicCategory = addDynamicCategory;
window.deleteDynamicCategory = deleteDynamicCategory;
window.renderDynamicCategoryButtons = renderDynamicCategoryButtons;

function normalizeCarbonSku(rawSku, opts) {
  const o = opts || {};
  const venuePart = String(o.venueCode || VENUE_CODE || "VENUE")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const deptPart = String(o.department || o.category || "GEN")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const baseSource = rawSku && String(rawSku).trim()
    ? String(rawSku).trim()
    : String(o.name || "ITEM").trim();
  const slug = baseSource
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 28);
  if (!slug) return venuePart + "_" + deptPart + "_ITEM";
  if (slug.startsWith(venuePart + "_")) return slug;
  return venuePart + "_" + deptPart + "_" + slug;
}

function getVenueSubgroupsStore() {
  const scopeKey = String(VENUE_ID || VENUE_CODE || "UNSCOPED").toLowerCase();
  const key = "carbon_subgroups_" + scopeKey;
  let parsed = {};
  try {
    parsed = JSON.parse(localStorage.getItem(key) || "{}");
  } catch (_) {
    parsed = {};
  }
  return Object.assign(
    {
      BAR: ["SPIRITS", "COCKTAILS", "DRAFT BEER", "BOTTLE BEER", "WINE", "CHAMPAGNE", "VIP BOTTLES"],
      FOOD: ["APPETIZER", "ENTREES", "SIDES", "DESSERTS"],
      NA_BEV: ["NA_BEV", "MOCKTAILS", "JUICE", "SODA"],
      VIP: ["VIP BOTTLES", "HOOKAH", "SECTIONS"]
    },
    parsed && typeof parsed === "object" ? parsed : {}
  );
}

async function hydrateVenueSubgroupsFromDb() {
  const venueUuid = await resolveVenueUuidSafe();
  if (!UUID_REGEX.test(String(venueUuid || ""))) return getVenueSubgroupsStore();
  const rows = await fetchScopedOrFallback("menu_subgroups", "created_at", true, 500);
  const store = getVenueSubgroupsStore();
  for (const row of rows || []) {
    const parentCat = String((row && (row.parent_category || row.subcategory)) || "BAR").trim().toUpperCase();
    const subName = String((row && (row.subgroup_name || row.subcategory)) || "").trim().toUpperCase();
    if (!parentCat || !subName) continue;
    if (!Array.isArray(store[parentCat])) store[parentCat] = [];
    if (!store[parentCat].some((s) => String(s).toUpperCase() === subName)) {
      store[parentCat].push(subName);
    }
  }
  const scopeKey = String(venueUuid || VENUE_CODE || "UNSCOPED").toLowerCase();
  try {
    localStorage.setItem("carbon_subgroups_" + scopeKey, JSON.stringify(store));
  } catch (_) {}
  return store;
}

async function saveVenueSubgroup(categoryOrDept, subGroupName) {
  const cleanSub = String(subGroupName || "").trim();
  if (!cleanSub) return null;
  const normalizedSub = cleanSub.toUpperCase().replace(/\s+/g, " ");
  const bucketKey = String(categoryOrDept || "BAR").trim().toUpperCase();
  const venueUuid = await resolveVenueUuidSafe();
  const store = getVenueSubgroupsStore();
  if (!Array.isArray(store[bucketKey])) store[bucketKey] = [];
  if (!store[bucketKey].some((s) => String(s).toUpperCase() === normalizedSub)) {
    store[bucketKey].push(normalizedSub);
  }
  const scopeKey = String(venueUuid || VENUE_CODE || "UNSCOPED").toLowerCase();
  try {
    localStorage.setItem("carbon_subgroups_" + scopeKey, JSON.stringify(store));
  } catch (_) {}
  if (UUID_REGEX.test(String(venueUuid || "")) && typeof safeInsertWithColumnFallback === "function") {
    await safeInsertWithColumnFallback("menu_subgroups", {
      venue_id: venueUuid,
      parent_category: bucketKey,
      subcategory: normalizedSub,
      subgroup_name: normalizedSub
    });
  }
  if (typeof emitCarbonSuiteSyncEvent === "function") {
    await emitCarbonSuiteSyncEvent("SUBGROUP_SAVED", {
      parent_category: bucketKey,
      subcategory: normalizedSub,
      subgroup_name: normalizedSub,
      subgroups: store
    });
  }
  return normalizedSub;
}
function normalizeEntitlementMap(rawEnt) {
  const isInst = typeof isInstallerSessionActive !== "undefined" && Boolean(isInstallerSessionActive);
  const src = rawEnt && typeof rawEnt === "object" ? rawEnt : {};
  const bar = isInst || Boolean(src.bar_enabled ?? src.bar_engine_enabled ?? src.bar_engine_active ?? src.bar ?? src.carbon_bar ?? src.diy_bar);
  const kitchen = isInst || Boolean(src.kitchen_enabled ?? src.kitchen_engine_enabled ?? src.kitchen_engine_active ?? src.kitchen ?? src.carbon_kitchen ?? src.diy_kitchen);
  const feeder = isInst || Boolean(src.feeder_enabled ?? src.feeder_engine_enabled ?? src.feeder_engine_active ?? src.feeder ?? src.carbon_feeder ?? src.diy_feeder);
  const loss = isInst || Boolean(src.loss_enabled ?? src.loss_engine_enabled ?? src.loss_engine_active ?? src.loss ?? src.carbon_loss ?? src.diy_loss);
  const portal = isInst || Boolean(src.sovereign_portal_enabled || src.portal_active || src.portal_enabled);
  const push = isInst || Boolean(src.mobile_push_enabled || src.comm_hub_enabled);
  return {
    bar,
    kitchen,
    feeder,
    loss,
    portal,
    push,
    fullBoat: Boolean(bar && kitchen && feeder && loss)
  };
}

function getCarbonAddonEntitlements() {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) {
    return normalizeEntitlementMap({
      bar_enabled: true,
      kitchen_enabled: true,
      feeder_enabled: true,
      loss_enabled: true,
      portal_enabled: true,
      push_enabled: true
    });
  }
  const mergedRaw = Object.assign(
    {},
    (typeof venueRecord !== "undefined" && venueRecord && venueRecord.entitlements) || {},
    (typeof venueEntitlements !== "undefined" && venueEntitlements) || {}
  );
  return normalizeEntitlementMap(mergedRaw);
}

function applyCarbonAddonVisibility() {
  const ent = getCarbonAddonEntitlements();
  document.querySelectorAll("[data-addon-module]").forEach((el) => {
    const mod = String(el.getAttribute("data-addon-module") || "").toLowerCase();
    if (!mod) return;
    const unlocked = mod === "bar" ? ent.bar : mod === "kitchen" ? ent.kitchen : mod === "feeder" ? ent.feeder : mod === "loss" ? ent.loss : false;
    el.classList.toggle("hidden", !unlocked);
    el.setAttribute("aria-hidden", String(!unlocked));
  });
}

window.normalizeCarbonSku = normalizeCarbonSku;
window.getVenueSubgroupsStore = getVenueSubgroupsStore;
window.saveVenueSubgroup = saveVenueSubgroup;
window.normalizeEntitlementMap = normalizeEntitlementMap;
window.getCarbonAddonEntitlements = getCarbonAddonEntitlements;
window.applyCarbonAddonVisibility = applyCarbonAddonVisibility;
// ZERO-400 SAFE SUPABASE TABLE FETCHER & SCHEMA-TOLERANT WRITER
async function resolveVenueUuidSafe() {
  if (UUID_REGEX.test(String(VENUE_ID || ""))) {
    VENUE_ID = String(VENUE_ID).toLowerCase();
    localStorage.setItem("carbon_active_venue_uuid", VENUE_ID);
    return VENUE_ID;
  }
  const cleanCode = String(VENUE_CODE || "").trim();
  const slugLower = cleanCode.toLowerCase();
 for (const col of ["slug", "tenant_slug", "venue_code"]) {
    try {
      const res = await db.from("venues").select("id").ilike(col, slugLower).limit(1);
      const foundId = !res.error && Array.isArray(res.data) && res.data[0] ? String(res.data[0].id || "") : "";
      if (UUID_REGEX.test(foundId)) {
        VENUE_ID = foundId.toLowerCase();
        localStorage.setItem("carbon_pos_venue_uuid_" + VENUE_CODE, VENUE_ID);
        localStorage.setItem("carbon_active_venue_uuid", VENUE_ID);
        return VENUE_ID;
      }
    } catch (_) {}
  }
  return VENUE_ID;
}

async function fetchScopedOrFallback(tableName, orderCol, ascending, limitCnt) {
  try {
    if (!UUID_REGEX.test(String(VENUE_ID || ""))) await resolveVenueUuidSafe();
    const scopeVal = String(VENUE_ID || "");
    const canQueryUuidEq = UUID_REGEX.test(scopeVal);
    if (canQueryUuidEq) {
      let q = db.from(tableName).select("*").eq("venue_id", scopeVal);
      if (orderCol) q = q.order(orderCol, { ascending: Boolean(ascending) });
      if (limitCnt) q = q.limit(limitCnt);
      const res = await q;
      if (!res.error) return res.data || [];
    }

    let q2 = db.from(tableName).select("*");
    if (orderCol) q2 = q2.order(orderCol, { ascending: Boolean(ascending) });
    if (limitCnt) q2 = q2.limit(limitCnt);
    let res2 = await q2;
    if (res2.error && orderCol) {
      let q3 = db.from(tableName).select("*");
      if (limitCnt) q3 = q3.limit(limitCnt);
      res2 = await q3;
    }
    if (!res2.error && Array.isArray(res2.data)) {
      return res2.data.filter((r) => {
        if (!r || !r.venue_id) return true;
        const rv = String(r.venue_id);
        return rv.toLowerCase() === scopeVal.toLowerCase() || rv.toUpperCase() === VENUE_CODE;
      });
    }
    return [];
  } catch (_) {
    return [];
  }
}

async function safeInsertWithColumnFallback(tableName, payloadObj) {
  let attemptPayload = Object.assign({}, payloadObj);
  for (let tries = 0; tries < 8; tries++) {
    const res = await db.from(tableName).insert(attemptPayload).select().maybeSingle();
    if (!res.error) return res;
    const msg = String(res.error.message || "");
    const colMatch = msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "([^"]+)" of relation/i);
    if (colMatch && colMatch[1] && Object.prototype.hasOwnProperty.call(attemptPayload, colMatch[1])) {
      delete attemptPayload[colMatch[1]];
      continue;
    }
    return res;
  }
  return await db.from(tableName).insert(attemptPayload);
}

async function safeUpdateWithColumnFallback(tableName, matchCol, matchVal, payloadObj) {
  if (tableName === "orders" && matchCol === "id") {
    const idStr = String(matchVal || "").trim();
    if (!UUID_REGEX.test(idStr)) {
      return { data: null, error: null, skippedNonUuidId: true };
    }
  }
  let attemptPayload = Object.assign({}, payloadObj);
  for (let tries = 0; tries < 10; tries++) {
    const res = await db.from(tableName).update(attemptPayload).eq(matchCol, matchVal);
    if (!res.error) return res;
    const msg = String(res.error.message || "");
    const colMatch = msg.match(/Could not find the '([^']+)' column/i) || msg.match(/column "([^"]+)" of relation/i);
    if (colMatch && colMatch[1] && Object.prototype.hasOwnProperty.call(attemptPayload, colMatch[1])) {
      delete attemptPayload[colMatch[1]];
      continue;
    }
    if (tableName === "orders") {
      let strippedAny = false;
      ["ztape_sealed", "eod_purged", "purged_at"].forEach((k) => {
        if (Object.prototype.hasOwnProperty.call(attemptPayload, k)) {
          delete attemptPayload[k];
          strippedAny = true;
        }
      });
      if (strippedAny) continue;
    }
    return res;
  }
  return await db.from(tableName).update(attemptPayload).eq(matchCol, matchVal);
}

async function emitCarbonSuiteSyncEvent(eventKind, detailObj) {
  if (!UUID_REGEX.test(String(VENUE_ID || ""))) await resolveVenueUuidSafe();
  const scopeUuid = UUID_REGEX.test(String(VENUE_ID || "")) ? String(VENUE_ID).toLowerCase() : null;
  const payload = Object.assign({
    venue_id: scopeUuid,
    venue_code: VENUE_CODE,
    event_type: eventKind,
    station_id: typeof terminalStationId !== "undefined" ? terminalStationId : "MAIN_BAR_WELL_1",
    targets: ["CARBON_BAR", "CARBON_KITCHEN", "CARBON_LOSS", "CARBON_FEEDER"],
    synced_at: new Date().toISOString()
  }, detailObj || {});

  try {
    if (typeof realtimeSub !== "undefined" && realtimeSub && typeof realtimeSub.send === "function") {
      realtimeSub.send({ type: "broadcast", event: "carbon_suite_sync", payload });
    }
  } catch (_) {}

  try {
    if (scopeUuid) {
      await safeInsertWithColumnFallback("venue_silent_telemetry_events", {
        venue_id: scopeUuid,
        source_app: "CARBON_POS",
        event_type: eventKind,
        ref_id: payload.order_id ? String(payload.order_id) : null,
        payload
      });
    }
  } catch (_) {}

  try {
    await safeInsertWithColumnFallback("carbon_suite_sync_events", payload);
  } catch (_) {}
}

async function dispatchWebhookIfConfigured(payloadObj) {
  const isHttpUrl = (val) => {
    if (typeof val !== "string") return false;
    const s = val.trim();
    if (!/^https?:\/\//i.test(s)) return false;
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch (_) {
      return false;
    }
  };
  const hooks = [];
  if (typeof venueAlertSettings !== "undefined" && venueAlertSettings) {
    [
      venueAlertSettings.sms_webhook_url,
      venueAlertSettings.webhook_url,
      venueAlertSettings.gas_relay_url,
      venueAlertSettings.report_webhook_url
    ].forEach((rawUrl) => {
      const clean = String(rawUrl || "").trim();
      if (isHttpUrl(clean) && !hooks.includes(clean)) hooks.push(clean);
    });
  }
  const results = [];
  for (const url of hooks) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadObj || {})
      });
      results.push({ url, ok: res.ok, status: res.status });
    } catch (err) {
      results.push({ url, ok: false, error: String((err && err.message) || err) });
    }
  }
  return results;
}

const DEFAULT_FLOOR_SECTIONS = [
  {
    zone: "🍸 Main Bar Rail (Stools 1–10)",
    seats: ["Bar Stool 1", "Bar Stool 2", "Bar Stool 3", "Bar Stool 4", "Bar Stool 5", "Bar Stool 6", "Bar Stool 7", "Bar Stool 8", "Bar Stool 9", "Bar Stool 10"]
  },
  {
    zone: "🍽️ Main Floor Dining & Patio Tables",
    seats: ["Table 101", "Table 102", "Table 103", "Table 104", "Table 105", "Table 106", "Table 107", "Table 108", "Patio 1", "Patio 2", "Patio 3", "Patio 4"]
  },
  {
    zone: "🍾 VIP Bottle Service Booths",
    seats: ["VIP Booth 1", "VIP Booth 2", "VIP Booth 3", "VIP Booth 4", "VIP Booth 5", "VIP Booth 6", "Owner's Table", "DJ Stage VIP"]
  }
];

const state = { menuItems: [] };
let staffList = [];
let menuItems = [];
let modifierGroups = [];
let liquorInventory = [];
let foodInventory = [];
let dryGoodsInventory = [];
let houseAccountsList = [];
let giftCardsList = [];
let redBookLogsList = [];
let floorPagesList = [];
let zReportEmailRecipients = [];

let venueEntitlements = {
  portal_active: false,
  bar_engine_active: false,
  kitchen_engine_active: false,
  loss_engine_active: false,
  feeder_engine_active: false,
  sovereign_portal_enabled: false,
  bar_engine_enabled: false,
  kitchen_engine_enabled: false,
  loss_engine_enabled: false,
  feeder_engine_enabled: false,
  ingestion_source: "CARBON_POS_LIVE",
  standalone_price: 497.00,
  monthly_sync_price: 49.99
};
let venueAlertSettings = null;
let venueRecord = null;
let floorSections = DEFAULT_FLOOR_SECTIONS;

let terminalStationId = localStorage.getItem("carbon_pos_station_id") || "MAIN_BAR_WELL_1";
let touchKeyboardEnabled = localStorage.getItem("carbon_touch_kb") !== "OFF";
let shiftNoSaleCount = parseInt(localStorage.getItem("carbon_shift_nosale_" + VENUE_CODE) || "0", 10) || 0;

let currentUser = null;
let reportsUnlockedApprover = null;
let pendingExecGateTarget = "reports";
let isOwnerSkinTabUnlocked = false;
let gatePendingUser = null;
let gatePendingShift = null;
let isScreenFrozenLock = false;
let frozenTicketOwner = null;
let frozenTicketBackup = null;

let currentActiveView = "lockscreen";
let enteredPin = "";
let ticket = [];
let serviceMode = "FAST_BAR";
let activeMenuCategory = "ALL";
let activeOrderMode = "DINE_IN";
let activeOrderSource = "POS_TERMINAL";
let activePaymentMethod = "CARD";
let activeCcEntryMode = "EMV_READER";
let activeAutoGratPct = 0;
let activeDiscountAmt = 0;
let activeDiscountPct = 0;
let activeCompInputMode = "PCT";
let activeTableCode = "";
let guestCountStated = 1;
let isOwnerSkinActive = false;

let pendingOverrideAction = null;
let pendingVoidLineIdx = null;
let pendingReopenOrderId = null;
let pendingModIdx = null;
let activeModalOptions = [];

let openTabsList = [];
let recentClosedChecksList = [];
let stagedDeliveryItems = [];
let activeOpenTabId = null;
let prepTicketsList = [];
let activeShiftRecord = null;
let latestEngineSnapshot = null;

let activeReportPreset = "TODAY";
let activeReportSubTab = "ztape";
let reportWindowStartIso = "";
let reportWindowEndIso = "";
let latestReportSnapshot = null;

let idleSecondsRemaining = 120;
let lastHourlyPulseStamp = "";
let realtimeSub = null;
let realtimeSubVenueKey = "";
let toastTimer = null;

function showCarbonToast(msg, type) {
  const el = document.getElementById("carbon-toast-banner");
  if (!el) return;
  if (toastTimer) clearTimeout(toastTimer);
  const isErr = type === "error";
  const isWarn = type === "warn";
  el.className = "fixed top-4 right-4 z-[999] max-w-md px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold transition-all " +
    (isErr
      ? "bg-rose-950/95 border-rose-500 text-rose-200"
      : isWarn
      ? "bg-amber-950/95 border-amber-500 text-amber-200"
      : "bg-emerald-950/95 border-emerald-500 text-emerald-200");
  el.textContent = msg;
  el.classList.remove("hidden");
  toastTimer = setTimeout(() => { el.classList.add("hidden"); }, isErr ? 6500 : 3800);
}

function flashOriginatingRedAlert(headline) {
  const el = document.getElementById("red-tripwire-banner");
  const txt = document.getElementById("red-tripwire-text");
  if (!el || !txt) return;
  txt.textContent = "🚨 " + headline;
  el.classList.remove("hidden");
  setTimeout(() => { el.classList.add("hidden"); }, 8500);
}

function setTerminalStationId(val) {
  terminalStationId = val || "MAIN_BAR_WELL_1";
  localStorage.setItem("carbon_pos_station_id", terminalStationId);
  showCarbonToast("📍 Terminal bound to " + terminalStationId, "ok");
}

function updateNoSaleBadge() {
  const b = document.getElementById("shift-nosale-badge");
  if (b) b.textContent = String(shiftNoSaleCount);
}

function isOwnerSkinMenuItem(item) {
  if (!item) return false;
  const cat = String(item.category || "").toUpperCase();
  const dept = String(item.department || "").toUpperCase();
  return cat.indexOf("OWNER") !== -1 || dept === "OWNER_SKIN" || Boolean(item.is_owner_skin_only);
}

function isFoodMenuItem(itemOrLine) {
  if (!itemOrLine) return false;
  const dept = String(itemOrLine.department || "").toUpperCase();
  const cat = String(itemOrLine.category || "").toUpperCase();
  const st = String(itemOrLine.kds_station || itemOrLine.station || "").toUpperCase();
  if (dept === "FOOD" || st === "KITCHEN") return true;
  return [
    "FOOD", "KITCHEN", "ENTREE", "APP", "WING", "BURGER",
    "TACO", "SIDE", "DESSERT", "SALAD", "SEAFOOD", "STEAK", "PASTA", "FRIES"
  ].some((kw) => cat.indexOf(kw) !== -1);
}

function normalizeHydratedMenuItems(rawRows) {
  const cleaned = (rawRows || [])
    .filter((m) => m && m.is_active !== false)
    .map((m) => {
      const rawCat = String(m.category || m.department || "SPIRITS").trim().toUpperCase();
      const ownerOnly = rawCat.indexOf("OWNER") !== -1 || String(m.department || "").toUpperCase() === "OWNER_SKIN";
      const foodFlag = !ownerOnly && isFoodMenuItem({ department: m.department, category: rawCat, kds_station: m.kds_station });
      const vipFlag = !ownerOnly && !foodFlag && (/VIP|BOTTLE/.test(rawCat) || String(m.department || "").toUpperCase() === "VIP");
      const normDept = ownerOnly ? "OWNER_SKIN" : (foodFlag ? "FOOD" : (vipFlag ? "VIP" : "BAR"));
      return Object.assign({}, m, {
        venue_id: m.venue_id || VENUE_ID,
        department: normDept,
        category: rawCat || (foodFlag ? "FOOD" : "SPIRITS"),
        kds_station: m.kds_station || (foodFlag ? "KITCHEN" : "SERVICE_BAR"),
        pour_oz: m.pour_oz ?? (foodFlag ? null : 1.5),
        bar_spec: m.bar_spec ?? "",
        cogs_pct: m.cogs_pct ?? null,
        speed_screen_priority: Number(m.speed_screen_priority || 10)
      });
    })
    .sort((a, b) => Number(a.speed_screen_priority || 99) - Number(b.speed_screen_priority || 99));
  state.menuItems = cleaned;
  return cleaned;
}

async function rehydrateMenuAndModifiersLive() {
  const [mRows, modRows] = await Promise.all([
    fetchScopedOrFallback("menu_items", "speed_screen_priority", true, 500),
    fetchScopedOrFallback("modifier_groups", "created_at", true, 200)
  ]);
  menuItems = normalizeHydratedMenuItems(mRows);
  modifierGroups = modRows || [];
  if (typeof update86Ticker === "function") update86Ticker();
  if (typeof updateVaultCounts === "function") updateVaultCounts();
  if (typeof refreshModifierDropdowns === "function") refreshModifierDropdowns();
  if (typeof renderAdminModifierGroupsList === "function") renderAdminModifierGroupsList();
  if (typeof renderMenuGrid === "function") renderMenuGrid();
  if (typeof renderAdminMenuList === "function") renderAdminMenuList();
  if (typeof populateDeliveryItemPicker === "function") populateDeliveryItemPicker();
}

function resetIdleTimer() {
  idleSecondsRemaining = 120;
  const badge = document.getElementById("idle-countdown-badge");
  if (badge) {
    badge.textContent = currentActiveView === "kds" ? "BOH LIVE" : "2:00";
  }
}

["click", "touchstart", "keydown", "mousemove"].forEach((evt) => {
  document.addEventListener(evt, () => {
    if (currentUser) resetIdleTimer();
  }, { passive: true });
});

setInterval(() => {
  if (currentUser && currentActiveView !== "lockscreen") {
    const badge = document.getElementById("idle-countdown-badge");
    if (currentActiveView === "kds") {
      if (badge) badge.textContent = "BOH LIVE";
    } else {
      idleSecondsRemaining = Math.max(0, idleSecondsRemaining - 1);
      if (badge) {
        const m = Math.floor(idleSecondsRemaining / 60);
        const s = idleSecondsRemaining % 60;
        badge.textContent = m + ":" + (s < 10 ? "0" + s : s);
      }
      if (idleSecondsRemaining === 0) {
        if (ticket.length > 0 && typeof freezeScreenLock === "function") {
          freezeScreenLock();
          showCarbonToast("🔒 Terminal auto-locked after 2m inactivity (unsent check preserved).", "warn");
        } else if (typeof fullLogoutTerminal === "function") {
          fullLogoutTerminal(true);
          showCarbonToast("🚪 Terminal auto-logged out after 2m inactivity.", "warn");
        }
      }
    }
  }

  const now = new Date();
  if (now.getMinutes() === 0 && venueAlertSettings && venueAlertSettings.hourly_pulse_enabled) {
    const hourKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate() + "-" + now.getHours();
    if (lastHourlyPulseStamp !== hourKey) {
      lastHourlyPulseStamp = hourKey;
      db.rpc("cmd_hourly_pulse_dispatch", { p_venue_id: VENUE_ID, p_force: false }).then((res) => {
        if (res && res.data && res.data.in_operating_window) {
          dispatchWebhookIfConfigured(res.data);
        }
      });
    }
  }
}, 1000);

async function initCarbonOS() {
  const badge = document.getElementById("db-status-badge");
  const stSel = document.getElementById("terminal-station-select");
  if (stSel) stSel.value = terminalStationId;
  if (typeof updateTouchKbButtonLabel === "function") updateTouchKbButtonLabel();
  updateNoSaleBadge();

  try {
    await resolveVenueUuidSafe();
    await hydrateVenueSubgroupsFromDb();
    const [venueRes, staffRows, menuRows, modRows, liqRows, foodRows, dryRows, entRes, modEntRes, alertRes, pagesRows, haRows, gcRows] = await Promise.all([
      UUID_REGEX.test(String(VENUE_ID || "")) ? db.from("venues").select("*").eq("id", VENUE_ID).maybeSingle() : Promise.resolve({ data: null }),
      fetchScopedOrFallback("staff_users", null, true, 300),
      fetchScopedOrFallback("menu_items", "speed_screen_priority", true, 500),
      fetchScopedOrFallback("modifier_groups", null, true, 200),
      fetchScopedOrFallback("liquor_inventory", null, true, 300),
      fetchScopedOrFallback("food_inventory", null, true, 300),
      fetchScopedOrFallback("dry_goods_inventory", null, true, 300),
      UUID_REGEX.test(String(VENUE_ID || "")) ? db.from("venue_entitlements").select("*").eq("venue_id", VENUE_ID).maybeSingle() : Promise.resolve({ data: null }),
      db.from("venue_module_entitlements").select("*").eq("venue_id", VENUE_ID || VENUE_CODE).maybeSingle(),
      UUID_REGEX.test(String(VENUE_ID || "")) ? db.from("venue_alert_settings").select("*").eq("venue_id", VENUE_ID).maybeSingle() : Promise.resolve({ data: null }),
      fetchScopedOrFallback("floor_pages_log", "created_at", false, 25),
      fetchScopedOrFallback("house_accounts", "client_name", true, 200),
      fetchScopedOrFallback("gift_cards", "created_at", false, 200)
    ]);

    if (venueRes && venueRes.data) {
      venueRecord = venueRes.data;
      venueTaxBuckets = normalizeTaxBucketsFromVenue(venueRes.data);
      if (Array.isArray(venueRes.data.custom_categories)) {
        customVenueCategories = venueRes.data.custom_categories;
      }
      const spBanner = document.getElementById("daily-special-banner");
      const spInput = document.getElementById("new-special-input");
      if (spBanner) spBanner.textContent = venueRes.data.daily_special_text || "Welcome to REHG Carbon";
      if (spInput) spInput.value = venueRes.data.daily_special_text || "";
      if (venueRes.data.name) {
        const subEl = document.getElementById("venue-subtitle");
        if (subEl) subEl.textContent = venueRes.data.name + " • Guardrails: 14% Bar / 22% Food";
      }
      floorSections = (Array.isArray(venueRes.data.floor_layout) && venueRes.data.floor_layout.length)
        ? venueRes.data.floor_layout
        : DEFAULT_FLOOR_SECTIONS;
    } else {
      floorSections = DEFAULT_FLOOR_SECTIONS;
    }

    if (typeof hydrateVenueScreenSaver === "function") hydrateVenueScreenSaver();
    staffList = staffRows || [];
    menuItems = normalizeHydratedMenuItems(menuRows || []);
    modifierGroups = modRows || [];
    liquorInventory = liqRows || [];
    foodInventory = foodRows || [];
    dryGoodsInventory = dryRows || [];
    floorPagesList = pagesRows || [];
    houseAccountsList = typeof normalizeAndAutoResetHouseAccounts === "function"
      ? await normalizeAndAutoResetHouseAccounts(haRows || [])
      : (haRows || []);
    giftCardsList = gcRows || [];

    if (entRes && entRes.data) venueEntitlements = Object.assign(venueEntitlements, entRes.data);
    if (modEntRes && modEntRes.data) venueEntitlements = Object.assign(venueEntitlements, modEntRes.data);
    if (typeof applyCarbonAddonVisibility === "function") applyCarbonAddonVisibility();

    if (alertRes && alertRes.data) {
      venueAlertSettings = alertRes.data;
      if (typeof populateAlertSettingsForm === "function") populateAlertSettingsForm();
      if (typeof syncZReportRecipientsFromSettings === "function") syncZReportRecipientsFromSettings();
    } else if (typeof renderZReportEmailChips === "function") {
      renderZReportEmailChips();
    }

    if (badge) {
      badge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-500/10 border border-emerald-500/40 text-emerald-400";
      badge.textContent = "🟢 LIVE SUPABASE SYNC";
    }

    if (typeof update86Ticker === "function") update86Ticker();
    if (typeof refreshModifierDropdowns === "function") refreshModifierDropdowns();
    if (typeof renderAdminModifierGroupsList === "function") renderAdminModifierGroupsList();
    if (typeof updateVaultCounts === "function") updateVaultCounts();
    if (typeof renderMenuGrid === "function") renderMenuGrid();
    if (typeof renderAdminMenuList === "function") renderAdminMenuList();
    if (typeof renderAdminStaffList === "function") renderAdminStaffList();
    if (typeof renderHouseAccountsUi === "function") renderHouseAccountsUi();
    if (typeof renderGiftCardsVault === "function") renderGiftCardsVault();
    if (typeof populateDeliveryItemPicker === "function") populateDeliveryItemPicker();
    if (typeof loadOpenTabs === "function") await loadOpenTabs();
    if (typeof loadPrepTickets === "function") await loadPrepTickets();
    if (typeof loadMenuSubgroups === "function") await loadMenuSubgroups();
    setupRealtimeSubscriptions();
  } catch (err) {
    if (badge) {
      badge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-rose-500/10 border border-rose-500/40 text-rose-400";
      badge.textContent = "⚠️ DB SYNC ERROR";
    }
    showCarbonToast("Supabase connection warning: " + (err.message || err), "error");
  }
}

function setupRealtimeSubscriptions() {
  const scopeKey = String(VENUE_ID || VENUE_CODE || "DEFAULT").toLowerCase();
  if (realtimeSub && realtimeSubVenueKey === scopeKey) return;
  if (realtimeSub && typeof db.removeChannel === "function") {
    try { db.removeChannel(realtimeSub); } catch (_) {}
    realtimeSub = null;
  }
  realtimeSubVenueKey = scopeKey;
  realtimeSub = db.channel("carbon-pos-qa-live-" + scopeKey)
    .on("postgres_changes", { event: "*", schema: "public", table: "prep_tickets" }, () => {
      if (typeof loadPrepTickets === "function") loadPrepTickets();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, () => {
      rehydrateMenuAndModifiersLive();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "modifier_groups" }, () => {
      rehydrateMenuAndModifiersLive();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
      const row = payload.new;
      if (!row || (row.venue_id && String(row.venue_id).toLowerCase() !== String(VENUE_ID || "").toLowerCase())) return;
      const src = String(row.order_source || row.payment_method || "").toUpperCase();
      if (["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(src) && typeof handleRealtimeDeliveryOrderArrival === "function") {
        handleRealtimeDeliveryOrderArrival(row);
      }
      if (typeof loadOpenTabs === "function") loadOpenTabs();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "delivery_orders" }, (payload) => {
      const dRow = payload.new;
      if (!dRow || (dRow.venue_id && String(dRow.venue_id).toLowerCase() !== String(VENUE_ID || "").toLowerCase())) return;
      if (typeof ingestWebhookDeliveryRecord === "function") ingestWebhookDeliveryRecord(dRow);
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "floor_pages_log" }, (payload) => {
      const row = payload.new;
      if (!row || String(row.venue_id || "").toLowerCase() !== String(VENUE_ID || "").toLowerCase()) return;
      floorPagesList.unshift(row);
      if (typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt()) {
        showCarbonToast("📟 [" + row.station_id + "] " + row.sender_name + ": " + row.reason_code + (row.custom_msg ? " — " + row.custom_msg : ""), "warn");
      }
      if (currentActiveView === "engines" && typeof loadExecutionEngines === "function") loadExecutionEngines();
      if (currentActiveView === "reports" && typeof refreshCarbonReports === "function") refreshCarbonReports();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "venue_silent_telemetry_events" }, (payload) => {
      const row = payload.new;
      if (!row || (row.venue_id && String(row.venue_id).toLowerCase() !== String(VENUE_ID || "").toLowerCase())) return;
      if (row.source_app === "CARBON_POS") return;
      if (["ORDER_CLOSED_RING", "CHECK_CLOSED"].includes(row.event_type) && typeof loadOpenTabs === "function") {
        loadOpenTabs();
      }
    })
    .subscribe();
}

