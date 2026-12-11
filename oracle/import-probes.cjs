"use strict";

// Oracle cho lớp đọc tệp của HEAD 1.0: SheetJS 0.18.5 bản vendor (legacy/src/vendor/xlsx.js) với đúng tùy chọn của
// app.js (hàm ki). Ghi oracle/out/import.oracle.json gồm:
//   - jsNumber: Number#toString, toFixed, toPrecision, toExponential trên bộ số cài sẵn và số ngẫu nhiên có seed;
//   - ssf: XLSX.SSF.format(định dạng, giá trị, {date1904}) trên các mã định dạng dựng sẵn và định dạng tùy chỉnh;
//   - dates: Date.parse (bộ đọc ngày của V8), fuzzydate và fuzzynum của SheetJS trên bộ chuỗi ngày, số;
//   - files: các tệp xlsx tự dựng và tệp HIV-INFO giả do SheetJS ghi (oracle/out/import/*.xlsx), mỗi tệp đọc bằng
//     một bản SheetJS mới như Worker của HEAD 1.0, ghi tiêu đề theo thứ tự Object.keys và từng dòng;
//   - csv: các tệp CSV (oracle/out/import/*.csv) đọc như HEAD 1.0 (BOM, TextDecoder, XLSX.read kiểu string); mục có
//     "lech" là nội dung HEAD 2.0 cố ý báo lỗi (Phụ lục B.1 của thiết kế).
//
//   node oracle/import-probes.cjs [--out <thư mục>]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { LEGACY } = require("./lib/legacy-app.cjs");
const { toJson } = require("./run.cjs");
const { buildXlsx, XLSX_CASES } = require("./lib/xlsx-cases.cjs");
const synth = require("./make-synth-hivinfo.cjs");

const FORMAT = 1;
const XLSX_PATH = path.join(LEGACY, "src", "vendor", "xlsx.js");

// Mỗi lần gọi trả một bản SheetJS mới (bảng định dạng SSF là trạng thái toàn cục của thư viện).
function freshXlsx() {
  delete require.cache[require.resolve(XLSX_PATH)];
  return require(XLSX_PATH);
}

// Bộ sinh số có seed (mulberry32) để bộ đầu vào lặp lại được.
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

const NUMBER_EDGES = [
  0, -0, 1, -1, 0.5, -0.5, 1.5, 2.5, -2.5, 0.05, 0.15, 0.25, 0.35, 1.005, 1.045, 1.45, 8.345, 1.255, 0.1 + 0.2, 1 / 3,
  2 / 3, 10, 100, 1000, 12345, 123456, 1234567, 12345678, 123456789, 1234567890, 12345678901, 123456789012,
  1234567890123, 12345678901234, 123456789012345, 1234567890123456, 12345678901234567, 2 ** 31 - 1, 2 ** 31, -(2 ** 31),
  2 ** 32, 2 ** 53, 2 ** 53 + 2, 9007199254740993, 1e15, 1e16, 1e20, 1e21, 1.5e21, 1e22, 1e100, 1e300, 1.7976931348623157e308,
  1e-5, 1e-6, 1e-7, 1.5e-7, 1e-10, 1e-100, 5e-324, 2.2250738585072014e-308, 0.000001234, 0.0001234, 0.001234, 0.01234,
  0.1234, 45292, 45292.5, 45292.25, 45292.999988426, 45292.99999, 46115.604166666664, 2958465, 2958465.99999, 0.999999,
  0.9999999, 0.99999999, 59.99999, 60, 61, 1462, 25569, 9.995, 99.995, 999.9995, 0.045, 0.0045, 4.35, 4.345, 1e-4, 9.5e-5,
  123.456, -123.456, 0.000123456789, 98765.4321, 3.14159265358979, 2.718281828459045, 1.7976931348623157e100,
  NaN, Infinity, -Infinity,
];

