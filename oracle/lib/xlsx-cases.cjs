"use strict";

// Các tệp xlsx tự dựng cho oracle/import-probes.cjs. Mỗi trường hợp nhắm một nhánh của bộ đọc SheetJS 0.18.5 mà
// HEAD 2.0 phải chép lại: chuỗi dùng chung, chuỗi nội tuyến, kiểu ô, định dạng số dựng sẵn và tùy chỉnh, date1904,
// thẻ dimension, dòng và ô không có tham chiếu, tiền tố namespace, sheet DATA không đứng đầu, tiêu đề trùng hoặc trống.
// Dữ liệu đều hư cấu. Tệp zip được ghi bằng zlib của Node, không cần thư viện ngoài.

const zlib = require("node:zlib");

const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = {
  workbook: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
  sheet: "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
  sst: "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml",
  styles: "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml",
};
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---------------------------------------------------------------- zip

function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const deflated = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data);
    const fname = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fname.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fname.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fname, deflated);
    centrals.push(central, fname);
    offset += local.length + fname.length + deflated.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---------------------------------------------------------------- dựng xlsx

function colName(i) {
  let s = "";
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

// Ô: chuỗi → chuỗi dùng chung; số → ô số; boolean → t="b"; null → không có ô; object → {t, s, v, f, is, raw}.
function cellXml(ref, spec, sst, p) {
  if (spec == null) return "";
  const r = ref == null ? "" : ` r="${ref}"`;
  if (typeof spec === "string") {
    let idx = sst.index.get(spec);
    if (idx === undefined) {
      idx = sst.items.length;
      sst.items.push(`<${p}si><${p}t xml:space="preserve">${esc(spec)}</${p}t></${p}si>`);
      sst.index.set(spec, idx);
    }
    return `<${p}c${r} t="s"><${p}v>${idx}</${p}v></${p}c>`;
  }
  if (typeof spec === "number") return `<${p}c${r}><${p}v>${spec}</${p}v></${p}c>`;
  if (typeof spec === "boolean") return `<${p}c${r} t="b"><${p}v>${spec ? 1 : 0}</${p}v></${p}c>`;
  if (spec.raw != null) return spec.raw.replace("@REF@", r);
  if (spec.sst != null) {
    // Chỉ số chuỗi dùng chung viết sẵn (cho các mục <si> đặc biệt).
    return `<${p}c${r} t="s"${spec.s != null ? ` s="${spec.s}"` : ""}><${p}v>${spec.sst}</${p}v></${p}c>`;
  }
  const t = spec.t ? ` t="${spec.t}"` : "";
  const s = spec.s != null ? ` s="${spec.s}"` : "";
  const f = spec.f != null ? `<${p}f>${esc(spec.f)}</${p}f>` : "";
  const v = spec.v === undefined ? "" : spec.v === "" ? `<${p}v/>` : `<${p}v>${esc(spec.v)}</${p}v>`;
  const is = spec.is != null ? `<${p}is>${spec.is}</${p}is>` : "";
  return `<${p}c${r}${t}${s}>${f}${v}${is}</${p}c>`;
}

function sheetXml(sheet, sst) {
  const p = sheet.prefix || "";
  const rows = [];
  let maxCol = 0;
  sheet.rows.forEach((row, ri) => {
    if (row == null) return;
    const rowNum = sheet.rowNumbers ? sheet.rowNumbers[ri] : ri + 1;
    const cells = row.map((spec, ci) => {
      if (spec != null) maxCol = Math.max(maxCol, ci + 1);
      return cellXml(sheet.noRefs ? null : colName(ci) + rowNum, spec, sst, p);
    });
    const rAttr = sheet.noRefs ? "" : ` r="${rowNum}"`;
    rows.push(`<${p}row${rAttr}>${cells.join("")}</${p}row>`);
  });
  const lastRow = sheet.rowNumbers ? Math.max(...sheet.rowNumbers) : sheet.rows.length;
  let dim = "";
  if (sheet.dimension === undefined) dim = `<${p}dimension ref="A1:${colName(Math.max(maxCol, 1) - 1)}${Math.max(lastRow, 1)}"/>`;
  else if (sheet.dimension !== null) dim = `<${p}dimension ref="${sheet.dimension}"/>`;
  const xmlns = p ? `xmlns:${p.slice(0, -1)}="${NS_MAIN}"` : `xmlns="${NS_MAIN}"`;
  return `${XML_HEAD}<${p}worksheet ${xmlns} xmlns:r="${NS_REL}">${dim}<${p}sheetData>${rows.join("")}</${p}sheetData>${sheet.tail || ""}</${p}worksheet>`;
}

function stylesXml(styles) {
  const numFmts = styles.numFmts || [];
  const xfs = styles.xfs || [0];
  const nf = numFmts.length
    ? `<numFmts count="${numFmts.length}">${numFmts.map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${esc(code)}"/>`).join("")}</numFmts>`
    : "";
  return (
    `${XML_HEAD}<styleSheet xmlns="${NS_MAIN}">${nf}<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${xfs.length}">${xfs.map((id) => `<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join("")}</cellXfs>` +
    `</styleSheet>`
  );
}

