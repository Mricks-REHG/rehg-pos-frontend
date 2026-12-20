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
  // =========================================================================
    // FULL INVENTORY WIRING, 3RD-PARTY DELIVERY STREAM & WHOLE-CHECK KDS
    // =========================================================================
    function computeSilentModelBGuests(items) {
      let drinkOrEntreeUnits = 0;
      (items || []).forEach(function(i) {
        if (i.voided) return;
        const q = Number(i.qty || 1);
        if ((i.category || "").toUpperCase().indexOf("VIP") !== -1) drinkOrEntreeUnits += 4 * q;
        else drinkOrEntreeUnits += q;
      });
      return Math.max(1, drinkOrEntreeUnits);
    }

    async function runSilentMicroDepletion(orderId, items, orderMode, statedGuests, modelBGuests) {
      const liveItems = (items || []).filter(function(i) { return !i.voided; });
      if (!liveItems.length) return;
      const entries = [];
      let boxedFoodCount = 0;

      for (const line of liveItems) {
        const qty = Number(line.qty || 1);
        const isFood = isFoodMenuItem(line);
        const nameU = (line.name || "").toUpperCase();

        if (isFood) {
          boxedFoodCount += qty;
          entries.push({
            depletion_layer: "LAYER_1_BOM",
            inventory_type: "FOOD_PORTION",
            item_id: line.id || "",
            item_name: line.name,
            qty_depleted: qty,
            unit_label: "portion",
            unit_cogs: Number(line.cogs || 0)
          });

          const matchedFood = foodInventory.find(function(f) {
            return (f.item_name || "").toLowerCase() === (line.name || "").toLowerCase() ||
                   (line.liquor_bottle_name && (f.sku_code || "").toLowerCase() === line.liquor_bottle_name.toLowerCase());
          });
          if (matchedFood) {
            const nextQty = Math.max(0, Number(matchedFood.on_hand_qty || 0) - qty);
            matchedFood.on_hand_qty = nextQty;
            db.from("food_inventory").update({ on_hand_qty: nextQty, updated_at: new Date().toISOString() }).eq("id", matchedFood.id).then(function() {});
          }
        } else {
          const pourOz = Number(line.pour_oz || 1.5) * Number(line.pour_mult || 1) * qty;
          if (pourOz > 0) {
            entries.push({
              depletion_layer: "LAYER_1_BOM",
              inventory_type: "LIQUOR_OZ",
              item_id: line.liquor_bottle_id || "",
              item_name: line.liquor_bottle_name || line.name,
              qty_depleted: Number(pourOz.toFixed(2)),
              unit_label: "oz",
              unit_cogs: 0
            });

            const matchedLiq = liquorInventory.find(function(b) {
              return (b.id && b.id === line.liquor_bottle_id) ||
                     (b.bottle_name || "").toLowerCase().indexOf((line.liquor_bottle_name || line.name || "").toLowerCase()) !== -1;
            });
            if (matchedLiq) {
              const btlOz = Number(matchedLiq.bottle_size_oz || 33.81);
              const nextOz = Math.max(0, Number(matchedLiq.total_oz_on_hand || 0) - pourOz);
              const nextBtls = Number((nextOz / btlOz).toFixed(2));
              matchedLiq.total_oz_on_hand = nextOz;
              matchedLiq.bottles_on_hand = nextBtls;
              db.from("liquor_inventory").update({ total_oz_on_hand: nextOz, bottles_on_hand: nextBtls }).eq("id", matchedLiq.id).then(function() {});
            }
          }
        }

        if (Array.isArray(line.packaging) && line.packaging.length) {
          line.packaging.forEach(function(pkg) {
            if (orderMode === "TO_GO" && isFood && (pkg.item || "").toUpperCase().indexOf("BOAT") !== -1) return;
            entries.push({
              depletion_layer: "LAYER_1_BOM",
              inventory_type: "DRY_GOODS",
              sku_code: pkg.sku_code || "",
              item_name: pkg.item || "Disposable",
              qty_depleted: Number(pkg.qty || 1) * qty,
              unit_label: "each",
              unit_cogs: Number(pkg.unit_cogs || 0)
            });
          });
        } else if (!isFood) {
          entries.push(
            { depletion_layer: "LAYER_1_BOM", inventory_type: "DRY_GOODS", sku_code: "CUP_12OZ_ROCKS", item_name: "12oz Rocks Cup", qty_depleted: qty, unit_label: "each", unit_cogs: 0.085 },
            { depletion_layer: "LAYER_1_BOM", inventory_type: "DRY_GOODS", sku_code: "BEV_NAP_BLACK", item_name: "Black Bev Nap", qty_depleted: qty, unit_label: "each", unit_cogs: 0.018 },
            { depletion_layer: "LAYER_1_BOM", inventory_type: "DRY_GOODS", sku_code: "STRAW_SIP_BLACK", item_name: "Black Sip Straw", qty_depleted: qty, unit_label: "each", unit_cogs: 0.012 }
          );
        }

        const baseRamekins = (nameU.indexOf("WING") !== -1 ? 1 : 0) + Number(line.extra_ramekins || 0);
        if (baseRamekins > 0) {
          entries.push(
            { depletion_layer: "LAYER_1_BOM", inventory_type: "DRY_GOODS", sku_code: "RAMEKIN_2OZ", item_name: "2oz Souffle Ramekin", qty_depleted: baseRamekins * qty, unit_label: "each", unit_cogs: 0.035 },
            { depletion_layer: "LAYER_1_BOM", inventory_type: "DRY_GOODS", sku_code: "RAMEKIN_LID_2OZ", item_name: "2oz Ramekin Lid", qty_depleted: baseRamekins * qty, unit_label: "each", unit_cogs: 0.025 }
          );
        }

        if (isFood && orderMode === "DINE_IN" && (!line.packaging || !line.packaging.length)) {
          entries.push({
            depletion_layer: "LAYER_1_BOM",
            inventory_type: "DRY_GOODS",
            sku_code: "DINEIN_FOOD_BOAT",
            item_name: "Dine-In Food Boat / Liner",
            qty_depleted: qty,
            unit_label: "each",
            unit_cogs: 0.095
          });
        }
      }

      if (orderMode === "TO_GO" && boxedFoodCount > 0) {
        const bagsNeeded = Math.max(1, Math.ceil(boxedFoodCount / 3));
        const utensilKits = Math.max(1, statedGuests || 1);
        entries.push(
          { depletion_layer: "LAYER_2_TOGO", inventory_type: "DRY_GOODS", sku_code: "TOGO_HINGED_BOX", item_name: "Hinged To-Go Container", qty_depleted: boxedFoodCount, unit_label: "each", unit_cogs: 0.34 },
          { depletion_layer: "LAYER_2_TOGO", inventory_type: "DRY_GOODS", sku_code: "UTENSIL_KIT_WRAPPED", item_name: "Wrapped Plastic Utensil Kit", qty_depleted: utensilKits, unit_label: "each", unit_cogs: 0.14 },
          { depletion_layer: "LAYER_2_TOGO", inventory_type: "DRY_GOODS", sku_code: "CARRYOUT_BAG", item_name: "Carryout Bag", qty_depleted: bagsNeeded, unit_label: "each", unit_cogs: 0.11 }
        );
      }

      if (!entries.length) return;
      const { error } = await db.rpc("rpc_deplete_inventory_batch", {
        p_venue_id: VENUE_ID,
        p_order_id: orderId,
        p_order_mode: orderMode,
        p_guest_stated: statedGuests,
        p_guest_model_b: modelBGuests,
        p_entries: entries
      });
      if (error) console.warn("Depletion RPC fallback note:", error.message);
    }

    async function loadOpenTabs() {
      const allRows = await fetchScopedOrFallback("orders", "created_at", false, 300);
      openTabsList = (allRows || []).filter(function(o) { return String(o.status || "").toUpperCase() === "OPEN"; });
      recentClosedChecksList = (allRows || []).filter(function(o) { return String(o.status || "").toUpperCase() === "CLOSED"; }).slice(0, 60);

      const dlvOpenCount = openTabsList.filter(function(o) {
        const s = String(o.order_source || "").toUpperCase();
        return s === "DOORDASH" || s === "UBEREATS" || s === "OTHER_DELIVERY";
      }).length;
      const dlvBadge = document.getElementById("delivery-live-badge");
      if (dlvBadge) dlvBadge.textContent = String(dlvOpenCount);

      renderOpenTabsStrip();
      renderManagerOpenChecks();
      if (activeMenuCategory === "FLOOR_MAP") renderFloorMap();
    }

    function renderOpenTabsStrip() {
      const strip = document.getElementById("open-tabs-strip");
      if (!strip) return;
      const visibleTabs = openTabsList.filter(function(t) {
        const src = String(t.order_source || "").toUpperCase();
        if (src === "DOORDASH" || src === "UBEREATS" || src === "OTHER_DELIVERY") return true;
        if (isCurrentUserMgmt()) return true;
        return currentUser && (t.staff_id === currentUser.id || t.staff_name === currentUser.full_name);
      });
      if (!visibleTabs.length) {
        strip.innerHTML = '<span class="text-[11px] text-slate-500">No open tabs under your PIN</span>';
        return;
      }
      strip.innerHTML = visibleTabs.map(function(t) {
        const active = t.id === activeOpenTabId;
        const amt = Number(t.total_amount || t.subtotal || t.total_retail || 0);
        const src = String(t.order_source || "").toUpperCase();
        const isDlv = src === "DOORDASH" || src === "UBEREATS" || src === "OTHER_DELIVERY";
        const ownerTag = isCurrentUserMgmt() && !isDlv ? " • " + (t.staff_name || getStaffNameById(t.staff_id)) : "";
        const cls = active
          ? "bg-amber-500 text-slate-950 border-amber-400"
          : (isDlv ? "bg-orange-500/20 text-orange-300 border-orange-500/50 hover:bg-orange-500/30" : "bg-slate-900 text-amber-300 border-amber-500/40 hover:bg-slate-800");
        return '<button onclick="recallOpenTab(\'' + t.id + '\')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ' + cls + '">' +
          (isDlv ? "🛵 " : "📌 ") + escHtml(t.tab_name || "Tab") + escHtml(ownerTag) + " (" + fmt(amt) + ")</button>";
      }).join("");
    }

    // STRICT WHOLE-CHECK GROUPED ROUTING (1 Check Card for KITCHEN, 1 Check Card for SERVICE_BAR)
    async function routeItemsToPrep(orderId, tabName, itemsToRoute, sourceOverride) {
      const unsent = (itemsToRoute || []).filter(function(i) { return !i.sent_to_prep && !i.voided; });
      if (!unsent.length) return;

      const srcTag = sourceOverride || activeOrderSource || "POS_TERMINAL";
      const serverName = srcTag !== "POS_TERMINAL" ? srcTag : (currentUser ? currentUser.full_name : "Terminal");
      const foodLines = unsent.filter(function(i) { return isFoodMenuItem(i) || srcTag !== "POS_TERMINAL"; });
      const barLines = srcTag !== "POS_TERMINAL" ? [] : unsent.filter(function(i) { return !isFoodMenuItem(i); });
      const rows = [];

      if (foodLines.length) {
        rows.push({
          venue_id: VENUE_ID,
          order_id: String(orderId),
          tab_name: tabName,
          table_or_tab: tabName,
          order_mode: srcTag !== "POS_TERMINAL" ? "TO_GO" : activeOrderMode,
          order_source: srcTag,
          station: "KITCHEN",
          kds_station: "KITCHEN",
          server_name: serverName,
          item_name: foodLines.length + " Food Item(s) — " + tabName,
          qty: foodLines.reduce(function(s, x) { return s + Number(x.qty || 1); }, 0),
          items: foodLines.map(function(x) { return { name: x.name, qty: Number(x.qty || 1), mods: x.mods || [] }; }),
          modifiers: [],
          notes: srcTag !== "POS_TERMINAL" ? ("DELIVERY: " + srcTag) : ("Server: " + serverName),
          status: "PENDING"
        });
      }

      if (barLines.length) {
        rows.push({
          venue_id: VENUE_ID,
          order_id: String(orderId),
          tab_name: tabName,
          table_or_tab: tabName,
          order_mode: activeOrderMode,
          order_source: srcTag,
          station: "SERVICE_BAR",
          kds_station: "SERVICE_BAR",
          server_name: serverName,
          item_name: barLines.length + " Bar Item(s) — " + tabName,
          qty: barLines.reduce(function(s, x) { return s + Number(x.qty || 1); }, 0),
          items: barLines.map(function(x) { return { name: x.name, qty: Number(x.qty || 1), mods: x.mods || [] }; }),
          modifiers: [],
          notes: "Server: " + serverName,
          status: "PENDING"
        });
      }

      for (const r of rows) {
        const res = await safeInsertWithColumnFallback("prep_tickets", r);
        if (res && res.error) showCarbonToast("KDS Prep routing warning: " + res.error.message, "warn");
      }
      unsent.forEach(function(i) { i.sent_to_prep = true; });
      await loadPrepTickets();
    }

    async function holdOpenTab() {
      const liveItems = getActiveTicketItems();
      if (!liveItems.length) return showCarbonToast("Add at least one item before holding a tab.", "warn");
      const tabInput = document.getElementById("active-tab-name");
      const tabName = tabInput.value.trim() || document.getElementById("ticket-tab-name").value.trim() || ("Tab #" + (openTabsList.length + 1));
      const totals = getTicketTotals();
      const modelBGuests = computeSilentModelBGuests(ticket);

      let orderId = activeOpenTabId;
      if (activeOpenTabId) {
        await routeItemsToPrep(orderId, tabName, ticket, activeOrderSource);
        const { error } = await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
          tab_name: tabName,
          table_code: activeTableCode || tabName,
          station_name: terminalStationId,
          order_mode: activeOrderMode,
          order_source: activeOrderSource,
          auto_grat: totals.autoGrat,
          auto_grat_pct: activeAutoGratPct,
          guest_count_stated: guestCountStated,
          guest_count_calculated: modelBGuests,
          items: ticket,
          gross_subtotal: totals.grossSubtotal,
          discount_amount: totals.discountAmt,
          discount_pct: totals.discountPct,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total_amount: totals.total,
          total_retail: totals.subtotal,
          total_cogs: totals.totalCogs
        });
        if (error) return showCarbonToast("Error updating held tab: " + error.message, "error");
      } else {
        const ins = await safeInsertWithColumnFallback("orders", {
          venue_id: VENUE_ID,
          staff_id: currentUser ? currentUser.id : null,
          staff_name: currentUser ? currentUser.full_name : "Staff",
          station_name: terminalStationId,
          tab_name: tabName,
          table_code: activeTableCode || tabName,
          service_mode: serviceMode,
          order_mode: activeOrderMode,
          order_source: activeOrderSource,
          auto_grat: totals.autoGrat,
          auto_grat_pct: activeAutoGratPct,
          guest_count_stated: guestCountStated,
          guest_count_calculated: modelBGuests,
          status: "OPEN",
          items: ticket,
          gross_subtotal: totals.grossSubtotal,
          discount_amount: totals.discountAmt,
          discount_pct: totals.discountPct,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total_amount: totals.total,
          total_retail: totals.subtotal,
          total_cogs: totals.totalCogs
        });

        if (ins && ins.error) return showCarbonToast("Error holding tab: " + ins.error.message, "error");
        orderId = ins && ins.data ? ins.data.id : ("ORD-" + Date.now());
        await routeItemsToPrep(orderId, tabName, ticket, activeOrderSource);
        if (ins && ins.data && ins.data.id) {
          await safeUpdateWithColumnFallback("orders", "id", orderId, { items: ticket });
        }
      }

      ticket = [];
      activeOpenTabId = null;
      activeTableCode = "";
      activeOrderSource = "POS_TERMINAL";
      activeDiscountAmt = 0;
      activeDiscountPct = 0;
      tabInput.value = "";
      document.getElementById("ticket-tab-name").value = "Bar Walk-In";
      setAutoGratPct(0);
      relockOwnerSkinIfTemporary();
      renderTicket();
      await loadOpenTabs();
      showCarbonToast("📌 Tab '" + tabName + "' held & routed as Whole-Check KDS Ticket!", "ok");
    }

    function recallOpenTab(tabId) {
      const tab = openTabsList.find(function(t) { return String(t.id) === String(tabId); });
      if (!tab) return;
      const src = String(tab.order_source || "POS_TERMINAL").toUpperCase();
      const isDlv = src === "DOORDASH" || src === "UBEREATS" || src === "OTHER_DELIVERY";
      const owns = currentUser && (tab.staff_id === currentUser.id || tab.staff_name === currentUser.full_name);
      if (!isCurrentUserMgmt() && !isDlv && !owns) {
        return showCarbonToast("🔒 You can only recall open tabs under your own PIN.", "warn");
      }
      activeOpenTabId = tab.id;
      activeTableCode = tab.table_code || tab.tab_name || "";
      activeOrderSource = src || "POS_TERMINAL";
      ticket = Array.isArray(tab.items) ? JSON.parse(JSON.stringify(tab.items)) : [];
      activeDiscountPct = Number(tab.discount_pct || 0);
      activeDiscountAmt = Number(tab.discount_amount || 0);
      document.getElementById("active-tab-name").value = tab.tab_name || "";
      document.getElementById("ticket-tab-name").value = tab.tab_name || "Open Tab";
      setOrderMode(tab.order_mode || (isDlv ? "TO_GO" : "DINE_IN"));
      if (isDlv) setPaymentMethod(src);
      setAutoGratPct(Number(tab.auto_grat_pct || 0));
      setGuestCount(Number(tab.guest_count_stated || 1));
      renderTicket();
      renderOpenTabsStrip();
    }

    // =========================================================================
    // 3RD-PARTY DELIVERY STREAM / WEBHOOK INGESTION -> AUTO OPEN CHECK + KDS
    // =========================================================================
    function populateDeliveryItemPicker() {
      const sel = document.getElementById("dlv-menu-item-select");
      if (!sel) return;
      sel.innerHTML = menuItems.length
        ? menuItems.map(function(m) {
            return '<option value="' + m.id + '">' + escHtml(m.name) + " (" + fmt(m.price) + ")</option>";
          }).join("")
        : '<option value="">No menu items provisioned yet</option>';
    }

    function openDeliveryStreamModal() {
      stagedDeliveryItems = [];
      populateDeliveryItemPicker();
      renderStagedDeliveryItems();
      document.getElementById("dlv-order-code").value = "";
      document.getElementById("dlv-customer-name").value = "";
      document.getElementById("delivery-stream-modal").classList.remove("hidden");
    }

    function stageDeliveryBuilderItem() {
      const sel = document.getElementById("dlv-menu-item-select");
      const qty = Math.max(1, parseInt(document.getElementById("dlv-item-qty").value || "1", 10) || 1);
      if (!sel || !sel.value) return showCarbonToast("Select a menu item first.", "warn");
      const item = menuItems.find(function(m) { return String(m.id) === String(sel.value); });
      if (!item) return;
      stagedDeliveryItems.push({
        id: item.id,
        name: item.name,
        department: "FOOD",
        kds_station: "KITCHEN",
        category: item.category || "FOOD",
        price: Number(item.price || 0),
        cogs: Number(item.wholesale_cogs || 0),
        qty: qty,
        mods: [],
        sent_to_prep: false,
        voided: false
      });
      renderStagedDeliveryItems();
    }

    function renderStagedDeliveryItems() {
      const box = document.getElementById("dlv-staged-items");
      if (!box) return;
      if (!stagedDeliveryItems.length) {
        box.innerHTML = "No delivery items staged yet.";
        return;
      }
      box.innerHTML = stagedDeliveryItems.map(function(it, i) {
        return '<div class="flex justify-between items-center py-0.5 border-b border-slate-900 last:border-0 text-white">' +
          '<span><strong>' + it.qty + 'x</strong> ' + escHtml(it.name) + '</span>' +
          '<span class="text-emerald-400 font-bold">' + fmt(it.price * it.qty) +
          ' <button type="button" onclick="stagedDeliveryItems.splice(' + i + ',1);renderStagedDeliveryItems();" class="ml-2 text-rose-400">✕</button></span></div>';
      }).join("");
    }

    async function fireIncomingDeliveryOrder() {
      if (!stagedDeliveryItems.length) return showCarbonToast("Stage at least 1 item for the delivery order.", "warn");
      const platform = document.getElementById("dlv-platform").value;
      const codeRaw = document.getElementById("dlv-order-code").value.trim() || String(Math.floor(1000 + Math.random() * 9000));
      const cust = document.getElementById("dlv-customer-name").value.trim();
      const tabLabel = platform + " #" + codeRaw.replace(/^#/, "") + (cust ? " (" + cust + ")" : "");
      const sub = stagedDeliveryItems.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
      const cogs = stagedDeliveryItems.reduce(function(s, i) { return s + Number(i.cogs || 0) * Number(i.qty || 1); }, 0);
      const tax = Number((sub * 0.08).toFixed(2));
      const tot = Number((sub + tax).toFixed(2));

      await safeInsertWithColumnFallback("delivery_orders", {
        venue_id: VENUE_ID,
        platform: platform,
        external_order_id: codeRaw,
        customer_name: cust,
        items: stagedDeliveryItems,
        subtotal: sub,
        tax: tax,
        total_amount: tot,
        status: "INGESTED_TO_KDS"
      });

      const ins = await safeInsertWithColumnFallback("orders", {
        venue_id: VENUE_ID,
        staff_id: currentUser ? currentUser.id : null,
        staff_name: platform,
        station_name: terminalStationId,
        tab_name: tabLabel,
        table_code: tabLabel,
        service_mode: "DELIVERY_STREAM",
        order_mode: "TO_GO",
        order_source: platform,
        payment_method: platform,
        external_order_ref: codeRaw,
        guest_count_stated: 1,
        guest_count_calculated: computeSilentModelBGuests(stagedDeliveryItems),
        status: "OPEN",
        items: stagedDeliveryItems,
        gross_subtotal: sub,
        discount_amount: 0,
        discount_pct: 0,
        subtotal: sub,
        tax: tax,
        total_amount: tot,
        total_retail: sub,
        total_cogs: cogs
      });

      if (ins && ins.error) return showCarbonToast("Delivery order error: " + ins.error.message, "error");
      const orderId = ins && ins.data ? ins.data.id : ("DLV-" + Date.now());
      await routeItemsToPrep(orderId, tabLabel, stagedDeliveryItems, platform);
      if (ins && ins.data && ins.data.id) {
        await safeUpdateWithColumnFallback("orders", "id", orderId, { items: stagedDeliveryItems });
      }

      document.getElementById("delivery-stream-modal").classList.add("hidden");
      stagedDeliveryItems = [];
      await loadOpenTabs();
      showCarbonToast("🛵 " + tabLabel + " auto-opened & fired straight to Kitchen KDS!", "ok");
    }

    async function ingestWebhookDeliveryRecord(dRow) {
      if (!dRow || dRow.status === "INGESTED_TO_KDS") return;
      const platform = String(dRow.platform || "DOORDASH").toUpperCase();
      const ref = String(dRow.external_order_id || "WEB");
      const tabLabel = platform + " #" + ref.replace(/^#/, "") + (dRow.customer_name ? " (" + dRow.customer_name + ")" : "");
      const items = Array.isArray(dRow.items) ? dRow.items : [];
      const sub = Number(dRow.subtotal || items.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0));
      const tx = Number(dRow.tax || (sub * 0.08));
      const tot = Number(dRow.total_amount || (sub + tx));

      const ins = await safeInsertWithColumnFallback("orders", {
        venue_id: VENUE_ID,
        staff_name: platform,
        station_name: terminalStationId,
        tab_name: tabLabel,
        table_code: tabLabel,
        service_mode: "DELIVERY_STREAM",
        order_mode: "TO_GO",
        order_source: platform,
        payment_method: platform,
        external_order_ref: ref,
        status: "OPEN",
        items: items,
        subtotal: sub,
        tax: tx,
        total_amount: tot,
        total_retail: sub
      });

      const ordId = ins && ins.data ? ins.data.id : ("DLV-" + Date.now());
      await routeItemsToPrep(ordId, tabLabel, items, platform);
      if (dRow.id) await safeUpdateWithColumnFallback("delivery_orders", "id", dRow.id, { status: "INGESTED_TO_KDS" });
      await loadOpenTabs();
      showCarbonToast("🛵 Incoming Webhook " + tabLabel + " auto-opened & routed to KDS!", "warn");
    }

    async function handleRealtimeDeliveryOrderArrival(orderRow) {
      if (!orderRow || String(orderRow.status || "").toUpperCase() !== "OPEN") return;
      const existingPrep = prepTicketsList.some(function(p) { return String(p.order_id) === String(orderRow.id); });
      if (!existingPrep && Array.isArray(orderRow.items) && orderRow.items.length) {
        const cloned = JSON.parse(JSON.stringify(orderRow.items)).map(function(x) { return Object.assign({}, x, { sent_to_prep: false }); });
        await routeItemsToPrep(orderRow.id, orderRow.tab_name || orderRow.order_source, cloned, String(orderRow.order_source || "DOORDASH").toUpperCase());
      }
      showCarbonToast("🛵 Live Delivery Check Arrived: " + (orderRow.tab_name || orderRow.order_source), "warn");
    }

    async function loadPrepTickets() {
      const allPrep = await fetchScopedOrFallback("prep_tickets", "created_at", true, 300);
      prepTicketsList = (allPrep || []).filter(function(p) {
        const st = String(p.status || "").toUpperCase();
        return st === "PENDING" || st === "OPEN";
      });
      renderPrepQueues();
    }

    function groupPrepRowsIntoWholeChecks(rows) {
      const map = {};
      (rows || []).forEach(function(r) {
        const st = (r.kds_station || r.station || "SERVICE_BAR").toUpperCase() === "KITCHEN" ? "KITCHEN" : "SERVICE_BAR";
        const key = (r.order_id || r.id) + "::" + st;
        if (!map[key]) {
          map[key] = {
            key: key,
            ticketIds: [],
            station: st,
            tab_name: r.tab_name || r.table_or_tab || "Order",
            order_mode: r.order_mode || "DINE_IN",
            order_source: String(r.order_source || "").toUpperCase(),
            server_label: r.server_name ? ("Server: " + r.server_name) : (r.notes || ""),
            created_at: r.created_at,
            lines: []
          };
        }
        map[key].ticketIds.push(r.id);
        if (Array.isArray(r.items) && r.items.length) {
          r.items.forEach(function(it) {
            map[key].lines.push({ name: it.name, qty: Number(it.qty || 1), mods: Array.isArray(it.mods) ? it.mods : [], isVoidNotice: Boolean(it.void_notice) });
          });
        } else if (r.item_name) {
          map[key].lines.push({
            name: r.item_name,
            qty: Number(r.qty || 1),
            mods: Array.isArray(r.modifiers) ? r.modifiers : [],
            isVoidNotice: String(r.item_name).indexOf("VOIDED") !== -1
          });
        }
      });
      return Object.values(map);
    }

    function renderPrepQueues() {
      const grouped = groupPrepRowsIntoWholeChecks(prepTicketsList);
      const kitchenChecks = grouped.filter(function(g) { return g.station === "KITCHEN"; });
      const barChecks = grouped.filter(function(g) { return g.station !== "KITCHEN"; });

      const badge = document.getElementById("kds-badge");
      if (badge) {
        badge.textContent = grouped.length;
        badge.classList.toggle("hidden", grouped.length === 0);
      }
      document.getElementById("kds-kitchen-count").textContent = kitchenChecks.length + " active check(s)";
      document.getElementById("kds-bar-count").textContent = barChecks.length + " active check(s)";

      function renderWholeCheckCards(checkList, accent) {
        return checkList.map(function(chk) {
          const mins = chk.created_at ? Math.max(0, Math.floor((Date.now() - new Date(chk.created_at).getTime()) / 60000)) : 0;
          const timerColor = mins >= 12 ? "text-rose-400 font-black" : (mins >= 7 ? "text-amber-300 font-bold" : "text-slate-400");
          const tabU = String(chk.tab_name || "").toUpperCase();
          let platformBadge = "";
          if (chk.order_source === "DOORDASH" || tabU.indexOf("DOORDASH") !== -1) {
            platformBadge = '<span class="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase">🛵 DOORDASH</span>';
          } else if (chk.order_source === "UBEREATS" || tabU.indexOf("UBEREATS") !== -1) {
            platformBadge = '<span class="px-2 py-0.5 rounded bg-lime-500 text-slate-950 text-[10px] font-black uppercase">🥡 UBEREATS</span>';
          } else if (chk.order_source === "OTHER_DELIVERY" || tabU.indexOf("GRUBHUB") !== -1) {
            platformBadge = '<span class="px-2 py-0.5 rounded bg-orange-500 text-slate-950 text-[10px] font-black uppercase">📦 DELIVERY APP</span>';
          }

          const modeTag = chk.order_mode === "TO_GO"
            ? '<span class="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black uppercase">🛍️ CARRYOUT</span>'
            : '<span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase">🍽️ DINE-IN</span>';

          const itemsMarkup = chk.lines.map(function(ln) {
            const strikeCls = ln.isVoidNotice ? "text-rose-400 line-through" : "text-white";
            return '<div class="py-1.5 border-b border-slate-900 last:border-0">' +
              '<div class="text-sm font-black ' + strikeCls + '"><span class="' + accent + '">' + ln.qty + 'x</span> ' + escHtml(ln.name) + '</div>' +
              (ln.mods && ln.mods.length ? '<div class="mt-1 px-2 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-black uppercase">⚡ ' + escHtml(ln.mods.join(" • ")) + '</div>' : '') +
            '</div>';
          }).join("");

          const idsArg = chk.ticketIds.join(",");
          return '<div class="rounded-2xl bg-slate-950 border-2 ' + (mins >= 12 ? "border-rose-500/70" : (platformBadge ? "border-orange-500/60" : "border-slate-800")) + ' p-4 space-y-2.5">' +
            '<div class="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">' +
              '<div>' +
                '<div class="flex flex-wrap items-center gap-1.5">' +
                  platformBadge +
                  modeTag +
                  '<span class="text-sm font-black text-white">' + escHtml(chk.tab_name) + '</span>' +
                '</div>' +
                '<div class="text-[11px] mt-1 ' + timerColor + '">' + escHtml(chk.server_label) + ' • ⏱️ ' + mins + 'm elapsed</div>' +
              '</div>' +
              '<button onclick="bumpWholeCheckCard(\'' + idsArg + '\')" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase shadow">✓ Bump Check</button>' +
            '</div>' +
            '<div class="divide-y divide-slate-900">' + itemsMarkup + '</div>' +
          '</div>';
        }).join("");
      }

      document.getElementById("kds-kitchen-list").innerHTML = kitchenChecks.length
        ? renderWholeCheckCards(kitchenChecks, "text-amber-400")
        : '<p class="text-xs text-slate-500">No active Kitchen checks.</p>';
      document.getElementById("kds-bar-list").innerHTML = barChecks.length
        ? renderWholeCheckCards(barChecks, "text-emerald-400")
        : '<p class="text-xs text-slate-500">No active Service Bar checks.</p>';
    }

    async function bumpWholeCheckCard(csvIds) {
      const ids = String(csvIds || "").split(",").filter(Boolean);
      if (!ids.length) return;
      const { error } = await db.from("prep_tickets").update({ status: "BUMPED", bumped_at: new Date().toISOString() }).in("id", ids);
      if (error) showCarbonToast("Bump error: " + error.message, "error");
      await loadPrepTickets();
    }
      <button onclick="initiateCheckoutFlow()" class="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm tracking-wide shadow-lg shadow-emerald-500/20 transition">
  💳 PAY / CASH OUT CHECK
</button>
    <button onclick="closeCcCheckoutModal()" class="text-slate-400 hover:text-white font-bold">✕</button>
      </div>
    function closeCcCheckoutModal() {
      document.getElementById("cc-checkout-modal").classList.add("hidden");
    }
 <div class="grid grid-cols-2 gap-2 text-xs">
        <button id="cc-tab-emv" onclick="switchCcEntryMode('EMV_READER')" class="py-2.5 rounded-xl font-black bg-sky-500 text-slate-950">📡 EMV Tap / Chip / Swipe</button>
        <button id="cc-tab-manual" onclick="switchCcEntryMode('MANUAL_KEYED')" class="py-2.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700">⌨️ Manual Card Entry</button>
      </div>
     const gw = getActiveGatewayMode();
      document.getElementById("cc-modal-gateway-badge").textContent = "GATEWAY: " + gw;
      document.getElementById("cc-modal-charge-total").textContent = fmt(cardPortion + ccTipVal);
      switchCcEntryMode("EMV_READER");
      document.getElementById("cc-checkout-modal").classList.remove("hidden");
    }



    function switchCcEntryMode(mode) {
      activeCcEntryMode = mode;
      const emvPane = document.getElementById("cc-pane-emv");
      const manPane = document.getElementById("cc-pane-manual");
      document.getElementById("cc-tab-emv").className = mode === "EMV_READER"
        ? "py-2.5 rounded-xl font-black bg-sky-500 text-slate-950"
        : "py-2.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700";
      document.getElementById("cc-tab-manual").className = mode === "MANUAL_KEYED"
        ? "py-2.5 rounded-xl font-black bg-amber-500 text-slate-950"
        : "py-2.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700";
      emvPane.classList.toggle("hidden", mode !== "EMV_READER");
      manPane.classList.toggle("hidden", mode !== "MANUAL_KEYED");
    }
    async function authorizeCardSettlement(entryMode) {
      const gw = getActiveGatewayMode();
      let last4 = "EMV";
      if (entryMode === "MANUAL_KEYED") {
        const rawNum = document.getElementById("cc-manual-num").value.replace(/\D/g, "");
        const exp = document.getElementById("cc-manual-exp").value.trim();
        const cvv = document.getElementById("cc-manual-cvv").value.trim();
        if (rawNum.length < 13 || !exp || cvv.length < 3) {
          return showCarbonToast("Enter valid Card #, MM/YY Expiration, and CVV.", "error");
        }
        last4 = rawNum.slice(-4);
      }
       <button onclick="authorizeCardSettlement('EMV_TAP_CHIP')" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase shadow-lg shadow-emerald-500/20">
          ✓ Authorize EMV Tap / Chip Capture
        </button>
        <button onclick="authorizeCardSettlement('MANUAL_KEYED')" class="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase">
          ✓ Charge Manually Keyed Card
        </button>
       // =========================================================================
    // "NO SALE" DRAWER POP -> SILENT SYNC TO GOVERNANCE_AUDITS (CARBON | LOSS)
    // =========================================================================
    function openNoSaleModal() {
      document.getElementById("no-sale-pin").value = "";
      document.getElementById("no-sale-modal").classList.remove("hidden");
    }

    async function confirmNoSaleDrawerPop() {
      const reason = document.getElementById("no-sale-reason").value;
      const pinVal = document.getElementById("no-sale-pin").value.trim();
      let approverName = currentUser ? currentUser.full_name : "Staff";
      let approverTier = currentUser ? getNormalizedRole(currentUser) : "Staff";

      if (pinVal) {
        const mgr = pinVal === "2424"
          ? { full_name: "Michael Ricks (Master Override)", role_tier: "Owner" }
          : staffList.find(function(s) { return String(s.pin_code) === pinVal; });
        if (mgr) {
          approverName = mgr.full_name;
          approverTier = getNormalizedRole(mgr);
        }
      }

      shiftNoSaleCount += 1;
      localStorage.setItem("carbon_shift_nosale_" + VENUE_CODE, String(shiftNoSaleCount));
      updateNoSaleBadge();
      document.getElementById("no-sale-modal").classList.add("hidden");

      const staffWho = currentUser ? currentUser.full_name : "Terminal";
      await safeInsertWithColumnFallback("governance_audits", {
        venue_id: VENUE_ID,
        audit_type: "NO_SALE",
        action_type: "NO_SALE",
        severity: "WARNING",
        staff_name: staffWho,
        approver_name: approverName,
        requested_by: staffWho,
        approved_by: approverName,
        approver_tier: approverTier,
        reason: reason,
        amount_affected: 0,
        summary: "NO_SALE Drawer Pop #" + shiftNoSaleCount + " at " + terminalStationId + " by " + staffWho + " (Auth: " + approverName + ") — " + reason
      });

      await loadTimeclockAndAudits();
      showCarbonToast("🔓 Cash Drawer Popped (No-Sale #" + shiftNoSaleCount + " synced to CARBON | LOSS)!", "warn");
    } </div>
      <button onclick="confirmNoSaleDrawerPop()" class="w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-black text-xs uppercase">🔓 Pop Drawer & Log to Governance Audits</button>
    </div>
        function setCompDiscountMode(mode) {
      activeCompInputMode = mode === "AMT" ? "AMT" : "PCT";
      const btnPct = document.getElementById("comp-mode-pct");
      const btnAmt = document.getElementById("comp-mode-amt");
      const presets = document.getElementById("comp-pct-presets");
      const inp = document.getElementById("override-comp-amount");
      if (btnPct) {
        btnPct.className = activeCompInputMode === "PCT"
          ? "px-2.5 py-1 rounded bg-amber-500 text-slate-950"
          : "px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300";
      }
      if (btnAmt) {
        btnAmt.className = activeCompInputMode === "AMT"
          ? "px-2.5 py-1 rounded bg-amber-500 text-slate-950"
          : "px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300";
      }
      if (presets) presets.classList.toggle("hidden", activeCompInputMode !== "PCT");
      if (inp) {
        inp.value = "";
        inp.placeholder = activeCompInputMode === "PCT"
          ? "Enter % (e.g. 20) — Blank = 100% Comp"
          : "Enter Dollar Discount ($ — Blank = Full Comp)";
      }
    }

    function applyQuickCompPreset(pct) {
      setCompDiscountMode("PCT");
      const inp = document.getElementById("override-comp-amount");
      if (inp) inp.value = String(pct);
    }

    function requestManagerOverride(action) {
      pendingOverrideAction = action;
      let labelText = action;
      if (action === "VOID_ITEM" && pendingVoidLineIdx !== null && ticket[pendingVoidLineIdx]) {
        labelText = "VOID SENT ITEM: " + ticket[pendingVoidLineIdx].name;
      } else if (action === "REOPEN_CHECK") {
        labelText = "REOPEN CLOSED CHECK";
      }
      document.getElementById("override-action-label").textContent = labelText;
      document.getElementById("override-pin-input").value = "";
      document.getElementById("override-comp-amount").value = "";
      document.getElementById("override-comp-wrap").classList.toggle("hidden", action !== "COMP_DISC");
      document.getElementById("override-transfer-wrap").classList.toggle("hidden", action !== "TRANSFER_CHECK");
      if (action === "COMP_DISC") setCompDiscountMode("PCT");

      if (action === "TRANSFER_CHECK") {
        const sel = document.getElementById("override-transfer-select");
        sel.innerHTML = staffList.length
          ? staffList.map(function(s) {
              return '<option value="' + s.id + '">' + escHtml(s.full_name) + ' (' + escHtml(getNormalizedRole(s)) + ')</option>';
            }).join("")
          : '<option value="">No staff provisioned in staff_users</option>';
      }
      document.getElementById("override-modal").classList.remove("hidden");
    }

    function closeOverrideModal() {
      document.getElementById("override-modal").classList.add("hidden");
      pendingOverrideAction = null;
      pendingVoidLineIdx = null;
      pendingReopenOrderId = null;
    }

    async function confirmManagerOverride(isBio) {
      const reason = document.getElementById("override-reason-select").value;
      const pinVal = document.getElementById("override-pin-input").value.trim();
      let approver = isBio
        ? staffList.find(function(s) {
            return s.biometric_enabled && OVERRIDE_TIERS.some(function(t) { return t.toUpperCase() === getNormalizedRole(s).toUpperCase(); });
          })
        : staffList.find(function(s) {
            return String(s.pin_code) === String(pinVal) &&
              OVERRIDE_TIERS.some(function(t) { return t.toUpperCase() === getNormalizedRole(s).toUpperCase(); });
          });

      if (!approver && pinVal === "2424") {
        approver = { id: null, full_name: "Michael Ricks (Master Override)", role: "Owner", role_tier: "Owner" };
      }

      if (!approver) {
        showCarbonToast("❌ Invalid Manager / Admin / Owner PIN.", "error");
        return;
      }
      const approverName = approver.full_name;
      const approverTier = getNormalizedRole(approver);

      const liveLines = getActiveTicketItems();
      const fullSub = liveLines.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
      const rawCompStr = String(document.getElementById("override-comp-amount").value || "").trim();
      const rawCompVal = parseFloat(rawCompStr);
      let compPctApplied = 0;
      let affectedAmt = fullSub;

      if (pendingOverrideAction === "COMP_DISC") {
        if (!rawCompStr || isNaN(rawCompVal) || rawCompVal <= 0) {
          compPctApplied = 100;
          affectedAmt = fullSub;
        } else if (activeCompInputMode === "PCT") {
          compPctApplied = Math.min(100, Math.max(0, rawCompVal));
          affectedAmt = Number((fullSub * (compPctApplied / 100)).toFixed(2));
        } else {
          compPctApplied = 0;
          affectedAmt = Math.min(fullSub, Number(rawCompVal.toFixed(2)));
        }
      } else if (pendingOverrideAction === "VOID_ITEM" && pendingVoidLineIdx !== null && ticket[pendingVoidLineIdx]) {
        const vLine = ticket[pendingVoidLineIdx];
        affectedAmt = Number((Number(vLine.price || 0) * Number(vLine.qty || 1)).toFixed(2));
      } else if (pendingOverrideAction === "REOPEN_CHECK") {
        const targetClosed = recentClosedChecksList.find(function(c) { return String(c.id) === String(pendingReopenOrderId); });
        affectedAmt = targetClosed ? Number(targetClosed.total_amount || targetClosed.subtotal || 0) : 0;
      }

      const snapshot = JSON.parse(JSON.stringify(ticket));
      const singleLimit = Number((venueAlertSettings && venueAlertSettings.single_override_limit) || 50);
      const isTripwireBreach = affectedAmt >= singleLimit && pendingOverrideAction !== "REOPEN_CHECK" && pendingOverrideAction !== "TRANSFER_CHECK";

      const staffActor = currentUser ? currentUser.full_name : "Staff";
      const { error: audErr } = await safeInsertWithColumnFallback("governance_audits", {
        venue_id: VENUE_ID,
        audit_type: pendingOverrideAction,
        action_type: pendingOverrideAction,
        severity: isTripwireBreach ? "CRITICAL" : "WARNING",
        staff_name: staffActor,
        approver_name: approverName,
        requested_by: staffActor,
        approved_by: approverName,
        approver_tier: approverTier,
        reason: reason,
        amount_affected: affectedAmt,
        ticket_snapshot: snapshot,
        summary: pendingOverrideAction + " (" + fmt(affectedAmt) + ") at " + terminalStationId + " by " + staffActor + " • Approved by " + approverName + " — " + reason
      });
      if (audErr) showCarbonToast("Audit log warning: " + audErr.message, "warn");

      if (isTripwireBreach) {
        const alertMsg = pendingOverrideAction + " BREACH (" + fmt(affectedAmt) + " >= " + fmt(singleLimit) + ") on " + terminalStationId + " (" + staffActor + ")";
        flashOriginatingRedAlert(alertMsg);
        await logAndDispatchFloorPage({
          page_type: "RED_ALERT_TRIPWIRE",
          target_role: "MOD",
          reason_code: "ENGINE RED TRIPWIRE BREACH",
          custom_msg: alertMsg,
          severity: "CRITICAL",
          owner_feed_visible: true
        });
      }

      if (pendingOverrideAction === "VOID_TICKET") {
        if (activeOpenTabId) {
          await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, { status: "VOIDED" });
          activeOpenTabId = null;
          await loadOpenTabs();
        }
        activeDiscountAmt = 0;
        activeDiscountPct = 0;
        ticket = [];
        renderTicket();
      } else if (pendingOverrideAction === "VOID_ITEM" && pendingVoidLineIdx !== null && ticket[pendingVoidLineIdx]) {
        const voidedLine = ticket[pendingVoidLineIdx];
        voidedLine.voided = true;
        voidedLine.void_reason = reason;
        const kdsTarget = isFoodMenuItem(voidedLine) ? "KITCHEN" : "SERVICE_BAR";
        const tabLbl = document.getElementById("active-tab-name").value.trim() || document.getElementById("ticket-tab-name").value.trim() || "Open Check";

        await safeInsertWithColumnFallback("prep_tickets", {
          venue_id: VENUE_ID,
          order_id: String(activeOpenTabId || ("VOID-" + Date.now())),
          tab_name: "❌ VOID ITEM — " + tabLbl,
          table_or_tab: tabLbl,
          order_mode: activeOrderMode,
          station: kdsTarget,
          kds_station: kdsTarget,
          server_name: staffActor,
          item_name: "🚫 DO NOT MAKE / VOIDED: " + voidedLine.name,
          qty: Number(voidedLine.qty || 1),
          items: [{ name: "🚫 VOIDED: " + voidedLine.name, qty: Number(voidedLine.qty || 1), mods: [reason], void_notice: true }],
          status: "PENDING"
        });

        renderTicket();
        if (activeOpenTabId) {
          const nextTotals = getTicketTotals();
          await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
            items: ticket,
            gross_subtotal: nextTotals.grossSubtotal,
            discount_amount: nextTotals.discountAmt,
            discount_pct: nextTotals.discountPct,
            subtotal: nextTotals.subtotal,
            tax: nextTotals.tax,
            auto_grat: nextTotals.autoGrat,
            total_amount: nextTotals.total,
            total_retail: nextTotals.subtotal,
            total_cogs: nextTotals.totalCogs
          });
          await loadOpenTabs();
        }
        await loadPrepTickets();
      } else if (pendingOverrideAction === "COMP_DISC" && liveLines.length) {
        activeDiscountPct = compPctApplied;
        activeDiscountAmt = affectedAmt;
        renderTicket();
        if (activeOpenTabId) {
          const nextTotals = getTicketTotals();
          await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
            gross_subtotal: nextTotals.grossSubtotal,
            discount_amount: nextTotals.discountAmt,
            discount_pct: nextTotals.discountPct,
            subtotal: nextTotals.subtotal,
            tax: nextTotals.tax,
            auto_grat: nextTotals.autoGrat,
            total_amount: nextTotals.total,
            total_retail: nextTotals.subtotal
          });
          await loadOpenTabs();
        }
      } else if (pendingOverrideAction === "REOPEN_CHECK" && pendingReopenOrderId) {
        await safeUpdateWithColumnFallback("orders", "id", pendingReopenOrderId, { status: "OPEN" });
        await loadOpenTabs();
        recallOpenTab(pendingReopenOrderId);
        showCarbonToast("🔓 Closed check reopened to OPEN status for adjustment!", "ok");
      } else if (pendingOverrideAction === "TRANSFER_CHECK") {
        const targetId = document.getElementById("override-transfer-select").value;
        const targetStaff = staffList.find(function(s) { return String(s.id) === String(targetId); });
        if (activeOpenTabId && targetStaff) {
          const nextTransfers = Number((openTabsList.find(function(t) { return t.id === activeOpenTabId; }) || {}).transfer_count || 0) + 1;
          await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
            staff_id: targetStaff.id,
            staff_name: targetStaff.full_name,
            transfer_count: nextTransfers
          });
          await loadOpenTabs();
        }
        if (targetStaff) {
          showCarbonToast("🔄 Check transferred to " + targetStaff.full_name, "ok");
        }
      }

      closeOverrideModal();
      await loadTimeclockAndAudits();
      showCarbonToast("🛡️ Override approved & logged under " + approverName, "ok");
    }
         <!-- MANAGER OVERRIDE & SPLIT CHECK CONTROLS -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button type="button" onclick="openSplitCheckModal()" class="py-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/50 text-[11px] font-black text-purple-300">✂️ Split Check</button>
            <button onclick="requestManagerOverride('COMP_DISC')" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-amber-300">🔒 Comp / Disc %</button>
            <button onclick="requestManagerOverride('VOID_TICKET')" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-rose-300">🔒 Void Check</button>
            <button onclick="requestManagerOverride('TRANSFER_CHECK')" class="py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300">🔒 Transfer</button>
          </div>
          function requestReopenClosedCheck(orderId) {
      pendingReopenOrderId = orderId;
      document.getElementById("closed-checks-modal").classList.add("hidden");
      requestManagerOverride("REOPEN_CHECK");
    }
    <div>
        <label class="block text-[11px] font-bold text-slate-400 uppercase mb-1">Manager / Admin / Owner PIN</label>
        <div class="flex gap-2">
          <input id="override-pin-input" type="password" maxlength="4" placeholder="4-Digit Executive PIN" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-bold" />
          <button onclick="confirmManagerOverride(true)" class="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-bold">🪪 Bio</button>
        </div>
      </div>
      <button onclick="confirmManagerOverride(false)" class="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs uppercase">Approve & Log Override</button>
    </div>
  </div>

      const changeBanner = meta.change_due && meta.change_due > 0 ? (" • Change Due: " + fmt(meta.change_due)) : "";
      ticket = [];
      activeOpenTabId = null;
      activeTableCode = "";
      activeOrderSource = "POS_TERMINAL";
      activeDiscountAmt = 0;
      activeDiscountPct = 0;
      document.getElementById("ticket-cc-tip").value = "";
      document.getElementById("split-cash-amt").value = "";
      document.getElementById("split-card-amt").value = "";
      if (document.getElementById("cash-tendered-input")) document.getElementById("cash-tendered-input").value = "";
      if (document.getElementById("gift-card-code-input")) document.getElementById("gift-card-code-input").value = "";
      if (document.getElementById("delivery-tender-order-ref")) document.getElementById("delivery-tender-order-ref").value = "";
      document.getElementById("active-tab-name").value = "";
      document.getElementById("ticket-tab-name").value = "Bar Walk-In";
      setAutoGratPct(0);
      setOrderMode("DINE_IN");
      setPaymentMethod("CARD");
      relockOwnerSkinIfTemporary();
      renderTicket();
      await loadOpenTabs();
      showCarbonToast("✅ Closed via " + activePaymentMethod + " (" + fmt(totals.total) + ")" + changeBanner, "ok");
    }  <!-- SPLIT CHECK MODAL -->
