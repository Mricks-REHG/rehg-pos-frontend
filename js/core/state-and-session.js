const OVERRIDE_TIERS = ["Manager", "MOD", "Admin", "Owner"];
const REPORT_EXECUTIVE_TIERS = ["MANAGER", "ADMIN", "OWNER"];
const SALES_RING_ROLES = ["OWNER", "ADMIN", "MANAGER", "MOD", "BARTENDER", "SERVER", "BOTTLE GIRL", "BOTTLE_GIRL", "CASHIER"];
const OPEN_CHECK_BLOCKED_ROLES = ["SERVER", "BARTENDER", "BOTTLE GIRL", "BOTTLE_GIRL"];
const REPORT_MANAGER_TIERS = ["MANAGER", "ADMIN", "OWNER", "MOD"];
const OWNER_ONLY_TIERS = ["OWNER"];
const INSTALLER_TIERS = ["INSTALLER", "OWNER", "ADMIN"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXTENSION_STRIPE_LINKS = {
  PORTAL: "https://buy.stripe.com/7sY3cneLDe1i6S94aT5Ne0n",
  BAR: "https://buy.stripe.com/fZu14f0UN4qI0tL8r95Ne06",
  KITCHEN: "https://buy.stripe.com/6oU3cn9rj9L2foFfTB5Ne05",
  LOSS: "https://buy.stripe.com/6oU8wH46Z6yQ2BT6j15Ne08",
  FEEDER: "https://buy.stripe.com/3cI6oz0UN1ewekB9vd5Ne07"
};

let isInstallerSessionActive = false;
let activeTrainingSessionId = "";
let pendingStationTargetVal = "";
let activeTouchInputEl = null;
let touchShiftUpper = false;

function isValidUuidValue(val) {
  return UUID_RE.test(String(val || "").trim());
}

function getSessionDbClient() {
  if (typeof db !== "undefined" && db) return db;
  if (typeof state !== "undefined" && state) {
    return state.sbClient || state.sb || null;
  }
  return null;
}

function getSessionVenueId() {
  if (typeof VENUE_ID !== "undefined" && isValidUuidValue(VENUE_ID)) {
    return String(VENUE_ID).trim().toLowerCase();
  }
  if (typeof state !== "undefined" && state) {
    for (const cand of [state.activeVenueUuid, state.resolvedVenueUuid, state.venueId, state.venue_id]) {
      if (isValidUuidValue(cand)) return String(cand).trim().toLowerCase();
    }
  }
  return "";
}

function getNormalizedRole(user) {
  return String((user && (user.role_tier || user.role)) || "Staff").trim();
}

function isOwnerRole(user) {
  return Boolean(user && getNormalizedRole(user).toUpperCase() === "OWNER");
}

function isCurrentUserMgmt() {
  if (isInstallerSessionActive) return true;
  if (typeof currentUser === "undefined" || !currentUser) return false;
  const r = getNormalizedRole(currentUser).toUpperCase();
  return r === "INSTALLER" || r === "MANAGER" || r === "MOD" || r === "ADMIN" || r === "OWNER";
}

function isUserReportsAuthorized(user) {
  if (isInstallerSessionActive) return true;
  if (!user) return false;
  const r = getNormalizedRole(user).toUpperCase();
  return r === "INSTALLER" || REPORT_EXECUTIVE_TIERS.includes(r) || r === "MOD";
}

function isSalesRingAuthorized(user) {
  if (!user) return false;
  const r = getNormalizedRole(user).toUpperCase();
  return SALES_RING_ROLES.some((allowed) => r === allowed || r.indexOf(allowed) !== -1);
}

// Unified POS-Energized Module Gate: Subscription Entitlement + Role/PIN Permission
function getVenueModuleAccess(moduleKey, user) {
  const modU = String(moduleKey || "").trim().toUpperCase();
  if (isInstallerSessionActive && ["BAR", "KITCHEN", "FEEDER", "LOSS"].includes(modU)) {
    return {
      module: modU,
      subscribed: true,
      rolePermitted: true,
      unlocked: true
    };
  }

  const activeUser = user !== undefined ? user : (typeof currentUser !== "undefined" ? currentUser : null);
  const rawEnt = Object.assign(
    {},
    (typeof venueRecord !== "undefined" && venueRecord && venueRecord.entitlements) || {},
    (typeof venueEntitlements !== "undefined" && venueEntitlements) || {},
    (typeof activeVenueEntitlements !== "undefined" && activeVenueEntitlements) || {},
    (typeof state !== "undefined" && state && state.entitlements) || {}
  );

  const entMap = typeof normalizeEntitlementMap === "function"
    ? normalizeEntitlementMap(rawEnt)
    : {
        bar: Boolean(rawEnt.bar_enabled ?? rawEnt.bar_engine_enabled ?? rawEnt.bar_engine_active ?? rawEnt.bar ?? false),
        kitchen: Boolean(rawEnt.kitchen_enabled ?? rawEnt.kitchen_engine_enabled ?? rawEnt.kitchen_engine_active ?? rawEnt.kitchen ?? false),
        feeder: Boolean(rawEnt.feeder_enabled ?? rawEnt.feeder_engine_enabled ?? rawEnt.feeder_engine_active ?? rawEnt.feeder ?? false),
        loss: Boolean(rawEnt.loss_enabled ?? rawEnt.loss_engine_enabled ?? rawEnt.loss_engine_active ?? rawEnt.loss ?? false),
        portal: Boolean(rawEnt.portal_enabled ?? rawEnt.sovereign_portal_enabled ?? rawEnt.portal_active ?? rawEnt.portal ?? false),
        push: Boolean(rawEnt.mobile_push_enabled ?? rawEnt.comm_hub_enabled ?? rawEnt.push ?? false)
      };

  const subscribed = modU === "BAR"
    ? Boolean(entMap.bar)
    : modU === "KITCHEN"
    ? Boolean(entMap.kitchen)
    : modU === "FEEDER"
    ? Boolean(entMap.feeder)
    : modU === "LOSS"
    ? Boolean(entMap.loss)
    : modU === "PORTAL"
    ? Boolean(entMap.portal)
    : false;

  const isPrivileged = Boolean(isInstallerSessionActive || (activeUser && isCurrentUserMgmt()));
  const roleUpper = activeUser ? getNormalizedRole(activeUser).toUpperCase() : "";

  let rolePermitted = isPrivileged;
  if (!rolePermitted && activeUser) {
    if (modU === "KITCHEN") rolePermitted = ["CHEF", "EXEC CHEF", "SOUS CHEF", "LINE COOK", "PREP", "BARTENDER", "SERVER"].some((k) => roleUpper.indexOf(k) !== -1);
    else if (modU === "BAR") rolePermitted = ["BARTENDER", "BARBACK", "SERVER", "BOTTLE GIRL", "BOTTLE_GIRL"].some((k) => roleUpper.indexOf(k) !== -1);
    else if (modU === "FEEDER") rolePermitted = ["HOST", "PROMOTER", "MARKETING", "VIP"].some((k) => roleUpper.indexOf(k) !== -1);
    else if (modU === "LOSS") rolePermitted = ["MOD", "MANAGER", "ADMIN", "OWNER", "INSTALLER"].includes(roleUpper);
    else if (modU === "PORTAL") rolePermitted = true;
  }

  return {
    module: modU,
    subscribed,
    rolePermitted,
    unlocked: Boolean(isInstallerSessionActive || (subscribed && rolePermitted))
  };
}

function isModuleEnabledForVenue(moduleKey, user) {
  return getVenueModuleAccess(moduleKey, user).unlocked;
}

function syncUnifiedModuleAccess() {
  if (typeof applyCarbonAddonVisibility === "function") applyCarbonAddonVisibility();
  document.querySelectorAll("[data-pos-module]").forEach((el) => {
    const mod = el.getAttribute("data-pos-module");
    const access = getVenueModuleAccess(mod);
    el.dataset.subscribed = String(access.subscribed);
    el.dataset.rolePermitted = String(access.rolePermitted);
    el.setAttribute("data-module-unlocked", access.unlocked ? "true" : "false");
    el.classList.toggle("module-gated-locked", !access.unlocked);
  });
  if (typeof renderPosGatedModuleCards === "function") {
    renderPosGatedModuleCards();
  }
}

window.getVenueModuleAccess = getVenueModuleAccess;
window.isModuleEnabledForVenue = isModuleEnabledForVenue;
window.syncUnifiedModuleAccess = syncUnifiedModuleAccess;

function getStaffNameById(staffId) {
  if (!staffId || typeof staffList === "undefined" || !Array.isArray(staffList)) return "Unassigned";
  const found = staffList.find((s) => s && s.id === staffId);
  return found ? found.full_name : "Staff";
}

function canViewKdsTab() {
  const stU = String((typeof terminalStationId !== "undefined" && terminalStationId) || "").toUpperCase();
  if (stU.indexOf("KDS") !== -1) return true;
  if (isInstallerSessionActive) return true;
  if (typeof currentUser !== "undefined" && currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER") return true;
  return false;
}

function syncKdsTabVisibility() {
  const kdsBtn = document.getElementById("tab-kds");
  if (!kdsBtn) return;
  const allowed = canViewKdsTab();
  kdsBtn.classList.toggle("hidden", !allowed);
  kdsBtn.classList.toggle("flex", allowed);
}

function syncSlice1ScopeUi() {
  const activeCode = typeof VENUE_CODE !== "undefined" ? VENUE_CODE : "CARBON_HQ";
  const activeUuid = getSessionVenueId();
  const scopeText = activeCode + " • " + (activeUuid || "--");
  const lockScope = document.getElementById("lockscreen-venue-scope");
  const cutVenue = document.getElementById("slice1-active-venue-id");
  const lockBadge = document.getElementById("lockscreen-installer-badge");
  const hdrBadge = document.getElementById("ui-mode-badge");
  const modeBadge = document.getElementById("slice1-mode-badge");

  if (lockScope) lockScope.textContent = scopeText;
  if (cutVenue) cutVenue.textContent = scopeText;

  const trainingFlag = Boolean(isInstallerSessionActive || (typeof venueRecord !== "undefined" && venueRecord && venueRecord.is_training));
  if (lockBadge) lockBadge.classList.toggle("hidden", !isInstallerSessionActive);

  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  const frozen = typeof isScreenFrozenLock !== "undefined" && isScreenFrozenLock;

  if (!isInstallerSessionActive && !curUser && hdrBadge) {
    hdrBadge.textContent = frozen ? "FROZEN LOCK" : "LOCKED TERMINAL";
    hdrBadge.className = "ml-2 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30";
  } else if (isInstallerSessionActive && hdrBadge) {
    hdrBadge.textContent = "INSTALLER MODE • " + activeCode;
    hdrBadge.className = "ml-2 px-2.5 py-0.5 text-[10px] font-black uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/60";
  }

  if (modeBadge) {
    modeBadge.textContent = trainingFlag ? "INSTALLER / TRAINING MODE" : "LIVE MODE";
    modeBadge.className = trainingFlag
      ? "px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[10px] font-black uppercase"
      : "px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase";
  }

  syncUnifiedModuleAccess();
  if (typeof syncInstallerStudioVisibility === "function") {
    syncInstallerStudioVisibility();
  }
}

async function loadVenueModuleEntitlements() {
  const venueUuid =
    (typeof window.CarbonTrojanEnergizer !== "undefined" &&
      window.CarbonTrojanEnergizer &&
      typeof window.CarbonTrojanEnergizer.getVenueId === "function" &&
      window.CarbonTrojanEnergizer.getVenueId()) ||
    getSessionVenueId();

  const sb = getSessionDbClient();
  if (!sb || !isValidUuidValue(venueUuid)) {
    syncUnifiedModuleAccess();
    return typeof activeVenueEntitlements !== "undefined" ? activeVenueEntitlements : null;
  }

  try {
    const [entRes, modRes] = await Promise.all([
      sb.from("venue_entitlements").select("*").eq("venue_id", venueUuid.toLowerCase()).maybeSingle(),
      sb.from("venue_module_entitlements").select("*").eq("venue_id", venueUuid.toLowerCase()).maybeSingle()
    ]);
    const combined = Object.assign(
      {},
      (entRes && !entRes.error && entRes.data) || {},
      (modRes && !modRes.error && modRes.data) || {}
    );
    if (Object.keys(combined).length) {
      const norm = typeof normalizeEntitlementMap === "function" ? normalizeEntitlementMap(combined) : null;
      const merged = norm
        ? Object.assign({}, combined, {
            bar_enabled: norm.bar,
            kitchen_enabled: norm.kitchen,
            feeder_enabled: norm.feeder,
            loss_enabled: norm.loss,
            portal_enabled: norm.portal,
            push_enabled: norm.push
          })
        : combined;
      if (typeof activeVenueEntitlements !== "undefined") activeVenueEntitlements = merged;
      if (typeof venueEntitlements !== "undefined") venueEntitlements = Object.assign(venueEntitlements, merged);
      if (typeof state !== "undefined" && state) state.entitlements = merged;
    }
  } catch (_err) {}

  syncUnifiedModuleAccess();
  return typeof activeVenueEntitlements !== "undefined" ? activeVenueEntitlements : null;
}

window.loadVenueModuleEntitlements = loadVenueModuleEntitlements;

function pressPin(digit) {
  if (typeof enteredPin === "undefined") return;
  if (enteredPin.length >= 4) return;
  enteredPin += digit;
  updatePinDots();
  if (enteredPin.length === 4) {
    setTimeout(() => { verifyPin(enteredPin); }, 110);
  }
}

function clearPin() {
  if (typeof enteredPin === "undefined") return;
  enteredPin = "";
  const errEl = document.getElementById("pin-error");
  if (errEl) errEl.classList.add("hidden");
  updatePinDots();
}
window.pressPin = pressPin;
window.clearPin = clearPin;

function updatePinDots() {
  const len = typeof enteredPin !== "undefined" ? enteredPin.length : 0;
  for (let i = 1; i <= 4; i++) {
    const dot = document.getElementById("dot-" + i);
    if (!dot) continue;
    if (i <= len) {
      dot.classList.add("bg-emerald-400", "border-emerald-400");
      dot.classList.remove("bg-slate-900", "border-slate-600");
    } else {
      dot.classList.remove("bg-emerald-400", "border-emerald-400");
      dot.classList.add("bg-slate-900", "border-slate-600");
    }
  }
}

async function fetchActiveShiftForUser(user) {
  if (!user) return null;
  const sb = getSessionDbClient();
  if (!sb) return null;

  const venueUuid = getSessionVenueId();
  const normName = String(user.full_name || "").trim().toLowerCase();
  const normPin = String(user.pin_code || "").trim();

  if (isValidUuidValue(venueUuid)) {
    try {
      const { data: openVenueRows, error } = await sb
        .from("timeclock_shifts")
        .select("*")
        .eq("venue_id", venueUuid)
        .is("clock_out", null)
        .order("clock_in", { ascending: false });

      if (!error && Array.isArray(openVenueRows)) {
        let found = null;
        if (user.id) found = openVenueRows.find((r) => r.staff_id && String(r.staff_id) === String(user.id));
        if (!found && normName) found = openVenueRows.find((r) => String(r.staff_name || "").trim().toLowerCase() === normName);
        if (!found && normPin) found = openVenueRows.find((r) => r.pin_code && String(r.pin_code).trim() === normPin);
        if (found) return found;
      }
    } catch (_e) {}
  }

  if (user.id && isValidUuidValue(user.id)) {
    try {
      const { data: byIdAny, error } = await sb
        .from("timeclock_shifts")
        .select("*")
        .eq("staff_id", String(user.id).trim())
        .is("clock_out", null)
        .order("clock_in", { ascending: false })
        .limit(1);
      if (!error && byIdAny && byIdAny.length) return byIdAny[0];
    } catch (_e) {}
  }

  if (normName) {
    try {
      const { data: byNameAny, error } = await sb
        .from("timeclock_shifts")
        .select("*")
        .ilike("staff_name", user.full_name.trim())
        .is("clock_out", null)
        .order("clock_in", { ascending: false })
        .limit(1);
      if (!error && byNameAny && byNameAny.length) return byNameAny[0];
    } catch (_e) {}
  }

  return null;
}

async function checkStaffOpenChecksBlocker(user, actionLabel) {
  if (!user || typeof fetchScopedOrFallback !== "function") return false;
  const roleU = getNormalizedRole(user).toUpperCase();
  const mustBlock = OPEN_CHECK_BLOCKED_ROLES.some((r) => roleU.indexOf(r) !== -1);
  if (!mustBlock) return false;

  const openRows = await fetchScopedOrFallback("orders", "created_at", false, 300);
  const normName = String(user.full_name || "").trim().toLowerCase();
  const myOpen = (openRows || []).filter((o) => {
    if (String(o.status || "").toUpperCase() !== "OPEN") return false;
    if (user.id && o.staff_id && String(o.staff_id) === String(user.id)) return true;
    if (normName && String(o.staff_name || "").trim().toLowerCase() === normName) return true;
    return false;
  });

  if (!myOpen.length) return false;

  const descEl = document.getElementById("open-checks-blocker-desc");
  const listEl = document.getElementById("open-checks-blocker-list");
  if (descEl) {
    descEl.textContent = user.full_name + " (" + getNormalizedRole(user) + ") still has " + myOpen.length +
      " OPEN check(s). Close or transfer every check below before " + (actionLabel || "clocking out") + ":";
  }
  if (listEl) {
    listEl.innerHTML = myOpen.map((o) => {
      const amt = Number(o.total_amount || o.subtotal || o.total_retail || 0);
      const lbl = o.tab_name || o.table_code || ("Check #" + String(o.id || "").slice(0, 6));
      return '<div class="rounded-xl bg-slate-950 border border-rose-500/40 px-3 py-2 flex items-center justify-between">' +
        '<span class="font-black text-white">📌 ' + escHtml(lbl) + '</span>' +
        '<span class="font-black text-amber-300">' + fmt(amt) + '</span>' +
      '</div>';
    }).join("");
  }
  const blockerModal = document.getElementById("open-checks-blocker-modal");
  if (blockerModal) blockerModal.classList.remove("hidden");
  return true;
}

async function verifyPin(pin) {
  const cleanPin = String(pin || "").trim();
  const activeCode = typeof VENUE_CODE !== "undefined" ? VENUE_CODE : "CARBON_HQ";
  const activeUuid = getSessionVenueId();

  if (cleanPin === "1985") {
    enteredPin = "";
    updatePinDots();
    isInstallerSessionActive = true;
    activeTrainingSessionId = "TRN-" + activeCode + "-" + Date.now();
    gatePendingUser = {
      id: null,
      full_name: "Installer (1985)",
      role: "Installer",
      role_tier: "Installer",
      pin_code: "1985",
      hourly_rate: 0
    };
    gatePendingShift = {
      id: "INSTALLER-SHIFT",
      clock_in: new Date().toISOString(),
      status: "ACTIVE",
      cc_tips: 0
    };
    if (isValidUuidValue(activeUuid) && typeof safeUpdateWithColumnFallback === "function") {
      await safeUpdateWithColumnFallback("venues", "id", activeUuid, {
        is_training: true,
        training_session_id: activeTrainingSessionId,
        updated_at: new Date().toISOString()
      });
    }
    if (typeof venueEntitlements !== "undefined") {
      venueEntitlements = Object.assign({}, venueEntitlements, {
        bar_enabled: true,
        kitchen_enabled: true,
        feeder_enabled: true,
        loss_enabled: true,
        bar_engine_enabled: true,
        kitchen_engine_enabled: true,
        feeder_engine_enabled: true,
        loss_engine_enabled: true
      });
    }
    syncSlice1ScopeUi();
    syncUnifiedModuleAccess();
    await confirmEnterSalesRegister(false);
    if (typeof mountInstallerStudioPanel === "function") await mountInstallerStudioPanel();
    syncSlice1ScopeUi();
    syncUnifiedModuleAccess();
    switchTab("engines");
    showCarbonToast("🛠️ INSTALLER MODE (PIN 1985) active for " + activeCode, "warn");
    return;
  }

  isInstallerSessionActive = false;
  activeTrainingSessionId = "";
  syncSlice1ScopeUi();

  const pool = typeof staffList !== "undefined" && Array.isArray(staffList) ? staffList : [];
  let matched = pool.find((s) => s && String(s.pin_code) === cleanPin && s.is_active !== false && s.active !== false);
  if (!matched && cleanPin === "2424") {
    matched = {
      id: null,
      full_name: "Michael Ricks (Master Override)",
      role: "Owner",
      role_tier: "Owner",
      pin_code: "2424",
      hourly_rate: 0
    };
  }

  if (!matched) {
    const errEl = document.getElementById("pin-error");
    if (errEl) errEl.classList.remove("hidden");
    enteredPin = "";
    updatePinDots();
    return;
  }

  enteredPin = "";
  updatePinDots();
  gatePendingUser = matched;
  gatePendingShift = matched.id
    ? await fetchActiveShiftForUser(matched)
    : { id: "OWNER-AUTO", clock_in: new Date().toISOString(), status: "ACTIVE", cc_tips: 0 };

  if (
    typeof isScreenFrozenLock !== "undefined" &&
    isScreenFrozenLock &&
    gatePendingShift &&
    isSalesRingAuthorized(matched) &&
    typeof frozenTicketOwner !== "undefined" &&
    frozenTicketOwner &&
    (frozenTicketOwner.id === matched.id || OVERRIDE_TIERS.some((t) => t.toUpperCase() === getNormalizedRole(matched).toUpperCase()))
  ) {
    await confirmEnterSalesRegister(true);
    return;
  }

  renderGateTwoTierHub();
}

function simulateBiometricLogin() {
  const list = typeof staffList !== "undefined" && Array.isArray(staffList) ? staffList : [];
  const ownerOrMgr = list.find((s) => s && s.biometric_enabled) || list[0];
  if (ownerOrMgr && ownerOrMgr.pin_code) verifyPin(ownerOrMgr.pin_code);
}
window.simulateBiometricLogin = simulateBiometricLogin;

function renderGateTwoTierHub() {
  if (typeof gatePendingUser === "undefined" || !gatePendingUser) return;
  const pinPanel = document.getElementById("gate-pin-panel");
  const tierPanel = document.getElementById("gate-tier-panel");
  if (pinPanel) pinPanel.classList.add("hidden");
  if (tierPanel) tierPanel.classList.remove("hidden");

  const roleLabel = getNormalizedRole(gatePendingUser);
  const nameEl = document.getElementById("gate-user-name");
  const roleEl = document.getElementById("gate-user-role");
  if (nameEl) nameEl.textContent = gatePendingUser.full_name;
  if (roleEl) roleEl.textContent = roleLabel + (gatePendingUser.custom_title ? " • " + gatePendingUser.custom_title : "");

  const clockedIn = Boolean(typeof gatePendingShift !== "undefined" && gatePendingShift);
  const canRing = isSalesRingAuthorized(gatePendingUser);

  const shiftPill = document.getElementById("gate-shift-pill");
  const btnIn = document.getElementById("gate-punch-in-btn");
  const btnOut = document.getElementById("gate-punch-out-btn");
  const cashWrap = document.getElementById("gate-cash-tip-wrap");
  const warnBox = document.getElementById("gate-clockin-warning");
  const enterBtn = document.getElementById("gate-enter-register-btn");
  const nonRingMsg = document.getElementById("gate-timeclock-only-msg");

  if (shiftPill && btnIn && btnOut && cashWrap) {
    if (clockedIn) {
      const started = gatePendingShift.clock_in ? new Date(gatePendingShift.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "LIVE";
      shiftPill.textContent = "● CLOCKED IN (" + started + ")";
      shiftPill.className = "px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40";
      btnIn.disabled = true;
      btnIn.className = "py-3 rounded-xl bg-slate-900 text-slate-600 font-bold text-xs uppercase cursor-not-allowed";
      btnOut.disabled = false;
      btnOut.className = "py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition";
      cashWrap.classList.remove("hidden");
      cashWrap.classList.add("flex");
    } else {
      shiftPill.textContent = "OFF SHIFT";
      shiftPill.className = "px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40";
      btnIn.disabled = false;
      btnIn.className = "py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition";
      btnOut.disabled = true;
      btnOut.className = "py-3 rounded-xl bg-slate-900 text-slate-600 font-bold text-xs uppercase cursor-not-allowed";
      cashWrap.classList.add("hidden");
      cashWrap.classList.remove("flex");
    }
  }

  if (enterBtn && warnBox && nonRingMsg) {
    if (!canRing) {
      enterBtn.classList.add("hidden");
      warnBox.classList.add("hidden");
      nonRingMsg.classList.remove("hidden");
      const nrEl = document.getElementById("gate-nonring-role");
      if (nrEl) nrEl.textContent = roleLabel;
    } else {
      nonRingMsg.classList.add("hidden");
      enterBtn.classList.remove("hidden");
      if (!clockedIn) {
        warnBox.classList.remove("hidden");
        enterBtn.disabled = true;
        enterBtn.className = "w-full py-3.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-600 font-black text-sm uppercase cursor-not-allowed";
      } else {
        warnBox.classList.add("hidden");
        enterBtn.disabled = false;
        enterBtn.className = "w-full py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm uppercase tracking-wide shadow-lg shadow-sky-500/20 transition";
      }
    }
  }
}

async function gateClockIn() {
  if (!gatePendingUser || typeof safeInsertWithColumnFallback !== "function") return;
  const activeUuid = getSessionVenueId();
  const stationVal = typeof terminalStationId !== "undefined" ? terminalStationId : "MAIN_BAR_WELL_1";
  const res = await safeInsertWithColumnFallback("timeclock_shifts", {
    venue_id: isValidUuidValue(activeUuid) ? activeUuid : null,
    staff_id: gatePendingUser.id || null,
    staff_name: gatePendingUser.full_name,
    role_tier: getNormalizedRole(gatePendingUser),
    staff_role: getNormalizedRole(gatePendingUser),
    pin_code: String(gatePendingUser.pin_code || ""),
    station_id: stationVal,
    hourly_rate: Number(gatePendingUser.hourly_rate || 0),
    clock_in: new Date().toISOString(),
    status: "ACTIVE"
  });
  if (res && res.error) return showCarbonToast("Clock-In error: " + res.error.message, "error");
  gatePendingShift = (res && res.data) || await fetchActiveShiftForUser(gatePendingUser) || { id: "OWNER-AUTO", clock_in: new Date().toISOString(), status: "ACTIVE", cc_tips: 0 };
  showCarbonToast("✅ " + gatePendingUser.full_name + " clocked in! Tap 'ENTER POS REGISTER' if opening sales terminal.", "ok");
  renderGateTwoTierHub();
}

async function gateClockOut() {
  if (!gatePendingUser || typeof safeUpdateWithColumnFallback !== "function") return;
  if (await checkStaffOpenChecksBlocker(gatePendingUser, "Clocking Out")) return;
  if (!gatePendingShift || !gatePendingShift.id || gatePendingShift.id === "OWNER-AUTO") {
    gatePendingShift = await fetchActiveShiftForUser(gatePendingUser);
  }
  if (!gatePendingShift || !gatePendingShift.id) {
    return showCarbonToast("No open clock-in shift found for " + gatePendingUser.full_name + ".", "warn");
  }

  const startMs = gatePendingShift.clock_in ? new Date(gatePendingShift.clock_in).getTime() : Date.now();
  const cashDeclared = Math.max(0, parseFloat((document.getElementById("gate-declare-cash") || {}).value || "0"));
  const ccClaimed = Number(gatePendingShift.cc_tips || 0);
  const hrs = Math.max(0, (Date.now() - (isNaN(startMs) ? Date.now() : startMs)) / 3600000);

  const { error } = await safeUpdateWithColumnFallback("timeclock_shifts", "id", gatePendingShift.id, {
    clock_out: new Date().toISOString(),
    hours_worked: Number(hrs.toFixed(2)),
    cash_tips: cashDeclared,
    declared_cash_tips: cashDeclared,
    cc_tips: ccClaimed,
    status: "COMPLETED"
  });

  if (error) return showCarbonToast("Clock-Out error: " + error.message, "error");
  const decCash = document.getElementById("gate-declare-cash");
  if (decCash) decCash.value = "";
  gatePendingShift = null;
  showCarbonToast("🏁 " + gatePendingUser.full_name + " clocked out (" + hrs.toFixed(2) + "h • Cash Tips: " + fmt(cashDeclared) + ").", "ok");
  renderGateTwoTierHub();
}

function cancelGateStep2() {
  gatePendingUser = null;
  gatePendingShift = null;
  clearPin();
  const tierPanel = document.getElementById("gate-tier-panel");
  const pinPanel = document.getElementById("gate-pin-panel");
  if (tierPanel) tierPanel.classList.add("hidden");
  if (pinPanel) pinPanel.classList.remove("hidden");
}

async function confirmEnterSalesRegister(fastResume) {
  if (!gatePendingUser) return;
  if (!isSalesRingAuthorized(gatePendingUser)) {
    return showCarbonToast("Role is restricted to Timeclock Only.", "warn");
  }
  if (!gatePendingShift) {
    const warnBox = document.getElementById("gate-clockin-warning");
    if (warnBox) warnBox.classList.remove("hidden");
    return showCarbonToast("CLOCK-IN REQUIRED BEFORE ENTERING SALES TERMINAL", "error");
  }

  const user = gatePendingUser;
  if (typeof activeShiftRecord !== "undefined") activeShiftRecord = gatePendingShift;

  if (typeof isScreenFrozenLock !== "undefined" && isScreenFrozenLock && typeof frozenTicketBackup !== "undefined" && frozenTicketBackup) {
    const sameOwner = typeof frozenTicketOwner !== "undefined" && frozenTicketOwner && frozenTicketOwner.id === user.id;
    const mgmtOverride = OVERRIDE_TIERS.some((t) => t.toUpperCase() === getNormalizedRole(user).toUpperCase());
    if (sameOwner || mgmtOverride) {
      if (typeof ticket !== "undefined") ticket = frozenTicketBackup;
    } else {
      if (typeof ticket !== "undefined") ticket = [];
      if (typeof activeOpenTabId !== "undefined") activeOpenTabId = null;
      if (typeof activeTableCode !== "undefined") activeTableCode = "";
    }
  }

  if (typeof isScreenFrozenLock !== "undefined") isScreenFrozenLock = false;
  if (typeof frozenTicketOwner !== "undefined") frozenTicketOwner = null;
  if (typeof frozenTicketBackup !== "undefined") frozenTicketBackup = null;
  const lockedBanner = document.getElementById("locked-cart-banner");
  if (lockedBanner) lockedBanner.classList.add("hidden");
  cancelGateStep2();
  await loginStaff(user, fastResume);
}

async function loginStaff(user, fastResume) {
  currentUser = user;
  if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = isUserReportsAuthorized(user) ? user : null;
  if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = isUserReportsAuthorized(user);
  syncOwnerSkinTabButtonLabel();
  if (typeof resetIdleTimer === "function") resetIdleTimer();

  const lockView = document.getElementById("view-lockscreen");
  if (lockView) lockView.classList.add("hidden");
  const nav = document.getElementById("main-nav");
  if (nav) { nav.classList.remove("hidden"); nav.classList.add("flex"); }
  const pill = document.getElementById("active-staff-pill");
  if (pill) { pill.classList.remove("hidden"); pill.classList.add("flex"); }
  ["page-mod-btn", "page-barback-btn", "delivery-stream-btn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
  });

  const tier = getNormalizedRole(user);
  const tierUpper = tier.toUpperCase();
  const nameEl = document.getElementById("staff-name-display");
  const roleEl = document.getElementById("staff-role-display");
  if (nameEl) nameEl.textContent = user.full_name;
  if (roleEl) roleEl.textContent = tier + (user.custom_title ? " • " + user.custom_title : "");

  ["tab-terminal", "tab-kds", "tab-loader", "tab-engines", "mode-ownerskin"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });

  const badge = document.getElementById("ui-mode-badge");
  if (typeof loadTimeclockAndAudits === "function") await loadTimeclockAndAudits();

  ["tab-terminal", "tab-redbook", "tab-reports"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
  });
  syncKdsTabVisibility();
  syncUnifiedModuleAccess();

  if (isCurrentUserMgmt()) {
    ["tab-loader", "tab-engines"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove("hidden");
    });
  }
  if (tierUpper === "OWNER") {
    const ownerBtn = document.getElementById("mode-ownerskin");
    if (ownerBtn) ownerBtn.classList.remove("hidden");
  }

  const stationVal = typeof terminalStationId !== "undefined" ? terminalStationId : "MAIN_BAR_WELL_1";
  if (!fastResume && badge) {
    if (tierUpper === "SERVER" || tierUpper.indexOf("BOTTLE") !== -1) {
      if (typeof setServiceMode === "function") setServiceMode("TABLE_SERVICE");
      badge.textContent = "TABLE SERVICE UI";
    } else {
      if (typeof setServiceMode === "function") setServiceMode("FAST_BAR");
      badge.textContent = tierUpper === "OWNER" ? "OWNER FULL-BOAT ACCESS" : "CARBON SPEED TERMINAL";
    }
  }

  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  if (typeof renderMenuGrid === "function") renderMenuGrid();
  if (typeof renderAdminMenuList === "function") renderAdminMenuList();
  if (typeof renderAdminStaffList === "function") renderAdminStaffList();
  if (typeof renderTicket === "function") renderTicket();
  switchTab(String(stationVal).toUpperCase().indexOf("KDS") !== -1 ? "kds" : "terminal");
}

