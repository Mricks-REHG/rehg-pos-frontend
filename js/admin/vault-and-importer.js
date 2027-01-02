let activeImporterTab = "MENU";
let activeImporterSubmode = "MODIFIERS";
let parsedBulkRows = [];

function updateVaultCounts() {
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setTxt("vault-count-menu", (menuItems || []).length);
  setTxt("vault-count-liquor", (liquorInventory || []).length);
  setTxt("vault-count-fooddry", (foodInventory || []).length + (dryGoodsInventory || []).length);
  setTxt("vault-count-mods", (modifierGroups || []).length);
  setTxt("vault-count-staff", (staffList || []).length);
}

function openVaultInspector(which) {
  const box = document.getElementById("vault-live-inspector");
  if (!box) return;
  box.classList.remove("hidden");

  if (which === "MENU") {
    setImporterTab("MENU");
    box.innerHTML =
      '<div class="font-black text-sky-400 mb-1">📂 public.menu_items (' +
      (menuItems || []).length +
      " items)</div>" +
      ((menuItems || []).length
        ? menuItems
            .map(
              (m) =>
                '<div class="flex justify-between border-b border-slate-900 py-1"><span>' +
                escHtml(m.name) +
                ' <em class="text-slate-500">(' +
                escHtml(m.department || "") +
                " • " +
                (typeof isFoodMenuItem === "function" && isFoodMenuItem(m)
                  ? "KITCHEN KDS"
                  : "SERVICE BAR KDS") +
                ')</em></span><span class="text-emerald-400 font-bold">' +
                fmt(m.price) +
                " (COGS " +
                fmt(m.wholesale_cogs) +
                ")</span></div>"
            )
            .join("")
        : '<p class="text-slate-500">0 menu items in rehg-pos-core.</p>');
  } else if (which === "LIQUOR") {
    setImporterTab("LIQUOR");
    box.innerHTML =
      '<div class="font-black text-amber-400 mb-1">🍾 public.liquor_inventory (' +
      (liquorInventory || []).length +
      " bottles)</div>" +
      ((liquorInventory || []).length
        ? liquorInventory
            .map(
              (b) =>
                '<div class="flex justify-between border-b border-slate-900 py-1"><span>' +
                escHtml(b.bottle_name) +
                " (" +
                escHtml(b.bottle_size_label || "1L") +
                ')</span><span class="text-amber-300 font-bold">' +
                Number(b.bottles_on_hand || 0).toFixed(2) +
                " btl (" +
                Number(b.total_oz_on_hand || 0).toFixed(1) +
                " oz)</span></div>"
            )
            .join("")
        : '<p class="text-slate-500">0 backbar liquor rows in rehg-pos-core.</p>');
  } else if (which === "FOOD_DRY") {
    setImporterTab("FOOD_DRY");
    const combined = (foodInventory || [])
      .map((f) => ({
        tag: "FOOD",
        name: f.item_name,
        qty: f.on_hand_qty,
        uom: f.uom || "portion",
        cost: f.unit_cogs
      }))
      .concat(
        (dryGoodsInventory || []).map((d) => ({
          tag: "DRY/PKG",
          name: d.item_name,
          qty: d.on_hand_qty,
          uom: d.unit_type || "each",
          cost: d.unit_cogs
        }))
      );
    box.innerHTML =
      '<div class="font-black text-emerald-400 mb-1">🥩📦 public.food_inventory + public.dry_goods_inventory (' +
      combined.length +
      " SKUs)</div>" +
      (combined.length
        ? combined
            .map(
              (x) =>
                '<div class="flex justify-between border-b border-slate-900 py-1"><span>[' +
                x.tag +
                "] " +
                escHtml(x.name) +
                '</span><span class="text-emerald-300 font-bold">' +
                Number(x.qty || 0) +
                " " +
                escHtml(x.uom) +
                " @ $" +
                Number(x.cost || 0).toFixed(4) +
                "</span></div>"
            )
            .join("")
        : '<p class="text-slate-500">0 food or dry-goods SKUs in rehg-pos-core.</p>');
  } else if (which === "MODIFIERS") {
    setImporterTab("MODS_STAFF");
    setImporterSubmode("MODIFIERS");
    box.innerHTML =
      '<div class="font-black text-purple-400 mb-1">🎛️ public.modifier_groups (' +
      (modifierGroups || []).length +
      " groups)</div>" +
      ((modifierGroups || []).length
        ? modifierGroups
            .map((g) => {
              const cnt = Array.isArray(g.options) ? g.options.length : 0;
              return (
                '<div class="flex justify-between border-b border-slate-900 py-1"><span>' +
                escHtml(g.group_name) +
                '</span><span class="text-purple-300 font-bold">' +
                cnt +
                " option(s)</span></div>"
              );
            })
            .join("")
        : '<p class="text-slate-500">0 modifier groups in rehg-pos-core.</p>');
  } else {
    setImporterTab("MODS_STAFF");
    setImporterSubmode("STAFF");
    box.innerHTML =
      '<div class="font-black text-rose-400 mb-1">🪪 public.staff_users (' +
      (staffList || []).length +
      " profiles)</div>" +
      ((staffList || []).length
        ? staffList
            .map(
              (s) =>
                '<div class="flex justify-between border-b border-slate-900 py-1"><span>' +
                escHtml(s.full_name) +
                " (" +
                escHtml(typeof getNormalizedRole === "function" ? getNormalizedRole(s) : s.role || "Staff") +
                ')</span><span class="text-amber-300 font-mono font-bold">PIN ' +
                escHtml(s.pin_code) +
                "</span></div>"
            )
            .join("")
        : '<p class="text-slate-500">0 staff profiles in rehg-pos-core.</p>');
  }
}

function setImporterTab(tab) {
  activeImporterTab = tab;
  parsedBulkRows = [];
  const prevBox = document.getElementById("bulk-preview-box");
  if (prevBox) prevBox.classList.add("hidden");

  ["MENU", "LIQUOR", "FOOD_DRY", "MODS_STAFF", "VENDOR_INVOICE"].forEach((t) => {
    const b = document.getElementById("imp-tab-" + t);
    if (!b) return;
    const extraSpan = t === "VENDOR_INVOICE" ? "col-span-2 md:col-span-1 " : "";
    b.className =
      extraSpan +
      (t === tab
        ? "py-2 px-3 rounded-xl text-xs font-black bg-sky-500 text-slate-950"
        : "py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700");
  });

  const subWrap = document.getElementById("imp-submode-wrap");
  if (subWrap) {
    subWrap.classList.toggle("hidden", tab !== "MODS_STAFF");
    subWrap.classList.toggle("flex", tab === "MODS_STAFF");
  }

  const vendorBar = document.getElementById("vendor-converter-bar");
  if (vendorBar) {
    vendorBar.classList.toggle("hidden", tab !== "VENDOR_INVOICE");
    vendorBar.classList.toggle("flex", tab === "VENDOR_INVOICE");
  }

  updateImporterHint();
}

function setImporterSubmode(sub) {
  activeImporterSubmode = sub;
  parsedBulkRows = [];
  const prevBox = document.getElementById("bulk-preview-box");
  if (prevBox) prevBox.classList.add("hidden");
  const btnMods = document.getElementById("imp-sub-MODIFIERS");
  const btnStaff = document.getElementById("imp-sub-STAFF");
  if (btnMods) {
    btnMods.className =
      sub === "MODIFIERS"
        ? "px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black"
        : "px-3 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-700 font-bold";
  }
  if (btnStaff) {
    btnStaff.className =
      sub === "STAFF"
        ? "px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black"
        : "px-3 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-700 font-bold";
  }
  updateImporterHint();
}

function updateImporterHint() {
  const hint = document.getElementById("imp-columns-hint");
  const destPill = document.getElementById("imp-dest-pill");
  if (!hint || !destPill) return;

  if (activeImporterTab === "MENU") {
    destPill.textContent = "🎯 Landing Table: public.menu_items";
    hint.textContent =
      "Columns: name, department (BAR/FOOD/VIP/OWNER_SKIN), category (SPIRITS/COCKTAILS/FOOD/VIP SERVICE/OWNER_SKIN), price, wholesale_cogs, priority, liquor_bottle_name, pour_oz, modifier_group";
  } else if (activeImporterTab === "LIQUOR") {
    destPill.textContent = "🎯 Landing Table: public.liquor_inventory";
    hint.textContent =
      "Columns: bottle_name, spirit_category, bottle_size_label (750ML / 1L / 1.75L), bottles_on_hand, par_bottles, bottle_wholesale_cost";
  } else if (activeImporterTab === "FOOD_DRY") {
    destPill.textContent = "🎯 Landing Tables: public.food_inventory + public.dry_goods_inventory";
    hint.textContent =
      "Columns: item_name, sku_code, vault_type (FOOD / DRY_GOODS), unit_type (portion/lb/each), on_hand_qty, par_level, unit_cogs";
  } else if (activeImporterTab === "VENDOR_INVOICE") {
    destPill.textContent = "🎯 Auto-Converts Pack/Size -> food_inventory / dry_goods_inventory / liquor_inventory";
    hint.textContent =
      "Vendor Invoice Columns: sku, item_description, pack_size (e.g. 6/10#, 4/5LB, 12/1L, 2000CT), cases_qty, case_price";
  } else if (activeImporterSubmode === "MODIFIERS") {
    destPill.textContent = "🎯 Landing Table: public.modifier_groups";
    hint.textContent =
      "Columns: group_name, department (BAR/FOOD/VIP), option_name, upcharge_price, extra_cogs, pour_mult (1 or 2), extra_ramekin (0 or 1)";
  } else {
    destPill.textContent = "🎯 Landing Table: public.staff_users";
    hint.textContent =
      "Columns: full_name, role_tier (Bartender/Server/Bottle Girl/Manager/Owner/Barback/Security/DJ/Promoter/Contractor), custom_title, pin_code, hourly_rate, phone";
  }
}

