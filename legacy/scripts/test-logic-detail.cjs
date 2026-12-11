"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadLogicApp(source) {
  const beforeUi = source.indexOf("  const chartExcelReportButton =");
  assert.ok(beforeUi > 0, "Locate app code before shell event wiring");
  const nodes = new Map();
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: "", hidden: false, disabled: false });
    return nodes.get(id);
  };
  const window = {};
  vm.runInNewContext(
    source.slice(0, beforeUi) +
      `
    window.logicTest = {
      Tn,
      zzCols,
      zzLogicFields,
      init(headers, exportDate) {
        Xt = Ti(headers);
        Dn = exportDate;
        nn = new Map();
        zzDedupMaster = new Map();
        Mn = new Set();
        zzCccdConflict = new Map();
        zzSuspectHtnsg = { groups: [], bySrc: new Map(), groupCount: 0, recordCount: 0 };
        window.HEADTier = null;
        return Xt;
      },
      setTier(tier) { window.HEADTier = tier; },
      setDup(src, step, master) {
        nn.set(src, step);
        if (master != null) zzDedupMaster.set(src, master);
      },
      setCccdConflicts(rows) {
        Mn = Oi(rows);
        zzCccdConflict = zzBuildCccdConflictMap(rows);
      },
      buildRow(raw, src) {
        const rec = Ne(raw, src, Xt);
        rec.flags = Ri(rec);
        rec.anyLogic = rec.flags.some(Boolean);
        return rec;
      },
      logicErrorDetail,
      zzAoa,
      zzBuildQualityTable,
      zzLogicSummary,
      zzDupReasons,
      zzSheetName,
    };
  })();`,
    {
      window,
      document: { addEventListener() {}, querySelectorAll: () => [], getElementById: node },
      Date,
      console,
      clearTimeout,
    },
  );
  return window.logicTest;
}

const HEADERS = [
  "Mã bệnh nhân",
  "Họ và tên",
  "Giới tính",
  "Năm sinh",
  "Số CCCD",
  "Số CMND",
  "Số thẻ BHYT",
  "Tỉnh/TP hiện tại",
  "Xã/Phường hiện tại",
  "Hiện trạng cư trú theo Tỉnh hiện tại",
  "Hiện trạng cư trú theo Tỉnh thường trú",
  "Ngày XN khẳng định đầu tiên",
  "Đối tượng",
  "Đường lây",
  "Dân tộc",
  "Trạng thái người nhiễm",
  "Ngày tử vong",
  "Nguyên nhân tử vong",
  "Ngày điều trị ARV lần đầu",
  "Trạng thái điều trị hiện tại",
  "Tình trạng AIDS",
  "Ngày chẩn đoán AIDS",
  "Nghi trùng",
];

function baseRaw(overrides = {}) {
  return {
    "Mã bệnh nhân": "BN-0001",
    "Họ và tên": "Bệnh nhân thử nghiệm",
    "Giới tính": "Nam",
    "Năm sinh": 1990,
    "Số CCCD": "",
    "Số CMND": "",
    "Số thẻ BHYT": "",
    "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh",
    "Xã/Phường hiện tại": "Phường Bến Nghé",
    "Hiện trạng cư trú theo Tỉnh hiện tại": "Có thực tế tại địa phương",
    "Hiện trạng cư trú theo Tỉnh thường trú": "Có thực tế tại địa phương",
    "Ngày XN khẳng định đầu tiên": "05/05/2021",
    "Đối tượng": "Tình dục khác giới",
    "Đường lây": "Mã 2 - Lây qua đường tình dục",
    "Dân tộc": "Kinh",
    "Trạng thái người nhiễm": "Còn sống",
    "Ngày tử vong": "",
    "Nguyên nhân tử vong": "",
    "Ngày điều trị ARV lần đầu": "10/05/2021",
    "Trạng thái điều trị hiện tại": "Đang điều trị",
    "Tình trạng AIDS": "Không",
    "Ngày chẩn đoán AIDS": "",
    "Nghi trùng": "",
    ...overrides,
  };
}

