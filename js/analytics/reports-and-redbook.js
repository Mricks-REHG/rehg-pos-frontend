function toLocalIsoDateStr(d) {
  const dt = d instanceof Date ? d : new Date(d);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function computeReportDateBounds(preset) {
  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);
  let label = "Today (Live Shift)";

  if (preset === "TODAY") {
    if (now.getHours() < 5) start.setDate(start.getDate() - 1);
    start.setHours(5, 0, 0, 0);
    end = new Date(start.getTime() + 24 * 3600000 - 1);
    label = "Today (Live Shift)";
  } else if (preset === "YESTERDAY") {
    if (now.getHours() < 5) start.setDate(start.getDate() - 2);
    else start.setDate(start.getDate() - 1);
    start.setHours(5, 0, 0, 0);
    end = new Date(start.getTime() + 24 * 3600000 - 1);
    label = "Yesterday";
  } else if (preset === "WTD") {
    const dayOfWeek = now.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    start.setDate(now.getDate() + diffToMon);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    label = "Week-to-Date";
  } else if (preset === "MTD") {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    label = "Month-to-Date";
  }

  return { start, end, label };
}

function setReportDatePreset(preset) {
  activeReportPreset = preset;
  ["TODAY", "YESTERDAY", "WTD", "MTD", "CUSTOM"].forEach((p) => {
    const b = document.getElementById("rpt-preset-" + p);
    if (!b) return;
    if (p === preset) {
      b.className = "px-3 py-1.5 rounded-xl font-black bg-emerald-500 text-slate-950 transition";
    } else if (p === "CUSTOM") {
      b.className =
        "px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition";
    } else {
      b.className =
        "px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition";
    }
  });

  const customWrap = document.getElementById("rpt-custom-date-wrap");
  if (preset === "CUSTOM") {
    if (customWrap) {
      customWrap.classList.remove("hidden");
      customWrap.classList.add("flex");
    }
    const sInp = document.getElementById("rpt-date-start");
    const eInp = document.getElementById("rpt-date-end");
    const todayStr = toLocalIsoDateStr(new Date());
    if (sInp && !sInp.value) sInp.value = todayStr;
    if (eInp && !eInp.value) eInp.value = todayStr;
    return;
  }

  if (customWrap) {
    customWrap.classList.add("hidden");
    customWrap.classList.remove("flex");
  }
  const bounds = computeReportDateBounds(preset);
  reportWindowStartIso = bounds.start.toISOString();
  reportWindowEndIso = bounds.end.toISOString();
  const badgeEl = document.getElementById("rpt-window-badge");
  const rangeEl = document.getElementById("rpt-window-range-text");
  if (badgeEl) badgeEl.textContent = bounds.label;
  if (rangeEl) {
    rangeEl.textContent =
      "Active Window: " +
      bounds.start.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) +
      " → " +
      bounds.end.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  refreshCarbonReports();
}

function applyCustomReportDates() {
  const sVal = ((document.getElementById("rpt-date-start") || {}).value) || "";
  const eVal = ((document.getElementById("rpt-date-end") || {}).value) || "";
  if (!sVal || !eVal) return showCarbonToast("Select both Custom Start and End dates.", "warn");
  const start = new Date(sVal + "T00:00:00");
  const end = new Date(eVal + "T23:59:59.999");
  if (end < start) return showCarbonToast("End date must be on or after Start date.", "error");
  reportWindowStartIso = start.toISOString();
  reportWindowEndIso = end.toISOString();
  const badgeEl = document.getElementById("rpt-window-badge");
  const rangeEl = document.getElementById("rpt-window-range-text");
  if (badgeEl) badgeEl.textContent = "Custom Window";
  if (rangeEl) rangeEl.textContent = "Active Window: " + sVal + " → " + eVal;
  refreshCarbonReports();
}

function switchReportSubTab(subTab) {
  activeReportSubTab = subTab;
  ["ztape", "pmix", "payroll", "hourly", "audit"].forEach((k) => {
    const pane = document.getElementById("rpt-pane-" + k);
    const btn = document.getElementById("rpt-subtab-" + k);
    if (pane) pane.classList.toggle("hidden", k !== subTab);
    if (btn) {
      btn.className =
        k === subTab
          ? "px-3.5 py-2 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition"
          : k === "hourly"
          ? "px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-sky-300 border border-sky-500/40 hover:border-sky-400 transition"
          : "px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition";
    }
  });
}

function parseLineUpchargesFromMods(line) {
  if (line && line.upcharge_total !== undefined && Number(line.upcharge_total) > 0) {
    return Number(line.upcharge_total);
  }
  let extra = 0;
  (Array.isArray(line && line.mods) ? line.mods : []).forEach((m) => {
    const match = String(m || "").match(/\+\$(\d+(?:\.\d+)?)/);
    if (match) extra += parseFloat(match[1]) || 0;
  });
  return extra;
}

function recalcExpectedDrawerCash() {
  const startBank = Math.max(0, parseFloat(((document.getElementById("zt-starting-bank") || {}).value) || "0") || 0);
  const allCashSales = latestReportSnapshot ? Number(latestReportSnapshot.total_physical_cash_in || 0) : 0;
  const expected = startBank + allCashSales;
  const el = document.getElementById("zt-expected-cash-due");
  if (el) el.textContent = fmt(expected);
  if (latestReportSnapshot) {
    latestReportSnapshot.starting_drawer_cash = startBank;
    latestReportSnapshot.expected_cash_due = expected;
  }
}

function computeHourlySalesAndLaborBreakdown(closedOrders, shifts, startMs, endMs) {
  const bucketMap = {};
  function getBucketKey(ms) {
    const d = new Date(ms);
    d.setMinutes(0, 0, 0);
    return d.getTime();
  }

  (closedOrders || []).forEach((o) => {
    if (!o || !o.created_at) return;
    const ms = new Date(o.created_at).getTime();
    const bKey = getBucketKey(ms);
    if (!bucketMap[bKey]) {
      bucketMap[bKey] = { hourMs: bKey, checks: 0, grossSales: 0, netSales: 0, activeStaffSet: {}, laborCost: 0 };
    }
    const net = Number(o.subtotal !== undefined ? o.subtotal : o.total_retail || 0);
    const disc = Number(o.discount_amount || 0);
    const gross = Number(
      o.gross_subtotal !== undefined && Number(o.gross_subtotal) > 0 ? o.gross_subtotal : net + disc
    );
    bucketMap[bKey].checks += 1;
    bucketMap[bKey].grossSales += gross;
    bucketMap[bKey].netSales += net;
  });

  const cappedEnd = Math.min(endMs, Date.now());
  (shifts || []).forEach((sh) => {
    if (!sh || !sh.clock_in) return;
    const inMs = Math.max(startMs, new Date(sh.clock_in).getTime());
    const outMs = Math.min(cappedEnd, sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now());
    if (outMs <= inMs) return;
    const rate = Number(sh.hourly_rate || 0);
    const sId = sh.staff_id || sh.staff_name || "STAFF";

    let cursor = getBucketKey(inMs);
    let guard = 0;
    while (cursor < outMs && guard < 240) {
      guard += 1;
      const nextHour = cursor + 3600000;
      const overlapMs = Math.max(0, Math.min(outMs, nextHour) - Math.max(inMs, cursor));
      if (overlapMs > 0) {
        if (!bucketMap[cursor]) {
          bucketMap[cursor] = { hourMs: cursor, checks: 0, grossSales: 0, netSales: 0, activeStaffSet: {}, laborCost: 0 };
        }
        bucketMap[cursor].activeStaffSet[sId] = true;
        bucketMap[cursor].laborCost += (overlapMs / 3600000) * rate;
      }
      cursor = nextHour;
    }
  });

  return Object.values(bucketMap)
    .sort((a, b) => a.hourMs - b.hourMs)
    .map((b) => {
      const d = new Date(b.hourMs);
      const lbl = d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      const staffCount = Object.keys(b.activeStaffSet).length;
      const lPct = b.netSales > 0 ? (b.laborCost / b.netSales) * 100 : b.laborCost > 0 ? 100 : 0;
      return {
        label: lbl,
        checks: b.checks,
        grossSales: Number(b.grossSales.toFixed(2)),
        netSales: Number(b.netSales.toFixed(2)),
        staffCount,
        laborCost: Number(b.laborCost.toFixed(2)),
        laborPct: Number(lPct.toFixed(1))
      };
    });
}

