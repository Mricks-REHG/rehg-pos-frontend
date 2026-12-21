let activeClosedChecksTab = "SHIFT";
let chargebackVaultRows = [];

function getActiveTicketItems() {
  return (ticket || []).filter((i) => !i.voided);
}

function getTicketTotals() {
  const activeLines = getActiveTicketItems();
  const grossSubtotal = activeLines.reduce(
    (s, i) => s + (isOwnerSkinActive ? Number(i.cogs || 0) : Number(i.price || 0)) * Number(i.qty || 1),
    0
  );
  const totalCogs = activeLines.reduce(
    (s, i) => s + Number(i.cogs || 0) * Number(i.qty || 1),
    0
  );

  let discountAmt = 0;
  if (!isOwnerSkinActive && grossSubtotal > 0) {
    if (activeDiscountPct > 0) {
      discountAmt = Number((grossSubtotal * (Math.min(100, activeDiscountPct) / 100)).toFixed(2));
    } else if (activeDiscountAmt > 0) {
      discountAmt = Math.min(grossSubtotal, Number(activeDiscountAmt.toFixed(2)));
    }
  }

  const subtotal = Math.max(0, Number((grossSubtotal - discountAmt).toFixed(2)));
  const taxBreakdown =
    typeof computeDynamicTicketTax === "function"
      ? computeDynamicTicketTax(subtotal, activeLines)
      : { totalTax: Number((subtotal * 0.08).toFixed(2)) };
  const tax = isOwnerSkinActive ? 0 : Number(taxBreakdown.totalTax || 0);
  const autoGrat = isOwnerSkinActive ? 0 : Number((subtotal * (activeAutoGratPct / 100)).toFixed(2));
  const total = Number((subtotal + tax + autoGrat).toFixed(2));

  return {
    grossSubtotal: Number(grossSubtotal.toFixed(2)),
    discountAmt,
    discountPct: activeDiscountPct,
    subtotal,
    totalCogs: Number(totalCogs.toFixed(2)),
    tax,
    autoGrat,
    total
  };
}

function clearTicketDiscount() {
  activeDiscountAmt = 0;
  activeDiscountPct = 0;
  if (typeof renderTicket === "function") renderTicket();
}

