 // =========================================================================
    // SERVICE MODE, FLOOR & BAR MAP RESTORATION, MULTI-MODIFIERS & EXTENDED TENDERS
    // =========================================================================
    function setServiceMode(mode) {
      serviceMode = mode;
      const btnFast = document.getElementById("mode-fastbar");
      const btnTable = document.getElementById("mode-tables");
      if (mode === "TABLE_SERVICE") {
        btnTable.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500 text-slate-950";
        btnFast.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700";
        setMenuCategory("FLOOR_MAP");
      } else {
        btnFast.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950";
        btnTable.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700";
        if (activeMenuCategory === "FLOOR_MAP") setMenuCategory("ALL");
      }
    }

function setMenuCategory(cat) {
      activeMenuCategory = cat;
      activeMenuSubgroup = "ALL";
      if (typeof renderMenuSubgroupFilterBar === "function") renderMenuSubgroupFilterBar();
      const styles = {
        ALL: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition",
        BAR: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-sky-300 border border-sky-500/40 hover:border-sky-400 transition",
        KITCHEN: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition",
        VIP: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-purple-300 border border-purple-500/40 hover:border-purple-400 transition",
        OWNER_SKIN: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-200 border border-amber-500/50 hover:border-amber-300 transition",
        FLOOR_MAP: "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition"
      };
      Object.keys(styles).forEach(function(k) {
        const btn = document.getElementById("cat-btn-" + k);
        if (!btn) return;
        if (k === cat) {
          btn.className = "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition";
        } else {
          btn.className = styles[k];
        }
      });

      const floorPanel = document.getElementById("floor-map-panel");
      const menuGrid = document.getElementById("menu-grid");
      if (cat === "FLOOR_MAP") {
        floorPanel.classList.remove("hidden");
        menuGrid.classList.add("hidden");
        renderFloorMap();
      } else {
        floorPanel.classList.add("hidden");
        menuGrid.classList.remove("hidden");
        renderMenuGrid();
      }
    }

    function renderFloorMap() {
      const container = document.getElementById("floor-map-grid");
      if (!container) return;
      const activeSections = (Array.isArray(floorSections) && floorSections.length) ? floorSections : DEFAULT_FLOOR_SECTIONS;
      container.innerHTML = activeSections.map(function(sec) {
        const seatButtons = (sec.seats || []).map(function(seatName) {
          const matchingTab = openTabsList.find(function(t) {
            return (t.tab_name || "").toLowerCase() === seatName.toLowerCase() ||
                   (t.table_code || "").toLowerCase() === seatName.toLowerCase();
          });
          if (matchingTab) {
            const canAccess = isCurrentUserMgmt() || (currentUser && (matchingTab.staff_id === currentUser.id || matchingTab.staff_name === currentUser.full_name));
            const amt = Number(matchingTab.total_amount || matchingTab.subtotal || matchingTab.total_retail || 0);
            const ownerTag = matchingTab.staff_name || getStaffNameById(matchingTab.staff_id);
            return '<button onclick="handleFloorSeatTap(\'' + seatName.replace(/'/g, "\\'") + '\')" class="p-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400 text-left transition">' +
              '<div class="flex items-center justify-between text-[10px] font-black text-amber-300 uppercase"><span>● SEATED</span><span>' + (canAccess ? fmt(amt) : "LOCKED") + '</span></div>' +
              '<div class="text-xs font-black text-white mt-1">' + escHtml(seatName) + '</div>' +
              '<div class="text-[10px] text-slate-300 mt-0.5 truncate">Server: ' + escHtml(ownerTag) + '</div>' +
            '</button>';
          }
          return '<button onclick="handleFloorSeatTap(\'' + seatName.replace(/'/g, "\\'") + '\')" class="p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition">' +
            '<div class="text-[10px] font-bold text-emerald-400 uppercase">● AVAILABLE</div>' +
            '<div class="text-xs font-black text-white mt-1">' + escHtml(seatName) + '</div>' +
            '<div class="text-[10px] text-slate-500 mt-0.5">Tap to seat</div>' +
          '</button>';
        }).join("");
        return '<div><div class="text-[11px] font-black uppercase tracking-wider text-slate-300 mb-2">' + escHtml(sec.zone) + '</div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' + seatButtons + '</div></div>';
      }).join("");
    }

    function handleFloorSeatTap(seatName) {
      const existing = openTabsList.find(function(t) {
        return (t.tab_name || "").toLowerCase() === seatName.toLowerCase() ||
               (t.table_code || "").toLowerCase() === seatName.toLowerCase();
      });
      if (existing) {
        const owns = currentUser && (existing.staff_id === currentUser.id || existing.staff_name === currentUser.full_name);
        if (!isCurrentUserMgmt() && !owns) {
          showCarbonToast("🔒 '" + seatName + "' belongs to " + (existing.staff_name || getStaffNameById(existing.staff_id)) + ". Manager override required to transfer.", "warn");
          return;
        }
        recallOpenTab(existing.id);
        setMenuCategory("ALL");
        showCarbonToast("📌 Recalled open check for " + seatName, "ok");
        return;
      }
      activeTableCode = seatName;
      document.getElementById("ticket-tab-name").value = seatName;
      document.getElementById("active-tab-name").value = seatName;
      document.getElementById("modal-table-name").textContent = seatName;
      if (seatName.toUpperCase().indexOf("VIP") !== -1) setAutoGratPct(18);
      document.getElementById("guest-count-modal").classList.remove("hidden");
    }

    function confirmForcedGuestCount(count) {
      setGuestCount(count);
      document.getElementById("guest-count-modal").classList.add("hidden");
      setMenuCategory("ALL");
    }

    function setGuestCount(count) {
      guestCountStated = Math.max(1, count || 1);
      document.getElementById("ticket-gc-stated").textContent = guestCountStated;
      document.getElementById("custom-guest-input").value = guestCountStated;
      document.querySelectorAll(".gc-pill").forEach(function(btn) {
        const val = parseInt(btn.dataset.gc, 10);
        btn.className = val === guestCountStated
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
        btnTogo.className = "py-2 rounded-xl text-xs font-black bg-amber-500 text-slate-950 border border-amber-400 transition";
        btnDine.className = "py-2 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition";
        pill.textContent = "CARRYOUT / TO-GO";
        pill.className = "px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[9px] font-black uppercase";
      } else {
        btnDine.className = "py-2 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 border border-emerald-400 transition";
        btnTogo.className = "py-2 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition";
        pill.textContent = "DINE-IN";
        pill.className = "px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[9px] font-black uppercase";
      }
    }

    function setAutoGratPct(pct) {
      activeAutoGratPct = Number(pct || 0);
      [0, 18, 20].forEach(function(p) {
        const b = document.getElementById("grat-btn-" + p);
        if (!b) return;
        b.className = p === activeAutoGratPct
          ? "px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-500 text-slate-950"
          : "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700";
      });
      renderTicket();
    }
    let lastAutoPurgeKey = "";

async function runScheduledVenueEodPurge(manualTrigger) {
  const purgeClock = (venueRecord && venueRecord.eod_purge_time)
    ? String(venueRecord.eod_purge_time).slice(0, 5)
    : (localStorage.getItem("carbon_eod_purge_" + VENUE_CODE) || "05:00");

  const now = new Date();
  const curHm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  const todayKey = toLocalIsoDateStr(now) + "@" + purgeClock;

  if (!manualTrigger && (curHm !== purgeClock || lastAutoPurgeKey === todayKey)) return;

  const eligible = (recentClosedChecksList || []).filter(function(o) {
    if (o.ztape_sealed === true || o.eod_purged === true) return false;
    if (manualTrigger) return true;
    const createdMs = o.created_at ? new Date(o.created_at).getTime() : 0;
    return (Date.now() - createdMs) >= 6 * 3600000;
  });

  lastAutoPurgeKey = todayKey;
  if (!eligible.length) {
    if (manualTrigger) showCarbonToast("No unsealed closed checks eligible for EOD purge.", "warn");
    return;
  }

  for (const ord of eligible) {
    if (ord.id) {
      await safeUpdateWithColumnFallback("orders", "id", ord.id, {
        ztape_sealed: true,
        eod_purged: true,
        purged_at: new Date().toISOString()
      });
    }
  }

  await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
    last_eod_purge_at: new Date().toISOString()
  });

  await loadOpenTabs();
  showCarbonToast("🧹 EOD Purge (" + purgeClock + ") cleared " + eligible.length + " closed check(s) from active shift view!", "ok");
}
