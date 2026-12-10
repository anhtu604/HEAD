const { app, dialog } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");
const { setTimeout: delay } = require("node:timers/promises");

const root = path.resolve(__dirname, "..", "..");
const argument = (key) => process.argv.find((arg) => arg.startsWith("--" + key + "="))?.slice(key.length + 3);
const tier = (argument("tier") || argument("variant") || "TINH").toUpperCase();
if (!["XA", "TINH", "VIEN", "TW"].includes(tier)) throw new Error("Expected --tier=XA|TINH|VIEN|TW");
const areaArg = argument("area") ?? "";
const variant = (argument("variant") || (tier === "VIEN" || tier === "TW" ? "VIEN" : "TINH")).toUpperCase();
if (!["TINH", "VIEN"].includes(variant)) throw new Error("Expected --variant=TINH or --variant=VIEN");

const started = Date.now();
const output = path.resolve(root, argument("output") ?? path.join("out", "e2e-" + tier));
const downloadsDir = path.join(output, "downloads");
const build = path.resolve(root, argument("build") ?? path.join("out", "HEAD"));
const snapshotFile = path.join(output, "snapshot.json");
const snapshotOnly = process.argv.includes("--snapshot-only");
const testPeriod = process.argv.includes("--test-period");
const keepSecondary = process.argv.includes("--keep-secondary");
const filterJson = argument("filters");
const filterBatchPath = argument("filters-batch");
const batchOutPath = argument("batch-out") ? path.resolve(root, argument("batch-out")) : path.join(output, "filters-batch.json");
const hmedPath = argument("hmed");
const cutoff = argument("cutoff");
const phcrOutDir = argument("phcr-out") ? path.resolve(root, argument("phcr-out")) : path.join(root, "out", "e2e-tiers");
const dashboardUrl = pathToFileURL(path.join(build, "dashboard.html")).href;
const minutesUrl = pathToFileURL(path.join(build, "bien_ban_v29.html")).href;
const logFile = path.join(output, "console.log");
const resultFile = path.join(output, "result.json");
const tabs = [
  { key: "dash", label: "TÌNH HÌNH DỊCH", map: "mapSvg", mapStatus: "mapStatus" },
  { key: "quality", label: "CHẤT LƯỢNG DỮ LIỆU", content: "qualityContent", map: "qmapSvg", mapStatus: "qmapStatus" },
  { key: "problem", label: "VẤN ĐỀ", content: "problemContent" },
  { key: "report", label: "BÁO CÁO", content: "reportTables" },
];
const exportsToTest = [
  {
    name: "exportExcel",
    selector: "#excelBtn",
    filename: tier === "XA" ? /^Bao_cao_HIV_tuyen_xa_\d{8}\.xlsx$/i : /^Bao_cao_HIV_\d{8}\.xlsx$/i,
    seconds: 15,
  },
  {
    name: "exportWordXa",
    selector: "#xaWordBtn",
    filename: /^Bao_cao_HIV_tuyen_xa_\d{8}\.docx$/i,
    seconds: 15,
    xaOnly: true,
  },
  { name: "exportPptx", selector: "#pptBtn", filename: /^Trinh_chieu_HIV_\d{8}\.pptx$/i, seconds: 40 },
  { name: "exportHtml", selector: "#embedSave", filename: /^(?:HIV_Dashboard|HEAD)_Nhung_Web_\d{8}\.html$/i, seconds: 25 },
  { name: "exportQualityList", selector: "#qListExportBtn", filename: /^Danh_sach_chat_luong_du_lieu_\d{8}\.xlsx$/i, seconds: 20, requiresIdentified: true },
  { name: "exportChartsExcel", selector: "button, [role=button], input[type=button], input[type=submit]", filename: /\.xlsx$/i, seconds: 25, optional: true },
];
const stepNames = [
  "startup", "selectTier", "loadData", "analysis",
  ...(hmedPath ? ["linkHmed"] : []),
  ...(testPeriod ? ["periodControls"] : []),
  ...(filterBatchPath ? ["filterBatch"] : [
    ...(filterJson !== undefined || cutoff ? ["applyFilters"] : []),
    "collectKpis",
    ...(snapshotOnly ? [] : [
      ...tabs.map((_, index) => "tab-" + (index + 1)),
      ...(tier !== "XA" ? ["tt05Tab"] : []),
      "tierChecks",
      ...exportsToTest.map(({ name }) => name),
      ...(tier === "XA" ? ["verifyXaReport"] : []),
      "minutes",
    ]),
  ]),
  "diagnostics",
];
const result = {
  tier,
  area: areaArg || null,
  variant,
  dataPath: argument("data"),
  startedAt: new Date(started).toISOString(),
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  kpis: {},
  tabs: [],
  minutes: null,
  downloads: [],
  summary: {
    status: "RUNNING",
    steps: Object.fromEntries(stepNames.map((name) => [name, { status: "PENDING" }])),
    consoleErrors: 0,
    cspErrors: 0,
    rendererCrashes: 0,
    loadFailures: 0,
    preloadErrors: 0,
    mainErrors: 0,
    blocked_requests: null,
  },
};
const { summary } = result;
const reservedPaths = new Set();
let win;
let profile;
let finished = false;
const SKIP = Symbol("skip");

fs.mkdirSync(downloadsDir, { recursive: true });
fs.writeFileSync(logFile, "");

function log(event, details) {
  fs.appendFileSync(logFile, JSON.stringify({ time: new Date().toISOString(), event, ...details }) + "\n");
}

function readAudit() {
  if (!profile) return null;
  try {
    return fs.readFileSync(path.join(profile, "offline-audit.log"), "utf8").split(/\r?\n/).filter(Boolean);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

function checkpoint() {
  result.elapsedMs = Date.now() - started;
  summary.blocked_requests = readAudit()?.length ?? null;
  fs.writeFileSync(resultFile, JSON.stringify(result, null, 2) + "\n");
}

function finish(reason) {
  if (finished) return;
  finished = true;
  clearTimeout(watchdog);
  for (const name of stepNames) {
    if (summary.steps[name].status === "PENDING") {
      summary.steps[name] = { status: "FAIL", error: reason || "A required earlier step failed" };
    }
  }
  const audit = readAudit();
  summary.blocked_requests = audit?.length ?? null;
  for (const entry of audit || []) log("offline-blocked-request", { entry });
  const failedChecks = [
    "consoleErrors", "cspErrors", "rendererCrashes", "loadFailures",
    "preloadErrors", "mainErrors", "blocked_requests",
  ].filter((key) => summary[key] > 0);
  summary.steps.diagnostics = failedChecks.length
    ? { status: "FAIL", counters: failedChecks }
    : { status: "PASS" };
  summary.status = Object.values(summary.steps).some((step) => step.status === "FAIL") ? "FAIL" : "PASS";
  result.finishedAt = new Date().toISOString();
  checkpoint();
  log("summary", { ...summary, elapsedMs: result.elapsedMs, reason });
  console.log("[e2e] Summary " + JSON.stringify(summary));
  console.log("[e2e] Results: " + resultFile);
  app.exit(summary.status === "PASS" ? 0 : 1);
}

const watchdog = setTimeout(() => finish("Timed out before the 300-second launcher deadline"), 295_000);

async function step(name, action) {
  const start = Date.now();
  log("step-start", { name });
  try {
    const details = await action();
    const status = details === SKIP ? "SKIP" : "PASS";
    summary.steps[name] = { ...details, status, elapsedMs: Date.now() - start };
    console.log("[e2e] " + status + " " + name);
  } catch (error) {
    summary.steps[name] = { status: "FAIL", elapsedMs: Date.now() - start, error: error.message };
    log("step-error", { name, stack: error.stack });
    console.error("[e2e] FAIL " + name + " - " + error.message);
  }
  log("step-end", { ...summary.steps[name], name });
  checkpoint();
  return summary.steps[name].status === "PASS";
}

async function bounded(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + " timed out after " + ms + " ms")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function waitFor(label, ms, probe) {
  const end = Date.now() + ms;
  let lastState;
  while (Date.now() < end) {
    const observation = await bounded(probe(), end - Date.now(), label);
    const state = JSON.stringify(observation);
    if (lastState !== state) {
      lastState = state;
      log("wait-state", { label, ...observation });
    }
    if (observation.ready) return observation;
    if (observation.error) throw new Error(label + " - " + observation.error);
    await delay(Math.min(250, Math.max(0, end - Date.now())));
  }
  throw new Error(label + " timed out after " + ms + " ms. Last state: " + (lastState ?? "unavailable"));
}

function page(fn, ...args) {
  if (!win || win.isDestroyed()) throw new Error("Dashboard window is unavailable");
  return win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
}

function click(selector, index = 0) {
  return bounded(page((selector, index) => {
    const button = document.querySelectorAll(selector)[index];
    if (!button) throw new Error("Missing button " + selector);
    if (button.disabled || !button.getClientRects().length) throw new Error("Unavailable button " + selector);
    button.click();
  }, selector, index), 10_000, "Click " + selector);
}

function frameUrl(frame) {
  try {
    return frame?.url || undefined;
  } catch {
    return undefined;
  }
}

function observeContents(contents) {
  const contentsId = contents.id;
  contents.on("console-message", (event, level, message, lineNumber, sourceId) => {
    let details = event;
    if (typeof event.message !== "string") details = { level, message, lineNumber, sourceId };
    const csp = /content security policy|\brefused\b/i.test(details.message ?? "");
    if (details.level === "error" || details.level === 3) summary.consoleErrors++;
    if (csp) summary.cspErrors++;
    log("console-message", {
      contentsId, level: details.level, message: details.message, lineNumber: details.lineNumber,
      sourceId: details.sourceId, frameUrl: frameUrl(details.frame), csp,
    });
  });
  contents.on("render-process-gone", (_event, details) => {
    summary.rendererCrashes++;
    log("render-process-gone", { contentsId, ...details });
  });
  const failedLoad = (event, code, description, url, isMainFrame, processId, routingId) => {
    log(event, { contentsId, code, description, url, isMainFrame, processId, routingId });
    if (event === "did-fail-load" && code !== -3) summary.loadFailures++;
  };
  for (const name of ["did-fail-load", "did-fail-provisional-load"]) {
    contents.on(name, (_event, ...details) => failedLoad(name, ...details));
  }
  contents.on("did-frame-finish-load", (_event, isMainFrame, processId, routingId) => {
    const frame = contents.mainFrame.framesInSubtree.find((item) =>
      item.processId === processId && item.routingId === routingId);
    log("did-frame-finish-load", { contentsId, isMainFrame, processId, routingId, url: frameUrl(frame) });
  });
  contents.on("preload-error", (_event, preload, error) => {
    summary.preloadErrors++;
    log("preload-error", { contentsId, preload, stack: error.stack });
  });
}

function makeDownload(method, suggestedFilename) {
  const base = path.win32.basename(suggestedFilename).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "download";
  const { name, ext } = path.parse(base);
  let file = path.join(downloadsDir, base);
  for (let i = 2; fs.existsSync(file) || reservedPaths.has(file.toLowerCase()); i++) {
    file = path.join(downloadsDir, name + "-" + i + ext);
  }
  reservedPaths.add(file.toLowerCase());
  const record = { method, suggestedFilename, filename: path.basename(file), path: file, state: "pending", bytes: null };
  result.downloads.push(record);
  log("download-start", record);
  return record;
}

function completeDownload(record, state) {
  record.bytes = fs.statSync(record.path, { throwIfNoEntry: false })?.size ?? 0;
  record.state = state;
  log("download-done", record);
}

function observeWindow(window) {
  if (win) return;
  win = window;
  const contents = win.webContents;
  contents.setBackgroundThrottling(false);
  const contentsId = contents.id;
  log("browser-window-created", { contentsId, bounds: win.getBounds() });
  contents.session.on("will-download", (_event, item, source) => {
    if (source && source.id !== contentsId) return;
    const record = makeDownload("will-download", item.getFilename());
    item.setSavePath(record.path);
    item.once("done", (_event, state) => completeDownload(record, state));
  });
}

function welcomeVisible(checkOpacity = true) {
  const comments = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
  let start = comments.nextNode();
  while (start && start.data.trim() !== "@welcome:start") start = comments.nextNode();
  if (!start) return false;
  for (let node = start.nextSibling; node; node = node.nextSibling) {
    if (node.nodeType === Node.COMMENT_NODE && node.data.trim() === "@welcome:end") return false;
    if (node.nodeType === Node.ELEMENT_NODE && !node.matches("style, script, link, template")) {
      return node.checkVisibility({ checkOpacity, checkVisibilityCSS: true });
    }
  }
  return false;
}

async function waitForWelcomeToClose() {
  const escapeAfter = Date.now() + 1_000;
  let escapeSent = false;
  await waitFor("Welcome overlay hidden", 5_000, async () => {
    const visible = await page(welcomeVisible);
    if (visible && !escapeSent && Date.now() >= escapeAfter) {
      win.focus();
      win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
      escapeSent = true;
    }
    return { ready: !visible, escapeSent };
  });
}

async function start() {
  const manifest = JSON.parse(fs.readFileSync(path.join(build, "package.json"), "utf8"));
  if (app.isReady()) throw new Error("Electron became ready before the release could install its offline lock");
  app.setAppPath(build);
  app.name = manifest.productName || manifest.name;
  app.setVersion(manifest.version);
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "red-ribbon-e2e-" + variant + "-"));
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";
  log("startup", { main: path.join(build, "main.js"), data: result.dataPath, profile, versions: result.versions });

  app.on("web-contents-created", (_event, contents) => observeContents(contents));
  app.on("browser-window-created", (_event, window) => observeWindow(window));
  dialog.showSaveDialog = async (options) => {
    const record = makeDownload("ipc-save", options?.defaultPath || "HEAD_Export.xlsx");
    return { canceled: false, filePath: record.path };
  };
  // The released entry point owns the window, preload, CSP and offline lock.
  require(path.join(build, "main.js"));
  const loaded = await waitFor("Dashboard startup", 25_000, async () => {
    if (!win || win.webContents.getURL() !== dashboardUrl || win.webContents.isLoadingMainFrame()) {
      return { ready: false, url: win?.webContents.getURL() };
    }
    return page(() => ({
      ready: typeof document.querySelector("input#file")?.onchange === "function",
      title: document.title,
      appStatus: document.querySelector("#status")?.textContent.trim(),
      dashboardApi: typeof window.dashboardAPI?.writeDashboard === "function",
    }));
  });
  const [width, height] = win.getSize();
  if (width !== 1500 || height !== 950) win.setSize(1500, 950);
  const hasWelcome = await bounded(page(welcomeVisible, false), 5_000, "Check for welcome overlay");
  const welcomeScreenshot = hasWelcome ? (await capture("welcome.png"))?.filename : undefined;
  return {
    url: dashboardUrl, title: loaded.title, dashboardApi: loaded.dashboardApi,
    bounds: win.getBounds(), welcomeScreenshot,
  };
}

