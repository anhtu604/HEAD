"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function readUtf8(...parts) {
  return fs.readFileSync(path.join(root, ...parts), "utf8");
}

function loadGeoProvinces() {
  const buf = fs.readFileSync(path.join(root, "src", "data", "geo.json"));
  const lf = buf.indexOf(10);
  assert.ok(lf > 0, "src/data/geo.json must contain a JSON header line");
  const header = JSON.parse(buf.subarray(0, lf).toString("utf8"));
  assert.ok(Array.isArray(header.p) && header.p.length > 0, "geo.json header.p must be non-empty");
  return new Map(header.p.map((entry) => [String(entry[0]), String(entry[1])]));
}

function collectDeclaredTabIds() {
  const htmlFiles = ["src/shell/tinh.html", "src/shell/vien.html"];
  const modules = JSON.parse(readUtf8("src", "modules", "modules.json"));
  for (const mod of modules) {
    for (const entry of mod.html || []) {
      if (entry && entry.file) htmlFiles.push(entry.file);
    }
  }
  const tabIds = new Set();
  for (const rel of htmlFiles) {
    const html = readUtf8(...rel.split("/"));
    for (const match of html.matchAll(/\bdata-tab="([^"]+)"/g)) {
      tabIds.add(match[1]);
    }
  }
  return tabIds;
}

