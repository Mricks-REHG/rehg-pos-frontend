<!-- VIEW 2: TIMECLOCK & AUTO-CLAIMED TIP DECLARATION -->
  <section id="view-timeclock" class="hidden flex-1 p-6 max-w-4xl w-full mx-auto space-y-6">
    <div class="titanium-panel rounded-2xl p-6 space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <span class="text-xs font-bold uppercase text-emerald-400">Pillar 3 Labor Governance</span>
          <h2 class="text-2xl font-black text-white">Shift Timeclock & Tip Declaration</h2>
          <p class="text-xs text-slate-400 mt-1">CC tips & auto-gratuity claim automatically on check close; declare cash tips at clock-out (0 open checks required)</p>
        </div>
        <div id="active-shift-badge" class="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300">
          Status: Off Shift
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
          <h3 class="text-xs font-black uppercase tracking-wider text-emerald-400">⏱️ Punch Clock</h3>
          <p id="shift-timer-label" class="text-xs text-slate-400">Tap below to start your paid shift on this terminal.</p>
          <button id="clock-in-btn" onclick="clockInStaff()" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition">▶ Clock In Now</button>
        </div>

        <div class="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
          <h3 class="text-xs font-black uppercase tracking-wider text-amber-400">💵 End-of-Shift Cash Tips & Auto-Claimed CC Tips</h3>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label class="block text-[10px] text-slate-400 mb-1 uppercase font-bold">Cash Tips ($)</label>
              <input id="declare-cash-tips" type="number" min="0" step="0.01" placeholder="0.00" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" />
            </div>
            <div>
              <label class="block text-[10px] text-emerald-400 mb-1 uppercase font-bold">Auto-Claimed CC + Grat</label>
              <input id="declare-cc-tips" type="number" step="0.01" value="0.00" readonly class="w-full bg-slate-900/60 border border-emerald-500/40 rounded-lg px-3 py-2 text-emerald-300 font-black cursor-not-allowed" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button id="staff-shift-report-btn" onclick="runStaffShiftCheckoutReport()" class="w-full py-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 font-black text-xs uppercase transition">🧾 My Shift Report</button>
            <button id="clock-out-btn" onclick="clockOutStaff()" class="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition">⏹ Declare Cash Tips & Clock Out</button>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div class="titanium-panel rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-black uppercase tracking-wider text-white">📋 Recent Timeclock Shifts</h3>
        <div id="recent-shifts-list" class="space-y-2 text-xs"></div>
      </div>
      <div class="titanium-panel rounded-2xl p-5 space-y-3">
        <h3 class="text-sm font-black uppercase tracking-wider text-rose-400">🛡️ Manager Override & No-Sale Audit Log</h3>
        <div id="governance-audit-list" class="space-y-2 text-xs"></div>
      </div>
    </div>
  </section>
 async function clockOutStaff() {
      if (!currentUser) return showCarbonToast("Log in first.", "warn");
      if (await checkStaffOpenChecksBlocker(currentUser, "Clocking Out")) return;

      if (!activeShiftRecord || !activeShiftRecord.id || activeShiftRecord.id === "OWNER-AUTO") {
        activeShiftRecord = await fetchActiveShiftForUser(currentUser);
      }
      if (!activeShiftRecord || !activeShiftRecord.id) {
        return showCarbonToast("No active clock-in shift found for " + currentUser.full_name + ".", "warn");
      }

      const startMs = activeShiftRecord.clock_in ? new Date(activeShiftRecord.clock_in).getTime() : Date.now();
      const cash_tips = Math.max(0, parseFloat(document.getElementById("declare-cash-tips").value || "0"));
      const cc_tips = Number(activeShiftRecord.cc_tips || 0);
      const hrs = Math.max(0, (Date.now() - (isNaN(startMs) ? Date.now() : startMs)) / 3600000);
      const { error } = await safeUpdateWithColumnFallback("timeclock_shifts", "id", activeShiftRecord.id, {
        clock_out: new Date().toISOString(),
        hours_worked: Number(hrs.toFixed(2)),
        cash_tips: cash_tips,
        declared_cash_tips: cash_tips,
        cc_tips: cc_tips,
        status: "COMPLETED"
      });
      if (error) return showCarbonToast("Clock-out error: " + error.message, "error");
      document.getElementById("declare-cash-tips").value = "";
      activeShiftRecord = null;
      await loadTimeclockAndAudits();
      showCarbonToast("✅ Shift closed! Cash Tips: " + fmt(cash_tips) + " | Auto-Claimed CC Tips: " + fmt(cc_tips), "ok");
      fullLogoutTerminal(true);
    }

    // =========================================================================
    // LIVE MOD CELL PHONE SMS PAGING (MOD SELECT + GOVERNANCE AUDIT + GAS RELAY + NATIVE SMS:)
    // =========================================================================
    function getAvailableModTargets() {
      const mgrStaff = staffList.filter(function(s) {
        if (s.is_active === false || s.active === false) return false;
        const r = getNormalizedRole(s).toUpperCase();
        return (r === "MANAGER" || r === "MOD" || r === "ADMIN" || r === "OWNER") && s.phone;
      });
      const configuredPhones = String(
        (venueAlertSettings && (venueAlertSettings.mod_phone_numbers || venueAlertSettings.mod_phone || venueAlertSettings.owner_phone)) || ""
      ).split(",").map(function(p) { return p.trim(); }).filter(Boolean);

      const allPhones = [];
      mgrStaff.forEach(function(m) {
        const clean = String(m.phone || "").trim();
        if (clean && !allPhones.includes(clean)) allPhones.push(clean);
      });
      configuredPhones.forEach(function(p) {
        if (!allPhones.includes(p)) allPhones.push(p);
      });

      return { mgrStaff: mgrStaff, allPhones: allPhones };
    }

    function openModPageModal() {
      document.getElementById("page-mod-note").value = "";
      const sel = document.getElementById("page-mod-target-select");
      const info = getAvailableModTargets();
      if (sel) {
        let html = '<option value="ALL_MODS" data-phones="' + escHtml(info.allPhones.join(",")) + '">📲 All Active MODs / Configured Cells (' + (info.allPhones.length || 0) + ')</option>';
        info.mgrStaff.forEach(function(m) {
          html += '<option value="' + escHtml(m.full_name) + '" data-phones="' + escHtml(m.phone) + '">' +
            escHtml(m.full_name) + " (" + escHtml(getNormalizedRole(m)) + " • " + escHtml(m.phone) + ")</option>";
        });
        sel.innerHTML = html;
      }
      syncModNativeSmsHref();
      document.getElementById("page-mod-modal").classList.remove("hidden");
    }

    function syncModNativeSmsHref() {
      const link = document.getElementById("page-mod-native-sms-link");
      const sel = document.getElementById("page-mod-target-select");
      if (!link || !sel) return;
      const opt = sel.options[sel.selectedIndex];
      const phonesRaw = opt ? (opt.getAttribute("data-phones") || "") : "";
      const reason = (document.getElementById("page-mod-reason") || {}).value || "MOD Needed";
      const note = ((document.getElementById("page-mod-note") || {}).value || "").trim();
      const sender = currentUser ? currentUser.full_name : "POS Terminal";
      const bodyTxt = "[REHG CARBON • " + terminalStationId + "] " + sender + ": " + reason + (note ? " — " + note : "");
      const cleanList = phonesRaw.split(",").map(function(x) { return x.replace(/[^\d+]/g, ""); }).filter(Boolean);
      const isApple = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent || "");
      const sep = isApple ? "&body=" : "?body=";
      link.href = cleanList.length
        ? ("sms:" + cleanList[0] + sep + encodeURIComponent(bodyTxt))
        : ("sms:?body=" + encodeURIComponent(bodyTxt));
    }

    function openBarbackPageModal() {
      document.getElementById("barback-custom-text").value = "";
      document.getElementById("page-barback-modal").classList.remove("hidden");
    }

    async function logAndDispatchFloorPage(opts) {
      const sender = currentUser ? currentUser.full_name : "BOH / Floor Terminal";
      const senderRole = currentUser ? getNormalizedRole(currentUser) : "KDS";
      const modPhone = opts.override_phones || (venueAlertSettings && (venueAlertSettings.mod_phone_numbers || venueAlertSettings.mod_phone || venueAlertSettings.recipient_phones)) || "";
      const barbackPhone = (venueAlertSettings && venueAlertSettings.barback_phone) || "";
      const targetPhone = opts.target_role === "BARBACK_AND_MOD"
        ? [barbackPhone, modPhone].filter(Boolean).join(", ")
        : modPhone;

      const smsPayload = {
        event: "CARBON_FLOOR_SMS_PAGE",
        venue_id: VENUE_ID,
        venue_code: VENUE_CODE,
        station_id: opts.station_id || terminalStationId,
        sender_name: sender,
        target_role: opts.target_role || "MOD",
        target_phone: targetPhone,
        phone_numbers: String(targetPhone).split(",").map(function(x) { return x.trim(); }).filter(Boolean),
        reason_code: opts.reason_code,
        custom_msg: opts.custom_msg || "",
        timestamp: new Date().toISOString()
      };

      const sentWebhook = await dispatchWebhookIfConfigured(smsPayload);
      try {
        await db.functions.invoke("pos-alert-dispatch", { body: smsPayload });
      } catch (_) {}

      const row = {
        venue_id: VENUE_ID,
        page_type: opts.page_type || "MOD_PAGE",
        station_id: opts.station_id || terminalStationId,
        sender_name: sender,
        sender_role: senderRole,
        target_role: opts.target_role || "MOD",
        reason_code: opts.reason_code,
        custom_msg: opts.custom_msg || "",
        target_phone: targetPhone || "UNASSIGNED_IN_SETTINGS",
        sms_status: sentWebhook ? "SENT_RELAY" : (targetPhone ? "LOGGED_SMS_READY" : "IN_APP_ALERT"),
        severity: opts.severity || "HIGH",
        owner_feed_visible: Boolean(opts.owner_feed_visible)
      };

      const ins = await safeInsertWithColumnFallback("floor_pages_log", row);
      if (ins && ins.data) floorPagesList.unshift(ins.data);

      await safeInsertWithColumnFallback("governance_audits", {
        venue_id: VENUE_ID,
        audit_type: "MOD_SMS_PAGE",
        action_type: "MOD_SMS_PAGE",
        severity: opts.severity || "HIGH",
        staff_name: sender,
        approver_name: opts.target_role || "MOD",
        requested_by: sender,
        approved_by: opts.target_role || "MOD",
        reason: opts.reason_code,
        amount_affected: 0,
        summary: "📟 Page [" + (opts.station_id || terminalStationId) + "] " + sender + " -> " + (opts.target_role || "MOD") + ": " + opts.reason_code + (opts.custom_msg ? " (" + opts.custom_msg + ")" : "")
      });
    }

    async function dispatchModPage(fromNativeLink) {
      const sel = document.getElementById("page-mod-target-select");
      const opt = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex] : null;
      const targetWho = sel ? sel.value : "MOD";
      const phones = opt ? (opt.getAttribute("data-phones") || "") : "";
      const reason = document.getElementById("page-mod-reason").value;
      const note = document.getElementById("page-mod-note").value.trim();
      document.getElementById("page-mod-modal").classList.add("hidden");

      await logAndDispatchFloorPage({
        page_type: "MOD_PAGE",
        station_id: terminalStationId,
        target_role: targetWho,
        override_phones: phones,
        reason_code: reason,
        custom_msg: note,
        severity: reason === "VIP Priority" ? "CRITICAL" : "HIGH",
        owner_feed_visible: true
      });
      showCarbonToast("📟 MOD Paged (" + reason + ")" + (fromNativeLink ? " + Native SMS Opened!" : " via Relay & Audit Log!"), "ok");
    }

    async function pageManagerToKitchen() {
      await logAndDispatchFloorPage({
        page_type: "KITCHEN_KDS_PAGE",
        station_id: "KITCHEN_KDS_BOH",
        target_role: "MOD",
        reason_code: "MOD NEEDED IN KITCHEN IMMEDIATELY",
        custom_msg: "Dispatched from BOH Kitchen KDS Header",
        severity: "CRITICAL",
        owner_feed_visible: true
      });
      showCarbonToast("📟 Urgent SMS & Floor Page sent to Shift MOD from Kitchen KDS!", "ok");
    }

    async function dispatchBarbackSms(presetReason) {
      document.getElementById("page-barback-modal").classList.add("hidden");
      await logAndDispatchFloorPage({
        page_type: "BARBACK_SUPPLY_SMS",
        station_id: terminalStationId,
        target_role: "BARBACK_AND_MOD",
        reason_code: presetReason,
        custom_msg: "Well: " + terminalStationId,
        severity: "HIGH",
        owner_feed_visible: false
      });
      showCarbonToast("🧊 Dispatched '" + presetReason + "' [" + terminalStationId + "] to Barback + MOD SMS!", "ok");
    }

    async function dispatchBarbackCustom() {
      const txt = document.getElementById("barback-custom-text").value.trim();
      if (!txt) return showCarbonToast("Type what your bar well needs first.", "warn");
      document.getElementById("barback-custom-text").value = "";
      document.getElementById("page-barback-modal").classList.add("hidden");
      await logAndDispatchFloorPage({
        page_type: "BARBACK_SUPPLY_SMS",
        station_id: terminalStationId,
        target_role: "BARBACK_AND_MOD",
        reason_code: "WELL SUPPLY REQUEST",
        custom_msg: txt + " (Well: " + terminalStationId + ")",
        severity: "HIGH",
        owner_feed_visible: false
      });
      showCarbonToast("🧊 Sent '" + txt + "' [" + terminalStationId + "] to Barback + MOD SMS!", "ok");
    }

    async function runStaffShiftCheckoutReport() {
      if (!currentUser) return showCarbonToast("Log in first.", "warn");
      if (await checkStaffOpenChecksBlocker(currentUser, "Running Shift Report")) return;
      const sh = await fetchActiveShiftForUser(currentUser) || activeShiftRecord;
      const sinceIso = (sh && sh.clock_in) ? sh.clock_in : computeReportDateBounds("TODAY").start.toISOString();
      const allOrders = await fetchScopedOrFallback("orders", "created_at", false, 300);
      const normName = String(currentUser.full_name || "").trim().toLowerCase();
      const sinceMs = new Date(sinceIso).getTime();
      const mine = (allOrders || []).filter(function(o) {
        if (String(o.status || "").toUpperCase() !== "CLOSED") return false;
        const createdMs = o.created_at ? new Date(o.created_at).getTime() : Date.now();
        if (createdMs < sinceMs) return false;
        return (currentUser.id && o.staff_id === currentUser.id) || String(o.staff_name || "").trim().toLowerCase() === normName;
      });
      const net = mine.reduce(function(s, o) { return s + Number(o.subtotal || o.total_retail || 0); }, 0);
      const cashCollected = mine.filter(function(o) { return String(o.payment_method || "").toUpperCase() === "CASH"; })
        .reduce(function(s, o) { return s + Number(o.total_amount || 0); }, 0);
      const tips = mine.reduce(function(s, o) { return s + Number(o.cc_tip || o.tip_amount || 0) + Number(o.auto_grat || 0); }, 0);
      alert(
        "🧾 SHIFT CHECKOUT REPORT — " + currentUser.full_name + "\n\n" +
        "Open Checks Remaining: 0 ✓\n" +
        "Closed Checks: " + mine.length + "\n" +
        "Net Sales Rung: " + fmt(net) + "\n" +
        "Cash Collected Due House: " + fmt(cashCollected) + "\n" +
        "Auto-Claimed CC + Grat Tips: " + fmt(tips)
      );
    }