<div id="split-check-modal" class="hidden fixed inset-0 z-[82] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
  <div class="titanium-panel rounded-2xl max-w-lg w-full p-6 space-y-4 border border-purple-500/50">
    <div class="flex items-center justify-between border-b border-slate-800 pb-3">
      <div>
        <span class="text-[10px] font-black uppercase tracking-wider text-purple-400">Check Splitting & Item Movement</span>
        <h3 class="text-lg font-black text-white">✂️ Split Check / Move Items Between Checks</h3>
      </div>
      <button onclick="closeSplitCheckModal()" class="text-slate-400 hover:text-white font-bold">✕</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      <div>
        <label class="block text-[10px] font-bold uppercase text-purple-300 mb-1">Destination Check</label>
        <select id="split-target-check-select" onchange="toggleNewSplitNameInput()" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold"></select>
      </div>
      <div id="split-new-check-name-wrap">
        <label class="block text-[10px] font-bold uppercase text-emerald-300 mb-1">New Split Check Label</label>
        <input id="split-new-check-name" type="text" placeholder="e.g. Split A / Seat 2" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold" />
      </div>
    </div>
    <div class="space-y-1.5">
      <div class="text-[10px] font-bold uppercase text-slate-400">Select Items on Active Check to Move:</div>
      <div id="split-check-items-list" class="space-y-1.5 max-h-56 overflow-y-auto text-xs"></div>
    </div>
    <button onclick="executeSplitCheckTransfer()" class="w-full py-3 rounded-xl bg-purple-500 hover:bg-purple-400 text-slate-950 font-black text-xs uppercase">✂️ Move Selected Items to Split Check</button>
  </div>
