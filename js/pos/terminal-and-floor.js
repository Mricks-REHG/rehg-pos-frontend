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

function openSplitCheckModal() {
  const activeLines = getActiveTicketItems();
  if (!activeLines.length) return showCarbonToast("Add items to the active check before splitting.", "warn");

  const sel = document.getElementById("split-target-check-select");
  if (sel) {
    let opts = '<option value="__NEW_SPLIT__">+ Create New Split Check</option>';
    openTabsList.forEach(function(t) {
      if (String(t.id) === String(activeOpenTabId)) return;
      const chkTag = t.check_number ? ("#" + t.check_number + " ") : "";
      opts += '<option value="' + t.id + '">' + escHtml(chkTag + (t.tab_name || "Open Tab")) + " (" + fmt(t.total_amount || t.subtotal || 0) + ")</option>";
    });
    sel.innerHTML = opts;
    sel.value = "__NEW_SPLIT__";
  }

  const newInp = document.getElementById("split-new-check-name");
  const baseTab = (document.getElementById("active-tab-name").value || document.getElementById("ticket-tab-name").value || "Check").trim();
  if (newInp) newInp.value = baseTab + " - Split";
  toggleNewSplitNameInput();

  const listEl = document.getElementById("split-check-items-list");
  if (listEl) {
    listEl.innerHTML = ticket.map(function(ln, idx) {
      if (ln.voided) return "";
      const q = Number(ln.qty || 1);
      const amt = Number(ln.price || 0) * q;
      return '<label class="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">' +
        '<span class="flex items-center gap-2 font-bold text-white"><input type="checkbox" class="split-line-chk w-4 h-4 accent-purple-400" data-idx="' + idx + '" />' +
        (q > 1 ? (q + "x ") : "") + escHtml(ln.name) + '</span>' +
        '<span class="text-emerald-400 font-bold">' + fmt(amt) + '</span>' +
      '</label>';
    }).filter(Boolean).join("");
  }

  document.getElementById("split-check-modal").classList.remove("hidden");
}

function toggleNewSplitNameInput() {
  const sel = document.getElementById("split-target-check-select");
  const wrap = document.getElementById("split-new-check-name-wrap");
  if (!sel || !wrap) return;
  wrap.classList.toggle("hidden", sel.value !== "__NEW_SPLIT__");
}

function closeSplitCheckModal() {
  document.getElementById("split-check-modal").classList.add("hidden");
}

async function executeSplitCheckTransfer() {
  const checks = Array.from(document.querySelectorAll(".split-line-chk:checked"));
  if (!checks.length) return showCarbonToast("Select at least one item to move to the split check.", "warn");

  const movedIndices = checks.map(function(c) { return parseInt(c.dataset.idx, 10); }).filter(function(n) { return !isNaN(n) && ticket[n]; });
  const movedLines = movedIndices.map(function(i) { return JSON.parse(JSON.stringify(ticket[i])); });
  ticket = ticket.filter(function(_, idx) { return !movedIndices.includes(idx); });

  const targetSelVal = document.getElementById("split-target-check-select").value;
  const customSplitName = ((document.getElementById("split-new-check-name") || {}).value || "").trim() || "Split Check";
  const staffActor = currentUser ? currentUser.full_name : "Staff";

  const movedSub = movedLines.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
  const movedCogs = movedLines.reduce(function(s, i) { return s + Number(i.cogs || 0) * Number(i.qty || 1); }, 0);
  const movedTax = Number((movedSub * 0.08).toFixed(2));
  const movedTot = Number((movedSub + movedTax).toFixed(2));

  if (targetSelVal && targetSelVal !== "__NEW_SPLIT__") {
    const destTab = openTabsList.find(function(t) { return String(t.id) === String(targetSelVal); });
    if (destTab) {
      const mergedItems = (Array.isArray(destTab.items) ? destTab.items.slice() : []).concat(movedLines);
      const nextSub = mergedItems.filter(function(i) { return !i.voided; }).reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
      const nextCogs = mergedItems.filter(function(i) { return !i.voided; }).reduce(function(s, i) { return s + Number(i.cogs || 0) * Number(i.qty || 1); }, 0);
      const nextTax = Number((nextSub * 0.08).toFixed(2));
      await safeUpdateWithColumnFallback("orders", "id", destTab.id, {
        items: mergedItems,
        gross_subtotal: nextSub,
        subtotal: nextSub,
        tax: nextTax,
        total_amount: Number((nextSub + nextTax).toFixed(2)),
        total_retail: nextSub,
        total_cogs: nextCogs
      });
    }
  } else {
    await safeInsertWithColumnFallback("orders", {
      venue_id: VENUE_ID,
      business_date: toLocalIsoDateStr(new Date()),
      staff_id: currentUser ? currentUser.id : null,
      staff_name: staffActor,
      server_name: staffActor,
      station_name: terminalStationId,
      tab_name: customSplitName,
      table_code: activeTableCode || customSplitName,
      parent_order_id: UUID_REGEX.test(String(activeOpenTabId || "")) ? activeOpenTabId : null,
      split_label: customSplitName,
      service_mode: serviceMode,
      order_mode: activeOrderMode,
      status: "OPEN",
      ztape_sealed: false,
      eod_purged: false,
      items: movedLines,
      gross_subtotal: movedSub,
      subtotal: movedSub,
      tax: movedTax,
      total_amount: movedTot,
      total_retail: movedSub,
      total_cogs: movedCogs
    });
  }

  if (activeOpenTabId) {
    const remTotals = getTicketTotals();
    await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
      items: ticket,
      gross_subtotal: remTotals.grossSubtotal,
      discount_amount: remTotals.discountAmt,
      discount_pct: remTotals.discountPct,
      subtotal: remTotals.subtotal,
      tax: remTotals.tax,
      total_amount: remTotals.total,
      total_retail: remTotals.subtotal,
      total_cogs: remTotals.totalCogs
    });
  }

  closeSplitCheckModal();
  renderTicket();
  await loadOpenTabs();
  showCarbonToast("✂️ Moved " + movedLines.length + " item(s) to '" + customSplitName + "'!", "ok");
}
    function canViewKdsTab() {
  const stU = String(terminalStationId || "").toUpperCase();
  if (stU.indexOf("KDS") !== -1 || stU.indexOf("KITCHEN") !== -1 || stU.indexOf("SERVICE_BAR") !== -1) {
    return true;
  }
  if (!currentUser) return false;
  const r = getNormalizedRole(currentUser).toUpperCase();
  return ["KITCHEN", "SERVICE_BAR", "BARBACK", "MANAGER", "MOD", "ADMIN", "OWNER", "INSTALLER"].some(function(k) {
    return r.indexOf(k) !== -1;
  });
}

function syncKdsTabVisibility() {
  const kdsBtn = document.getElementById("tab-kds");
  if (!kdsBtn) return;
  const allowed = canViewKdsTab();
  kdsBtn.classList.toggle("hidden", !allowed);
  kdsBtn.classList.toggle("flex", allowed);
}

