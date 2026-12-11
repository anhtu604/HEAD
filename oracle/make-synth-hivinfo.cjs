"use strict";

// Sinh tệp HIV INFO giả (hoàn toàn hư cấu) cho oracle, có cài sẵn các trường hợp biên của HEAD 1.0:
// trùng theo CCCD, CMND, Ngày XNKĐ; ca phụ; ngày dạng chuỗi, ô Date và số serial; ngày không tồn tại; trùng CCCD
// khác người; tử vong; điều trị ARV. Cùng seed cho cùng tệp.
//
//   node oracle/make-synth-hivinfo.cjs [--rows 2000] [--seed 20261211] [--out oracle/out/data]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { XLSX } = require("./lib/read-table.cjs");

function parseArgs(argv) {
  const args = { rows: 2000, seed: 20261211, out: path.join(__dirname, "out", "data") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--rows") args.rows = Number(argv[++i]);
    else if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

// mulberry32: bộ sinh số giả ngẫu nhiên nhỏ, đủ cho dữ liệu thử.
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
  "Tỉnh/TP thường trú",
  "Hiện trạng cư trú theo Tỉnh thường trú",
  "Ngày XN khẳng định đầu tiên",
  "Cơ sở khẳng định đầu tiên",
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
  "Kết quả XN bằng sinh phẩm nhanh",
  "Kết luận chẩn đoán nhiễm mới",
  "Ngày chuyển giám sát ca bệnh",
  "Nghi trùng",
  "Phân loại ca (Ca chính/phụ)",
];

const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương"];
const MIDDLE = ["Văn", "Thị", "Hữu", "Minh", "Thanh", "Ngọc", "Quốc", "Kim", "Đức", "Thu"];
const GIVEN = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Khánh", "Lâm", "Mai", "Nam", "Phúc", "Quân", "Sơn", "Tâm", "Uyên", "Việt", "Yến"];
// Tên tỉnh và xã lấy từ bảng ánh xạ của HEAD 1.0 (danh mục hành chính công khai), để phần lớn hồ sơ ghép được khu vực.
const MAPROWS = require("../legacy/src/data/maprows.json");
const PROVINCES = [
  ["Thành phố Hồ Chí Minh", "079"],
  ["Thành phố Hà Nội", "001"],
  ["Tỉnh Đồng Nai", "075"],
  ["Thành phố Cần Thơ", "092"],
];
const COMMUNES = new Map(PROVINCES.map(([p]) => [p, MAPROWS.filter((r) => r[0] === p).map((r) => r[1])]));
for (const [p, list] of COMMUNES) if (!list.length) throw new Error("Bảng ánh xạ không có xã nào của " + p);
const RISKS = [
  ["Tình dục khác giới", "Mã 2 - Lây qua đường tình dục"],
  ["Nam có quan hệ tình dục đồng giới (MSM)", "Mã 2 - Lây qua đường tình dục"],
  ["Người nghiện chích ma túy (NCMT)", "Mã 1 - Lây qua đường máu"],
  ["Phụ nữ mang thai", "Mã 2 - Lây qua đường tình dục"],
  ["Bệnh nhân lao", "Không rõ"],
  ["Con của người nhiễm HIV", "Mã 3 - Mẹ truyền sang con"],
  ["Khác", ""],
];
const ETHNIC = ["Kinh", "Kinh", "Kinh", "Kinh", "Tày", "Khmer", "Hoa", "H'Mông", ""];
const RESIDENCE = ["Có thực tế tại địa phương", "Có thực tế tại địa phương", "Không có thực tế tại địa phương", "Không tìm thấy", ""];
const RAPID = ["Nhiễm mới", "Nhiễm lâu", "", ""];
const DEATH_CAUSES = ["01 - Tử vong do AIDS", "02 - Tử vong do quá liều ma túy", "05 - Tai nạn", ""];

function make(args) {
  const rand = rng(args.seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const chance = (p) => rand() < p;
  const digits = (n) => Array.from({ length: n }, () => int(0, 9)).join("");
  const dmy = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  const excelSerial = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);

  // Ô ngày theo nhiều dạng như tệp xuất thật: chuỗi dd/mm/yyyy, ô Date của Excel, số serial, d/m/yy.
  const dateCell = (d) => {
    const form = rand();
    if (form < 0.55) return dmy(d);
    if (form < 0.8) return d;
    if (form < 0.9) return excelSerial(d);
    return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
  };

  const people = [];
  for (let i = 0; i < args.rows; i++) {
    const sex = chance(0.7) ? "Nam" : "Nữ";
    const family = pick(FAMILY);
    const middle = sex === "Nữ" && chance(0.6) ? "Thị" : pick(MIDDLE);
    const [province, provinceCode] = pick(PROVINCES);
    const birth = int(1955, 2008);
    const dx = new Date(int(2005, 2026), int(0, 11), int(1, 28));
    let [risk, route] = pick(RISKS);
    if (risk === "Phụ nữ mang thai" && chance(0.8) && sex === "Nam") risk = "Tình dục khác giới";
    const dead = chance(0.15);
    const death = dead ? new Date(Math.min(Date.now(), dx.getTime() + int(30, 4000) * 86400000)) : null;
    const arv = !dead || chance(0.5) ? new Date(dx.getTime() + int(0, 400) * 86400000) : null;
    const rapid = dx.getFullYear() >= 2019 ? pick(RAPID) : "";
    people.push({
      "Mã bệnh nhân": `GIA-${String(i + 1).padStart(6, "0")}`,
      "Họ và tên": `${family} ${middle} ${pick(GIVEN)}`,
      "Giới tính": sex,
      "Năm sinh": chance(0.02) ? "" : birth,
      "Số CCCD": chance(0.7) ? provinceCode + digits(9) : "",
      "Số CMND": chance(0.3) ? digits(9) : "",
      "Số thẻ BHYT": chance(0.5) ? "GD4" + digits(12) : "",
      "Tỉnh/TP hiện tại": province,
      "Xã/Phường hiện tại": chance(0.95) ? pick(COMMUNES.get(province)) : `Xã Giả Định ${int(1, 9)}`,
      "Hiện trạng cư trú theo Tỉnh hiện tại": pick(RESIDENCE),
      "Tỉnh/TP thường trú": chance(0.85) ? province : pick(PROVINCES)[0],
      "Hiện trạng cư trú theo Tỉnh thường trú": pick(RESIDENCE),
      "Ngày XN khẳng định đầu tiên": chance(0.01) ? "31/02/2024" : chance(0.01) ? "" : dateCell(dx),
      "Cơ sở khẳng định đầu tiên": `Phòng xét nghiệm khẳng định số ${int(1, 6)}`,
      "Đối tượng": risk,
      "Đường lây": route,
      "Dân tộc": pick(ETHNIC),
      "Trạng thái người nhiễm": dead ? "Tử vong" : chance(0.05) ? "Mất dấu" : "Còn sống",
      "Ngày tử vong": death ? dateCell(death) : "",
      "Nguyên nhân tử vong": dead ? pick(DEATH_CAUSES) : "",
      "Ngày điều trị ARV lần đầu": arv ? dateCell(arv) : "",
      "Trạng thái điều trị hiện tại": dead ? "Tử vong" : arv ? pick(["Đang điều trị", "Đang điều trị", "Bỏ trị", "Chuyển đi"]) : "Chưa điều trị",
      "Tình trạng AIDS": chance(0.2) ? "Có" : "Không",
      "Ngày chẩn đoán AIDS": "",
      "Kết quả XN bằng sinh phẩm nhanh": rapid,
      "Kết luận chẩn đoán nhiễm mới": rapid === "Nhiễm mới" && chance(0.7) ? pick(["Nhiễm mới", "Nhiễm lâu"]) : "",
      "Ngày chuyển giám sát ca bệnh": chance(0.8) ? dateCell(new Date(dx.getTime() + int(0, 200) * 86400000)) : "",
      "Nghi trùng": "",
      "Phân loại ca (Ca chính/phụ)": "Ca chính",
    });
  }

  // Cài các trường hợp biên vào cuối tệp: bản sao trùng theo từng bước, ca phụ, trùng CCCD khác người.
  const copy = (src, changes) => ({ ...src, ...changes, "Mã bệnh nhân": `GIA-${String(people.length + 1).padStart(6, "0")}` });
  const planted = [];
  for (let k = 0; k < Math.max(5, args.rows / 50); k++) {
    const a = people[int(0, args.rows - 1)];
    if (a["Số CCCD"]) planted.push(copy(a, { "Số CMND": "", "Dân tộc": "", "Ngày XN khẳng định đầu tiên": "" }));
    const b = people[int(0, args.rows - 1)];
    if (b["Số CMND"]) planted.push(copy(b, { "Số CCCD": "", "Hiện trạng cư trú theo Tỉnh hiện tại": "" }));
    const c = people[int(0, args.rows - 1)];
    if (c["Ngày XN khẳng định đầu tiên"]) planted.push(copy(c, { "Số CCCD": "", "Số CMND": "", "Họ và tên": c["Họ và tên"].toUpperCase() }));
    const d = people[int(0, args.rows - 1)];
    planted.push(copy(d, { "Phân loại ca (Ca chính/phụ)": pick(["Ca phụ", "ca phụ", " CA PHỤ "]) }));
    const e = people[int(0, args.rows - 1)];
    if (e["Số CCCD"]) planted.push(copy(people[int(0, args.rows - 1)], { "Số CCCD": e["Số CCCD"] }));
  }
  for (const row of planted) people.splice(int(0, people.length), 0, row);
  return people;
}

function write(rows, args) {
  fs.mkdirSync(args.out, { recursive: true });
  const sheet = XLSX.utils.json_to_sheet(rows, { header: HEADERS, cellDates: true, dateNF: "dd/mm/yyyy" });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "DATA");
  const base = `hivinfo-synth-${args.rows}-${args.seed}`;
  const xlsxFile = path.join(args.out, base + ".xlsx");
  fs.writeFileSync(xlsxFile, XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true }));

  // Bản CSV UTF-16LE có BOM, như khi người dùng lưu lại từ Excel ("Unicode Text" đổi đuôi).
  const csv = XLSX.utils.sheet_to_csv(sheet, { FS: ",", dateNF: "dd/mm/yyyy" });
  const csvFile = path.join(args.out, base + "-utf16.csv");
  fs.writeFileSync(csvFile, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, "utf16le")]));
  return [xlsxFile, csvFile];
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const rows = make(args);
  for (const file of write(rows, args)) console.log(`${rows.length} dòng → ${file}`);
}

module.exports = { make, write, HEADERS };
