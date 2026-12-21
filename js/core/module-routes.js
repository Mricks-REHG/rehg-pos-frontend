(function () {
  const ALL_FOUR_SUITES_STRIPE_URL = "https://buy.stripe.com/fZuaEPgTL2iA7Wd7n55Ne10";
  const SINGLE_LICENSE_STRIPE_URL = "https://buy.stripe.com/bJe00bbzr8GYfoFcHp5Ne11";
  const MODULE_STRIPE_LINKS = {
    BAR: SINGLE_LICENSE_STRIPE_URL,
    KITCHEN: SINGLE_LICENSE_STRIPE_URL,
    FEEDER: SINGLE_LICENSE_STRIPE_URL,
    LOSS: SINGLE_LICENSE_STRIPE_URL,
    BUNDLE_ALL_4: ALL_FOUR_SUITES_STRIPE_URL
  };
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const MODULE_ROUTE_DEFS = {
    BAR: {
      key: "BAR",
      title: "CARBON | BAR — Beverage & Pour Engine",
      shortName: "CARBON | BAR",
      routePath: "./index (49).html",
      iconFile: "./carbon-bar-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.BAR,
      bundleStripeUrl: ALL_FOUR_SUITES_STRIPE_URL
    },
    KITCHEN: {
      key: "KITCHEN",
      title: "CARBON | KITCHEN — Culinary & Prep Engine",
      shortName: "CARBON | KITCHEN",
      routePath: "./index (53).html",
      iconFile: "./carbon-kitchen-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.KITCHEN,
      bundleStripeUrl: ALL_FOUR_SUITES_STRIPE_URL
    },
    FEEDER: {
      key: "FEEDER",
      title: "CARBON | FEEDER — VIP, Reservations & Marketing ROI Suite",
      shortName: "CARBON | FEEDER",
      routePath: "./index (51).html",
      iconFile: "./carbon-feeder-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.FEEDER,
      bundleStripeUrl: ALL_FOUR_SUITES_STRIPE_URL
    },
    LOSS: {
      key: "LOSS",
      title: "CARBON | LOSS — Loss Prevention Engine",
      shortName: "CARBON | LOSS",
      routePath: "./index (52).html",
      iconFile: "./carbon-loss-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.LOSS,
      bundleStripeUrl: ALL_FOUR_SUITES_STRIPE_URL
    }
  };

  function isInstallerSetupActive() {
    return typeof isInstallerSessionActive !== "undefined" && Boolean(isInstallerSessionActive);
  }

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
    if (!cfg) return "./index.html";
    const params = new URLSearchParams();
    const venueCode = resolveActiveVenueCode();
    if (venueCode) params.set("venue", venueCode);
    const venueUuid = resolveActiveVenueUuid();
    if (venueUuid) {
      params.set("venue_id", venueUuid);
      params.set("v", venueUuid);
    }
    const qs = params.toString();
    return `${cfg.routePath}${qs ? "?" + qs : ""}`;
  }

  function buildUpgradeCheckoutUrl(moduleKey, bundleAll) {
    const cleanKey = String(moduleKey || "MODULE").trim().toUpperCase();
    const cfg = getModuleRouteConfig(cleanKey);
    const baseUrl = bundleAll
      ? ALL_FOUR_SUITES_STRIPE_URL
      : (cfg && cfg.stripeUrl) || SINGLE_LICENSE_STRIPE_URL;
    const venueUuid = resolveActiveVenueUuid();
    const venueCode = resolveActiveVenueCode();
    const scopeId = venueUuid || venueCode;
    const refTag = scopeId ? `${scopeId}__${bundleAll ? "ALL_4_SUITES" : cleanKey}` : cleanKey;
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
    if (isInstallerSetupActive() && MODULE_ROUTE_DEFS[cleanKey]) {
      return openGatedModule(cleanKey);
    }
    const cfg = getModuleRouteConfig(cleanKey);
    const label = cfg ? cfg.shortName : cleanKey;
    const singleUrl = buildUpgradeCheckoutUrl(cleanKey, false);
    const bundleUrl = buildUpgradeCheckoutUrl(cleanKey, true);
    const safeSingleUrl = safeEscape(singleUrl);
    const safeBundleUrl = safeEscape(bundleUrl);
    const safeLabel = safeEscape(label);

    const msg = `ACCESS DENIED — ${label} requires Stripe payment activation ($497 Single / $1,595 All 4 Suites).`;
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
          "</div>" +
          '<div class="text-slate-300">Activate ' +
            safeLabel +
            " via Stripe payment ($497 Single License or $1,595 All 4 Suites) to enable module access and POS sync.</div>" +
        "</div>" +
        '<div class="flex flex-wrap gap-2">' +
          '<a href="' + safeSingleUrl + '" target="_blank" rel="noopener noreferrer" class="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black uppercase">↗ Single ($497)</a>' +
          '<a href="' + safeBundleUrl + '" target="_blank" rel="noopener noreferrer" class="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black uppercase">↗ All 4 Suites ($1,595)</a>' +
        "</div>";
    }

    if (typeof openExecutivePinModal === "function") {
      openExecutivePinModal(
        "UPGRADE_" + cleanKey,
        "Module Entitlement & Role Gate",
        `🔒 ACCESS DENIED • ${safeLabel}`,
        `ACCESS DENIED — Activate <strong>${safeLabel}</strong> via <a href="${safeSingleUrl}" target="_blank" rel="noopener noreferrer" class="underline text-amber-300">Single License ($497)</a> or <a href="${safeBundleUrl}" target="_blank" rel="noopener noreferrer" class="underline text-emerald-300">All 4 Suites ($1,595)</a>, or enter Installer PIN 1985 / authorized executive PIN.`
      );
    }
  }

  function openGatedModule(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return false;
    const allowed =
      isInstallerSetupActive() ||
      (typeof isModuleEnabledForVenue === "function" ? isModuleEnabledForVenue(cfg.key) : false);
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
      const route = String(MODULE_ROUTE_DEFS[key].routePath || "").toLowerCase().replace(/^\.\//, "");
      if (route && (path.endsWith("/" + route) || path.endsWith(route))) {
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
    const installerOpen = isInstallerSetupActive();

    grid.innerHTML = keys
      .map((k) => {
        const cfg = window.CarbonModuleRoutes.getConfig(k);
        const access = installerOpen
          ? { subscribed: true, rolePermitted: true, unlocked: true }
          : typeof getVenueModuleAccess === "function"
          ? getVenueModuleAccess(k)
          : { subscribed: false, rolePermitted: false, unlocked: false };

        const statusLabel = access.unlocked
          ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">● UNLOCKED</span>'
          : '<span class="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black">ACCESS DENIED</span>';

        const detailLine = installerOpen
          ? "Installer (1985) open & synced to POS • Route: " + cfg.routePath
          : !access.subscribed
          ? "ACCESS DENIED — Inactive Stripe entitlement for this venue."
          : !access.rolePermitted
          ? "ACCESS DENIED — Restricted for current PIN role."
          : "Synced to POS spine • Route: " + cfg.routePath;

        const safeName = safeEscape(cfg.shortName);
        const safeDetail = safeEscape(detailLine);
        const singleHref = safeEscape(buildUpgradeCheckoutUrl(k, false));
        const bundleHref = safeEscape(buildUpgradeCheckoutUrl(k, true));
        const borderClass = access.unlocked ? "border-emerald-500/30" : "border-rose-500/30";

        const actionHtml = access.unlocked
          ? '<div class="space-y-1.5">' +
            '<button type="button" onclick="window.CarbonModuleRoutes.openModule(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">↗ Open ' +
            safeName +
            "</button>" +
            '<a href="' +
            singleHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-bold uppercase text-[10px]">Single License ($497)</a>' +
            '<a href="' +
            bundleHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-bold uppercase text-[10px]">All 4 Suites ($1,595)</a>' +
            "</div>"
          : '<div class="space-y-1.5">' +
            '<button type="button" onclick="window.CarbonModuleRoutes.promptUpgrade(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 font-black uppercase">ACCESS DENIED</button>' +
            '<a href="' +
            singleHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black uppercase">🔒 Single ($497)</a>' +
            '<a href="' +
            bundleHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 font-black uppercase">⚡ All 4 Suites ($1,595)</a>' +
            "</div>";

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
