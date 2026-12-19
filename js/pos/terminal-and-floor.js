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
 // --- CHUNK 4: NA BEV, SUB-CATEGORIES, DYNAMIC LOGO, CROSS-SUITE & Z-TAPE STATUS ---
    let activeSubCatPill = "ALL";
    const SUBCATS_BY_MAIN = {
      BAR: ["ALL", "DRAFT BEER", "BOTTLE BEER", "CHAMPAGNE", "COCKTAILS", "SPIRITS", "WINE"],
      KITCHEN: ["ALL", "APPETIZER", "ENTREES", "HANDHELDS", "SIDES", "DESSERT"],
      NA_BEV: ["ALL", "NA_BEV"]
    };

    function handleVenueLogoError() {
      ["header", "lockscreen"].forEach(function(prefix) {
        const img = document.getElementById(prefix + "-venue-logo-img");
        const svg = document.getElementById(prefix + "-venue-logo-fallback");
        if (img) { img.classList.add("hidden"); img.removeAttribute("src"); }
        if (svg) svg.classList.remove("hidden");
      });
    }
 function renderSubCategoryPills() {
      const bar = document.getElementById("menu-subcategory-bar");
      if (!bar) return;
      const pillList = SUBCATS_BY_MAIN[activeMenuCategory];
      if (!pillList || !pillList.length) {
        bar.classList.add("hidden");
        bar.classList.remove("flex");
        activeSubCatPill = "ALL";
        return;
      }
      bar.classList.remove("hidden");
      bar.classList.add("flex");
      bar.innerHTML = '<span class="text-[10px] font-black uppercase text-slate-400 mr-1">Sub-Category:</span>' +
        pillList.map(function(sc) {
          const isSel = activeSubCatPill === sc;
          return '<button type="button" onclick="selectMenuSubCategory(\'' + sc.replace(/'/g, "\\'") + '\')" class="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase transition ' +
            (isSel ? "bg-sky-500 text-slate-950" : "bg-slate-900 text-slate-300 border border-slate-700 hover:border-sky-400") + '">' +
            escHtml(sc === "ALL" ? "ALL" : sc) + '</button>';
        }).join("");
    }

    function selectMenuSubCategory(sc) {
      activeSubCatPill = sc || "ALL";
      renderSubCategoryPills();
      renderMenuGrid();
    }

    function syncSubCatFromMainCat(catSelectId, subSelectId) {
      const cEl = document.getElementById(catSelectId);
      const sEl = document.getElementById(subSelectId);
      if (cEl && sEl && String(cEl.value || "").toUpperCase() === "NA_BEV") {
        sEl.value = "NA_BEV";
      }
    }

    const _c4OrigSetMenuCat = setMenuCategory;
    setMenuCategory = function(cat) {
      activeSubCatPill = "ALL";
      _c4OrigSetMenuCat(cat);
      const naBtn = document.getElementById("cat-btn-NA_BEV");
      if (naBtn) {
        naBtn.className = cat === "NA_BEV"
          ? "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition"
          : "cat-filter-btn py-2.5 px-2.5 rounded-xl text-xs font-bold bg-slate-900 text-teal-300 border border-teal-500/40 hover:border-teal-400 transition";
      }
      renderSubCategoryPills();
      renderMenuGrid();
    };
  const _c4OrigRenderMenuGrid = renderMenuGrid;
    renderMenuGrid = function() {
      const grid = document.getElementById("menu-grid");
      if (!grid) return;

      if (activeMenuCategory === "NA_BEV") {
        grid.innerHTML = "";
        const naItems = menuItems.filter(function(item) {
          if (isOwnerSkinMenuItem(item)) return false;
          const catU = String(item.category || "").toUpperCase();
          const subU = String(item.subcategory || "").toUpperCase();
          const isNa = catU.indexOf("NA") !== -1 || subU.indexOf("NA") !== -1 || catU.indexOf("MOCKTAIL") !== -1 || catU.indexOf("BEVERAGE") !== -1;
          if (!isNa) return false;
          const itemSub = String(item.subgroup_name || item.subcategory || "GENERAL").toUpperCase();
if (activeMenuSubgroup && activeMenuSubgroup !== "ALL" && itemSub !== String(activeMenuSubgroup).toUpperCase()) {
  return false;
}
          return activeSubCatPill === "ALL" || subU === activeSubCatPill || catU === activeSubCatPill;
        });
        if (!naItems.length) {
          grid.innerHTML = '<div class="col-span-full text-xs text-slate-400 py-8 text-center">No NA BEV items in this sub-category yet.</div>';
          return;
        }
       

      _c4OrigRenderMenuGrid();

      if (activeSubCatPill !== "ALL" && (activeMenuCategory === "BAR" || activeMenuCategory === "KITCHEN")) {
        const subItems = menuItems.filter(function(item) {
          if (isOwnerSkinMenuItem(item)) return false;
          const isFood = isFoodMenuItem(item);
          if ((activeMenuCategory === "KITCHEN") !== isFood) return false;
          const subU = String(item.subcategory || item.category || "").toUpperCase();
          return subU.indexOf(activeSubCatPill) !== -1;
        });
        grid.innerHTML = "";
        if (!subItems.length) {
          grid.innerHTML = '<div class="col-span-full text-xs text-slate-400 py-8 text-center">No items under ' + escHtml(activeSubCatPill) + '.</div>';
          return;
        }
       
    renderSubCategoryPills = function() {
      const bar = document.getElementById("menu-subcategory-bar");
      if (!bar) return;
      if (activeMenuCategory !== "BAR" && activeMenuCategory !== "KITCHEN" && activeMenuCategory !== "NA_BEV") {
        bar.classList.add("hidden");
        bar.classList.remove("flex");
        activeSubCatPill = "ALL";
        return;
      }
     
      bar.classList.remove("hidden");
      bar.classList.add("flex");
      bar.innerHTML = '<span class="text-[10px] font-black uppercase text-slate-400 mr-1">Sub-Group:</span>' +
        baseList.map(function(sc) {
          const isSel = activeSubCatPill === sc;
          return '<button type="button" onclick="selectMenuSubCategory(\'' + sc.replace(/'/g, "\\'") + '\')" class="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase transition ' +
            (isSel ? "bg-sky-500 text-slate-950" : "bg-slate-900 text-slate-300 border border-slate-700 hover:border-sky-400") + '">' +
            escHtml(sc) + '</button>';
        }).join("");
    };
       
      const baseList = SUBCATS_BY_MAIN[activeMenuCategory] ? SUBCATS_BY_MAIN[activeMenuCategory].slice() : ["ALL"];
      (menuSubgroupsList || []).forEach(function(s) {
        const nm = String(s.name || "").trim().toUpperCase();
        const pCat = String(s.parent_category || "").toUpperCase();
        if (nm && !baseList.includes(nm) && (!pCat || pCat === activeMenuCategory || (activeMenuCategory === "KITCHEN" && pCat === "FOOD"))) {
          baseList.push(nm);
        }
      });
      (menuItems || []).forEach(function(m) {
        const sub = String(m.subcategory || m.subgroup_name || "").trim().toUpperCase();
        if (!sub || baseList.includes(sub)) return;
        const isNa = String(m.category || "").toUpperCase() === "NA_BEV" || sub.indexOf("NA") !== -1 || sub.indexOf("MOCKTAIL") !== -1;
        if (activeMenuCategory === "NA_BEV" && isNa) baseList.push(sub);
        else if (activeMenuCategory === "KITCHEN" && isFoodMenuItem(m)) baseList.push(sub);
        else if (activeMenuCategory === "BAR" && !isFoodMenuItem(m) && !isNa && !isOwnerSkinMenuItem(m)) baseList.push(sub);
      });
         <div class="text-center">
        <div class="mb-3 flex justify-center">
          <img id="lockscreen-venue-logo-img" alt="Venue Logo" onerror="handleVenueLogoError()" class="hidden max-h-20 max-w-[220px] rounded-xl object-contain border border-slate-800 bg-slate-950/80 px-3 py-1.5 shadow-lg" />
        </div>
        <div class="inline-block px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold tracking-wider uppercase mb-2">
          Two-Tier Timeclock & Register Access
        </div>
        <h1 class="text-2xl font-black text-white" id="gate-main-heading">Enter 4-Digit Staff PIN</h1>
        <p class="text-xs text-slate-400 mt-1" id="gate-sub-heading">Level 1: Universal Clock-In/Out • Level 2: Clocked-In Sales Register</p>
      </div>
        <!-- TOP TELEMETRY & BRAND HEADER -->
  <header class="border-b border-slate-800 bg-slate-950/95 px-5 py-3 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30 backdrop-blur">
    <div class="flex items-center gap-3">
      <div class="w-10 h-10 rounded-lg bg-slate-900 border border-emerald-500/40 flex items-center justify-center shadow-lg shadow-emerald-500/10 overflow-hidden">
        <img id="header-venue-logo-img" alt="Venue Logo" onerror="handleVenueLogoError()" class="hidden w-full h-full object-contain p-0.5" />
        <svg id="header-venue-logo-fallback" class="w-6 h-6" viewBox="0 0 24 24" fill="none">
          <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" stroke="#94a3b8" stroke-width="2" fill="#0f172a"/>
          <path d="M15.5 8.5C14.5 7.5 13.3 7 12 7C9.2 7 7 9.2 7 12C7 14.8 9.2 17 12 17C13.3 17 14.5 16.5 15.5 15.5" stroke="#10b981" stroke-width="2.5" stroke-linecap="round"/>
        </svg>
      </div>
      <div>
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold tracking-widest rehg-gold uppercase">REHG</span>
          <span class="text-lg font-black tracking-tight text-white">CARBON<sup class="text-[10px] text-emerald-400 ml-0.5">TM</sup></span>
          <span id="ui-mode-badge" class="ml-2 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">LOCKED TERMINAL</span>
        </div>
        <p class="text-[11px] text-slate-400" id="venue-subtitle">Active Venue Scope • Guardrails: 14% Bar / 22% Food</p>
      </div>
    </div>
        function applyDynamicVenueLogo() {
  ["header", "lockscreen"].forEach(function(prefix) {
    const img = document.getElementById(prefix + "-venue-logo-img");
    const svg = document.getElementById(prefix + "-venue-logo-fallback");
    if (img) {
      img.removeAttribute("src");
      img.classList.add("hidden");
    }
    if (svg) svg.classList.remove("hidden");
  });
  hydrateVenueScreenSaver();
}
       
    function uploadInstallerLogoFile(evt) {
      const file = evt && evt.target && evt.target.files ? evt.target.files[0] : null;
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        const dataUrl = e && e.target ? String(e.target.result || "") : "";
        if (!dataUrl) return;
        if (inp) inp.value = dataUrl;
        if (!venueRecord) venueRecord = {};
        venueRecord.logo_url = dataUrl;
        applyDynamicVenueLogo();
        showCarbonToast("🖼️ Logo preview loaded! Click 'Save Full Venue Setup' to persist.", "ok");
      };
      reader.readAsDataURL(file);
    }
       function applyScreenSaverImage(src) {
  const imgEl = document.getElementById("screensaver-logo-img") || document.getElementById("carbon-screensaver-image");
  const cleanSrc = src ? String(src).trim() : "";
  if (!imgEl) return;
  if (cleanSrc) {
    imgEl.src = cleanSrc;
    imgEl.classList.remove("hidden");
  } else {
    imgEl.removeAttribute("src");
    imgEl.classList.add("hidden");
  }
}
       function applyScreenSaverImage(src) {
  const imgEl = document.getElementById("screensaver-logo-img") || document.getElementById("carbon-screensaver-image") || document.getElementById("screensaver-bg-img");
  const cleanSrc = src ? String(src).trim() : "";
  if (!imgEl) return;
  if (cleanSrc) {
    imgEl.src = cleanSrc;
    imgEl.classList.remove("hidden");
  } else {
    imgEl.removeAttribute("src");
    imgEl.classList.add("hidden");
  }
}

function hydrateVenueScreenSaver() {
  let saved = "";
  try {
    saved = localStorage.getItem("carbon_screensaver_" + VENUE_CODE) || "";
  } catch (_) {}
  const dbUrl = (typeof venueRecord !== "undefined" && venueRecord && venueRecord.screensaver_url)
    ? venueRecord.screensaver_url
    : "";
  applyScreenSaverImage(saved || dbUrl);
}
       const file = fileInputOrFile && fileInputOrFile.files ? fileInputOrFile.files[0] : fileInputOrFile;
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function(ev) {
    const dataUrl = ev && ev.target ? ev.target.result : "";
    if (!dataUrl) return;
    try {
      localStorage.setItem("carbon_screensaver_" + VENUE_CODE, dataUrl);
    } catch (_) {}
    applyScreenSaverImage(dataUrl);
    if (typeof safeUpdateWithColumnFallback === "function" && typeof VENUE_ID !== "undefined" && VENUE_ID) {
      try {
        await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
          screensaver_url: dataUrl,
          updated_at: new Date().toISOString()
        });
      } catch (_) {}
    }
    if (typeof showCarbonToast === "function") {
      showCarbonToast("Screen saver image updated.", "ok");
    }
  };
  reader.readAsDataURL(file);
}

function hydrateVenueScreenSaver() {
  let saved = "";
  try {
    saved = localStorage.getItem("carbon_screensaver_" + VENUE_CODE) || "";
  } catch (_) {}
  const dbUrl = (typeof venueRecord !== "undefined" && venueRecord && venueRecord.screensaver_url)
    ? venueRecord.screensaver_url
    : "";
  applyScreenSaverImage(saved || dbUrl);
}
       function applyVenueCustomizationState(customCfg) {
  const cfg = customCfg || {};
  if (cfg.dailySpecialText) {
    const spEl = document.getElementById("daily-special-banner");
    const spInp = document.getElementById("new-special-input");
    if (spEl) spEl.textContent = cfg.dailySpecialText;
    if (spInp && document.activeElement !== spInp) spInp.value = cfg.dailySpecialText;
  }
  if (cfg.eodPurgeTime) {
    localStorage.setItem("carbon_eod_purge_" + VENUE_CODE, String(cfg.eodPurgeTime).slice(0, 5));
  }
  if (Array.isArray(cfg.floorLayout) && cfg.floorLayout.length) {
    floorSections = cfg.floorLayout;
    if (activeMenuCategory === "FLOOR_MAP") renderFloorMap();
  }
hydrateVenueScreenSaver();
}
         await rehydrateMenuAndModifiersLive();
      if (activeMenuCategory === "FLOOR_MAP") {
        setMenuCategory("ALL");
      } else {
        renderMenuGrid();
      }
      document.getElementById("add-item-name").value = "";
      document.getElementById("add-item-price").value = "";
      document.getElementById("add-item-cogs").value = "";
      document.getElementById("add-item-bottle").value = "";
      document.getElementById("add-item-pour").value = "";
      document.getElementById("add-item-custom-mods").value = "";
      showCarbonToast("✅ '" + name + "' saved & immediately live on active POS skin!", "ok");
    }
    await loadVipReservationsLive();
      await loadOpenTabs();
      if (ins && ins.data && ins.data.id) {
        recallOpenTab(ins.data.id);
        setMenuCategory("ALL");
      }
      // 4. Unified Sub-Groups (Apps, Desserts, Custom) + NA_BEV + "+ Add Menu Button" + Ring-Time App Sync
    function getUnifiedSubgroupListForCat(catVal) {
      const cu = String(catVal || "").toUpperCase();
      let presets = ["GENERAL"];
      if (cu === "FOOD" || cu === "KITCHEN") {
        presets = ["APPETIZER", "ENTREES", "HANDHELDS", "SIDES", "DESSERT"];
      } else if (cu === "NA_BEV") {
        presets = ["NA_BEV", "MOCKTAILS", "SODAS / JUICE", "ENERGY / WATER"];
      } else if (cu === "VIP SERVICE") {
        presets = ["VIP BOTTLES", "CHAMPAGNE", "PACKAGES"];
      } else {
        presets = ["SPIRITS", "COCKTAILS", "DRAFT BEER", "BOTTLE BEER", "WINE", "CHAMPAGNE"];
      }
      const customDb = (menuSubgroupsList || []).map(function(s) { return String(s.name || "").trim().toUpperCase(); }).filter(Boolean);
      const fromItems = (menuItems || []).map(function(m) { return String(m.subcategory || m.subgroup_name || "").trim().toUpperCase(); }).filter(Boolean);
      return Array.from(new Set(presets.concat(customDb, fromItems)));
    }
     
    function syncSubCatOptionsForForm(catSelectId, subSelectId, preferredVal) {
      const catEl = document.getElementById(catSelectId);
      const subEl = document.getElementById(subSelectId);
      if (!catEl || !subEl) return;
      const list = getUnifiedSubgroupListForCat(catEl.value);
      const cur = String(preferredVal !== undefined ? preferredVal : (subEl.value || "")).trim().toUpperCase();
      subEl.innerHTML = list.map(function(sg) {
        return '<option value="' + escHtml(sg) + '">' + escHtml(sg) + '</option>';
      }).join("");
      if (cur && list.includes(cur)) subEl.value = cur;
      else if (String(catEl.value || "").toUpperCase() === "NA_BEV") subEl.value = "NA_BEV";
    }
          <!-- QUICK-ADD SINGLE MENU ITEM + MULTI-SELECT MODIFIER GROUPS + INLINE CUSTOM MODIFIERS -->
      <div class="titanium-panel rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-black uppercase tracking-wider text-emerald-400">➕ Quick-Add Single Menu Item</h3>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <input id="add-item-name" type="text" placeholder="Item Name (e.g. Lemon Pepper Wings)" class="col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
          <select id="add-item-cat" onchange="syncSubCatOptionsForForm('add-item-cat','add-item-subcat')" class="col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white">
            <option value="SPIRITS">BAR • SPIRITS (Service Bar KDS + 1.5oz)</option>
            <option value="COCKTAILS">BAR • COCKTAILS (Service Bar KDS + 1.5oz)</option>
            <option value="BEER / WINE">BAR • BEER / WINE</option>
            <option value="NA_BEV">🥤 NA BEV • MOCKTAILS / SODAS / ENERGY (0oz)</option>
            <option value="VIP SERVICE">VIP • BOTTLE SERVICE (25.36oz)</option>
            <option value="FOOD">FOOD • ENTREES & APPS (Kitchen KDS)</option>
            <option value="KITCHEN">FOOD • SIDES & DESSERTS (Kitchen KDS)</option>
            <option value="OWNER_SKIN">👑 OWNER'S SKIN • OFF-MENU / COMP VAULT (PIN Locked)</option>
          </select>
          <div class="col-span-2 flex gap-1.5">
            <select id="add-item-subcat" class="flex-1 bg-slate-950 border border-teal-500/40 rounded-lg px-2.5 py-2 text-teal-200 font-bold"></select>
            <button type="button" onclick="promptNewMenuSubgroup('add-item-cat','add-item-subcat')" class="px-2.5 py-2 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/50 text-teal-300 font-black whitespace-nowrap">+ Sub-Group</button>
          </div>
          <div class="col-span-2">
            <label class="block text-[10px] font-bold text-purple-300 uppercase mb-1">Modifier Group(s) — Multi-Select Supported (Ctrl/Tap)</label>
            <select id="add-item-modgroup" multiple size="3" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"></select>
          </div>
          <input id="add-item-price" type="number" step="0.01" placeholder="Retail Price ($)" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
          <input id="add-item-cogs" type="number" step="0.01" placeholder="Wholesale COGS ($)" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
          <input id="add-item-bottle" type="text" placeholder="Linked Liquor/Food SKU" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
          <div class="grid grid-cols-2 gap-2">
            <input id="add-item-pour" type="number" step="0.25" placeholder="Oz (1.5)" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
            <input id="add-item-priority" type="number" placeholder="Order" value="10" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white" />
          </div>
          <input id="add-item-custom-mods" type="text" placeholder="Inline Add-Ons (Name:Price:COGS e.g. Extra Crispy:0:0, All Flats:2.50:0.65)" class="col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sky-200" />
          // 7. INTERACTIVE 2D VIP FLOOR PLAN + CARBON | FEEDER RESERVATION & DEPOSIT SYNC
    async function loadVipReservationsLive() {
      vipReservationsList = await fetchScopedOrFallback("vip_reservations", "created_at", false, 100);
    }
