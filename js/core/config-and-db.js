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
