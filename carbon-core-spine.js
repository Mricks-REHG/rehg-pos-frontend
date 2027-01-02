
// ============================================================================
// CARBON CORE MENU & INVENTORY SPINE (REAL-TIME ITEM LOAD, BOM & COGS ENGINE)
// Bridges CARBON POS + BAR + KITCHEN + FEEDER + LOSS via unified catalog & BOM
// ============================================================================

const CORE_SPINE_KEYS = {
  ITEMS: 'rehg_carbon_core_menu_items_v1',
  SKUS: 'rehg_carbon_core_inventory_skus_v1',
  BOMS: 'rehg_carbon_core_item_boms_v1',
  MOD_RULES: 'rehg_carbon_core_modifier_rules_v1',
  EVENTS: 'rehg_carbon_core_depletion_events_v1'
};

const NORMALIZED_TAXONOMY_MAP = {
  CHAMPANGE: 'CHAMPAGNE',
  'GLASS CHAMPANGE': 'GLASS CHAMPAGNE',
  'BOTTLE CHAMPANGE': 'BOTTLE CHAMPAGNE',
  LIQOUR: 'LIQUOR',
  BURBON: 'BOURBON',
  'BURBON/WHISKEY': 'BOURBON/WHISKEY',
  COCTAILS: 'COCKTAILS',
  'CRAFT COCTAILS': 'CRAFT COCKTAILS',
  MOCTAIL: 'MOCKTAILS',
  MOCTAILS: 'MOCKTAILS',
  'N/A BEVARGE': 'N/A BEVERAGE'
};

function normalizeLabel(val) {
  const cleaned = String(val || '').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  return NORMALIZED_TAXONOMY_MAP[upper] || cleaned;
}

function computeEdiblePortionCost(apCost, packSizeBaseUnits, trimYieldPct = 100, cookYieldPct = 100) {
  const cost = Math.max(0, Number(apCost) || 0);
  const packUnits = Math.max(0.0001, Number(packSizeBaseUnits) || 1);
  const trimFactor = Math.min(1, Math.max(0.05, (Number(trimYieldPct) || 100) / 100));
  const cookFactor = Math.min(1, Math.max(0.1, (Number(cookYieldPct) || 100) / 100));
  const combinedYield = trimFactor * cookFactor;
  const apPerBaseUnit = cost / packUnits;
  const epPerBaseUnit = combinedYield > 0 ? apPerBaseUnit / combinedYield : apPerBaseUnit;
  return {
    apPerBaseUnit,
    epPerBaseUnit,
    combinedYieldPct: Number((combinedYield * 100).toFixed(2))
  };
}

function convertToSkuUnits(qty, fromUom, sku) {
  const amount = Number(qty) || 0;
  const from = String(fromUom || sku.base_uom || 'each').toLowerCase();
  const target = String(sku.base_uom || 'each').toLowerCase();
  const packMl = Math.max(1, Number(sku.bottle_or_pack_ml) || 750);
  const packOz = Math.max(0.01, Number(sku.bottle_or_pack_oz) || 25.3605);

  if (from === target) return amount;

  // Volume conversions (mL <-> oz / fl_oz)
  if (from === 'ml' && (target === 'oz' || target === 'fl_oz')) {
    return amount / 29.5735;
  }
  if ((from === 'oz' || from === 'fl_oz') && target === 'ml') {
    return amount * 29.5735;
  }
  if ((from === 'oz' || from === 'fl_oz') && (target === 'btl' || target === 'bottle' || target === 'tenths_btl')) {
    return amount / packOz;
  }
  if ((from === 'btl' || from === 'bottle' || from === 'tenths_btl') && (target === 'oz' || target === 'fl_oz')) {
    return amount * packOz;
  }
  if (from === 'ml' && (target === 'btl' || target === 'bottle' || target === 'tenths_btl')) {
    return amount / packMl;
  }
  if ((from === 'btl' || from === 'bottle' || from === 'tenths_btl') && target === 'ml') {
    return amount * packMl;
  }

  // Weight conversions (lb <-> oz)
  if (from === 'lb' && target === 'oz') return amount * 16;
  if (from === 'oz' && target === 'lb') return amount / 16;

  return amount;
}