function uploadInstallerLogoFile(evt) {
  const file = evt && evt.target && evt.target.files ? evt.target.files[0] : null;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const dataUrl = e && e.target ? String(e.target.result || "") : "";
    if (!dataUrl) return;
    const urlInp = document.getElementById("inst-logo-url");
    if (urlInp) urlInp.value = dataUrl;
    if (!venueRecord) venueRecord = {};
    venueRecord.screensaver_url = dataUrl;
    try {
      localStorage.setItem("carbon_screensaver_" + VENUE_CODE, dataUrl);
    } catch (_) {}
    if (typeof applyScreenSaverImage === "function") applyScreenSaverImage(dataUrl);
    showCarbonToast("🖼️ Screensaver image preview loaded! Click 'Save Full Venue Setup' to persist.", "ok");
  };
  reader.readAsDataURL(file);
}

function handleBulkFileSelect(evt) {
  const file = evt && evt.target && evt.target.files ? evt.target.files[0] : null;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const pasteArea = document.getElementById("bulk-paste-input");
    if (pasteArea) pasteArea.value = (e && e.target && e.target.result) || "";
    previewBulkImport();
  };
  reader.readAsText(file);
}

function splitDelimitedLine(line, delim) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function matrixToObjects(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) return [];
  const headers = matrix[0].map((h) =>
    String(h || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
  );
  return matrix.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] !== undefined ? row[idx] : "";
    });
    return obj;
  });
}

function parseUniversalTabularInput(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return [];

  if (trimmed.toLowerCase().indexOf("<table") !== -1 || trimmed.toLowerCase().indexOf("<tr") !== -1) {
    const doc = new DOMParser().parseFromString(trimmed, "text/html");
    const trs = Array.from(doc.querySelectorAll("tr"));
    const matrix = trs
      .map((tr) => Array.from(tr.querySelectorAll("th,td")).map((c) => c.textContent.trim()))
      .filter((r) => r.length > 0);
    return matrixToObjects(matrix);
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];

  let delimiter = ",";
  if (lines[0].indexOf("\t") !== -1) delimiter = "\t";
  else if (lines[0].indexOf("|") !== -1) delimiter = "|";
  else if (lines[0].indexOf(";") !== -1 && lines[0].indexOf(",") === -1) delimiter = ";";

  const matrix = lines.map((line) => {
    if (delimiter === "," && line.indexOf(",") === -1 && /\s{2,}/.test(line)) {
      return line.split(/\s{2,}/).map((s) => s.trim());
    }
    return splitDelimitedLine(line, delimiter);
  });
  return matrixToObjects(matrix);
}

function previewBulkImport() {
  const pasteEl = document.getElementById("bulk-paste-input");
  parsedBulkRows = parseUniversalTabularInput(pasteEl ? pasteEl.value : "");
  const box = document.getElementById("bulk-preview-box");
  if (!box) return;
  box.classList.remove("hidden");

  if (!parsedBulkRows.length) {
    box.innerHTML =
      '<div class="text-rose-400 font-bold">No valid data rows detected. Include a header row + at least 1 data row.</div>';
    return;
  }

  const destLbl = (document.getElementById("imp-dest-pill") || {}).textContent || activeImporterTab;
  const cols = Object.keys(parsedBulkRows[0]);
  const sample = parsedBulkRows.slice(0, 8);
  box.innerHTML =
    '<div class="text-emerald-400 font-black">✓ Parsed ' +
    parsedBulkRows.length +
    " row(s) ready for " +
    escHtml(destLbl) +
    "</div>" +
    '<table class="w-full text-left border-collapse mt-2">' +
    '<thead><tr class="border-b border-slate-800 text-slate-400">' +
    cols.map((c) => '<th class="py-1 pr-3 uppercase text-[10px]">' + escHtml(c) + "</th>").join("") +
    "</tr></thead><tbody>" +
    sample
      .map(
        (r) =>
          '<tr class="border-b border-slate-900 text-slate-200">' +
          cols.map((c) => '<td class="py-1 pr-3">' + escHtml(r[c] || "") + "</td>").join("") +
          "</tr>"
      )
      .join("") +
    "</tbody></table>";
}

