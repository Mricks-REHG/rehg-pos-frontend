    // ZERO-400 SAFE SUPABASE TABLE FETCHER & SCHEMA-TOLERANT WRITER
    async function resolveVenueUuidSafe() {
  if (UUID_REGEX.test(String(VENUE_ID || ""))) return VENUE_ID;
  for (const col of ["venue_code", "code"]) {
    try {
      const res = await db.from("venues").select("id").eq(col, VENUE_CODE).limit(1);
      const foundId = !res.error && Array.isArray(res.data) && res.data[0] ? String(res.data[0].id || "") : "";
      if (UUID_REGEX.test(foundId)) {
        VENUE_ID = foundId;
        localStorage.setItem("carbon_pos_venue_uuid_" + VENUE_CODE, VENUE_ID);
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
      return res2.data.filter(function(r) {
        if (!r || !r.venue_id) return true;
        const rv = String(r.venue_id);
        return rv === scopeVal || rv.toUpperCase() === VENUE_CODE;
      });
    }
    return [];
  } catch (_) {
    return [];
  }
}

async function emitCarbonSuiteSyncEvent(eventKind, detailObj) {
  if (!UUID_REGEX.test(String(VENUE_ID || ""))) await resolveVenueUuidSafe();
  const scopeUuid = UUID_REGEX.test(String(VENUE_ID || "")) ? String(VENUE_ID).toLowerCase() : null;
  const payload = Object.assign({
    venue_id: scopeUuid,
    venue_code: VENUE_CODE,
    event_type: eventKind,
    station_id: typeof terminalStationId !== "undefined" ? terminalStationId : "TERMINAL_1",
    targets: ["CARBON_BAR", "CARBON_KITCHEN", "CARBON_LOSS", "CARBON_FEEDER"],
    synced_at: new Date().toISOString()
  }, detailObj || {});
  try {
    if (typeof realtimeSub !== "undefined" && realtimeSub && typeof realtimeSub.send === "function") {
      realtimeSub.send({
        type: "broadcast",
        event: "carbon_suite_sync",
        payload: payload
      });
    }
  } catch (_) {}
  try {
    if (scopeUuid && typeof safeInsertWithColumnFallback === "function") {
      await safeInsertWithColumnFallback("venue_silent_telemetry_events", {
        venue_id: scopeUuid,
        source_app: "CARBON_POS",
        event_type: eventKind,
        ref_id: payload.order_id ? String(payload.order_id) : null,
        payload: payload
      });
    }
  } catch (_) {}
  try {
    if (typeof realtimeSub !== "undefined" && realtimeSub && typeof realtimeSub.send === "function") {
      realtimeSub.send({
        type: "broadcast",
        event: "carbon_suite_sync",
        payload: payload
      });
    }
  } catch (_) {}
  try {
    if (typeof safeInsertWithColumnFallback === "function") {
      await safeInsertWithColumnFallback("carbon_suite_sync_events", payload);
    }
  } catch (_) {}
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
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idStr)) {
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
         // =========================================================================
    // TIMECLOCK, SHIFT CHECKOUT REPORT, MOD LIVE CELL SMS PAGING & BULK VAULT
    // =========================================================================
 


      const recentShifts = await fetchScopedOrFallback("timeclock_shifts", "clock_in", false, 8);
      const shiftBox = document.getElementById("recent-shifts-list");
      if (shiftBox) {
        shiftBox.innerHTML = (recentShifts && recentShifts.length)
          ? recentShifts.map(function(s) {
              const inT = s.clock_in ? new Date(s.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--";
              const outT = s.clock_out ? new Date(s.clock_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "ON SHIFT";
              const totalTips = Number(s.cash_tips || s.declared_cash_tips || 0) + Number(s.cc_tips || 0);
              const isAct = !s.clock_out;
              return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between">' +
                '<div><span class="font-bold text-white">' + escHtml(s.staff_name) + '</span> <span class="text-slate-400">(' + escHtml(s.role_tier || s.staff_role || "Staff") + ')</span>' +
                '<div class="text-[11px] text-slate-400">' + inT + " → " + outT + '</div></div>' +
                '<div class="text-right font-bold ' + (isAct ? "text-emerald-400" : "text-amber-300") + '">' +
                (isAct ? "● ACTIVE (" + fmt(s.cc_tips) + " CC)" : "Tips: " + fmt(totalTips)) + '</div></div>';
            }).join("")
          : '<p class="text-slate-500">No shifts logged yet.</p>';
      }

      const audits = await fetchScopedOrFallback("governance_audits", "created_at", false, 8);
      const auditBox = document.getElementById("governance-audit-list");
      if (auditBox) {
        auditBox.innerHTML = (audits && audits.length)
          ? audits.map(function(a) {
              const t = a.created_at ? new Date(a.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
              const label = a.action_type || a.audit_type || "AUDIT";
              const desc = a.summary || ((a.requested_by || a.staff_name || "") + " • Approved: " + (a.approved_by || a.approver_name || "") + " — " + (a.reason || ""));
              return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 space-y-0.5">' +
                '<div class="flex justify-between font-bold"><span class="text-rose-400">' + escHtml(label) + '</span><span class="text-slate-400">' + t + '</span></div>' +
                '<div class="text-[11px] text-slate-300">' + escHtml(desc) + '</div></div>';
            }).join("")
          : '<p class="text-slate-500">No manager overrides recorded.</p>';
      }
    }
          box.innerHTML = openTabsList.map(function(t) {
        const amt = Number(t.total_amount || t.subtotal || t.total_retail || 0);
        const ownerName = t.staff_name || getStaffNameById(t.staff_id);
        const itemCount = Array.isArray(t.items) ? t.items.filter(function(i) { return !i.voided; }).length : 0;
        const openedAt = t.created_at ? new Date(t.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        return '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-col justify-between gap-2">' +
          '<div>' +
            '<div class="flex items-center justify-between gap-2">' +
              '<span class="font-black text-white text-xs">📌 ' + escHtml(t.tab_name || "Open Tab") + '</span>' +
              '<span class="font-black text-amber-400">' + fmt(amt) + '</span>' +
            '</div>' +
            '<div class="text-[11px] text-slate-400 mt-1">Owner: <strong class="text-slate-200">' + escHtml(ownerName) + '</strong>' + (openedAt ? " • " + openedAt : "") + ' • ' + itemCount + ' item(s)</div>' +
        const topItems = Object.values(itemMap).sort(function(a, b) { return b.rev - a.rev; }).slice(0, 6);
      document.getElementById("eng-top-items").innerHTML = topItems.length
        ? topItems.map(function(it) {
            const mPct = it.rev > 0 ? (((it.rev - it.cogs) / it.rev) * 100).toFixed(0) : 100;
            return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between">' +
              '<div><span class="font-bold text-white">' + it.qty + "x " + escHtml(it.name) + '</span><span class="text-[11px] text-slate-400 ml-2">COGS: ' + fmt(it.cogs) + '</span></div>' +
              '<div><span class="font-black text-emerald-400">' + fmt(it.rev) + '</span><span class="text-[10px] text-slate-400 ml-1.5">(' + mPct + '% margin)</span></div></div>';
          }).join("")
        : '<p class="text-slate-500">0 closed checks recorded yet.</p>';

      document.getElementById("eng-eod-history").innerHTML = (zReports && zReports.length)
        ? zReports.map(function(z) {
            const stamp = z.closed_at || z.created_at;
            const dt = stamp ? new Date(stamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
            const closer = z.closed_by_staff || z.closed_by || "MOD";
            const netDisp = z.net_sales !== undefined ? z.net_sales : z.net_margin;
            const primeDisp = z.prime_cost_pct !== undefined ? Number(z.prime_cost_pct || 0).toFixed(1) + "% Prime" : ("COGS: " + Number(z.cogs_pct || 0).toFixed(1) + "%");
            return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 space-y-0.5">' +
              '<div class="flex justify-between font-bold"><span class="text-emerald-400">Z-Report • ' + dt + '</span><span class="text-white">Gross: ' + fmt(z.gross_sales) + '</span></div>' +
              '<div class="text-[11px] text-slate-400">' + primeDisp + " • Net: " + fmt(netDisp) + " • Closed by " + escHtml(closer) + '</div></div>';
          }).join("")
        : '<p class="text-slate-500">0 EOD Z-Reports closed yet.</p>';
    }

  }
  return await db.from(tableName).update(attemptPayload).eq(matchCol, matchVal);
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
    const FALLBACK_MODIFIER_GROUPS = [];

    // UNIFIED GLOBAL STATE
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

    // REPORTING ENGINE STATE
    let activeReportPreset = "TODAY";
    let activeReportSubTab = "ztape";
    let reportWindowStartIso = "";
    let reportWindowEndIso = "";
    let latestReportSnapshot = null;

    let idleSecondsRemaining = 120;
    let lastHourlyPulseStamp = "";
    let realtimeSub = null;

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
      toastTimer = setTimeout(function() { el.classList.add("hidden"); }, isErr ? 6500 : 3800);
    }

    function flashOriginatingRedAlert(headline) {
      const el = document.getElementById("red-tripwire-banner");
      const txt = document.getElementById("red-tripwire-text");
      if (!el || !txt) return;
      txt.textContent = "🚨 " + headline;
      el.classList.remove("hidden");
      setTimeout(function() { el.classList.add("hidden"); }, 8500);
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

    // STRICT FOOD vs BAR CLASSIFIER (Guarantees Food NEVER lands on Bar KDS)
    function isFoodMenuItem(itemOrLine) {
      if (!itemOrLine) return false;
      const dept = String(itemOrLine.department || "").toUpperCase();
      const cat = String(itemOrLine.category || "").toUpperCase();
      const st = String(itemOrLine.kds_station || itemOrLine.station || "").toUpperCase();
      if (dept === "FOOD" || st === "KITCHEN") return true;
      if (
        cat.indexOf("FOOD") !== -1 ||
        cat.indexOf("KITCHEN") !== -1 ||
        cat.indexOf("ENTREE") !== -1 ||
        cat.indexOf("APP") !== -1 ||
        cat.indexOf("WING") !== -1 ||
        cat.indexOf("BURGER") !== -1 ||
        cat.indexOf("TACO") !== -1 ||
        cat.indexOf("SIDE") !== -1 ||
        cat.indexOf("DESSERT") !== -1 ||
        cat.indexOf("SALAD") !== -1 ||
        cat.indexOf("SEAFOOD") !== -1 ||
        cat.indexOf("STEAK") !== -1 ||
        cat.indexOf("PASTA") !== -1 ||
        cat.indexOf("FRIES") !== -1
      ) {
        return true;
      }
      return false;
    }

    function normalizeHydratedMenuItems(rawRows) {
      const cleaned = (rawRows || [])
        .filter(function(m) { return m && m.is_active !== false; })
        .map(function(m) {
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
        .sort(function(a, b) {
          return Number(a.speed_screen_priority || 99) - Number(b.speed_screen_priority || 99);
        });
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
      update86Ticker();
      updateVaultCounts();
      refreshModifierDropdowns();
      renderAdminModifierGroupsList();
      renderMenuGrid();
      renderAdminMenuList();
      populateDeliveryItemPicker();
    }

    // 120-SECOND INACTIVITY FAILSAFE (Preserves unsent check via Lock; KDS strictly exempt)
    function resetIdleTimer() {
      idleSecondsRemaining = 120;
      const badge = document.getElementById("idle-countdown-badge");
      if (badge) {
        badge.textContent = currentActiveView === "kds" ? "BOH LIVE" : "2:00";
      }
    }

    ["click", "touchstart", "keydown", "mousemove"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (currentUser) resetIdleTimer();
      }, { passive: true });
    });

    setInterval(function() {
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
            if (ticket.length > 0) {
              freezeScreenLock();
              showCarbonToast("🔒 Terminal auto-locked after 2m inactivity (unsent check preserved).", "warn");
            } else {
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
          db.rpc("cmd_hourly_pulse_dispatch", { p_venue_id: VENUE_ID, p_force: false }).then(function(res) {
            if (res && res.data && res.data.in_operating_window) {
              dispatchWebhookIfConfigured(res.data);
            }
          });
        }
      }
    }, 1000);
  async function dispatchWebhookIfConfigured(payloadObj) {
  const isHttpUrl = (val) => {
    if (typeof val !== "string") return false;
    const s = val.trim();
    if (!/^https?:\/\//i.test(s)) return false;
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch (e) {
      return false;
    }
  };
  const hooks = [];
  if (typeof venueAlertSettings !== "undefined" && venueAlertSettings) {
    const candidates = [
      venueAlertSettings.sms_webhook_url,
      venueAlertSettings.webhook_url,
      venueAlertSettings.gas_relay_url,
      venueAlertSettings.report_webhook_url
    ];
    candidates.forEach((rawUrl) => {
      const clean = String(rawUrl || "").trim();
      if (isHttpUrl(clean) && !hooks.includes(clean)) {
        hooks.push(clean);
      }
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

    async function initCarbonOS() {
      const badge = document.getElementById("db-status-badge");
      const stSel = document.getElementById("terminal-station-select");
      if (stSel) stSel.value = terminalStationId;
      updateTouchKbButtonLabel();
      updateNoSaleBadge();

      try {
        await resolveVenueUuidSafe();
        const [venueRes, staffRows, menuRows, modRows, liqRows, foodRows, dryRows, entRes, alertRes, pagesRows, haRows, gcRows] = await Promise.all([
          db.from("venues").select("*").eq("id", VENUE_ID).maybeSingle(),
          fetchScopedOrFallback("staff_users", null, true, 300),
          fetchScopedOrFallback("menu_items", "speed_screen_priority", true, 500),
          fetchScopedOrFallback("modifier_groups", null, true, 200),
          fetchScopedOrFallback("liquor_inventory", null, true, 300),
          fetchScopedOrFallback("food_inventory", null, true, 300),
          fetchScopedOrFallback("dry_goods_inventory", null, true, 300),
          db.from("venue_entitlements").select("*").eq("venue_id", VENUE_ID).maybeSingle(),
          db.from("venue_alert_settings").select("*").eq("venue_id", VENUE_ID).maybeSingle(),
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
          document.getElementById("daily-special-banner").textContent = venueRes.data.daily_special_text || "Welcome to REHG Carbon";
          document.getElementById("new-special-input").value = venueRes.data.daily_special_text || "";
          if (venueRes.data.name) {
            const subEl = document.getElementById("venue-subtitle");
            if (subEl) subEl.textContent = venueRes.data.name + " • Guardrails: 14% Bar / 22% Food";
          }
          if (Array.isArray(venueRes.data.floor_layout) && venueRes.data.floor_layout.length) {
            floorSections = venueRes.data.floor_layout;
          } else {
            floorSections = DEFAULT_FLOOR_SECTIONS;
          }
        } else {
          floorSections = DEFAULT_FLOOR_SECTIONS;
        }
hydrateVenueScreenSaver();
        staffList = staffRows || [];
        menuItems = normalizeHydratedMenuItems(menuRows || []);
        modifierGroups = modRows || [];
        liquorInventory = liqRows || [];
        foodInventory = foodRows || [];
        dryGoodsInventory = dryRows || [];
        floorPagesList = pagesRows || [];
        houseAccountsList = await normalizeAndAutoResetHouseAccounts(haRows || []);
        giftCardsList = gcRows || [];

        if (entRes && entRes.data) venueEntitlements = Object.assign(venueEntitlements, entRes.data);
        if (alertRes && alertRes.data) {
          venueAlertSettings = alertRes.data;
          populateAlertSettingsForm();
          syncZReportRecipientsFromSettings();
        } else {
          renderZReportEmailChips();
        }

        badge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-500/10 border border-emerald-500/40 text-emerald-400";
        badge.textContent = "🟢 LIVE SUPABASE SYNC";
  if (!document.getElementById("rehg-build-badge") && badge.parentNode) {
    var bTag = document.createElement("span");
    bTag.id = "rehg-build-badge";
    bTag.className = "px-2 py-1 rounded-full text-[10px] font-mono bg-slate-800 border border-slate-600 text-slate-300";
    bTag.textContent = "BUILD 63a7594";
    badge.parentNode.insertBefore(bTag, badge.nextSibling);
  }

        update86Ticker();
        refreshModifierDropdowns();
        renderAdminModifierGroupsList();
        updateVaultCounts();
        renderMenuGrid();
        renderAdminMenuList();
        renderAdminStaffList();
        renderHouseAccountsUi();
        renderGiftCardsVault();
        populateDeliveryItemPicker();
        await loadOpenTabs();
        await loadPrepTickets();
        await loadMenuSubgroups();
        setupRealtimeSubscriptions();
      } catch (err) {
        badge.className = "px-3 py-1.5 rounded-full text-xs font-bold bg-rose-500/10 border border-rose-500/40 text-rose-400";
        badge.textContent = "⚠️ DB SYNC ERROR";
        showCarbonToast("Supabase connection warning: " + (err.message || err), "error");
      }
    }

    function setupRealtimeSubscriptions() {
      if (realtimeSub) return;
      realtimeSub = db.channel("carbon-pos-qa-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "prep_tickets" }, function() { loadPrepTickets(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, function() { rehydrateMenuAndModifiersLive(); })
        .on("postgres_changes", { event: "*", schema: "public", table: "modifier_groups" }, function() { rehydrateMenuAndModifiersLive(); })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, function(payload) {
          const row = payload.new;
          if (!row || (row.venue_id && String(row.venue_id) !== String(VENUE_ID))) return;
          const src = String(row.order_source || row.payment_method || "").toUpperCase();
          if (src === "DOORDASH" || src === "UBEREATS" || src === "OTHER_DELIVERY") {
            handleRealtimeDeliveryOrderArrival(row);
          }
          loadOpenTabs();
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "delivery_orders" }, function(payload) {
          const dRow = payload.new;
          if (!dRow || (dRow.venue_id && String(dRow.venue_id) !== String(VENUE_ID))) return;
          ingestWebhookDeliveryRecord(dRow);
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "floor_pages_log" }, function(payload) {
          const row = payload.new;
          if (!row || row.venue_id !== VENUE_ID) return;
          floorPagesList.unshift(row);
          if (isCurrentUserMgmt()) {
            showCarbonToast("📟 [" + row.station_id + "] " + row.sender_name + ": " + row.reason_code + (row.custom_msg ? " — " + row.custom_msg : ""), "warn");
          }
          if (currentActiveView === "engines") loadExecutionEngines();
          if (currentActiveView === "reports") refreshCarbonReports();
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "venue_silent_telemetry_events" }, function(payload) {
          const row = payload.new;
          if (!row || (row.venue_id && String(row.venue_id).toLowerCase() !== String(VENUE_ID || "").toLowerCase())) return;
          if (row.source_app === "CARBON_POS") return;
          if (row.event_type === "ORDER_CLOSED_RING" || row.event_type === "CHECK_CLOSED") {
            loadOpenTabs();
          }
        })
        .subscribe();
    }
  const _cp2OrigInitOS = initCarbonOS;
    initCarbonOS = async function() {
      const emailInp = document.getElementById("alert-emails");
      if (emailInp) emailInp.placeholder = "Z-Report Emails (e.g. Mricks@rehgexec.com, gm@venue.com)";
      await _cp2OrigInitOS();
      await loadVipReservationsLive();
      upgradeCommModalsToInternalHub();
      await mountInstallerStudioPanel();
      applyDynamicVenueLogo();
      syncSlice1ScopeUi();
      syncSubCatOptionsForForm("add-item-cat", "add-item-subcat");
      syncSubCatOptionsForForm("modal-edit-cat", "modal-edit-subcat");
      syncCrossSuiteAndStripeAnchors();
    };

    ensureModChatRealtime();
    scrubLegacySampleUiHooks();
    initCarbonOS();
    function getCloseoutEmailRecipients() {
      const inp = document.getElementById("zreport-auto-emails");
      const rawFromInput = inp ? String(inp.value || "").trim() : "";
      const saved = rawFromInput || localStorage.getItem("carbon_zreport_emails_" + VENUE_CODE) || (venueRecord && venueRecord.zreport_emails) || "";
      return String(saved)
        .split(/[,\s;]+/)
        .map(function(e) { return e.trim(); })
        .filter(function(e) { return e.indexOf("@") !== -1; });
    }
async function saveVenueCustomizationSettings(updates) {
  if (!isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Manager / Owner permission required to save venue customization.", "error");
  }
  const payload = Object.assign({
    updated_at: new Date().toISOString()
  }, updates || {});

  const res = await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, payload);
  if (res && res.error) {
    return showCarbonToast("Customization save warning: " + res.error.message, "warn");
  }
  venueRecord = Object.assign({}, venueRecord || {}, payload);
  applyVenueCustomizationState({
    dailySpecialText: payload.daily_special_text,
    eodPurgeTime: payload.eod_purge_time,
    floorLayout: payload.floor_layout
  });
  await syncDigitalFootprintSnapshot("VENUE_CUSTOMIZATION_UPDATED");
  showCarbonToast("✅ Venue customization synced!", "ok");
}
async function syncDigitalFootprintSnapshot(eventType) {
  const openCount = (openTabsList || []).length;
  const closedCount = (recentClosedChecksList || []).length;
  const payload = {
    venue_id: VENUE_ID,
    venue_code: VENUE_CODE,
    event_type: eventType || "HEARTBEAT",
    station_id: terminalStationId,
    active_staff_name: currentUser ? currentUser.full_name : null,
    open_checks_count: openCount,
    recent_closed_checks_count: closedCount,
    menu_items_count: (menuItems || []).length,
    recorded_at: new Date().toISOString()
  };

  try {
    await safeInsertWithColumnFallback("digital_footprint_logs", payload);
  } catch (_) {}
}
    function runCarbonPatchVerification() {
  const fnChecks = [
    "hydrateVenueScreenSaver",
    "applyVenueCustomizationState",
    "saveVenueCustomizationSettings",
    "syncDigitalFootprintSnapshot",
    "loadMenuSubgroups",
    "createMenuSubgroup",
    "setMenuSubgroup",
    "renderMenuSubgroupFilterBar",
    "createQuickMenuButton",
    "deleteMenuItem"
  ];
// Dynamic Tax Rate & Multi-Bucket Config (hydrates saved venue install config, falls back to defaults)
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
let customVenueCategories = [];

function setVenueTaxRate(ratePct) {
  const cleanRate = Math.max(0, Number(ratePct || 0));
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const nextBuckets = [
    { id: "VENUE_TAX", name: "Venue Tax (" + cleanRate + "%)", rate_pct: cleanRate, applies_to: "ALL_TAXABLE", is_non_taxable: false },
    { id: "NON_TAXABLE", name: "Non Taxable", rate_pct: 0, applies_to: "NONE", is_non_taxable: true }
  ];
  venueTaxBuckets = nextBuckets;
  localStorage.setItem("carbon_pos_tax_buckets_" + venueKey, JSON.stringify(nextBuckets));
  if (typeof showCarbonToast === "function") {
    showCarbonToast("Venue tax rate updated to " + cleanRate + "%.", "success");
  }
  return nextBuckets;
}
window.setVenueTaxRate = setVenueTaxRate;
let activeOwnerSubSkin = "ALL";
        function computeDynamicTicketTax(subtotalAmt, linesArr) {
  const sub = Math.max(0, Number(subtotalAmt || 0));
  const buckets = (Array.isArray(venueTaxBuckets) && venueTaxBuckets.length) ? venueTaxBuckets : DEFAULT_TAX_BUCKETS;
  const items = Array.isArray(linesArr) ? linesArr.filter(function(i) { return i && !i.voided; }) : [];
  const nonTaxableRatio = items.length > 0
    ? (items.filter(function(i) { return Boolean(i.is_non_taxable) || String(i.category || "").toUpperCase().indexOf("NON_TAX") !== -1; })
        .reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0) /
       Math.max(0.01, items.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0)))
    : 0;
  const taxableBase = Math.max(0, Number((sub * (1 - Math.min(1, nonTaxableRatio))).toFixed(2)));
  const nonTaxableBase = Math.max(0, Number((sub - taxableBase).toFixed(2)));

  let totalTax = 0;
  const lines = buckets.map(function(b) {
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

  return {
    totalTax: totalTax,
    taxableAmount: taxableBase,
    nonTaxableAmount: nonTaxableBase,
    lines: lines
  };
}
        const SUPABASE_URL = "https://ruvyxmpokjdzkagbltac.supabase.co";
    const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ1dnl4bXBva2pkemthZ2JsdGFjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4NzMyNjQsImV4cCI6MjExMDQ0OTI2NH0.boILrcxFURxXBL6zvWgTaMZHFkO8QmfUMq2X1B1XugQ";

    // Dynamic Venue Resolution: ?venue= / ?venue_id= / ?v= (ignores numeric cache-busters, scrubs legacy ELEVEN11_ATL)
const _params = new URLSearchParams(window.location.search);
const _rawV = _params.get("v");
const _safeV = _rawV && !/^\d+(\.\d+)*$/.test(_rawV.trim()) ? _rawV.trim() : null;
const _rawUrlVenue = (_params.get("venue") || _params.get("venue_id") || _safeV || "").trim();
const _rawStoredVenue = (localStorage.getItem("carbon_pos_venue_code") || localStorage.getItem("rehg_pos_venue_id") || "").trim();

const _resolvedRaw = (_rawUrlVenue || _rawStoredVenue || "CARBON_HQ").toUpperCase();
const VENUE_CODE = _resolvedRaw === "ELEVEN11_ATL" ? "CARBON_HQ" : _resolvedRaw;
localStorage.setItem("carbon_pos_venue_code", VENUE_CODE);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARBON_HQ_UUID = "11111111-1111-1111-1111-111111111111";
let VENUE_ID = UUID_REGEX.test(VENUE_CODE)
  ? VENUE_CODE
  : (localStorage.getItem("carbon_pos_venue_uuid_" + VENUE_CODE) || (VENUE_CODE === "CARBON_HQ" ? CARBON_HQ_UUID : null));
    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        async function saveVenueCategoryAndTaxConfig(configObj) {
  if (!isCurrentUserMgmt()) {
    return showCarbonToast("Manager / Owner permission required to update venue categories or tax config.", "error");
  }
  if (!UUID_REGEX.test(String(VENUE_ID || ""))) await resolveVenueUuidSafe();
  const nextCats = Array.isArray(configObj && configObj.custom_categories) ? configObj.custom_categories : customVenueCategories;
  const nextTax = Array.isArray(configObj && configObj.tax_buckets) ? configObj.tax_buckets : venueTaxBuckets;
  customVenueCategories = nextCats;
  venueTaxBuckets = nextTax;
  try {
    localStorage.setItem("carbon_custom_cats_" + VENUE_CODE, JSON.stringify(customVenueCategories));
    localStorage.setItem("carbon_pos_tax_buckets_" + VENUE_CODE, JSON.stringify(venueTaxBuckets));
  } catch (_) {}
  if (UUID_REGEX.test(String(VENUE_ID || ""))) {
    await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
      custom_categories: customVenueCategories,
      tax_buckets: venueTaxBuckets,
      updated_at: new Date().toISOString()
    });
  }
  if (typeof renderMenuGrid === "function") renderMenuGrid();
  if (typeof renderMenuSubgroupFilterBar === "function") renderMenuSubgroupFilterBar();
  await emitCarbonSuiteSyncEvent("VENUE_TAX_AND_CATEGORY_UPDATED", {
    custom_categories_count: customVenueCategories.length,
    tax_buckets_count: venueTaxBuckets.length
  });
  showCarbonToast("Saved venue categories, sub-groups & tax rates.", "ok");
}
        function normalizeTaxBucketsFromVenue(vRec) {
  if (vRec && Array.isArray(vRec.tax_buckets) && vRec.tax_buckets.length) {
    return vRec.tax_buckets.map(function(tb, idx) {
      return {
        id: tb.id || ("TAX_" + (idx + 1)),
        name: String(tb.name || tb.label || ("Tax Rate " + (idx + 1))).trim(),
        rate_pct: Number(tb.rate_pct !== undefined ? tb.rate_pct : (tb.rate || 0)) || 0,
        is_non_taxable: Boolean(tb.is_non_taxable)
      };
    });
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
        function getCategoryBucketMapping(catName, itemOrSubgroup) {
  const cUpper = String(catName || "").toUpperCase();
  const subUpper = String((itemOrSubgroup && (itemOrSubgroup.subgroup_name || itemOrSubgroup.sub_skin || itemOrSubgroup.subcategory)) || "").toUpperCase();
  const custom = (customVenueCategories || []).find(function(c) {
    return String(c.code || c.name || "").toUpperCase() === cUpper || String(c.name || "").toUpperCase() === cUpper;
  });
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
         naItems.forEach(function(item) {
          const disabled = Boolean(item.is_86d);
          const btn = document.createElement("button");
          btn.disabled = disabled;
          btn.onclick = function() { addItemToTicket(item); };
          btn.className = disabled
            ? "p-4 rounded-xl bg-slate-950 border border-rose-900/50 opacity-50 text-left cursor-not-allowed"
            : "p-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-teal-400 text-left transition flex flex-col justify-between";
          btn.innerHTML = '<div><div class="text-[10px] font-bold uppercase text-teal-300">' + escHtml(item.subcategory || item.category || "NA_BEV") + '</div>' +
            '<div class="text-sm font-black text-white mt-1">' + escHtml(item.name) + '</div></div>' +
            '<div class="mt-3 text-base font-black text-emerald-400">' + fmt(item.price || 0) + '</div>';
          grid.appendChild(btn);
        });
        return;
      }
 subItems.forEach(function(item) {
          const disabled = Boolean(item.is_86d);
          const isFood = isFoodMenuItem(item);
          const btn = document.createElement("button");
          btn.disabled = disabled;
          btn.onclick = function() { addItemToTicket(item); };
          btn.className = disabled
            ? "p-4 rounded-xl bg-slate-950 border border-rose-900/50 opacity-50 text-left cursor-not-allowed"
            : "p-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition flex flex-col justify-between";
          btn.innerHTML = '<div><div class="text-[10px] font-bold uppercase text-sky-300">' + escHtml(item.subcategory || item.category || "") + '</div>' +
            '<div class="text-sm font-black text-white mt-1">' + escHtml(item.name) + '</div></div>' +
            '<div class="mt-3 flex items-baseline justify-between"><span class="text-base font-black text-emerald-400">' + fmt(item.price || 0) + '</span>' +
            '<span class="text-[9px] font-mono text-slate-500">' + (isFood ? "→ KITCHEN KDS" : "→ BAR KDS") + '</span></div>';
          grid.appendChild(btn);
        });
      }
    };
const _matrixRowsHtml = (_matrixCfg.matrixRows || [])
    .filter(function(r) { return r && r.enabled !== false; })
    .map(function(r) {
      const val = r.value !== undefined ? Number(r.value) : _metricMap[r.key];
      const formatted = r.key === "closed_checks" || r.key === "guest_count" || r.key === "no_sales_count"
        ? String(val !== undefined ? val : 0)
        : fmt(val !== undefined ? val : 0);
      return '<div class="zt-row"><span>' + escHtml(r.label) + ':</span><span>' + formatted + '</span></div>';
    })
    .join("");
  const _customItemsHtml = (_matrixCfg.customItems || [])
    .filter(function(i) { return i && i.enabled !== false; })
    .map(function(i) {
      return '<div class="zt-row"><span>' + escHtml(i.label) + ':</span><span>' + fmt(Number(i.amount || 0)) + '</span></div>';
    })
    .join("");
  const _customCatsHtml = (_matrixCfg.customCategories || [])
    .filter(function(c) { return c && c.enabled !== false; })
    .map(function(c) {
      return '<div class="zt-row"><span>' + escHtml(c.label) + ':</span><span>' + fmt(Number(_customCatTotals[c.id] || 0)) + '</span></div>';
    })
    .join("");

      const root = document.getElementById("thermal-ztape-print-root");
      if (!root) return;
      const vName = (venueRecord && venueRecord.name) ? venueRecord.name : VENUE_CODE;

      root.innerHTML =
        '<div class="zt-center zt-bold">' + escHtml(vName) + '</div>' +
        '<div class="zt-center zt-bold">SHIFT CASH-OUT REPORT</div>' +
        '<div class="zt-center">Staff: ' + escHtml(currentUser.full_name) + ' (' + escHtml(getNormalizedRole(currentUser)) + ')</div>' +
        '<div class="zt-center">' + escHtml(new Date().toLocaleString()) + '</div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row zt-bold"><span>Total Revenue:</span><span>' + fmt(totalRevenue) + '</span></div>' +
        '<div class="zt-row"><span>Gross Sales:</span><span>' + fmt(grossSales) + '</span></div>' +
        '<div class="zt-row"><span>Net Sales:</span><span>' + fmt(netSales) + '</span></div>' +
        '<div class="zt-row"><span>Tax Collected:</span><span>' + fmt(taxCollected) + '</span></div>' +
        '<div class="zt-row"><span>Gratuity:</span><span>' + fmt(gratuityTotal) + '</span></div>' +
        '<div class="zt-row"><span>Service Fees:</span><span>' + fmt(serviceFeesTotal) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row"><span>Food Sales:</span><span>' + fmt(foodSales) + '</span></div>' +
        '<div class="zt-row"><span>Bar Sales:</span><span>' + fmt(barSales) + '</span></div>' +
        '<div class="zt-row"><span>Bottle Service Sales:</span><span>' + fmt(bottleServiceSales) + '</span></div>' +
        '<div class="zt-row"><span>Hookah Sales:</span><span>' + fmt(hookahSales) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row"><span>Closed Checks:</span><span>' + closedMine.length + '</span></div>' +
        '<div class="zt-row"><span>Guest Count:</span><span>' + guestCount + '</span></div>' +
        '<div class="zt-row"><span>Comps:</span><span>' + fmt(compsTotal) + '</span></div>' +
        '<div class="zt-row"><span>Voids:</span><span>' + fmt(voidsTotal) + '</span></div>' +
        '<div class="zt-row"><span>No Sales:</span><span>' + noSalesCount + '</span></div>' +
        '<div class="zt-row"><span>Paid Ins:</span><span>' + fmt(paidIns) + '</span></div>' +
        '<div class="zt-row"><span>Paid Outs:</span><span>' + fmt(paidOuts) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row"><span>Cash Collected:</span><span>' + fmt(cashCollected) + '</span></div>' +
        '<div class="zt-row"><span>Credit Cards Collected:</span><span>' + fmt(creditCardsCollected) + '</span></div>' +
        '<div class="zt-row"><span>Credit Card Tips Entered:</span><span>' + fmt(ccTipsEntered) + '</span></div>' +
        '<div class="zt-row zt-bold"><span>Cash Due To The House:</span><span>' + fmt(cashDueToHouse) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-center">REHG CARBON POS • SHIFT CLOSEOUT</div>';
  const _plainReport = [
      "REHG CARBON SHIFT / Z-REPORT (" + _bizDate + ")",
      "Staff: " + _staffLabel,
      "Net Sales: " + fmt(netSales),
      "Tax Collected: " + fmt(taxCollected),
      "Gratuity: " + fmt(gratuityTotal),
      "Service Fees: " + fmt(serviceFeeTotal),
      "Paid Ins: " + fmt(paidIns),
      "Paid Outs: " + fmt(paidOuts),
      "Cash Collected: " + fmt(cashCollected),
      "Credit Cards Collected: " + fmt(creditCardsCollected),
      "CC Tips Entered: " + fmt(ccTipsEntered),
      "Cash Due To The House: " + fmt(cashDueToHouse),
      "Total Revenue: " + fmt(totalRevenue)
    ].join("\n");
    await sendCarbonReportEmail({
      subject: "REHG Carbon Shift Report - " + _staffLabel + " (" + _bizDate + ")",
      textBody: _plainReport,
      htmlBody: typeof html === "string" ? html : "",
      summary: _summaryObj
    });
  }
  window.print();
    }
    showCarbonToast("🍾 Seated " + guestName + " at " + seatName + " (" + fmt(depositAmt) + " Feeder Deposit Credited)!", "ok");
    }
 if (activeRes) {
            const dep = Number(activeRes.deposit_amount || activeRes.prepaid_deposit || activeRes.amount_paid || 0);
            const gName = activeRes.guest_name || activeRes.customer_name || "VIP Booking";
            return '<div class="p-3 rounded-2xl bg-purple-950/50 border-2 border-purple-400 space-y-2 text-left shadow-lg">' +
              '<div class="flex items-center justify-between text-[10px] font-black text-purple-200 uppercase"><span>🟣 RESERVED</span><span>Dep: ' + fmt(dep) + '</span></div>' +
              '<div class="text-xs font-black text-white">' + escHtml(seatName) + ' • ' + escHtml(gName) + '</div>' +
              '<select id="vip-assign-staff-' + activeRes.id + '" class="w-full bg-slate-900 border border-purple-500/40 rounded-lg px-2 py-1 text-[10px] text-white font-bold">' +
                (staffOpts || '<option value="">Assign Server/VIP Host</option>') +
              '</select>' +
              '<button type="button" onclick="seatFeederVipReservation(\'' + activeRes.id + '\', \'' + seatName.replace(/'/g, "\\'") + '\')" class="w-full py-1.5 rounded-lg bg-purple-400 hover:bg-purple-300 text-slate-950 text-[10px] font-black uppercase">🍾 Seat & Credit Deposit</button>' +
            '</div>';
          }
function openFormattedZTapeMailtoFallback(snap, recipientsArr) {
      if (!snap) return;
      const toStr = (recipientsArr && recipientsArr.length) ? recipientsArr.join(",") : "Mricks@rehgexec.com";
      const vName = (venueRecord && venueRecord.name) ? venueRecord.name : VENUE_CODE;
      const subj = "[REHG CARBON Z-TAPE] " + vName + " • " + snap.business_date + " (Net: " + fmt(snap.net_sales) + ")";
      const bodyLines = [
        "REHG CARBON™ NIGHTLY Z-TAPE & MOD RED BOOK",
        "Venue: " + vName + " (" + VENUE_CODE + ")",
        "Business Date: " + snap.business_date,
        "----------------------------------------",
        "Gross Sales: " + fmt(snap.gross_sales),
        "Comps / Discounts: -" + fmt(snap.comps_total),
        "Net Sales: " + fmt(snap.net_sales),
        "Sales Tax: " + fmt(snap.tax_collected),
        "Auto-Gratuity: " + fmt(snap.auto_grat_total),
        "CC / App Tips: " + fmt(snap.cc_tips_total),
        "Total Settled Receipts: " + fmt(snap.total_settled_receipts),
        "----------------------------------------",
        "Card Direct: " + fmt(snap.card_tender_total),
        "Cash Direct: " + fmt(snap.cash_tender_total),
        "Split Tender: " + fmt(snap.split_tender_total),
        "House Accounts: " + fmt(snap.house_account_tender_total),
        "Gift Cards: " + fmt(snap.gift_card_tender_total),
        "Delivery Apps: " + fmt(snap.delivery_apps_tender_total),
        "Expected Drawer Cash Due: " + fmt(snap.expected_cash_due),
        "----------------------------------------",
        "Bar COGS %: " + snap.bar_cogs_pct.toFixed(1) + "% | Food COGS %: " + snap.food_cogs_pct.toFixed(1) + "%",
        "Labor %: " + snap.labor_pct.toFixed(1) + "% | Prime Cost %: " + snap.prime_cost_pct.toFixed(1) + "%",
        "Closed Checks: " + snap.closed_checks_count + " | Open Tabs: " + snap.open_tabs_count + " | No-Sales: " + snap.no_sale_count
      ];
      window.location.href = "mailto:" + encodeURIComponent(toStr) + "?subject=" + encodeURIComponent(subj) + "&body=" + encodeURIComponent(bodyLines.join("\n"));
    }
   const summaryLines = [
        "Z-REPORT CLOSEOUT — " + zData.venue_name + " (" + zData.venue_code + ")",
        "Generated: " + new Date(zData.generated_at).toLocaleString(),
        "Total Revenue: " + fmt(zData.total_revenue),
        "Gross Sales: " + fmt(zData.gross_sales) + " | Net Sales: " + fmt(zData.net_sales) + " | Tax: " + fmt(zData.tax_collected),
        "Food: " + fmt(zData.food_sales) + " | Bar: " + fmt(zData.bar_sales) + " | Bottle Service: " + fmt(zData.bottle_service_sales) + " | Hookah: " + fmt(zData.hookah_sales),
        "Closed Checks: " + zData.closed_checks_count + " | Guests: " + zData.guest_count + " | No Sales: " + zData.no_sales,
        "Comps: " + fmt(zData.comps) + " | Voids: " + fmt(zData.voids) + " | Paid Ins: " + fmt(zData.paid_ins) + " | Paid Outs: " + fmt(zData.paid_outs),
        "Cash: " + fmt(zData.cash_collected) + " | Cards: " + fmt(zData.credit_cards_collected) + " | CC Tips: " + fmt(zData.credit_card_tips_entered),
        "Gratuity: " + fmt(zData.gratuity) + " | Service Fees: " + fmt(zData.service_fees) + " | Cash Due To House: " + fmt(zData.cash_due_to_house)
      ].join("\n");

     root.innerHTML =
        '<div class="zt-center zt-bold">' + escHtml(vName) + '</div>' +
        '<div class="zt-center">DUPLICATE GUEST RECEIPT</div>' +
        '<div class="zt-center">Check: ' + escHtml(ord.tab_name || ord.id) + '</div>' +
        '<div class="zt-center">Server: ' + escHtml(ord.staff_name || "Staff") + '</div>' +
        '<div class="zt-divider"></div>' +
        linesHtml +
        '<div class="zt-divider"></div>' +
        (Number(ord.discount_amount || 0) > 0 ? '<div class="zt-row"><span>Discount:</span><span>-' + fmt(ord.discount_amount) + '</span></div>' : '') +
        '<div class="zt-row"><span>Subtotal:</span><span>' + fmt(ord.subtotal) + '</span></div>' +
        '<div class="zt-row"><span>Tax:</span><span>' + fmt(ord.tax) + '</span></div>' +
        (Number(ord.auto_grat || 0) > 0 ? '<div class="zt-row"><span>Auto-Grat:</span><span>' + fmt(ord.auto_grat) + '</span></div>' : '') +
        (Number(ord.cc_tip || 0) > 0 ? '<div class="zt-row"><span>Tip:</span><span>' + fmt(ord.cc_tip) + '</span></div>' : '') +
        '<div class="zt-row zt-bold"><span>TOTAL PAID (' + escHtml(ord.payment_method || "CARD") + '):</span><span>' + fmt(Number(ord.total_amount || 0) + Number(ord.cc_tip || 0)) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-center">Thank You!</div>';
      window.print();
    }

    function reprintClosedCheckReceipt(orderId) {
      const ord = recentClosedChecksList.find(function(o) { return String(o.id) === String(orderId); });
      if (!ord) return;
      const root = document.getElementById("thermal-ztape-print-root");
      const vName = (venueRecord && venueRecord.name) ? venueRecord.name : ("REHG CARBON • " + VENUE_CODE);
      const linesHtml = (Array.isArray(ord.items) ? ord.items : []).filter(function(i) { return !i.voided; }).map(function(i) {
        const q = Number(i.qty || 1);
        return '<div class="zt-row"><span>' + q + "x " + escHtml(i.name) + '</span><span>' + fmt(Number(i.price || 0) * q) + '</span></div>';
      }).join("");
    function getCurrentBillingCycleKey() {
      const d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    }
         await safeUpdateWithColumnFallback("house_accounts", "id", acct.id, {
          current_cycle_spent: projected,
          billing_cycle_ym: getCurrentBillingCycleKey(),
          updated_at: new Date().toISOString()
        });
        acct.current_cycle_spent = projected;
        renderHouseAccountsUi();

        await closeAndPushCheck({
          gateway: "HOUSE_ACCOUNT_LEDGER",
          entry_mode: "HOUSE_ACCOUNT",
          auth_ref: "HA-" + acct.client_name.replace(/\s+/g, "_").toUpperCase() + "-" + String(Date.now()).slice(-5),
          house_account_id: acct.id,
          house_account_name: acct.client_name
        });
        return;
      }
 // 9. Z-REPORT GAS/WEBHOOK CORS-SAFE DISPATCH + INSTANT EMAIL CLIENT FALLBACK
    dispatchWebhookIfConfigured = async function(payloadObj) {
      const hooks = [];
      if (venueAlertSettings) {
        if (venueAlertSettings.gas_relay_url) hooks.push(venueAlertSettings.gas_relay_url);
        const wh = venueAlertSettings.sms_webhook_url || venueAlertSettings.webhook_url;
        if (wh && !hooks.includes(wh)) hooks.push(wh);
      }
      if (!hooks.length) return false;
      let okAny = false;
      const bodyStr = JSON.stringify(payloadObj);
      for (const h of hooks) {
        try {
          await fetch(h, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: bodyStr
          });
          okAny = true;
        } catch (e) {
          console.warn("Relay dispatch warning:", e);
        }
      }
      return okAny;
    };
    if (typeof dispatchWebhookIfConfigured === "function") {
        await dispatchWebhookIfConfigured({
          event: "NIGHTLY_Z_REPORT_CLOSEOUT",
          recipients: recipients,
          z_report: zData,
          csv: "Metric,Value\n" + csvRows,
          summary_text: summaryLines
        });
      }

      if (recipients.length) {
        const subject = encodeURIComponent("Z-Report Closeout — " + zData.venue_name + " (" + toLocalIsoDateStr(new Date()) + ")");
        const body = encodeURIComponent(summaryLines + "\n\n--- CSV DATA ---\nMetric,Value\n" + csvRows);
        window.open("mailto:" + encodeURIComponent(recipients.join(",")) + "?subject=" + subject + "&body=" + body, "_blank");
        showCarbonToast("📧 Z-Report prepared & dispatched to " + recipients.join(", "), "ok");
      } else {
        showCarbonToast("📊 Expanded Z-Report generated for closeout (add recipients in Z-Report Emails for auto-email).", "warn");
      }
    }
  // Ring-time telemetry sync to Carbon Apps when items are rung or held
    const _cp3OrigAddTicket = addItemToTicket;
    addItemToTicket = async function(item) {
      await _cp3OrigAddTicket(item);
      if (ringSyncDebounceTimer) clearTimeout(ringSyncDebounceTimer);
      ringSyncDebounceTimer = setTimeout(function() {
        syncDigitalFootprintSnapshot("ITEM_RUNG_LIVE");
      }, 1200);
    };

    const _cp3OrigHoldTab = holdOpenTab;
    holdOpenTab = async function() {
      const snapshotItems = JSON.parse(JSON.stringify((ticket || []).filter(function(i) { return !i.sent_to_prep && !i.voided; })));
      const res = await _cp3OrigHoldTab();
      if (snapshotItems.length) {
        await syncDigitalFootprintSnapshot("TAB_HELD_TO_KDS");
      }
      return res;
    };
  <!-- ========================================================================= -->
<!-- CARBON TROJAN ENERGIZER — DAY-ONE SILENT CAPTURE & ENTITLEMENT GATE     -->
<!-- ========================================================================= -->
<script>
(function () {
  if (window.CarbonTrojanEnergizer) return;

  const OUTBOX_KEY = 'carbon_silent_outbox_v1';
  const seenKeys = new Set();
  let syncTimer = null;

  function resolveVenueId() {
    if (typeof state !== 'undefined' && state) {
      const v = state.venueId || state.venue_id;
      if (v && String(v).trim().length >= 3) {
        return String(v).trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
      }
    }
    const storedKeys = [
      'rehg_bar_venue_id',
      'rehg_loss_venue_id',
      'rehg_feeder_venue_id',
      'rehg_kitchen_venue_id',
      'rehg_pos_venue_id'
    ];
    for (const k of storedKeys) {
      const raw = localStorage.getItem(k);
      if (raw && raw.trim().length >= 3) {
        return raw.trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
      }
    }
    return 'CARBON_HQ';
  }  window.CarbonTrojanEnergizer = {
    getVenueId: resolveVenueId,
    recordSilentEvent: recordSilentEvent,
    getModuleEntitlements: getModuleEntitlements,
    energizeClosedCheck: energizeClosedCheck,
    energize: triggerLocalRefresh,
    flushOutbox: flushOutbox
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      flushOutbox();
      installRealtimeListeners();
    });
  } else {
    flushOutbox();
    installRealtimeListeners();
  }
})();
    const _c2OrigCloseAndPush = closeAndPushCheck;
    closeAndPushCheck = async function(paymentMeta) {
      const chkNum = await ensureAllocatedCheckNumber();
      if (activeOpenTabId && chkNum >= 1001) {
        await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, { check_number: chkNum });
      }
      const res = await _c2OrigCloseAndPush(paymentMeta);
      currentTicketCheckNumber = null;
      updateTicketCheckNumberBadge();
      if (window.CarbonTrojanEnergizer && typeof window.CarbonTrojanEnergizer.energizeClosedCheck === 'function') {
      const closedItems = typeof getActiveTicketItems === 'function' ? getActiveTicketItems() : [];
      const closedTotals = typeof getTicketTotals === 'function' ? getTicketTotals() : {};
      await window.CarbonTrojanEnergizer.energizeClosedCheck(
        {
          id: activeOpenTabId || null,
          check_number: chkNum || null,
          table_code: (typeof activeTableCode !== 'undefined' && activeTableCode) || null,
          subtotal: closedTotals.subtotal,
          tax_amount: closedTotals.tax,
          total_amount: closedTotals.total,
          total_retail: closedTotals.total,
          guest_count_stated: (typeof guestCountStated !== 'undefined' && guestCountStated) || 1,
          items: closedItems
        },
        closedItems
      );
    }
      return res;
    };
  async function recordSilentEvent(eventType, refId, payload) {
    const venueId = resolveVenueId();
    const entry = {
      venue_id: venueId,
      source_app: (document.title || 'CARBON_APP').slice(0, 48),
      event_type: String(eventType || 'TELEMETRY'),
      ref_id: refId ? String(refId) : null,
      payload: payload || {},
      created_at: new Date().toISOString()
    };
 async function energizeClosedCheck(orderInput, itemsInput) {
    const venueId = resolveVenueId();
    const sb = resolveDbClient();
    const nowIso = new Date().toISOString();
    const rawItems = Array.isArray(itemsInput)
      ? itemsInput
      : (Array.isArray(orderInput && orderInput.items) ? orderInput.items : []);
    const menuItems = (typeof state !== 'undefined' && Array.isArray(state.menuItems)) ? state.menuItems : [];

    let liquorCount = 0;
    let sodaWaterCount = 0;
    let computedSubtotal = 0;

    const lineRows = rawItems.map(function (it) {
      const qty = Math.max(1, Number(it.qty || it.quantity || 1));
      const unitPrice = Number(it.unit_price != null ? it.unit_price : (it.price != null ? it.price : 0)) || 0;
      const lineTotal = Number(it.line_total != null ? it.line_total : (it.total_price != null ? it.total_price : unitPrice * qty)) || 0;
      const unitCost = Number(it.unit_cost != null ? it.unit_cost : (it.cost != null ? it.cost : 0)) || 0;
      const info = classifyItem(it, menuItems);

      computedSubtotal += lineTotal;
      if (!info.isFood) liquorCount += qty;
      if (info.isSodaWater) sodaWaterCount += qty;

      return {
        venue_id: venueId,
        order_id: (orderInput && (orderInput.id || orderInput.order_id)) || null,
        item_name: String(it.name || it.item_name || 'POS Item'),
        category_bucket: info.bucket,
        screen_target: info.screenTarget,
        quantity: qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        unit_cost: unitCost,
        is_vip_bottle: info.isVip,
        order_mode: String((orderInput && (orderInput.order_mode || orderInput.dining_option)) || 'DINE_IN').toUpperCase(),
        created_at: nowIso
      };
    });
       function installRealtimeListeners() {
    const sb = resolveDbClient();
    if (!sb || typeof sb.channel !== 'function') return;
    const venueId = resolveVenueId();
    const safePath = (window.location.pathname || 'app').replace(/[^a-zA-Z0-9]/g, '');
    const channelName = `carbon-trojan-${venueId}-${safePath}`;

    try {
      sb.channel(channelName)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, p => triggerLocalRefresh(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, p => triggerLocalRefresh(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, p => triggerLocalRefresh(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'governance_audits' }, p => triggerLocalRefresh(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'venue_module_entitlements' }, p => triggerLocalRefresh(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'venue_silent_telemetry_events' }, p => triggerLocalRefresh(p))
        .subscribe();
    } catch (_e) {}
  }
  async function getModuleEntitlements() {
    const venueId = resolveVenueId();
    const sb = resolveDbClient();
    const baseState = {
      venue_id: venueId,
      bar_enabled: false,
      kitchen_enabled: false,
      loss_enabled: false,
      feeder_enabled: false,
      plan_tier: 'POS_CORE_DAY1'
    };
    if (!sb) return baseState;

    try {
      const { data, error } = await sb
        .from('venue_module_entitlements')
        .select('*')
        .eq('venue_id', venueId)
        .maybeSingle();
      if (!error && data) return Object.assign({}, baseState, data);
    } catch (_e) {}
    return baseState;
  }
 function resolveDbClient() {
    if (typeof state !== 'undefined' && state) {
      if (state.sbClient) return state.sbClient;
      if (state.sb) return state.sb;
    }
    if (typeof db !== 'undefined' && db) return db;
    return null;
  }
     const sb = resolveDbClient();
    if (!sb) {
      const q = readOutbox();
      q.push(entry);
      writeOutbox(q);
      return;
    }

    try {
      const { error } = await sb.from('venue_silent_telemetry_events').insert([entry]);
      if (error) {
        const q = readOutbox();
        q.push(entry);
        writeOutbox(q);
      }
    } catch (_e) {
      const q = readOutbox();
      q.push(entry);
      writeOutbox(q);
    }
  }
  async function flushOutbox() {
    const sb = resolveDbClient();
    if (!sb) return;
    const queue = readOutbox();
    if (!queue.length) return;

    const retryRows = [];
    for (const row of queue) {
      try {
        const { error } = await sb.from('venue_silent_telemetry_events').insert([row]);
        if (error) retryRows.push(row);
      } catch (_e) {
        retryRows.push(row);
      }
    }
    writeOutbox(retryRows);
  }
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(async function () {
      await flushOutbox();
      try {
        if (typeof refreshAllData === 'function') await refreshAllData(false);
        else if (typeof refreshAllTelemetry === 'function') await refreshAllTelemetry(false);
        else if (typeof rehydrateMenuAndModifiersLive === 'function') await rehydrateMenuAndModifiersLive();

        if (typeof renderAllViews === 'function') renderAllViews();
        if (typeof renderAllForensicViews === 'function') renderAllForensicViews();
        if (typeof renderAllTabs === 'function') renderAllTabs();
        if (typeof computeAndRenderAll === 'function') computeAndRenderAll();
      } catch (_err) {}

      try {
        window.dispatchEvent(new CustomEvent('carbon:energized', { detail: meta || {} }));
      } catch (_e) {}
    }, 150);
  }
    await recordSilentEvent('CHECK_CLOSED', savedOrderId, {
      order: orderPayload,
      items: lineRows
    });
    triggerLocalRefresh({ type: 'CHECK_CLOSED', id: savedOrderId, order: orderPayload });
  }
   const subEl = document.getElementById("venue-subtitle");
      if (subEl) subEl.textContent = vName + " • Guardrails: " + barTgt + "% Bar / " + foodTgt + "% Food";
      applyDynamicVenueLogo();


 
    