function freezeScreenLock() {
  if (typeof currentUser === "undefined" || !currentUser) return;
  if (typeof isScreenFrozenLock !== "undefined") isScreenFrozenLock = true;
  if (typeof frozenTicketOwner !== "undefined") frozenTicketOwner = currentUser;
  if (typeof frozenTicketBackup !== "undefined" && typeof ticket !== "undefined") {
    frozenTicketBackup = JSON.parse(JSON.stringify(ticket));
  }

  const ownerLbl = document.getElementById("locked-owner-label");
  const cartBanner = document.getElementById("locked-cart-banner");
  const backupLen = typeof frozenTicketBackup !== "undefined" && Array.isArray(frozenTicketBackup) ? frozenTicketBackup.length : 0;
  if (ownerLbl) ownerLbl.textContent = currentUser.full_name;
  if (cartBanner) cartBanner.classList.toggle("hidden", backupLen === 0);

  currentUser = null;
  if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = null;
  if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = false;
  syncOwnerSkinTabButtonLabel();
  if (typeof currentActiveView !== "undefined") currentActiveView = "lockscreen";
  if (typeof closeTouchKeyboard === "function") closeTouchKeyboard();

  const nav = document.getElementById("main-nav");
  if (nav) { nav.classList.add("hidden"); nav.classList.remove("flex"); }
  const pill = document.getElementById("active-staff-pill");
  if (pill) { pill.classList.add("hidden"); pill.classList.remove("flex"); }
  ["page-mod-btn", "page-barback-btn", "delivery-stream-btn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });

  ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach((v) => {
    const sec = document.getElementById("view-" + v);
    if (sec) sec.classList.add("hidden");
  });
  cancelGateStep2();
  const lockView = document.getElementById("view-lockscreen");
  if (lockView) lockView.classList.remove("hidden");
  syncSlice1ScopeUi();
}

function fullLogoutTerminal(skipConfirm) {
  const curTicket = typeof ticket !== "undefined" && Array.isArray(ticket) ? ticket : [];
  if (!skipConfirm && curTicket.length > 0) {
    const ok = confirm("Unsent items are on the active check. Log out and discard unsent items? (Tap Cancel and use 🔒 Lock to preserve your check.)");
    if (!ok) return;
  }
  isInstallerSessionActive = false;
  activeTrainingSessionId = "";
  if (typeof currentUser !== "undefined") currentUser = null;
  if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = null;
  if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = false;
  syncOwnerSkinTabButtonLabel();
  if (typeof currentActiveView !== "undefined") currentActiveView = "lockscreen";
  if (typeof isScreenFrozenLock !== "undefined") isScreenFrozenLock = false;
  if (typeof frozenTicketOwner !== "undefined") frozenTicketOwner = null;
  if (typeof frozenTicketBackup !== "undefined") frozenTicketBackup = null;
  if (typeof isOwnerSkinActive !== "undefined") isOwnerSkinActive = false;
  if (typeof activeOpenTabId !== "undefined") activeOpenTabId = null;
  if (typeof activeTableCode !== "undefined") activeTableCode = "";
  if (typeof activeOrderSource !== "undefined") activeOrderSource = "POS_TERMINAL";
  if (typeof activeDiscountAmt !== "undefined") activeDiscountAmt = 0;
  if (typeof activeDiscountPct !== "undefined") activeDiscountPct = 0;
  if (typeof ticket !== "undefined") ticket = [];
  if (typeof closeTouchKeyboard === "function") closeTouchKeyboard();
  if (typeof setAutoGratPct === "function") setAutoGratPct(0);
  if (typeof setOrderMode === "function") setOrderMode("DINE_IN");
  if (typeof setPaymentMethod === "function") setPaymentMethod("CARD");
  if (typeof renderTicket === "function") renderTicket();

  const lockedBanner = document.getElementById("locked-cart-banner");
  if (lockedBanner) lockedBanner.classList.add("hidden");
  const nav = document.getElementById("main-nav");
  if (nav) { nav.classList.add("hidden"); nav.classList.remove("flex"); }
  const pill = document.getElementById("active-staff-pill");
  if (pill) { pill.classList.add("hidden"); pill.classList.remove("flex"); }
  ["page-mod-btn", "page-barback-btn", "delivery-stream-btn"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });

  ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach((v) => {
    const sec = document.getElementById("view-" + v);
    if (sec) sec.classList.add("hidden");
  });
  cancelGateStep2();
  const lockView = document.getElementById("view-lockscreen");
  if (lockView) lockView.classList.remove("hidden");
  syncSlice1ScopeUi();
  if (typeof applyDynamicVenueLogo === "function") applyDynamicVenueLogo();
}