async function commitBulkImport() {
  if (!parsedBulkRows.length) previewBulkImport();
  if (!parsedBulkRows.length) return;

  try {
    if (activeImporterTab === "MENU") {
      for (const r of parsedBulkRows) {
        const name = String(r.name || r.item_name || "").trim();
        if (!name) continue;
        const cat = String(r.category || r.department || "SPIRITS").toUpperCase();
        const ownerOnly = cat.indexOf("OWNER") !== -1 || String(r.department || "").toUpperCase() === "OWNER_SKIN";
        const isFood =
          !ownerOnly &&
          (String(r.department || "").toUpperCase() === "FOOD" ||
            (typeof isFoodMenuItem === "function" && isFoodMenuItem({ category: cat, name })));
        const dept = ownerOnly ? "OWNER_SKIN" : isFood ? "FOOD" : "BAR";
        const subRaw = String(r.subcategory || r.subgroup_name || cat).trim().toUpperCase();
        if (subRaw && typeof saveVenueSubgroup === "function") {
          await saveVenueSubgroup(dept, subRaw);
        }
       const skuCode = typeof normalizeCarbonSku === "function"
  ? normalizeCarbonSku(r.sku_code || r.sku, {
      venueCode: VENUE_CODE,
      department: dept,
      category: cat,
      name
    })
  : String(r.sku_code || "").trim();
        const modGroupsArr = String(r.modifier_group || r.modifier_groups || "")
          .split(/[;|,]/)
          .map((x) => x.trim())
          .filter(Boolean);
        const payload = {
          venue_id: VENUE_ID,
          sku_code: skuCode,
          name,
          department: dept,
          kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
          category: cat,
          subcategory: subRaw,
          subgroup_name: subRaw,
          price: parseFloat(String(r.price || r.retail_price || "0").replace(/[^0-9.-]/g, "")) || 0,
          wholesale_cogs:
            parseFloat(String(r.wholesale_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0,
          speed_screen_priority: parseInt(r.priority || "10", 10) || 10,
          liquor_bottle_name: r.liquor_bottle_name || "",
          pour_oz: isFood ? 0 : parseFloat(r.pour_oz || "1.5") || 1.5,
          modifier_group_names: modGroupsArr
        };
        const existing = (menuItems || []).find(
          (m) => String(m.name || "").toLowerCase() === name.toLowerCase()
        );
        if (existing && existing.id) {
          const { error } = await safeUpdateWithColumnFallback("menu_items", "id", existing.id, payload);
          if (error) throw error;
        } else {
          const { error } = await safeInsertWithColumnFallback("menu_items", payload);
          if (error) throw error;
        }
      }
    } else if (activeImporterTab === "LIQUOR") {
      for (const r of parsedBulkRows) {
        const bName = String(r.bottle_name || r.name || "").trim();
        if (!bName) continue;
        const sizeLbl = String(r.bottle_size_label || r.size || "1L").toUpperCase();
        const oz = sizeLbl === "750ML" ? 25.36 : sizeLbl === "1.75L" ? 59.17 : 33.81;
        const btls = parseFloat(r.bottles_on_hand || "0") || 0;
        const spiritCat = String(r.spirit_category || r.category || "SPIRITS").toUpperCase();
       const skuCode = typeof normalizeCarbonSku === "function"
  ? normalizeCarbonSku(r.sku_code || r.sku, {
      venueCode: VENUE_CODE,
      department: "BAR",
      category: spiritCat,
      name: bName
    })
  : String(r.sku_code || "").trim();
        const { error } = await safeInsertWithColumnFallback("liquor_inventory", {
          venue_id: VENUE_ID,
          sku_code: skuCode,
          bottle_name: bName,
          spirit_category: spiritCat,
          bottle_size_label: sizeLbl,
          bottle_size_oz: oz,
          bottles_on_hand: btls,
          total_oz_on_hand: Number((btls * oz).toFixed(2)),
          par_bottles: parseFloat(r.par_bottles || r.par || "0") || 0,
          bottle_wholesale_cost:
            parseFloat(String(r.bottle_wholesale_cost || r.cost || "0").replace(/[^0-9.-]/g, "")) || 0
        });
        if (error) throw error;
      }
    } else if (activeImporterTab === "FOOD_DRY") {
      for (const r of parsedBulkRows) {
        const nm = String(r.item_name || r.name || "").trim();
        if (!nm) continue;
        const vType = String(r.vault_type || r.category || "DRY_GOODS").toUpperCase();
        const qty = parseFloat(r.on_hand_qty || r.qty || "0") || 0;
        const par = parseFloat(r.par_level || r.par || "0") || 0;
        const cost = parseFloat(String(r.unit_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0;
       const skuCode = typeof normalizeCarbonSku === "function"
  ? normalizeCarbonSku(r.sku_code || r.sku, {
      venueCode: VENUE_CODE,
      department: vType === "FOOD" ? "FOOD" : "DRY_GOODS",
      category: vType,
      name: nm
    })
  : String(r.sku_code || "").trim();
        if (vType === "FOOD") {
          const { error } = await safeInsertWithColumnFallback("food_inventory", {
            venue_id: VENUE_ID,
            sku_code: skuCode,
            item_name: nm,
            category: "FOOD",
            uom: r.unit_type || r.unit || "portion",
            on_hand_qty: qty,
            par_level: par,
            unit_cogs: cost
          });
          if (error) throw error;
        } else {
          const { error } = await safeInsertWithColumnFallback("dry_goods_inventory", {
            venue_id: VENUE_ID,
            item_name: nm,
            sku_code: skuCode,
            category: vType,
            unit_type: r.unit_type || r.unit || "each",
            on_hand_qty: qty,
            par_level: par,
            unit_cogs: cost
          });
          if (error) throw error;
        }
      }
    } else if (activeImporterTab === "VENDOR_INVOICE") {
      const forceVault = ((document.getElementById("vendor-target-vault") || {}).value) || "AUTO";
      for (const r of parsedBulkRows) {
        const desc = String(r.item_description || r.description || r.item_name || r.name || "").trim();
        if (!desc) continue;
        const rawSku = String(r.sku || r.item_number || r.product_number || r.upc || "").trim();
        const packRaw = r.pack_size || r.pack || r.size || "1";
        const cases = Math.max(1, parseFloat(r.cases_qty || r.qty || "1") || 1);
        const casePrice =
          parseFloat(String(r.case_price || r.price || r.total || "0").replace(/[^0-9.-]/g, "")) || 0;
       const totalUnits = cases;
        const unitCost = Number((casePrice / totalUnits).toFixed(4));
        const descUpper = desc.toUpperCase();
        const looksDry =
          /CUP|LID|NAPKIN|STRAW|CLAMSHELL|CONTAINER|BAG|FOIL|GLOVE|UTENSIL|RAMEKIN|LINER/.test(
            descUpper
          );
        const route =
          forceVault !== "AUTO"
            ? forceVault
            : looksDry
            ? "DRY_GOODS"
            : "FOOD";
       const sku = typeof normalizeCarbonSku === "function"
  ? normalizeCarbonSku(rawSku, {
      venueCode: VENUE_CODE,
      department: route,
      category: route,
      name: desc
    })
  : rawSku;

      if (route === "LIQUOR") {
      const btlOz = 33.81;
      const { error } = await safeInsertWithColumnFallback("liquor_inventory", {
        venue_id: VENUE_ID,
        sku_code: sku,
        bottle_name: desc,
        spirit_category: "SPIRITS",
        bottle_size_label: "1L",
            bottle_size_oz: btlOz,
            bottles_on_hand: totalUnits,
            total_oz_on_hand: Number((totalUnits * btlOz).toFixed(2)),
            par_bottles: 2,
            bottle_wholesale_cost: Number(unitCost.toFixed(2))
          });
          if (error) throw error;
       } else if (route === "DRY_GOODS") {
          const { error } = await safeInsertWithColumnFallback("dry_goods_inventory", {
            venue_id: VENUE_ID,
            item_name: desc,
            sku_code: sku,
            category: "BOH_PACKAGING",
            unit_type: "case",
            on_hand_qty: totalUnits,
            par_level: Math.max(1, Math.round(cases * 0.25)),
            unit_cogs: unitCost
          });
          if (error) throw error;
        } else {
          const { error } = await safeInsertWithColumnFallback("food_inventory", {
            venue_id: VENUE_ID,
            sku_code: sku,
            item_name: desc,
            category: "FOOD",
            uom: "case",
            on_hand_qty: totalUnits,
            par_level: Math.max(1, Math.round(cases * 0.25)),
            unit_cogs: unitCost
          });
          if (error) throw error;
        }
      }
    } else if (activeImporterSubmode === "MODIFIERS") {
      const grouped = {};
      parsedBulkRows.forEach((r) => {
        const gName = String(r.group_name || r.modifier_group || "").trim();
        const oName = String(r.option_name || r.modifier_name || r.name || "").trim();
        if (!gName || !oName) return;
        if (!grouped[gName]) {
          grouped[gName] = { department: String(r.department || "BAR").toUpperCase(), options: [] };
        }
        grouped[gName].options.push({
          name: oName,
          price:
            parseFloat(String(r.upcharge_price || r.price_upcharge || r.price || "0").replace(/[^0-9.-]/g, "")) ||
            0,
          cogs: parseFloat(String(r.extra_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0,
          pour_mult: parseFloat(r.pour_mult || "1") || 1,
          extra_ramekin: parseInt(r.extra_ramekin || "0", 10) || 0
        });
      });

      for (const gName of Object.keys(grouped)) {
        const existingGroup = (modifierGroups || []).find(
          (mg) => String(mg.group_name || "").toLowerCase() === gName.toLowerCase()
        );
        if (existingGroup && existingGroup.id) {
          const mergedOptions = (Array.isArray(existingGroup.options) ? existingGroup.options : []).concat(
            grouped[gName].options
          );
          const { error } = await safeUpdateWithColumnFallback("modifier_groups", "id", existingGroup.id, {
            department: grouped[gName].department,
            applies_to_category: grouped[gName].department,
            options: mergedOptions
          });
          if (error) throw error;
        } else {
          const { error } = await safeInsertWithColumnFallback("modifier_groups", {
            venue_id: VENUE_ID,
            group_name: gName,
            department: grouped[gName].department,
            applies_to_category: grouped[gName].department,
            options: grouped[gName].options
          });
          if (error) throw error;
        }
      }
    } else {
      for (const r of parsedBulkRows) {
        if (!r.full_name || !r.pin_code) continue;
        const tier = String(r.role_tier || r.role || "Bartender").trim();
        const { error } = await safeInsertWithColumnFallback("staff_users", {
          venue_id: VENUE_ID,
          full_name: String(r.full_name).trim(),
          role: tier,
          role_tier: tier,
          custom_title: r.custom_title || "",
          pin_code: String(r.pin_code).trim(),
          hourly_rate: parseFloat(r.hourly_rate || "0") || 0,
          phone: String(r.phone || "").trim(),
          is_active: true
        });
        if (error) throw error;
      }
    }

    const pasteInp = document.getElementById("bulk-paste-input");
    const prevBox = document.getElementById("bulk-preview-box");
    if (pasteInp) pasteInp.value = "";
    if (prevBox) prevBox.classList.add("hidden");
    const count = parsedBulkRows.length;
    parsedBulkRows = [];
    if (typeof initCarbonOS === "function") await initCarbonOS();
    if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
    showCarbonToast("✅ Synced " + count + " row(s) cleanly & hydrated POS dropdowns/skin!", "ok");
  } catch (err) {
    showCarbonToast("Bulk sync error: " + (err.message || err), "error");
  }
}
function parseInlineModifiersText(txt) {
  return String(txt || "")
    .split(",")
    .map((part) => {
      const clean = part.trim();
      if (!clean) return null;
      const pieces = clean.split(":");
      return {
        name: pieces[0].trim(),
        price: parseFloat(pieces[1] || "0") || 0,
        cogs: parseFloat(pieces[2] || "0") || 0,
        pour_mult: pieces[0].toUpperCase().indexOf("DOUBLE") !== -1 ? 2 : 1
      };
    })
    .filter(Boolean);
}

function formatInlineModifiersText(arr) {
  if (!Array.isArray(arr) || !arr.length) return "";
  return arr
    .map(
      (o) =>
        o.name +
        ":" +
        Number(o.price || 0).toFixed(2) +
        (Number(o.cogs || 0) > 0 ? ":" + Number(o.cogs || 0).toFixed(2) : "")
    )
    .join(", ");
}

function getSelectedMultiValues(selectEl) {
  if (!selectEl) return [];
  const vals = Array.from(selectEl.selectedOptions || [])
    .map((o) => o.value)
    .filter(Boolean);
  if (vals.includes("NONE")) return ["NONE"];
  return vals.filter((v) => v !== "AUTO");
}

function setSelectedMultiValues(selectEl, valuesArr) {
  if (!selectEl) return;
  const targets = Array.isArray(valuesArr) && valuesArr.length ? valuesArr.map(String) : ["AUTO"];
  Array.from(selectEl.options || []).forEach((opt) => {
    opt.selected = targets.some((t) => t.toLowerCase() === String(opt.value).toLowerCase());
  });
}

function refreshModifierDropdowns() {
  const optsHtml =
    '<option value="AUTO" selected>Auto-Match Category Modifier Group</option>' +
    (modifierGroups || [])
      .map((g) => {
        const cnt = Array.isArray(g.options) ? g.options.length : 0;
        return (
          '<option value="' +
          escHtml(g.group_name) +
          '">' +
          escHtml(g.group_name) +
          " (" +
          cnt +
          " opts)</option>"
        );
      })
      .join("") +
    '<option value="NONE">No Modifier Popup</option>';

  const addSel = document.getElementById("add-item-modgroup");
  const editSel = document.getElementById("modal-edit-modgroup");
  if (addSel) addSel.innerHTML = optsHtml;
  if (editSel) editSel.innerHTML = optsHtml;

  const targetItemSel = document.getElementById("manual-mod-target-item");
  if (targetItemSel) {
    targetItemSel.innerHTML =
      '<option value="">Attach to Category (All Matching Items)</option>' +
      (menuItems || [])
        .map((m) => '<option value="' + m.id + '">Single Item: ' + escHtml(m.name) + "</option>")
        .join("");
  }
}

function appendModifierOptionRow() {
  const nmEl = document.getElementById("mod-opt-builder-name");
  const upEl = document.getElementById("mod-opt-builder-price");
  const cgEl = document.getElementById("mod-opt-builder-cogs");
  const area = document.getElementById("manual-mod-options-text");
  const nm = nmEl ? nmEl.value.trim() : "";
  const up = upEl ? parseFloat(upEl.value || "0") || 0 : 0;
  const cg = cgEl ? parseFloat(cgEl.value || "0") || 0 : 0;
  if (!nm) return showCarbonToast("Enter an Option Name before clicking + Add.", "warn");
  if (area) {
    const cur = area.value.trim();
    const nextLine = nm + ", " + up.toFixed(2) + ", " + cg.toFixed(2);
    area.value = cur ? cur + "\n" + nextLine : nextLine;
  }
  if (nmEl) nmEl.value = "";
  if (upEl) upEl.value = "";
  if (cgEl) cgEl.value = "";
}

function resetModifierGroupBuilder() {
  const idEl = document.getElementById("manual-mod-edit-id");
  const nameEl = document.getElementById("manual-mod-group-name");
  const optsEl = document.getElementById("manual-mod-options-text");
  const btnEl = document.getElementById("save-mod-group-btn");
  if (idEl) idEl.value = "";
  if (nameEl) nameEl.value = "";
  if (optsEl) optsEl.value = "";
  if (btnEl) btnEl.textContent = "Save & Attach Modifier Group";
}

function loadModifierGroupForEdit(groupId) {
  const grp = (modifierGroups || []).find((g) => String(g.id) === String(groupId));
  if (!grp) return;
  const idEl = document.getElementById("manual-mod-edit-id");
  const nameEl = document.getElementById("manual-mod-group-name");
  const deptEl = document.getElementById("manual-mod-dept");
  const targetEl = document.getElementById("manual-mod-target-item");
  const optsEl = document.getElementById("manual-mod-options-text");
  const btnEl = document.getElementById("save-mod-group-btn");
  if (idEl) idEl.value = grp.id;
  if (nameEl) nameEl.value = grp.group_name || "";
  if (deptEl) deptEl.value = String(grp.department || grp.applies_to_category || "FOOD").toUpperCase();
  if (targetEl) targetEl.value = grp.applies_to_item_id || "";
  if (optsEl) {
    optsEl.value = (Array.isArray(grp.options) ? grp.options : [])
      .map(
        (o) =>
          o.name +
          ", " +
          Number(o.price || 0).toFixed(2) +
          ", " +
          Number(o.cogs || 0).toFixed(2)
      )
      .join("\n");
  }
  if (btnEl) btnEl.textContent = "💾 Update Modifier Group";
}

function renderAdminModifierGroupsList() {
  const box = document.getElementById("admin-modifier-groups-list");
  if (!box) return;
  if (!(modifierGroups || []).length) {
    box.innerHTML = '<div class="text-slate-500">0 modifier groups saved yet.</div>';
    return;
  }
  box.innerHTML = modifierGroups
    .map((g) => {
      const cnt = Array.isArray(g.options) ? g.options.length : 0;
      return (
        '<div class="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1">' +
        '<span class="text-slate-200 font-bold truncate">' +
        escHtml(g.group_name) +
        ' <em class="text-slate-500">(' +
        cnt +
        ")</em></span>" +
        '<button type="button" onclick="loadModifierGroupForEdit(\'' +
        g.id +
        '\')" class="text-purple-300 hover:text-white font-black">✏️ Edit</button>' +
        "</div>"
      );
    })
    .join("");
}

async function saveManualModifierGroup() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Manager / Owner access required.", "error");
  }
  const editId = ((document.getElementById("manual-mod-edit-id") || {}).value) || "";
  const groupName = ((document.getElementById("manual-mod-group-name") || {}).value || "").trim();
  const dept = ((document.getElementById("manual-mod-dept") || {}).value) || "FOOD";
  const targetItemId = ((document.getElementById("manual-mod-target-item") || {}).value) || "";
  const rawLines = ((document.getElementById("manual-mod-options-text") || {}).value || "").trim();

  if (!groupName || !rawLines) {
    return showCarbonToast("Enter Modifier Group Name and at least 1 option line.", "warn");
  }

  const options = rawLines
    .split(/\r?\n/)
    .map((ln) => {
      const p = ln.split(",").map((x) => x.trim());
      if (!p[0]) return null;
      return {
        name: p[0],
        price: parseFloat(p[1] || "0") || 0,
        cogs: parseFloat(p[2] || "0") || 0,
        pour_mult: p[0].toUpperCase().indexOf("DOUBLE") !== -1 ? 2 : 1
      };
    })
    .filter(Boolean);

  const payload = {
    venue_id: VENUE_ID,
    group_name: groupName,
    department: dept,
    applies_to_category: dept,
    applies_to_item_id: targetItemId || null,
    options
  };

  if (editId) {
    const { error } = await safeUpdateWithColumnFallback("modifier_groups", "id", editId, payload);
    if (error) return showCarbonToast("Modifier update error: " + error.message, "error");
  } else {
    const { error } = await safeInsertWithColumnFallback("modifier_groups", payload);
    if (error) return showCarbonToast("Modifier save error: " + error.message, "error");
  }

  if (targetItemId) {
    const targetItem = (menuItems || []).find((m) => String(m.id) === String(targetItemId));
    const curGroups =
      targetItem && Array.isArray(targetItem.modifier_group_names)
        ? targetItem.modifier_group_names.slice()
        : [];
    if (!curGroups.includes(groupName)) curGroups.push(groupName);
    await safeUpdateWithColumnFallback("menu_items", "id", targetItemId, {
      modifier_group_names: curGroups
    });
  }

  resetModifierGroupBuilder();
  if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
  showCarbonToast("✅ Modifier Group '" + groupName + "' saved & synced to dropdowns!", "ok");
}

function syncSubCatOptionsForForm(catSelectId, subCatSelectId, selectedSubVal) {
  const catSel = document.getElementById(catSelectId);
  const subSel = document.getElementById(subCatSelectId);
  if (!catSel || !subSel) return;

  const catVal = String(catSel.value || "SPIRITS").trim().toUpperCase();
  const deptKey =
    catVal === "OWNER_SKIN"
      ? "OWNER_SKIN"
      : ["FOOD", "KITCHEN"].includes(catVal)
      ? "FOOD"
      : catVal === "NA_BEV"
      ? "NA_BEV"
      : catVal.indexOf("VIP") !== -1
      ? "VIP"
      : "BAR";

  const store = typeof getVenueSubgroupsStore === "function" ? getVenueSubgroupsStore() : {};
  const baseList = Array.isArray(store[deptKey]) ? store[deptKey].slice() : [];
  if (catVal && !baseList.some((x) => String(x).toUpperCase() === catVal)) {
    baseList.unshift(catVal);
  }
  const chosen = String(selectedSubVal || baseList[0] || catVal).trim().toUpperCase();
  if (chosen && !baseList.some((x) => String(x).toUpperCase() === chosen)) {
    baseList.push(chosen);
  }

  subSel.innerHTML = baseList
    .map((sc) => {
      const up = String(sc).toUpperCase();
      return '<option value="' + escHtml(up) + '"' + (up === chosen ? " selected" : "") + ">" + escHtml(up) + "</option>";
    })
    .join("");
}

async function promptNewMenuSubgroup(catSelectId, subCatSelectId) {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Manager, MOD, Admin, or Owner required to add sub-groups.", "error");
  }
  const catSel = document.getElementById(catSelectId);
  const rawSub = window.prompt("Enter new Sub-Group / Sub-Category name (e.g., DRAFT BEER, WINGS, BOURBON):");
  if (!rawSub || !rawSub.trim()) return;
  const catVal = String((catSel && catSel.value) || "BAR").trim().toUpperCase();
  const deptKey = ["FOOD", "KITCHEN"].includes(catVal) ? "FOOD" : catVal === "NA_BEV" ? "NA_BEV" : "BAR";
  const savedSub = typeof saveVenueSubgroup === "function"
    ? await saveVenueSubgroup(deptKey, rawSub.trim())
    : rawSub.trim().toUpperCase();
  if (savedSub) {
    syncSubCatOptionsForForm(catSelectId, subCatSelectId, savedSub);
    showCarbonToast("✅ Added sub-group '" + savedSub + "' to rehg-pos-core.", "ok");
  }
}

async function handleManagerAddCategory() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Manager, MOD, Admin, or Owner required to add categories.", "error");
  }
  const nameInp = document.getElementById("mgr-new-cat-name");
  const deptSel = document.getElementById("mgr-new-cat-dept");
  const rptSel = document.getElementById("mgr-new-cat-report-bucket");
  const rawName = nameInp ? nameInp.value.trim() : "";
  if (!rawName) return showCarbonToast("Enter a category name first.", "warn");
  const deptVal = deptSel ? deptSel.value : "BAR";
  const rptVal = rptSel ? rptSel.value : rawName;
  if (typeof addDynamicCategory === "function") {
    const added = await addDynamicCategory(rawName, deptVal, rptVal);
    if (added && nameInp) nameInp.value = "";
  }
}
function update86Ticker() {
  const ticker = document.getElementById("eighty-six-ticker");
  if (!ticker) return;
  const out = (menuItems || []).filter((m) => m.is_86d).map((m) => m.name);
  ticker.textContent = out.length ? out.join(" • ") : "All items in stock";
}

function renderAdminMenuList() {
  const list = document.getElementById("admin-menu-list");
  if (!list) return;
  if (!(menuItems || []).length) {
    list.innerHTML =
      '<div class="text-xs text-slate-500 py-4 text-center">0 menu items provisioned for this venue_id. Use Quick-Add or Bulk Import above.</div>';
    return;
  }
  list.innerHTML = "";
  menuItems.forEach((item) => {
    const isFood = typeof isFoodMenuItem === "function" && isFoodMenuItem(item);
    const ownerOnly = typeof isOwnerSkinMenuItem === "function" && isOwnerSkinMenuItem(item);
    const modTags =
      Array.isArray(item.modifier_group_names) && item.modifier_group_names.length
        ? " • Mods: " + item.modifier_group_names.join("+")
        : "";
    const row = document.createElement("div");
    row.className =
      "flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 px-4 py-3 rounded-xl text-xs";
    row.innerHTML =
      "<div>" +
      '<span class="font-black text-white text-sm">' +
      escHtml(item.name) +
      "</span>" +
      '<span class="ml-2 px-2 py-0.5 rounded bg-slate-900 text-slate-400 text-[10px] font-bold uppercase">' +
      (ownerOnly
        ? "👑 OWNER SKIN"
        : isFood
        ? "FOOD → KITCHEN KDS"
        : "BAR → SERVICE BAR KDS") +
      " • " +
      escHtml(item.category || "") +
      escHtml(modTags) +
      "</span>" +
      "</div>" +
      '<div class="flex flex-wrap items-center gap-2">' +
      '<label class="text-slate-400">Price:</label>' +
      '<input id="edit-price-' +
      item.id +
      '" type="number" step="0.01" value="' +
      Number(item.price || 0).toFixed(2) +
      '" class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-emerald-400 font-bold" />' +
      '<label class="text-slate-400">COGS:</label>' +
      '<input id="edit-cogs-' +
      item.id +
      '" type="number" step="0.01" value="' +
      Number(item.wholesale_cogs || 0).toFixed(2) +
      '" class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-amber-300 font-bold" />' +
      '<button onclick="saveMenuItemEdits(\'' +
      item.id +
      '\')" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black">Quick Save</button>' +
      '<button onclick="openEditMenuItemModal(\'' +
      item.id +
      '\')" class="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 font-black">✏️ Edit</button>' +
      '<button onclick="toggle86Status(\'' +
      item.id +
      "', " +
      !item.is_86d +
      ')" class="px-3 py-1.5 rounded-lg font-bold ' +
      (item.is_86d ? "bg-rose-500 text-white" : "bg-slate-800 text-slate-300") +
      '">' +
      (item.is_86d ? "86D (Restore)" : "In Stock (86)") +
      "</button>" +
      '<button onclick="deleteMenuItem(\'' +
      item.id +
      '\')" class="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 font-black">🗑️ Delete</button>' +
      "</div>";
    list.appendChild(row);
  });
}

function openEditMenuItemModal(itemId) {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("🔒 Owner / Manager permission required to edit menu items.", "error");
  }
  const item = (menuItems || []).find((m) => String(m.id) === String(itemId));
  if (!item) return;
  refreshModifierDropdowns();
  const idEl = document.getElementById("modal-edit-id");
  const nameEl = document.getElementById("modal-edit-name");
  const catEl = document.getElementById("modal-edit-cat");
  const modEl = document.getElementById("modal-edit-modgroup");
  const prEl = document.getElementById("modal-edit-price");
  const cgEl = document.getElementById("modal-edit-cogs");
  const ozEl = document.getElementById("modal-edit-pour");
  const btlEl = document.getElementById("modal-edit-bottle");
  const cModsEl = document.getElementById("modal-edit-custom-mods");
  const modalEl = document.getElementById("edit-menu-item-modal");

  const ownerOnly = typeof isOwnerSkinMenuItem === "function" && isOwnerSkinMenuItem(item);
  const isFood = typeof isFoodMenuItem === "function" && isFoodMenuItem(item);
  const resolvedCat = ownerOnly ? "OWNER_SKIN" : isFood ? "FOOD" : item.category || "SPIRITS";

  if (idEl) idEl.value = item.id;
  if (nameEl) nameEl.value = item.name || "";
  if (catEl) catEl.value = resolvedCat;
  if (modEl) setSelectedMultiValues(modEl, item.modifier_group_names);
  if (prEl) prEl.value = Number(item.price || 0).toFixed(2);
  if (cgEl) cgEl.value = Number(item.wholesale_cogs || 0).toFixed(2);
  if (ozEl) ozEl.value = Number(item.pour_oz || 0);
  if (btlEl) btlEl.value = item.liquor_bottle_name || "";
  if (cModsEl) cModsEl.value = formatInlineModifiersText(item.custom_modifiers);
  if (typeof syncSubCatOptionsForForm === "function") {
    syncSubCatOptionsForForm(
      "modal-edit-cat",
      "modal-edit-subcat",
      String(item.subcategory || item.subgroup_name || "").toUpperCase()
    );
  }
  if (modalEl) modalEl.classList.remove("hidden");
}

