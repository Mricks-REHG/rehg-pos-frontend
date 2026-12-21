(function () {
  const SYNC_SUITE_CHECKOUT_URL = "https://buy.stripe.com/fZuaEPgTL2iA7Wd7n55Ne10";
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const MODULE_ROUTE_DEFS = {
    BAR: {
      key: "BAR",
      title: "CARBON | BAR — Beverage & Pour Engine",
      shortName: "CARBON | BAR",
      routePath: "/bar",
      iconFile: "./carbon-bar-logo.jpeg"
    },
    KITCHEN: {
      key: "KITCHEN",
      title: "CARBON | KITCHEN — Culinary & Prep Engine",
      shortName: "CARBON | KITCHEN",
      routePath: "/kitchen",
      iconFile: "./carbon-kitchen-logo.jpeg"
    },
    FEEDER: {
      key: "FEEDER",
      title: "CARBON | FEEDER — VIP, Reservations & Marketing ROI Suite",
      shortName: "CARBON | FEEDER",
      routePath: "/feeder",
      iconFile: "./carbon-feeder-logo.jpeg"
    },
    LOSS: {
      key: "LOSS",
      title: "CARBON | LOSS — Loss Prevention Engine",
      shortName: "CARBON | LOSS",
      routePath: "/loss",
      iconFile: "./carbon-loss-logo.jpeg"
    }
  };

  function safeEscape(val) {
    const str = String(val == null ? "" : val);
    return typeof escHtml === "function"
      ? escHtml(str)
      : str
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
  }

  function resolveActiveVenueUuid() {
    if (
      typeof window.CarbonTrojanEnergizer !== "undefined" &&
      window.CarbonTrojanEnergizer &&
      typeof window.CarbonTrojanEnergizer.getVenueId === "function"
    ) {
      const fromBus = String(window.CarbonTrojanEnergizer.getVenueId() || "").trim();
      if (UUID_RE.test(fromBus)) return fromBus.toLowerCase();
    }
    if (typeof VENUE_ID !== "undefined" && UUID_RE.test(String(VENUE_ID || "").trim())) {
      return String(VENUE_ID).trim().toLowerCase();
    }
    for (const k of ["carbon_active_venue_uuid", "rehg_bar_venue_uuid", "carbon_loss_venue_uuid"]) {
      const v = String(localStorage.getItem(k) || "").trim();
      if (UUID_RE.test(v)) return v.toLowerCase();
    }
    return "";
  }

  function resolveActiveVenueCode() {
    if (typeof VENUE_CODE !== "undefined" && String(VENUE_CODE || "").trim()) {
      return String(VENUE_CODE).trim().replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
    }
    for (const k of [
      "carbon_pos_venue_code",
      "rehg_loss_venue_id",
      "carbon_loss_venue_id",
      "rehg_feeder_venue_id",
      "rehg_kitchen_venue_id",
      "rehg_pos_venue_id"
    ]) {
      const raw = String(localStorage.getItem(k) || "").trim().replace(/[^A-Za-z0-9_-]/g, "").toUpperCase();
      if (raw.length >= 3) return raw;
    }
    return "CARBON_HQ";
  }

  function getModuleRouteConfig(moduleKey) {
    const k = String(moduleKey || "").trim().toUpperCase();
    return MODULE_ROUTE_DEFS[k] || null;
  }

  function buildModuleAppUrl(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return window.location.pathname || "/";
    const base = window.location.origin || "";
    const params = new URLSearchParams();
    const venueCode = resolveActiveVenueCode();
    if (venueCode) {
      params.set("venue", venueCode);
    }
    const venueUuid = resolveActiveVenueUuid();
    if (venueUuid) {
      params.set("venue_id", venueUuid);
      params.set("v", venueUuid);
    }
    const qs = params.toString();
    return `${base}${cfg.routePath}${qs ? "?" + qs : ""}`;
  }

  function buildUpgradeCheckoutUrl(moduleKey) {
    const baseUrl = SYNC_SUITE_CHECKOUT_URL;
    const venueUuid = resolveActiveVenueUuid();
    const venueCode = resolveActiveVenueCode();
    const cleanKey = String(moduleKey || "MODULE").trim().toUpperCase();
    const scopeId = venueUuid || venueCode;
    const refTag = scopeId ? `${scopeId}__${cleanKey}` : cleanKey;
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}client_reference_id=${encodeURIComponent(refTag)}`;
  }

  function applyModulePwaManifest(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return;
    document.title = cfg.title;
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute("content", cfg.shortName);

    const iconUrl = new URL(cfg.iconFile, window.location.href).href;
    const manifestObj = {
      name: cfg.title,
      short_name: cfg.shortName,
      start_url: buildModuleAppUrl(cfg.key),
      display: "standalone",
      background_color: "#050811",
      theme_color: "#050811",
      icons: [
        { src: iconUrl, sizes: "192x192", type: "image/jpeg" },
        { src: iconUrl, sizes: "512x512", type: "image/jpeg" }
      ]
    };

    let link = document.getElementById("dynamic-manifest");
    if (!link) {
      link = document.createElement("link");
      link.id = "dynamic-manifest";
      link.rel = "manifest";
      document.head.appendChild(link);
    }
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(manifestObj)], { type: "application/manifest+json" })
    );
  }

  function triggerModuleSync(moduleKey) {
    const cleanKey = String(moduleKey || "").trim().toUpperCase();
    if (!cleanKey) return;
    if (
      typeof window.CarbonTrojanEnergizer !== "undefined" &&
      window.CarbonTrojanEnergizer &&
      typeof window.CarbonTrojanEnergizer.energize === "function"
    ) {
      window.CarbonTrojanEnergizer.energize(
        { type: "MODULE_ROUTE_ACTIVE", module: cleanKey },
        cleanKey
      );
    }
  }

  function promptModuleUpgrade(moduleKey) {
    const cleanKey = String(moduleKey || "MODULE").trim().toUpperCase();
    const cfg = getModuleRouteConfig(cleanKey);
    const label = cfg ? cfg.shortName : cleanKey;
    const checkoutUrl = buildUpgradeCheckoutUrl(cleanKey);
    const safeUrl = safeEscape(checkoutUrl);
    const safeLabel = safeEscape(label);

    const msg = `ACCESS DENIED — ${label} requires the $149/mo Sync POS Suite subscription for this engine (${checkoutUrl}).`;
    if (typeof showCarbonToast === "function") {
      showCarbonToast(msg, "warn");
    }

    const grid = document.getElementById("pos-gated-modules-grid");
    if (grid && grid.parentElement) {
      let notice = document.getElementById("pos-module-upgrade-banner");
      if (!notice) {
        notice = document.createElement("div");
        notice.id = "pos-module-upgrade-banner";
        notice.className =
          "col-span-full rounded-xl bg-amber-950/60 border border-amber-500/50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs";
        grid.parentElement.insertBefore(notice, grid);
      }
      notice.innerHTML =
        '<div class="space-y-1">' +
          '<div class="font-black uppercase text-amber-300">🔒 ACCESS DENIED — ' +
            safeLabel +
            " ($149/mo Sync POS Suite)</div>" +
          '<div class="text-slate-300">Subscribe to the $149/mo Sync POS Suite for ' +
            safeLabel +
            " to enable real-time POS sync and module access.</div>" +
        "</div>" +
        '<a href="' +
          safeUrl +
          '" target="_blank" rel="noopener noreferrer" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black uppercase">↗ Subscribe $149/mo</a>';
    }

    if (typeof openExecutivePinModal === "function") {
      openExecutivePinModal(
        "UPGRADE_" + cleanKey,
        "Module Entitlement & Role Gate",
        `🔒 ACCESS DENIED • ${safeLabel}`,
        `This venue does not currently have active access to <strong>${safeLabel}</strong>. Activate the <strong>$149/mo Sync POS Suite</strong> subscription at <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="underline text-amber-300">${safeUrl}</a> or enter an authorized executive PIN to review entitlements.`
      );
    }
  }

  function openGatedModule(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return false;
    const allowed =
      typeof isModuleEnabledForVenue === "function" ? isModuleEnabledForVenue(cfg.key) : false;
    if (!allowed) {
      promptModuleUpgrade(cfg.key);
      return false;
    }
    applyModulePwaManifest(cfg.key);
    triggerModuleSync(cfg.key);
    window.location.href = buildModuleAppUrl(cfg.key);
    return true;
  }

  function detectModuleFromCurrentRoute() {
    const path = String(window.location.pathname || "").toLowerCase();
    for (const key of Object.keys(MODULE_ROUTE_DEFS)) {
      const route = MODULE_ROUTE_DEFS[key].routePath;
      if (path.endsWith(route) || path.includes(route + "/")) {
        applyModulePwaManifest(key);
        triggerModuleSync(key);
        return key;
      }
    }
    return null;
  }

  function renderPosGatedModuleCards() {
    const grid = document.getElementById("pos-gated-modules-grid");
    if (!grid || !window.CarbonModuleRoutes) return;
    const keys = ["BAR", "KITCHEN", "FEEDER", "LOSS"];

    grid.innerHTML = keys
      .map((k) => {
        const cfg = window.CarbonModuleRoutes.getConfig(k);
        const access =
          typeof getVenueModuleAccess === "function"
            ? getVenueModuleAccess(k)
            : { subscribed: false, rolePermitted: false, unlocked: false };

        const statusLabel = access.unlocked
          ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">● UNLOCKED</span>'
          : '<span class="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black">ACCESS DENIED</span>';

        const detailLine = !access.subscribed
          ? "ACCESS DENIED — $149/mo Sync POS Suite subscription inactive for this venue."
          : !access.rolePermitted
          ? "ACCESS DENIED — Active subscription, restricted for current PIN role."
          : "Synced to POS spine • Dedicated URL: " + cfg.routePath;

        const safeName = safeEscape(cfg.shortName);
        const safeDetail = safeEscape(detailLine);
        const borderClass = access.unlocked ? "border-emerald-500/30" : "border-rose-500/30";

        const actionHtml = access.unlocked
          ? '<button type="button" onclick="window.CarbonModuleRoutes.openModule(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">↗ Open ' +
            safeName +
            "</button>"
          : '<button type="button" onclick="window.CarbonModuleRoutes.promptUpgrade(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black uppercase">🔒 Upgrade ($149/mo)</button>';

        return (
          '<div data-pos-module="' +
          k +
          '" class="rounded-xl bg-slate-950 border ' +
          borderClass +
          ' p-4 flex flex-col justify-between gap-3">' +
          '<div class="space-y-1.5">' +
          '<div class="flex items-center justify-between gap-2">' +
          '<span class="font-black text-white">' +
          safeName +
          "</span>" +
          statusLabel +
          "</div>" +
          '<div class="text-[11px] text-slate-400">' +
          safeDetail +
          "</div>" +
          "</div>" +
          actionHtml +
          "</div>"
        );
      })
      .join("");
  }

  window.renderPosGatedModuleCards = renderPosGatedModuleCards;

  window.CarbonModuleRoutes = {
    configs: MODULE_ROUTE_DEFS,
    getConfig: getModuleRouteConfig,
    buildUrl: buildModuleAppUrl,
    buildUpgradeUrl: buildUpgradeCheckoutUrl,
    applyManifest: applyModulePwaManifest,
    promptUpgrade: promptModuleUpgrade,
    openModule: openGatedModule,
    detectFromRoute: detectModuleFromCurrentRoute
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", detectModuleFromCurrentRoute);
  } else {
    detectModuleFromCurrentRoute();
  }
})();
