let currentTicketCheckNumber = null;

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

  const pool = (openTabsList || [])
    .concat(recentClosedChecksList || [])
    .map((o) => Number(o.check_number || 0))
    .filter((n) => n >= 1001);
  currentTicketCheckNumber = pool.length ? Math.max.apply(null, pool) + 1 : 1001;
  updateTicketCheckNumberBadge();
  return currentTicketCheckNumber;
}

function updateTicketCheckNumberBadge() {
  const el = document.getElementById("ticket-check-number-badge");
  if (!el) return;
  el.textContent =
    currentTicketCheckNumber && Number(currentTicketCheckNumber) >= 1001
      ? "CHECK #" + Number(currentTicketCheckNumber)
      : "CHECK #--";
}

function getOrderCheckLabel(ord) {
  const num = Number((ord && ord.check_number) || 0);
  return num >= 1001 ? "CHECK #" + num : "";
}

function getActiveTicketItems() {
  return (ticket || []).filter((i) => !i.voided);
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
  if (typeof requestManagerOverride === "function") {
    requestManagerOverride("VOID_ITEM");
  }
}

function renderTicket() {
  const container = document.getElementById("ticket-items");
  if (!container) return;

  updateTicketCheckNumberBadge();

  const statusTag = document.getElementById("active-tab-status-tag");
  if (statusTag) {
    statusTag.textContent = activeOpenTabId ? "📌 Recalled Open Tab" : "New Check";
    statusTag.className = activeOpenTabId
      ? "text-[10px] font-black text-amber-400 uppercase"
      : "text-[10px] font-bold text-slate-500 uppercase";
  }

  const srcPill = document.getElementById("ticket-source-pill");
  if (srcPill) {
    const isDlv = activeOrderSource && activeOrderSource !== "POS_TERMINAL";
    srcPill.classList.toggle("hidden", !isDlv);
    if (isDlv) srcPill.textContent = "🛵 " + activeOrderSource;
  }

  const grossLineEl = document.getElementById("ticket-gross-line");
  const discLineEl = document.getElementById("ticket-discount-line");
  const visibleEntries = (ticket || [])
    .map((ln, idx) => ({ ln, idx }))
    .filter((x) => !x.ln.voided);

  if (visibleEntries.length === 0) {
    activeDiscountAmt = 0;
    activeDiscountPct = 0;
    container.innerHTML =
      '<div class="text-center text-xs text-slate-500 py-8">Tap priority pours or plates on the left to ring.</div>';
    if (grossLineEl) {
      grossLineEl.classList.add("hidden");
      grossLineEl.classList.remove("flex");
    }
    if (discLineEl) {
      discLineEl.classList.add("hidden");
      discLineEl.classList.remove("flex");
    }
    const subEl = document.getElementById("ticket-subtotal");
    const taxEl = document.getElementById("ticket-tax");
    const totEl = document.getElementById("ticket-total");
    const gratLine = document.getElementById("ticket-grat-line");
    if (subEl) subEl.textContent = fmt(0);
    if (taxEl) taxEl.textContent = fmt(0);
    if (totEl) totEl.textContent = fmt(0);
    if (gratLine) {
      gratLine.classList.add("hidden");
      gratLine.classList.remove("flex");
    }
    if (activePaymentMethod === "SPLIT" && typeof syncSplitCardRemainder === "function") {
      syncSplitCardRemainder();
    }
    if (activePaymentMethod === "CASH" && typeof recalcCashChangeDue === "function") {
      recalcCashChangeDue();
    }
    return;
  }

  container.innerHTML = "";
  visibleEntries.forEach((entry) => {
    const line = entry.ln;
    const idx = entry.idx;
    const qty = Number(line.qty || 1);
    const unit = isOwnerSkinActive ? Number(line.cogs || 0) : Number(line.price || 0);
    const lineTotal = unit * qty;
    const row = document.createElement("div");
    row.className = "flex items-center justify-between bg-slate-950 border border-slate-800 px-3 py-2 rounded-lg text-xs";
    const actionBtn = line.sent_to_prep
      ? '<button onclick="requestPostSendItemVoid(' +
        idx +
        ')" class="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-300 text-[10px] font-black uppercase" title="Manager PIN Void Sent Item">🔒 Void Item</button>'
      : '<button onclick="removeTicketItem(' +
        idx +
        ')" class="text-rose-400 hover:text-rose-300 font-bold">✕</button>';

    row.innerHTML =
      "<div>" +
      '<div class="font-bold text-white">' +
      (qty > 1 ? qty + "x " : "") +
      escHtml(line.name) +
      (line.sent_to_prep
        ? ' <span class="text-[9px] text-emerald-400 uppercase ml-1">✓ Fired</span>'
        : "") +
      "</div>" +
      (line.mods && line.mods.length
        ? '<div class="text-[10px] text-sky-400 font-semibold">+ ' + escHtml(line.mods.join(", ")) + "</div>"
        : "") +
      "</div>" +
      '<div class="flex items-center gap-2.5">' +
      '<span class="font-bold text-emerald-400">' +
      fmt(lineTotal) +
      "</span>" +
      actionBtn +
      "</div>";
    container.appendChild(row);
  });

  const totals = typeof getTicketTotals === "function"
    ? getTicketTotals()
    : { grossSubtotal: 0, discountAmt: 0, discountPct: 0, subtotal: 0, tax: 0, autoGrat: 0, total: 0 };

  if (discLineEl && grossLineEl) {
    if (totals.discountAmt > 0) {
      grossLineEl.classList.remove("hidden");
      grossLineEl.classList.add("flex");
      const grossEl = document.getElementById("ticket-gross-subtotal");
      const discLbl = document.getElementById("ticket-discount-label");
      const discAmt = document.getElementById("ticket-discount-amt");
      if (grossEl) grossEl.textContent = fmt(totals.grossSubtotal);
      discLineEl.classList.remove("hidden");
      discLineEl.classList.add("flex");
      if (discLbl) {
        discLbl.textContent =
          totals.discountPct > 0
            ? "− Comp / Discount (" + totals.discountPct + "%)"
            : "− Comp / Discount ($)";
      }
      if (discAmt) discAmt.textContent = "-" + fmt(totals.discountAmt);
    } else {
      grossLineEl.classList.add("hidden");
      grossLineEl.classList.remove("flex");
      discLineEl.classList.add("hidden");
      discLineEl.classList.remove("flex");
    }
  }

  const subEl = document.getElementById("ticket-subtotal");
  const taxEl = document.getElementById("ticket-tax");
  if (subEl) subEl.textContent = fmt(totals.subtotal);
  if (taxEl) taxEl.textContent = fmt(totals.tax);

  const gratLine = document.getElementById("ticket-grat-line");
  if (gratLine) {
    if (totals.autoGrat > 0) {
      gratLine.classList.remove("hidden");
      gratLine.classList.add("flex");
      const gratLbl = document.getElementById("ticket-grat-label");
      const gratVal = document.getElementById("ticket-grat");
      if (gratLbl) gratLbl.textContent = "Auto-Gratuity (" + activeAutoGratPct + "%)";
      if (gratVal) gratVal.textContent = fmt(totals.autoGrat);
    } else {
      gratLine.classList.add("hidden");
      gratLine.classList.remove("flex");
    }
  }

  const totEl = document.getElementById("ticket-total");
  if (totEl) totEl.textContent = fmt(totals.total);
  if (activePaymentMethod === "SPLIT" && typeof syncSplitCardRemainder === "function") {
    syncSplitCardRemainder();
  }
  if (activePaymentMethod === "CASH" && typeof recalcCashChangeDue === "function") {
    recalcCashChangeDue();
  }
}