function collectAlertCodesFromApp() {
  const appJs = readUtf8("src", "app.js");
  const startMatch = /\bconst\s+_n\s*=\s*\{/.exec(appJs);
  assert.ok(startMatch, "Could not locate alert catalog _n in src/app.js");
  const startIdx = startMatch.index + startMatch[0].length - 1;
  let depth = 0;
  let endIdx = -1;
  for (let i = startIdx; i < appJs.length; i++) {
    const ch = appJs[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  assert.ok(endIdx > startIdx, "Failed to find closing brace of _n in src/app.js");
  const body = appJs.slice(startIdx, endIdx + 1);
  const codes = new Set();
  for (const match of body.matchAll(/^\s{4,8}([A-Z][A-Z0-9_]+)\s*:\s*\{/gm)) {
    codes.add(match[1]);
  }
  assert.ok(codes.size >= 7, "Expected at least 7 alert codes in _n, found " + codes.size);
  return codes;
}

function run() {
  const tiersConfig = JSON.parse(readUtf8("src", "tiers", "tiers.json"));
  const expectedTierIds = ["XA", "TINH", "VIEN", "TW"];

  // 1. Structure & 4 tiers
  assert.deepEqual(tiersConfig.tierOrder, expectedTierIds, "tierOrder must be XA, TINH, VIEN, TW");
  assert.deepEqual(
    Object.keys(tiersConfig.tiers).sort(),
    expectedTierIds.slice().sort(),
    "tiers must define exactly XA, TINH, VIEN, TW",
  );

  const declaredTabs = collectDeclaredTabIds();
  const appAlertCodes = collectAlertCodesFromApp();

  // 2. Validate alertCatalog matches _n in src/app.js (PHCR_XA active; XA_TANG & THANG_BAT_THUONG removed)
  assert.ok(tiersConfig.alertCatalog.PHCR_XA, "alertCatalog must include PHCR_XA");
  assert.equal(tiersConfig.alertCatalog.PHCR_XA.implementedInApp, true);
  assert.ok(
    String(tiersConfig.alertCatalog.PHCR_XA.statusLabel || "").includes("01/12/2026"),
    "PHCR_XA must document draft guideline status (01/12/2026, chưa ban hành)",
  );
  assert.ok(!tiersConfig.alertCatalog.XA_TANG, "XA_TANG must be removed from active alertCatalog");
  assert.ok(!tiersConfig.alertCatalog.THANG_BAT_THUONG, "THANG_BAT_THUONG must be removed from active alertCatalog");
  assert.ok(
    tiersConfig.deprecatedAlerts?.XA_TANG?.note?.toLowerCase().includes("phcr_xa"),
    "deprecatedAlerts.XA_TANG must note replacement by PHCR_XA",
  );
  assert.ok(
    tiersConfig.deprecatedAlerts?.THANG_BAT_THUONG,
    "deprecatedAlerts.THANG_BAT_THUONG must document removal reason",
  );
  assert.ok(!appAlertCodes.has("XA_TANG"), "src/app.js _n must not contain XA_TANG");
  assert.ok(!appAlertCodes.has("THANG_BAT_THUONG"), "src/app.js _n must not contain THANG_BAT_THUONG");
  assert.ok(appAlertCodes.has("PHCR_XA"), "src/app.js _n must contain PHCR_XA");

  for (const code of appAlertCodes) {
    assert.ok(
      tiersConfig.alertCatalog && tiersConfig.alertCatalog[code],
      "alertCatalog missing code from src/app.js _n: " + code,
    );
  }
  assert.equal(
    Object.keys(tiersConfig.alertCatalog).length,
    appAlertCodes.size,
    "alertCatalog count must match _n count in src/app.js",
  );

  const adoptedCodes = ["XU_HUONG_TONG", "CHUA_ARV", "TV_SOM", "XA_HTCT", "LOI_LOGIC", "TRUNG"];
  const unimplCodes = ["XA_CUM_NM", "CO_CAU", "CD_MUON", "MAT_DAU_DT", "TLVR_QUA_HAN", "TRE_NHAP", "THIEU_TT"];

  // 3. Validate each tier
  for (const id of expectedTierIds) {
    const tier = tiersConfig.tiers[id];
    assert.equal(tier.id, id);
    assert.ok(typeof tier.label === "string" && tier.label.length > 0, id + ": missing label");
    assert.ok(typeof tier.description === "string" && tier.description.length > 0, id + ": missing description");
    assert.ok(["TINH", "VIEN"].includes(tier.scope.legacyVariant), id + ": invalid legacyVariant");
    assert.ok(Array.isArray(tier.tabs) && tier.tabs.length > 0, id + ": tabs must be non-empty array");
    assert.equal(new Set(tier.tabs).size, tier.tabs.length, id + ": duplicate tab ids");
    assert.equal(tier.thresholdsStatus, "ADOPTED", id + ": thresholdsStatus must be ADOPTED");
    assert.ok(!tier.thresholds.XA_TANG, id + ": XA_TANG must be removed from thresholds");
    assert.ok(!tier.thresholds.THANG_BAT_THUONG, id + ": THANG_BAT_THUONG must be removed from thresholds");

    for (const tabId of tier.tabs) {
      assert.ok(declaredTabs.has(tabId), id + ": tab id '" + tabId + "' not found in shell/modules");
    }

    if (id === "XA") {
      assert.equal(tier.scope.legacyVariant, "TINH");
      assert.ok(!tier.tabs.includes("tt05"), "XA must not enable tt05");
      assert.ok(tier.tabs.includes("a6"), "XA must enable a6");
      assert.equal(tier.allowIdentifiedExports, true);
      assert.equal(tier.hideCascade959595, true, "XA must set hideCascade959595=true");
    } else if (id === "TINH") {
      assert.equal(tier.scope.legacyVariant, "TINH");
      assert.ok(!tier.tabs.includes("a6"), "TINH must hide a6");
      for (const tabId of declaredTabs) {
        if (tabId === "a6") continue;
        assert.ok(tier.tabs.includes(tabId), "TINH must include tab: " + tabId);
      }
      assert.ok(!/\bA6\b/i.test(tier.description), "TINH description must not mention A6");
      assert.ok(
        tier.reports.available.every((r) => !/\bA6\b/i.test(r.label)),
        "TINH reports.available must not mention A6",
      );
      assert.equal(tier.allowIdentifiedExports, true);
      assert.equal(tier.hideCascade959595, false, "TINH must not hide 95-95-95 cascade");
    } else {
      assert.equal(tier.scope.legacyVariant, "VIEN");
      assert.equal(tier.allowIdentifiedExports, false, id + " must disable allowIdentifiedExports");
      assert.equal(tier.hideCascade959595, false, id + " must not set hideCascade959595=true");
      assert.ok(!tier.tabs.includes("linkage"), id + " must hide linkage");
      assert.ok(!tier.tabs.includes("a6"), id + " must hide a6");
    }

    assert.ok(
      tier.reports && Array.isArray(tier.reports.available) && Array.isArray(tier.reports.missing),
      id + ": reports.available and reports.missing required",
    );

    // Thresholds for every alert in _n
    for (const code of appAlertCodes) {
      const rule = tier.thresholds && tier.thresholds[code];
      assert.ok(rule, id + ": missing threshold for alert " + code);
      assert.ok(rule.yellow && typeof rule.yellow === "object", id + "." + code + ": missing yellow threshold");
      assert.ok(rule.red && typeof rule.red === "object", id + "." + code + ": missing red threshold");
      assert.ok(typeof rule.summaryYellow === "string" && rule.summaryYellow.length > 0, id + "." + code + ": missing summaryYellow");
      assert.ok(typeof rule.summaryRed === "string" && rule.summaryRed.length > 0, id + "." + code + ": missing summaryRed");
      if (adoptedCodes.includes(code)) {
        assert.equal(rule.status, "ADOPTED", id + "." + code + ": must be ADOPTED");
        assert.ok(
          String(rule.statusNote || "").includes("08/12/2026"),
          id + "." + code + ": statusNote must cite 08/12/2026",
        );
      } else if (unimplCodes.includes(code)) {
        assert.equal(rule.status, "NOT_IMPLEMENTED", id + "." + code + ": must stay NOT_IMPLEMENTED");
        assert.equal(rule.implementedInApp, false);
      } else if (code === "PHCR_XA") {
        assert.equal(rule.status, "DRAFT_GUIDELINE", id + ".PHCR_XA must be DRAFT_GUIDELINE");
        assert.equal(rule.unit, "commune", id + ".PHCR_XA must evaluate at commune level");
      }
    }
  }

  // 4. Verify TINH active thresholds match adopted values
  const tinhTh = tiersConfig.tiers.TINH.thresholds;
  assert.equal(tinhTh.XU_HUONG_TONG.yellow.absPct, 10);
  assert.equal(tinhTh.XU_HUONG_TONG.red.absPct, 20);
  assert.equal(tinhTh.PHCR_XA.minExcess, 2);
  assert.equal(tinhTh.PHCR_XA.sdMode, "sample");
  assert.equal(tinhTh.CHUA_ARV.minDenom, 20);
  assert.equal(tinhTh.CHUA_ARV.yellow.pct, 20);
  assert.equal(tinhTh.CHUA_ARV.red.pct, 50);
  assert.equal(tinhTh.TV_SOM.yellow.minCount, 10);
  assert.equal(tinhTh.TV_SOM.red.minCount, 50);
  assert.equal(tinhTh.XA_HTCT.minDenom, 20);
  assert.equal(tinhTh.XA_HTCT.yellow.pct, 30);
  assert.equal(tinhTh.XA_HTCT.red.pct, 60);
  assert.equal(tinhTh.LOI_LOGIC.yellow.minCount, 1);
  assert.equal(tinhTh.LOI_LOGIC.red.pct, 10);
  assert.equal(tinhTh.TRUNG.yellow.minCount, 1);
  assert.equal(tinhTh.TRUNG.red.minCount, 100);

  // 5. Every province in geo.json has EXACTLY 1 institute (per QD 1108/QD-BYT 21/4/2026)
  const geoProvinces = loadGeoProvinces();
  assert.equal(tiersConfig.institutes.reviewStatus, "CONFIRMED", "institutes.reviewStatus must be CONFIRMED");
  const lb = tiersConfig.institutes.legalBasis;
  assert.ok(lb && lb.number === "1108/QĐ-BYT" && lb.date === "2026-04-21", "institutes.legalBasis must cite 1108/QĐ-BYT 2026-04-21");
  assert.ok(typeof lb.summary === "string" && lb.summary.length > 0, "institutes.legalBasis.summary required");
  assert.ok(typeof lb.article === "string" && lb.article.includes("Điều 1"), "institutes.legalBasis.article must cite Điều 1");

  const instList = tiersConfig.institutes && tiersConfig.institutes.list;
  assert.ok(Array.isArray(instList) && instList.length === 4, "Expected exactly 4 institutes");
  const expectedCounts = { NIHE: 18, IPNT: 5, TIHE: 3, IPHCM: 8 };
  const assigned = new Map();
  let uncertainCount = 0;

  for (const inst of instList) {
    assert.ok(inst.id && inst.name && Array.isArray(inst.provinces) && inst.provinces.length > 0);
    assert.equal(
      inst.provinces.length,
      expectedCounts[inst.id],
      "Institute " + inst.id + " must have " + expectedCounts[inst.id] + " provinces, got " + inst.provinces.length,
    );
    for (const p of inst.provinces) {
      assert.ok(geoProvinces.has(p.code), "Unknown province code in " + inst.id + ": " + p.code);
      assert.equal(
        p.name,
        geoProvinces.get(p.code),
        "Province name mismatch for " + p.code + ": expected " + geoProvinces.get(p.code),
      );
      assert.ok(
        !assigned.has(p.code),
        "Province " + p.code + " (" + p.name + ") assigned to multiple institutes: " + assigned.get(p.code) + " & " + inst.id,
      );
      assert.equal(p.uncertain, false, "Province " + p.code + " (" + p.name + ") must have uncertain=false per QĐ 1108");
      assigned.set(p.code, inst.id);
      if (p.uncertain) uncertainCount++;
    }
  }
  assert.equal(uncertainCount, 0, "Expected 0 uncertain provinces after QĐ 1108/QĐ-BYT");

  for (const [code, name] of geoProvinces.entries()) {
    assert.ok(assigned.has(code), "Province in geo.json missing institute assignment: " + code + " " + name);
  }
  assert.equal(assigned.size, geoProvinces.size, "Assigned province count must equal geo.json province count");

  // 6. Ensure no localStorage/sessionStorage in welcome or tiers sources
  for (const rel of ["src/welcome/welcome.js", "src/welcome/welcome.html", "src/tiers/tiers.json"]) {
    const content = readUtf8(...rel.split("/"));
    assert.ok(!/\b(?:localStorage|sessionStorage)\b/.test(content), rel + " must not use localStorage/sessionStorage");
  }

  // 7. Check built outputs if present
  for (const variant of ["HEAD", "TINH", "VIEN"]) {
    const builtPath = path.join(root, "out", variant, "dashboard.html");
    if (!fs.existsSync(builtPath)) continue;
    const html = fs.readFileSync(builtPath, "utf8");
    assert.ok(
      html.includes("<!--@module:tiers:start-->") && html.includes("<!--@module:tiers:end-->"),
      "out/" + variant + "/dashboard.html missing @module:tiers block",
    );
    assert.ok(html.includes('el.id="headTiers"'), "out/" + variant + "/dashboard.html missing headTiers bootstrap");
    assert.ok(html.includes('id="wlcTierCards"'), "out/" + variant + "/dashboard.html missing tier selector UI");
    assert.ok(html.includes('id="wlcInstituteBasis"'), "out/" + variant + "/dashboard.html missing QĐ 1108 legal basis UI");
  }

  console.log(
    "PASS test-tiers:",
    expectedTierIds.length + " tiers,",
    assigned.size + "/" + geoProvinces.size + " provinces mapped across " + instList.length + " institutes (18/5/3/8, " + uncertainCount + " uncertain, QĐ 1108 CONFIRMED),",
    declaredTabs.size + " tabs verified,",
    appAlertCodes.size + " alert types verified.",
  );
}

run();
