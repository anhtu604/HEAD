"use strict";

// Oracle cho lớp nạp dữ liệu của HEAD 1.0 (app.js, hàm Bi, trước bước chuẩn hóa bản ghi Ne): nhận diện cột (Ti), loại ca
// phụ, cảnh báo định dạng ngày (inspectDateColumns), gộp trùng 3 bước (wi, có và không có quyết định gỡ trùng), nhóm
// nghi trùng Họ tên + Năm sinh + Giới tính (findSuspectHtnsg), trùng CCCD khác người (Oi, zzBuildCccdConflictMap) và
// chuẩn hóa bản ghi (Ne) trên dữ liệu thô và dữ liệu đã gộp trùng, 15 cờ lỗi logic (Ri) trên dữ liệu thô, ngày chốt mặc
// định, ngữ cảnh ngày chốt và kỳ báo cáo (Ee) và tổng hợp chất lượng dữ liệu (Re).
// Ghi oracle/out/pipeline.oracle.json.
//
//   node oracle/pipeline-probes.cjs [--out <thư mục>]
//
// Bộ đầu vào: tiêu đề cột sinh ngẫu nhiên từ các tên cột HEAD 1.0 chấp nhận, bảng nhỏ ngẫu nhiên có nhiều dòng trùng
// (giá trị lấy từ tập nhỏ có biến thể dấu, hoa thường, khoảng trắng, ô null, ô thiếu khóa), bảng lỗi và tệp HIV INFO giả.
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");
const { readTable } = require("./lib/read-table.cjs");
const { toJson } = require("./run.cjs");
const synth = require("./make-synth-hivinfo.cjs");

const FORMAT = 1;
const NBSP = String.fromCharCode(0xa0);
const ZWSP = String.fromCharCode(0x200b);
const BOM = String.fromCharCode(0xfeff);
const EMSP = String.fromCharCode(0x2003);
const IDSP = String.fromCharCode(0x3000);
const LSEP = String.fromCharCode(0x2028);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mọi chuỗi trong thân hàm Ti và danh sách arvEndColumns là tên cột HEAD 1.0 chấp nhận.
function acceptedHeaders() {
  const src = fs.readFileSync(path.join(LEGACY, "src", "app.js"), "utf8");
  const start = src.indexOf("const arvEndColumns = [");
  const end = src.indexOf("  function Ne(t, e, n) {", start);
  if (start < 0 || end < 0) throw new Error("Không tìm thấy hàm Ti trong legacy/src/app.js");
  const names = new Set();
  for (const m of src.slice(start, end).matchAll(/"([^"\\]+)"/g)) names.add(m[1]);
  return [...names];
}

