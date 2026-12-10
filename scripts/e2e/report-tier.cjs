"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const XLSX = require("../../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "../..");
const defaultData = fs.existsSync(path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx"))
  ? path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx")
  : path.resolve(root, "..", "HIV_INFO_DATA_mau.xlsx");
const samplesDir = path.join(root, "out", "report-tier-samples");

function findElectron() {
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
  const exe = candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  assert.ok(exe, "Không tìm thấy electron.exe");
  return exe;
}

function runTierChild(electronExe, tierId) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.ELECTRON_DISABLE_SANDBOX;
    const child = spawn(electronExe, [__filename, "--run-tier=" + tierId], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Timeout 180s cho tuyến ${tierId}`));
    }, 180_000);
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`E2E report-tier tuyến ${tierId} thất bại (exit ${code})`));
    });
  });
}

async function launchAll() {
  const exe = findElectron();
  fs.mkdirSync(samplesDir, { recursive: true });
  const requested = process.argv
    .slice(2)
    .filter((a) => !a.startsWith("--"))
    .map((a) => a.toUpperCase());
  const tiers = requested.length ? requested : ["XA", "TINH", "VIEN", "TW"];
  for (const t of tiers) {
    assert.ok(["XA", "TINH", "VIEN", "TW"].includes(t), "Tuyến không hợp lệ: " + t);
    console.log(`[e2e:report-tier] === Chạy kiểm thử tuyến ${t} ===`);
    await runTierChild(exe, t);
  }
  const savedSamples = fs.readdirSync(samplesDir).filter((f) => f.endsWith(".docx"));
  console.log(`[e2e:report-tier] PASS tất cả tuyến (${tiers.join(", ")}). Mẫu .docx: ${savedSamples.join(", ")}`);
}

function unzipBuffer(buf) {
  const out = {};
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, "Invalid ZIP");
  const cdCount = buf.readUInt16LE(eocdOffset + 10);
  let pos = buf.readUInt32LE(eocdOffset + 16);
  for (let i = 0; i < cdCount; i++) {
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    out[name] = method === 0 ? raw : zlib.inflateRawSync(raw);
  }
  return out;
}

function decodeXmlEntities(s) {
  return String(s || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractDocxText(docXml) {
  return [...docXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => decodeXmlEntities(m[1]))
    .join(" ");
}

const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const ENGLISH_MONTH_RE = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/i;

function verifyDocxChartsAndViDates(docxParts, tierId, minCharts) {
  const names = Object.keys(docxParts);
  const chartParts = names.filter((n) => /^word\/charts\/chart\d+\.xml$/.test(n)).sort();
  assert.ok(chartParts.length >= minCharts, `${tierId} DOCX cần >= ${minCharts} biểu đồ DrawingML, thực tế ${chartParts.length}`);
  const mediaParts = names.filter((n) => n.startsWith("word/media/"));
  assert.equal(mediaParts.length, 0, `${tierId} DOCX không được có ảnh trong word/media/`);
  const docText = extractDocxText(docxParts["word/document.xml"].toString("utf8"));
  assert.ok(!ISO_DATE_RE.test(docText), `${tierId} DOCX còn ngày dạng ISO yyyy-mm-dd`);
  assert.ok(!ENGLISH_MONTH_RE.test(docText), `${tierId} DOCX còn tên tháng tiếng Anh`);
  assert.ok(!/\bQ[1-4]\/\d{4}\b/.test(docText), `${tierId} DOCX còn nhãn Qn/YYYY thay vì Quý n/YYYY`);
  for (let i = 1; i <= chartParts.length; i++) {
    const cXml = docxParts[`word/charts/chart${i}.xml`].toString("utf8");
    assert.ok(!cXml.includes("majorGridlines") && !cXml.includes("minorGridlines"), `${tierId} DOCX chart${i}.xml không được có gridline`);
    assert.ok(cXml.includes("Times New Roman"), `${tierId} DOCX chart${i}.xml thiếu Times New Roman`);
    const dLblsBlocks = [...cXml.matchAll(/<c:dLbls>([\s\S]*?)<\/c:dLbls>/g)];
    assert.ok(dLblsBlocks.length >= 1, `${tierId} DOCX chart${i}.xml thiếu c:dLbls`);
    for (const [, blk] of dLblsBlocks) {
      assert.match(blk, /<c:numFmt formatCode="[^"]+;;" sourceLinked="0"\/>/, `${tierId} DOCX chart${i}.xml nhãn phải ẩn số 0`);
    }
    const embPath = `word/embeddings/Microsoft_Excel_Worksheet${i}.xlsx`;
    assert.ok(docxParts[embPath], `${tierId} DOCX thiếu workbook nhúng ${embPath}`);
    const embWb = XLSX.read(docxParts[embPath], { type: "buffer" });
    assert.ok(embWb.SheetNames.includes("Sheet1"), `${tierId} DOCX ${embPath} thiếu Sheet1`);
  }
  return chartParts.length;
}

function verifyXlsxChartsAndViDates(xlsxBuf, tierId, minCharts) {
  const parts = unzipBuffer(xlsxBuf);
  const chartParts = Object.keys(parts).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n));
  assert.ok(chartParts.length >= minCharts, `${tierId} XLSX cần >= ${minCharts} biểu đồ gốc, thực tế ${chartParts.length}`);
  const sheet1Xml = parts["xl/worksheets/sheet1.xml"].toString("utf8");
  assert.ok(sheet1Xml.includes('showGridLines="0"'), `${tierId} XLSX sheet báo cáo phải tắt gridline`);
  for (const cp of chartParts) {
    const cXml = parts[cp].toString("utf8");
    assert.ok(!cXml.includes("majorGridlines") && !cXml.includes("minorGridlines"), `${tierId} XLSX ${cp} không được có gridline`);
    const dLblsBlocks = [...cXml.matchAll(/<c:dLbls>([\s\S]*?)<\/c:dLbls>/g)];
    assert.ok(dLblsBlocks.length >= 1, `${tierId} XLSX ${cp} thiếu c:dLbls`);
    for (const [, blk] of dLblsBlocks) {
      assert.match(blk, /<c:numFmt formatCode="[^"]+;;" sourceLinked="0"\/>/, `${tierId} XLSX ${cp} nhãn phải ẩn số 0`);
    }
  }
  const wb = XLSX.read(xlsxBuf, { type: "buffer", cellDates: true, cellNF: true });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const dateCells = Object.entries(firstSheet)
    .filter(([k, c]) => k[0] !== "!" && c && c.t === "d")
    .map(([, c]) => c);
  assert.ok(dateCells.length >= 1, `${tierId} XLSX sheet báo cáo cần có ô ngày thật`);
  for (const c of dateCells) {
    assert.equal(c.z, "dd/mm/yyyy", `${tierId} XLSX ô ngày phải có z="dd/mm/yyyy", nhận "${c.z}"`);
  }
  return wb;
}

function verifyExcelHasViDateCells(xlsxPath, label, { requireDateOnly = true } = {}) {
  const wb = XLSX.read(fs.readFileSync(xlsxPath), { type: "buffer", cellDates: true, cellNF: true });
  let dateOnlyCount = 0;
  let dateTimeCount = 0;
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    for (const [ref, cell] of Object.entries(ws)) {
      if (ref[0] === "!" || !cell) continue;
      if (cell.t === "d") {
        assert.ok(!/m\/d\/yy/i.test(cell.z || ""), `${label} [${name}!${ref}]: dùng định dạng Mỹ ${cell.z}`);
        if (cell.z === "dd/mm/yyyy") dateOnlyCount++;
        else if (cell.z === "dd/mm/yyyy hh:mm") dateTimeCount++;
        else assert.fail(`${label} [${name}!${ref}]: định dạng ngày không chuẩn VN: ${cell.z}`);
      }
    }
  }
  if (requireDateOnly) {
    assert.ok(dateOnlyCount >= 1, `${label}: không tìm thấy ô ngày kiểu Date có z="dd/mm/yyyy"`);
  }
  return { dateOnlyCount, dateTimeCount, sheets: wb.SheetNames.length };
}

function parseViInt(str) {
  const digits = String(str || "").replace(/[^\d-]/g, "");
  return Number(digits);
}

async function runSingleTierInElectron(tierId) {
  const { app, dialog } = require("electron");
  const buildDir = path.join(root, "out", "HEAD");
  const dashboardUrl = pathToFileURL(path.join(buildDir, "dashboard.html")).href;
  const exportDir = path.join(root, "out", "e2e-report-tier", tierId);
  fs.mkdirSync(exportDir, { recursive: true });
  fs.mkdirSync(samplesDir, { recursive: true });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-rt-" + tierId + "-"));
  app.setAppPath(buildDir);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const savedFiles = [];
  const errors = [];

  dialog.showSaveDialog = async (options) => {
    const filename = path.basename(options?.defaultPath || "report.bin");
    const target = path.join(exportDir, filename);
    fs.rmSync(target, { force: true });
    savedFiles.push({ filename, path: target });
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
        errors.push("Console/CSP: " + msg);
      }
    });
  });

  const pause = (ms = 200) => new Promise((r) => setTimeout(r, ms));
  const page = (fn, ...args) =>
    win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
  async function waitFor(label, probe, timeoutMs = 60_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const val = await probe();
      if (val) return val;
      await pause(180);
    }
    throw new Error("Hết thời gian chờ: " + label);
  }

  try {
    require(path.join(buildDir, "main.js"));

    await waitFor("Dashboard loaded", async () => {
      if (!win || win.webContents.getURL() !== dashboardUrl || win.webContents.isLoadingMainFrame()) return false;
      return page(() => typeof document.querySelector("input#file")?.onchange === "function");
    });

    // Select tier on welcome screen
    if (tierId === "TINH" || tierId === "XA") {
      await waitFor("Provinces loaded", () =>
        page(() => (document.querySelectorAll("#wlcProvinceSelect option").length || 0) > 1),
      );
    }
    await page((tId) => {
      const card = document.querySelector('#wlcTierCards [data-tier="' + tId + '"]');
      if (!card) throw new Error("Missing tier card: " + tId);
      card.click();
      if (tId === "TINH" || tId === "XA") {
        const sel = document.getElementById("wlcProvinceSelect");
        const opt = [...sel.options].find((o) => o.value === "79" || /hồ chí minh/i.test(o.textContent));
        if (!opt) throw new Error("Missing province 79");
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (tId === "VIEN") {
        const sel = document.getElementById("wlcInstituteSelect");
        const opt = [...sel.options].find((o) => o.value === "IPHCM");
        if (!opt) throw new Error("Missing institute IPHCM");
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (tId !== "XA") {
        const startBtn = document.getElementById("wlcStartBtn") || document.getElementById("wlcEnterBtn");
        if (!startBtn) throw new Error("Missing welcome start button");
        startBtn.click();
      }
    }, tierId);

    if (tierId === "XA") {
      await waitFor("Communes loaded", () =>
        page(() => (document.querySelectorAll("#wlcCommuneSelect option").length || 0) > 1),
      );
      await page(() => {
        const sel = document.getElementById("wlcCommuneSelect");
        const opt = [...sel.options].find((o) => /cầu ông lãnh/i.test(o.textContent)) || sel.options[1];
        if (!opt) throw new Error("Missing commune option");
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        const startBtn = document.getElementById("wlcStartBtn") || document.getElementById("wlcEnterBtn");
        if (!startBtn) throw new Error("Missing welcome start button");
        startBtn.click();
      });
    }

    await waitFor("Welcome closed", () =>
      page(() => {
        const ov = document.getElementById("welcomeOverlay") || document.querySelector(".wlcOverlay");
        return !ov || !ov.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      }),
    );

    // Load sample data file
    const stat = fs.statSync(defaultData);
    const b64 = fs.readFileSync(defaultData).toString("base64");
    await page(
      (filename, lastModified, encoded) => {
        const input = document.querySelector("input#file");
        const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
        const dt = new DataTransfer();
        dt.items.add(new File([bytes], filename, { lastModified }));
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      path.basename(defaultData),
      Math.floor(stat.mtimeMs),
      b64,
    );

    await waitFor("Analyze enabled", () => page(() => document.querySelector("#analyze")?.disabled === false));
    await page(() => document.querySelector("#analyze").click());

    await waitFor("Analysis done", () =>
      page(() => {
        const totalTxt = document.getElementById("total")?.textContent.trim() || "";
        const st = document.getElementById("status")?.textContent || "";
        return totalTxt && totalTxt !== "—" && /Phân tích xong/.test(st);
      }),
    );

    // Collect on-screen KPIs and real PII tokens
    const screen = await page(() => {
      const recs = window.HEADBridge?.filterHivRecords?.() || [];
      const cols = window.HEADBridge?.getColumns?.() || {};
      const piiNames = new Set();
      const piiIds = new Set();
      for (const r of recs.slice(0, 200)) {
        const raw = r._raw || {};
        if (cols.name && raw[cols.name]) {
          const s = String(raw[cols.name]).trim();
          if (s.length >= 6) piiNames.add(s);
        }
        for (const k of ["cccd", "cmnd", "bhyt"]) {
          if (cols[k] && raw[cols[k]]) {
            const d = String(raw[cols[k]]).replace(/\D/g, "");
            if (d.length >= 9) piiIds.add(d);
          }
        }
      }
      return {
        total: document.getElementById("total")?.textContent.trim() || "",
        alive: document.getElementById("alive")?.textContent.trim() || "",
        dead: document.getElementById("dead")?.textContent.trim() || "",
        artPct: document.getElementById("artPct")?.textContent.trim() || "",
        artSub: document.getElementById("artSub")?.textContent.trim() || "",
        popRate: document.getElementById("popRate")?.textContent.trim() || "",
        piiNames: [...piiNames].slice(0, 30),
        piiIds: [...piiIds].slice(0, 30),
      };
    });

    const screenTotal = parseViInt(screen.total);
    const screenAlive = parseViInt(screen.alive);
    const screenDead = parseViInt(screen.dead);
    const artMatch = screen.artSub.match(/^([\d.\s]+)\s*\//);
    assert.ok(artMatch, `${tierId}: không đọc được số ARV từ artSub: ${screen.artSub}`);
    const screenArtN = parseViInt(artMatch[1]);
    const expectedArtDisplay = `${screenArtN.toLocaleString("vi-VN")} (${screen.artPct})`;

    // Switch to Report tab and check buttons
    await page(() => document.querySelector('.tab[data-tab="report"]').click());

    if (tierId === "XA") {
      await page(() => document.getElementById("xaWordBtn").click());
      const docxRec = await waitFor("XA DOCX written", () => {
        const rec = savedFiles.find((f) => f.filename.endsWith(".docx"));
        if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 4000) return rec;
        return null;
      });
      await page(() => document.getElementById("excelBtn").click());
      const xlsxRec = await waitFor("XA XLSX written", () => {
        const rec = savedFiles.find((f) => f.filename.endsWith(".xlsx"));
        if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 3000) return rec;
        return null;
      });
      const docxBuf = fs.readFileSync(docxRec.path);
      const docxParts = unzipBuffer(docxBuf);
      const chartCount = verifyDocxChartsAndViDates(docxParts, "XA", 1);
      const xaDocXml = docxParts["word/document.xml"].toString("utf8");
      const xaCoreXml = docxParts["docProps/core.xml"].toString("utf8");
      const xaHeadText = extractDocxText(xaDocXml.slice(0, xaDocXml.indexOf("I. Thông tin chung")));
      assert.ok(xaHeadText.includes("ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......"), "XA DOCX missing ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......");
      assert.ok(xaHeadText.includes("TRẠM Y TẾ XÃ/PHƯỜNG ......"), "XA DOCX missing TRẠM Y TẾ XÃ/PHƯỜNG ......");
      assert.ok(xaHeadText.includes("......, ngày ... tháng ... năm 20..."), "XA DOCX missing blank place/date");
      assert.ok(!/cầu ông lãnh|hồ chí minh/i.test(xaHeadText), "XA DOCX header must not contain local name");
      assert.ok(!/cầu ông lãnh|hồ chí minh/i.test(xaCoreXml), "XA DOCX core.xml must not contain local name");
      const xlsxBuf = fs.readFileSync(xlsxRec.path);
      const wb = verifyXlsxChartsAndViDates(xlsxBuf, "XA", 1);
      const sampleDest = path.join(samplesDir, docxRec.filename);
      fs.copyFileSync(docxRec.path, sampleDest);
      const auditPath = path.join(profile, "offline-audit.log");
      const blocked = fs.existsSync(auditPath)
        ? fs.readFileSync(auditPath, "utf8").split(/\r?\n/).filter(Boolean).length
        : 0;
      assert.equal(blocked, 0, `XA: phát hiện ${blocked} request mạng bị chặn`);
      assert.equal(errors.length, 0, `XA: lỗi runtime/CSP: ${errors.join("; ")}`);
      console.log(
        `[e2e:report-tier] PASS XA: total=${screenTotal}, alive=${screenAlive}, dead=${screenDead} | charts=${chartCount} | docx=${docxRec.filename} (${docxBuf.length}B), xlsx=${xlsxRec.filename} (${wb.SheetNames.length} sheets) -> sample: ${path.relative(root, sampleDest)}`,
      );
      app.exit(0);
      return;
    }

    // For TINH: check visible UI texts (KPI, tab Báo cáo, tab Chất lượng) have NO ISO dates yyyy-mm-dd,
    // and export Excel bộ bảng số (#excelBtn) + danh sách chất lượng (#qExportBtn) to check dd/mm/yyyy cells
    if (tierId === "TINH") {
      const uiTexts = await page(() => {
        const kpiText = (document.querySelector(".kpi")?.innerText || document.getElementById("exportDate")?.closest(".card, .grid, section")?.innerText || "");
        const reportText = document.getElementById("pane-report")?.innerText || document.querySelector('[data-pane="report"]')?.innerText || document.getElementById("reportTables")?.innerText || "";
        document.querySelector('.tab[data-tab="quality"]')?.click();
        const qualityText = document.getElementById("qualityContent")?.innerText || "";
        document.querySelector('.tab[data-tab="report"]')?.click();
        return { kpiText, reportText, qualityText, exportDateText: document.getElementById("exportDate")?.textContent?.trim() || "" };
      });
      assert.match(uiTexts.exportDateText, /^\d{2}\/\d{2}\/\d{4}$/, `TINH UI exportDate phải có dạng dd/mm/yyyy, nhận "${uiTexts.exportDateText}"`);
      for (const [paneName, txt] of [["KPI", uiTexts.kpiText], ["Báo cáo", uiTexts.reportText], ["Chất lượng", uiTexts.qualityText]]) {
        assert.ok(!ISO_DATE_RE.test(txt), `TINH UI [${paneName}] còn ngày dạng yyyy-mm-dd`);
      }

      // Export Excel bộ bảng số (#excelBtn)
      const beforeTableCount = savedFiles.length;
      await page(() => document.getElementById("excelBtn").click());
      const tablesXlsx = await waitFor("TINH Excel bộ bảng số written", () => {
        const rec = savedFiles.slice(beforeTableCount).find((f) => f.filename.startsWith("Bao_cao_HIV_") && f.filename.endsWith(".xlsx"));
        if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 3000) return rec;
        return null;
      });
      const tblDateStats = verifyExcelHasViDateCells(tablesXlsx.path, "TINH Excel bộ bảng số");

      // Export Excel danh sách chất lượng (#qListExportBtn on tab Báo cáo)
      const beforeQCount = savedFiles.length;
      await page(() => document.getElementById("qListExportBtn").click());
      const qualXlsx = await waitFor("TINH Excel danh sách chất lượng written", () => {
        const rec = savedFiles.slice(beforeQCount).find((f) => f.filename.startsWith("Danh_sach_chat_luong_") && f.filename.endsWith(".xlsx"));
        if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 3000) return rec;
        return null;
      });
      const qualDateStats = verifyExcelHasViDateCells(qualXlsx.path, "TINH Excel danh sách chất lượng");
      console.log(
        `[e2e:dates-vi] PASS TINH UI (0 ISO dates, exportDate=${uiTexts.exportDateText}) | Excel bộ bảng số (${tblDateStats.dateOnlyCount} ngày dd/mm/yyyy, ${tblDateStats.dateTimeCount} ngày giờ) | Excel chất lượng (${qualDateStats.dateOnlyCount} ngày dd/mm/yyyy, ${qualDateStats.dateTimeCount} ngày giờ)`,
      );
    }

    const btnCheck = await page(() => ({
      excelText: document.getElementById("excelBtn")?.textContent.trim(),
      wordVisible: !document.getElementById("tierWordBtn")?.hidden && !document.getElementById("tierWordBtn")?.disabled,
      wordText: document.getElementById("tierWordBtn")?.textContent.trim(),
      tierExcelVisible: !document.getElementById("tierExcelBtn")?.hidden && !document.getElementById("tierExcelBtn")?.disabled,
      tierExcelText: document.getElementById("tierExcelBtn")?.textContent.trim(),
      xaWordHidden: Boolean(document.getElementById("xaWordBtn")?.hidden),
    }));
    assert.equal(btnCheck.excelText, "Xuất Excel (bộ bảng số)", `${tierId}: nhãn nút Excel cũ phải đổi`);
    assert.equal(btnCheck.wordVisible, true, `${tierId}: thiếu nút Xuất báo cáo Word (.docx)`);
    assert.equal(btnCheck.wordText, "Xuất báo cáo Word (.docx)");
    assert.equal(btnCheck.tierExcelVisible, true, `${tierId}: thiếu nút Xuất báo cáo Excel`);
    assert.equal(btnCheck.tierExcelText, "Xuất báo cáo Excel");
    assert.equal(btnCheck.xaWordHidden, true, `${tierId}: nút xã phải ẩn`);

    // 1. Export Word via modal
    await page(() => document.getElementById("tierWordBtn").click());
    const modalDefaults = await waitFor("NĐ30 modal open (Word)", () =>
      page(() => {
        const m = document.getElementById("tierReportModal");
        if (!m || !m.classList.contains("on")) return null;
        return {
          parent: document.getElementById("trParentAgency").value,
          issuing: document.getElementById("trIssuingAgency").value,
          signer: document.getElementById("trSignerTitle").value,
        };
      }),
    );
    if (tierId === "TINH") {
      assert.equal(modalDefaults.parent, "SỞ Y TẾ ......", "TINH default parentAgency must use ......");
      assert.equal(modalDefaults.issuing, "TRUNG TÂM KIỂM SOÁT BỆNH TẬT");
      assert.equal(modalDefaults.signer, "GIÁM ĐỐC");
    } else if (tierId === "VIEN") {
      assert.equal(modalDefaults.parent, "BỘ Y TẾ");
      assert.ok(modalDefaults.issuing.includes("PASTEUR"), "VIEN default issuingAgency");
      assert.equal(modalDefaults.signer, "VIỆN TRƯỞNG");
    } else {
      assert.equal(modalDefaults.parent, "BỘ Y TẾ");
      assert.equal(modalDefaults.issuing, "CỤC PHÒNG BỆNH");
      assert.equal(modalDefaults.signer, "CỤC TRƯỞNG");
    }

    await page(() => document.getElementById("trModalConfirm").click());
    const docxRec = await waitFor("DOCX file written", () => {
      const rec = savedFiles.find((f) => f.filename.endsWith(".docx"));
      if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 4000) return rec;
      return null;
    });

    // 2. Export Excel via modal
    const beforeTierXlsx = savedFiles.length;
    await page(() => document.getElementById("tierExcelBtn").click());
    await waitFor("NĐ30 modal open (Excel)", () =>
      page(() => document.getElementById("tierReportModal")?.classList.contains("on")),
    );
    await page(() => document.getElementById("trModalConfirm").click());
    const xlsxRec = await waitFor("XLSX file written", () => {
      const rec = savedFiles.slice(beforeTierXlsx).find((f) => f.filename.endsWith(".xlsx"));
      if (rec && fs.existsSync(rec.path) && fs.statSync(rec.path).size > 3000) return rec;
      return null;
    });

    // Verify filename patterns
    const expectedRe =
      tierId === "TINH"
        ? /^Bao_cao_HIV_tuyen_tinh_\d{8}\./
        : tierId === "VIEN"
          ? /^Bao_cao_HIV_khu_vuc_IPHCM_\d{8}\./
          : /^Bao_cao_HIV_toan_quoc_\d{8}\./;
    assert.match(docxRec.filename, expectedRe, `${tierId}: tên file docx không đúng: ${docxRec.filename}`);
    assert.match(xlsxRec.filename, expectedRe, `${tierId}: tên file xlsx không đúng: ${xlsxRec.filename}`);

    // Validate DOCX content, native charts, Vietnamese dates & KPI parity
    const docxBuf = fs.readFileSync(docxRec.path);
    const docxParts = unzipBuffer(docxBuf);
    const minCharts = tierId === "VIEN" ? 1 : 2;
    const chartCount = verifyDocxChartsAndViDates(docxParts, tierId, minCharts);
    if (tierId === "TINH") {
      const cmpChartXml = docxParts["word/charts/chart1.xml"].toString("utf8");
      assert.ok(cmpChartXml.includes('<c:barDir val="bar"/>'), "TINH DOCX chart1 (so sánh) phải là thanh ngang %");
      assert.match(cmpChartXml, /<c:numFmt formatCode="0\.00?%;-0\.00?%;;" sourceLinked="0"\/>/, "TINH DOCX chart1 (so sánh) phải dùng nhãn % ẩn số 0");
    }
    const docXml = docxParts["word/document.xml"].toString("utf8");
    const coreXml = docxParts["docProps/core.xml"].toString("utf8");
    const docText = extractDocxText(docXml);
    const headText = extractDocxText(docXml.slice(0, docXml.indexOf("I. Thông tin chung")));
    assert.ok(headText.includes("......, ngày ... tháng ... năm 20..."), `${tierId} DOCX thiếu dòng địa danh-ngày ......`);
    assert.ok(!/hồ chí minh/i.test(coreXml), `${tierId} DOCX core.xml không được chứa tên địa phương`);
    if (tierId === "TINH") {
      assert.ok(headText.includes("SỞ Y TẾ ......"), "TINH DOCX thiếu SỞ Y TẾ ......");
      assert.ok(!/hồ chí minh/i.test(headText), "TINH DOCX phần thể thức không được chứa tên tỉnh");
    }
    assert.ok(docText.includes(screenTotal.toLocaleString("vi-VN")), `${tierId} DOCX thiếu lũy tích ${screenTotal}`);
    assert.ok(docText.includes(screenAlive.toLocaleString("vi-VN")), `${tierId} DOCX thiếu còn sống ${screenAlive}`);
    assert.ok(docText.includes(screenDead.toLocaleString("vi-VN")), `${tierId} DOCX thiếu tử vong ${screenDead}`);
    assert.ok(docText.includes(expectedArtDisplay), `${tierId} DOCX thiếu ARV ${expectedArtDisplay}`);
    assert.ok(docText.includes("Đây là tín hiệu cảnh báo, cần xác minh."), `${tierId} DOCX thiếu câu cảnh báo PHCR`);

    // Validate XLSX content, native charts, showGridLines=0, dd/mm/yyyy & KPI parity
    const xlsxBuf = fs.readFileSync(xlsxRec.path);
    const wb = verifyXlsxChartsAndViDates(xlsxBuf, tierId, minCharts);
    assert.ok(wb.SheetNames.includes("Bao_cao"), `${tierId} XLSX thiếu sheet Bao_cao`);
    assert.ok(wb.SheetNames.includes("Chi_so_chinh"), `${tierId} XLSX thiếu sheet Chi_so_chinh`);
    assert.ok(wb.SheetNames.length >= 8, `${tierId} XLSX phải có sheet riêng cho từng bảng số`);
    const kpiSheet = XLSX.utils.sheet_to_json(wb.Sheets.Chi_so_chinh, { header: 1, defval: "" });
    const kpiMap = new Map(kpiSheet.filter((r) => r.length >= 2).map((r) => [String(r[0]), r[1]]));
    assert.equal(Number(kpiMap.get("Lũy tích phát hiện")), screenTotal, `${tierId} XLSX lũy tích lệch màn hình`);
    assert.equal(Number(kpiMap.get("Số người nhiễm HIV còn sống")), screenAlive, `${tierId} XLSX còn sống lệch màn hình`);
    assert.equal(Number(kpiMap.get("Số người nhiễm HIV tử vong")), screenDead, `${tierId} XLSX tử vong lệch màn hình`);
    assert.equal(Number(kpiMap.get("Còn sống đang điều trị ARV")), screenArtN, `${tierId} XLSX đang ARV lệch màn hình`);

    // Verify ZERO real PII leaked into DOCX or XLSX
    const xlsxAllText = wb.SheetNames.map((s) =>
      XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, defval: "" }).flat().join(" "),
    ).join("\n");
    for (const token of [...screen.piiNames, ...screen.piiIds]) {
      assert.ok(!docText.includes(token), `${tierId} DOCX lộ định danh: ${token}`);
      assert.ok(!xlsxAllText.includes(token), `${tierId} XLSX lộ định danh: ${token}`);
    }

    // Copy sample .docx to out/report-tier-samples/
    const sampleDest = path.join(samplesDir, docxRec.filename);
    fs.copyFileSync(docxRec.path, sampleDest);

    // Check offline audit log & errors
    const auditPath = path.join(profile, "offline-audit.log");
    const blocked = fs.existsSync(auditPath)
      ? fs.readFileSync(auditPath, "utf8").split(/\r?\n/).filter(Boolean).length
      : 0;
    assert.equal(blocked, 0, `${tierId}: phát hiện ${blocked} request mạng bị chặn`);
    assert.equal(errors.length, 0, `${tierId}: lỗi runtime/CSP: ${errors.join("; ")}`);

    console.log(
      `[e2e:report-tier] PASS ${tierId}: total=${screenTotal}, alive=${screenAlive}, dead=${screenDead}, art=${expectedArtDisplay} | charts=${chartCount} | docx=${docxRec.filename} (${docxBuf.length}B), xlsx=${xlsxRec.filename} (${wb.SheetNames.length} sheets) -> sample: ${path.relative(root, sampleDest)}`,
    );
    app.exit(0);
  } catch (err) {
    console.error(`[e2e:report-tier] FAIL ${tierId}:`, err.stack || err.message);
    app.exit(1);
  }
}

const runArg = process.argv.find((a) => a.startsWith("--run-tier="));
if (runArg) {
  runSingleTierInElectron(runArg.slice("--run-tier=".length).toUpperCase());
} else {
  launchAll().catch((err) => {
    console.error(err.stack || err.message);
    process.exitCode = 1;
  });
}