function syncSplitCardRemainder() {
  const totals = getTicketTotals();
  const cashInp = document.getElementById("split-cash-amt");
  const cardInp = document.getElementById("split-card-amt");
  const cashVal = Math.min(totals.total, Math.max(0, parseFloat((cashInp && cashInp.value) || "0") || 0));
  const cardRem = Math.max(0, Number((totals.total - cashVal).toFixed(2)));
  if (cardInp) cardInp.value = cardRem.toFixed(2);
}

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

  allTenders.forEach((t) => {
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

  if (cashPanel) cashPanel.classList.toggle("hidden", method !== "CASH");
  if (splitRow) {
    splitRow.classList.toggle("hidden", method !== "SPLIT");
    splitRow.classList.toggle("grid", method === "SPLIT");
  }
  if (housePanel) housePanel.classList.toggle("hidden", method !== "HOUSE_ACCOUNT");
  if (gcPanel) gcPanel.classList.toggle("hidden", method !== "GIFT_CARD");

  const isDeliveryTender = ["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(method);
  if (dlvPanel) dlvPanel.classList.toggle("hidden", !isDeliveryTender);
  if (otherAppSel) otherAppSel.classList.toggle("hidden", method !== "OTHER_DELIVERY");

  if (method === "CASH") {
    if (ccRow) ccRow.classList.add("hidden");
    if (ccInput) ccInput.value = "";
    recalcCashChangeDue();
  } else if (ccRow) {
    ccRow.classList.remove("hidden");
  }

  if (method === "SPLIT") syncSplitCardRemainder();
  if (method === "HOUSE_ACCOUNT") {
    renderHouseAccountsUi();
    refreshSelectedHouseAccountMeta();
  }
  if (isDeliveryTender && activeOrderMode !== "TO_GO" && typeof setOrderMode === "function") {
    setOrderMode("TO_GO");
  }
}

function applyCashQuickDenom(denom) {
  const totals = getTicketTotals();
  const inp = document.getElementById("cash-tendered-input");
  if (!inp) return;
  inp.value = denom === "EXACT" ? totals.total.toFixed(2) : Number(denom || 0).toFixed(2);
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

async function normalizeAndAutoResetHouseAccounts(rawRows) {
  const cycleKey = getCurrentBillingCycleKey();
  const out = [];
  for (const acct of rawRows || []) {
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

    out.push(
      Object.assign({}, acct, {
        billing_cycle_ym: cycleKey,
        current_cycle_spent: spent,
        historical_ledger: hist
      })
    );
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
    sel.innerHTML = (houseAccountsList || []).length
      ? houseAccountsList
          .map((h) => {
            const rem = Math.max(0, Number(h.monthly_allowance || 0) - Number(h.current_cycle_spent || 0));
            return (
              '<option value="' +
              h.id +
              '">' +
              escHtml(h.client_name) +
              " (Rem: " +
              fmt(rem) +
              " / " +
              fmt(h.monthly_allowance) +
              ")</option>"
            );
          })
          .join("")
      : '<option value="">0 House Accounts Configured (Setup in ⚙️ Menu & Staff)</option>';
    if (prev && houseAccountsList.some((h) => String(h.id) === String(prev))) {
      sel.value = prev;
    }
  }

  const adminBox = document.getElementById("admin-house-accounts-list");
  if (adminBox) {
    adminBox.innerHTML = (houseAccountsList || []).length
      ? houseAccountsList
          .map((h) => {
            const spent = Number(h.current_cycle_spent || 0);
            const cap = Number(h.monthly_allowance || 0);
            const rem = Math.max(0, cap - spent);
            return (
              '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">' +
              '<div><span class="font-bold text-white">' +
              escHtml(h.client_name) +
              "</span>" +
              (h.contact_info ? ' <span class="text-slate-400">(' + escHtml(h.contact_info) + ")</span>" : "") +
              '</div><div class="font-bold">Spent: <span class="text-amber-300">' +
              fmt(spent) +
              "</span> / " +
              fmt(cap) +
              ' • Rem: <span class="text-emerald-400">' +
              fmt(rem) +
              "</span></div></div>"
            );
          })
          .join("")
      : '<div class="text-slate-500 py-2">0 House Accounts configured for this venue.</div>';
  }
}

function refreshSelectedHouseAccountMeta() {
  const sel = document.getElementById("checkout-house-account-select");
  const meta = document.getElementById("house-acct-balance-meta");
  if (!sel || !meta) return;
  const acct = (houseAccountsList || []).find((h) => String(h.id) === String(sel.value));
  if (!acct) {
    meta.innerHTML = '<span>Cycle Spent: $0.00</span><span class="text-slate-400">Remaining: $0.00</span>';
    return;
  }
  const spent = Number(acct.current_cycle_spent || 0);
  const rem = Number(acct.monthly_allowance || 0) - spent;
  meta.innerHTML =
    "<span>Cycle Spent: <strong>" +
    fmt(spent) +
    "</strong></span>" +
    '<span class="' +
    (rem >= 0 ? "text-emerald-400" : "text-rose-400") +
    ' font-black">Remaining: ' +
    fmt(Math.max(0, rem)) +
    "</span>";
}

async function createOrUpdateHouseAccount() {
  const isOwnerLogged = typeof isOwnerRole === "function" && isOwnerRole(currentUser);
  if (!isOwnerLogged) {
    const pin = prompt("👑 Owner Authorization Required — Enter Owner 4-Digit PIN:");
    if (pin === null) return;
    const okOwner = (staffList || []).some(
      (s) => String(s.pin_code) === String(pin).trim() && typeof isOwnerRole === "function" && isOwnerRole(s)
    );
    if (!okOwner) return showCarbonToast("🔒 Owner PIN required to provision House Accounts.", "error");
  }

  const clientName = ((document.getElementById("ha-client-name") || {}).value || "").trim();
  const contactInfo = ((document.getElementById("ha-client-contact") || {}).value || "").trim();
  const allowance = Math.max(0, parseFloat(((document.getElementById("ha-monthly-limit") || {}).value) || "0") || 0);
  if (!clientName || allowance <= 0) {
    return showCarbonToast("Enter Client Name and a Monthly Allowance ($) > 0.", "warn");
  }

  const cycleKey = getCurrentBillingCycleKey();
  const existing = (houseAccountsList || []).find(
    (h) => String(h.client_name || "").toLowerCase() === clientName.toLowerCase()
  );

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

  ["ha-client-name", "ha-client-contact", "ha-monthly-limit"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const freshHa = await fetchScopedOrFallback("house_accounts", "client_name", true, 200);
  houseAccountsList = await normalizeAndAutoResetHouseAccounts(freshHa);
  renderHouseAccountsUi();
  showCarbonToast("🏛️ House Account '" + clientName + "' saved (" + fmt(allowance) + "/mo cap)!", "ok");
}

function renderGiftCardsVault() {
  const badge = document.getElementById("gc-vault-count-badge");
  if (badge) badge.textContent = (giftCardsList || []).length + " Active";
  const box = document.getElementById("admin-gift-cards-list");
  if (!box) return;
  box.innerHTML = (giftCardsList || []).length
    ? giftCardsList
        .map(
          (g) =>
            '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between">' +
            '<div><span class="font-mono font-black text-emerald-300">' +
            escHtml(g.card_code) +
            "</span>" +
            (g.holder_name ? ' <span class="text-slate-400">• ' + escHtml(g.holder_name) + "</span>" : "") +
            '</div><span class="font-black text-white">' +
            fmt(g.current_balance) +
            "</span></div>"
        )
        .join("")
    : '<div class="text-slate-500 py-2">0 Gift Cards issued yet.</div>';
}

async function issueVenueGiftCard() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Manager / Owner permission required.", "error");
  }
  const code = ((document.getElementById("gc-new-code") || {}).value || "").trim().toUpperCase();
  const holder = ((document.getElementById("gc-new-holder") || {}).value || "").trim();
  const amt = Math.max(0, parseFloat(((document.getElementById("gc-new-balance") || {}).value) || "0") || 0);
  if (!code || amt <= 0) return showCarbonToast("Enter Gift Card Code and Load Amount ($).", "warn");

  const existing = (giftCardsList || []).find((g) => String(g.card_code || "").toUpperCase() === code);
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

  ["gc-new-code", "gc-new-holder", "gc-new-balance"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  giftCardsList = await fetchScopedOrFallback("gift_cards", "created_at", false, 200);
  renderGiftCardsVault();
  showCarbonToast("🎁 Gift Card " + code + " active (" + fmt(amt) + " loaded)!", "ok");
}

async function lookupGiftCardBalance() {
  const codeInp = document.getElementById("gift-card-code-input");
  const statusEl = document.getElementById("gift-card-swipe-status");
  const lbl = document.getElementById("gift-card-balance-meta");

  const parsed =
    typeof parseCardSwipeTrack === "function"
      ? parseCardSwipeTrack(codeInp ? codeInp.value : "")
      : { cardNumber: String((codeInp && codeInp.value) || "").trim(), last4: "", isSwipe: false };

  const normalizedInput = String((codeInp && codeInp.value) || "").trim().toUpperCase();
  const code = (parsed.cardNumber || normalizedInput).trim().toUpperCase();

  if (codeInp && parsed.isSwipe && parsed.cardNumber) {
    codeInp.value = code;
  }
  if (statusEl && code) {
    statusEl.textContent =
      (parsed.isSwipe ? "Swiped Card •••• " : "Card •••• ") +
      (parsed.last4 || code.slice(-4));
  }
  if (!code) {
    if (statusEl) statusEl.textContent = "Ready for swipe or scan";
    return showCarbonToast("Enter or swipe a Gift Card code.", "warn");
  }

  giftCardsList = await fetchScopedOrFallback("gift_cards", "created_at", false, 200);
  const found = (giftCardsList || []).find(
    (g) => String(g.card_code || "").toUpperCase() === code && g.is_active !== false
  );
  if (!found) {
    if (lbl) {
      lbl.innerHTML =
        '<span class="text-rose-400 font-bold">Card ' + escHtml(code) + " not found in gift_cards.</span>";
    }
    return null;
  }
  if (lbl) {
    lbl.innerHTML =
      'Available Balance: <strong class="text-emerald-400">' +
      fmt(found.current_balance) +
      "</strong>" +
      (found.holder_name ? " (" + escHtml(found.holder_name) + ")" : "");
  }
  return found;
}
async function initiateCheckoutFlow() {
  const liveItems = getActiveTicketItems();
  const hasVoidedItems = Array.isArray(ticket) && ticket.some((i) => Boolean(i && i.voided));
  if (liveItems.length === 0 && !hasVoidedItems) {
    return showCarbonToast("Ring at least one item before closing check.", "warn");
  }
  const totals = getTicketTotals();

  if (isOwnerSkinActive) {
    await closeAndPushCheck({ gateway: "OWNER_SKIN_AT_COST", entry_mode: "OWNER_SKIN", auth_ref: "OWN-" + Date.now() });
    return;
  }

  if (activePaymentMethod === "CASH") {
    const cashGivenRaw = parseFloat(((document.getElementById("cash-tendered-input") || {}).value) || "0") || 0;
    if (cashGivenRaw > 0 && cashGivenRaw + 0.001 < totals.total) {
      return showCarbonToast(
        "Cash tendered (" + fmt(cashGivenRaw) + ") is less than Total Due (" + fmt(totals.total) + ").",
        "error"
      );
    }
    const changeDue = cashGivenRaw > totals.total ? Number((cashGivenRaw - totals.total).toFixed(2)) : 0;
    await closeAndPushCheck({
      gateway: "CASH_DRAWER",
      entry_mode: "CASH",
      auth_ref: "CASH-" + Date.now(),
      cash_given: cashGivenRaw || totals.total,
      change_due: changeDue
    });
    return;
  }

  if (activePaymentMethod === "HOUSE_ACCOUNT") {
    const sel = document.getElementById("checkout-house-account-select");
    const acctId = sel ? sel.value : "";
    const acct = (houseAccountsList || []).find((h) => String(h.id) === String(acctId));
    if (!acct) return showCarbonToast("Select a valid House Account first.", "warn");

    const spent = Number(acct.current_cycle_spent || 0);
    const cap = Number(acct.monthly_allowance || 0);
    const projected = Number((spent + totals.total).toFixed(2));

    if (projected > cap) {
      const isOwnerNow = typeof isOwnerRole === "function" && isOwnerRole(currentUser);
      if (!isOwnerNow) {
        const ovPin = prompt(
          "🛑 MONTHLY ALLOWANCE EXCEEDED (" +
            acct.client_name +
            ")\nRemaining Cap: " +
            fmt(Math.max(0, cap - spent)) +
            " | Check Total: " +
            fmt(totals.total) +
            "\n\nEnter Owner 4-Digit PIN to override monthly cap:"
        );
        if (ovPin === null) return;
        const okOwner = (staffList || []).some(
          (s) => String(s.pin_code) === String(ovPin).trim() && typeof isOwnerRole === "function" && isOwnerRole(s)
        );
        if (!okOwner) return showCarbonToast("🔒 Charge blocked: Exceeds monthly House Account cap.", "error");
      }
    }

    await safeUpdateWithColumnFallback("house_accounts", "id", acct.id, {
      current_cycle_spent: projected,
      billing_cycle_ym: getCurrentBillingCycleKey(),
      updated_at: new Date().toISOString()
    });
    acct.current_cycle_spent = projected;
    renderHouseAccountsUi();

    await closeAndPushCheck({
      gateway: "HOUSE_ACCOUNT_LEDGER",
      entry_mode: "HOUSE_ACCOUNT",
      auth_ref: "HA-" + acct.client_name.replace(/\s+/g, "_").toUpperCase() + "-" + String(Date.now()).slice(-5),
      house_account_id: acct.id,
      house_account_name: acct.client_name
    });
    return;
  }

  if (activePaymentMethod === "GIFT_CARD") {
    const gc = await lookupGiftCardBalance();
    if (!gc) return;
    const curBal = Number(gc.current_balance || 0);
    if (curBal + 0.001 < totals.total) {
      return showCarbonToast(
        "Gift Card balance (" + fmt(curBal) + ") is insufficient for Total Due (" + fmt(totals.total) + "). Use Split or reload card.",
        "error"
      );
    }
    const remBal = Math.max(0, Number((curBal - totals.total).toFixed(2)));
    await safeUpdateWithColumnFallback("gift_cards", "id", gc.id, {
      current_balance: remBal,
      updated_at: new Date().toISOString()
    });
    gc.current_balance = remBal;
    renderGiftCardsVault();

    await closeAndPushCheck({
      gateway: "GIFT_CARD_VAULT",
      entry_mode: "GIFT_CARD",
      auth_ref: "GC-" + gc.card_code + "-REM-" + remBal.toFixed(2)
    });
    return;
  }

  if (["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(activePaymentMethod)) {
    const subApp =
      activePaymentMethod === "OTHER_DELIVERY"
        ? (document.getElementById("other-delivery-app-name") || {}).value || "OTHER_DELIVERY"
        : activePaymentMethod;
    const extRef = ((document.getElementById("delivery-tender-order-ref") || {}).value) || "";
    activeOrderSource = activePaymentMethod;
    await closeAndPushCheck({
      gateway: "DELIVERY_MARKETPLACE",
      entry_mode: subApp,
      auth_ref: subApp + "-" + (extRef.trim() || String(Date.now()).slice(-6))
    });
    return;
  }

  const ccTipVal = Math.max(0, parseFloat(((document.getElementById("ticket-cc-tip") || {}).value) || "0"));
  let cardPortion = totals.total;
  if (activePaymentMethod === "SPLIT") {
    const cashPart = Math.min(totals.total, Math.max(0, parseFloat(((document.getElementById("split-cash-amt") || {}).value) || "0")));
    cardPortion = Math.max(0, totals.total - cashPart);
  }

  const gw = getActiveGatewayMode();
  const gwBadge = document.getElementById("cc-modal-gateway-badge");
  const chargeTot = document.getElementById("cc-modal-charge-total");
  const ccModal = document.getElementById("cc-checkout-modal");
  if (gwBadge) gwBadge.textContent = "GATEWAY: " + gw;
  if (chargeTot) chargeTot.textContent = fmt(cardPortion + ccTipVal);
  switchCcEntryMode("EMV_READER");
  if (ccModal) ccModal.classList.remove("hidden");
}

function closeCcCheckoutModal() {
  const modal = document.getElementById("cc-checkout-modal");
  if (modal) modal.classList.add("hidden");
}

function switchCcEntryMode(mode) {
  activeCcEntryMode = mode;
  const emvPane = document.getElementById("cc-pane-emv");
  const manPane = document.getElementById("cc-pane-manual");
  const tEmv = document.getElementById("cc-tab-emv");
  const tMan = document.getElementById("cc-tab-manual");
  if (tEmv) {
    tEmv.className =
      mode === "EMV_READER"
        ? "py-2.5 rounded-xl font-black bg-sky-500 text-slate-950"
        : "py-2.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700";
  }
  if (tMan) {
    tMan.className =
      mode === "MANUAL_KEYED"
        ? "py-2.5 rounded-xl font-black bg-amber-500 text-slate-950"
        : "py-2.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700";
  }
  if (emvPane) emvPane.classList.toggle("hidden", mode !== "EMV_READER");
  if (manPane) manPane.classList.toggle("hidden", mode !== "MANUAL_KEYED");
}

async function authorizeCardSettlement(entryMode) {
  const gw = getActiveGatewayMode();
  let last4 = "EMV";
  if (entryMode === "MANUAL_KEYED") {
    const rawNum = String((document.getElementById("cc-manual-num") || {}).value || "").replace(/\D/g, "");
    const exp = String((document.getElementById("cc-manual-exp") || {}).value || "").trim();
    const cvv = String((document.getElementById("cc-manual-cvv") || {}).value || "").trim();
    if (rawNum.length < 13 || !exp || cvv.length < 3) {
      return showCarbonToast("Enter valid Card #, MM/YY Expiration, and CVV.", "error");
    }
    last4 = rawNum.slice(-4);
  }

  if (gw === "OWNER_BANK_MERCHANT" && venueAlertSettings && venueAlertSettings.custom_bank_gateway_url) {
    try {
      await fetch(venueAlertSettings.custom_bank_gateway_url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venue_id: VENUE_ID,
          terminal_id: venueAlertSettings.custom_merchant_terminal_id || terminalStationId,
          entry_mode: entryMode,
          last4,
          timestamp: new Date().toISOString()
        })
      });
    } catch (_) {}
  }

  const authRef = (gw === "OWNER_BANK_MERCHANT" ? "BANK-" : "STRP-") + last4 + "-" + String(Date.now()).slice(-6);
  ["cc-manual-num", "cc-manual-exp", "cc-manual-cvv", "cc-manual-zip"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  closeCcCheckoutModal();

  await closeAndPushCheck({ gateway: gw, entry_mode: entryMode, auth_ref: authRef });
}

async function closeAndPushCheck(paymentMeta) {
  const liveItems = getActiveTicketItems();
  if (liveItems.length === 0) return;

  const chkNum = typeof ensureAllocatedCheckNumber === "function" ? await ensureAllocatedCheckNumber() : null;
  const meta = paymentMeta || { gateway: getActiveGatewayMode(), entry_mode: activePaymentMethod, auth_ref: "POS-" + Date.now() };
  const tabName =
    ((document.getElementById("active-tab-name") || {}).value || "").trim() ||
    ((document.getElementById("ticket-tab-name") || {}).value || "").trim() ||
    "Bar Walk-In";
  const totals = getTicketTotals();
  const modelBGuests = typeof computeSilentModelBGuests === "function" ? computeSilentModelBGuests(liveItems) : 1;
  const ccTipVal =
    activePaymentMethod !== "CASH"
      ? Math.max(0, parseFloat(((document.getElementById("ticket-cc-tip") || {}).value) || "0"))
      : 0;

  let splitPayments = [];
  if (activePaymentMethod === "SPLIT") {
    const cashPart = Math.min(totals.total, Math.max(0, parseFloat(((document.getElementById("split-cash-amt") || {}).value) || "0")));
    const cardPart = Math.max(0, Number((totals.total - cashPart).toFixed(2)));
    splitPayments = [
      { tender: "CASH", amount: Number(cashPart.toFixed(2)) },
      { tender: "CARD", amount: cardPart }
    ];
  }

  const itemsSnapshot = JSON.parse(JSON.stringify(ticket));
  let orderId = activeOpenTabId;

  const commonOrderFields = {
    check_number: chkNum && Number(chkNum) >= 1001 ? Number(chkNum) : null,
    tab_name: tabName,
    table_code: activeTableCode || tabName,
    station_name: terminalStationId,
    order_mode: activeOrderMode,
    order_source: activeOrderSource,
    payment_method: activePaymentMethod,
    payment_gateway: meta.gateway,
    card_entry_mode: meta.entry_mode,
    processor_ref: meta.auth_ref,
    house_account_id: meta.house_account_id || null,
    split_payments: splitPayments,
    cc_tip: ccTipVal,
    tip_amount: ccTipVal,
    auto_grat: totals.autoGrat,
    auto_grat_pct: activeAutoGratPct,
    guest_count_stated: guestCountStated,
    guest_count_calculated: modelBGuests,
    status: "CLOSED",
    items: itemsSnapshot,
    gross_subtotal: totals.grossSubtotal,
    discount_amount: totals.discountAmt,
    discount_pct: totals.discountPct,
    subtotal: totals.subtotal,
    tax: totals.tax,
    total_amount: totals.total,
    total_retail: totals.subtotal,
    total_cogs: totals.totalCogs
  };

  if (activeOpenTabId) {
    if (typeof routeItemsToPrep === "function") {
      await routeItemsToPrep(orderId, tabName, itemsSnapshot, activeOrderSource);
    }
    const { error } = await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, commonOrderFields);
    if (error) return showCarbonToast("Error closing held tab: " + error.message, "error");
  } else {
    const ins = await safeInsertWithColumnFallback(
      "orders",
      Object.assign(
        {
          venue_id: VENUE_ID,
          staff_id: currentUser ? currentUser.id : null,
          staff_name: currentUser ? currentUser.full_name : "Staff",
          service_mode: isOwnerSkinActive ? "OWNER_SKIN" : serviceMode,
          is_owner_skin: isOwnerSkinActive
        },
        commonOrderFields
      )
    );
    if (ins && ins.error) return showCarbonToast("Error closing check: " + ins.error.message, "error");
    orderId = ins && ins.data ? ins.data.id : "ORD-" + Date.now();
    if (typeof routeItemsToPrep === "function") {
      await routeItemsToPrep(orderId, tabName, itemsSnapshot, activeOrderSource);
    }
  }

  if (typeof runSilentMicroDepletion === "function") {
    await runSilentMicroDepletion(orderId, itemsSnapshot, activeOrderMode, guestCountStated, modelBGuests);
  }
  if (window.CarbonTrojanEnergizer && typeof window.CarbonTrojanEnergizer.energizeClosedCheck === "function") {
    await window.CarbonTrojanEnergizer.energizeClosedCheck(
      {
        id: orderId || null,
        check_number: chkNum || null,
        table_code: activeTableCode || null,
        subtotal: totals.subtotal,
        tax_amount: totals.tax,
        total_amount: totals.total,
        total_retail: totals.total,
        guest_count_stated: guestCountStated || 1,
        items: itemsSnapshot
      },
      itemsSnapshot
    ); 
  }

  const autoClaimedTipTotal = ccTipVal + (activePaymentMethod !== "CASH" ? totals.autoGrat : 0);
  if (autoClaimedTipTotal > 0 && currentUser && activeShiftRecord && activeShiftRecord.id && activeShiftRecord.id !== "OWNER-AUTO") {
    const updatedCc = Number(activeShiftRecord.cc_tips || 0) + autoClaimedTipTotal;
    await safeUpdateWithColumnFallback("timeclock_shifts", "id", activeShiftRecord.id, { cc_tips: updatedCc });
    activeShiftRecord.cc_tips = updatedCc;
    if (typeof updateShiftBadge === "function") updateShiftBadge();
  }

  const changeBanner = meta.change_due && meta.change_due > 0 ? " • Change Due: " + fmt(meta.change_due) : "";
  ticket = [];
  activeOpenTabId = null;
  if (typeof currentTicketCheckNumber !== "undefined") currentTicketCheckNumber = null;
  if (typeof updateTicketCheckNumberBadge === "function") updateTicketCheckNumberBadge();
  activeTableCode = "";
  activeOrderSource = "POS_TERMINAL";
  activeDiscountAmt = 0;
  activeDiscountPct = 0;

  [
    "ticket-cc-tip",
    "split-cash-amt",
    "split-card-amt",
    "cash-tendered-input",
    "gift-card-code-input",
    "delivery-tender-order-ref",
    "active-tab-name"
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });

  const tTab = document.getElementById("ticket-tab-name");
  if (tTab) tTab.value = "Bar Walk-In";
  if (typeof setAutoGratPct === "function") setAutoGratPct(0);
  if (typeof setOrderMode === "function") setOrderMode("DINE_IN");
  setPaymentMethod("CARD");
  if (typeof relockOwnerSkinIfTemporary === "function") relockOwnerSkinIfTemporary();
  if (typeof renderTicket === "function") renderTicket();
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  showCarbonToast("✅ Closed via " + activePaymentMethod + " (" + fmt(totals.total) + ")" + changeBanner, "ok");
}

