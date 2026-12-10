"use strict";

const assert = require("node:assert/strict");
const { Blob } = require("node:buffer");
const { readFileSync } = require("node:fs");
const { join, posix } = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=";
const makeSvg = () => ({
  childNodes: [{}], childElementCount: 1, outerHTML: '<svg viewBox="0 0 1 1"/>',
  cloneNode: () => makeSvg(), insertAdjacentHTML() {}, setAttribute() {},
});
const cutoff = new Date(2025, 2, 17);

function createHarness(dark) {
  const nodes = new Map();
  const getElementById = (id) => {
    if (!nodes.has(id)) {
      nodes.set(id, {
        ...(id === "mapSvg" || id === "qmapSvg" ? makeSvg() : {}),
        textContent: "Chốt ngày 2025-03-17", value: "",
        selectedOptions: [{ text: id === "qualityMapField" ? "Thiếu ngày 17 March 2025" : "March 2025" }],
        closest: () => ({ querySelector: () => ({ textContent: id }) }),
      });
    }
    return nodes.get(id);
  };
  const saved = [];
  const context = vm.createContext({
    console, setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, Blob, Date, cutoff,
    atob: (text) => Buffer.from(text, "base64").toString("latin1"), tinyPng, saved,
    document: {
      addEventListener() {}, querySelectorAll: () => [],
      createElementNS: makeSvg, getElementById,
      documentElement: { getAttribute: () => dark ? "dark" : "light" },
    },
  });
  vm.runInContext("globalThis.window = globalThis", context);
  for (const vendor of ["xlsx", "pptxgen"]) vm.runInContext(read("src/vendor/" + vendor + ".js"), context);

  const app = read("src/app.js");
  const beforeUi = app.indexOf("  const chartExcelReportButton =");
  assert.ok(beforeUi > 0);
  vm.runInContext(app.slice(0, beforeUi) + [
    'z = cutoff;',
    'Object.assign(A, { y1: 2025, y2: 2025, m1: 3, m2: 3, comparison: "same" });',
    'j = dt = [',
    '  { status: "Còn sống", dxDate: new Date(2025, 2, 9), year: "2025", month: 3, flags: [],',
    '    sex: "Nữ", province: "Tỉnh A", commune: "Xã A", communeKey: "Tỉnh A|Xã A" },',
    '];',
    'const fixture = {',
    '  t: 1620, a: 1234, d: 386, ny: { 2025: 19 }, dy: { 2025: 3 },',
    '  C: { "Tỉnh A|Xã A": [1620, 1234, 386] }, R: { "Khu vực A": [1620, 1234, 386] },',
    '  nyC: { "Tỉnh A|Xã A": { 2025: 19 } },',
    '  sx: { 2025: { Nam: 16, Nữ: 2, "Không rõ": 1 } }, ag: { 2025: { "25–49": 12 } },',
    '  rt: { 2025: { "Tình dục": 17, "Đường máu": 2 } }, rk: { 2025: { MSM: 19 } },',
    '  py: { "30–44|F": 1234, "30–44|M": 2000 },',
    '  eth: { Kinh: 10 }, ar: { MSM: 12 }, dr: { MSM: 3 }, dc: { "Mã 1 - Giai đoạn cuối của AIDS": 2 },',
    '  da: { 2025: { "30–44": 3 } }, cas: [19, 15, 12, 8, 6],',
    '};',
    'mn = () => ({ A: fixture, bench: {} });',
    'En = () => ({ years: ["2025"], yearLabel: (year) => year, lifeDate: "2025-03-17",',
    '  periodRisk: { MSM: 14, NCMT: 5 }, periodLabel: "2025, tháng 3", comparisonLabel: "So sánh cùng kỳ tháng 3 các năm (đến ngày 17/3)",',
    '  kvpn: { title: "So sánh khu vực", mode: "TINH", national: { hasData: true, alive: 10000, dead: 4000 },',
    '    region: { hasData: true, alive: 12345, dead: 1500 }, warnNote: "Cảnh báo • 2025-03-17" },',
    '});',
    'pn = () => ({ consentRecent: true, rapidRecent: true, recent: true });',
    'It = () => Object.assign(Ke, ri(fixture, En()), { monthlyPeriod: monthlyPeriodSpec() });',
    'Object.assign(Oe, kn(fixture));',
    'rn = Be = async () => {};',
    'st = (status) => { if (/Không thể xuất/.test(status)) throw Error(status); };',
    'ga = async () => ({ data: "data:image/png;base64," + tinyPng, ratio: 1 });',
    'St = async (kind, svg) => {',
    '  const quality = kind === "quality";',
    '  chartExcelRememberMap(svg || C(quality ? "qmapSvg" : "mapSvg"), [',
    '    { inF: true, p: { name: "Tỉnh A" }, c: { name: "Xã A" },',
    '      value: quality ? 10.5 : 1234, qbad: 21, qden: 200 },',
    '    { inF: false, p: { name: "Tỉnh A" }, c: { name: "Xã B" }, value: 1 },',
    '  ], { kind: quality ? "qpercent" : "count", label: "Số ca" }, false);',
    '};',
    'saveExportFile = async (name, bytes) => { saved.push({ name, bytes }); return {}; };',
    'window.testExports = { ua, chartExcelExport };',
    '})();',
  ].join("\n"), context);
  return { ...context.testExports, XLSX: context.XLSX, JSZip: context.JSZip, saved };
}

