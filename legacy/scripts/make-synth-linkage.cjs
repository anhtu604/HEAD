const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("../src/vendor/xlsx.js");
const testdata = path.join(__dirname, "..", "testdata");
const target = path.join(testdata, "synth");
const open = filename => XLSX.read(fs.readFileSync(path.join(testdata, filename)), { type: "buffer" });
const rows = (workbook, sheet) => XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, defval: "" });
const trim = v => String(v ?? "").trim();
const ascii = v => trim(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, m => m === "Đ" ? "D" : "d");
const folded = v => ascii(v).toLowerCase().replace(/[^a-z0-9]/g, "");
const col = {
  name: "Họ tên", sex: "Giới tính", year: "Năm sinh", cccd: "Số CCCD", cmnd: "Số CMND", bhyt: "Số thẻ BHYT",
  dx: "Ngày XN khẳng định đầu tiên", status: "Trạng thái người nhiễm",
  permProvince: "Tỉnh/TP thường trú", permCommune: "Phường/Xã thường trú",
  curProvince: "Tỉnh/TP hiện tại", curCommune: "Phường/Xã hiện tại",
};
const sheetDate = value => {
  const parsed = XLSX.SSF.parse_date_code(value);
  if (!parsed) return "";
  return [parsed.y, String(parsed.m).padStart(2, "0"), String(parsed.d).padStart(2, "0")].join("-");
};

// Tái tạo đầu vào đã gộp của app cho fixture, độc lập với engine ghép nối.
function loadHivRows() {
  const [headers, ...data] = rows(open("HIV_INFO_DATA_mau.xlsx"), "DuLieu");
  let records = data.map(values => Object.fromEntries(headers.map((field, i) => [field, values[i] ?? ""])));
  for (const field of [col.cccd, col.cmnd, col.dx]) {
    const grouped = new Map();
    const removed = new Set();
    records.forEach((record, i) => {
      const parts = [record[col.name], record[col.sex], record[col.year], field === col.dx ? sheetDate(record[field]) : record[field]].map(folded);
      if (parts.some(part => !part)) return;
      const id = parts.join("|");
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(i);
    });
    for (const indices of grouped.values()) {
      if (indices.length < 2) continue;
      const sorted = indices.slice().sort((a, b) => (records[a][col.dx] || Infinity) - (records[b][col.dx] || Infinity) || a - b);
      const master = records[sorted[0]];
      const donors = indices.slice().sort((a, b) => (records[b][col.dx] || 0) - (records[a][col.dx] || 0) || a - b);
      for (const k of headers) {
        if (!trim(master[k])) {
          const donor = donors.find(i => trim(records[i][k]));
          if (donor !== undefined) master[k] = records[donor][k];
        }
      }
      for (const i of sorted.slice(1)) removed.add(i);
    }
    records = records.filter((_, i) => !removed.has(i));
  }
  return records;
}

const provinceCodes = new Set("001 002 004 006 008 010 011 012 014 015 017 019 020 022 024 025 026 027 030 031 033 034 035 036 037 038 040 042 044 045 046 048 049 051 052 054 056 058 060 062 064 066 067 068 070 072 074 075 077 079 080 082 083 084 086 087 089 091 092 093 094 095 096".split(" "));
const validCccd = row => {
  const id = trim(row[col.cccd]);
  const year = Number(row[col.year]);
  const digit = (year < 2000 ? 0 : 2) + (row[col.sex] === "Nữ" ? 1 : 0);
  return /^\d{12}$/.test(id) && provinceCodes.has(id.slice(0, 3)) &&
    id.slice(3, 6) === String(digit) + String(year).slice(-2) ? id : "";
};
const validCmnd = row => /^\d{9}$/.test(trim(row[col.cmnd])) && !/^0+$/.test(trim(row[col.cmnd]));
const uuid = i => "SYNTH-UUID-" + String(i + 1).padStart(5, "0");
const caseCode = i => "SYNTH-OPC-" + String(i + 1).padStart(5, "0");
const variant = (value, i) => i % 3 === 0 ? "  " + ascii(value).toUpperCase().replace(/ /g, "   ") + "  " :
  i % 3 === 1 ? trim(value).toLowerCase() : value;