// --- CHUNK 3: TERMINAL SHIFT CASH-OUT, OPEN-CHECK BLOCKER & LIVE MOD CHAT ---
    let modChatFeedRows = [];
    let modChatChannelSub = null;

    async function triggerTerminalShiftCashOut() {
      if (!currentUser) return showCarbonToast("Log in first.", "warn");
      if (await checkStaffOpenChecksBlocker(currentUser, "Running Shift Cash-Out")) return;
      await runStaffShiftCheckoutReport();
    }

    const _c3OrigCheckOpenBlocker = checkStaffOpenChecksBlocker;
    checkStaffOpenChecksBlocker = async function(user, actionLabel) {
      if (!user) return false;
      const roleU = getNormalizedRole(user).trim().toUpperCase();
      const isBlockedRole = roleU === "SERVER" || roleU === "BARTENDER" || roleU === "BOTTLE GIRL" || roleU === "BOTTLE_GIRL";
      if (!isBlockedRole) return await _c3OrigCheckOpenBlocker(user, actionLabel);

      const openRows = await fetchScopedOrFallback("orders", "created_at", false, 300);
      const userIdStr = user.id != null ? String(user.id).trim().toLowerCase() : "";
      const userNameStr = String(user.full_name || "").trim().toLowerCase();

      const matchingOpen = (openRows || []).filter(function(o) {
        if (String(o.status || "").trim().toUpperCase() !== "OPEN") return false;
        const orderStaffId = o.staff_id != null ? String(o.staff_id).trim().toLowerCase() : "";
        const orderStaffName = String(o.staff_name || "").trim().toLowerCase();
        const matchById = Boolean(userIdStr && orderStaffId && orderStaffId === userIdStr);
        const matchByName = Boolean(userNameStr && orderStaffName && orderStaffName === userNameStr);
        return matchById || matchByName;
      });

      if (!matchingOpen.length) return false;

      const descEl = document.getElementById("open-checks-blocker-desc");
      const listEl = document.getElementById("open-checks-blocker-list");
      if (descEl) {
        descEl.textContent = (user.full_name || "Staff") + " (" + getNormalizedRole(user) + ") has " +
          matchingOpen.length + " OPEN check(s). Close or transfer all open checks before " + (actionLabel || "clocking out") + ":";
      }
      if (listEl) {
        listEl.innerHTML = matchingOpen.map(function(o) {
          const amt = Number(o.total_amount || o.subtotal || o.total_retail || 0);
          const chkTag = Number(o.check_number || 0) >= 1001 ? ("CHECK #" + Number(o.check_number) + " • ") : "";
          const tabLbl = o.tab_name || o.table_code || "Open Check";
          return '<div class="rounded-xl bg-slate-950 border border-rose-500/40 px-3 py-2 flex items-center justify-between">' +
            '<span class="font-black text-white">📌 ' + escHtml(chkTag + tabLbl) + '</span>' +
            '<span class="font-black text-amber-300">' + fmt(amt) + '</span>' +
          '</div>';
        }).join("");
      }
      document.getElementById("open-checks-blocker-modal").classList.remove("hidden");
      return true;
    };

    function applyModQuickChip(chipText) {
      const inp = document.getElementById("page-mod-note");
      if (inp) {
        inp.value = chipText;
        syncModNativeSmsHref();
      }
    }

    function isModLeadershipUser() {
      if (!currentUser) return false;
      const r = getNormalizedRole(currentUser).trim().toUpperCase();
      return r === "MOD" || r === "MANAGER" || r === "ADMIN" || r === "OWNER" || r === "INSTALLER";
    }

    async function loadLiveModChatFeed() {
      modChatFeedRows = await fetchScopedOrFallback("mod_chat_messages", "created_at", false, 40);
      renderLiveModChatFeed();
    }

    function renderLiveModChatFeed() {
      const box = document.getElementById("mod-chat-thread-list");
      if (!box) return;
      if (!modChatFeedRows.length) {
        box.innerHTML = '<div class="text-slate-500 text-center py-2">No live MOD chat messages yet for ' + escHtml(VENUE_CODE) + '.</div>';
        return;
      }
      box.innerHTML = modChatFeedRows.slice().reverse().map(function(m) {
        const tm = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        const crit = String(m.alert_level || "").toUpperCase() === "CRITICAL";
        return '<div class="rounded-lg border p-2.5 space-y-1 ' +
          (crit ? "border-rose-500/60 bg-rose-950/30" : "border-slate-800 bg-slate-900/80") + '">' +
          '<div class="flex items-center justify-between gap-2 text-[10px]">' +
            '<span class="font-black text-amber-300">' + escHtml(m.sender_name || "Staff") +
              ' <em class="text-slate-400">(' + escHtml(m.station_id || terminalStationId) + ')</em></span>' +
            '<span class="text-slate-400">' + escHtml(m.quick_action || m.alert_level || "") + (tm ? " • " + tm : "") + '</span>' +
          '</div>' +
          '<div class="text-xs text-white">' + escHtml(m.message_text || "") + '</div>' +
        '</div>';
      }).join("");
      box.scrollTop = box.scrollHeight;
    }

    function ensureModChatRealtime() {
      if (modChatChannelSub) return;
      modChatChannelSub = db.channel("carbon-mod-chat-live-" + VENUE_ID)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "mod_chat_messages" }, function(payload) {
          const row = payload.new;
          if (!row || (row.venue_id && String(row.venue_id) !== String(VENUE_ID))) return;
          if (!modChatFeedRows.some(function(x) { return x.id && x.id === row.id; })) {
            modChatFeedRows.unshift(row);
          }
          renderLiveModChatFeed();
          if (isModLeadershipUser()) {
            showCarbonToast("💬 MOD Chat [" + (row.station_id || "") + "] " + (row.sender_name || "Staff") + ": " + (row.message_text || ""), "warn");
          }
        })
        .subscribe();
    }

    const _c3OrigOpenModModal = openModPageModal;
    openModPageModal = async function() {
      _c3OrigOpenModModal();
      ensureModChatRealtime();
      await loadLiveModChatFeed();
    };

    const _c3OrigDispatchMod = dispatchModPage;
    dispatchModPage = async function(fromNativeLink) {
      const sel = document.getElementById("page-mod-target-select");
      const targetWho = sel ? sel.value : "ALL_MOD_MGMT";
      const reason = (document.getElementById("page-mod-reason") || {}).value || "MOD Alert";
      const note = ((document.getElementById("page-mod-note") || {}).value || "").trim();
      const sender = currentUser ? currentUser.full_name : "POS Terminal";
      const senderRole = currentUser ? getNormalizedRole(currentUser) : "Staff";
      const msgText = note || reason;

      await safeInsertWithColumnFallback("mod_chat_messages", {
        venue_id: VENUE_ID,
        sender_name: sender,
        sender_role: senderRole,
        station_id: terminalStationId,
        recipient_scope: targetWho === "ALL_MOD_MGMT" ? "ALL_MOD_MGMT" : "DIRECT_MOD",
        target_recipient: targetWho,
        quick_action: reason,
        message_text: msgText,
        alert_level: reason === "VIP Priority" ? "CRITICAL" : "HIGH"
      });

      await loadLiveModChatFeed();
      return await _c3OrigDispatchMod(fromNativeLink);
    };
