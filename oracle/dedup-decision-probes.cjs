"use strict";

// Oracle cho rà soát và gỡ gộp trùng của HEAD 1.0 (legacy/src/app.js, HEADDedup và khung "Danh sách gộp trùng"): che định
// danh (maskName, maskIdNumber, maskPatientCode, formatPatientCode, formatGroupKey), cặp loại trừ khi chọn gỡ
// (buildPairsForRemoval, mergeExclusions), gộp trùng lại có loại trừ (wi) và số bản ghi đã gỡ (recomputeFromDedup), tệp
// quyết định gỡ trùng (serializeDecisions, resolveImportedDecisions).
// Ghi oracle/out/dedup-decisions.oracle.json.
//
//   node oracle/dedup-decision-probes.cjs [--out <thư mục>]
//
// Bảng lấy từ bộ sinh bảng gộp trùng ngẫu nhiên của pipeline-probes.cjs (cùng seed, có cột Mã bệnh nhân lặp mã, mã
// khác hoa thường, ô trống); lựa chọn gỡ sinh ngẫu nhiên trên các nhóm đã gộp.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp } = require("./lib/legacy-app.cjs");
const { toJson } = require("./run.cjs");
const { dedupCases, rng } = require("./pipeline-probes.cjs");

const FORMAT = 1;
const EXPORTED_AT = new Date(Date.UTC(2026, 11, 15, 6, 30, 5, 120));

const MASK_INPUTS = [
  "", "   ", null, undefined, "Nguyễn Văn Hùng", "  trần   thị  mai ", "Đặng Thị Út", "﻿Lê​ Quang",
  "an", "Ôn Ứng Ửng", "élan vital", "𝒜lpha beta", "x", "079123456789", "0791 2345 6789", "12", "1234", "12345",
  "BN-1", "BN-12", "BN-123", "BN-1234", "BN-12345", "BN-123456", "bn-1234567", "ABCDEFGHIJK", "Mã😀X1", "😀😀😀😀",
  42, "  BN 77  ",
];

function selections(rand, audit) {
  const out = [];
  for (const g of audit) {
    if (rand() < 0.45) continue;
    const removed = g.removed || [];
    const chosen = rand() < 0.3 ? [...removed] : removed.filter(() => rand() < 0.5);
    if (!chosen.length) continue;
    out.push({ step: g.step, members: g.members || [g.master, ...removed], chosen });
  }
  return out;
}

async function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i] === "--out") args.out = argv[++i];
  fs.mkdirSync(args.out, { recursive: true });

  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  const { HEADDedup } = app.dedupExport;
  const masks = MASK_INPUTS.map((s) => [
    s === undefined ? { undefined: true } : s,
    {
      name: HEADDedup.maskName(s),
      id: HEADDedup.maskIdNumber(s),
      code: HEADDedup.maskPatientCode(s),
      codeAllowed: HEADDedup.formatPatientCode(s, { allowIdentified: true }),
      codeMasked: HEADDedup.formatPatientCode(s, { allowIdentified: false }),
    },
  ]);

  const rand = rng(20261215);
  const cases = [];
  let groups = 0;
  let unmergedTotal = 0;
  for (const c of dedupCases(rng(20261211))) {
    const colMap = app.Ti(c.columns);
    const baseline = app.wi(c.rows, c.columns, colMap, c.srcs, []);
    if (!baseline.audit.length) continue;
    const picks = selections(rand, baseline.audit);
    const pairs = picks.map((s) => HEADDedup.buildPairsForRemoval(s.step, s.members, s.chosen));
    const caseExclusions = c.exclusions && rand() < 0.5 ? c.exclusions : [];
    const exclusions = HEADDedup.mergeExclusions(HEADDedup.mergeExclusions([], pairs.flat()), caseExclusions);
    const final = app.wi(c.rows, c.columns, colMap, c.srcs, exclusions);
    const removedNow = new Set(final.audit.flatMap((g) => g.removed));
    const unmerged = [...new Set(baseline.audit.flatMap((g) => g.removed))].filter((s) => !removedNow.has(s)).sort((a, b) => a - b);
    const rawBySrc = new Map(c.rows.map((row, i) => [c.srcs[i], { _raw: row }]));
    const serialized = HEADDedup.serializeDecisions(exclusions, rawBySrc, colMap.patientCode, EXPORTED_AT);
    let imported;
    try {
      const r = HEADDedup.resolveImportedDecisions(serialized.payload, c.rows, c.srcs, colMap.patientCode);
      const again = app.wi(c.rows, c.columns, colMap, c.srcs, r.exclusions);
      imported = { ...r, audit: again.audit };
    } catch (err) {
      imported = { error: err.message };
    }
    groups += baseline.audit.length;
    unmergedTotal += unmerged.length;
    cases.push([
      { columns: c.columns, rows: c.rows, srcs: c.srcs, picks, caseExclusions },
      {
        baselineAudit: baseline.audit,
        pairs,
        exclusions,
        audit: final.audit,
        unmerged,
        maskedKeys: final.audit.map((g) => HEADDedup.formatGroupKey(g, { reveal: false })),
        serialized,
        text: JSON.stringify(serialized.payload, null, 2) + "\n",
        imported,
      },
    ]);
  }

  // Tệp nạp hỏng hoặc thiếu cột: thông báo lỗi của resolveImportedDecisions.
  const badPayloads = [null, 1, [], {}, { schema: "khac", decisions: [] }, { schema: "head-dedup-exclusions" },
    { schema: "head-dedup-exclusions", decisions: {} },
    { schema: "head-dedup-exclusions", decisions: [null, 3, { step: "X" }, { step: "CCCD", patientCodeA: "a" }, { step: "CMND", patientCodeA: 7, patientCodeB: "BN-1" }] }];
  const rowsForBad = [{ "Mã BN": "BN-1" }, { "Mã BN": "7" }, { "Mã BN": "bn-1" }, { "Mã BN": null }];
  const bad = badPayloads.flatMap((payload) => [true, false].map((hasCol) => {
    try {
      return [{ payload, hasCol }, HEADDedup.resolveImportedDecisions(payload, rowsForBad, [2, 3, 4, 5], hasCol ? "Mã BN" : "")];
    } catch (err) {
      return [{ payload, hasCol }, { error: err.message }];
    }
  }));

  const result = { format: FORMAT, timezone: process.env.TZ, exportedAt: EXPORTED_AT.toISOString(), masks, cases, bad };
  const outFile = path.join(args.out, "dedup-decisions.oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  console.log(`${masks.length} chuỗi che, ${cases.length} bảng (${groups} nhóm, ${unmergedTotal} dòng đã gỡ), ${bad.length} tệp lỗi → ${outFile}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
