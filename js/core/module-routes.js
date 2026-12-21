(function () {
  const MODULE_STRIPE_LINKS = {
    BAR: "https://buy.stripe.com/fZu14f0UN4qI0tL8r95Ne06",
    KITCHEN: "https://buy.stripe.com/6oU3cn9rj9L2foFfTB5Ne05",
    FEEDER: "https://buy.stripe.com/3cI6oz0UN1ewekB9vd5Ne07",
    LOSS: "https://buy.stripe.com/6oU8wH46Z6yQ2BT6j15Ne08",
    PORTAL: "https://buy.stripe.com/7sY3cneLDe1i6S94aT5Ne0n"
  };
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const MODULE_ROUTE_DEFS = {
    BAR: {
      key: "BAR",
      title: "CARBON | BAR — Beverage & Pour Engine",
      shortName: "CARBON | BAR",
      routePath: "/bar",
      iconFile: "./carbon-bar-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.BAR
    },
    KITCHEN: {
      key: "KITCHEN",
      title: "CARBON | KITCHEN — Culinary & Prep Engine",
      shortName: "CARBON | KITCHEN",
      routePath: "/kitchen",
      iconFile: "./carbon-kitchen-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.KITCHEN
    },
    FEEDER: {
      key: "FEEDER",
      title: "CARBON | FEEDER — VIP, Reservations & Marketing ROI Suite",
      shortName: "CARBON | FEEDER",
      routePath: "/feeder",
      iconFile: "./carbon-feeder-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.FEEDER
    },
    LOSS: {
      key: "LOSS",
      title: "CARBON | LOSS — Loss Prevention Engine",
      shortName: "CARBON | LOSS",
      routePath: "/loss",
      iconFile: "./carbon-loss-logo.jpeg",
      stripeUrl: MODULE_STRIPE_LINKS.LOSS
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
    if (!cfg) return window.location.pathname || "/";
    const base = window.location.origin || "";
    const params = new URLSearchParams();
    const venueCode = resolveActiveVenueCode();
    if (venueCode) params.set("venue", venueCode);
    const venueUuid = resolveActiveVenueUuid();
    if (venueUuid) {
      params.set("venue_id", venueUuid);
      params.set("v", venueUuid);
    }
    const qs = params.toString();
    return `${base}${cfg.routePath}${qs ? "?" + qs : ""}`;
  }

  function buildUpgradeCheckoutUrl(moduleKey) {
    const cleanKey = String(moduleKey || "MODULE").trim().toUpperCase();
    const cfg = getModuleRouteConfig(cleanKey);
    const stripeMap = typeof EXTENSION_STRIPE_LINKS !== "undefined" ? EXTENSION_STRIPE_LINKS : {};
    const baseUrl = (cfg && cfg.stripeUrl) || stripeMap[cleanKey] || MODULE_STRIPE_LINKS.PORTAL;
    const venueUuid = resolveActiveVenueUuid();
    const venueCode = resolveActiveVenueCode();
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
    if (isInstallerSetupActive() && MODULE_ROUTE_DEFS[cleanKey]) {
      return openGatedModule(cleanKey);
    }
    const cfg = getModuleRouteConfig(cleanKey);
    const label = cfg ? cfg.shortName : cleanKey;
    const checkoutUrl = buildUpgradeCheckoutUrl(cleanKey);
    const safeUrl = safeEscape(checkoutUrl);
    const safeLabel = safeEscape(label);

    const msg = `ACCESS DENIED — ${label} requires Stripe payment activation (${checkoutUrl}).`;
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
            " via Stripe payment to enable module access and POS sync.</div>" +
        "</div>" +
        '<a href="' +
          safeUrl +
          '" target="_blank" rel="noopener noreferrer" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black uppercase">↗ Activate via Stripe</a>';
    }

    if (typeof openExecutivePinModal === "function") {
      openExecutivePinModal(
        "UPGRADE_" + cleanKey,
        "Module Entitlement & Role Gate",
        `🔒 ACCESS DENIED • ${safeLabel}`,
        `ACCESS DENIED — This venue does not have active Stripe entitlement for <strong>${safeLabel}</strong>. Activate via <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="underline text-amber-300">${safeUrl}</a> or enter Installer PIN 1985 / authorized executive PIN.`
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
        const stripeHref = safeEscape(buildUpgradeCheckoutUrl(k));
        const borderClass = access.unlocked ? "border-emerald-500/30" : "border-rose-500/30";

        const actionHtml = access.unlocked
          ? '<div class="space-y-1.5">' +
            '<button type="button" onclick="window.CarbonModuleRoutes.openModule(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">↗ Open ' +
            safeName +
            "</button>" +
            '<a href="' +
            stripeHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-bold uppercase text-[10px]">Stripe Plan Link</a>' +
            "</div>"
          : '<div class="space-y-1.5">' +
            '<button type="button" onclick="window.CarbonModuleRoutes.promptUpgrade(\'' +
            k +
            '\')" class="w-full py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 font-black uppercase">ACCESS DENIED</button>' +
            '<a href="' +
            stripeHref +
            '" target="_blank" rel="noopener noreferrer" class="block text-center py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black uppercase">🔒 Activate via Stripe</a>' +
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