async function commitFullMenuItemEdit() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) return;
  const activeVenueUuid = typeof resolveVenueUuidSafe === "function"
    ? await resolveVenueUuidSafe()
    : VENUE_ID;
  const itemId = ((document.getElementById("modal-edit-id") || {}).value) || "";
  const name = ((document.getElementById("modal-edit-name") || {}).value || "").trim();
  const cat = String(((document.getElementById("modal-edit-cat") || {}).value) || "SPIRITS").toUpperCase();
  const subVal = String(((document.getElementById("modal-edit-subcat") || {}).value) || cat).toUpperCase();
  const selectedMods = getSelectedMultiValues(document.getElementById("modal-edit-modgroup"));
  const price = parseFloat(((document.getElementById("modal-edit-price") || {}).value) || "0") || 0;
  const wholesale_cogs = parseFloat(((document.getElementById("modal-edit-cogs") || {}).value) || "0") || 0;
  const ownerOnly = cat === "OWNER_SKIN";
  const isFood = !ownerOnly && ["FOOD", "KITCHEN"].includes(cat);
  const pour_oz = isFood ? 0 : parseFloat(((document.getElementById("modal-edit-pour") || {}).value) || "1.5") || 0;
  const liquor_bottle_name = ((document.getElementById("modal-edit-bottle") || {}).value || "").trim();
  const custom_modifiers = parseInlineModifiersText(((document.getElementById("modal-edit-custom-mods") || {}).value) || "");

  const updates = {
    venue_id: activeVenueUuid,
    name,
    department: ownerOnly ? "OWNER_SKIN" : isFood ? "FOOD" : "BAR",
    kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
    category: cat === "NA_BEV" ? "NA_BEV" : cat,
    subcategory: subVal,
    subgroup_name: subVal,
    price,
    wholesale_cogs,
    cost: wholesale_cogs,
    pour_oz: cat === "NA_BEV" ? 0 : pour_oz,
    liquor_bottle_name,
    modifier_group_names: selectedMods,
    custom_modifiers,
    updated_at: new Date().toISOString()
  };

  const { error } = await safeUpdateWithColumnFallback("menu_items", "id", itemId, updates);
  if (error) return showCarbonToast("Edit item error: " + error.message, "error");
  if (typeof emitCarbonSuiteSyncEvent === "function") {
    await emitCarbonSuiteSyncEvent("MENU_ITEM_UPDATED", Object.assign({ id: itemId }, updates));
  }
  const modalEl = document.getElementById("edit-menu-item-modal");
  if (modalEl) modalEl.classList.add("hidden");
  if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
  showCarbonToast("✅ Updated '" + name + "' & refreshed active POS skin!", "ok");
}