async function refreshCarbonReports() {
  if (!reportWindowStartIso || !reportWindowEndIso) {
    const b = computeReportDateBounds("TODAY");
    reportWindowStartIso = b.start.toISOString();
    reportWindowEndIso = b.end.toISOString();
  }
  const winStartMs = new Date(reportWindowStartIso).getTime();
  const winEndMs = new Date(reportWindowEndIso).getTime();

  try {
    const [allOrdRows, allShiftRows, allAuditRows, allPrepRows, allDepRows, entRes, eodArchive, rbRows] =
      await Promise.all([
        fetchScopedOrFallback("orders", "created_at", false, 1000),
        fetchScopedOrFallback("timeclock_shifts", "clock_in", false, 500),
        fetchScopedOrFallback("governance_audits", "created_at", false, 500),
        fetchScopedOrFallback("prep_tickets", "created_at", false, 500),
        fetchScopedOrFallback("inventory_depletion_log", "created_at", false, 1000),
        db.from("venue_entitlements").select("*").eq("venue_id", VENUE_ID).maybeSingle(),
        fetchScopedOrFallback("eod_reports", "closed_at", false, 12),
        fetchScopedOrFallback("mod_red_book_logs", "created_at", false, 15)
      ]);

    if (entRes && entRes.data) venueEntitlements = Object.assign(venueEntitlements, entRes.data);
    redBookLogsList = rbRows || [];

    const inWin = (ts) => {
      if (!ts) return false;
      const ms = new Date(ts).getTime();
      return ms >= winStartMs && ms <= winEndMs;
    };

    const windowOrders = (allOrdRows || []).filter((o) => inWin(o.created_at));
    const closedOrders = windowOrders.filter((o) => (o.status || "CLOSED") === "CLOSED");
    const voidedOrders = windowOrders.filter((o) => o.status === "VOIDED");
    const liveOpenOrders = (allOrdRows || []).filter((o) => o.status === "OPEN");

    const shifts = (allShiftRows || []).filter((sh) => {
      if (!sh.clock_in) return false;
      const inMs = new Date(sh.clock_in).getTime();
      const outMs = sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now();
      return inMs <= winEndMs && outMs >= winStartMs;
    });
    const audits = (allAuditRows || []).filter((a) => inWin(a.created_at));
    const prepRows = (allPrepRows || []).filter((p) => inWin(p.created_at));
    const depRows = (allDepRows || []).filter((d) => inWin(d.created_at));

    let compsFromAudits = 0;
    let voidsTotal = 0;
    let noSaleAuditsCount = 0;
    const culpritCounts = {};

    audits.forEach((a) => {
      const t = String(a.action_type || a.audit_type || "").toUpperCase();
      const amt = Number(a.amount_affected || 0);
      if (["COMP_DISC", "COMP_ITEM"].includes(t)) compsFromAudits += amt;
      else if (["VOID_TICKET", "VOID_ITEM"].includes(t)) voidsTotal += amt;
      else if (t === "NO_SALE") noSaleAuditsCount += 1;
      const actor = a.requested_by || a.staff_name || "Floor Staff";
      culpritCounts[actor] = (culpritCounts[actor] || 0) + 1;
    });

    voidedOrders.forEach((vo) => {
      if (voidsTotal === 0) voidsTotal += Number(vo.subtotal || vo.total_retail || 0);
    });

    let netSales = 0,
      orderDiscountsSum = 0,
      taxCollected = 0,
      autoGratTotal = 0,
      ccTipsTotal = 0;
    let cardTenderDirect = 0,
      cashTenderDirect = 0,
      splitTenderTotal = 0,
      splitCashPart = 0,
      splitCardPart = 0;
    let houseAcctTender = 0,
      giftCardTender = 0,
      deliveryAppsTender = 0;
    let dineInSales = 0,
      dineInChecks = 0,
      toGoSales = 0,
      toGoChecks = 0,
      totalModUpcharges = 0,
      paidModCount = 0;
    let barSales = 0,
      theoBarCogs = 0,
      foodSales = 0,
      theoFoodCogs = 0;
    let vipOrdersCount = 0,
      vipRevenue = 0,
      prepaidDepositsTotal = 0;
    const vipTablesUsed = {};
    const catMap = {};
    const itemMap = {};
    const staffSalesMap = {};

    closedOrders.forEach((o) => {
      const sub = Number(o.subtotal !== undefined ? o.subtotal : o.total_retail || 0);
      const disc = Number(o.discount_amount || 0);
      const tx = Number(o.tax || 0);
      const grat = Number(o.auto_grat || 0);
      const tip = Number(o.cc_tip !== undefined ? o.cc_tip : o.tip_amount || 0);
      const tot = Number(o.total_amount !== undefined ? o.total_amount : sub + tx + grat);
      const ordCogs = Number(o.total_cogs || 0);
      const pm = String(o.payment_method || "CARD").toUpperCase();
      const mode = String(o.order_mode || "DINE_IN").toUpperCase();

      netSales += sub;
      orderDiscountsSum += disc;
      taxCollected += tx;
      autoGratTotal += grat;
      ccTipsTotal += tip;

      if (pm === "CASH") {
        cashTenderDirect += tot;
      } else if (pm === "SPLIT") {
        splitTenderTotal += tot;
        const spArr = Array.isArray(o.split_payments) ? o.split_payments : [];
        let csh = 0,
          crd = 0;
        spArr.forEach((sp) => {
          if (String(sp.tender || "").toUpperCase() === "CASH") csh += Number(sp.amount || 0);
          else crd += Number(sp.amount || 0);
        });
        if (csh === 0 && crd === 0) crd = tot;
        splitCashPart += csh;
        splitCardPart += crd;
      } else if (pm === "HOUSE_ACCOUNT") {
        houseAcctTender += tot;
      } else if (pm === "GIFT_CARD") {
        giftCardTender += tot;
      } else if (["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(pm)) {
        deliveryAppsTender += tot;
      } else {
        cardTenderDirect += tot;
      }

      if (mode === "TO_GO" || ["DOORDASH", "UBEREATS", "OTHER_DELIVERY"].includes(pm)) {
        toGoSales += sub;
        toGoChecks += 1;
      } else {
        dineInSales += sub;
        dineInChecks += 1;
      }

      const tabUpper = String(o.tab_name || o.table_code || "").toUpperCase();
      const depAmt = Number(o.prepaid_deposit_amount || 0);
      prepaidDepositsTotal += depAmt;
      let hasVipItem = false;

      (Array.isArray(o.items) ? o.items : []).forEach((ln) => {
        if (ln.voided) return;
        const qty = Number(ln.qty || 1);
        const unitPrice = Number(ln.price || 0);
        const lineSales = unitPrice * qty;
        const lineCogs = Number(ln.cogs || ln.wholesale_cogs || 0) * qty;
        const lineUp = parseLineUpchargesFromMods(ln) * qty;
        const isFood = typeof isFoodMenuItem === "function" && isFoodMenuItem(ln);
        const catName = String(ln.category || (isFood ? "FOOD" : "SPIRITS")).toUpperCase();

        if (catName.indexOf("VIP") !== -1) hasVipItem = true;
        if (lineUp > 0) {
          totalModUpcharges += lineUp;
          paidModCount += qty;
        }

        if (isFood) {
          foodSales += lineSales;
          theoFoodCogs += lineCogs;
        } else {
          barSales += lineSales;
          theoBarCogs += lineCogs;
        }

        if (!catMap[catName]) {
          catMap[catName] = { category: catName, units: 0, dineInUnits: 0, toGoUnits: 0, upcharges: 0, sales: 0, cogs: 0 };
        }
        catMap[catName].units += qty;
        if (mode === "TO_GO") catMap[catName].toGoUnits += qty;
        else catMap[catName].dineInUnits += qty;
        catMap[catName].upcharges += lineUp;
        catMap[catName].sales += lineSales;
        catMap[catName].cogs += lineCogs;

        const iKey = (ln.name || "Item") + "::" + catName;
        if (!itemMap[iKey]) {
          itemMap[iKey] = {
            name: ln.name || "Item",
            dept: isFood ? "FOOD" : "BAR",
            category: catName,
            units: 0,
            dineInUnits: 0,
            toGoUnits: 0,
            upcharges: 0,
            sales: 0,
            cogs: 0
          };
        }
        itemMap[iKey].units += qty;
        if (mode === "TO_GO") itemMap[iKey].toGoUnits += qty;
        else itemMap[iKey].dineInUnits += qty;
        itemMap[iKey].upcharges += lineUp;
        itemMap[iKey].sales += lineSales;
        itemMap[iKey].cogs += lineCogs;
      });

      if (
        tabUpper.indexOf("VIP") !== -1 ||
        tabUpper.indexOf("BOOTH") !== -1 ||
        hasVipItem ||
        Boolean(o.feeder_booking_id) ||
        depAmt > 0
      ) {
        vipOrdersCount += 1;
        vipRevenue += sub;
        if (tabUpper) vipTablesUsed[tabUpper] = true;
      }

      const sKey = o.staff_id || o.staff_name || "UNASSIGNED";
      if (!staffSalesMap[sKey]) {
        staffSalesMap[sKey] = {
          key: sKey,
          staff_id: o.staff_id || null,
          name: o.staff_name || (typeof getStaffNameById === "function" ? getStaffNameById(o.staff_id) : "Staff"),
          role: "FOH",
          checks: 0,
          netSales: 0,
          cogs: 0,
          hours: 0
        };
      }
      staffSalesMap[sKey].checks += 1;
      staffSalesMap[sKey].netSales += sub;
      staffSalesMap[sKey].cogs += ordCogs;
    });

    const compsTotal = Math.max(orderDiscountsSum, compsFromAudits);
    const grossSales = netSales + compsTotal;
    const totalPhysicalCashIn = cashTenderDirect + splitCashPart;
    const totalSettledReceipts = netSales + taxCollected + autoGratTotal + ccTipsTotal;

    let totalRegHours = 0,
      totalOtHours = 0,
      laborCostTotal = 0,
      payrollCcTips = 0,
      payrollCashTips = 0;

    const payrollRows = shifts.map((sh) => {
      const inMs = new Date(sh.clock_in).getTime();
      const outMs = sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now();
      const rawHrs = Math.max(0, (outMs - inMs) / 3600000);
      const hrs = sh.clock_out && Number(sh.hours_worked || 0) > 0 ? Number(sh.hours_worked) : rawHrs;
      const regHrs = Math.min(8, hrs);
      const otHrs = Math.max(0, hrs - 8);
      const rate = Number(sh.hourly_rate || 0);
      const wage = regHrs * rate + otHrs * rate * 1.5;
      const ccT = Number(sh.cc_tips || 0);
      const cashT = Number(sh.cash_tips !== undefined ? sh.cash_tips : sh.declared_cash_tips || 0);

      totalRegHours += regHrs;
      totalOtHours += otHrs;
      laborCostTotal += wage;
      payrollCcTips += ccT;
      payrollCashTips += cashT;

      const sKey = sh.staff_id || sh.staff_name || "UNASSIGNED";
      if (!staffSalesMap[sKey]) {
        staffSalesMap[sKey] = {
          key: sKey,
          staff_id: sh.staff_id || null,
          name: sh.staff_name || "Staff",
          role: sh.role_tier || sh.staff_role || "Staff",
          checks: 0,
          netSales: 0,
          cogs: 0,
          hours: 0
        };
      } else if (sh.role_tier || sh.staff_role) {
        staffSalesMap[sKey].role = sh.role_tier || sh.staff_role;
      }
      staffSalesMap[sKey].hours += hrs;

      return {
        name: sh.staff_name || "Staff",
        role: sh.role_tier || sh.staff_role || "Staff",
        station: sh.station_id || terminalStationId,
        active: !sh.clock_out,
        regHrs,
        otHrs,
        rate,
        wage,
        ccTips: ccT,
        cashTips: cashT,
        totalPay: wage + ccT + cashT
      };
    });

    (staffList || []).forEach((st) => {
      if (st.id && staffSalesMap[st.id]) {
        staffSalesMap[st.id].role =
          typeof getNormalizedRole === "function" ? getNormalizedRole(st) : st.role || "Staff";
        staffSalesMap[st.id].name = st.full_name;
      }
    });

    const barCogsPct = barSales > 0 ? (theoBarCogs / barSales) * 100 : 0;
    const foodCogsPct = foodSales > 0 ? (theoFoodCogs / foodSales) * 100 : 0;
    const laborPct = netSales > 0 ? (laborCostTotal / netSales) * 100 : 0;
    const totalTheoCogs = theoBarCogs + theoFoodCogs;
    const primeCostDollars = totalTheoCogs + laborCostTotal;
    const primeCostPct = netSales > 0 ? (primeCostDollars / netSales) * 100 : 0;

    const mplhList = Object.values(staffSalesMap)
      .filter((r) => r.checks > 0 || r.hours > 0)
      .map((r) => {
        const netMargin = r.netSales - r.cogs;
        const mplh = r.hours > 0 ? netMargin / r.hours : netMargin;
        return Object.assign({}, r, { netMargin, mplh });
      })
      .sort((a, b) => b.mplh - a.mplh);

    const hourlyBreakdown = computeHourlySalesAndLaborBreakdown(closedOrders, shifts, winStartMs, winEndMs);

    let barBumpMinsSum = 0,
      barBumpCount = 0,
      kitBumpMinsSum = 0,
      kitBumpCount = 0;
    prepRows.forEach((p) => {
      if (!p.bumped_at || !p.created_at) return;
      const mins = Math.max(0, (new Date(p.bumped_at).getTime() - new Date(p.created_at).getTime()) / 60000);
      const st = String(p.kds_station || p.station || "").toUpperCase();
      if (st === "KITCHEN") {
        kitBumpMinsSum += mins;
        kitBumpCount += 1;
      } else {
        barBumpMinsSum += mins;
        barBumpCount += 1;
      }
    });

    let liquorOzDepleted = 0,
      packagingUnitsDepleted = 0;
    depRows.forEach((d) => {
      const t = String(d.inventory_type || d.unit_label || "").toUpperCase();
      const q = Number(d.qty_depleted || d.quantity || 0);
      if (t.indexOf("LIQUOR") !== -1 || String(d.unit_label || "").toLowerCase() === "oz") {
        liquorOzDepleted += q;
      } else if (t.indexOf("DRY") !== -1 || String(d.depletion_layer || "").indexOf("TOGO") !== -1) {
        packagingUnitsDepleted += q;
      }
    });

    const openTabsLiability = liveOpenOrders.reduce(
      (s, o) => s + Number(o.total_amount || o.subtotal || o.total_retail || 0),
      0
    );
    const startBankVal = Math.max(0, parseFloat(((document.getElementById("zt-starting-bank") || {}).value) || "0") || 0);
    const expectedCashDue = startBankVal + totalPhysicalCashIn;
    const bDateStr = toLocalIsoDateStr(new Date(reportWindowStartIso));
    const matchingRedBooks = (redBookLogsList || []).filter((rb) => String(rb.business_date || "") === bDateStr);

    latestReportSnapshot = {
      business_date: bDateStr,
      window_start: reportWindowStartIso,
      window_end: reportWindowEndIso,
      gross_sales: Number(grossSales.toFixed(2)),
      comps_total: Number(compsTotal.toFixed(2)),
      voids_total: Number(voidsTotal.toFixed(2)),
      net_sales: Number(netSales.toFixed(2)),
      tax_collected: Number(taxCollected.toFixed(2)),
      tax_buckets_summary:
        typeof venueTaxBuckets !== "undefined" && Array.isArray(venueTaxBuckets)
          ? venueTaxBuckets.map((b) => ({
              label: b.label || b.name || "Tax",
              rate: Number(b.rate || b.rate_pct || 0),
              applies_to: b.applies_to || "ALL"
            }))
          : [],
      revenue_centers_summary: {
        gross_sales: Number(grossSales.toFixed(2)),
        net_sales: Number(netSales.toFixed(2)),
        tax_collected: Number(taxCollected.toFixed(2)),
        custom_categories:
          typeof customVenueCategories !== "undefined" && Array.isArray(customVenueCategories)
            ? customVenueCategories
            : []
      },
      cc_tips_total: Number(ccTipsTotal.toFixed(2)),
      auto_grat_total: Number(autoGratTotal.toFixed(2)),
      total_settled_receipts: Number(totalSettledReceipts.toFixed(2)),
      card_tender_total: Number(cardTenderDirect.toFixed(2)),
      cash_tender_total: Number(cashTenderDirect.toFixed(2)),
      split_tender_total: Number(splitTenderTotal.toFixed(2)),
      split_cash_part: Number(splitCashPart.toFixed(2)),
      split_card_part: Number(splitCardPart.toFixed(2)),
      house_account_tender_total: Number(houseAcctTender.toFixed(2)),
      gift_card_tender_total: Number(giftCardTender.toFixed(2)),
      delivery_apps_tender_total: Number(deliveryAppsTender.toFixed(2)),
      total_physical_cash_in: Number(totalPhysicalCashIn.toFixed(2)),
      starting_drawer_cash: Number(startBankVal.toFixed(2)),
      expected_cash_due: Number(expectedCashDue.toFixed(2)),
      bar_sales: Number(barSales.toFixed(2)),
      theo_bar_cogs: Number(theoBarCogs.toFixed(2)),
      bar_cogs_pct: Number(barCogsPct.toFixed(2)),
      food_sales: Number(foodSales.toFixed(2)),
      theo_food_cogs: Number(theoFoodCogs.toFixed(2)),
      food_cogs_pct: Number(foodCogsPct.toFixed(2)),
      labor_cost_total: Number(laborCostTotal.toFixed(2)),
      labor_pct: Number(laborPct.toFixed(2)),
      prime_cost_pct: Number(primeCostPct.toFixed(2)),
      closed_checks_count: closedOrders.length,
      open_tabs_count: liveOpenOrders.length,
      open_tabs_liability: Number(openTabsLiability.toFixed(2)),
      no_sale_count: Math.max(noSaleAuditsCount, shiftNoSaleCount),
      categories: Object.values(catMap).sort((a, b) => b.sales - a.sales),
      items: Object.values(itemMap).sort((a, b) => b.sales - a.sales),
      payroll: payrollRows,
      hourly: hourlyBreakdown,
      mplh: mplhList,
      audits,
      red_book_entries: matchingRedBooks,
      bar_kds_avg_mins: barBumpCount > 0 ? barBumpMinsSum / barBumpCount : 0,
      bar_kds_bumped: barBumpCount,
      kitchen_kds_avg_mins: kitBumpCount > 0 ? kitBumpMinsSum / kitBumpCount : 0,
      kitchen_kds_bumped: kitBumpCount,
      liquor_oz_depleted: liquorOzDepleted,
      packaging_units_depleted: packagingUnitsDepleted,
      culprit_counts: culpritCounts,
      vip_orders_count: vipOrdersCount,
      vip_revenue: vipRevenue,
      vip_tables_count: Object.keys(vipTablesUsed).length,
      prepaid_deposits_total: prepaidDepositsTotal
    };
latestReportSnapshot.custom_categories =
      typeof customVenueCategories !== "undefined" ? customVenueCategories.slice() : [];
    latestReportSnapshot.dynamic_category_rollup = computeDynamicCategoryRollup(
      closedOrders,
      latestReportSnapshot.custom_categories
    );
    latestReportSnapshot.revenue_centers_summary = Object.assign(
      {},
      latestReportSnapshot.revenue_centers_summary || {},
      {
        custom_categories: latestReportSnapshot.custom_categories,
        dynamic_category_rollup: latestReportSnapshot.dynamic_category_rollup
      }
    );
    renderReportsDashboard(
      latestReportSnapshot,
      dineInSales,
      dineInChecks,
      toGoSales,
      toGoChecks,
      totalModUpcharges,
      paidModCount,
      totalRegHours,
      totalOtHours,
      payrollCcTips,
      payrollCashTips,
      eodArchive
    );
  } catch (err) {
    showCarbonToast("Reports telemetry error: " + (err.message || err), "error");
  }
}
function renderReportsDashboard(
  snap,
  dineInSales,
  dineInChecks,
  toGoSales,
  toGoChecks,
  totalModUpcharges,
  paidModCount,
  totalRegHours,
  totalOtHours,
  payrollCcTips,
  payrollCashTips,
  eodArchive
) {
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setTxt("rpt-kpi-bar-pct", snap.bar_cogs_pct.toFixed(1) + "%");
  setTxt("rpt-kpi-bar-sub", fmt(snap.theo_bar_cogs) + " COGS on " + fmt(snap.bar_sales) + " Bar Sales");
  const gBar = document.getElementById("rpt-guard-bar");
  const barOk = snap.bar_cogs_pct <= 14.0;
  if (gBar) {
    gBar.textContent = barOk ? "✓ ≤ 14.0% Guardrail" : "⚠ +" + (snap.bar_cogs_pct - 14.0).toFixed(1) + "% Drift";
    gBar.className =
      "px-2 py-0.5 rounded text-[10px] font-black " +
      (barOk ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-300");
  }

  setTxt("rpt-kpi-food-pct", snap.food_cogs_pct.toFixed(1) + "%");
  setTxt("rpt-kpi-food-sub", fmt(snap.theo_food_cogs) + " COGS on " + fmt(snap.food_sales) + " Food Sales");
  const gFood = document.getElementById("rpt-guard-food");
  const foodOk = snap.food_cogs_pct <= 22.0;
  if (gFood) {
    gFood.textContent = foodOk ? "✓ ≤ 22.0% Guardrail" : "⚠ +" + (snap.food_cogs_pct - 22.0).toFixed(1) + "% Drift";
    gFood.className =
      "px-2 py-0.5 rounded text-[10px] font-black " +
      (foodOk ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-300");
  }

  setTxt("rpt-kpi-labor-pct", snap.labor_pct.toFixed(1) + "%");
  setTxt("rpt-kpi-labor-sub", fmt(snap.labor_cost_total) + " Wages on " + fmt(snap.net_sales) + " Net Sales");
  setTxt("rpt-guard-labor", snap.payroll.length + " Shift(s)");

  const primeEl = document.getElementById("rpt-kpi-prime-pct");
  if (primeEl) {
    primeEl.textContent = snap.prime_cost_pct.toFixed(1) + "%";
    primeEl.className =
      "text-2xl font-black " + (snap.prime_cost_pct <= 55.0 ? "text-emerald-400" : "text-rose-400");
  }
  setTxt(
    "rpt-kpi-prime-sub",
    fmt(snap.theo_bar_cogs + snap.theo_food_cogs + snap.labor_cost_total) + " Prime on " + fmt(snap.net_sales) + " Net"
  );

  const mplhBody = document.getElementById("rpt-mplh-tbody");
  if (mplhBody) {
    mplhBody.innerHTML = snap.mplh.length
      ? snap.mplh
          .map(
            (r, idx) =>
              '<tr class="hover:bg-slate-900/60">' +
              '<td class="py-2 pr-3 font-black rehg-gold">#' +
              (idx + 1) +
              "</td>" +
              '<td class="py-2 pr-3 font-bold text-white">' +
              escHtml(r.name) +
              "</td>" +
              '<td class="py-2 pr-3 text-slate-400 uppercase text-[11px]">' +
              escHtml(r.role) +
              "</td>" +
              '<td class="py-2 pr-3 text-right text-slate-300">' +
              r.checks +
              "</td>" +
              '<td class="py-2 pr-3 text-right font-bold text-white">' +
              fmt(r.netSales) +
              "</td>" +
              '<td class="py-2 pr-3 text-right text-amber-300">' +
              fmt(r.cogs) +
              "</td>" +
              '<td class="py-2 pr-3 text-right font-bold text-sky-300">' +
              fmt(r.netMargin) +
              "</td>" +
              '<td class="py-2 pr-3 text-right text-slate-300">' +
              r.hours.toFixed(2) +
              "h</td>" +
              '<td class="py-2 text-right font-black text-emerald-400">' +
              fmt(r.mplh) +
              "/hr</td>" +
              "</tr>"
          )
          .join("")
      : '<tr><td colspan="9" class="py-4 text-center text-slate-500">0 shifts / closed checks in selected window.</td></tr>';
  }

  const warnEl = document.getElementById("zt-open-tabs-warning");
  if (warnEl) warnEl.classList.toggle("hidden", snap.open_tabs_count === 0);
  setTxt("zt-open-tabs-count", snap.open_tabs_count);
  setTxt("zt-open-tabs-liability", fmt(snap.open_tabs_liability));

  setTxt("zt-gross-sales", fmt(snap.gross_sales));
  setTxt("zt-comps-total", fmt(snap.comps_total));
  setTxt("zt-voids-total", fmt(snap.voids_total));
  setTxt("zt-net-sales", fmt(snap.net_sales));
  setTxt("zt-tax-collected", fmt(snap.tax_collected));
  setTxt("zt-auto-grat", fmt(snap.auto_grat_total));
  setTxt("zt-cc-tips", fmt(snap.cc_tips_total));
  setTxt("zt-total-receipts", fmt(snap.total_settled_receipts));

  setTxt("zt-card-tender", fmt(snap.card_tender_total));
  setTxt("zt-cash-tender", fmt(snap.cash_tender_total));
  setTxt("zt-split-tender", fmt(snap.split_tender_total));
  setTxt("zt-split-cash-part", fmt(snap.split_cash_part));
  setTxt("zt-split-card-part", fmt(snap.split_card_part));
  setTxt("zt-house-acct-tender", fmt(snap.house_account_tender_total));
  setTxt("zt-gift-card-tender", fmt(snap.gift_card_tender_total));
  setTxt("zt-delivery-tender", fmt(snap.delivery_apps_tender_total));
  setTxt("zt-closed-count", snap.closed_checks_count);
  setTxt("zt-open-count", snap.open_tabs_count);
  setTxt("zt-nosale-count", snap.no_sale_count);
  setTxt("zt-expected-cash-due", fmt(snap.expected_cash_due));
  renderZReportEmailChips();

  const archEl = document.getElementById("zt-sealed-archive-list");
  if (archEl) {
    archEl.innerHTML =
      eodArchive && eodArchive.length
        ? eodArchive
            .map((z) => {
              const ts = z.closed_at || z.created_at;
              const dt = ts
                ? new Date(ts).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                  })
                : z.business_date || "";
              const staffWho = z.closed_by_staff || z.closed_by || "MOD";
              const netVal = z.net_sales !== undefined ? z.net_sales : z.gross_sales;
              const expCash = z.expected_cash_due !== undefined ? fmt(z.expected_cash_due) : fmt(0);
              const pPct = z.prime_cost_pct !== undefined ? Number(z.prime_cost_pct || 0).toFixed(1) + "%" : "--";
              const rbCnt =
                z.payload_json && Array.isArray(z.payload_json.red_book_entries)
                  ? z.payload_json.red_book_entries.length
                  : 0;
              return (
                '<div class="rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">' +
                '<div><span class="font-black text-emerald-400">🔒 ' +
                escHtml(z.business_date || dt) +
                '</span> <span class="text-slate-400">• Sealed by ' +
                escHtml(staffWho) +
                " (" +
                escHtml(dt) +
                ")</span>" +
                (rbCnt > 0
                  ? ' <span class="ml-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">📕 Red Book Attached</span>'
                  : "") +
                '</div><div class="font-bold text-white">Net: ' +
                fmt(netVal) +
                ' • Cash Due: <span class="text-amber-300">' +
                expCash +
                '</span> • Prime: <span class="text-sky-300">' +
                pPct +
                "</span></div></div>"
              );
            })
            .join("")
        : '<div class="text-slate-500 py-2">0 sealed Z-Tapes recorded for this venue.</div>';
  }

  const dinePct = snap.net_sales > 0 ? ((dineInSales / snap.net_sales) * 100).toFixed(1) : "0.0";
  const togoPct = snap.net_sales > 0 ? ((toGoSales / snap.net_sales) * 100).toFixed(1) : "0.0";
  setTxt("pmix-dinein-sales", fmt(dineInSales));
  setTxt("pmix-dinein-meta", dineInChecks + " check(s) (" + dinePct + "%)");
  setTxt("pmix-togo-sales", fmt(toGoSales));
  setTxt("pmix-togo-meta", toGoChecks + " check(s) (" + togoPct + "%)");
  setTxt("pmix-upcharges-sales", fmt(totalModUpcharges));
  setTxt("pmix-upcharges-meta", paidModCount + " paid modifier line(s)");

  const catBody = document.getElementById("pmix-category-tbody");
  if (catBody) {
    catBody.innerHTML = snap.categories.length
      ? snap.categories
          .map((c) => {
            const mPct = c.sales > 0 ? (((c.sales - c.cogs) / c.sales) * 100).toFixed(1) : "0.0";
            return (
              "<tr>" +
              '<td class="p-3 font-black text-white">' +
              escHtml(c.category) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-slate-200">' +
              c.units +
              "</td>" +
              '<td class="p-3 text-right text-slate-400">' +
              c.dineInUnits +
              " / " +
              c.toGoUnits +
              "</td>" +
              '<td class="p-3 text-right text-sky-300">' +
              fmt(c.upcharges) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-white">' +
              fmt(c.sales) +
              "</td>" +
              '<td class="p-3 text-right text-amber-300">' +
              fmt(c.cogs) +
              "</td>" +
              '<td class="p-3 text-right font-black text-emerald-400">' +
              mPct +
              "%</td>" +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="7" class="p-4 text-center text-slate-500">0 items sold in selected window.</td></tr>';
  }

  const itemBody = document.getElementById("pmix-items-tbody");
  if (itemBody) {
    itemBody.innerHTML = snap.items.length
      ? snap.items
          .map((it) => {
            const mPct = it.sales > 0 ? (((it.sales - it.cogs) / it.sales) * 100).toFixed(1) : "0.0";
            return (
              "<tr>" +
              '<td class="p-3 font-bold text-white">' +
              escHtml(it.name) +
              "</td>" +
              '<td class="p-3 text-slate-400 text-[11px]">' +
              escHtml(it.dept + " • " + it.category) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-slate-200">' +
              it.units +
              "</td>" +
              '<td class="p-3 text-right text-slate-400">' +
              it.dineInUnits +
              " / " +
              it.toGoUnits +
              "</td>" +
              '<td class="p-3 text-right text-sky-300">' +
              fmt(it.upcharges) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-white">' +
              fmt(it.sales) +
              "</td>" +
              '<td class="p-3 text-right text-amber-300">' +
              fmt(it.cogs) +
              "</td>" +
              '<td class="p-3 text-right font-black text-emerald-400">' +
              mPct +
              "%</td>" +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="8" class="p-4 text-center text-slate-500">0 items sold in selected window.</td></tr>';
  }

  setTxt("pay-summary-hours", totalRegHours.toFixed(2) + " / " + totalOtHours.toFixed(2) + " hrs");
  setTxt("pay-summary-wages", fmt(snap.labor_cost_total));
  setTxt("pay-summary-cctips", fmt(payrollCcTips));
  setTxt("pay-summary-cashtips", fmt(payrollCashTips));

  const payBody = document.getElementById("pay-shifts-tbody");
  if (payBody) {
    payBody.innerHTML = snap.payroll.length
      ? snap.payroll
          .map(
            (p) =>
              "<tr>" +
              '<td class="p-3 font-bold text-white">' +
              escHtml(p.name) +
              "</td>" +
              '<td class="p-3 text-slate-400 text-[11px]">' +
              escHtml(p.role + " • " + p.station) +
              "</td>" +
              '<td class="p-3">' +
              (p.active
                ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">● LIVE SHIFT</span>'
                : '<span class="px-2 py-0.5 rounded bg-slate-900 text-slate-400 text-[10px] font-bold">CLOSED</span>') +
              "</td>" +
              '<td class="p-3 text-right text-slate-200">' +
              p.regHrs.toFixed(2) +
              "</td>" +
              '<td class="p-3 text-right text-amber-300">' +
              p.otHrs.toFixed(2) +
              "</td>" +
              '<td class="p-3 text-right text-slate-400">' +
              fmt(p.rate) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-sky-300">' +
              fmt(p.wage) +
              "</td>" +
              '<td class="p-3 text-right font-bold text-emerald-400">' +
              fmt(p.ccTips) +
              "</td>" +
              '<td class="p-3 text-right text-amber-300">' +
              fmt(p.cashTips) +
              "</td>" +
              '<td class="p-3 text-right font-black text-white">' +
              fmt(p.totalPay) +
              "</td>" +
              "</tr>"
          )
          .join("")
      : '<tr><td colspan="10" class="p-4 text-center text-slate-500">0 timeclock shifts recorded in selected window.</td></tr>';
  }

  const hrBody = document.getElementById("rpt-hourly-tbody");
  if (hrBody) {
    hrBody.innerHTML = snap.hourly.length
      ? snap.hourly
          .map((h) => {
            const highLabor = h.laborPct > 30;
            return (
              "<tr>" +
              '<td class="p-3 font-bold text-white">' +
              escHtml(h.label) +
              "</td>" +
              '<td class="p-3 text-right text-slate-300">' +
              h.checks +
              "</td>" +
              '<td class="p-3 text-right font-bold text-slate-200">' +
              fmt(h.grossSales) +
              "</td>" +
              '<td class="p-3 text-right font-black text-emerald-400">' +
              fmt(h.netSales) +
              "</td>" +
              '<td class="p-3 text-right text-slate-300">' +
              h.staffCount +
              "</td>" +
              '<td class="p-3 text-right font-bold text-sky-300">' +
              fmt(h.laborCost) +
              "</td>" +
              '<td class="p-3 text-right font-black ' +
              (highLabor ? "text-rose-400" : "text-emerald-300") +
              '">' +
              h.laborPct.toFixed(1) +
              "%</td>" +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="7" class="p-4 text-center text-slate-500">0 active service hours recorded in selected window.</td></tr>';
  }

  setTxt("audit-bar-kds-avg", snap.bar_kds_avg_mins.toFixed(1) + "m");
  setTxt("audit-bar-kds-sub", snap.bar_kds_bumped + " bumped Service Bar check(s)");
  setTxt("audit-kitchen-kds-avg", snap.kitchen_kds_avg_mins.toFixed(1) + "m");
  setTxt("audit-kitchen-kds-sub", snap.kitchen_kds_bumped + " bumped Kitchen check(s)");
  const totalAuditDollars = snap.audits.reduce((s, a) => s + Number(a.amount_affected || 0), 0);
  setTxt("audit-override-total", snap.audits.length + " (" + fmt(totalAuditDollars) + ")");
  setTxt("audit-nosale-total", String(snap.no_sale_count));

  const auditBody = document.getElementById("audit-events-tbody");
  if (auditBody) {
    auditBody.innerHTML = snap.audits.length
      ? snap.audits
          .map((a) => {
            const ts = a.created_at
              ? new Date(a.created_at).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit"
                })
              : "";
            return (
              "<tr>" +
              '<td class="p-3 text-slate-400 whitespace-nowrap">' +
              escHtml(ts) +
              "</td>" +
              '<td class="p-3 font-black text-rose-400">' +
              escHtml(a.action_type || a.audit_type || "OVERRIDE") +
              "</td>" +
              '<td class="p-3 text-white">' +
              escHtml(a.requested_by || a.staff_name || "--") +
              "</td>" +
              '<td class="p-3 text-emerald-300 font-bold">' +
              escHtml(a.approved_by || a.approver_name || "--") +
              "</td>" +
              '<td class="p-3 text-slate-300">' +
              escHtml(a.summary || a.reason || "--") +
              "</td>" +
              '<td class="p-3 text-right font-black text-amber-300">' +
              fmt(a.amount_affected || 0) +
              "</td>" +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="6" class="p-4 text-center text-slate-500">0 governance audits recorded in selected window.</td></tr>';
  }

  renderReportsExtensionCartridges(snap);
}

function isCartridgeUnlocked(key) {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) {
    return ["BAR", "KITCHEN", "FEEDER", "LOSS"].includes(String(key || "").toUpperCase());
  }
  const e = venueEntitlements || {};
  if (key === "LOSS") return Boolean(e.loss_engine_enabled || e.loss_engine_active || e.loss_enabled);
  if (key === "KITCHEN") return Boolean(e.kitchen_engine_enabled || e.kitchen_engine_active || e.kitchen_enabled);
  if (key === "BAR") return Boolean(e.bar_engine_enabled || e.bar_engine_active || e.bar_enabled);
  if (key === "FEEDER") return Boolean(e.feeder_engine_enabled || e.feeder_engine_active || e.feeder_enabled);
  return false;
}

function resolveModuleCheckoutHref(key, bundleAll) {
  if (window.CarbonModuleRoutes && typeof window.CarbonModuleRoutes.buildUpgradeUrl === "function") {
    return window.CarbonModuleRoutes.buildUpgradeUrl(key, Boolean(bundleAll));
  }
  const raw = bundleAll
    ? "https://buy.stripe.com/fZuaEPgTL2iA7Wd7n55Ne10"
    : "https://buy.stripe.com/bJe00bbzr8GYfoFcHp5Ne11";
  return formatStripeUrlWithRef(raw);
}

function formatSuiteUrlWithParams(moduleKeyOrFile) {
  const mapByKey = {
    BAR: "./index (49).html",
    KITCHEN: "./index (53).html",
    FEEDER: "./index (51).html",
    LOSS: "./index (52).html"
  };
  const keyU = String(moduleKeyOrFile || "").trim().toUpperCase();
  const rawBase = mapByKey[keyU] || String(moduleKeyOrFile || "./index.html").split("?")[0];
  const base = /^https?:\/\//i.test(rawBase) ? "./index.html" : rawBase;
  const params = new URLSearchParams();
  if (typeof VENUE_CODE !== "undefined" && VENUE_CODE) params.set("venue", String(VENUE_CODE));
  if (typeof VENUE_ID !== "undefined" && VENUE_ID) {
    params.set("venue_id", String(VENUE_ID));
    params.set("v", String(VENUE_ID));
  }
  const qs = params.toString();
  return base + (qs ? "?" + qs : "");
}

function formatStripeUrlWithRef(rawUrl) {
  const base = String(rawUrl || "").split("?")[0];
  const sep = base.indexOf("?") === -1 ? "?" : "&";
  return base + sep + "client_reference_id=" + encodeURIComponent(VENUE_ID || "");
}

function syncCrossSuiteAndStripeAnchors() {
  document.querySelectorAll('a[href*="buy.stripe.com"]').forEach((a) => {
    a.href = formatStripeUrlWithRef(a.href);
  });
}

function renderReportsExtensionCartridges(snap) {
  const grid = document.getElementById("rpt-extension-cartridges-grid");
  if (!grid) return;

  const topCulprit =
    Object.keys(snap.culprit_counts || {}).sort((a, b) => snap.culprit_counts[b] - snap.culprit_counts[a])[0] ||
    "Station #1";
  const foodLeakDollars = Math.max(0, snap.theo_food_cogs - snap.food_sales * 0.22);
  const barLeakDollars = Math.max(0, snap.theo_bar_cogs - snap.bar_sales * 0.14);

  const cards = [
    {
      key: "LOSS",
      unlocked: isCartridgeUnlocked("LOSS"),
      badge: "🔴 CARBON | LOSS",
      accent: "text-rose-400",
      border: "border-rose-500/40",
      routeLabel: "./index (52).html",
      singleUrl: resolveModuleCheckoutHref("LOSS", false),
      bundleUrl: resolveModuleCheckoutHref("LOSS", true),
      bodyHtml: isCartridgeUnlocked("LOSS")
        ? '<div class="text-xs text-slate-200 space-y-1.5">' +
          "<div>Overrides + No-Sales: <strong class=\"text-rose-400\">" +
          snap.audits.length +
          " (" +
          fmt(snap.comps_total + snap.voids_total) +
          ") • " +
          snap.no_sale_count +
          " Drawer Pops</strong></div>" +
          "<div>Packaging Units Depleted: <strong>" +
          snap.packaging_units_depleted +
          " units</strong></div>" +
          '<div class="text-[11px] text-emerald-300">Top Override Origin: ' +
          escHtml(topCulprit) +
          "</div></div>"
        : '<div class="text-xs text-slate-300 space-y-1.5">' +
          '<div class="font-black text-rose-300 uppercase">ACCESS DENIED</div>' +
          "<div><strong>" +
          snap.audits.length +
          "</strong> override(s), <strong>" +
          snap.no_sale_count +
          "</strong> No-Sale pop(s) & <strong>" +
          snap.packaging_units_depleted +
          "</strong> pkg units logged.</div></div>"
    },
    {
      key: "KITCHEN",
      unlocked: isCartridgeUnlocked("KITCHEN"),
      badge: "🟢 CARBON | KITCHEN",
      accent: "text-emerald-400",
      border: "border-emerald-500/40",
      routeLabel: "./index (53).html",
      singleUrl: resolveModuleCheckoutHref("KITCHEN", false),
      bundleUrl: resolveModuleCheckoutHref("KITCHEN", true),
      bodyHtml: isCartridgeUnlocked("KITCHEN")
        ? '<div class="text-xs text-slate-200 space-y-1.5">' +
          '<div>Live Food COGS: <strong class="text-emerald-300">' +
          snap.food_cogs_pct.toFixed(1) +
          "%</strong> (vs. 22.0% Target)</div>" +
          "<div>Variance vs. Guardrail: <strong>" +
          fmt(foodLeakDollars) +
          "</strong></div></div>"
        : '<div class="text-xs text-slate-300 space-y-1.5">' +
          '<div class="font-black text-rose-300 uppercase">ACCESS DENIED</div>' +
          "<div>Food COGS running at <strong>" +
          snap.food_cogs_pct.toFixed(1) +
          "%</strong> vs. 22% guardrail.</div></div>"
    },
    {
      key: "BAR",
      unlocked: isCartridgeUnlocked("BAR"),
      badge: "🟡 CARBON | BAR",
      accent: "text-amber-400",
      border: "border-amber-500/40",
      routeLabel: "./index (49).html",
      singleUrl: resolveModuleCheckoutHref("BAR", false),
      bundleUrl: resolveModuleCheckoutHref("BAR", true),
      bodyHtml: isCartridgeUnlocked("BAR")
        ? '<div class="text-xs text-slate-200 space-y-1.5">' +
          '<div>Theoretical Depletion: <strong class="text-amber-300">' +
          snap.liquor_oz_depleted.toFixed(1) +
          " oz</strong></div>" +
          "<div>Pour Cost: <strong>" +
          snap.bar_cogs_pct.toFixed(1) +
          "%</strong> (Drift: " +
          fmt(barLeakDollars) +
          ")</div></div>"
        : '<div class="text-xs text-slate-300 space-y-1.5">' +
          '<div class="font-black text-rose-300 uppercase">ACCESS DENIED</div>' +
          "<div><strong>" +
          snap.liquor_oz_depleted.toFixed(1) +
          " oz</strong> depleted (" +
          snap.bar_cogs_pct.toFixed(1) +
          "% vs. 14% target).</div></div>"
    },
    {
      key: "FEEDER",
      unlocked: isCartridgeUnlocked("FEEDER"),
      badge: "🔵 CARBON | FEEDER",
      accent: "text-sky-400",
      border: "border-sky-500/40",
      routeLabel: "./index (51).html",
      singleUrl: resolveModuleCheckoutHref("FEEDER", false),
      bundleUrl: resolveModuleCheckoutHref("FEEDER", true),
      bodyHtml: isCartridgeUnlocked("FEEDER")
        ? '<div class="text-xs text-slate-200 space-y-1.5">' +
          '<div>VIP Booths / Checks: <strong class="text-sky-300">' +
          snap.vip_tables_count +
          " table(s) / " +
          snap.vip_orders_count +
          " check(s)</strong></div>" +
          "<div>VIP Sales: <strong>" +
          fmt(snap.vip_revenue) +
          '</strong> • Prepaid Deposits: <strong class="text-emerald-300">' +
          fmt(snap.prepaid_deposits_total) +
          "</strong></div></div>"
        : '<div class="text-xs text-slate-300 space-y-1.5">' +
          '<div class="font-black text-rose-300 uppercase">ACCESS DENIED</div>' +
          "<div>VIP / Booth Activity: <strong>" +
          snap.vip_orders_count +
          " check(s)</strong> (" +
          fmt(snap.vip_revenue) +
          ").</div></div>"
    }
  ];

  grid.innerHTML = cards
    .map((c) => {
      const openBtn = c.unlocked
        ? '<button type="button" onclick="window.CarbonModuleRoutes && window.CarbonModuleRoutes.openModule(\'' +
          c.key +
          '\')" class="w-full text-center py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase transition">↗ Open ' +
          c.key +
          " (" +
          escHtml(c.routeLabel) +
          ")</button>"
        : '<button type="button" onclick="window.CarbonModuleRoutes && window.CarbonModuleRoutes.promptUpgrade(\'' +
          c.key +
          '\')" class="w-full text-center py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-black uppercase transition">ACCESS DENIED</button>';

      return (
        '<div class="titanium-panel rounded-2xl p-4 border ' +
        c.border +
        ' flex flex-col justify-between gap-3"><div class="space-y-2"><div class="flex items-center justify-between gap-1"><span class="text-xs font-black uppercase ' +
        c.accent +
        '">' +
        c.badge +
        '</span><span class="px-2 py-0.5 rounded text-[9px] font-black uppercase ' +
        (c.unlocked
          ? "bg-emerald-500/20 text-emerald-300"
          : "bg-rose-500/20 border border-rose-500/40 text-rose-300") +
        '">' +
        (c.unlocked ? "● SYNCED" : "ACCESS DENIED") +
        "</span></div>" +
        c.bodyHtml +
        "</div>" +
        '<div class="space-y-1.5">' +
        openBtn +
        '<a href="' +
        escHtml(c.singleUrl) +
        '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 text-xs font-black uppercase transition">Single License ($497)</a>' +
        '<a href="' +
        escHtml(c.bundleUrl) +
        '" target="_blank" rel="noopener noreferrer" class="block text-center py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 text-xs font-black uppercase transition">All 4 Suites ($1,595)</a>' +
        "</div></div>"
      );
    })
    .join("");
  syncCrossSuiteAndStripeAnchors();
}

function renderModularCartridgeDock(rollup, closedCount) {
  const grid = document.getElementById("cartridge-dock-grid");
  if (!grid) return;
  const r = rollup || {};
  const periodLbl = r.period || "DAILY";
  const ozDepleted = Number(r.liquor_oz_depleted || 0).toFixed(1);
  const liqCogs = fmt(r.liquor_cogs_burned || 0);
  const pkgUnits = Number(r.total_packaging_units || 0);
  const pkgCogs = fmt(r.total_packaging_cogs || 0);
  const phantomVar = Number(r.phantom_guest_variance || 0);
  const cvCount = Number(r.comp_void_count || 0);
  const cvAmt = fmt(r.comp_void_dollars || 0);
  const lowLiq = Array.isArray(r.low_par_liquor) ? r.low_par_liquor : [];
  const lowDry = Array.isArray(r.low_par_dry_goods) ? r.low_par_dry_goods : [];

  const cards = [
    {
      key: "BAR",
      active: isCartridgeUnlocked("BAR"),
      title: "CARBON | BAR",
      border: "border-amber-500/40",
      accent: "text-amber-400",
      checkout: resolveModuleCheckoutHref("BAR"),
      unlockedHtml:
        '<div class="text-xs text-slate-200 space-y-1">' +
        "<div><strong>" +
        ozDepleted +
        " oz</strong> depleted (" +
        periodLbl +
        ') • Pour Burn: <strong class="text-amber-300">' +
        liqCogs +
        "</strong></div>" +
        '<div class="text-[11px] text-rose-300 font-bold">Low-Par Bottles: ' +
        (lowLiq.length
          ? lowLiq.map((b) => escHtml(b.bottle_name) + " (" + b.bottles_on_hand + " btl)").join(", ")
          : "None") +
        "</div></div>",
      lockedTeaser:
        "ACCESS DENIED — " + ozDepleted + " oz depleted across " + closedCount + " closed checks (" + periodLbl + ")."
    },
    {
      key: "KITCHEN",
      active: isCartridgeUnlocked("KITCHEN"),
      title: "CARBON | KITCHEN",
      border: "border-emerald-500/40",
      accent: "text-emerald-400",
      checkout: resolveModuleCheckoutHref("KITCHEN"),
      unlockedHtml:
        '<div class="text-xs text-slate-200 space-y-1">' +
        "<div>Layer-1 & To-Go Units Burned: <strong>" +
        pkgUnits +
        " units</strong> (" +
        pkgCogs +
        ")</div>" +
        '<div class="text-[11px] text-amber-300 font-bold">Low-Par BOH SKUs: ' +
        (lowDry.length
          ? lowDry.map((d) => escHtml(d.item_name) + " (" + d.on_hand_qty + ")").join(", ")
          : "None") +
        "</div></div>",
      lockedTeaser: "ACCESS DENIED — " + pkgUnits + " BOH & To-Go disposables tracked (" + periodLbl + ")."
    },
    {
      key: "LOSS",
      active: isCartridgeUnlocked("LOSS"),
      title: "CARBON | LOSS",
      border: "border-rose-500/40",
      accent: "text-rose-400",
      checkout: resolveModuleCheckoutHref("LOSS"),
      unlockedHtml:
        '<div class="text-xs text-slate-200 space-y-1">' +
        '<div>Model A vs. Model B Variance: <strong class="text-rose-400">' +
        phantomVar +
        " gap(s)</strong></div>" +
        "<div>Packaging COGS (" +
        periodLbl +
        "): <strong>" +
        pkgCogs +
        "</strong> • Comps/Voids: <strong>" +
        cvCount +
        " (" +
        cvAmt +
        ")</strong></div></div>",
      lockedTeaser: "ACCESS DENIED — " + cvCount + " Override(s) (" + cvAmt + ") & No-Sale telemetry (" + periodLbl + ")."
    },
    {
      key: "PORTAL",
      active: isCartridgeUnlocked("PORTAL"),
      title: "CARBON | SOVEREIGN PORTAL",
      border: "border-yellow-500/40",
      accent: "rehg-gold",
      checkout: resolveModuleCheckoutHref("PORTAL"),
      unlockedHtml:
        '<div class="text-xs text-slate-200">Executive Governance, MOD Red Book & Nightly Z-Tape Cloud Vault live-synced.</div>',
      lockedTeaser: "ACCESS DENIED — Activate via Stripe to sync Z-Reports, Red Book logs & dashboards."
    }
  ];

  grid.innerHTML = cards
    .map((c) => {
      if (c.active) {
        const launchBtn =
          c.key !== "PORTAL"
            ? '<button type="button" onclick="window.CarbonModuleRoutes && window.CarbonModuleRoutes.openModule(\'' +
              c.key +
              '\')" class="w-full text-center py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase transition">↗ Open ' +
              escHtml(c.title) +
              "</button>"
            : "";
        return (
          '<div class="titanium-panel rounded-2xl p-4 border ' +
          c.border +
          ' flex flex-col justify-between gap-3"><div><div class="flex items-center justify-between gap-2 mb-2"><span class="text-xs font-black uppercase tracking-wider ' +
          c.accent +
          '">' +
          c.title +
          '</span><span class="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black">● SYNCED</span></div>' +
          c.unlockedHtml +
          '</div><div class="space-y-1.5">' +
          launchBtn +
          '<a href="' +
          escHtml(c.checkout) +
          '" target="_blank" rel="noopener noreferrer" class="block text-center py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-black text-amber-300 transition">Stripe Payment Link</a></div></div>'
        );
      }
      return (
        '<div class="titanium-panel rounded-2xl p-4 border ' +
        c.border +
        ' flex flex-col justify-between gap-3"><div><div class="flex items-center justify-between gap-2 mb-2"><span class="text-xs font-black uppercase tracking-wider ' +
        c.accent +
        '">' +
        c.title +
        '</span><span class="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black">ACCESS DENIED</span></div><p class="text-xs text-slate-300 leading-relaxed">' +
        c.lockedTeaser +
        '</p></div><a href="' +
        escHtml(c.checkout) +
        '" target="_blank" rel="noopener noreferrer" class="block text-center py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase transition">⚡ Activate via Stripe</a></div>'
      );
    })
    .join("");

  syncCrossSuiteAndStripeAnchors();
  if (typeof syncInstallerStudioVisibility === "function") syncInstallerStudioVisibility();
}

function renderManagerOpenChecks() {
  const box = document.getElementById("mgr-open-checks-list");
  const badge = document.getElementById("mgr-open-checks-badge");
  if (badge) badge.textContent = (openTabsList || []).length + " Open";
  if (!box) return;

  if (!(openTabsList || []).length) {
    box.innerHTML = '<div class="col-span-full text-slate-500 py-2">No open checks across the venue right now.</div>';
    return;
  }

  box.innerHTML = openTabsList
    .map((t) => {
      const amt = Number(t.total_amount || t.subtotal || t.total_retail || 0);
      const ownerName =
        t.staff_name || (typeof getStaffNameById === "function" ? getStaffNameById(t.staff_id) : "Staff");
      const itemCount = Array.isArray(t.items) ? t.items.filter((i) => !i.voided).length : 0;
      const openedAt = t.created_at
        ? new Date(t.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "";
      return (
        '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 flex flex-col justify-between gap-2"><div><div class="flex items-center justify-between gap-2"><span class="font-black text-white text-xs">📌 ' +
        escHtml(t.tab_name || "Open Tab") +
        '</span><span class="font-black text-amber-400">' +
        fmt(amt) +
        '</span></div><div class="text-[11px] text-slate-400 mt-1">Owner: <strong class="text-slate-200">' +
        escHtml(ownerName) +
        "</strong>" +
        (openedAt ? " • " + openedAt : "") +
        " • " +
        itemCount +
        ' item(s)</div></div><button onclick="managerRecallCheck(\'' +
        t.id +
        '\')" class="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-bold text-[11px] uppercase transition">⚡ Recall to Register</button></div>'
      );
    })
    .join("");
}

function managerRecallCheck(tabId) {
  if (typeof switchTab === "function") switchTab("terminal");
  if (typeof recallOpenTab === "function") recallOpenTab(tabId);
}

async function loadExecutionEngines() {
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  const period = (document.getElementById("cogs-rollup-period") || {}).value || "DAILY";
async function loadExecutionEngines() {
  if (typeof loadOpenTabs === "function") await loadOpenTabs();
  const period = (document.getElementById("cogs-rollup-period") || {}).value || "DAILY";
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  const [allOrders, shifts, audits, zReports, entRes, rollupRes, dispatches, pages] = await Promise.all([
    fetchScopedOrFallback("orders", "created_at", false, 500),
    fetchScopedOrFallback("timeclock_shifts", "clock_in", false, 300),
    fetchScopedOrFallback("governance_audits", "created_at", false, 200),
    fetchScopedOrFallback("eod_reports", "closed_at", false, 6),
    db.from("venue_entitlements").select("*").eq("venue_id", VENUE_ID).maybeSingle(),
    db.rpc("rpc_inventory_cogs_rollup", { p_venue_id: VENUE_ID, p_period: period }),
    fetchScopedOrFallback("owner_alert_dispatches", "created_at", false, 8),
    fetchScopedOrFallback("floor_pages_log", "created_at", false, 15)
  ]);

  if (entRes && entRes.data) venueEntitlements = Object.assign(venueEntitlements, entRes.data);
  floorPagesList = pages || [];

  const closedOrders = (allOrders || []).filter((o) => (o.status || "CLOSED") === "CLOSED");
  const openOrders = (allOrders || []).filter((o) => o.status === "OPEN");

  const grossSales = closedOrders.reduce(
    (s, o) => s + Number(o.gross_subtotal || o.total_retail || o.subtotal || o.total_amount || 0),
    0
  );
  const totalCogs = closedOrders.reduce((s, o) => s + Number(o.total_cogs || 0), 0);
  const cogsPct = grossSales > 0 ? (totalCogs / grossSales) * 100 : 0;

  let laborCost = 0;
  let declaredTips = 0;
  (shifts || []).forEach((sh) => {
    const start = sh.clock_in ? new Date(sh.clock_in).getTime() : Date.now();
    const end = sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now();
    const hrs = Math.max(0, (end - start) / 3600000);
    laborCost += hrs * Number(sh.hourly_rate || 0);
    declaredTips += Number(sh.cash_tips || sh.declared_cash_tips || 0) + Number(sh.cc_tips || 0);
  });

  const overrideRows = (audits || []).filter((a) => {
    const t = String(a.action_type || a.audit_type || "").toUpperCase();
    return ["VOID_TICKET", "VOID_ITEM", "COMP_ITEM", "COMP_DISC"].includes(t);
  });
  const voidsCompsDollars = overrideRows.reduce((s, a) => s + Number(a.amount_affected || 0), 0);
  const netMargin = grossSales - voidsCompsDollars - totalCogs - laborCost;

  latestEngineSnapshot = {
    gross_sales: grossSales,
    total_cogs: totalCogs,
    net_margin: netMargin,
    cogs_pct: cogsPct,
    labor_cost: laborCost,
    declared_tips: declaredTips,
    voids_comps_total: voidsCompsDollars,
    closed_checks_count: closedOrders.length,
    open_tabs_carried: openOrders.length
  };

  setTxt("eng-gross-sales", fmt(grossSales));
  setTxt("eng-checks-count", closedOrders.length + " closed checks • " + openOrders.length + " open tabs");
  setTxt("eng-total-cogs", fmt(totalCogs));

  const guardEl = document.getElementById("eng-cogs-guardrail");
  const healthy = cogsPct <= 18.0;
  if (guardEl) {
    guardEl.textContent =
      cogsPct.toFixed(1) + "% Blended COGS (" + (healthy ? "✓ WITHIN 14%/22% GUARDRAIL" : "⚠ ABOVE 18% GUARDRAIL") + ")";
    guardEl.className = "text-[11px] font-bold " + (healthy ? "text-emerald-400" : "text-rose-400");
  }

  setTxt("eng-labor-cost", fmt(laborCost));
  setTxt("eng-tips-total", "Claimed Tips: " + fmt(declaredTips));
  setTxt("eng-net-margin", fmt(netMargin));
  setTxt("eng-voids-total", "Overrides: " + overrideRows.length + " (" + fmt(voidsCompsDollars) + ")");

  renderModularCartridgeDock(rollupRes ? rollupRes.data : null, closedOrders.length);
  renderManagerOpenChecks();

  const feedBox = document.getElementById("owner-alerts-feed");
  if (feedBox) {
    const combinedFeed = []
      .concat(
        (dispatches || []).map((al) => ({
          ts: al.created_at,
          crit: al.severity === "CRITICAL",
          text: al.headline,
          sms: "PULSE/TRIPWIRE"
        }))
      )
      .concat(
        floorPagesList.map((pg) => ({
          ts: pg.created_at,
          crit: pg.severity === "CRITICAL",
          text:
            "[" +
            pg.station_id +
            "] " +
            pg.sender_name +
            " → " +
            pg.target_role +
            ": " +
            pg.reason_code +
            (pg.custom_msg ? " (" + pg.custom_msg + ")" : ""),
          sms: pg.sms_status
        }))
      )
      .sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0))
      .slice(0, 15);

    feedBox.innerHTML = combinedFeed.length
      ? combinedFeed
          .map((item) => {
            const dt = item.ts ? new Date(item.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
            return (
              '<div class="rounded-lg px-3 py-2 border flex items-center justify-between gap-2 select-none ' +
              (item.crit
                ? "bg-rose-950/50 border-rose-500/60 text-rose-200"
                : "bg-slate-950 border-slate-800 text-slate-300") +
              '"><span class="font-bold">' +
              escHtml(item.text) +
              '</span><span class="text-[10px] font-mono text-slate-400 whitespace-nowrap">' +
              escHtml(item.sms) +
              " • " +
              dt +
              "</span></div>"
            );
          })
          .join("")
      : '<div class="text-[11px] text-slate-500">0 alerts or floor pages logged for this venue.</div>';
  }

  const itemMap = {};
  closedOrders.forEach((o) => {
    (o.items || []).forEach((i) => {
      if (i.voided) return;
      const key = i.name || "Item";
      if (!itemMap[key]) itemMap[key] = { name: key, qty: 0, rev: 0, cogs: 0 };
      const q = Number(i.qty || 1);
      itemMap[key].qty += q;
      itemMap[key].rev += Number(i.price || 0) * q;
      itemMap[key].cogs += Number(i.cogs || i.wholesale_cogs || 0) * q;
    });
  });

  const topItems = Object.values(itemMap)
    .sort((a, b) => b.rev - a.rev)
    .slice(0, 6);
  const topBox = document.getElementById("eng-top-items");
  if (topBox) {
    topBox.innerHTML = topItems.length
      ? topItems
          .map((it) => {
            const mPct = it.rev > 0 ? (((it.rev - it.cogs) / it.rev) * 100).toFixed(0) : 100;
            return (
              '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 flex items-center justify-between"><div><span class="font-bold text-white">' +
              it.qty +
              "x " +
              escHtml(it.name) +
              '</span><span class="text-[11px] text-slate-400 ml-2">COGS: ' +
              fmt(it.cogs) +
              '</span></div><div><span class="font-black text-emerald-400">' +
              fmt(it.rev) +
              '</span><span class="text-[10px] text-slate-400 ml-1.5">(' +
              mPct +
              "% margin)</span></div></div>"
            );
          })
          .join("")
      : '<p class="text-slate-500">0 closed checks recorded yet.</p>';
  }

  const eodHistBox = document.getElementById("eng-eod-history");
  if (eodHistBox) {
    eodHistBox.innerHTML =
      zReports && zReports.length
        ? zReports
            .map((z) => {
              const stamp = z.closed_at || z.created_at;
              const dt = stamp
                ? new Date(stamp).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                  })
                : "";
              const closer = z.closed_by_staff || z.closed_by || "MOD";
              const netDisp = z.net_sales !== undefined ? z.net_sales : z.net_margin;
              const primeDisp =
                z.prime_cost_pct !== undefined
                  ? Number(z.prime_cost_pct || 0).toFixed(1) + "% Prime"
                  : "COGS: " + Number(z.cogs_pct || 0).toFixed(1) + "%";
              return (
                '<div class="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 space-y-0.5"><div class="flex justify-between font-bold"><span class="text-emerald-400">Z-Report • ' +
                dt +
                '</span><span class="text-white">Gross: ' +
                fmt(z.gross_sales) +
                '</span></div><div class="text-[11px] text-slate-400">' +
                primeDisp +
                " • Net: " +
                fmt(netDisp) +
                " • Closed by " +
                escHtml(closer) +
                "</div></div>"
              );
            })
            .join("")
        : '<p class="text-slate-500">0 EOD Z-Reports closed yet.</p>';
  }
}

function syncCurrent86IntoRedBook() {
  const outItems = (menuItems || []).filter((m) => m.is_86d).map((m) => m.name);
  const el = document.getElementById("rb-eighty-sixed");
  if (!el) return;
  if (!outItems.length) {
    el.value =
      "0 items currently 86'd as of " +
      new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } else {
    el.value =
      outItems.join(", ") +
      " (Synced " +
      new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
      ")";
  }
  showCarbonToast("🚫 Synced current 86'd items into MOD Red Book!", "ok");
}

async function loadRedBookLogs() {
  redBookLogsList = await fetchScopedOrFallback("mod_red_book_logs", "created_at", false, 30);
  const bDate = ((document.getElementById("rb-business-date") || {}).value) || toLocalIsoDateStr(new Date());
  const todays = (redBookLogsList || []).find((r) => String(r.business_date || "") === bDate);
  if (todays) {
    const mapFields = {
      "rb-weather-traffic": todays.weather_traffic || "",
      "rb-rm-issues": todays.rm_issues || "",
      "rb-attendance": todays.staff_attendance || "",
      "rb-writeups": todays.staff_writeups || "",
      "rb-guest-incidents": todays.guest_incidents || "",
      "rb-eighty-sixed": todays.eighty_sixed_items || "",
      "rb-low-stock": todays.low_stock_needs || ""
    };
    Object.keys(mapFields).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = mapFields[id];
    });
  }

  const histBox = document.getElementById("rb-history-list");
  if (histBox) {
    histBox.innerHTML = (redBookLogsList || []).length
      ? redBookLogsList
          .map((r) => {
            const dt = r.created_at
              ? new Date(r.created_at).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit"
                })
              : r.business_date || "";
            return (
              '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1"><div class="flex justify-between font-black"><span class="text-rose-400">📕 ' +
              escHtml(r.business_date || dt) +
              " • " +
              escHtml(r.shift_label || "SHIFT") +
              '</span><span class="text-slate-400">MOD: ' +
              escHtml(r.mod_name || "Manager") +
              '</span></div><div class="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-slate-300">' +
              (r.weather_traffic
                ? '<div><strong class="text-sky-300">Weather/Traffic:</strong> ' + escHtml(r.weather_traffic) + "</div>"
                : "") +
              (r.rm_issues
                ? '<div><strong class="text-amber-300">R&M:</strong> ' + escHtml(r.rm_issues) + "</div>"
                : "") +
              (r.staff_attendance
                ? '<div><strong class="text-purple-300">Attendance:</strong> ' + escHtml(r.staff_attendance) + "</div>"
                : "") +
              (r.staff_writeups
                ? '<div><strong class="text-rose-300">Coaching:</strong> ' + escHtml(r.staff_writeups) + "</div>"
                : "") +
              (r.guest_incidents
                ? '<div><strong class="rehg-gold">Guest/VIP:</strong> ' + escHtml(r.guest_incidents) + "</div>"
                : "") +
              (r.eighty_sixed_items
                ? '<div><strong class="text-rose-400">86\'d:</strong> ' + escHtml(r.eighty_sixed_items) + "</div>"
                : "") +
              (r.low_stock_needs
                ? '<div class="md:col-span-2"><strong class="text-emerald-300">Low Stock:</strong> ' +
                  escHtml(r.low_stock_needs) +
                  "</div>"
                : "") +
              "</div></div>"
            );
          })
          .join("")
      : '<div class="text-slate-500 py-2">0 MOD Red Book entries logged yet.</div>';
  }
}

async function saveModRedBookEntry() {
  const author =
    (reportsUnlockedApprover && reportsUnlockedApprover.full_name) ||
    (currentUser && currentUser.full_name) ||
    "MOD";
  const bDate = ((document.getElementById("rb-business-date") || {}).value) || toLocalIsoDateStr(new Date());
  const shiftLbl = ((document.getElementById("rb-shift-label") || {}).value) || "PM_PRIME";
  const getVal = (id) => String(((document.getElementById(id) || {}).value) || "").trim();

  const payload = {
    venue_id: VENUE_ID,
    business_date: bDate,
    shift_label: shiftLbl,
    mod_name: author,
    weather_traffic: getVal("rb-weather-traffic"),
    rm_issues: getVal("rb-rm-issues"),
    staff_attendance: getVal("rb-attendance"),
    staff_writeups: getVal("rb-writeups"),
    guest_incidents: getVal("rb-guest-incidents"),
    eighty_sixed_items: getVal("rb-eighty-sixed"),
    low_stock_needs: getVal("rb-low-stock"),
    updated_at: new Date().toISOString()
  };

  const existing = (redBookLogsList || []).find(
    (r) => String(r.business_date) === bDate && String(r.shift_label) === shiftLbl
  );
  if (existing && existing.id) {
    const { error } = await safeUpdateWithColumnFallback("mod_red_book_logs", "id", existing.id, payload);
    if (error) return showCarbonToast("Red Book update error: " + error.message, "error");
  } else {
    const { error } = await safeInsertWithColumnFallback("mod_red_book_logs", payload);
    if (error) return showCarbonToast("Red Book save error: " + error.message, "error");
  }

  await loadRedBookLogs();
  showCarbonToast("📕 MOD Red Book saved & queued for Nightly Z-Report!", "ok");
}

function toggleGatewayConfigFields() {
  const mode = ((document.getElementById("cfg-payment-gateway-mode") || {}).value) || "STRIPE_CARBON";
  const stripeRow = document.getElementById("gateway-stripe-fields");
  const bankRow = document.getElementById("gateway-ownerbank-fields");
  if (stripeRow) stripeRow.classList.toggle("hidden", mode === "OWNER_BANK_MERCHANT");
  if (bankRow) bankRow.classList.toggle("hidden", mode !== "OWNER_BANK_MERCHANT");
}

function syncZReportRecipientsFromSettings() {
  const raw =
    (venueAlertSettings && (venueAlertSettings.z_report_emails || venueAlertSettings.recipient_emails)) || "";
  zReportEmailRecipients = String(raw)
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  renderZReportEmailChips();
}

function renderZReportEmailChips() {
  const box = document.getElementById("zt-email-chips");
  if (!box) return;
  if (!(zReportEmailRecipients || []).length) {
    box.innerHTML =
      '<span class="text-[10px] text-slate-500">No recipients added yet — add Owner/GM/Accounting emails above.</span>';
    return;
  }
  box.innerHTML = zReportEmailRecipients
    .map(
      (em, idx) =>
        '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-200 text-[10px] font-bold">' +
        escHtml(em) +
        ' <button type="button" onclick="removeZReportEmailRecipient(' +
        idx +
        ')" class="text-rose-400 hover:text-white font-black">✕</button></span>'
    )
    .join("");
}

async function addZReportEmailRecipient() {
  const inp = document.getElementById("zt-email-add-input");
  if (!inp || !inp.value.trim()) return;
  inp.value
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((em) => {
      if (!zReportEmailRecipients.includes(em)) zReportEmailRecipients.push(em);
    });
  inp.value = "";
  renderZReportEmailChips();
  const joined = zReportEmailRecipients.join(", ");
  const alertEmails = document.getElementById("alert-emails");
  if (alertEmails) alertEmails.value = joined;
  await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, {
    recipient_emails: joined,
    z_report_emails: joined
  });
}

async function removeZReportEmailRecipient(idx) {
  zReportEmailRecipients.splice(idx, 1);
  renderZReportEmailChips();
  const joined = zReportEmailRecipients.join(", ");
  const alertEmails = document.getElementById("alert-emails");
  if (alertEmails) alertEmails.value = joined;
  await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, {
    recipient_emails: joined,
    z_report_emails: joined
  });
}

function populateAlertSettingsForm() {
  if (!venueAlertSettings) return;
  const setChk = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(v);
  };
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && v !== undefined) el.value = v;
  };

  setChk("alert-pulse-enabled", venueAlertSettings.hourly_pulse_enabled);
  setVal("alert-win-start", String(venueAlertSettings.active_window_start || "16:00").slice(0, 5));
  setVal("alert-win-end", String(venueAlertSettings.active_window_end || "03:00").slice(0, 5));
  setVal("alert-single-limit", Number(venueAlertSettings.single_override_limit || 50));
  setVal("alert-shift-ceiling", Number(venueAlertSettings.shift_override_ceiling || 250));
  setVal("alert-channel", venueAlertSettings.alert_channel || "BOTH");
  setVal(
    "alert-mod-phone",
    venueAlertSettings.mod_phone_numbers || venueAlertSettings.mod_phone || ""
  );
  setVal("alert-barback-phone", venueAlertSettings.barback_phone || "");
  setVal(
    "alert-phones",
    venueAlertSettings.owner_phone || venueAlertSettings.recipient_phones || ""
  );
  setVal(
    "alert-emails",
    venueAlertSettings.z_report_emails || venueAlertSettings.recipient_emails || ""
  );
  setVal(
    "alert-webhook",
    venueAlertSettings.sms_webhook_url || venueAlertSettings.webhook_url || ""
  );
  setVal("alert-gas-relay", venueAlertSettings.gas_relay_url || "");
  setVal("cfg-payment-gateway-mode", venueAlertSettings.payment_gateway_mode || "STRIPE_CARBON");
  setVal("cfg-stripe-pub-key", venueAlertSettings.stripe_publishable_key || "");
  setVal("cfg-custom-bank-url", venueAlertSettings.custom_bank_gateway_url || "");
  setVal("cfg-custom-terminal-id", venueAlertSettings.custom_merchant_terminal_id || "");
  toggleGatewayConfigFields();
}