function lockTerminal() {
  fullLogoutTerminal(true);
}

function setTerminalStationId(val) {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  const curStation = typeof terminalStationId !== "undefined" ? terminalStationId : "MAIN_BAR_WELL_1";
  if (curUser && !isCurrentUserMgmt() && !isInstallerSessionActive) {
    const sel = document.getElementById("terminal-station-select");
    if (sel) sel.value = curStation;
    pendingStationTargetVal = val;
    openExecutivePinModal(
      "CHANGE_STATION",
      "Terminal Station Lock",
      "🔒 Manager / Installer PIN Required",
      "Frontline staff cannot switch terminal well or KDS display bindings. Enter Manager, Owner, or Installer PIN."
    );
    return;
  }
  if (typeof terminalStationId !== "undefined") terminalStationId = val || "MAIN_BAR_WELL_1";
  localStorage.setItem("carbon_pos_station_id", val || "MAIN_BAR_WELL_1");
  syncKdsTabVisibility();
  showCarbonToast("📍 Terminal bound to " + (val || "MAIN_BAR_WELL_1"), "ok");
  if (String(val || "").toUpperCase().indexOf("KDS") !== -1 && curUser) {
    switchTab("kds");
  }
}

function syncOwnerSkinTabButtonLabel() {
  const btn = document.getElementById("cat-btn-OWNER_SKIN");
  if (!btn) return;
  const unlocked = (typeof isOwnerSkinTabUnlocked !== "undefined" && isOwnerSkinTabUnlocked) ||
    (typeof currentUser !== "undefined" && currentUser && isUserReportsAuthorized(currentUser));
  btn.textContent = unlocked ? "👑 OWNER'S SKIN 🔓" : "👑 OWNER'S SKIN 🔒";
}