async function createMenuItem() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager required.", "error");
  }
  const activeVenueUuid = typeof resolveVenueUuidSafe === "function"
    ? await resolveVenueUuidSafe()
    : VENUE_ID;
  const name = ((document.getElementById("add-item-name") || {}).value || "").trim();
  const category = ((document.getElementById("add-item-cat") || {}).value) || "SPIRITS";
  const subVal = String(((document.getElementById("add-item-subcat") || {}).value) || category).toUpperCase();
  const selectedMods = getSelectedMultiValues(document.getElementById("add-item-modgroup"));
  const price = parseFloat(((document.getElementById("add-item-price") || {}).value) || "0") || 0;
  const wholesale_cogs = parseFloat(((document.getElementById("add-item-cogs") || {}).value) || "0") || 0;
  const bottleName = ((document.getElementById("add-item-bottle") || {}).value || "").trim();
  const pourInput = parseFloat(((document.getElementById("add-item-pour") || {}).value) || "0") || 0;
  const speed_screen_priority = parseInt(((document.getElementById("add-item-priority") || {}).value) || "10", 10) || 10;
  const customMods = parseInlineModifiersText(((document.getElementById("add-item-custom-mods") || {}).value) || "");

  if (!name) return showCarbonToast("Enter an item name.", "warn");

  const catUpper = String(category).toUpperCase();
  const ownerOnly = catUpper === "OWNER_SKIN";
  const isFood = !ownerOnly && ["KITCHEN", "FOOD"].includes(catUpper);
  const department = ownerOnly ? "OWNER_SKIN" : isFood ? "FOOD" : "BAR";
  if (subVal && typeof saveVenueSubgroup === "function") {
    await saveVenueSubgroup(department, subVal);
  }
  const skuCode = typeof normalizeCarbonSku === "function"
    ? normalizeCarbonSku(bottleName, {
        venueCode: VENUE_CODE,
        department,
        category,
        name
      })
    : "";
  const pour_oz =
    isFood || catUpper === "NA_BEV"
      ? 0
      : pourInput > 0
      ? pourInput
      : catUpper.indexOf("VIP") !== -1
      ? 25.36
      : catUpper.indexOf("BEER") === -1
      ? 1.5
      : 0;

  const payload = {
    venue_id: activeVenueUuid,
    sku_code: skuCode,
    name,
    department,
    kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
    category,
    subcategory: subVal,
    subgroup_name: subVal,
    price,
    wholesale_cogs,
    cost: wholesale_cogs,
    speed_screen_priority,
    liquor_bottle_name: bottleName,
    pour_oz,
    modifier_group_names: selectedMods,
    custom_modifiers: customMods,
    is_active: true
  };

  const { error } = await safeInsertWithColumnFallback("menu_items", payload);
  if (error) return showCarbonToast("Error adding item: " + error.message, "error");
  if (typeof emitCarbonSuiteSyncEvent === "function") {
    await emitCarbonSuiteSyncEvent("MENU_ITEM_CREATED", payload);
  }

  if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
  if (activeMenuCategory === "FLOOR_MAP" && typeof setMenuCategory === "function") {
    setMenuCategory("ALL");
  } else if (typeof renderMenuGrid === "function") {
    renderMenuGrid();
  }

  ["add-item-name", "add-item-price", "add-item-cogs", "add-item-bottle", "add-item-pour", "add-item-custom-mods"].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    }
  );
  showCarbonToast("✅ '" + name + "' saved & immediately live on active POS skin!", "ok");
}