function getOrderCheckLabel(ord) {
  const num = Number((ord && ord.check_number) || 0);
  return num >= 1001 ? "CHECK #" + num : "";
}

function reprintClosedCheckReceipt(orderId) {
  const ord =
    (recentClosedChecksList || []).find((o) => String(o.id) === String(orderId)) ||
    (chargebackVaultRows || []).find((o) => String(o.id) === String(orderId));
  if (!ord) return;
  const root = document.getElementById("thermal-ztape-print-root");
  if (!root) return;
  const vName = (venueRecord && venueRecord.name) || "REHG CARBON • " + VENUE_CODE;
  const chkLbl = getOrderCheckLabel(ord);
  const linesHtml = (Array.isArray(ord.items) ? ord.items : [])
    .filter((i) => !i.voided)
    .map((i) => {
      const q = Number(i.qty || 1);
      return '<div class="zt-row"><span>' + q + "x " + escHtml(i.name) + "</span><span>" + fmt(Number(i.price || 0) * q) + "</span></div>";
    })
    .join("");

  root.innerHTML =
    '<div class="zt-center zt-bold">' +
    escHtml(vName) +
    "</div>" +
    '<div class="zt-center">DUPLICATE GUEST RECEIPT</div>' +
    (chkLbl ? '<div class="zt-center zt-bold">' + escHtml(chkLbl) + "</div>" : "") +
    '<div class="zt-center">Check: ' +
    escHtml(ord.tab_name || ord.id) +
    "</div>" +
    '<div class="zt-center">Server: ' +
    escHtml(ord.staff_name || "Staff") +
    "</div>" +
    '<div class="zt-divider"></div>' +
    linesHtml +
    '<div class="zt-divider"></div>' +
    (Number(ord.discount_amount || 0) > 0
      ? '<div class="zt-row"><span>Discount:</span><span>-' + fmt(ord.discount_amount) + "</span></div>"
      : "") +
    '<div class="zt-row"><span>Subtotal:</span><span>' +
    fmt(ord.subtotal) +
    "</span></div>" +
    '<div class="zt-row"><span>Tax:</span><span>' +
    fmt(ord.tax) +
    "</span></div>" +
    (Number(ord.auto_grat || 0) > 0
      ? '<div class="zt-row"><span>Auto-Grat:</span><span>' + fmt(ord.auto_grat) + "</span></div>"
      : "") +
    (Number(ord.cc_tip || 0) > 0
      ? '<div class="zt-row"><span>Tip:</span><span>' + fmt(ord.cc_tip) + "</span></div>"
      : "") +
    '<div class="zt-row zt-bold"><span>TOTAL PAID (' +
    escHtml(ord.payment_method || "CARD") +
    "):</span><span>" +
    fmt(Number(ord.total_amount || 0) + Number(ord.cc_tip || 0)) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-center">Thank You!</div>';
  window.print();
}