function numberCorpus() {
  const out = [...NUMBER_EDGES];
  const r = rng(20261211);
  for (let i = 0; i < 1500; i++) {
    const exp = Math.floor(r() * 40) - 20;
    const mant = r() * 10;
    let v = mant * Math.pow(10, exp);
    if (r() < 0.3) v = -v;
    if (r() < 0.15) v = Math.round(v * 100) / 100;
    if (r() < 0.1) v = Math.floor(v);
    out.push(v);
  }
  for (let i = 0; i < 300; i++) out.push(Math.round(r() * 60000) + Math.round(r() * 86400) / 86400);
  return out;
}

function jsNumberProbes(values) {
  const res = { toString: [], toFixed: [], toPrecision: [], toExponential: [] };
  const attempt = (fn) => {
    try {
      return fn();
    } catch (e) {
      return { $error: e.constructor.name };
    }
  };
  for (const v of values) {
    res.toString.push([v, String(v)]);
    for (let f = 0; f <= 20; f += f < 12 ? 1 : 4) res.toFixed.push([[v, f], attempt(() => v.toFixed(f))]);
    for (let p = 1; p <= 21; p += p < 17 ? 1 : 4) res.toPrecision.push([[v, p], attempt(() => v.toPrecision(p))]);
    for (let f = 0; f <= 20; f += f < 10 ? 1 : 5) res.toExponential.push([[v, f], attempt(() => v.toExponential(f))]);
  }
  return res;
}

const CUSTOM_FORMATS = [
  "0", "0.0", "0.000", "#,##0", "#,##0.00", "#,##0.000", "0%", "0.0%", "0.00%", "%0", "0.00E+00", "0.0E+0", "##0.0E+0", "###0.0E+0",
  "0E+0", "0.00E-00", "0.000E+00", "# ?/?", "# ??/??", "# ???/???", "?/?", "??/??", "0/4", "# ?/8", "# ??/16", "0 ?/100",
  "dd/mm/yyyy", "d/m/yy", "dd-mm-yyyy", "yyyy-mm-dd", "dd/mm/yyyy hh:mm", "dd/mm/yyyy hh:mm:ss", "d/m/yyyy h:mm AM/PM",
  "mm/dd/yyyy", "m/d/yyyy", "dd.mm.yyyy", "d mmm yyyy", "d mmmm yyyy", "dddd, d mmmm yyyy", "ddd dd/mm", "mmmmm", "yy", "e",
  "hh:mm", "h:mm:ss", "h:mm:ss.0", "h:mm:ss.00", "[h]:mm:ss", "[mm]:ss", "[ss]", "[hh]", "mm:ss.000", "h A/P", "hh:mm a/p",
  "[$-409]dd/mm/yyyy", "[$-42A]dd/mm/yyyy", "[$-F800]dddd\\,\\ mmmm\\ dd\\,\\ yyyy", "[$-F400]h:mm:ss\\ AM/PM",
  "[$VND] #,##0", "#,##0 [$₫-42A]", "[$$-409]#,##0.00", "\"$\"#,##0.00", "$#,##0", "$ #,##0.00", "#,##0 \"đ\"", "#,##0\\ \"VNĐ\"",
  "#,##0;-#,##0", "#,##0;(#,##0)", "#,##0;[Red]-#,##0", "0;-0;0;@", "0.00;-0.00;\"-\"", "0;0;\"zero\"", "General;General;General;@",
  "[>=100]0;[<0]-0.0;0.00", "[<10]\"small\";[>=10]\"big\"", "[=1]\"one\";0", "[Red]0", "[Blue][>0]0;[Red]0",
  "@", "@\" text\"", "\"Mã: \"@", "General", "general", "GENERAL", "0_);(0)", "_(* #,##0_);_(* (#,##0);_(* \"-\"_);_(@_)",
  "00000", "000-00-0000", "(###) ###-####", "###-####", "0#", "#", "#.##", "0.#", "#.0#", "#,###", "##,###", "###,###",
  "###,##0.00", "#,###.00", "###,###.00", "00,000.00", "#,##0,", "#,##0,,", "0.0,,\"M\"", "#,##0.0,\"K\"", "000.000",
  "0.00?", "??0.00", "#?.??", "* #,##0", "0*-", "0.00 ;-0.00 ", "\\$0.00", "0\\%", "0.00\" kg\"", "yyyy\"年\"m\"月\"d\"日\"",
  "B1dd/mm/yyyy", "B2dd/mm/yyyy", "bbbb", "[s].000", "h:mm:ss AM/PM", "上午/下午hh:mm", "[DBNum1]0", "0.00E+00;-0.00E+00",
  "# ?/? \"in\"", "#\" \"?/?", "0 0/0", "ddd", "mmm-yy", "d-mmm", "\"text only\"", "", ";;;", "0;;", ";0", "[h]", "[m]",
];

