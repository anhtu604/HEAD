"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const dataFile = path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");
const output = path.join(root, "out", "e2e-compare3");
const exportDir = path.join(output, "exports");

function readZipEntries(buffer) {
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

function buildNorthernSampleBase64() {
  const ctx = { Uint8Array, ArrayBuffer, Buffer };
  vm.createContext(ctx);
  vm.runInContext("globalThis.window=globalThis;" + fs.readFileSync(path.join(root, "src", "vendor", "xlsx.js"), "utf8"), ctx);
  const wb = ctx.XLSX.read(fs.readFileSync(dataFile), { type: "buffer", cellDates: false });
  const sheetName = wb.SheetNames[0];
  const rows = ctx.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
  const remapped = rows.map((row) => {
    const out = { ...row };
    const curCode = String(out["Mã Tỉnh/TP hiện tại"] || "").trim();
    if (curCode === "75") {
      out["Mã Tỉnh/TP hiện tại"] = "01";
      out["Tỉnh/TP hiện tại"] = "Thành phố Hà Nội";
      out["Mã Tỉnh/TP thường trú"] = "01";
      out["Tỉnh/TP thường trú"] = "Thành phố Hà Nội";
      out["Tỉnh/TP phát hiện"] = "Thành phố Hà Nội";
    } else if (curCode === "72") {
      out["Mã Tỉnh/TP hiện tại"] = "31";
      out["Tỉnh/TP hiện tại"] = "Thành phố Hải Phòng";
      out["Mã Tỉnh/TP thường trú"] = "31";
      out["Tỉnh/TP thường trú"] = "Thành phố Hải Phòng";
      out["Tỉnh/TP phát hiện"] = "Thành phố Hải Phòng";
    }
    return out;
  });
  const outBook = ctx.XLSX.utils.book_new();
  ctx.XLSX.utils.book_append_sheet(outBook, ctx.XLSX.utils.json_to_sheet(remapped), sheetName);
  const b64 = ctx.XLSX.write(outBook, { bookType: "xlsx", type: "base64" });
  return String(b64);
}

function shiftIsoDate(iso, deltaDays) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function isoToVi(iso) {
  return iso.split("-").reverse().join("/");
}

function launch() {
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
  const child = spawn(executable, [__filename, "--electron-child"], { cwd: root, env, stdio: "inherit" });
  const timeout = setTimeout(() => {
    console.error("Hết 240 giây chờ kiểm thử e2e compare3.");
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
  const { app, dialog } = require("electron");
  const build = path.join(root, "out", "HEAD");
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  assert.ok(fs.existsSync(dataFile), "Missing test data: " + dataFile);
  fs.mkdirSync(exportDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-compare3-"));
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
    downloads.push({ filename, path: target });
    return { canceled: false, filePath: target };
  };

  app.on("browser-window-created", (_event, candidate) => {
    if (win) return;
    win = candidate;
    win.setSize(1440, 960);
    const contents = win.webContents;
    contents.setBackgroundThrottling(false);
    contents.on("page-title-updated", (e) => e.preventDefault());
    contents.on("console-message", (_e, level, message) => {
      if (level >= 3) errors.push("console: " + message);
    });
    contents.on("render-process-gone", (_e, details) => {
      errors.push("render-process-gone: " + JSON.stringify(details));
    });
  });

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function wait(label, fn, timeoutMs = 45_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const res = await fn();
      if (res) return res;
      await pause(120);
    }
    throw new Error("Hết thời gian chờ: " + label);
  }

  require(path.join(build, "main.js"));
  await wait("khởi động dashboard", () => win && win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  const page = async (fn, ...args) => {
    return await win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
  };

  await wait("khởi tạo danh sách tỉnh", () =>
    page(() => document.querySelectorAll("#wlcProvinceSelect option").length > 1),
  );

  const selectWelcomeTier = async (tierId, areaVal, openFirst = false) => {
    if (openFirst) {
      await page(() => document.getElementById("wlcChangeTierBtn")?.click());
      await wait("mở màn hình chào", () => page(() => !document.getElementById("headWelcome")?.hidden));
    }
    await page((tId, aVal) => {
      const card = document.querySelector(`#wlcTierCards [data-tier="${tId}"]`);
      if (!card) throw new Error("Missing tier card: " + tId);
      card.click();
      if (tId === "TINH") {
        const sel = document.getElementById("wlcProvinceSelect");
        sel.value = aVal;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (tId === "VIEN") {
        const sel = document.getElementById("wlcInstituteSelect");
        sel.value = aVal;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      (document.getElementById("wlcEnterBtn") || document.getElementById("wlcSkipBtn"))?.click();
    }, tierId, areaVal);
    await wait("đóng màn hình chào", () =>
      page(() => {
        const wlc = document.getElementById("headWelcome");
        return Boolean(wlc && wlc.hidden);
      }),
    );
  };

  const loadWorkbookBase64 = async (b64, fname) => {
    await page((payload, name) => {
      const dt = new DataTransfer();
      const bytes = Uint8Array.from(atob(payload), (ch) => ch.charCodeAt(0));
      dt.items.add(new File([bytes], name));
      const totalEl = document.getElementById("total");
      if (totalEl) totalEl.textContent = "–";
      const input = document.getElementById("file");
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, b64, fname);
    await wait("nút Phân tích bật", () => page(() => !document.getElementById("analyze").disabled));
    await page(() => document.getElementById("analyze").click());
    await wait("hoàn tất phân tích", () =>
      page(() => {
        const total = document.getElementById("total")?.textContent.trim();
        return Boolean(total && total !== "–");
      }),
    );
    await pause(350);
  };

  const setInput = async (id, val) => {
    await page((elId, v) => {
      const el = document.getElementById(elId);
      if (!el) throw new Error("Missing input #" + elId);
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new Event("blur", { bubbles: true }));
    }, id, val);
  };

  const inspectKvpn = async () =>
    page(() => {
      const canvas = document.getElementById("kvpnChart");
      const sec = canvas?.closest("section");
      const chart = window.Chart?.getChart(canvas);
      const warnEl = sec?.querySelector(".refDateWarn");
      const warnStyle = warnEl ? getComputedStyle(warnEl) : null;
      return {
        theme: document.documentElement.getAttribute("data-theme") || "light",
        cutoffIso: window.HEADBridge?.getReportCutoffDate() || "",
        title: sec?.querySelector("h3")?.textContent.trim() || "",
        natRowHidden: Boolean(document.getElementById("natInputs")?.hidden),
        regRowHidden: Boolean(document.getElementById("kvpnInputs")?.hidden),
        regLevelLabel: document.getElementById("kvpnLevelLabel")?.textContent.trim() || "",
        periodNote: sec?.querySelector(".filterPeriodNote")?.textContent.trim() || "",
        warnNote: warnEl?.textContent.trim() || "",
        warnBg: warnStyle?.backgroundColor || "",
        cnote: sec?.querySelector(".cnote")?.textContent.trim() || "",
        natAlive: document.getElementById("natAlive")?.value ?? "",
        natDead: document.getElementById("natDead")?.value ?? "",
        natDate: document.getElementById("natDate")?.value ?? "",
        regAlive: document.getElementById("kvpnAlive")?.value ?? "",
        regDead: document.getElementById("kvpnDead")?.value ?? "",
        regDate: document.getElementById("kvpnDate")?.value ?? "",
        datasets: chart
          ? chart.data.datasets.map((d) => ({
              label: d.label,
              color: d.backgroundColor,
              data: d.data.slice(),
            }))
          : [],
        labels: chart ? chart.data.labels.slice() : [],
      };
    });

  const captureCard = async (filename) => {
    const box = await page(() => {
      const sec = document.getElementById("kvpnChart")?.closest("section");
      if (!sec) throw new Error("Missing kvpn section");
      const tabsH = document.getElementById("tabs")?.getBoundingClientRect().height || 0;
      const top = sec.getBoundingClientRect().top + window.scrollY - tabsH - 16;
      window.scrollTo(0, Math.max(0, top));
      return new Promise((resolve) =>
        setTimeout(() =>
          (() => {
            const r = sec.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const x = Math.max(0, Math.floor(r.left) - 12);
            const y = Math.max(0, Math.floor(r.top) - 12);
            resolve({
              x,
              y,
              width: Math.ceil(r.width) + 24,
              height: Math.ceil(r.height) + 24,
              dpr,
            });
          })(),
        120),
      );
    });
    await pause(300);
    let full = await win.webContents.capturePage();
    for (let i = 0; full.isEmpty() && i < 8; i++) {
      if (!win.isVisible()) win.showInactive();
      win.webContents.invalidate();
      await pause(400);
      full = await win.webContents.capturePage();
    }
    assert.ok(!full.isEmpty(), "Empty full capture: " + filename);
    const sz = full.getSize();
    const scale = box.dpr && sz.width > window_w_guess(box.dpr, sz.width) ? box.dpr : 1;
    const cx = Math.min(Math.max(0, Math.round(box.x * scale)), Math.max(0, sz.width - 1));
    const cy = Math.min(Math.max(0, Math.round(box.y * scale)), Math.max(0, sz.height - 1));
    const cw = Math.min(Math.round(box.width * scale), sz.width - cx);
    const ch = Math.min(Math.round(box.height * scale), sz.height - cy);
    const cropped = cw > 20 && ch > 20 ? full.crop({ x: cx, y: cy, width: cw, height: ch }) : full;
    const outImg = cropped.isEmpty() ? full : cropped;
    const dest = path.join(output, filename);
    fs.writeFileSync(dest, outImg.toPNG());
    return dest;
  };
  const window_w_guess = (dpr, w) => Math.round(1400 * (dpr > 1 ? 1.1 : 10));

  // =========================================================================
  // Case 1: TP.HCM (79) — Đủ 3 cột (Cả nước -> KVPN -> TP.HCM) + 4 bản xuất
  // =========================================================================
  await page(() => window.HEADTheme?.setMode("light"));
  await selectWelcomeTier("TINH", "79", false);
  const southB64 = fs.readFileSync(dataFile).toString("base64");
  await loadWorkbookBase64(southB64, path.basename(dataFile));

  const initHcm = await inspectKvpn();
  const T = initHcm.cutoffIso;
  const TVi = isoToVi(T);
  assert.ok(T, "Cutoff T must be non-empty");
  assert.equal(initHcm.title, "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước");
  assert.equal(initHcm.regLevelLabel, "KVPN (Pasteur TP.HCM · 8 tỉnh)");
  assert.equal(initHcm.regAlive, "151394");
  assert.equal(initHcm.regDead, "47977");
  assert.equal(initHcm.natAlive, "");
  assert.equal(initHcm.natDead, "");
  assert.equal(initHcm.regDate, T);
  assert.equal(initHcm.natDate, T);
  assert.equal(initHcm.datasets.length, 2, "Before national input, only KVPN + TP.HCM drawn");

  const d5 = shiftIsoDate(T, -5);
  const d5Vi = isoToVi(d5);
  const d120 = shiftIsoDate(T, -120);
  const d120Vi = isoToVi(d120);
  const expectedNoteHcm = `Tỉnh tính tại ${TVi}; khu vực tại ${d5Vi} (lệch 5 ngày); cả nước tại ${d120Vi} (lệch 120 ngày)`;
  const expectedWarnNat = "Số tham chiếu cả nước cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo";

  await setInput("natAlive", "250000");
  await setInput("natDead", "110000");
  await setInput("kvpnDate", d5);
  await setInput("natDate", d120);
  await wait("vẽ đủ 3 cột TP.HCM", async () => {
    const st = await inspectKvpn();
    return st.datasets.length === 3 ? st : null;
  }, 5000).catch(async (err) => {
    const st = await inspectKvpn();
    console.error("DEBUG hcmLight:", JSON.stringify(st), "errors:", errors);
    throw err;
  });

  const hcmLight = await inspectKvpn();
  assert.equal(hcmLight.datasets.length, 3, "TP.HCM full 3 columns");
  assert.deepEqual(
    hcmLight.datasets.map((d) => d.label),
    ["Cả nước", "KVPN (Pasteur TP.HCM · 8 tỉnh)", "TP. Hồ Chí Minh (theo bộ lọc)"],
  );
  assert.equal(hcmLight.periodNote, expectedNoteHcm);
  assert.equal(hcmLight.warnNote, expectedWarnNat);
  const shotHcmLight = await captureCard("tinh-hcm-3col-light.png");

  // Dark mode for TP.HCM 3 cols
  await page(() => window.HEADTheme?.setMode("dark"));
  await pause(400);
  const hcmDark = await inspectKvpn();
  assert.equal(hcmDark.datasets.length, 3);
  assert.notEqual(hcmDark.datasets[1].color, hcmLight.datasets[1].color, "Dark mode must use dark theme region bar color");
  assert.notEqual(hcmDark.warnBg, hcmLight.warnBg, "Dark mode must use dark warn-bg variable");
  const shotHcmDark = await captureCard("tinh-hcm-3col-dark.png");

  // Verify ALL 4 exports WHILE IN DARK MODE (proves light-lock + 3-col structure + labels + date/warn notes)
  const waitDownload = async (label, beforeCount) => {
    await wait(label, () => downloads.length > beforeCount && fs.existsSync(downloads[downloads.length - 1].path));
    return downloads[downloads.length - 1];
  };

  // 1) Excel biểu đồ
  let cnt = downloads.length;
  await page(() => document.getElementById("chartExcelBtn").click());
  const chartXlsx = await waitDownload("xuất Excel biểu đồ", cnt);
  const chartZip = readZipEntries(fs.readFileSync(chartXlsx.path));
  const chartXmlAll = [...chartZip.entries()]
    .filter(([k]) => k.endsWith(".xml"))
    .map(([, v]) => v.toString("utf8"))
    .join("\n");
  assert.ok(chartXmlAll.includes(expectedNoteHcm), "Excel biểu đồ must include per-level date note");
  assert.ok(chartXmlAll.includes(expectedWarnNat), "Excel biểu đồ must include >90d warning naming cả nước");
  assert.ok(chartXmlAll.includes("KVPN (Pasteur TP.HCM · 8 tỉnh)"), "Excel biểu đồ must include region series label");
  assert.ok(chartXmlAll.includes("% cả nước"), "Excel biểu đồ must include % cả nước custom bar label");
  assert.ok(chartXmlAll.includes("% khu vực"), "Excel biểu đồ must include % khu vực custom bar label");
  assert.ok(chartXmlAll.includes("157F8C"), "Excel biểu đồ exported in dark mode must lock light region color #157F8C");

  // 2) PPTX
  cnt = downloads.length;
  await page(() => document.getElementById("pptBtn").click());
  const pptxFile = await waitDownload("xuất PPTX", cnt);
  const pptZip = readZipEntries(fs.readFileSync(pptxFile.path));
  const pptXmlAll = [...pptZip.entries()]
    .filter(([k]) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .map(([, v]) => v.toString("utf8"))
    .join("\n");
  assert.ok(pptXmlAll.includes("Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước"), "PPTX must include new card title");
  assert.ok(pptXmlAll.includes(expectedNoteHcm), "PPTX must include per-level date note");
  assert.ok(pptXmlAll.includes(expectedWarnNat), "PPTX must include >90d warning naming cả nước");

  // 3) Excel báo cáo (Bo loc)
  cnt = downloads.length;
  await page(() => document.getElementById("excelBtn").click());
  const reportXlsx = await waitDownload("xuất Excel báo cáo", cnt);
  const repZip = readZipEntries(fs.readFileSync(reportXlsx.path));
  const repXmlAll = [...repZip.entries()]
    .filter(([k]) => k.endsWith(".xml"))
    .map(([, v]) => v.toString("utf8"))
    .join("\n");
  assert.ok(repXmlAll.includes(expectedNoteHcm), "Excel báo cáo Bo loc must include per-level date note");
  assert.ok(repXmlAll.includes(expectedWarnNat), "Excel báo cáo Bo loc must include >90d warning");
  assert.ok(repXmlAll.includes("Số đối chiếu — Cả nước"), "Excel báo cáo Bo loc must list Cả nước reference");
  assert.ok(repXmlAll.includes("Số đối chiếu — KVPN (Pasteur TP.HCM · 8 tỉnh)"), "Excel báo cáo Bo loc must list KVPN reference");

  // 4) HTML xuất
  await page(() => document.getElementById("embedBtn").click());
  await pause(200);
  await page(() => document.getElementById("embedMake").click());
  await wait("tạo HTML xuất", () => page(() => !document.getElementById("embedSave").disabled));
  cnt = downloads.length;
  await page(() => document.getElementById("embedSave").click());
  const htmlExport = await waitDownload("lưu HTML xuất", cnt);
  const htmlContent = fs.readFileSync(htmlExport.path, "utf8");
  const gzMatch = htmlContent.match(/<script[^>]*class="hivx-gz"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(gzMatch, "HTML xuất must contain hivx-gz payload");
  const jsonPayload = JSON.parse(zlib.gunzipSync(Buffer.from(gzMatch[1].trim(), "base64")).toString("utf8"));
  assert.equal(jsonPayload.kvpn.mode, "TINH");
  assert.equal(jsonPayload.kvpn.national.hasData, true);
  assert.equal(jsonPayload.kvpn.region.hasData, true);
  assert.equal(jsonPayload.kvpn.periodNote, expectedNoteHcm);
  assert.equal(jsonPayload.kvpn.warnNote, expectedWarnNat);
  assert.ok(htmlContent.includes("hx-wnote"), "HTML xuất must render warnNote");
  assert.ok(htmlContent.includes("#157f8c"), "HTML xuất must keep light-locked region color");
  await page(() => document.getElementById("embedClose")?.click());
  await pause(200);

  // =========================================================================
  // Case 2: Hà Nội (01) — Chỉ nhập khu vực (lệch 10 ngày), sáng & tối
  // =========================================================================
  const northB64 = buildNorthernSampleBase64();
  await page(() => window.HEADTheme?.setMode("light"));
  await selectWelcomeTier("TINH", "01", true);
  await loadWorkbookBase64(northB64, "HIV_INFO_DATA_mienbac_mau.xlsx");

  const initHn = await inspectKvpn();
  assert.equal(initHn.title, "Số HIV còn sống, tử vong: Tỉnh so với khu vực và cả nước");
  assert.equal(initHn.regLevelLabel, "Khu vực miền Bắc (VSDT TW · 18 tỉnh)");
  assert.equal(initHn.regAlive, "", "Hà Nội region inputs must start blank");
  assert.equal(initHn.regDead, "");
  assert.equal(initHn.natAlive, "");
  assert.equal(initHn.natDead, "");
  assert.equal(initHn.cnote, "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh");

  const d10 = shiftIsoDate(T, -10);
  const d10Vi = isoToVi(d10);
  await setInput("kvpnAlive", "85000");
  await setInput("kvpnDead", "25000");
  await setInput("kvpnDate", d10);
  await wait("vẽ 2 cột Hà Nội (chỉ khu vực)", async () => {
    const st = await inspectKvpn();
    return st.datasets.length === 2 ? st : null;
  }, 10_000);

  const hnLight = await inspectKvpn();
  assert.equal(hnLight.datasets.length, 2, "Hà Nội region-only must hide national and draw 2 columns");
  assert.deepEqual(
    hnLight.datasets.map((d) => d.label),
    ["Khu vực miền Bắc (VSDT TW · 18 tỉnh)", "Hà Nội (theo bộ lọc)"],
  );
  assert.equal(hnLight.periodNote, `Tỉnh tính tại ${TVi}; khu vực tại ${d10Vi} (lệch 10 ngày)`);
  assert.equal(hnLight.warnNote, "");
  const shotHnLight = await captureCard("tinh-hanoi-regonly-light.png");

  await page(() => window.HEADTheme?.setMode("dark"));
  await pause(400);
  const hnDark = await inspectKvpn();
  assert.equal(hnDark.datasets.length, 2);
  const shotHnDark = await captureCard("tinh-hanoi-regonly-dark.png");

  // =========================================================================
  // Case 3: Tuyến Viện VSDT TW (NIHE) — 2 cột Cả nước -> Khu vực, sáng & tối
  // =========================================================================
  await page(() => window.HEADTheme?.setMode("light"));
  await selectWelcomeTier("VIEN", "NIHE", true);
  await loadWorkbookBase64(northB64, "HIV_INFO_DATA_mienbac_mau.xlsx");

  const initNihe = await inspectKvpn();
  assert.equal(initNihe.title, "Số HIV còn sống, tử vong: Khu vực so với cả nước");
  assert.equal(initNihe.natRowHidden, false);
  assert.equal(initNihe.regRowHidden, true, "VIEN must hide regional input row");
  assert.equal(initNihe.cnote, "Nhập số còn sống và số tử vong của cả nước để so sánh");

  await setInput("natAlive", "250000");
  await setInput("natDead", "110000");
  await setInput("natDate", d5);
  await wait("vẽ 2 cột Viện VSDT TW", async () => {
    const st = await inspectKvpn();
    return st.datasets.length === 2 ? st : null;
  }, 10_000);

  const niheLight = await inspectKvpn();
  assert.equal(niheLight.datasets.length, 2, "VIEN NIHE must draw 2 columns");
  assert.deepEqual(
    niheLight.datasets.map((d) => d.label),
    ["Cả nước", "Khu vực miền Bắc (VSDT TW · 18 tỉnh)"],
  );
  assert.equal(niheLight.periodNote, `Khu vực tính tại ${TVi}; cả nước tại ${d5Vi} (lệch 5 ngày)`);
  assert.equal(niheLight.warnNote, "");
  const shotNiheLight = await captureCard("vien-nihe-2col-light.png");

  await page(() => window.HEADTheme?.setMode("dark"));
  await pause(400);
  const niheDark = await inspectKvpn();
  assert.equal(niheDark.datasets.length, 2);
  const shotNiheDark = await captureCard("vien-nihe-2col-dark.png");

  assert.equal(errors.length, 0, "Unexpected runtime errors: " + errors.join("; "));

  const summary = {
    cutoffIso: T,
    cutoffVi: TVi,
    cases: {
      hcm3ColLight: { ...hcmLight, screenshot: path.relative(root, shotHcmLight) },
      hcm3ColDark: { ...hcmDark, screenshot: path.relative(root, shotHcmDark) },
      hanoiRegOnlyLight: { ...hnLight, screenshot: path.relative(root, shotHnLight) },
      hanoiRegOnlyDark: { ...hnDark, screenshot: path.relative(root, shotHnDark) },
      vienNihe2ColLight: { ...niheLight, screenshot: path.relative(root, shotNiheLight) },
      vienNihe2ColDark: { ...niheDark, screenshot: path.relative(root, shotNiheDark) },
    },
    exportsDarkModeLightLocked: {
      chartXlsx: path.relative(root, chartXlsx.path),
      pptx: path.relative(root, pptxFile.path),
      reportXlsx: path.relative(root, reportXlsx.path),
      html: path.relative(root, htmlExport.path),
    },
  };
  fs.writeFileSync(path.join(output, "report.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log("PASS e2e-compare3:", JSON.stringify({ cutoff: TVi, screenshots: 6, exportsVerified: 4 }));
  app.quit();
}

if (process.argv.includes("--electron-child")) {
  runElectron().catch((err) => {
    console.error("FAIL e2e-compare3:", err);
    process.exit(1);
  });
} else {
  launch();
}