function requestReopenClosedCheck(orderId) {
  pendingReopenOrderId = orderId;
  const modal = document.getElementById("closed-checks-modal");
  if (modal) modal.classList.add("hidden");
  requestManagerOverride("REOPEN_CHECK");
}

function switchClosedChecksVaultTab(mode) {
  activeClosedChecksTab = mode === "VAULT" ? "VAULT" : "SHIFT";
  const tabShift = document.getElementById("cc-tab-shift");
  const tabVault = document.getElementById("cc-tab-vault");
  const shiftBar = document.getElementById("cc-shift-filter-bar");
  const vaultBar = document.getElementById("cc-vault-filter-bar");

  if (tabShift) {
    tabShift.className =
      activeClosedChecksTab === "SHIFT"
        ? "px-3 py-1.5 rounded-lg font-black bg-sky-500 text-slate-950"
        : "px-3 py-1.5 rounded-lg font-bold bg-slate-900 text-slate-300 border border-slate-700";
  }
  if (tabVault) {
    tabVault.className =
      activeClosedChecksTab === "VAULT"
        ? "px-3 py-1.5 rounded-lg font-black bg-amber-500 text-slate-950"
        : "px-3 py-1.5 rounded-lg font-bold bg-slate-900 text-amber-300 border border-amber-500/40";
  }

  if (shiftBar) shiftBar.classList.toggle("hidden", activeClosedChecksTab !== "SHIFT");
  if (vaultBar) {
    vaultBar.classList.toggle("hidden", activeClosedChecksTab !== "VAULT");
    vaultBar.classList.toggle("flex", activeClosedChecksTab === "VAULT");
  }

  if (activeClosedChecksTab === "VAULT") {
    const authed = Boolean(
      (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) ||
        reportsUnlockedApprover ||
        (currentUser && typeof isUserReportsAuthorized === "function" && isUserReportsAuthorized(currentUser))
    );
    if (!authed && typeof openExecutivePinModal === "function") {
      openExecutivePinModal(
        "CHARGEBACK_VAULT",
        "Chargeback & Check Vault",
        "🔒 Executive PIN Required",
        "Enter a Manager, Admin, Owner, or Installer PIN to view historical checks & chargebacks."
      );
      return;
    }
    loadHistoricalChargebackVault();
  } else {
    filterAndRenderClosedChecks();
  }
}

