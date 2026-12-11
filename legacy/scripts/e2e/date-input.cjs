"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const dataFile = path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");
const hmedFile = path.join(root, "testdata", "HMED_xoa_dinh_danh.xlsx");
const output = path.join(root, "out", "e2e-date-input");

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
    console.error("Hết 180 giây chờ kiểm thử e2e date-input.");
    process.exitCode = 124;
    child.kill();
  }, 180_000);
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
  const { app } = require("electron");
  const build = path.join(root, "out", "HEAD");
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  assert.ok(fs.existsSync(dataFile), "Missing test data: " + dataFile);
  fs.mkdirSync(output, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-date-input-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const errors = [];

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

  // Check locale and Intl formatting in renderer & main
  const mainLocale = app.getLocale();
  const localeInfo = await page(() => ({
    language: navigator.language,
    languages: Array.from(navigator.languages || []),
    docLang: document.documentElement.lang,
    numDefault: (1234567).toLocaleString(),
    numVi: (1234567).toLocaleString("vi-VN"),
    numIntlVi: new Intl.NumberFormat("vi-VN").format(1234567),
    decVi: (12.5).toLocaleString("vi-VN", { maximumFractionDigits: 1 }),
    dateDefault: new Date(2026, 7, 28).toLocaleDateString(),
    dateVi: new Date(2026, 7, 28).toLocaleDateString("vi-VN"),
  }));

  console.log("LOCALE_INFO:", JSON.stringify({ mainLocale, ...localeInfo }));
  assert.equal(mainLocale, "vi", "app.getLocale() must be 'vi'");
  assert.ok(
    localeInfo.language === "vi" || localeInfo.language.startsWith("vi-"),
    "navigator.language must be Vietnamese (vi), got: " + localeInfo.language,
  );
  assert.equal(localeInfo.numDefault, "1.234.567", "Default toLocaleString() must use Vietnamese dot separator");
  assert.equal(localeInfo.numVi, "1.234.567", "toLocaleString('vi-VN') must use dot separator");
  assert.equal(localeInfo.numIntlVi, "1.234.567", "Intl.NumberFormat('vi-VN') must use dot separator");
  assert.equal(localeInfo.decVi, "12,5", "Vietnamese decimal must use comma separator");

  // Select TINH (TP.HCM 79) and load sample file
  await page(() => {
    window.HEADTheme?.setMode("light");
    const card = document.querySelector('#wlcTierCards [data-tier="TINH"]');
    card.click();
    const sel = document.getElementById("wlcProvinceSelect");
    sel.value = "79";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    (document.getElementById("wlcEnterBtn") || document.getElementById("wlcSkipBtn"))?.click();
  });
  await wait("đóng màn hình chào", () => page(() => Boolean(document.getElementById("headWelcome")?.hidden)));

  const b64 = fs.readFileSync(dataFile).toString("base64");
  await page((payload, name) => {
    const dt = new DataTransfer();
    const bytes = Uint8Array.from(atob(payload), (ch) => ch.charCodeAt(0));
    dt.items.add(new File([bytes], name));
    const input = document.getElementById("file");
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, b64, path.basename(dataFile));
  await wait("nút Phân tích bật", () => page(() => !document.getElementById("analyze").disabled));
  await page(() => document.getElementById("analyze").click());
  await wait("hoàn tất phân tích", () =>
    page(() => {
      const total = document.getElementById("total")?.textContent.trim();
      return Boolean(total && total !== "–");
    }),
  );
  await pause(400);

  // Verify KPI number formatting in rendered DOM uses Vietnamese dot separator
  const totalText = await page(() => document.getElementById("total")?.textContent.trim() || "");
  assert.ok(/^\d{1,3}(\.\d{3})*$/.test(totalText), "KPI #total should use Vietnamese dot formatting, got: " + totalText);

  // Helper to crop screenshot around a visible selector
  const captureElement = async (selector, filename, pad = 24) => {
    const box = await page((sel, p) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error("Missing element for capture: " + sel);
      const r0 = el.getBoundingClientRect();
      if (r0.width === 0 || r0.height === 0) {
        throw new Error("Element not visible for capture: " + sel);
      }
      const tabsH = document.getElementById("tabs")?.getBoundingClientRect().height || 0;
      const top = r0.top + window.scrollY - tabsH - 24;
      window.scrollTo(0, Math.max(0, top));
      return new Promise((resolve) =>
        setTimeout(() => {
          const r = el.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;
          resolve({
            x: Math.max(0, Math.floor(r.left) - p),
            y: Math.max(0, Math.floor(r.top) - p),
            width: Math.ceil(r.width) + p * 2,
            height: Math.ceil(r.height) + p * 2,
            dpr,
          });
        }, 150),
      );
    }, selector, pad);
    await pause(300);
    let full = await win.webContents.capturePage();
    for (let i = 0; full.isEmpty() && i < 8; i++) {
      if (!win.isVisible()) win.showInactive();
      win.webContents.invalidate();
      await pause(350);
      full = await win.webContents.capturePage();
    }
    assert.ok(!full.isEmpty(), "Empty capture: " + filename);
    const sz = full.getSize();
    const scale = box.dpr && sz.width > Math.round(1400 * (box.dpr > 1 ? 1.1 : 10)) ? box.dpr : 1;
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

  // Set unmistakable date 2026-08-28 on cutoff & ref dates so dd/mm/yyyy (28/08/2026) vs mm/dd/yyyy (08/28/2026) is visually clear
  const testDate = "2026-08-28";
  const setVal = async (id, val) => {
    await page((elId, v) => {
      const el = document.getElementById(elId);
      if (!el) throw new Error("Missing #" + elId);
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, id, val);
  };

  await setVal("cutoffInput", testDate);
  await setVal("natDate", "2026-08-28");
  await setVal("kvpnDate", "2026-08-23");
  await pause(350);

  // Inspect values & valueAsDate
  const dashDates = await page(() => {
    const read = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const d = el.valueAsDate;
      return {
        id,
        type: el.type,
        value: el.value,
        isoFromValueAsDate: d ? d.toISOString().slice(0, 10) : null,
      };
    };
    return {
      cutoffInput: read("cutoffInput"),
      natDate: read("natDate"),
      kvpnDate: read("kvpnDate"),
    };
  });
  console.log("DASH_DATES:", JSON.stringify(dashDates));
  assert.equal(dashDates.cutoffInput.value, testDate);
  assert.equal(dashDates.cutoffInput.isoFromValueAsDate, testDate);
  assert.equal(dashDates.natDate.value, "2026-08-28");
  assert.equal(dashDates.natDate.isoFromValueAsDate, "2026-08-28");
  assert.equal(dashDates.kvpnDate.value, "2026-08-23");
  assert.equal(dashDates.kvpnDate.isoFromValueAsDate, "2026-08-23");

  const screenshots = [];
  screenshots.push(await captureElement("#cutoffInput", "01-dash-cutoff.png", 36));
  screenshots.push(await captureElement("#natInputs", "02-refdate-nat.png", 20));
  screenshots.push(await captureElement("#kvpnInputs", "03-refdate-kvpn.png", 20));

  // Check PHCR month input (longest Vietnamese month: Tháng Mười Hai 2026)
  const phcrMonthId = await page(() => {
    const det = document.querySelector("details.phcrBox");
    if (det) det.open = true;
    const inp = document.querySelector('input[type="month"][data-phcr="evalMonth"]');
    return inp ? inp.id : null;
  });
  let phcrVal = null;
  if (phcrMonthId) {
    await setVal(phcrMonthId, "2026-12");
    await pause(250);
    phcrVal = await page((id) => {
      const el = document.getElementById(id);
      const d = el.valueAsDate;
      return { id, type: el.type, value: el.value, isoFromValueAsDate: d ? d.toISOString().slice(0, 10) : null };
    }, phcrMonthId);
    console.log("PHCR_MONTH:", JSON.stringify(phcrVal));
    assert.equal(phcrVal.value, "2026-12");
    assert.equal(phcrVal.isoFromValueAsDate, "2026-12-01");
    screenshots.push(await captureElement("#" + phcrMonthId, "04-phcr-month.png", 44));
  }

  // Switch to tab CHẤT LƯỢNG DỮ LIỆU and capture qualityMapCutoff
  await page(() => {
    document.querySelector('#tabs .tab[data-tab="quality"]')?.click();
  });
  await pause(350);
  await setVal("qualityMapCutoff", testDate);
  await pause(250);
  const qualityDate = await page(() => {
    const el = document.getElementById("qualityMapCutoff");
    const d = el?.valueAsDate;
    return { id: el?.id, type: el?.type, value: el?.value, isoFromValueAsDate: d ? d.toISOString().slice(0, 10) : null };
  });
  console.log("QUALITY_DATE:", JSON.stringify(qualityDate));
  assert.equal(qualityDate.value, testDate);
  assert.equal(qualityDate.isoFromValueAsDate, testDate);
  screenshots.push(await captureElement("#qualityMapCutoff", "05-quality-cutoff.png", 40));

  // Switch to HMED tab, load sample HMED file, and capture date inputs
  let hmedDates = null;
  const hasHmedTab = await page(() => Boolean(document.querySelector('#tabs .tab[data-tab="hmed"]')));
  if (hasHmedTab && fs.existsSync(hmedFile)) {
    await page(() => document.querySelector('#tabs .tab[data-tab="hmed"]')?.click());
    await pause(300);
    const hmedB64 = fs.readFileSync(hmedFile).toString("base64");
    await page((payload, name) => {
      const dt = new DataTransfer();
      const bytes = Uint8Array.from(atob(payload), (ch) => ch.charCodeAt(0));
      dt.items.add(new File([bytes], name));
      const input = document.getElementById("hmedFileInput");
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, hmedB64, path.basename(hmedFile));
    await wait("tải dữ liệu HMED", () =>
      page(() => {
        const ws = document.getElementById("hmedWorkspace");
        const kpi = document.getElementById("hmedKpiTotal")?.textContent.trim();
        return Boolean(ws && !ws.hidden && kpi && kpi !== "–");
      }),
    );
    await pause(300);
    await setVal("hmed_fArvFrom", "2026-01-15");
    await setVal("hmed_fArvTo", testDate);
    await pause(250);
    hmedDates = await page(() => {
      const read = (id) => {
        const el = document.getElementById(id);
        return el ? { id, type: el.type, value: el.value, isoFromValueAsDate: el.valueAsDate?.toISOString().slice(0, 10) || null } : null;
      };
      return [read("hmed_fArvFrom"), read("hmed_fArvTo")];
    });
    console.log("HMED_DATES:", JSON.stringify(hmedDates));
    assert.equal(hmedDates[0].value, "2026-01-15");
    assert.equal(hmedDates[1].value, testDate);
    screenshots.push(await captureElement(".hmed-date-inputs", "06-hmed-dates.png", 24));
  }

  // Switch to Linkage tab and capture lk-cutoff
  let lkDate = null;
  const hasLinkTab = await page(() => Boolean(document.querySelector('#tabs .tab[data-tab="linkage"]')));
  if (hasLinkTab) {
    await page(() => document.querySelector('#tabs .tab[data-tab="linkage"]')?.click());
    await pause(300);
    await setVal("lk-cutoff", testDate);
    await pause(250);
    lkDate = await page(() => {
      const el = document.getElementById("lk-cutoff");
      return el ? { id: el.id, type: el.type, value: el.value, isoFromValueAsDate: el.valueAsDate?.toISOString().slice(0, 10) || null } : null;
    });
    console.log("LINKAGE_DATE:", JSON.stringify(lkDate));
    assert.equal(lkDate.value, testDate);
    assert.equal(lkDate.isoFromValueAsDate, testDate);
    screenshots.push(await captureElement("#lk-cutoff", "07-linkage-cutoff.png", 36));
  }

  assert.equal(errors.length, 0, "Unexpected runtime errors: " + errors.join("; "));
  const report = {
    mainLocale,
    localeInfo,
    totalKpiText: totalText,
    dashDates,
    phcrMonth: phcrVal,
    qualityDate,
    hmedDates,
    linkageDate: lkDate,
    screenshots: screenshots.map((p) => path.relative(root, p)),
  };
  fs.writeFileSync(path.join(output, "report.json"), JSON.stringify(report, null, 2), "utf8");
  console.log("PASS e2e-date-input:", JSON.stringify({ mainLocale, language: localeInfo.language, screenshots: screenshots.length }));
  app.quit();
}

if (process.argv.includes("--electron-child")) {
  runElectron().catch((err) => {
    console.error("FAIL e2e-date-input:", err);
    process.exit(1);
  });
} else {
  launch();
}
