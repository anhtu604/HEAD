"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function loadDedupEngineFromApp() {
  const src = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const dateStart = "/* @date-parser:start */";
  const dateEnd = "/* @date-parser:end */";
  const ds = src.indexOf(dateStart);
  const de = src.indexOf(dateEnd);
  assert.ok(ds >= 0 && de > ds, "Không tìm thấy khối @date-parser trong src/app.js");

  const dedupStart = "/* @dedup-engine:start */";
  const dedupEnd = "/* @dedup-engine:end */";
  const sIdx = src.indexOf(dedupStart);
  const eIdx = src.indexOf(dedupEnd);
  assert.ok(sIdx >= 0 && eIdx > sIdx, "Không tìm thấy khối @dedup-engine trong src/app.js");

  const sandbox = { window: {} };
  vm.runInNewContext(src.slice(ds + dateStart.length, de), sandbox, { filename: "src/app.js#date-parser" });
  vm.runInNewContext(src.slice(sIdx + dedupStart.length, eIdx), sandbox, { filename: "src/app.js#dedup-engine" });

  const dateUtils = sandbox.window.HEADDateUtils;
  const dedup = sandbox.window.HEADDedup;
  assert.ok(dateUtils && typeof dateUtils.parseViDate === "function", "HEADDateUtils chưa được xuất");
  assert.ok(dedup && typeof dedup.dedupRows === "function", "HEADDedup chưa được xuất");
  return { dedup, dateUtils };
}

// Reference copy of the original wi() before dedup-review changes (for parity verification)
function originalWi(t, e, n, rowSrcs, parseViDate) {
  const H = (v) =>
    String(v ?? "")
      .replace(/[\uFEFF\u200B-\u200D]/g, "")
      .replace(/\u00A0/g, " ")
      .trim();
  const at = (v) =>
    H(v)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]/g, "");
  const me = (d) =>
    d instanceof Date && !isNaN(d)
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
      : "";

  let i = t.map((r, o) => {
    const src = rowSrcs ? rowSrcs[o] : o + 2;
    return { r: { ...r }, src, merged: [src] };
  });
  const s = [];
  const a = (r) => (n.dx ? (r._dx === void 0 ? (r._dx = parseViDate(r.r[n.dx])) : r._dx) : null);
  for (const [r, o] of [
    ["CCCD", n.cccd],
    ["CMND", n.cmnd],
    ["XNKĐ", n.dx],
  ]) {
    if (!o) continue;
    const l = new Map();
    i.forEach((h, d) => {
      const u = at(h.r[n.name]),
        g = at(h.r[n.sex]),
        p = at(h.r[n.birth]);
      let v;
      if (r === "XNKĐ") {
        const $ = parseViDate(h.r[o]);
        v = $ ? me($) : "";
      } else v = at(h.r[o]);
      if (u && g && p && v) {
        const $ = u + "|" + g + "|" + p + "|" + v,
          b = l.get($);
        b ? b.push(d) : l.set($, [d]);
      }
    });
    const c = new Set();
    for (const h of l.values()) {
      if (h.length < 2) continue;
      const d = h
          .map((v) => ({ z: i[v], i: v }))
          .sort((v, $) => {
            const b = a(v.z),
              T = a($.z);
            return b && T ? b - T : b ? -1 : T ? 1 : v.z.src - $.z.src;
          }),
        u = d[0].z,
        g = [...d].sort((v, $) => {
          const b = a(v.z),
            T = a($.z);
          return (T ? +T : 0) - (b ? +b : 0);
        });
      for (const v of e)
        if (!H(u.r[v])) {
          const $ = g.find((b) => H(b.z.r[v]));
          $ && (u.r[v] = $.z.r[v]);
        }
      const p = [];
      for (const v of d.slice(1)) {
        c.add(v.i);
        p.push(v.z.src);
        u.merged.push(...v.z.merged);
      }
      s.push({ step: r, master: u.src, rows: [...new Set(u.merged)], removed: p });
    }
    i = i.filter((h, d) => !c.has(d));
  }
  return { rows: i.map((r) => r.r), srcs: i.map((r) => r.src), audit: s };
}