async function saveMenuItemEdits(itemId) {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager required.", "error");
  }
  const price = parseFloat(((document.getElementById("edit-price-" + itemId) || {}).value) || "0");
  const wholesale_cogs = parseFloat(((document.getElementById("edit-cogs-" + itemId) || {}).value) || "0");
  const { error } = await safeUpdateWithColumnFallback("menu_items", "id", itemId, {
    price,
    wholesale_cogs
  });
  if (error) return showCarbonToast("Error saving item: " + error.message, "error");
  if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
  showCarbonToast("✅ Menu item price & COGS updated!", "ok");
}

async function toggle86Status(itemId, newState) {
  const { error } = await safeUpdateWithColumnFallback("menu_items", "id", itemId, { is_86d: newState });
  if (error) return showCarbonToast("Error toggling 86 status: " + error.message, "error");
  const target = (menuItems || []).find((m) => String(m.id) === String(itemId));
  if (target) target.is_86d = newState;
  update86Ticker();
  renderAdminMenuList();
  if (typeof renderMenuGrid === "function") renderMenuGrid();
}

async function updateDailySpecial() {
  const text = ((document.getElementById("new-special-input") || {}).value) || "";
  const { error } = await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
    daily_special_text: text
  });
  if (error) return showCarbonToast("Error updating special: " + error.message, "error");
  const banner = document.getElementById("daily-special-banner");
  if (banner) banner.textContent = text;
  showCarbonToast("✅ Daily Special updated across all Carbon Terminals!", "ok");
}

async function createMenuItem() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager required.", "error");
  }
  const name = ((document.getElementById("add-item-name") || {}).value || "").trim();
  const category = ((document.getElementById("add-item-cat") || {}).value) || "SPIRITS";
  const subVal = String(((document.getElementById("add-item-subcat") || {}).value) || category).toUpperCase();
  const selectedMods = getSelectedMultiValues(document.getElementById("add-item-modgroup"));
  const price = parseFloat(((document.getElementById("add-item-price") || {}).value) || "0") || 0;
  const wholesale_cogs = parseFloat(((document.getElementById("add-item-cogs") || {}).value) || "0") || 0;
  const bottleName = ((document.getElementById("add-item-bottle") || {}).value || "").trim();
  const pourInput = parseFloat(((document.getElementById("add-item-pour") || {}).value) || "0") || 0;
  const speed_screen_priority = parseInt(((document.getElementById("add-item-priority") || {}).value) || "10", 10) || 10;
  const customMods = parseInlineModifiersText(((document.getElementById("add-item-custom-mods") || {}).value) || "");

  if (!name) return showCarbonToast("Enter an item name.", "warn");

  const catUpper = String(category).toUpperCase();
  const ownerOnly = catUpper === "OWNER_SKIN";
  const isFood = !ownerOnly && ["KITCHEN", "FOOD"].includes(catUpper);
  const department = ownerOnly ? "OWNER_SKIN" : isFood ? "FOOD" : "BAR";
  if (subVal && typeof saveVenueSubgroup === "function") {
    await saveVenueSubgroup(department, subVal);
  }
  const skuCode = typeof normalizeCarbonSku === "function"
  ? normalizeCarbonSku(bottleName, {
      venueCode: VENUE_CODE,
      department,
      category,
      name
    })
  : "";
  const pour_oz =
    isFood || catUpper === "NA_BEV"
      ? 0
      : pourInput > 0
      ? pourInput
      : catUpper.indexOf("VIP") !== -1
      ? 25.36
      : catUpper.indexOf("BEER") === -1
      ? 1.5
      : 0;

  const payload = {
    venue_id: VENUE_ID,
    sku_code: skuCode,
    name,
    department,
    kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
    category,
    subcategory: subVal,
    subgroup_name: subVal,
    price,
    wholesale_cogs,
    speed_screen_priority,
    liquor_bottle_name: bottleName,
    pour_oz,
    modifier_group_names: selectedMods,
    custom_modifiers: customMods,
    is_active: true
  };

  const { error } = await safeInsertWithColumnFallback("menu_items", payload);
  if (error) return showCarbonToast("Error adding item: " + error.message, "error");
  if (typeof emitCarbonSuiteSyncEvent === "function") {
    await emitCarbonSuiteSyncEvent("MENU_ITEM_CREATED", payload);
  }

  if (typeof rehydrateMenuAndModifiersLive === "function") await rehydrateMenuAndModifiersLive();
  if (activeMenuCategory === "FLOOR_MAP" && typeof setMenuCategory === "function") {
    setMenuCategory("ALL");
  } else if (typeof renderMenuGrid === "function") {
    renderMenuGrid();
  }

  ["add-item-name", "add-item-price", "add-item-cogs", "add-item-bottle", "add-item-pour", "add-item-custom-mods"].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    }
  );
  showCarbonToast("✅ '" + name + "' saved & immediately live on active POS skin!", "ok");
}

function renderAdminStaffList() {
  const box = document.getElementById("admin-staff-list");
  if (!box) return;
  if (!(staffList || []).length) {
    box.innerHTML =
      '<div class="col-span-full text-xs text-slate-500 py-3">0 staff profiles provisioned in staff_users.</div>';
    return;
  }
  box.innerHTML = staffList
    .map((s) => {
      const inactive = s.is_active === false || s.active === false;
      const roleLbl = typeof getNormalizedRole === "function" ? getNormalizedRole(s) : s.role || "Staff";
      return (
        '<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-950 border ' +
        (inactive ? "border-rose-900/50 opacity-60" : "border-slate-800") +
        ' px-3.5 py-2.5 rounded-xl">' +
        "<div>" +
        '<div class="font-bold text-white">' +
        escHtml(s.full_name) +
        (inactive
          ? ' <span class="text-[10px] text-rose-400 font-black uppercase ml-1">(INACTIVE)</span>'
          : "") +
        "</div>" +
        '<div class="text-[11px] text-slate-400">' +
        escHtml(roleLbl) +
        (s.custom_title ? " • " + escHtml(s.custom_title) : "") +
        " • " +
        fmt(s.hourly_rate || 0) +
        "/hr" +
        (s.phone ? " • " + escHtml(s.phone) : "") +
        "</div>" +
        "</div>" +
        '<div class="flex items-center gap-2">' +
        '<span class="px-2.5 py-1 rounded-lg bg-slate-900 border border-amber-500/40 text-amber-300 font-mono font-black">PIN: ' +
        escHtml(s.pin_code) +
        "</span>" +
        '<button onclick="openEditStaffModal(\'' +
        s.id +
        '\')" class="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 font-black">✏️ Edit</button>' +
        "</div></div>"
      );
    })
    .join("");
}

function openEditStaffModal(staffId) {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager permission required.", "error");
  }
  const st = (staffList || []).find((s) => String(s.id) === String(staffId));
  if (!st) return;
  const idEl = document.getElementById("edit-staff-id");
  const nameEl = document.getElementById("edit-staff-name");
  const tierEl = document.getElementById("edit-staff-tier");
  const titleEl = document.getElementById("edit-staff-title");
  const pinEl = document.getElementById("edit-staff-pin");
  const rateEl = document.getElementById("edit-staff-rate");
  const phoneEl = document.getElementById("edit-staff-phone");
  const togBtn = document.getElementById("edit-staff-toggle-active-btn");
  const modalEl = document.getElementById("edit-staff-modal");

  if (idEl) idEl.value = st.id;
  if (nameEl) nameEl.value = st.full_name || "";
  if (tierEl) tierEl.value = typeof getNormalizedRole === "function" ? getNormalizedRole(st) : st.role || "Bartender";
  if (titleEl) titleEl.value = st.custom_title || "";
  if (pinEl) pinEl.value = String(st.pin_code || "");
  if (rateEl) rateEl.value = Number(st.hourly_rate || 0).toFixed(2);
  if (phoneEl) phoneEl.value = st.phone || "";

  const inactive = st.is_active === false || st.active === false;
  if (togBtn) {
    togBtn.textContent = inactive ? "✓ Reactivate PIN" : "Deactivate PIN";
    togBtn.className = inactive
      ? "py-2.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 font-bold text-xs uppercase"
      : "py-2.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 font-bold text-xs uppercase";
  }
  if (modalEl) modalEl.classList.remove("hidden");
}

function closeEditStaffModal() {
  const modalEl = document.getElementById("edit-staff-modal");
  if (modalEl) modalEl.classList.add("hidden");
}

async function commitStaffMemberEdit() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) return;
  const staffId = ((document.getElementById("edit-staff-id") || {}).value) || "";
  const full_name = ((document.getElementById("edit-staff-name") || {}).value || "").trim();
  const role_tier = ((document.getElementById("edit-staff-tier") || {}).value) || "Bartender";
  const custom_title = ((document.getElementById("edit-staff-title") || {}).value || "").trim();
  const pin_code = ((document.getElementById("edit-staff-pin") || {}).value || "").trim();
  const hourly_rate = parseFloat(((document.getElementById("edit-staff-rate") || {}).value) || "0") || 0;
  const phone = ((document.getElementById("edit-staff-phone") || {}).value || "").trim();

  if (!full_name || pin_code.length !== 4) {
    return showCarbonToast("Enter a valid Full Name and 4-digit PIN.", "warn");
  }
  const dup = (staffList || []).find(
    (s) => String(s.id) !== String(staffId) && String(s.pin_code) === pin_code
  );
  if (dup) {
    return showCarbonToast("PIN " + pin_code + " is already assigned to " + dup.full_name + ".", "error");
  }

  const updates = {
    full_name,
    role: role_tier,
    role_tier,
    custom_title,
    pin_code,
    hourly_rate,
    phone
  };
  const { error } = await safeUpdateWithColumnFallback("staff_users", "id", staffId, updates);
  if (error) return showCarbonToast("Staff update error: " + error.message, "error");

  closeEditStaffModal();
  staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
  if (currentUser && String(currentUser.id) === String(staffId)) {
    currentUser = Object.assign({}, currentUser, updates);
    const sName = document.getElementById("staff-name-display");
    const sRole = document.getElementById("staff-role-display");
    if (sName) sName.textContent = currentUser.full_name;
    if (sRole) sRole.textContent = role_tier + (custom_title ? " • " + custom_title : "");
  }
  updateVaultCounts();
  renderAdminStaffList();
  showCarbonToast("✅ Updated profile for " + full_name + "!", "ok");
}

