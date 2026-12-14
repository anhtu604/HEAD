"use strict";

// Oracle bộ lọc và bản đồ xã của tab Phân tích HMED (bước H6): lựa chọn của sáu bộ lọc (initFilterControls,
// cascadeCommunes, setOptions/active của createMultiSelect), dòng bộ lọc của tệp xuất (getFilterSummaryRows), bản đồ xã và
// dòng trạng thái bản đồ (loadGeoData, buildCountLegendScale, renderMapSection) của legacy/src/modules/hmed/hmed.js.
// Các hàm này nằm ở phần giao diện, sau đoạn `module.exports`, nên không gọi thẳng được. Probe chèn một dòng
// `ns.__eval = (src) => eval(src);` vào cuối phần lõi (trước "// Export for Node unit tests") và chạy nguyên văn các hàm trên,
// cắt từ mã nguồn, trong phạm vi của hmed.js, với DOM giả tối thiểu (ô chọn, ô ngày, SVG, dòng trạng thái). renderMapSection
// được chèn thêm một lời gọi ghi lại kết quả ghép xã ngay trước khi vẽ. Mã HEAD 1.0 không bị sửa.
// Bản ghi đã chuẩn bị, bộ lọc và báo cáo lấy từ oracle/out/hmed.oracle.json; địa giới là legacy/src/data/geo.json.
//
//   node oracle/hmed-view-probes.cjs [--out <thư mục>]   (cần chạy oracle/hmed-probes.cjs trước)
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadLegacyApp, LEGACY } = require("./lib/legacy-app.cjs");

const ORACLE_FORMAT = 1;
const HOOK_MARKER = "  // Export for Node unit tests\n";

function parseArgs(argv) {
  const args = { out: path.join(__dirname, "out") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") args.out = path.resolve(argv[++i]);
  }
  return args;
}

// Cắt nguyên văn một khối của hmed.js: từ dòng mở đến dòng đóng cùng mức thụt lề.
function slice(source, open, close) {
  const start = source.indexOf(open);
  if (start < 0 || source.indexOf(open, start + 1) >= 0) throw new Error("Không tìm thấy duy nhất: " + open.trim());
  const end = source.indexOf(close, start);
  if (end < 0) throw new Error("Không tìm thấy điểm kết thúc của: " + open.trim());
  return source.slice(start, end + close.length);
}

const fn = (source, name) => {
  const head = source.includes(`\n  async function ${name}(`) ? `\n  async function ${name}(` : `\n  function ${name}(`;
  return slice(source, head, "\n  }\n");
};

function loadView() {
  const source = fs.readFileSync(path.join(LEGACY, "src", "modules", "hmed", "hmed.js"), "utf8").replace(/\r\n/g, "\n");
  if (!source.includes(HOOK_MARKER)) throw new Error("Không tìm thấy điểm chèn trong hmed.js");
  const window = { HEADDateVi: loadLegacyApp().dateVi };
  const sandbox = { window, Intl, console, TextDecoder };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(LEGACY, "src", "modules", "linkage", "engine.js"), "utf8").replace(/\r\n/g, "\n"), sandbox);
  vm.runInContext(source.replace(HOOK_MARKER, "  ns.__eval = (src) => eval(src);\n" + HOOK_MARKER), sandbox, {
    filename: "legacy/src/modules/hmed/hmed.js",
  });

  const setOptions = slice(source, "\n      setOptions(options, preserveSelection = true) {", "\n      },");
  const active = slice(source, "\n      active() {", "\n      },");
  // Lời gọi ghi lại kết quả ghép xã, chèn ngay trước khi thay nội dung SVG (chỉ có một chỗ thay bằng `frag`).
  const render = fn(source, "renderMapSection").replace(
    "\n    svg.replaceChildren(frag);\n",
    "\n    __capture({ provGeo, units, matched, unmatched, leg, top10 });\n    svg.replaceChildren(frag);\n",
  );
  const program = `(() => {
    const fakeEl = () => ({
      textContent: "", value: "", innerHTML: "",
      append() {}, replaceChildren() {}, setAttribute() {},
    });
    const nodes = new Map();
    const $ = (id) => {
      if (!nodes.has(id)) nodes.set(id, fakeEl());
      return nodes.get(id);
    };
    const document = { createElementNS: () => fakeEl(), createDocumentFragment: () => fakeEl() };
    const SVG_NS = "http://www.w3.org/2000/svg";
    const syncHmedPalette = () => {};
    const getHmedTheme = () => ({});
    const scheduleFilterRender = () => {};
    const loadPayload = async () => __geoBytes;
    let geoCache = null;
    let preparedData = null;
    let selectedMapProv = "";
    let isActive = true;
    const filtersUi = {};
    let captured = null;
    const __capture = (x) => { captured = x; };
    const createMultiSelect = (hostEl, label) => ({
      el: hostEl, label, opts: [], sel: new Set(),${setOptions}
      reset() {},${active}
      renderList() {},
      syncHeader() {},
    });
    ${fn(source, "initFilterControls")}
    ${fn(source, "cascadeCommunes")}
    ${fn(source, "getFilterSummaryRows")}
    ${fn(source, "loadGeoData")}
    ${fn(source, "buildCountLegendScale")}
    ${fn(source, "svgEl")}
    ${render}
    return {
      init(items) {
        preparedData = { items };
        initFilterControls();
      },
      filtersUi,
      cascadeCommunes,
      getFilterSummaryRows,
      setArv(from, to) {
        $("hmed_fArvFrom").value = from;
        $("hmed_fArvTo").value = to;
      },
      async map(report, province) {
        selectedMapProv = province;
        captured = null;
        await renderMapSection(report);
        const c = captured;
        return {
          province: selectedMapProv,
          status: $("hmedMapStatus").textContent,
          geo: c && {
            name: c.provGeo.name,
            code: c.provGeo.code,
            total: c.units.length,
            counts: Object.fromEntries(c.units.filter((u) => u.count > 0).map((u) => [u.c.code, u.count])),
            matched: c.matched,
            unmatched: c.unmatched,
            withPatients: c.units.filter((u) => u.count > 0).length,
            legend: [0, 1, 2, 3, 4].map((i) => c.leg.label(i)),
            top: c.top10.map((u) => [u.c.short || u.c.name, u.count]),
          },
        };
      },
    };
  })()`;
  sandbox.__geoBytes = new Uint8Array(fs.readFileSync(path.join(LEGACY, "src", "data", "geo.json")));
  return window.HEADHmed.__eval(program);
}