function makeDataset() {
  const cols = [
    "Mã bệnh nhân",
    "Họ tên",
    "Giới tính",
    "Năm sinh",
    "Số CCCD",
    "Số CMND",
    "Ngày XN khẳng định đầu tiên",
    "Ngày cập nhật",
    "Phường/Xã hiện tại",
    "Đối tượng",
    "Số thẻ BHYT",
    "Cơ sở điều trị hiện tại",
  ];
  const colMap = {
    patientCode: "Mã bệnh nhân",
    name: "Họ tên",
    sex: "Giới tính",
    birth: "Năm sinh",
    cccd: "Số CCCD",
    cmnd: "Số CMND",
    dx: "Ngày XN khẳng định đầu tiên",
    updatedAt: "Ngày cập nhật",
    commune: "Phường/Xã hiện tại",
  };

  // Synthetic rows (rows 2..11):
  // Group A (2 rows, CCCD): row 2 (BN-A1, earliest dx 10/01/2020, missing BHYT) + row 3 (BN-A2, dx 15/06/2021, has BHYT)
  // Group B (3 rows, CMND): row 4 (BN-B1, dx 01/03/2019, missing CCCD & OPC) + row 5 (BN-B2, dx 10/05/2020, has CCCD) + row 6 (BN-B3, dx 20/08/2022, has OPC & different CCCD)
  // Cross-step test (CCCD -> XNKĐ):
  //   row 7 (BN-C1, dx 05/02/2020, CCCD 079090000333)
  //   row 8 (BN-C2, dx 12/09/2021, CCCD 079090000333) -> matches row 7 by CCCD; if unmerged at CCCD, matches row 9 by XNKĐ (12/09/2021)!
  //   row 9 (BN-C3, dx 12/09/2021, CCCD empty)        -> same name/sex/birth/dx as row 8
  // Unique row: row 10 (BN-D1)
  const rows = [
    {
      "Mã bệnh nhân": "BN-A1",
      "Họ tên": "Nguyễn Văn An",
      "Giới tính": "Nam",
      "Năm sinh": "1990",
      "Số CCCD": "079090001234",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "10/01/2020",
      "Ngày cập nhật": "01/02/2020",
      "Phường/Xã hiện tại": "Phường 1",
      "Đối tượng": "MSM",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "OPC Quận 1",
    },
    {
      "Mã bệnh nhân": "BN-A2",
      "Họ tên": "Nguyễn Văn An",
      "Giới tính": "Nam",
      "Năm sinh": "1990",
      "Số CCCD": "079090001234",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "15/06/2021",
      "Ngày cập nhật": "20/07/2021",
      "Phường/Xã hiện tại": "Phường 1",
      "Đối tượng": "MSM",
      "Số thẻ BHYT": "DN4790001234567",
      "Cơ sở điều trị hiện tại": "OPC Quận 3",
    },
    {
      "Mã bệnh nhân": "BN-B1",
      "Họ tên": "Trần Thị Bình",
      "Giới tính": "Nữ",
      "Năm sinh": "1985",
      "Số CCCD": "",
      "Số CMND": "215001122",
      "Ngày XN khẳng định đầu tiên": "01/03/2019",
      "Ngày cập nhật": "05/03/2019",
      "Phường/Xã hiện tại": "Phường 2",
      "Đối tượng": "PNMT",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "",
    },
    {
      "Mã bệnh nhân": "BN-B2",
      "Họ tên": "Trần Thị Bình",
      "Giới tính": "Nữ",
      "Năm sinh": "1985",
      "Số CCCD": "079185002222",
      "Số CMND": "215001122",
      "Ngày XN khẳng định đầu tiên": "10/05/2020",
      "Ngày cập nhật": "12/05/2020",
      "Phường/Xã hiện tại": "Phường 2",
      "Đối tượng": "PNMT",
      "Số thẻ BHYT": "GD4790002222222",
      "Cơ sở điều trị hiện tại": "OPC Quận 5",
    },
    {
      "Mã bệnh nhân": "BN-B3",
      "Họ tên": "Trần Thị Bình",
      "Giới tính": "Nữ",
      "Năm sinh": "1985",
      "Số CCCD": "",
      "Số CMND": "215001122",
      "Ngày XN khẳng định đầu tiên": "20/08/2022",
      "Ngày cập nhật": "25/08/2022",
      "Phường/Xã hiện tại": "Phường 2",
      "Đối tượng": "PNMT",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "OPC Quận 10",
    },
    {
      "Mã bệnh nhân": "BN-C1",
      "Họ tên": "Lê Minh Châu",
      "Giới tính": "Nam",
      "Năm sinh": "1992",
      "Số CCCD": "079092000333",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "05/02/2020",
      "Ngày cập nhật": "06/02/2020",
      "Phường/Xã hiện tại": "Phường 3",
      "Đối tượng": "Khác",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "",
    },
    {
      "Mã bệnh nhân": "BN-C2",
      "Họ tên": "Lê Minh Châu",
      "Giới tính": "Nam",
      "Năm sinh": "1992",
      "Số CCCD": "079092000333",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "12/09/2021",
      "Ngày cập nhật": "14/09/2021",
      "Phường/Xã hiện tại": "Phường 3",
      "Đối tượng": "Khác",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "",
    },
    {
      "Mã bệnh nhân": "BN-C3",
      "Họ tên": "Lê Minh Châu",
      "Giới tính": "Nam",
      "Năm sinh": "1992",
      "Số CCCD": "",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "12/09/2021",
      "Ngày cập nhật": "18/09/2021",
      "Phường/Xã hiện tại": "Phường 3",
      "Đối tượng": "Khác",
      "Số thẻ BHYT": "TE1790003333333",
      "Cơ sở điều trị hiện tại": "",
    },
    {
      "Mã bệnh nhân": "BN-D1",
      "Họ tên": "Phạm Quốc Dũng",
      "Giới tính": "Nam",
      "Năm sinh": "1988",
      "Số CCCD": "079088009999",
      "Số CMND": "",
      "Ngày XN khẳng định đầu tiên": "01/01/2023",
      "Ngày cập nhật": "02/01/2023",
      "Phường/Xã hiện tại": "Phường 4",
      "Đối tượng": "Khác",
      "Số thẻ BHYT": "",
      "Cơ sở điều trị hiện tại": "",
    },
  ];
  const srcs = rows.map((_, idx) => idx + 2);
  return { rows, srcs, cols, colMap };
}