const SSF_VALUES = [
  0, -0, 1, -1, 0.5, -0.5, 1.5, 12, 123, 1234, -1234, 12345.678, -12345.678, 0.001234, 0.1, 1 / 3, 2 / 3, 0.75, 1.25, 99.99,
  100, 1000000, 1234567.891, 123456789012, -123456789012, 1e15, 1.234e20, 1e-7, 1.5e-10, 2 ** 31, 2 ** 31 - 1, -(2 ** 31),
  45292, 45292.5, 45292.604166666664, 45292.999988, 45292.99999999, 46115.75, 1, 59, 60, 61, 0.25, 0.99999, 2958465,
  2958465.5, 2958466, 1462, 36526, 18264, 3.14159, 100.5, 0.0049, 0.005, 0.015, 1.005, 999.995, 12.5, 2.5, 1e-5,
  NaN, Infinity, "abc", "", "123", "Hà Nội", true, false,
];

function ssfProbes(XLSX) {
  const res = [];
  const formats = [];
  for (let i = 0; i <= 82; i++) formats.push(i);
  formats.push(164, 392, 500);
  formats.push(...CUSTOM_FORMATS);
  for (const fmt of formats) {
    for (const v of SSF_VALUES) {
      for (const date1904 of [false, true]) {
        if (date1904 && typeof v !== "number") continue;
        let out;
        try {
          out = XLSX.SSF.format(fmt, v, { date1904 });
        } catch (e) {
          out = { $error: String(e && e.message ? e.message : e).slice(0, 80) };
        }
        res.push([[fmt, v, date1904], out]);
      }
    }
  }
  return res;
}

// Đọc một tệp như HEAD 1.0 (ki): sheet DATA nếu có, không thì sheet đầu; sheet_to_json với defval "" và raw false.
function readLikeHead(file) {
  const XLSX = freshXlsx();
  try {
    const wb = XLSX.read(new Uint8Array(fs.readFileSync(file)), { type: "array", cellDates: true });
    const sn = wb.SheetNames.indexOf("DATA") >= 0 ? "DATA" : wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: "", raw: false });
    return { sheet: sn, rows: rows.map((r) => Object.keys(r).map((k) => [k, r[k]])) };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
}

const SYNTH_CSV = [];

function fileProbes(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (const c of XLSX_CASES) {
    const file = path.join(dir, c.name + ".xlsx");
    fs.writeFileSync(file, buildXlsx(c));
    files.push([c.name, readLikeHead(file)]);
  }
  // Tệp HIV-INFO giả lập do chính SheetJS ghi (cách viết XML khác các trường hợp tự dựng ở trên).
  const [xlsxFile, csvFile] = synth.write(synth.make({ rows: 600, seed: 7 }), { out: dir, rows: 600, seed: 7 });
  files.push([path.basename(xlsxFile, ".xlsx"), readLikeHead(xlsxFile)]);
  SYNTH_CSV.push([path.basename(csvFile, ".csv"), fs.readFileSync(csvFile)]);
  return files;
}

// SheetJS với vài hàm nội bộ mở ra để so từng hàm: fuzzynum (kr), fuzzydate (Ar).
function xlsxInternals() {
  const src = fs.readFileSync(XLSX_PATH, "utf8").replace('e.version="0.18.5";', 'e.version="0.18.5";e.__probe={kr:function(x){return kr(x)},Ar:function(x){return Ar(x)}};');
  const m = { exports: {} };
  new Function("exports", "module", "require", src)(m.exports, m, require);
  return m.exports.__probe;
}

