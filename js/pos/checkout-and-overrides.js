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
 async function closeAndPushCheck(paymentMeta) {
      const liveItems = getActiveTicketItems();
      if (liveItems.length === 0) return;
      const meta = paymentMeta || { gateway: getActiveGatewayMode(), entry_mode: activePaymentMethod, auth_ref: "POS-" + Date.now() };
      const tabName = document.getElementById("active-tab-name").value.trim() || document.getElementById("ticket-tab-name").value.trim() || "Bar Walk-In";
      const totals = getTicketTotals();
      const modelBGuests = computeSilentModelBGuests(liveItems);
      const ccTipVal = activePaymentMethod !== "CASH"
        ? Math.max(0, parseFloat(document.getElementById("ticket-cc-tip").value || "0"))
        : 0;

      let splitPayments = [];
      if (activePaymentMethod === "SPLIT") {
        const cashPart = Math.min(totals.total, Math.max(0, parseFloat(document.getElementById("split-cash-amt").value || "0")));
        const cardPart = Math.max(0, Number((totals.total - cashPart).toFixed(2)));
        splitPayments = [{ tender: "CASH", amount: Number(cashPart.toFixed(2)) }, { tender: "CARD", amount: cardPart }];
      }

      const itemsSnapshot = JSON.parse(JSON.stringify(ticket));
      let orderId = activeOpenTabId;

      const commonOrderFields = {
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
        await routeItemsToPrep(orderId, tabName, itemsSnapshot, activeOrderSource);
        const { error } = await safeUpdateWithColumnFallback("orders", "id", activeOpenTabId, commonOrderFields);
        if (error) return showCarbonToast("Error closing held tab: " + error.message, "error");
      } else {
        const ins = await safeInsertWithColumnFallback("orders", Object.assign({
          venue_id: VENUE_ID,
          staff_id: currentUser ? currentUser.id : null,
          staff_name: currentUser ? currentUser.full_name : "Staff",
          service_mode: isOwnerSkinActive ? "OWNER_SKIN" : serviceMode,
          is_owner_skin: isOwnerSkinActive
        }, commonOrderFields));
        if (ins && ins.error) return showCarbonToast("Error closing check: " + ins.error.message, "error");
        orderId = ins && ins.data ? ins.data.id : ("ORD-" + Date.now());
        await routeItemsToPrep(orderId, tabName, itemsSnapshot, activeOrderSource);
      }

      await runSilentMicroDepletion(orderId, itemsSnapshot, activeOrderMode, guestCountStated, modelBGuests);
await emitCarbonSuiteSyncEvent("ORDER_CLOSED_RING", {
    order_id: orderId || null,
    tab_name: tabName,
    total: totals && totals.total ? totals.total : 0,
    subtotal: totals && totals.subtotal ? totals.subtotal : 0,
    tax: totals && totals.tax ? totals.tax : 0
  });
     async function initiateCheckoutFlow() {
      const liveItems = getActiveTicketItems();
      const hasVoidedItems = (typeof ticket !== "undefined" && Array.isArray(ticket)) && ticket.some(function(i) { return Boolean(i && i.voided); });
  if (liveItems.length === 0 && !hasVoidedItems) {
    return showCarbonToast("Ring at least one item before closing check.", "warn");
  }
      const totals = getTicketTotals();

      if (isOwnerSkinActive) {
        await closeAndPushCheck({ gateway: "OWNER_SKIN_AT_COST", entry_mode: "OWNER_SKIN", auth_ref: "OWN-" + Date.now() });
        return;
      }

      if (activePaymentMethod === "CASH") {
        const cashGivenRaw = parseFloat((document.getElementById("cash-tendered-input") || {}).value || "0") || 0;
        if (cashGivenRaw > 0 && cashGivenRaw + 0.001 < totals.total) {
          return showCarbonToast("Cash tendered (" + fmt(cashGivenRaw) + ") is less than Total Due (" + fmt(totals.total) + ").", "error");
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
        const acct = houseAccountsList.find(function(h) { return String(h.id) === String(acctId); });
        if (!acct) return showCarbonToast("Select a valid House Account first.", "warn");

        const spent = Number(acct.current_cycle_spent || 0);
        const cap = Number(acct.monthly_allowance || 0);
        const projected = Number((spent + totals.total).toFixed(2));

    
       

      if (activePaymentMethod === "GIFT_CARD") {
        const gc = await lookupGiftCardBalance();
        if (!gc) return;
        const curBal = Number(gc.current_balance || 0);
        if (curBal + 0.001 < totals.total) {
          return showCarbonToast("Gift Card balance (" + fmt(curBal) + ") is insufficient for Total Due (" + fmt(totals.total) + "). Use Split or reload card.", "error");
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

      if (activePaymentMethod === "DOORDASH" || activePaymentMethod === "UBEREATS" || activePaymentMethod === "OTHER_DELIVERY") {
        const subApp = activePaymentMethod === "OTHER_DELIVERY"
          ? document.getElementById("other-delivery-app-name").value
          : activePaymentMethod;
        const extRef = (document.getElementById("delivery-tender-order-ref") || {}).value || "";
        activeOrderSource = activePaymentMethod;
        await closeAndPushCheck({
          gateway: "DELIVERY_MARKETPLACE",
          entry_mode: subApp,
          auth_ref: subApp + "-" + (extRef.trim() || String(Date.now()).slice(-6))
        });
        return;
      }

      const ccTipVal = Math.max(0, parseFloat(document.getElementById("ticket-cc-tip").value || "0"));
      let cardPortion = totals.total;
      if (activePaymentMethod === "SPLIT") {
        const cashPart = Math.min(totals.total, Math.max(0, parseFloat(document.getElementById("split-cash-amt").value || "0")));
        cardPortion = Math.max(0, totals.total - cashPart);
      }
         button onclick="clearTicketDiscount()" class="text-[10px] text-rose-400 hover:text-rose-200 font-black" title="Remove Discount">✕</button>
            </div>
          </div>
           <!-- SPLIT TENDER PANEL -->
          <div id="split-tender-row" class="hidden grid-cols-2 gap-2 bg-slate-950 border border-purple-500/40 rounded-xl p-2.5">
            <div>
              <label class="block text-[10px] font-bold text-emerald-300 uppercase">💵 Cash Portion ($)</label>
              <input id="split-cash-amt" type="number" min="0" step="0.01" placeholder="0.00" oninput="syncSplitCardRemainder()" class="w-full mt-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-right text-xs font-black text-white" />
            </div>
            <div>
              <label class="block text-[10px] font-bold text-sky-300 uppercase">💳 Card Remainder ($)</label>
              <input id="split-card-amt" type="number" min="0" step="0.01" placeholder="0.00" readonly class="w-full mt-1 bg-slate-900/60 border border-slate-800 rounded-lg px-2 py-1 text-right text-xs font-black text-sky-300" />
            </div>
          </div>
         
          <!-- EXTENDED 8-TENDER PAYMENT SELECTOR -->
          <div class="grid grid-cols-4 gap-1.5">
            <button onclick="setPaymentMethod('CARD')" id="pay-btn-CARD" class="py-2 rounded-xl text-[11px] font-black bg-sky-500 text-slate-950 border border-sky-400 transition">💳 Card</button>
            <button onclick="setPaymentMethod('CASH')" id="pay-btn-CASH" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition">💵 Cash</button>
            <button onclick="setPaymentMethod('SPLIT')" id="pay-btn-SPLIT" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-purple-300 border border-purple-500/40 hover:border-purple-400 transition">➗ Split</button>
            <button onclick="setPaymentMethod('HOUSE_ACCOUNT')" id="pay-btn-HOUSE_ACCOUNT" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition">🏛️ House Acct</button>
            <button onclick="setPaymentMethod('GIFT_CARD')" id="pay-btn-GIFT_CARD" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition">🎁 Gift Card</button>
            <button onclick="setPaymentMethod('DOORDASH')" id="pay-btn-DOORDASH" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-rose-300 border border-rose-500/40 hover:border-rose-400 transition">🛵 DoorDash</button>
            <button onclick="setPaymentMethod('UBEREATS')" id="pay-btn-UBEREATS" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-lime-300 border border-lime-500/40 hover:border-lime-400 transition">🥡 UberEats</button>
            <button onclick="setPaymentMethod('OTHER_DELIVERY')" id="pay-btn-OTHER_DELIVERY" class="py-2 rounded-xl text-[11px] font-bold bg-slate-900 text-orange-300 border border-orange-500/40 hover:border-orange-400 transition">📦 Other App</button>
          </div>

          <!-- CASH QUICK-TENDER DENOMINATION & CHANGE DUE CALCULATOR -->
          <div id="cash-tender-panel" class="hidden rounded-xl bg-slate-950 border border-emerald-500/50 p-3 space-y-2.5 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="text-[10px] font-black uppercase tracking-wider text-emerald-400">💵 Quick Cash Denominations</span>
              <div class="flex flex-wrap gap-1">
                <button type="button" onclick="applyCashQuickDenom('EXACT')" class="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black text-[11px]">Exact Cash</button>
                <button type="button" onclick="applyCashQuickDenom(5)" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold text-[11px]">$5</button>
                <button type="button" onclick="applyCashQuickDenom(10)" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold text-[11px]">$10</button>
                <button type="button" onclick="applyCashQuickDenom(20)" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold text-[11px]">$20</button>
                <button type="button" onclick="applyCashQuickDenom(50)" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold text-[11px]">$50</button>
                <button type="button" onclick="applyCashQuickDenom(100)" class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white font-bold text-[11px]">$100</button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2 items-center">
              <div>
                <label class="block text-[10px] font-bold text-slate-400 uppercase">Custom Cash Tendered ($)</label>
                <input id="cash-tendered-input" type="number" min="0" step="0.01" placeholder="0.00" oninput="recalcCashChangeDue()" class="w-full mt-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right text-sm font-black text-white" />
              </div>
              <div class="rounded-lg bg-emerald-950/60 border border-emerald-500/60 p-2 text-right">
                <div class="text-[9px] font-black uppercase text-emerald-300">CHANGE DUE TO GUEST</div>
                <div id="cash-change-due-display" class="text-lg font-black text-emerald-400">$0.00</div>
              </div>
            </div>
          </div>
         
          <!-- HOUSE ACCOUNT MONTHLY AUTO-RESET SELECTOR -->
          <div id="house-account-panel" class="hidden rounded-xl bg-slate-950 border border-amber-500/40 p-3 space-y-2 text-xs">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-black uppercase text-amber-400">🏛️ House Account (Resets 1st of Month)</span>
              <span id="house-acct-cycle-label" class="text-[10px] font-mono text-slate-400">Cycle: --</span>
            </div>
            <select id="checkout-house-account-select" onchange="refreshSelectedHouseAccountMeta()" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold"></select>
            <div id="house-acct-balance-meta" class="flex justify-between text-[11px] text-slate-300">
              <span>Cycle Spent: $0.00</span>
              <span class="text-emerald-400 font-bold">Remaining Allowance: $0.00</span>
            </div>
          </div>

          <!-- GIFT CARD BALANCE LOOKUP / DEDUCT -->
          <div id="gift-card-panel" class="hidden rounded-xl bg-slate-950 border border-emerald-500/40 p-3 space-y-2 text-xs">
            <div class="flex items-center gap-2">
              <input id="gift-card-code-input" type="text" placeholder="Gift Card Code (e.g. GC-1001)" class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono font-bold uppercase" />
              <button type="button" onclick="lookupGiftCardBalance()" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 font-black">Lookup</button>
            </div>
            <div id="gift-card-balance-meta" class="text-[11px] text-slate-400">Enter card number to verify or deduct balance.</div>
          </div>

          <!-- 3RD-PARTY DELIVERY TENDER REFERENCE -->
          <div id="delivery-tender-panel" class="hidden rounded-xl bg-slate-950 border border-orange-500/40 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <select id="other-delivery-app-name" class="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold">
              <option value="GRUBHUB">Grubhub</option>
              <option value="POSTMATES">Postmates</option>
              <option value="CAVIAR">Caviar / Slice</option>
              <option value="DIRECT_ONLINE">Direct Online</option>
            </select>
            <input id="delivery-tender-order-ref" type="text" placeholder="App Order #XXXX" class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono font-bold" />
          </div>

          <!-- CC TIP INPUT -->
          <div id="cc-tip-row" class="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
            <span class="text-xs font-bold text-emerald-400">💳 CC Tip (Auto-Claimed to Shift):</span>
            <input id="ticket-cc-tip" type="number" min="0" step="0.01" placeholder="0.00" class="w-28 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-right text-xs font-black text-white" />
          </div>
        </div>
      </div>
    </div>
  </section>
          <button onclick="createOrUpdateHouseAccount()" class="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase">👑 Create / Update House Account (Owner PIN Required)</button>
        <div id="admin-house-accounts-list" class="space-y-1.5 text-xs max-h-44 overflow-y-auto"></div>
      </div>
           <button onclick="issueVenueGiftCard()" class="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase">🎁 Issue / Reload Gift Card</button>
        <div id="admin-gift-cards-list" class="space-y-1.5 text-xs max-h-44 overflow-y-auto"></div>
      </div>
    </div>
          <!-- MODAL 13: HARD OPEN-CHECKS CLOCK-OUT / SHIFT REPORT BLOCKER -->
  <div id="open-checks-blocker-modal" class="hidden fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="titanium-panel rounded-2xl max-w-md w-full p-6 space-y-4 border-2 border-rose-500">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <span class="text-[10px] font-black uppercase tracking-wider text-rose-400">Hard Checkout Guardrail</span>
          <h3 class="text-lg font-black text-white">🛑 Open Checks Must Be Closed First</h3>
        </div>
        <button onclick="document.getElementById('open-checks-blocker-modal').classList.add('hidden')" class="text-slate-400 hover:text-white font-bold">✕</button>
      </div>
      <p id="open-checks-blocker-desc" class="text-xs text-slate-300 leading-relaxed">Servers, Bottle Girls, and Bartenders cannot clock out or run a shift report while holding open checks.</p>
      <div id="open-checks-blocker-list" class="space-y-1.5 max-h-52 overflow-y-auto text-xs"></div>
      <button onclick="document.getElementById('open-checks-blocker-modal').classList.add('hidden');if(currentUser){switchTab('terminal');}" class="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase">← Return to Terminal & Close / Transfer Tabs</button>
    </div>
  </div>

    // Role Governance Matrices
    const OVERRIDE_TIERS = ["Manager", "MOD", "Admin", "Owner"];
    const REPORT_EXECUTIVE_TIERS = ["MANAGER", "ADMIN", "OWNER"];
    const SALES_RING_ROLES = ["OWNER", "ADMIN", "MANAGER", "MOD", "BARTENDER", "SERVER", "BOTTLE GIRL", "BOTTLE_GIRL", "CASHIER"];
    const OPEN_CHECK_BLOCKED_ROLES = ["SERVER", "BARTENDER", "BOTTLE GIRL", "BOTTLE_GIRL"];
const REPORT_MANAGER_TIERS = ["MANAGER", "ADMIN", "OWNER", "MOD"];
const OWNER_ONLY_TIERS = ["OWNER"];
const INSTALLER_TIERS = ["INSTALLER", "OWNER", "ADMIN"];
    const EXTENSION_STRIPE_LINKS = {
      PORTAL: "https://buy.stripe.com/7sY3cneLDe1i6S94aT5Ne0n",
      BAR: "https://buy.stripe.com/fZu14f0UN4qI0tL8r95Ne06",
      KITCHEN: "https://buy.stripe.com/6oU3cn9rj9L2foFfTB5Ne05",
      LOSS: "https://buy.stripe.com/6oU8wH46Z6yQ2BT6j15Ne08",
      FEEDER: "https://buy.stripe.com/3cI6oz0UN1ewekB9vd5Ne07"
    };
    const USD = "\x24";

    function fmt(val) {
      return USD + Number(val || 0).toFixed(2);
    }

    function escHtml(str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&" + "amp;")
        .replace(/</g, "&" + "lt;")
        .replace(/>/g, "&" + "gt;")
        .replace(/\x22/g, "&" + "quot;");
    }

      document.getElementById("view-lockscreen").classList.add("hidden");
      const nav = document.getElementById("main-nav");
      nav.classList.remove("hidden");
      nav.classList.add("flex");
      const pill = document.getElementById("active-staff-pill");
      pill.classList.remove("hidden");
      pill.classList.add("flex");
      document.getElementById("page-mod-btn").classList.remove("hidden");
      document.getElementById("page-barback-btn").classList.remove("hidden");
      document.getElementById("delivery-stream-btn").classList.remove("hidden");

      document.getElementById("tab-terminal").classList.remove("hidden");
      document.getElementById("tab-kds").classList.remove("hidden");
      document.getElementById("tab-redbook").classList.remove("hidden");
      document.getElementById("tab-reports").classList.remove("hidden");

    function getActiveGatewayMode() {
      return (venueAlertSettings && venueAlertSettings.payment_gateway_mode) || "STRIPE_CARBON";
    }

    const _c2OrigOpenClosed = openClosedChecksModal;
    openClosedChecksModal = async function() {
      await _c2OrigOpenClosed();
      activeClosedChecksTab = "SHIFT";
      const inp = document.getElementById("closed-check-search-input");
      if (inp) inp.value = "";
      switchClosedChecksVaultTab("SHIFT");
    };

    async function loadHistoricalChargebackVault() {
      const rows = await fetchScopedOrFallback("orders", "created_at", false, 1000);
      chargebackVaultRows = (rows || []).filter(function(o) {
        const st = String(o.status || "").toUpperCase();
        return st === "CLOSED" || st === "VOIDED" || st === "CHARGEBACK" || Number(o.discount_amount || 0) > 0;
      });
      renderHistoricalChargebackVault();
    }

    function renderHistoricalChargebackVault() {
      const box = document.getElementById("closed-checks-modal-list");
      if (!box) return;
      const dateFilter = String((document.getElementById("cc-vault-date-input") || {}).value || "").trim();
      const q = String((document.getElementById("cc-vault-query-input") || {}).value || "").trim().toLowerCase().replace(/^#/, "");

      const matches = chargebackVaultRows.filter(function(o) {
        if (dateFilter) {
          const rowIso = o.created_at ? toLocalIsoDateStr(new Date(o.created_at)) : "";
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
        ].join(" ").toLowerCase();
        return hay.indexOf(q) !== -1;
      });
   function switchClosedChecksVaultTab(mode) {
      activeClosedChecksTab = mode === "VAULT" ? "VAULT" : "SHIFT";
      const tabShift = document.getElementById("cc-tab-shift");
      const tabVault = document.getElementById("cc-tab-vault");
      const shiftBar = document.getElementById("cc-shift-filter-bar");
      const vaultBar = document.getElementById("cc-vault-filter-bar");

      if (tabShift) tabShift.className = activeClosedChecksTab === "SHIFT"
        ? "px-3 py-1.5 rounded-lg font-black bg-sky-500 text-slate-950"
        : "px-3 py-1.5 rounded-lg font-bold bg-slate-900 text-slate-300 border border-slate-700";
      if (tabVault) tabVault.className = activeClosedChecksTab === "VAULT"
        ? "px-3 py-1.5 rounded-lg font-black bg-amber-500 text-slate-950"
        : "px-3 py-1.5 rounded-lg font-bold bg-slate-900 text-amber-300 border border-amber-500/40";

      if (shiftBar) shiftBar.classList.toggle("hidden", activeClosedChecksTab !== "SHIFT");
      if (vaultBar) {
        vaultBar.classList.toggle("hidden", activeClosedChecksTab !== "VAULT");
        vaultBar.classList.toggle("flex", activeClosedChecksTab === "VAULT");
      }

    function filterAndRenderClosedChecks() {
      const box = document.getElementById("closed-checks-modal-list");
      if (!box) return;
      const rawQ = String((document.getElementById("closed-check-search-input") || {}).value || "").trim().toLowerCase().replace(/^#/, "");
      const list = (recentClosedChecksList || []).filter(function(c) {
        if (!rawQ) return true;
        const hay = [
          String(c.check_number || ""),
          String(c.tab_name || ""),
          String(c.staff_name || ""),
          String(c.payment_method || "")
        ].join(" ").toLowerCase();
        return hay.indexOf(rawQ) !== -1;
      });
      const cntEl = document.getElementById("closed-check-search-count");
      if (cntEl) cntEl.textContent = list.length + " check(s)";
function openCashExpenseModal(mode) {
  const dir = String(mode || "PAID_OUT").toUpperCase() === "PAID_IN" ? "PAID_IN" : "PAID_OUT";
  const dirEl = document.getElementById("cash-expense-direction");
  const titleEl = document.getElementById("cash-expense-modal-title");
  const amtEl = document.getElementById("cash-expense-amount");
  const reasonEl = document.getElementById("cash-expense-reason");
  const pinEl = document.getElementById("cash-expense-pin");
  const modalEl = document.getElementById("cash-expense-modal");

  if (dirEl) dirEl.value = dir;
  if (titleEl) {
    titleEl.textContent = dir === "PAID_IN" ? "Cash Paid-In" : "Cash Paid-Out";
  }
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
  const dirEl = document.getElementById("cash-expense-direction");
  const amtEl = document.getElementById("cash-expense-amount");
  const reasonEl = document.getElementById("cash-expense-reason");
  const pinEl = document.getElementById("cash-expense-pin");

  const dir = String(dirEl ? dirEl.value : "PAID_OUT").toUpperCase() === "PAID_IN" ? "PAID_IN" : "PAID_OUT";
  const actionType = dir === "PAID_IN" ? "CASH_PAID_IN" : "CASH_PAID_OUT";
  const amount = Number(amtEl ? amtEl.value : 0);
  const reason = String(reasonEl ? reasonEl.value : "").trim();
  const pinVal = String(pinEl ? pinEl.value : "").trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("Enter a valid dollar amount greater than $0.00.", "warn");
    }
    return;
  }

  if (pinVal) {
    const mgr = pinVal === "2424"
      ? { full_name: "Michael Ricks (Master Override)", role_tier: "Owner" }
      : (typeof staffList !== "undefined" && Array.isArray(staffList)
          ? staffList.find((s) => String(s.pin_code) === pinVal)
          : null);


  const staffWho = typeof currentUser !== "undefined" && currentUser && currentUser.full_name ? currentUser.full_name : "Terminal";
  const noteText = reason || (dir === "PAID_IN" ? "Cash Paid-In" : "Cash Paid-Out");
  const station = typeof terminalStationId !== "undefined" ? terminalStationId : "POS";

  if (typeof safeInsertWithColumnFallback === "function") {
    await safeInsertWithColumnFallback("governance_audits", {
      venue_id: typeof VENUE_ID !== "undefined" ? VENUE_ID : null,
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
      summary: actionType + " $" + amount.toFixed(2) + " at " + station + " by " + staffWho + " (Auth: " + approverName + ") - " + noteText
    });
  }

  closeCashExpenseModal();

  if (typeof showCarbonToast === "function") {
    showCarbonToast(
      (dir === "PAID_IN" ? "Cash Paid-In ($" : "Cash Paid-Out ($") + amount.toFixed(2) + ") logged!",
      "success"
    );
  }
}
  <!-- MODAL 10B: OWNER / ADMIN / MANAGER CASH PAID-IN & PAID-OUT -->
  <div id="cash-expense-modal" class="hidden fixed inset-0 z-[86] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="titanium-panel rounded-2xl max-w-md w-full p-6 space-y-4 border border-amber-500/50">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <span class="text-[10px] font-black uppercase tracking-wider text-amber-400">Owner / Admin / Manager Drawer Expense</span>
          <h3 id="cash-expense-modal-title" class="text-lg font-black text-white">💵 Cash Expense</h3>
        </div>
        <button type="button" onclick="closeCashExpenseModal()" class="text-slate-400 hover:text-white font-bold">✕</button>
      </div>
      <input type="hidden" id="cash-expense-direction" value="PAID_OUT" />
      <div class="space-y-3 text-xs">
        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1">Amount ($)</label>
          <input id="cash-expense-amount" type="number" min="0.01" step="0.01" placeholder="0.00" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-black" />
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1">Reason / Payee / Expense Note</label>
          <input id="cash-expense-reason" type="text" placeholder="e.g. Ice / Vendor Drop / Change Bank" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold" />
        </div>
        <div>
          <label class="block text-[10px] font-bold text-amber-400 uppercase mb-1">Owner / Admin / Manager PIN</label>
          <input id="cash-expense-pin" type="password" maxlength="4" placeholder="4-Digit Executive PIN" class="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-black" />
        </div>
      </div>
      <button type="button" onclick="confirmCashExpenseEntry()" class="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase">✓ Authorize & Log Cash Entry</button>
    </div>
    <!-- COMP / DISCOUNT % OR $ CONTROLS -->
      <div id="override-comp-wrap" class="hidden space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <label class="block text-[11px] font-bold text-amber-400 uppercase">Comp / Discount Mode</label>
          <div class="flex gap-1 text-[10px] font-black">
            <button type="button" id="comp-mode-pct" onclick="setCompDiscountMode('PCT')" class="px-2.5 py-1 rounded bg-amber-500 text-slate-950">% Percent</button>
            <button type="button" id="comp-mode-amt" onclick="setCompDiscountMode('AMT')" class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300">$ Dollar</button>
          </div>
        </div>
        <div id="comp-pct-presets" class="grid grid-cols-4 gap-1.5 text-xs font-black">
          <button type="button" onclick="applyQuickCompPreset(10)" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300">10%</button>
          <button type="button" onclick="applyQuickCompPreset(20)" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300">20%</button>
          <button type="button" onclick="applyQuickCompPreset(50)" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300">50%</button>
          <button type="button" onclick="applyQuickCompPreset(100)" class="py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200">100%</button>
        </div>
        <input id="override-comp-amount" type="number" min="0" step="0.01" placeholder="Enter % (e.g. 20) — Blank = 100% Comp" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-bold" />
      </div>

      <div id="override-transfer-wrap" class="hidden">
        <label class="block text-[11px] font-bold text-sky-400 uppercase mb-1">Transfer Tab To Employee</label>
        <select id="override-transfer-select" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"></select>
      </div>
<!-- MODAL 2: MANAGER OVERRIDE (COMP % / $, VOID TICKET, VOID SINGLE POST-SEND ITEM, REOPEN CHECK, TRANSFER) -->
  <div id="override-modal" class="hidden fixed inset-0 bg-black/80 backdrop-blur-sm z-[85] flex items-center justify-center p-4">
    <div class="titanium-panel rounded-2xl max-w-md w-full p-6 space-y-4 border border-amber-500/40">
      <div class="flex justify-between items-center">
        <h3 class="text-lg font-black text-amber-400">🔒 Manager Override Required</h3>
        <button onclick="closeOverrideModal()" class="text-slate-400 hover:text-white text-sm font-bold">✕</button>
      </div>
      <p class="text-xs text-slate-300">Action: <strong id="override-action-label" class="text-white">--</strong></p>
      <div>
        <label class="block text-[11px] font-bold text-slate-400 uppercase mb-1">Mandatory Reason Code</label>
        <select id="override-reason-select" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white">
          <option value="Spill / Remake">Spill / Bar Remake</option>
          <option value="Guest Recovery">Guest Service Recovery</option>
          <option value="VIP Host Comp">VIP Host / Promoter Allocation</option>
          <option value="Server Ring Error">Server / Bartender Ring Error</option>
          <option value="Post-Send Item Void">Post-Send Kitchen/Bar Void</option>
          <option value="Tender Adjustment / Reopen">Closed Check Reopen / Tender Fix</option>
          <option value="Check Transfer">Approved Check Transfer</option>
        </select>
      </div>
   