async function toggleStaffActiveState() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) return;
  const staffId = ((document.getElementById("edit-staff-id") || {}).value) || "";
  const st = (staffList || []).find((s) => String(s.id) === String(staffId));
  if (!st) return;
  const nextActive = !(st.is_active === false || st.active === false);
  const { error } = await safeUpdateWithColumnFallback("staff_users", "id", staffId, {
    is_active: nextActive,
    active: nextActive
  });
  if (error) return showCarbonToast("Status toggle error: " + error.message, "error");
  closeEditStaffModal();
  staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
  updateVaultCounts();
  renderAdminStaffList();
  showCarbonToast((nextActive ? "✅ Reactivated " : "🔒 Deactivated ") + st.full_name, "ok");
}

async function createStaffMember() {
  if (typeof isCurrentUserMgmt === "function" && !isCurrentUserMgmt()) {
    return showCarbonToast("Owner / Manager required.", "error");
  }
  const full_name = ((document.getElementById("add-staff-name") || {}).value || "").trim();
  const custom_title = ((document.getElementById("add-staff-title") || {}).value || "").trim();
  const role_tier = ((document.getElementById("add-staff-tier") || {}).value) || "Bartender";
  const pin_code = ((document.getElementById("add-staff-pin") || {}).value || "").trim();
  const hourly_rate = parseFloat(((document.getElementById("add-staff-rate") || {}).value) || "0") || 0;
  const phone = ((document.getElementById("add-staff-phone") || {}).value || "").trim();

  if (!full_name || pin_code.length !== 4) {
    return showCarbonToast("Enter full name and a 4-digit PIN.", "warn");
  }
  if ((staffList || []).some((s) => String(s.pin_code) === pin_code)) {
    return showCarbonToast("That 4-digit PIN is already assigned.", "warn");
  }

  const { error } = await safeInsertWithColumnFallback("staff_users", {
    venue_id: VENUE_ID,
    full_name,
    role: role_tier,
    role_tier,
    custom_title,
    pin_code,
    hourly_rate,
    phone,
    is_active: true
  });
  if (error) return showCarbonToast("Error adding employee: " + error.message, "error");

  staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
  updateVaultCounts();
  renderAdminStaffList();
  ["add-staff-name", "add-staff-title", "add-staff-pin", "add-staff-phone"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  showCarbonToast("✅ " + full_name + " (" + role_tier + ") activated with PIN " + pin_code + "!", "ok");
}

function handleInstallerScreenSaverUpload(fileInputOrFile) {
  const isInst =
    (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) ||
    (currentUser && String(currentUser.role || "").toUpperCase() === "INSTALLER");
  if (!isInst) {
    return showCarbonToast("Installer role required to upload screen saver.", "error");
  }
  const file = fileInputOrFile && fileInputOrFile.files ? fileInputOrFile.files[0] : fileInputOrFile;
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (ev) => {
    const dataUrl = ev && ev.target ? String(ev.target.result || "") : "";
    if (!dataUrl) return;
    try {
      localStorage.setItem("carbon_screensaver_" + VENUE_CODE, dataUrl);
    } catch (_) {}
    if (typeof applyScreenSaverImage === "function") applyScreenSaverImage(dataUrl);
    if (VENUE_ID) {
      await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
        screensaver_url: dataUrl,
        updated_at: new Date().toISOString()
      });
    }
    showCarbonToast("Screen saver image updated.", "ok");
  };
  reader.readAsDataURL(file);
}

function syncInstallerStudioVisibility() {
  const canSeeInstaller = Boolean(typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive);
  const studio = document.getElementById("carbon-installer-studio-card");
  if (studio) studio.classList.toggle("hidden", !canSeeInstaller);
  const wipePanel = document.getElementById("slice1-wipe-cutover-panel");
  if (wipePanel) wipePanel.classList.toggle("hidden", !canSeeInstaller);
}

async function hydrateInstallerStudioFields() {
  const picker = document.getElementById("inst-venue-picker");
  if (picker) {
    try {
      const { data: vRows } = await db
        .from("venues")
        .select("id,name,slug")
        .order("created_at", { ascending: false })
        .limit(100);
      const list = vRows || [];
      picker.innerHTML =
        list
          .map((v) => {
            const code = String(v.slug || v.name || v.id).toUpperCase();
            const sel = String(v.id) === String(VENUE_ID) ? " selected" : "";
            return (
              '<option value="' +
              escHtml(code) +
              '" data-uuid="' +
              escHtml(v.id) +
              '"' +
              sel +
              ">" +
              escHtml(v.name || code) +
              " (" +
              escHtml(code) +
              ")</option>"
            );
          })
          .join("") || '<option value="' + escHtml(VENUE_CODE) + '">' + escHtml(VENUE_CODE) + "</option>";
    } catch (_) {}
  }

  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && v !== undefined) el.value = v;
  };
  setVal("inst-venue-name", (venueRecord && venueRecord.name) || VENUE_CODE);
  setVal(
    "inst-purge-time",
    String(
      (venueRecord && venueRecord.eod_purge_time) ||
        localStorage.getItem("carbon_eod_purge_" + VENUE_CODE) ||
        "05:00"
    ).slice(0, 5)
  );
  setVal("inst-bar-target", Number((venueRecord && venueRecord.target_pour_cost_pct) || 14));
  setVal("inst-food-target", Number((venueRecord && venueRecord.target_food_cost_pct) || 22));
  setVal("inst-station-bind", terminalStationId);

  const e = venueEntitlements || {};
  const setChk = (id, on) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(on);
  };
  setChk("inst-ent-bar", e.bar_engine_enabled || e.bar_engine_active || e.bar_enabled);
  setChk("inst-ent-kitchen", e.kitchen_engine_enabled || e.kitchen_engine_active || e.kitchen_enabled);
  setChk("inst-ent-loss", e.loss_engine_enabled || e.loss_engine_active || e.loss_enabled);
  setChk("inst-ent-feeder", e.feeder_engine_enabled || e.feeder_engine_active || e.feeder_enabled);
  setChk("inst-ent-portal", e.sovereign_portal_enabled || e.portal_active);
  setChk("inst-ent-push", e.mobile_push_enabled || e.comm_hub_enabled);

  const floorArea = document.getElementById("inst-floor-lines");
  if (floorArea) {
    const secs =
      Array.isArray(floorSections) && floorSections.length
        ? floorSections
        : typeof DEFAULT_FLOOR_SECTIONS !== "undefined"
        ? DEFAULT_FLOOR_SECTIONS
        : [];
    floorArea.value = secs
      .map((s) => {
        const names = (s.seats || [])
          .map((x) => (typeof x === "string" ? x : x.name))
          .join(", ");
        return s.zone + " | " + names;
      })
      .join("\n");
  }
}

function switchInstallerVenueSelect(slugVal) {
  const picker = document.getElementById("inst-venue-picker");
  if (!picker || !slugVal) return;
  const opt = picker.options[picker.selectedIndex];
  const uuid = opt ? opt.getAttribute("data-uuid") : "";
  if (uuid) {
    localStorage.setItem("carbon_pos_venue_uuid_" + slugVal.toUpperCase(), uuid);
    localStorage.setItem("carbon_active_venue_uuid", uuid);
  }
  localStorage.setItem("carbon_pos_venue_code", slugVal.toUpperCase());
  window.location.search = "?v=" + encodeURIComponent(slugVal.toUpperCase());
}

async function createAndSwitchClientVenue() {
  const canCreate =
    (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) ||
    (typeof isOwnerRole === "function" && isOwnerRole(currentUser));
  if (!canCreate) return;
  const rawSlug = String(((document.getElementById("inst-new-slug") || {}).value) || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "_");
  const rawName = String(((document.getElementById("inst-new-name") || {}).value) || "").trim();
  if (!rawSlug || !rawName) return showCarbonToast("Enter both New Client Slug and Display Name.", "warn");

  const existingRes = await db.from("venues").select("*").eq("slug", rawSlug).maybeSingle();
  let vRow = existingRes && existingRes.data ? existingRes.data : null;
  if (!vRow) {
    const ins = await safeInsertWithColumnFallback("venues", {
      name: rawName,
      slug: rawSlug,
      daily_special_text: "Welcome to " + rawName,
      eod_purge_time: "05:00",
      floor_layout: typeof DEFAULT_FLOOR_SECTIONS !== "undefined" ? DEFAULT_FLOOR_SECTIONS : [],
      is_active: true
    });
    if (ins && ins.error) return showCarbonToast("Venue create error: " + ins.error.message, "error");
    vRow = ins && ins.data ? ins.data : null;
  }
  if (vRow && vRow.id) {
    localStorage.setItem("carbon_pos_venue_uuid_" + rawSlug, vRow.id);
    localStorage.setItem("carbon_active_venue_uuid", vRow.id);
    await db
      .from("venue_entitlements")
      .upsert({ venue_id: vRow.id, ingestion_source: "CARBON_POS_LIVE" }, { onConflict: "venue_id" });
  }
  localStorage.setItem("carbon_pos_venue_code", rawSlug);
  window.location.search = "?v=" + encodeURIComponent(rawSlug);
}