async function saveVenueAlertSettings() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager required.", "error");
  }
  const getV = (id) => String(((document.getElementById(id) || {}).value) || "").trim();
  const webhookVal = getV("alert-webhook");
  const gasRelayVal = getV("alert-gas-relay");
  const modPhonesVal = getV("alert-mod-phone");
  const ownerPhoneVal = getV("alert-phones");
  const emailsVal = getV("alert-emails");

  const payload = {
    venue_id: VENUE_ID,
    hourly_pulse_enabled: Boolean((document.getElementById("alert-pulse-enabled") || {}).checked),
    active_window_start: (getV("alert-win-start") || "16:00") + ":00",
    active_window_end: (getV("alert-win-end") || "03:00") + ":00",
    single_override_limit: parseFloat(getV("alert-single-limit") || "50") || 50,
    shift_override_ceiling: parseFloat(getV("alert-shift-ceiling") || "250") || 250,
    alert_channel: getV("alert-channel") || "BOTH",
    mod_phone: modPhonesVal,
    mod_phone_numbers: modPhonesVal,
    barback_phone: getV("alert-barback-phone"),
    owner_phone: ownerPhoneVal,
    recipient_phones: ownerPhoneVal,
    recipient_emails: emailsVal,
    z_report_emails: emailsVal,
    sms_webhook_url: webhookVal,
    webhook_url: webhookVal,
    gas_relay_url: gasRelayVal,
    payment_gateway_mode: getV("cfg-payment-gateway-mode") || "STRIPE_CARBON",
    stripe_publishable_key: getV("cfg-stripe-pub-key"),
    custom_bank_gateway_url: getV("cfg-custom-bank-url"),
    custom_merchant_terminal_id: getV("cfg-custom-terminal-id"),
    updated_at: new Date().toISOString()
  };

  const { data, error } = await db
    .from("venue_alert_settings")
    .upsert(payload, { onConflict: "venue_id" })
    .select()
    .maybeSingle();
  if (error) {
    await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, payload);
  } else if (data) {
    venueAlertSettings = data;
  }
  venueAlertSettings = Object.assign({}, venueAlertSettings || {}, payload);
  syncZReportRecipientsFromSettings();
  showCarbonToast("✅ Shift SMS phones, GAS Relay, Z-Report Emails & Gateway saved!", "ok");
}

