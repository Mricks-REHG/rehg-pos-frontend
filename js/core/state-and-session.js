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
   const tier = getNormalizedRole(user);
      const tierUpper = tier.toUpperCase();
      document.getElementById("staff-name-display").textContent = user.full_name;
      document.getElementById("staff-role-display").textContent = tier + (user.custom_title ? " • " + user.custom_title : "");

      ["tab-terminal", "tab-kds", "tab-loader", "tab-engines", "mode-ownerskin"].forEach(function(id) {
        const el = document.getElementById(id);
        if (el) el.classList.add("hidden");
      });
            if (projected > cap) {
          const isOwnerNow = currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER";
          if (!isOwnerNow) {
            const ovPin = prompt(
              "🛑 MONTHLY ALLOWANCE EXCEEDED (" + acct.client_name + ")\n" +
              "Remaining Cap: " + fmt(Math.max(0, cap - spent)) + " | Check Total: " + fmt(totals.total) + "\n\n" +
              "Enter Owner 4-Digit PIN (or Master 2424) to override monthly cap:"
            );
            if (ovPin === null) return;
            const okOwner = String(ovPin).trim() === "2424" || staffList.some(function(s) {
              return String(s.pin_code) === String(ovPin).trim() && getNormalizedRole(s).toUpperCase() === "OWNER";
            });
            if (!okOwner) return showCarbonToast("🔒 Charge blocked: Exceeds monthly House Account cap.", "error");
          }
        }

      const res = await safeInsertWithColumnFallback("timeclock_shifts", {
        venue_id: VENUE_ID,
        staff_id: currentUser.id,
        staff_name: currentUser.full_name,
        role_tier: getNormalizedRole(currentUser),
        staff_role: getNormalizedRole(currentUser),
        pin_code: String(currentUser.pin_code || ""),
        station_id: terminalStationId,
        hourly_rate: Number(currentUser.hourly_rate || 0),
        clock_in: new Date().toISOString(),
        status: "ACTIVE"
      });
  let approverName = typeof currentUser !== "undefined" && currentUser && currentUser.full_name ? currentUser.full_name : "Staff";
  let approverTier = typeof currentUser !== "undefined" && currentUser && typeof getNormalizedRole === "function"
    ? getNormalizedRole(currentUser)
    : "Staff";
    if (mgr) {
      approverName = mgr.full_name;
      approverTier = typeof getNormalizedRole === "function" ? getNormalizedRole(mgr) : (mgr.role_tier || "Manager");
    }
  }
                            function canEditCarbonReportMatrix() {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) return true;
  if (typeof currentUser !== "undefined" && currentUser && typeof getNormalizedRole === "function") {
    const r = String(getNormalizedRole(currentUser) || "").toUpperCase();
    if (r === "OWNER" || r === "INSTALLER") return true;
  }
  return false;
}
    const _slice1OrigIsMgmt = isCurrentUserMgmt;
    isCurrentUserMgmt = function() {
      if (isInstallerSessionActive) return true;
      if (!currentUser) return false;
      return getNormalizedRole(currentUser).toUpperCase() === "INSTALLER" || _slice1OrigIsMgmt();
    };
                                canViewKdsTab = function() {
      const stU = String(terminalStationId || "").toUpperCase();
      if (stU.indexOf("KDS") !== -1) return true;
      if (isInstallerSessionActive) return true;
      if (currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER") return true;
      return false;
    };
  async function createAndSwitchClientVenue() {
      if (!isInstallerSessionActive && !(currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER")) return;
      const rawSlug = String((document.getElementById("inst-new-slug") || {}).value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
      const rawName = String((document.getElementById("inst-new-name") || {}).value || "").trim();
      if (!rawSlug || !rawName) return showCarbonToast("Enter both New Client Slug and Display Name.", "warn");

      const existingRes = await db.from("venues").select("*").eq("slug", rawSlug).maybeSingle();
      let vRow = existingRes && existingRes.data ? existingRes.data : null;
      if (!vRow) {
        const ins = await safeInsertWithColumnFallback("venues", {
          name: rawName,
          slug: rawSlug,
          daily_special_text: "Welcome to " + rawName,
          eod_purge_time: "05:00",
          floor_layout: DEFAULT_FLOOR_SECTIONS,
          is_active: true
        });
        if (ins && ins.error) return showCarbonToast("Venue create error: " + ins.error.message, "error");
        vRow = ins && ins.data ? ins.data : null;
      }
      if (vRow && vRow.id) {
        localStorage.setItem("carbon_pos_venue_uuid_" + rawSlug, vRow.id);
        await db.from("venue_entitlements").upsert({ venue_id: vRow.id, ingestion_source: "CARBON_POS_LIVE" }, { onConflict: "venue_id" });
      }
      localStorage.setItem("carbon_pos_venue_code", rawSlug);
      window.location.search = "?v=" + encodeURIComponent(rawSlug);
    }
 async function saveInstallerVenueStudio() {
      if (!isInstallerSessionActive && !(currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER")) {
        return showCarbonToast("🔒 Installer (1985) or Owner PIN required.", "error");
      }
      const vName = String((document.getElementById("inst-venue-name") || {}).value || "").trim() || VENUE_CODE;
      const purgeHm = String((document.getElementById("inst-purge-time") || {}).value || "05:00").slice(0, 5);
      const barTgt = parseFloat((document.getElementById("inst-bar-target") || {}).value || "14") || 14;
      const foodTgt = parseFloat((document.getElementById("inst-food-target") || {}).value || "22") || 22;
      const rawFloor = String((document.getElementById("inst-floor-lines") || {}).value || "").trim();

      const parsedFloor = rawFloor.split(/\r?\n/).map(function(line) {
        const parts = line.split("|");
        if (parts.length < 2) return null;
        const zone = parts[0].trim();
        const seats = parts.slice(1).join("|").split(",").map(function(s) { return s.trim(); }).filter(Boolean);
        return (zone && seats.length) ? { zone: zone, seats: seats } : null;
      }).filter(Boolean);

      const nextLayout = parsedFloor.length ? parsedFloor : DEFAULT_FLOOR_SECTIONS;
      localStorage.setItem("carbon_eod_purge_" + VENUE_CODE, purgeHm);

      await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
        name: vName,
        logo_url: logoUrl,
        screensaver_url: logoUrl,
        eod_purge_time: purgeHm,
        target_pour_cost_pct: barTgt,
        target_food_cost_pct: foodTgt,
        floor_layout: nextLayout,
        updated_at: new Date().toISOString()
      });
       function canRunSlice1Wipe() {
      if (isInstallerSessionActive) return true;
      if (currentUser && getNormalizedRole(currentUser).toUpperCase() === "OWNER") return true;
      if (reportsUnlockedApprover && getNormalizedRole(reportsUnlockedApprover).toUpperCase() === "OWNER") return true;
      return false;
    }
  const _cp2OrigSetStation = setTerminalStationId;
    setTerminalStationId = function(val) {
      if (currentUser && !isCurrentUserMgmt() && !isInstallerSessionActive) {
        const sel = document.getElementById("terminal-station-select");
        if (sel) sel.value = terminalStationId;
        pendingStationTargetVal = val;
        openExecutivePinModal(
          "CHANGE_STATION",
          "Terminal Station Lock",
          "🔒 Manager / Installer PIN Required",
          "Frontline staff cannot switch terminal well or KDS display bindings. Enter Manager, Owner, or Installer PIN."
        );
        return;
      }
      _cp2OrigSetStation(val);
      syncKdsTabVisibility();
      if (String(val || "").toUpperCase().indexOf("KDS") !== -1 && currentUser) {
        switchTab("kds");
      }
    };
       async function promptNewMenuSubgroup(catSelectId, subSelectId) {
      if (!isCurrentUserMgmt()) return showCarbonToast("🔒 Manager / Owner / Installer required.", "error");
      const raw = prompt("Enter new Menu Sub-Group name (e.g. APPS, DESSERTS, HOOKAH, MOCKTAILS):");
      if (!raw || !raw.trim()) return;
      const clean = raw.trim().toUpperCase();
      const catEl = document.getElementById(catSelectId);
      const parentDept = (catEl && (catEl.value === "FOOD" || catEl.value === "KITCHEN")) ? "KITCHEN" : (catEl && catEl.value === "NA_BEV" ? "NA_BEV" : "BAR");
      await createMenuSubgroup(clean, parentDept);
      syncSubCatOptionsForForm("add-item-cat", "add-item-subcat", clean);
      syncSubCatOptionsForForm("modal-edit-cat", "modal-edit-subcat", clean);
      renderSubCategoryPills();
    }
    const _cp2OrigRenderGrid = renderMenuGrid;
    renderMenuGrid = function() {
      _cp2OrigRenderGrid();
      const grid = document.getElementById("menu-grid");
      if (!grid || activeMenuCategory === "FLOOR_MAP") return;
      if (isCurrentUserMgmt() || isInstallerSessionActive) {
        const addTile = document.createElement("button");
        addTile.type = "button";
        addTile.onclick = function() {
          switchTab("loader");
          const inp = document.getElementById("add-item-name");
          if (inp) { inp.scrollIntoView({ behavior: "smooth", block: "center" }); inp.focus(); }
        };
        addTile.className = "p-4 rounded-xl bg-emerald-950/25 hover:bg-emerald-900/30 border border-dashed border-emerald-500/50 text-left transition flex flex-col justify-between";
        addTile.innerHTML = '<div><div class="text-[10px] font-black uppercase text-emerald-400">MANAGER / INSTALLER</div>' +
          '<div class="text-sm font-black text-white mt-1">➕ Add Menu Button</div></div>' +
          '<div class="mt-3 text-[11px] font-bold text-slate-400">Open Quick-Add & Sub-Groups →</div>';
        grid.appendChild(addTile);
      }
    };
      if (currentUser && isCurrentUserMgmt()) {
        const goUpgrade = confirm(
          "🔒 INTERNAL TEAM COMM HUB & SHIFT PUSH (UPGRADE)\n\n" +
          "Real-time terminal-to-MOD messaging, Barback well paging, KDS alerts & clocked-in phone push notifications are not active on this venue plan.\n\n" +
          "Open the Carbon Upgrade Checkout page now?"
        );
        if (goUpgrade) {
          window.open(formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.PORTAL), "_blank");
        }
        return;
      }
      showCarbonToast("🔒 Team Communication Hub is an upgrade and is not enabled for this venue.", "warn");
    }
                             if (isCurrentUserMgmt()) {
        document.getElementById("tab-loader").classList.remove("hidden");
        document.getElementById("tab-engines").classList.remove("hidden");
      }
      if (tierUpper === "OWNER") {
        document.getElementById("mode-ownerskin").classList.remove("hidden");
      }

      if (!fastResume) {
        if (tierUpper === "SERVER" || tierUpper.indexOf("BOTTLE") !== -1) {
          setServiceMode("TABLE_SERVICE");
          badge.textContent = "TABLE SERVICE UI";
        } else {
          setServiceMode("FAST_BAR");
          badge.textContent = tierUpper === "OWNER" ? "OWNER FULL-BOAT ACCESS" : "CARBON SPEED TERMINAL";
        }
      }
                             async function saveVenueAlertSettings() {
      if (!isCurrentUserMgmt()) return showCarbonToast("Owner / Manager required.", "error");
      const webhookVal = document.getElementById("alert-webhook").value.trim();
      const gasRelayVal = (document.getElementById("alert-gas-relay") || {}).value || "";
      const modPhonesVal = document.getElementById("alert-mod-phone").value.trim();
      const ownerPhoneVal = document.getElementById("alert-phones").value.trim();
      const emailsVal = document.getElementById("alert-emails").value.trim();
      const payload = {
        venue_id: VENUE_ID,
        hourly_pulse_enabled: document.getElementById("alert-pulse-enabled").checked,
        active_window_start: document.getElementById("alert-win-start").value + ":00",
        active_window_end: document.getElementById("alert-win-end").value + ":00",
        single_override_limit: parseFloat(document.getElementById("alert-single-limit").value || "50") || 50,
        shift_override_ceiling: parseFloat(document.getElementById("alert-shift-ceiling").value || "250") || 250,
        alert_channel: document.getElementById("alert-channel").value,
        mod_phone: modPhonesVal,
        mod_phone_numbers: modPhonesVal,
        barback_phone: document.getElementById("alert-barback-phone").value.trim(),
        owner_phone: ownerPhoneVal,
        recipient_phones: ownerPhoneVal,
        recipient_emails: emailsVal,
        z_report_emails: emailsVal,
        sms_webhook_url: webhookVal,
        webhook_url: webhookVal,
        gas_relay_url: gasRelayVal.trim(),
        payment_gateway_mode: document.getElementById("cfg-payment-gateway-mode").value,
        stripe_publishable_key: document.getElementById("cfg-stripe-pub-key").value.trim(),
        custom_bank_gateway_url: document.getElementById("cfg-custom-bank-url").value.trim(),
        custom_merchant_terminal_id: document.getElementById("cfg-custom-terminal-id").value.trim(),
        updated_at: new Date().toISOString()
      };
      const { data, error } = await db.from("venue_alert_settings").upsert(payload, { onConflict: "venue_id" }).select().maybeSingle();
      if (error) {
        await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, payload);
      } else if (data) {
        venueAlertSettings = data;
      }
      venueAlertSettings = Object.assign({}, venueAlertSettings || {}, payload);
      syncZReportRecipientsFromSettings();
      showCarbonToast("✅ Shift SMS phones, GAS Relay, Z-Report Emails & Gateway saved!", "ok");
    }
                            
      if (activeClosedChecksTab === "VAULT") {
        const authed = Boolean(
          (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) ||
          reportsUnlockedApprover ||
          (currentUser && isUserReportsAuthorized(currentUser))
        );
        if (!authed) {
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
                  
    const _cp2OrigConfirmGate = confirmReportsPinGate;
    confirmReportsPinGate = function() {
      const target = pendingExecGateTarget;
      const pinVal = String((document.getElementById("reports-gate-pin-input") || {}).value || "").trim();
      if (target === "STAFF_SHIFT_CASHOUT" || target === "CHANGE_STATION") {
        const okExec = pinVal === "2424" || pinVal === "1985" || staffList.some(function(s) {
          return String(s.pin_code) === pinVal && s.is_active !== false && s.active !== false && isUserReportsAuthorized(s);
        });
        if (!okExec) {
          document.getElementById("reports-gate-pin-error").classList.remove("hidden");
          return showCarbonToast("🔒 Manager, Owner, or Installer PIN required.", "error");
        }
           // =========================================================================
    // ON-SCREEN CARBON TOUCH POP-UP KEYBOARD CONTROLLER & OS BOOTSTRAP
    // =========================================================================
    let activeTouchInputEl = null;
    let touchShiftUpper = false;

    function updateTouchKbButtonLabel() {
      const btn = document.getElementById("touch-kb-toggle");
      if (!btn) return;
      btn.textContent = touchKeyboardEnabled ? "⌨️ Touch KB: ON" : "⌨️ Touch KB: OFF";
      btn.className = touchKeyboardEnabled
        ? "px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition"
        : "px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-slate-500 border border-slate-700 transition";
    }

    function toggleTouchKeyboardMode() {
      touchKeyboardEnabled = !touchKeyboardEnabled;
      localStorage.setItem("carbon_touch_kb", touchKeyboardEnabled ? "ON" : "OFF");
      updateTouchKbButtonLabel();
      if (!touchKeyboardEnabled) closeTouchKeyboard();
    }

    function renderTouchKeyboardKeys(isNumericOnly) {
      const wrap = document.getElementById("touch-kb-keys");
      if (!wrap) return;

      if (isNumericOnly) {
        const numRows = [["7", "8", "9"], ["4", "5", "6"], ["1", "2", "3"], [".", "0", "⌫"]];
        wrap.innerHTML = '<div class="max-w-xs mx-auto grid grid-cols-3 gap-1.5">' +
          numRows.flat().map(function(k) {
            return '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'' + k + '\')" class="touch-key py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-base font-black text-white">' + k + '</button>';
          }).join("") +
          '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'CLR\')" class="col-span-3 touch-key py-2 rounded-xl bg-rose-950/60 border border-rose-700/50 text-xs font-bold text-rose-300 uppercase">Clear Field</button>' +
        '</div>';
        return;
      }

      const rows = [
        ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", ":", "@"],
        ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
        ["a", "s", "d", "f", "g", "h", "j", "k", "l", ","],
        ["⇧", "z", "x", "c", "v", "b", "n", "m", "-", "/", "⌫"]
      ];

      wrap.innerHTML = rows.map(function(row) {
        return '<div class="flex justify-center gap-1 sm:gap-1.5">' +
          row.map(function(k) {
            const disp = (k.length === 1 && /[a-z]/.test(k) && touchShiftUpper) ? k.toUpperCase() : k;
            const wide = (k === "⇧" || k === "⌫") ? "px-3.5 bg-slate-800" : "flex-1 max-w-[64px] bg-slate-900";
            return '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'' + disp.replace(/'/g, "\\'") + '\')" class="touch-key py-2.5 rounded-lg hover:bg-slate-700 border border-slate-700 text-xs sm:text-sm font-bold text-white ' + wide + '">' + disp + '</button>';
          }).join("") +
        '</div>';
      }).join("") +
      '<div class="flex justify-center gap-1.5 pt-0.5">' +
        '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'CLR\')" class="touch-key px-4 py-2 rounded-lg bg-rose-950/60 border border-rose-700/50 text-xs font-bold text-rose-300">CLR</button>' +
        '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'SPACE\')" class="touch-key flex-1 max-w-md py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300">SPACE</button>' +
        '<button type="button" onmousedown="event.preventDefault();tapTouchKey(\'ENTER\')" class="touch-key px-5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black uppercase">Enter ↵</button>' +
      '</div>';
    }

    function tapTouchKey(key) {
      if (!activeTouchInputEl) return;
      if (key === "⇧") {
        touchShiftUpper = !touchShiftUpper;
        renderTouchKeyboardKeys(false);
        return;
      }
      let cur = String(activeTouchInputEl.value || "");
      if (key === "⌫") cur = cur.slice(0, -1);
      else if (key === "CLR") cur = "";
      else if (key === "SPACE") cur += " ";
      else if (key === "ENTER") {
        if (activeTouchInputEl.tagName === "TEXTAREA") cur += "\n";
        else { closeTouchKeyboard(); return; }
      } else {
        const maxL = activeTouchInputEl.maxLength;
        if (maxL > 0 && cur.length >= maxL) return;
        cur += key;
      }
      activeTouchInputEl.value = cur;
      document.getElementById("touch-kb-mirror").value = activeTouchInputEl.type === "password" ? "•".repeat(cur.length) : cur;
      activeTouchInputEl.dispatchEvent(new Event("input", { bubbles: true }));
      activeTouchInputEl.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function closeTouchKeyboard() {
      activeTouchInputEl = null;
      document.getElementById("carbon-touch-keyboard").classList.add("hidden");
    }

    document.addEventListener("focusin", function(e) {
      if (!touchKeyboardEnabled) return;
      const t = e.target;
      if (!t || (t.tagName !== "INPUT" && t.tagName !== "TEXTAREA")) return;
      if (t.readOnly || t.disabled || t.classList.contains("no-touch-kb")) return;
      if (t.type === "file" || t.type === "checkbox" || t.type === "radio" || t.type === "hidden" || t.type === "time" || t.type === "date") return;
      if (t.id === "touch-kb-mirror") return;

      activeTouchInputEl = t;
      const isNum = t.type === "number" || t.id === "add-staff-pin" || t.id === "edit-staff-pin" || t.id === "override-pin-input" || t.id === "reports-gate-pin-input" || t.id === "no-sale-pin" || t.id === "cc-manual-cvv";
      document.getElementById("touch-kb-field-label").textContent = t.placeholder || t.id || "Input";
      const cur = String(t.value || "");
      document.getElementById("touch-kb-mirror").value = t.type === "password" ? "•".repeat(cur.length) : cur;
      renderTouchKeyboardKeys(isNum);
      document.getElementById("carbon-touch-keyboard").classList.remove("hidden");
    });
 <!-- DELIVERY STREAM, PAGING CONTROLS, IDLE TIMER, TRUE LOCK VS. LOG OUT & DB STATUS -->
    <div class="flex flex-wrap items-center gap-2">
      <button onclick="openDeliveryStreamModal()" id="delivery-stream-btn" class="hidden px-2.5 py-1.5 rounded-lg text-xs font-bold bg-orange-500/15 text-orange-300 border border-orange-500/40 hover:bg-orange-500/25 transition">
        🛵 Delivery Stream <span id="delivery-live-badge" class="ml-1 px-1.5 py-0.5 rounded bg-orange-500 text-slate-950 text-[10px] font-black">0</span>
      </button>
      <button onclick="openBarbackPageModal()" id="page-barback-btn" class="hidden px-2.5 py-1.5 rounded-lg text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 transition">
        🧊 Page Barback / Supplies
      </button>
      <button onclick="openModPageModal()" id="page-mod-btn" class="hidden px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 transition">
        📟 Page MOD
      </button>
      <button onclick="toggleTouchKeyboardMode()" id="touch-kb-toggle" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 transition" title="Toggle On-Screen Touch Pop-Up Keyboard">
        ⌨️ Touch KB: ON
      </button>

      <div id="active-staff-pill" class="hidden items-center gap-2 bg-slate-900 border border-slate-700 px-3 py-1.5 rounded-lg">
        <div class="text-right">
          <div id="staff-name-display" class="text-xs font-bold text-white">--</div>
          <div class="flex items-center justify-end gap-1.5">
            <span id="staff-role-display" class="text-[10px] font-semibold text-emerald-400 uppercase">--</span>
            <span id="idle-countdown-badge" class="text-[9px] font-mono text-slate-400">2:00</span>
          </div>
        </div>
        <button onclick="freezeScreenLock()" class="ml-1.5 px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-bold" title="Freeze screen behind PIN while keeping unsent check items intact">
          🔒 Lock
        </button>
        <button onclick="fullLogoutTerminal()" class="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30 text-[11px] font-bold" title="Full register session exit">
          🚪 Log Out
        </button>
      </div>

      <div id="db-status-badge" class="px-3 py-1.5 rounded-full text-xs font-bold bg-slate-900 border border-slate-700 text-slate-400">
        ⏳ CONNECTING...
      </div>
    </div>
  </header>
            <!-- MODAL 8: ON-SCREEN CARBON TOUCH POP-UP QWERTY + NUMERIC KEYBOARD -->
  <div id="carbon-touch-keyboard" class="hidden fixed inset-x-0 bottom-0 z-[120] bg-slate-950/98 border-t-2 border-emerald-500/60 p-3 shadow-[0_-20px_50px_rgba(0,0,0,0.9)] select-none">
    <div class="max-w-4xl mx-auto space-y-2">
      <div class="flex items-center justify-between gap-3 pb-1">
        <div class="flex items-center gap-2 text-xs">
          <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px] uppercase">Carbon Touch Keyboard</span>
          <span id="touch-kb-field-label" class="text-slate-400 font-mono text-[11px] truncate max-w-xs">Input</span>
        </div>
        <div class="flex items-center gap-2">
          <input id="touch-kb-mirror" type="text" readonly class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1 text-xs font-mono text-white w-56 sm:w-72" />
          <button onclick="closeTouchKeyboard()" class="px-3.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs uppercase">Done ✕</button>
        </div>
      </div>
      <div id="touch-kb-keys" class="space-y-1.5"></div>
    </div>
  </div>
             function syncSlice1ScopeUi() {
      const scopeText = VENUE_CODE + " • " + VENUE_ID;
      const lockScope = document.getElementById("lockscreen-venue-scope");
      const cutVenue = document.getElementById("slice1-active-venue-id");
      const lockBadge = document.getElementById("lockscreen-installer-badge");
      const hdrBadge = document.getElementById("ui-mode-badge");
      const modeBadge = document.getElementById("slice1-mode-badge");

      if (lockScope) lockScope.textContent = scopeText;
      if (cutVenue) cutVenue.textContent = scopeText;

      const trainingFlag = Boolean(isInstallerSessionActive || (venueRecord && venueRecord.is_training));
      if (lockBadge) lockBadge.classList.toggle("hidden", !isInstallerSessionActive);

      if (isInstallerSessionActive && hdrBadge) {
        hdrBadge.textContent = "INSTALLER MODE • " + VENUE_CODE;
        hdrBadge.className = "ml-2 px-2.5 py-0.5 text-[10px] font-black uppercase rounded bg-amber-500/20 text-amber-300 border border-amber-500/60";
      }
      if (modeBadge) {
        modeBadge.textContent = trainingFlag ? "INSTALLER / TRAINING MODE" : "LIVE MODE";
        modeBadge.className = trainingFlag
          ? "px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[10px] font-black uppercase"
          : "px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase";
      }
    }
           // --- CHECKPOINT 2 & 3 FINAL RELEASE: ROLE LOCKS, INSTALLER STUDIO (1985), INTERNAL COMM HUB, 2D VIP FLOOR PLAN & Z-TAPE RELAY ---
    let pendingStationTargetVal = "";
    let vipReservationsList = [];
    let floorViewRenderMode = "AUTO";
    let ringSyncDebounceTimer = null;

    // 1. Fix 1985 Installer privilege leak & reset #ui-mode-badge cleanly on lockscreen
    const _cp3OrigSyncSlice1Ui = syncSlice1ScopeUi;
    syncSlice1ScopeUi = function() {
      _cp3OrigSyncSlice1Ui();
      const hdrBadge = document.getElementById("ui-mode-badge");
      if (!isInstallerSessionActive && !currentUser && hdrBadge) {
        hdrBadge.textContent = isScreenFrozenLock ? "FROZEN LOCK" : "LOCKED TERMINAL";
        hdrBadge.className = "ml-2 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30";
      }
      syncInstallerStudioVisibility();
    };

    const _cp2OrigVerifyPin = verifyPin;
    verifyPin = async function(pin) {
      const cleanPin = String(pin || "").trim();
      if (cleanPin !== "1985") {
        isInstallerSessionActive = false;
        activeTrainingSessionId = "";
        syncSlice1ScopeUi();
      }
     

    const _cp2OrigFullLogout = fullLogoutTerminal;
    fullLogoutTerminal = function(skipConfirm) {
      isInstallerSessionActive = false;
      activeTrainingSessionId = "";
      _cp2OrigFullLogout(skipConfirm);
      syncSlice1ScopeUi();
      applyDynamicVenueLogo();
    };
   

    const _slice1OrigVerifyPin = verifyPin;
    verifyPin = async function(pin) {
      const cleanPin = String(pin || "").trim();
      if (cleanPin === "1985") {
        enteredPin = "";
        updatePinDots();
        isInstallerSessionActive = true;
        activeTrainingSessionId = "TRN-" + VENUE_CODE + "-" + Date.now();
        gatePendingUser = {
          id: null,
          full_name: "Installer (1985)",
          role: "Installer",
          role_tier: "Installer",
          pin_code: "1985",
          hourly_rate: 0
        };
        gatePendingShift = {
          id: "INSTALLER-SHIFT",
          clock_in: new Date().toISOString(),
          status: "ACTIVE",
          cc_tips: 0
        };
        await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
          is_training: true,
          training_session_id: activeTrainingSessionId,
          updated_at: new Date().toISOString()
        });

      if (cleanPin === "2424") {
        isInstallerSessionActive = false;
        activeTrainingSessionId = "";
      }
      return await _slice1OrigVerifyPin(cleanPin);
    };
         function getSelectedWipeScopes() {
      return [
        "wipe-scope-orders",
        "wipe-scope-shifts",
        "wipe-scope-menu",
        "wipe-scope-staff",
        "wipe-scope-inv-audit",
        "wipe-scope-chat"
      ].map(function(id) {
        const el = document.getElementById(id);
        return (el && el.checked) ? el.value : null;
      }).filter(Boolean);
    }
        

    async function executeSelectedWipeAndReset() {
      const scopes = getSelectedWipeScopes();
      const goLive = Boolean((document.getElementById("wipe-switch-live-mode") || {}).checked);
      await runSlice1WipeScopes(scopes, goLive);
    }
 async function runSlice1WipeScopes(scopes, switchToLive) {
      if (!canRunSlice1Wipe()) {
        return showCarbonToast("🔒 Wipe & Reset requires Installer PIN 1985 or Owner PIN.", "error");
      }
      if (!VENUE_ID) {
        return showCarbonToast("Active venue_id scope missing.", "error");
      }
      const confirmEl = document.getElementById("wipe-reset-confirm-input");
      const typed = String((confirmEl && confirmEl.value) || "").trim().toUpperCase();
      if (typed !== "RESET") {
        return showCarbonToast("Type RESET in the confirmation box first.", "warn");
      }
      if (!scopes || !scopes.length) {
        return showCarbonToast("Select at least one data scope to wipe.", "warn");
      }

      const wipeTableForActiveVenue = async function(tbl) {
        try {
          const { error } = await db.from(tbl).delete().eq("venue_id", VENUE_ID);
          if (error) console.warn("Wipe warning (" + tbl + "):", error.message);
        } catch (_) {}
      };
        const allScopes = ["ORDERS_CHECKS", "SHIFTS", "MENU_MODS", "STAFF_SCHEDULES", "INV_REDBOOK_AUDIT", "MOD_CHAT_ALERTS"];
      await runSlice1WipeScopes(allScopes, true);
    }
        <button type="button" onclick="executeSelectedWipeAndReset()" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase">
          🗑️ Wipe Selected Scopes
        </button>
           async function executeFullTrainingWipeAndGoLive() {
      const confirmEl = document.getElementById("wipe-reset-confirm-input");
      if (confirmEl && !String(confirmEl.value || "").trim()) {
        confirmEl.value = "RESET";
      }
      <button type="button" onclick="executeFullTrainingWipeAndGoLive()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition">
          🚀 Full Training Wipe & Go Live
        </button>
      </div>
                <!-- DAILY SPECIAL, STATION WELL SELECTOR & 86 TICKER BAR -->
  <div class="bg-gradient-to-r from-slate-900 via-emerald-950/30 to-slate-900 border-b border-slate-800 px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
    <div class="flex items-center gap-3">
      <span class="px-2 py-0.5 rounded bg-rehg-gold text-slate-950 font-black text-[10px] uppercase">Daily Special</span>
      <span id="daily-special-banner" class="text-slate-200 font-medium">Loading venue special...</span>
    </div>
    <div class="flex flex-wrap items-center gap-4">
      <div class="flex items-center gap-1.5">
        <span class="text-sky-400 font-bold uppercase text-[10px]">Terminal Well / Station:</span>
        <select id="terminal-station-select" onchange="setTerminalStationId(this.value)" class="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-[11px] font-bold text-white">
          <option value="MAIN_BAR_WELL_1">Main Bar Well #1</option>
          <option value="MAIN_BAR_WELL_2">Main Bar Well #2</option>
          <option value="SERVICE_VIP_WELL">Service & VIP Well</option>
          <option value="FLOOR_POS_1">Floor Dining POS #1</option>
          <option value="PATIO_BAR">Patio Express Bar</option>
          <option value="KITCHEN_KDS_DISPLAY">🍳 Kitchen KDS Screen (BOH)</option>
          <option value="SERVICE_BAR_KDS_DISPLAY">🍸 Service Bar KDS Screen</option>
        </select>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-rose-400 font-bold uppercase text-[10px]">86'd Board:</span>
        <span id="eighty-six-ticker" class="text-slate-400">All items in stock</span>
      </div>
    </div>
  </div>
                // --- SLICE 1: INSTALLER MODE (PIN 1985) + WIPE & RESET + GO-LIVE CUTOVER ---
    let isInstallerSessionActive = false;
    let activeTrainingSessionId = "";

 

    const _slice1OrigSafeInsert = safeInsertWithColumnFallback;
    safeInsertWithColumnFallback = async function(tableName, payloadObj) {
      const row = Object.assign({}, payloadObj);
      if (isInstallerSessionActive && !Object.prototype.hasOwnProperty.call(row, "is_training")) {
        row.is_training = true;
        row.training_session_id = activeTrainingSessionId || ("TRN-" + VENUE_CODE);
      }
      return await _slice1OrigSafeInsert(tableName, row);
    };

      if (scopes.includes("SHIFTS")) {
        await wipeTableForActiveVenue("timeclock_shifts");
        activeShiftRecord = null;
      }

      if (scopes.includes("MENU_MODS")) {
        await wipeTableForActiveVenue("modifier_groups");
        await wipeTableForActiveVenue("menu_items");
        menuItems = [];
        modifierGroups = [];
      }

      if (scopes.includes("STAFF_SCHEDULES")) {
        await wipeTableForActiveVenue("venue_labor_schedules");
        await wipeTableForActiveVenue("staff_users");
        staffList = [];
      }

      if (scopes.includes("INV_REDBOOK_AUDIT")) {
        await wipeTableForActiveVenue("inventory_depletion_log");
        await wipeTableForActiveVenue("liquor_inventory");
        await wipeTableForActiveVenue("food_inventory");
        await wipeTableForActiveVenue("dry_goods_inventory");
        await wipeTableForActiveVenue("mod_red_book_logs");
        await wipeTableForActiveVenue("governance_audits");
        await wipeTableForActiveVenue("eod_reports");
        shiftNoSaleCount = 0;
        localStorage.setItem("carbon_shift_nosale_" + VENUE_CODE, "0");
        updateNoSaleBadge();
      }

      if (scopes.includes("MOD_CHAT_ALERTS")) {
        await wipeTableForActiveVenue("mod_chat_messages");
        await wipeTableForActiveVenue("floor_pages_log");
        await wipeTableForActiveVenue("owner_alert_dispatches");
        floorPagesList = [];
      }

      if (switchToLive) {
        isInstallerSessionActive = false;
        activeTrainingSessionId = "";
        await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
          is_training: false,
          training_session_id: "",
          next_check_number: 1001,
          updated_at: new Date().toISOString()
        });
        if (venueRecord) {
          venueRecord.is_training = false;
          venueRecord.training_session_id = "";
        }
      }
   const { error } = await safeInsertWithColumnFallback("menu_items", payload);
      if (error) return showCarbonToast("Error adding item: " + error.message, "error");
      await emitCarbonSuiteSyncEvent("MENU_ITEM_CREATED", payload);

    // =========================================================================
    // PILLAR 4: EXECUTION ENGINES, MULTI-EMAIL Z-REPORT RECIPIENTS & GAS RELAY
    // =========================================================================
    function toggleGatewayConfigFields() {
      const mode = document.getElementById("cfg-payment-gateway-mode").value;
      const stripeRow = document.getElementById("gateway-stripe-fields");
      const bankRow = document.getElementById("gateway-ownerbank-fields");
      if (stripeRow) stripeRow.classList.toggle("hidden", mode === "OWNER_BANK_MERCHANT");
      if (bankRow) bankRow.classList.toggle("hidden", mode !== "OWNER_BANK_MERCHANT");
    }
                const _metricMap = {
    total_revenue: totalRevenue,
    gross_sales: grossSales,
    net_sales: netSales,
    tax_collected: taxCollected,
    gratuity_total: gratuityTotal,
    service_fee_total: serviceFeeTotal,
    closed_checks: Array.isArray(closedMine) ? closedMine.length : 0,
    guest_count: guestCount,
    comps_total: compsTotal,
    voids_total: voidsTotal,
    no_sales_count: noSalesCount,
    paid_ins: paidIns,
    paid_outs: paidOuts,
    cash_collected: cashCollected,
    credit_cards_collected: creditCardsCollected,
    cc_tips_entered: ccTipsEntered,
    cash_due_to_house: cashDueToHouse
  };

      const zones2dHtml = activeSections.map(function(sec, zIdx) {
        const isBarZone = zIdx === 0 || String(sec.zone || "").toUpperCase().indexOf("BAR") !== -1;
        const isVipZone = String(sec.zone || "").toUpperCase().indexOf("VIP") !== -1 || String(sec.zone || "").toUpperCase().indexOf("BOOTH") !== -1;
        const zoneShellCls = isVipZone
          ? "rounded-2xl border-2 border-purple-500/50 bg-gradient-to-br from-purple-950/30 via-slate-950 to-slate-950 p-4"
          : (isBarZone
              ? "rounded-2xl border-2 border-sky-500/40 bg-slate-950/95 p-4"
              : "rounded-2xl border border-emerald-500/30 bg-slate-950/80 p-4");

        const gridCols = isBarZone ? "grid-cols-5 sm:grid-cols-10" : (isVipZone ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" : "grid-cols-2 sm:grid-cols-4");

        const nodes = (sec.seats || []).map(function(seatObj) {
          const seatName = typeof seatObj === "string" ? seatObj : (seatObj.name || "Seat");
          const minSpend = (typeof seatObj === "object" && seatObj.min_spend) ? Number(seatObj.min_spend) : (isVipZone ? 500 : 0);
          const matchingTab = openTabsList.find(function(t) {
            return (t.tab_name || "").toLowerCase().indexOf(seatName.toLowerCase()) === 0 ||
                   (t.table_code || "").toLowerCase() === seatName.toLowerCase();
          });
          const activeRes = !matchingTab && (vipReservationsList || []).find(function(r) {
            const st = String(r.status || "CONFIRMED").toUpperCase();
            if (st === "SEATED" || st === "CANCELLED" || st === "COMPLETED") return false;
            const tbl = String(r.table_name || r.booth_name || r.table_code || "").toLowerCase();
            return tbl === seatName.toLowerCase();
          });

 
      const setVal = function(id, v) { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
      setVal("inst-venue-name", (venueRecord && venueRecord.name) || VENUE_CODE);
      setVal("inst-purge-time", String((venueRecord && venueRecord.eod_purge_time) || localStorage.getItem("carbon_eod_purge_" + VENUE_CODE) || "05:00").slice(0, 5));
      setVal("inst-bar-target", Number((venueRecord && venueRecord.target_pour_cost_pct) || 14));
      setVal("inst-food-target", Number((venueRecord && venueRecord.target_food_cost_pct) || 22));
      setVal("inst-station-bind", terminalStationId);

      const e = venueEntitlements || {};
      const setChk = function(id, on) { const el = document.getElementById(id); if (el) el.checked = Boolean(on); };
      setChk("inst-ent-bar", e.bar_engine_enabled || e.bar_engine_active);
      setChk("inst-ent-kitchen", e.kitchen_engine_enabled || e.kitchen_engine_active);
      setChk("inst-ent-loss", e.loss_engine_enabled || e.loss_engine_active);
      setChk("inst-ent-feeder", e.feeder_engine_enabled || e.feeder_engine_active);
      setChk("inst-ent-portal", e.sovereign_portal_enabled || e.portal_active);
      setChk("inst-ent-push", e.mobile_push_enabled);

      const floorArea = document.getElementById("inst-floor-lines");
      if (floorArea) {
        const secs = (Array.isArray(floorSections) && floorSections.length) ? floorSections : DEFAULT_FLOOR_SECTIONS;
        floorArea.value = secs.map(function(s) {
          const names = (s.seats || []).map(function(x) { return typeof x === "string" ? x : x.name; }).join(", ");
          return s.zone + " | " + names;
        }).join("\n");
      }
    }

    function switchInstallerVenueSelect(slugVal) {
      const picker = document.getElementById("inst-venue-picker");
      if (!picker || !slugVal) return;
      const opt = picker.options[picker.selectedIndex];
      const uuid = opt ? opt.getAttribute("data-uuid") : "";
      if (uuid) localStorage.setItem("carbon_pos_venue_uuid_" + slugVal.toUpperCase(), uuid);
      localStorage.setItem("carbon_pos_venue_code", slugVal.toUpperCase());
      window.location.search = "?v=" + encodeURIComponent(slugVal.toUpperCase());
    }