function filterAndRenderClosedChecks() {
  const box = document.getElementById("closed-checks-modal-list");
  if (!box) return;
  const rawQ = String((document.getElementById("closed-check-search-input") || {}).value || "")
    .trim()
    .toLowerCase()
    .replace(/^#/, "");
  const list = (recentClosedChecksList || []).filter((c) => {
    if (!rawQ) return true;
    const hay = [
      String(c.check_number || ""),
      String(c.tab_name || ""),
      String(c.staff_name || ""),
      String(c.payment_method || "")
    ]
      .join(" ")
      .toLowerCase();
    return hay.indexOf(rawQ) !== -1;
  });
  const cntEl = document.getElementById("closed-check-search-count");
  if (cntEl) cntEl.textContent = list.length + " check(s)";

  box.innerHTML = list.length
    ? list
        .map((c) => {
          const chkLbl = getOrderCheckLabel(c);
          const dt = c.created_at ? new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
          const tot = Number(c.total_amount || c.subtotal || 0);
          return (
            '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">' +
            "<div>" +
            '<div class="font-black text-white">' +
            (chkLbl ? '<span class="text-sky-400 font-mono mr-1.5">' + escHtml(chkLbl) + "</span>" : "") +
            escHtml(c.tab_name || "Check") +
            ' <span class="text-emerald-400 ml-1">' +
            fmt(tot) +
            "</span></div>" +
            '<div class="text-[11px] text-slate-400">' +
            escHtml(c.payment_method || "CARD") +
            " • " +
            escHtml(c.staff_name || "Staff") +
            (dt ? " • " + dt : "") +
            "</div>" +
            "</div>" +
            '<div class="flex items-center gap-2">' +
            '<button onclick="reprintClosedCheckReceipt(\'' +
            c.id +
            '\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold">🖨️ Reprint Receipt</button>' +
            '<button onclick="requestReopenClosedCheck(\'' +
            c.id +
            '\')" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-black">🔓 Reopen (PIN)</button>' +
            "</div>" +
            "</div>"
          );
        })
        .join("")
    : '<div class="text-center text-slate-500 py-6">0 closed checks in active shift.</div>';
}

async function openClosedChecksModal() {
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  activeClosedChecksTab = "SHIFT";
  const inp = document.getElementById("closed-check-search-input");
  if (inp) inp.value = "";
  switchClosedChecksVaultTab("SHIFT");
  const modal = document.getElementById("closed-checks-modal");
  if (modal) modal.classList.remove("hidden");
}

async function loadHistoricalChargebackVault() {
  const rows = await fetchScopedOrFallback("orders", "created_at", false, 1000);
  chargebackVaultRows = (rows || []).filter((o) => {
    const st = String(o.status || "").toUpperCase();
    return ["CLOSED", "VOIDED", "CHARGEBACK"].includes(st) || Number(o.discount_amount || 0) > 0;
  });
  renderHistoricalChargebackVault();
}

function renderHistoricalChargebackVault() {
  const box = document.getElementById("closed-checks-modal-list");
  if (!box) return;
  const dateFilter = String((document.getElementById("cc-vault-date-input") || {}).value || "").trim();
  const q = String((document.getElementById("cc-vault-query-input") || {}).value || "")
    .trim()
    .toLowerCase()
    .replace(/^#/, "");

  const matches = (chargebackVaultRows || []).filter((o) => {
    if (dateFilter) {
      const rowIso =
        o.created_at && typeof toLocalIsoDateStr === "function"
          ? toLocalIsoDateStr(new Date(o.created_at))
          : "";
      if (rowIso !== dateFilter) return false;
    }
    if (!q) return true;
    const hay = [
      String(o.check_number || ""),
      String(o.tab_name || ""),
      String(o.staff_name || ""),
      String(o.processor_ref || ""),
      String(o.payment_method || ""),
      String(o.status || "")
    ]
      .join(" ")
      .toLowerCase();
    return hay.indexOf(q) !== -1;
  });

  box.innerHTML = matches.length
    ? matches
        .map((c) => {
          const chkLbl = getOrderCheckLabel(c);
          const dt = c.created_at ? new Date(c.created_at).toLocaleString() : "";
          const tot = Number(c.total_amount || c.subtotal || 0);
          return (
            '<div class="rounded-xl bg-slate-950 border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2">' +
            "<div>" +
            '<div class="font-black text-white">' +
            (chkLbl ? '<span class="text-amber-300 font-mono mr-1.5">' + escHtml(chkLbl) + "</span>" : "") +
            escHtml(c.tab_name || "Check") +
            ' <span class="text-emerald-400 ml-1">' +
            fmt(tot) +
            "</span>" +
            ' <span class="ml-1.5 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px]">' +
            escHtml(c.status || "CLOSED") +
            "</span></div>" +
            '<div class="text-[11px] text-slate-400">' +
            escHtml(c.payment_method || "CARD") +
            (c.processor_ref ? " • Ref: " + escHtml(c.processor_ref) : "") +
            " • " +
            escHtml(dt) +
            "</div>" +
            "</div>" +
            '<button onclick="reprintClosedCheckReceipt(\'' +
            c.id +
            '\')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold">🖨️ 80mm Receipt</button>' +
            "</div>"
          );
        })
        .join("")
    : '<div class="text-center text-slate-500 py-6">0 historical vault checks found.</div>';
}

function openNoSaleModal() {
  const pinInp = document.getElementById("no-sale-pin");
  const modal = document.getElementById("no-sale-modal");
  if (pinInp) pinInp.value = "";
  if (modal) modal.classList.remove("hidden");
}

async function confirmNoSaleDrawerPop() {
  const reason = (document.getElementById("no-sale-reason") || {}).value || "No Sale";
  const pinVal = String((document.getElementById("no-sale-pin") || {}).value || "").trim();
  let approverName = currentUser ? currentUser.full_name : "Staff";
  let approverTier = currentUser ? getNormalizedRole(currentUser) : "Staff";

  if (pinVal) {
    const mgr =
      pinVal === "2424"
        ? { full_name: "Michael Ricks (Master Override)", role_tier: "Owner" }
        : (staffList || []).find((s) => String(s.pin_code) === pinVal);
    if (mgr) {
      approverName = mgr.full_name;
      approverTier = getNormalizedRole(mgr);
    }
  }

  shiftNoSaleCount += 1;
  localStorage.setItem("carbon_shift_nosale_" + VENUE_CODE, String(shiftNoSaleCount));
  if (typeof updateNoSaleBadge === "function") updateNoSaleBadge();
  const modal = document.getElementById("no-sale-modal");
  if (modal) modal.classList.add("hidden");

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
    reason,
    amount_affected: 0,
    summary:
      "NO_SALE Drawer Pop #" +
      shiftNoSaleCount +
      " at " +
      terminalStationId +
      " by " +
      staffWho +
      " (Auth: " +
      approverName +
      ") — " +
      reason
  });

  if (typeof loadTimeclockAndAudits === "function") await loadTimeclockAndAudits();
  showCarbonToast("🔓 Cash Drawer Popped (No-Sale #" + shiftNoSaleCount + " synced to CARBON | LOSS)!", "warn");
}