function openSplitCheckModal() {
  const activeLines = getActiveTicketItems();
  if (!activeLines.length) {
    return showCarbonToast("Add items to the active check before splitting.", "warn");
  }

  const sel = document.getElementById("split-target-check-select");
  if (sel) {
    let opts = '<option value="__NEW_SPLIT__">+ Create New Split Check</option>';
    (openTabsList || []).forEach((t) => {
      if (String(t.id) === String(activeOpenTabId)) return;
      const chkTag = t.check_number ? "#" + t.check_number + " " : "";
      opts +=
        '<option value="' +
        t.id +
        '">' +
        escHtml(chkTag + (t.tab_name || "Open Tab")) +
        " (" +
        fmt(t.total_amount || t.subtotal || 0) +
        ")</option>";
    });
    sel.innerHTML = opts;
    sel.value = "__NEW_SPLIT__";
  }

  const newInp = document.getElementById("split-new-check-name");
  const baseTab = (
    (document.getElementById("active-tab-name") || {}).value ||
    (document.getElementById("ticket-tab-name") || {}).value ||
    "Check"
  ).trim();
  if (newInp) newInp.value = baseTab + " - Split";
  toggleNewSplitNameInput();

  const listEl = document.getElementById("split-check-items-list");
  if (listEl) {
    listEl.innerHTML = (ticket || [])
      .map((ln, idx) => {
        if (ln.voided) return "";
        const q = Number(ln.qty || 1);
        const amt = Number(ln.price || 0) * q;
        return (
          '<label class="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">' +
          '<span class="flex items-center gap-2 font-bold text-white"><input type="checkbox" class="split-line-chk w-4 h-4 accent-purple-400" data-idx="' +
          idx +
          '" />' +
          (q > 1 ? q + "x " : "") +
          escHtml(ln.name) +
          "</span>" +
          '<span class="text-emerald-400 font-bold">' +
          fmt(amt) +
          "</span>" +
          "</label>"
        );
      })
      .filter(Boolean)
      .join("");
  }

  const modal = document.getElementById("split-check-modal");
  if (modal) modal.classList.remove("hidden");
}

function toggleNewSplitNameInput() {
  const sel = document.getElementById("split-target-check-select");
  const wrap = document.getElementById("split-new-check-name-wrap");
  if (!sel || !wrap) return;
  wrap.classList.toggle("hidden", sel.value !== "__NEW_SPLIT__");
}

function closeSplitCheckModal() {
  const modal = document.getElementById("split-check-modal");
  if (modal) modal.classList.add("hidden");
}

