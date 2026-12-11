const assert = require("node:assert/strict");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join, posix } = require("node:path");
const vm = require("node:vm");

const root = join(__dirname, "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

// Read the XML subset used by Excel packages and reject malformed tags, attributes and entities.
function parseXml(xml) {
  const name = "[A-Za-z_][\\w.:-]*";
  const token = new RegExp(
    "^<\\?xml [^?]+\\?>|<!--[\\s\\S]*?-->|</" + name + "\\s*>|<" + name +
      "(?:\\s+" + name + '\\s*=\\s*(?:"[^"<]*"|\'[^\'<]*\'))*\\s*/?>|[^<]+',
    "gy",
  );
  const attribute = new RegExp("(" + name + ')\\s*=\\s*(?:"([^"<]*)"|\'([^\'<]*)\')', "g");
  const entity = /&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[\da-fA-F]+);/g;
  const decode = (value) => {
    assert.ok(!value.replace(entity, "").includes("&"), value);
    return value.replace(entity, (key) => {
      if (key[1] === "#") {
        const code = key[2] === "x" ? parseInt(key.slice(3, -1), 16) : Number(key.slice(2, -1));
        return String.fromCodePoint(code);
      }
      return { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" }[key];
    });
  };
  let document;
  const stack = [];
  let offset = 0;
  while (offset < xml.length) {
    token.lastIndex = offset;
    const match = token.exec(xml);
    assert.ok(match?.[0], "Malformed XML at " + xml.slice(offset, offset + 90));
    const part = match[0];
    offset = token.lastIndex;
    if (part.startsWith("<?xml") || part.startsWith("<!--")) continue;
    const parent = stack.at(-1);
    if (part.startsWith("</")) {
      assert.equal(part.slice(2, -1).trim(), stack.pop()?.tag);
    } else if (part.startsWith("<")) {
      const tag = part.match(new RegExp("^<(" + name + ")"))[1];
      const attrs = Object.create(null);
      for (const [, key, double, single] of part.slice(tag.length + 1).matchAll(attribute)) {
        assert.ok(!(key in attrs), "Duplicate attribute " + key);
        attrs[key] = decode(double ?? single);
      }
      const namespaces = Object.assign(Object.create(null), parent?.namespaces);
      namespaces.xml = "http://www.w3.org/XML/1998/namespace";
      for (const key of Object.keys(attrs)) if (key.startsWith("xmlns:")) namespaces[key.slice(6)] = attrs[key];
      for (const key of [tag, ...Object.keys(attrs)]) {
        const parts = key.split(":");
        assert.ok(parts.length === 1 || (parts.length === 2 && (parts[0] === "xmlns" || namespaces[parts[0]])), key);
      }
      const node = { tag, attrs, namespaces, children: [], text: "" };
      if (parent) parent.children.push(node);
      else {
        assert.equal(document, undefined, "Multiple XML roots");
        document = node;
      }
      if (!part.endsWith("/>")) stack.push(node);
    } else if (parent) {
      assert.ok(!part.includes("]]>"), "Invalid XML character data");
      parent.text += decode(part);
    } else {
      assert.equal(part.trim(), "", "Text outside XML root");
    }
  }
  assert.equal(stack.length, 0, "Unclosed XML element");
  assert.ok(document);
  return document;
}

const children = (node, tag) => node.children.filter((child) => child.tag === tag);
const child = (node, tag) => {
  const matches = children(node, tag);
  assert.equal(matches.length, 1, node.tag + " → " + tag);
  return matches[0];
};

async function testChartXlsx() {
  const context = vm.createContext({ console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer });
  vm.runInContext("globalThis.window = globalThis", context);
  for (const vendor of ["xlsx", "pptxgen"]) vm.runInContext(read("src/vendor/" + vendor + ".js"), context);
  const { XLSX, JSZip } = context;
  assert.equal(XLSX.version, "0.18.5");
  assert.equal(typeof JSZip.loadAsync, "function");

  const match = read("src/app.js").match(
    /\/\* @feature:chart-excel:start \*\/\s*(?=async function buildChartXlsx\b)([\s\S]*?)\/\* @feature:chart-excel:end \*\//,
  );
  assert.ok(match, "Missing DOM-free buildChartXlsx feature block");
  const buildChartXlsx = vm.runInContext(match[1] + "\nbuildChartXlsx", context);
  const labels = ["Nhóm & <một>", "Nhóm hai", "Nhóm ba"];
  const primary = { name: "Số ca", color: "#2a78d6", colors: ["#2a78d6", "#1baf7a"], data: [8, 0, 4] };
  const rate = { name: "Tỷ lệ (%)", color: "#6250d6", data: [12.5, null, 110], y2: true };
  const chart = (title, type, series = [primary], extra = {}) => ({
    title, tab: "Tình hình dịch", type, labels, series, ...extra,
  });
  const duplicate = "Đối chiếu dãy số & màu theo nhóm []/? rất dài";
  const charts = [
    chart(duplicate, "bar"),
    chart(duplicate.toUpperCase(), "stack", [primary, { ...primary, name: "Tử vong", data: [2, 4, 0] }]),
    chart("Tỷ trọng theo năm", "stack100", [{ ...primary, data: [80, 0, 100] },
      { ...primary, name: "Nhóm khác", data: [10, 0, 0] }], { pct: true }),
    chart("Đường lây", "area100", [{ ...primary, data: [70, 10, 100] },
      { ...primary, name: "Nhóm khác", data: [30, 90, 0] }], { pct: true }),
    chart("Nguyên nhân tử vong", "hbar"),
    chart("Xu hướng", "line"),
    chart("Ca mới và tỷ lệ (%)", "combo", [primary, { ...primary, name: "Xu hướng", line: true }, rate],
      { yTitle: "Số ca", y2Title: "Tỷ lệ & TV/MPH (%)" }),
    chart("Cơ cấu", "pie"),
    chart("Dân tộc 'khác'", "doughnut"),
    chart("Mục lục", "bar", [], { labels: [], note: "Không có số liệu." }),
    {
      title: "Bản đồ chất lượng", tab: "Chất lượng dữ liệu",
      table: { headers: ["Xã/Phường", "Tỷ lệ"], rows: [["Xã A", 0.15]], percentages: [1] },
      image: {
        bytes: Uint8Array.from(Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAMgAAAB9CAIAAABoPbsPAAABvUlEQVR4nO3SsUkEAQBE0avH2KIswUqNzQVjORDMTExvXP7ug1/ADLzb1/1beni3wxfolIGlSWBpEliaBJYmgaVJYGkSWJoEliaBpUlgaRJYmgSWJoGlSWBp0gNgPb2+Xa3f7++f91MGFlhgnSiwwAILrE5ggQUWWJ3AAgsssDqBBRZYYHUCCyywwOoEFlhggdUJLLDAAqsTWGCBBVYnsMACC6xOYIEFFlidwAILLLA6gQUWWGB1AgsssMDqBBZYYIHVCSywwAKrE1hggQVWJ7DAAgusTmCBBRZYncACCyywOoEFFlhgdQILLLDA6gQWWGBlYV25wwWAdc4OFwDWOTtcwJlhfbw8Xy2wwAILrE5ggQUWWJ3AAgsssDqBBRZYYHUCCyywwOoEFlhggdUJLLDAAqsTWGCBBVYnsMACC6xOYIEFFlidwAILLLA6gQUWWGB1AgsssMDqBBZYYIHVCSywwAKrE1hggQVWJ7DAAgusTmCBBRZYncACCyywOoEFFlhgdQILLLDA6gTWf8CS/gaWJoGlSWBpEliaBJYmgaVJYGkSWJoEliaBpUlgaRJYmgSWJoGlSWBpElia9AOfmyTtQoMO6AAAAABJRU5ErkJggg==", "base64",
        )),
        ratio: 125 / 200,
      },
    },
  ];
  const file = await buildChartXlsx(XLSX, JSZip, {
    charts, filters: [["Tỉnh/TP", "Đồng Nai"], ["Kỳ báo cáo", "2024–2025, Tháng 1 – Tháng 11"]],
    cutoff: "30/11/2025", exportedAt: "08/12/2026 10:30:00",
  });
  const zip = await JSZip.loadAsync(file, { checkCRC32: true });
  const parts = new Map();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir && /\.(?:xml|rels)$/.test(name)) {
      const xml = await entry.async("string");
      try {
        parts.set(name, parseXml(xml));
      } catch (error) {
        throw new Error("XML lỗi tại " + name, { cause: error });
      }
    }
  }

  const types = parts.get("[Content_Types].xml");
  const overrides = new Map(children(types, "Override").map(({ attrs }) => [attrs.PartName.slice(1), attrs.ContentType]));
  const defaults = new Map(children(types, "Default").map(({ attrs }) => [attrs.Extension, attrs.ContentType]));
  assert.equal(overrides.size, children(types, "Override").length);
  const expectedContentType = (suffix) => "application/vnd.openxmlformats-officedocument." + suffix + "+xml";
  assert.equal(defaults.get("png"), "image/png");
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir || name === "[Content_Types].xml") continue;
    assert.ok(overrides.has(name) || defaults.has(name.split(".").at(-1)), "Missing content type: " + name);
  }

  const rels = new Map();
  for (const [name, part] of parts) {
    if (!name.endsWith(".rels")) continue;
    const dir = posix.dirname(posix.dirname(name));
    const source = posix.join(dir, posix.basename(name).slice(0, -5));
    assert.ok(name === "_rels/.rels" || zip.file(source), "Missing relationship owner " + source);
    const ids = new Map();
    rels.set(source, ids);
    for (const { attrs } of children(part, "Relationship")) {
      assert.ok(attrs.Id && !ids.has(attrs.Id), "Missing or duplicate relationship ID");
      assert.notEqual(attrs.TargetMode, "External");
      const target = attrs.Target.startsWith("/") ? attrs.Target.slice(1) : posix.join(dir, attrs.Target);
      assert.ok(zip.file(target), name + " → " + target);
      ids.set(attrs.Id, { type: attrs.Type, target });
    }
  }
  const related = (source, id, type) => {
    const rel = rels.get(source)?.get(id);
    assert.equal(rel?.type, officeRel + "/" + type, source + " " + id);
    return rel.target;
  };

  const book = XLSX.read(file, { type: "array", cellNF: true });
  const names = book.SheetNames;
  assert.equal(names.length, charts.length + 1);
  assert.equal(names[0], "Mục lục");
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length);
  assert.ok(names.every((name) => name.length <= 31 && !/[\\/:?*[\]]|^'|'$/.test(name)));
  const toc = book.Sheets[names[0]];
  const indexRows = XLSX.utils.sheet_to_json(toc, { header: 1 });
  assert.ok(indexRows.some(([a]) => a === "Nguồn: HIV INFO · HEAD"));
  assert.ok(indexRows.some(([a, b]) => a === "Tỉnh/TP" && b === "Đồng Nai"));
  assert.ok(indexRows.some(([a, b]) => a === "Kỳ báo cáo" && b.startsWith("2024")));
  assert.ok(indexRows.some(([, b]) => b === "08/12/2026 10:30:00"));
  assert.deepEqual(Array.from(indexRows.find(([a]) => a === "STT")), ["STT", "Tên biểu đồ", "Tab", "Sheet"]);

  const bookPart = related(".", "rId1", "officeDocument");
  const xmlSheets = children(child(parts.get(bookPart), "sheets"), "sheet");
  const links = child(parts.get(related(bookPart, xmlSheets[0].attrs["r:id"], "worksheet")), "hyperlinks");
  const xmlLinks = children(links, "hyperlink");
  assert.equal(xmlLinks.length, charts.length);
  const chartTypes = ["barChart", "barChart", "barChart", "areaChart", "barChart", "lineChart",
    "barChart", "pieChart", "doughnutChart", "barChart"];

  for (const [index, spec] of charts.entries()) {
    const name = names[index + 1];
    const sheet = book.Sheets[name];
    const sheetFormula = "'" + name.replace(/'/g, "''") + "'";
    const location = sheetFormula + "!A1";
    assert.equal(xmlLinks[index].attrs.location, location);
    const row = indexRows[Number(xmlLinks[index].attrs.ref.slice(1)) - 1];
    assert.deepEqual(Array.from(row), [index + 1, spec.title, spec.tab, name]);
    assert.equal(sheet.A1.v, spec.title);
    const sheetPart = related(bookPart, xmlSheets[index + 1].attrs["r:id"], "worksheet");
    const drawingPart = related(sheetPart, child(parts.get(sheetPart), "drawing").attrs["r:id"], "drawing");
    assert.equal(overrides.get(drawingPart), expectedContentType("drawing"));
    const anchor = child(parts.get(drawingPart), "xdr:oneCellAnchor");
    assert.ok(Number(child(child(anchor, "xdr:from"), "xdr:col").text) >= (spec.table?.headers.length ?? spec.series.length + 1));
    if (spec.image) {
      const picture = child(anchor, "xdr:pic");
      const target = related(drawingPart, child(child(picture, "xdr:blipFill"), "a:blip").attrs["r:embed"], "image");
      const image = await zip.file(target).async("uint8array");
      assert.deepEqual(Buffer.from(image), Buffer.from(spec.image.bytes));
      assert.equal(sheet.B4.v, 0.15);
      assert.match(sheet.B4.z, /%/);
      continue;
    }
    const frame = child(anchor, "xdr:graphicFrame");
    const link = child(child(child(frame, "a:graphic"), "a:graphicData"), "c:chart");
    const target = related(drawingPart, link.attrs["r:id"], "chart");
    assert.equal(overrides.get(target), expectedContentType("drawingml.chart"));
    const plot = child(child(parts.get(target), "c:chart"), "c:plotArea");
    const chartGroup = child(plot, "c:" + chartTypes[index]);
    if (index <= 3) {
      assert.equal(child(chartGroup, "c:grouping").attrs.val, ["clustered", "stacked", "percentStacked", "percentStacked"][index]);
    }
    if (index === 4) assert.equal(child(chartGroup, "c:barDir").attrs.val, "bar");
    const series = children(chartGroup, "c:ser")[0];
    const cats = child(child(series, "c:cat"), "c:strRef");
    const values = child(child(series, "c:val"), "c:numRef");
    const lastRow = spec.labels.length + 3;
    assert.equal(child(cats, "c:f").text, sheetFormula + "!$A$4:$A$" + Math.max(4, lastRow));
    assert.equal(child(values, "c:f").text, sheetFormula + "!$B$4:$B$" + Math.max(4, lastRow));
    if (!spec.labels.length) {
      assert.equal(sheet.A2.v, spec.note);
      assert.equal(sheet.B4, undefined);
      continue;
    }
    assert.equal(sheet.A4.v, labels[0]);
    const numericValue = spec.series[0].data[0] / (spec.pct ? 100 : 1);
    assert.equal(sheet.B4.v, numericValue);
    assert.equal(Number(child(children(child(values, "c:numCache"), "c:pt")[0], "c:v").text), numericValue);
    assert.equal(child(children(child(cats, "c:strCache"), "c:pt")[0], "c:v").text, labels[0]);
    if (index === 0) {
      const colors = children(series, "c:dPt").map((point) =>
        child(child(child(point, "c:spPr"), "a:solidFill"), "a:srgbClr").attrs.val);
      assert.deepEqual(colors, ["2A78D6", "1BAF7A"]);
    }
    if (index === 2) {
      const remainder = children(chartGroup, "c:ser")[2];
      assert.equal(sheet.D3.v, "Phần ngoài nhóm hiển thị");
      assert.equal(sheet.D4.v, 0.1);
      assert.equal(sheet.D5.v, 0);
      child(child(remainder, "c:spPr"), "a:noFill");
      const legendEntry = child(child(child(parts.get(target), "c:chart"), "c:legend"), "c:legendEntry");
      assert.equal(child(legendEntry, "c:idx").attrs.val, "2");
      assert.equal(child(legendEntry, "c:delete").attrs.val, "1");
    }
    if (index === 6) {
      const lines = children(plot, "c:lineChart");
      assert.equal(lines.length, 2);
      assert.equal(children(plot, "c:valAx").length, 2);
      assert.equal(child(children(plot, "c:valAx")[1], "c:axPos").attrs.val, "r");
      assert.deepEqual(children(lines[1], "c:axId").map((axis) => axis.attrs.val),
        children(plot, "c:catAx").slice(1).concat(children(plot, "c:valAx").slice(1)).map((axis) => child(axis, "c:axId").attrs.val));
      const secondary = child(child(child(lines[1], "c:ser"), "c:val"), "c:numRef");
      assert.equal(child(secondary, "c:f").text, sheetFormula + "!$D$4:$D$6");
      assert.deepEqual(children(child(secondary, "c:numCache"), "c:pt").map((pt) => pt.attrs.idx), ["0", "2"]);
      assert.equal(sheet.D4.v, 0.125);
      assert.equal(sheet.D5, undefined);
      assert.equal(sheet.D6.v, 1.1);
    }
  }

  const out = join(root, "out");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "test-charts.xlsx"), file);
  console.log("PASS test-chart-xlsx: " + charts.length + " biểu đồ, " + parts.size + " phần XML, out/test-charts.xlsx");
}

module.exports = { testChartXlsx };
if (require.main === module) {
  testChartXlsx().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