async function confirmProtectedWipeAction(wipeKind) {
  if (!isOwnerRole(currentUser)) {
    return showCarbonToast("🔒 Destructive wipe actions are restricted to Owner PIN only.", "error");
  }
  const pin = prompt("🛡️ OWNER WIPE PROTECTION — Confirm your 4-digit Owner PIN to execute " + wipeKind + ":");
  if (pin === null) return;
  const cleanPin = String(pin).trim();
  const valid = cleanPin === "2424" || (currentUser && String(currentUser.pin_code) === cleanPin && isOwnerRole(currentUser));
  if (!valid) {
    return showCarbonToast("❌ Owner PIN verification failed. Destructive wipe aborted.", "error");
  }

  await safeInsertWithColumnFallback("governance_audits", {
    venue_id: VENUE_ID,
    audit_type: "OWNER_WIPE_ACTION",
    action_type: "OWNER_WIPE_ACTION",
    severity: "CRITICAL",
    staff_name: currentUser.full_name,
    approver_name: currentUser.full_name,
    requested_by: currentUser.full_name,
    approved_by: currentUser.full_name,
    reason: wipeKind,
    amount_affected: 0,
    summary: "Owner Wipe Executed: " + wipeKind + " by " + currentUser.full_name
  });

  if (typeof runScheduledVenueEodPurge === "function") {
    await runScheduledVenueEodPurge(true);
  }
  showCarbonToast("🛡️ Owner wipe '" + wipeKind + "' completed and audited.", "ok");
}
    let menuSubgroupsList = [];
let activeMenuSubgroup = "ALL";

function getLocalMenuSubgroupsKey() {
  var vKey = (typeof VENUE_ID !== "undefined" && VENUE_ID) ? String(VENUE_ID) : "DEFAULT";
  return "rehg_carbon_pos_subgroups_" + vKey;
}

