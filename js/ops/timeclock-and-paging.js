let modChatFeedRows = [];
let modChatChannelSub = null;
let venueChatAllowedRoles = [];
let venueChatAppLoginEnabled = true;

function getShiftReportSinceIso(sh) {
  if (sh && sh.clock_in) return sh.clock_in;
  if (typeof computeReportDateBounds === "function") {
    const b = computeReportDateBounds("TODAY");
    if (b && b.start) return b.start.toISOString();
  }
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  return startOfDay.toISOString();
}

function updateShiftBadge() {
  const badge = document.getElementById("active-shift-badge");
  const timerLabel = document.getElementById("shift-timer-label");
  const ccBox = document.getElementById("declare-cc-tips");
  if (!badge) return;
  if (activeShiftRecord) {
    const started = activeShiftRecord.clock_in
      ? new Date(activeShiftRecord.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "LIVE";
    badge.textContent = "● Clocked In (" + started + ")";
    badge.className =
      "px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-xs font-black text-emerald-300";
    if (timerLabel) {
      timerLabel.textContent =
        "Active shift started at " + started + " @ " + fmt(activeShiftRecord.hourly_rate || 0) + "/hr.";
    }
    if (ccBox) ccBox.value = Number(activeShiftRecord.cc_tips || 0).toFixed(2);
  } else {
    badge.textContent = "Status: Off Shift";
    badge.className = "px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-300";
    if (timerLabel) timerLabel.textContent = "Tap below to start your paid shift on this terminal.";
    if (ccBox) ccBox.value = "0.00";
  }
}

async function loadTimeclockAndAudits() {
  if (!currentUser) return;
  const recoveredShift =
    typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null;
  if (recoveredShift) {
    activeShiftRecord = recoveredShift;
  } else if (!activeShiftRecord || activeShiftRecord.id !== "OWNER-AUTO") {
    activeShiftRecord = null;
  }
  updateShiftBadge();

  const recentShifts = await fetchScopedOrFallback("timeclock_shifts", "clock_in", false, 8);
  const shiftBox = document.getElementById("recent-shifts-list");
  if (shiftBox) {
    shiftBox.innerHTML =
      recentShifts && recentShifts.length
        ? recentShifts
            .map((s) => {
              const inT = s.clock_in
                ? new Date(s.clock_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "--";
              const outT = s.clock_out
                ? new Date(s.clock_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "ON SHIFT";
              const totalTips =
                Number(s.cash_tips || s.declared_cash_tips || 0) + Number(s.cc_tips || 0);
              const isAct = !s.clock_out;
              return (
                '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between">' +
                '<div><span class="font-bold text-white">' +
                escHtml(s.staff_name) +
                '</span> <span class="text-slate-400">(' +
                escHtml(s.role_tier || s.staff_role || "Staff") +
                ")</span>" +
                '<div class="text-[11px] text-slate-400">' +
                inT +
                " → " +
                outT +
                "</div></div>" +
                '<div class="text-right font-bold ' +
                (isAct ? "text-emerald-400" : "text-amber-300") +
                '">' +
                (isAct ? "● ACTIVE (" + fmt(s.cc_tips) + " CC)" : "Tips: " + fmt(totalTips)) +
                "</div></div>"
              );
            })
            .join("")
        : '<p class="text-slate-500">No shifts logged yet.</p>';
  }

  const audits = await fetchScopedOrFallback("governance_audits", "created_at", false, 8);
  const auditBox = document.getElementById("governance-audit-list");
  if (auditBox) {
    auditBox.innerHTML =
      audits && audits.length
        ? audits
            .map((a) => {
              const t = a.created_at
                ? new Date(a.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "";
              const label = a.action_type || a.audit_type || "AUDIT";
              const desc =
                a.summary ||
                (a.requested_by || a.staff_name || "") +
                  " • Approved: " +
                  (a.approved_by || a.approver_name || "") +
                  " — " +
                  (a.reason || "");
              return (
                '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 space-y-0.5">' +
                '<div class="flex justify-between font-bold"><span class="text-rose-400">' +
                escHtml(label) +
                '</span><span class="text-slate-400">' +
                t +
                "</span></div>" +
                '<div class="text-[11px] text-slate-300">' +
                escHtml(desc) +
                "</div></div>"
              );
            })
            .join("")
        : '<p class="text-slate-500">No manager overrides recorded.</p>';
  }
}

async function clockInStaff() {
  if (!currentUser) return showCarbonToast("Log in first.", "warn");
  if (typeof resolveVenueUuidSafe === "function" && (!VENUE_ID || !UUID_REGEX.test(String(VENUE_ID)))) {
    await resolveVenueUuidSafe();
  }
  const resolvedVenueId =
    VENUE_ID && UUID_REGEX.test(String(VENUE_ID)) ? String(VENUE_ID).toLowerCase() : null;
  if (!resolvedVenueId) {
    return showCarbonToast("Clock-in blocked: no active venue UUID resolved yet.", "error");
  }

  const existing =
    typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null;
  if (existing) {
    activeShiftRecord = existing;
    updateShiftBadge();
    return showCarbonToast("You are already clocked in!", "warn");
  }
  const res = await safeInsertWithColumnFallback("timeclock_shifts", {
    venue_id: resolvedVenueId,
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
  if (res && res.error) return showCarbonToast("Clock-in error: " + res.error.message, "error");
  activeShiftRecord =
    (res && res.data) ||
    (typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null);
  await loadTimeclockAndAudits();
  showCarbonToast("✅ " + currentUser.full_name + " clocked in!", "ok");
}

async function clockOutStaff() {
  if (!currentUser) return showCarbonToast("Log in first.", "warn");
  if (
    typeof checkStaffOpenChecksBlocker === "function" &&
    (await checkStaffOpenChecksBlocker(currentUser, "Clocking Out"))
  ) {
    return;
  }

  if (!activeShiftRecord || !activeShiftRecord.id || activeShiftRecord.id === "OWNER-AUTO") {
    activeShiftRecord =
      typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null;
  }
  if (!activeShiftRecord || !activeShiftRecord.id) {
    return showCarbonToast("No active clock-in shift found for " + currentUser.full_name + ".", "warn");
  }

  const startMs = activeShiftRecord.clock_in ? new Date(activeShiftRecord.clock_in).getTime() : Date.now();
  const cashTips = Math.max(0, parseFloat(((document.getElementById("declare-cash-tips") || {}).value) || "0"));
  const ccTips = Number(activeShiftRecord.cc_tips || 0);
  const hrs = Math.max(0, (Date.now() - (isNaN(startMs) ? Date.now() : startMs)) / 3600000);

  const { error } = await safeUpdateWithColumnFallback("timeclock_shifts", "id", activeShiftRecord.id, {
    clock_out: new Date().toISOString(),
    hours_worked: Number(hrs.toFixed(2)),
    cash_tips: cashTips,
    declared_cash_tips: cashTips,
    cc_tips: ccTips,
    status: "COMPLETED"
  });
  if (error) return showCarbonToast("Clock-out error: " + error.message, "error");

  const cashInp = document.getElementById("declare-cash-tips");
  if (cashInp) cashInp.value = "";
  activeShiftRecord = null;
  await loadTimeclockAndAudits();
  showCarbonToast(
    "✅ Shift closed! Cash Tips: " + fmt(cashTips) + " | Auto-Claimed CC Tips: " + fmt(ccTips),
    "ok"
  );
  if (typeof fullLogoutTerminal === "function") fullLogoutTerminal(true);
}

async function printShiftCashOutThermalReport() {
  if (!currentUser) return;
  const sh =
    (typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null) ||
    activeShiftRecord;
  const sinceIso = getShiftReportSinceIso(sh);
  const sinceMs = new Date(sinceIso).getTime();
  const normName = String(currentUser.full_name || "").trim().toLowerCase();

  const [allOrders, allAudits] = await Promise.all([
    fetchScopedOrFallback("orders", "created_at", false, 400),
    fetchScopedOrFallback("governance_audits", "created_at", false, 300)
  ]);

  const closedMine = (allOrders || []).filter((o) => {
    if (String(o.status || "").trim().toUpperCase() !== "CLOSED") return false;
    const tMs = o.created_at ? new Date(o.created_at).getTime() : Date.now();
    if (!isNaN(sinceMs) && tMs < sinceMs) return false;
    return (
      (currentUser.id && o.staff_id === currentUser.id) ||
      String(o.staff_name || "").trim().toLowerCase() === normName
    );
  });

  const shiftAudits = (allAudits || []).filter((a) => {
    const tMs = a.created_at ? new Date(a.created_at).getTime() : Date.now();
    if (!isNaN(sinceMs) && tMs < sinceMs) return false;
    const req = String(a.requested_by || a.staff_name || "").trim().toLowerCase();
    const app = String(a.approved_by || a.approver_name || "").trim().toLowerCase();
    return req === normName || app === normName || (typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt());
  });

  let grossSales = 0,
    netSales = 0,
    taxCollected = 0,
    ccTipsEntered = 0,
    gratuityTotal = 0,
    serviceFeesTotal = 0;
  let foodSales = 0,
    barSales = 0,
    bottleServiceSales = 0,
    hookahSales = 0;
  let cashCollected = 0,
    creditCardsCollected = 0,
    guestCount = 0;

  closedMine.forEach((o) => {
    const items = Array.isArray(o.items) ? o.items.filter((i) => !i.voided) : [];
    const lineGross = items.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
    const ordGross = Number(o.gross_subtotal || lineGross || o.subtotal || o.total_retail || 0);
    const ordNet = Number(
      o.subtotal || o.total_retail || Math.max(0, ordGross - Number(o.discount_amount || 0))
    );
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

    items.forEach((it) => {
      const amt = Number(it.price || 0) * Number(it.qty || 1);
      const catU = String(it.category || "").toUpperCase();
      const nameU = String(it.name || "").toUpperCase();
      if (catU.indexOf("HOOKAH") !== -1 || nameU.indexOf("HOOKAH") !== -1) {
        hookahSales += amt;
      } else if (catU.indexOf("VIP") !== -1 || nameU.indexOf("BOTTLE") !== -1) {
        bottleServiceSales += amt;
        barSales += amt;
      } else if (typeof isFoodMenuItem === "function" && isFoodMenuItem(it)) {
        foodSales += amt;
      } else {
        barSales += amt;
      }
    });

    const pm = String(o.payment_method || "CARD").toUpperCase();
    const totPaid = Number(o.total_amount || ordNet + ordTax + ordGrat + ordFee);
    if (pm === "CASH") {
      cashCollected += totPaid;
    } else if (pm === "SPLIT" && Array.isArray(o.split_payments)) {
      o.split_payments.forEach((sp) => {
        if (String(sp.tender || "").toUpperCase() === "CASH") cashCollected += Number(sp.amount || 0);
        else creditCardsCollected += Number(sp.amount || 0);
      });
    } else if (["CARD", "CREDIT", "DEBIT"].includes(pm)) {
      creditCardsCollected += totPaid;
    }
  });

  let paidOuts = 0,
    paidIns = 0,
    compsTotal = 0,
    voidsTotal = 0,
    noSalesCount = 0;
  shiftAudits.forEach((a) => {
    const act = String(a.action_type || a.audit_type || "").toUpperCase();
    const amt = Math.abs(Number(a.amount_affected || a.amount || 0));
    if (act === "CASH_PAID_OUT") paidOuts += amt;
    else if (act === "CASH_PAID_IN") paidIns += amt;
    else if (act === "COMP_DISC") compsTotal += amt;
    else if (act === "VOID_TICKET" || act === "VOID_ITEM") voidsTotal += amt;
    else if (act === "NO_SALE") noSalesCount += 1;
  });
  if (noSalesCount === 0 && shiftNoSaleCount > 0) noSalesCount = shiftNoSaleCount;

  const totalRevenue = Number(
    (netSales + taxCollected + gratuityTotal + serviceFeesTotal + paidIns).toFixed(2)
  );
  const cashDueToHouse = Number((cashCollected + paidIns - paidOuts).toFixed(2));
  const root = document.getElementById("thermal-ztape-print-root");
  if (!root) return;
  const vName = (venueRecord && venueRecord.name) || VENUE_CODE;

  root.innerHTML =
    '<div class="zt-center zt-bold">' +
    escHtml(vName) +
    "</div>" +
    '<div class="zt-center zt-bold">SHIFT CASH-OUT REPORT</div>' +
    '<div class="zt-center">Staff: ' +
    escHtml(currentUser.full_name) +
    " (" +
    escHtml(getNormalizedRole(currentUser)) +
    ")</div>" +
    '<div class="zt-center">' +
    escHtml(new Date().toLocaleString()) +
    "</div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row zt-bold"><span>Total Revenue:</span><span>' +
    fmt(totalRevenue) +
    "</span></div>" +
    '<div class="zt-row"><span>Gross Sales:</span><span>' +
    fmt(grossSales) +
    "</span></div>" +
    '<div class="zt-row"><span>Net Sales:</span><span>' +
    fmt(netSales) +
    "</span></div>" +
    '<div class="zt-row"><span>Tax Collected:</span><span>' +
    fmt(taxCollected) +
    "</span></div>" +
    '<div class="zt-row"><span>Gratuity:</span><span>' +
    fmt(gratuityTotal) +
    "</span></div>" +
    '<div class="zt-row"><span>Service Fees:</span><span>' +
    fmt(serviceFeesTotal) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row"><span>Food Sales:</span><span>' +
    fmt(foodSales) +
    "</span></div>" +
    '<div class="zt-row"><span>Bar Sales:</span><span>' +
    fmt(barSales) +
    "</span></div>" +
    '<div class="zt-row"><span>Bottle Service Sales:</span><span>' +
    fmt(bottleServiceSales) +
    "</span></div>" +
    '<div class="zt-row"><span>Hookah Sales:</span><span>' +
    fmt(hookahSales) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row"><span>Closed Checks:</span><span>' +
    closedMine.length +
    "</span></div>" +
    '<div class="zt-row"><span>Guest Count:</span><span>' +
    guestCount +
    "</span></div>" +
    '<div class="zt-row"><span>Comps:</span><span>' +
    fmt(compsTotal) +
    "</span></div>" +
    '<div class="zt-row"><span>Voids:</span><span>' +
    fmt(voidsTotal) +
    "</span></div>" +
    '<div class="zt-row"><span>No Sales:</span><span>' +
    noSalesCount +
    "</span></div>" +
    '<div class="zt-row"><span>Paid Ins:</span><span>' +
    fmt(paidIns) +
    "</span></div>" +
    '<div class="zt-row"><span>Paid Outs:</span><span>' +
    fmt(paidOuts) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row"><span>Cash Collected:</span><span>' +
    fmt(cashCollected) +
    "</span></div>" +
    '<div class="zt-row"><span>Credit Cards Collected:</span><span>' +
    fmt(creditCardsCollected) +
    "</span></div>" +
    '<div class="zt-row"><span>Credit Card Tips Entered:</span><span>' +
    fmt(ccTipsEntered) +
    "</span></div>" +
    '<div class="zt-row zt-bold"><span>Cash Due To The House:</span><span>' +
    fmt(cashDueToHouse) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-center">REHG CARBON POS • SHIFT CLOSEOUT</div>';

  if (typeof sendCarbonReportEmail === "function") {
    const _bizDate = new Date().toISOString().slice(0, 10);
    const _summaryObj = {
      business_date: _bizDate,
      staff_name: currentUser.full_name,
      gross_sales: Number(grossSales.toFixed(2)),
      net_sales: Number(netSales.toFixed(2)),
      tax_collected: Number(taxCollected.toFixed(2)),
      gratuity_total: Number(gratuityTotal.toFixed(2)),
      service_fee_total: Number(serviceFeesTotal.toFixed(2)),
      paid_ins: Number(paidIns.toFixed(2)),
      paid_outs: Number(paidOuts.toFixed(2)),
      cash_collected: Number(cashCollected.toFixed(2)),
      credit_cards_collected: Number(creditCardsCollected.toFixed(2)),
      cc_tips_entered: Number(ccTipsEntered.toFixed(2)),
      cash_due_to_house: cashDueToHouse,
      total_revenue: totalRevenue,
      closed_checks: closedMine.length,
      guest_count: guestCount
    };
    const _plainReport = [
      "REHG CARBON SHIFT / Z-REPORT (" + _bizDate + ")",
      "Staff: " + currentUser.full_name,
      "Net Sales: " + fmt(netSales),
      "Tax Collected: " + fmt(taxCollected),
      "Gratuity: " + fmt(gratuityTotal),
      "Service Fees: " + fmt(serviceFeesTotal),
      "Paid Ins: " + fmt(paidIns),
      "Paid Outs: " + fmt(paidOuts),
      "Cash Collected: " + fmt(cashCollected),
      "Credit Cards Collected: " + fmt(creditCardsCollected),
      "CC Tips Entered: " + fmt(ccTipsEntered),
      "Cash Due To The House: " + fmt(cashDueToHouse),
      "Total Revenue: " + fmt(totalRevenue)
    ].join("\n");

    await sendCarbonReportEmail({
      subject: "REHG Carbon Shift Report - " + currentUser.full_name + " (" + _bizDate + ")",
      textBody: _plainReport,
      summary: _summaryObj
    });
  }
  window.print();
}

async function runStaffShiftCheckoutReport(bypassPinGate) {
  if (!currentUser) return showCarbonToast("Log in first.", "warn");
  if (
    typeof checkStaffOpenChecksBlocker === "function" &&
    (await checkStaffOpenChecksBlocker(currentUser, "Running Shift Cash-Out"))
  ) {
    return;
  }
  const canBypass =
    Boolean(bypassPinGate) ||
    (typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt()) ||
    Boolean(typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive);

  if (!canBypass) {
    if (typeof openExecutivePinModal === "function") {
      openExecutivePinModal(
        "STAFF_SHIFT_CASHOUT",
        "Shift Checkout Governance",
        "🔒 Manager PIN Required for Shift Cash-Out",
        "Ask a Manager, MOD, or Owner to enter their 4-digit PIN to run " +
          escHtml(currentUser.full_name) +
          "'s Shift Cash-Out."
      );
    }
    return;
  }

  const sh =
    (typeof fetchActiveShiftForUser === "function" ? await fetchActiveShiftForUser(currentUser) : null) ||
    activeShiftRecord;
  const sinceMs = new Date(getShiftReportSinceIso(sh)).getTime();
  const allOrders = await fetchScopedOrFallback("orders", "created_at", false, 300);
  const normName = String(currentUser.full_name || "").trim().toLowerCase();

  const mine = (allOrders || []).filter((o) => {
    if (String(o.status || "").toUpperCase() !== "CLOSED") return false;
    const createdMs = o.created_at ? new Date(o.created_at).getTime() : Date.now();
    if (!isNaN(sinceMs) && createdMs < sinceMs) return false;
    return (
      (currentUser.id && o.staff_id === currentUser.id) ||
      String(o.staff_name || "").trim().toLowerCase() === normName
    );
  });

  const net = mine.reduce((s, o) => s + Number(o.subtotal || o.total_retail || 0), 0);
  const cashCollected = mine
    .filter((o) => String(o.payment_method || "").toUpperCase() === "CASH")
    .reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const tips = mine.reduce(
    (s, o) => s + Number(o.cc_tip || o.tip_amount || 0) + Number(o.auto_grat || 0),
    0
  );

  alert(
    "🧾 SHIFT CHECKOUT REPORT — " +
      currentUser.full_name +
      "\n\n" +
      "Open Checks Remaining: 0 ✓\n" +
      "Closed Checks: " +
      mine.length +
      "\n" +
      "Net Sales Rung: " +
      fmt(net) +
      "\n" +
      "Cash Collected Due House: " +
      fmt(cashCollected) +
      "\n" +
      "Auto-Claimed CC + Grat Tips: " +
      fmt(tips)
  );

  await printShiftCashOutThermalReport();
}

async function triggerTerminalShiftCashOut() {
  await runStaffShiftCheckoutReport(false);
}

function getAvailableModTargets() {
  const mgrStaff = (staffList || []).filter((s) => {
    if (s.is_active === false || s.active === false) return false;
    const r = getNormalizedRole(s).toUpperCase();
    return ["MANAGER", "MOD", "ADMIN", "OWNER"].includes(r) && s.phone;
  });
  const configuredPhones = String(
    (venueAlertSettings &&
      (venueAlertSettings.mod_phone_numbers ||
        venueAlertSettings.mod_phone ||
        venueAlertSettings.owner_phone)) ||
      ""
  )
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  const allPhones = [];
  mgrStaff.forEach((m) => {
    const clean = String(m.phone || "").trim();
    if (clean && !allPhones.includes(clean)) allPhones.push(clean);
  });
  configuredPhones.forEach((p) => {
    if (!allPhones.includes(p)) allPhones.push(p);
  });

  return { mgrStaff, allPhones };
}

function syncModNativeSmsHref() {
  const link = document.getElementById("page-mod-native-sms-link");
  const sel = document.getElementById("page-mod-target-select");
  if (!link || !sel) return;
  const opt = sel.options[sel.selectedIndex];
  const phonesRaw = opt ? opt.getAttribute("data-phones") || "" : "";
  const reason = (document.getElementById("page-mod-reason") || {}).value || "MOD Needed";
  const note = ((document.getElementById("page-mod-note") || {}).value || "").trim();
  const sender = currentUser ? currentUser.full_name : "POS Terminal";
  const bodyTxt =
    "[REHG CARBON • " + terminalStationId + "] " + sender + ": " + reason + (note ? " — " + note : "");
  const cleanList = phonesRaw
    .split(",")
    .map((x) => x.replace(/[^\d+]/g, ""))
    .filter(Boolean);
  const isApple = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent || "");
  const sep = isApple ? "&body=" : "?body=";
  link.href = cleanList.length
    ? "sms:" + cleanList[0] + sep + encodeURIComponent(bodyTxt)
    : "sms:?body=" + encodeURIComponent(bodyTxt);
}

function applyModQuickChip(chipText) {
  const inp = document.getElementById("page-mod-note");
  if (inp) {
    inp.value = chipText;
    syncModNativeSmsHref();
  }
}

function isCommHubUnlocked() {
  const e = venueEntitlements || {};
  if (e.comm_hub_enabled === true || e.mobile_push_enabled === true) return true;
  if (venueRecord && venueRecord.comm_hub_enabled === true) return true;
  return localStorage.getItem("carbon_comm_hub_" + VENUE_CODE) === "1";
}

function promptCommHubUpgradeGate() {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) {
    if (typeof switchTab === "function") switchTab("engines");
    return showCarbonToast("🛠️ Check '💬 Comm Hub + Push' in Installer Studio and click Save to enable.", "warn");
  }
  if (currentUser && typeof isCurrentUserMgmt === "function" && isCurrentUserMgmt()) {
    const goUpgrade = confirm(
      "🔒 INTERNAL TEAM COMM HUB & SHIFT PUSH (UPGRADE)\n\n" +
        "Real-time terminal-to-MOD messaging, Barback well paging, KDS alerts & clocked-in phone push notifications are not active on this venue plan.\n\n" +
        "Open the Carbon Upgrade Checkout page now?"
    );
    if (goUpgrade && typeof formatStripeUrlWithRef === "function" && typeof EXTENSION_STRIPE_LINKS !== "undefined") {
      window.open(formatStripeUrlWithRef(EXTENSION_STRIPE_LINKS.PORTAL), "_blank", "noopener,noreferrer");
    }
    return;
  }
  showCarbonToast("🔒 Team Communication Hub is an upgrade and is not enabled for this venue.", "warn");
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

function maybeFireMobileShiftPushNotification(titleTxt, bodyTxt) {
  if (!isCommHubUnlocked() || !currentUser || !activeShiftRecord) return;
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(titleTxt, { body: bodyTxt });
    } catch (_) {}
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
  if (modBtn) modBtn.textContent = unlocked ? "💬 Shift Comm Hub" : "🔒 Shift Comm Hub";
  if (bbBtn) bbBtn.textContent = unlocked ? "🧊 Barback / Supplies" : "🔒 Barback Hub";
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

  const smsLink = document.getElementById("page-mod-native-sms-link");
  if (smsLink && !document.getElementById("internal-hub-push-pair-btn")) {
    const pushBtn = document.createElement("button");
    pushBtn.type = "button";
    pushBtn.id = "internal-hub-push-pair-btn";
    pushBtn.onclick = enableClockedInDevicePush;
    pushBtn.className =
      "w-full py-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-black text-xs uppercase";
    pushBtn.textContent = "📱 Pair Shift Push (Auto-Mutes Off Shift)";
    smsLink.replaceWith(pushBtn);
  }
  syncCommHubHeaderButtons();
}

function isUserAllowedInInternalChat(user) {
  if (!venueChatAppLoginEnabled || !user) return false;
  const roleU = getNormalizedRole(user).toUpperCase();
  if (["OWNER", "ADMIN", "MANAGER", "MOD"].includes(roleU)) return true;
  if (!Array.isArray(venueChatAllowedRoles) || venueChatAllowedRoles.length === 0) return true;
  return venueChatAllowedRoles.map((r) => String(r).toUpperCase()).includes(roleU);
}

function normalizeChatRowText(row) {
  return String((row && (row.message_text || row.message_body || row.custom_msg || row.reason_code)) || "").trim();
}

async function loadLiveModChatFeed() {
  /* ARCHIVED_FOR_MARCH_COMM_HUB: Live MGR Chat feed loading deferred to March Communication Hub.
  const raw = await fetchScopedOrFallback("mod_chat_messages", "created_at", false, 50);
  modChatFeedRows = (raw || []).map((r) =>
    Object.assign({}, r, { message_text: normalizeChatRowText(r) })
  );
  renderLiveModChatFeed();
  */
  return [];
}

function renderLiveModChatFeed() {
  /* ARCHIVED_FOR_MARCH_COMM_HUB: Live MGR Chat thread rendering hidden until March Communication Hub.
  const box = document.getElementById("mod-chat-thread-list");
  if (!box) return;
  if (!isUserAllowedInInternalChat(currentUser)) {
    box.innerHTML =
      '<div class="text-amber-300 text-center py-2 font-bold">🔒 Internal Chat is not enabled for your role/app login on this venue.</div>';
    return;
  }
  if (!modChatFeedRows.length) {
    box.innerHTML =
      '<div class="text-slate-500 text-center py-2">No live internal messages yet for ' +
      escHtml(VENUE_CODE) +
      ".</div>";
    return;
  }
  box.innerHTML = modChatFeedRows
    .slice()
    .reverse()
    .map((m) => {
      const tm = m.created_at
        ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "";
      const isBot = String(m.sender_role || "").toUpperCase() === "CHAT_BOT";
      const crit = String(m.alert_level || "").toUpperCase() === "CRITICAL";
      return (
        '<div class="rounded-lg border p-2.5 space-y-1 ' +
        (crit
          ? "border-rose-500/60 bg-rose-950/30"
          : isBot
          ? "border-sky-500/40 bg-sky-950/25"
          : "border-slate-800 bg-slate-900/80") +
        '">' +
        '<div class="flex items-center justify-between gap-2 text-[10px]">' +
        '<span class="font-black ' +
        (isBot ? "text-sky-300" : "text-amber-300") +
        '">' +
        escHtml(m.sender_name || "Staff") +
        ' <em class="text-slate-400">(' +
        escHtml(m.station_id || terminalStationId) +
        ")</em></span>" +
        '<span class="text-slate-400">' +
        escHtml(m.quick_action || m.alert_level || "") +
        (tm ? " • " + tm : "") +
        "</span>" +
        "</div>" +
        '<div class="text-xs text-white">' +
        escHtml(normalizeChatRowText(m)) +
        "</div>" +
        "</div>"
      );
    })
    .join("");
  box.scrollTop = box.scrollHeight;
  */
  const box = document.getElementById("mod-chat-thread-list");
  if (box) box.classList.add("hidden");
}

function ensureModChatRealtime() {
  /* ARCHIVED_FOR_MARCH_COMM_HUB: Realtime mod_chat_messages subscription disabled until March Communication Hub.
  if (modChatChannelSub) return;
  modChatChannelSub = db
    .channel("carbon-internal-comm-" + VENUE_ID)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "mod_chat_messages" },
      (payload) => {
        if (!isCommHubUnlocked()) return;
        const row = payload.new;
        if (!row || (row.venue_id && String(row.venue_id) !== String(VENUE_ID))) return;
        if (!modChatFeedRows.some((x) => x.id && x.id === row.id)) {
          modChatFeedRows.unshift(row);
        }
        renderLiveModChatFeed();
        if (currentUser && activeShiftRecord) {
          playInternalHubChime();
          const headline =
            "💬 [" +
            (row.station_id || "HUB") +
            "] " +
            (row.sender_name || "Team") +
            ": " +
            normalizeChatRowText(row);
          showCarbonToast(
            headline,
            String(row.alert_level || "").toUpperCase() === "CRITICAL" ? "error" : "warn"
          );
          maybeFireMobileShiftPushNotification("REHG Carbon Shift Hub", headline);
        }
      }
    )
    .subscribe();
  */
  return null;
}

async function logAndDispatchFloorPage(opts) {
  const sender = currentUser ? currentUser.full_name : "BOH / Floor Terminal";
  const senderRole = currentUser ? getNormalizedRole(currentUser) : "KDS";
  const modPhone =
    opts.override_phones ||
    (venueAlertSettings &&
      (venueAlertSettings.mod_phone_numbers ||
        venueAlertSettings.mod_phone ||
        venueAlertSettings.recipient_phones)) ||
    "";
  const barbackPhone = (venueAlertSettings && venueAlertSettings.barback_phone) || "";
  const targetPhone =
    opts.target_role === "BARBACK_AND_MOD"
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
    phone_numbers: String(targetPhone)
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    reason_code: opts.reason_code,
    custom_msg: opts.custom_msg || "",
    timestamp: new Date().toISOString()
  };

  const sentWebhook =
    typeof dispatchWebhookIfConfigured === "function"
      ? await dispatchWebhookIfConfigured(smsPayload)
      : false;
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
    sms_status: sentWebhook ? "SENT_RELAY" : targetPhone ? "LOGGED_SMS_READY" : "IN_APP_ALERT",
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
    summary:
      "📟 Page [" +
      (opts.station_id || terminalStationId) +
      "] " +
      sender +
      " -> " +
      (opts.target_role || "MOD") +
      ": " +
      opts.reason_code +
      (opts.custom_msg ? " (" + opts.custom_msg + ")" : "")
  });
}

async function sendInternalCommMessage(targetRole, reasonCode, customNote, severityLvl) {
  /* ARCHIVED_FOR_MARCH_COMM_HUB: Internal MGR Chat message dispatch deferred to March Communication Hub.
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  const sender = currentUser ? currentUser.full_name : "BOH / KDS Screen";
  const senderRole = currentUser ? getNormalizedRole(currentUser) : "KDS";
  const msgBody = customNote ? reasonCode + " — " + customNote : reasonCode;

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
  */
  void targetRole;
  void reasonCode;
  void customNote;
  void severityLvl;
  return null;
}

async function openModPageModal() {
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  const noteInp = document.getElementById("page-mod-note");
  if (noteInp) noteInp.value = "";
  const sel = document.getElementById("page-mod-target-select");
  const info = getAvailableModTargets();
  if (sel) {
    let html =
      '<option value="ALL_MODS" data-phones="' +
      escHtml(info.allPhones.join(",")) +
      '">📲 All Active MODs / Configured Cells (' +
      (info.allPhones.length || 0) +
      ")</option>";
    info.mgrStaff.forEach((m) => {
      html +=
        '<option value="' +
        escHtml(m.full_name) +
        '" data-phones="' +
        escHtml(m.phone) +
        '">' +
        escHtml(m.full_name) +
        " (" +
        escHtml(getNormalizedRole(m)) +
        " • " +
        escHtml(m.phone) +
        ")</option>";
    });
    sel.innerHTML = html;
  }
  syncModNativeSmsHref();
  const modal = document.getElementById("page-mod-modal");
  if (modal) modal.classList.remove("hidden");
  /* ARCHIVED_FOR_MARCH_COMM_HUB: ensureModChatRealtime() and loadLiveModChatFeed() disabled for MGR Chat. */
}

async function dispatchModPage(fromNativeLink) {
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  const sel = document.getElementById("page-mod-target-select");
  const opt = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex] : null;
  const targetWho = sel ? sel.value : "ALL_MODS";
  const phones = opt ? opt.getAttribute("data-phones") || "" : "";
  const reason = (document.getElementById("page-mod-reason") || {}).value || "MOD Assistance";
  const noteInp = document.getElementById("page-mod-note");
  const note = noteInp ? noteInp.value.trim() : "";

  /* ARCHIVED_FOR_MARCH_COMM_HUB: sendInternalCommMessage() chat write disabled until March Communication Hub. */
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
  if (noteInp) noteInp.value = "";
  showCarbonToast(
    "📟 MOD page dispatched!" + (fromNativeLink ? " (Native SMS link ready)" : ""),
    "ok"
  );
}

