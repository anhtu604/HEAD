"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const fixture = (...parts) => path.join(root, "testdata", ...parts);
const output = path.join(root, "out", "e2e-theme");
const exportDir = path.join(output, "exports");

function readZipEntries(buffer) {
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  assert.ok(eocd >= 0, "Invalid ZIP: EOCD not found");
  const totalEntries = buffer.readUInt16LE(eocd + 10);
  let pos = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < totalEntries; n++) {
    assert.equal(buffer.readUInt32LE(pos), 0x02014b50, "Invalid ZIP central directory header");
    const method = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    const lNameLen = buffer.readUInt16LE(localOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buffer.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (data) entries.set(name, data);
  }
  return entries;
}

function launch() {
  const variant = (process.argv[2] || "HEAD").toUpperCase();
  assert.ok(["HEAD", "TINH", "VIEN"].includes(variant), "Use node scripts/e2e/theme.cjs [HEAD|TINH|VIEN]");
  const release = path.resolve(
    root,
    "..",
    "HIV_Surveillance_Dashboard_TINH_v9.17.1.exe",
    "source code",
    "HIV_Dashboard_v9.17.1",
    "HIV_Dashboard_v9.17.1",
    "TINH",
    "app",
  );
  const candidates = [
    process.env.ELECTRON_PATH,
    ...[root, release].map((base) => path.join(base, "node_modules", "electron", "dist", "electron.exe")),
  ].filter(Boolean);
  const executable = candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  assert.ok(executable, "Không tìm thấy electron.exe");
  const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const { spawn } = require("node:child_process");
  const child = spawn(executable, [__filename, "--variant=" + variant], { cwd: root, env, stdio: "inherit" });
  const timeout = setTimeout(() => {
    console.error("Hết 240 giây chờ kiểm thử e2e theme.");
    process.exitCode = 124;
    child.kill();
  }, 240_000);
  child.once("error", (err) => {
    clearTimeout(timeout);
    console.error(err);
    process.exitCode = 1;
  });
  child.once("exit", (code) => {
    clearTimeout(timeout);
    process.exitCode ||= code ?? 1;
  });
}

