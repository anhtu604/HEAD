"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadApp(source) {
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
    window.suspectTest = {
      HEADDedup,
      ZZ_SUSPECT_HTNSG_LABEL,
      runPipeline(rawRows, headers, exportDate, tier) {
        window.HEADTier = tier || null;
        Xt = Ti(headers);
        Dn = exportDate;
        const srcs = rawRows.map((_, idx) => idx + 2);
        const dedupRes = wi(rawRows, headers, Xt, srcs);
        vi = dedupRes.audit;
        nn = new Map();
        zzDedupMaster = new Map();
        for (const h of dedupRes.audit) {
          for (const d of h.removed) {
            nn.set(d, h.step);
            zzDedupMaster.set(d, h.master);
          }
        }
        zzSuspectHtnsg = zzComputeSuspectHtnsg(dedupRes.rows, dedupRes.srcs, Xt);
        dt = rawRows.map((h, d) => Ne(h, srcs[d], Xt));
        j = dedupRes.rows.map((h, d) => Ne(h, dedupRes.srcs[d], Xt));
        Mn = Oi(dt);
        zzCccdConflict = zzBuildCccdConflictMap(dt);
        for (const h of dt) {
          h.flags = Ri(h);
          h.anyLogic = h.flags.some(Boolean);
        }
        z = exportDate;
        const q = Re(dt, Ee());
        return {
          dedupRes,
          suspect: zzSuspectHtnsg,
          dt,
          j,
          Mn,
          nn,
          q,
        };
      },
      setTier(tier) {
        window.HEADTier = tier;
      },
      zzDupReasons,
      zzLogicSummary,
      zzBuildQualityTable,
      zzSheetName,
      An,
      summarizeSuspectDuplicates,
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
  return window.suspectTest;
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
  "Ngày điều trị ARV lần đầu",
  "Trạng thái điều trị hiện tại",
];

function makeRow(overrides = {}) {
  return {
    "Mã bệnh nhân": "BN-000",
    "Họ và tên": "Nguyễn Văn Mẫu",
    "Giới tính": "Nam",
    "Năm sinh": "1990",
    "Số CCCD": "",
    "Số CMND": "",
    "Số thẻ BHYT": "",
    "Tỉnh/TP hiện tại": "TP. Hồ Chí Minh",
    "Xã/Phường hiện tại": "Phường Bến Nghé",
    "Hiện trạng cư trú theo Tỉnh hiện tại": "Hiện đang ở địa phương",
    "Hiện trạng cư trú theo Tỉnh thường trú": "Hiện đang ở địa phương",
    "Ngày XN khẳng định đầu tiên": "10/05/2021",
    "Đối tượng": "Tình dục khác giới",
    "Đường lây": "Mã 2 - Lây qua đường tình dục",
    "Dân tộc": "Kinh",
    "Trạng thái người nhiễm": "Còn sống",
    "Ngày tử vong": "",
    "Ngày điều trị ARV lần đầu": "15/05/2021",
    "Trạng thái điều trị hiện tại": "Đang điều trị",
    ...overrides,
  };
}

