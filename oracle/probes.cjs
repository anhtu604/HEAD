"use strict";

// Oracle cho từng hàm cơ bản của HEAD 1.0: chạy mỗi hàm trên một bộ đầu vào lớn và ghi cặp (đầu vào, kết quả) để
// HEAD 2.0 so khớp từng hàm (tests/Head.Parity.Tests). Không cần tệp dữ liệu: bộ đầu vào gồm các trường hợp biên viết
// tay, danh mục tỉnh, xã của HEAD 1.0 và toàn bộ giá trị ô của bộ dữ liệu giả.
//
//   node oracle/probes.cjs [--out <thư mục>]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { loadLegacyApp } = require("./lib/legacy-app.cjs");
const { toJson } = require("./run.cjs");
const synth = require("./make-synth-hivinfo.cjs");
const MAPROWS = require("../legacy/src/data/maprows.json");

const FORMAT = 1;

// Khoảng trắng và ký tự ẩn mà JS và .NET xử lý khác nhau.
const SPACES = [" ", " ", " ", "　", " ", "\u0085", "﻿", "​", "‌", "‍", "\t", "\v", "\f", "\r\n", " ", "᠎"];

const TEXT_EDGES = [
  "", " ", "  ", " ", "﻿", "​",
  "Hà Nội", " Hà Nội ", "﻿Hà Nội​", "Hà Nội", "HÀ NỘI", "hà nội", "Ha Noi", "ha  noi",
  "Hà Nội".normalize("NFD"), "Thành phố Hà Nội", "Thành Phố Hồ Chí Minh", "TP. Hồ Chí Minh", "TP.Hồ Chí Minh", "Tp Hồ Chí Minh",
  "tp.hcm", "Tỉnh Đồng Nai", "TỈNH ĐỒNG NAI", "tinh dong nai", "Thanh pho Can Tho", "Đắk Lắk", "Đăk Lăk", "Đắc Lắc",
  "Đặc khu Côn Đảo", "Xã Thới Lai", "xã thới lai", "Phường 1", "Thị trấn Cái Bè", "thi tran cai be", "Phường Bến Nghé",
  "Phường Bến Nghé".normalize("NFD"), "Hoà Bình", "Hòa Bình", "Thuỵ Khuê", "Thụy Khuê", "Quý", "Qúy", "Khoẻ", "Khỏe",
  "İstanbul", "ΣΟΦΟΣ", "Straße", "ǅ", "ﬁ", "Ⅻ", "١٢٣", "１２３", "0123456789", "a-b_c.d/e", "ĐĐđđ", "Ơ Ư ơ ư",
  "Mã 1 - Lây qua đường máu", "MA1", "Mã 2 - Lây qua đường tình dục", "Mã 3 - Mẹ truyền sang con", "Không rõ", "khác",
  "Còn sống", "CÒN SỐNG", "còn sống ", "Alive", "Tử vong", "Đã tử vong", "đã chết", "Dead", "Mất dấu",
  "Đang điều trị", "ĐANG ĐIỀU TRỊ", "Đang điều trị".normalize("NFD"), "Chuyển đi", "Bỏ trị", "Chưa điều trị",
  "Ca phụ", "ca phụ", " CA PHỤ ", "Ca phụ", "Ca phu", "Ca chính", "caphu", "Ca  phụ", "Ca phụ".normalize("NFD"),
  "Người có quan hệ tình dục đồng giới", "Nam có quan hệ tình dục đồng giới (MSM)", "msm", "NAM MSM", "MSMs",
  "PNMT. Giai đoạn chuyển dạ, đẻ", "PNMT. Thời kỳ mang thai", "Phụ nữ mang thai", "Người nghiện chích ma túy (NCMT)",
  "Vợ, chồng của người nhiễm HIV", "Vợ/chồng người nhiễm", "Bạn tình của người nhiễm HIV", "Người bán dâm", "Mại dâm",
  "Người mua dâm", "Con của người nhiễm HIV", "Bệnh nhân lao", "Người có triệu chứng nghi ngờ AIDS", "Nghi AIDS",
  "Người mắc nhiễm trùng lây truyền qua đường tình dục", "Phạm nhân", "Trại viên cai nghiện", "Người cho máu",
  "Khám tuyển nghĩa vụ quân sự", "NVQS", "Tình dục khác giới", "Các đối tượng khác", "Khác", "Chưa rõ", "lao",
];