function relockOwnerSkinIfTemporary() {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  if (!curUser || !isUserReportsAuthorized(curUser)) {
    if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = false;
    if (typeof isOwnerSkinActive !== "undefined") isOwnerSkinActive = false;
    const banner = document.getElementById("owner-skin-banner");
    if (banner) banner.classList.add("hidden");
    if (typeof activeMenuCategory !== "undefined" && activeMenuCategory === "OWNER_SKIN" && typeof setMenuCategory === "function") {
      setMenuCategory("ALL");
    }
  }
  syncOwnerSkinTabButtonLabel();
}

function openExecutivePinModal(targetMode, eyebrow, title, desc) {
  if (typeof pendingExecGateTarget !== "undefined") pendingExecGateTarget = targetMode;
  const eyeEl = document.getElementById("exec-gate-eyebrow");
  const titleEl = document.getElementById("exec-gate-title");
  const descEl = document.getElementById("exec-gate-desc");
  if (eyeEl) eyeEl.textContent = eyebrow || "House Governance Gate";
  if (titleEl) titleEl.textContent = title || "🔒 Executive PIN Required";
  if (descEl) descEl.innerHTML = desc || 'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN.';
  const inp = document.getElementById("reports-gate-pin-input");
  const err = document.getElementById("reports-gate-pin-error");
  if (inp) inp.value = "";
  if (err) err.classList.add("hidden");
  const modal = document.getElementById("reports-pin-gate-modal");
  if (modal) modal.classList.remove("hidden");
}