function buildXlsx(c) {
  // Các mục <si> viết tay (sstExtra) đứng đầu bảng, nên {sst: k} trỏ tới mục thứ k của chúng.
  const sst = { items: [...(c.sstExtra || [])], index: new Map() };
  const sheets = c.sheets.map((s, i) => ({ ...s, path: `worksheets/sheet${i + 1}.xml`, xml: null }));
  for (const s of sheets) s.xml = sheetXml(s, sst);
  const sstItems = sst.items;
  const entries = [];
  const overrides = [
    `<Override PartName="/xl/workbook.xml" ContentType="${CT.workbook}"/>`,
    ...sheets.map((s) => `<Override PartName="/xl/${s.path}" ContentType="${CT.sheet}"/>`),
    `<Override PartName="/xl/styles.xml" ContentType="${CT.styles}"/>`,
    `<Override PartName="/xl/sharedStrings.xml" ContentType="${CT.sst}"/>`,
  ];
  entries.push([
    "[Content_Types].xml",
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.join("")}</Types>`,
  ]);
  entries.push([
    "_rels/.rels",
    `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  ]);
  const wbPr = c.date1904 ? '<workbookPr date1904="1"/>' : "<workbookPr/>";
  entries.push([
    "xl/workbook.xml",
    `${XML_HEAD}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">${wbPr}<sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
  ]);
  const target = (s) => (c.absoluteTargets ? `/xl/${s.path}` : s.path);
  entries.push([
    "xl/_rels/workbook.xml.rels",
    `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="${target(s)}"/>`).join("")}` +
      `<Relationship Id="rIdS" Type="${NS_REL}/styles" Target="styles.xml"/><Relationship Id="rIdT" Type="${NS_REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  ]);
  entries.push(["xl/styles.xml", stylesXml(c.styles || {})]);
  entries.push([
    "xl/sharedStrings.xml",
    `${XML_HEAD}<sst xmlns="${NS_MAIN}" count="${sstItems.length}" uniqueCount="${sstItems.length}">${sstItems.join("")}</sst>`,
  ]);
  for (const s of sheets) entries.push([`xl/${s.path}`, s.xml]);
  if (c.patch) c.patch(entries);
  return zip(entries);
}

// ---------------------------------------------------------------- các trường hợp

const HEADER = ["Họ và tên", "Năm sinh", "Giới tính", "Số CCCD", "Ngày XN khẳng định đầu tiên", "Tỉnh/TP hiện tại", "Ghi chú"];

// Sửa hoặc bỏ một phần của gói trước khi nén (cho các trường hợp tệp lạ).
const edit = (entries, name, fn) => {
  const e = entries.find((x) => x[0] === name);
  if (!e) throw new Error("Không có " + name);
  e[1] = fn(e[1]);
};
const drop = (entries, name) => {
  const i = entries.findIndex((x) => x[0] === name);
  if (i < 0) throw new Error("Không có " + name);
  entries.splice(i, 1);
};
const SHEET1 = "xl/worksheets/sheet1.xml";

const XLSX_CASES = [
  {
    name: "types-basic",
    sheets: [
      {
        name: "DATA",
        rows: [
          HEADER,
          ["Nguyễn Văn An", 1985, "Nam", 12345678901, 45292, "Hà Nội", "ghi chú"],
          ["Trần Thị Bình", 1990.5, "Nữ", 1.23456789012e11, 45292.5, "TP. Hồ Chí Minh", ""],
          ["Lê Văn Cường", -12, "Nam", 1e21, 0.1 + 0.2, "Đà Nẵng", true],
          ["Phạm Thị Dung", 0, "Nữ", 2 ** 31, 1e-7, "Cần Thơ", false],
          [{ t: "inlineStr", is: "<t>Hoàng Văn Em</t>" }, { t: "str", f: "A1&amp;B1", v: "1990" }, { t: "e", v: "#N/A" },
            { t: "e", v: "#NULL!" }, { t: "e", v: "#DIV/0!" }, { t: "n", v: "" }, { f: "1+1" }],
          [{ t: "b", v: "true" }, { t: "b", v: "0" }, { t: "s", v: "" }, { v: "  42 " }, { v: "1.5E+3" }, { v: "abc" }, { v: "1e400" }],
          ["Võ Thị Giang", 1975, null, null, null, "An Giang", null],
          [null, null, null, null, null, null, null],
          [{ t: "inlineStr", is: '<r><t>Đỗ </t></r><r><rPr><b/></rPr><t xml:space="preserve">Văn Hùng</t></r>' }, 2001, "Nam", "001085012345", "03/04/2026", "Hà Nội", "sau dòng trống"],
          [{ t: "d", v: "2026-04-03T00:00:00" }, { t: "d", v: "2026-04-03T14:25:09Z" }, { t: "d", v: "1900-01-01" }, "x", "y", "z", { t: "str", v: "" }],
        ],
      },
    ],
  },
  {
    name: "numfmt-builtin",
    styles: { xfs: [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 37, 38, 39, 40, 45, 46, 47, 48, 49, 5, 6, 7, 8, 27, 30, 36, 50, 57, 59, 62, 67, 69, 71, 76, 80, 81, 82, 41, 42, 43, 44, 23, 165] },
    sheets: [
      {
        name: "DATA",
        rows: (() => {
          const values = [45292.604166666664, 1234.5678, -1234.5678, 0.25, 0, 1e-9, 123456789012, 60, 1];
          const ids = [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 37, 38, 39, 40, 45, 46, 47, 48, 49, 5, 6, 7, 8, 27, 30, 36, 50, 57, 59, 62, 67, 69, 71, 76, 80, 81, 82, 41, 42, 43, 44, 23, 165];
          const rows = [["Mã", ...values.map((_, i) => "Giá trị " + (i + 1)), "Chuỗi"]];
          ids.forEach((id, s) => rows.push([String(id), ...values.map((v) => ({ v: String(v), s })), { sst: 0, s }]));
          return rows;
        })(),
      },
    ],
  },
  {
    name: "numfmt-custom",
    styles: {
      numFmts: [[164, "dd/mm/yyyy"], [165, "dd/mm/yyyy hh:mm:ss"], [166, '#,##0" đ"'], [167, "0.000%"], [400, "yyyy-mm-dd"], [168, "[$-42A]d mmmm yyyy"],
        [169, '[>=1000]#,##0;[<0]"âm";0.0'], [170, "@"], [171, "000000000000"], [172, "dd/mm/yy;@"], [173, 'mm/dd/yyyy &quot;x&quot;'], [174, "[h]:mm"],
        [175, "BAD["], [176, "0.0E+00"], [177, "# ?/?"], [178, "\\$#,##0.00_);[Red]\\(\\$#,##0.00\\)"], [179, ""], [180, "General"]],
      xfs: [0, 164, 165, 166, 167, 400, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181],
    },
    sheets: [
      {
        name: "DATA",
        rows: (() => {
          const values = [45292, 45292.5, 18264.25, 1234567.891, -5, 0.5, 79123456789, 2958466, -1];
          const rows = [["Kiểu", ...values.map((_, i) => "V" + (i + 1)), "Chuỗi", "Bool"]];
          for (let s = 0; s < 20; s++) rows.push(["xf" + s, ...values.map((v) => ({ v: String(v), s })), { sst: 0, s }, { t: "b", v: "1", s }]);
          return rows;
        })(),
      },
    ],
  },
  {
    name: "date1904",
    date1904: true,
    styles: { numFmts: [[164, "dd/mm/yyyy"]], xfs: [0, 14, 164, 22] },
    sheets: [
      {
        name: "DATA",
        rows: [
          ["Ngày", "Ngày 2", "Ngày giờ", "Số"],
          [{ v: "43830", s: 1 }, { v: "43830", s: 2 }, { v: "43830.75", s: 3 }, 43830],
          [{ v: "0", s: 1 }, { v: "1", s: 2 }, { v: "1461.5", s: 3 }, 0.5],
          [{ v: "-1", s: 1 }, { v: "2957003", s: 2 }, { v: "2957004", s: 3 }, -1],
        ],
      },
    ],
  },
  {
    name: "dimension-larger",
    sheets: [{ name: "DATA", dimension: "A1:J8", rows: [["a", "b", "c"], [1, 2, 3], [4, null, 6]] }],
  },
  {
    name: "dimension-smaller",
    sheets: [{ name: "DATA", dimension: "A1:B2", rows: [["a", "b", "c"], [1, 2, 3], [4, 5, 6], [7, 8, 9]] }],
  },
  {
    name: "dimension-missing",
    sheets: [{ name: "DATA", dimension: null, rows: [["a", "b", "c"], [1, 2, 3], [null, null, 6]] }],
  },
  {
    name: "dimension-single",
    sheets: [{ name: "DATA", dimension: "A1", rows: [["a", "b"], [1, 2], [3, 4]] }],
  },
  {
    name: "dimension-offset",
    sheets: [{ name: "DATA", dimension: "C3:D5", rows: [null, null, [null, null, "x", "y"], [null, null, 1, 2], [null, null, 3, 4]] }],
  },
  {
    name: "no-refs",
    sheets: [{ name: "DATA", noRefs: true, dimension: null, rows: [["a", "b", "c"], [1, 2, 3], ["x", null, "z"], [4, 5, 6]] }],
  },
  {
    name: "row-gaps",
    sheets: [{ name: "DATA", rowNumbers: [1, 3, 4, 8], rows: [["a", "b"], [1, 2], ["", ""], [5, 6]] }],
  },
  {
    name: "prefixed",
    sheets: [{ name: "DATA", prefix: "x:", rows: [["Họ tên", "Tuổi"], ["Bùi Thị Hoa", 30], ["Ngô Văn Ích", 41]] }],
  },
  {
    name: "sst-special",
    sstExtra: [
      "<si><r><t>Đặng </t></r><r><rPr><i/></rPr><t>Thị Kim</t></r></si>",
      "<si><t>dòng 1_x000D_\ndòng 2</t></si>",
      "<si><t>A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos; &#7841; &#x1EA1; &AMP; &nbsp;x</t></si>",
      '<si><t xml:space="preserve">  có khoảng trắng  </t></si>',
      "<si><t>漢字</t><rPh sb=\"0\" eb=\"2\"><t>かんじ</t></rPh></si>",
      "<si/>",
      "<si><t/></si>",
      "<si><t>_x0041__x00e1_ _xD83D__xDE00_ _x005F_x0041_</t></si>",
      "<si><r><t>a</t></r><rPh><t>b</t></rPh><r><t>c</t></r></si>",
      "<si><t>Tab\there</t></si>",
    ],
    sheets: [
      {
        name: "DATA",
        rows: [
          ["Cột", "Giá trị"],
          ["r1", { sst: 0 }], ["r2", { sst: 1 }], ["r3", { sst: 2 }], ["r4", { sst: 3 }], ["r5", { sst: 4 }],
          ["r6", { sst: 5 }], ["r7", { sst: 6 }], ["r8", { sst: 7 }], ["r9", { sst: 8 }], ["r10", { sst: 9 }],
        ],
      },
    ],
  },
  {
    name: "formulas",
    sheets: [{ name: "DATA", rows: [
      ["A", "B", "C", "D"],
      [{ f: "1+1" }, { raw: '<c@REF@><f t="shared" ref="B2:B3" si="0">A2</f><v>5</v></c>' },
        { raw: '<c@REF@ t="str"><f t="array" ref="C2:C3">X</f><v>arr</v></c>' }, { raw: '<c@REF@><f t="shared" si="0"/></c>' }],
      [{ raw: '<c@REF@><f t="shared" si="0"/></c>' }, { raw: '<c@REF@><f t="shared" si="0"/><v>7</v></c>' }, { raw: "<c@REF@/>" }, "x"],
      [{ raw: '<c@REF@><f>_xlfn.</f></c>' }, { raw: '<c@REF@ t="n"><f>1</f></c>' }, { raw: '<c@REF@><f t="shared" si="9"/></c>' }, "y"],
    ] }],
  },
  {
    name: "formula-array-noref",
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ raw: '<c@REF@><f t="array">1</f><v>1</v></c>' }, "b"]] }],
  },
  {
    name: "hyperlinks",
    sheets: [{
      name: "DATA",
      rows: [["Tên", null, "Ghi chú", null], ["a", null, "x", null], [null, null, null, null], ["b", 2, null, null]],
      dimension: "A1:C4",
      tail: '<hyperlinks><hyperlink ref="B1:B3" r:id="rId9"/><hyperlink ref="D1:D4" location="x"/></hyperlinks>',
    }],
  },
  {
    name: "hyperlink-noref-first",
    sheets: [{
      name: "DATA",
      rows: [["Tên", null, "C"], ["a", null, "x"]],
      dimension: "A1:C2",
      tail: '<hyperlinks><hyperlink location="x"/><hyperlink ref="B1:B2" location="y"/></hyperlinks>',
    }],
  },
  {
    name: "z-with-value",
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ raw: '<c@REF@ t="z"><v>1</v></c>' }, "b"], ["a", { raw: '<c@REF@ t="z"><v>1</v></c>' }]] }],
  },
  {
    name: "unknown-type-data",
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ raw: '<c@REF@ t="x"><v>abc</v></c>' }, "b"]] }],
  },
  {
    name: "unknown-type-header",
    sheets: [{ name: "DATA", rows: [[{ raw: '<c@REF@ t="x"><v>abc</v></c>' }, "B"], ["1", "2"]] }],
  },
  {
    name: "numfmt-empty-id-num",
    styles: { xfs: [0, ""] },
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ v: "5", s: 1 }, "b"]] }],
  },
  {
    name: "numfmt-empty-id-str",
    styles: { xfs: [0, ""] },
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ sst: 0, s: 1 }, { t: "b", v: "1", s: 1 }], [{ t: "e", v: "#N/A", s: 1 }, { t: "d", v: "2026-01-02", s: 1 }]] }],
  },
  {
    name: "styles-s-odd",
    styles: { xfs: [0, 14] },
    sheets: [{ name: "DATA", rows: [
      ["s01", "s1sp", "slength", "s5", "sneg", "s1", "s0"],
      [{ v: "45292", s: "01" }, { v: "45292", s: "1 " }, { v: "45292", s: "length" }, { v: "45292", s: "5" }, { v: "45292", s: "-1" }, { v: "45292", s: "1" }, { v: "45292.5", s: "0" }],
    ] }],
  },
  {
    name: "dates-d-type",
    styles: { numFmts: [[164, "dd/mm/yyyy hh:mm:ss"]], xfs: [0, 14, 164, 22] },
    sheets: [{
      name: "DATA",
      rows: (() => {
        const vals = ["1945-03-15T00:00:00", "1975-06-13", "1911-04-30T23:59:59", "1899-12-30", "1900-02-28T12:00:00", "1960-01-01T00:30:00",
          "1942-12-31T23:30:00", "1947-04-01T00:00:00", "2026-13-01", "0001-01-01T00:00:00", "2026-04-03T07:00:00+07:00", "2026-04-03T00:00:00.123Z"];
        const rows = [["Kiểu", ...vals.map((_, i) => "d" + i)]];
        for (const s of [0, 1, 2, 3]) rows.push(["s" + s, ...vals.map((v) => ({ t: "d", v, s }))]);
        return rows;
      })(),
    }],
  },
  {
    name: "dates-numeric",
    styles: { numFmts: [[164, "dd/mm/yyyy hh:mm:ss"]], xfs: [0, 14, 164, 22] },
    sheets: [{
      name: "DATA",
      rows: (() => {
        const vals = [1, 0, 0.5, 15707, 16511, 16680, 17257, 20271, 21916, 27558, 60, 61, 2958465, 2958466, -1, 1e-10, 45292.99999999];
        const rows = [["Kiểu", ...vals.map((_, i) => "n" + i)]];
        for (const s of [1, 2, 3]) rows.push(["s" + s, ...vals.map((v) => ({ v: String(v), s }))]);
        return rows;
      })(),
    }],
  },
  {
    name: "missing-sst-numbers",
    sheets: [{ name: "DATA", rows: [[1, 2], [3, 4]] }],
    patch: (e) => drop(e, "xl/sharedStrings.xml"),
  },
  {
    name: "missing-sst-strings",
    sheets: [{ name: "DATA", rows: [["A", "B"], [3, 4]] }],
    patch: (e) => drop(e, "xl/sharedStrings.xml"),
  },
  {
    name: "missing-styles-file",
    sheets: [{ name: "DATA", rows: [["A", "B"], [3, 4]] }],
    patch: (e) => drop(e, "xl/styles.xml"),
  },
  {
    name: "no-styles",
    sheets: [{ name: "DATA", rows: [["A", "B"], [{ v: "45292", s: 1 }, { v: "45292" }]] }],
    patch: (e) => {
      drop(e, "xl/styles.xml");
      edit(e, "[Content_Types].xml", (x) => x.replace(/<Override PartName="\/xl\/styles.xml"[^>]*\/>/, ""));
    },
  },
  {
    name: "wb-no-namespace",
    sheets: [{ name: "DATA", rows: [["A"], [1]] }],
    patch: (e) => edit(e, "xl/workbook.xml", (x) => x.replace(/<workbook [^>]*>/, "<workbook>")),
  },
  {
    name: "ct-bad-namespace",
    sheets: [{ name: "DATA", rows: [["A"], [1]] }],
    patch: (e) => edit(e, "[Content_Types].xml", (x) => x.replace("package/2006/content-types", "package/2006/content-typ")),
  },
  {
    name: "rels-missing",
    sheets: [{ name: "Trang 1", rows: [["A"], [1]] }, { name: "DATA", rows: [["B"], [2]] }],
    patch: (e) => drop(e, "xl/_rels/workbook.xml.rels"),
  },
  {
    name: "rels-bad-target",
    sheets: [{ name: "DATA", rows: [["A"], [1]] }],
    patch: (e) => edit(e, "xl/_rels/workbook.xml.rels", (x) => x.replace('Target="worksheets/sheet1.xml"', 'Target="worksheets/khong-co.xml"')),
  },
  {
    name: "rels-no-target",
    sheets: [{ name: "DATA", rows: [["A"], [1]] }],
    patch: (e) => edit(e, "xl/_rels/workbook.xml.rels", (x) => x.replace(' Target="worksheets/sheet1.xml"', "")),
  },
  {
    name: "sheet-extras",
    sheets: [{
      name: "DATA",
      rows: [["Tên", "Tuổi"], ["An", 30], ["Bình", 40]],
      tail: '<autoFilter ref="A1:B3"/><mergeCells count="1"><mergeCell ref="A2:A3"/></mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>',
    }],
    patch: (e) => edit(e, SHEET1, (x) => x.replace("<sheetData>",
      '<sheetPr codeName="Trang1"><tabColor rgb="FFFF0000"/></sheetPr><sheetViews><sheetView tabSelected="1" workbookViewId="0" zoomScale="85" rightToLeft="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="2" width="20" customWidth="1"/></cols><sheetData>')),
  },
  {
    name: "row-attrs",
    sheets: [{ name: "DATA", rows: [["A", "B"], ["a", "b"], [], ["c", "d"], ["e", "f"]] }],
    patch: (e) => edit(e, SHEET1, (x) => x
      .replace('<row r="3"></row>', '<row r="3"/>')
      .replace('<row r="2">', '<row r="2" spans="1:2" ht="20" customHeight="1" hidden="1">')
      .replace('<row r="5">', "<row>")),
  },
  {
    name: "dup-sheet-names",
    sheets: [{ name: "DATA", rows: [["A"], ["một"]] }, { name: "DATA", rows: [["B"], ["hai"]] }],
  },
  {
    name: "dup-sheet-names-second-broken",
    sheets: [{ name: "DATA", rows: [["A"], ["một"]] }, { name: "DATA", rows: [["B"], [{ raw: '<c@REF@><f t="array">1</f><v>1</v></c>' }]] }],
  },
  {
    name: "xml-entities",
    sstExtra: ["<si><t>&#7853;p &#x1EAD; &#x1F600; _x000D_ _x0041_ &lt;b&gt; &AMP;</t></si>", "<si><t><![CDATA[a<b>&amp;]]></t></si>", "<si><t>khác</t></si>"],
    sheets: [{ name: "Thử & nghiệm", rows: [["Cột 1", "Cột 2"], [{ sst: 0 }, { sst: 1 }]] }, { name: "Data", rows: [["X"], [1]] }],
  },
  {
    name: "header-special-cells",
    styles: { xfs: [0, 14] },
    sheets: [{ name: "DATA", rows: [
      [{ t: "e", v: "#N/A" }, { t: "e" }, { t: "e", v: "#BOGUS" }, { t: "b", v: "1" }, { t: "d", v: "2026-01-02" }, { v: "3.5", s: 1 }, { t: "e" }, "undefined", { t: "str" }],
      [{ t: "e", v: "#NULL!" }, 1, { t: "e", v: "#BOGUS" }, 2, 3, 4, 5, 6, 7],
    ] }],
  },
  {
    // Chuỗi nhiều định dạng có <charset> (Excel tiếng Việt ghi charset 163) và thẻ rPr lạ: SheetJS dựng HTML cho mỗi
    // mục, lỗi ở đó làm mất cả bảng chuỗi dùng chung.
    name: "rich-charset",
    sstExtra: [
      '<si><r><rPr><b/><sz val="11"/><color rgb="FF000000"/><rFont val="Times New Roman"/><family val="1"/><charset val="163"/></rPr><t xml:space="preserve">Nguyễn </t></r><r><t>Văn A</t></r></si>',
      "<si><t>thường</t></si>",
    ],
    sheets: [{ name: "DATA", rows: [["Tên", "Ghi chú"], [{ sst: 0 }, { sst: 1 }]] }],
  },
  {
    name: "rich-charset1",
    sstExtra: ['<si><r><rPr><charset val="1"/><i/><u val="double"/><vertAlign val="superscript"/><scheme val="minor"/></rPr><t>Trần B</t></r></si>', "<si><t>thường</t></si>"],
    sheets: [{ name: "DATA", rows: [["Tên", "Ghi chú"], [{ sst: 0 }, { sst: 1 }]] }],
  },
  {
    name: "rich-unknown-tag",
    sstExtra: ["<si><r><rPr><foo/></rPr><t>Lê C</t></r></si>", "<si><t>thường</t></si>"],
    sheets: [{ name: "DATA", rows: [["Tên", "Ghi chú"], [{ sst: 0 }, { sst: 1 }]] }],
  },
  {
    name: "inline-rich-unknown",
    sheets: [{ name: "DATA", rows: [["Tên", "Ghi chú"], [{ t: "inlineStr", is: "<r><rPr><foo/></rPr><t>Lê C</t></r>" }, "x"]] }],
  },
  {
    // Chỉ số chuỗi dùng chung vượt bảng: SheetJS ném lỗi khi đọc sheet, nuốt lỗi và bỏ cả sheet.
    name: "sst-out-of-range",
    sheets: [{ name: "DATA", rows: [["a", "b"], ["x", { sst: 99 }], ["y", 1]] }],
  },
  {
    name: "data-second",
    sheets: [
      { name: "Hướng dẫn", rows: [["Không phải dữ liệu"], ["x"]] },
      { name: "DATA", rows: [["Họ và tên", "Năm sinh"], ["Lý Văn Khang", 1980]] },
    ],
  },
  {
    name: "data-lowercase",
    sheets: [
      { name: "Sheet1", rows: [["Đầu", "Tiên"], [1, 2]] },
      { name: "data", rows: [["Không", "Chọn"], [3, 4]] },
    ],
  },
  {
    name: "absolute-targets",
    absoluteTargets: true,
    sheets: [{ name: "DATA", rows: [["a", "b"], [1, 2]] }],
  },
  {
    name: "headers-odd",
    sheets: [
      {
        name: "DATA",
        rows: [
          ["Tên", "Tên", null, "", "Tên_1", "10", "2", "01", "__EMPTY", "Tên", null, " Tên ", "1.5", "-1", "4294967295", "4294967294"],
          ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p"],
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
          [null, null, "chỉ cột 3", null, null, null, null, null, null, null, null, null, null, null, null, null],
        ],
      },
    ],
  },
  {
    name: "header-numbers",
    styles: { xfs: [0, 14] },
    sheets: [{ name: "DATA", rows: [[2024, 2025.5, { v: "45292", s: 1 }, true, { t: "e", v: "#REF!" }], [1, 2, 3, 4, 5]] }],
  },
  {
    name: "empty-only-header",
    sheets: [{ name: "DATA", rows: [["a", "b", "c"]] }],
  },
  {
    name: "empty-strings-row",
    sheets: [{ name: "DATA", rows: [["a", "b"], ["", ""], [{ t: "str", v: "" }, null], [{ t: "inlineStr", is: "<t></t>" }, null], [1, null]] }],
  },
  {
    name: "wide-columns",
    sheets: [
      {
        name: "DATA",
        rows: (() => {
          const h = [];
          const r = [];
          for (let i = 0; i < 60; i++) {
            h.push("C" + i);
            r.push(i % 7 === 0 ? null : i * 1.5);
          }
          return [h, r];
        })(),
      },
    ],
  },
];

module.exports = { buildXlsx, XLSX_CASES, zip };