async function fireManualHourlyPulse() {
  const { data, error } = await db.rpc("cmd_hourly_pulse_dispatch", {
    p_venue_id: VENUE_ID,
    p_force: true
  });
  if (error) return showCarbonToast("Hourly pulse RPC error: " + error.message, "error");
  if (data) await dispatchWebhookIfConfigured(data);
  await loadExecutionEngines();
  showCarbonToast("📡 Hourly Sales Pulse generated & logged!", "ok");
}

function getCloseoutEmailRecipients() {
  const inp = document.getElementById("zreport-auto-emails");
  const rawFromInput = inp ? String(inp.value || "").trim() : "";
  const saved =
    rawFromInput ||
    localStorage.getItem("carbon_zreport_emails_" + VENUE_CODE) ||
    (venueRecord && venueRecord.zreport_emails) ||
    "";
  return String(saved)
    .split(/[,\s;]+/)
    .map((e) => e.trim())
    .filter((e) => e.indexOf("@") !== -1);
}

async function saveCloseoutEmailRecipients(rawVal) {
  const cleaned = String(rawVal || "")
    .split(/[,\s;]+/)
    .map((e) => e.trim())
    .filter((e) => e.indexOf("@") !== -1)
    .join(", ");
  localStorage.setItem("carbon_zreport_emails_" + VENUE_CODE, cleaned);
  if (UUID_REGEX.test(String(VENUE_ID || ""))) {
    await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
      zreport_emails: cleaned,
      updated_at: new Date().toISOString()
    });
  }
  if (cleaned) showCarbonToast("📧 Saved Z-Report closeout recipients: " + cleaned, "ok");
}