async function dispatchBarbackSms(presetReason) {
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  const modal = document.getElementById("page-barback-modal");
  if (modal) modal.classList.add("hidden");
  /* ARCHIVED_FOR_MARCH_COMM_HUB: sendInternalCommMessage() chat write disabled until March Communication Hub. */
  await logAndDispatchFloorPage({
    page_type: "BARBACK_SUPPLY_SMS",
    station_id: terminalStationId,
    target_role: "BARBACK_AND_MOD",
    reason_code: presetReason,
    custom_msg: "Well: " + terminalStationId,
    severity: "HIGH",
    owner_feed_visible: false
  });
  showCarbonToast(
    "🧊 Supply alert sent to Barback & MOD [" + terminalStationId + "]!",
    "ok"
  );
}

async function dispatchBarbackCustom() {
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  const txtInp = document.getElementById("barback-custom-text");
  const txt = txtInp ? txtInp.value.trim() : "";
  if (!txt) return showCarbonToast("Type what your bar well needs first.", "warn");
  if (txtInp) txtInp.value = "";
  const modal = document.getElementById("page-barback-modal");
  if (modal) modal.classList.add("hidden");
  /* ARCHIVED_FOR_MARCH_COMM_HUB: sendInternalCommMessage() chat write disabled until March Communication Hub. */
  await logAndDispatchFloorPage({
    page_type: "BARBACK_SUPPLY_SMS",
    station_id: terminalStationId,
    target_role: "BARBACK_AND_MOD",
    reason_code: "WELL SUPPLY REQUEST",
    custom_msg: txt + " (Well: " + terminalStationId + ")",
    severity: "HIGH",
    owner_feed_visible: false
  });
  showCarbonToast("🧊 Request '" + txt + "' sent to Barback & MOD!", "ok");
}

async function pageManagerToKitchen() {
  if (!isCommHubUnlocked()) return promptCommHubUpgradeGate();
  /* ARCHIVED_FOR_MARCH_COMM_HUB: sendInternalCommMessage() chat write disabled until March Communication Hub. */
  await logAndDispatchFloorPage({
    page_type: "KITCHEN_KDS_PAGE",
    station_id: "KITCHEN_KDS_BOH",
    target_role: "MOD",
    reason_code: "MOD NEEDED IN KITCHEN IMMEDIATELY",
    custom_msg: "Dispatched from BOH Kitchen KDS Header",
    severity: "CRITICAL",
    owner_feed_visible: true
  });
  showCarbonToast("📟 Urgent alert flashed for active MOD!", "ok");
}
