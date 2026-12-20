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