async function buildExpandedZReportData() {
  const [ordersRows, auditsRows] = await Promise.all([
    fetchScopedOrFallback("orders", "created_at", false, 500),
    fetchScopedOrFallback("governance_audits", "created_at", false, 400)
  ]);
  const closed = (ordersRows || []).filter((o) => String(o.status || "").toUpperCase() === "CLOSED");
  let grossSales = 0,
    netSales = 0,
    taxCollected = 0,
    ccTips = 0,
    gratuity = 0,
    serviceFees = 0;
  let foodSales = 0,
    barSales = 0,
    bottleServiceSales = 0,
    hookahSales = 0;
  let cashCollected = 0,
    cardCollected = 0,
    guestCount = 0;

  closed.forEach((o) => {
    const items = Array.isArray(o.items) ? o.items.filter((i) => !i.voided) : [];
    const lineGross = items.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 1), 0);
    const g = Number(o.gross_subtotal || lineGross || o.subtotal || o.total_retail || 0);
    const n = Number(o.subtotal || o.total_retail || Math.max(0, g - Number(o.discount_amount || 0)));
    const tx = Number(o.tax || o.tax_amount || 0);
    const tp = Number(o.cc_tip || o.tip_amount || 0);
    const gr = Number(o.auto_grat || 0);
    const sf = Number(o.service_fee || 0);

    grossSales += g;
    netSales += n;
    taxCollected += tx;
    ccTips += tp;
    gratuity += gr;
    serviceFees += sf;
    guestCount += Number(o.guest_count_stated || o.guest_count || 1) || 1;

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
    const tot = Number(o.total_amount || n + tx + gr + sf);
    if (pm === "CASH") cashCollected += tot;
    else if (pm === "SPLIT" && Array.isArray(o.split_payments)) {
      o.split_payments.forEach((sp) => {
        if (String(sp.tender || "").toUpperCase() === "CASH") cashCollected += Number(sp.amount || 0);
        else cardCollected += Number(sp.amount || 0);
      });
    } else {
      cardCollected += tot;
    }
  });

  let paidOuts = 0,
    paidIns = 0,
    comps = 0,
    voids = 0,
    noSales = 0;
  (auditsRows || []).forEach((a) => {
    const act = String(a.action_type || a.audit_type || "").toUpperCase();
    const amt = Math.abs(Number(a.amount_affected || a.amount || 0));
    if (act === "CASH_PAID_OUT") paidOuts += amt;
    else if (act === "CASH_PAID_IN") paidIns += amt;
    else if (act === "COMP_DISC") comps += amt;
    else if (["VOID_TICKET", "VOID_ITEM"].includes(act)) voids += amt;
    else if (act === "NO_SALE") noSales += 1;
  });

  const totalRevenue = Number((netSales + taxCollected + gratuity + serviceFees + paidIns).toFixed(2));
  const cashDueToHouse = Number((cashCollected + paidIns - paidOuts).toFixed(2));

  return {
    venue_code: VENUE_CODE,
    venue_name: (venueRecord && venueRecord.name) || VENUE_CODE,
    generated_at: new Date().toISOString(),
    total_revenue: totalRevenue,
    gross_sales: Number(grossSales.toFixed(2)),
    net_sales: Number(netSales.toFixed(2)),
    tax_collected: Number(taxCollected.toFixed(2)),
    food_sales: Number(foodSales.toFixed(2)),
    bar_sales: Number(barSales.toFixed(2)),
    bottle_service_sales: Number(bottleServiceSales.toFixed(2)),
    hookah_sales: Number(hookahSales.toFixed(2)),
    closed_checks_count: closed.length,
    guest_count: guestCount,
    comps: Number(comps.toFixed(2)),
    voids: Number(voids.toFixed(2)),
    no_sales: noSales,
    paid_ins: Number(paidIns.toFixed(2)),
    paid_outs: Number(paidOuts.toFixed(2)),
    cash_collected: Number(cashCollected.toFixed(2)),
    credit_cards_collected: Number(cardCollected.toFixed(2)),
    credit_card_tips_entered: Number(ccTips.toFixed(2)),
    gratuity: Number(gratuity.toFixed(2)),
    service_fees: Number(serviceFees.toFixed(2)),
    cash_due_to_house: cashDueToHouse
  };
}