async function setFile(selector, source) {
  const filePath = path.resolve(source);
  if (/^[\\/]{2}/.test(filePath)) throw new Error("Expected a local data file: " + filePath);
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || !stat.size) throw new Error("Data file is empty or is not a file: " + filePath);
  const file = { filename: path.basename(filePath), lastModified: Math.floor(stat.mtimeMs), bytes: stat.size };
  log("data-file", { path: filePath, ...file });
  const base64 = fs.readFileSync(filePath).toString("base64");
  const input = await bounded(page((selector, { filename, lastModified }, encoded) => {
    const input = document.querySelector(selector);
    if (!input) throw new Error("Missing " + selector);
    const bytes = Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], filename, { lastModified }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      fileCount: input.files.length,
      selectedBytes: input.files[0]?.size,
      analyzeEnabled: document.querySelector("#analyze")?.disabled === false,
      appStatus: document.querySelector("#status")?.textContent.trim(),
    };
  }, selector, file, base64), 10_000, "Set " + selector);
  if (input.fileCount !== 1 || input.selectedBytes !== file.bytes) {
    throw new Error("File input did not accept data: " + selector);
  }
  return { ...file, ...input };
}

async function selectTierStep() {
  const hasSelector = await bounded(
    page(() => Boolean(document.getElementById("wlcTierCards"))),
    5_000,
    "Check tier selector",
  );
  if (!hasSelector) return { skipped: true, reason: "legacy build without tier selector" };

  const defaultArea = {
    TINH: "79",
    XA: "79:Phường Cầu Ông Lãnh",
    VIEN: "IPHCM",
    TW: "",
  };
  const chosenArea = areaArg || defaultArea[tier] || "";

  if (tier === "TINH" || tier === "XA") {
    await waitFor("Provinces loaded in welcome", 15_000, () =>
      page(() => ({
        ready: (document.querySelectorAll("#wlcProvinceSelect option").length || 0) > 1,
        count: document.querySelectorAll("#wlcProvinceSelect option").length || 0,
      })),
    );
  }

  const selected = await bounded(
    page(
      (tierId, areaStr) => {
        const norm = (s) =>
          String(s || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "d")
            .replace(/\s+/g, " ")
            .trim();
        const card = document.querySelector('#wlcTierCards [data-tier="' + tierId + '"]');
        if (!card) throw new Error("Missing tier card: " + tierId);
        card.click();

        const pickOption = (sel, query) => {
          const opts = [...sel.options].filter((o) => o.value);
          const qNorm = norm(query);
          const match =
            opts.find((o) => o.value === query) ||
            opts.find((o) => norm(o.textContent) === qNorm) ||
            opts.find((o) => norm(o.textContent).startsWith(qNorm)) ||
            opts.find((o) => norm(o.textContent).includes(qNorm));
          if (!match) throw new Error("Option not found for " + sel.id + ": " + query);
          sel.value = match.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          return { value: match.value, text: match.textContent };
        };

        const picked = {};
        if (tierId === "TINH") {
          picked.province = pickOption(document.getElementById("wlcProvinceSelect"), areaStr);
        } else if (tierId === "XA") {
          const sep = areaStr.includes(":") ? ":" : "|";
          const [provPart, commPart] = areaStr.split(sep);
          picked.province = pickOption(document.getElementById("wlcProvinceSelect"), provPart || "79");
          picked.commune = pickOption(document.getElementById("wlcCommuneSelect"), commPart || "Phường Cầu Ông Lãnh");
        } else if (tierId === "VIEN") {
          picked.institute = pickOption(document.getElementById("wlcInstituteSelect"), areaStr || "IPHCM");
        }
        const startBtn = document.getElementById("wlcStartBtn");
        if (startBtn?.disabled) throw new Error("wlcStartBtn still disabled after selecting " + tierId);
        return {
          tier: window.HEADTier?.id || null,
          area: window.HEADTier?.area || null,
          picked,
          instituteBasis: document.getElementById("wlcInstituteBasis")?.textContent.trim() || null,
        };
      },
      tier,
      chosenArea,
    ),
    15_000,
    "Select tier " + tier,
  );
  if (selected.tier !== tier) throw new Error("Expected HEADTier.id=" + tier + ", got " + selected.tier);
  await capture("welcome-tier.png");
  return selected;
}

async function loadData() {
  if (!result.dataPath) throw new Error("Missing --data=<local file>");
  const input = await setFile("input#file", result.dataPath);
  if (!input.analyzeEnabled) throw new Error("File change handler did not enable analysis");
  await waitForWelcomeToClose();
  return input;
}

function ensureSynthTt05() {
  const synthDir = path.join(root, "testdata", "synth");
  const expPath = path.join(synthDir, "tt05_expected.json");
  if (!fs.existsSync(expPath)) {
    require(path.join(root, "scripts", "make-synth-tt05.cjs")).main();
  }
  const exp = JSON.parse(fs.readFileSync(expPath, "utf8"));
  const files = Object.values(exp.files).map((name) => ({
    name,
    encoded: fs.readFileSync(path.join(synthDir, name)).toString("base64"),
  }));
  return { exp, files };
}

