let activeSubCatPill = "ALL";
let floorViewRenderMode = "AUTO";
let vipReservationsList = [];
let ringSyncDebounceTimer = null;

const SUBCATS_BY_MAIN = {
  BAR: ["ALL", "DRAFT BEER", "BOTTLE BEER", "CHAMPAGNE", "COCKTAILS", "SPIRITS", "WINE"],
  KITCHEN: ["ALL", "APPETIZER", "ENTREES", "HANDHELDS", "SIDES", "DESSERT"],
  NA_BEV: ["ALL", "NA_BEV"]
};

function handleVenueLogoError() {
  const img = document.getElementById("lockscreen-venue-logo-img");
  if (img) {
    img.classList.add("hidden");
    img.removeAttribute("src");
  }
}

function applyScreenSaverImage(src) {
  const cleanSrc = src ? String(src).trim() : "";
  const targets = [
    document.getElementById("lockscreen-venue-logo-img"),
    document.getElementById("screensaver-logo-img"),
    document.getElementById("carbon-screensaver-image"),
    document.getElementById("screensaver-bg-img")
  ].filter(Boolean);

  targets.forEach((imgEl) => {
    if (cleanSrc) {
      imgEl.src = cleanSrc;
      imgEl.classList.remove("hidden");
    } else {
      imgEl.removeAttribute("src");
      imgEl.classList.add("hidden");
    }
  });
}

function hydrateVenueScreenSaver() {
  let saved = "";
  try {
    saved = localStorage.getItem("carbon_screensaver_" + VENUE_CODE) || "";
  } catch (_) {}
  const dbUrl =
    typeof venueRecord !== "undefined" && venueRecord && venueRecord.screensaver_url
      ? venueRecord.screensaver_url
      : "";
  applyScreenSaverImage(saved || dbUrl);
}

function applyDynamicVenueLogo() {
  hydrateVenueScreenSaver();
}

function getUnifiedSubgroupListForCat(catVal) {
  const cu = String(catVal || "").toUpperCase();
  let presets = ["GENERAL"];
  if (cu === "FOOD" || cu === "KITCHEN") {
    presets = ["APPETIZER", "ENTREES", "HANDHELDS", "SIDES", "DESSERT"];
  } else if (cu === "NA_BEV") {
    presets = ["NA_BEV", "MOCKTAILS", "SODAS / JUICE", "ENERGY / WATER"];
  } else if (cu === "VIP SERVICE") {
    presets = ["VIP BOTTLES", "CHAMPAGNE", "PACKAGES"];
  } else {
    presets = ["SPIRITS", "COCKTAILS", "DRAFT BEER", "BOTTLE BEER", "WINE", "CHAMPAGNE"];
  }
  const customDb = (typeof menuSubgroupsList !== "undefined" ? menuSubgroupsList : [])
    .map((s) => String(s.name || "").trim().toUpperCase())
    .filter(Boolean);
  const fromItems = (menuItems || [])
    .map((m) => String(m.subcategory || m.subgroup_name || "").trim().toUpperCase())
    .filter(Boolean);
  return Array.from(new Set(presets.concat(customDb, fromItems)));
}

function syncSubCatOptionsForForm(catSelectId, subSelectId, preferredVal) {
  const catEl = document.getElementById(catSelectId);
  const subEl = document.getElementById(subSelectId);
  if (!catEl || !subEl) return;
  const list = getUnifiedSubgroupListForCat(catEl.value);
  const cur = String(preferredVal !== undefined ? preferredVal : subEl.value || "")
    .trim()
    .toUpperCase();
  subEl.innerHTML = list
    .map((sg) => '<option value="' + escHtml(sg) + '">' + escHtml(sg) + "</option>")
    .join("");
  if (cur && list.includes(cur)) subEl.value = cur;
  else if (String(catEl.value || "").toUpperCase() === "NA_BEV") subEl.value = "NA_BEV";
}

function syncSubCatFromMainCat(catSelectId, subSelectId) {
  syncSubCatOptionsForForm(catSelectId, subSelectId);
}

async function promptNewMenuSubgroup(catSelectId, subSelectId) {
  if (!isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Manager / Owner / Installer required.", "error");
  }
  const raw = prompt("Enter new Menu Sub-Group name (e.g. APPS, DESSERTS, HOOKAH, MOCKTAILS):");
  if (!raw || !raw.trim()) return;
  const clean = raw.trim().toUpperCase();
  const catEl = document.getElementById(catSelectId);
  const parentDept =
    catEl && (catEl.value === "FOOD" || catEl.value === "KITCHEN")
      ? "KITCHEN"
      : catEl && catEl.value === "NA_BEV"
      ? "NA_BEV"
      : "BAR";
  if (typeof createMenuSubgroup === "function") await createMenuSubgroup(clean, parentDept);
  syncSubCatOptionsForForm("add-item-cat", "add-item-subcat", clean);
  syncSubCatOptionsForForm("modal-edit-cat", "modal-edit-subcat", clean);
  renderSubCategoryPills();
}

function selectMenuSubCategory(sc) {
  activeSubCatPill = sc || "ALL";
  renderSubCategoryPills();
  renderMenuGrid();
}