function handleOwnerSkinTabTap() {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  if ((curUser && isUserReportsAuthorized(curUser)) || (typeof isOwnerSkinTabUnlocked !== "undefined" && isOwnerSkinTabUnlocked)) {
    if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = true;
    syncOwnerSkinTabButtonLabel();
    if (typeof setMenuCategory === "function") setMenuCategory("OWNER_SKIN");
    return;
  }
  openExecutivePinModal(
    "OWNER_SKIN_TAB",
    "VIP & Off-Menu Comp Vault",
    "👑 Unlock Owner's Skin Tab",
    'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> PIN to unlock Owner\'s Skin for this check (auto-relocks on send/close).'
  );
}

function openRedBookGate() {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  if (curUser && isUserReportsAuthorized(curUser)) {
    if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = curUser;
    switchTab("redbook");
    return;
  }
  openExecutivePinModal(
    "redbook",
    "MOD Shift Intelligence",
    "📕 Unlock MOD Red Book",
    'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN to view or log Red Book shift entries.'
  );
}

function openReportsTabGate() {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  if (curUser && isUserReportsAuthorized(curUser)) {
    if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = curUser;
    switchTab("reports");
    return;
  }
  openExecutivePinModal(
    "reports",
    "House Financials Gate",
    "🔒 Executive PIN Required",
    'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN to access Reports & Z-Tape.'
  );
}

