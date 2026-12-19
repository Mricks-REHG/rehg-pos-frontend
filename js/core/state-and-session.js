// =========================================================================
    // TWO-TIER PIN GATE + MANDATORY CLOCK-IN + OPEN-CHECK GUARDRAIL + LOCK/LOGOUT
    // =========================================================================
    function getNormalizedRole(user) {
      return String((user && (user.role_tier || user.role)) || "Staff").trim();
    }

    function isCurrentUserMgmt() {
      if (!currentUser) return false;
      const r = getNormalizedRole(currentUser).toUpperCase();
      return r === "MANAGER" || r === "MOD" || r === "ADMIN" || r === "OWNER";
    }




    function getStaffNameById(staffId) {
      if (!staffId) return "Unassigned";
      const found = staffList.find(function(s) { return s.id === staffId; });
      return found ? found.full_name : "Staff";
    }

    function pressPin(digit) {
      if (enteredPin.length >= 4) return;
      enteredPin += digit;
      updatePinDots();
      if (enteredPin.length === 4) {
        setTimeout(function() { verifyPin(enteredPin); }, 110);
      }
    }

    function clearPin() {
      enteredPin = "";
      document.getElementById("pin-error").classList.add("hidden");
      updatePinDots();
    }
window.pressPin = pressPin;
window.clearPin = clearPin;    
    function updatePinDots() {
      for (let i = 1; i <= 4; i++) {
        const dot = document.getElementById("dot-" + i);
        if (!dot) continue;
        if (i <= enteredPin.length) {
          dot.classList.add("bg-emerald-400", "border-emerald-400");
          dot.classList.remove("bg-slate-900", "border-slate-600");
        } else {
          dot.classList.remove("bg-emerald-400", "border-emerald-400");
          dot.classList.add("bg-slate-900", "border-slate-600");
        }
      }
    }

    // ROBUST SHIFT RESOLVER: Fixes "can't find clock-in time" by matching clock_out IS NULL via staff_id OR normalized staff_name OR pin_code
    async function fetchActiveShiftForUser(user) {
      if (!user) return null;
      const normName = String(user.full_name || "").trim().toLowerCase();
      const normPin = String(user.pin_code || "").trim();

      const { data: openVenueRows } = await db.from("timeclock_shifts")
        .select("*")
        .eq("venue_id", VENUE_ID)
        .is("clock_out", null)
        .order("clock_in", { ascending: false });

      const pool = openVenueRows || [];
      let found = null;
      if (user.id) {
        found = pool.find(function(r) { return r.staff_id && String(r.staff_id) === String(user.id); });
      }
      if (!found && normName) {
        found = pool.find(function(r) { return String(r.staff_name || "").trim().toLowerCase() === normName; });
      }
      if (!found && normPin) {
        found = pool.find(function(r) { return r.pin_code && String(r.pin_code).trim() === normPin; });
      }
      if (found) return found;

      if (user.id) {
        const { data: byIdAny } = await db.from("timeclock_shifts")
          .select("*")
          .eq("staff_id", user.id)
          .is("clock_out", null)
          .order("clock_in", { ascending: false })
          .limit(1);
        if (byIdAny && byIdAny.length) return byIdAny[0];
      }
      if (normName) {
        const { data: byNameAny } = await db.from("timeclock_shifts")
          .select("*")
          .ilike("staff_name", user.full_name.trim())
          .is("clock_out", null)
          .order("clock_in", { ascending: false })
          .limit(1);
        if (byNameAny && byNameAny.length) return byNameAny[0];
      }
      return null;
    }

    // HARD CHECKOUT GUARDRAIL: Blocks Servers, Bottle Girls & Bartenders from Clocking Out or Shift Report with OPEN checks
    async function checkStaffOpenChecksBlocker(user, actionLabel) {
      if (!user) return false;
      const roleU = getNormalizedRole(user).toUpperCase();
      const mustBlock = OPEN_CHECK_BLOCKED_ROLES.some(function(r) { return roleU.indexOf(r) !== -1; });
      if (!mustBlock) return false;

      const openRows = await fetchScopedOrFallback("orders", "created_at", false, 300);
      const normName = String(user.full_name || "").trim().toLowerCase();
      const myOpen = (openRows || []).filter(function(o) {
        if (String(o.status || "").toUpperCase() !== "OPEN") return false;
        if (user.id && o.staff_id && String(o.staff_id) === String(user.id)) return true;
        if (normName && String(o.staff_name || "").trim().toLowerCase() === normName) return true;
        return false;
      });

      if (!myOpen.length) return false;

      const descEl = document.getElementById("open-checks-blocker-desc");
      const listEl = document.getElementById("open-checks-blocker-list");
      if (descEl) {
        descEl.textContent = user.full_name + " (" + getNormalizedRole(user) + ") still has " + myOpen.length +
          " OPEN check(s). Close or transfer every check below before " + (actionLabel || "clocking out") + ":";
      }
      if (listEl) {
        listEl.innerHTML = myOpen.map(function(o) {
          const amt = Number(o.total_amount || o.subtotal || o.total_retail || 0);
          const lbl = o.tab_name || o.table_code || ("Check #" + String(o.id || "").slice(0, 6));
          return '<div class="rounded-xl bg-slate-950 border border-rose-500/40 px-3 py-2 flex items-center justify-between">' +
            '<span class="font-black text-white">📌 ' + escHtml(lbl) + '</span>' +
            '<span class="font-black text-amber-300">' + fmt(amt) + '</span>' +
          '</div>';
        }).join("");
      }
      document.getElementById("open-checks-blocker-modal").classList.remove("hidden");
      return true;
    }

    async function verifyPin(pin) {
      let matched = staffList.find(function(s) { return String(s.pin_code) === String(pin) && s.is_active !== false && s.active !== false; });
      if (!matched && pin === "2424") {
        matched = {
          id: null,
          full_name: "Michael Ricks (Master Override)",
          role: "Owner",
          role_tier: "Owner",
          pin_code: "2424",
          hourly_rate: 0
        };
      }

      if (!matched) {
        document.getElementById("pin-error").classList.remove("hidden");
        enteredPin = "";
        updatePinDots();
        return;
      }

      enteredPin = "";
      updatePinDots();
      gatePendingUser = matched;
      gatePendingShift = matched.id ? await fetchActiveShiftForUser(matched) : { id: "OWNER-AUTO", clock_in: new Date().toISOString(), status: "ACTIVE", cc_tips: 0 };

      if (
        isScreenFrozenLock &&
        gatePendingShift &&
        isSalesRingAuthorized(matched) &&
        frozenTicketOwner &&
        (frozenTicketOwner.id === matched.id || OVERRIDE_TIERS.some(function(t) { return t.toUpperCase() === getNormalizedRole(matched).toUpperCase(); }))
      ) {
        await confirmEnterSalesRegister(true);
        return;
      }

      renderGateTwoTierHub();
    }

    function simulateBiometricLogin() {
      const ownerOrMgr = staffList.find(function(s) { return s.biometric_enabled; }) || staffList[0];
      if (ownerOrMgr) verifyPin(ownerOrMgr.pin_code);
    }
    // === END OF PART 5 ===
    function renderGateTwoTierHub() {
      if (!gatePendingUser) return;
      document.getElementById("gate-pin-panel").classList.add("hidden");
      document.getElementById("gate-tier-panel").classList.remove("hidden");

      const roleLabel = getNormalizedRole(gatePendingUser);
      document.getElementById("gate-user-name").textContent = gatePendingUser.full_name;
      document.getElementById("gate-user-role").textContent = roleLabel + (gatePendingUser.custom_title ? " • " + gatePendingUser.custom_title : "");

      const clockedIn = Boolean(gatePendingShift);
      const canRing = isSalesRingAuthorized(gatePendingUser);

      const shiftPill = document.getElementById("gate-shift-pill");
      const btnIn = document.getElementById("gate-punch-in-btn");
      const btnOut = document.getElementById("gate-punch-out-btn");
      const cashWrap = document.getElementById("gate-cash-tip-wrap");
      const warnBox = document.getElementById("gate-clockin-warning");
      const enterBtn = document.getElementById("gate-enter-register-btn");
      const nonRingMsg = document.getElementById("gate-timeclock-only-msg");

      if (clockedIn) {
        const started = gatePendingShift.clock_in ? new Date(gatePendingShift.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "LIVE";
        shiftPill.textContent = "● CLOCKED IN (" + started + ")";
        shiftPill.className = "px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40";
        btnIn.disabled = true;
        btnIn.className = "py-3 rounded-xl bg-slate-900 text-slate-600 font-bold text-xs uppercase cursor-not-allowed";
        btnOut.disabled = false;
        btnOut.className = "py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition";
        cashWrap.classList.remove("hidden");
        cashWrap.classList.add("flex");
      } else {
        shiftPill.textContent = "OFF SHIFT";
        shiftPill.className = "px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-rose-500/20 text-rose-300 border border-rose-500/40";
        btnIn.disabled = false;
        btnIn.className = "py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition";
        btnOut.disabled = true;
        btnOut.className = "py-3 rounded-xl bg-slate-900 text-slate-600 font-bold text-xs uppercase cursor-not-allowed";
        cashWrap.classList.add("hidden");
        cashWrap.classList.remove("flex");
      }

      if (!canRing) {
        enterBtn.classList.add("hidden");
        warnBox.classList.add("hidden");
        nonRingMsg.classList.remove("hidden");
        document.getElementById("gate-nonring-role").textContent = roleLabel;
      } else {
        nonRingMsg.classList.add("hidden");
        enterBtn.classList.remove("hidden");
        if (!clockedIn) {
          warnBox.classList.remove("hidden");
          enterBtn.disabled = true;
          enterBtn.className = "w-full py-3.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-600 font-black text-sm uppercase cursor-not-allowed";
        } else {
          warnBox.classList.add("hidden");
          enterBtn.disabled = false;
          enterBtn.className = "w-full py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm uppercase tracking-wide shadow-lg shadow-sky-500/20 transition";
        }
      }
    }

    async function gateClockIn() {
      if (!gatePendingUser) return;
      const res = await safeInsertWithColumnFallback("timeclock_shifts", {
        venue_id: VENUE_ID,
        staff_id: gatePendingUser.id,
        staff_name: gatePendingUser.full_name,
        role_tier: getNormalizedRole(gatePendingUser),
        staff_role: getNormalizedRole(gatePendingUser),
        pin_code: String(gatePendingUser.pin_code || ""),
        station_id: terminalStationId,
        hourly_rate: Number(gatePendingUser.hourly_rate || 0),
        clock_in: new Date().toISOString(),
        status: "ACTIVE"
      });

      if (res && res.error) return showCarbonToast("Clock-In error: " + res.error.message, "error");
      gatePendingShift = (res && res.data) || await fetchActiveShiftForUser(gatePendingUser) || { id: "OWNER-AUTO", clock_in: new Date().toISOString(), status: "ACTIVE", cc_tips: 0 };
      showCarbonToast("✅ " + gatePendingUser.full_name + " clocked in! Tap 'ENTER POS REGISTER' if opening sales terminal.", "ok");
      renderGateTwoTierHub();
    }

    async function gateClockOut() {
      if (!gatePendingUser) return;
      if (await checkStaffOpenChecksBlocker(gatePendingUser, "Clocking Out")) return;
      if (!gatePendingShift || !gatePendingShift.id || gatePendingShift.id === "OWNER-AUTO") {
        gatePendingShift = await fetchActiveShiftForUser(gatePendingUser);
      }
      if (!gatePendingShift || !gatePendingShift.id) {
        return showCarbonToast("No open clock-in shift found for " + gatePendingUser.full_name + ".", "warn");
      }

      const startMs = gatePendingShift.clock_in ? new Date(gatePendingShift.clock_in).getTime() : Date.now();
      const cashDeclared = Math.max(0, parseFloat(document.getElementById("gate-declare-cash").value || "0"));
      const ccClaimed = Number(gatePendingShift.cc_tips || 0);
      const hrs = Math.max(0, (Date.now() - (isNaN(startMs) ? Date.now() : startMs)) / 3600000);

      const { error } = await safeUpdateWithColumnFallback("timeclock_shifts", "id", gatePendingShift.id, {
        clock_out: new Date().toISOString(),
        hours_worked: Number(hrs.toFixed(2)),
        cash_tips: cashDeclared,
        declared_cash_tips: cashDeclared,
        cc_tips: ccClaimed,
        status: "COMPLETED"
      });

      if (error) return showCarbonToast("Clock-Out error: " + error.message, "error");
      document.getElementById("gate-declare-cash").value = "";
      gatePendingShift = null;
      showCarbonToast("🏁 " + gatePendingUser.full_name + " clocked out (" + hrs.toFixed(2) + "h • Cash Tips: " + fmt(cashDeclared) + ").", "ok");
      renderGateTwoTierHub();
    }

    function cancelGateStep2() {
      gatePendingUser = null;
      gatePendingShift = null;
      clearPin();
      document.getElementById("gate-tier-panel").classList.add("hidden");
      document.getElementById("gate-pin-panel").classList.remove("hidden");
    }

    async function confirmEnterSalesRegister(fastResume) {
      if (!gatePendingUser) return;
      if (!isSalesRingAuthorized(gatePendingUser)) {
        return showCarbonToast("Role is restricted to Timeclock Only.", "warn");
      }
      if (!gatePendingShift) {
        document.getElementById("gate-clockin-warning").classList.remove("hidden");
        return showCarbonToast("CLOCK-IN REQUIRED BEFORE ENTERING SALES TERMINAL", "error");
      }

      const user = gatePendingUser;
      activeShiftRecord = gatePendingShift;

      if (isScreenFrozenLock && frozenTicketBackup) {
        const sameOwner = frozenTicketOwner && frozenTicketOwner.id === user.id;
        const mgmtOverride = OVERRIDE_TIERS.some(function(t) { return t.toUpperCase() === getNormalizedRole(user).toUpperCase(); });
        if (sameOwner || mgmtOverride) {
          ticket = frozenTicketBackup;
        } else {
          ticket = [];
          activeOpenTabId = null;
          activeTableCode = "";
        }
      }

      isScreenFrozenLock = false;
      frozenTicketOwner = null;
      frozenTicketBackup = null;
      document.getElementById("locked-cart-banner").classList.add("hidden");
      cancelGateStep2();
      await loginStaff(user, fastResume);
    }



<!-- STEP 1: PIN ENTRY KEYPAD -->
<div id="gate-pin-panel">
  <div class="flex justify-center gap-4 mb-5">
    <div id="dot-1" class="w-4 h-4 rounded-full border-2 border-slate-600 bg-slate-900 transition"></div>
    <div id="dot-2" class="w-4 h-4 rounded-full border-2 border-slate-600 bg-slate-900 transition"></div>
    <div id="dot-3" class="w-4 h-4 rounded-full border-2 border-slate-600 bg-slate-900 transition"></div>
    <div id="dot-4" class="w-4 h-4 rounded-full border-2 border-slate-600 bg-slate-900 transition"></div>
  </div>

  <div id="pin-error" class="hidden text-center text-xs font-bold text-rose-400 mb-4">Invalid PIN. Try again.</div>

  <div class="grid grid-cols-3 gap-3 mb-4">
    <button type="button" onclick="pressPin('1')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">1</button>
    <button type="button" onclick="pressPin('2')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">2</button>
    <button type="button" onclick="pressPin('3')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">3</button>
    <button type="button" onclick="pressPin('4')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">4</button>
    <button type="button" onclick="pressPin('5')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">5</button>
    <button type="button" onclick="pressPin('6')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">6</button>
    <button type="button" onclick="pressPin('7')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">7</button>
    <button type="button" onclick="pressPin('8')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">8</button>
    <button type="button" onclick="pressPin('9')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">9</button>
    <button type="button" onclick="clearPin()" class="pin-btn py-4 rounded-xl bg-rose-950/50 hover:bg-rose-900/50 border border-rose-800/50 text-xs font-bold text-rose-300 uppercase">Clear</button>
    <button type="button" onclick="pressPin('0')" class="pin-btn py-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xl font-bold text-white">0</button>
    <button type="button" onclick="simulateBiometricLogin()" class="pin-btn py-4 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-600/50 text-[11px] font-bold text-emerald-300 uppercase">🪪 NFC / Bio</button>
  </div>
</div>

function freezeScreenLock() {
      if (!currentUser) return;
      isScreenFrozenLock = true;
      frozenTicketOwner = currentUser;
      frozenTicketBackup = JSON.parse(JSON.stringify(ticket));

      document.getElementById("locked-owner-label").textContent = currentUser.full_name;
      document.getElementById("locked-cart-banner").classList.toggle("hidden", frozenTicketBackup.length === 0);

      currentUser = null;
      reportsUnlockedApprover = null;
      isOwnerSkinTabUnlocked = false;
      syncOwnerSkinTabButtonLabel();
      currentActiveView = "lockscreen";
      closeTouchKeyboard();

      const nav = document.getElementById("main-nav");
      nav.classList.add("hidden");
      nav.classList.remove("flex");
      document.getElementById("active-staff-pill").classList.add("hidden");
      document.getElementById("active-staff-pill").classList.remove("flex");
      document.getElementById("page-mod-btn").classList.add("hidden");
      document.getElementById("page-barback-btn").classList.add("hidden");
      document.getElementById("delivery-stream-btn").classList.add("hidden");

      ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach(function(v) {
        const sec = document.getElementById("view-" + v);
        if (sec) sec.classList.add("hidden");
      });
      cancelGateStep2();
      document.getElementById("view-lockscreen").classList.remove("hidden");
      document.getElementById("ui-mode-badge").textContent = "FROZEN LOCK";
    }

    function fullLogoutTerminal(skipConfirm) {
      if (!skipConfirm && ticket.length > 0) {
        const ok = confirm("Unsent items are on the active check. Log out and discard unsent items? (Tap Cancel and use 🔒 Lock to preserve your check.)");
        if (!ok) return;
      }
      currentUser = null;
      reportsUnlockedApprover = null;
      isOwnerSkinTabUnlocked = false;
      syncOwnerSkinTabButtonLabel();
      currentActiveView = "lockscreen";
      isScreenFrozenLock = false;
      frozenTicketOwner = null;
      frozenTicketBackup = null;
      isOwnerSkinActive = false;
      activeOpenTabId = null;
      activeTableCode = "";
      activeOrderSource = "POS_TERMINAL";
      activeDiscountAmt = 0;
      activeDiscountPct = 0;
      ticket = [];
      closeTouchKeyboard();
      setAutoGratPct(0);
      setOrderMode("DINE_IN");
      setPaymentMethod("CARD");
      renderTicket();

      document.getElementById("locked-cart-banner").classList.add("hidden");
      const nav = document.getElementById("main-nav");
      nav.classList.add("hidden");
      nav.classList.remove("flex");
      const pill = document.getElementById("active-staff-pill");
      pill.classList.add("hidden");
      pill.classList.remove("flex");
      document.getElementById("page-mod-btn").classList.add("hidden");
      document.getElementById("page-barback-btn").classList.add("hidden");
      document.getElementById("delivery-stream-btn").classList.add("hidden");

      ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach(function(v) {
        const sec = document.getElementById("view-" + v);
        if (sec) sec.classList.add("hidden");
      });
      cancelGateStep2();
      document.getElementById("view-lockscreen").classList.remove("hidden");
      document.getElementById("ui-mode-badge").textContent = "LOCKED TERMINAL";
    }

    function lockTerminal() {
      fullLogoutTerminal(true);
    }

    // =========================================================================
    // EXECUTIVE PIN GATE FOR REPORTS, MOD RED BOOK & LOCKED 👑 OWNER'S SKIN TAB
    // =========================================================================
    function syncOwnerSkinTabButtonLabel() {
      const btn = document.getElementById("cat-btn-OWNER_SKIN");
      if (!btn) return;
      btn.textContent = (isOwnerSkinTabUnlocked || (currentUser && isUserReportsAuthorized(currentUser)))
        ? "👑 OWNER'S SKIN 🔓"
        : "👑 OWNER'S SKIN 🔒";
    }

    function relockOwnerSkinIfTemporary() {
      if (!currentUser || !isUserReportsAuthorized(currentUser)) {
        isOwnerSkinTabUnlocked = false;
        isOwnerSkinActive = false;
        const banner = document.getElementById("owner-skin-banner");
        if (banner) banner.classList.add("hidden");
        if (activeMenuCategory === "OWNER_SKIN") setMenuCategory("ALL");
      }
      syncOwnerSkinTabButtonLabel();
    }

    function openExecutivePinModal(targetMode, eyebrow, title, desc) {
      pendingExecGateTarget = targetMode;
      document.getElementById("exec-gate-eyebrow").textContent = eyebrow || "House Governance Gate";
      document.getElementById("exec-gate-title").textContent = title || "🔒 Executive PIN Required";
      document.getElementById("exec-gate-desc").innerHTML = desc || 'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN.';
      const inp = document.getElementById("reports-gate-pin-input");
      const err = document.getElementById("reports-gate-pin-error");
      if (inp) inp.value = "";
      if (err) err.classList.add("hidden");
      document.getElementById("reports-pin-gate-modal").classList.remove("hidden");
    }

    function handleOwnerSkinTabTap() {
      if ((currentUser && isUserReportsAuthorized(currentUser)) || isOwnerSkinTabUnlocked) {
        isOwnerSkinTabUnlocked = true;
        syncOwnerSkinTabButtonLabel();
        setMenuCategory("OWNER_SKIN");
        return;
      }
      openExecutivePinModal(
        "OWNER_SKIN_TAB",
        "VIP & Off-Menu Comp Vault",
        "👑 Unlock Owner's Skin Tab",
        'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> PIN to unlock Owner\'s Skin for this check (auto-relocks on send/close).'
      );
    }

    function openRedBookGate() {
      if (currentUser && isUserReportsAuthorized(currentUser)) {
        reportsUnlockedApprover = currentUser;
        switchTab("redbook");
        return;
      }
      openExecutivePinModal(
        "redbook",
        "MOD Shift Intelligence",
        "📕 Unlock MOD Red Book",
        'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN to view or log Red Book shift entries.'
      );
    }

    function openReportsTabGate() {
      if (currentUser && isUserReportsAuthorized(currentUser)) {
        reportsUnlockedApprover = currentUser;
        switchTab("reports");
        return;
      }
      openExecutivePinModal(
        "reports",
        "House Financials Gate",
        "🔒 Executive PIN Required",
        'Enter a <strong class="text-emerald-400">Manager</strong>, <strong class="text-sky-400">Admin</strong>, or <strong class="rehg-gold">Owner</strong> 4-digit PIN to access Reports & Z-Tape.'
      );
    }

    function closeReportsPinGateModal() {
      document.getElementById("reports-pin-gate-modal").classList.add("hidden");
    }

    function confirmReportsPinGate() {
      const pinVal = String(document.getElementById("reports-gate-pin-input").value || "").trim();
      let approver = staffList.find(function(s) {
        return String(s.pin_code) === pinVal && s.is_active !== false && s.active !== false && isUserReportsAuthorized(s);
      });
      if (!approver && pinVal === "2424") {
        approver = { id: null, full_name: "Michael Ricks (Master Override)", role: "Owner", role_tier: "Owner" };
      }
      if (!approver) {
        document.getElementById("reports-gate-pin-error").classList.remove("hidden");
        showCarbonToast("🔒 Access Denied: Manager, Admin, or Owner PIN required.", "error");
        return;
      }

      closeReportsPinGateModal();
      if (pendingExecGateTarget === "OWNER_SKIN_TAB") {
        isOwnerSkinTabUnlocked = true;
        isOwnerSkinActive = true;
        document.getElementById("owner-skin-banner").classList.remove("hidden");
        syncOwnerSkinTabButtonLabel();
        setMenuCategory("OWNER_SKIN");
        renderTicket();
        showCarbonToast("👑 Owner's Skin unlocked for active check by " + approver.full_name, "ok");
        return;
      }

      reportsUnlockedApprover = approver;
      switchTab(pendingExecGateTarget || "reports");
      showCarbonToast("🔓 Unlocked by " + approver.full_name, "ok");
    }

    function switchTab(tabName) {
      if (tabName === "kds" && !canViewKdsTab()) {
  showCarbonToast("🔒 KDS tab is restricted to Kitchen, Service Bar & Prep/Management screens.", "warn");
  return;
}
      if ((tabName === "reports" || tabName === "redbook") && !(currentUser && isUserReportsAuthorized(currentUser)) && !reportsUnlockedApprover) {
        if (tabName === "redbook") openRedBookGate();
        else openReportsTabGate();
        return;
      }
      if (tabName !== "reports" && tabName !== "redbook" && currentUser && !isUserReportsAuthorized(currentUser)) {
        reportsUnlockedApprover = null;
      }
      currentActiveView = tabName;
      resetIdleTimer();
      closeTouchKeyboard();
      ["terminal", "timeclock", "kds", "redbook", "reports", "loader", "engines"].forEach(function(v) {
        const sec = document.getElementById("view-" + v);
        if (sec) sec.classList.toggle("hidden", v !== tabName);
        const btn = document.getElementById("tab-" + v);
        if (btn) {
          btn.classList.toggle("bg-sky-500", v === tabName);
          btn.classList.toggle("text-slate-950", v === tabName);
          btn.classList.toggle("bg-slate-900", v !== tabName);
          if (v === "reports") btn.classList.toggle("text-emerald-300", v !== tabName);
          else if (v === "redbook") btn.classList.toggle("text-rose-300", v !== tabName);
          else if (v === "engines") btn.classList.toggle("text-amber-300", v !== tabName);
          else btn.classList.toggle("text-slate-300", v !== tabName);
        }
      });
      if (tabName === "kds") loadPrepTickets();
      if (tabName === "timeclock") loadTimeclockAndAudits();
      if (tabName === "loader") {
        updateVaultCounts();
        refreshModifierDropdowns();
        renderAdminModifierGroupsList();
        renderAdminMenuList();
        renderAdminStaffList();
        renderHouseAccountsUi();
        renderGiftCardsVault();
      }
      if (tabName === "engines") loadExecutionEngines();
      if (tabName === "redbook") {
        const rbDate = document.getElementById("rb-business-date");
        if (rbDate && !rbDate.value) rbDate.value = toLocalIsoDateStr(new Date());
        loadRedBookLogs();
      }
      if (tabName === "reports") {
        if (!reportWindowStartIso || !reportWindowEndIso) {
          setReportDatePreset("TODAY");
        } else {
          refreshCarbonReports();
        }
      }
    }
 '<div class="font-bold text-white">' + escHtml(s.full_name) + (inactive ? ' <span class="text-[10px] text-rose-400 font-black uppercase ml-1">(INACTIVE)</span>' : '') + '</div>' +
            '<div class="text-[11px] text-slate-400">' + escHtml(getNormalizedRole(s)) + (s.custom_title ? " • " + escHtml(s.custom_title) : "") + " • " + fmt(s.hourly_rate || 0) + '/hr' + (s.phone ? " • " + escHtml(s.phone) : "") + '</div>' +
          '</div>' +
         function openEditStaffModal(staffId) {
      if (!isCurrentUserMgmt()) return showCarbonToast("Owner / Manager permission required.", "error");
      const st = staffList.find(function(s) { return String(s.id) === String(staffId); });
      if (!st) return;
      document.getElementById("edit-staff-id").value = st.id;
      document.getElementById("edit-staff-name").value = st.full_name || "";
      document.getElementById("edit-staff-tier").value = getNormalizedRole(st);
      document.getElementById("edit-staff-title").value = st.custom_title || "";
      document.getElementById("edit-staff-pin").value = String(st.pin_code || "");
      document.getElementById("edit-staff-rate").value = Number(st.hourly_rate || 0).toFixed(2);
      document.getElementById("edit-staff-phone").value = st.phone || "";
      const inactive = st.is_active === false || st.active === false;
      const togBtn = document.getElementById("edit-staff-toggle-active-btn");
      if (togBtn) {
        togBtn.textContent = inactive ? "✓ Reactivate PIN" : "Deactivate PIN";
        togBtn.className = inactive
          ? "py-2.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 font-bold text-xs uppercase"
          : "py-2.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 font-bold text-xs uppercase";
      }
      document.getElementById("edit-staff-modal").classList.remove("hidden");
    }

    function closeEditStaffModal() {
      document.getElementById("edit-staff-modal").classList.add("hidden");
    }

    async function commitStaffMemberEdit() {
      if (!isCurrentUserMgmt()) return;
      const staffId = document.getElementById("edit-staff-id").value;
      const full_name = document.getElementById("edit-staff-name").value.trim();
      const role_tier = document.getElementById("edit-staff-tier").value;
      const custom_title = document.getElementById("edit-staff-title").value.trim();
      const pin_code = document.getElementById("edit-staff-pin").value.trim();
      const hourly_rate = parseFloat(document.getElementById("edit-staff-rate").value || "0") || 0;
      const phone = document.getElementById("edit-staff-phone").value.trim();

      if (!full_name || pin_code.length !== 4) return showCarbonToast("Enter a valid Full Name and 4-digit PIN.", "warn");
      const dup = staffList.find(function(s) { return String(s.id) !== String(staffId) && String(s.pin_code) === pin_code; });
      if (dup) return showCarbonToast("PIN " + pin_code + " is already assigned to " + dup.full_name + ".", "error");

      const updates = {
        full_name: full_name,
        role: role_tier,
        role_tier: role_tier,
        custom_title: custom_title,
        pin_code: pin_code,
        hourly_rate: hourly_rate,
        phone: phone
      };
              function isUserReportsAuthorized(user) {
      if (!user) return false;
      const r = getNormalizedRole(user).toUpperCase();
      return REPORT_EXECUTIVE_TIERS.includes(r) || r === "MOD";
    }
              async function loginStaff(user, fastResume) {
      currentUser = user;
      reportsUnlockedApprover = isUserReportsAuthorized(user) ? user : null;
      isOwnerSkinTabUnlocked = isUserReportsAuthorized(user);
      syncOwnerSkinTabButtonLabel();
      resetIdleTimer();
                        async function sealNightlyZTapeAndDispatch() {
      const sealer = reportsUnlockedApprover || (currentUser && isUserReportsAuthorized(currentUser) ? currentUser : null);
      if (!sealer) {
        openReportsTabGate();
        return;
      }
      await refreshCarbonReports();
      const s = latestReportSnapshot;
      if (!s) return;
                                 const _slice1OrigIsReportsAuth = isUserReportsAuthorized;
    isUserReportsAuthorized = function(user) {
      if (isInstallerSessionActive) return true;
      if (!user) return false;
      return getNormalizedRole(user).toUpperCase() === "INSTALLER" || _slice1OrigIsReportsAuth(user);
    };
                                const staffOpts = staffList.filter(function(s) { return s.is_active !== false && isSalesRingAuthorized(s); })
        .map(function(s) { return '<option value="' + s.id + '">' + escHtml(s.full_name) + '</option>'; }).join("");
          
    function isSalesRingAuthorized(user) {
      if (!user) return false;
      const r = getNormalizedRole(user).toUpperCase();
      return SALES_RING_ROLES.some(function(allowed) { return r === allowed || r.indexOf(allowed) !== -1; });
    }
             async function loadTimeclockAndAudits() {
      if (!currentUser) return;
      const recoveredShift = await fetchActiveShiftForUser(currentUser);
      if (recoveredShift) {
        activeShiftRecord = recoveredShift;
      } else if (!activeShiftRecord || activeShiftRecord.id !== "OWNER-AUTO") {
        activeShiftRecord = null;
      }  
                    async function clockInStaff() {
      if (!currentUser) return showCarbonToast("Log in first.", "warn");
      const existing = await fetchActiveShiftForUser(currentUser);
      if (existing) {
        activeShiftRecord = existing;
        updateShiftBadge();
        return showCarbonToast("You are already clocked in!", "warn");
      }
                                if (res && res.error) return showCarbonToast("Clock-in error: " + res.error.message, "error");
      activeShiftRecord = (res && res.data) || await fetchActiveShiftForUser(currentUser);
      await loadTimeclockAndAudits();
      showCarbonToast("✅ " + currentUser.full_name + " clocked in!", "ok");
    }
 <!-- LEVEL 1: UNIVERSAL PUNCH CLOCK -->
        <div class="space-y-2">
          <div class="grid grid-cols-2 gap-2.5">
            <button id="gate-punch-in-btn" onclick="gateClockIn()" class="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition">
              ▶ Clock In Now
            </button>
            <button id="gate-punch-out-btn" onclick="gateClockOut()" class="py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition">
              ⏹ Clock Out
            </button>
          </div>
          <div id="gate-cash-tip-wrap" class="hidden items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs">
            <span class="text-slate-400 font-bold">Declare Cash Tips ($):</span>
            <input id="gate-declare-cash" type="number" min="0" step="0.01" placeholder="0.00" class="no-touch-kb w-24 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-right text-white font-bold" />
          </div>
        </div>
                           syncSlice1ScopeUi();
        await confirmEnterSalesRegister(false);
        showCarbonToast("🛠️ INSTALLER MODE (PIN 1985) active for " + VENUE_CODE, "warn");
        return;
      }
                                const _cp2OrigLoginStaff = loginStaff;
    loginStaff = async function(user, fastResume) {
      await _cp2OrigLoginStaff(user, fastResume);
      syncKdsTabVisibility();
      mountInstallerStudioPanel();
      syncInstallerStudioVisibility();
      ensureModChatRealtime();
      loadLiveModChatFeed();
      if (String(terminalStationId || "").toUpperCase().indexOf("KDS") !== -1) {
        switchTab("kds");
      }
