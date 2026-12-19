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
          return '<div class="pt-2"><div class="text-[11px] font-black uppercase tracking-wider text-slate-300 mb-2">' + escHtml(sec.zone) + '</div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' + seatButtons + '</div></div>';
        }).join("");
        return;
      }
 <div class="lg:col-span-7 titanium-panel rounded-2xl p-5 flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="setServiceMode('FAST_BAR')" id="mode-fastbar" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-slate-950">⚡ Bartender Speed Screen</button>
            <button onclick="setServiceMode('TABLE_SERVICE')" id="mode-tables" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700">🪑 Floor / VIP Tables</button>
            <button onclick="toggleOwnerSkin()" id="mode-ownerskin" class="hidden px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50">👑 Owner's Skin (At-Cost COGS)</button>
            <button onclick="openClosedChecksModal()" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/40 transition">🧾 Closed Checks</button>
            <button type="button" onclick="triggerTerminalShiftCashOut()" id="terminal-shift-cashout-btn" class="px-3 py-1.5 rounded-lg text-xs font-black bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50 transition">💵 SHIFT CASH-OUT</button>
            <button onclick="openNoSaleModal()" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-rose-300 border border-rose-500/40 transition">🔓 No Sale / Drawer (<span id="shift-nosale-badge">0</span>)</button>
            <button type="button" onclick="openCashExpenseModal('PAID_IN')" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 transition">➕ Cash Paid-In</button>
            <button type="button" onclick="openCashExpenseModal('PAID_OUT')" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 transition">➖ Cash Paid-Out</button>
          </div>
 <!-- MAIN TERMINAL DEPARTMENT, LOCKED OWNER'S SKIN & FLOOR MAP TABS -->
        <div class="grid grid-cols-2 sm:grid-cols-6 gap-2">
          <button onclick="setMenuCategory('ALL')" id="cat-btn-ALL" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition">⚡ ALL</button>
          <button onclick="setMenuCategory('BAR')" id="cat-btn-BAR" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-sky-300 border border-sky-500/40 hover:border-sky-400 transition">🍹 BAR</button>
          <button onclick="setMenuCategory('KITCHEN')" id="cat-btn-KITCHEN" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition">🍔 FOOD</button>
          <button type="button" onclick="setMenuCategory('NA_BEV')" id="cat-btn-NA_BEV" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-teal-300 border border-teal-500/40 hover:border-teal-400 transition">🥤 NA BEV</button>
          <button onclick="setMenuCategory('VIP')" id="cat-btn-VIP" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-purple-300 border border-purple-500/40 hover:border-purple-400 transition">🍾 VIP</button>
          <button onclick="handleOwnerSkinTabTap()" id="cat-btn-OWNER_SKIN" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-amber-200 border border-amber-500/50 hover:border-amber-300 transition">👑 OWNER'S SKIN 🔒</button>
          <button onclick="setMenuCategory('FLOOR_MAP')" id="cat-btn-FLOOR_MAP" class="cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition">🪑 FLOOR & BAR MAP</button>
                  <div id="menu-subcategory-bar" class="hidden flex-wrap items-center gap-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 text-[11px]"></div>
          <div id="custom-category-buttons-slot" class="contents"></div>
          <div id="terminal-add-category-bar" class="hidden col-span-full flex-wrap items-center gap-2 bg-slate-950/90 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs">
            <span class="text-[10px] font-black uppercase text-emerald-400">+ Add Category:</span>
            <input id="new-term-cat-name" type="text" placeholder="Category Name (e.g. Hookah / Shots)" class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-bold text-xs w-44" />
            <select id="new-term-cat-report-bucket" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-amber-300 font-bold text-xs">
              <option value="Liquor">Report As: Liquor</option>
              <option value="Food">Report As: Food</option>
              <option value="Bottled Beer">Report As: Bottled Beer</option>
              <option value="Hookah">Report As: Hookah</option>
              <option value="Other">Report As: Custom / Other</option>
            </select>
            <select id="new-term-cat-rev-center" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-sky-300 font-bold text-xs">
              <option value="Bar">Rev Center: Bar</option>
              <option value="Dining Room">Rev Center: Dining Room</option>
            </select>
            <button type="button" onclick="addTerminalCategoryFromBar()" class="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase">+ Add Button</button>
          </div>
        </div>

          if (matchingTab) {
            const amt = Number(matchingTab.total_amount || matchingTab.subtotal || 0);
            const depCred = Number(matchingTab.prepaid_deposit_amount || 0);
            return '<button type="button" onclick="handleFloorSeatTap(\'' + seatName.replace(/'/g, "\\'") + '\')" class="' + (isBarZone ? "p-2 rounded-full aspect-square flex flex-col items-center justify-center text-center" : "p-3 rounded-2xl text-left") + ' bg-amber-500/25 hover:bg-amber-500/35 border-2 border-amber-400 transition">' +
              '<div class="text-[10px] font-black text-amber-300 uppercase">' + (isBarZone ? "●" : "● SEATED • " + fmt(amt)) + '</div>' +
              '<div class="text-[11px] font-black text-white mt-0.5 truncate">' + escHtml(isBarZone ? seatName.replace(/Bar Stool\s*/i, "S") : seatName) + '</div>' +
              (!isBarZone ? '<div class="text-[10px] text-slate-300 truncate">' + escHtml(matchingTab.staff_name || "Staff") + (depCred > 0 ? " • Dep -" + fmt(depCred) : "") + '</div>' : '') +
            '</button>';
          }

          return '<button type="button" onclick="handleFloorSeatTap(\'' + seatName.replace(/'/g, "\\'") + '\')" class="' + (isBarZone ? "p-2 rounded-full aspect-square flex flex-col items-center justify-center text-center" : "p-3 rounded-2xl text-left") + ' bg-slate-900/90 hover:bg-slate-800 border ' + (isVipZone ? "border-purple-500/40 hover:border-purple-300" : "border-slate-700 hover:border-emerald-400") + ' transition">' +
            '<div class="text-[9px] font-black ' + (isVipZone ? "text-purple-300" : "text-emerald-400") + ' uppercase">' + (isBarZone ? "OPEN" : (isVipZone ? "🍾 VIP OPEN" : "● OPEN")) + '</div>' +
            '<div class="text-[11px] font-black text-white mt-0.5">' + escHtml(isBarZone ? seatName.replace(/Bar Stool\s*/i, "S") : seatName) + '</div>' +
            (!isBarZone && minSpend > 0 ? '<div class="text-[10px] text-amber-300 font-bold">Min: ' + fmt(minSpend) + '</div>' : '') +
          '</button>';
        }).join("");

        return '<div class="' + zoneShellCls + '">' +
          '<div class="flex items-center justify-between mb-2.5"><span class="text-[11px] font-black uppercase tracking-wider text-white">' + escHtml(sec.zone) + '</span>' +
          '<span class="text-[10px] font-mono text-slate-400">' + (isBarZone ? "2D Bar Rail" : (isVipZone ? "Feeder VIP Deposit Sync" : "2D Floor Deck")) + '</span></div>' +
          '<div class="grid ' + gridCols + ' gap-2.5">' + nodes + '</div>' +
        '</div>';
      }).join("");

      container.innerHTML = modeHeader + '<div class="space-y-3 pt-1">' + zones2dHtml + '</div>';
    };

          <div class="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg">
            <span class="text-[11px] font-bold text-slate-400 uppercase mr-1">Guests:</span>
            <button onclick="setGuestCount(1)" class="gc-pill px-2 py-0.5 rounded text-xs font-bold bg-sky-500 text-slate-950" data-gc="1">1</button>
            <button onclick="setGuestCount(2)" class="gc-pill px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-slate-300" data-gc="2">2</button>
            <button onclick="setGuestCount(4)" class="gc-pill px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-slate-300" data-gc="4">4</button>
            <button onclick="setGuestCount(6)" class="gc-pill px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-slate-300" data-gc="6">6+</button>
            <input type="number" id="custom-guest-input" min="1" max="50" value="1" onchange="setGuestCount(parseInt(this.value)||1)" class="w-12 ml-1 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-center text-white font-bold" />
          </div>
        </div>

          <!-- DINE-IN VS TO-GO CARRYOUT TOGGLE -->
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button onclick="setOrderMode('DINE_IN')" id="mode-btn-DINE_IN" class="py-2 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 border border-emerald-400 transition">🍽️ DINE-IN</button>
            <button onclick="setOrderMode('TO_GO')" id="mode-btn-TO_GO" class="py-2 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition">🛍️ TO-GO / CARRYOUT</button>
          </div>

          <!-- VIP / LARGE PARTY AUTO-GRATUITY -->
          <div class="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
            <span class="text-[11px] font-bold text-slate-300">🍾 Party / VIP Auto-Grat:</span>
            <div class="flex items-center gap-1.5">
              <button onclick="setAutoGratPct(0)" id="grat-btn-0" class="px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-500 text-slate-950">0%</button>
              <button onclick="setAutoGratPct(18)" id="grat-btn-18" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700">18%</button>
              <button onclick="setAutoGratPct(20)" id="grat-btn-20" class="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700">20%</button>
            </div>
          </div>

    const _c2OrigAddItem = addItemToTicket;
    addItemToTicket = async function(item) {
      await ensureAllocatedCheckNumber();
      _c2OrigAddItem(item);
      updateTicketCheckNumberBadge();
    };