// Chuỗi ngày giờ: các dạng người dùng hay gõ, biến thể quanh từng nhánh của bộ đọc V8, và chuỗi ngẫu nhiên có seed.
function dateCorpus() {
  const out = new Set();
  const days = ["1", "01", "3", "03", "12", "13", "29", "30", "31", "32", "0", "00"];
  const months = ["1", "01", "2", "02", "4", "04", "12", "13", "0"];
  const years = ["2026", "26", "1975", "75", "49", "50", "99", "100", "0001", "1899", "1900", "9999", "10000", "02026", "275760", "+002026", "-000001"];
  for (const sep of ["/", "-", ".", " ", ", ", "/ "])
    for (const d of days) for (const m of months) for (const y of years) {
      out.add([d, m, y].join(sep));
      out.add([y, m, d].join(sep));
    }
  const bases = ["03/04/2026", "2026-04-03", "2026/04/03", "3/4/26", "Apr 3, 2026", "3 Apr 2026", "2026-04", "2026", "04/2026", "20260403"];
  const times = ["", " 10:20", " 10:20:30", " 10:20:30.5", " 10:20:30.123456", "T10:20", "T10:20:30", "T10:20:30.123", "T24:00", "T24:00:00.000", "T24:01",
    " 24:00", " 25:00", " 10:60", " 10:20 PM", " 10:20 am", " 12:00 AM", " 12 PM", " 10 PM", " 13:00 PM", " 10:20:30 GMT+0700", " 10:20 GMT+7",
    " 10:20 UTC", " 10:20 Z", "Z", "T10:20Z", "T10:20+07:00", "T10:20-0530", "T10:20+7", " 10:20 +07:00", " 10:20+07", " 10:20 (ICT)",
    " (giờ VN)", " 10::", " 10:20.5", " EST", " PDT", " 10.20", " 10:20:30.", " 10:20-"];
  for (const b of bases) for (const t of times) out.add(b + t);
  const extra = ["", " ", "x", "abc", "Thg 4 3 2026", "ngày 03/04/2026", "03/04/2026 ngày", "Tháng 4", "Jan", "January 3", "Janvier 3 2026", "3 janv 2026",
    "Sun, 03 Apr 2026 10:20:30 GMT", "Fri Apr 03 2026 07:00:00 GMT+0700 (Indochina Time)", "2026-04-03T10:20:30.000Z", "+275760-09-13T00:00:00.000Z",
    "+275760-09-13T00:00:00.001Z", "-271821-04-20T00:00:00.000Z", "-271821-04-19T23:59:59.999Z", "1/1/1970", "12/31/1969 23:59:59", "Dec 25", "25 Dec",
    "1945-03-15", "1945-03-15 00:30", "1911-04-30 23:59:59", "1975-06-13 00:30", "1947-04-01 00:30", "1959-12-31 23:30", "1960-01-01 00:30",
    "2026-02-30", "2026-02-29", "2024-02-29", "2/30/2026", "02/29/2025", "1.5", "1e3", "12345", "123456789012", "0", "-1", "+1", "1-", "(1/2/2026)",
    "1/2/2026)", "1/2(x)/2026", "1/2/2026 (x", "2026-04-03T10:20:30+07:00:00", "2026-04-03 10:20:30 +0700 (ICT)", "May 2026", "may", "mayday 3",
    "2026 may 3", "3 may", "may-3-2026", "3-may-2026", "2026-may-3", "t", "T10:20", "2026-04-03t10:20", "2026-04-03 t 10:20", "am 10:20",
    "10:20 am 3/4/2026", "3/4/2026 10:20 a.m.", "\u00a03/4/2026", "3/4/2026\u3000", "3\u20134\u20132026", "03/04/2026\t", "\n2026-04-03", "2026-04-03\u0000x"];
  for (const e of extra) out.add(e);
  const rand = rng(20261211);
  const alphabet = ["0", "1", "2", "3", "9", "12", "31", "2026", "/", "-", ":", ".", " ", "T", "Z", "+", ",", "(", ")", "am", "pm", "jan", "gmt", "x"];
  for (let i = 0; i < 6000; i++) {
    const len = 1 + Math.floor(rand() * 8);
    let t = "";
    for (let k = 0; k < len; k++) t += alphabet[Math.floor(rand() * alphabet.length)];
    out.add(t);
  }
  return [...out];
}