function headerVariants(name) {
  const out = [name, name.toUpperCase(), name.toLowerCase(), " " + name + " ", name.normalize("NFD")];
  out.push(name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D"));
  out.push(name.replace(/ /g, "  "), name.replace(/ /g, NBSP), '"' + name + '"', name.replace(/\//g, " / "));
  out.push(name + " (cũ)", "Tỉnh " + name, name.replace(/ /g, ""), name + ZWSP);
  return out;
}

function columnSets(rand) {
  const accepted = acceptedHeaders();
  const extra = ["STT", "Ghi chú", "Họ tên mẹ", "Ngày sinh", "Tỉnh", "Xã", "Mã", "Ngày", "__EMPTY", "__EMPTY_1", "1", "2024"];
  const pool = [...new Set([...accepted.flatMap(headerVariants), ...extra])];
  const sets = [Object.keys(synth.make({ rows: 1, seed: 1 })[0]), accepted, [...accepted].reverse(), [], extra];
  for (const name of accepted) sets.push([name], headerVariants(name));
  for (let k = 0; k < 600; k++) {
    const n = 1 + Math.floor(rand() * 40);
    const set = new Set();
    for (let i = 0; i < n; i++) set.add(pool[Math.floor(rand() * pool.length)]);
    sets.push([...set]);
  }
  return sets;
}

const NAMES = ["Nguyễn Văn An", "nguyen van an", "NGUYỄN VĂN AN", " Nguyễn  Văn An ", "Nguyễn Văn An".normalize("NFD"),
  "Trần Thị Bình", "Tran Thi Binh", "Lê Đức", "LE DUC", "Đỗ Thị Hà", "", " ", ZWSP, "Không rõ", "na", "N/A", "chưa rõ"];
const SEXES = ["Nam", "nam", "NAM", " Nam", "Nữ", "nu", "NỮ", "", "Không rõ", "không xác định"];
const BIRTHS = ["1980", "1980 ", "1980.0", "1990", "1965", "", "Không xác định", "n/a", "80"];
const CCCDS = ["001080000001", "001 080 000 001", "001-080-000-001", "079090000002", "079090000002" + NBSP, "", " ", "0010800000O1",
  "001080" + EMSP + "000001", "001080" + IDSP + "000001", "001080\t000001", "0790" + LSEP + "90000002", ZWSP + "079090000002", "khong ro"];
const CMNDS = ["123456789", "123 456 789", "987654321", "", BOM + "987654321"];
const DATES = ["03/04/2020", "3/4/2020", "2020-04-03", "03-04-2020", "43924", "43924.75", "03/04/20", "31/02/2020", "01/01/1965",
  "15/06/1969", "01/01/1970", "02/01/1970", "31/12/1969", "", "Không rõ", "abc", "1/1/1950", "04/25/2020", "2020-04-03 08:00",
  "3/4/2020 25:00", "—", "12/13/2020", "00/04/2020", "21915", "25569", "25570"];
const ETHNIC = ["Kinh", "", " ", "Tày", "Khmer", ZWSP];
const NOTES = ["", "a", " ", NBSP, "ghi chú", "0"];
const CASE_TYPES = ["Ca chính", "Ca phụ", "ca phu", " CA PHỤ ", "Ca phụ".normalize("NFD"), "", "Ca phụ 2", "caphu"];

function dedupCases(rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const chance = (p) => rand() < p;
  const STEPS = ["CCCD", "CMND", "XNKĐ"];
  const cases = [];
  for (let k = 0; k < 800; k++) {
    const columns = [];
    const gen = {};
    const add = (names, pool, p = 0.9) => {
      if (!chance(p)) return;
      const name = pick(names);
      if (columns.includes(name)) return;
      columns.push(name);
      gen[name] = pool;
    };
    add(["Mã bệnh nhân", "Mã BN"], null, 0.8);
    add(["Họ và tên", "Họ tên", "HỌ VÀ TÊN"], NAMES, 0.95);
    add(["Giới tính", "Giới"], SEXES, 0.95);
    add(["Năm sinh"], BIRTHS, 0.95);
    add(["Số CCCD", "CCCD"], CCCDS, 0.8);
    add(["Số CMND", "CMND"], CMNDS, 0.7);
    add(["Ngày XN khẳng định đầu tiên", "Ngày XNKĐ"], DATES, 0.85);
    add(["Dân tộc"], ETHNIC, 0.6);
    add(["Ghi chú"], NOTES, 0.5);
    add(["1"], NOTES, 0.15);
    add(["Ngày điều trị ARV lần đầu", "Ngày ARV"], DATES, 0.4);
    add(["Phân loại ca (Ca chính/phụ)"], CASE_TYPES, 0.3);
    // Bảng nhỏ lấy từ vài "người" gốc để tạo nhiều dòng trùng theo từng bước.
    const people = Array.from({ length: 1 + Math.floor(rand() * 6) }, () => {
      const p = {};
      for (const c of columns) p[c] = gen[c] ? pick(gen[c]) : "BN-" + Math.floor(rand() * 5);
      return p;
    });
    const n = 2 + Math.floor(rand() * 30);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const base = pick(people);
      const row = {};
      for (const c of columns) {
        const r = rand();
        if (r < 0.03) continue; // khóa không có trong đối tượng (undefined)
        if (r < 0.05) row[c] = null;
        else if (r < 0.75 || !gen[c]) row[c] = c.startsWith("Mã") ? "BN-" + Math.floor(rand() * 8) : base[c];
        else row[c] = pick(gen[c]);
      }
      rows.push(row);
    }
    const srcs = [];
    let src = 2;
    for (let i = 0; i < n; i++) {
      src += chance(0.2) ? 1 + Math.floor(rand() * 3) : 0;
      srcs.push(src);
      src++;
    }
    let exclusions;
    if (chance(0.4)) {
      exclusions = [];
      const m = 1 + Math.floor(rand() * 8);
      for (let i = 0; i < m; i++) exclusions.push({ step: pick(STEPS), srcA: pick(srcs), srcB: pick(srcs) });
    }
    cases.push({ columns, rows, srcs, exclusions });
  }
  return cases;
}

// Bảng nhỏ cho các nhánh lỗi và các trường hợp thiếu cột của hàm Bi.
function intakeTables() {
  const row = (o) => o;
  return [
    { name: "empty", columns: [], rows: [] },
    { name: "no-province", columns: ["Họ và tên", "Xã/Phường hiện tại"], rows: [row({ "Họ và tên": "A", "Xã/Phường hiện tại": "X" })] },
    { name: "no-commune", columns: ["Tỉnh/TP hiện tại", "Họ và tên"], rows: [row({ "Tỉnh/TP hiện tại": "P", "Họ và tên": "A" })] },
    {
      name: "commune-code-only",
      columns: ["Tỉnh HT", "Mã Xã HT", "Phân loại ca"],
      rows: [
        row({ "Tỉnh HT": "P", "Mã Xã HT": "1", "Phân loại ca": "Ca phụ" }),
        row({ "Tỉnh HT": "P", "Mã Xã HT": "2", "Phân loại ca": "Ca chính" }),
      ],
    },
    {
      name: "all-secondary",
      columns: ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Loại ca"],
      rows: [row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X", "Loại ca": "ca phụ" })],
    },
    {
      name: "row0-missing-key",
      columns: ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ"],
      rows: [row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X" }), row({ "Tỉnh/TP hiện tại": "P", "Xã/Phường hiện tại": "X", "Ngày XNKĐ": "13/25/2020" })],
    },
  ];
}

// Bộ giá trị cho các cột mà Ne đọc.
const MAPROWS = require("../legacy/src/data/maprows.json");
// Ngày xuất dữ liệu cố định (HEAD 1.0 lấy giờ sửa tệp), để cờ "ngày XNKĐ sau ngày xuất dữ liệu" lặp lại được.
const EXPORT_DATE = new Date(2026, 11, 1, 15, 30);
const NE_DATES = [...DATES, "30/11/2026", "01/12/2026", "02/12/2026", "15/01/2027", "45292", "2958465", "1", "29/02/2024", "29/02/2023", "01/01/1900", "31/12/1899", "15/06/1950", "1/1/49", "1/1/50"];
const BIRTH_NUMBERS = ["1980", "1900", "1901", "0", "", "abc", "1980.5", " 1975 ", "0x7BC", "1e3", "2030", "-1980", "1,980", "1975" + NBSP, "Infinity", "2.5e3", "00001990", "1990.",
  // Mốc trên của cờ "Năm sinh không hợp lệ" là năm hiện tại.
  String(new Date().getFullYear()), String(new Date().getFullYear() + 1)];
const CCCD_VALUES = ["", "Không rõ", "001080000001", "001 080 000 001", "079190012345", "079390012345", "079280012345",
  "999080000001", "00108000000", "0010800000001", "00108000000A", "na", "001180000001", "036095001234", "075075000001"];
const TRANSFER_DATES = ["03/04/2020", "02/04/2020", "08/04/2020", "10/04/2020", "11/04/2020", "20/04/2020", "03/05/2020", "04/05/2020",
  "02/07/2020", "03/07/2020", "01/01/2021", "", "abc", "31/02/2020", "01/12/2026", "15/01/2027"];
const YES_NO = ["Có", "co", "Yes", "1", "true", "Không", "", "có ", "TRUE", "0", "Chưa", "Có thể", "10", "yes, đồng ý"];
const SUSPECT_FLAGS = ["", "Có", "nghi trùng", "Yes", "1", "true", "Không", "0", "TRUE", "co", "10"];
const BLOOD_SITES = ["", "Không rõ", "Không rõ", "Không rõ", "PXN A", "Bệnh viện B", "12", "không rõ", " PXN A "];
const ID_VALUES = ["", "Không rõ", "001080000001", "na", " ", "123456789"];
const RISK_VALUES = ["Người có triệu chứng nghi ngờ AIDS", "Triệu chứng AIDS", "LAO PHỔI", "Người tiêm chích ma túy", "NCMT", "Con của người nhiễm HIV mẹ", "Tình dục khác giới", "Nam có quan hệ tình dục đồng giới (MSM)", "msm", "Người nghiện chích ma túy (NCMT)", "PNMT. Thời kỳ mang thai",
  "Phụ nữ mang thai", "Vợ/chồng người nhiễm", "Người bán dâm", "Con của người nhiễm HIV", "Bệnh nhân lao", "Nghi AIDS", "Phạm nhân", "Khác", "", "Không rõ", "abc"];
const ROUTE_VALUES = ["Mã 1 - Lây qua đường máu", "Mã 2 - Lây qua đường tình dục", "Mã 3 - Mẹ truyền sang con", "MA1", "Không rõ", "", "khác", "Tình dục khác giới"];
const ETHNIC_VALUES = ["Kinh", "kinh", "KINH", " Kinh ", "Tày", "H'Mông", "", "Không rõ", "na", "N/A", "Khmer"];
const FACILITIES = ["", "Không rõ", "n/a", "PXN số 1", " PXN số 2 ", "chưa xác định", "Tỉnh Đồng Nai"];
const STATUS_VALUES = ["Còn sống", "Tử vong", "Đã tử vong", "Mất dấu", "", "Không rõ", "Alive"];
const ART_VALUES = ["Đã chết", "dead", "Tử vong (2020)", "Đang điều trị", "ĐANG ĐIỀU TRỊ", "Đang điều trị".normalize("NFD"), " Chuyển đi", "Bỏ trị", "", "Chưa điều trị", "Tử vong", "đang điều trị ARV"];
const DEATH_CAUSES = ["1", "01", "1.0", "1.00", "1.5", "7", "14", "15", "99", "0", "-1", "1; 3", "Lao, 3", "Zona|7", "Zona | Lao", "4;1",
  "Mã 3 - Sốc do sử dụng ma túy quá liều", "ma 3 - soc do su dung ma tuy qua lieu", "MÃ 4 - TỰ TỬ", "Lao", "abc", "", ";", " , ", "Mã 6 - Khác (Ghi rõ)",
  "Mã 8 - x", "Mã 1x", "Mã 1_", "Mã 12", "Mã 7", "Viêm phổi, Mã 5 - Tai nạn", "01 - Tử vong do AIDS", "1e1", "0x1",
  "Lao; Mã 1x", "Zona, Mã 1_", "Lao | Mã 12", "Viêm phổi; Mã 7", "Zona, Mã 4-x", "Lao, Mã 2.", "6, Mã 8 - x, 13"];
const SCREEN_VALUES = ["", "Nhiễm mới", "Nhiễm lâu", "RTRI+", "rtri", "NHIỄM MỚI", "Âm tính"];
const VL_VALUES = ["", "<200", "1000", "Không phát hiện"];
const CONCLUSION_VALUES = ["", "Nhiễm mới", "nhiễm lâu", "RTRI", "NHIỄM MỚI", "Nhiễm mới".normalize("NFD"), "Không"];
const AIDS_VALUES = ["Có", "Không", "Chưa", "AIDS", "giai đoạn AIDS", "No", "0", "1", "", "Có AIDS", "yes", "Chưa AIDS", "khong ro", "TRUE", "Giai đoạn AIDS", "Có thai", "10", "yes no", "Trueish", "AIDS?", "Cờ"];
const RESIDENCE_VALUES = ["Có thực tế tại địa phương", "Không có thực tế tại địa phương", "", "Không tìm thấy",
  "Đang điều trị không yêu cầu rà soát", "ĐANG ĐIỀU TRỊ", "Không thực tế", "không có thực tế", "Chưa xác định", "KHÔNG CÓ THỰC TẾ"];

function recordTables(rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const chance = (p) => rand() < p;
  const provinceVariants = (p) => [p, p.toLowerCase(), p.replace(/^Thành phố /, "TP. "), p.replace(/^(Thành phố|Tỉnh) /, ""), p.normalize("NFD")];
  const communeVariants = (c) => [c, c.toLowerCase(), c.replace(/^(Xã|Phường|Thị trấn|Đặc khu) /, ""), c.normalize("NFD"), c.replace("Phường", "P.")];
  const specs = [
    ["province", ["Tỉnh/TP hiện tại", "Tỉnh HT"], null, 1],
    ["provinceCode", ["Mã Tỉnh/TP hiện tại", "Mã tỉnh hiện tại"], null, 0.4],
    ["commune", ["Xã/Phường hiện tại", "Xã HT"], null, 0.9],
    ["communeCode", ["Mã Xã/Phường hiện tại", "Mã xã hiện tại"], null, 0.4],
    ["dx", ["Ngày XN khẳng định đầu tiên", "Ngày XNKĐ"], NE_DATES, 0.9],
    ["arv", ["Ngày điều trị ARV lần đầu", "Ngày ARV"], NE_DATES, 0.8],
    ["death", ["Ngày tử vong"], NE_DATES, 0.8],
    ["birth", ["Năm sinh"], BIRTH_NUMBERS, 0.9],
    ["sex", ["Giới tính", "Giới"], SEXES, 0.9],
    ["risk", ["Đối tượng", "Đối tượng 2"], RISK_VALUES, 0.85],
    ["route", ["Đường lây"], ROUTE_VALUES, 0.85],
    ["ethnicity", ["Dân tộc"], ETHNIC_VALUES, 0.8],
    ["diagnosisFacility", ["Cơ sở khẳng định đầu tiên", "Nơi XNKĐ"], FACILITIES, 0.6],
    ["detectionSite", ["Nơi phát hiện"], FACILITIES, 0.5],
    ["treatmentFacility", ["Cơ sở điều trị hiện tại"], FACILITIES, 0.5],
    ["resCurrent", ["Hiện trạng cư trú theo Tỉnh hiện tại"], RESIDENCE_VALUES, 0.8],
    ["resPermanent", ["Hiện trạng cư trú theo Tỉnh thường trú"], RESIDENCE_VALUES, 0.6],
    ["cccd", ["Số CCCD"], CCCD_VALUES, 0.7],
    ["cmnd", ["Số CMND"], ID_VALUES, 0.5],
    ["bhyt", ["Số thẻ BHYT"], ID_VALUES, 0.5],
    ["transferSurveillanceDate", ["Ngày chuyển giám sát ca bệnh", "Ngày chuyển GSCB"], TRANSFER_DATES, 0.7],
    ["suspectedDuplicate", ["Nghi trùng"], SUSPECT_FLAGS, 0.5],
    ["consentRecent", ["Đồng ý làm XNNM"], YES_NO, 0.6],
    ["bloodSite", ["Nơi lấy máu"], BLOOD_SITES, 0.6],
    ["status", ["Trạng thái người nhiễm"], STATUS_VALUES, 0.8],
    ["artStatus", ["Trạng thái điều trị hiện tại"], ART_VALUES, 0.8],
    ["deathCause", ["Nguyên nhân tử vong"], DEATH_CAUSES, 0.8],
    ["screen", ["Kết quả sàng lọc nhiễm mới"], SCREEN_VALUES, 0.5],
    ["vl", ["TLVR gần nhất", "Tải lượng virus"], VL_VALUES, 0.5],
    ["recentConclusion", ["Kết luận nhiễm mới"], CONCLUSION_VALUES, 0.5],
    ["aidsStatus", ["Tình trạng AIDS"], AIDS_VALUES, 0.8],
    ["aidsDate", ["Ngày chẩn đoán AIDS"], NE_DATES, 0.6],
    ["vlDate", ["Ngày XN TLVR"], NE_DATES, 0.5],
    ["arvEnd1", ["Ngày kết thúc điều trị"], NE_DATES, 0.4],
    ["arvEnd2", ["Ngày bỏ trị"], NE_DATES, 0.4],
    ["arvEnd3", ["Ngày chuyển đi"], NE_DATES, 0.3],
  ];
  const tables = [];
  for (let k = 0; k < 60; k++) {
    const cols = {};
    for (const [field, names, , p] of specs) if (chance(p)) cols[field] = pick(names);
    const columns = Object.values(cols);
    const rows = [];
    const n = 20 + Math.floor(rand() * 60);
    for (let i = 0; i < n; i++) {
      const place = pick(MAPROWS);
      const value = {
        province: chance(0.85) ? pick(provinceVariants(place[0])) : pick(["", "Tỉnh Không Có", "Hà Nội"]),
        provinceCode: chance(0.8) ? pick([place[3], " " + place[3] + " ", place[3].padStart(3, "0")]) : pick(["", "99"]),
        // Mã chỉ sang xã khác (có thể khác khu vực) với tên xã, để thấy thứ tự tra: tên trước, mã sau.
        otherCode: pick(MAPROWS),
        commune: chance(0.85) ? pick(communeVariants(place[1])) : pick(["", "Xã Giả Định", pick(MAPROWS)[1]]),
        communeCode: chance(0.8) ? pick([place[4], place[4] + " "]) : pick(["", "00000"]),
      };
      if (chance(0.25)) {
        value.provinceCode = value.otherCode[3];
        value.communeCode = value.otherCode[4];
      }
      const row = {};
      for (const [field, , pool] of specs) {
        const col = cols[field];
        if (!col) continue;
        const r = rand();
        if (r < 0.02) continue;
        if (r < 0.04) row[col] = null;
        else row[col] = pool ? pick(pool) : value[field];
      }
      rows.push(row);
    }
    tables.push({ columns, rows, srcs: rows.map((_, i) => i + 2) });
  }
  return tables;
}

// Bản ghi Ne; withFlags thêm 15 cờ Ri như HEAD 1.0 làm trên dữ liệu thô. Ri đọc cột nhận diện (Xt) và ngày xuất dữ liệu
// (Dn) từ trạng thái toàn cục.
function buildRecords(app, rows, srcs, colMap, withFlags) {
  app.setState({ colMap, exportDate: EXPORT_DATE });
  return rows.map((row, i) => {
    const rec = app.Ne(row, srcs[i], colMap);
    if (withFlags) {
      rec.flags = app.Ri(rec);
      rec.anyLogic = rec.flags.some(Boolean);
    }
    return rec;
  });
}

// Bản ghi để ghi ra JSON: bỏ dòng gốc _raw (đã có ở đầu vào) và anyLogic (suy ra từ flags).
const strip = (recs) => recs.map(({ _raw, anyLogic, ...rest }) => rest);

function records(app, rows, srcs, colMap, withFlags) {
  return strip(buildRecords(app, rows, srcs, colMap, withFlags));
}

// Ngày chốt mặc định: Ngày XNKĐ mới nhất trên dữ liệu đã gộp trùng (Bi, bước cuối).
function defaultCutoff(deduped) {
  let z = null;
  for (const h of deduped) h.dxDate && (!z || h.dxDate > z) && (z = h.dxDate);
  return z;
}

// Các ngữ cảnh tổng hợp chất lượng: ngày chốt (ô ngày chốt) và kỳ báo cáo (bộ chọn kỳ).
function qualityContexts(cutoff) {
  return [
    { name: "mặc định", cutoff, period: {} },
    { name: "kỳ 01/2020–06/2024", cutoff, period: { y1: 2020, y2: 2024, m1: 1, m2: 6 } },
    { name: "ngày chốt 31/12/2020", cutoff: new Date(2020, 11, 31), period: {} },
    { name: "ngày chốt 15/03/2023, kỳ đến 12/2023", cutoff: new Date(2023, 2, 15), period: { y2: 2023, m2: 12 } },
    { name: "ngày chốt 31/03/2024, kỳ đến 02/2024", cutoff: new Date(2024, 2, 31), period: { y2: 2024, m2: 2 } },
    { name: "ngày chốt 29/02/2024", cutoff: new Date(2024, 1, 29), period: {} },
    { name: "không có ngày chốt", cutoff: null, period: {} },
    // Năm 0–99 trong new Date(y2, m2, 0) được hiểu là 1900–1999.
    { name: "kỳ năm 2 chữ số", cutoff, period: { y2: 24, m2: 6 } },
  ];
}

// Re trên bản ghi thô (đã có cờ), với trạng thái gộp trùng, trùng CCCD, nghi trùng và ngữ cảnh Ee.
function quality(app, recs, colMap, state, ctx) {
  app.setState({
    colMap,
    exportDate: EXPORT_DATE,
    dupStep: state.dupStep,
    cccdSame: state.cccdSame,
    suspectHtnsg: state.suspect,
    cutoff: ctx.cutoff,
    period: ctx.period,
  });
  const e = app.Ee();
  return {
    context: { name: ctx.name, period: ctx.period, cutoff: e.cutoff, lifeCutoff: e.lifeCutoff, cy: e.cy, dlStart: e.dlStart, dlEnd: e.dlEnd },
    summary: app.Re(recs, e),
  };
}

// Oi và zzBuildCccdConflictMap chỉ đọc dòng gốc (_raw) qua cột nhận diện (Xt) và số dòng nguồn (_src) của bản ghi Ne.
function cccdConflicts(app, rows, srcs, colMap) {
  app.setState({ colMap });
  const recs = rows.map((r, i) => ({ _raw: r, _src: srcs[i] }));
  return { same: app.Oi(recs), conflicts: app.zzBuildCccdConflictMap(recs) };
}

// Các bước của Bi() từ Ti tới Oi, như oracle/run.cjs.
function intake(app, rawAll, keepSecondary) {
  try {
    if (!rawAll.length) throw new Error("File không có dữ liệu");
    const cols = Object.keys(rawAll[0]);
    const colMap = app.Ti(cols);
    if (!colMap.province) throw new Error("Không nhận diện được Tỉnh/TP hiện tại.");
    if (!colMap.commune && !colMap.communeCode) throw new Error("Không nhận diện được tên hoặc mã Xã/Phường hiện tại.");
    const keptRows = [];
    const keptSrcs = [];
    const secondary = [];
    rawAll.forEach((row, idx) => {
      if (colMap.caseType && !keepSecondary && app.dateUtils.isSecondaryCaseValue(row[colMap.caseType])) secondary.push(idx + 2);
      else {
        keptRows.push(row);
        keptSrcs.push(idx + 2);
      }
    });
    const dateFormatWarnings = app.dateUtils.inspectDateColumns(keptRows, colMap);
    const dedup = app.wi(keptRows, cols, colMap, keptSrcs);
    const suspect = app.zzComputeSuspectHtnsg(dedup.rows, dedup.srcs, colMap);
    const cccd = cccdConflicts(app, keptRows, keptSrcs, colMap);
    const raw = buildRecords(app, keptRows, keptSrcs, colMap, true);
    const deduped = buildRecords(app, dedup.rows, dedup.srcs, colMap, false);
    const cutoff = defaultCutoff(deduped);
    const dupStep = new Map();
    for (const group of dedup.audit) for (const src of group.removed) dupStep.set(src, group.step);
    const state = { dupStep, cccdSame: cccd.same, suspect };
    const qualityRuns = qualityContexts(cutoff).map((ctx) => quality(app, raw, colMap, state, ctx));
    return {
      columns: cols,
      colMap,
      secondary,
      keptSrcs,
      dateFormatWarnings,
      dedup,
      suspect,
      cccd,
      records: { raw: strip(raw), deduped: strip(deduped) },
      cutoff,
      quality: qualityRuns,
    };
  } catch (err) {
    return { error: err.message };
  }
}

async function main() {
  const args = { out: path.join(__dirname, "out") };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = argv[++i];
    else throw new Error("Tham số không hợp lệ: " + argv[i]);
  }
  const offset = new Date(2026, 0, 1).getTimezoneOffset();
  if (offset !== -420) throw new Error(`Múi giờ không phải UTC+7 (offset ${offset}). Node chưa nhận TZ.`);

  const app = loadLegacyApp();
  await app.loadCommuneMapping();
  const rand = rng(20261211);

  const columns = columnSets(rand).map((set) => [set, app.Ti(set)]);

  const dedup = dedupCases(rand).map((c) => {
    const colMap = app.Ti(c.columns);
    const result = app.wi(c.rows, c.columns, colMap, c.srcs, c.exclusions);
    return [
      c,
      {
        colMap,
        dateFormatWarnings: app.dateUtils.inspectDateColumns(c.rows, colMap),
        secondary: c.rows.map((r) => (colMap.caseType ? app.dateUtils.isSecondaryCaseValue(r[colMap.caseType]) : false)),
        dedup: result,
        suspect: app.zzComputeSuspectHtnsg(result.rows, result.srcs, colMap),
        cccd: cccdConflicts(app, c.rows, c.srcs, colMap),
      },
    ];
  });

  // Bộ ngẫu nhiên riêng cho Ne, để thêm bảng không làm đổi các bộ ở trên.
  // Mỗi bảng có trạng thái gộp trùng, trùng CCCD, nghi trùng giả lập (Re chỉ đọc các tập này) và chạy Re với các ngữ cảnh.
  const stateRand = rng(20261213);
  const recordCases = recordTables(rng(20261212)).map((t) => {
    const colMap = app.Ti(t.columns);
    const recs = buildRecords(app, t.rows, t.srcs, colMap, true);
    const steps = ["CCCD", "CMND", "XNKĐ"];
    const dupStep = new Map();
    const cccdSame = new Set();
    const bySrc = new Map();
    for (const src of t.srcs) {
      if (stateRand() < 0.1) dupStep.set(src, steps[Math.floor(stateRand() * 3)]);
      if (stateRand() < 0.1) cccdSame.add(src);
      if (stateRand() < 0.15) bySrc.set(src, { groupId: 1 + Math.floor(stateRand() * 5) });
    }
    const state = { dupStep, cccdSame, suspect: { bySrc } };
    const input = {
      ...t,
      state: { dupStep: [...dupStep], cccdSame: [...cccdSame], suspectGroups: [...bySrc].map(([src, g]) => [src, g.groupId]) },
    };
    const qualityRuns = qualityContexts(defaultCutoff(recs)).map((ctx) => quality(app, recs, colMap, state, ctx));
    return [input, { records: strip(recs), quality: qualityRuns }];
  });

  const tables = intakeTables().map((t) => [t, intake(app, t.rows, false)]);

  // Tệp HIV INFO giả: hai cỡ, mỗi cỡ một bản xlsx và một bản CSV UTF-16LE; bản lớn chạy thêm chế độ giữ ca phụ.
  const dataDir = path.join(args.out, "pipeline");
  fs.mkdirSync(dataDir, { recursive: true });
  const files = [];
  for (const spec of [{ rows: 2000, seed: 20261211 }, { rows: 300, seed: 11 }]) {
    const written = synth.write(synth.make(spec), { out: dataDir, ...spec });
    for (const file of written) {
      const raw = readTable(file);
      files.push([{ file: path.basename(file), keepSecondary: false }, intake(app, raw, false)]);
      if (spec.rows === 2000) files.push([{ file: path.basename(file), keepSecondary: true }, intake(app, raw, true)]);
    }
  }

  const result = {
    format: FORMAT,
    timezone: process.env.TZ,
    // Cờ "Năm sinh không hợp lệ" so với năm hiện tại của máy chạy oracle.
    currentYear: new Date().getFullYear(),
    // Ngữ cảnh "không có ngày chốt" dùng ngày hiện tại (Ee: z || new Date()).
    today: new Date(),
    exportDate: EXPORT_DATE,
    logicFlagNames: app.Tn,
    columns, dedup, records: recordCases, tables, files };
  const outFile = path.join(args.out, "pipeline.oracle.json");
  fs.writeFileSync(outFile, toJson(result) + "\n");
  let groups = 0;
  let conflicts = 0;
  for (const [, r] of dedup) {
    groups += r.dedup.audit.length;
    conflicts += r.cccd.same.size;
  }
  console.log(
    `${columns.length} bộ tiêu đề, ${dedup.length} bảng gộp trùng (${groups} nhóm, ${conflicts} dòng trùng CCCD khác người), ${recordCases.reduce((a, [t]) => a + t.rows.length, 0)} bản ghi Ne ngẫu nhiên, ${tables.length} bảng lỗi, ${files.length} lượt tệp → ${outFile}`,
  );
}

module.exports = { recordTables, rng, dedupCases };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
