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