async function autoSendZReportOnCloseout() {
  const zData = await buildExpandedZReportData();
  const recipients = getCloseoutEmailRecipients();
  const csvRows = Object.keys(zData)
    .map((k) => '"' + String(k).replace(/"/g, '""') + '","' + String(zData[k]).replace(/"/g, '""') + '"')
    .join("\n");
  const summaryLines = [
    "Z-REPORT CLOSEOUT — " + zData.venue_name + " (" + zData.venue_code + ")",
    "Generated: " + new Date(zData.generated_at).toLocaleString(),
    "Total Revenue: " + fmt(zData.total_revenue),
    "Gross Sales: " +
      fmt(zData.gross_sales) +
      " | Net Sales: " +
      fmt(zData.net_sales) +
      " | Tax: " +
      fmt(zData.tax_collected),
    "Food: " +
      fmt(zData.food_sales) +
      " | Bar: " +
      fmt(zData.bar_sales) +
      " | Bottle Service: " +
      fmt(zData.bottle_service_sales) +
      " | Hookah: " +
      fmt(zData.hookah_sales),
    "Closed Checks: " + zData.closed_checks_count + " | Guests: " + zData.guest_count + " | No Sales: " + zData.no_sales,
    "Comps: " +
      fmt(zData.comps) +
      " | Voids: " +
      fmt(zData.voids) +
      " | Paid Ins: " +
      fmt(zData.paid_ins) +
      " | Paid Outs: " +
      fmt(zData.paid_outs),
    "Cash: " +
      fmt(zData.cash_collected) +
      " | Cards: " +
      fmt(zData.credit_cards_collected) +
      " | CC Tips: " +
      fmt(zData.credit_card_tips_entered),
    "Gratuity: " +
      fmt(zData.gratuity) +
      " | Service Fees: " +
      fmt(zData.service_fees) +
      " | Cash Due To House: " +
      fmt(zData.cash_due_to_house)
  ].join("\n");

  await dispatchWebhookIfConfigured({
    event: "NIGHTLY_Z_REPORT_CLOSEOUT",
    recipients,
    z_report: zData,
    csv: "Metric,Value\n" + csvRows,
    summary_text: summaryLines
  });

  if (recipients.length) {
    const subject = encodeURIComponent(
      "Z-Report Closeout — " + zData.venue_name + " (" + toLocalIsoDateStr(new Date()) + ")"
    );
    const body = encodeURIComponent(summaryLines + "\n\n--- CSV DATA ---\nMetric,Value\n" + csvRows);
    window.open("mailto:" + encodeURIComponent(recipients.join(",")) + "?subject=" + subject + "&body=" + body, "_blank");
    showCarbonToast("📧 Z-Report prepared & dispatched to " + recipients.join(", "), "ok");
  } else {
    showCarbonToast(
      "📊 Expanded Z-Report generated for closeout (add recipients in Z-Report Emails for auto-email).",
      "warn"
    );
  }
}

function openFormattedZTapeMailtoFallback(snap, recipientsArr) {
  if (!snap) return;
  const toStr = recipientsArr && recipientsArr.length ? recipientsArr.join(",") : "";
  if (!toStr) return;
  const vName = (venueRecord && venueRecord.name) || VENUE_CODE;
  const subj = "[REHG CARBON Z-TAPE] " + vName + " • " + snap.business_date + " (Net: " + fmt(snap.net_sales) + ")";
  const bodyLines = [
    "REHG CARBON™ NIGHTLY Z-TAPE & MOD RED BOOK",
    "Venue: " + vName + " (" + VENUE_CODE + ")",
    "Business Date: " + snap.business_date,
    "----------------------------------------",
    "Gross Sales: " + fmt(snap.gross_sales),
    "Comps / Discounts: -" + fmt(snap.comps_total),
    "Net Sales: " + fmt(snap.net_sales),
    "Sales Tax: " + fmt(snap.tax_collected),
    "Auto-Gratuity: " + fmt(snap.auto_grat_total),
    "CC / App Tips: " + fmt(snap.cc_tips_total),
    "Total Settled Receipts: " + fmt(snap.total_settled_receipts),
    "----------------------------------------",
    "Card Direct: " + fmt(snap.card_tender_total),
    "Cash Direct: " + fmt(snap.cash_tender_total),
    "Split Tender: " + fmt(snap.split_tender_total),
    "House Accounts: " + fmt(snap.house_account_tender_total),
    "Gift Cards: " + fmt(snap.gift_card_tender_total),
    "Delivery Apps: " + fmt(snap.delivery_apps_tender_total),
    "Expected Drawer Cash Due: " + fmt(snap.expected_cash_due),
    "----------------------------------------",
    "Bar COGS %: " + snap.bar_cogs_pct.toFixed(1) + "% | Food COGS %: " + snap.food_cogs_pct.toFixed(1) + "%",
    "Labor %: " + snap.labor_pct.toFixed(1) + "% | Prime Cost %: " + snap.prime_cost_pct.toFixed(1) + "%",
    "Closed Checks: " +
      snap.closed_checks_count +
      " | Open Tabs: " +
      snap.open_tabs_count +
      " | No-Sales: " +
      snap.no_sale_count
  ];
  window.location.href =
    "mailto:" +
    encodeURIComponent(toStr) +
    "?subject=" +
    encodeURIComponent(subj) +
    "&body=" +
    encodeURIComponent(bodyLines.join("\n"));
}

function triggerCsvDownload(filename, rowsMatrix) {
  const csvBody = rowsMatrix
    .map((row) =>
      row
        .map((cell) => '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"')
        .join(",")
    )
    .join("\n");
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
}

function exportPayrollCsv() {
  if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
  const rows = [
    [
      "Employee",
      "Role",
      "Station",
      "Status",
      "Reg_Hours",
      "OT_Hours",
      "Hourly_Rate",
      "Hourly_Wage_USD",
      "Auto_Claimed_CC_Tips_USD",
      "Declared_Cash_Tips_USD",
      "Total_Gross_Pay_USD"
    ]
  ];
  latestReportSnapshot.payroll.forEach((p) => {
    rows.push([
      p.name,
      p.role,
      p.station,
      p.active ? "LIVE_SHIFT" : "CLOSED",
      p.regHrs.toFixed(2),
      p.otHrs.toFixed(2),
      p.rate.toFixed(2),
      p.wage.toFixed(2),
      p.ccTips.toFixed(2),
      p.cashTips.toFixed(2),
      p.totalPay.toFixed(2)
    ]);
  });
  triggerCsvDownload("carbon_payroll_" + latestReportSnapshot.business_date + ".csv", rows);
}

function exportHourlySalesLaborCsv() {
  if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
  const rows = [
    [
      "Service_Hour",
      "Closed_Checks",
      "Gross_Sales_USD",
      "Net_Sales_USD",
      "Active_Staff_Count",
      "Hourly_Labor_USD",
      "Labor_Pct_Of_Net"
    ]
  ];
  latestReportSnapshot.hourly.forEach((h) => {
    rows.push([
      h.label,
      h.checks,
      h.grossSales.toFixed(2),
      h.netSales.toFixed(2),
      h.staffCount,
      h.laborCost.toFixed(2),
      h.laborPct.toFixed(1) + "%"
    ]);
  });
  triggerCsvDownload("carbon_hourly_sales_labor_" + latestReportSnapshot.business_date + ".csv", rows);
}

function exportChargebackVaultCsv() {
  const rows = [
    [
      "Check_Number",
      "Timestamp",
      "Tab_Name",
      "Staff",
      "Status",
      "Payment_Method",
      "Processor_Ref",
      "Subtotal",
      "Tax",
      "Tip",
      "Total_Amount"
    ]
  ];
  (typeof chargebackVaultRows !== "undefined" ? chargebackVaultRows : []).forEach((c) => {
    rows.push([
      c.check_number || "",
      c.created_at || "",
      c.tab_name || "",
      c.staff_name || "",
      c.status || "",
      c.payment_method || "",
      c.processor_ref || "",
      Number(c.subtotal || 0).toFixed(2),
      Number(c.tax || 0).toFixed(2),
      Number(c.cc_tip || c.tip_amount || 0).toFixed(2),
      Number(c.total_amount || 0).toFixed(2)
    ]);
  });
  triggerCsvDownload("carbon_chargeback_vault_" + VENUE_CODE + ".csv", rows);
}