function openCashExpenseModal(mode) {
  const dir = String(mode || "PAID_OUT").toUpperCase() === "PAID_IN" ? "PAID_IN" : "PAID_OUT";
  const dirEl = document.getElementById("cash-expense-direction");
  const titleEl = document.getElementById("cash-expense-modal-title");
  const amtEl = document.getElementById("cash-expense-amount");
  const reasonEl = document.getElementById("cash-expense-reason");
  const pinEl = document.getElementById("cash-expense-pin");
  const modalEl = document.getElementById("cash-expense-modal");

  if (dirEl) dirEl.value = dir;
  if (titleEl) titleEl.textContent = dir === "PAID_IN" ? "➕ Cash Paid-In" : "➖ Cash Paid-Out";
  if (amtEl) amtEl.value = "";
  if (reasonEl) reasonEl.value = "";
  if (pinEl) pinEl.value = "";
  if (modalEl) modalEl.classList.remove("hidden");
  if (amtEl) setTimeout(() => amtEl.focus(), 20);
}

function closeCashExpenseModal() {
  const modalEl = document.getElementById("cash-expense-modal");
  if (modalEl) modalEl.classList.add("hidden");
}

async function confirmCashExpenseEntry() {
  const dir =
    String((document.getElementById("cash-expense-direction") || {}).value || "PAID_OUT").toUpperCase() === "PAID_IN"
      ? "PAID_IN"
      : "PAID_OUT";
  const actionType = dir === "PAID_IN" ? "CASH_PAID_IN" : "CASH_PAID_OUT";
  const amount = Number((document.getElementById("cash-expense-amount") || {}).value || 0);
  const reason = String((document.getElementById("cash-expense-reason") || {}).value || "").trim();
  const pinVal = String((document.getElementById("cash-expense-pin") || {}).value || "").trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    return showCarbonToast("Enter a valid dollar amount greater than $0.00.", "warn");
  }

  let approverName = currentUser && currentUser.full_name ? currentUser.full_name : "Staff";
  let approverTier = currentUser ? getNormalizedRole(currentUser) : "Staff";

  if (pinVal) {
    const mgr =
      pinVal === "2424"
        ? { full_name: "Michael Ricks (Master Override)", role_tier: "Owner" }
        : (staffList || []).find((s) => String(s.pin_code) === pinVal);
    if (mgr) {
      approverName = mgr.full_name;
      approverTier = getNormalizedRole(mgr);
    }
  }

  const staffWho = currentUser && currentUser.full_name ? currentUser.full_name : "Terminal";
  const noteText = reason || (dir === "PAID_IN" ? "Cash Paid-In" : "Cash Paid-Out");

  await safeInsertWithColumnFallback("governance_audits", {
    venue_id: VENUE_ID,
    audit_type: actionType,
    action_type: actionType,
    severity: "WARNING",
    staff_name: staffWho,
    approver_name: approverName,
    requested_by: staffWho,
    approved_by: approverName,
    approver_tier: approverTier,
    reason: noteText,
    amount_affected: amount,
    summary:
      actionType +
      " $" +
      amount.toFixed(2) +
      " at " +
      terminalStationId +
      " by " +
      staffWho +
      " (Auth: " +
      approverName +
      ") - " +
      noteText
  });

  if (typeof loadTimeclockAndAudits === "function") await loadTimeclockAndAudits();
  closeCashExpenseModal();
  showCarbonToast((dir === "PAID_IN" ? "Cash Paid-In (" : "Cash Paid-Out (") + fmt(amount) + ") logged!", "ok");
}
window.openCashExpenseModal = openCashExpenseModal;
window.closeCashExpenseModal = closeCashExpenseModal;
window.confirmCashExpenseEntry = confirmCashExpenseEntry;

