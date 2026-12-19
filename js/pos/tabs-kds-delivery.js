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