async function uploadSynthTt05Files(files) {
  await bounded(
    page((list) => {
      const input = document.getElementById("tt05_fileUp");
      if (!input) throw new Error("Missing #tt05_fileUp");
      const dt = new DataTransfer();
      for (const f of list) {
        const bytes = Uint8Array.from(atob(f.encoded), (ch) => ch.charCodeAt(0));
        dt.items.add(new File([bytes], f.name));
      }
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, files),
    15_000,
    "Upload synth TT05 files",
  );
  await waitFor("Synth TT05 loaded", 30_000, () =>
    page((expectedCount) => {
      const periods = window.HEADTT05?.getAvailablePeriods?.() || [];
      return { ready: periods.length >= expectedCount, periods };
    }, files.length),
  );
}

async function linkHmed() {
  await click('#tabs [data-tab="linkage"]');
  await setFile("#lk-hmed", hmedPath);
  await waitFor("HMED loaded", 60_000, () => page(() => ({
    ready: Boolean(window.HEADData?.hmed) && document.querySelector("#lk-run")?.disabled === false,
    error: document.querySelector('#lk-status[data-error="true"]')?.textContent,
  })));
  await click("#lk-run");
  const linked = await waitFor("HMED linked", 90_000, () => page(() => ({
    ready: Boolean(window.HEADData?.combined),
    error: document.querySelector('#lk-status[data-error="true"]')?.textContent,
  })));

  if (tier !== "XA") {
    const readCascade = () => page(() => {
      const rows = Object.fromEntries(
        [...document.querySelectorAll("#lk-cascade tbody tr")].map((tr) => {
          const tds = [...tr.querySelectorAll("td")].map((td) => td.textContent.trim());
          return [tds[0], { value: tds[1], rate: tds[2], note: tds[3] }];
        }),
      );
      const sel = document.getElementById("lk-treatment-source");
      const tt05Opt = sel?.querySelector('option[value="tt05"]');
      return {
        cutoff: document.getElementById("lk-cutoff")?.value || "",
        source: sel?.value || "",
        tt05Disabled: Boolean(tt05Opt?.disabled),
        period: document.getElementById("lk-tt05-period")?.value || "",
        reason: document.getElementById("lk-source-reason")?.textContent.trim() || "",
        banner: document.getElementById("lk-cascade-source-banner")?.textContent.trim() || "",
        alerts: document.getElementById("lk-cascade-alerts")?.textContent.trim() || "",
        rows,
      };
    });
    const shotCascade = async (filename) => {
      await page(() => {
        const el = document.getElementById("lk-cascade-section");
        if (el) el.scrollIntoView({ block: "start" });
      });
      await delay(150);
      const img = await bounded(win.webContents.capturePage(), 8_000, "Capture " + filename);
      if (!img.isEmpty()) fs.writeFileSync(path.join(output, filename), img.toPNG());
    };

    const linkedState = await readCascade();
    if (linkedState.source !== "linked") {
      throw new Error("Expected default 95-95-95 source to be linked, got: " + linkedState.source);
    }
    await shotCascade("cascade-959595-linked.png");

    // Upload synth TT05 files before testing TT05 source in 95-95-95 cascade
    const { exp: tt05Exp, files: synthFiles } = ensureSynthTt05();
    if (linkedState.tt05Disabled) {
      await uploadSynthTt05Files(synthFiles);
      await delay(150);
    }
    const afterUploadState = await readCascade();

    let tt05State = null;
    let sexDisabledState = null;
    if (!afterUploadState.tt05Disabled) {
      await page(() => {
        const sel = document.getElementById("lk-treatment-source");
        sel.value = "tt05";
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      });
      tt05State = await readCascade();
      if (tt05State.source !== "tt05") {
        throw new Error("Failed to switch 95-95-95 source to tt05");
      }
      if (tier === "TINH" && areaArg === "79" && tt05Exp.periods[tt05State.period]?.byNew?.["Hồ Chí Minh"]) {
        const expRow = tt05Exp.periods[tt05State.period].byNew["Hồ Chí Minh"];
        const fmtVi = (n) => Number(n).toLocaleString("vi-VN");
        const treated = tt05State.rows["95 thứ hai · Đang điều trị ARV"]?.value;
        const tested = tt05State.rows["Độ phủ xét nghiệm TLVR 12 tháng"]?.value;
        const suppressed = tt05State.rows["95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml"]?.value;
        if (
          treated !== fmtVi(expRow.b4_dang_dt) ||
          tested !== fmtVi(expRow.b4_tlvr12_xn) ||
          suppressed !== fmtVi(expRow.b4_tlvr12_ucche)
        ) {
          throw new Error("Unexpected synth TT05 numbers for TINH/79: " + JSON.stringify({ treated, tested, suppressed, expRow }));
        }
      }
      await shotCascade("cascade-959595-tt05.png");

      await page(() => {
        const sex = document.getElementById("lk-sex");
        const firstOpt = [...sex.options].find((o) => o.value);
        if (firstOpt) {
          sex.value = firstOpt.value;
          sex.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      sexDisabledState = await readCascade();
      if (!sexDisabledState.tt05Disabled || sexDisabledState.source !== "linked" || !sexDisabledState.reason) {
        throw new Error("Expected TT05 disabled with reason when filtering by sex: " + JSON.stringify(sexDisabledState));
      }
      await page(() => {
        const sex = document.getElementById("lk-sex");
        sex.value = "";
        sex.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    return { ...linked, cascadeLinked: linkedState, cascadeTt05: tt05State, cascadeSexFilter: sexDisabledState };
  }
  return linked;
}

async function applyFilterSpec(filters, cutoffValue) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters) ||
      Object.values(filters).some((values) => !Array.isArray(values) || !values.length ||
        values.some((value) => typeof value !== "string"))) {
    throw new Error('--filters must be a JSON object such as {"route":["Đường máu"]}');
  }
  await click('#tabs [data-tab="dash"]');
  const applied = await bounded(page((filters, cutoff) => {
    const change = (input) => input.dispatchEvent(new Event("change", { bubbles: true }));
    if (cutoff) {
      const input = document.getElementById("cutoffInput");
      input.value = cutoff;
      if (!input.value) throw new Error("Expected --cutoff=YYYY-MM-DD");
      change(input);
    }
    const appliedBefore = JSON.stringify(window.HEADBridge.getFilterState());
    const panel = document.getElementById("advancedFilters");
    if (panel) panel.open = true;
    // Apply locality filters in cascade order.
    const keys = ["province", "region", "communeKey"];
    const order = [...keys.filter((key) => Object.hasOwn(filters, key)), ...Object.keys(filters).filter((key) => !keys.includes(key))];
    for (const key of order) {
      const host = document.getElementById("f_" + key);
      if (!host?.getClientRects().length) throw new Error("Filter unavailable: " + key);
      const wanted = new Set(filters[key]);
      const options = () => [...host.querySelectorAll('input[data-i]')];
      for (const input of options()) {
        input.checked = wanted.has(input.value);
      }
      const selected = options().filter((input) => input.checked).map((input) => input.value);
      if (selected.length !== wanted.size) {
        throw new Error("Unknown option for " + key + ": " + [...wanted].filter((value) => !selected.includes(value)).join(", "));
      }
      const all = host.querySelector("input[data-all]");
      all.checked = false;
      change(all);
      for (const value of selected) {
        const input = options().find((option) => option.value === value);
        input.checked = true;
        change(input);
      }
    }
    if (JSON.stringify(window.HEADBridge.getFilterState()) !== appliedBefore) {
      throw new Error("Changing draft checkboxes changed HEADBridge before Apply");
    }
    document.getElementById("applyFilters").click();
    return {
      filters: window.HEADBridge?.getFilterState(),
      cutoff: document.getElementById("cutoffInput").value,
      advancedCount: document.getElementById("advancedFilterCount")?.textContent.trim(),
      chips: [...document.querySelectorAll("#fSummary .chip")].map((node) => node.textContent.trim()),
    };
  }, filters, cutoffValue), 15_000, "Apply filters");
  await delay(180);
  return applied;
}

async function applyFilters() {
  const filters = filterJson === undefined ? {} : JSON.parse(filterJson);
  return applyFilterSpec(filters, cutoff);
}

async function dragPeriodThumb(selector, target) {
  win.focus();
  const points = await page(async (selector, target) => {
    const input = document.querySelector(selector);
    input.scrollIntoView({ block: "center" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = input.getBoundingClientRect();
    // The visible track spans the centers of the thumb at min and max.
    const track = input.parentElement.querySelector(".track").getBoundingClientRect();
    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step);
    if (!track.width || min >= max || target < min || target > max || !Number.isInteger((target - min) / step)) {
      throw new Error("Invalid drag target for " + selector + ": " + target);
    }
    const x = (value) => track.left + track.width * (value - min) / (max - min);
    const x1 = x(Number(input.value));
    const y = box.top + box.height / 2;
    if (document.elementFromPoint(x1, y) !== input) {
      throw new Error("Drag start does not hit " + selector);
    }
    return { x1, x2: x(target), y };
  }, selector, target);
  const zoom = win.webContents.getZoomFactor();
  const send = (type, x, options = {}) => win.webContents.sendInputEvent({
    type, x: Math.round(x * zoom), y: Math.round(points.y * zoom), ...options,
  });
  const pressed = { modifiers: ["leftbuttondown"] };
  send("mouseMove", points.x1);
  await delay(20);
  send("mouseDown", points.x1, { button: "left", clickCount: 1 });
  await delay(20);
  for (let step = 1; step <= 8; step++) {
    send("mouseMove", points.x1 + (points.x2 - points.x1) * step / 8, pressed);
    await delay(15);
  }
  send("mouseUp", points.x2, { button: "left", clickCount: 1 });
  await delay(30);
  const value = await page(async (selector) => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return Number(document.querySelector(selector).value);
  }, selector);
  assert.equal(value, target, "Real mouse drag " + selector);
}

async function checkPeriodControls() {
  await click('#tabs [data-tab="dash"]');
  await page(() => {
    window.__e2eFilterEvents = 0;
    document.addEventListener("head:filters-applied", () => window.__e2eFilterEvents++);
  });
  const read = () => page(() => {
    const doc = (id) => document.getElementById(id);
    const chart = (id) => {
      const { labels, datasets } = window.Chart.getChart(doc(id)).data;
      return { labels, series: datasets.slice(0, 2).map(({ data }) => data) };
    };
    return {
      period: window.HEADBridge.getFilterState().period,
      trend: chart("trend"), monthly: chart("monthlyPeriod"),
      current: ["total", "alive", "dead"].map((id) => doc(id).textContent),
      reportCutoff: window.HEADBridge.getReportCutoffDate(),
      cutoffText: doc("alive").parentElement.querySelector("[data-life-date]").textContent,
      cases: Number(doc("newInPeriod").textContent.replace(/[^0-9]/g, "")),
      pending: !doc("filterPending").hidden, enabled: !doc("applyFilters").disabled,
      events: window.__e2eFilterEvents,
    };
  });
  const before = await read();
  const { yearFrom, yearTo, monthTo } = before.period;
  assert.ok(yearFrom < yearTo, "The period E2E needs a multi-year fixture");
  await dragPeriodThumb("#yearRange .ra", yearFrom + 1);
  await dragPeriodThumb("#monthRange .ra", 2);
  const pending = await read();
  assert.deepEqual(pending, { ...before, pending: true, enabled: true });
  assert.match(await page(() => document.querySelector("#monthRange .val.a").textContent), /Tháng 2/);
  await click("#applyFilters");
  const after = await read();
  assert.deepEqual(after.period, { ...before.period, yearFrom: yearFrom + 1, monthFrom: 2 });
  assert.notDeepEqual(after.trend, before.trend);
  assert.notDeepEqual(after.monthly, before.monthly);
  assert.deepEqual(after.current, before.current);
  assert.equal(after.pending, false);
  assert.equal(after.events, 1);
  const expected = await page(({ yearFrom, yearTo, monthFrom, monthTo }) => {
    const rows = window.HEADBridge.filterHivRecords();
    const cutoff = window.HEADBridge.getCutoffDate();
    const dateKey = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((part) => String(part).padStart(2, "0")).join("-");
    const months = monthFrom <= monthTo ? Array.from({ length: monthTo - monthFrom + 1 }, (_, i) => monthFrom + i)
      : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1];
    const labels = Array.from({ length: yearTo - yearFrom + 1 }, (_, i) => String(yearFrom + i));
    const count = (key, matches) => rows.filter((row) => row[key] && dateKey(row[key]) <= cutoff &&
       (key !== "deathDate" || row.dxDate && row.deathDate >= row.dxDate && !row.deathDateInvalid) && matches(row[key])).length;
    return {
      trend: { labels, series: ["dxDate", "deathDate"].map((key) => labels.map((year) =>
        count(key, (date) => String(date.getFullYear()) === year && months.includes(date.getMonth() + 1) &&
          (date.getMonth() + 1 < Number(cutoff.slice(5, 7)) ||
             date.getMonth() + 1 === Number(cutoff.slice(5, 7)) && date.getDate() <= Number(cutoff.slice(8)))))) },
      monthly: { labels: months.map((month) => "Tháng " + month), series: ["dxDate", "deathDate"].map((key) =>
        months.map((month) => count(key, (date) => date.getFullYear() >= yearFrom && date.getFullYear() <= yearTo &&
          date.getMonth() + 1 === month))) },
    };
  }, after.period);
  assert.deepEqual(after.trend, expected.trend);
  assert.deepEqual(after.monthly, expected.monthly);
  assert.equal(after.cases, expected.monthly.series[0].reduce((sum, count) => sum + count, 0));
  await click('#tabs [data-tab="report"]');
  const annualRows = await page(() => [...document.querySelectorAll("#reportTables .reportCard:nth-of-type(2) tbody tr")]
    .map((row) => [...row.cells].slice(0, 3).map((cell) => cell.textContent)));
  assert.deepEqual(annualRows, expected.trend.labels.map((year, index) =>
    [year, ...expected.trend.series.map((data) => data[index].toLocaleString("vi-VN"))]));
  await click('#tabs [data-tab="dash"]');
  await page(() => {
    const select = document.getElementById("yearComparison");
    select.value = "full";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector("#monthRange .ra").focus();
  });
  assert.equal((await read()).period.comparison, "same");
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Enter" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
  await waitFor("Apply period via Enter", 5_000, async () => {
    const state = await read();
    return { ready: state.period.comparison === "full" && state.events === 2, state };
  });
  await click("#reset");
  assert.deepEqual(await read(), { ...before, events: 3 });
  await dragPeriodThumb("#yearRange .rb", yearTo - 1);
  const draft = await read();
  assert.equal(draft.reportCutoff, before.reportCutoff);
  await click("#applyFilters");
  const historical = await read();
  assert.ok(historical.reportCutoff < before.reportCutoff, "Applied last year changes the report cutoff");
  assert.notDeepEqual(historical.current, before.current);
  assert.equal(historical.cutoffText, "Tính tại " + historical.reportCutoff.split("-").reverse().join("/"));
  const expectedHistorical = await page((cutoff) => {
    const date = new Date(cutoff + "T00:00:00");
    const rows = window.HEADBridge.filterHivRecords().filter(row => row.dxDate && row.dxDate <= date);
    let alive = 0, dead = 0, unknown = 0;
    for (const row of rows) {
      if (row.deathDateInvalid || row.deathDate && row.deathDate < row.dxDate ||
          !row.deathDate && /^(tử vong|đã tử vong|đã chết|dead)$/i.test(row.status.trim())) unknown++;
      else if (row.deathDate && row.deathDate <= date) dead++;
      else alive++;
    }
    return { current: [rows.length, alive, dead].map(count => count.toLocaleString("vi-VN")), unknown };
  }, historical.reportCutoff);
  assert.deepEqual(historical.current, expectedHistorical.current);
  if (expectedHistorical.unknown) {
    assert.match(await page(() => document.getElementById("lifeKpiNote").textContent), /tử vong không rõ ngày/);
  }
  await click("#reset");
  assert.deepEqual(await read(), { ...before, events: 5 });
  return { before, after, historical, monthTo };
}

async function readSnapshotPayload() {
  await click('#tabs [data-tab="dash"]');
  const kpis = await bounded(page(() => {
    const values = {};
    for (const value of document.querySelectorAll("#view-dash .kpi .kv, #view-dash .metric .mv, #view-dash .metric input")) {
      const card = value.closest(".kpi, .metric");
      values[value.id] = {
        label: card.querySelector(".k")?.textContent.trim(),
        text: value instanceof HTMLInputElement ? value.value : value.textContent.trim(),
        detail: card.querySelector(".ksub")?.textContent.trim(),
      };
    }
    values.dupAudit = { text: document.querySelector("#dupAudit")?.textContent.trim() };
    return values;
  }), 10_000, "Read KPIs");
  const missing = ["total", "alive", "dead", "duplicate"].filter((id) =>
    !/^\d+(?:[.,\s]\d+)*$/.test(kpis[id]?.text ?? ""));
  if (missing.length) throw new Error("Missing numeric KPI values: " + missing.join(", "));
  const charts = {};
  for (const key of ["dash", "quality"]) {
    await click('#tabs [data-tab="' + key + '"]');
    Object.assign(charts, await bounded(page((key) => {
      const view = document.getElementById("view-" + key);
      const points = {};
      for (const canvas of view.querySelectorAll("canvas[id]")) {
        const chart = window.Chart?.getChart(canvas);
        if (chart) points[canvas.id] = chart.data.datasets.map(({ data }) =>
          data.filter((value) => value != null).length);
      }
      const treemap = view.querySelector("#riskChart:not(canvas)");
      if (treemap) points[treemap.id] = [treemap.querySelectorAll(".tmBox").length];
      return points;
    }, key), 10_000, "Count points in " + key));
  }
  if (!charts.overviewChart) throw new Error("Missing overview chart dataset");

  await click('#tabs [data-tab="report"]');
  const reports = await bounded(page(() => Object.fromEntries(
    [...document.querySelectorAll("#reportTables .reportCard")].map((card) => {
      const title = card.querySelector("h3").textContent.trim();
      const id = title.match(/^\d+[a-z]?/i)?.[0];
      if (!id) throw new Error("Missing report number: " + title);
      return [id, {
        title,
        headers: [...card.querySelectorAll("thead th")].map((cell) => cell.textContent.trim()),
        rows: [...card.querySelectorAll("tbody tr")].filter((row) => !row.querySelector("td.note"))
          .map((row) => [...row.cells].map((cell) => cell.textContent.trim())),
      }];
    })
  )), 10_000, "Read report tables");
  if (!reports[1] || !reports[17]) throw new Error("Missing core report tables");
  return { variant, kpis, reports, charts };
}

async function runFilterBatch() {
  const spec = JSON.parse(fs.readFileSync(path.resolve(root, filterBatchPath), "utf8"));
  await click('#tabs [data-tab="dash"]');
  const defaultCutoff = await bounded(page(() => document.getElementById("cutoffInput")?.value || ""), 5_000, "Read cutoff");
  const filterMeta = await bounded(page(() => {
    const panel = document.getElementById("advancedFilters");
    if (panel) panel.open = true;
    const result = {};
    for (const host of document.querySelectorAll("#filterPanel [id^='f_']")) {
      const key = host.id.slice(2);
      const item = host.closest(".fItem");
      const search = host.querySelector(".msSearch");
      result[key] = {
        visible: Boolean(item && !item.hidden && host.getClientRects().length),
        hasSearch: Boolean(search && !search.hidden),
        options: [...host.querySelectorAll("input[data-i]")].map((input) => input.value),
      };
    }
    return {
      panelVisible: Boolean(panel && !panel.hidden),
      linkNote: document.getElementById("advancedLinkNote")?.textContent.trim() || "",
      filters: result,
    };
  }), 10_000, "Inspect filter metadata");
  const unfiltered = await readSnapshotPayload();
  const expandedCases = [...(spec.cases || [])];
  for (const key of spec.autoExpand || []) {
    const meta = filterMeta.filters[key];
    if (!meta?.visible) throw new Error("Auto-expand filter unavailable: " + key);
    for (const option of meta.options) {
      expandedCases.push({ id: key + "=" + option, filterKey: key, optionValue: option, filters: { [key]: [option] } });
    }
  }
  const cases = [];
  for (const item of expandedCases) {
    await click("#reset");
    if (defaultCutoff) {
      await bounded(page((value) => {
        const input = document.getElementById("cutoffInput");
        if (input && input.value !== value) {
          input.value = value;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }, defaultCutoff), 5_000, "Restore cutoff");
    }
    await delay(180);
    const applied = await applyFilterSpec(item.filters || {}, item.cutoff);
    const snapshot = await readSnapshotPayload();
    cases.push({
      id: item.id,
      filterKey: item.filterKey || null,
      optionValue: item.optionValue || null,
      filters: item.filters || {},
      cutoff: item.cutoff || null,
      advancedCount: applied.advancedCount,
      chips: applied.chips,
      snapshot,
    });
  }
  await click("#reset");
  await delay(180);
  const restored = await readSnapshotPayload();
  const payload = { variant, filterMeta, unfiltered, cases, restored };
  fs.mkdirSync(path.dirname(batchOutPath), { recursive: true });
  fs.writeFileSync(batchOutPath, JSON.stringify(payload, null, 2) + "\n");
  return { count: cases.length, output: batchOutPath };
}

async function analyze() {
  const deadline = Date.now() + 120_000;
  if (keepSecondary) {
    await bounded(page(() => { window.__HEAD_KEEP_SECONDARY__ = true; }), 5_000, "Enable hidden --keep-secondary flag");
  }
  await click("#analyze");
  return waitFor("KPI Lũy tích", Math.max(1, deadline - Date.now()), () => page(() => {
    const total = document.querySelector("#total")?.textContent.trim() ?? "";
    const status = document.querySelector("#status");
    const busy = document.querySelector("#analyze")?.disabled;
    const success = status?.querySelector(".good")?.textContent.includes("Phân tích xong");
    return {
      ready: !busy && Boolean(success) && /^\d+(?:[.,\s]\d+)*$/.test(total),
      total, appStatus: status?.textContent.trim(), busy,
      error: !busy && !success ? status?.querySelector(".bad")?.textContent.trim() : undefined,
    };
  }));
}

async function collectKpis() {
  const snapshot = await readSnapshotPayload();
  result.kpis = snapshot.kpis;
  fs.writeFileSync(snapshotFile, JSON.stringify(snapshot, null, 2) + "\n");
  return {
    count: Object.keys(snapshot.kpis).length,
    reportTables: Object.keys(snapshot.reports).length,
    charts: Object.keys(snapshot.charts).length,
    snapshot: snapshotFile,
  };
}

async function capture(filename, { scrollSelector = null } = {}) {
  try {
    // An occluded window may stop producing animation frames.
    await Promise.race([
      page((sel) => {
        if (sel) {
          const el = document.querySelector(sel);
          if (el) el.scrollIntoView({ block: "start" });
        } else {
          window.scrollTo(0, 0);
        }
        return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }, scrollSelector),
      delay(300),
    ]);
    const image = await bounded(win.webContents.capturePage(), 8_000, "Capture " + filename);
    if (image.isEmpty()) throw new Error("Capture returned an empty image");
    const png = image.toPNG();
    fs.writeFileSync(path.join(output, filename), png);
    return { filename, bytes: png.length, ...image.getSize() };
  } catch (error) {
    log("capture-warning", { filename, message: error.message });
    console.warn("[e2e] WARN " + filename + " - " + error.message);
  }
}

async function testTab(tab, index) {
  await click('#tabs [data-tab="' + tab.key + '"]');
  const state = { key: tab.key, label: tab.label };
  result.tabs.push(state);
  try {
    Object.assign(state, await waitFor(tab.label, 12_000, () => page(({ key, content, map, mapStatus }) => {
      const button = document.querySelector('#tabs [data-tab="' + key + '"]');
      const view = document.getElementById("view-" + key);
      const active = button?.classList.contains("active") && view?.classList.contains("on");
      const contentReady = !content || Boolean(document.getElementById(content)?.childElementCount);
      const status = mapStatus ? document.getElementById(mapStatus)?.textContent.trim() : null;
      const paths = map ? (document.getElementById(map)?.querySelectorAll("path.mapUnit[d]").length ?? 0) : 0;
      return {
        ready: Boolean(active && contentReady && (!map || (!status?.startsWith("Đang dựng") && (paths || status)))),
        active, contentReady, mapPresent: Boolean(paths), mapPaths: paths, mapStatus: status,
      };
    }, tab)));
  } finally {
    state.screenshot = await capture("tab-" + (index + 1) + ".png");
  }
  state.charts = await bounded(page((key) => {
    const view = document.getElementById("view-" + key);
    const hasPixels = (canvas) => {
      if (!canvas.width || !canvas.height || !canvas.getClientRects().length) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      // A default-sized canvas is still blank until at least one pixel is painted.
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true;
      return false;
    };
    const canvases = [...view.querySelectorAll("canvas")].filter(hasPixels);
    const svgs = [...view.querySelectorAll("svg")].filter((svg) =>
      !svg.closest(".mapCard") && svg.getClientRects().length &&
      [...svg.querySelectorAll("path[d], rect, circle, polygon, polyline, line, text")].some((part) => !part.closest("defs")));
    const cards = new Set([...canvases, ...svgs].map((node) => node.closest(".card") || node));
    return { cards: cards.size, canvases: canvases.length, svgs: svgs.length,
      canvasIds: canvases.map((node) => node.id), svgIds: svgs.map((node) => node.id) };
  }, tab.key), 10_000, "Read charts for " + tab.label);
  if (tab.key === "dash" && !state.charts.cards) throw new Error("No painted chart in " + tab.label);
  return { screenshot: state.screenshot?.filename, chartCards: state.charts.cards, mapPresent: state.mapPresent };
}

function exportStatus(selector) {
  return page((selector) => {
    const element = document.querySelector(selector);
    return {
      text: element?.textContent.trim(),
      error: element?.querySelector(".bad")?.textContent.trim(),
      nativeSaved: Boolean(
        element?.querySelector(".good")?.textContent.trim().startsWith("Đã lưu:") ||
        element?.textContent.includes("Đã lưu:"),
      ),
    };
  }, selector);
}

function findChartsExcelButton(selector) {
  return bounded(page((selector) => {
    const normalize = (text) => text.toLowerCase().normalize("NFD").replace(/đ/g, "d").replace(/[^a-z]/g, "");
    const buttons = [...document.querySelectorAll(selector)];
    const index = buttons.findIndex((element) => {
      const label = normalize([element.id, element.getAttribute("aria-label"), element.textContent, element.value].join(" "));
      return label.includes("excel") && /bieudo|charts?/.test(label);
    });
    if (index === -1) return null;
    const view = buttons[index].closest(".view[id^='view-']");
    const tab = view?.id.slice("view-".length);
    const activeTab = document.querySelector("#tabs [data-tab].active")?.dataset.tab;
    return { index, tab, activeTab };
  }, selector), 5_000, "Find the chart Excel export button");
}

async function testChartsExcel(test) {
  const button = await findChartsExcelButton(test.selector);
  if (!button) return SKIP;
  if (!button.tab || button.tab === button.activeTab) return testExport(test, button.index);

  await click('#tabs [data-tab="' + button.tab + '"]');
  try {
    const activeButton = await findChartsExcelButton(test.selector);
    if (!activeButton) throw new Error("Chart Excel export button disappeared after switching tabs");
    return await testExport(test, activeButton.index);
  } finally {
    if (button.activeTab) await click('#tabs [data-tab="' + button.activeTab + '"]');
  }
}

async function testExport(test, index = 0) {
  if (test.xaOnly && tier !== "XA") {
    const hiddenCheck = await bounded(
      page((sel) => {
        const el = document.querySelector(sel);
        return { hidden: !el || el.hidden || !el.getClientRects().length, disabled: Boolean(el?.disabled) };
      }, test.selector),
      5_000,
      "Verify XA-only export hidden for " + tier,
    );
    if (!hiddenCheck.hidden || !hiddenCheck.disabled) {
      throw new Error("XA-only export button must be hidden/disabled for " + tier + ": " + test.selector);
    }
    return SKIP;
  }
  if (test.requiresIdentified && (tier === "VIEN" || tier === "TW")) {
    const hiddenCheck = await bounded(
      page((sel) => {
        const el = document.querySelector(sel);
        return { hidden: !el || el.hidden || !el.getClientRects().length, disabled: Boolean(el?.disabled) };
      }, test.selector),
      5_000,
      "Verify identified export hidden for " + tier,
    );
    if (!hiddenCheck.hidden || !hiddenCheck.disabled) {
      throw new Error("Identified export button must be hidden/disabled for " + tier + ": " + test.selector);
    }
    return SKIP;
  }
  const html = test.name === "exportHtml";
  const statusSelector = html ? "#embedInfo" : "#status";
  if (html) await click("#embedBtn");
  try {
    const from = result.downloads.length;
    const previous = await bounded(exportStatus(statusSelector), 5_000, "Read export status");
    await click(test.selector, index);
    const saved = await waitFor(test.name, test.seconds * 1000, async () => {
      const record = result.downloads.slice(from).find((item) => test.filename.test(item.suggestedFilename));
      const status = await exportStatus(statusSelector);
      if (record && (record.method === "showSaveDialog" || record.method === "ipc-save") && record.state === "pending") {
        const size = fs.statSync(record.path, { throwIfNoEntry: false })?.size ?? 0;
        if (size > 0 && (status.nativeSaved || (status.text && status.text !== previous.text && !status.error))) {
          completeDownload(record, "completed");
        }
      }
      const ready = record?.state === "completed" && record.bytes > 0;
      let error = status.error && status.text !== previous.text ? status.error : undefined;
      if (record && record.state !== "pending" && !ready) {
        error = record.filename + " ended as " + record.state + " (" + record.bytes + " bytes)";
      }
      return { ready, error, appStatus: status.text, record, observed: result.downloads.slice(from).map((d) => d.filename) };
    });
    return { filename: saved.record.filename, bytes: saved.record.bytes, method: saved.record.method };
  } finally {
    if (html) {
      try {
        await click("#embedClose");
      } catch (error) {
        log("embed-close-error", { stack: error.stack });
      }
    }
  }
}

async function testTt05Tab() {
  if (tier === "XA") return SKIP;
  const hasTab = await bounded(
    page(() => {
      const btn = document.getElementById("tabTt05");
      return Boolean(btn && !btn.hidden && !btn.classList.contains("tier-hidden"));
    }),
    5_000,
    "Check TT05 tab visibility",
  );
  if (!hasTab) return SKIP;

  await click('#tabs [data-tab="tt05"]');
  await waitFor("TT05 pane visible", 15_000, () =>
    page(() => ({ ready: document.getElementById("tt05Root")?.hidden === false })),
  );

  const initialEmpty = await bounded(
    page(() => ({
      periods: window.HEADTT05?.getAvailablePeriods?.()?.length || 0,
      emptyVisible: document.getElementById("tt05_emptyState")?.hidden === false,
      emptyMsg: document.getElementById("tt05_emptyMsg")?.textContent.trim() || "",
      dashHidden: document.getElementById("tt05_paneDash")?.hidden === true,
    })),
    5_000,
    "Check TT05 empty state",
  );

  const { files: synthFiles } = ensureSynthTt05();
  if (initialEmpty.periods === 0) {
    if (!initialEmpty.emptyVisible || !initialEmpty.dashHidden || !initialEmpty.emptyMsg.includes("Chưa có số liệu TT05")) {
      throw new Error("Expected TT05 empty state before upload, got: " + JSON.stringify(initialEmpty));
    }
    await uploadSynthTt05Files(synthFiles);
  }

  const loadedInfo = await waitFor("TT05 charts and pl_geo map rendered", 25_000, () =>
    page(() => {
      const kpis = document.querySelectorAll("#tt05_kpis .tt05-kpi").length;
      const geoPaths = document.querySelectorAll("#tt05_geoSvg .prov path[d]").length;
      const emptyHidden = document.getElementById("tt05_emptyState")?.hidden === true;
      const fNewOpts = [...(document.getElementById("tt05_fNew")?.options || [])].map((o) => ({
        value: o.value,
        text: o.textContent.trim(),
      }));
      const optgroups = [...document.querySelectorAll("#tt05_fNew optgroup")].map((g) => g.label);
      const cmpVisible = document.getElementById("tt05_secCmp")?.hidden === false;
      const cmpTitle = document.getElementById("tt05_cmpTitle")?.textContent.trim() || "";
      const cmpRows = [...document.querySelectorAll("#tt05_tCmp tbody tr")].map(
        (tr) => tr.cells[0]?.textContent.trim() || "",
      );
      const scopeLabel = document.getElementById("tt05_scopeLabel")?.textContent.trim() || "";
      const visibleText = document.getElementById("tt05Root")?.innerText || "";
      return {
        ready: Boolean(emptyHidden && kpis >= 6 && geoPaths > 0),
        kpis,
        geoPaths,
        ctxPaths: document.querySelectorAll("#tt05_geoSvg path.prov-ctx[d]").length,
        fNewOpts,
        optgroups,
        cmpVisible,
        cmpTitle,
        cmpRows,
        scopeLabel,
        hasForbidden8Tinh: /(?:Tổng\s+8\s*tỉnh|8\s*tỉnh\s+hiện\s+tại|không\s+thuộc\s+8\s*tỉnh|Xem\s+lại\s+8\s*tỉnh)/i.test(visibleText),
        hasForbiddenKvpn: /\bKVPN\b/i.test(visibleText),
      };
    }),
  );

  if (loadedInfo.hasForbidden8Tinh || loadedInfo.hasForbiddenKvpn) {
    throw new Error("TT05 tab contains forbidden KVPN/8 tỉnh text");
  }
  if (tier === "TINH") {
    if (loadedInfo.fNewOpts.length !== 1) {
      throw new Error("TINH TT05 must show exactly 1 primary province, got: " + JSON.stringify(loadedInfo.fNewOpts));
    }
    if (!loadedInfo.cmpVisible || !loadedInfo.cmpRows.some((r) => r.includes("Vùng ")) || !loadedInfo.cmpRows.includes("Cả nước")) {
      throw new Error("TINH TT05 missing region/national comparison rows: " + JSON.stringify(loadedInfo.cmpRows));
    }
  } else if (tier === "TW") {
    if (loadedInfo.optgroups.length !== 4) {
      throw new Error("TW TT05 must show 4 institute optgroups, got: " + JSON.stringify(loadedInfo.optgroups));
    }
    if (loadedInfo.geoPaths < 34) {
      throw new Error("TW TT05 map must render 34 provinces, got: " + loadedInfo.geoPaths);
    }
  }

  const areaSlug = (areaArg || "").replace(/[^a-zA-Z0-9]+/g, "_");
  const shotPrefix = areaSlug ? `tt05-${tier.toLowerCase()}-${areaSlug}` : `tt05-${tier.toLowerCase()}`;
  const topShot = await capture(shotPrefix + ".png");
  const mapShot = await capture(shotPrefix + "-map.png", { scrollSelector: "#tt05_secGeo" });

  await click('#tabs [data-tab="dash"]');
  await delay(150);
  return {
    initialEmpty: initialEmpty.emptyVisible,
    kpis: loadedInfo.kpis,
    geoPaths: loadedInfo.geoPaths,
    ctxPaths: loadedInfo.ctxPaths,
    scopeLabel: loadedInfo.scopeLabel,
    cmpRows: loadedInfo.cmpRows,
    screenshots: [topShot?.filename, mapShot?.filename].filter(Boolean),
  };
}

async function testTierChecks() {
  const hasTier = await bounded(page(() => Boolean(window.HEADTier)), 5_000, "Check HEADTier");
  if (!hasTier) return SKIP;

  await click('#tabs [data-tab="problem"]');
  await delay(200);
  const problemInfo = await bounded(
    page(() => {
      const phcrRes = window.HEADBridge?.getLastPhcrResult?.() || null;
      return {
        proposalBadge: Boolean(document.getElementById("tierThresholdProposalBadge")),
        proposalText: document.getElementById("tierThresholdProposalBadge")?.textContent.trim() || null,
        hasPhcrPanelProblem: Boolean(document.querySelector("#phcrParamsProblem details.phcrBox")),
        hasProvSummaryTable: Boolean(document.querySelector("#problemContent .phcrSummaryCard table")),
        phcrEvalMonth: phcrRes?.evalMonth || null,
        phcrSdMode: phcrRes?.sdMode || null,
        phcrHasBaseline: phcrRes?.hasSufficientBaseline ?? null,
        phcrRedCount: phcrRes?.redCount ?? 0,
        phcrYellowCount: phcrRes?.yellowCount ?? 0,
        phcrTotalCommunes: phcrRes?.communes?.length ?? 0,
        phcrAlertedCommunes: (phcrRes?.alerted || []).map((c) => ({
          province: c.province,
          commune: c.commune,
          level: c.level,
          A: c.A,
          B: c.B,
          C: c.C,
          X: c.X,
          monthT: c.monthT,
          criteriaStatus: c.criteriaStatus,
        })),
        phcrProvinceSummary: phcrRes?.provinceSummary || [],
      };
    }),
    5_000,
    "Check Problem tab tier thresholds and PHCR",
  );

  await click('#tabs [data-tab="quality"]');
  await delay(200);
  const qualityInfo = await bounded(
    page(() => ({
      drilldownButtons: document.querySelectorAll("#qualityContent .qListBtn").length,
    })),
    5_000,
    "Check Quality drilldown buttons",
  );

  await click('#tabs [data-tab="dash"]');
  await delay(200);
  const info = await bounded(
    page(() => {
      const visibleTabs = [...document.querySelectorAll("#tabs [data-tab]")]
        .filter((b) => !b.hidden && !b.classList.contains("tier-hidden"))
        .map((b) => b.dataset.tab);
      const qExport = document.getElementById("qListExportBtn");
      const minBtn = document.getElementById("minutesBtn");
      const instCard = document.getElementById("instituteCompareCard");
      const instRows = document.querySelectorAll("#instituteCompareTable tbody tr").length;
      const cascadeSec = document.getElementById("lk-cascade-section");
      const kvpnTitle = document.getElementById("kvpnTitle")?.textContent.trim() || "";
      const kvpnLevelLabel = document.getElementById("kvpnLevelLabel")?.textContent.trim() || "";
      const natAliveVal = document.getElementById("natAlive")?.value ?? "";
      const natDeadVal = document.getElementById("natDead")?.value ?? "";
      const kvpnAliveVal = document.getElementById("kvpnAlive")?.value ?? "";
      const kvpnDeadVal = document.getElementById("kvpnDead")?.value ?? "";
      const kvpnNote = document.querySelector("#kvpnChart")?.parentElement?.querySelector(".cnote")?.textContent.trim() || "";
      return {
        tierId: window.HEADTier?.id,
        area: window.HEADTier?.area,
        badge: document.getElementById("headTierLabel")?.textContent.trim() || null,
        scopeBar: document.getElementById("tierScopeBar")?.textContent.trim() || null,
        scopeNotice: document.getElementById("tierScopeNotice")?.hidden
          ? null
          : document.getElementById("tierScopeNotice")?.textContent.trim() || null,
        provinceLocked: Boolean(document.getElementById("f_province")?.classList.contains("ms-locked")),
        communeLocked: Boolean(document.getElementById("f_communeKey")?.classList.contains("ms-locked")),
        visibleTabs,
        qListExportHidden: Boolean(!qExport || qExport.hidden || qExport.disabled),
        minutesBtnHidden: Boolean(!minBtn || minBtn.hidden || minBtn.disabled),
        cascadeHidden: Boolean(cascadeSec?.hidden),
        instituteCardVisible: Boolean(instCard && !instCard.hidden),
        instituteTableRows: instRows,
        kvpnTitle,
        kvpnLevelLabel,
        natAliveVal,
        natDeadVal,
        kvpnAliveVal,
        kvpnDeadVal,
        kvpnNote,
        total: document.getElementById("total")?.textContent.trim() || null,
      };
    }),
    10_000,
    "Inspect tier invariants",
  );

  if (info.tierId !== tier) throw new Error("Tier mismatch: " + info.tierId + " !== " + tier);
  if (problemInfo.proposalBadge) {
    throw new Error(tier + " must NOT show 'Ngưỡng đề xuất – chờ duyệt' badge after thresholds adopted");
  }
  if (!problemInfo.hasPhcrPanelProblem) {
    throw new Error(tier + " missing PHCR parameter panel in Problem tab");
  }
  if (tier === "XA") {
    if (!info.provinceLocked || !info.communeLocked) throw new Error("XA must lock province and commune filters");
    if (!info.scopeBar?.includes("Phạm vi tuyến xã")) throw new Error("XA missing 'Phạm vi tuyến xã' indicator");
    if (info.visibleTabs.includes("tt05")) throw new Error("XA must hide tt05 tab");
    if (!info.visibleTabs.includes("a6")) throw new Error("XA must show a6 tab");
    if (!info.cascadeHidden) throw new Error("XA must hide 95-95-95 cascade section");
  } else if (tier === "TINH") {
    if (!info.provinceLocked) throw new Error("TINH must lock province filter");
    if (info.visibleTabs.includes("a6")) throw new Error("TINH must hide a6 tab");
    if (info.qListExportHidden || info.minutesBtnHidden) throw new Error("TINH must allow identified exports & minutes");
    if (info.kvpnTitle !== "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước") {
      throw new Error("TINH comparison title mismatch: " + info.kvpnTitle);
    }
    if (info.natAliveVal !== "" || info.natDeadVal !== "") {
      throw new Error("TINH national inputs must default to empty, got: " + JSON.stringify({ natAliveVal: info.natAliveVal, natDeadVal: info.natDeadVal }));
    }
    const iphcmCodes = new Set(["75", "79", "80", "82", "86", "91", "92", "96"]);
    const provCode = String(info.area?.provinceCode || "").padStart(2, "0");
    if (iphcmCodes.has(provCode)) {
      if (!info.kvpnLevelLabel.includes("KVPN (Pasteur TP.HCM") || info.kvpnAliveVal !== "151394" || info.kvpnDeadVal !== "47977") {
        throw new Error("IPHCM province must keep KVPN label & defaults (151394/47977), got: " + JSON.stringify({ kvpnLevelLabel: info.kvpnLevelLabel, kvpnAliveVal: info.kvpnAliveVal, kvpnDeadVal: info.kvpnDeadVal }));
      }
    } else if (provCode) {
      if (info.kvpnLevelLabel.includes("KVPN") || !info.kvpnLevelLabel.includes("Khu vực ") || info.kvpnAliveVal !== "" || info.kvpnDeadVal !== "") {
        throw new Error("Non-IPHCM province must show Khu vực <Viện> label with blank inputs, got: " + JSON.stringify({ kvpnLevelLabel: info.kvpnLevelLabel, kvpnAliveVal: info.kvpnAliveVal, kvpnDeadVal: info.kvpnDeadVal }));
      }
      if (!info.kvpnNote.includes("Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh")) {
        throw new Error("Non-IPHCM province with blank inputs must show comparison note, got: " + info.kvpnNote);
      }
    }
  } else if (tier === "VIEN" || tier === "TW") {
    if (info.visibleTabs.includes("linkage") || info.visibleTabs.includes("a6")) {
      throw new Error(tier + " must hide linkage and a6 tabs");
    }
    if (!info.qListExportHidden || !info.minutesBtnHidden) {
      throw new Error(tier + " must hide identified export buttons");
    }
    if (qualityInfo.drilldownButtons > 0) {
      throw new Error(tier + " must not show patient drilldown buttons in Quality tab");
    }
    if (!problemInfo.hasProvSummaryTable) {
      throw new Error(tier + " must render PHCR province summary table in Problem tab");
    }
    if (tier === "TW" && (!info.instituteCardVisible || info.instituteTableRows < 4)) {
      throw new Error("TW must show 4-institute comparison chart & table");
    }
  }

  // Test PHCR outbreak map mode and capture out/e2e-tiers/phcr-<tier>.png (skip if 0 HIV INFO records in scope)
  let phcrMapInfo = { skipped: true, reason: "0 HIV INFO records in tier scope" };
  let phcrPngName = "phcr-" + tier.toLowerCase() + ".png";
  if (info.total !== "0") {
    await click("#outbreakBtn");
    phcrMapInfo = await waitFor("PHCR outbreak map", 15_000, () =>
      page(() => {
        const status = document.getElementById("mapStatus")?.textContent.trim() || "";
        const active = document.getElementById("outbreakBtn")?.classList.contains("active");
        const panelOpen = Boolean(document.querySelector("#phcrParamsMap details.phcrBox")?.open);
        const redPaths = [...document.querySelectorAll("#mapSvg path.mapUnit")].filter(
          (p) => p.getAttribute("fill") === "#c62828",
        ).length;
        const yellowPaths = [...document.querySelectorAll("#mapSvg path.mapUnit")].filter(
          (p) => p.getAttribute("fill") === "#e6a100",
        ).length;
        return {
          ready: Boolean(active && status.includes("Cảnh báo PHCR")),
          active,
          panelOpen,
          status,
          redPaths,
          yellowPaths,
          mapSummaryVisible: Boolean(
            document.getElementById("phcrMapSummary") && !document.getElementById("phcrMapSummary").hidden,
          ),
        };
      }),
    );
    fs.mkdirSync(phcrOutDir, { recursive: true });
    const phcrShot = await capture(phcrPngName, { scrollSelector: "#view-dash .mapCard" });
    if (phcrShot?.filename) {
      fs.copyFileSync(path.join(output, phcrPngName), path.join(phcrOutDir, phcrPngName));
    }
    // Test live PHCR parameter update + IPC preference persistence, then restore default (k = 2)
    await bounded(
      page(() => {
        const inp = document.getElementById("phcrExcess_map");
        if (!inp) throw new Error("Missing #phcrExcess_map");
        inp.value = "3";
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      }),
      5_000,
      "Update PHCR minExcess to 3",
    );
    await delay(250);
    await bounded(
      page(() => {
        const inp = document.getElementById("phcrExcess_map");
        if (inp) {
          inp.value = "2";
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }),
      5_000,
      "Restore PHCR minExcess to 2",
    );
    await delay(250);
    // Toggle outbreak mode back off so downstream chart-excel checks run on default metric if needed
    await click("#outbreakBtn");
    await delay(150);
  }

  // Verify preferences.json in userData stores ONLY tierSelection and/or phcrParams (no patient data)
  const prefFile = path.join(profile, "preferences.json");
  let prefOk = false;
  if (fs.existsSync(prefFile)) {
    const pref = JSON.parse(fs.readFileSync(prefFile, "utf8"));
    const allowedKeys = new Set(["tierSelection", "phcrParams"]);
    const keys = Object.keys(pref);
    if (!keys.length || keys.some((k) => !allowedKeys.has(k)) || pref.tierSelection?.id !== tier) {
      throw new Error("Unexpected preferences.json contents: " + JSON.stringify(pref));
    }
    if (pref.phcrParams) {
      const phcrAllowed = new Set(["minExcess", "sdMode", "evalMonth", "minMonthlyByProvince"]);
      if (Object.keys(pref.phcrParams).some((k) => !phcrAllowed.has(k))) {
        throw new Error("Unexpected phcrParams keys in preferences.json: " + JSON.stringify(pref.phcrParams));
      }
    }
    prefOk = true;
  }

  // Switch back to report tab so export buttons (#excelBtn, #pptBtn, #qListExportBtn, #minutesBtn) are visible.
  await click('#tabs [data-tab="report"]');
  await delay(150);

  return {
    ...info,
    ...problemInfo,
    ...qualityInfo,
    phcrMap: { ...phcrMapInfo, screenshot: path.join(phcrOutDir, phcrPngName) },
    prefOk,
  };
}

function unzipEntries(buf) {
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("Invalid ZIP archive (missing EOCD)");
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let offset = buf.readUInt32LE(eocdOffset + 16);
  const files = {};
  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid ZIP central directory header");
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    files[name] = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : raw;
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractDocxTables(docXml) {
  const tables = [];
  for (const tMatch of docXml.matchAll(/<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/g)) {
    const rows = [];
    for (const rMatch of tMatch[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)) {
      const cells = [];
      for (const cMatch of rMatch[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)) {
        const texts = [...cMatch[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => decodeXmlEntities(m[1]));
        cells.push(texts.join("").replace(/\s+/g, " ").trim());
      }
      rows.push(cells);
    }
    tables.push(rows);
  }
  return tables;
}

function extractDocxText(docXml) {
  return [...docXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => decodeXmlEntities(m[1]))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseViInt(val) {
  const cleaned = String(val ?? "").replace(/[.\s]/g, "").replace(/,/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

async function verifyXaReport() {
  if (tier !== "XA") return SKIP;
  const docxRec = result.downloads.find((d) => /^Bao_cao_HIV_tuyen_xa_\d{8}(?:-\d+)?\.docx$/i.test(d.filename) && d.state === "completed");
  const xlsxRec = result.downloads.find((d) => /^Bao_cao_HIV_tuyen_xa_\d{8}(?:-\d+)?\.xlsx$/i.test(d.filename) && d.state === "completed");
  if (!docxRec) throw new Error("Missing exported XA Word (.docx) file");
  if (!xlsxRec) throw new Error("Missing exported XA Excel (.xlsx) file");
  if (docxRec.method !== "ipc-save" || xlsxRec.method !== "ipc-save") {
    throw new Error("XA reports must be saved via IPC HEADBridge.saveFile");
  }

  // Pull on-screen KPIs, expected 12-month count, and real PII tokens from loaded commune records
  const pageData = await bounded(
    page(() => {
      const recs = window.HEADBridge?.filterHivRecords?.() || [];
      const cutoffStr = window.HEADBridge?.getReportCutoffDate?.() || "";
      const cutoff = cutoffStr ? new Date(cutoffStr + "T00:00:00") : null;
      let maxDx = null;
      for (const r of recs) {
        if (r.dxDate && (!maxDx || r.dxDate > maxDx)) maxDx = r.dxDate;
      }
      const end12 = cutoff || maxDx || new Date();
      const start12 = new Date(end12.getFullYear() - 1, end12.getMonth(), end12.getDate() + 1);
      const end12End = new Date(end12.getFullYear(), end12.getMonth(), end12.getDate(), 23, 59, 59, 999);
      const new12 = recs.filter((r) => r.dxDate instanceof Date && !isNaN(r.dxDate) && r.dxDate >= start12 && r.dxDate <= end12End).length;

      const cols = window.HEADBridge?.getColumns?.() || {};
      const names = new Set();
      const ids = new Set();
      const phones = new Set();
      for (const r of recs) {
        const raw = r._raw || {};
        for (const [k, v] of Object.entries(raw)) {
          const kl = k.toLowerCase();
          const sv = String(v ?? "").trim();
          if (!sv) continue;
          if (/họ\s*(và\s*)?tên|ho\s*ten/.test(kl) && sv.length >= 5) names.add(sv);
          if (/cccd|cmnd|căn cước|chứng minh|bhyt|mã bệnh nhân|mpi/.test(kl)) {
            const digits = sv.replace(/\D/g, "");
            if (digits.length >= 9) ids.add(digits);
          }
          if (/điện thoại|dien thoai|sđt|phone/.test(kl)) {
            const digits = sv.replace(/\D/g, "");
            if (digits.length >= 9) phones.add(digits);
          }
        }
        if (cols.cccd && raw[cols.cccd]) {
          const d = String(raw[cols.cccd]).replace(/\D/g, "");
          if (d.length >= 9) ids.add(d);
        }
        if (cols.cmnd && raw[cols.cmnd]) {
          const d = String(raw[cols.cmnd]).replace(/\D/g, "");
          if (d.length >= 9) ids.add(d);
        }
      }
      return {
        new12,
        artSub: document.getElementById("artSub")?.textContent.trim() || "",
        artPct: document.getElementById("artPct")?.textContent.trim() || "",
        total: document.getElementById("total")?.textContent.trim() || "",
        alive: document.getElementById("alive")?.textContent.trim() || "",
        dead: document.getElementById("dead")?.textContent.trim() || "",
        hmedLinked: Boolean(window.HEADData?.hmed && window.HEADData?.link && window.HEADData?.combined),
        piiSample: {
          names: [...names],
          ids: [...ids],
          phones: [...phones],
        },
      };
    }),
    10_000,
    "Collect KPI and PII audit reference from page",
  );

  const screenTotal = parseViInt(result.kpis.total?.text ?? pageData.total);
  const screenAlive = parseViInt(result.kpis.alive?.text ?? pageData.alive);
  const screenDead = parseViInt(result.kpis.dead?.text ?? pageData.dead);
  const screenArtPct = result.kpis.artPct?.text ?? pageData.artPct;
  const artSubMatch = String(result.kpis.artPct?.detail || pageData.artSub).match(/^([\d.\s]+)\s*\//);
  if (!artSubMatch) throw new Error("Cannot parse ARV count from screen detail: " + pageData.artSub);
  const screenArtN = parseViInt(artSubMatch[1]);
  const expectedArtDisplay = `${screenArtN.toLocaleString("vi-VN")} (${screenArtPct})`;

  // 1. Validate DOCX structure, NĐ30/2020 format, exclusions, and Section II KPI parity
  const docxEntries = unzipEntries(fs.readFileSync(docxRec.path));
  for (const part of [
    "[Content_Types].xml",
    "_rels/.rels",
    "word/_rels/document.xml.rels",
    "word/document.xml",
    "word/styles.xml",
    "word/header1.xml",
    "word/header2.xml",
  ]) {
    if (!docxEntries[part]) throw new Error("DOCX missing required OOXML part: " + part);
  }
  const docXml = docxEntries["word/document.xml"].toString("utf8");
  const stylesXml = docxEntries["word/styles.xml"].toString("utf8");
  const hdrDefaultXml = docxEntries["word/header1.xml"].toString("utf8");
  const hdrFirstXml = docxEntries["word/header2.xml"].toString("utf8");
  const docText = extractDocxText(docXml);
  const docTables = extractDocxTables(docXml);

  if (!docXml.includes('w:w="11906"') || !docXml.includes('w:h="16838"')) {
    throw new Error("DOCX missing A4 page size (11906 x 16838 dxa)");
  }
  if (!docXml.includes("Times New Roman") || !stylesXml.includes("Times New Roman")) {
    throw new Error("DOCX missing Times New Roman font");
  }
  const badFontSizes = [...docXml.matchAll(/w:sz w:val="(\d+)"/g)]
    .map((m) => Number(m[1]))
    .filter((sz) => sz < 22 || sz > 28);
  if (badFontSizes.length) {
    throw new Error("DOCX font sizes outside NĐ30 11–14pt (22–28 half-pt): " + [...new Set(badFontSizes)].join(", "));
  }
  // No paragraph spacing w:line < 240 anywhere in document/styles/headers
  for (const [partName, xml] of [
    ["word/document.xml", docXml],
    ["word/styles.xml", stylesXml],
    ["word/header1.xml", hdrDefaultXml],
    ["word/header2.xml", hdrFirstXml],
  ]) {
    const tightLines = [...xml.matchAll(/w:line="(\d+)"/g)].map((m) => Number(m[1])).filter((v) => v < 240);
    if (tightLines.length) {
      throw new Error(`DOCX ${partName} contains w:line < 240: ${[...new Set(tightLines)].join(", ")}`);
    }
  }
  // Check runs: ỦY BAN NHÂN DÂN + tên xã/phường (not bold), TRẠM Y TẾ + tên xã/phường (bold), Quốc hiệu (sz 24, bold)
  const docRuns = [...docXml.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)].map((m) => {
    const inner = m[1];
    const text = [...inner.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((t) => decodeXmlEntities(t[1])).join("");
    const szMatch = inner.match(/<w:sz w:val="(\d+)"/);
    return {
      text,
      bold: /<w:b\b[^>]*\/>/.test(inner),
      sz: szMatch ? Number(szMatch[1]) : null,
    };
  });
  const ubndRunIdx = docRuns.findIndex((r) => r.text.trim() === "ỦY BAN NHÂN DÂN");
  if (ubndRunIdx < 0) throw new Error("DOCX missing parent agency line (ỦY BAN NHÂN DÂN)");
  if (docRuns[ubndRunIdx].bold) throw new Error("DOCX parent agency line (ỦY BAN NHÂN DÂN) must NOT be bold");
  const ubndUnitRun = docRuns[ubndRunIdx + 1];
  if (!ubndUnitRun || ubndUnitRun.text.trim() !== "XÃ/PHƯỜNG ......" || ubndUnitRun.bold) {
    throw new Error("DOCX missing non-bold admin unit line (XÃ/PHƯỜNG ......) under ỦY BAN NHÂN DÂN");
  }
  const tytRunIdx = docRuns.findIndex((r) => r.text.trim() === "TRẠM Y TẾ");
  if (tytRunIdx < 0) throw new Error("DOCX missing issuing agency line (TRẠM Y TẾ)");
  if (!docRuns[tytRunIdx].bold) throw new Error("DOCX issuing agency line (TRẠM Y TẾ) must be bold");
  const tytUnitRun = docRuns[tytRunIdx + 1];
  if (!tytUnitRun || tytUnitRun.text.trim() !== "XÃ/PHƯỜNG ......" || !tytUnitRun.bold) {
    throw new Error("DOCX missing bold admin unit line (XÃ/PHƯỜNG ......) under TRẠM Y TẾ");
  }
  const qhRun = docRuns.find((r) => r.text.includes("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM"));
  if (!qhRun) throw new Error("DOCX missing Quốc hiệu");
  if (qhRun.sz !== 24 || !qhRun.bold) {
    throw new Error(`DOCX Quốc hiệu must be sz 24 and bold (got sz=${qhRun.sz}, bold=${qhRun.bold})`);
  }
  // Header table must be 2 rows x 2 columns so "Số:" aligns with "<Địa danh>, ngày..."
  const hdrTable = docTables[0];
  if (!hdrTable || hdrTable.length !== 2 || hdrTable[0].length !== 2 || hdrTable[1].length !== 2) {
    throw new Error("DOCX header table must be 2 rows x 2 columns");
  }
  if (!hdrTable[1][0].includes("/BC-TYT") || !hdrTable[1][1].includes("......, ngày ... tháng ... năm 20...")) {
    throw new Error("DOCX header row 2 must contain Số:/BC-TYT on left and blank place/date on right");
  }
  // Separate paragraphs for Tên loại (BÁO CÁO) and Trích yếu
  const docParagraphTexts = [...docXml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((m) =>
    [...m[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
      .map((t) => decodeXmlEntities(t[1]))
      .join("")
      .replace(/\s+/g, " ")
      .trim(),
  );
  if (!docParagraphTexts.includes("BÁO CÁO")) {
    throw new Error("DOCX missing standalone BÁO CÁO title paragraph");
  }
  if (!docParagraphTexts.some((t) => /^Tình hình dịch HIV\/AIDS trên địa bàn xã\/phường \.{6} đến ngày \d{2}\/\d{2}\/\d{4}$/.test(t))) {
    throw new Error("DOCX missing standalone blank trích yếu paragraph");
  }
  // Section properties: titlePg + default/first headers + PAGE field in default header
  const sectPrMatch = docXml.match(/<w:sectPr\b[^>]*>([\s\S]*?)<\/w:sectPr>/);
  if (!sectPrMatch) throw new Error("DOCX missing w:sectPr");
  const sectPrXml = sectPrMatch[1];
  if (!/<w:titlePg\b[^>]*\/>/.test(sectPrXml)) {
    throw new Error("DOCX sectPr missing <w:titlePg/>");
  }
  if (!sectPrXml.includes('w:type="default"') || !sectPrXml.includes('w:type="first"')) {
    throw new Error("DOCX sectPr missing default/first headerReference");
  }
  if (!/<w:instrText\b[^>]*>[^<]*\bPAGE\b[^<]*<\/w:instrText>/.test(hdrDefaultXml)) {
    throw new Error("DOCX default header missing PAGE field");
  }
  if (/\bPAGE\b/.test(hdrFirstXml)) {
    throw new Error("DOCX first-page header must be blank (must NOT contain PAGE field)");
  }
  for (const required of [
    "ỦY BAN NHÂN DÂN",
    "XÃ/PHƯỜNG ......",
    "TRẠM Y TẾ",
    "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    "Độc lập - Tự do - Hạnh phúc",
    "/BC-TYT",
    "......, ngày ... tháng ... năm 20...",
    "BÁO CÁO",
    "Tình hình dịch HIV/AIDS trên địa bàn xã/phường ......",
    "I. Thông tin chung",
    "II. Năm chỉ số chính",
    "III. Ca mới phát hiện theo năm",
    "IV. Cảnh báo dịch PHCR của xã",
    "Đây là tín hiệu cảnh báo, cần xác minh.",
    "V. Việc cần rà soát",
    "VI. Nhận xét, kiến nghị",
    "Nơi nhận:",
    "- Lưu: VT.",
    "TRƯỞNG TRẠM",
  ]) {
    if (!docText.includes(required)) {
      throw new Error("DOCX missing required section/phrase: " + required);
    }
  }
  for (const forbidden of [/──/, /dự thảo/i, /NGƯỜI LẬP BÁO CÁO/, /LÃNH ĐẠO TRẠM Y TẾ/, /bệnh nhân\s+hiv/i, /đối tượng\s+nhiễm\s+hiv/i]) {
    if (forbidden.test(docText)) {
      throw new Error("DOCX contains forbidden text matching: " + forbidden);
    }
  }
  if (/95-95-95|KVPN/i.test(docText)) {
    throw new Error("DOCX must NOT contain 95-95-95 or KVPN content");
  }
  const oversizedDocTable = docTables.find((rows) => rows.length > 7);
  if (oversizedDocTable) {
    throw new Error("DOCX contains oversized breakdown table (" + oversizedDocTable.length + " rows)");
  }

  const docxKpiTable = docTables.find(
    (rows) => rows.length === 2 && rows[0].some((c) => c.includes("Lũy tích phát hiện")),
  );
  if (!docxKpiTable) throw new Error("DOCX missing Section II single-row KPI table");
  const docxKpiRow = docxKpiTable[1];
  if (
    parseViInt(docxKpiRow[0]) !== screenTotal ||
    parseViInt(docxKpiRow[1]) !== screenAlive ||
    parseViInt(docxKpiRow[2]) !== screenDead ||
    parseViInt(docxKpiRow[3]) !== pageData.new12 ||
    docxKpiRow[4] !== expectedArtDisplay
  ) {
    throw new Error(
      "DOCX Section II KPI mismatch: got " +
        JSON.stringify(docxKpiRow) +
        ", expected " +
        JSON.stringify([screenTotal, screenAlive, screenDead, pageData.new12, expectedArtDisplay]),
    );
  }

  // 2. Validate XLSX structure, NĐ30/2020 layout, exclusions, and Section II KPI parity
  const XLSX = require(path.join(root, "src", "vendor", "xlsx.js"));
  const wb = XLSX.read(fs.readFileSync(xlsxRec.path), { type: "buffer" });
  if (wb.SheetNames.length !== 1 || wb.SheetNames[0] !== "Bao_cao_tuyen_xa") {
    throw new Error("XA Excel must contain single compact sheet Bao_cao_tuyen_xa, got: " + JSON.stringify(wb.SheetNames));
  }
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Bao_cao_tuyen_xa, { header: 1, raw: true, defval: "" });
  const xlsxText = wb.SheetNames.map((name) => XLSX.utils.sheet_to_csv(wb.Sheets[name])).join("\n");
  if (/95-95-95|KVPN/i.test(xlsxText)) {
    throw new Error("XLSX must NOT contain 95-95-95 or KVPN content");
  }
  for (const required of [
    "ỦY BAN NHÂN DÂN",
    "XÃ/PHƯỜNG ......",
    "TRẠM Y TẾ",
    "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    "Độc lập - Tự do - Hạnh phúc",
    "/BC-TYT",
    "......, ngày ... tháng ... năm 20...",
    "BÁO CÁO",
    "Tình hình dịch HIV/AIDS trên địa bàn xã/phường ......",
    "I. THÔNG TIN CHUNG",
    "II. NĂM CHỈ SỐ CHÍNH",
    "III. CA MỚI PHÁT HIỆN THEO NĂM",
    "IV. CẢNH BÁO DỊCH PHCR CỦA XÃ",
    "Đây là tín hiệu cảnh báo, cần xác minh.",
    "V. VIỆC CẦN RÀ SOÁT",
    "VI. NHẬN XÉT, KIẾN NGHỊ",
    "Nơi nhận:",
    "- Lưu: VT.",
    "TRƯỞNG TRẠM",
  ]) {
    if (!xlsxText.includes(required)) {
      throw new Error("XLSX missing required phrase: " + required);
    }
  }
  for (const forbidden of [/──/, /dự thảo/i, /NGƯỜI LẬP BÁO CÁO/, /LÃNH ĐẠO TRẠM Y TẾ/, /bệnh nhân\s+hiv/i, /đối tượng\s+nhiễm\s+hiv/i]) {
    if (forbidden.test(xlsxText)) {
      throw new Error("XLSX contains forbidden text matching: " + forbidden);
    }
  }
  const kpiHeaderIdx = rows.findIndex((r) => String(r[0] || "").trim() === "Lũy tích phát hiện");
  if (kpiHeaderIdx < 0 || !rows[kpiHeaderIdx + 1]) {
    throw new Error("XLSX missing Section 2 single-row KPI table");
  }
  const xlsxKpiRow = rows[kpiHeaderIdx + 1];
  if (
    Number(xlsxKpiRow[0]) !== screenTotal ||
    Number(xlsxKpiRow[1]) !== screenAlive ||
    Number(xlsxKpiRow[2]) !== screenDead ||
    Number(xlsxKpiRow[3]) !== pageData.new12 ||
    String(xlsxKpiRow[4]).trim() !== expectedArtDisplay
  ) {
    throw new Error(
      "XLSX Section 2 KPI mismatch: got " +
        JSON.stringify(xlsxKpiRow.slice(0, 5)) +
        ", expected " +
        JSON.stringify([screenTotal, screenAlive, screenDead, pageData.new12, expectedArtDisplay]),
    );
  }

  // 3. PII scan across BOTH DOCX (all XML entries) and XLSX (all sheets)
  const docxAllXmlText = Object.entries(docxEntries)
    .filter(([name]) => name.endsWith(".xml"))
    .map(([, content]) => extractDocxText(content.toString("utf8")) + " " + content.toString("utf8").replace(/<[^>]+>/g, " "))
    .join("\n");
  const targets = [
    { label: "DOCX", text: docxAllXmlText },
    { label: "XLSX", text: xlsxText },
  ];
  const piiHeaderRegex = /họ và tên|họ tên bệnh nhân|số cccd|số cmnd|số điện thoại|địa chỉ thường trú|mã bệnh nhân|mã mpi|số thẻ bhyt/i;
  for (const target of targets) {
    const lower = target.text.toLowerCase();
    const digitsOnly = target.text;
    if (piiHeaderRegex.test(target.text)) {
      throw new Error("PII scan FAILED (" + target.label + "): found forbidden PII column header");
    }
    if (/\b0\d{11}\b/.test(digitsOnly)) {
      throw new Error("PII scan FAILED (" + target.label + "): found 12-digit CCCD-like number");
    }
    if (/\b0[35789]\d{8}\b/.test(digitsOnly)) {
      throw new Error("PII scan FAILED (" + target.label + "): found phone-like number");
    }
    for (const id of pageData.piiSample.ids) {
      if (target.text.includes(id)) {
        throw new Error("PII scan FAILED (" + target.label + "): leaked patient ID/CCCD/CMND from dataset");
      }
    }
    for (const phone of pageData.piiSample.phones) {
      if (target.text.includes(phone)) {
        throw new Error("PII scan FAILED (" + target.label + "): leaked patient phone number from dataset");
      }
    }
    for (const name of pageData.piiSample.names) {
      if (lower.includes(name.toLowerCase())) {
        throw new Error("PII scan FAILED (" + target.label + "): leaked patient name from dataset");
      }
    }
  }

  return {
    docxFile: docxRec.path,
    docxBytes: docxRec.bytes,
    xlsxFile: xlsxRec.path,
    xlsxBytes: xlsxRec.bytes,
    kpiVerified: {
      total: screenTotal,
      alive: screenAlive,
      dead: screenDead,
      new12: pageData.new12,
      art: expectedArtDisplay,
    },
    piiScan: {
      passed: true,
      checkedNames: pageData.piiSample.names.length,
      checkedIds: pageData.piiSample.ids.length,
      checkedPhones: pageData.piiSample.phones.length,
    },
  };
}

async function testMinutes() {
  if (tier === "VIEN" || tier === "TW") return SKIP;
  const reportDate = await page(() => window.HEADBridge.getReportCutoffDate().split("-").reverse().join("/"));
  await click("#minutesBtn");
  try {
    await waitFor("Biên bản iframe import", 25_000, async () => {
      // Use the child WebFrameMain so file:// origin rules remain in effect in the renderer.
      const frames = win.webContents.mainFrame.frames;
      const frame = frames.find((item) => frameUrl(item) === minutesUrl);
      if (!frame) {
        result.minutes = { ready: false, childUrls: frames.map(frameUrl) };
        return result.minutes;
      }
      result.minutes = await frame.executeJavaScript("(" + (() => {
        const progress = document.querySelector("#loadProgress")?.textContent.trim();
        const importStatus = document.querySelector("#importStatus")?.textContent.trim();
        return {
          ready: document.readyState === "complete" && Boolean(progress?.includes("Đã nhận dữ liệu cục bộ từ dashboard")),
          url: location.href, documentState: document.readyState, progress, importStatus,
          cutoffDate: document.querySelector("#analysisCutoff")?.value,
          periodEnd: document.querySelector("#analysisEnd")?.value,
          error: importStatus?.startsWith("Không nhận được dữ liệu") ? importStatus : undefined,
        };
      }) + ")()");
      return result.minutes;
    });
  } catch (error) {
    if (result.minutes?.url) {
      result.minutes.screenshot = await capture("minutes.png");
    }
    throw error;
  }
  assert.equal(result.minutes.cutoffDate, reportDate, "Mốc V29 từ dashboard");
  assert.equal(result.minutes.periodEnd, reportDate);
  result.minutes.screenshot = await capture("minutes.png");
  return { url: result.minutes.url, screenshot: result.minutes.screenshot?.filename };
}

function mainError(event, value) {
  summary.mainErrors++;
  log(event, { error: value?.stack || String(value) });
  finish(event + " - " + (value?.message || String(value)));
}

process.on("uncaughtException", (error) => mainError("uncaughtException", error));
process.on("unhandledRejection", (error) => mainError("unhandledRejection", error));
app.on("before-quit", (event) => {
  if (finished) return;
  event.preventDefault();
  finish("Electron quit before the test completed");
});

async function run() {
  for (const filename of ["welcome.png", "tab-1.png", "tab-2.png", "tab-3.png", "tab-4.png", "minutes.png"]) {
    fs.rmSync(path.join(output, filename), { force: true });
  }
  fs.rmSync(snapshotFile, { force: true });
  checkpoint();
  if (!(await step("startup", start))) return finish("Dashboard startup failed");
  if (!(await step("selectTier", selectTierStep))) return finish("Tier selection failed");
  if (!(await step("loadData", loadData))) return finish("Input file was not loaded");
  if (!(await step("analysis", analyze))) return finish("Dashboard analysis failed");
  if (hmedPath && !(await step("linkHmed", linkHmed))) return finish("HMED linkage failed");
  if (testPeriod && !(await step("periodControls", checkPeriodControls))) return finish("Period controls failed");
  if (filterBatchPath) {
    if (!(await step("filterBatch", runFilterBatch))) return finish("Filter batch failed");
    return finish();
  }
  if ((filterJson !== undefined || cutoff) && !(await step("applyFilters", applyFilters))) {
    return finish("Filters were not applied");
  }
  await step("collectKpis", collectKpis);
  if (snapshotOnly) return finish();
  for (const [index, tab] of tabs.entries()) {
    await step("tab-" + (index + 1), () => testTab(tab, index));
  }
  if (tier !== "XA") {
    await step("tt05Tab", testTt05Tab);
  }
  await step("tierChecks", testTierChecks);
  for (const test of exportsToTest) {
    await step(test.name, () => (test.optional ? testChartsExcel(test) : testExport(test)));
  }
  if (tier === "XA") {
    await step("verifyXaReport", verifyXaReport);
  }
  await step("minutes", testMinutes);
  finish();
}

run().catch((error) => mainError("test-error", error));