function run() {
  const { dedup, dateUtils } = loadDedupEngineFromApp();
  const { rows, srcs, cols, colMap } = makeDataset();

  // 1. Không loại trừ -> kết quả wi giống hệt bản cũ
  const plain = (v) => JSON.parse(JSON.stringify(v));
  const baseline = dedup.dedupRows(rows, cols, colMap, srcs);
  const ref = originalWi(rows, cols, colMap, srcs, dateUtils.parseViDate);
  assert.deepEqual(plain(baseline.rows), plain(ref.rows), "Không loại trừ: rows phải giống hệt bản cũ");
  assert.deepEqual(plain(baseline.srcs), plain(ref.srcs), "Không loại trừ: srcs phải giống hệt bản cũ");
  assert.equal(baseline.audit.length, ref.audit.length, "Số nhóm audit phải khớp bản cũ");
  for (let i = 0; i < ref.audit.length; i++) {
    assert.equal(baseline.audit[i].step, ref.audit[i].step);
    assert.equal(baseline.audit[i].master, ref.audit[i].master);
    assert.deepEqual(plain(baseline.audit[i].rows), plain(ref.audit[i].rows));
    assert.deepEqual(plain(baseline.audit[i].removed), plain(ref.audit[i].removed));
  }
  assert.equal(baseline.rows.length, 5, "9 bản ghi thô -> 5 bản ghi sau gộp (A:-1, B:-2, C:-1; C3 vẫn tách vì C2 bị gộp vào C1 có dx 2020)");

  // 2. Trường bổ sung (filled) ghi đúng
  const grpA = baseline.audit.find((g) => g.step === "CCCD" && g.master === 2);
  assert.ok(grpA, "Phải có nhóm A (master=2)");
  assert.deepEqual(plain(grpA.filled), { "Số thẻ BHYT": 3 }, "Nhóm A: chỉ trường Số thẻ BHYT được bổ sung từ dòng 3");

  const grpB = baseline.audit.find((g) => g.step === "CMND" && g.master === 4);
  assert.ok(grpB, "Phải có nhóm B (master=4)");
  // Master row 4 missing: Số CCCD (only row 5 has it), Số thẻ BHYT (only row 5 has it),
  // Cơ sở điều trị hiện tại (row 6 has latest dx 2022 > row 5 dx 2020 -> filled from row 6!)
  assert.deepEqual(
    plain(grpB.filled),
    {
      "Số CCCD": 5,
      "Số thẻ BHYT": 5,
      "Cơ sở điều trị hiện tại": 6,
    },
    "Nhóm B: filled phải ghi đúng dòng nguồn theo ngày XNKĐ mới nhất",
  );
  const masterBRow = baseline.rows[baseline.srcs.indexOf(4)];
  assert.equal(masterBRow["Số CCCD"], "079185002222");
  assert.equal(masterBRow["Cơ sở điều trị hiện tại"], "OPC Quận 10");

  // 3. Gỡ 1 bản ghi khỏi nhóm 2 -> tổng hồ sơ +1
  const exclA = dedup.buildPairsForRemoval("CCCD", grpA.members, [3]);
  const resAfterUnmergeA = dedup.dedupRows(rows, cols, colMap, srcs, exclA);
  assert.equal(resAfterUnmergeA.rows.length, baseline.rows.length + 1, "Gỡ 1 bản ghi khỏi nhóm 2 -> tổng hồ sơ +1");
  assert.ok(resAfterUnmergeA.srcs.includes(2) && resAfterUnmergeA.srcs.includes(3), "Cả dòng 2 và dòng 3 đều được giữ lại");
  assert.equal(
    resAfterUnmergeA.audit.find((g) => g.step === "CCCD" && g.master === 2),
    undefined,
    "Nhóm A không còn trong audit",
  );

  // 4. Gỡ 1 bản ghi khỏi nhóm 3 -> 2 bản còn lại vẫn gộp
  const exclB6 = dedup.buildPairsForRemoval("CMND", grpB.members, [6]);
  const resAfterUnmergeB6 = dedup.dedupRows(rows, cols, colMap, srcs, exclB6);
  assert.equal(resAfterUnmergeB6.rows.length, baseline.rows.length + 1, "Gỡ 1 bản ghi khỏi nhóm 3 -> tổng hồ sơ +1");
  assert.ok(resAfterUnmergeB6.srcs.includes(6), "Dòng 6 được tách riêng");
  const grpBAfter = resAfterUnmergeB6.audit.find((g) => g.step === "CMND" && g.master === 4);
  assert.ok(grpBAfter, "2 bản ghi còn lại (dòng 4 & 5) vẫn gộp với nhau");
  assert.deepEqual(plain(grpBAfter.removed), [5], "Chỉ còn dòng 5 bị gộp vào dòng 4");
  assert.equal(grpBAfter.filled["Cơ sở điều trị hiện tại"], 5, "Cơ sở điều trị nay bổ sung từ dòng 5");

  // Gỡ cả nhóm 3 -> cả 3 bản ghi đều tách (+2 hồ sơ)
  const exclBAll = dedup.buildPairsForRemoval("CMND", grpB.members, [5, 6]);
  const resAfterUnmergeBAll = dedup.dedupRows(rows, cols, colMap, srcs, exclBAll);
  assert.equal(resAfterUnmergeBAll.rows.length, baseline.rows.length + 2, "Gỡ cả nhóm 3 -> tổng hồ sơ +2");
  assert.ok([4, 5, 6].every((s) => resAfterUnmergeBAll.srcs.includes(s)), "Cả 3 dòng 4, 5, 6 đều giữ lại");

  // 5. Bản đã gỡ ở bước CCCD vẫn bị gộp ở bước XNKĐ nếu khớp với một bản khác
  // Row 7 (BN-C1, dx 05/02/2020) and Row 8 (BN-C2, dx 12/09/2021) merged at CCCD.
  // If we unmerge Row 8 from [7, 8] at step CCCD, Row 8 survives CCCD and MUST merge with Row 9 (BN-C3, dx 12/09/2021) at step XNKĐ!
  const grpC = baseline.audit.find((g) => g.step === "CCCD" && g.master === 7);
  assert.ok(grpC, "Phải có nhóm C (master=7, removed=[8])");
  const exclC8 = dedup.buildPairsForRemoval("CCCD", grpC.members, [8]);
  const resAfterUnmergeC8 = dedup.dedupRows(rows, cols, colMap, srcs, exclC8);
  assert.equal(
    resAfterUnmergeC8.audit.find((g) => g.step === "CCCD" && g.master === 7),
    undefined,
    "Dòng 7 và 8 không còn gộp ở bước CCCD",
  );
  const grpCXnkd = resAfterUnmergeC8.audit.find((g) => g.step === "XNKĐ" && g.master === 8);
  assert.ok(grpCXnkd, "Dòng 8 sau khi gỡ ở bước CCCD phải được gộp với dòng 9 ở bước XNKĐ");
  assert.deepEqual(plain(grpCXnkd.removed), [9], "Dòng 9 bị gộp vào dòng 8 ở bước XNKĐ");
  assert.deepEqual(plain(grpCXnkd.filled), { "Số thẻ BHYT": 9 }, "Dòng 8 nhận Số thẻ BHYT từ dòng 9");

  // 6. Xuất rồi nạp lại quyết định khớp theo Mã BN khi thứ tự dòng thay đổi
  const rawMap = new Map(rows.map((r, idx) => [srcs[idx], { _raw: r }]));
  const combinedExcl = dedup.mergeExclusions(exclA, exclB6);
  const { payload, skippedMissingCode } = dedup.serializeDecisions(combinedExcl, rawMap, colMap.patientCode, new Date("2026-12-09T04:00:00Z"));
  assert.equal(skippedMissingCode, 0);
  assert.equal(payload.schema, "head-dedup-exclusions");
  assert.equal(payload.exportedAt, "2026-12-09T04:00:00.000Z");
  assert.equal(payload.decisions.length, 3, "1 cặp nhóm A (BN-A1, BN-A2) + 2 cặp nhóm B (BN-B1/BN-B3, BN-B2/BN-B3)");

  // Add one nonexistent decision to verify unmatched reporting
  const payloadWithGhost = {
    ...payload,
    decisions: [
      ...payload.decisions,
      { step: "CCCD", patientCodeA: "BN-KHONG-TON-TAI-1", patientCodeB: "BN-KHONG-TON-TAI-2" },
    ],
  };

  // Shuffle row order completely (reverse rows and shift src numbers by +100)
  const shuffledRows = [...rows].reverse();
  const shuffledSrcs = shuffledRows.map((_, idx) => idx + 102);
  const imported = dedup.resolveImportedDecisions(payloadWithGhost, shuffledRows, shuffledSrcs, colMap.patientCode);
  assert.equal(imported.matched, 3, "Phải khớp 3 quyết định theo Mã BN dù thứ tự dòng thay đổi");
  assert.equal(imported.unmatched, 1, "Phải báo 1 quyết định không khớp");

  const resShuffledBase = dedup.dedupRows(shuffledRows, cols, colMap, shuffledSrcs);
  const resShuffledImported = dedup.dedupRows(shuffledRows, cols, colMap, shuffledSrcs, imported.exclusions);
  assert.equal(
    resShuffledImported.rows.length,
    resShuffledBase.rows.length + 2,
    "Áp dụng quyết định đã nạp trên file đổi thứ tự dòng: tổng hồ sơ tăng đúng +2 (1 ở nhóm A + 1 ở nhóm B)",
  );
  const keptCodes = new Set(resShuffledImported.rows.map((r) => r["Mã bệnh nhân"]));
  assert.ok(keptCodes.has("BN-A1") && keptCodes.has("BN-A2"), "BN-A1 và BN-A2 tách riêng sau khi nạp quyết định");
  assert.ok(keptCodes.has("BN-B3"), "BN-B3 tách riêng sau khi nạp quyết định");
  assert.ok(keptCodes.has("BN-B1") && !keptCodes.has("BN-B2"), "BN-B1 và BN-B2 vẫn gộp với nhau");

  // 7. Che định danh (masking) & quy tắc hiển thị Mã BN theo tuyến
  assert.equal(dedup.maskName("Nguyễn Văn An"), "N. V. A.");
  assert.equal(dedup.maskIdNumber("079090001234"), "********1234");
  assert.equal(dedup.maskIdNumber("215001122"), "*****1122");
  assert.equal(dedup.maskPatientCode("HIV-0099"), "HI****99");
  assert.equal(dedup.maskPatientCode("79-2022-001234"), "79-********234");
  // Tuyến xã / tỉnh (allowIdentified=true): Mã BN luôn hiện đầy đủ kể cả khi đang che định danh khác
  assert.equal(dedup.formatPatientCode("HIV-0099", { allowIdentified: true }), "HIV-0099");
  assert.equal(dedup.formatPatientCode("79-2022-001234", { allowIdentified: true }), "79-2022-001234");
  assert.equal(dedup.formatPatientCode("  ", { allowIdentified: true }), "—");
  // Tuyến Viện / TW (allowIdentified=false hoặc mặc định): Mã BN vẫn che
  assert.equal(dedup.formatPatientCode("HIV-0099", { allowIdentified: false }), "HI****99");
  assert.equal(dedup.formatPatientCode("79-2022-001234", { allowIdentified: false }), "79-********234");
  assert.equal(dedup.formatPatientCode("HIV-0099"), "HI****99");
  assert.equal(dedup.formatPatientCode("", { allowIdentified: false }), "—");
  // Khóa gộp vẫn che Họ tên và CCCD/CMND khi reveal=false
  assert.equal(dedup.formatGroupKey(grpA, { reveal: false }), "N. V. A. | Nam | 1990 | ********1234");
  assert.equal(dedup.formatGroupKey(grpA, { reveal: true }), "Nguyễn Văn An | Nam | 1990 | 079090001234");

  console.log("PASS test-dedup-review: 7/7 nhom kiem thu (parity, filled, go nhom 2, go nhom 3, cross-step CCCD->XNKD, export/import theo Ma BN khi doi thu tu dong, masking & quy tac Ma BN theo tuyen).");
}

run();