const englishMonth = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/i;
async function checkContent(zip, include) {
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!include.test(name)) continue;
    const xml = await entry.async("string");
    assert.doesNotMatch(xml, /\d{4}-\d{2}-\d{2}/, name);
    assert.doesNotMatch(xml, englishMonth, name);
    assert.doesNotMatch(xml, /(?:major|minor)Gridlines\b/, name);
  }
}

async function testExports(dark) {
  const harness = createHarness(dark);
  await harness.ua();
  await harness.chartExcelExport({});
  assert.equal(harness.saved.length, 2);
  const [presentation, workbook] = harness.saved;
  assert.match(presentation.name, /\.pptx$/);
  assert.match(workbook.name, /\.xlsx$/);
  const load = (bytes) => harness.JSZip.loadAsync(bytes, { checkCRC32: true });
  const pptx = await load(await presentation.bytes.arrayBuffer());
  const xlsx = await load(workbook.bytes);
  const names = (zip, pattern) => Object.keys(zip.files).filter((name) => pattern.test(name));
  const pptCharts = names(pptx, /^ppt\/charts\/chart\d+\.xml$/);
  const xlCharts = names(xlsx, /^xl\/charts\/chart\d+\.xml$/);
  assert.equal(pptCharts.length, 21);
  assert.equal(xlCharts.length, 22); // Same 21 epidemiological charts plus the quality cascade.
  assert.equal(names(pptx, /^ppt\/media\/[^/]+\.png$/).length, 1);
  assert.equal(names(xlsx, /^xl\/media\/[^/]+\.png$/).length, 2);

  await checkContent(pptx, /^ppt\/(slides\/slide|charts\/chart)\d+\.xml$/);
  await checkContent(xlsx, /^xl\/(worksheets\/sheet\d+|charts\/chart\d+|sharedStrings|workbook)\.xml$/);
  const shapes = names(pptx, /^ppt\/slides\/slide\d+\.xml$/);
  assert.equal(shapes.length, pptCharts.length + 3);
  const slideXml = await Promise.all(shapes.map((name) => pptx.file(name).async("string")));
  assert.equal(slideXml.filter((xml) => xml.includes("<p:pic>")).length, 1);
  assert.match(await pptx.file("ppt/slides/slide3.xml").async("string"), /Bản đồ.*T3\/2025/);
  assert.equal(slideXml.filter((xml) => xml.includes("<c:chart ")).length, pptCharts.length);
  assert.ok(slideXml.every((xml) => !(xml.includes("<c:chart ") && xml.includes("<p:pic>"))));
  assert.ok(slideXml.some((xml) => xml.includes("Cảnh báo • 17/03/2025")));
  assert.ok(slideXml.some((xml) => xml.includes("So sánh cùng kỳ T3/2025 (đến ngày 17/03/2025)")));

  const allPptCharts = await Promise.all(pptCharts.map(async (name) => {
    const xml = await pptx.file(name).async("string");
    assert.match(xml, /<c:externalData r:id="rId1">/);
    assert.match(xml, /<c:lang val="vi-VN"\/>/);
    assert.match(xml, /typeface="Aptos"/);
    const rels = await pptx.file("ppt/charts/_rels/" + posix.basename(name) + ".rels").async("string");
    const embedded = rels.match(/Target="\.\.\/embeddings\/([^"]+\.xlsx)"/)[1];
    const embeddedBytes = await pptx.file("ppt/embeddings/" + embedded).async("uint8array");
    const chartWorkbook = await load(embeddedBytes);
    await checkContent(chartWorkbook, /^xl\/(worksheets\/sheet\d+|sharedStrings)\.xml$/);
    if (xml.includes("<c:v>-1234</c:v>")) {
      const embeddedBook = harness.XLSX.read(embeddedBytes, { type: "array" });
      const values = harness.XLSX.utils.sheet_to_json(embeddedBook.Sheets[embeddedBook.SheetNames[0]], { header: 1 });
      assert.ok(values.some(([label, left, right]) => label === "30–44" && left === -1234 && right === 2000));
    }
    return xml;
  }));
  const allXlCharts = await Promise.all(xlCharts.map((name) => xlsx.file(name).async("string")));
  for (const xmls of [allPptCharts, allXlCharts]) {
    const horizontal = xmls.filter((xml) => xml.includes('<c:barDir val="bar"/>'));
    const pyramid = horizontal.find((xml) => xml.includes('<c:grouping val="stacked"/>'));
    assert.match(pyramid, /<c:min val="-2300"\/>/);
    assert.match(pyramid, /<c:max val="2300"\/>/);
    assert.match(pyramid, /<c:v>-1234<\/c:v>/);
    assert.match(pyramid, /<c:v>2000<\/c:v>/);
    const treemap = horizontal.find((xml) => xml.includes("<c:v>MSM</c:v>") && xml.includes("<c:v>NCMT</c:v>"));
    assert.match(treemap, /<c:v>MSM<\/c:v>.*<c:v>NCMT<\/c:v>/s);
    assert.match(treemap, /<c:v>14<\/c:v>.*<c:v>5<\/c:v>/s);
    assert.ok(xmls.some((xml) => /<c:barChart>.*<c:lineChart>/s.test(xml)));
    assert.ok(xmls.some((xml) => /<c:v>T3\/2025<\/c:v>/.test(xml)));
    assert.ok(xmls.some((xml) => /\[\$-42A\]0\.0%/.test(xml)));
    assert.ok(xmls.some((xml) => /12\.345 \(123,5% cả nước\)/.test(xml)));
  }

  const book = harness.XLSX.read(workbook.bytes, { type: "array" });
  assert.equal(book.SheetNames.length, 25);
  const imageDrawings = [];
  for (const index of book.SheetNames.slice(1).keys()) {
    const sheet = await xlsx.file("xl/worksheets/sheet" + (index + 2) + ".xml").async("string");
    assert.match(sheet, /<sheetView\b[^>]*\bshowGridLines="0"/);
    const drawing = await xlsx.file("xl/drawings/drawing" + (index + 1) + ".xml").async("string");
    if (drawing.includes("<xdr:pic>")) imageDrawings.push({ index, drawing });
  }
  assert.deepEqual(imageDrawings.map(({ index }) => index), [0, 22]);
  const [epi, quality] = imageDrawings.map(({ index, drawing }) => {
    const sheet = book.Sheets[book.SheetNames[index + 1]];
    const pictureColumn = Number(drawing.match(/<xdr:col>(\d+)<\/xdr:col>/)[1]);
    assert.ok(pictureColumn > harness.XLSX.utils.decode_range(sheet["!ref"]).e.c);
    assert.equal(sheet.B4.v, "Xã A");
    assert.equal(sheet.B5, undefined);
    return sheet;
  });
  assert.equal(epi.C4.v, 1234);
  assert.equal(quality.C4.v, 0.105);
  assert.equal(quality.D4.v, 21);
  assert.equal(quality.E4.v, 200);

  await harness.chartExcelExport({}, "aliveAgeSex");
  const single = await load(harness.saved.at(-1).bytes);
  assert.equal(names(single, /^xl\/charts\/chart\d+\.xml$/).length, 1);
  assert.equal(names(single, /^xl\/media\//).length, 0);
  console.log("PASS test-native-charts (" + (dark ? "tối" : "sáng") + "): PPTX 21 biểu đồ + 1 bản đồ, XLSX 22 biểu đồ + 2 bản đồ");
}

async function run() {
  await testExports(false);
  await testExports(true);
}

module.exports = { run };
if (require.main === module) run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