function run() {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  const app = loadLogicApp(source);
  const exportDate = new Date(2026, 11, 9); // 09/12/2026
  const colMap = app.init(HEADERS, exportDate);

  assert.equal(app.Tn.length, 15, "Danh mục Tn phải có đúng 15 lỗi");
  assert.equal(app.zzLogicFields.length, 15, "Ánh xạ zzLogicFields phải có đủ 15 lỗi");

  // Kiểm tra ánh xạ lỗi -> trường đủ 15 lỗi và toàn bộ là trường hợp lệ trong zzCols
  const validCols = new Set(app.zzCols);
  for (let i = 0; i < 15; i++) {
    const fields = app.zzLogicFields[i];
    assert.ok(Array.isArray(fields) && fields.length >= 1, `Lỗi ${i + 1} phải ánh xạ ít nhất 1 trường`);
    for (const k of fields) {
      assert.ok(validCols.has(k), `Lỗi ${i + 1}: trường "${k}" phải thuộc zzCols`);
    }
  }
  assert.deepEqual(Array.from(app.zzLogicFields[0]), ["resCurrent", "resPermanent", "cccd", "cmnd", "bhyt"]);
  assert.deepEqual(Array.from(app.zzLogicFields[1]), ["risk", "route"]);
  assert.deepEqual(Array.from(app.zzLogicFields[2]), ["arv", "dx"]);

  const secretCccd = "079090123456";
  const secretCmnd = "241234567";
  const secretBhyt = "DN4792012345678";

  const cases = [
    {
      idx: 0,
      src: 101,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0101",
        "Hiện trạng cư trú theo Tỉnh hiện tại": "Không có thực tế",
        "Số CCCD": secretCccd,
        "Số CMND": secretCmnd,
        "Số thẻ BHYT": secretBhyt,
      }),
      expectDetail: ["HTCT: Không có thực tế", "CCCD (12 ký tự)", "CMND (9 ký tự)", "BHYT (15 ký tự)"],
      forbid: [secretCccd, secretCmnd, secretBhyt],
    },
    {
      idx: 1,
      src: 102,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0102",
        "Đối tượng": "Người có quan hệ tình dục đồng giới",
        "Đường lây": "Mã 1 - Lây qua đường máu",
      }),
      expectDetail: ["Đối tượng: MSM", "Đường lây: Đường máu"],
    },
    {
      idx: 2,
      src: 103,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0103",
        "Ngày XN khẳng định đầu tiên": "05/05/2021",
        "Ngày điều trị ARV lần đầu": "03/02/2020",
      }),
      expectDetail: ["Ngày ARV 03/02/2020 trước ngày XNKĐ 05/05/2021 (sớm hơn 457 ngày)"],
    },
    {
      idx: 3,
      src: 104,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0104",
        "Tình trạng AIDS": "Giai đoạn AIDS",
        "Ngày chẩn đoán AIDS": "",
      }),
      expectDetail: ["Tình trạng AIDS: Giai đoạn AIDS", "Thiếu ngày chẩn đoán AIDS"],
    },
    {
      idx: 4,
      src: 105,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0105",
        "Trạng thái người nhiễm": "Tử vong",
        "Ngày XN khẳng định đầu tiên": "10/05/2021",
        "Ngày tử vong": "01/05/2021",
      }),
      expectDetail: ["Ngày TV 01/05/2021 trước ngày XNKĐ 10/05/2021 (sớm hơn 9 ngày)"],
    },
    {
      idx: 5,
      src: 106,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0106",
        "Trạng thái người nhiễm": "Còn sống",
        "Ngày tử vong": "12/08/2023",
      }),
      expectDetail: ["Ngày TV 12/08/2023 – Trạng thái: Còn sống"],
    },
    {
      idx: 6,
      src: 107,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0107",
        "Đối tượng": "Phụ nữ mang thai",
        "Giới tính": "Nam",
      }),
      expectDetail: ["Đối tượng: PNMT", "Giới tính: Nam"],
    },
    {
      idx: 7,
      src: 108,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0108",
        "Đối tượng": "MSM",
        "Giới tính": "Nữ",
      }),
      expectDetail: ["Đối tượng: MSM", "Giới tính: Nữ"],
    },
    {
      idx: 8,
      src: 109,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0109",
        "Ngày XN khẳng định đầu tiên": "",
      }),
      expectDetail: ["Thiếu ngày XNKĐ"],
    },
    {
      idx: 8,
      src: 110,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0110",
        "Ngày XN khẳng định đầu tiên": "01/03/2029",
      }),
      expectDetail: ["Ngày XNKĐ 01/03/2029 sau ngày xuất dữ liệu 09/12/2026"],
    },
    {
      idx: 9,
      src: 111,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0111",
        "Năm sinh": 1890,
      }),
      expectDetail: ["Năm sinh: 1890"],
    },
    {
      idx: 10,
      src: 112,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0112",
        "Hiện trạng cư trú theo Tỉnh hiện tại": "Đang điều trị không yêu cầu rà soát",
        "Trạng thái điều trị hiện tại": "Bỏ trị",
      }),
      expectDetail: ["HTCT: Đang điều trị không yêu cầu rà soát", "Trạng thái ĐT: Bỏ trị"],
    },
    {
      idx: 11,
      src: 113,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0113",
        "Trạng thái người nhiễm": "Còn sống",
        "Trạng thái điều trị hiện tại": "Tử vong",
      }),
      expectDetail: ["Trạng thái ĐT: Tử vong", "Trạng thái: Còn sống"],
    },
    {
      idx: 12,
      src: 114,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0114",
        "Hiện trạng cư trú theo Tỉnh hiện tại": "Đang điều trị",
        "Trạng thái người nhiễm": "Tử vong",
        "Ngày tử vong": "15/06/2024",
      }),
      expectDetail: ["HTCT: Đang điều trị", "Trạng thái: Tử vong"],
    },
    {
      idx: 13,
      src: 115,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0115",
        "Hiện trạng cư trú theo Tỉnh hiện tại": "Không có thực tế",
        "Trạng thái người nhiễm": "Tử vong",
        "Ngày tử vong": "20/07/2024",
      }),
      expectDetail: ["HTCT: Không có thực tế", "Trạng thái: Tử vong", "20/07/2024"],
    },
    {
      idx: 14,
      src: 116,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0116",
        "Trạng thái người nhiễm": "Tử vong",
        "Ngày tử vong": "",
      }),
      expectDetail: ["Trạng thái: Tử vong", "Thiếu ngày tử vong"],
    },
    {
      idx: 14,
      src: 117,
      raw: baseRaw({
        "Mã bệnh nhân": "BN-0117",
        "Trạng thái người nhiễm": "Tử vong",
        "Ngày tử vong": "31/02/2024",
      }),
      expectDetail: ["Ngày TV không hợp lệ: 31/02/2024"],
    },
  ];

  const covered = new Set();

  for (const tc of cases) {
    const row = app.buildRow(tc.raw, tc.src);
    assert.equal(row.flags[tc.idx], true, `Hồ sơ dòng ${tc.src} phải bật cờ lỗi ${tc.idx + 1}`);
    covered.add(tc.idx);

    const detail = app.logicErrorDetail(row, tc.idx);
    for (const part of tc.expectDetail) {
      assert.ok(detail.includes(part), `Lỗi ${tc.idx + 1}: kỳ vọng "${part}" trong "${detail}"`);
    }
    for (const bad of tc.forbid || []) {
      assert.ok(!detail.includes(bad), `Lỗi ${tc.idx + 1}: KHÔNG được chứa số giấy tờ "${bad}" trong "${detail}"`);
    }

    const item = { sec: "C. Lỗi logic", label: `${tc.idx + 1}. ${app.Tn[tc.idx]}` };
    const tbl = app.zzBuildQualityTable(item, [row]);
    const aoa = tbl.aoa;
    const expectedPromoted = Array.from(app.zzLogicFields[tc.idx]).map((k) => colMap[k]);
    assert.deepEqual(
      Array.from(aoa[0].slice(0, 6)),
      ["STT", "Mã BN", "Dòng trong file HIV INFO", "Số lỗi logic", "Lỗi logic", "Nội dung cần rà soát"],
      `Sheet lỗi ${tc.idx + 1}: 6 cột đầu phải đúng thứ tự`,
    );
    assert.deepEqual(
      Array.from(aoa[0].slice(6, 6 + expectedPromoted.length)),
      expectedPromoted,
      `Sheet lỗi ${tc.idx + 1}: phải đưa đúng các trường của lỗi ${tc.idx + 1} lên đầu`,
    );
    assert.deepEqual(
      Array.from(aoa[0].slice(6 + expectedPromoted.length, 8 + expectedPromoted.length)),
      ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại"],
      `Sheet lỗi ${tc.idx + 1}: sau các trường gây lỗi phải là Tỉnh/TP, Phường/Xã`,
    );
    assert.equal(aoa[1][1], tc.raw["Mã bệnh nhân"], `Cột Mã BN của dòng ${tc.src}`);
    assert.equal(aoa[1][2], tc.src, `Cột Dòng của dòng ${tc.src}`);
    const activeCount = row.flags.filter(Boolean).length;
    assert.equal(aoa[1][3], activeCount, `Số lỗi logic của dòng ${tc.src}`);
    assert.ok(
      aoa[1][4].split("; ").includes(`${tc.idx + 1}. ${app.Tn[tc.idx]}`),
      `Cột Lỗi logic phải chứa đúng tên lỗi ${tc.idx + 1}`,
    );
    for (const part of tc.expectDetail) {
      assert.ok(aoa[1][5].includes(part), `Cột Nội dung cần rà soát thiếu "${part}" ở dòng ${tc.src}`);
    }
    for (const bad of tc.forbid || []) {
      assert.ok(!aoa[1][5].includes(bad), `Cột Nội dung cần rà soát không được lộ số "${bad}"`);
    }
    assert.ok(tbl.highlights[0].size >= 1, `Sheet lỗi ${tc.idx + 1} phải đánh dấu ít nhất 1 ô`);
  }

  assert.equal(covered.size, 15, "Phải phủ đủ toàn bộ 15 lỗi logic");

  // Kiểm tra tô ô đúng dòng và đúng cột:
  // Dòng mắc lỗi 3 nhưng KHÔNG mắc lỗi 2 -> chỉ tô Ngày ARV & Ngày XNKĐ, KHÔNG tô Đối tượng / Đường lây
  const rowErr3Only = app.buildRow(
    baseRaw({
      "Mã bệnh nhân": "BN-E3",
      "Ngày XN khẳng định đầu tiên": "05/05/2021",
      "Ngày điều trị ARV lần đầu": "03/02/2020",
    }),
    301,
  );
  const rowErr2Only = app.buildRow(
    baseRaw({
      "Mã bệnh nhân": "BN-E2",
      "Đối tượng": "Người có quan hệ tình dục đồng giới",
      "Đường lây": "Mã 1 - Lây qua đường máu",
    }),
    302,
  );
  const anyItem = { sec: "C. Lỗi logic", label: "Hồ sơ có ít nhất 1 lỗi logic" };
  const mixTbl = app.zzBuildQualityTable(anyItem, [rowErr3Only, rowErr2Only]);
  // Hợp trường theo thứ tự danh mục: lỗi 2 (risk, route), rồi lỗi 3 (arv, dx), rồi Tỉnh/TP, Xã/Phường
  assert.deepEqual(
    Array.from(mixTbl.headers.slice(6, 12)),
    ["Đối tượng", "Đường lây", "Ngày điều trị ARV lần đầu", "Ngày XN khẳng định đầu tiên", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại"],
    "Sheet 'ít nhất 1 lỗi' phải đưa hợp các trường theo thứ tự danh mục",
  );
  const idxRisk = mixTbl.headers.indexOf("Đối tượng");
  const idxRoute = mixTbl.headers.indexOf("Đường lây");
  const idxArv = mixTbl.headers.indexOf("Ngày điều trị ARV lần đầu");
  const idxDx = mixTbl.headers.indexOf("Ngày XN khẳng định đầu tiên");
  const rIdx3 = mixTbl.rows.findIndex((r) => r._src === 301);
  const rIdx2 = mixTbl.rows.findIndex((r) => r._src === 302);
  assert.deepEqual(
    Array.from(mixTbl.highlights[rIdx3]).sort((a, b) => a - b),
    [idxArv, idxDx].sort((a, b) => a - b),
    "Dòng chỉ mắc lỗi 3 chỉ được tô ô Ngày ARV và Ngày XNKĐ",
  );
  assert.ok(!mixTbl.highlights[rIdx3].has(idxRisk), "Dòng mắc lỗi 3 không mắc lỗi 2 thì ô Đối tượng KHÔNG được tô");
  assert.ok(!mixTbl.highlights[rIdx3].has(idxRoute), "Dòng mắc lỗi 3 không mắc lỗi 2 thì ô Đường lây KHÔNG được tô");
  assert.deepEqual(
    Array.from(mixTbl.highlights[rIdx2]).sort((a, b) => a - b),
    [idxRisk, idxRoute].sort((a, b) => a - b),
    "Dòng chỉ mắc lỗi 2 chỉ được tô ô Đối tượng và Đường lây",
  );

  // Sheet riêng lỗi 3: ngay cả khi dòng mắc thêm lỗi 1, chỉ đưa lên và chỉ tô 2 ô của lỗi 3 (Ngày ARV, Ngày XNKĐ)
  const multiCccd = "079099887766";
  const multiRow = app.buildRow(
    baseRaw({
      "Mã bệnh nhân": "BN-MULTI",
      "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh",
      "Xã/Phường hiện tại": "Phường Bến Nghé",
      "Hiện trạng cư trú theo Tỉnh hiện tại": "Không có thực tế",
      "Số CCCD": multiCccd,
      "Ngày XN khẳng định đầu tiên": "05/05/2021",
      "Ngày điều trị ARV lần đầu": "03/02/2020",
      "Năm sinh": 1890,
    }),
    200,
  );
  const err3SheetTbl = app.zzBuildQualityTable({ sec: "C. Lỗi logic", label: `3. ${app.Tn[2]}` }, [multiRow, rowErr3Only]);
  assert.equal(err3SheetTbl.highlights[0].size, 2, "Sheet lỗi 3: dòng đa lỗi vẫn chỉ tô đúng 2 ô của lỗi 3");
  assert.equal(err3SheetTbl.highlights[1].size, 2, "Sheet lỗi 3: dòng đơn lỗi tô đúng 2 ô");

  // Kiểm tra sắp xếp: Số lỗi giảm dần -> Tỉnh/TP ("Tỉnh Đồng Nai" < "TP. Hồ Chí Minh" theo thứ tự TV) -> Phường/Xã -> Dòng trong file
  const row1B = app.buildRow(baseRaw({ "Tỉnh/TP hiện tại": "Tỉnh Đồng Nai", "Xã/Phường hiện tại": "Phường Tân Phong", "Năm sinh": 1888 }), 50);
  const row1A2 = app.buildRow(baseRaw({ "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh", "Xã/Phường hiện tại": "Phường Bến Thành", "Năm sinh": 1889 }), 10);
  const row1A1Late = app.buildRow(baseRaw({ "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh", "Xã/Phường hiện tại": "Phường An Lạc", "Năm sinh": 1887 }), 90);
  const row1A1Early = app.buildRow(baseRaw({ "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh", "Xã/Phường hiện tại": "Phường An Lạc", "Năm sinh": 1886 }), 12);
  const sortedAoa = app.zzAoa(anyItem, [row1B, row1A1Late, multiRow, row1A2, row1A1Early]);
  assert.deepEqual(
    Array.from(sortedAoa.slice(1)).map((r) => [r[0], r[2], r[3]]),
    [
      [1, 200, 3],
      [2, 50, 1],
      [3, 12, 1],
      [4, 90, 1],
      [5, 10, 1],
    ],
    "Sheet 'Hồ sơ có ít nhất 1 lỗi logic' phải sắp theo số lỗi giảm dần, rồi Tỉnh/TP, Phường/Xã, rồi dòng",
  );
  assert.equal(
    sortedAoa[1][4],
    `1. ${app.Tn[0]}; 3. ${app.Tn[2]}; 10. ${app.Tn[9]}`,
    "Cột Lỗi logic của hồ sơ 3 lỗi phải đúng tên theo Tn và cách nhau bằng '; '",
  );
  assert.ok(!sortedAoa[1][5].includes(multiCccd), "Nội dung cần rà soát không được chứa chuỗi số CCCD");

  // Hồ sơ chỉ bị cờ trùng: kiểm tra cả 3 loại lý do trùng + dòng đối ứng
  const cleanCmndDup = app.buildRow(baseRaw({ "Mã bệnh nhân": "BN-DUP-CMND", "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh", "Xã/Phường hiện tại": "Phường 1" }), 401);
  app.setDup(401, "CMND", 1230);

  const cccdRowA = app.buildRow(baseRaw({ "Mã bệnh nhân": "BN-CCCD-A", "Họ và tên": "Nguyễn Văn A", "Giới tính": "Nam", "Năm sinh": 1985, "Số CCCD": "079085000111" }), 88);
  const cccdRowB = app.buildRow(baseRaw({ "Mã bệnh nhân": "BN-CCCD-B", "Họ và tên": "Trần Văn B", "Giới tính": "Nam", "Năm sinh": 1991, "Số CCCD": "079085000111" }), 402);
  app.setCccdConflicts([cccdRowA, cccdRowB]);

  const suspDupRow = app.buildRow(baseRaw({ "Mã bệnh nhân": "BN-SUSP", "Nghi trùng": "Có" }), 403);

  const anyFlagItem = { sec: "Gộp trùng và cờ", label: "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)" };
  const flagTbl = app.zzBuildQualityTable(anyFlagItem, [cleanCmndDup, cccdRowB, suspDupRow, rowErr3Only]);
  assert.deepEqual(
    Array.from(flagTbl.headers.slice(0, 6)),
    ["STT", "Mã BN", "Dòng trong file HIV INFO", "Số lỗi logic", "Lỗi logic", "Nội dung cần rà soát"],
  );
  // Dòng đầu phải là rowErr3Only (1 lỗi), 3 dòng sau đều 0 lỗi
  assert.equal(flagTbl.aoa[1][2], 301);
  assert.equal(flagTbl.aoa[1][3], 1);

  const findFlagRow = (src) => {
    const idx = flagTbl.rows.findIndex((r) => r._src === src);
    assert.ok(idx >= 0, `Không thấy dòng ${src}`);
    return { row: flagTbl.aoa[idx + 1], hl: flagTbl.highlights[idx] };
  };
  const rCmnd = findFlagRow(401);
  assert.equal(rCmnd.row[3], 0);
  assert.equal(rCmnd.row[4], "(không có lỗi logic – cờ trùng)");
  assert.equal(rCmnd.row[5], "Gộp trùng bước CMND với dòng 1230");
  assert.equal(rCmnd.hl.size, 0, "Dòng chỉ bị cờ trùng không tô ô lỗi logic");

  const rCccd = findFlagRow(402);
  assert.equal(rCccd.row[3], 0);
  assert.equal(rCccd.row[4], "(không có lỗi logic – cờ trùng)");
  assert.equal(rCccd.row[5], "Trùng CCCD nhưng khác Họ tên/Năm sinh với dòng 88");
  assert.equal(rCccd.hl.size, 0);

  const rSusp = findFlagRow(403);
  assert.equal(rSusp.row[3], 0);
  assert.equal(rSusp.row[4], "(không có lỗi logic – cờ trùng)");
  assert.equal(rSusp.row[5], "Nghi trùng (cờ HIV INFO)");
  assert.equal(rSusp.hl.size, 0);

  // Kiểm tra tên sheet rút gọn không cắt giữa chữ và <= 31 ký tự
  const used = new Set(["muc luc"]);
  assert.equal(app.zzSheetName({ sec: "C. Lỗi logic", label: `3. ${app.Tn[2]}` }, 2, used), "C03 ARV trước XNKĐ");
  assert.equal(app.zzSheetName(anyItem, 15, used), "C-Tổng lỗi logic");
  assert.equal(app.zzSheetName({ sec: "Gộp trùng và cờ", label: "Tổng số bản ghi trùng đã loại" }, 0, used), "G-Đã gộp trùng");
  for (let i = 0; i < 15; i++) {
    const sn = app.zzSheetName({ sec: "C. Lỗi logic", label: `${i + 1}. ${app.Tn[i]}` }, i, new Set());
    assert.ok(sn.length > 0 && sn.length <= 31, `Tên sheet lỗi ${i + 1} vượt 31 ký tự: "${sn}"`);
    assert.ok(!/[\\\/\?\*\[\]:]/.test(sn), `Tên sheet lỗi ${i + 1} chứa ký tự cấm: "${sn}"`);
  }

  // Tuyến VIEN không cho phép định danh: không đưa cột Mã BN
  app.setTier({ id: "VIEN", config: { allowIdentifiedExports: false } });
  const vienAoa = app.zzAoa(anyItem, [rowErr3Only]);
  assert.ok(!vienAoa[0].includes("Mã BN"), "Tuyến không cho phép định danh không được xuất cột Mã BN");
  app.setTier(null);

  // Các nhóm A, B, D: giữ nguyên, không thêm 3 cột logic hay tô ô
  for (const sec of ["A. Thiếu thông tin (còn sống)", "B. Xét nghiệm nhiễm mới", "D. Thời gian chuyển GSCB (12 tháng)"]) {
    const otherTbl = app.zzBuildQualityTable({ sec, label: "Mục thử" }, [multiRow]);
    assert.deepEqual(Array.from(otherTbl.headers.slice(0, 3)), ["STT", "Dòng trong file HIV INFO", "Họ và tên"], `Nhóm ${sec} không được thêm cột`);
    assert.ok(!otherTbl.headers.includes("Số lỗi logic"));
    assert.ok(!otherTbl.headers.includes("Lỗi logic"));
    assert.ok(!otherTbl.headers.includes("Nội dung cần rà soát"));
    assert.equal(otherTbl.highlights[0].size, 0);
  }

  console.log("PASS test-logic-detail: đủ 15 ánh xạ lỗi->trường, thứ tự cột, tô ô đúng dòng/cột, cờ trùng có dòng đối ứng, sắp xếp & tên sheet.");
}

run();