openModPageModal = async function() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      _c3OrigOpenModModal();
      ensureModChatRealtime();
      await loadLiveModChatFeed();
    };
    let venueChatAllowedRoles = [];
    let venueChatAppLoginEnabled = true;

    function isUserAllowedInInternalChat(user) {
      if (!venueChatAppLoginEnabled) return false;
      if (!user) return false;
      const roleU = getNormalizedRole(user).toUpperCase();
      if (roleU === "OWNER" || roleU === "ADMIN" || roleU === "MANAGER" || roleU === "MOD") return true;
      if (!Array.isArray(venueChatAllowedRoles) || venueChatAllowedRoles.length === 0) return true;
      return venueChatAllowedRoles.map(function(r) { return String(r).toUpperCase(); }).includes(roleU);
    }

    function normalizeChatRowText(row) {
      return String((row && (row.message_text || row.message_body || row.custom_msg || row.reason_code)) || "").trim();
    }

    loadLiveModChatFeed = async function() {
      const raw = await fetchScopedOrFallback("mod_chat_messages", "created_at", false, 50);
      modChatFeedRows = (raw || []).map(function(r) {
        return Object.assign({}, r, { message_text: normalizeChatRowText(r) });
      });
      renderLiveModChatFeed();
    };

    renderLiveModChatFeed = function() {
      const box = document.getElementById("mod-chat-thread-list");
      if (!box) return;
      if (!isUserAllowedInInternalChat(currentUser)) {
        box.innerHTML = '<div class="text-amber-300 text-center py-2 font-bold">🔒 Internal Chat is not enabled for your role/app login on this venue.</div>';
        return;
      }
      if (!modChatFeedRows.length) {
        box.innerHTML = '<div class="text-slate-500 text-center py-2">No live internal messages yet for ' + escHtml(VENUE_CODE) + '.</div>';
        return;
      }
      box.innerHTML = modChatFeedRows.slice().reverse().map(function(m) {
        const tm = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        const isBot = String(m.sender_role || "").toUpperCase() === "CHAT_BOT";
        const crit = String(m.alert_level || "").toUpperCase() === "CRITICAL";
        return '<div class="rounded-lg border p-2.5 space-y-1 ' +
          (crit ? "border-rose-500/60 bg-rose-950/30" : (isBot ? "border-sky-500/40 bg-sky-950/25" : "border-slate-800 bg-slate-900/80")) + '">' +
          '<div class="flex items-center justify-between gap-2 text-[10px]">' +
            '<span class="font-black ' + (isBot ? "text-sky-300" : "text-amber-300") + '">' + escHtml(m.sender_name || "Staff") +
              ' <em class="text-slate-400">(' + escHtml(m.station_id || terminalStationId) + ')</em></span>' +
            '<span class="text-slate-400">' + escHtml(m.quick_action || m.alert_level || "") + (tm ? " • " + tm : "") + '</span>' +
          '</div>' +
          '<div class="text-xs text-white">' + escHtml(normalizeChatRowText(m)) + '</div>' +
        '</div>';
      }).join("");
      box.scrollTop = box.scrollHeight;
    };

    async function postChatBotReply(promptText) {
      const lower = String(promptText || "").toLowerCase();
      let reply = "🤖 Carbon Chat Bot: Message routed to active shift team (" + terminalStationId + ").";
      if (lower.indexOf("86") !== -1) {
        const list86 = (menuItems || []).filter(function(i) { return i.is_86d; }).map(function(i) { return i.name; });
        reply = "🤖 Carbon Chat Bot • Current 86'd Items: " + (list86.length ? list86.join(", ") : "None");
      } else if (lower.indexOf("open") !== -1 || lower.indexOf("tab") !== -1 || lower.indexOf("check") !== -1) {
        reply = "🤖 Carbon Chat Bot • Active Open Checks: " + (openTabsList ? openTabsList.length : 0);
      }
      await safeInsertWithColumnFallback("mod_chat_messages", {
        venue_id: VENUE_ID,
        sender_name: "Carbon Chat Bot",
        sender_role: "CHAT_BOT",
        station_id: terminalStationId,
        recipient_scope: "INTERNAL_SHIFT_HUB",
        target_recipient: "ALL",
        quick_action: "BOT_REPLY",
        message_text: reply,
        message_body: reply,
        alert_level: "NORMAL"
      });
      await loadLiveModChatFeed();
    }

    openBarbackPageModal = function() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      document.getElementById("barback-custom-text").value = "";
      document.getElementById("page-barback-modal").classList.remove("hidden");
    };

    async function sendInternalCommMessage(targetRole, reasonCode, customNote, severityLvl) {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      const sender = currentUser ? currentUser.full_name : "BOH / KDS Screen";
      const senderRole = currentUser ? getNormalizedRole(currentUser) : "KDS";
      const msgBody = customNote ? (reasonCode + " — " + customNote) : reasonCode;

      await safeInsertWithColumnFallback("mod_chat_messages", {
        venue_id: VENUE_ID,
        sender_name: sender,
        sender_role: senderRole,
        station_id: terminalStationId,
        recipient_scope: "INTERNAL_SHIFT_HUB",
        target_recipient: targetRole || "MOD",
        quick_action: reasonCode,
        message_text: msgBody,
        alert_level: severityLvl || "HIGH"
      });

      const pageRow = {
        venue_id: VENUE_ID,
        page_type: "INTERNAL_HUB_MSG",
        station_id: terminalStationId,
        sender_name: sender,
        sender_role: senderRole,
        target_role: targetRole || "MOD",
        reason_code: reasonCode,
        custom_msg: customNote || "",
        target_phone: "INTERNAL_IN_APP_ONLY",
        sms_status: "INTERNAL_HUB",
        severity: severityLvl || "HIGH",
        owner_feed_visible: true
      };
      const ins = await safeInsertWithColumnFallback("floor_pages_log", pageRow);
      if (ins && ins.data) floorPagesList.unshift(ins.data);
      await loadLiveModChatFeed();
    }

    dispatchModPage = async function() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      const sel = document.getElementById("page-mod-target-select");
      const targetWho = sel ? sel.value : "ALL_MODS";
      const reason = (document.getElementById("page-mod-reason") || {}).value || "MOD Assistance";
      const note = ((document.getElementById("page-mod-note") || {}).value || "").trim();
      document.getElementById("page-mod-note").value = "";
      await sendInternalCommMessage(targetWho, reason, note, reason === "VIP Priority" ? "CRITICAL" : "HIGH");
      showCarbonToast("💬 Sent internally to clocked-in MOD & Shift Hub!", "ok");
    };

    dispatchBarbackSms = async function(presetReason) {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      document.getElementById("page-barback-modal").classList.add("hidden");
      await sendInternalCommMessage("BARBACK_AND_MOD", presetReason, "Well: " + terminalStationId, "HIGH");
      showCarbonToast("🧊 Internal supply alert sent to clocked-in Barback & MOD [" + terminalStationId + "]!", "ok");
    };

    dispatchBarbackCustom = async function() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      const txt = ((document.getElementById("barback-custom-text") || {}).value || "").trim();
      if (!txt) return showCarbonToast("Type what your bar well needs first.", "warn");
      document.getElementById("barback-custom-text").value = "";
      document.getElementById("page-barback-modal").classList.add("hidden");
      await sendInternalCommMessage("BARBACK_AND_MOD", "WELL SUPPLY REQUEST", txt + " (Well: " + terminalStationId + ")", "HIGH");
      showCarbonToast("🧊 Internal request '" + txt + "' sent to Barback & MOD!", "ok");
    };

    pageManagerToKitchen = async function() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      await sendInternalCommMessage("MOD", "MOD NEEDED IN KITCHEN IMMEDIATELY", "Dispatched from Kitchen KDS", "CRITICAL");
      showCarbonToast("📟 Urgent internal alert flashed on all active MOD screens!", "ok");
    };

    ensureModChatRealtime = function() {
      if (modChatChannelSub) return;
      modChatChannelSub = db.channel("carbon-internal-comm-" + VENUE_ID)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "mod_chat_messages" }, function(payload) {
          if (!isCommHubUnlocked()) return;
          const row = payload.new;
          if (!row || (row.venue_id && String(row.venue_id) !== String(VENUE_ID))) return;
          if (!modChatFeedRows.some(function(x) { return x.id && x.id === row.id; })) {
            modChatFeedRows.unshift(row);
          }
          renderLiveModChatFeed();
          if (currentUser && activeShiftRecord) {
            playInternalHubChime();
            const headline = "💬 [" + (row.station_id || "HUB") + "] " + (row.sender_name || "Team") + ": " + (row.message_text || "");
            showCarbonToast(headline, String(row.alert_level || "").toUpperCase() === "CRITICAL" ? "error" : "warn");
            maybeFireMobileShiftPushNotification("REHG Carbon Shift Hub", headline);
          }
        })
        .subscribe();
    };