const CONTROLS = [
  ["facility", "facilities"],
  ["province", "provinces"],
  ["commune", "communes"],
  ["sex", "sexes"],
  ["age", "ages"],
  ["risk", "risks"],
];

// Chọn trên các ô như người dùng: tỉnh trước (xã theo tỉnh), rồi xã; giá trị không có trong ô thì không chọn được.
function select(view, items, set) {
  view.init(items);
  const ui = view.filtersUi;
  const pick = (ctrl, values) => {
    if (values) ctrl.sel = new Set(ctrl.opts.map((o) => o.v).filter((v) => values.includes(v)));
  };
  for (const [ctrl, key] of CONTROLS) if (ctrl !== "commune") pick(ui[ctrl], set[key]);
  view.cascadeCommunes(true);
  pick(ui.commune, set.communes);
  view.setArv(set.arvFrom || "", set.arvTo || "");
  const options = {};
  for (const [ctrl, key] of CONTROLS) options[key] = ui[ctrl].opts.map((o) => [o.v, o.t, o.s || ""]);
  return { options, filterRows: view.getFilterSummaryRows() };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = JSON.parse(fs.readFileSync(path.join(args.out, "hmed.oracle.json"), "utf8"));
  const view = loadView();
  const runs = [];
  let maps = 0;
  for (const scenario of root.scenarios) {
    for (const run of scenario.runs) {
      const items = run.prepared.items;
      const out = { scenario: scenario.name, cutoff: run.cutoff, cases: [], extra: [] };
      for (const [k, entry] of run.reports.entries()) {
        const c = { ...select(view, items, entry.filter), maps: [] };
        const provinces = entry.report.jurisdiction.byProvince.filter((p) => p.normKey && p.count > 0).map((p) => p.normKey);
        // Tỉnh mặc định; ở bộ lọc đầu thêm từng tỉnh và một khóa không có.
        for (const province of k === 0 ? ["", ...provinces, "khong co tinh nay"] : [""]) {
          c.maps.push({ request: province, ...(await view.map(entry.report, province)) });
          maps++;
        }
        out.cases.push(c);
      }
      // Chọn đủ mọi tỉnh, mọi cơ sở (như không lọc), chọn không mục nào, chỉ một tỉnh và một xã của tỉnh đó.
      const all = (f) => [...new Set(items.map(f))];
      const first = items.find((r) => r.communeKey);
      for (const set of [
        { name: "đủ mọi tỉnh", provinces: all((r) => r.permProvDisplay), facilities: all((r) => r.facility) },
        { name: "không chọn mục nào", sexes: [], risks: [] },
        ...(first ? [{ name: "một tỉnh một xã", provinces: [first.permProvDisplay], communes: [first.communeKey] }] : []),
        { name: "bốn đối tượng", risks: ["Tình dục khác giới", "MSM", "NCMT", "Khác", "Không rõ"].slice(0, 4) },
      ]) {
        out.extra.push({ filter: set, ...select(view, items, set) });
      }
      runs.push(out);
    }
  }
  const file = path.join(args.out, "hmed-view.oracle.json");
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, runs }));
  console.log(`Đã ghi ${file}: ${runs.length} lượt, ${maps} bản đồ.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
