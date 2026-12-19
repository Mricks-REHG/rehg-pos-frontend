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
