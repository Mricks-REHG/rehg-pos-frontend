 // =========================================================================
    // VAULT LANDING INSPECTOR, 3 DEDICATED CSV TEMPLATES & BULK IMPORTER
    // =========================================================================
    let activeImporterTab = "MENU";
    let activeImporterSubmode = "MODIFIERS";
    let parsedBulkRows = [];

    function updateVaultCounts() {
      const setTxt = function(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; };
      setTxt("vault-count-menu", menuItems.length);
      setTxt("vault-count-liquor", liquorInventory.length);
      setTxt("vault-count-fooddry", foodInventory.length + dryGoodsInventory.length);
      setTxt("vault-count-mods", modifierGroups.length);
      setTxt("vault-count-staff", staffList.length);
    }

    function openVaultInspector(which) {
      const box = document.getElementById("vault-live-inspector");
      if (!box) return;
      box.classList.remove("hidden");

      if (which === "MENU") {
        setImporterTab("MENU");
        box.innerHTML = '<div class="font-black text-sky-400 mb-1">📂 public.menu_items (' + menuItems.length + ' items)</div>' +
          (menuItems.length
            ? menuItems.map(function(m) {
                return '<div class="flex justify-between border-b border-slate-900 py-1"><span>' + escHtml(m.name) + ' <em class="text-slate-500">(' + escHtml(m.department) + " • " + (isFoodMenuItem(m) ? "KITCHEN KDS" : "SERVICE BAR KDS") + ')</em></span><span class="text-emerald-400 font-bold">' + fmt(m.price) + ' (COGS ' + fmt(m.wholesale_cogs) + ')</span></div>';
              }).join("")
            : '<p class="text-slate-500">0 menu items in rehg-pos-core.</p>');
      } else if (which === "LIQUOR") {
        setImporterTab("LIQUOR");
        box.innerHTML = '<div class="font-black text-amber-400 mb-1">🍾 public.liquor_inventory (' + liquorInventory.length + ' bottles)</div>' +
          (liquorInventory.length
            ? liquorInventory.map(function(b) {
                return '<div class="flex justify-between border-b border-slate-900 py-1"><span>' + escHtml(b.bottle_name) + ' (' + escHtml(b.bottle_size_label || "1L") + ')</span><span class="text-amber-300 font-bold">' + Number(b.bottles_on_hand || 0).toFixed(2) + ' btl (' + Number(b.total_oz_on_hand || 0).toFixed(1) + ' oz)</span></div>';
              }).join("")
            : '<p class="text-slate-500">0 backbar liquor rows in rehg-pos-core.</p>');
      } else if (which === "FOOD_DRY") {
        setImporterTab("FOOD_DRY");
        const combined = foodInventory.map(function(f) { return { tag: "FOOD", name: f.item_name, qty: f.on_hand_qty, uom: f.uom || "portion", cost: f.unit_cogs }; })
          .concat(dryGoodsInventory.map(function(d) { return { tag: "DRY/PKG", name: d.item_name, qty: d.on_hand_qty, uom: d.unit_type || "each", cost: d.unit_cogs }; }));
        box.innerHTML = '<div class="font-black text-emerald-400 mb-1">🥩📦 public.food_inventory + public.dry_goods_inventory (' + combined.length + ' SKUs)</div>' +
          (combined.length
            ? combined.map(function(x) {
                return '<div class="flex justify-between border-b border-slate-900 py-1"><span>[' + x.tag + '] ' + escHtml(x.name) + '</span><span class="text-emerald-300 font-bold">' + Number(x.qty || 0) + ' ' + escHtml(x.uom) + ' @ $' + Number(x.cost || 0).toFixed(4) + '</span></div>';
              }).join("")
            : '<p class="text-slate-500">0 food or dry-goods SKUs in rehg-pos-core.</p>');
      } else if (which === "MODIFIERS") {
        setImporterTab("MODS_STAFF");
        setImporterSubmode("MODIFIERS");
        box.innerHTML = '<div class="font-black text-purple-400 mb-1">🎛️ public.modifier_groups (' + modifierGroups.length + ' groups)</div>' +
          (modifierGroups.length
            ? modifierGroups.map(function(g) {
                const cnt = Array.isArray(g.options) ? g.options.length : 0;
                return '<div class="flex justify-between border-b border-slate-900 py-1"><span>' + escHtml(g.group_name) + '</span><span class="text-purple-300 font-bold">' + cnt + ' option(s)</span></div>';
              }).join("")
            : '<p class="text-slate-500">0 modifier groups in rehg-pos-core.</p>');
      } else {
        setImporterTab("MODS_STAFF");
        setImporterSubmode("STAFF");
        box.innerHTML = '<div class="font-black text-rose-400 mb-1">🪪 public.staff_users (' + staffList.length + ' profiles)</div>' +
          (staffList.length
            ? staffList.map(function(s) {
                return '<div class="flex justify-between border-b border-slate-900 py-1"><span>' + escHtml(s.full_name) + ' (' + escHtml(getNormalizedRole(s)) + ')</span><span class="text-amber-300 font-mono font-bold">PIN ' + escHtml(s.pin_code) + '</span></div>';
              }).join("")
            : '<p class="text-slate-500">0 staff profiles in rehg-pos-core.</p>');
      }
    }

    function setImporterTab(tab) {
      activeImporterTab = tab;
      parsedBulkRows = [];
      document.getElementById("bulk-preview-box").classList.add("hidden");

      ["MENU", "LIQUOR", "FOOD_DRY", "MODS_STAFF", "VENDOR_INVOICE"].forEach(function(t) {
        const b = document.getElementById("imp-tab-" + t);
        if (!b) return;
        const extraSpan = t === "VENDOR_INVOICE" ? "col-span-2 md:col-span-1 " : "";
        b.className = extraSpan + (t === tab
          ? "py-2 px-3 rounded-xl text-xs font-black bg-sky-500 text-slate-950"
          : "py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700");
      });

      const subWrap = document.getElementById("imp-submode-wrap");
      subWrap.classList.toggle("hidden", tab !== "MODS_STAFF");
      subWrap.classList.toggle("flex", tab === "MODS_STAFF");

      const vendorBar = document.getElementById("vendor-converter-bar");
      vendorBar.classList.toggle("hidden", tab !== "VENDOR_INVOICE");
      vendorBar.classList.toggle("flex", tab === "VENDOR_INVOICE");

      updateImporterHint();
    }

    function setImporterSubmode(sub) {
      activeImporterSubmode = sub;
      parsedBulkRows = [];
      document.getElementById("bulk-preview-box").classList.add("hidden");
      document.getElementById("imp-sub-MODIFIERS").className = sub === "MODIFIERS"
        ? "px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black"
        : "px-3 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-700 font-bold";
      document.getElementById("imp-sub-STAFF").className = sub === "STAFF"
        ? "px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black"
        : "px-3 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-700 font-bold";
      updateImporterHint();
    }

    function updateImporterHint() {
      const hint = document.getElementById("imp-columns-hint");
      const destPill = document.getElementById("imp-dest-pill");
      if (activeImporterTab === "MENU") {
        destPill.textContent = "🎯 Landing Table: public.menu_items";
        hint.textContent = "Columns: name, department (BAR/FOOD/VIP/OWNER_SKIN), category (SPIRITS/COCKTAILS/FOOD/VIP SERVICE/OWNER_SKIN), price, wholesale_cogs, priority, liquor_bottle_name, pour_oz, modifier_group";
      } else if (activeImporterTab === "LIQUOR") {
        destPill.textContent = "🎯 Landing Table: public.liquor_inventory";
        hint.textContent = "Columns: bottle_name, spirit_category, bottle_size_label (750ML / 1L / 1.75L), bottles_on_hand, par_bottles, bottle_wholesale_cost";
      } else if (activeImporterTab === "FOOD_DRY") {
        destPill.textContent = "🎯 Landing Tables: public.food_inventory + public.dry_goods_inventory";
        hint.textContent = "Columns: item_name, sku_code, vault_type (FOOD / DRY_GOODS), unit_type (portion/lb/each), on_hand_qty, par_level, unit_cogs";
      } else if (activeImporterTab === "VENDOR_INVOICE") {
        destPill.textContent = "🎯 Auto-Converts Pack/Size -> food_inventory / dry_goods_inventory / liquor_inventory";
        hint.textContent = "Vendor Invoice Columns: sku, item_description, pack_size (e.g. 6/10#, 4/5LB, 12/1L, 2000CT), cases_qty, case_price";
      } else if (activeImporterSubmode === "MODIFIERS") {
        destPill.textContent = "🎯 Landing Table: public.modifier_groups";
        hint.textContent = "Columns: group_name, department (BAR/FOOD/VIP), option_name, upcharge_price, extra_cogs, pour_mult (1 or 2), extra_ramekin (0 or 1)";
      } else {
        destPill.textContent = "🎯 Landing Table: public.staff_users";
        hint.textContent = "Columns: full_name, role_tier (Bartender/Server/Bottle Girl/Manager/Owner/Barback/Security/DJ/Promoter/Contractor), custom_title, pin_code, hourly_rate, phone";
      }
    }

    function downloadDedicatedCsvTemplate(kind) {
      let csv = "";
      let filename = "carbon_template.csv";
      if (kind === "LIQUOR_MENU") {
        setImporterTab("MENU");
        filename = "carbon_liquor_menu_template.csv";
        csv = "name,department,category,price,wholesale_cogs,priority,liquor_bottle_name,pour_oz,modifier_group\n";
      } else if (kind === "FOOD_MENU") {
        setImporterTab("MENU");
        filename = "carbon_food_menu_template.csv";
        csv = "name,department,category,price,wholesale_cogs,priority,liquor_bottle_name,pour_oz,modifier_group\n";
      } else if (kind === "MODIFIERS") {
        setImporterTab("MODS_STAFF");
        setImporterSubmode("MODIFIERS");
        filename = "carbon_modifiers_template.csv";
        csv = "group_name,department,option_name,upcharge_price,extra_cogs,pour_mult,extra_ramekin\n";
      }
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
    }

    function parseVendorPackSize(packStr) {
      const s = String(packStr || "1").toUpperCase().trim();
      let unitsPerCase = 1;
      let uom = "each";
      let bottleSizeLabel = "1L";
      let isLiquor = false;

      const slashMatch = s.match(/(\d+)\s*[\/X]\s*(\d+(?:\.\d+)?)\s*(LB|#|OZ|L|ML|CT|PK|EA)?/);
      const ctMatch = s.match(/(\d+)\s*(CT|EA|PCS|PK)/);

      if (slashMatch) {
        const count = parseFloat(slashMatch[1]) || 1;
        const inner = parseFloat(slashMatch[2]) || 1;
        const unit = slashMatch[3] || "";
        if (unit === "L" || unit === "ML") {
          isLiquor = true;
          unitsPerCase = count;
          uom = "bottle";
          bottleSizeLabel = (unit === "ML" && inner <= 800) ? "750ML" : (inner >= 1.5 && unit === "L" ? "1.75L" : "1L");
        } else if (unit === "LB" || unit === "#") {
          unitsPerCase = count * inner;
          uom = "lb";
        } else if (unit === "OZ") {
          unitsPerCase = count * inner;
          uom = "oz";
        } else {
          unitsPerCase = count * inner;
          uom = "each";
        }
      } else if (ctMatch) {
        unitsPerCase = parseFloat(ctMatch[1]) || 1;
        uom = "each";
      }
      return { unitsPerCase: Math.max(1, unitsPerCase), uom: uom, isLiquor: isLiquor, bottleSizeLabel: bottleSizeLabel };
    }
    // === END OF PART 10 ===
    function downloadBulkTemplate() {
      let csv = "";
      let filename = "carbon_blank_headers.csv";
      if (activeImporterTab === "MENU") {
        filename = "carbon_menu_headers.csv";
        csv = "name,department,category,price,wholesale_cogs,priority,liquor_bottle_name,pour_oz,modifier_group\n";
      } else if (activeImporterTab === "LIQUOR") {
        filename = "carbon_liquor_headers.csv";
        csv = "bottle_name,spirit_category,bottle_size_label,bottles_on_hand,par_bottles,bottle_wholesale_cost\n";
      } else if (activeImporterTab === "FOOD_DRY") {
        filename = "carbon_food_dry_goods_headers.csv";
        csv = "item_name,sku_code,vault_type,unit_type,on_hand_qty,par_level,unit_cogs\n";
      } else if (activeImporterTab === "VENDOR_INVOICE") {
        filename = "carbon_vendor_invoice_headers.csv";
        csv = "sku,item_description,pack_size,cases_qty,case_price\n";
      } else if (activeImporterSubmode === "MODIFIERS") {
        filename = "carbon_modifiers_headers.csv";
        csv = "group_name,department,option_name,upcharge_price,extra_cogs,pour_mult,extra_ramekin\n";
      } else {
        filename = "carbon_staff_headers.csv";
        csv = "full_name,role_tier,custom_title,pin_code,hourly_rate,phone\n";
      }

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
    }

    function handleBulkFileSelect(evt) {
      const file = evt.target.files && evt.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(e) {
        document.getElementById("bulk-paste-input").value = e.target.result || "";
        previewBulkImport();
      };
      reader.readAsText(file);
    }

    function parseUniversalTabularInput(raw) {
      const trimmed = (raw || "").trim();
      if (!trimmed) return [];

      if (trimmed.toLowerCase().indexOf("<table") !== -1 || trimmed.toLowerCase().indexOf("<tr") !== -1) {
        const doc = new DOMParser().parseFromString(trimmed, "text/html");
        const trs = Array.from(doc.querySelectorAll("tr"));
        const matrix = trs.map(function(tr) {
          return Array.from(tr.querySelectorAll("th,td")).map(function(c) { return c.textContent.trim(); });
        }).filter(function(r) { return r.length > 0; });
        return matrixToObjects(matrix);
      }

      const lines = trimmed.split(/\r?\n/).filter(function(l) { return l.trim().length > 0; });
      if (!lines.length) return [];

      let delimiter = ",";
      if (lines[0].indexOf("\t") !== -1) delimiter = "\t";
      else if (lines[0].indexOf("|") !== -1) delimiter = "|";
      else if (lines[0].indexOf(";") !== -1 && lines[0].indexOf(",") === -1) delimiter = ";";

      const matrix = lines.map(function(line) {
        if (delimiter === "," && line.indexOf(",") === -1 && /\s{2,}/.test(line)) {
          return line.split(/\s{2,}/).map(function(s) { return s.trim(); });
        }
        return splitDelimitedLine(line, delimiter);
      });
      return matrixToObjects(matrix);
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
      if (matrix.length < 2) return [];
      const headers = matrix[0].map(function(h) {
        return h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      });
      return matrix.slice(1).map(function(row) {
        const obj = {};
        headers.forEach(function(h, idx) { obj[h] = row[idx] !== undefined ? row[idx] : ""; });
        return obj;
      });
    }

    function previewBulkImport() {
      const raw = document.getElementById("bulk-paste-input").value;
      parsedBulkRows = parseUniversalTabularInput(raw);
      const box = document.getElementById("bulk-preview-box");
      box.classList.remove("hidden");

      if (!parsedBulkRows.length) {
        box.innerHTML = '<div class="text-rose-400 font-bold">No valid data rows detected. Include a header row + at least 1 data row.</div>';
        return;
      }

      const cols = Object.keys(parsedBulkRows[0]);
      const sample = parsedBulkRows.slice(0, 8);
      box.innerHTML =
        '<div class="text-emerald-400 font-black">✓ Parsed ' + parsedBulkRows.length + ' row(s) ready for ' + escHtml(document.getElementById("imp-dest-pill").textContent) + '</div>' +
        '<table class="w-full text-left border-collapse mt-2">' +
          '<thead><tr class="border-b border-slate-800 text-slate-400">' +
            cols.map(function(c) { return '<th class="py-1 pr-3 uppercase text-[10px]">' + escHtml(c) + '</th>'; }).join("") +
          '</tr></thead>' +
          '<tbody>' +
            sample.map(function(r) {
              return '<tr class="border-b border-slate-900 text-slate-200">' +
                cols.map(function(c) { return '<td class="py-1 pr-3">' + escHtml(r[c] || "") + '</td>'; }).join("") +
              '</tr>';
            }).join("") +
          '</tbody>' +
        '</table>';
    }

    async function commitBulkImport() {
      if (!parsedBulkRows.length) previewBulkImport();
      if (!parsedBulkRows.length) return;

      try {
        if (activeImporterTab === "MENU") {
          for (const r of parsedBulkRows) {
            const name = (r.name || r.item_name || "").trim();
            if (!name) continue;
            const cat = (r.category || r.department || "SPIRITS").toUpperCase();
            const ownerOnly = cat.indexOf("OWNER") !== -1 || String(r.department || "").toUpperCase() === "OWNER_SKIN";
            const isFood = !ownerOnly && ((r.department || "").toUpperCase() === "FOOD" || isFoodMenuItem({ category: cat, name: name }));
            const dept = ownerOnly ? "OWNER_SKIN" : (isFood ? "FOOD" : "BAR");
            const modGroupsArr = String(r.modifier_group || r.modifier_groups || "")
              .split(/[;|,]/)
              .map(function(x) { return x.trim(); })
              .filter(Boolean);
            const payload = {
              venue_id: VENUE_ID,
              name: name,
              department: dept,
              kds_station: isFood ? "KITCHEN" : "SERVICE_BAR",
              category: cat,
              price: parseFloat(String(r.price || r.retail_price || "0").replace(/[^0-9.-]/g, "")) || 0,
              wholesale_cogs: parseFloat(String(r.wholesale_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0,
              speed_screen_priority: parseInt(r.priority || "10", 10) || 10,
              liquor_bottle_name: r.liquor_bottle_name || "",
              pour_oz: isFood ? 0 : (parseFloat(r.pour_oz || "1.5") || 1.5),
              modifier_group_names: modGroupsArr
            };
            const existing = menuItems.find(function(m) { return String(m.name || "").toLowerCase() === name.toLowerCase(); });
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
            const bName = (r.bottle_name || r.name || "").trim();
            if (!bName) continue;
            const sizeLbl = (r.bottle_size_label || r.size || "1L").toUpperCase();
            const oz = sizeLbl === "750ML" ? 25.36 : (sizeLbl === "1.75L" ? 59.17 : 33.81);
            const btls = parseFloat(r.bottles_on_hand || "0") || 0;
            const { error } = await safeInsertWithColumnFallback("liquor_inventory", {
              venue_id: VENUE_ID,
              bottle_name: bName,
              spirit_category: (r.spirit_category || r.category || "SPIRITS").toUpperCase(),
              bottle_size_label: sizeLbl,
              bottle_size_oz: oz,
              bottles_on_hand: btls,
              total_oz_on_hand: Number((btls * oz).toFixed(2)),
              par_bottles: parseFloat(r.par_bottles || r.par || "0") || 0,
              bottle_wholesale_cost: parseFloat(String(r.bottle_wholesale_cost || r.cost || "0").replace(/[^0-9.-]/g, "")) || 0
            });
            if (error) throw error;
          }
        } else if (activeImporterTab === "FOOD_DRY") {
          for (const r of parsedBulkRows) {
            const nm = (r.item_name || r.name || "").trim();
            if (!nm) continue;
            const vType = (r.vault_type || r.category || "DRY_GOODS").toUpperCase();
            const qty = parseFloat(r.on_hand_qty || r.qty || "0") || 0;
            const par = parseFloat(r.par_level || r.par || "0") || 0;
            const cost = parseFloat(String(r.unit_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0;
            if (vType === "FOOD") {
              const { error } = await safeInsertWithColumnFallback("food_inventory", {
                venue_id: VENUE_ID,
                sku_code: (r.sku_code || "").trim(),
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
                sku_code: (r.sku_code || "").trim(),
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
          const forceVault = document.getElementById("vendor-target-vault").value;
          for (const r of parsedBulkRows) {
            const desc = (r.item_description || r.description || r.item_name || r.name || "").trim();
            if (!desc) continue;
            const sku = (r.sku || r.item_number || r.product_number || r.upc || "").trim();
            const packRaw = r.pack_size || r.pack || r.size || "1";
            const cases = Math.max(1, parseFloat(r.cases_qty || r.qty || "1") || 1);
            const casePrice = parseFloat(String(r.case_price || r.price || r.total || "0").replace(/[^0-9.-]/g, "")) || 0;
            const parsedPack = parseVendorPackSize(packRaw);
            const totalUnits = Number((cases * parsedPack.unitsPerCase).toFixed(2));
            const unitCost = Number((casePrice / parsedPack.unitsPerCase).toFixed(4));
            const descUpper = desc.toUpperCase();
            const looksDry = /CUP|LID|NAPKIN|STRAW|CLAMSHELL|CONTAINER|BAG|FOIL|GLOVE|UTENSIL|RAMEKIN|LINER/.test(descUpper);
            const route = forceVault !== "AUTO"
              ? forceVault
              : (parsedPack.isLiquor ? "LIQUOR" : (looksDry ? "DRY_GOODS" : "FOOD"));

            if (route === "LIQUOR") {
              const btlOz = parsedPack.bottleSizeLabel === "750ML" ? 25.36 : (parsedPack.bottleSizeLabel === "1.75L" ? 59.17 : 33.81);
              const { error } = await safeInsertWithColumnFallback("liquor_inventory", {
                venue_id: VENUE_ID,
                bottle_name: desc,
                spirit_category: "SPIRITS",
                bottle_size_label: parsedPack.bottleSizeLabel,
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
                unit_type: parsedPack.uom,
                on_hand_qty: totalUnits,
                par_level: Math.round(parsedPack.unitsPerCase * 0.25),
                unit_cogs: unitCost
              });
              if (error) throw error;
            } else {
              const { error } = await safeInsertWithColumnFallback("food_inventory", {
                venue_id: VENUE_ID,
                sku_code: sku,
                item_name: desc,
                category: "FOOD",
                uom: parsedPack.uom,
                on_hand_qty: totalUnits,
                par_level: Math.round(parsedPack.unitsPerCase * 0.25),
                unit_cogs: unitCost
              });
              if (error) throw error;
            }
          }
        } else if (activeImporterSubmode === "MODIFIERS") {
          const grouped = {};
          parsedBulkRows.forEach(function(r) {
            const gName = (r.group_name || r.modifier_group || "").trim();
            const oName = (r.option_name || r.modifier_name || r.name || "").trim();
            if (!gName || !oName) return;
            if (!grouped[gName]) grouped[gName] = { department: (r.department || "BAR").toUpperCase(), options: [] };
            grouped[gName].options.push({
              name: oName,
              price: parseFloat(String(r.upcharge_price || r.price_upcharge || r.price || "0").replace(/[^0-9.-]/g, "")) || 0,
              cogs: parseFloat(String(r.extra_cogs || r.cogs || "0").replace(/[^0-9.-]/g, "")) || 0,
              pour_mult: parseFloat(r.pour_mult || "1") || 1,
              extra_ramekin: parseInt(r.extra_ramekin || "0", 10) || 0
            });
          });
          for (const gName of Object.keys(grouped)) {
            const existingGroup = modifierGroups.find(function(mg) { return String(mg.group_name || "").toLowerCase() === gName.toLowerCase(); });
            if (existingGroup && existingGroup.id) {
              const mergedOptions = (Array.isArray(existingGroup.options) ? existingGroup.options : []).concat(grouped[gName].options);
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
            const tier = (r.role_tier || r.role || "Bartender").trim();
            const { error } = await safeInsertWithColumnFallback("staff_users", {
              venue_id: VENUE_ID,
              full_name: r.full_name.trim(),
              role: tier,
              role_tier: tier,
              custom_title: r.custom_title || "",
              pin_code: String(r.pin_code).trim(),
              hourly_rate: parseFloat(r.hourly_rate || "0") || 0,
              phone: (r.phone || "").trim(),
              is_active: true
            });
            if (error) throw error;
          }
        }

        document.getElementById("bulk-paste-input").value = "";
        document.getElementById("bulk-preview-box").classList.add("hidden");
        const count = parsedBulkRows.length;
        parsedBulkRows = [];
        await initCarbonOS();
        await rehydrateMenuAndModifiersLive();
        showCarbonToast("✅ Synced " + count + " row(s) cleanly & hydrated POS dropdowns/skin!", "ok");
      } catch (err) {
        showCarbonToast("Bulk sync error: " + (err.message || err), "error");
      }
    }
 updateVaultCounts();
      renderAdminStaffList();
      showCarbonToast("✅ Updated profile for " + full_name + "!", "ok");
    }

    async function toggleStaffActiveState() {
      if (!isCurrentUserMgmt()) return;
      const staffId = document.getElementById("edit-staff-id").value;
      const st = staffList.find(function(s) { return String(s.id) === String(staffId); });
      if (!st) return;
      const nextActive = (st.is_active === false || st.active === false) ? true : false;
      const { error } = await safeUpdateWithColumnFallback("staff_users", "id", staffId, { is_active: nextActive, active: nextActive });
      if (error) return showCarbonToast("Status toggle error: " + error.message, "error");
      closeEditStaffModal();
      staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
      updateVaultCounts();
      renderAdminStaffList();
      showCarbonToast((nextActive ? "✅ Reactivated " : "🔒 Deactivated ") + st.full_name, "ok");
    }
   <!-- VISIBLE BACK-END INVENTORY & MENU VAULT LANDING HUB -->
    <div class="titanium-panel rounded-2xl p-5 border border-emerald-500/30 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Owner / Manager Back-End Vault Landing</span>
          <h2 class="text-xl font-black text-white">🗄️ Live Venue Inventory, Menu, Modifiers & Staff Vault</h2>
          <p class="text-xs text-slate-400">Click any destination vault below to inspect live rows or jump directly to its bulk/manual importer</p>
        </div>
        <button onclick="initCarbonOS()" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white">↻ Sync Vault Counts</button>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <button onclick="openVaultInspector('MENU')" class="p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-sky-500/40 text-left transition">
          <div class="text-[10px] font-bold uppercase text-sky-400">Menu Items</div>
          <div id="vault-count-menu" class="text-xl font-black text-white mt-0.5">0</div>
          <div class="text-[10px] text-slate-400">menu_items</div>
        </button>
        <button onclick="openVaultInspector('LIQUOR')" class="p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-amber-500/40 text-left transition">
          <div class="text-[10px] font-bold uppercase text-amber-400">Liquor Vault</div>
          <div id="vault-count-liquor" class="text-xl font-black text-white mt-0.5">0</div>
          <div class="text-[10px] text-slate-400">liquor_inventory</div>
        </button>
        <button onclick="openVaultInspector('FOOD_DRY')" class="p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-emerald-500/40 text-left transition">
          <div class="text-[10px] font-bold uppercase text-emerald-400">Food & Dry Goods</div>
          <div id="vault-count-fooddry" class="text-xl font-black text-white mt-0.5">0</div>
          <div class="text-[10px] text-slate-400">food + dry_goods</div>
        </button>
        <button onclick="openVaultInspector('MODIFIERS')" class="p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-purple-500/40 text-left transition">
          <div class="text-[10px] font-bold uppercase text-purple-400">Modifier Groups</div>
          <div id="vault-count-mods" class="text-xl font-black text-white mt-0.5">0</div>
          <div class="text-[10px] text-slate-400">modifier_groups</div>
        </button>
        <button onclick="openVaultInspector('STAFF')" class="p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-rose-500/40 text-left transition col-span-2 sm:col-span-1">
          <div class="text-[10px] font-bold uppercase text-rose-400">Staff PINs</div>
          <div id="vault-count-staff" class="text-xl font-black text-white mt-0.5">0</div>
          <div class="text-[10px] text-slate-400">staff_users</div>
        </button>
      </div>

      <div id="vault-live-inspector" class="hidden rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-2 text-xs max-h-60 overflow-y-auto"></div>
    </div>
    <!-- 3 DEDICATED 1-CLICK CSV/EXCEL-READY TEMPLATES -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <button onclick="downloadDedicatedCsvTemplate('LIQUOR_MENU')" class="py-2 px-3 rounded-xl bg-sky-950/60 hover:bg-sky-900/60 border border-sky-500/40 text-sky-200 font-bold flex items-center justify-center gap-1.5 transition">
          ⬇️ Download Liquor Menu Template (.csv)
        </button>
        <button onclick="downloadDedicatedCsvTemplate('FOOD_MENU')" class="py-2 px-3 rounded-xl bg-amber-950/60 hover:bg-amber-900/60 border border-amber-500/40 text-amber-200 font-bold flex items-center justify-center gap-1.5 transition">
          ⬇️ Download Food Menu Template (.csv)
        </button>
        <button onclick="downloadDedicatedCsvTemplate('MODIFIERS')" class="py-2 px-3 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-500/40 text-purple-200 font-bold flex items-center justify-center gap-1.5 transition">
          ⬇️ Download Modifiers Template (.csv)
        </button>
      </div>

      <div class="grid grid-cols-2 md:grid-cols-5 gap-2">
        <button onclick="setImporterTab('MENU')" id="imp-tab-MENU" class="py-2 px-3 rounded-xl text-xs font-black bg-sky-500 text-slate-950">1. Menu Items + COGS</button>
        <button onclick="setImporterTab('LIQUOR')" id="imp-tab-LIQUOR" class="py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700">2. Liquor Vault</button>
        <button onclick="setImporterTab('FOOD_DRY')" id="imp-tab-FOOD_DRY" class="py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700">3. Food & Dry Goods</button>
        <button onclick="setImporterTab('MODS_STAFF')" id="imp-tab-MODS_STAFF" class="py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-slate-300 border border-slate-700">4. Modifiers & Staff PINs</button>
        <button onclick="setImporterTab('VENDOR_INVOICE')" id="imp-tab-VENDOR_INVOICE" class="col-span-2 md:col-span-1 py-2 px-3 rounded-xl text-xs font-bold bg-slate-900 text-amber-300 border border-amber-500/40">5. 🚚 Vendor Invoice</button>
      </div>

      <div id="imp-submode-wrap" class="hidden flex-wrap items-center gap-3 text-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
        <span class="text-slate-400 font-bold">Target Sub-Vault:</span>
        <button onclick="setImporterSubmode('MODIFIERS')" id="imp-sub-MODIFIERS" class="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black">🎛️ Modifier Groups</button>
        <button onclick="setImporterSubmode('STAFF')" id="imp-sub-STAFF" class="px-3 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-700 font-bold">👥 Staff Roster & PINs</button>
      </div>
 // =========================================================================
    // MULTI-MODIFIER BUILDER (EXPLICIT UPCHARGE $), MENU HYDRATION & STAFF EDIT
    // =========================================================================
    function parseInlineModifiersText(txt) {
      return String(txt || "").split(",").map(function(part) {
        const clean = part.trim();
        if (!clean) return null;
        const pieces = clean.split(":");
        return {
          name: pieces[0].trim(),
          price: parseFloat(pieces[1] || "0") || 0,
          cogs: parseFloat(pieces[2] || "0") || 0,
          pour_mult: pieces[0].toUpperCase().indexOf("DOUBLE") !== -1 ? 2 : 1
        };
      }).filter(Boolean);
    }

    function formatInlineModifiersText(arr) {
      if (!Array.isArray(arr) || !arr.length) return "";
      return arr.map(function(o) {
        return o.name + ":" + Number(o.price || 0).toFixed(2) + (Number(o.cogs || 0) > 0 ? (":" + Number(o.cogs || 0).toFixed(2)) : "");
      }).join(", ");
    }

    function getSelectedMultiValues(selectEl) {
      if (!selectEl) return [];
      const vals = Array.from(selectEl.selectedOptions || []).map(function(o) { return o.value; }).filter(Boolean);
      if (vals.includes("NONE")) return ["NONE"];
      return vals.filter(function(v) { return v !== "AUTO"; });
    }

    function setSelectedMultiValues(selectEl, valuesArr) {
      if (!selectEl) return;
      const targets = (Array.isArray(valuesArr) && valuesArr.length) ? valuesArr.map(String) : ["AUTO"];
      Array.from(selectEl.options || []).forEach(function(opt) {
        opt.selected = targets.some(function(t) { return t.toLowerCase() === String(opt.value).toLowerCase(); });
      });
    }

    function refreshModifierDropdowns() {
      const optsHtml = '<option value="AUTO" selected>Auto-Match Category Modifier Group</option>' +
        modifierGroups.map(function(g) {
          const cnt = Array.isArray(g.options) ? g.options.length : 0;
          return '<option value="' + escHtml(g.group_name) + '">' + escHtml(g.group_name) + " (" + cnt + ' opts)</option>';
        }).join("") +
        '<option value="NONE">No Modifier Popup</option>';

      const addSel = document.getElementById("add-item-modgroup");
      const editSel = document.getElementById("modal-edit-modgroup");
      if (addSel) addSel.innerHTML = optsHtml;
      if (editSel) editSel.innerHTML = optsHtml;

      const targetItemSel = document.getElementById("manual-mod-target-item");
      if (targetItemSel) {
        targetItemSel.innerHTML = '<option value="">Attach to Category (All Matching Items)</option>' +
          menuItems.map(function(m) {
            return '<option value="' + m.id + '">Single Item: ' + escHtml(m.name) + '</option>';
          }).join("");
      }
    }

    function appendModifierOptionRow() {
      const nm = (document.getElementById("mod-opt-builder-name").value || "").trim();
      const up = parseFloat(document.getElementById("mod-opt-builder-price").value || "0") || 0;
      const cg = parseFloat(document.getElementById("mod-opt-builder-cogs").value || "0") || 0;
      if (!nm) return showCarbonToast("Enter an Option Name before clicking + Add.", "warn");
      const area = document.getElementById("manual-mod-options-text");
      const cur = (area.value || "").trim();
      const nextLine = nm + ", " + up.toFixed(2) + ", " + cg.toFixed(2);
      area.value = cur ? (cur + "\n" + nextLine) : nextLine;
      document.getElementById("mod-opt-builder-name").value = "";
      document.getElementById("mod-opt-builder-price").value = "";
      document.getElementById("mod-opt-builder-cogs").value = "";
    }

    function resetModifierGroupBuilder() {
      document.getElementById("manual-mod-edit-id").value = "";
      document.getElementById("manual-mod-group-name").value = "";
      document.getElementById("manual-mod-options-text").value = "";
      document.getElementById("save-mod-group-btn").textContent = "Save & Attach Modifier Group";
    }

    function loadModifierGroupForEdit(groupId) {
      const grp = modifierGroups.find(function(g) { return String(g.id) === String(groupId); });
      if (!grp) return;
      document.getElementById("manual-mod-edit-id").value = grp.id;
      document.getElementById("manual-mod-group-name").value = grp.group_name || "";
      document.getElementById("manual-mod-dept").value = String(grp.department || grp.applies_to_category || "FOOD").toUpperCase();
      document.getElementById("manual-mod-target-item").value = grp.applies_to_item_id || "";
      document.getElementById("manual-mod-options-text").value = (Array.isArray(grp.options) ? grp.options : []).map(function(o) {
        return o.name + ", " + Number(o.price || 0).toFixed(2) + ", " + Number(o.cogs || 0).toFixed(2);
      }).join("\n");
      document.getElementById("save-mod-group-btn").textContent = "💾 Update Modifier Group";
    }

    function renderAdminModifierGroupsList() {
      const box = document.getElementById("admin-modifier-groups-list");
      if (!box) return;
      if (!modifierGroups.length) {
        box.innerHTML = '<div class="text-slate-500">0 modifier groups saved yet.</div>';
        return;
      }
      box.innerHTML = modifierGroups.map(function(g) {
        const cnt = Array.isArray(g.options) ? g.options.length : 0;
        return '<div class="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1">' +
          '<span class="text-slate-200 font-bold truncate">' + escHtml(g.group_name) + ' <em class="text-slate-500">(' + cnt + ')</em></span>' +
          '<button type="button" onclick="loadModifierGroupForEdit(\'' + g.id + '\')" class="text-purple-300 hover:text-white font-black">✏️ Edit</button>' +
        '</div>';
      }).join("");
    }

    async function saveManualModifierGroup() {
      if (!isCurrentUserMgmt()) return showCarbonToast("Manager / Owner access required.", "error");
      const editId = document.getElementById("manual-mod-edit-id").value;
      const groupName = document.getElementById("manual-mod-group-name").value.trim();
      const dept = document.getElementById("manual-mod-dept").value;
      const targetItemId = document.getElementById("manual-mod-target-item").value;
      const rawLines = document.getElementById("manual-mod-options-text").value.trim();

      if (!groupName || !rawLines) return showCarbonToast("Enter Modifier Group Name and at least 1 option line.", "warn");

      const options = rawLines.split(/\r?\n/).map(function(ln) {
        const p = ln.split(",").map(function(x) { return x.trim(); });
        if (!p[0]) return null;
        return {
          name: p[0],
          price: parseFloat(p[1] || "0") || 0,
          cogs: parseFloat(p[2] || "0") || 0,
          pour_mult: p[0].toUpperCase().indexOf("DOUBLE") !== -1 ? 2 : 1
        };
      }).filter(Boolean);

      const payload = {
        venue_id: VENUE_ID,
        group_name: groupName,
        department: dept,
        applies_to_category: dept,
        applies_to_item_id: targetItemId || null,
        options: options
      };

      if (editId) {
        const { error } = await safeUpdateWithColumnFallback("modifier_groups", "id", editId, payload);
        if (error) return showCarbonToast("Modifier update error: " + error.message, "error");
      } else {
        const { error } = await safeInsertWithColumnFallback("modifier_groups", payload);
        if (error) return showCarbonToast("Modifier save error: " + error.message, "error");
      }

      if (targetItemId) {
        const targetItem = menuItems.find(function(m) { return String(m.id) === String(targetItemId); });
        const curGroups = (targetItem && Array.isArray(targetItem.modifier_group_names)) ? targetItem.modifier_group_names.slice() : [];
        if (!curGroups.includes(groupName)) curGroups.push(groupName);
        await safeUpdateWithColumnFallback("menu_items", "id", targetItemId, { modifier_group_names: curGroups });
      }

      resetModifierGroupBuilder();
      await rehydrateMenuAndModifiersLive();
      showCarbonToast("✅ Modifier Group '" + groupName + "' saved & synced to dropdowns!", "ok");
    }

    function update86Ticker() {
      const out = menuItems.filter(function(m) { return m.is_86d; }).map(function(m) { return m.name; });
      document.getElementById("eighty-six-ticker").textContent = out.length ? out.join(" • ") : "All items in stock";
    }

    function renderAdminMenuList() {
      const list = document.getElementById("admin-menu-list");
      if (!list) return;
      if (!menuItems.length) {
        list.innerHTML = '<div class="text-xs text-slate-500 py-4 text-center">0 menu items provisioned for this venue_id. Use Quick-Add or Bulk Import above.</div>';
        return;
      }
      list.innerHTML = "";
      menuItems.forEach(function(item) {
        const isFood = isFoodMenuItem(item);
        const modTags = Array.isArray(item.modifier_group_names) && item.modifier_group_names.length ? (" • Mods: " + item.modifier_group_names.join("+")) : "";
        const row = document.createElement("div");
        row.className = "flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 px-4 py-3 rounded-xl text-xs";
        row.innerHTML =
          '<div>' +
            '<span class="font-black text-white text-sm">' + escHtml(item.name) + '</span>' +
            '<span class="ml-2 px-2 py-0.5 rounded bg-slate-900 text-slate-400 text-[10px] font-bold uppercase">' +
              (isOwnerSkinMenuItem(item) ? "👑 OWNER SKIN" : (isFood ? "FOOD → KITCHEN KDS" : "BAR → SERVICE BAR KDS")) + " • " + escHtml(item.category || "") + escHtml(modTags) +
            '</span>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<label class="text-slate-400">Price:</label>' +
            '<input id="edit-price-' + item.id + '" type="number" step="0.01" value="' + Number(item.price || 0).toFixed(2) + '" class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-emerald-400 font-bold" />' +
            '<label class="text-slate-400">COGS:</label>' +
            '<input id="edit-cogs-' + item.id + '" type="number" step="0.01" value="' + Number(item.wholesale_cogs || 0).toFixed(2) + '" class="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-amber-300 font-bold" />' +
            '<button onclick="saveMenuItemEdits(\'' + item.id + '\')" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black">Quick Save</button>' +
            '<button onclick="openEditMenuItemModal(\'' + item.id + '\')" class="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 font-black">✏️ Edit</button>' +
            '<button onclick="toggle86Status(\'' + item.id + '\', ' + (!item.is_86d) + ')" class="px-3 py-1.5 rounded-lg font-bold ' + (item.is_86d ? "bg-rose-500 text-white" : "bg-slate-800 text-slate-300") + '">' +
              (item.is_86d ? "86D (Restore)" : "In Stock (86)") +
            '</button>' +
          '<button onclick="deleteMenuItem(\'' + item.id + '\')" class="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 font-black">🗑️ Delete</button>' +
          '</div>';
        list.appendChild(row);
      });
    }
  async function commitFullMenuItemEdit() {
      if (!isCurrentUserMgmt()) return;
      const itemId = document.getElementById("modal-edit-id").value;
      const name = document.getElementById("modal-edit-name").value.trim();
      const cat = document.getElementById("modal-edit-cat").value;
      const selectedMods = getSelectedMultiValues(document.getElementById("modal-edit-modgroup"));
      const price = parseFloat(document.getElementById("modal-edit-price").value || "0") || 0;
      const wholesale_cogs = parseFloat(document.getElementById("modal-edit-cogs").value || "0") || 0;
      const ownerOnly = cat === "OWNER_SKIN";
      const isFood = !ownerOnly && (cat === "FOOD" || cat === "KITCHEN");
      const pour_oz = isFood ? 0 : (parseFloat(document.getElementById("modal-edit-pour").value || "1.5") || 0);
      const liquor_bottle_name = document.getElementById("modal-edit-bottle").value.trim();
      const custom_modifiers = parseInlineModifiersText(document.getElementById("modal-edit-custom-mods").value);

      async function createMenuItem() {
      if (!isCurrentUserMgmt()) return showCarbonToast("Owner / Manager required.", "error");
      const name = document.getElementById("add-item-name").value.trim();
      const category = document.getElementById("add-item-cat").value;
      const selectedMods = getSelectedMultiValues(document.getElementById("add-item-modgroup"));
      const price = parseFloat(document.getElementById("add-item-price").value || "0") || 0;
      const wholesale_cogs = parseFloat(document.getElementById("add-item-cogs").value || "0") || 0;
      const bottleName = document.getElementById("add-item-bottle").value.trim();
      const pourInput = parseFloat(document.getElementById("add-item-pour").value || "0") || 0;
      const speed_screen_priority = parseInt(document.getElementById("add-item-priority").value || "10", 10) || 10;
      const customMods = parseInlineModifiersText(document.getElementById("add-item-custom-mods").value);
        function openEditMenuItemModal(itemId) {
      if (!isCurrentUserMgmt()) return showCarbonToast("🔒 Owner / Manager permission required to edit menu items.", "error");
      const item = menuItems.find(function(m) { return String(m.id) === String(itemId); });
      if (!item) return;
      refreshModifierDropdowns();
      document.getElementById("modal-edit-id").value = item.id;
      document.getElementById("modal-edit-name").value = item.name || "";
      document.getElementById("modal-edit-cat").value = isOwnerSkinMenuItem(item) ? "OWNER_SKIN" : (isFoodMenuItem(item) ? "FOOD" : (item.category || "SPIRITS"));
      setSelectedMultiValues(document.getElementById("modal-edit-modgroup"), item.modifier_group_names);
      document.getElementById("modal-edit-price").value = Number(item.price || 0).toFixed(2);
      document.getElementById("modal-edit-cogs").value = Number(item.wholesale_cogs || 0).toFixed(2);
      document.getElementById("modal-edit-pour").value = Number(item.pour_oz || 0);
      document.getElementById("modal-edit-bottle").value = item.liquor_bottle_name || "";
      document.getElementById("modal-edit-custom-mods").value = formatInlineModifiersText(item.custom_modifiers);
      document.getElementById("edit-menu-item-modal").classList.remove("hidden");
    }
        <!-- EXPLICIT SINGLE OPTION BUILDER ROW (NAME + PRICE UPCHARGE $ + COGS $) -->
          <div class="rounded-xl bg-slate-950 border border-purple-500/40 p-2.5 space-y-2">
            <div class="text-[10px] font-black uppercase text-purple-300">Add Option with Explicit Price Upcharge ($)</div>
            <div class="grid grid-cols-12 gap-1.5">
              <input id="mod-opt-builder-name" type="text" placeholder="Option Name" class="col-span-5 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white" />
              <input id="mod-opt-builder-price" type="number" min="0" step="0.01" placeholder="Upcharge $" class="col-span-3 bg-slate-900 border border-emerald-500/40 rounded px-2 py-1.5 text-emerald-300 font-bold" />
              <input id="mod-opt-builder-cogs" type="number" min="0" step="0.01" placeholder="COGS $" class="col-span-2 bg-slate-900 border border-slate-700 rounded px-1.5 py-1.5 text-amber-300" />
              <button type="button" onclick="appendModifierOptionRow()" class="col-span-2 rounded bg-purple-500 hover:bg-purple-400 text-slate-950 font-black">+ Add</button>
            </div>
          </div>
          <textarea id="manual-mod-options-text" rows="3" placeholder="One option per line: Name, Price Upcharge $, Extra COGS $
Medium Rare, 0.00, 0.00
Add Lobster Tail, 14.00, 4.80" class="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-white font-mono text-[11px]"></textarea>
        </div>
        <button id="save-mod-group-btn" onclick="saveManualModifierGroup()" class="w-full py-2.5 rounded-xl bg-purple-500 hover:bg-purple-400 text-slate-950 font-black text-xs uppercase">Save & Attach Modifier Group</button>
        <div id="admin-modifier-groups-list" class="space-y-1 max-h-28 overflow-y-auto pt-1 text-[11px]"></div>
      </div>
           <!-- MANUAL MODIFIER GROUP BUILDER WITH EXPLICIT PRICE UPCHARGE ($) + OPTIONAL COGS ($) BUILDER -->
      <div class="titanium-panel rounded-2xl p-5 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-black uppercase tracking-wider text-purple-400">🎛️ Manual Modifier Builder</h3>
          <button type="button" onclick="resetModifierGroupBuilder()" class="text-[10px] font-bold text-slate-400 hover:text-white">Reset</button>
        </div>
        <input type="hidden" id="manual-mod-edit-id" value="" />
        <div class="space-y-2 text-xs">
          <input id="manual-mod-group-name" type="text" placeholder="Group Name (e.g. Wing Styles / Steak Add-Ons)" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" />
          <div class="grid grid-cols-2 gap-2">
            <select id="manual-mod-dept" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white">
              <option value="FOOD">Applies to: FOOD</option>
              <option value="BAR">Applies to: BAR</option>
              <option value="VIP">Applies to: VIP</option>
              <option value="ALL">Applies to: ALL</option>
            </select>
            <select id="manual-mod-target-item" class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white">
              <option value="">Attach to Category (Or Pick Single Item)</option>
            </select>
          </div>
         async function toggle86Status(itemId, newState) {
      const { error } = await safeUpdateWithColumnFallback("menu_items", "id", itemId, { is_86d: newState });
      if (error) return showCarbonToast("Error toggling 86 status: " + error.message, "error");
      const target = menuItems.find(function(m) { return String(m.id) === String(itemId); });
      if (target) target.is_86d = newState;
      update86Ticker();
      renderAdminMenuList();
      renderMenuGrid();
    }
      await loadOpenTabs();
      renderMenuGrid();
      renderAdminMenuList();
      renderAdminStaffList();
      renderTicket();
      switchTab("terminal");
    }
      function renderAdminStaffList() {
      const box = document.getElementById("admin-staff-list");
      if (!box) return;
      if (!staffList.length) {
        box.innerHTML = '<div class="col-span-full text-xs text-slate-500 py-3">0 staff profiles provisioned in staff_users.</div>';
        return;
      }
      box.innerHTML = staffList.map(function(s) {
        const inactive = s.is_active === false || s.active === false;
        return '<div class="flex flex-wrap items-center justify-between gap-2 bg-slate-950 border ' + (inactive ? "border-rose-900/50 opacity-60" : "border-slate-800") + ' px-3.5 py-2.5 rounded-xl">' +
          '<div>' +
           
          '<div class="flex items-center gap-2">' +
            '<span class="px-2.5 py-1 rounded-lg bg-slate-900 border border-amber-500/40 text-amber-300 font-mono font-black">PIN: ' + escHtml(s.pin_code) + '</span>' +
            '<button onclick="openEditStaffModal(\'' + s.id + '\')" class="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 font-black">✏️ Edit</button>' +
          '</div>' +
        '</div>';
      }).join("");
    }
         const { error } = await safeUpdateWithColumnFallback("staff_users", "id", staffId, updates);
      if (error) return showCarbonToast("Staff update error: " + error.message, "error");

      closeEditStaffModal();
      staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
      if (currentUser && String(currentUser.id) === String(staffId)) {
        currentUser = Object.assign({}, currentUser, updates);
        document.getElementById("staff-name-display").textContent = currentUser.full_name;
        document.getElementById("staff-role-display").textContent = role_tier + (custom_title ? " • " + custom_title : "");
      }
         staffList = await fetchScopedOrFallback("staff_users", null, true, 300);
      updateVaultCounts();
      renderAdminStaffList();
      document.getElementById("add-staff-name").value = "";
      document.getElementById("add-staff-title").value = "";
      document.getElementById("add-staff-pin").value = "";
      document.getElementById("add-staff-phone").value = "";
      showCarbonToast("✅ " + full_name + " (" + role_tier + ") activated with PIN " + pin_code + "!", "ok");
    }

    const _c4OrigOpenEditItem = openEditMenuItemModal;
    openEditMenuItemModal = function(itemId) {
      _c4OrigOpenEditItem(itemId);
      const item = menuItems.find(function(m) { return String(m.id) === String(itemId); });
      if (!item) return;
      const catSel = document.getElementById("modal-edit-cat");
      const rawCat = String(item.category || "").toUpperCase();
      if (catSel && (rawCat === "NA_BEV" || rawCat === "KITCHEN")) catSel.value = rawCat;
      syncSubCatOptionsForForm("modal-edit-cat", "modal-edit-subcat", String(item.subcategory || item.subgroup_name || "").toUpperCase());
    };
    const _c4OrigCommitEditItem = commitFullMenuItemEdit;
    commitFullMenuItemEdit = async function() {
      const itemId = (document.getElementById("modal-edit-id") || {}).value;
      const catVal = String((document.getElementById("modal-edit-cat") || {}).value || "").trim().toUpperCase();
      const subVal = String((document.getElementById("modal-edit-subcat") || {}).value || "").trim().toUpperCase();
      const res = await _c4OrigCommitEditItem();
      if (itemId) {
        const patch = { subcategory: subVal || catVal, subgroup_name: subVal || catVal };
        if (catVal === "NA_BEV") { patch.category = "NA_BEV"; patch.pour_oz = 0; patch.department = "BAR"; }
        await safeUpdateWithColumnFallback("menu_items", "id", itemId, patch);
        await rehydrateMenuAndModifiersLive();
      }
      return res;
    };
  </div>
      <button onclick="commitFullMenuItemEdit()" class="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase">💾 Save Changes & Hydrate POS Skin</button>
    </div>
  </div>

    async function saveMenuItemEdits(itemId) {
      if (!isCurrentUserMgmt()) return showCarbonToast("Owner / Manager required.", "error");
      const price = parseFloat(document.getElementById("edit-price-" + itemId).value || "0");
      const wholesale_cogs = parseFloat(document.getElementById("edit-cogs-" + itemId).value || "0");
      const { error } = await safeUpdateWithColumnFallback("menu_items", "id", itemId, { price: price, wholesale_cogs: wholesale_cogs });
      if (error) return showCarbonToast("Error saving item: " + error.message, "error");
      await rehydrateMenuAndModifiersLive();
      showCarbonToast("✅ Menu item price & COGS updated!", "ok");
    }
div class="grid grid-cols-2 gap-2 pt-1">
        <button id="edit-staff-toggle-active-btn" onclick="toggleStaffActiveState()" class="py-2.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 font-bold text-xs uppercase">Deactivate PIN</button>
        <button onclick="commitStaffMemberEdit()" class="py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase">💾 Save Changes</button>
      </div>
  
    async function updateDailySpecial() {
      const text = document.getElementById("new-special-input").value;
      const { error } = await safeUpdateWithColumnFallback("venues", "id", VENUE_ID, { daily_special_text: text });
      if (error) return showCarbonToast("Error updating special: " + error.message, "error");
      document.getElementById("daily-special-banner").textContent = text;
      showCarbonToast("✅ Daily Special updated across all Carbon Terminals!", "ok");
    }
   <!-- EDIT MENU ITEMS & FRONTLINE 86 BOARD -->
    <div class="titanium-panel rounded-2xl p-6 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 class="text-xl font-black text-white">✏️ Manager Menu Editor, Modifiers & Frontline 86 Board</h2>
          <p class="text-xs text-slate-400">Owner/Manager gated `✏️ Edit` modal updates category, KDS routing, multi-modifiers, price, COGS & 86 status live</p>
        </div>
        <div class="flex items-center gap-2">
          <input id="new-special-input" type="text" placeholder="Update Daily Special banner..." class="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white w-64" />
          <button onclick="updateDailySpecial()" class="px-3 py-2 rounded-lg bg-rehg-gold text-slate-950 font-bold text-xs">Update Special</button>
        </div>
      </div>
      <div id="admin-menu-list" class="space-y-2"></div>
    </div>
   const _c4OrigCreateItem = createMenuItem;
    createMenuItem = async function() {
      const addedName = String((document.getElementById("add-item-name") || {}).value || "").trim().toLowerCase();
      const catVal = String((document.getElementById("add-item-cat") || {}).value || "").trim().toUpperCase();
      const subVal = String((document.getElementById("add-item-subcat") || {}).value || "").trim().toUpperCase();
      const res = await _c4OrigCreateItem();
      if (addedName) {
        const match = menuItems.slice().reverse().find(function(m) { return String(m.name || "").trim().toLowerCase() === addedName; });
        if (match && match.id) {
          const patch = { subcategory: subVal || catVal, subgroup_name: subVal || catVal };
          if (catVal === "NA_BEV") { patch.category = "NA_BEV"; patch.pour_oz = 0; patch.department = "BAR"; }
          await safeUpdateWithColumnFallback("menu_items", "id", match.id, patch);
          await rehydrateMenuAndModifiersLive();
        }
      }
      return res;
    };
 </div>
        <button onclick="createMenuItem()" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase">Save Item & Hydrate POS Skin</button>
      </div>
   <button onclick="createStaffMember()" class="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase">Save Profile & Activate PIN</button>
      </div>
    </div>
  async function createStaffMember() {
      if (!isCurrentUserMgmt()) return showCarbonToast("Owner / Manager required.", "error");
      const full_name = document.getElementById("add-staff-name").value.trim();
      const custom_title = document.getElementById("add-staff-title").value.trim();
      const role_tier = document.getElementById("add-staff-tier").value;
      const pin_code = document.getElementById("add-staff-pin").value.trim();
      const hourly_rate = parseFloat(document.getElementById("add-staff-rate").value || "0") || 0;
      const phone = document.getElementById("add-staff-phone").value.trim();

      if (!full_name || pin_code.length !== 4) return showCarbonToast("Enter full name and a 4-digit PIN.", "warn");
      if (staffList.some(function(s) { return String(s.pin_code) === String(pin_code); })) return showCarbonToast("That 4-digit PIN is already assigned.", "warn");

      const { error } = await safeInsertWithColumnFallback("staff_users", {
        venue_id: VENUE_ID,
        full_name: full_name,
        role: role_tier,
        role_tier: role_tier,
        custom_title: custom_title,
        pin_code: pin_code,
        hourly_rate: hourly_rate,
        phone: phone,
        is_active: true
      });
      if (error) return showCarbonToast("Error adding employee: " + error.message, "error");
    const res = await _cp2OrigVerifyPin(cleanPin);
      if (cleanPin === "1985") {
        mountInstallerStudioPanel();
        syncInstallerStudioVisibility();
        switchTab("engines");
      }
      return res;
    };
  async function mountInstallerStudioPanel() {
      const enginesView = document.getElementById("view-engines");
      const wipePanel = document.getElementById("slice1-wipe-cutover-panel");
      if (!enginesView || !wipePanel || document.getElementById("carbon-installer-studio-card")) return;

      const card = document.createElement("div");
      card.id = "carbon-installer-studio-card";
      card.className = "hidden titanium-panel rounded-2xl p-6 border-2 border-emerald-500/60 space-y-5";
      card.innerHTML =
        '<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">' +
          '<div>' +
            '<span class="px-2.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[10px] font-black uppercase">🛠️ REHG Installer Studio (PIN 1985)</span>' +
            '<h3 class="text-xl font-black text-white mt-1">Venue Profile Builder, Brand Logo, EOD Purge & Upgrade Entitlements</h3>' +
            '<p class="text-xs text-slate-400">Multi-tenant provisioning — zero hardcoded venue skins. Hidden from floor staff & managers.</p>' +
          '</div>' +
          '<button type="button" onclick="saveInstallerVenueStudio()" class="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase shadow-lg">💾 Save Full Venue Setup</button>' +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs bg-slate-950 border border-slate-800 rounded-xl p-3.5">' +
          '<div><label class="block text-[10px] font-bold uppercase text-sky-400 mb-1">Switch Existing Venue</label><select id="inst-venue-picker" onchange="switchInstallerVenueSelect(this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold"></select></div>' +
          '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">New Client Slug (e.g. ELEVEN11_ATL)</label><input id="inst-new-slug" type="text" placeholder="VENUE_SLUG" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono uppercase font-bold" /></div>' +
          '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">New Client Display Name</label><input id="inst-new-name" type="text" placeholder="Client Lounge Name" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /></div>' +
          '<div class="flex items-end"><button type="button" onclick="createAndSwitchClientVenue()" class="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black uppercase">➕ Create & Switch Venue</button></div>' +
        '</div>' +
        '<div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">' +
          '<div><label class="block text-[10px] font-bold uppercase text-slate-400 mb-1">Active Venue Display Name</label><input id="inst-venue-name" type="text" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" /></div>' +
          '<div><label class="block text-[10px] font-bold uppercase text-rose-400 mb-1">Daily Closed-Check Purge Time</label><div class="flex gap-1.5"><input id="inst-purge-time" type="time" value="05:00" class="no-touch-kb flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold" /><button type="button" onclick="runScheduledVenueEodPurge(true)" class="px-2.5 py-2 rounded-lg bg-rose-500/20 border border-rose-500/50 text-rose-300 font-black">🧹 Purge Now</button></div></div>' +
          '<div><label class="block text-[10px] font-bold uppercase text-emerald-400 mb-1">Guardrails: Bar % / Food %</label><div class="grid grid-cols-2 gap-1.5"><input id="inst-bar-target" type="number" step="0.5" value="14" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /><input id="inst-food-target" type="number" step="0.5" value="22" class="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-bold" /></div></div>' +
          '<div><label class="block text-[10px] font-bold uppercase text-sky-400 mb-1">Bind This Screen Station</label><select id="inst-station-bind" onchange="setTerminalStationId(this.value);document.getElementById(\'terminal-station-select\').value=this.value;" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"><option value="MAIN_BAR_WELL_1">Main Bar Well #1</option><option value="MAIN_BAR_WELL_2">Main Bar Well #2</option><option value="SERVICE_VIP_WELL">Service & VIP Well</option><option value="FLOOR_POS_1">Floor Dining POS #1</option><option value="PATIO_BAR">Patio Express Bar</option><option value="KITCHEN_KDS_DISPLAY">🍳 Kitchen KDS Screen (BOH)</option><option value="SERVICE_BAR_KDS_DISPLAY">🍸 Service Bar KDS Screen</option></select></div>' +
        '</div>' +
        '<div class="space-y-2 text-xs">' +
          '<div class="text-[10px] font-black uppercase tracking-wider rehg-gold">Paid Upgrade & Cartridge Entitlements (`public.venue_entitlements`)</div>' +
          '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-bar" class="w-4 h-4 accent-amber-400" /><span class="font-bold text-amber-300">🟡 Carbon Bar</span></label>' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-kitchen" class="w-4 h-4 accent-emerald-400" /><span class="font-bold text-emerald-300">🟢 Carbon Kitchen</span></label>' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-loss" class="w-4 h-4 accent-rose-400" /><span class="font-bold text-rose-300">🔴 Carbon Loss</span></label>' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-feeder" class="w-4 h-4 accent-sky-400" /><span class="font-bold text-sky-300">🔵 Feeder + 2D Map</span></label>' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-portal" class="w-4 h-4 accent-yellow-400" /><span class="font-bold rehg-gold">👑 Sovereign Portal</span></label>' +
            '<label class="flex items-center gap-2 rounded-xl bg-slate-950 border border-slate-800 p-2.5 cursor-pointer"><input type="checkbox" id="inst-ent-push" class="w-4 h-4 accent-teal-400" /><span class="font-bold text-teal-300">📱 Shift Push</span></label>' +
          '</div>' +
        '</div>' +
        '</div>' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-950 border border-amber-500/30 rounded-xl p-3">' +
          '<label class="flex items-center justify-between gap-2 cursor-pointer font-bold text-rose-300">' +
            '<span>🔓 Staff Access: No Sale / Drawer</span>' +
            '<input type="checkbox" id="inst-lock-nosale" checked class="w-4 h-4 accent-emerald-400" />' +
          '</label>' +
          '<label class="flex items-center justify-between gap-2 cursor-pointer font-bold text-purple-300">' +
            '<span>✂️ Staff Access: Split Check</span>' +
            '<input type="checkbox" id="inst-lock-splitcheck" checked class="w-4 h-4 accent-emerald-400" />' +
          '</label>' +
        '</div>' +
        '<div class="space-y-1.5 text-xs">' +
        '<div class="space-y-1.5 text-xs">' +
          '<label class="block text-[10px] font-black uppercase text-emerald-400">🗺️ Venue Floor-Plan Zones & VIP Booths (One Zone per Line: `Zone Title | Seat 1, Seat 2, VIP Booth 1`)</label>' +
          '<textarea id="inst-floor-lines" rows="3" class="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-white font-mono text-[11px]"></textarea>' +
        '</div>';

      enginesView.insertBefore(card, wipePanel);
      await hydrateInstallerStudioFields();
      syncInstallerStudioVisibility();
    }

    function scrubLegacySampleUiHooks() {
      const vendorBtns = document.querySelectorAll('button[onclick*="loadSampleVendorInvoice"]');
      vendorBtns.forEach(function(btn) {
        btn.textContent = "⬇️ Blank Invoice Header CSV";
        btn.setAttribute("onclick", "downloadBlankCsvHeaderTemplate()");
      });
    }
   function downloadBlankCsvHeaderTemplate() {
      const headerOnly = "sku,item_description,pack_size,cases_qty,case_price\n";
      const blob = new Blob([headerOnly], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "carbon_vendor_invoice_headers.csv";
      link.click();
    }
  <button onclick="downloadBlankCsvHeaderTemplate()" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 font-bold">
          ⬇️ Blank Invoice Header CSV
        </button>
  // 8. COLIN'S PIN 1985 INSTALLER STUDIO (Venue Profile, Logo, EOD Purge Time, Entitlements & Floor Layout)
    function syncInstallerStudioVisibility() {
      const canSeeInstaller = Boolean(isInstallerSessionActive);
      const studio = document.getElementById("carbon-installer-studio-card");
      if (studio) studio.classList.toggle("hidden", !canSeeInstaller);
      const wipePanel = document.getElementById("slice1-wipe-cutover-panel");
      if (wipePanel) wipePanel.classList.toggle("hidden", !canSeeInstaller);
    }

    const _c4OrigRenderCartridges = renderModularCartridgeDock;
    renderModularCartridgeDock = function(rollup, closedCount) {
      _c4OrigRenderCartridges(rollup, closedCount);
      syncCrossSuiteAndStripeAnchors();
      syncInstallerStudioVisibility();
    };
   async function hydrateInstallerStudioFields() {
      const picker = document.getElementById("inst-venue-picker");
      if (picker) {
        try {
          const { data: vRows } = await db.from("venues").select("id,name,slug").order("created_at", { ascending: false }).limit(100);
          const list = vRows || [];
          picker.innerHTML = list.map(function(v) {
            const code = String(v.slug || v.name || v.id).toUpperCase();
            const sel = String(v.id) === String(VENUE_ID) ? " selected" : "";
            return '<option value="' + escHtml(code) + '" data-uuid="' + escHtml(v.id) + '"' + sel + '>' + escHtml(v.name || code) + " (" + escHtml(code) + ")</option>";
          }).join("") || ('<option value="' + escHtml(VENUE_CODE) + '">' + escHtml(VENUE_CODE) + '</option>');
        } catch (_) {}
      }
