"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function loadHEADAlertsFromApp() {
  const appPath = path.join(root, "src", "app.js");
  const src = fs.readFileSync(appPath, "utf8");
  const startMarker = "/* @phcr-engine:start */";
  const endMarker = "/* @phcr-engine:end */";
  const sIdx = src.indexOf(startMarker);
  const eIdx = src.indexOf(endMarker);
  assert.ok(sIdx >= 0 && eIdx > sIdx, "Could not find @phcr-engine block in src/app.js");
  const block = src.slice(sIdx + startMarker.length, eIdx);
  const sandbox = { window: {} };
  vm.runInNewContext(block, sandbox, { filename: "src/app.js#phcr-engine" });
  const api = sandbox.window.HEADAlerts;
  assert.ok(api && typeof api.evaluatePhcrCounts === "function", "window.HEADAlerts not exported");
  return api;
}

function makeRecords(dates, province = "Tỉnh Đồng Nai", commune = "Xã Kiểm Thử") {
  return dates.map((d, idx) => ({
    _src: idx + 2,
    province,
    commune,
    communeKey: `${province}|${commune}`,
    dxDate: d instanceof Date ? d : new Date(d),
  }));
}

function run() {
  const PHCR = loadHEADAlertsFromApp();
  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed++;
    console.log("  PASS:", name);
  };

  console.log("Running PHCR unit tests against window.HEADAlerts from src/app.js...");

  // Case 1: A, B, C = 2, 3, 4; X = 6; k = 2 (default) -> Đỏ
  check("1. A,B,C = 2,3,4; X = 6; k = 2 (mặc định) -> Đỏ (μ=3, σ=1, ngưỡng=5)", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 2, B: 3, C: 4, X: 6, monthT: 0 });
    assert.equal(r.sdMode, "sample");
    assert.equal(r.excessOverMean, 2);
    assert.equal(r.minExcess, 2);
    assert.ok(Math.abs(r.mean - 3) < 1e-12);
    assert.ok(Math.abs(r.sd - 1) < 1e-12);
    assert.ok(Math.abs(r.threshold - 5) < 1e-12);
    assert.ok(Math.abs(r.meanPlusK - 5) < 1e-12);
    assert.equal(r.primaryMet, true);
    assert.equal(r.level, "red");
    assert.equal(r.criteriaStatus, "Chính");
  });

  // Case 2: A, B, C = 2, 3, 4; X = 5; k = 2 -> Không (5 = ngưỡng μ + 2σ, không lớn hơn)
  check("2. A,B,C = 2,3,4; X = 5; k = 2 -> Không (5 = ngưỡng μ + 2σ, không lớn hơn)", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 2, B: 3, C: 4, X: 5, monthT: 0 });
    assert.equal(r.primaryMet, false);
    assert.equal(r.level, null);
    assert.equal(r.alert, false);
  });

  // Case 3: A, B, C = 0, 0, 0; X = 3; k = 2 -> Đỏ
  check("3. A,B,C = 0,0,0; X = 3; k = 2 -> Đỏ", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 0, B: 0, C: 0, X: 3, monthT: 0 });
    assert.equal(r.mean, 0);
    assert.equal(r.sd, 0);
    assert.equal(r.threshold, 0);
    assert.equal(r.meanPlusK, 2);
    assert.equal(r.primaryMet, true);
    assert.equal(r.level, "red");
  });

  // Case 4: A, B, C = 0, 0, 0; X = 2; k = 2 -> Không (2 = μ + 2, không lớn hơn chặt)
  check("4. A,B,C = 0,0,0; X = 2; k = 2 -> Không (2 = μ + 2, so sánh lớn hơn chặt)", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 0, B: 0, C: 0, X: 2, monthT: 0 });
    assert.equal(r.primaryMet, false);
    assert.equal(r.level, null);
  });

  // Case 5: A, B, C = 4, 4, 5 (μ = 4,33); X = 7; k = 2 -> Đỏ (7 > 6,33; 7 > 5,49)
  check("5. A,B,C = 4,4,5 (μ=4,33); X = 7; k = 2 -> Đỏ (7 > 6,33; 7 > 5,49)", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 4, B: 4, C: 5, X: 7, monthT: 0 });
    assert.ok(Math.abs(r.mean - 13 / 3) < 1e-12);
    assert.ok(r.X > r.threshold);
    assert.ok(r.X > r.meanPlusK);
    assert.ok(Math.abs(r.meanPlusK - 19 / 3) < 1e-12);
    assert.equal(r.primaryMet, true);
    assert.equal(r.level, "red");
  });

  // Case 6: A, B, C = 4, 4, 5; X = 6; k = 2 -> Không (6 < 6,33)
  check("6. A,B,C = 4,4,5; X = 6; k = 2 -> Không (6 < 6,33)", () => {
    const r = PHCR.evaluatePhcrCounts({ A: 4, B: 4, C: 5, X: 6, monthT: 0 });
    assert.ok(r.X > r.threshold);
    assert.ok(r.X < r.meanPlusK);
    assert.equal(r.primaryMet, false);
    assert.equal(r.level, null);
  });

  // Case 7: A, B, C = 4, 4, 5; X = 7; k = 3 -> Không (7 < 7,33)
  check("7. A,B,C = 4,4,5; X = 7; k = 3 -> Không (7 < 7,33)", () => {
    const r1 = PHCR.evaluatePhcrCounts({ A: 4, B: 4, C: 5, X: 7, monthT: 0 }, { excessOverMean: 3 });
    const r2 = PHCR.evaluatePhcrCounts({ A: 4, B: 4, C: 5, X: 7, monthT: 0 }, { minExcess: 3 });
    assert.ok(r1.X > r1.threshold);
    assert.ok(r1.X < r1.meanPlusK);
    assert.equal(r1.primaryMet, false);
    assert.equal(r1.level, null);
    assert.equal(r2.primaryMet, false);
    assert.equal(r2.level, null);
  });

  // Case 8: Ca tháng T = 3 và minMonthly = 3, tiêu chí chính không đạt -> Vàng
  check("8. Ca tháng T = 3 và minMonthly = 3 (chính không đạt) -> Vàng", () => {
    const r = PHCR.evaluatePhcrCounts(
      { A: 5, B: 5, C: 5, X: 6, monthT: 3 },
      { minMonthly: 3 },
    );
    assert.equal(r.primaryMet, false);
    assert.equal(r.supplementMet, true);
    assert.equal(r.level, "yellow");
    assert.equal(r.criteriaStatus, "Bổ sung");
  });

  // Case 9: minMonthly để trống -> Không
  check("9. minMonthly để trống -> Không kích hoạt tiêu chí bổ sung", () => {
    const r1 = PHCR.evaluatePhcrCounts({ A: 5, B: 5, C: 5, X: 6, monthT: 10 }, { minMonthly: "" });
    const r2 = PHCR.evaluatePhcrCounts({ A: 5, B: 5, C: 5, X: 6, monthT: 10 }, { minMonthly: null });
    assert.equal(r1.supplementMet, false);
    assert.equal(r1.level, null);
    assert.equal(r2.supplementMet, false);
    assert.equal(r2.level, null);
  });

  // Case 10: Dữ liệu chỉ có 30 tháng -> Báo "không đủ nền", tiêu chí chính không áp dụng, bổ sung vẫn áp dụng
  check("10. Dữ liệu chỉ có 30 tháng -> Báo 'Không đủ 48 tháng dữ liệu nền (cần từ MM/YYYY)'", () => {
    // Eval month T = 2026-07 -> window A starts 08/2022.
    // 30 months of data means earliest dx is 02/2024.
    const recs = makeRecords(
      [
        new Date(2024, 1, 10), // 02/2024 (30 months back from 07/2026)
        new Date(2025, 8, 5),
        new Date(2025, 9, 5),
        new Date(2025, 10, 5),
        new Date(2026, 6, 1),
        new Date(2026, 6, 15),
        new Date(2026, 6, 31),
      ],
      "TP. Hồ Chí Minh",
      "Phường Thử Nghiệm",
    );
    const res = PHCR.evaluatePhcrAll(recs, { evalMonth: "2026-07" });
    assert.equal(res.hasSufficientBaseline, false);
    assert.equal(res.insufficientBaselineMessage, "Không đủ 48 tháng dữ liệu nền (cần từ 08/2022)");
    assert.equal(res.communes.length, 1);
    const c = res.communes[0];
    assert.equal(c.primaryMet, false, "Primary must NOT trigger without 48 months baseline");
    // TP.HCM default minMonthly = 3, monthT = 3 -> Yellow supplement still applies!
    assert.equal(c.supplementMet, true, "Supplement must still apply when baseline is insufficient");
    assert.equal(c.level, "yellow");
    assert.ok(c.criteriaStatus.includes("Không đủ nền"));

    // With minMonthly cleared (empty), no alert and criteriaStatus === "Không đủ nền"
    const resNoSupp = PHCR.evaluatePhcrAll(recs, {
      evalMonth: "2026-07",
      minMonthlyByProvince: { "ho chi minh": null },
    });
    assert.equal(resNoSupp.communes[0].level, null);
    assert.equal(resNoSupp.communes[0].criteriaStatus, "Không đủ nền");
  });

  // Case 11: Chuyển SD tổng thể -> σ khác đúng hệ số √(2/3)
  check("11. Chuyển SD tổng thể -> σ khác đúng hệ số √(2/3)", () => {
    const rSample = PHCR.evaluatePhcrCounts({ A: 2, B: 3, C: 7, X: 10 }, { sdMode: "sample" });
    const rPop = PHCR.evaluatePhcrCounts({ A: 2, B: 3, C: 7, X: 10 }, { sdMode: "population" });
    assert.ok(rSample.sd > 0);
    const ratio = rPop.sd / rSample.sd;
    assert.ok(
      Math.abs(ratio - Math.sqrt(2 / 3)) < 1e-12,
      `Expected ratio sqrt(2/3)=${Math.sqrt(2 / 3)}, got ${ratio}`,
    );
    assert.equal(rSample.sdLabel, "SD mẫu (n−1)");
    assert.equal(rPop.sdLabel, "SD tổng thể (n)");
  });

  // Case 12: Ranh giới tháng — ca ngày 01 và ngày cuối tháng rơi đúng cửa sổ
  check("12. Ranh giới tháng: ca ngày 01 và ngày cuối tháng rơi đúng cửa sổ A/B/C/X/T", () => {
    // T = 2026-07:
    // X = 08/2025..07/2026
    // C = 08/2024..07/2025
    // B = 08/2023..07/2024
    // A = 08/2022..07/2023
    const recs = makeRecords([
      new Date(2022, 6, 31), // 31/07/2022 -> BEFORE A (ignored for A, counts for baseline sufficiency)
      new Date(2022, 7, 1),  // 01/08/2022 -> A start
      new Date(2023, 6, 31), // 31/07/2023 -> A end  (A = 2)
      new Date(2023, 7, 1),  // 01/08/2023 -> B start
      new Date(2024, 1, 29), // 29/02/2024 -> B leap day
      new Date(2024, 6, 31), // 31/07/2024 -> B end  (B = 3)
      new Date(2024, 7, 1),  // 01/08/2024 -> C start
      new Date(2025, 6, 31), // 31/07/2025 -> C end  (C = 2)
      new Date(2025, 7, 1),  // 01/08/2025 -> X start
      new Date(2026, 5, 30), // 30/06/2026 -> X (not T)
      new Date(2026, 6, 1),  // 01/07/2026 -> X & T start
      new Date(2026, 6, 31), // 31/07/2026 -> X & T end (X = 4, monthT = 2)
      new Date(2026, 7, 1),  // 01/08/2026 -> AFTER T (must NOT count in X or T)
    ]);
    const res = PHCR.evaluatePhcrCommune(recs, { evalMonth: "2026-07" });
    assert.equal(res.hasSufficientBaseline, true);
    assert.equal(res.A, 2);
    assert.equal(res.B, 3);
    assert.equal(res.C, 2);
    assert.equal(res.X, 4);
    assert.equal(res.monthT, 2);
  });

  // Extra checks: defaultEvalMonth rule, province suggestions, message format
  check("13. Quy tắc tháng T mặc định theo ngày chốt (cuối tháng vs giữa tháng)", () => {
    assert.equal(PHCR.defaultEvalMonth(new Date(2026, 7, 31)).ym, "2026-08"); // 31/08 -> 08/2026
    assert.equal(PHCR.defaultEvalMonth(new Date(2026, 7, 28)).ym, "2026-07"); // 28/08 -> 07/2026
    assert.equal(PHCR.defaultEvalMonth(new Date(2026, 0, 15)).ym, "2025-12"); // 15/01 -> 12/2025
    assert.equal(PHCR.defaultEvalMonth(new Date(2024, 1, 29)).ym, "2024-02"); // 29/02 leap -> 02/2024
    assert.equal(PHCR.defaultEvalMonth(new Date(2025, 1, 28)).ym, "2025-02"); // 28/02 non-leap -> 02/2025
  });

  check("14. Gợi ý minMonthly theo dự thảo cho đúng 15 tỉnh (TP.HCM=3, 5 Bắc Trung Bộ=2, 9 miền núi Bắc=2, tỉnh khác trống)", () => {
    assert.equal(PHCR.getSuggestedMinMonthly("TP. Hồ Chí Minh"), 3);
    for (const p of ["Thanh Hóa", "Nghệ An", "Hà Tĩnh", "Quảng Trị", "Huế"]) {
      assert.equal(PHCR.getSuggestedMinMonthly(p), 2, p);
    }
    for (const p of [
      "Lào Cai", "Lai Châu", "Điện Biên", "Sơn La", "Tuyên Quang",
      "Cao Bằng", "Lạng Sơn", "Thái Nguyên", "Phú Thọ",
    ]) {
      assert.equal(PHCR.getSuggestedMinMonthly(p), 2, p);
    }
    for (const p of ["Hà Nội", "Đồng Nai", "Tây Ninh", "Cần Thơ", "Đà Nẵng"]) {
      assert.equal(PHCR.getSuggestedMinMonthly(p), null, p);
    }
    assert.equal(Object.keys(PHCR.DEFAULT_MIN_MONTHLY_BY_PROVINCE).length, 15);
  });

  check("15. Mẫu lời nhắn thẻ VẤN ĐỀ đúng quy chuẩn và có câu cảnh báo miễn trừ", () => {
    const win = PHCR.getPhcrWindows("2026-07");
    const item = {
      commune: "Xã An Phú",
      province: "TP. Hồ Chí Minh",
      windows: win,
      ...PHCR.evaluatePhcrCounts({ A: 2, B: 3, C: 4, X: 6, monthT: 3 }, { minMonthly: 3 }),
    };
    const msg = PHCR.formatPhcrMessage(item);
    assert.ok(msg.includes("12 tháng gần nhất (08/2025–07/2026) 6 ca"));
    assert.ok(msg.includes("nền A/B/C = 2/3/4"));
    assert.ok(msg.includes("TB 3,00; SD 1,00; ngưỡng TB+2SD 5,00; vượt TB 3,00 ca (X > TB + 2)"));
    assert.ok(msg.includes("; tháng 07/2026: 3 ca ≥ 3"));
    assert.ok(msg.includes("Đây là tín hiệu cảnh báo, chưa khẳng định chùm ca. Cần xác minh số liệu và đánh giá dịch tễ."));
  });

  check("16. Chuyển đổi preference cũ minExcess = 3 sang k = 2 một lần", () => {
    const mLegacy = PHCR.migratePhcrPreference({ minExcess: 3, sdMode: "sample" });
    assert.equal(mLegacy.migrated, true);
    assert.equal(mLegacy.excessOverMean, 2);
    const mCurrent = PHCR.migratePhcrPreference({ minExcess: 2, sdMode: "sample" });
    assert.equal(mCurrent.migrated, false);
    assert.equal(mCurrent.excessOverMean, 2);
    const mCustom = PHCR.migratePhcrPreference({ minExcess: 4, sdMode: "sample" });
    assert.equal(mCustom.migrated, false);
    assert.equal(mCustom.excessOverMean, 4);
    const mExplicit = PHCR.migratePhcrPreference({ excessOverMean: 3, minExcess: 3 });
    assert.equal(mExplicit.migrated, false);
    assert.equal(mExplicit.excessOverMean, 3);
  });

  check("17. Tháng tay 06 chỉ đếm đến ngày chốt 15/06", () => {
    const rows = [
      { dxDate: new Date(2025, 5, 10), commune: "Xã mẫu" },
      { dxDate: new Date(2025, 5, 30), commune: "Xã mẫu" },
    ];
    const options = { evalMonth: "2025-06", cutoffDate: new Date(2025, 5, 15) };
    const result = PHCR.evaluatePhcrCommune(rows, options);
    assert.equal(result.monthT, 1);
    assert.equal(result.X, 1);
    assert.equal(PHCR.evaluatePhcrAll(rows, options).communes[0].monthT, 1);
  });

  console.log(`PASS test-phcr: ${passed}/${passed} checks passed.`);
}

run();