function exportActiveReportCsv() {
  if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
  const s = latestReportSnapshot;
  if (activeReportSubTab === "payroll") return exportPayrollCsv();
  if (activeReportSubTab === "hourly") return exportHourlySalesLaborCsv();
  if (activeReportSubTab === "pmix") {
    const rows = [
      [
        "Item_Name",
        "Department",
        "Category",
        "Units_Sold",
        "Dine_In_Units",
        "To_Go_Units",
        "Modifier_Upcharges_USD",
        "Gross_Sales_USD",
        "Theo_COGS_USD",
        "Margin_Pct"
      ]
    ];
    s.items.forEach((it) => {
      const mPct = it.sales > 0 ? (((it.sales - it.cogs) / it.sales) * 100).toFixed(1) : "0.0";
      rows.push([
        it.name,
        it.dept,
        it.category,
        it.units,
        it.dineInUnits,
        it.toGoUnits,
        it.upcharges.toFixed(2),
        it.sales.toFixed(2),
        it.cogs.toFixed(2),
        mPct
      ]);
    });
    return triggerCsvDownload("carbon_pmix_" + s.business_date + ".csv", rows);
  }
  if (activeReportSubTab === "audit") {
    const rows = [
      ["Timestamp", "Action", "Requested_By", "Approved_By", "Reason_Summary", "Amount_Affected_USD"]
    ];
    s.audits.forEach((a) => {
      rows.push([
        a.created_at || "",
        a.action_type || a.audit_type || "",
        a.requested_by || a.staff_name || "",
        a.approved_by || a.approver_name || "",
        a.summary || a.reason || "",
        Number(a.amount_affected || 0).toFixed(2)
      ]);
    });
    return triggerCsvDownload("carbon_audits_" + s.business_date + ".csv", rows);
  }
  const zRows = [
    ["Metric", "Value"],
    ["Venue_Code", VENUE_CODE],
    ["Business_Date", s.business_date],
    ["Gross_Sales", s.gross_sales.toFixed(2)],
    ["Comps_Total", s.comps_total.toFixed(2)],
    ["Voids_Total", s.voids_total.toFixed(2)],
    ["Net_Sales", s.net_sales.toFixed(2)],
    ["Tax_Collected", s.tax_collected.toFixed(2)],
    ["Auto_Gratuity", s.auto_grat_total.toFixed(2)],
    ["CC_Tips", s.cc_tips_total.toFixed(2)],
    ["Card_Tender_Direct", s.card_tender_total.toFixed(2)],
    ["Cash_Tender_Direct", s.cash_tender_total.toFixed(2)],
    ["Split_Tender_Total", s.split_tender_total.toFixed(2)],
    ["House_Account_Tender", s.house_account_tender_total.toFixed(2)],
    ["Gift_Card_Tender", s.gift_card_tender_total.toFixed(2)],
    ["Delivery_Apps_Tender", s.delivery_apps_tender_total.toFixed(2)],
    ["Starting_Drawer_Cash", s.starting_drawer_cash.toFixed(2)],
    ["Expected_Cash_Due", s.expected_cash_due.toFixed(2)],
    ["Theo_Bar_COGS", s.theo_bar_cogs.toFixed(2)],
    ["Theo_Food_COGS", s.theo_food_cogs.toFixed(2)],
    ["Labor_Cost_Total", s.labor_cost_total.toFixed(2)],
    ["Prime_Cost_Pct", s.prime_cost_pct.toFixed(2) + "%"],
    ["Open_Unclosed_Tabs", s.open_tabs_count],
    ["No_Sale_Drawer_Pops", s.no_sale_count]
  ];
  triggerCsvDownload("carbon_ztape_" + s.business_date + ".csv", zRows);
}