async function runElectron() {
  const { app, dialog, nativeImage } = require("electron");
  const variant = process.argv.find((arg) => arg.startsWith("--variant="))?.split("=")[1] || "HEAD";
  const build = path.join(root, "out", variant);
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  if (!fs.existsSync(fixture("synth", "tt05_Q1_2026_34tinh.xlsx"))) {
    require(path.join(root, "scripts", "make-synth-tt05.cjs")).main();
  }

  fs.mkdirSync(exportDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-theme-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const downloads = [];
  const errors = [];

  dialog.showSaveDialog = async (options) => {
    const filename = path.basename(options?.defaultPath || "export.bin");
    const target = path.join(exportDir, filename);
    fs.rmSync(target, { force: true });
    downloads.push({ filename, path: target, method: "ipc-save" });
    return { canceled: false, filePath: target };
  };

  app.on("browser-window-created", (_event, candidate) => {
    if (win) return;
    win = candidate;
    const contents = win.webContents;
    contents.setBackgroundThrottling(false);
    contents.on("preload-error", (_e, _f, err) => errors.push("Preload: " + String(err)));
    contents.on("render-process-gone", (_e, details) => errors.push("Renderer: " + details.reason));
    contents.on("console-message", (event, level, message) => {
      const msg = typeof event?.message === "string" ? event.message : message;
      const lvl = typeof event?.level === "string" || typeof event?.level === "number" ? event.level : level;
      if (lvl === "error" || lvl === 3 || /content security policy|\brefused\b/i.test(msg || "")) {
        console.error("[renderer console]", msg);
        errors.push("Console/CSP: " + msg);
      }
    });
    contents.session.on("will-download", (_event, item) => {
      const filename = path.basename(item.getFilename());
      const target = path.join(exportDir, filename);
      item.setSavePath(target);
      const rec = { filename, path: target, state: "progressing", method: "download" };
      item.once("done", (_e, state) => {
        rec.state = state;
      });
      downloads.push(rec);
    });
  });

  const pause = (ms = 180) => new Promise((r) => setTimeout(r, ms));
  async function wait(label, probe, timeout = 45_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const res = await probe();
      if (res) return res;
      await pause(120);
    }
    throw new Error("Hết thời gian chờ: " + label);
  }

  require(path.join(build, "main.js"));
  await wait("khởi động dashboard", () => win && win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  const page = async (fn, ...args) => {
    try {
      return await win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
    } catch (err) {
      throw new Error("executeJavaScript failed for " + fn.toString().slice(0, 120) + ": " + err.message);
    }
  };

  await wait("khởi tạo HEADTheme và danh sách tỉnh", () =>
    page(() => Boolean(window.HEADTheme && document.querySelectorAll("#wlcProvinceSelect option").length > 1)),
  );

  const setTheme = async (mode, viaWelcome = false) => {
    await page(
      (m, wlc) => {
        const sel = (wlc ? "#wlcThemeSwitch" : "#headThemeSwitch") + ' [data-theme-mode="' + m + '"]';
        const btn = document.querySelector(sel);
        if (!btn) throw new Error("Missing theme button: " + sel);
        btn.click();
      },
      mode,
      viaWelcome,
    );
    await pause(300);
    const state = await page(() => ({
      mode: document.documentElement.getAttribute("data-theme-mode"),
      theme: document.documentElement.getAttribute("data-theme"),
      saved: localStorage.getItem("head.theme"),
    }));
    assert.equal(state.mode, mode);
    assert.equal(state.saved, mode);
    if (mode === "light" || mode === "dark") assert.equal(state.theme, mode);
    return state;
  };

  const capture = async (filename, scrollSelector = null) => {
    await page((sel) => {
      if (sel) {
        const el = document.querySelector(sel);
        if (el) {
          const tabsH = document.getElementById("tabs")?.getBoundingClientRect().height || 0;
          const top = el.getBoundingClientRect().top + window.scrollY - tabsH - 12;
          window.scrollTo(0, Math.max(0, top));
        }
      } else {
        window.scrollTo(0, 0);
      }
    }, scrollSelector);
    await pause(280);
    const img = await win.webContents.capturePage();
    assert.ok(!img.isEmpty(), "Screenshot empty: " + filename);
    const dest = path.join(output, filename);
    fs.writeFileSync(dest, img.toPNG());
    return dest;
  };

  const loadFiles = async (selector, filePaths) => {
    const payload = filePaths.map((fp) => ({
      name: path.basename(fp),
      b64: fs.readFileSync(fp).toString("base64"),
    }));
    await page(
      (sel, list) => {
        const dt = new DataTransfer();
        for (const item of list) {
          const bytes = Uint8Array.from(atob(item.b64), (ch) => ch.charCodeAt(0));
          dt.items.add(new File([bytes], item.name));
        }
        const input = document.querySelector(sel);
        if (!input) throw new Error("Missing file input: " + sel);
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      selector,
      payload,
    );
  };

  const report = { screenshots: {}, checks: {}, exports: {} };

  // 1. Default theme is system
  const initTheme = await page(() => ({
    mode: document.documentElement.getAttribute("data-theme-mode"),
    theme: document.documentElement.getAttribute("data-theme"),
    saved: localStorage.getItem("head.theme"),
  }));
  assert.equal(initTheme.mode, "system");
  assert.ok(initTheme.theme === "light" || initTheme.theme === "dark");
  report.checks.defaultMode = initTheme;

  // 2. Select TINH -> TP. Hồ Chí Minh (79) on welcome screen and capture welcome-light & welcome-dark
  await page(() => {
    document.querySelector('#wlcTierCards [data-tier="TINH"]')?.click();
    const sel = document.getElementById("wlcProvinceSelect");
    if (sel) {
      sel.value = "79";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  await pause(300);

  await setTheme("light", true);
  report.screenshots["welcome-light.png"] = await capture("welcome-light.png");

  await setTheme("dark", true);
  report.screenshots["welcome-dark.png"] = await capture("welcome-dark.png");

  // 3. Reload while dark is saved -> verify immediate dark boot with no flash
  await win.webContents.reload();
  await wait("tải lại dashboard sau lưu dark", () => win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  await wait("khởi tạo sau reload", () => page(() => Boolean(window.HEADTheme && document.querySelectorAll("#wlcProvinceSelect option").length > 1)));
  const afterReload = await page(() => ({
    mode: document.documentElement.getAttribute("data-theme-mode"),
    theme: document.documentElement.getAttribute("data-theme"),
    saved: localStorage.getItem("head.theme"),
    bg: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
  }));
  assert.equal(afterReload.mode, "dark");
  assert.equal(afterReload.theme, "dark");
  assert.equal(afterReload.saved, "dark");
  assert.equal(afterReload.bg, "#0f1620");
  report.checks.reloadPersistence = afterReload;

  // Close welcome after confirming TINH 79
  await page(() => {
    document.querySelector('#wlcTierCards [data-tier="TINH"]')?.click();
    const sel = document.getElementById("wlcProvinceSelect");
    if (sel) {
      sel.value = "79";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    document.getElementById("wlcSkipBtn")?.click();
  });
  await wait("đóng màn chào mừng", () => page(() => document.getElementById("headWelcome")?.hidden === true));

  // Verify header switcher sits right next to "Đổi tuyến"
  const headerOrder = await page(() => {
    const changeBtn = document.getElementById("wlcChangeTierBtn");
    const sw = document.getElementById("headThemeSwitch");
    return {
      changeExists: Boolean(changeBtn),
      switchExists: Boolean(sw),
      adjacent: Boolean(changeBtn && sw && changeBtn.nextElementSibling === sw),
    };
  });
  assert.equal(headerOrder.adjacent, true, "Theme switcher must be right next to Đổi tuyến");
  report.checks.headerPlacement = headerOrder;

  // 4. Load HIV INFO & analyze
  await loadFiles("#file", [fixture("HIV_INFO_DATA_mau.xlsx")]);
  await page(() => document.getElementById("analyze")?.click());
  await wait("phân tích HIV INFO", () =>
    page(() => document.getElementById("status")?.textContent.includes("Phân tích xong") && window.HEADBridge.getHivRecords().length > 0),
  );
  await wait("vẽ bản đồ dash", () => page(() => document.querySelectorAll("#mapSvg path.mapUnit").length > 0));

  // Verify switching theme redraws active tab without re-analyzing records
  await page(() => {
    window.__themeRecordsRef = window.HEADBridge.getHivRecords();
  });

  // 5. Capture MAP & DASH in Light and Dark
  await setTheme("light", false);
  await wait("map light fill", () => page(() => document.querySelectorAll("#mapSvg path.mapUnit").length > 0));
  report.screenshots["map-light.png"] = await capture("map-light.png", "#view-dash .mapCard");
  report.screenshots["dash-light.png"] = await capture("dash-light.png", "#view-dash .kpiGrid");

  await setTheme("dark", false);
  const noReanalyze = await page(() => ({
    sameRecordsRef: window.__themeRecordsRef === window.HEADBridge.getHivRecords(),
    chartDefaultColor: window.Chart?.defaults?.color || "",
    mapBg: getComputedStyle(document.getElementById("mapSvg")).backgroundColor,
  }));
  assert.equal(noReanalyze.sameRecordsRef, true, "Theme switch must not re-analyze data");
  assert.equal(noReanalyze.chartDefaultColor, "#b6c3d3");
  report.checks.noReanalyzeOnSwitch = noReanalyze;

  report.screenshots["map-dark.png"] = await capture("map-dark.png", "#view-dash .mapCard");
  report.screenshots["dash-dark.png"] = await capture("dash-dark.png", "#view-dash .kpiGrid");

  // 6. QUALITY tab in Light & Dark
  await page(() => document.querySelector('#tabs [data-tab="quality"]')?.click());
  await wait("vẽ bản đồ quality", () => page(() => document.querySelectorAll("#qmapSvg path.mapUnit").length > 0));
  await setTheme("light", false);
  report.screenshots["quality-light.png"] = await capture("quality-light.png", "#view-quality");
  await setTheme("dark", false);
  report.screenshots["quality-dark.png"] = await capture("quality-dark.png", "#view-quality");

  // 7. TT05 tab — load synth workbooks & capture Light & Dark
  await page(() => document.getElementById("tabTt05")?.click());
  await wait("mở tab TT05", () => page(() => document.getElementById("tt05Root")?.hidden === false));
  await loadFiles("#tt05_fileUp", [
    fixture("synth", "tt05_Q1_2026_34tinh.xlsx"),
    fixture("synth", "tt05_Q2_2026_34tinh.xlsx"),
    fixture("synth", "tt05_Q3_2026_34tinh.xlsx"),
  ]);
  await wait("nạp TT05", () => page(() => document.querySelectorAll("#tt05_kpis .tt05-kpi").length > 0));
  await pause(300);
  await setTheme("light", false);
  report.screenshots["tt05-light.png"] = await capture("tt05-light.png", null);
  await setTheme("dark", false);
  report.screenshots["tt05-dark.png"] = await capture("tt05-dark.png", null);

  // 8. LINKAGE tab — load HMED & run linkage, capture Light & Dark
  await page(() => document.getElementById("tabLinkage")?.click());
  await wait("mở tab Ghép nối", () => page(() => document.getElementById("head-linkage")?.hidden === false));
  await loadFiles("#lk-hmed", [fixture("synth", "HMED_synth.xlsx")]);
  await wait("nạp HMED trong Ghép nối", () => page(() => window.HEADData?.hmed?.patients?.length > 0));
  await page(() => document.getElementById("lk-run")?.click());
  await wait("chạy ghép nối", () => page(() => Boolean(window.HEADData?.link)));
  await setTheme("light", false);
  report.screenshots["linkage-light.png"] = await capture("linkage-light.png", null);
  await setTheme("dark", false);
  report.screenshots["linkage-dark.png"] = await capture("linkage-dark.png", null);

  // 9. HMED tab — capture Light & Dark (already fed from HEADData!)
  await page(() => document.getElementById("tabHmed")?.click());
  await wait("vẽ tab HMED", () =>
    page(() => document.getElementById("hmedRoot")?.hidden === false && document.querySelectorAll("#hmedMapSvg path.mapUnit").length > 0),
  );
  await setTheme("light", false);
  report.screenshots["hmed-light.png"] = await capture("hmed-light.png", "#hmedRoot .hmed-kpi-grid");
  await setTheme("dark", false);
  report.screenshots["hmed-dark.png"] = await capture("hmed-dark.png", "#hmedRoot .hmed-kpi-grid");

  // 10. EXPORT WHILE IN DARK MODE -> verify PPTX & Chart-Excel remain 100% LIGHT MODE
  assert.equal(await page(() => document.documentElement.getAttribute("data-theme")), "dark");
  await page(() => document.querySelector('#tabs [data-tab="report"]')?.click());
  await wait("mở tab Báo cáo", () => page(() => document.getElementById("view-report")?.classList.contains("on")));

  // 10a. Export PPTX while Dark
  const beforePpt = downloads.length;
  await page(() => document.getElementById("pptBtn")?.click());
  await wait("xuất PPTX ở chế độ tối", () => {
    const rec = downloads.slice(beforePpt).find((d) => /\.pptx$/i.test(d.filename));
    return rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 5000 ? rec : null;
  }, 60_000);
  const pptRec = downloads.slice(beforePpt).find((d) => /\.pptx$/i.test(d.filename));

  // 10b. Export Chart Excel while Dark
  const beforeXlsx = downloads.length;
  await page(() => document.getElementById("chartExcelBtn")?.click());
  await wait("xuất Excel biểu đồ ở chế độ tối", () => {
    const rec = downloads.slice(beforeXlsx).find((d) => /\.xlsx$/i.test(d.filename));
    return rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 5000 ? rec : null;
  }, 60_000);
  const xlsxRec = downloads.slice(beforeXlsx).find((d) => /\.xlsx$/i.test(d.filename));

  // Helper to inspect PNG corner pixel using Electron's nativeImage
  const inspectPngCorner = (buf) => {
    const img = nativeImage.createFromBuffer(buf);
    const { width, height } = img.getSize();
    const bmp = img.toBitmap(); // BGRA on Windows
    const b = bmp[0];
    const g = bmp[1];
    const r = bmp[2];
    const a = bmp[3];
    return { width, height, cornerRgb: [r, g, b], alpha: a, isWhiteBg: r >= 250 && g >= 250 && b >= 250 };
  };

  // Inspect PPTX zip
  const pptEntries = readZipEntries(fs.readFileSync(pptRec.path));
  const slide2Xml = pptEntries.get("ppt/slides/slide2.xml")?.toString("utf8") || "";
  const slide3Xml = pptEntries.get("ppt/slides/slide3.xml")?.toString("utf8") || "";
  assert.ok(slide2Xml.includes("FFFFFF"), "PPTX slide2 must have white card fill FFFFFF");
  assert.ok(slide2Xml.includes("1B2733"), "PPTX slide2 must have dark text 1B2733");
  assert.ok(!/0F1620|17212D/i.test(slide2Xml + slide3Xml), "PPTX content slides must not contain dark theme background colors");

  const pptCharts = [...pptEntries.entries()]
    .filter(([name]) => /^ppt\/charts\/chart\d+\.xml$/i.test(name))
    .map(([name, buf]) => [name, buf.toString("utf8")]);
  assert.ok(pptCharts.length >= 15, `PPTX should contain at least 15 native OOXML charts, got ${pptCharts.length}`);
  for (const [name, xml] of pptCharts) {
    assert.ok(!/majorGridlines|minorGridlines/.test(xml), `PPTX chart ${name} must not contain majorGridlines/minorGridlines`);
  }

  const hasMapGeo = await page(() => document.querySelectorAll("#mapSvg path.mapUnit").length > 0);
  const pptImages = [...pptEntries.entries()].filter(([name]) => /^ppt\/media\/.+\.png$/i.test(name));
  if (hasMapGeo) {
    assert.equal(pptImages.length, 1, `PPTX should contain exactly 1 map PNG image when map geometry exists, got ${pptImages.length}`);
  } else {
    assert.equal(pptImages.length, 0, `PPTX should contain 0 PNG images without map geometry, got ${pptImages.length}`);
  }
  const pptPngChecks = pptImages.slice(0, 5).map(([name, buf]) => ({ name, ...inspectPngCorner(buf) }));
  for (const chk of pptPngChecks) {
    assert.equal(chk.isWhiteBg, true, `PPTX image ${chk.name} expected white background, got RGB(${chk.cornerRgb.join(",")})`);
  }
  report.exports.pptx = {
    file: pptRec.path,
    bytes: fs.statSync(pptRec.path).size,
    slide2HasWhiteFill: slide2Xml.includes("FFFFFF"),
    slide2HasDarkInk: slide2Xml.includes("1B2733"),
    noDarkBgInContentSlides: !/0F1620|17212D/i.test(slide2Xml + slide3Xml),
    chartXmlCount: pptCharts.length,
    noGridlinesInCharts: true,
    hasMapGeo,
    totalMediaPngs: pptImages.length,
    sampledPngCorners: pptPngChecks,
  };

  // Inspect Chart Excel zip
  const xlsxEntries = readZipEntries(fs.readFileSync(xlsxRec.path));
  const chartXmls = [...xlsxEntries.entries()]
    .filter(([name]) => /^xl\/charts\/chart\d+\.xml$/i.test(name))
    .map(([name, buf]) => [name, buf.toString("utf8")]);
  assert.ok(chartXmls.length >= 1, "Chart Excel should contain native OOXML chart xml files");
  const allChartXml = chartXmls.map(([, xml]) => xml).join("\n");
  assert.ok(/2A78D6|1BAF7A|EB6834/.test(allChartXml), "Chart Excel must use light-mode palette colors");
  assert.ok(!/5AA2F0|3CCB87|F2875A/i.test(allChartXml), "Chart Excel must NOT leak dark-mode palette colors");

  const xlsxImages = [...xlsxEntries.entries()].filter(([name]) => /^xl\/media\/.+\.png$/i.test(name));
  assert.ok(xlsxImages.length >= 1, "Chart Excel should contain map/treemap PNG images");
  const xlsxPngChecks = xlsxImages.map(([name, buf]) => ({ name, ...inspectPngCorner(buf) }));
  for (const chk of xlsxPngChecks) {
    assert.equal(chk.isWhiteBg, true, `Excel image ${chk.name} expected white background, got RGB(${chk.cornerRgb.join(",")})`);
  }
  report.exports.chartExcel = {
    file: xlsxRec.path,
    bytes: fs.statSync(xlsxRec.path).size,
    chartXmlCount: chartXmls.length,
    usesLightPalette: /2A78D6|1BAF7A|EB6834/.test(allChartXml),
    noDarkPaletteLeak: !/5AA2F0|3CCB87|F2875A/i.test(allChartXml),
    sampledPngCorners: xlsxPngChecks,
  };

  // Check offline audit
  const auditPath = path.join(profile, "offline-audit.log");
  const blocked = fs.existsSync(auditPath)
    ? fs.readFileSync(auditPath, "utf8").split(/\r?\n/).filter(Boolean).length
    : 0;
  assert.equal(blocked, 0, "Expected 0 blocked offline requests");
  assert.equal(errors.length, 0, "Console/CSP errors: " + errors.join("; "));
  report.checks.offlineBlocked = blocked;
  report.checks.errors = errors.length;

  fs.writeFileSync(path.join(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("PASS e2e/theme: 14 light/dark screenshots saved + dark-mode PPTX & Chart-Excel verified 100% light.");
  console.log("Output dir:", output);
  console.log("PPTX:", pptRec.path, "(" + pptCharts.length + " native charts + " + pptImages.length + " map PNG, no gridlines, white bg)");
  console.log("XLSX:", xlsxRec.path, "(" + chartXmls.length + " native charts + " + xlsxImages.length + " PNGs, all light palette & white bg)");
  app.exit(0);
}

if (process.versions.electron) {
  runElectron().catch((err) => {
    console.error("FAIL e2e/theme:", err);
    require("electron").app.exit(1);
  });
} else {
  launch();
}