class CarbonCoreSpine {
  constructor(options = {}) {
    this.venueId = String(options.venueId || 'CARBON_HQ');
    this.sbClient = options.sbClient || null;
    this.onSyncCallback = typeof options.onSync === 'function' ? options.onSync : null;

    this.skus = new Map();
    this.items = new Map();
    this.bomByItem = new Map();
    this.modRulesByGroup = new Map();
    this.events = [];

    this.loadFromStorage();
  }

  loadFromStorage() {
    try {
      const skus = JSON.parse(localStorage.getItem(CORE_SPINE_KEYS.SKUS) || '[]');
      const items = JSON.parse(localStorage.getItem(CORE_SPINE_KEYS.ITEMS) || '[]');
      const boms = JSON.parse(localStorage.getItem(CORE_SPINE_KEYS.BOMS) || '[]');
      const mods = JSON.parse(localStorage.getItem(CORE_SPINE_KEYS.MOD_RULES) || '[]');
      const events = JSON.parse(localStorage.getItem(CORE_SPINE_KEYS.EVENTS) || '[]');

      skus.forEach(s => this.skus.set(s.sku_id, s));
      items.forEach(i => this.items.set(i.item_id, i));
      boms.forEach(b => {
        const list = this.bomByItem.get(b.item_id) || [];
        list.push(b);
        this.bomByItem.set(b.item_id, list);
      });
      mods.forEach(m => {
        const key = `${normalizeLabel(m.modifier_sheet)}::${normalizeLabel(m.modifier_group)}::${normalizeLabel(m.modifier_name)}`.toUpperCase();
        this.modRulesByGroup.set(key, m);
      });
      this.events = Array.isArray(events) ? events : [];
    } catch (_err) {
      // Safe fallback to empty maps
    }
  }