<!-- MODAL 5: BARTENDER-TO-BARBACK QUICK SMS & SUPPLIES DISPATCH -->
  <div id="page-barback-modal" class="hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="titanium-panel rounded-2xl max-w-md w-full p-6 space-y-4 border border-sky-500/50">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h3 class="text-lg font-black text-sky-400">🧊 Page Barback & MOD (Well Supplies)</h3>
          <p class="text-[11px] text-slate-400">Dispatches with exact Well/Station ID to Barback SMS + MOD SMS</p>
        </div>
        <button onclick="document.getElementById('page-barback-modal').classList.add('hidden')" class="text-slate-400 hover:text-white font-bold">✕</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-black">
        <button onclick="dispatchBarbackSms('Need Ice')" class="py-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-200">🧊 Need Ice</button>
        <button onclick="dispatchBarbackSms('Need Change (5s)')" class="py-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-200">💵 Need Change</button>
        <button onclick="dispatchBarbackSms('Need Glassware / Cups')" class="py-3 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/50 text-purple-200">🥃 Glassware/Cups</button>
      </div>
      <div class="flex gap-2 text-xs">
        <input id="barback-custom-text" type="text" placeholder="Quick-text (e.g. Need Tito's, Need Limes, Need Casamigos)..." class="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white" />
        <button onclick="dispatchBarbackCustom()" class="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black uppercase">Send</button>
      </div>
    </div>
  </div>
  const badge = document.getElementById("ui-mode-badge");
      await loadTimeclockAndAudits();
  if (typeof loadTimeclockAndAudits === "function") {
    await loadTimeclockAndAudits();
  }
   const autoClaimedTipTotal = ccTipVal + (activePaymentMethod !== "CASH" ? totals.autoGrat : 0);
      if (autoClaimedTipTotal > 0 && currentUser && activeShiftRecord && activeShiftRecord.id && activeShiftRecord.id !== "OWNER-AUTO") {
        const updatedCc = Number(activeShiftRecord.cc_tips || 0) + autoClaimedTipTotal;
        await safeUpdateWithColumnFallback("timeclock_shifts", "id", activeShiftRecord.id, { cc_tips: updatedCc });
        activeShiftRecord.cc_tips = updatedCc;
        updateShiftBadge();
      }
      updateShiftBadge();
  function updateShiftBadge() {
      const badge = document.getElementById("active-shift-badge");
      const timerLabel = document.getElementById("shift-timer-label");
      const ccBox = document.getElementById("declare-cc-tips");
      if (!badge) return;
      if (activeShiftRecord) {
        const started = activeShiftRecord.clock_in ? new Date(activeShiftRecord.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "LIVE";
        badge.textContent = "● Clocked In (" + started + ")";
        badge.className = "px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-xs font-black text-emerald-300";
        if (timerLabel) timerLabel.textContent = "Active shift started at " + started + " @ " + fmt(activeShiftRecord.hourly_rate) + "/hr.";
        if (ccBox) ccBox.value = Number(activeShiftRecord.cc_tips || 0).toFixed(2);
      } else {
        badge.textContent = "Status: Off Shift";
        badge.className = "px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300";
        if (timerLabel) timerLabel.textContent = "Tap below to start your paid shift on this terminal.";
        if (ccBox) ccBox.value = "0.00";
      }
    }
 // 3. Lock Shift Cash-Out & Shift Report behind Manager/Owner PIN (while checking Open Checks first)
    const _cp2OrigStaffShiftReport = runStaffShiftCheckoutReport;
    runStaffShiftCheckoutReport = async function(bypassPinGate) {
      if (!currentUser) return showCarbonToast("Log in first.", "warn");
      if (await checkStaffOpenChecksBlocker(currentUser, "Running Shift Cash-Out")) return;
      if (!bypassPinGate && !isCurrentUserMgmt() && !isInstallerSessionActive) {
        openExecutivePinModal(
          "STAFF_SHIFT_CASHOUT",
          "Shift Checkout Governance",
          "🔒 Manager PIN Required for Shift Cash-Out",
          "Ask a Manager, MOD, or Owner to enter their 4-digit PIN to run " + escHtml(currentUser.full_name) + "'s Shift Cash-Out."
        );
        return;
      }
      return await _cp2OrigStaffShiftReport();
    };

    triggerTerminalShiftCashOut = async function() {
      await runStaffShiftCheckoutReport(false);
    };
async function printShiftCashOutThermalReport() {
      if (!currentUser) return;
      const sh = await fetchActiveShiftForUser(currentUser) || activeShiftRecord;
      const sinceIso = (sh && sh.clock_in) ? sh.clock_in : computeReportDateBounds("TODAY").start.toISOString();
      const sinceMs = new Date(sinceIso).getTime();
      const normName = String(currentUser.full_name || "").trim().toLowerCase();

      const [allOrders, allAudits] = await Promise.all([
        fetchScopedOrFallback("orders", "created_at", false, 400),
        fetchScopedOrFallback("governance_audits", "created_at", false, 300)
      ]);

      const closedMine = (allOrders || []).filter(function(o) {
        if (String(o.status || "").trim().toUpperCase() !== "CLOSED") return false;
        const tMs = o.created_at ? new Date(o.created_at).getTime() : Date.now();
        if (!isNaN(sinceMs) && tMs < sinceMs) return false;
        return (currentUser.id && o.staff_id === currentUser.id) || String(o.staff_name || "").trim().toLowerCase() === normName;
      });

      const shiftAudits = (allAudits || []).filter(function(a) {
        const tMs = a.created_at ? new Date(a.created_at).getTime() : Date.now();
        if (!isNaN(sinceMs) && tMs < sinceMs) return false;
        const req = String(a.requested_by || a.staff_name || "").trim().toLowerCase();
        const app = String(a.approved_by || a.approver_name || "").trim().toLowerCase();
        return req === normName || app === normName || isCurrentUserMgmt();
      });

      let grossSales = 0, netSales = 0, taxCollected = 0, ccTipsEntered = 0, gratuityTotal = 0, serviceFeesTotal = 0;
      let foodSales = 0, barSales = 0, bottleServiceSales = 0, hookahSales = 0;
      let cashCollected = 0, creditCardsCollected = 0, guestCount = 0;

      closedMine.forEach(function(o) {
        const items = Array.isArray(o.items) ? o.items.filter(function(i) { return !i.voided; }) : [];
        const lineGross = items.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
        const ordGross = Number(o.gross_subtotal || lineGross || o.subtotal || o.total_retail || 0);
        const ordNet = Number(o.subtotal || o.total_retail || Math.max(0, ordGross - Number(o.discount_amount || 0)));
        const ordTax = Number(o.tax || o.tax_amount || 0);
        const ordTip = Number(o.cc_tip || o.tip_amount || 0);
        const ordGrat = Number(o.auto_grat || 0);
        const ordFee = Number(o.service_fee || 0);
        const ordGuests = Number(o.guest_count_stated || o.guest_count || 1) || 1;

        grossSales += ordGross;
        netSales += ordNet;
        taxCollected += ordTax;
        ccTipsEntered += ordTip;
        gratuityTotal += ordGrat;
        serviceFeesTotal += ordFee;
        guestCount += ordGuests;

        items.forEach(function(it) {
          const amt = Number(it.price || 0) * Number(it.qty || 1);
          const catU = String(it.category || "").toUpperCase();
          const nameU = String(it.name || "").toUpperCase();
          if (catU.indexOf("HOOKAH") !== -1 || nameU.indexOf("HOOKAH") !== -1) {
            hookahSales += amt;
          } else if (catU.indexOf("VIP") !== -1 || nameU.indexOf("BOTTLE") !== -1) {
            bottleServiceSales += amt;
            barSales += amt;
          } else if (isFoodMenuItem(it)) {
            foodSales += amt;
          } else {
            barSales += amt;
          }
        });

        const pm = String(o.payment_method || "CARD").toUpperCase();
        const totPaid = Number(o.total_amount || (ordNet + ordTax + ordGrat + ordFee));
        if (pm === "CASH") {
          cashCollected += totPaid;
        } else if (pm === "SPLIT" && Array.isArray(o.split_payments)) {
          o.split_payments.forEach(function(sp) {
            if (String(sp.tender || "").toUpperCase() === "CASH") cashCollected += Number(sp.amount || 0);
            else creditCardsCollected += Number(sp.amount || 0);
          });
        } else if (pm === "CARD" || pm === "CREDIT" || pm === "DEBIT") {
          creditCardsCollected += totPaid;
        }
      });

      let paidOuts = 0, paidIns = 0, compsTotal = 0, voidsTotal = 0, noSalesCount = 0;
      shiftAudits.forEach(function(a) {
        const act = String(a.action_type || a.audit_type || "").toUpperCase();
        const amt = Math.abs(Number(a.amount_affected || a.amount || 0));
        if (act === "CASH_PAID_OUT") paidOuts += amt;
        else if (act === "CASH_PAID_IN") paidIns += amt;
        else if (act === "COMP_DISC") compsTotal += amt;
        else if (act === "VOID_TICKET" || act === "VOID_ITEM") voidsTotal += amt;
        else if (act === "NO_SALE") noSalesCount += 1;
      });
      if (noSalesCount === 0 && shiftNoSaleCount > 0) noSalesCount = shiftNoSaleCount;

      const totalRevenue = Number((netSales + taxCollected + gratuityTotal + serviceFeesTotal + paidIns).toFixed(2));
      const cashDueToHouse = Number((cashCollected + paidIns - paidOuts).toFixed(2));

  const _matrixCfg = getCarbonReportMatrixConfig();
  const _customCatTotals = {};
  (_matrixCfg.customCategories || []).forEach(function(c) {
    if (c && c.enabled !== false) _customCatTotals[c.id] = 0;
  });
  if (Array.isArray(closedMine) && (_matrixCfg.customCategories || []).length) {
    closedMine.forEach(function(o) {
      const items = Array.isArray(o.items) ? o.items.filter(function(i) { return !i.voided; }) : [];
      items.forEach(function(it) {
        const amt = Number(it.price || 0) * Number(it.qty || 1);
        const hay = (String(it.category || "") + " " + String(it.name || "")).toUpperCase();
        (_matrixCfg.customCategories || []).forEach(function(c) {
          if (c && c.enabled !== false && c.matchToken && hay.indexOf(String(c.matchToken).toUpperCase()) !== -1) {
            _customCatTotals[c.id] = (_customCatTotals[c.id] || 0) + amt;
          }
        });
      });
    });
  }
     const _step10OrigShiftReport = runStaffShiftCheckoutReport;
    runStaffShiftCheckoutReport = async function(bypassPinGate) {
      const res = await _step10OrigShiftReport(bypassPinGate);
      if (currentUser && !(await checkStaffOpenChecksBlocker(currentUser, "Running Shift Cash-Out"))) {
        if (bypassPinGate || isCurrentUserMgmt() || isInstallerSessionActive) {
          await printShiftCashOutThermalReport();
        }
      }
      return res;
    };
       closeReportsPinGateModal();
        if (target === "STAFF_SHIFT_CASHOUT") {
          runStaffShiftCheckoutReport(true);
        } else if (target === "CHANGE_STATION" && pendingStationTargetVal) {
          _cp2OrigSetStation(pendingStationTargetVal);
          const sel = document.getElementById("terminal-station-select");
          if (sel) sel.value = pendingStationTargetVal;
          syncKdsTabVisibility();
          pendingStationTargetVal = "";
        }
        return;
      }
      _cp2OrigConfirmGate();
    };
 <button onclick="confirmReportsPinGate()" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wide">✓ Verify Executive PIN</button>
    </div>
 const _c2OrigConfirmExecGate = confirmReportsPinGate;
    confirmReportsPinGate = function() {
      const wasVault = pendingExecGateTarget === "CHARGEBACK_VAULT";
      _c2OrigConfirmExecGate();
      if (wasVault && reportsUnlockedApprover) {
        document.getElementById("closed-checks-modal").classList.remove("hidden");
        switchClosedChecksVaultTab("VAULT");
      }
    };

    // 6. FULL INTERNAL COMM HUB + MOBILE SHIFT PUSH — LOCKED AS PAID UPGRADE BY DEFAULT
    function isCommHubUnlocked() {
      const e = venueEntitlements || {};
      if (e.comm_hub_enabled === true || e.mobile_push_enabled === true) return true;
      if (venueRecord && venueRecord.comm_hub_enabled === true) return true;
      return localStorage.getItem("carbon_comm_hub_" + VENUE_CODE) === "1";
    }

    function promptCommHubUpgradeGate() {
      if (isInstallerSessionActive) {
        switchTab("engines");
        return showCarbonToast("🛠️ Check '💬 Comm Hub + Push' in Installer Studio and click Save to enable.", "warn");
      }
         function maybeFireMobileShiftPushNotification(titleTxt, bodyTxt) {
      if (!isCommHubUnlocked() || !currentUser || !activeShiftRecord) return;
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification(titleTxt, { body: bodyTxt }); } catch (_) {}
      }
    }

    async function enableClockedInDevicePush() {
      if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
      if (!("Notification" in window)) {
        return showCarbonToast("Browser notifications not supported on this device.", "warn");
      }
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        showCarbonToast("📱 Shift Push paired! Alerts buzz while clocked in & auto-mute at clock-out.", "ok");
      } else {
        showCarbonToast("Notification permission declined on device.", "warn");
      }
    }
       function syncCommHubHeaderButtons() {
      const unlocked = isCommHubUnlocked();
      const modBtn = document.getElementById("page-mod-btn");
      const bbBtn = document.getElementById("page-barback-btn");
      if (modBtn) {
        modBtn.textContent = unlocked ? "💬 Shift Comm Hub" : "🔒 Shift Comm Hub";
        modBtn.className = (modBtn.classList.contains("hidden") ? "hidden " : "") +
          (unlocked
            ? "px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 transition"
            : "px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-400 border border-slate-700 hover:border-amber-500/40 transition");
      }
      if (bbBtn) {
        bbBtn.textContent = unlocked ? "🧊 Barback / Supplies" : "🔒 Barback Hub";
        bbBtn.className = (bbBtn.classList.contains("hidden") ? "hidden " : "") +
          (unlocked
            ? "px-2.5 py-1.5 rounded-lg text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 transition"
            : "px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-400 border border-slate-700 hover:border-sky-500/40 transition");
      }
      const instChk = document.getElementById("inst-ent-push");
      if (instChk && instChk.nextElementSibling) {
        instChk.nextElementSibling.textContent = "💬 Comm Hub + Push";
      }
    }
      
    function upgradeCommModalsToInternalHub() {
      const instChk = document.getElementById("inst-ent-push");
      if (instChk) {
        const isChecked = Boolean(instChk.checked);
        venueEntitlements.mobile_push_enabled = isChecked;
        venueEntitlements.comm_hub_enabled = isChecked;
        localStorage.setItem("carbon_comm_hub_" + VENUE_CODE, isChecked ? "1" : "0");
        safeUpdateWithColumnFallback("venues", "id", VENUE_ID, { comm_hub_enabled: isChecked });
      } else if (isCommHubUnlocked()) {
        venueEntitlements.mobile_push_enabled = true;
        venueEntitlements.comm_hub_enabled = true;
      }
          function playInternalHubChime() {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      } catch (_) {}
    }
   const smsLink = document.getElementById("page-mod-native-sms-link");
      if (smsLink) {
        const pushBtn = document.createElement("button");
        pushBtn.type = "button";
        pushBtn.id = "internal-hub-push-pair-btn";
        pushBtn.onclick = enableClockedInDevicePush;
        pushBtn.className = "w-full py-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-black text-xs uppercase";
        pushBtn.textContent = "📱 Pair Shift Push (Auto-Mutes Off Shift)";
        smsLink.replaceWith(pushBtn);
      }
      const modTitle = document.querySelector("#page-mod-modal h3");
      if (modTitle) modTitle.textContent = "💬 Internal Shift Comm Hub (MOD & Logged-In Team)";
      const modSub = document.querySelector("#page-mod-modal p");
      if (modSub) modSub.textContent = "100% internal in-app Realtime messaging across clocked-in terminals (zero external SMS)";
      const bbSub = document.querySelector("#page-barback-modal p");
      if (bbSub) bbSub.textContent = "Routes internally to clocked-in Barback & MOD screens with Well ID";
      syncCommHubHeaderButtons();
    }   