function closeReportsPinGateModal() {
  const modal = document.getElementById("reports-pin-gate-modal");
  if (modal) modal.classList.add("hidden");
}

function confirmReportsPinGate() {
  const target = typeof pendingExecGateTarget !== "undefined" ? pendingExecGateTarget : "reports";
  const pinVal = String((document.getElementById("reports-gate-pin-input") || {}).value || "").trim();
  const pool = typeof staffList !== "undefined" && Array.isArray(staffList) ? staffList : [];

  if (target === "STAFF_SHIFT_CASHOUT" || target === "CHANGE_STATION") {
    const okExec = pinVal === "2424" || pinVal === "1985" || pool.some((s) =>
      s && String(s.pin_code) === pinVal && s.is_active !== false && s.active !== false && isUserReportsAuthorized(s)
    );
    if (!okExec) {
      const errEl = document.getElementById("reports-gate-pin-error");
      if (errEl) errEl.classList.remove("hidden");
      return showCarbonToast("🔒 Manager, Owner, or Installer PIN required.", "error");
    }
    closeReportsPinGateModal();
    if (target === "STAFF_SHIFT_CASHOUT" && typeof runStaffShiftCheckoutReport === "function") {
      runStaffShiftCheckoutReport(true);
    } else if (target === "CHANGE_STATION" && pendingStationTargetVal) {
      if (typeof terminalStationId !== "undefined") terminalStationId = pendingStationTargetVal;
      localStorage.setItem("carbon_pos_station_id", pendingStationTargetVal);
      const sel = document.getElementById("terminal-station-select");
      if (sel) sel.value = pendingStationTargetVal;
      syncKdsTabVisibility();
      pendingStationTargetVal = "";
      showCarbonToast("📍 Terminal bound to " + localStorage.getItem("carbon_pos_station_id"), "ok");
    }
    return;
  }

  let approver = pool.find((s) =>
    s && String(s.pin_code) === pinVal && s.is_active !== false && s.active !== false && isUserReportsAuthorized(s)
  );
  if (!approver && pinVal === "2424") {
    approver = { id: null, full_name: "Michael Ricks (Master Override)", role: "Owner", role_tier: "Owner" };
  }
  if (!approver) {
    const errEl = document.getElementById("reports-gate-pin-error");
    if (errEl) errEl.classList.remove("hidden");
    showCarbonToast("🔒 Access Denied: Manager, Admin, or Owner PIN required.", "error");
    return;
  }

  closeReportsPinGateModal();
  if (target === "OWNER_SKIN_TAB") {
    if (typeof isOwnerSkinTabUnlocked !== "undefined") isOwnerSkinTabUnlocked = true;
    if (typeof isOwnerSkinActive !== "undefined") isOwnerSkinActive = true;
    const banner = document.getElementById("owner-skin-banner");
    if (banner) banner.classList.remove("hidden");
    syncOwnerSkinTabButtonLabel();
    if (typeof setMenuCategory === "function") setMenuCategory("OWNER_SKIN");
    if (typeof renderTicket === "function") renderTicket();
    showCarbonToast("👑 Owner's Skin unlocked for active check by " + approver.full_name, "ok");
    return;
  }

  if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = approver;
  switchTab(target || "reports");
  if (target === "CHARGEBACK_VAULT") {
    const closedModal = document.getElementById("closed-checks-modal");
    if (closedModal) closedModal.classList.remove("hidden");
    if (typeof switchClosedChecksVaultTab === "function") switchClosedChecksVaultTab("VAULT");
  }
  showCarbonToast("🔓 Unlocked by " + approver.full_name, "ok");
}