function dateProbes() {
  const probe = xlsxInternals();
  const strings = dateCorpus();
  return {
    parse: strings.map((s) => [s, Date.parse(s)]),
    fuzzyDate: strings.map((s) => [s, probe.Ar(s).getTime()]),
    fuzzyNum: [...strings, "1,234", "1,234.5", "$1,234", "12%", "(12)", "($1,2,3)%", "1,2,3", "1 234", "0x1F", "0b11", "  12  ", "Infinity", "-Infinity",
      "1e400", "%", "$", "()", "(1", "12%%", "1.2.3", ".5", "5.", "+.5e-3", "1_000", "١٢"].map((s) => [s, probe.kr(s)]),
  };
}

// Tệp CSV mẫu: [tên, nội dung (chuỗi → UTF-8, hoặc Buffer), ghi chú điểm lệch đã biết nếu C# cố ý báo lỗi].
const u16le = (t) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, "utf16le")]);
const u16be = (t) => {
  const b = Buffer.from(t, "utf16le");
  for (let i = 0; i + 1 < b.length; i += 2) [b[i], b[i + 1]] = [b[i + 1], b[i]];
  return Buffer.concat([Buffer.from([0xfe, 0xff]), b]);
};
const bom8 = (t) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(t, "utf8")]);
const CSV_CASES = [
  ["basic-comma", "Họ và tên,Năm sinh,Giới tính,Số CCCD\nNguyễn Văn An,1990,Nam,001085012345\nTrần Thị Bình,1985,Nữ,\n"],
  ["semicolon-crlf", "Tên;Ngày XN;Ghi chú\r\nAn;03/04/2026;x\r\nBình;2026-04-03;\"có ; trong\"\r\n"],
  ["tab-pipe-mix", "a\tb\tc|d\n1\t2\t3|4\n"],
  ["pipe", "a|b|c\n1|2|3\n"],
  ["sep-line", "sep=;\r\na;b\n1;2\n"],
  ["sep-line-lf", "sep=|\na|b\n1|2\n"],
  ["sep-line-bad", "sep=;x\na;b\n1;2\n"],
  ["quotes", 'a,b,c\n"x, y","dòng 1\ndòng 2","nói ""chào"""\n"",""",x"y"\n"mở,không đóng\n1,2\n'],
  ["numbers", "a,b,c,d,e,f,g,h,i,j\n001,\"1,234\",$5,12%,(12),1e5,Infinity,-0,0x1F,.5\n\" 7 \",1.50,+3,1 234,\"(1,000)\",5%%,1_0,١,12abc,1.2.3\n"],
  ["booleans-formulas", "a,b,c,d,e,f\nTRUE,FALSE,true,=1+1,=\"001\",=\n= ,=\"a\"\"b\",TRUE ,=\",x,y\n"],
  ["dates", "a,b,c,d,e,f,g,h\n03/04/2026,13/04/2026,2026-04-03,3/4/26,Apr 3 2026,2026-04-03 10:20,31/12/2026,1/2\n2/30/2026,1899-12-31,1945-03-15,1975-06-13 00:30,10:20,2026,04/2026,Thg 4\n"],
  ["whitespace", "a,b,c\n  ,\t, x \n, ,\n"],
  ["empty-lines", "\n\na,b\n\n1,2\n\n\n3,4"],
  ["cr-only", "a,b\r1,2\r3,4"],
  ["ragged", "a,b\n1,2,3,4\n5\n,,,,\n6,7,"],
  ["dup-headers", "Tên,Tên,,__EMPTY,Tên_1,2,1\nA,B,C,D,E,F,G\n"],
  ["header-only", "a,b,c\n"],
  ["empty", ""],
  ["only-bom", bom8("")],
  ["bom-utf8", bom8("Tên,Năm\nAn,1990\n")],
  ["double-bom", bom8("\ufeffTên,Năm\nAn,1990\n")],
  ["triple-bom", bom8("\ufeff\ufeffTên,Năm\nAn,1990\n")],
  ["utf16le", u16le("Tên\tNăm\r\nAn\t1990\r\nBình\t03/04/2026\r\n")],
  ["utf16be", u16be("Tên,Năm\nAn,1990\n")],
  ["utf16le-odd", Buffer.concat([u16le("Tên,Năm\nAn,1990"), Buffer.from([0x41])])],
  ["invalid-utf8", Buffer.from([0x61, 0x2c, 0x62, 0x0a, 0xc3, 0x28, 0x2c, 0xff, 0xfe, 0x0a, 0xe2, 0x82, 0x2c, 0xf0, 0x9f, 0x98, 0x0a])],
  ["id-header", "ID,Tên\n1,An\n"],
  ["id-semicolon", "ID;P\r\n1;2\r\n"],
  ["leading-space", "  a,b\n1,2"],
  ["unicode", "Tên,Ghi chú\n😀 Nguyễn,漢字\n\u00a0,x\u2028y\n"],
  ["html-like", "<Tên>,b\n1,2", "LECH: nội dung bắt đầu bằng < (HEAD 1.0 đọc như HTML)"],
  ["dif-like", "TABLE,b\n1,2", "LECH: nội dung bắt đầu bằng TABL (HEAD 1.0 đọc như DIF)"],
  ["dbase-like", "1,\n\n2,3", "LECH: byte đầu giống tệp dBASE"],
  ["space-then-html", "\n <b>x</b>,c\n1,2", "LECH: nội dung bắt đầu bằng < sau khoảng trắng"],
];