const DATE_EDGES = [
  "", " ", "03/04/2026", "3/4/2026", "03-04-2026", "03.04.2026", "2026-04-03", "2026/04/03", "2026.4.3",
  "03/04/2026 14:25:09", "3/4/2026 08:05", "3/4/2026 8:05 PM", "3/4/2026 13:05 PM", "3/4/2026 0:05 AM",
  "3/4/2026 12:60", "3/4/2026 24:00", "03/04/2026T14:25", "2026-04-03T14:25:09+07:00", "2026-04-03T14:25:09Z",
  "2026-04-03 14:25:09.123456", "2026-04-03 14:25:09.1234567", "2026-04-03T25:00", "2026-04-03 abc",
  "31/02/2026", "29/02/2026", "29/02/2024", "31/04/2026", "2026-02-31", "04/25/2026", "12/31/2025", "13/13/2026",
  "00/01/2026", "01/00/2026", "03/04/26", "15/08/98", "3/4/26", "31/02/26", "1/1/49", "1/1/50", "1/1/00", "1/1/99",
  "01/01/1899", "31/12/1899", "01/01/1900", "28/02/1900", "01/03/1900", "31/12/9999", "01/01/10000",
  "45292", "45292.5", "45292.50000", "46115", "60", "59", "61", "1", "0", "2958465", "2958466", "1234", "12345",
  "1234567", "12345678", "-45292", "45292.", ".5", "1e5", "  03/04/2026  ", " 03/04/2026​",
  "﻿2026-04-03", "０３/０４/２０２６", "03/04/2026 14:25", "03/04/2026\t14:25", "Không rõ", "không rõ", "Chưa rõ",
  "N/A", "na", "NULL", "none", "-", "–", "—", "--", "Không có thông tin", "chưa xác định", "abc", "2026", "4/2026",
  "T4/2026", "03/04/2026 14:25:09 +0700", "03/04/2026 14:25:09 +07:00", "2026-4-3", "2026-04-3", "3/04/2026",
];

const SERIALS = [-1, 0, 0.5, 1, 1.9, 59, 59.99, 60, 60.5, 61, 366, 367, 1462, 25569, 45292, 45292.999, 46115, 2958465, 2958465.5, 2958466, NaN, Infinity];