async function printThermalZTape() {
  if (!latestReportSnapshot) await refreshCarbonReports();
  const s = latestReportSnapshot;
  if (!s) return;
  const root = document.getElementById("thermal-ztape-print-root");
  if (!root) return;
  const vName = (venueRecord && venueRecord.name) || "REHG CARBON • " + VENUE_CODE;
  const closer =
    (reportsUnlockedApprover && reportsUnlockedApprover.full_name) ||
    (currentUser && currentUser.full_name) ||
    "Executive MOD";

  const catLines = s.categories
    .map(
      (c) =>
        '<div class="zt-row"><span>' +
        escHtml(c.category) +
        " (" +
        c.units +
        ")</span><span>" +
        fmt(c.sales) +
        "</span></div>"
    )
    .join("");

  const rbDigest = (s.red_book_entries || [])
    .map(
      (rb) =>
        "<div><strong>[" +
        escHtml(rb.shift_label || "MOD") +
        "]</strong> " +
        escHtml(
          [rb.weather_traffic, rb.rm_issues, rb.staff_attendance, rb.eighty_sixed_items]
            .filter(Boolean)
            .join(" | ")
        ) +
        "</div>"
    )
    .join("");

  root.innerHTML =
    '<div class="zt-center zt-bold">REHG CARBON™ POS</div>' +
    '<div class="zt-center zt-bold">' +
    escHtml(vName) +
    "</div>" +
    '<div class="zt-center">OFFICIAL NIGHTLY Z-TAPE</div>' +
    '<div class="zt-center">Biz Date: ' +
    escHtml(s.business_date) +
    "</div>" +
    '<div class="zt-center">Printed: ' +
    escHtml(new Date().toLocaleString()) +
    "</div>" +
    '<div class="zt-center">Printed By: ' +
    escHtml(closer) +
    "</div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row"><span>Gross Sales:</span><span>' +
    fmt(s.gross_sales) +
    "</span></div>" +
    '<div class="zt-row"><span>- Comps/Disc:</span><span>' +
    fmt(s.comps_total) +
    "</span></div>" +
    '<div class="zt-row"><span>- Voids (Memo):</span><span>' +
    fmt(s.voids_total) +
    "</span></div>" +
    '<div class="zt-row zt-bold"><span>NET SALES:</span><span>' +
    fmt(s.net_sales) +
    "</span></div>" +
    '<div class="zt-row"><span>+ Sales Tax:</span><span>' +
    fmt(s.tax_collected) +
    "</span></div>" +
    '<div class="zt-row"><span>+ Auto-Grat:</span><span>' +
    fmt(s.auto_grat_total) +
    "</span></div>" +
    '<div class="zt-row"><span>+ CC/App Tips:</span><span>' +
    fmt(s.cc_tips_total) +
    "</span></div>" +
    '<div class="zt-row zt-bold"><span>TOTAL SETTLED:</span><span>' +
    fmt(s.total_settled_receipts) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-bold">8-TENDER RECONCILIATION</div>' +
    '<div class="zt-row"><span>Card Direct:</span><span>' +
    fmt(s.card_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>Cash Direct:</span><span>' +
    fmt(s.cash_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>Split Tender:</span><span>' +
    fmt(s.split_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>House Accts:</span><span>' +
    fmt(s.house_account_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>Gift Cards:</span><span>' +
    fmt(s.gift_card_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>Delivery Apps:</span><span>' +
    fmt(s.delivery_apps_tender_total) +
    "</span></div>" +
    '<div class="zt-row"><span>Starting Bank:</span><span>' +
    fmt(s.starting_drawer_cash) +
    "</span></div>" +
    '<div class="zt-row zt-bold"><span>EXPECTED CASH:</span><span>' +
    fmt(s.expected_cash_due) +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-bold">GUARDRAILS & PRIME COST</div>' +
    '<div class="zt-row"><span>Theo Bar COGS:</span><span>' +
    fmt(s.theo_bar_cogs) +
    " (" +
    s.bar_cogs_pct.toFixed(1) +
    "%)</span></div>" +
    '<div class="zt-row"><span>Theo Food COGS:</span><span>' +
    fmt(s.theo_food_cogs) +
    " (" +
    s.food_cogs_pct.toFixed(1) +
    "%)</span></div>" +
    '<div class="zt-row"><span>Shift Labor:</span><span>' +
    fmt(s.labor_cost_total) +
    " (" +
    s.labor_pct.toFixed(1) +
    "%)</span></div>" +
    '<div class="zt-row zt-bold"><span>PRIME COST %:</span><span>' +
    s.prime_cost_pct.toFixed(1) +
    "%</span></div>" +
    (catLines ? '<div class="zt-divider"></div><div class="zt-bold">CATEGORY PMIX</div>' + catLines : "") +
    (rbDigest ? '<div class="zt-divider"></div><div class="zt-bold">MOD RED BOOK DIGEST</div>' + rbDigest : "") +
    '<div class="zt-divider"></div>' +
    '<div class="zt-row"><span>Closed / Open / No-Sale:</span><span>' +
    s.closed_checks_count +
    " / " +
    s.open_tabs_count +
    " / " +
    s.no_sale_count +
    "</span></div>" +
    '<div class="zt-divider"></div>' +
    '<div class="zt-center">MOD Sig: ____________________</div>' +
    '<div class="zt-center">Powered by REHG Carbon™</div>';

  window.print();
}

async function sealNightlyZTapeAndDispatch() {
  const sealer =
    reportsUnlockedApprover ||
    (currentUser && typeof isUserReportsAuthorized === "function" && isUserReportsAuthorized(currentUser)
      ? currentUser
      : null);
  if (!sealer) {
    if (typeof openReportsTabGate === "function") openReportsTabGate();
    return;
  }
  await refreshCarbonReports();
  const s = latestReportSnapshot;
  if (!s) return;

  const recipientsList = (zReportEmailRecipients || []).slice();
  const toSealIds = (recentClosedChecksList || []).map((o) => o.id).filter(Boolean);
  const recDisp = recipientsList.length
    ? "\n📧 Dispatching To (" + recipientsList.length + "): " + recipientsList.join(", ")
    : "\n📧 Dispatching To: Configured Edge/Relay Recipients";
  const openMsg =
    s.open_tabs_count > 0
      ? "\n⚠️ WARNING: " +
        s.open_tabs_count +
        " open tab(s) (" +
        fmt(s.open_tabs_liability) +
        ") remain unclosed and will carry forward."
      : "";
  const ok = confirm(
    "🔒 SEAL NIGHTLY Z-TAPE + MOD RED BOOK & DISPATCH EMAILS\n\n" +
      "Business Date: " +
      s.business_date +
      "\nNet Sales: " +
      fmt(s.net_sales) +
      " | Expected Cash Due: " +
      fmt(s.expected_cash_due) +
      "\nPrime Cost: " +
      s.prime_cost_pct.toFixed(1) +
      "%" +
      recDisp +
      openMsg +
      "\n\nLock this Z-Tape into public.eod_reports and dispatch simultaneously?"
  );
  if (!ok) return;

  const btn = document.getElementById("btn-seal-nightly-ztape");
  if (btn) btn.disabled = true;

  try {
    const notesVal = String(((document.getElementById("zt-close-notes") || {}).value) || "").trim();
    const totalCogs = Number((s.theo_bar_cogs + s.theo_food_cogs).toFixed(2));
    const blendedCogsPct = s.gross_sales > 0 ? Number(((totalCogs / s.gross_sales) * 100).toFixed(2)) : 0;
    const netContrib = Number((s.net_sales - totalCogs - s.labor_cost_total).toFixed(2));
    const roleFn = typeof getNormalizedRole === "function" ? getNormalizedRole : (u) => (u && u.role) || "MOD";

    const eodRow = {
      venue_id: VENUE_ID,
      business_date: s.business_date,
      closed_by_staff: sealer.full_name,
      closed_by: sealer.full_name,
      closed_by_tier: roleFn(sealer),
      gross_sales: s.gross_sales,
      comps_total: s.comps_total,
      voids_total: s.voids_total,
      net_sales: s.net_sales,
      tax_collected: s.tax_collected,
      cc_tips_total: s.cc_tips_total,
      auto_grat_total: s.auto_grat_total,
      card_tender_total: s.card_tender_total,
      cash_tender_total: s.cash_tender_total,
      split_tender_total: s.split_tender_total,
      house_account_tender_total: s.house_account_tender_total,
      gift_card_tender_total: s.gift_card_tender_total,
      delivery_apps_tender_total: s.delivery_apps_tender_total,
      starting_drawer_cash: s.starting_drawer_cash,
      expected_cash_due: s.expected_cash_due,
      theo_bar_cogs: s.theo_bar_cogs,
      theo_food_cogs: s.theo_food_cogs,
      labor_cost_total: s.labor_cost_total,
      prime_cost_pct: s.prime_cost_pct,
      open_tabs_count: s.open_tabs_count,
      no_sale_count: s.no_sale_count,
      recipient_emails: recipientsList,
      red_book_snapshot: s.red_book_entries || [],
      total_cogs: totalCogs,
      net_margin: netContrib,
      cogs_pct: blendedCogsPct,
      labor_cost: s.labor_cost_total,
      declared_tips: s.cc_tips_total,
      voids_comps_total: Number((s.comps_total + s.voids_total).toFixed(2)),
      closed_checks_count: s.closed_checks_count,
      open_tabs_carried: s.open_tabs_count,
      notes: notesVal || "Sealed via Carbon Z-Tape Command",
      payload_json: s,
      closed_at: new Date().toISOString()
    };

    const insertedRes = await safeInsertWithColumnFallback("eod_reports", eodRow);
    if (insertedRes && insertedRes.error) throw insertedRes.error;

    for (const oid of toSealIds) {
      await safeUpdateWithColumnFallback("orders", "id", oid, { ztape_sealed: true });
    }

    const pulsePayload = {
      event: "NIGHTLY_ZTAPE_SEALED",
      venue_id: VENUE_ID,
      venue_code: VENUE_CODE,
      eod_report_id: insertedRes && insertedRes.data ? insertedRes.data.id : null,
      business_date: s.business_date,
      closed_by_staff: sealer.full_name,
      recipient_emails: recipientsList,
      net_sales: s.net_sales,
      expected_cash_due: s.expected_cash_due,
      prime_cost_pct: s.prime_cost_pct,
      open_tabs_count: s.open_tabs_count,
      no_sale_count: s.no_sale_count,
      hourly_breakdown: s.hourly,
      red_book_entries: s.red_book_entries || [],
      summary:
        "🔒 Z-TAPE SEALED (" +
        s.business_date +
        "): Net " +
        fmt(s.net_sales) +
        " | Cash Due " +
        fmt(s.expected_cash_due) +
        " | Prime " +
        s.prime_cost_pct.toFixed(1) +
        "% | By " +
        sealer.full_name
    };

    let edgeDelivered = false;
    try {
      const fnRes = await db.functions.invoke("pos-alert-dispatch", { body: pulsePayload });
      if (fnRes && !fnRes.error) edgeDelivered = true;
    } catch (fnErr) {
      console.warn("Edge function pos-alert-dispatch note:", fnErr);
    }

    await dispatchWebhookIfConfigured(pulsePayload);
    await autoSendZReportOnCloseout();

    const hasRelay = Boolean(
      venueAlertSettings &&
        (venueAlertSettings.gas_relay_url ||
          venueAlertSettings.sms_webhook_url ||
          venueAlertSettings.webhook_url)
    );
    if (!hasRelay && !edgeDelivered && recipientsList.length) {
      openFormattedZTapeMailtoFallback(s, recipientsList);
    }

    shiftNoSaleCount = 0;
    localStorage.setItem("carbon_shift_nosale_" + VENUE_CODE, "0");
    if (typeof updateNoSaleBadge === "function") updateNoSaleBadge();

    const notesEl = document.getElementById("zt-close-notes");
    if (notesEl) notesEl.value = "";

    recentClosedChecksList = [];
    if (typeof currentTicketCheckNumber !== "undefined") currentTicketCheckNumber = null;
    if (typeof updateTicketCheckNumberBadge === "function") updateTicketCheckNumberBadge();
    if (typeof filterAndRenderClosedChecks === "function") filterAndRenderClosedChecks();
    if (typeof loadOpenTabs === "function") await loadOpenTabs();
    await refreshCarbonReports();
    showCarbonToast(
      "🔒 Nightly Z-Tape + Red Book sealed & dispatched to " + (recipientsList.length || 1) + " recipient(s)!",
      "ok"
    );
  } catch (err) {
    showCarbonToast("Z-Tape seal error: " + (err.message || err), "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runNightlyEodCloseout() {
  if (typeof openReportsTabGate === "function") openReportsTabGate();
  if (currentActiveView === "reports") {
    switchReportSubTab("ztape");
    await autoSendZReportOnCloseout();
  }
}

function getCarbonReportEmailConfig() {
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const recRaw =
    localStorage.getItem("carbon_report_recipients_" + venueKey) ||
    localStorage.getItem("carbon_report_recipients") ||
    "";
  const senderRaw =
    localStorage.getItem("carbon_report_sender_" + venueKey) ||
    localStorage.getItem("carbon_report_sender") ||
    "";
  const webhookRaw =
    localStorage.getItem("carbon_report_webhook_url_" + venueKey) ||
    localStorage.getItem("carbon_report_webhook_url") ||
    "";
  const recipients =
    Array.isArray(window.CARBON_REPORT_RECIPIENTS) && window.CARBON_REPORT_RECIPIENTS.length
      ? window.CARBON_REPORT_RECIPIENTS.map((e) => String(e).trim()).filter(Boolean)
      : recRaw.split(/[;,\s]+/).map((e) => e.trim()).filter(Boolean);
  return {
    recipients,
    sender: String(window.CARBON_REPORT_SENDER || senderRaw || "").trim(),
    webhookUrl: String(window.CARBON_REPORT_WEBHOOK_URL || webhookRaw || "").trim()
  };
}

function setCarbonReportEmailConfig(cfg) {
  const opts = cfg && typeof cfg === "object" ? cfg : {};
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  if (opts.recipients !== undefined) {
    const list = Array.isArray(opts.recipients)
      ? opts.recipients.map((e) => String(e).trim()).filter(Boolean)
      : String(opts.recipients || "").split(/[;,\s]+/).map((e) => e.trim()).filter(Boolean);
    window.CARBON_REPORT_RECIPIENTS = list;
    localStorage.setItem("carbon_report_recipients_" + venueKey, list.join(", "));
  }
  if (opts.sender !== undefined) {
    const s = String(opts.sender || "").trim();
    window.CARBON_REPORT_SENDER = s;
    localStorage.setItem("carbon_report_sender_" + venueKey, s);
  }
  if (opts.webhookUrl !== undefined) {
    const u = String(opts.webhookUrl || "").trim();
    window.CARBON_REPORT_WEBHOOK_URL = u;
    localStorage.setItem("carbon_report_webhook_url_" + venueKey, u);
  }
  return getCarbonReportEmailConfig();
}

async function sendCarbonReportEmail(payload) {
  const data = payload && typeof payload === "object" ? payload : {};
  const cfg = getCarbonReportEmailConfig();
  const recipients =
    Array.isArray(data.recipients) && data.recipients.length ? data.recipients : cfg.recipients || [];
  const sender = "reports@rehgcarbon.com";
  const resolvedVenueId =
    data.venue_id ||
    (data.summary && data.summary.venue_id) ||
    (typeof VENUE_ID !== "undefined" && VENUE_ID ? VENUE_ID : null);
  const resolvedVenueCode =
    data.venue_code ||
    (data.summary && data.summary.venue_code) ||
    (typeof VENUE_CODE !== "undefined" && VENUE_CODE ? VENUE_CODE : null);
  const rawWebhook = String(data.webhookUrl || cfg.webhookUrl || "").trim();
  const isValidHttpUrl = (u) => {
    if (!/^https?:\/\//i.test(u)) return false;
    try {
      const parsed = new URL(u);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch (_) {
      return false;
    }
  };
  const webhookUrl = isValidHttpUrl(rawWebhook) ? rawWebhook : "";
  const subject = String(data.subject || "REHG Carbon Shift / Z-Report").trim();
  const textBody = String(data.textBody || data.text || "").trim();
  const htmlBody = String(data.htmlBody || data.html || "").trim();
  const subgroups = typeof getVenueSubgroupsStore === "function" ? getVenueSubgroupsStore() : {};
  const customCats =
    typeof customVenueCategories !== "undefined" && Array.isArray(customVenueCategories)
      ? customVenueCategories.slice()
      : [];

  if (!recipients.length) return { ok: false, reason: "no_recipients" };

  const bodyPayload = {
    from: sender,
    replyTo: sender,
    sender,
    venue_id: resolvedVenueId,
    venue_code: resolvedVenueCode,
    generated_at: new Date().toISOString(),
    recipients,
    subject,
    text: textBody,
    html: htmlBody,
    summary: Object.assign({}, data.summary || {}, {
      venue_id: resolvedVenueId,
      venue_code: resolvedVenueCode,
      custom_categories: customCats,
      subgroups_store: subgroups,
      sender_email: sender
    })
  };

  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload)
      });
      showCarbonToast(
        res.ok
          ? "Shift report dispatched to " + recipients.length + " recipient(s)."
          : "Report webhook returned HTTP " + res.status + ".",
        res.ok ? "ok" : "warn"
      );
      return { ok: res.ok, status: res.status, recipients };
    } catch (_) {
      showCarbonToast("Report webhook failed; opening mail client fallback.", "warn");
    }
  } else {
    showCarbonToast(
      "No report email webhook configured; opening mail client for " + recipients.length + " recipient(s).",
      "warn"
    );
  }

  const mailtoUrl =
    "mailto:" +
    encodeURIComponent(recipients.join(",")) +
    "?subject=" +
    encodeURIComponent(subject) +
    "&body=" +
    encodeURIComponent(textBody || subject);
  if (typeof window.open === "function") {
    window.open(mailtoUrl, "_blank", "noopener,noreferrer");
  }
  return { ok: false, fallback: "mailto", reason: webhookUrl ? "webhook_failed" : "no_webhook", recipients };
}

function sanitizeCarbonOrderPatch(patchObj) {
  const allowedKeys = new Set([
    "status",
    "payment_method",
    "subtotal",
    "gross_subtotal",
    "total_retail",
    "discount_amount",
    "tax",
    "tax_amount",
    "cc_tip",
    "tip_amount",
    "auto_grat",
    "service_fee",
    "total_amount",
    "guest_count_stated",
    "guest_count",
    "split_payments",
    "items",
    "closed_at",
    "updated_at",
    "notes"
  ]);
  const clean = {};
  if (!patchObj || typeof patchObj !== "object") return clean;
  Object.keys(patchObj).forEach((k) => {
    if (allowedKeys.has(k) && patchObj[k] !== undefined) clean[k] = patchObj[k];
  });
  return clean;
}

function canEditCarbonReportMatrix() {
  if (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) return true;
  if (currentUser && typeof getNormalizedRole === "function") {
    const r = String(getNormalizedRole(currentUser) || "").toUpperCase();
    if (["OWNER", "INSTALLER"].includes(r)) return true;
  }
  return false;
}

function getCarbonReportMatrixConfig() {
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const raw =
    localStorage.getItem("carbon_report_matrix_" + venueKey) ||
    localStorage.getItem("carbon_report_matrix") ||
    "";
  const defaults = {
    customItems: [],
    customCategories: [],
    matrixRows: [
      { key: "total_revenue", label: "Total Revenue", section: "SUMMARY", enabled: true },
      { key: "gross_sales", label: "Gross Sales", section: "SALES", enabled: true },
      { key: "net_sales", label: "Net Sales", section: "SALES", enabled: true },
      { key: "tax_collected", label: "Tax Collected", section: "SALES", enabled: true },
      { key: "gratuity_total", label: "Gratuity", section: "SALES", enabled: true },
      { key: "service_fee_total", label: "Service Fees", section: "SALES", enabled: true },
      { key: "closed_checks", label: "Closed Checks", section: "ACTIVITY", enabled: true },
      { key: "guest_count", label: "Guest Count", section: "ACTIVITY", enabled: true },
      { key: "comps_total", label: "Comps", section: "AUDITS", enabled: true },
      { key: "voids_total", label: "Voids", section: "AUDITS", enabled: true },
      { key: "no_sales_count", label: "No Sales", section: "AUDITS", enabled: true },
      { key: "paid_ins", label: "Paid Ins", section: "CASH", enabled: true },
      { key: "paid_outs", label: "Paid Outs", section: "CASH", enabled: true },
      { key: "cash_collected", label: "Cash Collected", section: "TENDERS", enabled: true },
      { key: "credit_cards_collected", label: "Credit Cards Collected", section: "TENDERS", enabled: true },
      { key: "cc_tips_entered", label: "Credit Card Tips Entered", section: "TENDERS", enabled: true },
      { key: "cash_due_to_house", label: "Cash Due To The House", section: "TENDERS", enabled: true }
    ]
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw);
    return {
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
      customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : [],
      matrixRows:
        Array.isArray(parsed.matrixRows) && parsed.matrixRows.length
          ? parsed.matrixRows
          : defaults.matrixRows
    };
  } catch (_) {
    return defaults;
  }
}

function saveCarbonReportMatrixConfig(nextCfg) {
  if (!canEditCarbonReportMatrix()) {
    showCarbonToast("Only Installer or Owner can modify Z-report items, categories, or matrix.", "warn");
    return getCarbonReportMatrixConfig();
  }
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const cur = getCarbonReportMatrixConfig();
  const merged = {
    customItems: Array.isArray(nextCfg && nextCfg.customItems) ? nextCfg.customItems : cur.customItems,
    customCategories:
      Array.isArray(nextCfg && nextCfg.customCategories) ? nextCfg.customCategories : cur.customCategories,
    matrixRows:
      Array.isArray(nextCfg && nextCfg.matrixRows) && nextCfg.matrixRows.length
        ? nextCfg.matrixRows
        : cur.matrixRows
  };
  localStorage.setItem("carbon_report_matrix_" + venueKey, JSON.stringify(merged));
  showCarbonToast("Z-report matrix & items saved.", "ok");
  return merged;
}

function addCarbonZReportItem(item) {
  const cfg = getCarbonReportMatrixConfig();
  cfg.customItems.push({
    id: "item_" + Date.now(),
    label: String((item && item.label) || "Custom Item").trim(),
    section: String((item && item.section) || "CUSTOM").trim().toUpperCase(),
    amount: Number((item && item.amount) || 0),
    enabled: item && item.enabled !== undefined ? Boolean(item.enabled) : true
  });
  return saveCarbonReportMatrixConfig(cfg);
}

function addCarbonZReportCategory(cat) {
  const cfg = getCarbonReportMatrixConfig();
  const token = String((cat && (cat.matchToken || cat.category || cat.name)) || "")
    .trim()
    .toUpperCase();
  const label = String((cat && (cat.label || cat.name || cat.matchToken)) || "Custom Category").trim();
  cfg.customCategories.push({
    id: "cat_" + Date.now(),
    label,
    matchToken: token,
    section: String((cat && cat.section) || "CATEGORIES").trim().toUpperCase(),
    enabled: cat && cat.enabled !== undefined ? Boolean(cat.enabled) : true
  });
  return saveCarbonReportMatrixConfig(cfg);
}

function upsertCarbonReportMatrixRow(row) {
  const cfg = getCarbonReportMatrixConfig();
  const key = String((row && row.key) || "custom_" + Date.now()).trim();
  const existingIdx = cfg.matrixRows.findIndex((r) => r.key === key);
  const cleanRow = {
    key,
    label: String((row && row.label) || key).trim(),
    section: String((row && row.section) || "CUSTOM").trim().toUpperCase(),
    value: row && row.value !== undefined ? Number(row.value) : undefined,
    enabled: row && row.enabled !== undefined ? Boolean(row.enabled) : true
  };
  if (existingIdx >= 0) {
    cfg.matrixRows[existingIdx] = Object.assign({}, cfg.matrixRows[existingIdx], cleanRow);
  } else {
    cfg.matrixRows.push(cleanRow);
  }
  return saveCarbonReportMatrixConfig(cfg);
}

window.getCarbonReportEmailConfig = getCarbonReportEmailConfig;
window.setCarbonReportEmailConfig = setCarbonReportEmailConfig;
window.sendCarbonReportEmail = sendCarbonReportEmail;
window.sanitizeCarbonOrderPatch = sanitizeCarbonOrderPatch;
window.canEditCarbonReportMatrix = canEditCarbonReportMatrix;
window.getCarbonReportMatrixConfig = getCarbonReportMatrixConfig;
window.saveCarbonReportMatrixConfig = saveCarbonReportMatrixConfig;
window.addCarbonZReportItem = addCarbonZReportItem;
window.addCarbonZReportCategory = addCarbonZReportCategory;
window.upsertCarbonReportMatrixRow = upsertCarbonReportMatrixRow;

(function hydrateSavedZReportEmailField() {
  const inp = document.getElementById("zreport-auto-emails");
  const code = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "";
  const saved =
    (code ? localStorage.getItem("carbon_zreport_emails_" + code) : "") ||
    (typeof venueRecord !== "undefined" && venueRecord && venueRecord.zreport_emails) ||
    "";
  if (inp && saved) inp.value = saved;
})();
function computeDynamicCategoryRollup(closedOrders, customCats) {
  const map = {};
  (Array.isArray(customCats) ? customCats : []).forEach((c) => {
    if (!c || !c.name) return;
    const code = String(c.code || c.name)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (!code) return;
    map[code] = {
      code,
      label: String(c.name).trim(),
      report_category: String(c.report_category || c.name).trim(),
      revenue_center: String(c.revenue_center || "Bar").trim(),
      units: 0,
      sales: 0,
      cogs: 0
    };
  });

  (closedOrders || []).forEach((o) => {
    if (!o || String(o.status || "CLOSED").toUpperCase() !== "CLOSED") return;
    (Array.isArray(o.items) ? o.items : []).forEach((ln) => {
      if (!ln || ln.voided) return;
      const code = String(ln.category || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
      if (!code || !map[code]) return;
      const qty = Number(ln.qty || 1);
      map[code].units += qty;
      map[code].sales = Number((map[code].sales + Number(ln.price || 0) * qty).toFixed(2));
      map[code].cogs = Number((map[code].cogs + Number(ln.cogs || ln.wholesale_cogs || 0) * qty).toFixed(2));
    });
  });

  return Object.values(map);
}
function buildCarbonZReportEmailPayload(opts) {
  const input = opts && typeof opts === "object" ? opts : {};
  const cfg = typeof getCarbonReportEmailConfig === "function" ? getCarbonReportEmailConfig() : {};
  const snap = input.snapshot || input.z_report || latestReportSnapshot || {};
  const recipients =
    Array.isArray(input.recipients) && input.recipients.length
      ? input.recipients.map((e) => String(e).trim()).filter(Boolean)
      : Array.isArray(cfg.recipients)
      ? cfg.recipients.slice()
      : [];

  const canonicalSender = "reports@rehgcarbon.com";
  const resolvedVenueId =
    input.venue_id ||
    snap.venue_id ||
    (typeof VENUE_ID !== "undefined" && VENUE_ID ? VENUE_ID : null);
  const resolvedVenueCode =
    input.venue_code ||
    snap.venue_code ||
    (typeof VENUE_CODE !== "undefined" && VENUE_CODE ? VENUE_CODE : null);
  const venueLabel =
    snap.venue_name ||
    (typeof venueRecord !== "undefined" && venueRecord && venueRecord.name) ||
    resolvedVenueCode ||
    "REHG Carbon Venue";
  const businessDate =
    snap.business_date ||
    input.business_date ||
    (typeof toLocalIsoDateStr === "function" ? toLocalIsoDateStr(new Date()) : "");

  const grossSales = Number(snap.gross_sales || 0);
  const netSales = Number(snap.net_sales || 0);
  const taxCollected = Number(snap.tax_collected || 0);
  const ccTips = Number(snap.cc_tips_total ?? snap.credit_card_tips_entered ?? 0);
  const autoGrat = Number(snap.auto_grat_total ?? snap.gratuity ?? 0);
  const expectedCash = Number(snap.expected_cash_due ?? snap.cash_due_to_house ?? 0);

  const subject = String(
    input.subject ||
      "[REHG CARBON Z-REPORT] " +
        venueLabel +
        (businessDate ? " • " + businessDate : "") +
        " • Venue ID: " +
        String(resolvedVenueId || "UNSCOPED")
  ).trim();

  const textBody = String(
    input.textBody ||
      input.summary_text ||
      [
        "REHG CARBON Z-REPORT",
        "Venue: " + venueLabel + (resolvedVenueCode ? " (" + resolvedVenueCode + ")" : ""),
        "Venue ID: " + String(resolvedVenueId || "UNSCOPED"),
        "Business Date: " + businessDate,
        "Gross Sales: " + fmt(grossSales),
        "Net Sales: " + fmt(netSales),
        "Tax Collected: " + fmt(taxCollected),
        "Auto-Gratuity: " + fmt(autoGrat),
        "CC Tips: " + fmt(ccTips),
        "Expected Cash Due: " + fmt(expectedCash)
      ].join("\n")
  ).trim();

  const htmlBody = String(
    input.htmlBody ||
      "<div><h3>REHG CARBON Z-REPORT</h3><p><strong>Venue:</strong> " +
        escHtml(venueLabel) +
        " | <strong>venue_id:</strong> " +
        escHtml(String(resolvedVenueId || "")) +
        "</p><p><strong>Business Date:</strong> " +
        escHtml(businessDate) +
        "</p><p>Gross Sales: " +
        fmt(grossSales) +
        " | Net Sales: " +
        fmt(netSales) +
        " | Expected Cash Due: " +
        fmt(expectedCash) +
        "</p></div>"
  ).trim();

  return {
    from: canonicalSender,
    replyTo: canonicalSender,
    sender: canonicalSender,
    venue_id: resolvedVenueId,
    venue_code: resolvedVenueCode,
    business_date: businessDate,
    generated_at: new Date().toISOString(),
    recipients,
    subject,
    textBody,
    htmlBody,
    text: textBody,
    html: htmlBody,
    z_report: snap,
    summary: Object.assign({}, snap, input.summary || {}, {
      venue_id: resolvedVenueId,
      venue_code: resolvedVenueCode,
      sender_email: canonicalSender
    })
  };
}

window.buildCarbonZReportEmailPayload = buildCarbonZReportEmailPayload;