function switchTab(tabName) {
  const curUser = typeof currentUser !== "undefined" ? currentUser : null;
  const unlockedApprover = typeof reportsUnlockedApprover !== "undefined" ? reportsUnlockedApprover : null;
  const stationVal = typeof terminalStationId !== "undefined" ? terminalStationId : "MAIN_BAR_WELL_1";

  if (tabName === "kds" && !canViewKdsTab()) {
    showCarbonToast("🔒 KDS tab is restricted to Kitchen, Service Bar & Prep/Management screens.", "warn");
    return;
  }
  if ((tabName === "reports" || tabName === "redbook") && !(curUser && isUserReportsAuthorized(curUser)) && !unlockedApprover) {
    if (tabName === "redbook") openRedBookGate();
    else openReportsTabGate();
    return;
  }
  if (!["reports", "redbook"].includes(tabName) && curUser && !isUserReportsAuthorized(curUser)) {
    if (typeof reportsUnlockedApprover !== "undefined") reportsUnlockedApprover = null;
  }
  if (typeof currentActiveView !== "undefined") currentActiveView = tabName;
  if (typeof resetIdleTimer === "function") resetIdleTimer();
  if (typeof closeTouchKeyboard === "function") closeTouchKeyboard();

  ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach((v) => {
    const sec = document.getElementById("view-" + v);
    if (sec) sec.classList.toggle("hidden", v !== tabName);
    const btn = document.getElementById("tab-" + v);
    if (btn) {
      btn.classList.toggle("bg-sky-500", v === tabName);
      btn.classList.toggle("text-slate-950", v === tabName);
      btn.classList.toggle("bg-slate-900", v !== tabName);
      if (v === "reports") btn.classList.toggle("text-emerald-300", v !== tabName);
      else if (v === "redbook") btn.classList.toggle("text-rose-300", v !== tabName);
      else if (v === "engines") btn.classList.toggle("text-amber-300", v !== tabName);
      else btn.classList.toggle("text-slate-300", v !== tabName);
    }
  });

  if (tabName === "kds" && typeof loadPrepTickets === "function") loadPrepTickets();
  if (tabName === "timeclock" && typeof loadTimeclockAndAudits === "function") loadTimeclockAndAudits();
  if (tabName === "loader") {
    if (typeof updateVaultCounts === "function") updateVaultCounts();
    if (typeof refreshModifierDropdowns === "function") refreshModifierDropdowns();
    if (typeof renderAdminModifierGroupsList === "function") renderAdminModifierGroupsList();
    if (typeof renderAdminMenuList === "function") renderAdminMenuList();
    if (typeof renderAdminStaffList === "function") renderAdminStaffList();
    if (typeof renderHouseAccountsUi === "function") renderHouseAccountsUi();
    if (typeof renderGiftCardsVault === "function") renderGiftCardsVault();
  }
  if (tabName === "engines") {
    if (typeof renderPosGatedModuleCards === "function") renderPosGatedModuleCards();
    if (typeof loadVenueModuleEntitlements === "function") loadVenueModuleEntitlements();
    if (typeof loadExecutionEngines === "function") loadExecutionEngines();
  }
  if (tabName === "redbook") {
    const rbDate = document.getElementById("rb-business-date");
    if (rbDate && !rbDate.value && typeof toLocalIsoDateStr === "function") rbDate.value = toLocalIsoDateStr(new Date());
    if (typeof loadRedBookLogs === "function") loadRedBookLogs();
  }
  if (tabName === "reports") {
    const winStart = typeof reportWindowStartIso !== "undefined" ? reportWindowStartIso : "";
    const winEnd = typeof reportWindowEndIso !== "undefined" ? reportWindowEndIso : "";
    if ((!winStart || !winEnd) && typeof setReportDatePreset === "function") {
      setReportDatePreset("TODAY");
    } else if (typeof refreshCarbonReports === "function") {
      refreshCarbonReports();
    }
  }
  void stationVal;
}

function getSelectedWipeScopes() {
  return [
    "wipe-scope-orders",
    "wipe-scope-shifts",
    "wipe-scope-menu",
    "wipe-scope-staff",
    "wipe-scope-inv-audit",
    "wipe-scope-chat"
  ].map((id) => {
    const el = document.getElementById(id);
    return (el && el.checked) ? el.value : null;
  }).filter(Boolean);
}

function canRunSlice1Wipe() {
  if (isInstallerSessionActive) return true;
  if (typeof currentUser !== "undefined" && currentUser && isOwnerRole(currentUser)) return true;
  if (typeof reportsUnlockedApprover !== "undefined" && reportsUnlockedApprover && isOwnerRole(reportsUnlockedApprover)) return true;
  return false;
}

async function runSlice1WipeScopes(scopes, switchToLive) {
  if (!canRunSlice1Wipe()) {
    return showCarbonToast("🔒 Wipe & Reset requires Installer PIN 1985 or Owner PIN.", "error");
  }
  const activeUuid = getSessionVenueId();
  const activeCode = typeof VENUE_CODE !== "undefined" ? VENUE_CODE : "CARBON_HQ";
  const sb = getSessionDbClient();
  if (!isValidUuidValue(activeUuid)) {
    return showCarbonToast("Active UUID venue_id scope missing.", "error");
  }
  const confirmEl = document.getElementById("wipe-reset-confirm-input");
  const typed = String((confirmEl && confirmEl.value) || "").trim().toUpperCase();
  if (typed !== "RESET") {
    return showCarbonToast("Type RESET in the confirmation box first.", "warn");
  }
  if (!scopes || !scopes.length) {
    return showCarbonToast("Select at least one data scope to wipe.", "warn");
  }

  const wipeTableForActiveVenue = async (tbl) => {
    if (!sb) return;
    try {
      const { error } = await sb.from(tbl).delete().eq("venue_id", activeUuid);
      if (error) console.warn("Wipe warning (" + tbl + "):", error.message);
    } catch (_) {}
  };

  if (scopes.includes("ORDERS_CHECKS")) {
    await wipeTableForActiveVenue("prep_tickets");
    await wipeTableForActiveVenue("delivery_orders");
    await wipeTableForActiveVenue("orders");
    if (sb) {
      try {
        await sb.rpc("rpc_reset_venue_check_counter", { p_venue_id: activeUuid, p_start_number: 1001 });
      } catch (_) {}
    }
    if (typeof safeUpdateWithColumnFallback === "function") {
      await safeUpdateWithColumnFallback("venues", "id", activeUuid, { next_check_number: 1001 });
    }
    if (typeof openTabsList !== "undefined") openTabsList = [];
    if (typeof recentClosedChecksList !== "undefined") recentClosedChecksList = [];
    if (typeof ticket !== "undefined") ticket = [];
    if (typeof activeOpenTabId !== "undefined") activeOpenTabId = null;
    if (typeof renderTicket === "function") renderTicket();
    if (typeof renderOpenTabsStrip === "function") renderOpenTabsStrip();
  }

  if (scopes.includes("SHIFTS")) {
    await wipeTableForActiveVenue("timeclock_shifts");
    if (typeof activeShiftRecord !== "undefined") activeShiftRecord = null;
  }

  if (scopes.includes("MENU_MODS")) {
    await wipeTableForActiveVenue("modifier_groups");
    await wipeTableForActiveVenue("menu_items");
    if (typeof menuItems !== "undefined") menuItems = [];
    if (typeof modifierGroups !== "undefined") modifierGroups = [];
  }

  if (scopes.includes("STAFF_SCHEDULES")) {
    await wipeTableForActiveVenue("venue_labor_schedules");
    await wipeTableForActiveVenue("staff_users");
    if (typeof staffList !== "undefined") staffList = [];
  }

  if (scopes.includes("INV_REDBOOK_AUDIT")) {
    await wipeTableForActiveVenue("inventory_depletion_log");
    await wipeTableForActiveVenue("liquor_inventory");
    await wipeTableForActiveVenue("food_inventory");
    await wipeTableForActiveVenue("dry_goods_inventory");
    await wipeTableForActiveVenue("mod_red_book_logs");
    await wipeTableForActiveVenue("governance_audits");
    await wipeTableForActiveVenue("eod_reports");
    if (typeof shiftNoSaleCount !== "undefined") shiftNoSaleCount = 0;
    localStorage.setItem("carbon_shift_nosale_" + activeCode, "0");
    if (typeof updateNoSaleBadge === "function") updateNoSaleBadge();
  }

  if (scopes.includes("MOD_CHAT_ALERTS")) {
    await wipeTableForActiveVenue("mod_chat_messages");
    await wipeTableForActiveVenue("floor_pages_log");
    await wipeTableForActiveVenue("owner_alert_dispatches");
    if (typeof floorPagesList !== "undefined") floorPagesList = [];
  }

  if (switchToLive) {
    isInstallerSessionActive = false;
    activeTrainingSessionId = "";
    if (typeof safeUpdateWithColumnFallback === "function") {
      await safeUpdateWithColumnFallback("venues", "id", activeUuid, {
        is_training: false,
        training_session_id: "",
        next_check_number: 1001,
        updated_at: new Date().toISOString()
      });
    }
    if (typeof venueRecord !== "undefined" && venueRecord) {
      venueRecord.is_training = false;
      venueRecord.training_session_id = "";
    }
  }

  if (confirmEl) confirmEl.value = "";
  syncSlice1ScopeUi();
  if (typeof initCarbonOS === "function") await initCarbonOS();
  if (typeof loadExecutionEngines === "function") await loadExecutionEngines();
  showCarbonToast("✅ Wipe & Reset complete for " + activeCode + (switchToLive ? " — Live Mode active!" : ""), "ok");
}

