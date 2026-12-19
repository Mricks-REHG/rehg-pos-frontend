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