function corpus() {
  const values = new Set([...TEXT_EDGES, ...DATE_EDGES]);
  for (const sp of SPACES) {
    values.add(sp + "Hà Nội" + sp);
    values.add("Hà" + sp + "Nội");
    values.add("Ca" + sp + "phụ");
    values.add("03/04/2026" + sp + "14:25");
    values.add(sp + "03/04/2026" + sp);
  }
  // Phân loại: mỗi từ khóa đặt giữa văn bản khác, viết hoa, tách dấu, có tiền tố mã.
  const KEYWORDS = [
    "không rõ", "chưa rõ", "mang thai", "pnmt", "chích", "ncmt", "đồng giới", "msm", "bán dâm", "mại dâm", "mua dâm",
    "con của người nhiễm", "với người nhiễm", "vợ, chồng", "vợ/chồng", "bạn tình", "bệnh nhân lao", "nghi ngờ", "nghi aids",
    "nhiễm trùng", "phạm nhân", "trại viên", "trại giam", "tạm giam", "giáo dưỡng", "cai nghiện", "máu", "quân sự", "nvqs",
    "tình dục khác giới", "khác", "Lây qua đường máu", "Tiêm chích ma túy", "Truyền máu", "Tai nạn nghề nghiệp",
    "Lây qua đường tình dục", "Tình dục đồng giới", "Tình dục khác giới", "Mẹ truyền sang con", "Mã 1", "Mã 2", "Mã 3",
    "ma1", "MA 2", "Mã3-", "còn sống", "alive", "tử vong", "đã tử vong", "đã chết", "dead", "đang điều trị", "chuyển đi",
    "Ca phụ", "msmx", "xmsm", "MSM.", "(MSM)",
  ];
  for (const k of KEYWORDS) {
    for (const v of [k, k.toUpperCase(), k[0].toUpperCase() + k.slice(1), k.normalize("NFD"), `Nhóm ${k} khác`, `${k} (ghi chú)`, `  ${k} `, k.replace(/ /g, "  ")]) {
      values.add(v);
    }
  }
  for (const g of ["MSM", "NCMT", "Tình dục khác giới", "Bạn tình/vợ chồng NN HIV", "Người bán dâm", "Người mua dâm", "PNMT", "Con của NN HIV",
    "Bệnh nhân lao", "Nghi ngờ AIDS", "Người mắc STI", "Phạm nhân/trại viên", "Người cho máu", "Khám tuyển NVQS", "Khác", "Không rõ"]) {
    values.add(g);
    values.add(g.toUpperCase());
    values.add(g.toLowerCase());
  }
  // Lưới ngày: ngày 0–32, tháng 0–13, năm 2 và 4 chữ số, ba dấu phân cách, có và không có giờ.
  const seps = ["/", "-", "."];
  const times = ["", " 0:00", " 23:59:59", " 12:00 AM", " 12:30 pm", " 13:00 PM", "T08:15", " 8:15:30.5 +07:00", " 99:99"];
  let k = 0;
  for (let dd = 0; dd <= 32; dd++) {
    for (let mm = 0; mm <= 13; mm++) {
      for (const yy of ["1899", "1900", "1999", "2000", "2024", "2025", "9999", "00", "24", "49", "50", "99"]) {
        const sep = seps[k % 3];
        const time = times[k % times.length];
        k++;
        values.add(`${dd}${sep}${mm}${sep}${yy}${time}`);
        values.add(`${String(dd).padStart(2, "0")}/${String(mm).padStart(2, "0")}/${yy}`);
        if (yy.length === 4) values.add(`${yy}${sep}${mm}${sep}${dd}${time}`);
      }
    }
  }
  for (let s = 1; s < 70000; s += 997) values.add(String(s + 0.25 * (s % 4)));
  for (const r of MAPROWS) for (const v of r) values.add(String(v));
  for (const row of synth.make({ rows: 600, seed: 7 })) for (const v of Object.values(row)) values.add(v instanceof Date ? "" : String(v));
  return [...values];
}