function renderSubCategoryPills() {
  const bar = document.getElementById("menu-subcategory-bar");
  if (!bar) return;
  if (!["BAR", "KITCHEN", "NA_BEV"].includes(activeMenuCategory)) {
    bar.classList.add("hidden");
    bar.classList.remove("flex");
    activeSubCatPill = "ALL";
    return;
  }
  const baseList = SUBCATS_BY_MAIN[activeMenuCategory]
    ? SUBCATS_BY_MAIN[activeMenuCategory].slice()
    : ["ALL"];

  (typeof menuSubgroupsList !== "undefined" ? menuSubgroupsList : []).forEach((s) => {
    const nm = String(s.name || "").trim().toUpperCase();
    const pCat = String(s.parent_category || "").toUpperCase();
    if (
      nm &&
      !baseList.includes(nm) &&
      (!pCat || pCat === activeMenuCategory || (activeMenuCategory === "KITCHEN" && pCat === "FOOD"))
    ) {
      baseList.push(nm);
    }
  });

  (menuItems || []).forEach((m) => {
    const sub = String(m.subcategory || m.subgroup_name || "").trim().toUpperCase();
    if (!sub || baseList.includes(sub)) return;
    const isNa =
      String(m.category || "").toUpperCase() === "NA_BEV" ||
      sub.indexOf("NA") !== -1 ||
      sub.indexOf("MOCKTAIL") !== -1;
    if (activeMenuCategory === "NA_BEV" && isNa) baseList.push(sub);
    else if (activeMenuCategory === "KITCHEN" && isFoodMenuItem(m)) baseList.push(sub);
    else if (activeMenuCategory === "BAR" && !isFoodMenuItem(m) && !isNa && !isOwnerSkinMenuItem(m)) {
      baseList.push(sub);
    }
  });

  bar.classList.remove("hidden");
  bar.classList.add("flex");
  bar.innerHTML =
    '<span class="text-[10px] font-black uppercase text-slate-400 mr-1">Sub-Group:</span>' +
    baseList
      .map((sc) => {
        const isSel = activeSubCatPill === sc;
        return (
          '<button type="button" onclick="selectMenuSubCategory(\'' +
          sc.replace(/'/g, "\\'") +
          '\')" class="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase transition ' +
          (isSel
            ? "bg-sky-500 text-slate-950"
            : "bg-slate-900 text-slate-300 border border-slate-700 hover:border-sky-400") +
          '">' +
          escHtml(sc) +
          "</button>"
        );
      })
      .join("");
}

function setServiceMode(mode) {
  serviceMode = mode;
  const btnFast = document.getElementById("mode-fastbar");
  const btnTable = document.getElementById("mode-tables");
  if (mode === "TABLE_SERVICE") {
    if (btnTable) btnTable.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500 text-slate-950";
    if (btnFast) btnFast.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700";
    setMenuCategory("FLOOR_MAP");
  } else {
    if (btnFast) btnFast.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950";
    if (btnTable) btnTable.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700";
    if (activeMenuCategory === "FLOOR_MAP") setMenuCategory("ALL");
  }
}

function setMenuCategory(cat) {
  activeMenuCategory = cat;
  activeSubCatPill = "ALL";
  if (typeof activeMenuSubgroup !== "undefined") activeMenuSubgroup = "ALL";
  if (typeof renderMenuSubgroupFilterBar === "function") renderMenuSubgroupFilterBar();

  const styles = {
    ALL: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition",
    BAR: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-sky-300 border border-sky-500/40 hover:border-sky-400 transition",
    KITCHEN: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition",
    NA_BEV: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-teal-300 border border-teal-500/40 hover:border-teal-400 transition",
    VIP: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-purple-300 border border-purple-500/40 hover:border-purple-400 transition",
    OWNER_SKIN: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-200 border border-amber-500/50 hover:border-amber-300 transition",
    FLOOR_MAP: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition"
  };

  Object.keys(styles).forEach((k) => {
    const btn = document.getElementById("cat-btn-" + k);
    if (!btn) return;
    btn.className =
      k === cat
        ? "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition"
        : styles[k];
  });

  const floorPanel = document.getElementById("floor-map-panel");
  const menuGrid = document.getElementById("menu-grid");
  if (cat === "FLOOR_MAP") {
    if (floorPanel) floorPanel.classList.remove("hidden");
    if (menuGrid) menuGrid.classList.add("hidden");
    renderFloorMap();
  } else {
    if (floorPanel) floorPanel.classList.add("hidden");
    if (menuGrid) menuGrid.classList.remove("hidden");
    renderSubCategoryPills();
    renderMenuGrid();
  }
}
function parseCardSwipeTrack(rawSwipeOrInput) {
  const raw = String(rawSwipeOrInput || "").trim();
  const track1Match = raw.match(/%B?(\d{10,24})\^/);
  const track2Match = raw.match(/;(\d{10,24})=/);
  const digitsOnly = raw.replace(/\D+/g, "");
  const cardNumber = (track1Match && track1Match[1]) || (track2Match && track2Match[1]) || digitsOnly;
  return {
    raw,
    cardNumber,
    last4: cardNumber.length >= 4 ? cardNumber.slice(-4) : cardNumber,
    isSwipe: Boolean(track1Match || track2Match || raw.includes("%") || raw.includes(";"))
  };
}

function handleGiftCardSwipeInput(rawValue) {
  const parsed = parseCardSwipeTrack(rawValue);
  const codeInp = document.getElementById("gift-card-code-input");
  const statusEl = document.getElementById("gift-card-swipe-status");
  if (codeInp && parsed.isSwipe && parsed.cardNumber) {
    codeInp.value = parsed.cardNumber.toUpperCase();
  }
  if (statusEl) {
    statusEl.textContent = parsed.cardNumber
      ? (parsed.isSwipe ? "Swiped Card •••• " : "Card •••• ") + parsed.last4
      : "Ready for swipe or scan";
  }
  return parsed;
}

async function openCloseCreditCardTab(orderId) {
  const targetId = String(orderId || activeOpenTabId || "").trim();
  const matchingTab =
    targetId && Array.isArray(openTabsList)
      ? openTabsList.find((t) => String(t.id) === targetId)
      : null;
  const liveItems = Array.isArray(ticket) ? ticket.filter((i) => !i.voided) : [];

  if (!matchingTab && !liveItems.length) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("No active POS ticket or open tab available to close.", "warn");
    }
    return;
  }

  const totals = typeof getTicketTotals === "function" ? getTicketTotals() : null;
  const currentTip =
    matchingTab && matchingTab.cc_tip !== undefined
      ? Number(matchingTab.cc_tip || 0)
      : Number((document.getElementById("ticket-cc-tip") || {}).value || 0) || 0;

  const modal = document.getElementById("close-cc-tip-modal");
  const orderRefEl = document.getElementById("close-cc-order-id");
  const tipInput = document.getElementById("close-cc-tip-input");

  if (orderRefEl) {
    orderRefEl.textContent = targetId || (matchingTab && matchingTab.id) || "ACTIVE_TICKET";
  }
  if (tipInput) {
    tipInput.value = currentTip.toFixed(2);
    tipInput.focus();
  }
  if (modal) {
    modal.dataset.baseTotal = totals
      ? String(totals.total)
      : String((matchingTab && (matchingTab.total_amount || matchingTab.subtotal)) || 0);
    modal.classList.remove("hidden");
  }
}

async function finalizeCloseCreditCardCheck() {
  const modal = document.getElementById("close-cc-tip-modal");
  const orderRefEl = document.getElementById("close-cc-order-id");
  const tipInput = document.getElementById("close-cc-tip-input");
  const targetId = String((orderRefEl && orderRefEl.textContent) || activeOpenTabId || "").trim();
  const tipAmount = Math.max(0, Number(tipInput ? tipInput.value : 0) || 0);

  const totals = typeof getTicketTotals === "function" ? getTicketTotals() : null;
  const modalBase = modal && modal.dataset.baseTotal ? Number(modal.dataset.baseTotal) : NaN;
  const matchingTab =
    targetId && Array.isArray(openTabsList)
      ? openTabsList.find((t) => String(t.id) === targetId)
      : null;
  const baseTotal = !Number.isNaN(modalBase)
    ? modalBase
    : totals
    ? Number(totals.total || 0)
    : Number((matchingTab && (matchingTab.total_amount || matchingTab.subtotal)) || 0);

  const ccTipFixed = Number(tipAmount.toFixed(2));
  const finalAmount = Number((baseTotal + ccTipFixed).toFixed(2));
  const closedAt = new Date().toISOString();

  if (matchingTab) {
    matchingTab.cc_tip = ccTipFixed;
    matchingTab.tip_amount = ccTipFixed;
    matchingTab.total_amount = finalAmount;
    matchingTab.status = "CLOSED";
    matchingTab.closed_at = closedAt;
  }

  const tipField = document.getElementById("ticket-cc-tip");
  if (tipField) tipField.value = ccTipFixed.toFixed(2);

  if (
    targetId &&
    typeof UUID_REGEX !== "undefined" &&
    UUID_REGEX.test(targetId) &&
    typeof safeUpdateWithColumnFallback === "function"
  ) {
    await safeUpdateWithColumnFallback("orders", "id", targetId, {
      venue_id: typeof VENUE_ID !== "undefined" ? VENUE_ID : null,
      cc_tip: ccTipFixed,
      tip_amount: ccTipFixed,
      total_amount: finalAmount,
      status: "CLOSED",
      closed_at: closedAt
    });
  }

  if (typeof activeOpenTabId !== "undefined" && String(activeOpenTabId || "") === targetId) {
    activeOpenTabId = null;
    if (Array.isArray(ticket)) ticket = [];
  }

  if (modal) {
    delete modal.dataset.baseTotal;
    modal.classList.add("hidden");
  }
  if (typeof renderTicket === "function") renderTicket();
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  if (typeof refreshCarbonReports === "function") await refreshCarbonReports();
  if (typeof showCarbonToast === "function") {
    showCarbonToast("💳 Credit card check closed with $" + ccTipFixed.toFixed(2) + " tip.", "ok");
  }
}