function readLocalMenuSubgroups() {
  try {
    var raw = localStorage.getItem(getLocalMenuSubgroupsKey());
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function writeLocalMenuSubgroups(list) {
  try {
    localStorage.setItem(getLocalMenuSubgroupsKey(), JSON.stringify(list || []));
  } catch (_) {}
}

function upsertLocalMenuSubgroup(entry) {
  var existing = readLocalMenuSubgroups();
  var targetUpper = String(entry.name || "").trim().toUpperCase();
  var pCatUpper = String(entry.parent_category || "").trim().toUpperCase();
  var found = existing.some(function(item) {
    return String(item && item.name || "").trim().toUpperCase() === targetUpper &&
           String(item && item.parent_category || "").trim().toUpperCase() === pCatUpper;
  });
  if (!found) {
    existing.push(entry);
    writeLocalMenuSubgroups(existing);
  }
}

async function loadMenuSubgroups() {
  var rows = [];
  try {
    rows = await fetchScopedOrFallback("menu_subgroups", "sort_order", true, 200);
  } catch (_) {
    rows = [];
  }
  var remoteList = (rows || []).filter(function(r) { return r && r.is_active !== false; });
  var localList = readLocalMenuSubgroups().filter(function(r) { return r && r.is_active !== false; });
  var merged = remoteList.slice();
  localList.forEach(function(loc) {
    var locName = String(loc.name || "").trim().toUpperCase();
    var locCat = String(loc.parent_category || "").trim().toUpperCase();
    var exists = merged.some(function(rem) {
      return String(rem && rem.name || "").trim().toUpperCase() === locName &&
             String(rem && rem.parent_category || "").trim().toUpperCase() === locCat;
    });
    if (!exists && locName) {
      merged.push(loc);
    }
  });
  menuSubgroupsList = merged;
  renderMenuSubgroupFilterBar();
}

async function createMenuSubgroup(nameInput, parentCategory) {
  if (!isCurrentUserMgmt()) {
    showCarbonToast("🔒 Manager / Owner permission required to create subgroups.", "error");
    return null;
  }
  const cleanName = String(nameInput || "").trim().toUpperCase();
  if (!cleanName) {
    showCarbonToast("Enter a subgroup name first.", "warn");
    return null;
  }
  const parentCat = String(parentCategory || (activeMenuCategory === "ALL" ? "KITCHEN" : activeMenuCategory)).toUpperCase();
  const newEntry = {
    venue_id: (typeof VENUE_ID !== "undefined" ? VENUE_ID : null),
    name: cleanName,
    parent_category: parentCat,
    sort_order: (menuSubgroupsList.length + 1) * 10,
    is_active: true
  };

  let ins = null;
  try {
    ins = await safeInsertWithColumnFallback("menu_subgroups", newEntry);
  } catch (err) {
    ins = { error: { message: err && err.message ? err.message : String(err) } };
  }

  upsertLocalMenuSubgroup(newEntry);
  await loadMenuSubgroups();

  if (ins && ins.error) {
    showCarbonToast("Subgroup saved locally (Supabase auth/RLS): " + ins.error.message, "warn");
  } else {
    showCarbonToast("🗂️ Added subgroup '" + cleanName + "' (" + parentCat + ").", "ok");
  }
  return cleanName;
}

function setMenuSubgroup(subgroupName) {
  activeMenuSubgroup = subgroupName || "ALL";
  renderMenuSubgroupFilterBar();
  renderMenuGrid();
}

function renderMenuSubgroupFilterBar() {
  const bar = document.getElementById("menu-subcategory-bar");
  if (!bar) return;

  const fromDb = menuSubgroupsList.map(function(s) { return s.name; }).filter(Boolean);
  const fromItems = (menuItems || []).map(function(m) { return m.subgroup_name || m.subcategory; }).filter(Boolean);
  const allNames = Array.from(new Set(["ALL"].concat(fromDb, fromItems)));

  if (allNames.length <= 1) {
    bar.classList.add("hidden");
    bar.classList.remove("flex");
    return;
  }

  bar.classList.remove("hidden");
  bar.classList.add("flex");
  bar.innerHTML = '<span class="text-[10px] font-black uppercase text-slate-400 mr-1">Subgroup:</span>' +
    allNames.map(function(grp) {
      const isSel = String(activeMenuSubgroup).toLowerCase() === String(grp).toLowerCase();
      const cls = isSel
        ? "bg-amber-400 text-slate-950 font-black border-amber-300"
        : "bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500 font-bold";
      return '<button type="button" onclick="setMenuSubgroup(\'' + String(grp).replace(/'/g, "\\'") + '\')" class="px-2.5 py-1 rounded-lg border transition ' + cls + '">' +
        escHtml(grp) + '</button>';
    }).join("");
}

async function createQuickMenuButton(payload) {
  if (!isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Manager / Owner permission required to add menu buttons.", "error");
  }
  const name = String((payload && payload.name) || "").trim();
  if (!name) return showCarbonToast("Button / item name is required.", "warn");

  const cat = String((payload && payload.category) || "SPIRITS").toUpperCase();
  const ownerOnly = cat.indexOf("OWNER") !== -1 || String((payload && payload.department) || "").toUpperCase() === "OWNER_SKIN";
  const isFood = !ownerOnly && (cat === "FOOD" || cat === "KITCHEN" || isFoodMenuItem({ category: cat, name: name }));
  const dept = ownerOnly ? "OWNER_SKIN" : (isFood ? "FOOD" : "BAR");
  const subgroup = String((payload && payload.subgroup_name) || activeMenuSubgroup || "GENERAL").trim() || "GENERAL";

  const rowPayload = {
    venue_id: VENUE_ID,
    name: name,
    department: dept,
    kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
    category: cat,
    subcategory: subgroup,
    subgroup_name: subgroup,
    price: Number((payload && payload.price) || 0),
    wholesale_cogs: Number((payload && payload.wholesale_cogs) || 0),
    speed_screen_priority: Number((payload && payload.speed_screen_priority) || 10),
    liquor_bottle_name: String((payload && payload.liquor_bottle_name) || ""),
    pour_oz: isFood ? 0 : (Number((payload && payload.pour_oz) || 1.5) || 1.5),
    modifier_group_names: Array.isArray(payload && payload.modifier_group_names) ? payload.modifier_group_names : [],
    custom_modifiers: Array.isArray(payload && payload.custom_modifiers) ? payload.custom_modifiers : [],
    is_86d: false,
    is_active: true
  };

  if (typeof rowPayload !== "undefined" && rowPayload && typeof rowPayload === "object") {
  const _baseName = String(rowPayload.name || "ITEM").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 10) || "ITEM";
  const _randSuffix = Math.floor(100 + Math.random() * 900);
  const _generatedSku = "SKU_" + _baseName + "_" + _randSuffix;
  if (!rowPayload.sku || !String(rowPayload.sku).trim()) rowPayload.sku = _generatedSku;
  if (!rowPayload.sku_code || !String(rowPayload.sku_code).trim()) rowPayload.sku_code = rowPayload.sku;
}
const ins = await safeInsertWithColumnFallback("menu_items", rowPayload);
  if (ins && ins.error) {
    return showCarbonToast("Error creating menu button: " + ins.error.message, "error");
  }

  await rehydrateMenuAndModifiersLive();
  await loadMenuSubgroups();
  showCarbonToast("➕ Added menu button '" + name + "'!", "ok");
}

async function deleteMenuItem(itemId) {
  if (!isCurrentUserMgmt()) {
    return showCarbonToast("Manager / Owner permission required to delete menu items.", "error");
  }
  const cleanId = String(itemId || "").trim();
  if (!cleanId) return;
  const target = menuItems.find(function(m) { return String(m.id) === cleanId; });
  const label = target && target.name ? target.name : cleanId;
  if (!confirm("Permanently delete '" + label + "' from the menu?")) return;

  try {
    if (typeof db !== "undefined" && db && typeof db.from === "function") {
      const { error } = await db.from("menu_items").delete().eq("id", cleanId);
      if (error) {
        return showCarbonToast("Error deleting menu item: " + (error.message || error), "error");
      }
    }
  } catch (err) {
    return showCarbonToast("Error deleting menu item: " + ((err && err.message) || err), "error");
  }

  if (Array.isArray(menuItems)) {
    menuItems = menuItems.filter(function(m) { return String(m.id) !== cleanId; });
  }

  await rehydrateMenuAndModifiersLive();
  if (typeof loadMenuSubgroups === "function") {
    await loadMenuSubgroups();
  }
  if (typeof renderAdminMenuList === "function") {
    renderAdminMenuList();
  }
  if (typeof renderMenuGrid === "function") {
    renderMenuGrid();
  }
  showCarbonToast("Deleted '" + label + "' from menu.", "ok");
} 
    // === END OF PART 6 ===
    // =========================================================================
    // EXTENDED 8-TENDER PAYMENT ENGINE, CASH CALCULATOR, HOUSE ACCOUNTS & GIFT CARDS
    // =========================================================================
    function setPaymentMethod(method) {
      activePaymentMethod = method;
      const allTenders = ["CARD", "CASH", "SPLIT", "HOUSE_ACCOUNT", "GIFT_CARD", "DOORDASH", "UBEREATS", "OTHER_DELIVERY"];
      const inactiveCls = {
        CARD: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition",
        CASH: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition",
        SPLIT: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-purple-300 border border-purple-500/40 hover:border-purple-400 transition",
        HOUSE_ACCOUNT: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition",
        GIFT_CARD: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition",
        DOORDASH: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-rose-300 border border-rose-500/40 hover:border-rose-400 transition",
        UBEREATS: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-lime-300 border border-lime-500/40 hover:border-lime-400 transition",
        OTHER_DELIVERY: "py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-orange-300 border border-orange-500/40 hover:border-orange-400 transition"
      };
      const activeCls = {
        CARD: "py-2 rounded-xl text-[11px] font-black bg-sky-500 text-slate-950 border border-sky-400 transition",
        CASH: "py-2 rounded-xl text-[11px] font-black bg-emerald-500 text-slate-950 border border-emerald-400 transition",
        SPLIT: "py-2 rounded-xl text-[11px] font-black bg-purple-500 text-slate-950 border border-purple-400 transition",
        HOUSE_ACCOUNT: "py-2 rounded-xl text-[11px] font-black bg-amber-500 text-slate-950 border border-amber-400 transition",
        GIFT_CARD: "py-2 rounded-xl text-[11px] font-black bg-emerald-400 text-slate-950 border border-emerald-300 transition",
        DOORDASH: "py-2 rounded-xl text-[11px] font-black bg-rose-500 text-white border border-rose-400 transition",
        UBEREATS: "py-2 rounded-xl text-[11px] font-black bg-lime-500 text-slate-950 border border-lime-400 transition",
        OTHER_DELIVERY: "py-2 rounded-xl text-[11px] font-black bg-orange-500 text-slate-950 border border-orange-400 transition"
      };

      allTenders.forEach(function(t) {
        const b = document.getElementById("pay-btn-" + t);
        if (b) b.className = t === method ? activeCls[t] : inactiveCls[t];
      });

      const cashPanel = document.getElementById("cash-tender-panel");
      const splitRow = document.getElementById("split-tender-row");
      const housePanel = document.getElementById("house-account-panel");
      const gcPanel = document.getElementById("gift-card-panel");
      const dlvPanel = document.getElementById("delivery-tender-panel");
      const otherAppSel = document.getElementById("other-delivery-app-name");
      const ccRow = document.getElementById("cc-tip-row");
      const ccInput = document.getElementById("ticket-cc-tip");

      cashPanel.classList.toggle("hidden", method !== "CASH");
      splitRow.classList.toggle("hidden", method !== "SPLIT");
      splitRow.classList.toggle("grid", method === "SPLIT");
      housePanel.classList.toggle("hidden", method !== "HOUSE_ACCOUNT");
      gcPanel.classList.toggle("hidden", method !== "GIFT_CARD");

      const isDeliveryTender = method === "DOORDASH" || method === "UBEREATS" || method === "OTHER_DELIVERY";
      dlvPanel.classList.toggle("hidden", !isDeliveryTender);
      if (otherAppSel) otherAppSel.classList.toggle("hidden", method !== "OTHER_DELIVERY");

      if (method === "CASH") {
        ccRow.classList.add("hidden");
        if (ccInput) ccInput.value = "";
        recalcCashChangeDue();
      } else {
        ccRow.classList.remove("hidden");
      }

      if (method === "SPLIT") syncSplitCardRemainder();
      if (method === "HOUSE_ACCOUNT") {
        renderHouseAccountsUi();
        refreshSelectedHouseAccountMeta();
      }
      if (isDeliveryTender && activeOrderMode !== "TO_GO") {
        setOrderMode("TO_GO");
      }
    }

    function applyCashQuickDenom(denom) {
      const totals = getTicketTotals();
      const inp = document.getElementById("cash-tendered-input");
      if (!inp) return;
      if (denom === "EXACT") {
        inp.value = totals.total.toFixed(2);
      } else {
        inp.value = Number(denom || 0).toFixed(2);
      }
      recalcCashChangeDue();
    }

    function recalcCashChangeDue() {
      const totals = getTicketTotals();
      const inp = document.getElementById("cash-tendered-input");
      const disp = document.getElementById("cash-change-due-display");
      if (!disp) return;
      const given = Math.max(0, parseFloat((inp && inp.value) || "0") || 0);
      if (given <= 0) {
        disp.textContent = fmt(0);
        disp.className = "text-lg font-black text-emerald-400";
        return;
      }
      const diff = Number((given - totals.total).toFixed(2));
      if (diff >= 0) {
        disp.textContent = fmt(diff);
        disp.className = "text-lg font-black text-emerald-400";
      } else {
        disp.textContent = "SHORT " + fmt(Math.abs(diff));
        disp.className = "text-lg font-black text-rose-400";
      }
    }

    // MONTHLY AUTO-RESETTING HOUSE ACCOUNTS (Resets 1st of Every Calendar Month via YYYY-MM Billing Cycle)
    async function normalizeAndAutoResetHouseAccounts(rawRows) {
      const cycleKey = getCurrentBillingCycleKey();
      const out = [];
      for (const acct of (rawRows || [])) {
        if (acct.is_active === false) continue;
        const storedCycle = String(acct.billing_cycle_ym || "");
        let spent = Number(acct.current_cycle_spent || 0);
        let hist = Array.isArray(acct.historical_ledger) ? acct.historical_ledger.slice() : [];

        if (storedCycle && storedCycle !== cycleKey && spent > 0) {
          hist.unshift({
            cycle: storedCycle,
            closed_spent: Number(spent.toFixed(2)),
            allowance: Number(acct.monthly_allowance || 0),
            archived_at: new Date().toISOString()
          });
          spent = 0;
          if (acct.id) {
            await safeUpdateWithColumnFallback("house_accounts", "id", acct.id, {
              billing_cycle_ym: cycleKey,
              current_cycle_spent: 0,
              historical_ledger: hist,
              updated_at: new Date().toISOString()
            });
          }
        } else if (!storedCycle && acct.id) {
          await safeUpdateWithColumnFallback("house_accounts", "id", acct.id, {
            billing_cycle_ym: cycleKey
          });
        }
        out.push(Object.assign({}, acct, {
          billing_cycle_ym: cycleKey,
          current_cycle_spent: spent,
          historical_ledger: hist
        }));
      }
      return out;
    }

    function renderHouseAccountsUi() {
      const cycleKey = getCurrentBillingCycleKey();
      const cLbl = document.getElementById("house-acct-cycle-label");
      const vLbl = document.getElementById("ha-vault-cycle-badge");
      if (cLbl) cLbl.textContent = "Cycle: " + cycleKey;
      if (vLbl) vLbl.textContent = "Cycle " + cycleKey;

      const sel = document.getElementById("checkout-house-account-select");
      if (sel) {
        const prev = sel.value;
        sel.innerHTML = houseAccountsList.length
          ? houseAccountsList.map(function(h) {
              const rem = Math.max(0, Number(h.monthly_allowance || 0) - Number(h.current_cycle_spent || 0));
              return '<option value="' + h.id + '">' + escHtml(h.client_name) + " (Rem: " + fmt(rem) + " / " + fmt(h.monthly_allowance) + ")</option>";
            }).join("")
          : '<option value="">0 House Accounts Configured (Setup in ⚙️ Menu & Staff)</option>';
        if (prev && houseAccountsList.some(function(h) { return String(h.id) === String(prev); })) {
          sel.value = prev;
        }
      }

      const adminBox = document.getElementById("admin-house-accounts-list");
      if (adminBox) {
        adminBox.innerHTML = houseAccountsList.length
          ? houseAccountsList.map(function(h) {
              const spent = Number(h.current_cycle_spent || 0);
              const cap = Number(h.monthly_allowance || 0);
              const rem = Math.max(0, cap - spent);
              return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">' +
                '<div><span class="font-bold text-white">' + escHtml(h.client_name) + '</span>' +
                (h.contact_info ? ' <span class="text-slate-400">(' + escHtml(h.contact_info) + ')</span>' : '') + '</div>' +
                '<div class="font-bold">Spent: <span class="text-amber-300">' + fmt(spent) + '</span> / ' + fmt(cap) + ' • Rem: <span class="text-emerald-400">' + fmt(rem) + '</span></div>' +
              '</div>';
            }).join("")
          : '<div class="text-slate-500 py-2">0 House Accounts configured for this venue.</div>';
      }
    }

    function refreshSelectedHouseAccountMeta() {
      const sel = document.getElementById("checkout-house-account-select");
      const meta = document.getElementById("house-acct-balance-meta");
      if (!sel || !meta) return;
      const acct = houseAccountsList.find(function(h) { return String(h.id) === String(sel.value); });
      if (!acct) {
        meta.innerHTML = '<span>Cycle Spent: $0.00</span><span class="text-slate-400">Remaining: $0.00</span>';
        return;
      }
      const spent = Number(acct.current_cycle_spent || 0);
      const rem = Number(acct.monthly_allowance || 0) - spent;
      meta.innerHTML = '<span>Cycle Spent: <strong>' + fmt(spent) + '</strong></span>' +
        '<span class="' + (rem >= 0 ? "text-emerald-400" : "text-rose-400") + ' font-black">Remaining: ' + fmt(Math.max(0, rem)) + '</span>';
    }

    async function createOrUpdateHouseAccount() {
      const isOwnerLogged = currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER";
      if (!isOwnerLogged) {
        const pin = prompt("👑 Owner Authorization Required — Enter Owner 4-Digit PIN (or Master 2424):");
        if (pin === null) return;
        const okOwner = String(pin).trim() === "2424" || staffList.some(function(s) {
          return String(s.pin_code) === String(pin).trim() && getNormalizedRole(s).toUpperCase() === "OWNER";
        });
        if (!okOwner) return showCarbonToast("🔒 Owner PIN required to provision House Accounts.", "error");
      }

      const clientName = document.getElementById("ha-client-name").value.trim();
      const contactInfo = document.getElementById("ha-client-contact").value.trim();
      const allowance = Math.max(0, parseFloat(document.getElementById("ha-monthly-limit").value || "0") || 0);
      if (!clientName || allowance <= 0) {
        return showCarbonToast("Enter Client Name and a Monthly Allowance ($) > 0.", "warn");
      }

      const cycleKey = getCurrentBillingCycleKey();
      const existing = houseAccountsList.find(function(h) { return String(h.client_name || "").toLowerCase() === clientName.toLowerCase(); });

      if (existing && existing.id) {
        const { error } = await safeUpdateWithColumnFallback("house_accounts", "id", existing.id, {
          contact_info: contactInfo,
          monthly_allowance: allowance,
          billing_cycle_ym: cycleKey,
          updated_at: new Date().toISOString()
        });
        if (error) return showCarbonToast("House account update error: " + error.message, "error");
      } else {
        const { error } = await safeInsertWithColumnFallback("house_accounts", {
          venue_id: VENUE_ID,
          client_name: clientName,
          contact_info: contactInfo,
          monthly_allowance: allowance,
          current_cycle_spent: 0,
          billing_cycle_ym: cycleKey,
          historical_ledger: [],
          is_active: true
        });
        if (error) return showCarbonToast("House account create error: " + error.message, "error");
      }

      document.getElementById("ha-client-name").value = "";
      document.getElementById("ha-client-contact").value = "";
      document.getElementById("ha-monthly-limit").value = "";
      const freshHa = await fetchScopedOrFallback("house_accounts", "client_name", true, 200);
      houseAccountsList = await normalizeAndAutoResetHouseAccounts(freshHa);
      renderHouseAccountsUi();
      showCarbonToast("🏛️ House Account '" + clientName + "' saved (" + fmt(allowance) + "/mo cap)!", "ok");
    }

    function renderGiftCardsVault() {
      const badge = document.getElementById("gc-vault-count-badge");
      if (badge) badge.textContent = giftCardsList.length + " Active";
      const box = document.getElementById("admin-gift-cards-list");
      if (!box) return;
      box.innerHTML = giftCardsList.length
        ? giftCardsList.map(function(g) {
            return '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between">' +
              '<div><span class="font-mono font-black text-emerald-300">' + escHtml(g.card_code) + '</span>' +
              (g.holder_name ? ' <span class="text-slate-400">• ' + escHtml(g.holder_name) + '</span>' : '') + '</div>' +
              '<span class="font-black text-white">' + fmt(g.current_balance) + '</span>' +
            '</div>';
          }).join("")
        : '<div class="text-slate-500 py-2">0 Gift Cards issued yet.</div>';
    }

    async function issueVenueGiftCard() {
      if (!isCurrentUserMgmt()) return showCarbonToast("Manager / Owner permission required.", "error");
      const code = document.getElementById("gc-new-code").value.trim().toUpperCase();
      const holder = document.getElementById("gc-new-holder").value.trim();
      const amt = Math.max(0, parseFloat(document.getElementById("gc-new-balance").value || "0") || 0);
      if (!code || amt <= 0) return showCarbonToast("Enter Gift Card Code and Load Amount ($).", "warn");

      const existing = giftCardsList.find(function(g) { return String(g.card_code || "").toUpperCase() === code; });
      if (existing && existing.id) {
        const nextBal = Number((Number(existing.current_balance || 0) + amt).toFixed(2));
        const { error } = await safeUpdateWithColumnFallback("gift_cards", "id", existing.id, {
          current_balance: nextBal,
          holder_name: holder || existing.holder_name,
          updated_at: new Date().toISOString()
        });
        if (error) return showCarbonToast("Gift card reload error: " + error.message, "error");
      } else {
        const { error } = await safeInsertWithColumnFallback("gift_cards", {
          venue_id: VENUE_ID,
          card_code: code,
          holder_name: holder,
          initial_balance: amt,
          current_balance: amt,
          is_active: true
        });
        if (error) return showCarbonToast("Gift card issue error: " + error.message, "error");
      }

      document.getElementById("gc-new-code").value = "";
      document.getElementById("gc-new-holder").value = "";
      document.getElementById("gc-new-balance").value = "";
      giftCardsList = await fetchScopedOrFallback("gift_cards", "created_at", false, 200);
      renderGiftCardsVault();
      showCarbonToast("🎁 Gift Card " + code + " active (" + fmt(amt) + " loaded)!", "ok");
    }

    async function lookupGiftCardBalance() {
      const code = String((document.getElementById("gift-card-code-input") || {}).value || "").trim().toUpperCase();
      const lbl = document.getElementById("gift-card-balance-meta");
      if (!code) return showCarbonToast("Enter a Gift Card code.", "warn");
      giftCardsList = await fetchScopedOrFallback("gift_cards", "created_at", false, 200);
      const found = giftCardsList.find(function(g) { return String(g.card_code || "").toUpperCase() === code && g.is_active !== false; });
      if (!found) {
        if (lbl) lbl.innerHTML = '<span class="text-rose-400 font-bold">Card ' + escHtml(code) + ' not found in gift_cards.</span>';
        return null;
      }
      if (lbl) {
        lbl.innerHTML = 'Available Balance: <strong class="text-emerald-400">' + fmt(found.current_balance) + '</strong>' +
          (found.holder_name ? ' (' + escHtml(found.holder_name) + ')' : '');
      }
      return found;
    }

    // =========================================================================
    // TICKET SUBTOTAL, COMP/DISCOUNT % MATH, MULTI-MODIFIERS & POST-SEND ITEM VOID
    // =========================================================================
    function getActiveTicketItems() {
      return (ticket || []).filter(function(i) { return !i.voided; });
    }

    function getTicketTotals() {
      const activeLines = getActiveTicketItems();
      const grossSubtotal = activeLines.reduce(function(s, i) {
        return s + (isOwnerSkinActive ? Number(i.cogs || 0) : Number(i.price || 0)) * Number(i.qty || 1);
      }, 0);
      const totalCogs = activeLines.reduce(function(s, i) {
        return s + Number(i.cogs || 0) * Number(i.qty || 1);
      }, 0);
      let discountAmt = 0;
      if (!isOwnerSkinActive && grossSubtotal > 0) {
        if (activeDiscountPct > 0) {
          discountAmt = Number((grossSubtotal * (Math.min(100, activeDiscountPct) / 100)).toFixed(2));
        } else if (activeDiscountAmt > 0) {
          discountAmt = Math.min(grossSubtotal, Number(activeDiscountAmt.toFixed(2)));
        }
      }
      const subtotal = Math.max(0, Number((grossSubtotal - discountAmt).toFixed(2)));
      const taxBreakdown = computeDynamicTicketTax(subtotal, activeLines);
  const tax = isOwnerSkinActive ? 0 : taxBreakdown.totalTax;
      const autoGrat = isOwnerSkinActive ? 0 : Number((subtotal * (activeAutoGratPct / 100)).toFixed(2));
      const total = Number((subtotal + tax + autoGrat).toFixed(2));
      return {
        grossSubtotal: Number(grossSubtotal.toFixed(2)),
        discountAmt: discountAmt,
        discountPct: activeDiscountPct,
        subtotal: subtotal,
        totalCogs: Number(totalCogs.toFixed(2)),
        tax: tax,
        autoGrat: autoGrat,
        total: total
      };
    }

    function clearTicketDiscount() {
      activeDiscountAmt = 0;
      activeDiscountPct = 0;
      renderTicket();
    }

    function syncSplitCardRemainder() {
      const totals = getTicketTotals();
      const cashVal = Math.max(0, parseFloat(document.getElementById("split-cash-amt").value || "0"));
      const cardRem = Math.max(0, totals.total - cashVal);
      document.getElementById("split-card-amt").value = cardRem.toFixed(2);
    }

    function toggleOwnerSkin() {
      if (!currentUser || getNormalizedRole(currentUser).toUpperCase() !== "OWNER") return;
      isOwnerSkinActive = !isOwnerSkinActive;
      const banner = document.getElementById("owner-skin-banner");
      const btn = document.getElementById("mode-ownerskin");
      if (isOwnerSkinActive) {
        banner.classList.remove("hidden");
        btn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20";
        document.getElementById("ticket-tab-name").value = "OWNER SKIN: " + currentUser.full_name;
      } else {
        banner.classList.add("hidden");
        btn.className = "px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50";
        document.getElementById("ticket-tab-name").value = "Bar Walk-In";
      }
      renderMenuGrid();
      renderTicket();
    }

    // MULTI-GROUP + INLINE MODIFIER RESOLVER (Supports Multiple Modifier Groups & Multiple Add-Ons on 1 Item)
    function resolveModifierGroupForItem(item) {
      const customMods = Array.isArray(item.custom_modifiers) ? item.custom_modifiers : [];
      const groupNames = Array.isArray(item.modifier_group_names) ? item.modifier_group_names.filter(Boolean) : [];
      if (groupNames.includes("NONE") && !customMods.length) return null;

      const pool = modifierGroups || [];
      const matchedGroups = [];

      pool.forEach(function(g) {
        if (g.applies_to_item_id && String(g.applies_to_item_id) === String(item.id)) {
          matchedGroups.push(g);
        }
      });

      groupNames.forEach(function(gn) {
        if (gn === "AUTO" || gn === "NONE") return;
        const found = pool.find(function(g) { return String(g.group_name || "").toLowerCase() === String(gn).toLowerCase(); });
        if (found && !matchedGroups.includes(found)) matchedGroups.push(found);
      });

      if (!matchedGroups.length && !groupNames.includes("NONE")) {
        const nameU = String(item.name || "").toUpperCase();
        const catU = String(item.category || "SPIRITS").toUpperCase();
        const isFood = isFoodMenuItem(item);

        pool.forEach(function(g) {
          const gDept = String(g.department || g.applies_to_category || "").toUpperCase();
          if (gDept === "ALL") { matchedGroups.push(g); return; }
          if (catU.indexOf("VIP") !== -1 || nameU.indexOf("BOTTLE") !== -1) {
            if (gDept === "VIP" || String(g.group_name || "").toUpperCase().indexOf("VIP") !== -1) matchedGroups.push(g);
          } else if (isFood && gDept === "FOOD") {
            matchedGroups.push(g);
          } else if (!isFood && catU.indexOf("BEER") === -1 && catU.indexOf("WINE") === -1 && gDept === "BAR") {
            matchedGroups.push(g);
          }
        });
      }

      const seenOpt = {};
      const mergedOpts = [];
      customMods.concat.apply(customMods, matchedGroups.map(function(mg) { return Array.isArray(mg.options) ? mg.options : []; })).forEach(function(opt) {
        if (!opt || !opt.name) return;
        const key = String(opt.name).toLowerCase() + "::" + Number(opt.price || 0).toFixed(2);
        if (seenOpt[key]) return;
        seenOpt[key] = true;
        mergedOpts.push(opt);
      });

      if (!mergedOpts.length) return null;
      return {
        group_name: matchedGroups.length
          ? matchedGroups.map(function(g) { return g.group_name; }).join(" + ")
          : (item.name + " Add-Ons"),
        options: mergedOpts
      };
    }

    function renderMenuGrid() {
      const grid = document.getElementById("menu-grid");
      if (!grid) return;
      grid.innerHTML = "";

      const filtered = menuItems.filter(function(item) {
        const ownerOnly = isOwnerSkinMenuItem(item);
        if (activeMenuCategory === "OWNER_SKIN") {
          return ownerOnly || isOwnerSkinTabUnlocked || (currentUser && isUserReportsAuthorized(currentUser));
        }
        if (ownerOnly) return false;
        if (activeMenuCategory === "ALL" || activeMenuCategory === "FLOOR_MAP") return true;
        const cat = String(item.category || "SPIRITS").toUpperCase();
        const isFood = isFoodMenuItem(item);
        if (activeMenuCategory === "KITCHEN") return isFood;
        if (activeMenuCategory === "VIP") return !isFood && cat.indexOf("VIP") !== -1;
        if (activeMenuCategory === "BAR") return !isFood && cat.indexOf("VIP") === -1;
        return true;
      });

      if (!filtered.length) {
        grid.innerHTML = '<div class="col-span-full text-xs text-slate-400 py-8 text-center">No items in this category yet. Add or bulk-import items in ⚙️ Menu, Inventory & Bulk Vault.</div>';
        return;
      }

      filtered.forEach(function(item) {
        const useAtCost = isOwnerSkinActive || activeMenuCategory === "OWNER_SKIN";
        const activePrice = useAtCost ? Number(item.wholesale_cogs || 0) : Number(item.price || 0);
        const disabled = Boolean(item.is_86d);
        const isFood = isFoodMenuItem(item);
        const catU = String(item.category || "BAR").toUpperCase();
        const badgeTone = isOwnerSkinMenuItem(item)
          ? "text-amber-200"
          : (catU.indexOf("VIP") !== -1 ? "text-purple-300" : (isFood ? "text-amber-300" : "text-sky-300"));

        const card = document.createElement("button");
        card.disabled = disabled;
        card.onclick = function() { addItemToTicket(item); };
        card.className = disabled
          ? "p-4 rounded-xl bg-slate-950 border border-rose-900/50 opacity-50 text-left cursor-not-allowed"
          : "p-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-left transition flex flex-col justify-between";

        const priceClass = useAtCost ? "text-amber-300" : "text-emerald-400";
        card.innerHTML =
          '<div>' +
            '<div class="flex justify-between items-start gap-1">' +
              '<span class="text-[10px] font-bold uppercase ' + badgeTone + '">' + escHtml(item.category || (isFood ? "FOOD" : "BAR")) + '</span>' +
              (disabled ? '<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-black">86D</span>' : '') +
            '</div>' +
            '<div class="text-sm font-black text-white mt-1">' + escHtml(item.name) + '</div>' +
          '</div>' +
          '<div class="mt-3 flex items-baseline justify-between">' +
            '<span class="text-base font-black ' + priceClass + '">' + fmt(activePrice) + '</span>' +
            '<span class="text-[9px] font-mono text-slate-500">' + (isFood ? "→ KITCHEN KDS" : "→ BAR KDS") + '</span>' +
          '</div>';
        grid.appendChild(card);
      });
    }

    function addItemToTicket(item) {
      const isFood = isFoodMenuItem(item);
      const deptU = isFood ? "FOOD" : "BAR";
      const catU = String(item.category || (isFood ? "FOOD" : "SPIRITS")).toUpperCase();
      const defaultPourOz = isFood
        ? 0
        : (Number(item.pour_oz || 0) > 0
            ? Number(item.pour_oz)
            : (catU.indexOf("VIP") !== -1 ? 25.36 : (catU.indexOf("BEER") === -1 ? 1.5 : 0)));

      const useAtCost = isOwnerSkinActive || activeMenuCategory === "OWNER_SKIN" || isOwnerSkinMenuItem(item);
      const unitPrice = useAtCost ? Number(item.wholesale_cogs || 0) : Number(item.price || 0);
      ticket.push({
        id: item.id,
        name: item.name,
        department: deptU,
        kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
        category: item.category || (isFood ? "FOOD" : "SPIRITS"),
        base_price: unitPrice,
        base_cogs: Number(item.wholesale_cogs || 0),
        upcharge_total: 0,
        price: unitPrice,
        cogs: Number(item.wholesale_cogs || 0),
        qty: 1,
        pour_oz: defaultPourOz,
        pour_mult: 1,
        extra_ramekins: 0,
        liquor_bottle_id: item.liquor_bottle_id || null,
        liquor_bottle_name: item.liquor_bottle_name || item.liquor_sku || item.name,
        mods: [],
        mod_objects: [],
        sent_to_prep: false,
        voided: false,
        packaging: Array.isArray(item.packaging_recipe) ? item.packaging_recipe : []
      });
      renderTicket();

      const modGroup = resolveModifierGroupForItem(item);
      if (modGroup && Array.isArray(modGroup.options) && modGroup.options.length) {
        openDynamicModModal(ticket.length - 1, item, modGroup);
      }
    }

    function formatModLabel(opt) {
      const up = Number(opt.price || 0);
      return up > 0 ? (opt.name + " (+" + fmt(up) + ")") : opt.name;
    }

    function openDynamicModModal(ticketIdx, item, modGroup) {
      pendingModIdx = ticketIdx;
      activeModalOptions = modGroup.options || [];
      document.getElementById("mod-modal-group-label").textContent = modGroup.group_name;
      document.getElementById("mod-modal-title").textContent = item.name;
      document.getElementById("mod-custom-note").value = "";
      document.getElementById("mod-custom-upcharge").value = "";
      renderDynamicModOptionButtons();
      document.getElementById("drink-mod-modal").classList.remove("hidden");
    }

    function renderDynamicModOptionButtons() {
      const box = document.getElementById("mod-dynamic-options");
      const line = pendingModIdx !== null ? ticket[pendingModIdx] : null;
      if (!box || !line) return;
      const activeLabels = line.mods || [];
      document.getElementById("mod-active-tags").textContent = activeLabels.length
        ? ("Selected (" + activeLabels.length + "): " + activeLabels.join(", "))
        : "Standard Prep (Tap multiple options below to toggle on/off)";

      box.innerHTML = activeModalOptions.map(function(opt, i) {
        const up = Number(opt.price || 0);
        const lbl = formatModLabel(opt);
        const isSelected = activeLabels.includes(lbl);
        const isDouble = Number(opt.pour_mult || 1) > 1;
        const tone = isSelected
          ? "bg-emerald-500 text-slate-950 border-emerald-400 font-black"
          : (isDouble
              ? "col-span-2 bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/50 text-amber-300"
              : (up > 0 ? "bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-200" : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-white"));
        return '<button type="button" onclick="applyDynamicModifier(' + i + ')" class="py-2.5 px-3 rounded-xl border text-left flex items-center justify-between gap-2 transition ' + tone + '">' +
          '<span>' + (isSelected ? "✓ " : "") + escHtml(opt.name) + '</span>' +
          (up > 0 ? '<span class="text-[11px] font-black ' + (isSelected ? "text-slate-950" : "text-emerald-400") + '">+' + fmt(up) + '</span>' : '') +
        '</button>';
      }).join("");
    }

    function recomputeLineFromMods(line) {
      const baseP = Number(line.base_price !== undefined ? line.base_price : line.price || 0);
      const baseC = Number(line.base_cogs !== undefined ? line.base_cogs : line.cogs || 0);
      const objs = Array.isArray(line.mod_objects) ? line.mod_objects : [];
      let upSum = 0;
      let cogsSum = 0;
      let mult = 1;
      let rams = 0;
      objs.forEach(function(o) {
        if (!isOwnerSkinActive) upSum += Number(o.price || 0);
        cogsSum += Number(o.cogs || 0);
        if (Number(o.pour_mult || 1) > mult) mult = Number(o.pour_mult);
        rams += Number(o.extra_ramekin || 0);
      });
      line.upcharge_total = Number(upSum.toFixed(2));
      line.price = Number((baseP + upSum).toFixed(2));
      line.cogs = Number((baseC + cogsSum).toFixed(2));
      line.pour_mult = mult;
      line.extra_ramekins = rams;
      line.mods = objs.map(formatModLabel);
    }

    function applyDynamicModifier(optIdx) {
      if (pendingModIdx === null || !ticket[pendingModIdx]) return;
      const opt = activeModalOptions[optIdx];
      if (!opt) return;
      const line = ticket[pendingModIdx];
      if (!Array.isArray(line.mod_objects)) line.mod_objects = [];
      const lbl = formatModLabel(opt);
      const existingIdx = line.mod_objects.findIndex(function(o) { return formatModLabel(o) === lbl; });
      if (existingIdx >= 0) {
        line.mod_objects.splice(existingIdx, 1);
      } else {
        line.mod_objects.push(Object.assign({}, opt));
      }
      recomputeLineFromMods(line);
      renderDynamicModOptionButtons();
      renderTicket();
    }

    function addCustomDrinkMod() {
      const val = document.getElementById("mod-custom-note").value.trim();
      const upVal = Math.max(0, parseFloat(document.getElementById("mod-custom-upcharge").value || "0") || 0);
      if (!val || pendingModIdx === null || !ticket[pendingModIdx]) return;
      const line = ticket[pendingModIdx];
      if (!Array.isArray(line.mod_objects)) line.mod_objects = [];
      line.mod_objects.push({ name: val, price: upVal, cogs: 0, pour_mult: 1, extra_ramekin: 0 });
      recomputeLineFromMods(line);
      document.getElementById("mod-custom-note").value = "";
      document.getElementById("mod-custom-upcharge").value = "";
      renderDynamicModOptionButtons();
      renderTicket();
    }

    function closeDrinkModModal() {
      pendingModIdx = null;
      document.getElementById("drink-mod-modal").classList.add("hidden");
    }

    function renderTicket() {
      const container = document.getElementById("ticket-items");
      if (!container) return;

      const statusTag = document.getElementById("active-tab-status-tag");
      if (statusTag) {
        statusTag.textContent = activeOpenTabId ? "📌 Recalled Open Tab" : "New Check";
        statusTag.className = activeOpenTabId ? "text-[10px] font-black text-amber-400 uppercase" : "text-[10px] font-bold text-slate-500 uppercase";
      }

      const srcPill = document.getElementById("ticket-source-pill");
      if (srcPill) {
        const isDlv = activeOrderSource && activeOrderSource !== "POS_TERMINAL";
        srcPill.classList.toggle("hidden", !isDlv);
        if (isDlv) srcPill.textContent = "🛵 " + activeOrderSource;
      }

      const grossLineEl = document.getElementById("ticket-gross-line");
      const discLineEl = document.getElementById("ticket-discount-line");
      const visibleEntries = ticket.map(function(ln, idx) { return { ln: ln, idx: idx }; }).filter(function(x) { return !x.ln.voided; });

      if (visibleEntries.length === 0) {
        activeDiscountAmt = 0;
        activeDiscountPct = 0;
        container.innerHTML = '<div class="text-center text-xs text-slate-500 py-8">Tap priority pours or plates on the left to ring.</div>';
        if (grossLineEl) { grossLineEl.classList.add("hidden"); grossLineEl.classList.remove("flex"); }
        if (discLineEl) { discLineEl.classList.add("hidden"); discLineEl.classList.remove("flex"); }
        document.getElementById("ticket-subtotal").textContent = fmt(0);
        document.getElementById("ticket-tax").textContent = fmt(0);
        document.getElementById("ticket-total").textContent = fmt(0);
        document.getElementById("ticket-grat-line").classList.add("hidden");
        if (activePaymentMethod === "SPLIT") syncSplitCardRemainder();
        if (activePaymentMethod === "CASH") recalcCashChangeDue();
        return;
      }

      container.innerHTML = "";
      visibleEntries.forEach(function(entry) {
        const line = entry.ln;
        const idx = entry.idx;
        const qty = Number(line.qty || 1);
        const unit = isOwnerSkinActive ? Number(line.cogs || 0) : Number(line.price || 0);
        const lineTotal = unit * qty;
        const row = document.createElement("div");
        row.className = "flex items-center justify-between bg-slate-950 border border-slate-800 px-3 py-2 rounded-lg text-xs";
        const actionBtn = line.sent_to_prep
          ? '<button onclick="requestPostSendItemVoid(' + idx + ')" class="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-300 text-[10px] font-black uppercase" title="Manager PIN Void Sent Item">🔒 Void Item</button>'
          : '<button onclick="removeTicketItem(' + idx + ')" class="text-rose-400 hover:text-rose-300 font-bold">✕</button>';

        row.innerHTML =
          '<div>' +
            '<div class="font-bold text-white">' + (qty > 1 ? qty + "x " : "") + escHtml(line.name) +
              (line.sent_to_prep ? ' <span class="text-[9px] text-emerald-400 uppercase ml-1">✓ Fired</span>' : '') +
            '</div>' +
            (line.mods && line.mods.length ? '<div class="text-[10px] text-sky-400 font-semibold">+ ' + escHtml(line.mods.join(", ")) + '</div>' : '') +
          '</div>' +
          '<div class="flex items-center gap-2.5">' +
            '<span class="font-bold text-emerald-400">' + fmt(lineTotal) + '</span>' +
            actionBtn +
          '</div>';
        container.appendChild(row);
      });

      const totals = getTicketTotals();
      if (discLineEl && grossLineEl) {
        if (totals.discountAmt > 0) {
          grossLineEl.classList.remove("hidden");
          grossLineEl.classList.add("flex");
          document.getElementById("ticket-gross-subtotal").textContent = fmt(totals.grossSubtotal);
          discLineEl.classList.remove("hidden");
          discLineEl.classList.add("flex");
          document.getElementById("ticket-discount-label").textContent =
            totals.discountPct > 0 ? ("− Comp / Discount (" + totals.discountPct + "%)") : "− Comp / Discount ($)";
          document.getElementById("ticket-discount-amt").textContent = "-" + fmt(totals.discountAmt);
        } else {
          grossLineEl.classList.add("hidden");
          grossLineEl.classList.remove("flex");
          discLineEl.classList.add("hidden");
          discLineEl.classList.remove("flex");
        }
      }

      document.getElementById("ticket-subtotal").textContent = fmt(totals.subtotal);
      document.getElementById("ticket-tax").textContent = fmt(totals.tax);

      const gratLine = document.getElementById("ticket-grat-line");
      if (totals.autoGrat > 0) {
        gratLine.classList.remove("hidden");
        gratLine.classList.add("flex");
        document.getElementById("ticket-grat-label").textContent = "Auto-Gratuity (" + activeAutoGratPct + "%)";
        document.getElementById("ticket-grat").textContent = fmt(totals.autoGrat);
      } else {
        gratLine.classList.add("hidden");
        gratLine.classList.remove("flex");
      }

      document.getElementById("ticket-total").textContent = fmt(totals.total);
      if (activePaymentMethod === "SPLIT") syncSplitCardRemainder();
      if (activePaymentMethod === "CASH") recalcCashChangeDue();
    }

    function removeTicketItem(idx) {
      if (ticket[idx] && ticket[idx].sent_to_prep) {
        requestPostSendItemVoid(idx);
        return;
      }
      ticket.splice(idx, 1);
      renderTicket();
    }

    function requestPostSendItemVoid(idx) {
      if (!ticket[idx]) return;
      pendingVoidLineIdx = idx;
      requestManagerOverride("VOID_ITEM");
    }