function main() {
  const out = path.join(__dirname, "out");
  const args = process.argv.slice(2);
  const outDir = args[0] === "--out" ? args[1] : out;

  if (new Date(2026, 0, 1).getTimezoneOffset() !== -420) throw new Error("Oracle phải chạy với múi giờ UTC+7 (Asia/Ho_Chi_Minh)");
  const app = loadLegacyApp();
  const f = app.fn;
  const d = app.dateUtils;
  const texts = corpus();

  const map1 = (fn) => texts.map((t) => [t, fn(t)]);
  const result = {
    format: FORMAT,
    legacy: "HEAD 1.0 (legacy/src/app.js)",
    timezone: process.env.TZ,
    clean: map1(f.H),
    provinceKey: map1(f.G),
    alnumKey: map1(f.at),
    toneLast: map1(f.ne),
    communeKeys: map1(f.ee),
    headerKey: map1(f.xe),
    stripProvincePrefix: map1(f.Rt),
    riskGroup: map1(f.Jn),
    riskRaw: map1(f.Ce),
    isMsm: map1(f.$i),
    routeGroup: map1(f.$e),
    isAlive: map1(f.wt),
    isDead: map1(f.ke),
    isOnArt: map1(f.ie),
    parseDate: map1((t) => d.parseViDate(t)),
    parseDate1904: map1((t) => d.parseViDate(t, { date1904: true })),
    parseSerial: SERIALS.map((n) => [n, d.parseViDate(n)]),
    parseSerial1904: SERIALS.map((n) => [n, d.parseViDate(n, { date1904: true })]),
    dateIssue: map1((t) => d.detectDateFormatIssue(t)),
    isSecondary: map1((t) => d.isSecondaryCaseValue(t)),
    ageGroupNew: [],
    ageGroupAlive: [],
    findColumn: [],
  };

  // Ne gọi Number(ô năm sinh) trước khi tính nhóm tuổi, nên đầu vào luôn là số (có thể NaN).
  for (const raw of [null, 0, 1900, 1950, 1990, 2000, 2007, 2008, 2011, 2012, 2026, 2030, "1990", "abc", "", " 1985 ", "1985.7"]) {
    const birth = typeof raw === "string" ? Number(raw) : raw;
    for (const year of [null, 2005, 2010, 2026]) {
      const date = year == null ? null : new Date(year, 5, 15);
      result.ageGroupNew.push([[birth, date], f.Ci(birth, date)]);
      result.ageGroupAlive.push([[birth, date], f.be(birth, date)]);
    }
  }

  // Nhận diện cột: danh sách tiêu đề có biến thể khoảng trắng, hoa thường, dấu ngoặc kép, rồi tìm theo các tên chấp nhận.
  const headerSets = [
    synth.HEADERS,
    synth.HEADERS.map((h) => h.toUpperCase()),
    synth.HEADERS.map((h) => ` ${h} `),
    synth.HEADERS.map((h) => h.normalize("NFD")),
    ["Tỉnh HT", "Xã HT", "Ngày XNKĐ", "Giới", "Họ tên", "“Năm sinh”", "Đối tượng 2", "Đường lây 2", "Trạng thái 2", "Ngày ARV"],
    ["Mã Tỉnh/TP hiện tại", "Mã Phường/Xã hiện tại", "Phân loại ca", "Loại ca", "CCCD", "CMND"],
  ];
  const nameLists = [
    ["Tỉnh HT", "Tỉnh/TP hiện tại", "Tỉnh hiện tại"],
    ["Xã HT", "Xã/Phường hiện tại", "Phường/Xã hiện tại", "Xã hiện tại", "Phường xã hiện tại"],
    ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên"],
    ["Giới", "Giới tính"],
    ["Năm sinh"],
    ["Họ và tên", "Họ tên"],
    ["Số CCCD", "CCCD"],
    ["Phân loại ca (Ca chính/phụ)", "Phân loại ca (Ca chính / phụ)", "Phân loại ca", "Loại ca (Ca chính/phụ)", "Loại ca"],
    ["Không có cột này"],
  ];
  for (const headers of headerSets) for (const names of nameLists) result.findColumn.push([[headers, names], f.P(headers, names)]);

  // Tra xã ba mức với bảng ánh xạ của HEAD 1.0, theo tên tỉnh và tên xã viết theo nhiều cách.
  return app.loadCommuneMapping().then(() => {
    const { byName, byCode } = app.communeLookup();
    const lookups = [];
    const seen = new Set();
    const variants = (s) => [s, s.toUpperCase(), s.normalize("NFD"), s.replace(/^(Xã|Phường|Thị trấn|Đặc khu)\s+/, ""), f.G(s), ` ${s} `];
    MAPROWS.forEach((r, i) => {
      if (i % 3 !== 0) return; // một phần ba danh mục là đủ phủ, giữ tệp gọn
      for (const p of [r[0], f.Rt(r[0]), r[0].toUpperCase()]) {
        for (const c of variants(r[1])) {
          const key = f.G(p) + "\u0000" + c;
          if (seen.has(key)) continue;
          seen.add(key);
          lookups.push([[p, c], byName.get(f.G(p), c)]);
        }
      }
    });
    for (const [p, c] of [["Hà Nội", "Không có xã này"], ["", ""], ["Thành phố Hà Nội", ""], ["Không có tỉnh", "Phường 1"]]) {
      lookups.push([[p, c], byName.get(f.G(p), c)]);
    }
    // Tên trùng nhập nhằng: cùng khóa ánh xạ tới hai khu vực khác nhau.
    const ambiguous = [];
    byName.m.forEach((m, level) => m.forEach((v, k) => v !== null && typeof v === "object" && ambiguous.push([level, k])));
    result.communeLookup = lookups;
    result.communeAmbiguousKeys = ambiguous;
    result.communeByCode = [...byCode.entries()].slice(0, 400);

    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, "primitives.oracle.json");
    fs.writeFileSync(file, toJson(result) + "\n");
    const n = Object.values(result).reduce((a, v) => a + (Array.isArray(v) ? v.length : 0), 0);
    console.log(`${texts.length} chuỗi đầu vào, ${n} cặp → ${file}`);
  });
}

main().catch((e) => {
  console.error(e.stack || String(e));
  process.exit(1);
});
