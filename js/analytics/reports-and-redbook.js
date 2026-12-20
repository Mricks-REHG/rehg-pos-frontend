 // =========================================================================
    // 3-LAYER EXECUTIVE REPORTING, HOURLY SALES VS. LABOR, MPLH & Z-TAPE ENGINE
    // =========================================================================
    function toLocalIsoDateStr(d) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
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
        const diffToMon = (dayOfWeek === 0 ? -6 : 1 - dayOfWeek);
        start.setDate(now.getDate() + diffToMon);
        start.setHours(0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);
        label = "Week-to-Date";
      } else if (preset === "MTD") {
        start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        end.setHours(23, 59, 59, 999);
        label = "Month-to-Date";
      }
      return { start: start, end: end, label: label };
    }

    function setReportDatePreset(preset) {
      activeReportPreset = preset;
      ["TODAY", "YESTERDAY", "WTD", "MTD", "CUSTOM"].forEach(function(p) {
        const b = document.getElementById("rpt-preset-" + p);
        if (!b) return;
        if (p === preset) {
          b.className = "px-3 py-1.5 rounded-xl font-black bg-emerald-500 text-slate-950 transition";
        } else if (p === "CUSTOM") {
          b.className = "px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition";
        } else {
          b.className = "px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition";
        }
      });

      const customWrap = document.getElementById("rpt-custom-date-wrap");
      if (preset === "CUSTOM") {
        customWrap.classList.remove("hidden");
        customWrap.classList.add("flex");
        const sInp = document.getElementById("rpt-date-start");
        const eInp = document.getElementById("rpt-date-end");
        const todayStr = toLocalIsoDateStr(new Date());
        if (!sInp.value) sInp.value = todayStr;
        if (!eInp.value) eInp.value = todayStr;
        return;
      }

      customWrap.classList.add("hidden");
      customWrap.classList.remove("flex");
      const bounds = computeReportDateBounds(preset);
      reportWindowStartIso = bounds.start.toISOString();
      reportWindowEndIso = bounds.end.toISOString();
      document.getElementById("rpt-window-badge").textContent = bounds.label;
      document.getElementById("rpt-window-range-text").textContent =
        "Active Window: " + bounds.start.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) +
        " → " + bounds.end.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
      refreshCarbonReports();
    }

    function applyCustomReportDates() {
      const sVal = document.getElementById("rpt-date-start").value;
      const eVal = document.getElementById("rpt-date-end").value;
      if (!sVal || !eVal) return showCarbonToast("Select both Custom Start and End dates.", "warn");
      const start = new Date(sVal + "T00:00:00");
      const end = new Date(eVal + "T23:59:59.999");
      if (end < start) return showCarbonToast("End date must be on or after Start date.", "error");
      reportWindowStartIso = start.toISOString();
      reportWindowEndIso = end.toISOString();
      document.getElementById("rpt-window-badge").textContent = "Custom Window";
      document.getElementById("rpt-window-range-text").textContent = "Active Window: " + sVal + " → " + eVal;
      refreshCarbonReports();
    }

    function switchReportSubTab(subTab) {
      activeReportSubTab = subTab;
      ["ztape", "pmix", "payroll", "hourly", "audit"].forEach(function(k) {
        const pane = document.getElementById("rpt-pane-" + k);
        const btn = document.getElementById("rpt-subtab-" + k);
        if (pane) pane.classList.toggle("hidden", k !== subTab);
        if (btn) {
          btn.className = k === subTab
            ? "px-3.5 py-2 rounded-xl text-xs font-black bg-emerald-500 text-slate-950 transition"
            : (k === "hourly"
                ? "px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-sky-300 border border-sky-500/40 hover:border-sky-400 transition"
                : "px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition");
        }
      });
    }

    function parseLineUpchargesFromMods(line) {
      if (line.upcharge_total !== undefined && Number(line.upcharge_total) > 0) {
        return Number(line.upcharge_total);
      }
      let extra = 0;
      (Array.isArray(line.mods) ? line.mods : []).forEach(function(m) {
        const match = String(m || "").match(/\+\$(\d+(?:\.\d+)?)/);
        if (match) extra += parseFloat(match[1]) || 0;
      });
      return extra;
    }

    function recalcExpectedDrawerCash() {
      const startBank = Math.max(0, parseFloat((document.getElementById("zt-starting-bank") || {}).value || "0") || 0);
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

      closedOrders.forEach(function(o) {
        if (!o.created_at) return;
        const ms = new Date(o.created_at).getTime();
        const bKey = getBucketKey(ms);
        if (!bucketMap[bKey]) bucketMap[bKey] = { hourMs: bKey, checks: 0, grossSales: 0, netSales: 0, activeStaffSet: {}, laborCost: 0 };
        const net = Number(o.subtotal !== undefined ? o.subtotal : (o.total_retail || 0));
        const disc = Number(o.discount_amount || 0);
        const gross = Number(o.gross_subtotal !== undefined && Number(o.gross_subtotal) > 0 ? o.gross_subtotal : (net + disc));
        bucketMap[bKey].checks += 1;
        bucketMap[bKey].grossSales += gross;
        bucketMap[bKey].netSales += net;
      });

      const cappedEnd = Math.min(endMs, Date.now());
      shifts.forEach(function(sh) {
        if (!sh.clock_in) return;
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
            if (!bucketMap[cursor]) bucketMap[cursor] = { hourMs: cursor, checks: 0, grossSales: 0, netSales: 0, activeStaffSet: {}, laborCost: 0 };
            bucketMap[cursor].activeStaffSet[sId] = true;
            bucketMap[cursor].laborCost += (overlapMs / 3600000) * rate;
          }
          cursor = nextHour;
        }
      });

      return Object.values(bucketMap)
        .sort(function(a, b) { return a.hourMs - b.hourMs; })
        .map(function(b) {
          const d = new Date(b.hourMs);
          const lbl = d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
          const staffCount = Object.keys(b.activeStaffSet).length;
          const lPct = b.netSales > 0 ? ((b.laborCost / b.netSales) * 100) : (b.laborCost > 0 ? 100 : 0);
          return {
            label: lbl,
            checks: b.checks,
            grossSales: Number(b.grossSales.toFixed(2)),
            netSales: Number(b.netSales.toFixed(2)),
            staffCount: staffCount,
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
        const [allOrdRows, allShiftRows, allAuditRows, allPrepRows, allDepRows, entRes, eodArchive, rbRows] = await Promise.all([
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

        const inWin = function(ts) {
          if (!ts) return false;
          const ms = new Date(ts).getTime();
          return ms >= winStartMs && ms <= winEndMs;
        };

        const windowOrders = (allOrdRows || []).filter(function(o) { return inWin(o.created_at); });
        const closedOrders = windowOrders.filter(function(o) { return (o.status || "CLOSED") === "CLOSED"; });
        const voidedOrders = windowOrders.filter(function(o) { return o.status === "VOIDED"; });
        const liveOpenOrders = (allOrdRows || []).filter(function(o) { return o.status === "OPEN"; });

        const shifts = (allShiftRows || []).filter(function(sh) {
          if (!sh.clock_in) return false;
          const inMs = new Date(sh.clock_in).getTime();
          const outMs = sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now();
          return inMs <= winEndMs && outMs >= winStartMs;
        });
        const audits = (allAuditRows || []).filter(function(a) { return inWin(a.created_at); });
        const prepRows = (allPrepRows || []).filter(function(p) { return inWin(p.created_at); });
        const depRows = (allDepRows || []).filter(function(d) { return inWin(d.created_at); });

        let compsFromAudits = 0;
        let voidsTotal = 0;
        let noSaleAuditsCount = 0;
        const culpritCounts = {};

        audits.forEach(function(a) {
          const t = String(a.action_type || a.audit_type || "").toUpperCase();
          const amt = Number(a.amount_affected || 0);
          if (t === "COMP_DISC" || t === "COMP_ITEM") compsFromAudits += amt;
          else if (t === "VOID_TICKET" || t === "VOID_ITEM") voidsTotal += amt;
          else if (t === "NO_SALE") noSaleAuditsCount += 1;
          const actor = a.requested_by || a.staff_name || "Floor Staff";
          culpritCounts[actor] = (culpritCounts[actor] || 0) + 1;
        });

        voidedOrders.forEach(function(vo) {
          if (voidsTotal === 0) voidsTotal += Number(vo.subtotal || vo.total_retail || 0);
        });

        let netSales = 0;
        let orderDiscountsSum = 0;
        let taxCollected = 0;
        let autoGratTotal = 0;
        let ccTipsTotal = 0;
        let cardTenderDirect = 0;
        let cashTenderDirect = 0;
        let splitTenderTotal = 0;
        let splitCashPart = 0;
        let splitCardPart = 0;
        let houseAcctTender = 0;
        let giftCardTender = 0;
        let deliveryAppsTender = 0;

        let dineInSales = 0;
        let dineInChecks = 0;
        let toGoSales = 0;
        let toGoChecks = 0;
        let totalModUpcharges = 0;
        let paidModCount = 0;

        let barSales = 0;
        let theoBarCogs = 0;
        let foodSales = 0;
        let theoFoodCogs = 0;

        let vipOrdersCount = 0;
        let vipRevenue = 0;
        let prepaidDepositsTotal = 0;
        const vipTablesUsed = {};

        const catMap = {};
        const itemMap = {};
        const staffSalesMap = {};

        closedOrders.forEach(function(o) {
          const sub = Number(o.subtotal !== undefined ? o.subtotal : (o.total_retail || 0));
          const disc = Number(o.discount_amount || 0);
          const tx = Number(o.tax || 0);
          const grat = Number(o.auto_grat || 0);
          const tip = Number(o.cc_tip !== undefined ? o.cc_tip : (o.tip_amount || 0));
          const tot = Number(o.total_amount !== undefined ? o.total_amount : (sub + tx + grat));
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
            let csh = 0;
            let crd = 0;
            spArr.forEach(function(sp) {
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
          } else if (pm === "DOORDASH" || pm === "UBEREATS" || pm === "OTHER_DELIVERY") {
            deliveryAppsTender += tot;
          } else {
            cardTenderDirect += tot;
          }

          if (mode === "TO_GO" || pm === "DOORDASH" || pm === "UBEREATS" || pm === "OTHER_DELIVERY") {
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

          (Array.isArray(o.items) ? o.items : []).forEach(function(ln) {
            if (ln.voided) return;
            const qty = Number(ln.qty || 1);
            const unitPrice = Number(ln.price || 0);
            const lineSales = unitPrice * qty;
            const lineCogs = Number(ln.cogs || ln.wholesale_cogs || 0) * qty;
            const lineUp = parseLineUpchargesFromMods(ln) * qty;
            const isFood = isFoodMenuItem(ln);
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
              itemMap[iKey] = { name: ln.name || "Item", dept: isFood ? "FOOD" : "BAR", category: catName, units: 0, dineInUnits: 0, toGoUnits: 0, upcharges: 0, sales: 0, cogs: 0 };
            }
            itemMap[iKey].units += qty;
            if (mode === "TO_GO") itemMap[iKey].toGoUnits += qty;
            else itemMap[iKey].dineInUnits += qty;
            itemMap[iKey].upcharges += lineUp;
            itemMap[iKey].sales += lineSales;
            itemMap[iKey].cogs += lineCogs;
          });

          if (tabUpper.indexOf("VIP") !== -1 || tabUpper.indexOf("BOOTH") !== -1 || hasVipItem || Boolean(o.feeder_booking_id) || depAmt > 0) {
            vipOrdersCount += 1;
            vipRevenue += sub;
            if (tabUpper) vipTablesUsed[tabUpper] = true;
          }

          const sKey = o.staff_id || o.staff_name || "UNASSIGNED";
          if (!staffSalesMap[sKey]) {
            staffSalesMap[sKey] = {
              key: sKey,
              staff_id: o.staff_id || null,
              name: o.staff_name || getStaffNameById(o.staff_id),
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

        let totalRegHours = 0;
        let totalOtHours = 0;
        let laborCostTotal = 0;
        let payrollCcTips = 0;
        let payrollCashTips = 0;

        const payrollRows = shifts.map(function(sh) {
          const inMs = new Date(sh.clock_in).getTime();
          const outMs = sh.clock_out ? new Date(sh.clock_out).getTime() : Date.now();
          const rawHrs = Math.max(0, (outMs - inMs) / 3600000);
          const hrs = sh.clock_out && Number(sh.hours_worked || 0) > 0 ? Number(sh.hours_worked) : rawHrs;
          const regHrs = Math.min(8, hrs);
          const otHrs = Math.max(0, hrs - 8);
          const rate = Number(sh.hourly_rate || 0);
          const wage = (regHrs * rate) + (otHrs * rate * 1.5);
          const ccT = Number(sh.cc_tips || 0);
          const cashT = Number(sh.cash_tips !== undefined ? sh.cash_tips : (sh.declared_cash_tips || 0));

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
            regHrs: regHrs,
            otHrs: otHrs,
            rate: rate,
            wage: wage,
            ccTips: ccT,
            cashTips: cashT,
            totalPay: wage + ccT + cashT
          };
        });

        staffList.forEach(function(st) {
          if (st.id && staffSalesMap[st.id]) {
            staffSalesMap[st.id].role = getNormalizedRole(st);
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
          .filter(function(r) { return r.checks > 0 || r.hours > 0; })
          .map(function(r) {
            const netMargin = r.netSales - r.cogs;
            const mplh = r.hours > 0 ? (netMargin / r.hours) : netMargin;
            return Object.assign({}, r, { netMargin: netMargin, mplh: mplh });
          })
          .sort(function(a, b) { return b.mplh - a.mplh; });

        const hourlyBreakdown = computeHourlySalesAndLaborBreakdown(closedOrders, shifts, winStartMs, winEndMs);

        let barBumpMinsSum = 0;
        let barBumpCount = 0;
        let kitBumpMinsSum = 0;
        let kitBumpCount = 0;

        prepRows.forEach(function(p) {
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

        let liquorOzDepleted = 0;
        let packagingUnitsDepleted = 0;
        depRows.forEach(function(d) {
          const t = String(d.inventory_type || d.unit_label || "").toUpperCase();
          const q = Number(d.qty_depleted || d.quantity || 0);
          if (t.indexOf("LIQUOR") !== -1 || String(d.unit_label || "").toLowerCase() === "oz") {
            liquorOzDepleted += q;
          } else if (t.indexOf("DRY") !== -1 || String(d.depletion_layer || "").indexOf("TOGO") !== -1) {
            packagingUnitsDepleted += q;
          }
        });

        const openTabsLiability = liveOpenOrders.reduce(function(s, o) {
          return s + Number(o.total_amount || o.subtotal || o.total_retail || 0);
        }, 0);

        const startBankVal = Math.max(0, parseFloat((document.getElementById("zt-starting-bank") || {}).value || "0") || 0);
        const expectedCashDue = startBankVal + totalPhysicalCashIn;
        const bDateStr = toLocalIsoDateStr(new Date(reportWindowStartIso));
        const matchingRedBooks = redBookLogsList.filter(function(rb) { return String(rb.business_date || "") === bDateStr; });

        latestReportSnapshot = {
          business_date: bDateStr,
          window_start: reportWindowStartIso,
          window_end: reportWindowEndIso,
          gross_sales: Number(grossSales.toFixed(2)),
          comps_total: Number(compsTotal.toFixed(2)),
          voids_total: Number(voidsTotal.toFixed(2)),
          net_sales: Number(netSales.toFixed(2)),
          tax_collected: Number(taxCollected.toFixed(2)),
          tax_buckets_summary: (typeof venueTaxBuckets !== "undefined" && Array.isArray(venueTaxBuckets) ? venueTaxBuckets : []).map(function(b) {
      return {
        label: b.label || b.name || "Tax",
        rate: Number(b.rate || 0),
        applies_to: b.applies_to || "ALL"
      };
    }),
    revenue_centers_summary: {
      gross_sales: Number(grossSales.toFixed(2)),
      net_sales: Number(netSales.toFixed(2)),
      tax_collected: Number(taxCollected.toFixed(2)),
      custom_categories: (typeof customVenueCategories !== "undefined" && Array.isArray(customVenueCategories)) ? customVenueCategories : []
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
          categories: Object.values(catMap).sort(function(a, b) { return b.sales - a.sales; }),
          items: Object.values(itemMap).sort(function(a, b) { return b.sales - a.sales; }),
          payroll: payrollRows,
          hourly: hourlyBreakdown,
          mplh: mplhList,
          audits: audits,
          red_book_entries: matchingRedBooks,
          bar_kds_avg_mins: barBumpCount > 0 ? (barBumpMinsSum / barBumpCount) : 0,
          bar_kds_bumped: barBumpCount,
          kitchen_kds_avg_mins: kitBumpCount > 0 ? (kitBumpMinsSum / kitBumpCount) : 0,
          kitchen_kds_bumped: kitBumpCount,
          liquor_oz_depleted: liquorOzDepleted,
          packaging_units_depleted: packagingUnitsDepleted,
          culprit_counts: culpritCounts,
          vip_orders_count: vipOrdersCount,
          vip_revenue: vipRevenue,
          vip_tables_count: Object.keys(vipTablesUsed).length,
          prepaid_deposits_total: prepaidDepositsTotal
        };

        renderReportsDashboard(latestReportSnapshot, dineInSales, dineInChecks, toGoSales, toGoChecks, totalModUpcharges, paidModCount, totalRegHours, totalOtHours, payrollCcTips, payrollCashTips, eodArchive);
      } catch (err) {
        showCarbonToast("Reports telemetry error: " + (err.message || err), "error");
      }
    }
    // === END OF PART 13 ===
    function renderReportsDashboard(snap, dineInSales, dineInChecks, toGoSales, toGoChecks, totalModUpcharges, paidModCount, totalRegHours, totalOtHours, payrollCcTips, payrollCashTips, eodArchive) {
      // LAYER 2 KPI STRIP
      document.getElementById("rpt-kpi-bar-pct").textContent = snap.bar_cogs_pct.toFixed(1) + "%";
      document.getElementById("rpt-kpi-bar-sub").textContent = fmt(snap.theo_bar_cogs) + " COGS on " + fmt(snap.bar_sales) + " Bar Sales";
      const gBar = document.getElementById("rpt-guard-bar");
      const barOk = snap.bar_cogs_pct <= 14.0;
      gBar.textContent = barOk ? "✓ ≤ 14.0% Guardrail" : "⚠ +" + (snap.bar_cogs_pct - 14.0).toFixed(1) + "% Drift";
      gBar.className = "px-2 py-0.5 rounded text-[10px] font-black " + (barOk ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-300");

      document.getElementById("rpt-kpi-food-pct").textContent = snap.food_cogs_pct.toFixed(1) + "%";
      document.getElementById("rpt-kpi-food-sub").textContent = fmt(snap.theo_food_cogs) + " COGS on " + fmt(snap.food_sales) + " Food Sales";
      const gFood = document.getElementById("rpt-guard-food");
      const foodOk = snap.food_cogs_pct <= 22.0;
      gFood.textContent = foodOk ? "✓ ≤ 22.0% Guardrail" : "⚠ +" + (snap.food_cogs_pct - 22.0).toFixed(1) + "% Drift";
      gFood.className = "px-2 py-0.5 rounded text-[10px] font-black " + (foodOk ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/20 text-rose-300");

      document.getElementById("rpt-kpi-labor-pct").textContent = snap.labor_pct.toFixed(1) + "%";
      document.getElementById("rpt-kpi-labor-sub").textContent = fmt(snap.labor_cost_total) + " Wages on " + fmt(snap.net_sales) + " Net Sales";
      document.getElementById("rpt-guard-labor").textContent = snap.payroll.length + " Shift(s)";

      const primeEl = document.getElementById("rpt-kpi-prime-pct");
      primeEl.textContent = snap.prime_cost_pct.toFixed(1) + "%";
      primeEl.className = "text-2xl font-black " + (snap.prime_cost_pct <= 55.0 ? "text-emerald-400" : "text-rose-400");
      document.getElementById("rpt-kpi-prime-sub").textContent = fmt(snap.theo_bar_cogs + snap.theo_food_cogs + snap.labor_cost_total) + " Prime on " + fmt(snap.net_sales) + " Net";

      // MPLH LEADERBOARD
      const mplhBody = document.getElementById("rpt-mplh-tbody");
      mplhBody.innerHTML = snap.mplh.length
        ? snap.mplh.map(function(r, idx) {
            return '<tr class="hover:bg-slate-900/60">' +
              '<td class="py-2 pr-3 font-black rehg-gold">#' + (idx + 1) + '</td>' +
              '<td class="py-2 pr-3 font-bold text-white">' + escHtml(r.name) + '</td>' +
              '<td class="py-2 pr-3 text-slate-400 uppercase text-[11px]">' + escHtml(r.role) + '</td>' +
              '<td class="py-2 pr-3 text-right text-slate-300">' + r.checks + '</td>' +
              '<td class="py-2 pr-3 text-right font-bold text-white">' + fmt(r.netSales) + '</td>' +
              '<td class="py-2 pr-3 text-right text-amber-300">' + fmt(r.cogs) + '</td>' +
              '<td class="py-2 pr-3 text-right font-bold text-sky-300">' + fmt(r.netMargin) + '</td>' +
              '<td class="py-2 pr-3 text-right text-slate-300">' + r.hours.toFixed(2) + 'h</td>' +
              '<td class="py-2 text-right font-black text-emerald-400">' + fmt(r.mplh) + '/hr</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="9" class="py-4 text-center text-slate-500">0 shifts / closed checks in selected window.</td></tr>';

      // SUB-TAB 1: Z-TAPE & DRAWER CLOSEOUT
      const warnEl = document.getElementById("zt-open-tabs-warning");
      warnEl.classList.toggle("hidden", snap.open_tabs_count === 0);
      document.getElementById("zt-open-tabs-count").textContent = snap.open_tabs_count;
      document.getElementById("zt-open-tabs-liability").textContent = fmt(snap.open_tabs_liability);

      document.getElementById("zt-gross-sales").textContent = fmt(snap.gross_sales);
      document.getElementById("zt-comps-total").textContent = fmt(snap.comps_total);
      document.getElementById("zt-voids-total").textContent = fmt(snap.voids_total);
      document.getElementById("zt-net-sales").textContent = fmt(snap.net_sales);
      document.getElementById("zt-tax-collected").textContent = fmt(snap.tax_collected);
      document.getElementById("zt-auto-grat").textContent = fmt(snap.auto_grat_total);
      document.getElementById("zt-cc-tips").textContent = fmt(snap.cc_tips_total);
      document.getElementById("zt-total-receipts").textContent = fmt(snap.total_settled_receipts);

      document.getElementById("zt-card-tender").textContent = fmt(snap.card_tender_total);
      document.getElementById("zt-cash-tender").textContent = fmt(snap.cash_tender_total);
      document.getElementById("zt-split-tender").textContent = fmt(snap.split_tender_total);
      document.getElementById("zt-split-cash-part").textContent = fmt(snap.split_cash_part);
      document.getElementById("zt-split-card-part").textContent = fmt(snap.split_card_part);
      if (document.getElementById("zt-house-acct-tender")) document.getElementById("zt-house-acct-tender").textContent = fmt(snap.house_account_tender_total);
      if (document.getElementById("zt-gift-card-tender")) document.getElementById("zt-gift-card-tender").textContent = fmt(snap.gift_card_tender_total);
      if (document.getElementById("zt-delivery-tender")) document.getElementById("zt-delivery-tender").textContent = fmt(snap.delivery_apps_tender_total);
      document.getElementById("zt-closed-count").textContent = snap.closed_checks_count;
      document.getElementById("zt-open-count").textContent = snap.open_tabs_count;
      if (document.getElementById("zt-nosale-count")) document.getElementById("zt-nosale-count").textContent = snap.no_sale_count;
      document.getElementById("zt-expected-cash-due").textContent = fmt(snap.expected_cash_due);
      renderZReportEmailChips();

      const archEl = document.getElementById("zt-sealed-archive-list");
      archEl.innerHTML = (eodArchive && eodArchive.length)
        ? eodArchive.map(function(z) {
            const ts = z.closed_at || z.created_at;
            const dt = ts ? new Date(ts).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : (z.business_date || "");
            const staffWho = z.closed_by_staff || z.closed_by || "MOD";
            const netVal = z.net_sales !== undefined ? z.net_sales : z.gross_sales;
            const expCash = z.expected_cash_due !== undefined ? fmt(z.expected_cash_due) : fmt(0);
            const pPct = z.prime_cost_pct !== undefined ? Number(z.prime_cost_pct || 0).toFixed(1) + "%" : "--";
            const rbCnt = z.payload_json && Array.isArray(z.payload_json.red_book_entries) ? z.payload_json.red_book_entries.length : 0;
            return '<div class="rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">' +
              '<div><span class="font-black text-emerald-400">🔒 ' + escHtml(z.business_date || dt) + '</span> <span class="text-slate-400">• Sealed by ' + escHtml(staffWho) + ' (' + escHtml(dt) + ')</span>' +
              (rbCnt > 0 ? ' <span class="ml-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">📕 Red Book Attached</span>' : '') + '</div>' +
              '<div class="font-bold text-white">Net: ' + fmt(netVal) + ' • Cash Due: <span class="text-amber-300">' + expCash + '</span> • Prime: <span class="text-sky-300">' + pPct + '</span></div>' +
            '</div>';
          }).join("")
        : '<div class="text-slate-500 py-2">0 sealed Z-Tapes recorded for this venue.</div>';

      // SUB-TAB 2: PMIX
      const dinePct = snap.net_sales > 0 ? ((dineInSales / snap.net_sales) * 100).toFixed(1) : "0.0";
      const togoPct = snap.net_sales > 0 ? ((toGoSales / snap.net_sales) * 100).toFixed(1) : "0.0";
      document.getElementById("pmix-dinein-sales").textContent = fmt(dineInSales);
      document.getElementById("pmix-dinein-meta").textContent = dineInChecks + " check(s) (" + dinePct + "%)";
      document.getElementById("pmix-togo-sales").textContent = fmt(toGoSales);
      document.getElementById("pmix-togo-meta").textContent = toGoChecks + " check(s) (" + togoPct + "%)";
      document.getElementById("pmix-upcharges-sales").textContent = fmt(totalModUpcharges);
      document.getElementById("pmix-upcharges-meta").textContent = paidModCount + " paid modifier line(s)";

      document.getElementById("pmix-category-tbody").innerHTML = snap.categories.length
        ? snap.categories.map(function(c) {
            const mPct = c.sales > 0 ? (((c.sales - c.cogs) / c.sales) * 100).toFixed(1) : "0.0";
            return '<tr>' +
              '<td class="p-3 font-black text-white">' + escHtml(c.category) + '</td>' +
              '<td class="p-3 text-right font-bold text-slate-200">' + c.units + '</td>' +
              '<td class="p-3 text-right text-slate-400">' + c.dineInUnits + ' / ' + c.toGoUnits + '</td>' +
              '<td class="p-3 text-right text-sky-300">' + fmt(c.upcharges) + '</td>' +
              '<td class="p-3 text-right font-bold text-white">' + fmt(c.sales) + '</td>' +
              '<td class="p-3 text-right text-amber-300">' + fmt(c.cogs) + '</td>' +
              '<td class="p-3 text-right font-black text-emerald-400">' + mPct + '%</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="7" class="p-4 text-center text-slate-500">0 items sold in selected window.</td></tr>';

      document.getElementById("pmix-items-tbody").innerHTML = snap.items.length
        ? snap.items.map(function(it) {
            const mPct = it.sales > 0 ? (((it.sales - it.cogs) / it.sales) * 100).toFixed(1) : "0.0";
            return '<tr>' +
              '<td class="p-3 font-bold text-white">' + escHtml(it.name) + '</td>' +
              '<td class="p-3 text-slate-400 text-[11px]">' + escHtml(it.dept + " • " + it.category) + '</td>' +
              '<td class="p-3 text-right font-bold text-slate-200">' + it.units + '</td>' +
              '<td class="p-3 text-right text-slate-400">' + it.dineInUnits + ' / ' + it.toGoUnits + '</td>' +
              '<td class="p-3 text-right text-sky-300">' + fmt(it.upcharges) + '</td>' +
              '<td class="p-3 text-right font-bold text-white">' + fmt(it.sales) + '</td>' +
              '<td class="p-3 text-right text-amber-300">' + fmt(it.cogs) + '</td>' +
              '<td class="p-3 text-right font-black text-emerald-400">' + mPct + '%</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="8" class="p-4 text-center text-slate-500">0 items sold in selected window.</td></tr>';

      // SUB-TAB 3: PAYROLL
      document.getElementById("pay-summary-hours").textContent = totalRegHours.toFixed(2) + " / " + totalOtHours.toFixed(2) + " hrs";
      document.getElementById("pay-summary-wages").textContent = fmt(snap.labor_cost_total);
      document.getElementById("pay-summary-cctips").textContent = fmt(payrollCcTips);
      document.getElementById("pay-summary-cashtips").textContent = fmt(payrollCashTips);

      document.getElementById("pay-shifts-tbody").innerHTML = snap.payroll.length
        ? snap.payroll.map(function(p) {
            return '<tr>' +
              '<td class="p-3 font-bold text-white">' + escHtml(p.name) + '</td>' +
              '<td class="p-3 text-slate-400 text-[11px]">' + escHtml(p.role + " • " + p.station) + '</td>' +
              '<td class="p-3">' + (p.active ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">● LIVE SHIFT</span>' : '<span class="px-2 py-0.5 rounded bg-slate-900 text-slate-400 text-[10px] font-bold">CLOSED</span>') + '</td>' +
              '<td class="p-3 text-right text-slate-200">' + p.regHrs.toFixed(2) + '</td>' +
              '<td class="p-3 text-right text-amber-300">' + p.otHrs.toFixed(2) + '</td>' +
              '<td class="p-3 text-right text-slate-400">' + fmt(p.rate) + '</td>' +
              '<td class="p-3 text-right font-bold text-sky-300">' + fmt(p.wage) + '</td>' +
              '<td class="p-3 text-right font-bold text-emerald-400">' + fmt(p.ccTips) + '</td>' +
              '<td class="p-3 text-right text-amber-300">' + fmt(p.cashTips) + '</td>' +
              '<td class="p-3 text-right font-black text-white">' + fmt(p.totalPay) + '</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="10" class="p-4 text-center text-slate-500">0 timeclock shifts recorded in selected window.</td></tr>';

      // SUB-TAB 4: HOURLY NET SALES, GROSS SALES & LIVE LABOR BREAKDOWN
      const hrBody = document.getElementById("rpt-hourly-tbody");
      if (hrBody) {
        hrBody.innerHTML = snap.hourly.length
          ? snap.hourly.map(function(h) {
              const highLabor = h.laborPct > 30;
              return '<tr>' +
                '<td class="p-3 font-bold text-white">' + escHtml(h.label) + '</td>' +
                '<td class="p-3 text-right text-slate-300">' + h.checks + '</td>' +
                '<td class="p-3 text-right font-bold text-slate-200">' + fmt(h.grossSales) + '</td>' +
                '<td class="p-3 text-right font-black text-emerald-400">' + fmt(h.netSales) + '</td>' +
                '<td class="p-3 text-right text-slate-300">' + h.staffCount + '</td>' +
                '<td class="p-3 text-right font-bold text-sky-300">' + fmt(h.laborCost) + '</td>' +
                '<td class="p-3 text-right font-black ' + (highLabor ? "text-rose-400" : "text-emerald-300") + '">' + h.laborPct.toFixed(1) + '%</td>' +
              '</tr>';
            }).join("")
          : '<tr><td colspan="7" class="p-4 text-center text-slate-500">0 active service hours recorded in selected window.</td></tr>';
      }

      // SUB-TAB 5: AUDIT, NO-SALE & KDS SPEED
      document.getElementById("audit-bar-kds-avg").textContent = snap.bar_kds_avg_mins.toFixed(1) + "m";
      document.getElementById("audit-bar-kds-sub").textContent = snap.bar_kds_bumped + " bumped Service Bar check(s)";
      document.getElementById("audit-kitchen-kds-avg").textContent = snap.kitchen_kds_avg_mins.toFixed(1) + "m";
      document.getElementById("audit-kitchen-kds-sub").textContent = snap.kitchen_kds_bumped + " bumped Kitchen check(s)";
      const totalAuditDollars = snap.audits.reduce(function(s, a) { return s + Number(a.amount_affected || 0); }, 0);
      document.getElementById("audit-override-total").textContent = snap.audits.length + " (" + fmt(totalAuditDollars) + ")";
      if (document.getElementById("audit-nosale-total")) document.getElementById("audit-nosale-total").textContent = String(snap.no_sale_count);

      document.getElementById("audit-events-tbody").innerHTML = snap.audits.length
        ? snap.audits.map(function(a) {
            const ts = a.created_at ? new Date(a.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
            return '<tr>' +
              '<td class="p-3 text-slate-400 whitespace-nowrap">' + escHtml(ts) + '</td>' +
              '<td class="p-3 font-black text-rose-400">' + escHtml(a.action_type || a.audit_type || "OVERRIDE") + '</td>' +
              '<td class="p-3 text-white">' + escHtml(a.requested_by || a.staff_name || "--") + '</td>' +
              '<td class="p-3 text-emerald-300 font-bold">' + escHtml(a.approved_by || a.approver_name || "--") + '</td>' +
              '<td class="p-3 text-slate-300">' + escHtml(a.summary || a.reason || "--") + '</td>' +
              '<td class="p-3 text-right font-black text-amber-300">' + fmt(a.amount_affected || 0) + '</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="6" class="p-4 text-center text-slate-500">0 governance audits recorded in selected window.</td></tr>';

      renderReportsExtensionCartridges(snap);
    }

    function renderReportsExtensionCartridges(snap) {
      const grid = document.getElementById("rpt-extension-cartridges-grid");
      if (!grid) return;

      const topCulprit = Object.keys(snap.culprit_counts || {}).sort(function(a, b) {
        return snap.culprit_counts[b] - snap.culprit_counts[a];
      })[0] || "Station #1";

      const foodLeakDollars = Math.max(0, snap.theo_food_cogs - (snap.food_sales * 0.22));
      const barLeakDollars = Math.max(0, snap.theo_bar_cogs - (snap.bar_sales * 0.14));

      const cards = [
        {
          unlocked: isCartridgeUnlocked("LOSS"),
          badge: "🔴 CARBON | LOSS",
          accent: "text-rose-400",
          border: "border-rose-500/40",
          ssoUrl: "https://loss.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          domain: "loss.rehgexec.com",
          stripeUrl: EXTENSION_STRIPE_LINKS.LOSS,
          bodyHtml: isCartridgeUnlocked("LOSS")
            ? '<div class="text-xs text-slate-200 space-y-1.5">' +
                '<div>Overrides + No-Sales: <strong class="text-rose-400">' + snap.audits.length + ' (' + fmt(snap.comps_total + snap.voids_total) + ') • ' + snap.no_sale_count + ' Drawer Pops</strong></div>' +
                '<div>Packaging Units Depleted: <strong>' + snap.packaging_units_depleted + ' units</strong></div>' +
                '<div class="text-[11px] text-emerald-300">Top Override Origin: ' + escHtml(topCulprit) + '</div>' +
              '</div>'
            : '<div class="text-xs text-slate-300 space-y-1.5">' +
                '<div><strong>' + snap.audits.length + '</strong> override(s), <strong>' + snap.no_sale_count + '</strong> No-Sale pop(s) & <strong>' + snap.packaging_units_depleted + '</strong> pkg units logged.</div>' +
                '<div class="rounded-lg bg-slate-950 border border-rose-500/30 px-2.5 py-1.5 flex items-center justify-between text-[11px]">' +
                  '<span class="text-rose-300 font-bold">Top Anomaly Station:</span>' +
                  '<span class="blur-sm select-none font-mono text-white">' + escHtml(topCulprit) + ' • WELL_1</span>' +
                '</div>' +
              '</div>'
        },
        {
          unlocked: isCartridgeUnlocked("KITCHEN"),
          badge: "🟢 CARBON | KITCHEN",
          accent: "text-emerald-400",
          border: "border-emerald-500/40",
          ssoUrl: "https://kitchen.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          domain: "kitchen.rehgexec.com",
          stripeUrl: EXTENSION_STRIPE_LINKS.KITCHEN,
          bodyHtml: isCartridgeUnlocked("KITCHEN")
            ? '<div class="text-xs text-slate-200 space-y-1.5">' +
                '<div>Live Food COGS: <strong class="text-emerald-300">' + snap.food_cogs_pct.toFixed(1) + '%</strong> (vs. 22.0% Target)</div>' +
                '<div>Variance vs. Guardrail: <strong>' + fmt(foodLeakDollars) + '</strong></div>' +
              '</div>'
            : '<div class="text-xs text-slate-300 space-y-1.5">' +
                '<div>Food COGS running at <strong>' + snap.food_cogs_pct.toFixed(1) + '%</strong> vs. 22% guardrail.</div>' +
                '<div class="rounded-lg bg-slate-950 border border-emerald-500/30 px-2.5 py-1.5 text-[11px] text-amber-300 font-bold">Est. Yield Drift Leak: ' + fmt(foodLeakDollars) + '</div>' +
              '</div>'
        },
        {
          unlocked: isCartridgeUnlocked("BAR"),
          badge: "🟡 CARBON | BAR",
          accent: "text-amber-400",
          border: "border-amber-500/40",
          ssoUrl: "https://bar.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          domain: "bar.rehgexec.com",
          stripeUrl: EXTENSION_STRIPE_LINKS.BAR,
          bodyHtml: isCartridgeUnlocked("BAR")
            ? '<div class="text-xs text-slate-200 space-y-1.5">' +
                '<div>Theoretical Depletion: <strong class="text-amber-300">' + snap.liquor_oz_depleted.toFixed(1) + ' oz</strong></div>' +
                '<div>Pour Cost: <strong>' + snap.bar_cogs_pct.toFixed(1) + '%</strong> (Drift: ' + fmt(barLeakDollars) + ')</div>' +
              '</div>'
            : '<div class="text-xs text-slate-300 space-y-1.5">' +
                '<div><strong>' + snap.liquor_oz_depleted.toFixed(1) + ' oz</strong> depleted in <code class="text-amber-300">inventory_depletion_log</code> (' + snap.bar_cogs_pct.toFixed(1) + '% vs. 14% target).</div>' +
                '<div class="rounded-lg bg-slate-950 border border-amber-500/30 px-2.5 py-1.5 text-[11px] text-amber-200 font-bold">Pour Target Variance: ' + fmt(barLeakDollars) + '</div>' +
              '</div>'
        },
        {
          unlocked: isCartridgeUnlocked("FEEDER"),
          badge: "🔵 CARBON | FEEDER",
          accent: "text-sky-400",
          border: "border-sky-500/40",
          ssoUrl: "https://feeder.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          domain: "feeder.rehgexec.com",
          stripeUrl: EXTENSION_STRIPE_LINKS.FEEDER,
          bodyHtml: isCartridgeUnlocked("FEEDER")
            ? '<div class="text-xs text-slate-200 space-y-1.5">' +
                '<div>VIP Booths / Checks: <strong class="text-sky-300">' + snap.vip_tables_count + ' table(s) / ' + snap.vip_orders_count + ' check(s)</strong></div>' +
                '<div>VIP Sales: <strong>' + fmt(snap.vip_revenue) + '</strong> • Prepaid Deposits: <strong class="text-emerald-300">' + fmt(snap.prepaid_deposits_total) + '</strong></div>' +
              '</div>'
            : '<div class="text-xs text-slate-300 space-y-1.5">' +
                '<div>VIP / Booth Activity: <strong>' + snap.vip_orders_count + ' check(s)</strong> (' + fmt(snap.vip_revenue) + ') • Deposits: <strong>' + fmt(snap.prepaid_deposits_total) + '</strong>.</div>' +
                '<div class="rounded-lg bg-slate-950 border border-sky-500/30 px-2.5 py-1.5 text-[11px] text-sky-200 font-bold">Unlock Prepaid VIP Booth Deposits & SMS Feeder</div>' +
              '</div>'
        }
      ];

      grid.innerHTML = cards.map(function(c) {
        const cta = c.unlocked
          ? '<a href="' + c.ssoUrl + '" target="_blank" rel="noopener" class="block text-center py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase transition">↗ Launch ' + c.domain + '</a>'
          : '<a href="' + c.stripeUrl + '" target="_blank" rel="noopener" class="block text-center py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase transition">🔓 Unlock Live Cartridge</a>';
        return '<div class="titanium-panel rounded-2xl p-4 border ' + c.border + ' flex flex-col justify-between gap-3">' +
          '<div class="space-y-2">' +
            '<div class="flex items-center justify-between gap-1">' +
              '<span class="text-xs font-black uppercase ' + c.accent + '">' + c.badge + '</span>' +
              '<span class="px-2 py-0.5 rounded text-[9px] font-black uppercase ' + (c.unlocked ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-900 border border-slate-700 text-slate-400") + '">' + (c.unlocked ? "● SSO ACTIVE" : "LOCKED") + '</span>' +
            '</div>' +
            c.bodyHtml +
          '</div>' +
          cta +
        '</div>';
      }).join("");
    }
     <!-- DATE RANGE PRESETS + CUSTOM START/END -->
      <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div class="flex flex-wrap items-center gap-1.5">
          <button onclick="setReportDatePreset('TODAY')" id="rpt-preset-TODAY" class="px-3 py-1.5 rounded-xl font-black bg-emerald-500 text-slate-950 transition">Today (Live Shift)</button>
          <button onclick="setReportDatePreset('YESTERDAY')" id="rpt-preset-YESTERDAY" class="px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition">Yesterday</button>
          <button onclick="setReportDatePreset('WTD')" id="rpt-preset-WTD" class="px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition">Week-to-Date</button>
          <button onclick="setReportDatePreset('MTD')" id="rpt-preset-MTD" class="px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500 transition">Month-to-Date</button>
          <button onclick="setReportDatePreset('CUSTOM')" id="rpt-preset-CUSTOM" class="px-3 py-1.5 rounded-xl font-bold bg-slate-900 text-amber-300 border border-amber-500/40 hover:border-amber-400 transition">Custom Start/End</button>
        </div>

        <div id="rpt-custom-date-wrap" class="hidden flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
          <span class="text-[10px] font-bold uppercase text-slate-400">Start:</span>
          <input id="rpt-date-start" type="date" class="no-touch-kb bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold text-xs" />
          <span class="text-[10px] font-bold uppercase text-slate-400">End:</span>
          <input id="rpt-date-end" type="date" class="no-touch-kb bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold text-xs" />
          <button onclick="applyCustomReportDates()" class="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs">Apply</button>
        </div>
      </div>
    </div>

    <!-- LAYER 2: CARBON SIGNATURE KPI STRIP + STAFF MPLH LEADERBOARD -->
    <div class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="titanium-panel rounded-2xl p-4 border border-amber-500/30 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-black uppercase tracking-wider text-amber-400">Theo Bar COGS %</span>
            <span id="rpt-guard-bar" class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-black">Target ≤ 14.0%</span>
          </div>
          <div id="rpt-kpi-bar-pct" class="text-2xl font-black text-white">0.0%</div>
          <div id="rpt-kpi-bar-sub" class="text-[11px] text-slate-400 font-semibold">$0.00 COGS on $0.00 Bar Sales</div>
        </div>

        <div class="titanium-panel rounded-2xl p-4 border border-emerald-500/30 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-black uppercase tracking-wider text-emerald-400">Theo Food COGS %</span>
            <span id="rpt-guard-food" class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-black">Target ≤ 22.0%</span>
          </div>
          <div id="rpt-kpi-food-pct" class="text-2xl font-black text-white">0.0%</div>
          <div id="rpt-kpi-food-sub" class="text-[11px] text-slate-400 font-semibold">$0.00 COGS on $0.00 Food Sales</div>
        </div>

        <div class="titanium-panel rounded-2xl p-4 border border-sky-500/30 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-black uppercase tracking-wider text-sky-400">Live Labor % of Net</span>
            <span id="rpt-guard-labor" class="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-bold">0 Shifts</span>
          </div>
          <div id="rpt-kpi-labor-pct" class="text-2xl font-black text-white">0.0%</div>
          <div id="rpt-kpi-labor-sub" class="text-[11px] text-slate-400 font-semibold">$0.00 Wages on $0.00 Net Sales</div>
        </div>

        <div class="titanium-panel rounded-2xl p-4 border border-rehg-gold/50 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[10px] font-black uppercase tracking-wider rehg-gold">Real-Time Prime Cost %</span>
            <span id="rpt-guard-prime" class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-black">COGS + Labor</span>
          </div>
          <div id="rpt-kpi-prime-pct" class="text-2xl font-black text-emerald-400">0.0%</div>
          <div id="rpt-kpi-prime-sub" class="text-[11px] text-slate-400 font-semibold">$0.00 Prime on $0.00 Net Sales</div>
        </div>
      </div>

      <!-- STAFF MARGIN-PER-LABOR-HOUR (MPLH) LEADERBOARD -->
      <div class="titanium-panel rounded-2xl p-5 border border-slate-800 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <span class="text-[10px] font-black uppercase tracking-wider rehg-gold">Carbon Signature Productivity Metric</span>
            <h3 class="text-sm font-black uppercase text-white">🏆 Staff Margin-Per-Labor-Hour (MPLH) Leaderboard</h3>
          </div>
          <span class="text-[11px] text-slate-400">Ranked by <strong class="text-emerald-400">(Net Sales − Theo COGS) ÷ Paid Clock Hours</strong></span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <th class="py-2 pr-3">Rank</th>
                <th class="py-2 pr-3">Staff Member</th>
                <th class="py-2 pr-3">Role</th>
                <th class="py-2 pr-3 text-right">Closed Checks</th>
                <th class="py-2 pr-3 text-right">Net Sales</th>
                <th class="py-2 pr-3 text-right">Theo COGS</th>
                <th class="py-2 pr-3 text-right">Net Margin $</th>
                <th class="py-2 pr-3 text-right">Labor Hrs</th>
                <th class="py-2 text-right text-emerald-400">MPLH ($/Hr)</th>
              </tr>
            </thead>
            <tbody id="rpt-mplh-tbody" class="divide-y divide-slate-900">
              <tr><td colspan="9" class="py-4 text-center text-slate-500">0 shifts / closed checks in selected window.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
 <button onclick="saveModRedBookEntry()" class="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase shadow-lg transition">💾 Save Red Book Log</button>
        </div>
      </div>
 async function saveModRedBookEntry() {
      const author = (reportsUnlockedApprover && reportsUnlockedApprover.full_name) || (currentUser && currentUser.full_name) || "MOD";
      const bDate = document.getElementById("rb-business-date").value || toLocalIsoDateStr(new Date());
      const shiftLbl = document.getElementById("rb-shift-label").value;
      const payload = {
        venue_id: VENUE_ID,
        business_date: bDate,
        shift_label: shiftLbl,
        mod_name: author,
        weather_traffic: document.getElementById("rb-weather-traffic").value.trim(),
        rm_issues: document.getElementById("rb-rm-issues").value.trim(),
        staff_attendance: document.getElementById("rb-attendance").value.trim(),
        staff_writeups: document.getElementById("rb-writeups").value.trim(),
        guest_incidents: document.getElementById("rb-guest-incidents").value.trim(),
        eighty_sixed_items: document.getElementById("rb-eighty-sixed").value.trim(),
        low_stock_needs: document.getElementById("rb-low-stock").value.trim(),
        updated_at: new Date().toISOString()
      };

      const existing = redBookLogsList.find(function(r) { return String(r.business_date) === bDate && String(r.shift_label) === shiftLbl; });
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
  <input id="rb-business-date" type="date" onchange="loadRedBookLogs()" class="no-touch-kb bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold" />
          <select id="rb-shift-label" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-rose-300 font-bold">
            <option value="PM_PRIME">PM Prime / Night Shift</option>
            <option value="AM_DAY">AM / Day Shift</option>
            <option value="LATE_NIGHT">Late Night / VIP Close</option>
          </select>
  async function loadRedBookLogs() {
      redBookLogsList = await fetchScopedOrFallback("mod_red_book_logs", "created_at", false, 30);
      const bDate = (document.getElementById("rb-business-date") || {}).value || toLocalIsoDateStr(new Date());
      const todays = redBookLogsList.find(function(r) { return String(r.business_date || "") === bDate; });
      if (todays) {
        document.getElementById("rb-weather-traffic").value = todays.weather_traffic || "";
        document.getElementById("rb-rm-issues").value = todays.rm_issues || "";
        document.getElementById("rb-attendance").value = todays.staff_attendance || "";
        document.getElementById("rb-writeups").value = todays.staff_writeups || "";
        document.getElementById("rb-guest-incidents").value = todays.guest_incidents || "";
        document.getElementById("rb-eighty-sixed").value = todays.eighty_sixed_items || "";
        document.getElementById("rb-low-stock").value = todays.low_stock_needs || "";
      }

      const histBox = document.getElementById("rb-history-list");
      if (histBox) {
        histBox.innerHTML = redBookLogsList.length
          ? redBookLogsList.map(function(r) {
              const dt = r.created_at ? new Date(r.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : (r.business_date || "");
              return '<div class="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1">' +
                '<div class="flex justify-between font-black"><span class="text-rose-400">📕 ' + escHtml(r.business_date || dt) + " • " + escHtml(r.shift_label || "SHIFT") + '</span><span class="text-slate-400">MOD: ' + escHtml(r.mod_name || "Manager") + '</span></div>' +
                '<div class="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-slate-300">' +
                  (r.weather_traffic ? '<div><strong class="text-sky-300">Weather/Traffic:</strong> ' + escHtml(r.weather_traffic) + '</div>' : '') +
                  (r.rm_issues ? '<div><strong class="text-amber-300">R&M:</strong> ' + escHtml(r.rm_issues) + '</div>' : '') +
                  (r.staff_attendance ? '<div><strong class="text-purple-300">Attendance:</strong> ' + escHtml(r.staff_attendance) + '</div>' : '') +
                  (r.staff_writeups ? '<div><strong class="text-rose-300">Coaching:</strong> ' + escHtml(r.staff_writeups) + '</div>' : '') +
                  (r.guest_incidents ? '<div><strong class="rehg-gold">Guest/VIP:</strong> ' + escHtml(r.guest_incidents) + '</div>' : '') +
                  (r.eighty_sixed_items ? '<div><strong class="text-rose-400">86\'d:</strong> ' + escHtml(r.eighty_sixed_items) + '</div>' : '') +
                  (r.low_stock_needs ? '<div class="md:col-span-2"><strong class="text-emerald-300">Low Stock:</strong> ' + escHtml(r.low_stock_needs) + '</div>' : '') +
                '</div>' +
              '</div>';
            }).join("")
          : '<div class="text-slate-500 py-2">0 MOD Red Book entries logged yet.</div>';
      }
    }
 <button type="button" onclick="syncCurrent86IntoRedBook()" class="px-2.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-300 text-[10px] font-black uppercase">⚡ 1-Click Sync Active 86'd Items</button>
          </div>
    // =========================================================================
    // STRUCTURED 7-CATEGORY MOD "RED BOOK" SHIFT LOG (`public.mod_red_book_logs`)
    // =========================================================================
    function syncCurrent86IntoRedBook() {
      const outItems = menuItems.filter(function(m) { return m.is_86d; }).map(function(m) { return m.name; });
      const el = document.getElementById("rb-eighty-sixed");
      if (!el) return;
      if (!outItems.length) {
        el.value = "0 items currently 86'd as of " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      } else {
        el.value = outItems.join(", ") + " (Synced " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ")";
      }
      showCarbonToast("🚫 Synced current 86'd items into MOD Red Book!", "ok");
    }

    async function fireManualHourlyPulse() {
      const { data, error } = await db.rpc("cmd_hourly_pulse_dispatch", { p_venue_id: VENUE_ID, p_force: true });
      if (error) return showCarbonToast("Hourly pulse RPC error: " + error.message, "error");
      if (data) await dispatchWebhookIfConfigured(data);
      await loadExecutionEngines();
      showCarbonToast("📡 Hourly Sales Pulse generated & logged!", "ok");
    }
     if (confirmEl) confirmEl.value = "";
      syncSlice1ScopeUi();
      await initCarbonOS();
      if (typeof loadExecutionEngines === "function") await loadExecutionEngines();
      showCarbonToast("✅ Wipe & Reset complete for " + VENUE_CODE + (switchToLive ? " — Live Mode active!" : ""), "ok");
    }
 const { error: entErr } = await db.from("venue_entitlements").upsert(entPayload, { onConflict: "venue_id" });
      if (entErr) await safeUpdateWithColumnFallback("venue_entitlements", "venue_id", VENUE_ID, entPayload);
      venueEntitlements = Object.assign({}, venueEntitlements, entPayload);

      upgradeCommModalsToInternalHub();
      if (currentActiveView === "engines") await loadExecutionEngines();
      showCarbonToast("✅ Venue Profile, Logo, Purge Time, Floor Plan & Entitlements saved!", "ok");
    } <!-- VIEW 5: CARBON EXECUTION ENGINES, SHIFT SMS PHONES, GAS RELAY, DUAL PAYMENT GATEWAY & ONE-WAY OWNER FEED -->
  <section id="view-engines" class="hidden flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
      <div>
        <span class="text-xs font-bold uppercase text-amber-400">Pillar 4 Executive Telemetry & Extension Dock</span>
        <h2 class="text-2xl font-black text-white">🏛️ Carbon Execution Engines, Shift SMS & Payment Gateway</h2>
        <p class="text-xs text-slate-400 mt-1">14% Bar / 22% Food Guardrails, Multi-MOD SMS & GAS Relay, Dual Payment Gateway & One-Way Owner Alert Feed</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select id="cogs-rollup-period" onchange="loadExecutionEngines()" class="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white">
          <option value="DAILY">Rollup Window: Daily (24h)</option>
          <option value="WEEKLY">Rollup Window: Weekly (7d)</option>
          <option value="MONTHLY">Rollup Window: Monthly (30d)</option>
        </select>
        <button onclick="loadExecutionEngines()" class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700">↻ Refresh</button>
        <button onclick="runNightlyEodCloseout()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase transition">🔒 Run Nightly EOD Z-Report</button>
        <input id="zreport-auto-emails" type="text" placeholder="Z-Report Emails (comma-separated)" onchange="saveCloseoutEmailRecipients(this.value)" class="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold w-64" />
      </div>
    </div>
    async function runNightlyEodCloseout() {
      openReportsTabGate();
      if (currentActiveView === "reports") {
        switchReportSubTab("ztape");
      }
    }
    if (typeof runNightlyEodCloseout === "function") {
      const _step11OrigEod = runNightlyEodCloseout;
      runNightlyEodCloseout = async function() {
        const res = await _step11OrigEod();
        await autoSendZReportOnCloseout();
        return res;
      };
    }
   <button onclick="exportPayrollCsv()" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase text-xs">⬇️ Export Payroll CSV</button>
        </div>
function exportPayrollCsv() {
      if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
      const rows = [["Employee", "Role", "Station", "Status", "Reg_Hours", "OT_Hours", "Hourly_Rate", "Hourly_Wage_USD", "Auto_Claimed_CC_Tips_USD", "Declared_Cash_Tips_USD", "Total_Gross_Pay_USD"]];
      latestReportSnapshot.payroll.forEach(function(p) {
        rows.push([
          p.name, p.role, p.station, p.active ? "LIVE_SHIFT" : "CLOSED",
          p.regHrs.toFixed(2), p.otHrs.toFixed(2), p.rate.toFixed(2),
          p.wage.toFixed(2), p.ccTips.toFixed(2), p.cashTips.toFixed(2), p.totalPay.toFixed(2)
        ]);
      });
      triggerCsvDownload("carbon_payroll_" + latestReportSnapshot.business_date + ".csv", rows);
    }

    function exportHourlySalesLaborCsv() {
      if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
      const rows = [["Service_Hour", "Closed_Checks", "Gross_Sales_USD", "Net_Sales_USD", "Active_Staff_Count", "Hourly_Labor_USD", "Labor_Pct_Of_Net"]];
      latestReportSnapshot.hourly.forEach(function(h) {
        rows.push([h.label, h.checks, h.grossSales.toFixed(2), h.netSales.toFixed(2), h.staffCount, h.laborCost.toFixed(2), h.laborPct.toFixed(1) + "%"]);
      });
      triggerCsvDownload("carbon_hourly_sales_labor_" + latestReportSnapshot.business_date + ".csv", rows);
    }

    function exportActiveReportCsv() {
      if (!latestReportSnapshot) return showCarbonToast("Refresh telemetry first.", "warn");
      const s = latestReportSnapshot;
      if (activeReportSubTab === "payroll") return exportPayrollCsv();
      if (activeReportSubTab === "hourly") return exportHourlySalesLaborCsv();
      if (activeReportSubTab === "pmix") {
        const rows = [["Item_Name", "Department", "Category", "Units_Sold", "Dine_In_Units", "To_Go_Units", "Modifier_Upcharges_USD", "Gross_Sales_USD", "Theo_COGS_USD", "Margin_Pct"]];
        s.items.forEach(function(it) {
          const mPct = it.sales > 0 ? (((it.sales - it.cogs) / it.sales) * 100).toFixed(1) : "0.0";
          rows.push([it.name, it.dept, it.category, it.units, it.dineInUnits, it.toGoUnits, it.upcharges.toFixed(2), it.sales.toFixed(2), it.cogs.toFixed(2), mPct]);
        });
        return triggerCsvDownload("carbon_pmix_" + s.business_date + ".csv", rows);
      }
      if (activeReportSubTab === "audit") {
        const rows = [["Timestamp", "Action", "Requested_By", "Approved_By", "Reason_Summary", "Amount_Affected_USD"]];
        s.audits.forEach(function(a) {
          rows.push([a.created_at || "", a.action_type || a.audit_type || "", a.requested_by || a.staff_name || "", a.approved_by || a.approver_name || "", a.summary || a.reason || "", Number(a.amount_affected || 0).toFixed(2)]);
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
  <button onclick="exportHourlySalesLaborCsv()" class="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black uppercase text-xs">⬇️ Export Hourly CSV</button>
        </div>
    <div class="flex flex-wrap items-center gap-2">
          <button onclick="refreshCarbonReports()" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white transition">↻ Refresh Telemetry</button>
          <button onclick="exportActiveReportCsv()" class="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 text-xs font-black transition">⬇️ Export CSV</button>
          <button onclick="printThermalZTape()" class="px-4 py-2 rounded-xl bg-rehg-gold hover:opacity-90 text-slate-950 text-xs font-black uppercase shadow-lg transition">🖨️ Print Thermal Z-Tape</button>
        </div>
      </div>
    </div>
        <button type="button" onclick="exportChargebackVaultCsv()" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">⬇️ Export CSV</button>
      </div>
      <div id="closed-checks-modal-list" class="space-y-2 max-h-96 overflow-y-auto text-xs"></div>
    </div>
  </div>
 function exportChargebackVaultCsv() {
      const rows = [["Check_Number", "Timestamp", "Tab_Name", "Staff", "Status", "Payment_Method", "Processor_Ref", "Subtotal", "Tax", "Tip", "Total_Amount"]];
      chargebackVaultRows.forEach(function(c) {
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

    const _c2OrigSealZTape = sealNightlyZTapeAndDispatch;
    sealNightlyZTapeAndDispatch = async function() {
      const res = await _c2OrigSealZTape();
      recentClosedChecksList = [];
      currentTicketCheckNumber = null;
      updateTicketCheckNumberBadge();
      if (activeClosedChecksTab === "SHIFT") filterAndRenderClosedChecks();
      return res;
    };
  <!-- MODAL 9: CLOSED CHECKS DRAWER (REPRINT RECEIPT & MANAGER PIN REOPEN) -->
  <div id="closed-checks-modal" class="hidden fixed inset-0 z-[75] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
    <div class="titanium-panel rounded-2xl max-w-2xl w-full p-6 space-y-4 border border-sky-500/50">
      <div class="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <span class="text-[10px] font-black uppercase tracking-wider text-sky-400">Shift Check Settlement Ledger</span>
          <h3 class="text-lg font-black text-white">🧾 Closed Checks — Reprint Receipt or Manager Reopen</h3>
        </div>
        <button onclick="document.getElementById('closed-checks-modal').classList.add('hidden')" class="text-slate-400 hover:text-white font-bold">✕</button>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button type="button" id="cc-tab-shift" onclick="switchClosedChecksVaultTab('SHIFT')" class="px-3 py-1.5 rounded-lg font-black bg-sky-500 text-slate-950">Active Shift Closed Checks</button>
        <button type="button" id="cc-tab-vault" onclick="switchClosedChecksVaultTab('VAULT')" class="px-3 py-1.5 rounded-lg font-bold bg-slate-900 text-amber-300 border border-amber-500/40">🔒 Chargeback & Check Vault</button>
      </div>

      <div id="cc-shift-filter-bar" class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <input id="closed-check-search-input" type="text" oninput="filterAndRenderClosedChecks()" placeholder="Search Check # (e.g. #1001 or 1001), Tab, Staff, Tender..." class="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold" />
        <span id="closed-check-search-count" class="text-[11px] font-mono text-emerald-400">0 checks</span>
      </div>

      <div id="cc-vault-filter-bar" class="hidden flex-wrap items-center justify-between gap-2 bg-slate-950 border border-amber-500/30 rounded-xl p-3 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <input id="cc-vault-date-input" type="date" onchange="loadHistoricalChargebackVault()" class="no-touch-kb bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold" />
          <input id="cc-vault-query-input" type="text" oninput="renderHistoricalChargebackVault()" placeholder="Check #, Card Ref, Tab, Staff..." class="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold" />
        </div>
        <button type="button" onclick="exportChargebackVaultCsv()" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase">⬇️ Export CSV</button>
      </div>
      <div id="closed-checks-modal-list" class="space-y-2 max-h-96 overflow-y-auto text-xs"></div>
    </div>
  </div>
// =========================================================================
    // CSV EXPORTERS, 80MM THERMAL Z-TAPE + RED BOOK & MULTI-EMAIL NIGHTLY SEAL
    // =========================================================================
    function triggerCsvDownload(filename, rowsMatrix) {
      const csvBody = rowsMatrix.map(function(row) {
        return row.map(function(cell) {
          const s = String(cell == null ? "" : cell).replace(/"/g, '""');
          return '"' + s + '"';
        }).join(",");
      }).join("\n");
      const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
    }

    

    async function printThermalZTape() {
      if (!latestReportSnapshot) await refreshCarbonReports();
      const s = latestReportSnapshot;
      if (!s) return;
      const root = document.getElementById("thermal-ztape-print-root");
      const vName = (venueRecord && venueRecord.name) ? venueRecord.name : ("REHG CARBON • " + VENUE_CODE);
      const closer = (reportsUnlockedApprover && reportsUnlockedApprover.full_name) || (currentUser && currentUser.full_name) || "Executive MOD";

      const catLines = s.categories.map(function(c) {
        return '<div class="zt-row"><span>' + escHtml(c.category) + " (" + c.units + ')</span><span>' + fmt(c.sales) + '</span></div>';
      }).join("");

      const rbDigest = (s.red_book_entries || []).map(function(rb) {
        return '<div><strong>[' + escHtml(rb.shift_label || "MOD") + "]</strong> " +
          escHtml([rb.weather_traffic, rb.rm_issues, rb.staff_attendance, rb.eighty_sixed_items].filter(Boolean).join(" | ")) + '</div>';
      }).join("");

      root.innerHTML =
        '<div class="zt-center zt-bold">REHG CARBON™ POS</div>' +
        '<div class="zt-center zt-bold">' + escHtml(vName) + '</div>' +
        '<div class="zt-center">OFFICIAL NIGHTLY Z-TAPE</div>' +
        '<div class="zt-center">Biz Date: ' + escHtml(s.business_date) + '</div>' +
        '<div class="zt-center">Printed: ' + escHtml(new Date().toLocaleString()) + '</div>' +
        '<div class="zt-center">Printed By: ' + escHtml(closer) + '</div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row"><span>Gross Sales:</span><span>' + fmt(s.gross_sales) + '</span></div>' +
        '<div class="zt-row"><span>- Comps/Disc:</span><span>' + fmt(s.comps_total) + '</span></div>' +
        '<div class="zt-row"><span>- Voids (Memo):</span><span>' + fmt(s.voids_total) + '</span></div>' +
        '<div class="zt-row zt-bold"><span>NET SALES:</span><span>' + fmt(s.net_sales) + '</span></div>' +
        '<div class="zt-row"><span>+ Sales Tax:</span><span>' + fmt(s.tax_collected) + '</span></div>' +
        '<div class="zt-row"><span>+ Auto-Grat:</span><span>' + fmt(s.auto_grat_total) + '</span></div>' +
        '<div class="zt-row"><span>+ CC/App Tips:</span><span>' + fmt(s.cc_tips_total) + '</span></div>' +
        '<div class="zt-row zt-bold"><span>TOTAL SETTLED:</span><span>' + fmt(s.total_settled_receipts) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-bold">8-TENDER RECONCILIATION</div>' +
        '<div class="zt-row"><span>Card Direct:</span><span>' + fmt(s.card_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>Cash Direct:</span><span>' + fmt(s.cash_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>Split Tender:</span><span>' + fmt(s.split_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>House Accts:</span><span>' + fmt(s.house_account_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>Gift Cards:</span><span>' + fmt(s.gift_card_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>Delivery Apps:</span><span>' + fmt(s.delivery_apps_tender_total) + '</span></div>' +
        '<div class="zt-row"><span>Starting Bank:</span><span>' + fmt(s.starting_drawer_cash) + '</span></div>' +
        '<div class="zt-row zt-bold"><span>EXPECTED CASH:</span><span>' + fmt(s.expected_cash_due) + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-bold">GUARDRAILS & PRIME COST</div>' +
        '<div class="zt-row"><span>Theo Bar COGS:</span><span>' + fmt(s.theo_bar_cogs) + " (" + s.bar_cogs_pct.toFixed(1) + '%)</span></div>' +
        '<div class="zt-row"><span>Theo Food COGS:</span><span>' + fmt(s.theo_food_cogs) + " (" + s.food_cogs_pct.toFixed(1) + '%)</span></div>' +
        '<div class="zt-row"><span>Shift Labor:</span><span>' + fmt(s.labor_cost_total) + " (" + s.labor_pct.toFixed(1) + '%)</span></div>' +
        '<div class="zt-row zt-bold"><span>PRIME COST %:</span><span>' + s.prime_cost_pct.toFixed(1) + '%</span></div>' +
        (catLines ? '<div class="zt-divider"></div><div class="zt-bold">CATEGORY PMIX</div>' + catLines : '') +
        (rbDigest ? '<div class="zt-divider"></div><div class="zt-bold">MOD RED BOOK DIGEST</div>' + rbDigest : '') +
        '<div class="zt-divider"></div>' +
        '<div class="zt-row"><span>Closed / Open / No-Sale:</span><span>' + s.closed_checks_count + " / " + s.open_tabs_count + " / " + s.no_sale_count + '</span></div>' +
        '<div class="zt-divider"></div>' +
        '<div class="zt-center">MOD Sig: ____________________</div>' +
        '<div class="zt-center">Powered by REHG Carbon™</div>';

      window.print();
    }



      const recipientsList = zReportEmailRecipients.slice();
      const recDisp = recipientsList.length ? ("\n📧 Dispatching To (" + recipientsList.length + "): " + recipientsList.join(", ")) : "\n📧 Dispatching To: Configured Edge/Relay Recipients";
      const openMsg = s.open_tabs_count > 0
        ? "\n⚠️ WARNING: " + s.open_tabs_count + " open tab(s) (" + fmt(s.open_tabs_liability) + ") remain unclosed and will carry forward."
        : "";
      const ok = confirm(
        "🔒 SEAL NIGHTLY Z-TAPE + MOD RED BOOK & DISPATCH EMAILS\n\n" +
        "Business Date: " + s.business_date + "\n" +
        "Net Sales: " + fmt(s.net_sales) + " | Expected Cash Due: " + fmt(s.expected_cash_due) + "\n" +
        "Prime Cost: " + s.prime_cost_pct.toFixed(1) + "%" + recDisp + openMsg + "\n\n" +
        "Lock this Z-Tape into public.eod_reports and dispatch simultaneously?"
      );
      if (!ok) return;

      const btn = document.getElementById("btn-seal-nightly-ztape");
      if (btn) btn.disabled = true;

      try {
        const notesVal = (document.getElementById("zt-close-notes") || {}).value || "";
        const totalCogs = Number((s.theo_bar_cogs + s.theo_food_cogs).toFixed(2));
        const blendedCogsPct = s.gross_sales > 0 ? Number(((totalCogs / s.gross_sales) * 100).toFixed(2)) : 0;
        const netContrib = Number((s.net_sales - totalCogs - s.labor_cost_total).toFixed(2));

        const eodRow = {
          venue_id: VENUE_ID,
          business_date: s.business_date,
          closed_by_staff: sealer.full_name,
          closed_by: sealer.full_name,
          closed_by_tier: getNormalizedRole(sealer),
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
          notes: notesVal.trim() || "Sealed via Carbon Z-Tape Command",
          payload_json: s,
          closed_at: new Date().toISOString()
        };

        const insertedRes = await safeInsertWithColumnFallback("eod_reports", eodRow);
        if (insertedRes && insertedRes.error) throw insertedRes.error;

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
          summary: "🔒 Z-TAPE SEALED (" + s.business_date + "): Net " + fmt(s.net_sales) + " | Cash Due " + fmt(s.expected_cash_due) + " | Prime " + s.prime_cost_pct.toFixed(1) + "% | By " + sealer.full_name
        };

        try {
          await db.functions.invoke("pos-alert-dispatch", { body: pulsePayload });
        } catch (fnErr) {
          console.warn("Edge function pos-alert-dispatch note:", fnErr);
        }
        await dispatchWebhookIfConfigured(pulsePayload);
  if (typeof sendCarbonReportEmail === "function") {
    const _zRecipients = Array.isArray(recipientsList) ? recipientsList : [];
    const _zText = [
      "REHG CARBON NIGHTLY Z-TAPE (" + String(s.business_date || "") + ")",
      "Closed By: " + String((sealer && sealer.full_name) || "Staff"),
      "Gross Sales: " + fmt(s.gross_sales),
      "Net Sales: " + fmt(s.net_sales),
      "Tax Collected: " + fmt(s.tax_collected),
      "Auto-Grat: " + fmt(s.auto_grat_total),
      "CC Tips: " + fmt(s.cc_tips_total),
      "Cash Due: " + fmt(s.expected_cash_due),
      "Prime Cost %: " + Number(s.prime_cost_pct || 0).toFixed(1) + "%",
      "Open Tabs: " + Number(s.open_tabs_count || 0),
      "No Sales: " + Number(s.no_sale_count || 0),
      notesVal.trim() ? ("Notes: " + notesVal.trim()) : ""
    ].filter(Boolean).join("\n");
    await sendCarbonReportEmail({
      recipients: _zRecipients,
      subject: "REHG Carbon Nightly Z-Tape - " + String(s.business_date || ""),
      textBody: _zText,
      summary: Object.assign({}, pulsePayload, eodRow)
    });
  }

        shiftNoSaleCount = 0;
        localStorage.setItem("carbon_shift_nosale_" + VENUE_CODE, "0");
        updateNoSaleBadge();

        if (document.getElementById("zt-close-notes")) document.getElementById("zt-close-notes").value = "";
        await refreshCarbonReports();
        showCarbonToast("🔒 Nightly Z-Tape + Red Book sealed & dispatched to " + (recipientsList.length || 1) + " recipient(s)!", "ok");
      } catch (err) {
        showCarbonToast("Z-Tape seal error: " + (err.message || err), "error");
      } finally {
        if (btn) btn.disabled = false;
      }
    }
const _c4OrigSealZTape = sealNightlyZTapeAndDispatch;
    sealNightlyZTapeAndDispatch = async function() {
      const recipients = Array.isArray(zReportEmailRecipients) ? zReportEmailRecipients.slice() : [];
      const toSealIds = (recentClosedChecksList || []).map(function(o) { return o.id; }).filter(Boolean);
      const res = await _c4OrigSealZTape();

      const latestEod = await fetchScopedOrFallback("eod_reports", "closed_at", false, 1);
      const justSealed = latestEod && latestEod[0] && latestEod[0].closed_at && (Date.now() - new Date(latestEod[0].closed_at).getTime() < 25000);
      if (justSealed) {
        for (const oid of toSealIds) {
          await safeUpdateWithColumnFallback("orders", "id", oid, { ztape_sealed: true });
        }
        await loadOpenTabs();
        let edgeDelivered = false;
        try {
          const fnRes = await db.functions.invoke("pos-alert-dispatch", {
            body: {
              event: "NIGHTLY_ZTAPE_SEALED",
              venue_id: VENUE_ID,
              venue_code: VENUE_CODE,
              recipient_emails: recipients,
              snapshot: latestReportSnapshot
            }
          });
          if (fnRes && !fnRes.error) edgeDelivered = true;
        } catch (_) {}

        const hasRelay = Boolean(venueAlertSettings && (venueAlertSettings.gas_relay_url || venueAlertSettings.sms_webhook_url || venueAlertSettings.webhook_url));
        if (!hasRelay && !edgeDelivered && recipients.length && latestReportSnapshot) {
          openFormattedZTapeMailtoFallback(latestReportSnapshot, recipients);
        }
      }
      return res;
    };
   <!-- MULTI-RECIPIENT EMAIL CHIP MANAGER -->
              <div class="space-y-1.5">
                <label class="block text-[10px] font-bold uppercase text-sky-400">📧 Z-Report Recipients (Owner / GM / Accounting)</label>
                <div class="flex gap-1.5">
                  <input id="zt-email-add-input" type="email" placeholder="Add email(s), comma-sep..." class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]" />
                  <button type="button" onclick="addZReportEmailRecipient()" class="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/50 text-sky-300 font-black">+ Add</button>
                </div>
                <div id="zt-email-chips" class="flex flex-wrap gap-1 pt-0.5"></div>
              </div>
              <input id="zt-close-notes" type="text" placeholder="Optional MOD closing notes..." class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white" />
            </div>

            <button id="btn-seal-nightly-ztape" onclick="sealNightlyZTapeAndDispatch()" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wide shadow-lg shadow-emerald-500/20 transition">
              🔒 Seal Nightly Z-Tape + Red Book & Dispatch Emails
            </button>
          </div>
        </div>
function getCarbonReportEmailConfig() {
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const recRaw = localStorage.getItem("carbon_report_recipients_" + venueKey) || localStorage.getItem("carbon_report_recipients") || "";
  const senderRaw = localStorage.getItem("carbon_report_sender_" + venueKey) || localStorage.getItem("carbon_report_sender") || "";
  const webhookRaw = localStorage.getItem("carbon_report_webhook_url_" + venueKey) || localStorage.getItem("carbon_report_webhook_url") || "";
  const recipients = Array.isArray(window.CARBON_REPORT_RECIPIENTS) && window.CARBON_REPORT_RECIPIENTS.length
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
  const cfg = typeof getCarbonReportEmailConfig === "function"
    ? getCarbonReportEmailConfig()
    : { recipients: [], sender: "", webhookUrl: "" };
  const recipients = Array.isArray(data.recipients) && data.recipients.length
    ? data.recipients
    : (Array.isArray(cfg.recipients) ? cfg.recipients : []);
  const sender = String(data.sender || cfg.sender || "").trim();
  const rawWebhook = String(data.webhookUrl || cfg.webhookUrl || "").trim();
  const isValidHttpUrl = (u) => {
    if (!/^https?:\/\//i.test(u)) return false;
    try {
      const parsed = new URL(u);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch (e) {
      return false;
    }
  };
  const webhookUrl = isValidHttpUrl(rawWebhook) ? rawWebhook : "";
  const subject = String(data.subject || "REHG Carbon Shift / Z-Report").trim();
  const textBody = String(data.textBody || "").trim();
  const htmlBody = String(data.htmlBody || "").trim();

  if (!recipients.length) {
    return { ok: false, reason: "no_recipients" };
  }

  const bodyPayload = {
    venue_id: typeof VENUE_ID !== "undefined" ? VENUE_ID : null,
    venue_code: typeof VENUE_CODE !== "undefined" ? VENUE_CODE : null,
    sender,
    recipients,
    subject,
    text: textBody,
    html: htmlBody,
    summary: data.summary || {}
  };

  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload)
      });
      if (typeof showCarbonToast === "function") {
        showCarbonToast(
          res.ok
            ? "Shift report dispatched to " + recipients.length + " recipient(s)."
            : "Report webhook returned HTTP " + res.status + ".",
          res.ok ? "success" : "warn"
        );
      }
      return { ok: res.ok, status: res.status, recipients };
    } catch (err) {
      if (typeof showCarbonToast === "function") {
        showCarbonToast("Report webhook failed; opening mail client fallback.", "warn");
      }
    }
  } else if (typeof showCarbonToast === "function") {
    showCarbonToast("No report email webhook configured; opening mail client for " + recipients.length + " recipient(s).", "warn");
  }

  const mailtoUrl = "mailto:" + encodeURIComponent(recipients.join(","))
    + "?subject=" + encodeURIComponent(subject)
    + "&body=" + encodeURIComponent(textBody || subject);
  if (typeof window.open === "function") {
    window.open(mailtoUrl, "_blank", "noopener,noreferrer");
  }
  return { ok: false, fallback: "mailto", reason: webhookUrl ? "webhook_failed" : "no_webhook", recipients };
}

window.getCarbonReportEmailConfig = getCarbonReportEmailConfig;
window.setCarbonReportEmailConfig = setCarbonReportEmailConfig;
window.sendCarbonReportEmail = sendCarbonReportEmail;

function sanitizeCarbonOrderPatch(patchObj) {
  const allowedKeys = new Set([
    "status", "payment_method", "subtotal", "gross_subtotal", "total_retail",
    "discount_amount", "tax", "tax_amount", "cc_tip", "tip_amount",
    "auto_grat", "service_fee", "total_amount", "guest_count_stated",
    "guest_count", "split_payments", "items", "closed_at", "updated_at", "notes"
  ]);
  const clean = {};
  if (!patchObj || typeof patchObj !== "object") return clean;
  Object.keys(patchObj).forEach((k) => {
    if (!allowedKeys.has(k)) return;
    const v = patchObj[k];
    if (v !== undefined) clean[k] = v;
  });
  return clean;
}
window.sanitizeCarbonOrderPatch = sanitizeCarbonOrderPatch;


function getCarbonReportMatrixConfig() {
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const raw = localStorage.getItem("carbon_report_matrix_" + venueKey) || localStorage.getItem("carbon_report_matrix") || "";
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
      matrixRows: Array.isArray(parsed.matrixRows) && parsed.matrixRows.length ? parsed.matrixRows : defaults.matrixRows
    };
  } catch (e) {
    return defaults;
  }
}

function saveCarbonReportMatrixConfig(nextCfg) {
  if (!canEditCarbonReportMatrix()) {
    if (typeof showCarbonToast === "function") {
      showCarbonToast("Only Installer or Owner can modify Z-report items, categories, or matrix.", "warn");
    }
    return getCarbonReportMatrixConfig();
  }
  const venueKey = typeof VENUE_CODE !== "undefined" && VENUE_CODE ? String(VENUE_CODE) : "DEFAULT";
  const cur = getCarbonReportMatrixConfig();
  const merged = {
    customItems: Array.isArray(nextCfg && nextCfg.customItems) ? nextCfg.customItems : cur.customItems,
    customCategories: Array.isArray(nextCfg && nextCfg.customCategories) ? nextCfg.customCategories : cur.customCategories,
    matrixRows: Array.isArray(nextCfg && nextCfg.matrixRows) && nextCfg.matrixRows.length ? nextCfg.matrixRows : cur.matrixRows
  };
  localStorage.setItem("carbon_report_matrix_" + venueKey, JSON.stringify(merged));
  if (typeof showCarbonToast === "function") {
    showCarbonToast("Z-report matrix & items saved.", "success");
  }
  return merged;
}

function addCarbonZReportItem(item) {
  const cfg = getCarbonReportMatrixConfig();
  const entry = {
    id: "item_" + Date.now(),
    label: String((item && item.label) || "Custom Item").trim(),
    section: String((item && item.section) || "CUSTOM").trim().toUpperCase(),
    amount: Number((item && item.amount) || 0),
    enabled: item && item.enabled !== undefined ? Boolean(item.enabled) : true
  };
  cfg.customItems.push(entry);
  return saveCarbonReportMatrixConfig(cfg);
}

function addCarbonZReportCategory(cat) {
  const cfg = getCarbonReportMatrixConfig();
  const token = String((cat && (cat.matchToken || cat.category || cat.name)) || "").trim().toUpperCase();
  const label = String((cat && (cat.label || cat.name || cat.matchToken)) || "Custom Category").trim();
  const entry = {
    id: "cat_" + Date.now(),
    label,
    matchToken: token,
    section: String((cat && cat.section) || "CATEGORIES").trim().toUpperCase(),
    enabled: cat && cat.enabled !== undefined ? Boolean(cat.enabled) : true
  };
  cfg.customCategories.push(entry);
  return saveCarbonReportMatrixConfig(cfg);
}

function upsertCarbonReportMatrixRow(row) {
  const cfg = getCarbonReportMatrixConfig();
  const key = String((row && row.key) || ("custom_" + Date.now())).trim();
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

window.canEditCarbonReportMatrix = canEditCarbonReportMatrix;
window.getCarbonReportMatrixConfig = getCarbonReportMatrixConfig;
window.saveCarbonReportMatrixConfig = saveCarbonReportMatrixConfig;
window.addCarbonZReportItem = addCarbonZReportItem;
window.addCarbonZReportCategory = addCarbonZReportCategory;
window.upsertCarbonReportMatrixRow = upsertCarbonReportMatrixRow;


window.openCashExpenseModal = openCashExpenseModal;
window.closeCashExpenseModal = closeCashExpenseModal;
window.confirmCashExpenseEntry = confirmCashExpenseEntry;




  const missingFns = fnChecks.filter(function(name) {
    return typeof window[name] !== "function";
  });
  const report = {
    venueCode: typeof VENUE_CODE !== "undefined" ? VENUE_CODE : null,
    stationId: typeof terminalStationId !== "undefined" ? terminalStationId : null,
    activeCategory: typeof activeMenuCategory !== "undefined" ? activeMenuCategory : null,
    activeSubgroup: typeof activeMenuSubgroup !== "undefined" ? activeMenuSubgroup : null,
    menuItemCount: Array.isArray(menuItems) ? menuItems.length : 0,
    subgroupCount: Array.isArray(menuSubgroupsList) ? menuSubgroupsList.length : 0,
    missingFunctions: missingFns,
    ok: missingFns.length === 0
  };
  console.table([report]);
  if (typeof showCarbonToast === "function") {
    showCarbonToast(
      report.ok
        ? "✅ Patch verification passed (" + report.menuItemCount + " menu items)."
        : "⚠️ Missing functions: " + missingFns.join(", "),
      report.ok ? "ok" : "warn"
    );
  }
  return report;
}
 if (typeof sendCarbonReportEmail === "function") {
    const _staffLabel = currentUser && currentUser.full_name ? currentUser.full_name : "Staff";
    const _bizDate = new Date().toISOString().slice(0, 10);
    const _summaryObj = {
      business_date: _bizDate,
      staff_name: _staffLabel,
      gross_sales: Number(grossSales || 0),
      net_sales: Number(netSales || 0),
      tax_collected: Number(taxCollected || 0),
      gratuity_total: Number(gratuityTotal || 0),
      service_fee_total: Number(serviceFeeTotal || 0),
      paid_ins: Number(paidIns || 0),
      paid_outs: Number(paidOuts || 0),
      cash_collected: Number(cashCollected || 0),
      credit_cards_collected: Number(creditCardsCollected || 0),
      cc_tips_entered: Number(ccTipsEntered || 0),
      cash_due_to_house: Number(cashDueToHouse || 0),
      total_revenue: Number(totalRevenue || 0),
      closed_checks: Array.isArray(closedMine) ? closedMine.length : 0,
      guest_count: Number(guestCount || 0)
    };
   function syncZReportRecipientsFromSettings() {
      const raw = (venueAlertSettings && (venueAlertSettings.z_report_emails || venueAlertSettings.recipient_emails)) || "";
      zReportEmailRecipients = String(raw).split(",").map(function(e) { return e.trim(); }).filter(Boolean);
      renderZReportEmailChips();
    }

    function renderZReportEmailChips() {
      const box = document.getElementById("zt-email-chips");
      if (!box) return;
      if (!zReportEmailRecipients.length) {
        box.innerHTML = '<span class="text-[10px] text-slate-500">No recipients added yet — add Owner/GM/Accounting emails above.</span>';
        return;
      }
      box.innerHTML = zReportEmailRecipients.map(function(em, idx) {
        return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-200 text-[10px] font-bold">' +
          escHtml(em) +
          ' <button type="button" onclick="removeZReportEmailRecipient(' + idx + ')" class="text-rose-400 hover:text-white font-black">✕</button>' +
        '</span>';
      }).join("");
    }

    async function addZReportEmailRecipient() {
      const inp = document.getElementById("zt-email-add-input");
      if (!inp || !inp.value.trim()) return;
      inp.value.split(",").map(function(x) { return x.trim(); }).filter(Boolean).forEach(function(em) {
        if (!zReportEmailRecipients.includes(em)) zReportEmailRecipients.push(em);
      });
      inp.value = "";
      renderZReportEmailChips();
      const joined = zReportEmailRecipients.join(", ");
      if (document.getElementById("alert-emails")) document.getElementById("alert-emails").value = joined;
      await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, {
        recipient_emails: joined,
        z_report_emails: joined
      });
    }

    async function removeZReportEmailRecipient(idx) {
      zReportEmailRecipients.splice(idx, 1);
      renderZReportEmailChips();
      const joined = zReportEmailRecipients.join(", ");
      if (document.getElementById("alert-emails")) document.getElementById("alert-emails").value = joined;
      await safeUpdateWithColumnFallback("venue_alert_settings", "venue_id", VENUE_ID, {
        recipient_emails: joined,
        z_report_emails: joined
      });
    }

    function populateAlertSettingsForm() {
      if (!venueAlertSettings) return;
      document.getElementById("alert-pulse-enabled").checked = Boolean(venueAlertSettings.hourly_pulse_enabled);
      document.getElementById("alert-win-start").value = String(venueAlertSettings.active_window_start || "16:00").slice(0, 5);
      document.getElementById("alert-win-end").value = String(venueAlertSettings.active_window_end || "03:00").slice(0, 5);
      document.getElementById("alert-single-limit").value = Number(venueAlertSettings.single_override_limit || 50);
      document.getElementById("alert-shift-ceiling").value = Number(venueAlertSettings.shift_override_ceiling || 250);
      document.getElementById("alert-channel").value = venueAlertSettings.alert_channel || "BOTH";
      document.getElementById("alert-mod-phone").value = venueAlertSettings.mod_phone_numbers || venueAlertSettings.mod_phone || "";
      document.getElementById("alert-barback-phone").value = venueAlertSettings.barback_phone || "";
      document.getElementById("alert-phones").value = venueAlertSettings.owner_phone || venueAlertSettings.recipient_phones || "";
      document.getElementById("alert-emails").value = venueAlertSettings.z_report_emails || venueAlertSettings.recipient_emails || "";
      document.getElementById("alert-webhook").value = venueAlertSettings.sms_webhook_url || venueAlertSettings.webhook_url || "";
      if (document.getElementById("alert-gas-relay")) {
        document.getElementById("alert-gas-relay").value = venueAlertSettings.gas_relay_url || "";
      }
      document.getElementById("cfg-payment-gateway-mode").value = venueAlertSettings.payment_gateway_mode || "STRIPE_CARBON";
      document.getElementById("cfg-stripe-pub-key").value = venueAlertSettings.stripe_publishable_key || "";
      document.getElementById("cfg-custom-bank-url").value = venueAlertSettings.custom_bank_gateway_url || "";
      document.getElementById("cfg-custom-terminal-id").value = venueAlertSettings.custom_merchant_terminal_id || "";
      toggleGatewayConfigFields();
    }
   <button onclick="fireManualHourlyPulse()" class="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 text-xs font-bold">⚡ Test Hourly Pulse</button>
          <button onclick="saveVenueAlertSettings()" class="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black">💾 Save Routing & Gateway</button>
        </div>
   async function saveCloseoutEmailRecipients(rawVal) {
      const cleaned = String(rawVal || "")
        .split(/[,\s;]+/)
        .map(function(e) { return e.trim(); })
        .filter(function(e) { return e.indexOf("@") !== -1; })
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
      const closed = (ordersRows || []).filter(function(o) { return String(o.status || "").toUpperCase() === "CLOSED"; });
      let grossSales = 0, netSales = 0, taxCollected = 0, ccTips = 0, gratuity = 0, serviceFees = 0;
      let foodSales = 0, barSales = 0, bottleServiceSales = 0, hookahSales = 0;
      let cashCollected = 0, cardCollected = 0, guestCount = 0;

      closed.forEach(function(o) {
        const items = Array.isArray(o.items) ? o.items.filter(function(i) { return !i.voided; }) : [];
        const lineGross = items.reduce(function(s, i) { return s + Number(i.price || 0) * Number(i.qty || 1); }, 0);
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
        function renderManagerOpenChecks() {
      const box = document.getElementById("mgr-open-checks-list");
      const badge = document.getElementById("mgr-open-checks-badge");
      if (badge) badge.textContent = openTabsList.length + " Open";
      if (!box) return;

      if (!openTabsList.length) {
        box.innerHTML = '<div class="col-span-full text-slate-500 py-2">No open checks across the venue right now.</div>';
        return;
      }
          '</div>' +
          '<button onclick="managerRecallCheck(\'' + t.id + '\')" class="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-bold text-[11px] uppercase transition">⚡ Recall to Register</button>' +
        '</div>';
      }).join("");
    }

    function managerRecallCheck(tabId) {
      switchTab("terminal");
      recallOpenTab(tabId);
    }
    function isCartridgeUnlocked(key) {
      const e = venueEntitlements || {};
      if (key === "LOSS") return Boolean(e.loss_engine_enabled || e.loss_engine_active);
      if (key === "KITCHEN") return Boolean(e.kitchen_engine_enabled || e.kitchen_engine_active);
      if (key === "BAR") return Boolean(e.bar_engine_enabled || e.bar_engine_active);
      if (key === "FEEDER") return Boolean(e.feeder_engine_enabled || e.feeder_engine_active);
      if (key === "PORTAL") return Boolean(e.sovereign_portal_enabled || e.portal_active);
      return false;
    }
 active: isCartridgeUnlocked("KITCHEN"),
          title: "CARBON | KITCHEN",
          border: "border-emerald-500/40",
          accent: "text-emerald-400",
          subdomain: "https://kitchen.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          labelDomain: "kitchen.rehgexec.com",
          checkout: EXTENSION_STRIPE_LINKS.KITCHEN,
          unlockedHtml:
            '<div class="text-xs text-slate-200 space-y-1">' +
              '<div>Layer-1 & To-Go Units Burned: <strong>' + pkgUnits + ' units</strong> (' + pkgCogs + ')</div>' +
              '<div class="text-[11px] text-amber-300 font-bold">Low-Par BOH SKUs: ' + (lowDry.length ? lowDry.map(function(d) { return escHtml(d.item_name) + " (" + d.on_hand_qty + ")"; }).join(", ") : "None") + '</div>' +
            '</div>',
          lockedTeaser: "🔒 LOCKED — " + pkgUnits + " BOH & To-Go disposables tracked silently (" + periodLbl + ")."
        },
        {
          active: isCartridgeUnlocked("LOSS"),
          title: "CARBON | LOSS",
          border: "border-rose-500/40",
          accent: "text-rose-400",
          subdomain: "https://loss.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          labelDomain: "loss.rehgexec.com",
          checkout: EXTENSION_STRIPE_LINKS.LOSS,
          unlockedHtml:
            '<div class="text-xs text-slate-200 space-y-1">' +
              '<div>Model A vs. Model B Variance: <strong class="text-rose-400">' + phantomVar + ' gap(s)</strong></div>' +
              '<div>Packaging COGS (' + periodLbl + '): <strong>' + pkgCogs + '</strong> • Comps/Voids: <strong>' + cvCount + ' (' + cvAmt + ')</strong></div>' +
            '</div>',
          lockedTeaser: "🔒 LOCKED — " + cvCount + " Override(s) (" + cvAmt + ") & No-Sale telemetry captured (" + periodLbl + ")."
        },
        {
          active: isCartridgeUnlocked("PORTAL"),
          title: "CARBON | SOVEREIGN PORTAL",
          border: "border-yellow-500/40",
          accent: "rehg-gold",
          subdomain: "https://portal.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          labelDomain: "portal.rehgexec.com",
          checkout: EXTENSION_STRIPE_LINKS.PORTAL,
          unlockedHtml: '<div class="text-xs text-slate-200">Executive Governance, MOD Red Book & Nightly Z-Tape Cloud Vault live-synced.</div>',
          lockedTeaser: "🔒 LOCKED — Sync nightly Z-Reports, Red Book logs & role-isolated Owner/GM PIN dashboards."
        }
      ];
  const cards = [
        {
          active: isCartridgeUnlocked("BAR"),
          title: "CARBON | BAR",
          border: "border-amber-500/40",
          accent: "text-amber-400",
          subdomain: "https://bar.rehgexec.com?v=" + encodeURIComponent(VENUE_ID),
          labelDomain: "bar.rehgexec.com",
          checkout: EXTENSION_STRIPE_LINKS.BAR,
          unlockedHtml:
            '<div class="text-xs text-slate-200 space-y-1">' +
              '<div><strong>' + ozDepleted + ' oz</strong> depleted (' + periodLbl + ') • Pour Burn: <strong class="text-amber-300">' + liqCogs + '</strong></div>' +
              '<div class="text-[11px] text-rose-300 font-bold">Low-Par Bottles: ' + (lowLiq.length ? lowLiq.map(function(b) { return escHtml(b.bottle_name) + " (" + b.bottles_on_hand + " btl)"; }).join(", ") : "None") + '</div>' +
            '</div>',
          lockedTeaser: "🔒 LOCKED — " + ozDepleted + " oz silently depleted across " + closedCount + " closed checks (" + periodLbl + ")."
        },
        {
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

    function formatStripeUrlWithRef(rawUrl) {
      const base = String(rawUrl || "").split("?")[0];
      const sep = base.indexOf("?") === -1 ? "?" : "&";
      return base + sep + "client_reference_id=" + encodeURIComponent(VENUE_ID);
    }

    function syncCrossSuiteAndStripeAnchors() {
      document.querySelectorAll('a[href*="rehgexec.com"]').forEach(function(a) {
        a.href = formatSuiteUrlWithParams(a.href);
      });
      document.querySelectorAll('a[href*="buy.stripe.com"]').forEach(function(a) {
        a.href = formatStripeUrlWithRef(a.href);
      });
    }

    function formatSuiteUrlWithParams(rawUrl) {
      const base = String(rawUrl || "").split("?")[0];
      const sep = base.indexOf("?") === -1 ? "?" : "&";
      return base + sep + "v=" + encodeURIComponent(VENUE_ID) + "&venue=" + encodeURIComponent(VENUE_CODE);
    }
            const _cp3OrigRenderRptCarts = renderReportsExtensionCartridges;
    renderReportsExtensionCartridges = function(snap) {
      _cp3OrigRenderRptCarts(snap);
      syncCrossSuiteAndStripeAnchors();
    };
           async function autoSendZReportOnCloseout() {
      const zData = await buildExpandedZReportData();
      const recipients = getCloseoutEmailRecipients();
      const csvRows = Object.keys(zData).map(function(k) {
        return '"' + String(k).replace(/"/g, '""') + '","' + String(zData[k]).replace(/"/g, '""') + '"';
      }).join("\n");
            
    (function hydrateSavedZReportEmailField() {
      const inp = document.getElementById("zreport-auto-emails");
      const saved = localStorage.getItem("carbon_zreport_emails_" + VENUE_CODE) || (venueRecord && venueRecord.zreport_emails) || "";
      if (inp && saved) inp.value = saved;
    })();
   

