(function () {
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

  function getModuleRouteConfig(moduleKey) {
    const k = String(moduleKey || "").trim().toUpperCase();
    return MODULE_ROUTE_DEFS[k] || null;
  }

  function buildModuleAppUrl(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return window.location.pathname || "/";
    const base = window.location.origin || "";
    const params = new URLSearchParams();
    if (typeof VENUE_CODE !== "undefined" && VENUE_CODE) {
      params.set("venue", String(VENUE_CODE).trim().toUpperCase());
    }
    if (typeof VENUE_ID !== "undefined" && VENUE_ID) {
      params.set("v", String(VENUE_ID).trim());
    }
    const qs = params.toString();
    return `${base}${cfg.routePath}${qs ? "?" + qs : ""}`;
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
    link.href = URL.createObjectURL(new Blob([JSON.stringify(manifestObj)], { type: "application/manifest+json" }));
  }

  function openGatedModule(moduleKey) {
    const cfg = getModuleRouteConfig(moduleKey);
    if (!cfg) return false;
    const allowed = typeof isModuleEnabledForVenue === "function"
      ? isModuleEnabledForVenue(cfg.key)
      : false;
    if (!allowed) {
      if (typeof showCarbonToast === "function") {
        showCarbonToast(`${cfg.shortName} is gated by venue subscription and role permissions.`, "warn");
      }
      return false;
    }
    applyModulePwaManifest(cfg.key);
    window.location.href = buildModuleAppUrl(cfg.key);
    return true;
  }

  function detectModuleFromCurrentRoute() {
    const path = String(window.location.pathname || "").toLowerCase();
    for (const key of Object.keys(MODULE_ROUTE_DEFS)) {
      if (path.endsWith(MODULE_ROUTE_DEFS[key].routePath) || path.includes(MODULE_ROUTE_DEFS[key].routePath + "/")) {
        applyModulePwaManifest(key);
        return key;
      }
    }
    return null;
  }

  function renderPosGatedModuleCards() {
    const grid = document.getElementById("pos-gated-modules-grid");
    if (!grid || !window.CarbonModuleRoutes) return;
    const keys = ["BAR", "KITCHEN", "FEEDER", "LOSS"];

    grid.innerHTML = keys.map((k) => {
      const cfg = window.CarbonModuleRoutes.getConfig(k);
      const access = typeof getVenueModuleAccess === "function"
        ? getVenueModuleAccess(k)
        : { subscribed: false, rolePermitted: false, unlocked: false };
      const appUrl = window.CarbonModuleRoutes.buildUrl(k);
      const statusLabel = access.unlocked
        ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">● UNLOCKED</span>'
        : '<span class="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 text-[10px] font-black">GATED</span>';

      const detailLine = !access.subscribed
        ? "Subscription entitlement inactive for this venue."
        : !access.rolePermitted
        ? "Active subscription; restricted for current PIN role."
        : "Synced to POS spine • Dedicated URL: " + cfg.routePath;

      const safeLabel = typeof escHtml === "function" ? escHtml(appUrl) : appUrl;
      const safeName = typeof escHtml === "function" ? escHtml(cfg.shortName) : cfg.shortName;
      const safeDetail = typeof escHtml === "function" ? escHtml(detailLine) : detailLine;

      const actionHtml = access.unlocked
        ? '<button type="button" onclick="window.CarbonModuleRoutes.openModule(\'' + k + '\')" class="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">↗ Open ' + safeName + '</button>'
        : '<div class="text-[11px] font-mono text-amber-300 truncate">' + safeLabel + '</div>';

      return (
        '<div data-pos-module="' + k + '" class="rounded-xl bg-slate-950 border border-slate-800 p-4 flex flex-col justify-between gap-3">' +
          '<div class="space-y-1.5">' +
            '<div class="flex items-center justify-between gap-2">' +
              '<span class="font-black text-white">' + safeName + '</span>' +
              statusLabel +
            '</div>' +
            '<div class="text-[11px] text-slate-400">' + safeDetail + '</div>' +
          '</div>' +
          actionHtml +
        '</div>'
      );
    }).join("");
  }

  window.renderPosGatedModuleCards = renderPosGatedModuleCards;

  window.CarbonModuleRoutes = {
    configs: MODULE_ROUTE_DEFS,
    getConfig: getModuleRouteConfig,
    buildUrl: buildModuleAppUrl,
    applyManifest: applyModulePwaManifest,
    openModule: openGatedModule,
    detectFromRoute: detectModuleFromCurrentRoute
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", detectModuleFromCurrentRoute);
  } else {
    detectModuleFromCurrentRoute();
  }
})();