async function executeSplitCheckTransfer() {
  const checks = Array.from(document.querySelectorAll(".split-line-chk:checked"));
  if (!checks.length) {
    return showCarbonToast("Select at least one item to move to the split check.", "warn");
  }

  const movedIndices = checks
    .map((c) => parseInt(c.dataset.idx, 10))
    .filter((n) => !isNaN(n) && ticket[n]);
  const movedLines = movedIndices.map((i) => JSON.parse(JSON.stringify(ticket[i])));
  ticket = ticket.filter((_, idx) => !movedIndices.includes(idx));

  const targetSelVal = (document.getElementById("split-target-check-select") || {}).value;
  const customSplitName =
    ((document.getElementById("split-new-check-name") || {}).value || "").trim() || "Split Check";
  const staffActor = currentUser ? currentUser.full_name : "Staff";
  const splitChkNum = await ensureAllocatedCheckNumber();

  const movedSub = movedLines.reduce(
    (s, i) => s + Number(i.price || 0) * Number(i.qty || 1),
    0
  );
  const movedCogs = movedLines.reduce(
    (s, i) => s + Number(i.cogs || 0) * Number(i.qty || 1),
    0
  );
  const movedTax =
    typeof computeDynamicTicketTax === "function"
      ? computeDynamicTicketTax(movedSub, movedLines).totalTax
      : Number((movedSub * 0.08).toFixed(2));
  const movedTot = Number((movedSub + movedTax).toFixed(2));

  if (targetSelVal && targetSelVal !== "__NEW_SPLIT__") {
    const destTab = (openTabsList || []).find((t) => String(t.id) === String(targetSelVal));
    if (destTab) {
      const mergedItems = (Array.isArray(destTab.items) ? destTab.items.slice() : []).concat(movedLines);
      const nextSub = mergedItems
        .filter((i) => !i.voided)
        .reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
      const nextCogs = mergedItems
        .filter((i) => !i.voided)
        .reduce((s, i) => s + Number(i.cogs || 0) * Number(i.qty || 1), 0);
      const nextTax =
        typeof computeDynamicTicketTax === "function"
          ? computeDynamicTicketTax(nextSub, mergedItems).totalTax
          : Number((nextSub * 0.08).toFixed(2));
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
    const bizDate =
      typeof toLocalIsoDateStr === "function"
        ? toLocalIsoDateStr(new Date())
        : new Date().toISOString().slice(0, 10);
    await safeInsertWithColumnFallback("orders", {
      venue_id: VENUE_ID,
      check_number: splitChkNum,
      business_date: bizDate,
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

  if (activeOpenTabId && typeof getTicketTotals === "function") {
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

function computeSilentModelBGuests(items) {
  let drinkOrEntreeUnits = 0;
  (items || []).forEach((i) => {
    if (i.voided) return;
    const q = Number(i.qty || 1);
    if (String(i.category || "").toUpperCase().indexOf("VIP") !== -1) drinkOrEntreeUnits += 4 * q;
    else drinkOrEntreeUnits += q;
  });
  return Math.max(1, drinkOrEntreeUnits);
}

async function runSilentMicroDepletion(orderId, items, orderMode, statedGuests, modelBGuests) {
  const liveItems = (items || []).filter((i) => !i.voided);
  if (!liveItems.length) return;
  const entries = [];
  let boxedFoodCount = 0;

  for (const line of liveItems) {
    const qty = Number(line.qty || 1);
    const isFood = isFoodMenuItem(line);
    const nameU = String(line.name || "").toUpperCase();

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

      const matchedFood = (foodInventory || []).find(
        (f) =>
          String(f.item_name || "").toLowerCase() === String(line.name || "").toLowerCase() ||
          (line.liquor_bottle_name &&
            String(f.sku_code || "").toLowerCase() === String(line.liquor_bottle_name).toLowerCase())
      );
      if (matchedFood) {
        const nextQty = Math.max(0, Number(matchedFood.on_hand_qty || 0) - qty);
        matchedFood.on_hand_qty = nextQty;
        db.from("food_inventory")
          .update({ on_hand_qty: nextQty, updated_at: new Date().toISOString() })
          .eq("id", matchedFood.id)
          .then(() => {});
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

        const matchedLiq = (liquorInventory || []).find(
          (b) =>
            (b.id && b.id === line.liquor_bottle_id) ||
            String(b.bottle_name || "")
              .toLowerCase()
              .indexOf(String(line.liquor_bottle_name || line.name || "").toLowerCase()) !== -1
        );
        if (matchedLiq) {
          const btlOz = Number(matchedLiq.bottle_size_oz || 33.81);
          const nextOz = Math.max(0, Number(matchedLiq.total_oz_on_hand || 0) - pourOz);
          const nextBtls = Number((nextOz / btlOz).toFixed(2));
          matchedLiq.total_oz_on_hand = nextOz;
          matchedLiq.bottles_on_hand = nextBtls;
          db.from("liquor_inventory")
            .update({ total_oz_on_hand: nextOz, bottles_on_hand: nextBtls })
            .eq("id", matchedLiq.id)
            .then(() => {});
        }
      }
    }

    if (Array.isArray(line.packaging) && line.packaging.length) {
      line.packaging.forEach((pkg) => {
        if (orderMode === "TO_GO" && isFood && String(pkg.item || "").toUpperCase().indexOf("BOAT") !== -1) {
          return;
        }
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
        {
          depletion_layer: "LAYER_1_BOM",
          inventory_type: "DRY_GOODS",
          sku_code: "CUP_12OZ_ROCKS",
          item_name: "12oz Rocks Cup",
          qty_depleted: qty,
          unit_label: "each",
          unit_cogs: 0.085
        },
        {
          depletion_layer: "LAYER_1_BOM",
          inventory_type: "DRY_GOODS",
          sku_code: "BEV_NAP_BLACK",
          item_name: "Black Bev Nap",
          qty_depleted: qty,
          unit_label: "each",
          unit_cogs: 0.018
        },
        {
          depletion_layer: "LAYER_1_BOM",
          inventory_type: "DRY_GOODS",
          sku_code: "STRAW_SIP_BLACK",
          item_name: "Black Sip Straw",
          qty_depleted: qty,
          unit_label: "each",
          unit_cogs: 0.012
        }
      );
    }

    const baseRamekins = (nameU.indexOf("WING") !== -1 ? 1 : 0) + Number(line.extra_ramekins || 0);
    if (baseRamekins > 0) {
      entries.push(
        {
          depletion_layer: "LAYER_1_BOM",
          inventory_type: "DRY_GOODS",
          sku_code: "RAMEKIN_2OZ",
          item_name: "2oz Souffle Ramekin",
          qty_depleted: baseRamekins * qty,
          unit_label: "each",
          unit_cogs: 0.035
        },
        {
          depletion_layer: "LAYER_1_BOM",
          inventory_type: "DRY_GOODS",
          sku_code: "RAMEKIN_LID_2OZ",
          item_name: "2oz Ramekin Lid",
          qty_depleted: baseRamekins * qty,
          unit_label: "each",
          unit_cogs: 0.025
        }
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
      {
        depletion_layer: "LAYER_2_TOGO",
        inventory_type: "DRY_GOODS",
        sku_code: "TOGO_HINGED_BOX",
        item_name: "Hinged To-Go Container",
        qty_depleted: boxedFoodCount,
        unit_label: "each",
        unit_cogs: 0.34
      },
      {
        depletion_layer: "LAYER_2_TOGO",
        inventory_type: "DRY_GOODS",
        sku_code: "UTENSIL_KIT_WRAPPED",
        item_name: "Wrapped Plastic Utensil Kit",
        qty_depleted: utensilKits,
        unit_label: "each",
        unit_cogs: 0.14
      },
      {
        depletion_layer: "LAYER_2_TOGO",
        inventory_type: "DRY_GOODS",
        sku_code: "CARRYOUT_BAG",
        item_name: "Carryout Bag",
        qty_depleted: bagsNeeded,
        unit_label: "each",
        unit_cogs: 0.11
      }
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
  openTabsList = (allRows || []).filter((o) => String(o.status || "").toUpperCase() === "OPEN");
  const purgeCutMs =
    venueRecord && venueRecord.last_eod_purge_at ? new Date(venueRecord.last_eod_purge_at).getTime() : 0;

  recentClosedChecksList = (allRows || [])
    .filter((o) => {
      if (String(o.status || "").toUpperCase() !== "CLOSED") return false;
      if (o.ztape_sealed === true || o.eod_purged === true) return false;
      if (purgeCutMs > 0 && o.created_at && new Date(o.created_at).getTime() <= purgeCutMs) return false;
      return true;
    })
    .slice(0, 60);

  const dlvOpenCount = openTabsList.filter((o) => {
    const s = String(o.order_source || "").toUpperCase();
    return ["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(s);
  }).length;
  const dlvBadge = document.getElementById("delivery-live-badge");
  if (dlvBadge) dlvBadge.textContent = String(dlvOpenCount);

  renderOpenTabsStrip();
  if (typeof renderManagerOpenChecks === "function") renderManagerOpenChecks();
  if (activeMenuCategory === "FLOOR_MAP" && typeof renderFloorMap === "function") renderFloorMap();
}

function renderOpenTabsStrip() {
  const strip = document.getElementById("open-tabs-strip");
  if (!strip) return;
  const visibleTabs = (openTabsList || []).filter((t) => {
    const src = String(t.order_source || "").toUpperCase();
    if (["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(src)) return true;
    if (typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt()) return true;
    return currentUser && (t.staff_id === currentUser.id || t.staff_name === currentUser.full_name);
  });
  if (!visibleTabs.length) {
    strip.innerHTML = '<span class="text-[11px] text-slate-500">No open tabs under your PIN</span>';
    return;
  }
  strip.innerHTML = visibleTabs
    .map((t) => {
      const active = t.id === activeOpenTabId;
      const amt = Number(t.total_amount || t.subtotal || t.total_retail || 0);
      const src = String(t.order_source || "").toUpperCase();
      const isDlv = ["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(src);
      const ownerTag =
        typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt() && !isDlv
          ? " • " + (t.staff_name || (typeof getStaffNameById === "function" ? getStaffNameById(t.staff_id) : "Staff"))
          : "";
      const cls = active
        ? "bg-amber-500 text-slate-950 border-amber-400"
        : isDlv
        ? "bg-orange-500/20 text-orange-300 border-orange-500/50 hover:bg-orange-500/30"
        : "bg-slate-900 text-amber-300 border-amber-500/40 hover:bg-slate-800";
      return (
        '<button onclick="recallOpenTab(\'' +
        t.id +
        '\')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ' +
        cls +
        '">' +
        (isDlv ? "🛵 " : "📌 ") +
        escHtml(t.tab_name || "Tab") +
        escHtml(ownerTag) +
        " (" +
        fmt(amt) +
        ")</button>"
      );
    })
    .join("");
}

async function routeItemsToPrep(orderId, tabName, itemsToRoute, sourceOverride) {
  const unsent = (itemsToRoute || []).filter((i) => !i.sent_to_prep && !i.voided);
  if (!unsent.length) return;

  const chkNum = await ensureAllocatedCheckNumber();
  const srcTag = sourceOverride || activeOrderSource || "POS_TERMINAL";
  const serverName = srcTag !== "POS_TERMINAL" ? srcTag : currentUser ? currentUser.full_name : "Terminal";
  const foodLines = unsent.filter((i) => isFoodMenuItem(i) || srcTag !== "POS_TERMINAL");
  const barLines = srcTag !== "POS_TERMINAL" ? [] : unsent.filter((i) => !isFoodMenuItem(i));
  const rows = [];

  if (foodLines.length) {
    rows.push({
      venue_id: VENUE_ID,
      check_number: chkNum >= 1001 ? chkNum : null,
      order_id: String(orderId),
      tab_name: tabName,
      table_or_tab: tabName,
      order_mode: srcTag !== "POS_TERMINAL" ? "TO_GO" : activeOrderMode,
      order_source: srcTag,
      station: "KITCHEN",
      kds_station: "KITCHEN",
      server_name: serverName,
      item_name: foodLines.length + " Food Item(s) — " + tabName,
      qty: foodLines.reduce((s, x) => s + Number(x.qty || 1), 0),
      items: foodLines.map((x) => ({ name: x.name, qty: Number(x.qty || 1), mods: x.mods || [] })),
      modifiers: [],
      notes: srcTag !== "POS_TERMINAL" ? "DELIVERY: " + srcTag : "Server: " + serverName,
      status: "PENDING"
    });
  }

  if (barLines.length) {
    rows.push({
      venue_id: VENUE_ID,
      check_number: chkNum >= 1001 ? chkNum : null,
      order_id: String(orderId),
      tab_name: tabName,
      table_or_tab: tabName,
      order_mode: activeOrderMode,
      order_source: srcTag,
      station: "SERVICE_BAR",
      kds_station: "SERVICE_BAR",
      server_name: serverName,
      item_name: barLines.length + " Bar Item(s) — " + tabName,
      qty: barLines.reduce((s, x) => s + Number(x.qty || 1), 0),
      items: barLines.map((x) => ({ name: x.name, qty: Number(x.qty || 1), mods: x.mods || [] })),
      modifiers: [],
      notes: "Server: " + serverName,
      status: "PENDING"
    });
  }

  for (const r of rows) {
    const res = await safeInsertWithColumnFallback("prep_tickets", r);
    if (res && res.error) showCarbonToast("KDS Prep routing warning: " + res.error.message, "warn");
  }
  unsent.forEach((i) => {
    i.sent_to_prep = true;
  });
  await loadPrepTickets();
}

async function holdOpenTab() {
  const liveItems = getActiveTicketItems();
  if (!liveItems.length) {
    return showCarbonToast("Add at least one item before holding a tab.", "warn");
  }
  const tabInput = document.getElementById("active-tab-name");
  const ticketTabInp = document.getElementById("ticket-tab-name");
  const tabName =
    (tabInput && tabInput.value.trim()) ||
    (ticketTabInp && ticketTabInp.value.trim()) ||
    "Tab #" + ((openTabsList || []).length + 1);
  const totals = typeof getTicketTotals === "function"
    ? getTicketTotals()
    : { grossSubtotal: 0, discountAmt: 0, discountPct: 0, subtotal: 0, tax: 0, autoGrat: 0, total: 0, totalCogs: 0 };
  const modelBGuests = computeSilentModelBGuests(ticket);
  const chkNum = await ensureAllocatedCheckNumber();

  let orderId = activeOpenTabId;
  if (activeOpenTabId) {
    await routeItemsToPrep(orderId, tabName, ticket, activeOrderSource);
    const { error } = await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
      check_number: chkNum >= 1001 ? chkNum : null,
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
      check_number: chkNum >= 1001 ? chkNum : null,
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
    orderId = ins && ins.data ? ins.data.id : "ORD-" + Date.now();
    await routeItemsToPrep(orderId, tabName, ticket, activeOrderSource);
    if (ins && ins.data && ins.data.id) {
      await safeUpdateWithColumnFallback("orders", "id", orderId, { items: ticket });
    }
  }

  ticket = [];
  activeOpenTabId = null;
  currentTicketCheckNumber = null;
  activeTableCode = "";
  activeOrderSource = "POS_TERMINAL";
  activeDiscountAmt = 0;
  activeDiscountPct = 0;
  if (tabInput) tabInput.value = "";
  if (ticketTabInp) ticketTabInp.value = "Bar Walk-In";
  if (typeof setAutoGratPct === "function") setAutoGratPct(0);
  if (typeof relockOwnerSkinIfTemporary === "function") relockOwnerSkinIfTemporary();
  renderTicket();
  await loadOpenTabs();
  if (typeof syncDigitalFootprintSnapshot === "function") {
    await syncDigitalFootprintSnapshot("TAB_HELD_TO_KDS");
  }
  showCarbonToast("📌 Tab '" + tabName + "' held & routed as Whole-Check KDS Ticket!", "ok");
}

function recallOpenTab(tabId) {
  const tab = (openTabsList || []).find((t) => String(t.id) === String(tabId));
  if (!tab) return;
  const src = String(tab.order_source || "POS_TERMINAL").toUpperCase();
  const isDlv = ["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(src);
  const owns = currentUser && (tab.staff_id === currentUser.id || tab.staff_name === currentUser.full_name);
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt() && !isDlv && !owns) {
    return showCarbonToast("🔒 You can only recall open tabs under your own PIN.", "warn");
  }
  activeOpenTabId = tab.id;
  currentTicketCheckNumber = tab && Number(tab.check_number) >= 1001 ? Number(tab.check_number) : null;
  activeTableCode = tab.table_code || tab.tab_name || "";
  activeOrderSource = src || "POS_TERMINAL";
  ticket = Array.isArray(tab.items) ? JSON.parse(JSON.stringify(tab.items)) : [];
  activeDiscountPct = Number(tab.discount_pct || 0);
  activeDiscountAmt = Number(tab.discount_amount || 0);
  const aInp = document.getElementById("active-tab-name");
  const tInp = document.getElementById("ticket-tab-name");
  if (aInp) aInp.value = tab.tab_name || "";
  if (tInp) tInp.value = tab.tab_name || "Open Tab";
  if (typeof setOrderMode === "function") setOrderMode(tab.order_mode || (isDlv ? "TO_GO" : "DINE_IN"));
  if (isDlv && typeof setPaymentMethod === "function") setPaymentMethod(src);
  if (typeof setAutoGratPct === "function") setAutoGratPct(Number(tab.auto_grat_pct || 0));
  if (typeof setGuestCount === "function") setGuestCount(Number(tab.guest_count_stated || 1));
  updateTicketCheckNumberBadge();
  renderTicket();
  renderOpenTabsStrip();
}

function populateDeliveryItemPicker() {
  const sel = document.getElementById("dlv-menu-item-select");
  if (!sel) return;
  sel.innerHTML = (menuItems || []).length
    ? menuItems
        .map((m) => '<option value="' + m.id + '">' + escHtml(m.name) + " (" + fmt(m.price) + ")</option>")
        .join("")
    : '<option value="">No menu items provisioned yet</option>';
}

function openDeliveryStreamModal() {
  stagedDeliveryItems = [];
  populateDeliveryItemPicker();
  renderStagedDeliveryItems();
  const codeInp = document.getElementById("dlv-order-code");
  const custInp = document.getElementById("dlv-customer-name");
  const modal = document.getElementById("delivery-stream-modal");
  if (codeInp) codeInp.value = "";
  if (custInp) custInp.value = "";
  if (modal) modal.classList.remove("hidden");
}

function stageDeliveryBuilderItem() {
  const sel = document.getElementById("dlv-menu-item-select");
  const qty = Math.max(1, parseInt((document.getElementById("dlv-item-qty") || {}).value || "1", 10) || 1);
  if (!sel || !sel.value) return showCarbonToast("Select a menu item first.", "warn");
  const item = (menuItems || []).find((m) => String(m.id) === String(sel.value));
  if (!item) return;
  stagedDeliveryItems.push({
    id: item.id,
    name: item.name,
    department: "FOOD",
    kds_station: "KITCHEN",
    category: item.category || "FOOD",
    price: Number(item.price || 0),
    cogs: Number(item.wholesale_cogs || 0),
    qty,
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
  box.innerHTML = stagedDeliveryItems
    .map(
      (it, i) =>
        '<div class="flex justify-between items-center py-0.5 border-b border-slate-900 last:border-0 text-white">' +
        "<span><strong>" +
        it.qty +
        "x</strong> " +
        escHtml(it.name) +
        "</span>" +
        '<span class="text-emerald-400 font-bold">' +
        fmt(it.price * it.qty) +
        ' <button type="button" onclick="stagedDeliveryItems.splice(' +
        i +
        ',1);renderStagedDeliveryItems();" class="ml-2 text-rose-400">✕</button></span></div>'
    )
    .join("");
}

async function fireIncomingDeliveryOrder() {
  if (!stagedDeliveryItems.length) {
    return showCarbonToast("Stage at least 1 item for the delivery order.", "warn");
  }
  const platform = (document.getElementById("dlv-platform") || {}).value || "DOORDASH";
  const codeRaw =
    ((document.getElementById("dlv-order-code") || {}).value || "").trim() ||
    String(Math.floor(1000 + Math.random() * 9000));
  const cust = ((document.getElementById("dlv-customer-name") || {}).value || "").trim();
  const tabLabel = platform + " #" + codeRaw.replace(/^#/, "") + (cust ? " (" + cust + ")" : "");
  const sub = stagedDeliveryItems.reduce(
    (s, i) => s + Number(i.price || 0) * Number(i.qty || 1),
    0
  );
  const cogs = stagedDeliveryItems.reduce(
    (s, i) => s + Number(i.cogs || 0) * Number(i.qty || 1),
    0
  );
  const tax =
    typeof computeDynamicTicketTax === "function"
      ? computeDynamicTicketTax(sub, stagedDeliveryItems).totalTax
      : Number((sub * 0.08).toFixed(2));
  const tot = Number((sub + tax).toFixed(2));
  const chkNum = await ensureAllocatedCheckNumber();

  await safeInsertWithColumnFallback("delivery_orders", {
    venue_id: VENUE_ID,
    platform,
    external_order_id: codeRaw,
    customer_name: cust,
    items: stagedDeliveryItems,
    subtotal: sub,
    tax,
    total_amount: tot,
    status: "INGESTED_TO_KDS"
  });

  const ins = await safeInsertWithColumnFallback("orders", {
    venue_id: VENUE_ID,
    check_number: chkNum >= 1001 ? chkNum : null,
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
    tax,
    total_amount: tot,
    total_retail: sub,
    total_cogs: cogs
  });

  if (ins && ins.error) return showCarbonToast("Delivery order error: " + ins.error.message, "error");
  const orderId = ins && ins.data ? ins.data.id : "DLV-" + Date.now();
  await routeItemsToPrep(orderId, tabLabel, stagedDeliveryItems, platform);
  if (ins && ins.data && ins.data.id) {
    await safeUpdateWithColumnFallback("orders", "id", orderId, { items: stagedDeliveryItems });
  }

  const modal = document.getElementById("delivery-stream-modal");
  if (modal) modal.classList.add("hidden");
  stagedDeliveryItems = [];
  currentTicketCheckNumber = null;
  updateTicketCheckNumberBadge();
  await loadOpenTabs();
  showCarbonToast("🛵 " + tabLabel + " auto-opened & fired straight to Kitchen KDS!", "ok");
}

async function ingestWebhookDeliveryRecord(dRow) {
  if (!dRow || dRow.status === "INGESTED_TO_KDS") return;
  const platform = String(dRow.platform || "DOORDASH").toUpperCase();
  const ref = String(dRow.external_order_id || "WEB");
  const tabLabel =
    platform + " #" + ref.replace(/^#/, "") + (dRow.customer_name ? " (" + dRow.customer_name + ")" : "");
  const items = Array.isArray(dRow.items) ? dRow.items : [];
  const sub = Number(
    dRow.subtotal || items.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0)
  );
  const tx = Number(
    dRow.tax !== undefined
      ? dRow.tax
      : typeof computeDynamicTicketTax === "function"
      ? computeDynamicTicketTax(sub, items).totalTax
      : sub * 0.08
  );
  const tot = Number(dRow.total_amount || sub + tx);
  const chkNum = await ensureAllocatedCheckNumber();

  const ins = await safeInsertWithColumnFallback("orders", {
    venue_id: VENUE_ID,
    check_number: chkNum >= 1001 ? chkNum : null,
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
    items,
    subtotal: sub,
    tax: tx,
    total_amount: tot,
    total_retail: sub
  });

  const ordId = ins && ins.data ? ins.data.id : "DLV-" + Date.now();
  await routeItemsToPrep(ordId, tabLabel, items, platform);
  if (dRow.id) {
    await safeUpdateWithColumnFallback("delivery_orders", "id", dRow.id, { status: "INGESTED_TO_KDS" });
  }
  currentTicketCheckNumber = null;
  updateTicketCheckNumberBadge();
  await loadOpenTabs();
  showCarbonToast("🛵 Incoming Webhook " + tabLabel + " auto-opened & routed to KDS!", "warn");
}

async function handleRealtimeDeliveryOrderArrival(orderRow) {
  if (!orderRow || String(orderRow.status || "").toUpperCase() !== "OPEN") return;
  const existingPrep = (prepTicketsList || []).some((p) => String(p.order_id) === String(orderRow.id));
  if (!existingPrep && Array.isArray(orderRow.items) && orderRow.items.length) {
    const cloned = JSON.parse(JSON.stringify(orderRow.items)).map((x) =>
      Object.assign({}, x, { sent_to_prep: false })
    );
    await routeItemsToPrep(
      orderRow.id,
      orderRow.tab_name || orderRow.order_source,
      cloned,
      String(orderRow.order_source || "DOORDASH").toUpperCase()
    );
  }
  showCarbonToast("🛵 Live Delivery Check Arrived: " + (orderRow.tab_name || orderRow.order_source), "warn");
}

async function loadPrepTickets() {
  const allPrep = await fetchScopedOrFallback("prep_tickets", "created_at", true, 300);
  prepTicketsList = (allPrep || []).filter((p) => {
    const st = String(p.status || "").toUpperCase();
    return st === "PENDING" || st === "OPEN";
  });
  renderPrepQueues();
}

function groupPrepRowsIntoWholeChecks(rows) {
  const map = {};
  (rows || []).forEach((r) => {
    const st =
      String(r.kds_station || r.station || "SERVICE_BAR").toUpperCase() === "KITCHEN"
        ? "KITCHEN"
        : "SERVICE_BAR";
    const key = (r.order_id || r.id) + "::" + st;
    if (!map[key]) {
      map[key] = {
        key,
        ticketIds: [],
        check_number: Number(r.check_number || 0) || null,
        order_id: r.order_id || null,
        station: st,
        tab_name: r.tab_name || r.table_or_tab || "Order",
        order_mode: r.order_mode || "DINE_IN",
        order_source: String(r.order_source || "").toUpperCase(),
        server_label: r.server_name ? "Server: " + r.server_name : r.notes || "",
        created_at: r.created_at,
        lines: []
      };
    }
    if (!map[key].check_number && Number(r.check_number || 0) >= 1001) {
      map[key].check_number = Number(r.check_number);
    }
    map[key].ticketIds.push(r.id);
    if (Array.isArray(r.items) && r.items.length) {
      r.items.forEach((it) => {
        map[key].lines.push({
          name: it.name,
          qty: Number(it.qty || 1),
          mods: Array.isArray(it.mods) ? it.mods : [],
          isVoidNotice: Boolean(it.void_notice)
        });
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
  const kitchenChecks = grouped.filter((g) => g.station === "KITCHEN");
  const barChecks = grouped.filter((g) => g.station !== "KITCHEN");

  const numByOrderId = {};
  (openTabsList || []).concat(recentClosedChecksList || []).forEach((o) => {
    if (o && o.id && Number(o.check_number) >= 1001) {
      numByOrderId[String(o.id)] = Number(o.check_number);
    }
  });

  const badge = document.getElementById("kds-badge");
  if (badge) {
    badge.textContent = grouped.length;
    badge.classList.toggle("hidden", grouped.length === 0);
  }
  const kCount = document.getElementById("kds-kitchen-count");
  const bCount = document.getElementById("kds-bar-count");
  if (kCount) kCount.textContent = kitchenChecks.length + " active check(s)";
  if (bCount) bCount.textContent = barChecks.length + " active check(s)";

  function renderWholeCheckCards(checkList, accent) {
    return checkList
      .map((chk) => {
        const mins = chk.created_at
          ? Math.max(0, Math.floor((Date.now() - new Date(chk.created_at).getTime()) / 60000))
          : 0;
        const timerColor =
          mins >= 12 ? "text-rose-400 font-black" : mins >= 7 ? "text-amber-300 font-bold" : "text-slate-400";
        const tabU = String(chk.tab_name || "").toUpperCase();
        const resolvedChkNum =
          chk.check_number && Number(chk.check_number) >= 1001
            ? Number(chk.check_number)
            : chk.order_id && numByOrderId[String(chk.order_id)]
            ? numByOrderId[String(chk.order_id)]
            : null;

        let platformBadge = "";
        if (chk.order_source === "DOORDASH" || tabU.indexOf("DOORDASH") !== -1) {
          platformBadge =
            '<span class="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black uppercase">🛵 DOORDASH</span>';
        } else if (chk.order_source === "UBEREATS" || tabU.indexOf("UBEREATS") !== -1) {
          platformBadge =
            '<span class="px-2 py-0.5 rounded bg-lime-500 text-slate-950 text-[10px] font-black uppercase">🥡 UBEREATS</span>';
        } else if (chk.order_source === "OTHER_DELIVERY" || tabU.indexOf("GRUBHUB") !== -1) {
          platformBadge =
            '<span class="px-2 py-0.5 rounded bg-orange-500 text-slate-950 text-[10px] font-black uppercase">📦 DELIVERY APP</span>';
        }

        const modeTag =
          chk.order_mode === "TO_GO"
            ? '<span class="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black uppercase">🛍️ CARRYOUT</span>'
            : '<span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase">🍽️ DINE-IN</span>';

        const chkBadgeHtml = resolvedChkNum
          ? '<span class="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/50 text-sky-300 text-[10px] font-mono font-black">CHECK #' +
            resolvedChkNum +
            "</span>"
          : "";

        const itemsMarkup = chk.lines
          .map((ln) => {
            const strikeCls = ln.isVoidNotice ? "text-rose-400 line-through" : "text-white";
            return (
              '<div class="py-1.5 border-b border-slate-900 last:border-0">' +
              '<div class="text-sm font-black ' +
              strikeCls +
              '"><span class="' +
              accent +
              '">' +
              ln.qty +
              "x</span> " +
              escHtml(ln.name) +
              "</div>" +
              (ln.mods && ln.mods.length
                ? '<div class="mt-1 px-2 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-black uppercase">⚡ ' +
                  escHtml(ln.mods.join(" • ")) +
                  "</div>"
                : "") +
              "</div>"
            );
          })
          .join("");

        const idsArg = chk.ticketIds.join(",");
        return (
          '<div class="rounded-2xl bg-slate-950 border-2 ' +
          (mins >= 12
            ? "border-rose-500/70"
            : platformBadge
            ? "border-orange-500/60"
            : "border-slate-800") +
          ' p-4 space-y-2.5">' +
          '<div class="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">' +
          "<div>" +
          '<div class="flex flex-wrap items-center gap-1.5">' +
          chkBadgeHtml +
          platformBadge +
          modeTag +
          '<span class="text-sm font-black text-white">' +
          escHtml(chk.tab_name) +
          "</span>" +
          "</div>" +
          '<div class="text-[11px] mt-1 ' +
          timerColor +
          '">' +
          escHtml(chk.server_label) +
          " • ⏱️ " +
          mins +
          "m elapsed</div>" +
          "</div>" +
          '<button onclick="bumpWholeCheckCard(\'' +
          idsArg +
          '\')" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase shadow">✓ Bump Check</button>' +
          "</div>" +
          '<div class="divide-y divide-slate-900">' +
          itemsMarkup +
          "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  const kList = document.getElementById("kds-kitchen-list");
  const bList = document.getElementById("kds-bar-list");
  if (kList) {
    kList.innerHTML = kitchenChecks.length
      ? renderWholeCheckCards(kitchenChecks, "text-amber-400")
      : '<p class="text-xs text-slate-500">No active Kitchen checks.</p>';
  }
  if (bList) {
    bList.innerHTML = barChecks.length
      ? renderWholeCheckCards(barChecks, "text-emerald-400")
      : '<p class="text-xs text-slate-500">No active Service Bar checks.</p>';
  }
}

async function bumpWholeCheckCard(csvIds) {
  const ids = String(csvIds || "")
    .split(",")
    .filter(Boolean);
  if (!ids.length) return;
  const { error } = await db
    .from("prep_tickets")
    .update({ status: "BUMPED", bumped_at: new Date().toISOString() })
    .in("id", ids);
  if (error) showCarbonToast("Bump error: " + error.message, "error");
  await loadPrepTickets();
}