  persistToStorage() {
    try {
      localStorage.setItem(CORE_SPINE_KEYS.SKUS, JSON.stringify(Array.from(this.skus.values())));
      localStorage.setItem(CORE_SPINE_KEYS.ITEMS, JSON.stringify(Array.from(this.items.values())));
      const flatBoms = Array.from(this.bomByItem.values()).flat();
      localStorage.setItem(CORE_SPINE_KEYS.BOMS, JSON.stringify(flatBoms));
      localStorage.setItem(CORE_SPINE_KEYS.MOD_RULES, JSON.stringify(Array.from(this.modRulesByGroup.values())));
      localStorage.setItem(CORE_SPINE_KEYS.EVENTS, JSON.stringify(this.events.slice(0, 500)));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  upsertInventorySku(rawSku) {
    const skuId = String(rawSku.sku_id || rawSku.sku_code || `SKU_${Date.now()}`).trim();
    const prev = this.skus.get(skuId) || {};
    const apCost = Number(rawSku.ap_unit_cost ?? rawSku.unit_cost ?? prev.ap_unit_cost ?? 0);
    const packUnits = Number(rawSku.pack_size_base_units ?? rawSku.base_unit_oz_or_ea ?? prev.pack_size_base_units ?? 1);
    const trimPct = Number(rawSku.trim_yield_pct ?? prev.trim_yield_pct ?? 100);
    const cookPct = Number(rawSku.cook_yield_pct ?? prev.cook_yield_pct ?? 100);
    const epStats = computeEdiblePortionCost(apCost, packUnits, trimPct, cookPct);

    const fullCount = Number(rawSku.full_count ?? prev.full_count ?? 0);
    const openTenths = Number(rawSku.open_tenths ?? prev.open_tenths ?? 0);
    const onHandQty = rawSku.on_hand_qty !== undefined
      ? Number(rawSku.on_hand_qty)
      : Number((fullCount + openTenths + (Number(rawSku.loose_units) || 0)).toFixed(3));

    const sku = {
      sku_id: skuId,
      venue_id: String(rawSku.venue_id || this.venueId),
      sku_code: String(rawSku.sku_code || skuId),
      item_name: String(rawSku.item_name || prev.item_name || skuId),
      department: normalizeLabel(rawSku.department || prev.department || 'BAR').toUpperCase(),
      category: normalizeLabel(rawSku.category || prev.category || 'GENERAL'),
      sub_category: normalizeLabel(rawSku.sub_category || prev.sub_category || ''),
      storage_zone: String(rawSku.storage_zone || prev.storage_zone || 'MAIN_BAR'),
      base_uom: String(rawSku.base_uom || prev.base_uom || 'oz'),
      pack_size_base_units: packUnits,
      bottle_or_pack_ml: Number(rawSku.bottle_or_pack_ml ?? prev.bottle_or_pack_ml ?? 750),
      bottle_or_pack_oz: Number(rawSku.bottle_or_pack_oz ?? prev.bottle_or_pack_oz ?? 25.3605),
      ap_unit_cost: apCost,
      last_unit_cost: Number(rawSku.last_unit_cost ?? prev.last_unit_cost ?? apCost),
      trim_yield_pct: trimPct,
      cook_yield_pct: cookPct,
      ep_unit_cost: epStats.epPerBaseUnit,
      par_level: Number(rawSku.par_level ?? prev.par_level ?? 0),
      full_count: fullCount,
      open_tenths: openTenths,
      on_hand_qty: onHandQty,
      auto_track_active: true,
      updated_at: new Date().toISOString()
    };

    this.skus.set(skuId, sku);
    return sku;
  }

  upsertModifierRule(rawRule) {
    const sheet = normalizeLabel(rawRule.modifier_sheet || 'GENERAL');
    const group = normalizeLabel(rawRule.modifier_group || 'DEFAULT');
    const name = normalizeLabel(rawRule.modifier_name || '');
    if (!name) return null;

    const ruleId = String(rawRule.mod_rule_id || `${sheet}::${group}::${name}`).toUpperCase();
    const rule = {
      mod_rule_id: ruleId,
      venue_id: String(rawRule.venue_id || this.venueId),
      modifier_sheet: sheet,
      modifier_group: group,
      required_flag: Boolean(rawRule.required_flag),
      selection_limit: rawRule.selection_limit || '1',
      modifier_name: name,
      price_adjustment: Number(rawRule.price_adjustment ?? rawRule.price_adj ?? 0),
      target_sku_id: rawRule.target_sku_id ? String(rawRule.target_sku_id) : null,
      depletion_qty_override: rawRule.depletion_qty_override !== undefined && rawRule.depletion_qty_override !== null
        ? Number(rawRule.depletion_qty_override)
        : null,
      depletion_multiplier: Number(rawRule.depletion_multiplier ?? rawRule.mod_depletion_mult ?? 1),
      modifier_cost_adj: Number(rawRule.modifier_cost_adj ?? rawRule.mod_cost_adj ?? 0)
    };

    this.modRulesByGroup.set(ruleId, rule);
    return rule;
  }
  
  getModifiersForCategoryAndSubcategory(category, subCategory) {
    const catNorm = normalizeLabel(category).toUpperCase();
    const subNorm = normalizeLabel(subCategory).toUpperCase();
    const allRules = Array.from(this.modRulesByGroup.values()).filter(
      (r) => String(r.venue_id || this.venueId) === String(this.venueId)
    );

    const isBeer =
      catNorm.indexOf("BEER") !== -1 ||
      subNorm.indexOf("BEER") !== -1 ||
      subNorm.indexOf("DRAFT") !== -1;

    return allRules.filter((rule) => {
      const ruleCat = normalizeLabel(rule.category || rule.modifier_sheet || "").toUpperCase();
      const ruleSub = normalizeLabel(rule.sub_category || rule.subcategory || rule.modifier_group || "").toUpperCase();
      const ruleName = normalizeLabel(rule.modifier_name || "").toUpperCase();

      if (isBeer) {
        const beerMatch =
          ruleSub.indexOf("BEER") !== -1 ||
          ruleSub.indexOf("DRAFT") !== -1 ||
          ruleCat.indexOf("BEER") !== -1 ||
          ruleName.indexOf("BEER") !== -1 ||
          ruleName.indexOf("PINT") !== -1 ||
          ruleName.indexOf("DRAFT") !== -1;
        if (!beerMatch) return false;
      }

      if (subNorm && ruleSub && ruleSub !== "DEFAULT" && ruleSub !== "GENERAL") {
        if (ruleSub !== subNorm && ruleSub.indexOf(subNorm) === -1 && subNorm.indexOf(ruleSub) === -1) {
          return false;
        }
      }

      if (catNorm && ruleCat && ruleCat !== "GENERAL" && ruleCat !== "ALL") {
        const catCompatible =
          ruleCat === catNorm ||
          (catNorm === "BAR" && ["SPIRITS", "COCKTAILS", "BEER", "WINE", "CHAMPAGNE", "LIQUOR"].some((k) => ruleCat.indexOf(k) !== -1)) ||
          ((catNorm === "FOOD" || catNorm === "KITCHEN") && ["FOOD", "KITCHEN", "WING", "BURGER", "TACO", "SIDE", "ENTREE"].some((k) => ruleCat.indexOf(k) !== -1));
        if (!catCompatible) return false;
      }

      return true;
    });
  }

  async hydrateFromSupabase(sbClient, venueId) {
    const client = sbClient || this.sbClient;
    const targetVenue = String(venueId || this.venueId || "").trim();
    if (!client || !targetVenue) return { items: [], skus: [], modRules: [] };
    this.sbClient = client;
    this.venueId = targetVenue;

    const [itemsRes, skusRes, modsRes] = await Promise.all([
      client.from("menu_items").select("*").eq("venue_id", targetVenue),
      client.from("inventory_skus").select("*").eq("venue_id", targetVenue),
      client.from("modifier_groups").select("*").eq("venue_id", targetVenue)
    ]);

    this.items.clear();
    this.skus.clear();
    this.modRulesByGroup.clear();

    if (!itemsRes.error && Array.isArray(itemsRes.data)) {
      itemsRes.data.forEach((row) => {
        if (!row) return;
        const id = String(row.id || row.item_id || row.sku_code || "");
        if (!id) return;
        this.items.set(id, Object.assign({}, row, {
          item_id: id,
          venue_id: targetVenue,
          category: normalizeLabel(row.category || "GENERAL"),
          sub_category: normalizeLabel(row.subcategory || row.subgroup_name || row.sub_category || "")
        }));
      });
    }

    if (!skusRes.error && Array.isArray(skusRes.data)) {
      skusRes.data.forEach((s) => {
        if (!s) return;
        const sid = String(s.sku_id || s.id || s.sku_code || "");
        if (sid) this.skus.set(sid, Object.assign({}, s, { sku_id: sid, venue_id: targetVenue }));
      });
    }

    if (!modsRes.error && Array.isArray(modsRes.data)) {
      modsRes.data.forEach((grp) => {
        const gCat = normalizeLabel(grp.category || grp.department || "GENERAL");
        const gSub = normalizeLabel(grp.subcategory || grp.subgroup_name || grp.group_name || "DEFAULT");
        const opts = Array.isArray(grp.options) ? grp.options : [];
        opts.forEach((opt) => {
          const rule = this.upsertModifierRule({
            mod_rule_id: grp.id ? `${grp.id}::${opt.name || ""}` : undefined,
            venue_id: targetVenue,
            modifier_sheet: gCat,
            modifier_group: gSub,
            modifier_name: opt.name || opt.modifier_name || "",
            price_adjustment: opt.price ?? opt.price_adjustment ?? 0,
            modifier_cost_adj: opt.cogs ?? opt.modifier_cost_adj ?? 0,
            depletion_multiplier: opt.pour_mult ?? opt.depletion_multiplier ?? 1,
            target_sku_id: opt.target_sku_id || null
          });
          if (rule) {
            rule.category = gCat;
            rule.sub_category = gSub;
          }
        });
      });
    }

    this.persistToStorage();
    return {
      items: Array.from(this.items.values()),
      skus: Array.from(this.skus.values()),
      modRules: Array.from(this.modRulesByGroup.values())
    };
  }

  async persistToSupabase(sbClient, payload) {
    const client = sbClient || this.sbClient;
    const targetVenue = String((payload && payload.venue_id) || this.venueId || "").trim();
    if (!client || !targetVenue || !payload || !payload.item) return null;
    this.sbClient = client;
    this.venueId = targetVenue;

    const item = Object.assign({}, payload.item, {
      venue_id: targetVenue,
      category: normalizeLabel(payload.item.category || "GENERAL"),
      subcategory: normalizeLabel(payload.item.sub_category || payload.item.subcategory || ""),
      subgroup_name: normalizeLabel(payload.item.sub_category || payload.item.subcategory || "")
    });

    const menuDbRow = {
      venue_id: targetVenue,
      sku_code: item.item_code || item.sku_code || item.item_id,
      name: item.item_name,
      department: item.menu_group || item.department || "BAR",
      kds_station: item.kds_or_station || "SERVICE_BAR",
      category: item.category,
      subcategory: item.subcategory,
      subgroup_name: item.subgroup_name,
      price: Number(item.base_price || 0),
      wholesale_cogs: Number(item.base_theo_cost || 0),
      cost: Number(item.base_theo_cost || 0),
      pour_oz: Number(item.pour_oz || 0),
      speed_screen_priority: Number(item.speed_screen_priority || 10),
      modifier_group_names: Array.isArray(item.modifier_group_names) ? item.modifier_group_names : [],
      custom_modifiers: Array.isArray(item.custom_modifiers) ? item.custom_modifiers : [],
      is_active: item.is_active !== false,
      updated_at: new Date().toISOString()
    };

    const existingQuery = await client
      .from("menu_items")
      .select("id")
      .eq("venue_id", targetVenue)
      .ilike("name", item.item_name)
      .limit(1);

    let savedMenuRow = null;
    if (!existingQuery.error && existingQuery.data && existingQuery.data[0] && existingQuery.data[0].id) {
      const upd = await client.from("menu_items").update(menuDbRow).eq("id", existingQuery.data[0].id).select().maybeSingle();
      if (!upd.error) savedMenuRow = upd.data;
    } else {
      const ins = await client.from("menu_items").insert(menuDbRow).select().maybeSingle();
      if (!ins.error) savedMenuRow = ins.data;
    }

    for (const sku of Array.from(this.skus.values())) {
      if (String(sku.venue_id || targetVenue) !== targetVenue) continue;
      await client.from("inventory_skus").upsert({
        venue_id: targetVenue,
        sku_code: sku.sku_code || sku.sku_id,
        item_name: sku.item_name,
        category: sku.category,
        subcategory: sku.sub_category || "",
        subgroup_name: sku.sub_category || "",
        ap_cost: Number(sku.ap_unit_cost || 0),
        ep_unit_cost: Number(sku.ep_unit_cost || 0),
        trim_yield_pct: Number(sku.trim_yield_pct || 100),
        cook_yield_pct: Number(sku.cook_yield_pct || 100),
        on_hand_qty: Number(sku.on_hand_qty || 0),
        updated_at: new Date().toISOString()
      });
    }

    return savedMenuRow;
  }

  // Instant POS Item Load -> Activates Inventory, Sales & COGS Tracking Across Extensions
  loadPosItemIntoSpine(payload) {
    const itemId = String(payload.item_id || payload.item_code || `ITEM_${Date.now()}`).trim();
    const menuGroup = normalizeLabel(payload.menu_group || 'BAR').toUpperCase();
    const category = normalizeLabel(payload.category || 'GENERAL');
    const subCategory = normalizeLabel(payload.sub_category || '');
    const reportedSalesCategory = normalizeLabel(payload.reported_sales_category || category).toUpperCase();

    const bomLinesInput = Array.isArray(payload.bom_lines) ? payload.bom_lines : [];
    const normalizedBom = [];

    for (const line of bomLinesInput) {
      const sku = this.upsertInventorySku({
        sku_id: line.sku_id || line.linked_sku_code || `${itemId}_SKU`,
        sku_code: line.linked_sku_code || line.sku_id || `${itemId}_SKU`,
        item_name: line.sku_name || payload.item_name,
        department: line.department || menuGroup,
        category,
        sub_category: subCategory,
        base_uom: line.portion_uom || line.bom_portion_uom || 'oz',
        pack_size_base_units: line.pack_size_base_units || 1,
        ap_unit_cost: line.ap_unit_cost ?? 0,
        trim_yield_pct: line.trim_yield_pct ?? 100,
        cook_yield_pct: line.cook_yield_pct ?? 100,
        par_level: line.par_level ?? 0,
        on_hand_qty: line.on_hand_qty ?? 0
      });

      const portionQty = Number(line.portion_qty ?? line.bom_portion_qty ?? 0);
      const portionUom = String(line.portion_uom || line.bom_portion_uom || sku.base_uom || 'oz');
      const qPct = Number(line.q_factor_pct ?? 0);
      const depletedInSkuUom = convertToSkuUnits(portionQty, portionUom, sku);
      const baseCost = depletedInSkuUom * sku.ep_unit_cost * (1 + qPct / 100);

      normalizedBom.push({
        bom_id: `${itemId}::${sku.sku_id}`,
        venue_id: this.venueId,
        item_id: itemId,
        sku_id: sku.sku_id,
        portion_qty: portionQty,
        portion_uom: portionUom,
        q_factor_pct: qPct,
        unit_cost_contribution: Number(baseCost.toFixed(6))
      });
    }

    const computedTheoCost = normalizedBom.length > 0
      ? Number(normalizedBom.reduce((acc, b) => acc + b.unit_cost_contribution, 0).toFixed(4))
      : Number(payload.base_theo_cost ?? payload.cost ?? 0);

    const basePrice = Number(payload.base_price ?? payload.price ?? 0);
    const hasBom = normalizedBom.length > 0;

    const menuItem = {
      item_id: itemId,
      venue_id: this.venueId,
      item_code: String(payload.item_code || itemId),
      item_name: String(payload.item_name || 'Untitled POS Item'),
      menu_group: menuGroup,
      category,
      sub_category: subCategory,
      reported_sales_category: reportedSalesCategory,
      terminal_screen: String(payload.terminal_screen || (menuGroup === 'FOOD' ? 'FOOD_SCREEN' : 'BAR_SCREEN')).toUpperCase(),
      kds_or_station: String(payload.kds_or_station || (menuGroup === 'FOOD' ? 'KITCHEN' : 'BAR')).toUpperCase(),
      base_price: basePrice,
      base_theo_cost: computedTheoCost,
      modifier_sheet_ref: normalizeLabel(payload.modifier_sheet_ref || ''),
      track_inventory: true,
      track_sales: true,
      track_cogs: true,
      tracking_health: hasBom ? 'ACTIVE_LIVE' : 'MISSING_BOM_LINK',
      is_active: payload.is_active !== false,
      updated_at: new Date().toISOString()
    };

    this.items.set(itemId, menuItem);
    this.bomByItem.set(itemId, normalizedBom);

    if (Array.isArray(payload.modifier_rules)) {
      payload.modifier_rules.forEach(r => this.upsertModifierRule(r));
    }

    this.persistToStorage();
    this.broadcastExtensionSync('POS_ITEM_LOADED', { item: menuItem, bom: normalizedBom });

    return { item: menuItem, bom: normalizedBom };
  }

  // Real-Time Order Line Commit -> Updates Sales, Inventory On-Hand & Realized COGS
  recordOrderLineSale(orderLine) {
    const itemId = String(orderLine.item_id || orderLine.item_code || '').trim();
    const item = this.items.get(itemId);
    if (!item || !item.track_sales) {
      return null;
    }

    const qtySold = Math.max(0, Number(orderLine.qty_sold ?? orderLine.quantity ?? 1));
    const appliedMods = Array.isArray(orderLine.modifiers) ? orderLine.modifiers : [];

    let modPriceTotal = 0;
    let modMultOverride = null;
    let modMultiplier = 1;
    let modCostAdj = 0;
    const extraSkuDepletions = [];

    for (const m of appliedMods) {
      const sheet = normalizeLabel(m.modifier_sheet || item.modifier_sheet_ref || 'GENERAL');
      const group = normalizeLabel(m.modifier_group || 'DEFAULT');
      const name = normalizeLabel(m.modifier_name || m.name || '');
      const key = `${sheet}::${group}::${name}`.toUpperCase();
      const rule = this.modRulesByGroup.get(key);

      const priceAdj = m.price_adjustment !== undefined ? Number(m.price_adjustment) : Number(rule?.price_adjustment ?? 0);
      modPriceTotal += priceAdj;

      if (rule) {
        if (rule.depletion_qty_override !== null && rule.depletion_qty_override !== undefined) {
          modMultOverride = Number(rule.depletion_qty_override);
        } else {
          modMultiplier *= Number(rule.depletion_multiplier ?? 1);
        }
        modCostAdj += Number(rule.modifier_cost_adj ?? 0);

        if (rule.target_sku_id && this.skus.has(rule.target_sku_id)) {
          const targetSku = this.skus.get(rule.target_sku_id);
          const extraQty = Number(rule.depletion_qty_override ?? 1) * qtySold;
          extraSkuDepletions.push({
            sku_id: targetSku.sku_id,
            depleted_qty: Number(convertToSkuUnits(extraQty, targetSku.base_uom, targetSku).toFixed(4)),
            unit_cost: targetSku.ep_unit_cost
          });
        }
      } else {
        modCostAdj += Number(m.modifier_cost_adj ?? 0);
      }
    }

    const unitSellingPrice = Math.max(0, Number(orderLine.unit_price ?? item.base_price) + modPriceTotal);
    const grossLineSales = Number((unitSellingPrice * qtySold).toFixed(2));

    const bomLines = this.bomByItem.get(itemId) || [];
    let realizedLineCogs = 0;
    const depletionBreakdown = [];

    if (item.track_inventory && bomLines.length > 0) {
      for (const bom of bomLines) {
        const sku = this.skus.get(bom.sku_id);
        if (!sku) continue;

        const effectivePortion = modMultOverride !== null
          ? modMultOverride
          : Number(bom.portion_qty) * modMultiplier;

        const depletedInSkuUom = convertToSkuUnits(effectivePortion * qtySold, bom.portion_uom, sku);
        sku.on_hand_qty = Number(Math.max(0, sku.on_hand_qty - depletedInSkuUom).toFixed(4));
        sku.full_count = Math.floor(sku.on_hand_qty);
        sku.open_tenths = Number((sku.on_hand_qty - sku.full_count).toFixed(2));
        sku.updated_at = new Date().toISOString();

        const qMult = 1 + (Number(bom.q_factor_pct || 0) / 100);
        const lineSkuCost = depletedInSkuUom * sku.ep_unit_cost * qMult;
        realizedLineCogs += lineSkuCost;

        depletionBreakdown.push({
          sku_id: sku.sku_id,
          item_name: sku.item_name,
          depleted_qty: Number(depletedInSkuUom.toFixed(4)),
          uom: sku.base_uom,
          remaining_on_hand: sku.on_hand_qty,
          cogs: Number(lineSkuCost.toFixed(4))
        });
      }
    } else if (item.track_cogs) {
      realizedLineCogs += Number(item.base_theo_cost || 0) * qtySold * modMultiplier;
    }

    for (const extra of extraSkuDepletions) {
      const sku = this.skus.get(extra.sku_id);
      if (!sku) continue;
      sku.on_hand_qty = Number(Math.max(0, sku.on_hand_qty - extra.depleted_qty).toFixed(4));
      const extraCost = extra.depleted_qty * sku.ep_unit_cost;
      realizedLineCogs += extraCost;
      depletionBreakdown.push({
        sku_id: sku.sku_id,
        item_name: sku.item_name,
        depleted_qty: extra.depleted_qty,
        uom: sku.base_uom,
        remaining_on_hand: sku.on_hand_qty,
        cogs: Number(extraCost.toFixed(4))
      });
    }

    realizedLineCogs = Number((realizedLineCogs + (modCostAdj * qtySold)).toFixed(2));

    const eventRecord = {
      event_id: `EVT_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      venue_id: this.venueId,
      order_id: String(orderLine.order_id || ''),
      item_id: item.item_id,
      item_name: item.item_name,
      menu_group: item.menu_group,
      category: item.category,
      reported_sales_category: item.reported_sales_category,
      qty_sold: qtySold,
      gross_line_sales: grossLineSales,
      realized_line_cogs: realizedLineCogs,
      gross_profit: Number((grossLineSales - realizedLineCogs).toFixed(2)),
      food_or_bev_cost_pct: grossLineSales > 0 ? Number(((realizedLineCogs / grossLineSales) * 100).toFixed(2)) : 0,
      depletion_breakdown: depletionBreakdown,
      created_at: new Date().toISOString()
    };

    this.events.unshift(eventRecord);
    this.persistToStorage();
    this.broadcastExtensionSync('ORDER_LINE_COMMITTED', { event: eventRecord });

    return eventRecord;
  }

  getLiveTelemetrySummary() {
    const salesByCategory = {};
    let totalSales = 0;
    let totalCogs = 0;

    for (const ev of this.events) {
      const cat = ev.reported_sales_category || 'GENERAL';
      if (!salesByCategory[cat]) {
        salesByCategory[cat] = { units: 0, sales: 0, cogs: 0 };
      }
      salesByCategory[cat].units += Number(ev.qty_sold || 0);
      salesByCategory[cat].sales = Number((salesByCategory[cat].sales + Number(ev.gross_line_sales || 0)).toFixed(2));
      salesByCategory[cat].cogs = Number((salesByCategory[cat].cogs + Number(ev.realized_line_cogs || 0)).toFixed(2));
      totalSales = Number((totalSales + Number(ev.gross_line_sales || 0)).toFixed(2));
      totalCogs = Number((totalCogs + Number(ev.realized_line_cogs || 0)).toFixed(2));
    }

    const totalInventoryValue = Number(
      Array.from(this.skus.values())
        .reduce((sum, s) => sum + (Number(s.on_hand_qty || 0) * Number(s.ap_unit_cost || 0)), 0)
        .toFixed(2)
    );

    return {
      venue_id: this.venueId,
      catalog_item_count: this.items.size,
      inventory_sku_count: this.skus.size,
      total_sales: totalSales,
      total_cogs: totalCogs,
      total_gross_profit: Number((totalSales - totalCogs).toFixed(2)),
      blended_cost_pct: totalSales > 0 ? Number(((totalCogs / totalSales) * 100).toFixed(2)) : 0,
      total_inventory_value: totalInventoryValue,
      sales_by_category: salesByCategory
    };
  }

  broadcastExtensionSync(eventType, detail) {
    const payload = {
      source: 'CARBON_CORE_SPINE',
      source_app: 'CARBON_CORE_SPINE',
      eventType,
      venueId: this.venueId,
      venue_id: this.venueId,
      syncToken: `${this.venueId}:${eventType}:${Date.now()}`,
      ...(detail || {})
    };
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('carbon:spine_sync', { detail: payload }));
      } catch (_err) {
        // Ignore non-browser environments
      }
    }
    if (this.onSyncCallback) {
      this.onSyncCallback(eventType, payload);
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CarbonCoreSpine,
    normalizeLabel,
    computeEdiblePortionCost,
    convertToSkuUnits,
    CORE_SPINE_KEYS
  };
}