async function saveInstallerVenueStudio() {
  const canSave =
    (typeof isInstallerSessionActive !== "undefined" && isInstallerSessionActive) ||
    (typeof isOwnerRole === "function" && isOwnerRole(currentUser));
  if (!canSave) {
    return showCarbonToast("🔒 Installer (1985) or Owner PIN required.", "error");
  }

  const vName = String(((document.getElementById("inst-venue-name") || {}).value) || "").trim() || VENUE_CODE;
const screensaverUrl = String(
    ((document.getElementById("inst-logo-url") || {}).value) ||
      (venueRecord && venueRecord.screensaver_url) ||
      ""
  ).trim();
  const purgeHm = String(((document.getElementById("inst-purge-time") || {}).value) || "05:00").slice(0, 5);
  const barTgt = parseFloat(((document.getElementById("inst-bar-target") || {}).value) || "14") || 14;
  const foodTgt = parseFloat(((document.getElementById("inst-food-target") || {}).value) || "22") || 22;
  const rawFloor = String(((document.getElementById("inst-floor-lines") || {}).value) || "").trim();

  const parsedFloor = rawFloor
    .split(/\r?\n/)
    .map((line) => {
      const parts = line.split("|");
      if (parts.length < 2) return null;
      const zone = parts[0].trim();
      const seats = parts
        .slice(1)
        .join("|")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return zone && seats.length ? { zone, seats } : null;
    })
    .filter(Boolean);

  const nextLayout = parsedFloor.length
    ? parsedFloor
    : typeof DEFAULT_FLOOR_SECTIONS !== "undefined"
    ? DEFAULT_FLOOR_SECTIONS
    : [];
  localStorage.setItem("carbon_eod_purge_" + VENUE_CODE, purgeHm);

  await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, {
    name: vName,
    screensaver_url: screensaverUrl,
    eod_purge_time: purgeHm,
    target_pour_cost_pct: barTgt,
    target_food_cost_pct: foodTgt,
    floor_layout: nextLayout,
    updated_at: new Date().toISOString()
  });

  venueRecord = Object.assign({}, venueRecord || {}, {
    name: vName,
    screensaver_url: screensaverUrl,
    eod_purge_time: purgeHm,
    target_pour_cost_pct: barTgt,
    target_food_cost_pct: foodTgt,
    floor_layout: nextLayout
  });
  floorSections = nextLayout;

  const subEl = document.getElementById("venue-subtitle");
  if (subEl) subEl.textContent = vName + " • Guardrails: " + barTgt + "% Bar / " + foodTgt + "% Food";
if (screensaverUrl) {
    try {
      localStorage.setItem("carbon_screensaver_" + VENUE_CODE, screensaverUrl);
    } catch (_) {}
  }
  if (typeof applyScreenSaverImage === "function") applyScreenSaverImage(screensaverUrl);

  const barOn = Boolean((document.getElementById("inst-ent-bar") || {}).checked);
  const kitOn = Boolean((document.getElementById("inst-ent-kitchen") || {}).checked);
  const lossOn = Boolean((document.getElementById("inst-ent-loss") || {}).checked);
  const feedOn = Boolean((document.getElementById("inst-ent-feeder") || {}).checked);
  const portOn = Boolean((document.getElementById("inst-ent-portal") || {}).checked);
  const pushOn = Boolean((document.getElementById("inst-ent-push") || {}).checked);

  const entPayload = {
    venue_id: VENUE_ID,
    bar_engine_enabled: barOn,
    bar_engine_active: barOn,
    kitchen_engine_enabled: kitOn,
    kitchen_engine_active: kitOn,
    loss_engine_enabled: lossOn,
    loss_engine_active: lossOn,
    feeder_engine_enabled: feedOn,
    feeder_engine_active: feedOn,
    sovereign_portal_enabled: portOn,
    portal_active: portOn,
    mobile_push_enabled: pushOn,
    comm_hub_enabled: pushOn,
    ingestion_source: "CARBON_POS_LIVE"
  };

  venueEntitlements = Object.assign({}, venueEntitlements || {}, entPayload);
  await db.from("venue_entitlements").upsert(entPayload, { onConflict: "venue_id" });
  try {
    await db.from("venue_module_entitlements").upsert({
      venue_id: VENUE_ID,
      bar_enabled: barOn,
      kitchen_enabled: kitOn,
      loss_enabled: lossOn,
      feeder_enabled: feedOn,
      updated_at: new Date().toISOString()
    }, { onConflict: "venue_id" });
  } catch (_) {}
  if (typeof applyCarbonAddonVisibility === "function") applyCarbonAddonVisibility();
  if (typeof upgradeCommModalsToInternalHub === "function") upgradeCommModalsToInternalHub();
  showCarbonToast("✅ Saved full venue setup for " + vName + "!", "ok");
}

async function mountInstallerStudioPanel() {
  const enginesView = document.getElementById("view-engines");
  const wipePanel = document.getElementById("slice1-wipe-cutover-panel");
  if (!enginesView || !wipePanel || document.getElementById("carbon-installer-studio-card")) return;

  const card = document.createElement("div");
  card.id = "carbon-installer-studio-card";
  card.className = "hidden titanium-panel rounded-2xl p-6 border-2 border-emerald-500/60 space-y-5";
  card.innerHTML =
    '<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">' +
    "<div>" +
    '<span class="px-2.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[10px] font-black uppercase">🛠️ REHG Installer Studio (PIN 1985)</span>' +
    '<h3 class="text-xl font-black text-white mt-1">Venue Profile Builder, Brand Logo, EOD Purge & Upgrade Entitlements</h3>' +
    '<p class="text-xs text-slate-400">Multi-tenant provisioning — zero hardcoded venue skins. Hidden from floor staff & managers.</p>' +
    "</div>" +
    '<button type="button" onclick="saveInstallerVenueStudio()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase shadow-lg">💾 Save Full Venue Setup</button>' +
    "</div>" +
    '<div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs bg-slate-950 border border-slate-800 rounded-xl p-3.5">' +
    '<div><label class="block text-[10px] font-bold uppercase text-sky-400 mb-1">Switch Existing Venue</label><select id="inst-venue-picker" onchange="switchInstallerVenueSelect(this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold"></select></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">New Client Slug</label><input id="inst-new-slug" type="text" placeholder="VENUE_SLUG" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono uppercase font-bold" /></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">New Client Display Name</label><input id="inst-new-name" type="text" placeholder="Client Lounge Name" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /></div>' +
    '<div class="flex items-end"><button type="button" onclick="createAndSwitchClientVenue()" class="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black uppercase">➕ Create & Switch Venue</button></div>' +
    "</div>" +
    '<div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">' +
    '<div><label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Active Venue Display Name</label><input id="inst-venue-name" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" /></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-rose-400 mb-1">Daily Closed-Check Purge Time</label><div class="flex gap-1.5"><input id="inst-purge-time" type="time" value="05:00" class="no-touch-kb flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" /><button type="button" onclick="runScheduledVenueEodPurge(true)" class="px-2.5 py-2 rounded-lg bg-rose-500/20 border border-rose-500/50 text-rose-300 font-black">🧹 Purge Now</button></div></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">Guardrails: Bar % / Food %</label><div class="grid grid-cols-2 gap-1.5"><input id="inst-bar-target" type="number" step="0.5" value="14" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /><input id="inst-food-target" type="number" step="0.5" value="22" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /></div></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-sky-400 mb-1">Bind This Screen Station</label><select id="inst-station-bind" onchange="setTerminalStationId(this.value);document.getElementById(\'terminal-station-select\').value=this.value;" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"><option value="MAIN_BAR_WELL_1">Main Bar Well #1</option><option value="MAIN_BAR_WELL_2">Main Bar Well #2</option><option value="SERVICE_VIP_WELL">Service & VIP Well</option><option value="FLOOR_POS_1">Floor Dining POS #1</option><option value="PATIO_BAR">Patio Express Bar</option><option value="KITCHEN_KDS_DISPLAY">🍳 Kitchen KDS Screen (BOH)</option><option value="SERVICE_BAR_KDS_DISPLAY">🍸 Service Bar KDS Screen</option></select></div>' +
    '<div><label class="block text-[10px] font-bold uppercase text-amber-400 mb-1">Brand Logo URL / File</label><div class="flex gap-1.5"><input id="inst-logo-url" type="text" placeholder="https://..." class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white text-xs" /><input id="inst-logo-file" type="file" accept="image/*" onchange="uploadInstallerLogoFile(event)" class="w-24 text-[10px] text-slate-400" /></div></div>' +
    "</div>" +
    '<div class="space-y-2 text-xs">' +
    '<div class="text-[10px] font-black uppercase tracking-wider rehg-gold">Paid Upgrade & Cartridge Entitlements (`public.venue_entitlements`)</div>' +
    '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-bar" class="w-4 h-4 accent-amber-400" /><span class="font-bold text-amber-300">🟡 Carbon Bar</span></label>' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-kitchen" class="w-4 h-4 accent-emerald-400" /><span class="font-bold text-emerald-300">🟢 Carbon Kitchen</span></label>' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-loss" class="w-4 h-4 accent-rose-400" /><span class="font-bold text-rose-300">🔴 Carbon Loss</span></label>' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-feeder" class="w-4 h-4 accent-sky-400" /><span class="font-bold text-sky-300">🔵 Feeder + 2D Map</span></label>' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-portal" class="w-4 h-4 accent-yellow-400" /><span class="font-bold rehg-gold">👑 Sovereign Portal</span></label>' +
    '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-push" class="w-4 h-4 accent-teal-400" /><span class="font-bold text-teal-300">📱 Shift Push</span></label>' +
    "</div></div>" +
    '<div class="space-y-1.5 text-xs">' +
    '<label class="block text-[10px] font-black uppercase text-emerald-400">🗺️ Venue Floor-Plan Zones & VIP Booths (One Zone per Line: `Zone Title | Seat 1, Seat 2, VIP Booth 1`)</label>' +
    '<textarea id="inst-floor-lines" rows="3" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-white font-mono text-[11px]"></textarea>' +
    "</div>";

  enginesView.insertBefore(card, wipePanel);
  await hydrateInstallerStudioFields();
  syncInstallerStudioVisibility();
}