function readCsvLikeHead(bytes) {
  const XLSX = freshXlsx();
  try {
    const a = new Uint8Array(bytes);
    let enc = "utf-8", o = 0;
    if (a.length >= 2 && a[0] === 255 && a[1] === 254) (enc = "utf-16le"), (o = 2);
    else if (a.length >= 2 && a[0] === 254 && a[1] === 255) (enc = "utf-16be"), (o = 2);
    else if (a.length >= 3 && a[0] === 239 && a[1] === 187 && a[2] === 191) o = 3;
    const text = new TextDecoder(enc).decode(a.subarray(o)).replace(/^\ufeff/, "");
    const wb = XLSX.read(text, { type: "string", cellDates: true });
    const sn = wb.SheetNames.indexOf("DATA") >= 0 ? "DATA" : wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: "", raw: false });
    return { sheet: sn, rows: rows.map((r) => Object.keys(r).map((k) => [k, r[k]])) };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
}

function csvProbes(dir, extra) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (const [name, content, lech] of [...CSV_CASES, ...extra]) {
    const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    fs.writeFileSync(path.join(dir, name + ".csv"), bytes);
    const result = readCsvLikeHead(bytes);
    if (lech) result.lech = lech;
    files.push([name, result]);
  }
  return files;
}

function main() {
  const args = process.argv.slice(2);
  const outDir = args[0] === "--out" ? args[1] : path.join(__dirname, "out");
  if (new Date(2026, 0, 1).getTimezoneOffset() !== -420) throw new Error("Oracle phải chạy với múi giờ UTC+7 (Asia/Ho_Chi_Minh)");

  const XLSX = freshXlsx();
  if (XLSX.version !== "0.18.5") throw new Error("SheetJS vendor không phải 0.18.5: " + XLSX.version);
  const result = {
    format: FORMAT,
    legacy: "HEAD 1.0 (legacy/src/vendor/xlsx.js " + XLSX.version + ")",
    timezone: process.env.TZ,
    jsNumber: jsNumberProbes(numberCorpus()),
    ssf: ssfProbes(XLSX),
    dates: dateProbes(),
    files: fileProbes(path.join(outDir, "import")),
    csv: csvProbes(path.join(outDir, "import"), SYNTH_CSV),
  };
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, "import.oracle.json");
  fs.writeFileSync(file, toJson(result) + "\n");
  const n = Object.values(result.jsNumber).reduce((a, v) => a + v.length, 0);
  console.log(`${n} cặp số JS, ${result.ssf.length} cặp SSF, ${result.dates.parse.length} chuỗi ngày, ${result.files.length} tệp xlsx, ${result.csv.length} tệp csv → ${file}`);
}

main();