function run() {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "app.js"), "utf8");
  const app = loadApp(source);
  const exportDate = new Date(2026, 11, 9);

  // Dữ liệu giả kiểm đủ 7 kịch bản:
  // 1. Nhóm 2 hồ sơ (dòng 2, 3): khác dấu, chữ hoa, khoảng trắng trong họ tên -> PHẢI khớp
  // 2. Nhóm 3 hồ sơ (dòng 4, 5, 6): cùng họ tên/năm sinh/giới, khác CCCD & ngày XNKĐ -> PHẢI báo cả 3
  // 3. Thiếu năm sinh (dòng 7, 8) -> KHÔNG báo
  // 4. Thiếu giới / "Không rõ" (dòng 9, 10, 11, 12) -> KHÔNG báo
  // 5. Khác giới (dòng 13 Nam, dòng 14 Nữ) -> KHÔNG báo
  // 6. Đã bị gộp ở 3 bước (CCCD: dòng 15 & 16; XNKĐ: dòng 17 & 18) -> KHÔNG báo lại
  // 7. Cặp bị cờ "Trùng CCCD nhưng khác Họ tên/Năm sinh" (dòng 19 & 20 dùng chung CCCD),
  //    trong đó dòng 19 còn trùng HT+NS+Giới với dòng 21 (khác CCCD) -> dòng 19 phải ghi CẢ HAI lý do!
  const rawRows = [
    // Row 2, 3: Nhóm 2 hồ sơ — khác dấu / hoa thường / khoảng trắng
    makeRow({
      "Mã bệnh nhân": "BN-02",
      "Họ và tên": "Nguyễn   Văn  An",
      "Năm sinh": "1988",
      "Giới tính": "Nam",
      "Số CCCD": "079088000001",
      "Ngày XN khẳng định đầu tiên": "01/03/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-03",
      "Họ và tên": "  NGUYEN VAN AN ",
      "Năm sinh": "1988",
      "Giới tính": "Nam",
      "Số CCCD": "079088000002",
      "Ngày XN khẳng định đầu tiên": "12/06/2022",
    }),

    // Row 4, 5, 6: Nhóm 3 hồ sơ
    makeRow({
      "Mã bệnh nhân": "BN-04",
      "Họ và tên": "Trần Thị Bích",
      "Năm sinh": "1995",
      "Giới tính": "Nữ",
      "Số CCCD": "079195000001",
      "Ngày XN khẳng định đầu tiên": "05/01/2019",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-05",
      "Họ và tên": "trần   thị bích",
      "Năm sinh": "1995",
      "Giới tính": "Nữ",
      "Số CCCD": "079195000002",
      "Ngày XN khẳng định đầu tiên": "08/04/2021",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-06",
      "Họ và tên": "TRAN THI BICH",
      "Năm sinh": "1995",
      "Giới tính": "Nữ",
      "Số CCCD": "079195000003",
      "Ngày XN khẳng định đầu tiên": "19/09/2023",
    }),

    // Row 7, 8: Thiếu năm sinh -> KHÔNG báo
    makeRow({
      "Mã bệnh nhân": "BN-07",
      "Họ và tên": "Lê Văn Thiếu Năm",
      "Năm sinh": "",
      "Giới tính": "Nam",
      "Ngày XN khẳng định đầu tiên": "01/01/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-08",
      "Họ và tên": "Lê Văn Thiếu Năm",
      "Năm sinh": "",
      "Giới tính": "Nam",
      "Ngày XN khẳng định đầu tiên": "02/02/2021",
    }),

    // Row 9, 10: Thiếu giới -> KHÔNG báo
    makeRow({
      "Mã bệnh nhân": "BN-09",
      "Họ và tên": "Phạm Thiếu Giới",
      "Năm sinh": "1985",
      "Giới tính": "",
      "Ngày XN khẳng định đầu tiên": "01/01/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-10",
      "Họ và tên": "Phạm Thiếu Giới",
      "Năm sinh": "1985",
      "Giới tính": "",
      "Ngày XN khẳng định đầu tiên": "02/02/2021",
    }),

    // Row 11, 12: Giới "Không rõ" -> KHÔNG báo
    makeRow({
      "Mã bệnh nhân": "BN-11",
      "Họ và tên": "Hoàng Chưa Rõ Giới",
      "Năm sinh": "1987",
      "Giới tính": "Không rõ",
      "Ngày XN khẳng định đầu tiên": "01/01/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-12",
      "Họ và tên": "Hoàng Chưa Rõ Giới",
      "Năm sinh": "1987",
      "Giới tính": "Không rõ",
      "Ngày XN khẳng định đầu tiên": "02/02/2021",
    }),

    // Row 13, 14: Khác giới -> KHÔNG báo
    makeRow({
      "Mã bệnh nhân": "BN-13",
      "Họ và tên": "Đỗ Minh Khang",
      "Năm sinh": "1992",
      "Giới tính": "Nam",
      "Ngày XN khẳng định đầu tiên": "01/01/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-14",
      "Họ và tên": "Đỗ Minh Khang",
      "Năm sinh": "1992",
      "Giới tính": "Nữ",
      "Ngày XN khẳng định đầu tiên": "02/02/2021",
    }),

    // Row 15, 16: Gộp trùng bước CCCD -> KHÔNG báo lại
    makeRow({
      "Mã bệnh nhân": "BN-15",
      "Họ và tên": "Võ Đã Gộp CCCD",
      "Năm sinh": "1980",
      "Giới tính": "Nam",
      "Số CCCD": "079080005555",
      "Ngày XN khẳng định đầu tiên": "01/01/2018",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-16",
      "Họ và tên": "Võ Đã Gộp CCCD",
      "Năm sinh": "1980",
      "Giới tính": "Nam",
      "Số CCCD": "079080005555",
      "Ngày XN khẳng định đầu tiên": "05/05/2019",
    }),

    // Row 17, 18: Gộp trùng bước XNKĐ -> KHÔNG báo lại
    makeRow({
      "Mã bệnh nhân": "BN-17",
      "Họ và tên": "Bùi Đã Gộp XNKĐ",
      "Năm sinh": "1983",
      "Giới tính": "Nữ",
      "Ngày XN khẳng định đầu tiên": "14/07/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-18",
      "Họ và tên": "Bùi Đã Gộp XNKĐ",
      "Năm sinh": "1983",
      "Giới tính": "Nữ",
      "Ngày XN khẳng định đầu tiên": "14/07/2020",
    }),

    // Row 19, 20, 21: Row 19 & 20 xung đột CCCD; Row 19 & 21 nghi trùng HT+NS+Giới
    makeRow({
      "Mã bệnh nhân": "BN-19",
      "Họ và tên": "Đặng Văn Cả Hai",
      "Năm sinh": "1991",
      "Giới tính": "Nam",
      "Số CCCD": "079091009999",
      "Ngày XN khẳng định đầu tiên": "01/03/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-20",
      "Họ và tên": "Ngô Thị Khác Tên",
      "Năm sinh": "1994",
      "Giới tính": "Nữ",
      "Số CCCD": "079091009999",
      "Ngày XN khẳng định đầu tiên": "02/03/2020",
    }),
    makeRow({
      "Mã bệnh nhân": "BN-21",
      "Họ và tên": "DANG VAN CA HAI",
      "Năm sinh": "1991",
      "Giới tính": "Nam",
      "Số CCCD": "079091008888",
      "Ngày XN khẳng định đầu tiên": "09/09/2022",
    }),
  ];

  // Đối chiếu độc lập: chạy riêng HEADDedup.dedupRows trước để xác nhận danh sách sau gộp KHÔNG ĐỔI
  const colMap = {
    patientCode: "Mã bệnh nhân",
    name: "Họ và tên",
    sex: "Giới tính",
    birth: "Năm sinh",
    cccd: "Số CCCD",
    cmnd: "Số CMND",
    dx: "Ngày XN khẳng định đầu tiên",
  };
  const srcs = rawRows.map((_, i) => i + 2);
  const pureDedup = app.HEADDedup.dedupRows(rawRows, HEADERS, colMap, srcs);
  assert.equal(pureDedup.rows.length, rawRows.length - 2, "Chỉ gộp 2 bản ghi (row 16 bước CCCD và row 18 bước XNKĐ)");
  assert.deepEqual(
    Array.from(pureDedup.srcs),
    [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 20, 21],
    "Danh sách dòng sau gộp trùng 3 bước phải giữ nguyên 18 dòng",
  );

  // Chạy pipeline đầy đủ (tuyến TINH)
  const tinhTier = { id: "TINH", config: { allowIdentifiedExports: true } };
  const res = app.runPipeline(rawRows, HEADERS, exportDate, tinhTier);

  // 1. Danh sách sau gộp KHÔNG ĐỔI (chỉ báo, không gộp)
  assert.equal(res.j.length, pureDedup.rows.length, "Số hồ sơ sau gộp trùng KHÔNG được đổi");
  assert.deepEqual(
    res.j.map((r) => r._src),
    Array.from(pureDedup.srcs),
    "Danh sách dòng sau gộp trùng KHÔNG được đổi",
  );
  assert.deepEqual(Array.from(res.q.dup), [1, 0, 1], "Số bản ghi gộp 3 bước (CCCD=1, CMND=0, XNKĐ=1) không đổi");

  // 2. Đếm nhóm và số hồ sơ nghi trùng mới
  // Nhóm 1: [2, 3] (2 hồ sơ); Nhóm 2: [4, 5, 6] (3 hồ sơ); Nhóm 3: [19, 21] (2 hồ sơ) -> 3 nhóm, 7 hồ sơ
  assert.equal(res.suspect.groupCount, 3, "Phải phát hiện đúng 3 nhóm nghi trùng HT+NS+Giới");
  assert.equal(res.suspect.recordCount, 7, "Phải phát hiện đúng 7 hồ sơ nghi trùng HT+NS+Giới");
  assert.equal(res.q.suspHtnsgGroups, 3, "q.suspHtnsgGroups phải = 3");
  assert.equal(res.q.suspHtnsg, 7, "q.suspHtnsg phải = 7");

  for (const src of [2, 3, 4, 5, 6, 19, 21]) {
    assert.ok(res.suspect.bySrc.has(src), `Dòng ${src} phải nằm trong danh sách nghi trùng HT+NS+Giới`);
  }
  for (const src of [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20]) {
    assert.ok(!res.suspect.bySrc.has(src), `Dòng ${src} KHÔNG được nằm trong danh sách nghi trùng HT+NS+Giới`);
  }

  // 3. Kiểm tra lý do đối ứng (tuyến TINH: kèm Mã BN đối ứng)
  const bySrcRec = new Map(res.dt.map((r) => [r._src, r]));
  assert.deepEqual(Array.from(app.zzDupReasons(bySrcRec.get(2))), [
    "Nghi trùng Họ tên + Năm sinh + Giới với dòng 3 (BN-03)",
  ]);
  assert.deepEqual(Array.from(app.zzDupReasons(bySrcRec.get(4))), [
    "Nghi trùng Họ tên + Năm sinh + Giới với dòng 5 (BN-05), 6 (BN-06)",
  ]);
  assert.deepEqual(Array.from(app.zzDupReasons(bySrcRec.get(6))), [
    "Nghi trùng Họ tên + Năm sinh + Giới với dòng 4 (BN-04), 5 (BN-05)",
  ]);

  // 4. Dòng 19 vừa xung đột CCCD (với dòng 20) vừa nghi trùng HT+NS+Giới (với dòng 21) -> ghi CẢ HAI lý do
  const reasons19 = Array.from(app.zzDupReasons(bySrcRec.get(19)));
  assert.equal(reasons19.length, 2, "Dòng 19 phải có đủ 2 lý do cờ trùng");
  assert.ok(reasons19[0].startsWith("Trùng CCCD nhưng khác "), `Lý do 1 của dòng 19 phải là xung đột CCCD: ${reasons19[0]}`);
  assert.equal(reasons19[1], "Nghi trùng Họ tên + Năm sinh + Giới với dòng 21 (BN-21)");
  const summary19 = app.zzLogicSummary(bySrcRec.get(19), true);
  assert.equal(summary19.names, "(không có lỗi logic – cờ trùng)");
  assert.ok(summary19.detail.includes("Trùng CCCD nhưng khác ") && summary19.detail.includes("Nghi trùng Họ tên + Năm sinh + Giới với dòng 21 (BN-21)"));

  // 5. Các mục "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)" (và bản còn sống) phải tính cả cờ mới
  // Dòng 2..6 và 21 không có lỗi logic, không bị gộp 3 bước, không xung đột CCCD -> chỉ có cờ mới nhưng An() phải true!
  for (const src of [2, 3, 4, 5, 6, 19, 21]) {
    assert.equal(app.An(bySrcRec.get(src)), true, `An(dòng ${src}) phải là true`);
  }
  // Tổng số hồ sơ có ít nhất 1 cờ:
  // - 7 dòng nghi trùng HT+NS+Giới (2,3,4,5,6,19,21)
  // - dòng 20 xung đột CCCD (chưa trùng với 7 dòng trên)
  // - dòng 16, 18 bị gộp 3 bước
  // - dòng 7, 8 lỗi logic năm sinh trống (lỗi 10)
  // => tổng 7 + 1 + 2 + 2 = 12 hồ sơ (cả 12 đều còn sống)
  assert.equal(res.q.anyF, 12, "q.anyF phải tính cả 7 hồ sơ nghi trùng HT+NS+Giới (tổng 12)");
  assert.equal(res.q.alAnyF, 12, "q.alAnyF phải tính cả hồ sơ còn sống có cờ mới (tổng 12)");

  // 6. Kiểm tra bảng chất lượng cho mục mới: cột lý do + tô đỏ 3 ô Họ tên, Năm sinh, Giới + tên sheet
  const suspItem = { sec: "Gộp trùng và cờ", label: app.ZZ_SUSPECT_HTNSG_LABEL, dedup: true };
  const suspRows = res.dt
    .filter((h) => res.suspect.bySrc.has(h._src))
    .sort((x, y) => res.suspect.bySrc.get(x._src).groupId - res.suspect.bySrc.get(y._src).groupId || x._src - y._src);
  const tbl = app.zzBuildQualityTable(suspItem, suspRows, false);
  assert.deepEqual(
    Array.from(tbl.headers.slice(0, 9)),
    [
      "STT",
      "Mã BN",
      "Dòng trong file HIV INFO",
      "Số lỗi logic",
      "Lỗi logic",
      "Nội dung cần rà soát",
      "Họ và tên",
      "Năm sinh",
      "Giới tính",
    ],
    "Bảng nghi trùng HT+NS+Giới phải đưa 3 cột Họ tên, Năm sinh, Giới lên ngay sau Nội dung cần rà soát",
  );
  const idxName = tbl.headers.indexOf("Họ và tên");
  const idxBirth = tbl.headers.indexOf("Năm sinh");
  const idxSex = tbl.headers.indexOf("Giới tính");
  for (let i = 0; i < suspRows.length; i++) {
    assert.deepEqual(
      Array.from(tbl.highlights[i]).sort((a, b) => a - b),
      [idxName, idxBirth, idxSex].sort((a, b) => a - b),
      `Dòng thứ ${i + 1} của mục nghi trùng HT+NS+Giới phải tô đỏ đúng 3 ô Họ tên, Năm sinh, Giới`,
    );
  }
  assert.equal(app.zzSheetName(suspItem, 0, new Set(["muc luc"])), "G06 Nghi trùng HT-NS-Giới");

  // 7. Tuyến Viện/TW: không xuất cột Mã BN và không kèm Mã BN đối ứng trong lý do
  app.setTier({ id: "VIEN", config: { allowIdentifiedExports: false } });
  const reasons2Vien = Array.from(app.zzDupReasons(bySrcRec.get(2)));
  assert.deepEqual(reasons2Vien, ["Nghi trùng Họ tên + Năm sinh + Giới với dòng 3"]);
  assert.ok(!reasons2Vien[0].includes("BN-03"), "Tuyến Viện không được lộ Mã BN đối ứng");
  const vienTbl = app.zzBuildQualityTable(suspItem, suspRows, false);
  assert.ok(!vienTbl.headers.includes("Mã BN"), "Tuyến Viện không được có cột Mã BN");
  app.setTier(tinhTier);

  // 8. Báo cáo Xã/Tỉnh (summarizeSuspectDuplicates): cộng loại mới và ghi chi tiết theo loại
  // Trong res.dt: gộp 3 bước = 2 (row 16, 18), xung đột CCCD = 2 (row 19, 20), HT+NS+Giới = 7 (2,3,4,5,6,19,21).
  // Vì dòng 19 vừa xung đột CCCD vừa HT+NS+Giới, tổng bản ghi duy nhất = 2 + 2 + 7 - 1 = 10.
  const dupSum = app.summarizeSuspectDuplicates(res.dt);
  assert.equal(dupSum.total, 10, "Tổng số ca nghi trùng duy nhất phải = 10 (dòng 19 không đếm trùng 2 lần)");
  assert.equal(dupSum.merged, 2);
  assert.equal(dupSum.conflict, 2);
  assert.equal(dupSum.htnsg, 7);
  assert.equal(dupSum.htnsgGroups, 3);
  assert.equal(dupSum.detail, "gộp 3 bước: 2; xung đột CCCD: 2; HT+NS+Giới: 7");

  console.log(
    "PASS test-suspect-htnsg: nhóm 2 & 3, chuẩn hóa dấu/khoảng trắng, thiếu NS/giới, khác giới, không báo lại ca đã gộp 3 bước, ghi đủ 2 lý do khi trùng CCCD khác TT, tô đỏ 3 ô, tuyến Viện ẩn Mã BN, báo cáo chi tiết theo loại, danh sách sau gộp không đổi.",
  );
}

run();