function handleGiftCardSwipeInput(rawValue) {
  const parsed = parseCardSwipeTrack(rawValue);
  const cardNumEl = document.getElementById("gift-card-number-input");
  const badgeEl = document.getElementById("gift-card-swipe-status");
  if (cardNumEl && parsed.cardNumber) cardNumEl.value = parsed.cardNumber;
  if (badgeEl) {
    badgeEl.textContent = parsed.cardNumber
      ? (parsed.isSwipe ? "Swiped Card •••• " : "Card •••• ") + parsed.last4
      : "Ready for swipe or scan";
  }
  return parsed;
}

window.parseCardSwipeTrack = parseCardSwipeTrack;
window.openCloseCreditCardTab = openCloseCreditCardTab;
window.finalizeCloseCreditCardCheck = finalizeCloseCreditCardCheck;
window.handleGiftCardSwipeInput = handleGiftCardSwipeInput;
function isManagerOrHigherRole(user) {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) return true;
  const targetUser = user || (typeof currentUser !== "undefined" ? currentUser : null);
  if (!targetUser) return false;
  const r = String(
    (typeof getNormalizedRole === "function" ? getNormalizedRole(targetUser) : (targetUser.role_tier || targetUser.role || ""))
  )
    .trim()
    .toUpperCase();
  return ["MANAGER", "OWNER", "ADMIN", "INSTALLER"].includes(r);
}

function syncManagerCategoryControlsUi() {
  const bar = document.getElementById("manager-dynamic-category-bar");
  const canManage = isManagerOrHigherRole();
  if (bar) {
    bar.classList.toggle("hidden", !canManage);
    bar.classList.toggle("flex", canManage);
  }
  if (typeof renderDynamicCategoryButtons === "function") {
    renderDynamicCategoryButtons();
  }
}

async function handleManagerAddCategory() {
  if (!isManagerOrHigherRole()) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("🔒 Only Manager, Owner, Admin, or Installer can add categories.", "error");
    }
    return null;
  }
  const nameInp = document.getElementById("mgr-new-cat-name");
  const deptSel = document.getElementById("mgr-new-cat-dept");
  const rptSel = document.getElementById("mgr-new-cat-report-bucket");
  const rawName = nameInp ? nameInp.value : "";
  const deptVal = deptSel ? deptSel.value : "BAR";
  const rptVal = rptSel ? rptSel.value : rawName;

  if (typeof addDynamicCategory !== "function") return null;
  const created = await addDynamicCategory(rawName, deptVal, rptVal);
  if (created && nameInp) nameInp.value = "";
  return created;
}

const _dynCatOrigSetMenuCategory = typeof setMenuCategory === "function" ? setMenuCategory : null;
if (_dynCatOrigSetMenuCategory) {
  setMenuCategory = function(cat) {
    _dynCatOrigSetMenuCategory(cat);
    syncManagerCategoryControlsUi();
  };
}

