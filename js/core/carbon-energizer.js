(function () {
  if (window.CarbonTrojanEnergizer && window.CarbonTrojanEnergizer._unifiedBus) return;

  const OUTBOX_KEY = "carbon_silent_outbox_v1";
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const seenEvents = new Map();
  let syncTimer = null;
  let busChannel = null;
  let busVenueKey = "";

  function isUuid(v) {
    return UUID_RE.test(String(v || "").trim());
  }

  function sanitizeSlug(v) {
    return String(v || "").trim().replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
  }

  function resolveVenueId() {
    if (typeof VENUE_ID !== "undefined" && isUuid(VENUE_ID)) {
      return String(VENUE_ID).trim().toLowerCase();
    }
    if (typeof state !== "undefined" && state) {
      for (const cand of [
        state.activeVenueUuid,
        state.resolvedVenueUuid,
        state.venueId,
        state.venue_id
      ]) {
        if (isUuid(cand)) return String(cand).trim().toLowerCase();
      }
      const slugCand = sanitizeSlug(state.venueId || state.venue_id || state.venueSlug);
      if (slugCand.length >= 3) return slugCand;
    }
    for (const k of [
      "carbon_active_venue_uuid",
      "rehg_bar_venue_uuid",
      "carbon_loss_venue_uuid"
    ]) {
      const raw = localStorage.getItem(k);
      if (raw && isUuid(raw)) return String(raw).trim().toLowerCase();
    }
    for (const k of [
      "carbon_pos_venue_code",
      "rehg_loss_venue_id",
      "carbon_loss_venue_id",
      "rehg_feeder_venue_id",
      "rehg_kitchen_venue_id",
      "rehg_pos_venue_id"
    ]) {
      const raw = localStorage.getItem(k);
      const clean = sanitizeSlug(raw);
      if (clean.length >= 3) return clean;
    }
    return "CARBON_HQ";
  }

  function resolveVenueCode() {
    if (typeof VENUE_CODE !== "undefined" && String(VENUE_CODE || "").trim()) {
      return sanitizeSlug(VENUE_CODE);
    }
    for (const k of ["carbon_pos_venue_code", "rehg_loss_venue_id", "rehg_pos_venue_id"]) {
      const clean = sanitizeSlug(localStorage.getItem(k));
      if (clean) return clean;
    }
    return "CARBON_HQ";
  }

  function resolveDbClient() {
    if (typeof db !== "undefined" && db) return db;
    if (typeof state !== "undefined" && state) {
      if (state.sbClient) return state.sbClient;
      if (state.sb) return state.sb;
    }
    return null;
  }

  function readOutbox() {
    try {
      const parsed = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function writeOutbox(rows) {
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(rows.slice(-300)));
    } catch (_e) {}
  }

  async function flushOutbox() {
    const sb = resolveDbClient();
    const venueKey = resolveVenueId();
    if (!sb || !venueKey) return;
    const queue = readOutbox();
    if (!queue.length) return;

    const retry = [];
    for (const row of queue) {
      const item = Object.assign({}, row, {
        venue_id: isUuid(row.venue_id) ? String(row.venue_id).toLowerCase() : venueKey
      });
      try {
        const { error } = await sb.from("venue_silent_telemetry_events").insert([item]);
        if (error) retry.push(item);
      } catch (_e) {
        retry.push(item);
      }
    }
    writeOutbox(retry);
  }

  async function recordSilentEvent(eventType, refId, payload) {
    const venueKey = resolveVenueId();
    const venueCode = resolveVenueCode();
    const entry = {
      venue_id: venueKey || venueCode,
      source_app: "CARBON_POS",
      event_type: String(eventType || "TELEMETRY"),
      ref_id: refId != null ? String(refId) : null,
      payload: Object.assign({ venue_code: venueCode }, payload || {}),
      created_at: new Date().toISOString()
    };

    const sb = resolveDbClient();
    if (!sb || !venueKey) {
      const q = readOutbox();
      q.push(entry);
      writeOutbox(q);
      return;
    }

    try {
      const { error } = await sb.from("venue_silent_telemetry_events").insert([entry]);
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

  async function getModuleEntitlements() {
    const venueKey = resolveVenueId();
    const sb = resolveDbClient();
    const base = {
      venue_id: venueKey,
      bar_enabled: false,
      kitchen_enabled: false,
      loss_enabled: false,
      feeder_enabled: false,
      portal_enabled: false,
      push_enabled: false
    };
    if (!sb || !isUuid(venueKey)) return base;

    try {
      const { data } = await sb
        .from("venue_entitlements")
        .select("*")
        .eq("venue_id", venueKey)
        .maybeSingle();
      if (data && typeof normalizeEntitlementMap === "function") {
        const norm = normalizeEntitlementMap(data);
        return Object.assign({}, base, data, {
          bar_enabled: norm.bar,
          kitchen_enabled: norm.kitchen,
          loss_enabled: norm.loss,
          feeder_enabled: norm.feeder,
          portal_enabled: norm.portal,
          push_enabled: norm.push
        });
      }
      if (data) return Object.assign({}, base, data);
    } catch (_e) {}
    return base;
  }

  function detectDaypart(isoStr) {
    const dt = isoStr ? new Date(isoStr) : new Date();
    const hr = isNaN(dt.getTime()) ? new Date().getHours() : dt.getHours();
    if (hr >= 6 && hr < 16) return "AM_LUNCH";
    if (hr >= 16 && hr < 22) return "PM_DINNER";
    return "LATE_VIP";
  }

  function classifyItem(item, menuList) {
    const name = String((item && (item.name || item.item_name)) || "").trim();
    const upper = name.toUpperCase();
    const match = (menuList || []).find(
      (m) => String((m && (m.name || m.item_name)) || "").trim().toUpperCase() === upper
    );
    const rawCat = String(
      (item && (item.category || item.category_bucket)) ||
        (match && (match.category || match.category_bucket)) ||
        ""
    ).toUpperCase();
    const isFood =
      typeof isFoodMenuItem === "function"
        ? isFoodMenuItem({
            department: item && item.department,
            category: rawCat,
            kds_station: item && item.kds_station
          })
        : /FOOD|KITCHEN|ENTREE|PROTEIN|SEAFOOD|BITE/.test(rawCat);
    const isVip = Boolean(item && item.is_vip_bottle) || /VIP|BOTTLE/.test(rawCat);
    const isSodaWater = !isFood && /SODA|WATER|TONIC|CLUB/.test(upper);

    let bucket = "WELL_SPIRITS";
    if (isFood) bucket = /LOUNGE|BITE|APP/.test(rawCat) ? "LOUNGE_BITES" : "PRIME_PROTEINS";
    else if (isVip) bucket = "VIP_BOTTLE_SERVICE";
    else if (/BEER|DRAFT|LAGER|IPA/.test(rawCat)) bucket = "DRAFT_PACKAGED_BEER";
    else if (/WINE|CHAMP/.test(rawCat)) bucket = "WINE_CHAMPAGNE";
    else if (/COCKTAIL|CRAFT/.test(rawCat)) bucket = "CRAFT_COCKTAILS";

    return {
      isFood,
      isVip,
      isSodaWater,
      bucket,
      screenTarget: isFood
        ? bucket === "LOUNGE_BITES"
          ? "SPEED_SCREEN"
          : "FOOD_SCREEN"
        : "SPEED_SCREEN"
    };
  }

  function shouldSkipDuplicate(dedupKey) {
    if (!dedupKey) return false;
    const now = Date.now();
    const prev = seenEvents.get(dedupKey);
    if (prev && now - prev < 2500) return true;
    seenEvents.set(dedupKey, now);
    if (seenEvents.size > 800) {
      const oldest = seenEvents.keys().next().value;
      seenEvents.delete(oldest);
    }
    return false;
  }

  function runModuleRefreshHooks(moduleKey) {
    const mod = String(moduleKey || "").trim().toUpperCase();
    const hooksByMod = {
      BAR: [
        "renderBarModulePanel",
        "refreshBarEngineView",
        "loadBarGuardrails",
        "renderAllViews"
      ],
      KITCHEN: [
        "renderKitchenModulePanel",
        "refreshKitchenEngineView",
        "loadKitchenPrepQueue",
        "computeAndRenderAll"
      ],
      FEEDER: [
        "renderFeederModulePanel",
        "refreshFeederEngineView",
        "loadFeederReservations",
        "renderAllTabs"
      ],
      LOSS: [
        "renderLossModulePanel",
        "refreshLossEngineView",
        "loadLossAudits",
        "renderAllForensicViews"
      ]
    };
    const list = mod && hooksByMod[mod] ? hooksByMod[mod] : [].concat(...Object.values(hooksByMod));
    for (const fnName of list) {
      if (typeof window[fnName] === "function") {
        window[fnName]();
      }
    }
  }

  function triggerLocalRefresh(meta, targetModule) {
    const rec = (meta && (meta.new || meta.order || meta)) || {};
    const evType = String((meta && (meta.type || meta.eventType || rec.event_type)) || "SYNC").toUpperCase();
    const refId = String((meta && meta.id) || rec.ref_id || rec.id || "");
    const updAt = String(rec.updated_at || rec.created_at || "");
    const modTag = String(targetModule || rec.module || "").trim().toUpperCase();
    if (shouldSkipDuplicate(`${modTag}:${evType}:${refId}:${updAt}`)) return;

    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      await flushOutbox();
      try {
        if (typeof syncUnifiedModuleAccess === "function") syncUnifiedModuleAccess();
        if (typeof renderPosGatedModuleCards === "function") renderPosGatedModuleCards();
        runModuleRefreshHooks(modTag);
        if (
          typeof currentActiveView !== "undefined" &&
          currentActiveView === "reports" &&
          typeof refreshCarbonReports === "function"
        ) {
          await refreshCarbonReports();
        } else if (
          typeof currentActiveView !== "undefined" &&
          currentActiveView === "engines" &&
          typeof loadExecutionEngines === "function"
        ) {
          await loadExecutionEngines();
        }
        if (typeof renderAllViews === "function") renderAllViews();
        if (typeof renderAllForensicViews === "function") renderAllForensicViews();
        if (typeof renderAllTabs === "function") renderAllTabs();
        if (typeof computeAndRenderAll === "function") computeAndRenderAll();
      } catch (_err) {}

      try {
        window.dispatchEvent(
          new CustomEvent("carbon:energized", {
            detail: Object.assign({}, meta || {}, { module: modTag || undefined })
          })
        );
      } catch (_e) {}
    }, 200);
  }

  async function energizeClosedCheck(orderInput, itemsInput) {
    const venueKey = resolveVenueId();
    const venueCode = resolveVenueCode();
    if (!venueKey) return;
    const sb = resolveDbClient();
    const nowIso = new Date().toISOString();
    const rawItems = Array.isArray(itemsInput)
      ? itemsInput
      : Array.isArray(orderInput && orderInput.items)
      ? orderInput.items
      : [];
    const catalog =
      typeof menuItems !== "undefined" && Array.isArray(menuItems)
        ? menuItems
        : typeof state !== "undefined" && Array.isArray(state.menuItems)
        ? state.menuItems
        : [];

    let liquorCount = 0;
    let sodaWaterCount = 0;
    let computedSubtotal = 0;

    const lineRows = rawItems.map((it) => {
      const qty = Math.max(1, Number((it && (it.qty || it.quantity)) || 1));
      const unitPrice = Number((it && (it.unit_price != null ? it.unit_price : it.price)) || 0) || 0;
      const lineTotal =
        Number((it && (it.line_total != null ? it.line_total : it.total_price)) || unitPrice * qty) || 0;
      const unitCost = Number((it && (it.unit_cost != null ? it.unit_cost : it.cogs)) || 0) || 0;
      const info = classifyItem(it, catalog);
      const rawName = String((it && (it.name || it.item_name)) || "POS Item").trim();
      const skuCode =
        typeof normalizeCarbonSku === "function"
          ? normalizeCarbonSku(it && it.sku_code, {
              venueCode,
              department: info.isFood ? "FOOD" : "BAR",
              category: it && it.category,
              name: rawName
            })
          : "";

      computedSubtotal += lineTotal;
      if (!info.isFood) liquorCount += qty;
      if (info.isSodaWater) sodaWaterCount += qty;

      return {
        venue_id: venueKey,
        order_id: (orderInput && (orderInput.id || orderInput.order_id)) || null,
        sku_code: skuCode,
        item_name: rawName,
        category_bucket: info.bucket,
        screen_target: info.screenTarget,
        quantity: qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        unit_cost: unitCost,
        is_vip_bottle: info.isVip,
        order_mode: String((orderInput && (orderInput.order_mode || orderInput.dining_option)) || "DINE_IN").toUpperCase(),
        created_at: nowIso
      };
    });

    const subtotal =
      Number((orderInput && orderInput.subtotal != null ? orderInput.subtotal : computedSubtotal) || computedSubtotal);
    const taxAmount = Number((orderInput && (orderInput.tax_amount != null ? orderInput.tax_amount : orderInput.tax)) || 0);
    const compAmount =
      Number((orderInput && (orderInput.comp_amount != null ? orderInput.comp_amount : orderInput.discount_amount)) || 0);
    const grossTotal =
      Number(
        (orderInput &&
          (orderInput.total_amount != null ? orderInput.total_amount : orderInput.total)) ||
          subtotal + taxAmount
      );
    const netSales = Math.max(0, grossTotal - compAmount - taxAmount);
    const statedGuests = Math.max(
      1,
      Number((orderInput && (orderInput.guest_count_stated || orderInput.guest_count || orderInput.guests)) || 1)
    );

    const orderPayload = {
      venue_id: venueKey,
      status: "CLOSED",
      subtotal: Number(subtotal.toFixed(2)),
      tax_amount: Number(taxAmount.toFixed(2)),
      comp_amount: Number(compAmount.toFixed(2)),
      discount_amount: Number(compAmount.toFixed(2)),
      total_amount: Number(grossTotal.toFixed(2)),
      total_retail: Number(grossTotal.toFixed(2)),
      net_sales: Number(netSales.toFixed(2)),
      guest_count_stated: statedGuests,
      liquor_items: liquorCount,
      soda_water_items: sodaWaterCount,
      table_code:
        String((orderInput && (orderInput.table_code || orderInput.table_number || orderInput.tab_name)) || "").trim() ||
        null,
      guest_name:
        String((orderInput && (orderInput.guest_name || orderInput.customer_name)) || "").trim() || null,
      promo_code:
        String((orderInput && (orderInput.promo_code || orderInput.utm_code)) || "").trim() || null,
      order_mode: String((orderInput && (orderInput.order_mode || orderInput.dining_option)) || "DINE_IN").toUpperCase(),
      daypart: detectDaypart(nowIso),
      closed_at: nowIso,
      created_at: nowIso
    };

    const savedOrderId = (orderInput && (orderInput.id || orderInput.order_id)) || null;
    if (sb && isUuid(savedOrderId) && lineRows.length > 0) {
      try {
        await sb
          .from("order_items")
          .insert(lineRows.map((row) => Object.assign({}, row, { order_id: savedOrderId })));
      } catch (_err) {}
    }

    await recordSilentEvent("CHECK_CLOSED", savedOrderId, {
      venue_code: venueCode,
      order: orderPayload,
      items: lineRows
    });
    triggerLocalRefresh({ type: "CHECK_CLOSED", id: savedOrderId, order: orderPayload });
  }

  function installRealtimeListeners() {
    const sb = resolveDbClient();
    const venueKey = resolveVenueId();
    if (!sb || typeof sb.channel !== "function" || !venueKey) return;
    if (busChannel && busVenueKey === venueKey) return;

    if (busChannel && typeof sb.removeChannel === "function") {
      try {
        sb.removeChannel(busChannel);
      } catch (_e) {}
      busChannel = null;
    }

    busVenueKey = venueKey;
    try {
      busChannel = sb
        .channel("carbon-unified-bus-" + venueKey)
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, (p) => triggerLocalRefresh(p))
        .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, (p) => triggerLocalRefresh(p))
        .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, (p) => triggerLocalRefresh(p))
        .on("postgres_changes", { event: "*", schema: "public", table: "governance_audits" }, (p) => triggerLocalRefresh(p))
        .on("postgres_changes", { event: "*", schema: "public", table: "venue_entitlements" }, (p) => triggerLocalRefresh(p))
        .on("postgres_changes", { event: "*", schema: "public", table: "venue_module_entitlements" }, (p) => triggerLocalRefresh(p))
        // FEEDER tables
        .on("postgres_changes", { event: "*", schema: "public", table: "vip_reservations" }, (p) => triggerLocalRefresh(p, "FEEDER"))
        .on("postgres_changes", { event: "*", schema: "public", table: "feeder_vip_reservations" }, (p) => triggerLocalRefresh(p, "FEEDER"))
        .on("postgres_changes", { event: "*", schema: "public", table: "feeder_campaigns" }, (p) => triggerLocalRefresh(p, "FEEDER"))
        .on("postgres_changes", { event: "*", schema: "public", table: "promoter_ledgers" }, (p) => triggerLocalRefresh(p, "FEEDER"))
        .on("postgres_changes", { event: "*", schema: "public", table: "feeder_promoter_ledgers" }, (p) => triggerLocalRefresh(p, "FEEDER"))
        // BAR tables
        .on("postgres_changes", { event: "*", schema: "public", table: "liquor_inventory" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "bar_cocktail_specs" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "bar_purchase_orders" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "bar_invoice_receipts" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "bar_prep_citrus_logs" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "inventory_depletion_log" }, (p) => triggerLocalRefresh(p, "BAR"))
        .on("postgres_changes", { event: "*", schema: "public", table: "venue_bar_guardrails" }, (p) => triggerLocalRefresh(p, "BAR"))
        // LOSS tables
        .on("postgres_changes", { event: "*", schema: "public", table: "loss_blind_drops" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "loss_door_reconciliations" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "loss_vip_bottle_swaps" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "loss_security_seals" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "loss_shelf_audits" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "mod_red_book_logs" }, (p) => triggerLocalRefresh(p, "LOSS"))
        .on("postgres_changes", { event: "*", schema: "public", table: "venue_labor_schedules" }, (p) => triggerLocalRefresh(p, "LOSS"))
        // KITCHEN tables
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_inventory" }, (p) => triggerLocalRefresh(p, "KITCHEN"))
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_plate_specs" }, (p) => triggerLocalRefresh(p, "KITCHEN"))
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_purchase_orders" }, (p) => triggerLocalRefresh(p, "KITCHEN"))
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_invoice_receipts" }, (p) => triggerLocalRefresh(p, "KITCHEN"))
        .on("postgres_changes", { event: "*", schema: "public", table: "kitchen_waste_logs" }, (p) => triggerLocalRefresh(p, "KITCHEN"))
        // Silent telemetry cross-bus
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "venue_silent_telemetry_events" },
          (p) => {
            const row = (p && p.new) || {};
            if (String(row.source_app || "").toUpperCase() === "CARBON_POS") return;
            triggerLocalRefresh(p, row.module);
          }
        )
        .subscribe();
    } catch (_e) {}
  }

  window.CarbonTrojanEnergizer = {
    _unifiedBus: true,
    getVenueId: resolveVenueId,
    recordSilentEvent,
    getModuleEntitlements,
    energizeClosedCheck,
    energize: triggerLocalRefresh,
    flushOutbox,
    installRealtimeListeners
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      flushOutbox();
      installRealtimeListeners();
    });
  } else {
    flushOutbox();
    installRealtimeListeners();
  }
})();

Save this into `js/core/carbon-energizer.js` and let me know when you're ready for **Pass 2 (`js/core/module-routes.js`)**.