async function executeSelectedWipeAndReset() {
  const scopes = getSelectedWipeScopes();
  const goLive = Boolean((document.getElementById("wipe-switch-live-mode") || {}).checked);
  await runSlice1WipeScopes(scopes, goLive);
}

async function executeFullTrainingWipeAndGoLive() {
  const confirmEl = document.getElementById("wipe-reset-confirm-input");
  if (confirmEl && !String(confirmEl.value || "").trim()) confirmEl.value = "RESET";
  const allScopes = ["ORDERS_CHECKS", "SHIFTS", "MENU_MODS", "STAFF_SCHEDULES", "INV_REDBOOK_AUDIT", "MOD_CHAT_ALERTS"];
  await runSlice1WipeScopes(allScopes, true);
}

function updateTouchKbButtonLabel() {
  const btn = document.getElementById("touch-kb-toggle");
  if (!btn || typeof touchKeyboardEnabled === "undefined") return;
  btn.textContent = touchKeyboardEnabled ? "⌨️ Touch KB: ON" : "⌨️ Touch KB: OFF";
  btn.className = touchKeyboardEnabled
    ? "px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition"
    : "px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-500 border border-slate-700 transition";
}

function toggleTouchKeyboardMode() {
  if (typeof touchKeyboardEnabled === "undefined") return;
  touchKeyboardEnabled = !touchKeyboardEnabled;
  localStorage.setItem("carbon_touch_kb", touchKeyboardEnabled ? "ON" : "OFF");
  updateTouchKbButtonLabel();
  if (!touchKeyboardEnabled) closeTouchKeyboard();
}

function renderTouchKeyboardKeys(isNumericOnly) {
  const wrap = document.getElementById("touch-kb-keys");
  if (!wrap) return;
  if (isNumericOnly) {
    const numRows = [["7", "8", "9"], ["4", "5", "6"], ["1", "2", "3"], [".", "0", "⌫"]];
    wrap.innerHTML = '<div class="max-w-xs mx-auto grid grid-cols-3 gap-1.5">' +
      numRows.flat().map((k) =>
        '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'' + k + '\')" class="touch-key py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-base font-black text-white">' + k + '</button>'
      ).join("") +
      '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'CLR\')" class="col-span-3 touch-key py-2 rounded-xl bg-rose-950/60 border border-rose-700/50 text-xs font-bold text-rose-300 uppercase">Clear Field</button>' +
    '</div>';
    return;
  }

  const rows = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", ":", "@"],
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l", ","],
    ["⇧", "z", "x", "c", "v", "b", "n", "m", "-", "/", "⌫"]
  ];

  wrap.innerHTML = rows.map((row) =>
    '<div class="flex justify-center gap-1 sm:gap-1.5">' +
      row.map((k) => {
        const disp = (k.length === 1 && /[a-z]/.test(k) && touchShiftUpper) ? k.toUpperCase() : k;
        const wide = (k === "⇧" || k === "⌫") ? "px-3.5 bg-slate-800" : "flex-1 max-w-[64px] bg-slate-900";
        return '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'' + disp.replace(/'/g, "\\'") + '\')" class="touch-key py-2.5 rounded-lg hover:bg-slate-700 border border-slate-700 text-xs sm:text-sm font-bold text-white ' + wide + '">' + disp + '</button>';
      }).join("") +
    '</div>'
  ).join("") +
  '<div class="flex justify-center gap-1.5 pt-0.5">' +
    '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'CLR\')" class="touch-key px-4 py-2 rounded-lg bg-rose-950/60 border border-rose-700/50 text-xs font-bold text-rose-300">CLR</button>' +
    '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'SPACE\')" class="touch-key flex-1 max-w-md py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300">SPACE</button>' +
    '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'ENTER\')" class="touch-key px-5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black uppercase">Enter ↵</button>' +
  '</div>';
}

function tapTouchKey(key) {
  if (!activeTouchInputEl) return;
  if (key === "⇧") {
    touchShiftUpper = !touchShiftUpper;
    renderTouchKeyboardKeys(false);
    return;
  }
  let cur = String(activeTouchInputEl.value || "");
  if (key === "⌫") cur = cur.slice(0, -1);
  else if (key === "CLR") cur = "";
  else if (key === "SPACE") cur += " ";
  else if (key === "ENTER") {
    if (activeTouchInputEl.tagName === "TEXTAREA") cur += "\n";
    else { closeTouchKeyboard(); return; }
  } else {
    const maxL = activeTouchInputEl.maxLength;
    if (maxL > 0 && cur.length >= maxL) return;
    cur += key;
  }
  activeTouchInputEl.value = cur;
  const mirror = document.getElementById("touch-kb-mirror");
  if (mirror) mirror.value = activeTouchInputEl.type === "password" ? "•".repeat(cur.length) : cur;
  activeTouchInputEl.dispatchEvent(new Event("input", { bubbles: true }));
  activeTouchInputEl.dispatchEvent(new Event("change", { bubbles: true }));
}

function closeTouchKeyboard() {
  activeTouchInputEl = null;
  const kb = document.getElementById("carbon-touch-keyboard");
  if (kb) kb.classList.add("hidden");
}

document.addEventListener("focusin", (e) => {
  if (typeof touchKeyboardEnabled === "undefined" || !touchKeyboardEnabled) return;
  const t = e.target;
  if (!t || !["INPUT", "TEXTAREA"].includes(t.tagName)) return;
  if (t.readOnly || t.disabled || t.classList.contains("no-touch-kb")) return;
  if (["file", "checkbox", "radio", "hidden", "time", "date"].includes(t.type)) return;
  if (t.id === "touch-kb-mirror") return;

  activeTouchInputEl = t;
  const isNum = t.type === "number" || ["add-staff-pin", "edit-staff-pin", "override-pin-input", "reports-gate-pin-input", "no-sale-pin", "cc-manual-cvv"].includes(t.id);
  const lbl = document.getElementById("touch-kb-field-label");
  const mirror = document.getElementById("touch-kb-mirror");
  if (lbl) lbl.textContent = t.placeholder || t.id || "Input";
  const cur = String(t.value || "");
  if (mirror) mirror.value = t.type === "password" ? "•".repeat(cur.length) : cur;
  renderTouchKeyboardKeys(isNum);
  const kb = document.getElementById("carbon-touch-keyboard");
  if (kb) kb.classList.remove("hidden");
});