const _dynCatOrigRenderMenuGrid = typeof renderMenuGrid === "function" ? renderMenuGrid : null;
if (_dynCatOrigRenderMenuGrid) {
  renderMenuGrid = function() {
    syncManagerCategoryControlsUi();
    const catUpper = String(activeMenuCategory || "ALL").toUpperCase();
    const builtInCodes = ["ALL", "BAR", "KITCHEN", "NA_BEV", "VIP", "OWNER_SKIN", "FLOOR_MAP"];

    if (builtInCodes.includes(catUpper)) {
      return _dynCatOrigRenderMenuGrid();
    }

    const grid = document.getElementById("menu-grid");
    if (!grid) return;
    grid.innerHTML = "";

    const activeSubgroupUpper =
      typeof activeMenuSubgroup !== "undefined" && activeMenuSubgroup
        ? String(activeMenuSubgroup).toUpperCase()
        : "ALL";

    const filtered = (menuItems || []).filter((item) => {
      if (typeof isOwnerSkinMenuItem === "function" && isOwnerSkinMenuItem(item)) return false;
      const itemCatCode = String(item.category || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      if (itemCatCode !== catUpper) return false;
      if (activeSubgroupUpper !== "ALL") {
        const itemSub = String(item.subcategory || item.subgroup_name || "GENERAL").toUpperCase();
        if (itemSub !== activeSubgroupUpper) return false;
      }
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML =
        '<div class="col-span-full text-xs text-slate-400 py-8 text-center">No items assigned to category <strong>' +
        escHtml(catUpper) +
        "</strong> yet.</div>";
      return;
    }

    filtered.forEach((item) => {
      const disabled = Boolean(item.is_86d);
      const isFood = typeof isFoodMenuItem === "function" && isFoodMenuItem(item);
      const activePrice = isOwnerSkinActive ? Number(item.wholesale_cogs || 0) : Number(item.price || 0);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.disabled = disabled;
      btn.onclick = () => addItemToTicket(item);
      btn.className = disabled
        ? "p-4 rounded-xl bg-slate-950 border border-rose-900/50 opacity-50 text-left cursor-not-allowed"
        : "p-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition flex flex-col justify-between";
      btn.innerHTML =
        "<div><div class=\"text-[10px] font-bold uppercase text-amber-300\">" +
        escHtml(item.category || catUpper) +
        "</div>" +
        '<div class="text-sm font-black text-white mt-1">' +
        escHtml(item.name) +
        "</div></div>" +
        '<div class="mt-3 flex items-baseline justify-between"><span class="text-base font-black text-emerald-400">' +
        fmt(activePrice) +
        "</span>" +
        '<span class="text-[9px] font-mono text-slate-500">' +
        (isFood ? "→ KITCHEN KDS" : "→ BAR KDS") +
        "</span></div>";
      grid.appendChild(btn);
    });
  };
}

window.isManagerOrHigherRole = isManagerOrHigherRole;
window.syncManagerCategoryControlsUi = syncManagerCategoryControlsUi;
window.handleManagerAddCategory = handleManagerAddCategory;
async function loadVipReservationsLive() {
  vipReservationsList = await fetchScopedOrFallback("vip_reservations", "created_at", false, 100);
}

async function seatFeederVipReservation(resId, seatName) {
  const r = (vipReservationsList || []).find((x) => String(x.id) === String(resId));
  if (!r) return;
  const staffSel = document.getElementById("vip-assign-staff-" + resId);
  const assignedId = staffSel ? staffSel.value : currentUser ? currentUser.id : null;
  const assignedStaff =
    staffList.find((s) => String(s.id) === String(assignedId)) ||
    currentUser || { id: null, full_name: "VIP Host" };
  const depositAmt = Number(r.deposit_amount || r.prepaid_deposit || r.amount_paid || 0);
  const guestName = r.guest_name || r.customer_name || "VIP Guest";
  const partySz = Math.max(1, parseInt(r.party_size || r.guests || "4", 10) || 4);
  const tabTitle = seatName + " • " + guestName;
  const chkNum = typeof ensureAllocatedCheckNumber === "function" ? await ensureAllocatedCheckNumber() : null;

  const ins = await safeInsertWithColumnFallback("orders", {
    venue_id: VENUE_ID,
    check_number: chkNum,
    staff_id: assignedStaff.id,
    staff_name: assignedStaff.full_name,
    station_name: terminalStationId,
    tab_name: tabTitle,
    table_code: seatName,
    service_mode: "TABLE_SERVICE",
    order_mode: "DINE_IN",
    order_source: "CARBON_FEEDER_VIP",
    feeder_booking_id: String(r.id),
    prepaid_deposit_amount: depositAmt,
    discount_amount: depositAmt,
    auto_grat_pct: 18,
    guest_count_stated: partySz,
    status: "OPEN",
    items: []
  });

  await safeUpdateWithColumnFallback("vip_reservations", "id", r.id, {
    status: "SEATED",
    assigned_staff_id: assignedStaff.id,
    assigned_staff_name: assignedStaff.full_name
  });

  await loadVipReservationsLive();
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  if (ins && ins.data && ins.data.id && typeof recallOpenTab === "function") {
    recallOpenTab(ins.data.id);
    setMenuCategory("ALL");
  }
  showCarbonToast("🍾 Seated " + guestName + " at " + seatName + " (" + fmt(depositAmt) + " Feeder Deposit Credited)!", "ok");
}

function renderFloorMap() {
  const container = document.getElementById("floor-map-grid");
  if (!container) return;
  const feederUnlocked =
    (typeof isCartridgeUnlocked === "function" && isCartridgeUnlocked("FEEDER")) ||
    Boolean(typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive);
  const use2d = floorViewRenderMode === "2D" || (floorViewRenderMode === "AUTO" && feederUnlocked);
  const activeSections =
    Array.isArray(floorSections) && floorSections.length ? floorSections : DEFAULT_FLOOR_SECTIONS;

  const modeHeader =
    '<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3.5 py-2 text-xs">' +
    '<div class="flex items-center gap-2">' +
    '<button type="button" onclick="floorViewRenderMode=\'GRID\';renderFloorMap();" class="px-2.5 py-1 rounded-lg font-bold ' +
    (!use2d
      ? "bg-emerald-500 text-slate-950 font-black"
      : "bg-slate-950 text-slate-300 border border-slate-700") +
    '">🪑 Standard Seat Grid</button>' +
    '<button type="button" onclick="if(!((typeof isCartridgeUnlocked===\'function\'&&isCartridgeUnlocked(\'FEEDER\'))||(typeof isInstallerSessionActive!==\'undefined\'&&isInstallerSessionActive))){if(typeof formatStripeUrlWithRef===\'function\'&&typeof EXTENSION_STRIPE_LINKS!==\'undefined\'){window.open(formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.FEEDER),\'_blank\',\'noopener,noreferrer\');}return;}floorViewRenderMode=\'2D\';loadVipReservationsLive().then(renderFloorMap);" class="px-2.5 py-1 rounded-lg font-bold ' +
    (use2d ? "bg-sky-500 text-slate-950 font-black" : "bg-slate-950 text-sky-300 border border-sky-500/40") +
    '">' +
    (feederUnlocked
      ? "🗺️ 2D Interactive VIP Floor Plan (Feeder Live)"
      : "🔒 2D Interactive VIP Floor Plan (Upgrade)") +
    "</button>" +
    "</div>" +
    (feederUnlocked
      ? '<button type="button" onclick="loadVipReservationsLive().then(renderFloorMap)" class="text-[11px] font-bold text-sky-300 hover:text-white">↻ Sync Feeder Bookings</button>'
      : '<a href="' +
        (typeof formatStripeUrlWithRef === "function" && typeof EXTENSION_STRIPE_LINKS !== "undefined"
          ? formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.FEEDER)
          : "#") +
        '" target="_blank" rel="noopener" class="text-[11px] font-black text-amber-300 hover:underline">⚡ Unlock Feeder Floor-Plan & Deposit Sync →</a>') +
    "</div>";

  if (!use2d) {
    container.innerHTML =
      modeHeader +
      activeSections
        .map((sec) => {
          const seatButtons = (sec.seats || [])
            .map((seatObj) => {
              const seatName = typeof seatObj === "string" ? seatObj : seatObj.name || "Table";
              const matchingTab = openTabsList.find(
                (t) =>
                  (t.tab_name || "").toLowerCase() === seatName.toLowerCase() ||
                  (t.table_code || "").toLowerCase() === seatName.toLowerCase()
              );
              if (matchingTab) {
                const canAccess =
                  isCurrentUserMgmt() ||
                  (currentUser &&
                    (matchingTab.staff_id === currentUser.id ||
                      matchingTab.staff_name === currentUser.full_name));
                const amt = Number(matchingTab.total_amount || matchingTab.subtotal || matchingTab.total_retail || 0);
                const ownerTag =
                  matchingTab.staff_name ||
                  (typeof getStaffNameById === "function" ? getStaffNameById(matchingTab.staff_id) : "Staff");
                return (
                  '<button onclick="handleFloorSeatTap(\'' +
                  seatName.replace(/'/g, "\\'") +
                  '\')" class="p-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400 text-left transition">' +
                  '<div class="flex items-center justify-between text-[10px] font-black text-amber-300 uppercase"><span>● SEATED</span><span>' +
                  (canAccess ? fmt(amt) : "LOCKED") +
                  "</span></div>" +
                  '<div class="text-xs font-black text-white mt-1">' +
                  escHtml(seatName) +
                  "</div>" +
                  '<div class="text-[10px] text-slate-300 mt-0.5 truncate">Server: ' +
                  escHtml(ownerTag) +
                  "</div>" +
                  "</button>"
                );
              }
              return (
                '<button onclick="handleFloorSeatTap(\'' +
                seatName.replace(/'/g, "\\'") +
                '\')" class="p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition">' +
                '<div class="text-[10px] font-bold text-emerald-400 uppercase">● AVAILABLE</div>' +
                '<div class="text-xs font-black text-white mt-1">' +
                escHtml(seatName) +
                "</div>" +
                '<div class="text-[10px] text-slate-500 mt-0.5">Tap to seat</div>' +
                "</button>"
              );
            })
            .join("");
          return (
            '<div class="pt-2"><div class="text-[11px] font-black uppercase tracking-wider text-slate-300 mb-2">' +
            escHtml(sec.zone) +
            '</div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' +
            seatButtons +
            "</div></div>"
          );
        })
        .join("");
    return;
  }

  const staffOpts = staffList
    .filter((s) => s.is_active !== false && typeof isSalesRingAuthorized === "function" && isSalesRingAuthorized(s))
    .map((s) => '<option value="' + s.id + '">' + escHtml(s.full_name) + "</option>")
    .join("");

  const zones2dHtml = activeSections
    .map((sec, zIdx) => {
      const isBarZone = zIdx === 0 || String(sec.zone || "").toUpperCase().indexOf("BAR") !== -1;
      const isVipZone =
        String(sec.zone || "").toUpperCase().indexOf("VIP") !== -1 ||
        String(sec.zone || "").toUpperCase().indexOf("BOOTH") !== -1;
      const zoneShellCls = isVipZone
        ? "rounded-2xl border-2 border-purple-500/50 bg-gradient-to-br from-purple-950/30 via-slate-950 to-slate-950 p-4"
        : isBarZone
        ? "rounded-2xl border-2 border-sky-500/40 bg-slate-950/95 p-4"
        : "rounded-2xl border border-emerald-500/30 bg-slate-950/80 p-4";
      const gridCols = isBarZone
        ? "grid-cols-5 sm:grid-cols-10"
        : isVipZone
        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        : "grid-cols-2 sm:grid-cols-4";

      const nodes = (sec.seats || [])
        .map((seatObj) => {
          const seatName = typeof seatObj === "string" ? seatObj : seatObj.name || "Seat";
          const minSpend = typeof seatObj === "object" && seatObj.min_spend ? Number(seatObj.min_spend) : isVipZone ? 500 : 0;
          const matchingTab = openTabsList.find(
            (t) =>
              (t.tab_name || "").toLowerCase().indexOf(seatName.toLowerCase()) === 0 ||
              (t.table_code || "").toLowerCase() === seatName.toLowerCase()
          );
          const activeRes =
            !matchingTab &&
            (vipReservationsList || []).find((r) => {
              const st = String(r.status || "CONFIRMED").toUpperCase();
              if (["SEATED", "CANCELLED", "COMPLETED"].includes(st)) return false;
              const tbl = String(r.table_name || r.booth_name || r.table_code || "").toLowerCase();
              return tbl === seatName.toLowerCase();
            });

          if (activeRes) {
            const dep = Number(activeRes.deposit_amount || activeRes.prepaid_deposit || activeRes.amount_paid || 0);
            const gName = activeRes.guest_name || activeRes.customer_name || "VIP Booking";
            return (
              '<div class="p-3 rounded-2xl bg-purple-950/50 border-2 border-purple-400 space-y-2 text-left shadow-lg">' +
              '<div class="flex items-center justify-between text-[10px] font-black text-purple-200 uppercase"><span>🟣 RESERVED</span><span>Dep: ' +
              fmt(dep) +
              "</span></div>" +
              '<div class="text-xs font-black text-white">' +
              escHtml(seatName) +
              " • " +
              escHtml(gName) +
              "</div>" +
              '<select id="vip-assign-staff-' +
              activeRes.id +
              '" class="w-full bg-slate-900 border border-purple-500/40 rounded-lg px-2 py-1 text-[10px] text-white font-bold">' +
              (staffOpts || '<option value="">Assign Server/VIP Host</option>') +
              "</select>" +
              '<button type="button" onclick="seatFeederVipReservation(\'' +
              activeRes.id +
              "', '" +
              seatName.replace(/'/g, "\\'") +
              '\')" class="w-full py-1.5 rounded-lg bg-purple-400 hover:bg-purple-300 text-slate-950 text-[10px] font-black uppercase">🍾 Seat & Credit Deposit</button>' +
              "</div>"
            );
          }

          if (matchingTab) {
            const amt = Number(matchingTab.total_amount || matchingTab.subtotal || 0);
            const depCred = Number(matchingTab.prepaid_deposit_amount || 0);
            return (
              '<button type="button" onclick="handleFloorSeatTap(\'' +
              seatName.replace(/'/g, "\\'") +
              '\')" class="' +
              (isBarZone
                ? "p-2 rounded-full aspect-square flex flex-col items-center justify-center text-center"
                : "p-3 rounded-2xl text-left") +
              ' bg-amber-500/25 hover:bg-amber-500/35 border-2 border-amber-400 transition">' +
              '<div class="text-[10px] font-black text-amber-300 uppercase">' +
              (isBarZone ? "●" : "● SEATED • " + fmt(amt)) +
              "</div>" +
              '<div class="text-[11px] font-black text-white mt-0.5 truncate">' +
              escHtml(isBarZone ? seatName.replace(/Bar Stool\s*/i, "S") : seatName) +
              "</div>" +
              (!isBarZone
                ? '<div class="text-[10px] text-slate-300 truncate">' +
                  escHtml(matchingTab.staff_name || "Staff") +
                  (depCred > 0 ? " • Dep -" + fmt(depCred) : "") +
                  "</div>"
                : "") +
              "</button>"
            );
          }

          return (
            '<button type="button" onclick="handleFloorSeatTap(\'' +
            seatName.replace(/'/g, "\\'") +
            '\')" class="' +
            (isBarZone
              ? "p-2 rounded-full aspect-square flex flex-col items-center justify-center text-center"
              : "p-3 rounded-2xl text-left") +
            " bg-slate-900/90 hover:bg-slate-800 border " +
            (isVipZone ? "border-purple-500/40 hover:border-purple-300" : "border-slate-700 hover:border-emerald-400") +
            ' transition">' +
            '<div class="text-[9px] font-black ' +
            (isVipZone ? "text-purple-300" : "text-emerald-400") +
            ' uppercase">' +
            (isBarZone ? "OPEN" : isVipZone ? "🍾 VIP OPEN" : "● OPEN") +
            "</div>" +
            '<div class="text-[11px] font-black text-white mt-0.5">' +
            escHtml(isBarZone ? seatName.replace(/Bar Stool\s*/i, "S") : seatName) +
            "</div>" +
            (!isBarZone && minSpend > 0
              ? '<div class="text-[10px] text-amber-300 font-bold">Min: ' + fmt(minSpend) + "</div>"
              : "") +
            "</button>"
          );
        })
        .join("");

      return (
        '<div class="' +
        zoneShellCls +
        '">' +
        '<div class="flex items-center justify-between mb-2.5"><span class="text-[11px] font-black uppercase tracking-wider text-white">' +
        escHtml(sec.zone) +
        "</span>" +
        '<span class="text-[10px] font-mono text-slate-400">' +
        (isBarZone ? "2D Bar Rail" : isVipZone ? "Feeder VIP Deposit Sync" : "2D Floor Deck") +
        "</span></div>" +
        '<div class="grid ' +
        gridCols +
        ' gap-2.5">' +
        nodes +
        "</div>" +
        "</div>"
      );
    })
    .join("");

  container.innerHTML = modeHeader + '<div class="space-y-3 pt-1">' + zones2dHtml + "</div>";
}

function handleFloorSeatTap(seatName) {
  const existing = openTabsList.find(
    (t) =>
      (t.tab_name || "").toLowerCase() === seatName.toLowerCase() ||
      (t.table_code || "").toLowerCase() === seatName.toLowerCase()
  );
  if (existing) {
    const owns =
      currentUser &&
      (existing.staff_id === currentUser.id || existing.staff_name === currentUser.full_name);
    if (!isCurrentUserMgmt() && !owns) {
      const ownerLbl =
        existing.staff_name ||
        (typeof getStaffNameById === "function" ? getStaffNameById(existing.staff_id) : "Staff");
      showCarbonToast(
        "🔒 '" + seatName + "' belongs to " + ownerLbl + ". Manager override required to transfer.",
        "warn"
      );
      return;
    }
    if (typeof recallOpenTab === "function") recallOpenTab(existing.id);
    setMenuCategory("ALL");
    showCarbonToast("📌 Recalled open check for " + seatName, "ok");
    return;
  }
  activeTableCode = seatName;
  const tInp = document.getElementById("ticket-tab-name");
  const aInp = document.getElementById("active-tab-name");
  const mLbl = document.getElementById("modal-table-name");
  const gcModal = document.getElementById("guest-count-modal");
  if (tInp) tInp.value = seatName;
  if (aInp) aInp.value = seatName;
  if (mLbl) mLbl.textContent = seatName;
  if (seatName.toUpperCase().indexOf("VIP") !== -1) setAutoGratPct(18);
  if (gcModal) gcModal.classList.remove("hidden");
}

function confirmForcedGuestCount(count) {
  setGuestCount(count);
  const gcModal = document.getElementById("guest-count-modal");
  if (gcModal) gcModal.classList.add("hidden");
  setMenuCategory("ALL");
}

function setGuestCount(count) {
  guestCountStated = Math.max(1, count || 1);
  const gcStated = document.getElementById("ticket-gc-stated");
  const gcCustom = document.getElementById("custom-guest-input");
  if (gcStated) gcStated.textContent = guestCountStated;
  if (gcCustom) gcCustom.value = guestCountStated;
  document.querySelectorAll(".gc-pill").forEach((btn) => {
    const val = parseInt(btn.dataset.gc, 10);
    btn.className =
      val === guestCountStated
        ? "gc-pill px-2 py-0.5 rounded text-xs font-bold bg-sky-500 text-slate-950"
        : "gc-pill px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-slate-300";
  });
  if (guestCountStated >= 6 && activeAutoGratPct === 0) setAutoGratPct(18);
}

function setOrderMode(mode) {
  activeOrderMode = mode === "TO_GO" ? "TO_GO" : "DINE_IN";
  const btnDine = document.getElementById("mode-btn-DINE_IN");
  const btnTogo = document.getElementById("mode-btn-TO_GO");
  const pill = document.getElementById("ticket-mode-pill");
  if (activeOrderMode === "TO_GO") {
    if (btnTogo) btnTogo.className = "py-2 rounded-xl text-xs font-black bg-amber-500 text-slate-950 border border-amber-400 transition";
    if (btnDine) btnDine.className = "py-2 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition";
    if (pill) {
      pill.textContent = "CARRYOUT / TO-GO";
      pill.className = "px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[9px] font-black uppercase";
    }
  } else {
    if (btnDine) btnDine.className = "py-2 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 border border-emerald-400 transition";
    if (btnTogo) btnTogo.className = "py-2 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition";
    if (pill) {
      pill.textContent = "DINE-IN";
      pill.className = "px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[9px] font-black uppercase";
    }
  }
}

function setAutoGratPct(pct) {
  activeAutoGratPct = Number(pct || 0);
  [0, 18, 20].forEach((p) => {
    const b = document.getElementById("grat-btn-" + p);
    if (!b) return;
    b.className =
      p === activeAutoGratPct
        ? "px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-500 text-slate-950"
        : "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700";
  });
  if (typeof renderTicket === "function") renderTicket();
}

function toggleOwnerSkin() {
  if (!currentUser || getNormalizedRole(currentUser).toUpperCase() !== "OWNER") return;
  isOwnerSkinActive = !isOwnerSkinActive;
  const banner = document.getElementById("owner-skin-banner");
  const btn = document.getElementById("mode-ownerskin");
  const tabInp = document.getElementById("ticket-tab-name");
  if (isOwnerSkinActive) {
    if (banner) banner.classList.remove("hidden");
    if (btn) btn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20";
    if (tabInp) tabInp.value = "OWNER SKIN: " + currentUser.full_name;
  } else {
    if (banner) banner.classList.add("hidden");
    if (btn) btn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50";
    if (tabInp) tabInp.value = "Bar Walk-In";
  }
  renderMenuGrid();
  if (typeof renderTicket === "function") renderTicket();
}

function resolveModifierGroupForItem(item) {
  const customMods = Array.isArray(item.custom_modifiers) ? item.custom_modifiers : [];
  const groupNames = Array.isArray(item.modifier_group_names)
    ? item.modifier_group_names.filter(Boolean)
    : [];
  if (groupNames.includes("NONE") && !customMods.length) return null;

  const pool = modifierGroups || [];
  const matchedGroups = [];

  pool.forEach((g) => {
    if (g.applies_to_item_id && String(g.applies_to_item_id) === String(item.id)) {
      matchedGroups.push(g);
    }
  });

  groupNames.forEach((gn) => {
    if (gn === "AUTO" || gn === "NONE") return;
    const found = pool.find((g) => String(g.group_name || "").toLowerCase() === String(gn).toLowerCase());
    if (found && !matchedGroups.includes(found)) matchedGroups.push(found);
  });

  if (!matchedGroups.length && !groupNames.includes("NONE")) {
    const nameU = String(item.name || "").toUpperCase();
    const catU = String(item.category || "SPIRITS").toUpperCase();
    const isFood = isFoodMenuItem(item);

    pool.forEach((g) => {
      const gDept = String(g.department || g.applies_to_category || "").toUpperCase();
      if (gDept === "ALL") {
        matchedGroups.push(g);
        return;
      }
      if (catU.indexOf("VIP") !== -1 || nameU.indexOf("BOTTLE") !== -1) {
        if (gDept === "VIP" || String(g.group_name || "").toUpperCase().indexOf("VIP") !== -1) {
          matchedGroups.push(g);
        }
      } else if (isFood && gDept === "FOOD") {
        matchedGroups.push(g);
      } else if (!isFood && catU.indexOf("BEER") === -1 && catU.indexOf("WINE") === -1 && gDept === "BAR") {
        matchedGroups.push(g);
      }
    });
  }

  const seenOpt = {};
  const mergedOpts = [];
  customMods
    .concat.apply(
      customMods,
      matchedGroups.map((mg) => (Array.isArray(mg.options) ? mg.options : []))
    )
    .forEach((opt) => {
      if (!opt || !opt.name) return;
      const key = String(opt.name).toLowerCase() + "::" + Number(opt.price || 0).toFixed(2);
      if (seenOpt[key]) return;
      seenOpt[key] = true;
      mergedOpts.push(opt);
    });

  if (!mergedOpts.length) return null;
  return {
    group_name: matchedGroups.length
      ? matchedGroups.map((g) => g.group_name).join(" + ")
      : item.name + " Add-Ons",
    options: mergedOpts
  };
}

function renderMenuGrid() {
  const grid = document.getElementById("menu-grid");
  if (!grid) return;
  grid.innerHTML = "";

  const activeSubgroupUpper =
    typeof activeMenuSubgroup !== "undefined" && activeMenuSubgroup
      ? String(activeMenuSubgroup).toUpperCase()
      : "ALL";

  const filtered = (menuItems || []).filter((item) => {
    const ownerOnly = isOwnerSkinMenuItem(item);
    if (activeMenuCategory === "OWNER_SKIN") {
      if (!(ownerOnly || isOwnerSkinTabUnlocked || (currentUser && isUserReportsAuthorized(currentUser)))) {
        return false;
      }
    } else if (ownerOnly) {
      return false;
    }

    const catU = String(item.category || "SPIRITS").toUpperCase();
    const subU = String(item.subcategory || item.subgroup_name || "").toUpperCase();
    const isFood = isFoodMenuItem(item);
    const isNa =
      catU.indexOf("NA") !== -1 ||
      subU.indexOf("NA") !== -1 ||
      catU.indexOf("MOCKTAIL") !== -1 ||
      catU.indexOf("BEVERAGE") !== -1;

    if (activeMenuCategory === "KITCHEN" && !isFood) return false;
    if (activeMenuCategory === "VIP" && (isFood || catU.indexOf("VIP") === -1)) return false;
    if (activeMenuCategory === "BAR" && (isFood || catU.indexOf("VIP") !== -1 || isNa)) return false;
    if (activeMenuCategory === "NA_BEV" && !isNa) return false;

    if (activeSubgroupUpper !== "ALL") {
      const itemSub = subU || "GENERAL";
      if (itemSub !== activeSubgroupUpper) return false;
    }

    if (activeSubCatPill !== "ALL") {
      if (activeMenuCategory === "NA_BEV") {
        if (subU !== activeSubCatPill && catU !== activeSubCatPill) return false;
      } else if (subU.indexOf(activeSubCatPill) === -1 && catU.indexOf(activeSubCatPill) === -1) {
        return false;
      }
    }

    return true;
  });

  if (!filtered.length) {
    grid.innerHTML =
      '<div class="col-span-full text-xs text-slate-400 py-8 text-center">No items match this filter yet. Add or bulk-import items in ⚙️ Menu, Inventory & Bulk Vault.</div>';
  } else {
    filtered.forEach((item) => {
      const useAtCost = isOwnerSkinActive || activeMenuCategory === "OWNER_SKIN";
      const activePrice = useAtCost ? Number(item.wholesale_cogs || 0) : Number(item.price || 0);
      const disabled = Boolean(item.is_86d);
      const isFood = isFoodMenuItem(item);
      const catU = String(item.category || "BAR").toUpperCase();
      const badgeTone = isOwnerSkinMenuItem(item)
        ? "text-amber-200"
        : catU.indexOf("VIP") !== -1
        ? "text-purple-300"
        : isFood
        ? "text-amber-300"
        : "text-sky-300";

      const card = document.createElement("button");
      card.type = "button";
      card.disabled = disabled;
      card.onclick = () => addItemToTicket(item);
      card.className = disabled
        ? "p-4 rounded-xl bg-slate-950 border border-rose-900/50 opacity-50 text-left cursor-not-allowed"
        : "p-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition flex flex-col justify-between";

      const priceClass = useAtCost ? "text-amber-300" : "text-emerald-400";
      card.innerHTML =
        "<div>" +
        '<div class="flex justify-between items-start gap-1">' +
        '<span class="text-[10px] font-bold uppercase ' +
        badgeTone +
        '">' +
        escHtml(item.category || (isFood ? "FOOD" : "BAR")) +
        "</span>" +
        (disabled
          ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-black">86D</span>'
          : "") +
        "</div>" +
        '<div class="text-sm font-black text-white mt-1">' +
        escHtml(item.name) +
        "</div>" +
        "</div>" +
        '<div class="mt-3 flex items-baseline justify-between">' +
        '<span class="text-base font-black ' +
        priceClass +
        '">' +
        fmt(activePrice) +
        "</span>" +
        '<span class="text-[9px] font-mono text-slate-500">' +
        (isFood ? "→ KITCHEN KDS" : "→ BAR KDS") +
        "</span>" +
        "</div>";
      grid.appendChild(card);
    });
  }

  if (isCurrentUserMgmt() || Boolean(typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive)) {
    const addTile = document.createElement("button");
    addTile.type = "button";
    addTile.onclick = () => {
      if (typeof switchTab === "function") switchTab("loader");
      const inp = document.getElementById("add-item-name");
      if (inp) {
        inp.scrollIntoView({ behavior: "smooth", block: "center" });
        inp.focus();
      }
    };
    addTile.className =
      "p-4 rounded-xl bg-emerald-950/25 hover:bg-emerald-900/30 border border-dashed border-emerald-500/50 text-left transition flex flex-col justify-between";
    addTile.innerHTML =
      '<div><div class="text-[10px] font-black uppercase text-emerald-400">MANAGER / INSTALLER</div>' +
      '<div class="text-sm font-black text-white mt-1">➕ Add Menu Button</div></div>' +
      '<div class="mt-3 text-[11px] font-bold text-slate-400">Open Quick-Add & Sub-Groups →</div>';
    grid.appendChild(addTile);
  }
}

async function addItemToTicket(item) {
  if (typeof ensureAllocatedCheckNumber === "function") {
    await ensureAllocatedCheckNumber();
  }
  const isFood = isFoodMenuItem(item);
  const deptU = isFood ? "FOOD" : "BAR";
  const catU = String(item.category || (isFood ? "FOOD" : "SPIRITS")).toUpperCase();
  const defaultPourOz = isFood
    ? 0
    : Number(item.pour_oz || 0) > 0
    ? Number(item.pour_oz)
    : catU.indexOf("VIP") !== -1
    ? 25.36
    : catU.indexOf("BEER") === -1
    ? 1.5
    : 0;

  const useAtCost = isOwnerSkinActive || activeMenuCategory === "OWNER_SKIN" || isOwnerSkinMenuItem(item);
  const unitPrice = useAtCost ? Number(item.wholesale_cogs || 0) : Number(item.price || 0);

  ticket.push({
    id: item.id,
    name: item.name,
    department: deptU,
    kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
    category: item.category || (isFood ? "FOOD" : "SPIRITS"),
    base_price: unitPrice,
    base_cogs: Number(item.wholesale_cogs || 0),
    upcharge_total: 0,
    price: unitPrice,
    cogs: Number(item.wholesale_cogs || 0),
    qty: 1,
    pour_oz: defaultPourOz,
    pour_mult: 1,
    extra_ramekins: 0,
    liquor_bottle_id: item.liquor_bottle_id || null,
    liquor_bottle_name: item.liquor_bottle_name || item.liquor_sku || item.name,
    mods: [],
    mod_objects: [],
    sent_to_prep: false,
    voided: false,
    packaging: Array.isArray(item.packaging_recipe) ? item.packaging_recipe : []
  });

  if (typeof updateTicketCheckNumberBadge === "function") updateTicketCheckNumberBadge();
  if (typeof renderTicket === "function") renderTicket();

  if (ringSyncDebounceTimer) clearTimeout(ringSyncDebounceTimer);
  ringSyncDebounceTimer = setTimeout(() => {
    if (typeof syncDigitalFootprintSnapshot === "function") {
      syncDigitalFootprintSnapshot("ITEM_RUNG_LIVE");
    }
  }, 1200);

  const modGroup = resolveModifierGroupForItem(item);
  if (modGroup && Array.isArray(modGroup.options) && modGroup.options.length) {
    openDynamicModModal(ticket.length - 1, item, modGroup);
  }
}

function formatModLabel(opt) {
  const up = Number(opt.price || 0);
  return up > 0 ? opt.name + " (+" + fmt(up) + ")" : opt.name;
}

function openDynamicModModal(ticketIdx, item, modGroup) {
  pendingModIdx = ticketIdx;
  activeModalOptions = modGroup.options || [];
  const grpLbl = document.getElementById("mod-modal-group-label");
  const titleEl = document.getElementById("mod-modal-title");
  const noteInp = document.getElementById("mod-custom-note");
  const upInp = document.getElementById("mod-custom-upcharge");
  const modalEl = document.getElementById("drink-mod-modal");
  if (grpLbl) grpLbl.textContent = modGroup.group_name;
  if (titleEl) titleEl.textContent = item.name;
  if (noteInp) noteInp.value = "";
  if (upInp) upInp.value = "";
  renderDynamicModOptionButtons();
  if (modalEl) modalEl.classList.remove("hidden");
}

function renderDynamicModOptionButtons() {
  const box = document.getElementById("mod-dynamic-options");
  const line = pendingModIdx !== null ? ticket[pendingModIdx] : null;
  if (!box || !line) return;
  const activeLabels = line.mods || [];
  const tagsEl = document.getElementById("mod-active-tags");
  if (tagsEl) {
    tagsEl.textContent = activeLabels.length
      ? "Selected (" + activeLabels.length + "): " + activeLabels.join(", ")
      : "Standard Prep (Tap multiple options below to toggle on/off)";
  }

  box.innerHTML = activeModalOptions
    .map((opt, i) => {
      const up = Number(opt.price || 0);
      const lbl = formatModLabel(opt);
      const isSelected = activeLabels.includes(lbl);
      const isDouble = Number(opt.pour_mult || 1) > 1;
      const tone = isSelected
        ? "bg-emerald-500 text-slate-950 border-emerald-400 font-black"
        : isDouble
        ? "col-span-2 bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/50 text-amber-300"
        : up > 0
        ? "bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-200"
        : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-white";
      return (
        '<button type="button" onclick="applyDynamicModifier(' +
        i +
        ')" class="py-2.5 px-3 rounded-xl border text-left flex items-center justify-between gap-2 transition ' +
        tone +
        '">' +
        "<span>" +
        (isSelected ? "✓ " : "") +
        escHtml(opt.name) +
        "</span>" +
        (up > 0
          ? '<span class="text-[11px] font-black ' +
            (isSelected ? "text-slate-950" : "text-emerald-400") +
            '">+' +
            fmt(up) +
            "</span>"
          : "") +
        "</button>"
      );
    })
    .join("");
}

function recomputeLineFromMods(line) {
  const baseP = Number(line.base_price !== undefined ? line.base_price : line.price || 0);
  const baseC = Number(line.base_cogs !== undefined ? line.base_cogs : line.cogs || 0);
  const objs = Array.isArray(line.mod_objects) ? line.mod_objects : [];
  let upSum = 0;
  let cogsSum = 0;
  let mult = 1;
  let rams = 0;
  objs.forEach((o) => {
    if (!isOwnerSkinActive) upSum += Number(o.price || 0);
    cogsSum += Number(o.cogs || 0);
    if (Number(o.pour_mult || 1) > mult) mult = Number(o.pour_mult);
    rams += Number(o.extra_ramekin || 0);
  });
  line.upcharge_total = Number(upSum.toFixed(2));
  line.price = Number((baseP + upSum).toFixed(2));
  line.cogs = Number((baseC + cogsSum).toFixed(2));
  line.pour_mult = mult;
  line.extra_ramekins = rams;
  line.mods = objs.map(formatModLabel);
}

function applyDynamicModifier(optIdx) {
  if (pendingModIdx === null || !ticket[pendingModIdx]) return;
  const opt = activeModalOptions[optIdx];
  if (!opt) return;
  const line = ticket[pendingModIdx];
  if (!Array.isArray(line.mod_objects)) line.mod_objects = [];
  const lbl = formatModLabel(opt);
  const existingIdx = line.mod_objects.findIndex((o) => formatModLabel(o) === lbl);
  if (existingIdx >= 0) {
    line.mod_objects.splice(existingIdx, 1);
  } else {
    line.mod_objects.push(Object.assign({}, opt));
  }
  recomputeLineFromMods(line);
  renderDynamicModOptionButtons();
  if (typeof renderTicket === "function") renderTicket();
}

function addCustomDrinkMod() {
  const noteEl = document.getElementById("mod-custom-note");
  const upEl = document.getElementById("mod-custom-upcharge");
  const val = noteEl ? noteEl.value.trim() : "";
  const upVal = Math.max(0, parseFloat((upEl && upEl.value) || "0") || 0);
  if (!val || pendingModIdx === null || !ticket[pendingModIdx]) return;
  const line = ticket[pendingModIdx];
  if (!Array.isArray(line.mod_objects)) line.mod_objects = [];
  line.mod_objects.push({ name: val, price: upVal, cogs: 0, pour_mult: 1, extra_ramekin: 0 });
  recomputeLineFromMods(line);
  if (noteEl) noteEl.value = "";
  if (upEl) upEl.value = "";
  renderDynamicModOptionButtons();
  if (typeof renderTicket === "function") renderTicket();
}

function closeDrinkModModal() {
  pendingModIdx = null;
  const modalEl = document.getElementById("drink-mod-modal");
  if (modalEl) modalEl.classList.add("hidden");
}