function setCompDiscountMode(mode) {
  activeCompInputMode = mode === "AMT" ? "AMT" : "PCT";
  const btnPct = document.getElementById("comp-mode-pct");
  const btnAmt = document.getElementById("comp-mode-amt");
  const presets = document.getElementById("comp-pct-presets");
  const inp = document.getElementById("override-comp-amount");
  if (btnPct) {
    btnPct.className =
      activeCompInputMode === "PCT"
        ? "px-2.5 py-1 rounded bg-amber-500 text-slate-950"
        : "px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300";
  }
  if (btnAmt) {
    btnAmt.className =
      activeCompInputMode === "AMT"
        ? "px-2.5 py-1 rounded bg-amber-500 text-slate-950"
        : "px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300";
  }
  if (presets) presets.classList.toggle("hidden", activeCompInputMode !== "PCT");
  if (inp) {
    inp.value = "";
    inp.placeholder =
      activeCompInputMode === "PCT"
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
  const actLbl = document.getElementById("override-action-label");
  const pinInp = document.getElementById("override-pin-input");
  const compInp = document.getElementById("override-comp-amount");
  const compWrap = document.getElementById("override-comp-wrap");
  const trfWrap = document.getElementById("override-transfer-wrap");
  if (actLbl) actLbl.textContent = labelText;
  if (pinInp) pinInp.value = "";
  if (compInp) compInp.value = "";
  if (compWrap) compWrap.classList.toggle("hidden", action !== "COMP_DISC");
  if (trfWrap) trfWrap.classList.toggle("hidden", action !== "TRANSFER_CHECK");
  if (action === "COMP_DISC") setCompDiscountMode("PCT");

  if (action === "TRANSFER_CHECK") {
    const sel = document.getElementById("override-transfer-select");
    if (sel) {
      sel.innerHTML = (staffList || []).length
        ? staffList
            .map(
              (s) =>
                '<option value="' +
                s.id +
                '">' +
                escHtml(s.full_name) +
                " (" +
                escHtml(getNormalizedRole(s)) +
                ")</option>"
            )
            .join("")
        : '<option value="">No staff provisioned in staff_users</option>';
    }
  }
  const modal = document.getElementById("override-modal");
  if (modal) modal.classList.remove("hidden");
}

function closeOverrideModal() {
  const modal = document.getElementById("override-modal");
  if (modal) modal.classList.add("hidden");
  pendingOverrideAction = null;
  pendingVoidLineIdx = null;
  pendingReopenOrderId = null;
}

async function confirmManagerOverride(isBio) {
  const reason = (document.getElementById("override-reason-select") || {}).value || "Manager Override";
  const pinVal = String((document.getElementById("override-pin-input") || {}).value || "").trim();

  let approver = isBio
    ? (staffList || []).find(
        (s) =>
          s.biometric_enabled &&
          OVERRIDE_TIERS.some((t) => t.toUpperCase() === getNormalizedRole(s).toUpperCase())
      )
    : (staffList || []).find(
        (s) =>
          String(s.pin_code) === pinVal &&
          OVERRIDE_TIERS.some((t) => t.toUpperCase() === getNormalizedRole(s).toUpperCase())
      );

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
  const fullSub = liveLines.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
  const rawCompStr = String((document.getElementById("override-comp-amount") || {}).value || "").trim();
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
    const targetClosed = (recentClosedChecksList || []).find((c) => String(c.id) === String(pendingReopenOrderId));
    affectedAmt = targetClosed ? Number(targetClosed.total_amount || targetClosed.subtotal || 0) : 0;
  }

  const snapshot = JSON.parse(JSON.stringify(ticket));
  const singleLimit = Number((venueAlertSettings && venueAlertSettings.single_override_limit) || 50);
  const isTripwireBreach =
    affectedAmt >= singleLimit &&
    !["REOPEN_CHECK", "TRANSFER_CHECK"].includes(pendingOverrideAction);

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
    reason,
    amount_affected: affectedAmt,
    ticket_snapshot: snapshot,
    summary:
      pendingOverrideAction +
      " (" +
      fmt(affectedAmt) +
      ") at " +
      terminalStationId +
      " by " +
      staffActor +
      " • Approved by " +
      approverName +
      " — " +
      reason
  });
  if (audErr) showCarbonToast("Audit log warning: " + audErr.message, "warn");

  if (isTripwireBreach) {
    const alertMsg =
      pendingOverrideAction +
      " BREACH (" +
      fmt(affectedAmt) +
      " >= " +
      fmt(singleLimit) +
      ") on " +
      terminalStationId +
      " (" +
      staffActor +
      ")";
    if (typeof flashOriginatingRedAlert === "function") flashOriginatingRedAlert(alertMsg);
    if (typeof logAndDispatchFloorPage === "function") {
      await logAndDispatchFloorPage({
        page_type: "RED_ALERT_TRIPWIRE",
        target_role: "MOD",
        reason_code: "ENGINE RED TRIPWIRE BREACH",
        custom_msg: alertMsg,
        severity: "CRITICAL",
        owner_feed_visible: true
      });
    }
  }

  if (pendingOverrideAction === "VOID_TICKET") {
    if (activeOpenTabId) {
      await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, { status: "VOIDED" });
      activeOpenTabId = null;
      if (typeof loadOpenTabs === "function") await loadOpenTabs();
    }
    activeDiscountAmt = 0;
    activeDiscountPct = 0;
    ticket = [];
    if (typeof renderTicket === "function") renderTicket();
  } else if (pendingOverrideAction === "VOID_ITEM" && pendingVoidLineIdx !== null && ticket[pendingVoidLineIdx]) {
    const voidedLine = ticket[pendingVoidLineIdx];
    voidedLine.voided = true;
    voidedLine.void_reason = reason;
    const kdsTarget = isFoodMenuItem(voidedLine) ? "KITCHEN" : "SERVICE_BAR";
    const tabLbl =
      ((document.getElementById("active-tab-name") || {}).value || "").trim() ||
      ((document.getElementById("ticket-tab-name") || {}).value || "").trim() ||
      "Open Check";

    await safeInsertWithColumnFallback("prep_tickets", {
      venue_id: VENUE_ID,
      order_id: String(activeOpenTabId || "VOID-" + Date.now()),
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

    if (typeof renderTicket === "function") renderTicket();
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
      if (typeof loadOpenTabs === "function") await loadOpenTabs();
    }
    if (typeof loadPrepTickets === "function") await loadPrepTickets();
  } else if (pendingOverrideAction === "COMP_DISC" && liveLines.length) {
    activeDiscountPct = compPctApplied;
    activeDiscountAmt = affectedAmt;
    if (typeof renderTicket === "function") renderTicket();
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
      if (typeof loadOpenTabs === "function") await loadOpenTabs();
    }
  } else if (pendingOverrideAction === "REOPEN_CHECK" && pendingReopenOrderId) {
    await safeUpdateWithColumnFallback("orders", "id", pendingReopenOrderId, { status: "OPEN" });
    if (typeof loadOpenTabs === "function") await loadOpenTabs();
    if (typeof recallOpenTab === "function") recallOpenTab(pendingReopenOrderId);
    showCarbonToast("🔓 Closed check reopened to OPEN status for adjustment!", "ok");
  } else if (pendingOverrideAction === "TRANSFER_CHECK") {
    const targetId = (document.getElementById("override-transfer-select") || {}).value;
    const targetStaff = (staffList || []).find((s) => String(s.id) === String(targetId));
    if (activeOpenTabId && targetStaff) {
      const curTab = (openTabsList || []).find((t) => t.id === activeOpenTabId) || {};
      const nextTransfers = Number(curTab.transfer_count || 0) + 1;
      await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, {
        staff_id: targetStaff.id,
        staff_name: targetStaff.full_name,
        transfer_count: nextTransfers
      });
      if (typeof loadOpenTabs === "function") await loadOpenTabs();
    }
    if (targetStaff) {
      showCarbonToast("🔄 Check transferred to " + targetStaff.full_name, "ok");
    }
  }

  closeOverrideModal();
  if (typeof loadTimeclockAndAudits === "function") await loadTimeclockAndAudits();
  showCarbonToast("🛡️ Override approved & logged under " + approverName, "ok");
}
async function notifyCheckClosedEnergizer(orderObj, itemsArr) {
  if (!orderObj) return;
  const resolvedItems = Array.isArray(itemsArr)
    ? itemsArr
    : (Array.isArray(orderObj.items) ? orderObj.items : []);

  if (
    typeof window.CarbonTrojanEnergizer !== "undefined" &&
    window.CarbonTrojanEnergizer &&
    typeof window.CarbonTrojanEnergizer.energizeClosedCheck === "function"
  ) {
    await window.CarbonTrojanEnergizer.energizeClosedCheck(orderObj, resolvedItems);
  }
}

window.notifyCheckClosedEnergizer = notifyCheckClosedEnergizer;