</div>
  // =========================================================================
    // CLOSED CHECKS DRAWER (REPRINT 80MM RECEIPT & MANAGER PIN REOPEN)
    // =========================================================================
    async function openClosedChecksModal() {
      await loadOpenTabs();
      const box = document.getElementById("closed-checks-modal-list");
      if (box) {
        box.innerHTML = recentClosedChecksList.length
          ? recentClosedChecksList.map(function(c) {
              const dt = c.created_at ? new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
              const tot = Number(c.total_amount || c.subtotal || 0);
              return '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">' +
                '<div>' +
                  '<div class="font-black text-white">' + escHtml(c.tab_name || "Check") + ' <span class="text-emerald-400 ml-1">' + fmt(tot) + '</span></div>' +
                  '<div class="text-[11px] text-slate-400">' + escHtml(c.payment_method || "CARD") + " • Server: " + escHtml(c.staff_name || "Staff") + (dt ? " • " + dt : "") + '</div>' +
                '</div>' +
                '<div class="flex items-center gap-2">' +
                  '<button onclick="reprintClosedCheckReceipt(\'' + c.id + '\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold">🖨️ Reprint Receipt</button>' +
                  '<button onclick="requestReopenClosedCheck(\'' + c.id + '\')" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black">🔓 Reopen (PIN)</button>' +
                '</div>' +
              '</div>';
            }).join("")
          : '<div class="text-center text-slate-500 py-6">0 closed checks recorded yet on this venue.</div>';
      }
      document.getElementById("closed-checks-modal").classList.remove("hidden");
    }


    // 5. EOD Closed-Check Purge Filter & Scheduled Timer
    const _cp2OrigLoadOpenTabs = loadOpenTabs;
    loadOpenTabs = async function() {
      await _cp2OrigLoadOpenTabs();
      const purgeCutMs = (venueRecord && venueRecord.last_eod_purge_at) ? new Date(venueRecord.last_eod_purge_at).getTime() : 0;
      recentClosedChecksList = (recentClosedChecksList || []).filter(function(o) {
        if (o.ztape_sealed === true || o.eod_purged === true) return false;
        if (purgeCutMs > 0 && o.created_at && new Date(o.created_at).getTime() <= purgeCutMs) return false;
        return true;
      });
    };

    setInterval(function() {
      if (typeof runScheduledVenueEodPurge === "function") runScheduledVenueEodPurge(false);
    }, 30000);

      if (scopes.includes("ORDERS_CHECKS")) {
        await wipeTableForActiveVenue("prep_tickets");
        await wipeTableForActiveVenue("delivery_orders");
        await wipeTableForActiveVenue("orders");
        try {
          await db.rpc("rpc_reset_venue_check_counter", { p_venue_id: VENUE_ID, p_start_number: 1001 });
        } catch (_) {}
        await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, { next_check_number: 1001 });
        openTabsList = [];
        recentClosedChecksList = [];
        ticket = [];
        activeOpenTabId = null;
        renderTicket();
        renderOpenTabsStrip();
      }
  <!-- HOLD OPEN TAB & SCOPED OPEN TABS STRIP -->
          <div class="grid grid-cols-3 gap-2">
            <input id="active-tab-name" type="text" placeholder="Tab / VIP Table (e.g. Booth 1)" oninput="document.getElementById('ticket-tab-name').value=this.value||'Bar Walk-In'" class="col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold" />
            <button onclick="holdOpenTab()" class="py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black text-xs uppercase transition">📌 Hold Tab</button>
          </div>

          <div id="open-tabs-strip" class="flex flex-wrap gap-1.5"></div>

    const _c2OrigRecallTab = recallOpenTab;
    recallOpenTab = function(tabId) {
      _c2OrigRecallTab(tabId);
      const tab = openTabsList.find(function(t) { return String(t.id) === String(tabId); });
      currentTicketCheckNumber = (tab && Number(tab.check_number) >= 1001) ? Number(tab.check_number) : null;
      updateTicketCheckNumberBadge();
    };
 const _c2OrigRoutePrep = routeItemsToPrep;
    routeItemsToPrep = async function(orderId, tabName, itemsToRoute, sourceOverride) {
      const chkNum = await ensureAllocatedCheckNumber();
      const unsent = (itemsToRoute || []).filter(function(i) { return !i.sent_to_prep && !i.voided; });
      const res = await _c2OrigRoutePrep(orderId, tabName, itemsToRoute, sourceOverride);
      if (unsent.length && chkNum >= 1001) {
        try {
          await db.from("prep_tickets").update({ check_number: chkNum }).eq("order_id", String(orderId)).is("check_number", null);
        } catch (_) {}
      }
      return res;
    };

    async function ensureAllocatedCheckNumber() {
      if (currentTicketCheckNumber && Number(currentTicketCheckNumber) >= 1001) {
        return Number(currentTicketCheckNumber);
      }
      try {
        const rpcRes = await db.rpc("rpc_allocate_next_check_number", { p_venue_id: VENUE_ID });
        if (!rpcRes.error && rpcRes.data && Number(rpcRes.data) >= 1001) {
          currentTicketCheckNumber = Number(rpcRes.data);
          updateTicketCheckNumberBadge();
          return currentTicketCheckNumber;
        }
      } catch (_) {}
   // --- CHUNK 2: SEQUENTIAL CHECK #1001+, SEARCH, Z-TAPE CLEAR & CHARGEBACK VAULT ---
    let currentTicketCheckNumber = null;
    let activeClosedChecksTab = "SHIFT";
    let chargebackVaultRows = [];

      const pool = (openTabsList || []).concat(recentClosedChecksList || [])
        .map(function(o) { return Number(o.check_number || 0); })
        .filter(function(n) { return n >= 1001; });
      currentTicketCheckNumber = pool.length ? (Math.max.apply(null, pool) + 1) : 1001;
      updateTicketCheckNumberBadge();
      return currentTicketCheckNumber;
    }
 function updateTicketCheckNumberBadge() {
      const el = document.getElementById("ticket-check-number-badge");
      if (!el) return;
      el.textContent = currentTicketCheckNumber && Number(currentTicketCheckNumber) >= 1001
        ? ("CHECK #" + Number(currentTicketCheckNumber))
        : "CHECK #--";
    }

    function getOrderCheckLabel(ord) {
      const num = Number((ord && ord.check_number) || 0);
      return num >= 1001 ? ("CHECK #" + num) : "";
    }
  const _c2OrigReprint = reprintClosedCheckReceipt;
    reprintClosedCheckReceipt = function(orderId) {
      const ord = recentClosedChecksList.find(function(o) { return String(o.id) === String(orderId); })
        || chargebackVaultRows.find(function(o) { return String(o.id) === String(orderId); });
      if (ord && !recentClosedChecksList.some(function(o) { return String(o.id) === String(orderId); })) {
        recentClosedChecksList.push(ord);
      }
      _c2OrigReprint(orderId);
      const root = document.getElementById("thermal-ztape-print-root");
      const chkLbl = getOrderCheckLabel(ord);
      if (root && chkLbl && root.innerHTML.indexOf(chkLbl) === -1) {
        root.innerHTML = root.innerHTML.replace(
          "DUPLICATE GUEST RECEIPT</div>",
          "DUPLICATE GUEST RECEIPT</div><div class='zt-center zt-bold'>" + escHtml(chkLbl) + "</div>"
        );
      }
    };
   box.innerHTML = list.length
        ? list.map(function(c) {
            const chkLbl = getOrderCheckLabel(c);
            const dt = c.created_at ? new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
            const tot = Number(c.total_amount || c.subtotal || 0);
            return '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">' +
              '<div>' +
                '<div class="font-black text-white">' + (chkLbl ? '<span class="text-sky-400 font-mono mr-1.5">' + escHtml(chkLbl) + '</span>' : '') +
                  escHtml(c.tab_name || "Check") + ' <span class="text-emerald-400 ml-1">' + fmt(tot) + '</span></div>' +
                '<div class="text-[11px] text-slate-400">' + escHtml(c.payment_method || "CARD") + " • " + escHtml(c.staff_name || "Staff") + (dt ? " • " + dt : "") + '</div>' +
              '</div>' +
              '<div class="flex items-center gap-2">' +
                '<button onclick="reprintClosedCheckReceipt(\'' + c.id + '\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold">🖨️ Reprint Receipt</button>' +
                '<button onclick="requestReopenClosedCheck(\'' + c.id + '\')" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black">🔓 Reopen (PIN)</button>' +
              '</div>' +
            '</div>';
          }).join("")
        : '<div class="text-center text-slate-500 py-6">0 closed checks in active shift.</div>';
    }
   box.innerHTML = matches.length
        ? matches.map(function(c) {
            const chkLbl = getOrderCheckLabel(c);
            const dt = c.created_at ? new Date(c.created_at).toLocaleString() : "";
            const tot = Number(c.total_amount || c.subtotal || 0);
            return '<div class="rounded-xl bg-slate-950 border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2">' +
              '<div>' +
                '<div class="font-black text-white">' + (chkLbl ? '<span class="text-amber-300 font-mono mr-1.5">' + escHtml(chkLbl) + '</span>' : '') +
                  escHtml(c.tab_name || "Check") + ' <span class="text-emerald-400 ml-1">' + fmt(tot) + '</span>' +
                  ' <span class="ml-1.5 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px]">' + escHtml(c.status || "CLOSED") + '</span></div>' +
                '<div class="text-[11px] text-slate-400">' + escHtml(c.payment_method || "CARD") + (c.processor_ref ? " • Ref: " + escHtml(c.processor_ref) : "") + " • " + escHtml(dt) + '</div>' +
              '</div>' +
              '<button onclick="reprintClosedCheckReceipt(\'' + c.id + '\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold">🖨️ 80mm Receipt</button>' +
            '</div>';
          }).join("")
        : '<div class="text-center text-slate-500 py-6">0 historical vault checks found.</div>';
    }
  <button onclick="openDeliveryStreamModal()" class="px-3.5 py-2 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/50 text-orange-300 text-xs font-black uppercase">
          🛵 Intake Delivery Order
        </button>
  <button type="button" onclick="stageDeliveryBuilderItem()" class="col-span-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-black">+ Add Item</button>
      </div>
 <button onclick="fireIncomingDeliveryOrder()" class="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-black text-xs uppercase">🔥 Auto-Create Open Check & Fire Straight to KDS</button>
    </div>
  </div>