async function seatFeederVipReservation(resId, seatName) {
      const r = (vipReservationsList || []).find(function(x) { return String(x.id) === String(resId); });
      if (!r) return;
      const staffSel = document.getElementById("vip-assign-staff-" + resId);
      const assignedId = staffSel ? staffSel.value : (currentUser ? currentUser.id : null);
      const assignedStaff = staffList.find(function(s) { return String(s.id) === String(assignedId); }) || currentUser || { id: null, full_name: "VIP Host" };
      const depositAmt = Number(r.deposit_amount || r.prepaid_deposit || r.amount_paid || 0);
      const guestName = r.guest_name || r.customer_name || "VIP Guest";
      const partySz = Math.max(1, parseInt(r.party_size || r.guests || "4", 10) || 4);
      const tabTitle = seatName + " • " + guestName;
      const chkNum = await ensureAllocatedCheckNumber();

      const ins = await safeInsertWithColumnFallback("orders", {
        venue_id: VENUE_ID,
        check_number: chkNum,
        staff_id: assignedStaff.id,
        staff_name: assignedStaff.full_name,
        station_name: terminalStationId,
        tab_name: tabTitle,
        table_code: seatName,
        service_mode: "TABLE_SERVICE",
        order_mode: "DINE_IN",
        order_source: "CARBON_FEEDER_VIP",
        feeder_booking_id: String(r.id),
        prepaid_deposit_amount: depositAmt,
        discount_amount: depositAmt,
        auto_grat_pct: 18,
        guest_count_stated: partySz,
        status: "OPEN",
        items: []
      });

      await safeUpdateWithColumnFallback("vip_reservations", "id", r.id, {
        status: "SEATED",
        assigned_staff_id: assignedStaff.id,
        assigned_staff_name: assignedStaff.full_name
      });

    renderFloorMap = function() {
      const container = document.getElementById("floor-map-grid");
      if (!container) return;
      const feederUnlocked = isCartridgeUnlocked("FEEDER") || isInstallerSessionActive;
      const use2d = floorViewRenderMode === "2D" || (floorViewRenderMode === "AUTO" && feederUnlocked);
      const activeSections = (Array.isArray(floorSections) && floorSections.length) ? floorSections : DEFAULT_FLOOR_SECTIONS;

      const modeHeader =
        '<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3.5 py-2 text-xs">' +
          '<div class="flex items-center gap-2">' +
            '<button type="button" onclick="floorViewRenderMode=\'GRID\';renderFloorMap();" class="px-2.5 py-1 rounded-lg font-bold ' + (!use2d ? "bg-emerald-500 text-slate-950 font-black" : "bg-slate-950 text-slate-300 border border-slate-700") + '">🪑 Standard Seat Grid</button>' +
            '<button type="button" onclick="if(!isCartridgeUnlocked(\'FEEDER\')&&!isInstallerSessionActive){window.open(formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.FEEDER),\'_blank\');return;}floorViewRenderMode=\'2D\';loadVipReservationsLive().then(renderFloorMap);" class="px-2.5 py-1 rounded-lg font-bold ' + (use2d ? "bg-sky-500 text-slate-950 font-black" : "bg-slate-950 text-sky-300 border border-sky-500/40") + '">' +
              (feederUnlocked ? "🗺️ 2D Interactive VIP Floor Plan (Feeder Live)" : "🔒 2D Interactive VIP Floor Plan (Upgrade)") +
            '</button>' +
          '</div>' +
          (feederUnlocked
            ? '<button type="button" onclick="loadVipReservationsLive().then(renderFloorMap)" class="text-[11px] font-bold text-sky-300 hover:text-white">↻ Sync Feeder Bookings</button>'
            : '<a href="' + formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.FEEDER) + '" target="_blank" rel="noopener" class="text-[11px] font-black text-amber-300 hover:underline">⚡ Unlock Feeder Floor-Plan & Deposit Sync →</a>') +
        '</div>';

      if (!use2d) {
        container.innerHTML = modeHeader + activeSections.map(function(sec) {
          const seatButtons = (sec.seats || []).map(function(seatObj) {
            const seatName = typeof seatObj === "string" ? seatObj : (seatObj.name || "Table");
            const matchingTab = openTabsList.find(function(t) {
              return (t.tab_name || "").toLowerCase().indexOf(seatName.toLowerCase()) === 0 ||
                     (t.table_code || "").toLowerCase() === seatName.toLowerCase();
            });

  
         