const fakeRow = i => ({
  [col.name]: "Mẫu OPC riêng " + i, [col.sex]: i % 2 === 0 ? "Nam" : "Nữ", [col.year]: 1985,
  [col.permProvince]: i % 2 === 0 ? "Tiền Giang" : "Bến Tre", [col.permCommune]: "Phường Mẫu",
});
const setData = (header, values, extra = {}) => header.map((label, i) => extra[i] ?? values[label] ?? "");
function save(book, filename) {
  fs.writeFileSync(path.join(target, filename), XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true }));
}

function generate() {
  const hiv = loadHivRows();
  const selected = new Set();
  const planned = [];
  const known = [];
  const eligible = hiv.map((row, index) => ({ row, index })).filter(({row}) =>
    row[col.name] && ["Nam", "Nữ"].includes(row[col.sex]) && +row[col.year] >= 1900);
  function take(tier, predicate, options) {
    const next = eligible.find(({ row, index }) => !selected.has(index) && predicate(row));
    if (!next) throw new Error("Không đủ hồ sơ mẫu cho tầng " + tier);
    selected.add(next.index);
    const p = { ...next, tier, ...options };
    planned.push(p);
    return p;
  }
  const cutoff = "2024-07-01";
  const scenarioPlans = [
    ["TH1", "Tử vong", "Tử vong", true],
    ["TH2", "Còn sống", "Tử vong", true],
    ["TH3", "Còn sống", "", true],
    ["TH4", "Tử vong", "", false],
    ["TH5", "Tử vong", "Tử vong", false],
    ["TH6", "Còn sống", "Tử vong", false],
  ];
  for (const [scenario, status, reason, a6] of scenarioPlans) {
    const p = take(1, row => row[col.status] === status && validCccd(row) &&
      (status !== "Tử vong" || sheetDate(row["Ngày tử vong"]) && sheetDate(row["Ngày tử vong"]) <= cutoff), { reason, a6, scenario });
    known.push(p);
  }
  for (let i = 0; i < 3; i++) take(1, validCmnd, { legacy: true, reason: i === 0 ? "Chuyển đi" : "Bỏ trị" });
  const totalPairs = Math.round(hiv.length * 0.6);
  const definitions = [
    row => Boolean(validCccd(row)), row => Boolean(row[col.dx]),
    row => /^[A-Za-z0-9.\s-]+$/.test(trim(row[col.bhyt])) && /\d/.test(row[col.bhyt]),
    row => Boolean(row[col.permProvince] && row[col.permCommune]),
    row => Boolean(row[col.curProvince] && row[col.curCommune]),
  ];
  for (let t = 1; t <= definitions.length; t++) {
    const targetCount = Math.floor(t * totalPairs / 5);
    while (planned.length < targetCount) take(t, row => row[col.status] === "Còn sống" && definitions[t - 1](row),
      { reason: ["", "", "Chuyển đi", "Bỏ trị", "Mất dấu", ""][planned.length % 6] });
  }
  const pairs = planned.map((p, hmedIdx) => ({ hivIdx: p.index, hmedIdx, tier: p.tier }));
  const ambiguity = [];
  for (let i = 0; i < 3; i++) {
    const a = take(1, row => row[col.status] === "Còn sống" && validCccd(row), { reason: "" });
    const first = planned.length - 1;
    planned.push({ ...a, reason: "Chuyển đi" });
    ambiguity.push({ hivIdxs: [a.index], hmedIdxs: [first, first + 1], tier: 1 });
  }
  const a6OnlyHiv = eligible.find(({ row, index }) => !selected.has(index) && row[col.status] === "Còn sống" && validCccd(row));
  const hmedOnlyStart = planned.length;
  for (let i = 0; i < 31; i++) planned.push({ row: fakeRow(i), reason: i === 0 ? "Tử vong" : i === 1 ? "Chuyển đi" : "", noEpisode: i === 2 });

  const template = open("HMED_xoa_dinh_danh.xlsx");
  const hmed = XLSX.utils.book_new();
  const [people, episodes, visits, labs, tb] = template.SheetNames;
  const headings = Object.fromEntries(template.SheetNames.map(sheet => [sheet, rows(template, sheet).slice(0, sheet === people ? 3 : 2)]));
  const lists = Object.fromEntries(template.SheetNames.map(sheet => [sheet, []]));
  const add = (sheet, fields, extra) => lists[sheet].push(setData(headings[sheet][1], fields, extra));
  const statuses = {
    "Đang điều trị": 0, "Chuyển đến": 0, "Chuyển đi": 0, "Bỏ trị / Mất dấu": 0, "Tử vong": 0, "Chưa có đợt điều trị": 0,
  };
  planned.forEach((p, i) => {
    const row = p.row;
    const isOld = i === 0;
    const overdue = !p.reason && (i === hmedOnlyStart + 4 || i === hmedOnlyStart + 5);
    const birthValue = i % 3 === 0 ? row[col.year] + "-02-04" : i % 3 === 1 ? "04/02/" + row[col.year] : String(row[col.year]);
    const record = {
      "STT": i + 1, "Mã bệnh án": caseCode(i), "Mã UUID của bệnh nhân": uuid(i),
      "Họ tên": variant(row[col.name], i), "Giới tính": row[col.sex],
      "Năm sinh": i % 4 === 0 ? row[col.year] : "", "Ngày sinh": birthValue,
      "CMND/CCCD": p.tier === 1 ? (p.legacy ? row[col.cmnd] : validCccd(row)) + (i % 2 ? ".0" : "") :
        i === hmedOnlyStart + 3 ? "999384123456" : "",
      "Số thẻ BHYT": p.tier === 3 ? row[col.bhyt] : "",
      "Ngày hết hạn BHYT": p.tier === 3 ? "31/12/2024" : "",
      "Ngày khẳng định HIV": p.tier === 2 ? row[col.dx] : "",
      "Cơ sở": "OPC Mẫu Tiền Giang", "Tên cơ sở": "OPC Mẫu Tiền Giang", "Tỉnh": "Tiền Giang", "Tên tỉnh": "Tiền Giang",
      "Nhóm đối tượng": i % 2 ? "TCMT" : "MSM; Tù nhân",
      "Loại bệnh nhân": p.noEpisode ? "" : i % 7 === 0 ? "Bệnh nhân chuyển tuyến" : "Bệnh nhân mới",
      "Ngày bắt đầu điều trị": p.noEpisode ? "" : "2022-01-03",
      "Ngày bắt đầu ĐT thuốc kháng HIV": p.noEpisode ? "" : "2022-01-03",
      "Ngày kết thúc điều trị": p.reason ? "2024-05-10" : "",
      "Lý do kết thúc điều trị": isOld ? "Chuyển đi" : p.reason,
      "Ngày khám gần nhất": p.noEpisode ? "" : overdue ? "2024-03-01" : "2024-05-01",
      "Ngày hẹn khám gần nhất": p.noEpisode ? "" : overdue ? "2024-04-01" : "2024-07-15",
      "Phác đồ ban đầu": "TDF/3TC/DTG", "Tải lượng virut gần nhất": i % 8 === 0 ? "242" : "",
    };
    const geography = {};
    if (p.tier === 4) {
      Object.assign(geography, { 12: "Tỉnh " + row[col.permProvince].replace(/^Tỉnh /i, ""), 13: "Xã " + row[col.permCommune].replace(/^(Xã|Phường) /i, "") });
    } else if (!p.tier) {
      Object.assign(geography, { 18: row[col.permProvince], 20: row[col.permCommune] });
    }
    if (p.tier === 5) Object.assign(geography, { 15: row[col.curProvince], 16: "Phường " + row[col.curCommune].replace(/^(Xã|Phường) /i, "") });
    // Một ca T1 có đủ cả bốn đối soát lệch và chênh ngày biết trước.
    if (i === 0) {
      Object.assign(geography, { 12: "Tỉnh Mẫu Lệch", 13: "Xã Mẫu Lệch", 15: "Tỉnh Mẫu Lệch", 16: "Phường Mẫu Lệch" });
      const date = sheetDate(row[col.dx]);
      record["Ngày khẳng định HIV"] = Number(row[col.dx]) + 1;
      record["Nhóm đối tượng"] = row["Đối tượng"] === "PNMT" ? "TCMT" : "PNMT";
      if (!date) throw new Error("Ca đối soát mẫu phải có ngày XNKĐ");
    }
    add(people, record, geography);
    if (!p.noEpisode) {
      const ending = { ...record, "Lý do kết thúc điều trị": p.reason };
      add(episodes, { ...ending, "Ngày khám cuối cùng": record["Ngày khám gần nhất"], "Ngày hẹn khám cuối cùng": record["Ngày hẹn khám gần nhất"] });
      if (isOld) add(episodes, { ...ending, "Ngày bắt đầu điều trị": "2019-01-01", "Ngày kết thúc điều trị": "2020-01-01",
        "Lý do kết thúc điều trị": "Bỏ trị" });
      add(visits, { ...record, "Ngày khám": record["Ngày khám gần nhất"], "Ngày hẹn khám": record["Ngày hẹn khám gần nhất"],
        "Phác đồ điều trị mới": "TDF/3TC/DTG", "Sàng lọc lao": i % 2 ? "Không sàng lọc" : "Âm tính" });
      if (isOld) add(visits, { ...record, "Ngày bắt đầu điều trị": "2019-01-01", "Ngày khám": "2020-01-01",
        "Ngày hẹn khám": "2020-02-01", "Phác đồ điều trị mới": "TDF/3TC/EFV" });
    }
    if (i < 4) {
      add(labs, { ...record, "Loại xét nghiệm": i === 3 ? "Xét nghiệm CD4" : "Xét nghiệm tải lượng virus",
        "Ngày xét nghiệm": "2024-05-01", "Kết quả xét nghiệm": ["Không phát hiện", "Có phát hiện", "Có phát hiện", "123"][i],
        "Kết quả xét nghiệm chi tiết": ["", "120", "1.500", ""][i] });
      add(tb, { ...record, "Ngày sàng lọc": "2024-05-01", "Kết quả sàng lọc lao": "Âm tính",
        "Có điều trị bệnh": i === 0 ? "Có" : "Không", "Ngày bắt đầu điều trị lao": i === 0 ? "2024-05-20" : "" });
    }
    const status = p.noEpisode ? "Chưa có đợt điều trị" : p.reason === "Chuyển đi" || p.reason === "Tử vong" ? p.reason :
      p.reason || overdue ? "Bỏ trị / Mất dấu" : i % 7 === 0 ? "Chuyển đến" : "Đang điều trị";
    statuses[status]++;
  });

  for (const sheet of template.SheetNames) {
    const output = XLSX.utils.aoa_to_sheet([...headings[sheet], ...lists[sheet]]);
    const source = template.Sheets[sheet];
    if (source["!merges"]) output["!merges"] = source["!merges"].filter(range => range.e.r < headings[sheet].length);
    XLSX.utils.book_append_sheet(hmed, output, sheet);
  }
  const a6 = XLSX.utils.book_new();
  const a6Headers = ["TT", "Ngày tháng năm ghi sổ", "Ngày tháng năm nhập liệu vào phần mềm", "Đơn vị nhập",
    "Họ và tên", "Giới tính", "Ngày tháng năm sinh", "ĐDCN/ Giấy tờ tùy thân", "Địa chỉ", "Nghề nghiệp",
    "Dân tộc", "Ngày tháng tử vong", "Nơi tử vong", "Nguyên nhân chính gây tử vong", "Mã VN",
    "Đã khám/điều trị tại CSYT trong vòng …", "Được CBYT chăm sóc khi tử vong", "Được cấp giấy báo tử",
    "Người thu thập", "Số điện thoại người nhà …", "Ghi chú"];
  const entryA6 = (i, name, sex, year, document, date, cause, code) => [
    i + 1, "31-05-2024", "01-06-2024", "Việt Nam/Tiền Giang/Xã Mẫu A6/",
    name.toUpperCase(), sex, "15-11-" + year, document, "12 Đường Mẫu", "Không rõ", "Kinh",
    date, "Tại nhà", cause, code, "Không rõ", "Không rõ", "Có", "", "0999888777666_PHONETEST", "",
  ];
  const fromHiv = (p, i, date, cause, code) => entryA6(i, p.row[col.name], p.row[col.sex], p.row[col.year],
    i % 2 ? validCccd(p.row) : Number(validCccd(p.row)), date, cause, code);
  const a6Data = [
    fromHiv(known[0], 0, "12-05-2024", "Lao", "2. Lao (A15-A19)"),
    fromHiv(known[1], 1, "11-05-2024", "Bệnh liên quan HIV", "3. Bệnh do HIV (B20-B24)"),
    fromHiv(known[2], 2, "21-05-2024", "Viêm phổi", "45. Viêm phổi (J12-J18)"),
    fromHiv(a6OnlyHiv, 3, "22-05-2024", "Tự tử", "76. Cố ý tự hại (X60-X84)"),
    entryA6(4, "Chỉ Sổ A6 Mẫu", "Nữ", "1985", "", "30-05-2024", "", "51. Suy thận (N17-N19)"),
  ];
  const sheetA6 = XLSX.utils.aoa_to_sheet([
    [], ["Đơn vị báo cáo: Trạm Y tế Xã Mẫu A6"], ["SỔ THEO DÕI TỬ VONG"], ["Báo cáo tháng 05/2024"],
    ["Ngày kết xuất báo cáo: 01/06/2024"], a6Headers, a6Headers.map((_, i) => i + 1), ...a6Data,
  ]);
  XLSX.utils.book_append_sheet(a6, sheetA6, "Sheet 1");
  const expected = {
    hivCount: hiv.length, hmedCount: planned.length, a6Count: a6Data.length, cutoff, pairs, ambiguous: ambiguity, statuses,
    scenarios: known.map(({ scenario, index }, hmedIdx) => ({
      scenario, hivIdx: index, hmedIdx, a6Idx: hmedIdx < 3 ? hmedIdx : null,
      dateSource: hmedIdx < 3 ? "A6" : hmedIdx === 3 ? "HIV INFO" : "HMED",
    })),
    a6OnlyHiv: a6OnlyHiv.index, unmatchedA6: 1,
    transferredIn: statuses["Chuyển đến"],
    a6Matched: 4, matchedThree: 1,
    invalidCccdIdx: hmedOnlyStart + 3, overdueIndices: [hmedOnlyStart + 4, hmedOnlyStart + 5],
  };
  fs.mkdirSync(target, { recursive: true });
  save(hmed, "HMED_synth.xlsx");
  save(a6, "A6_synth.xlsx");
  fs.writeFileSync(path.join(target, "expected.json"), JSON.stringify(expected, null, 2) + "\n");
  return { hiv: hiv.length, hmed: planned.length, pairs: pairs.length, ambiguous: ambiguity.length, a6: a6Data.length };
}

if (require.main === module) console.table(generate());
module.exports = { generate, loadHivRows };