<button onclick="loadPrepTickets()" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700">↻ Refresh Queue</button>
      </div>
 const _c2OrigRenderPrep = renderPrepQueues;
    renderPrepQueues = function() {
      _c2OrigRenderPrep();
      const numByOrderId = {};
      (openTabsList || []).concat(recentClosedChecksList || []).forEach(function(o) {
        if (o && o.id && Number(o.check_number) >= 1001) {
          numByOrderId[String(o.id)] = Number(o.check_number);
        }
      });
      document.querySelectorAll("#kds-kitchen-list > div, #kds-bar-list > div").forEach(function(card) {
        const btn = card.querySelector('button[onclick*="bumpWholeCheckCard"]');
        if (!btn) return;const m = String(btn.getAttribute("onclick") || "").match(/bumpWholeCheckCard\(['"]([^'"]+)['"]\)/);
        if (!m) return;
        const firstId = m[1].split(",")[0];
        const prepObj = (prepTicketsList || []).find(function(p) { return String(p.id) === String(firstId); });
        const chkNum = (prepObj && Number(prepObj.check_number) >= 1001)
          ? Number(prepObj.check_number)
          : (prepObj && prepObj.order_id ? numByOrderId[String(prepObj.order_id)] : null);
        if (chkNum && !card.querySelector(".c2-kds-chk-badge")) {
          const titleRow = card.querySelector(".flex.flex-wrap.items-center.gap-1\\.5");
          if (titleRow) {
            const b = document.createElement("span");
            b.className = "c2-kds-chk-badge px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/50 text-sky-300 text-[10px] font-mono font-black";
            b.textContent = "CHECK #" + chkNum;
            titleRow.prepend(b);
          }
        }
      });
    };


