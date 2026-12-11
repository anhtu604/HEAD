"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");
const XLSX = require("../../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "../..");
const sampleData = path.resolve(root, "..", "HIV_INFO_DATA_mau.xlsx");
const outputDir = path.join(root, "out", "e2e-logic-detail");
const exportDir = path.join(outputDir, "exports");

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

function inspectXlsxXml(filePath) {
  const entries = readZipEntries(fs.readFileSync(filePath));
  const stylesXml = entries.get("xl/styles.xml")?.toString("utf8") || "";
  const workbookXml = entries.get("xl/workbook.xml")?.toString("utf8") || "";
  const relsXml = entries.get("xl/_rels/workbook.xml.rels")?.toString("utf8") || "";

  // Find fill index matching F8D7DA
  const fillsBlock = /<fills\b[^>]*>([\s\S]*?)<\/fills>/.exec(stylesXml)?.[1] || "";
  const fills = fillsBlock.match(/<fill\b[^>]*>[\s\S]*?<\/fill>/g) || [];
  const errFillIds = new Set();
  fills.forEach((f, idx) => {
    if (/F8D7DA/i.test(f)) errFillIds.add(idx);
  });

  // Find xf indices using errFillIds
  const xfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] || "";
  const xfs = xfsBlock.match(/<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/g) || [];
  const errXfIds = new Set();
  xfs.forEach((xf, idx) => {
    const fm = /\bfillId="(\d+)"/.exec(xf);
    if (fm && errFillIds.has(Number(fm[1]))) errXfIds.add(idx);
  });

  // Map r:id -> Target
  const relMap = new Map();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(m[1], m[2].replace(/^\/?/, ""));
  }

  // Map sheet name -> xml info
  const sheets = new Map();
  for (const m of workbookXml.matchAll(/<sheet\b([^>]+)\/>/g)) {
    const attrs = m[1];
    const name = /\bname="([^"]+)"/.exec(attrs)?.[1];
    const rid = /\br:id="([^"]+)"/.exec(attrs)?.[1];
    if (!name || !rid) continue;
    const target = relMap.get(rid);
    if (!target) continue;
    const partPath = target.startsWith("xl/") ? target : `xl/${target.replace(/^\/?/, "")}`;
    const xml = entries.get(partPath)?.toString("utf8") || "";
    const styledRefs = [];
    for (const cm of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(\/?>)/g)) {
      const sm = /\bs="(\d+)"/.exec(cm[2]);
      if (sm && errXfIds.has(Number(sm[1]))) styledRefs.push(cm[1]);
    }
    const paneMatch = /<pane\b([^>]+)\/>/.exec(xml);
    const pane = paneMatch
      ? {
          xSplit: Number(/\bxSplit="(\d+)"/.exec(paneMatch[1])?.[1] || 0),
          ySplit: Number(/\bySplit="(\d+)"/.exec(paneMatch[1])?.[1] || 0),
          state: /\bstate="([^"]+)"/.exec(paneMatch[1])?.[1] || "",
          topLeftCell: /\btopLeftCell="([^"]+)"/.exec(paneMatch[1])?.[1] || "",
        }
      : null;
    const autoFilterRef = /<autoFilter\b[^>]*ref="([^"]+)"/.exec(xml)?.[1] || null;
    sheets.set(name, { partPath, styledRefs, pane, autoFilterRef });
  }

  return {
    stylesXml,
    hasErrFill: /F8D7DA/i.test(stylesXml),
    hasErrFont: /842029/i.test(stylesXml),
    errFillIds: [...errFillIds],
    errXfIds: [...errXfIds],
    sheets,
  };
}

const viCmp = (a, b) => String(a || "").localeCompare(String(b || ""), "vi", { numeric: true });

function launch() {
  const variant = (process.argv[2] || "HEAD").toUpperCase();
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
    console.error("Hết 240 giây chờ kiểm thử E2E logic-detail.");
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

function hasLogicErrorNum(logicCell, num) {
  return String(logicCell || "")
    .split("; ")
    .some((part) => part.startsWith(`${num}. `));
}

function parseSheetTable(ws, expectsLogic) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const titleRow = String(aoa[0]?.[0] || "");
  if (expectsLogic) {
    const legendRow = String(aoa[1]?.[0] || "");
    const headers = aoa[2] || [];
    const data = aoa.slice(3);
    return { titleRow, legendRow, headers, data, headerRow1: 3 };
  }
  const headers = aoa[1] || [];
  const data = aoa.slice(2);
  return { titleRow, legendRow: "", headers, data, headerRow1: 2 };
}

async function runElectron() {
  const { app, dialog } = require("electron");
  const variant = process.argv.find((arg) => arg.startsWith("--variant="))?.split("=")[1] || "HEAD";
  const build = path.join(root, "out", variant);
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  assert.ok(fs.existsSync(sampleData), "Không thấy file mẫu: " + sampleData);
  fs.mkdirSync(exportDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-logic-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const downloads = [];
  const errors = [];
  let exportSeq = 0;

  dialog.showSaveDialog = async (options) => {
    const base = path.basename(options?.defaultPath || "export.xlsx");
    exportSeq += 1;
    const target = path.join(exportDir, `${String(exportSeq).padStart(2, "0")}_${base}`);
    fs.rmSync(target, { force: true });
    downloads.push({ filename: base, path: target, method: "ipc-save" });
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
  });

  const pause = (ms = 200) => new Promise((r) => setTimeout(r, ms));
  async function wait(label, probe, timeout = 45_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const res = await probe();
      if (res) return res;
      await pause(150);
    }
    throw new Error("Hết thời gian chờ: " + label);
  }
  const page = (fn, ...args) =>
    win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);

  async function setFileInput(selector, filePath) {
    const dbg = win.webContents.debugger;
    if (!dbg.isAttached()) dbg.attach("1.3");
    const doc = await dbg.sendCommand("DOM.getDocument", { depth: -1 });
    const node = await dbg.sendCommand("DOM.querySelector", { nodeId: doc.root.nodeId, selector });
    assert.ok(node.nodeId, "Không tìm thấy input " + selector);
    await dbg.sendCommand("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [filePath] });
  }

  async function waitForExport(prevCount) {
    return wait("tệp xuất Excel", () => {
      for (let i = downloads.length - 1; i >= prevCount; i--) {
        const d = downloads[i];
        if (/Danh_sach_chat_luong_du_lieu_\d{8}\.xlsx$/.test(d.filename) && fs.existsSync(d.path) && fs.statSync(d.path).size > 0) {
          return d;
        }
      }
      return null;
    });
  }

  async function selectProvinceTier(code, regexPattern) {
    await wait("màn hình chọn tuyến", () =>
      page(() => Boolean(document.getElementById("headWelcome") && !document.getElementById("headWelcome").hidden)),
    );
    await page(() => {
      const card = document.querySelector('#headWelcome [data-tier="TINH"]');
      if (!card) throw new Error("Không thấy thẻ tuyến TINH");
      card.click();
    });
    await wait("dropdown tỉnh sẵn sàng", () =>
      page(() => {
        const sel = document.getElementById("wlcProvinceSelect");
        return Boolean(sel && sel.options.length > 5);
      }),
    );
    await page(
      (provCode, pattern) => {
        const sel = document.getElementById("wlcProvinceSelect");
        const re = new RegExp(pattern, "i");
        const opt = [...sel.options].find((o) => o.value === provCode || re.test(o.textContent || ""));
        if (!opt) throw new Error("Không thấy tỉnh " + provCode);
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("wlcSkipBtn").click();
      },
      code,
      regexPattern,
    );
    await wait("đóng màn hình chào", () => page(() => Boolean(document.getElementById("headWelcome")?.hidden)));
  }

  try {
    require(path.join(build, "main.js"));
    await wait("cửa sổ HEAD mở", () => Boolean(win));
    win.setSize(1440, 920);
    await wait("dashboard sẵn sàng", async () => {
      if (win.webContents.getURL() !== dashboard || win.webContents.isLoading()) return false;
      return page(() => document.readyState === "complete" && Boolean(document.getElementById("pickBtn")));
    });

    // Chọn tuyến TINH — TP. Hồ Chí Minh (79)
    await selectProvinceTier("79", "hồ chí minh");

    // Nạp ..\HIV_INFO_DATA_mau.xlsx và phân tích
    await setFileInput("#file", sampleData);
    await wait("nút phân tích bật", () => page(() => !document.getElementById("analyze").disabled));
    await page(() => document.getElementById("analyze").click());
    await wait("phân tích xong", () =>
      page(() => document.getElementById("emptyState").hidden && /^\d/.test(document.getElementById("total").textContent.trim())),
    );

    // Mở tab Chất lượng dữ liệu
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("tab chất lượng hiển thị", () =>
      page(() => document.querySelectorAll("#qualityContent .qCard .qListBtn").length > 5),
    );

    // Tìm thẻ "Hồ sơ có ít nhất 1 lỗi logic", đọc số trên màn hình và bấm Xem danh sách
    const cardInfo = await page(() => {
      const norm = (s) => String(s || "").replace(/ⓘ/g, "").replace(/\s+/g, " ").trim();
      const cards = [...document.querySelectorAll("#qualityContent .qCard")];
      const target = cards.find((c) => norm(c.querySelector(".qLabel")?.textContent) === "Hồ sơ có ít nhất 1 lỗi logic");
      if (!target) return null;
      const countText = (target.querySelector(".qCount") || target.querySelector(".qValue"))?.textContent?.trim() || "";
      const m = /^([\d.,]+)/.exec(countText);
      const screenCount = m ? Number(m[1].replace(/[.,]/g, "")) : -1;
      const btn = target.querySelector(".qListBtn");
      if (!btn) throw new Error("Không có nút Xem danh sách trên thẻ");
      btn.click();
      return { countText, screenCount };
    });
    assert.ok(cardInfo && cardInfo.screenCount > 0, "Thẻ 'Hồ sơ có ít nhất 1 lỗi logic' phải có số hồ sơ > 0");

    await wait("hộp xem danh sách mở", () =>
      page(() => Boolean(document.querySelector("#qListModal.on .qlWrap table"))),
    );
    await pause(250);

    // Chụp ảnh màn hình hộp xem mục "Hồ sơ có ít nhất 1 lỗi logic"
    const modalPng = await win.webContents.capturePage();
    assert.ok(!modalPng.isEmpty(), "Ảnh chụp modal không được rỗng");
    const modalShotPath = path.join(outputDir, "modal.png");
    fs.writeFileSync(modalShotPath, modalPng.toPNG());

    const modalInfo = await page(() => {
      const modal = document.getElementById("qListModal");
      const title = modal.querySelector("h2").textContent.trim();
      const note = modal.querySelector(".qlNote").textContent.trim();
      const legendEl = modal.querySelector(".qlLegend");
      const legendText = legendEl && !legendEl.hidden ? legendEl.textContent.trim() : "";
      const ths = [...modal.querySelectorAll(".qlWrap thead th")].map((el) => el.textContent.trim());
      const detailIdx = ths.indexOf("Nội dung cần rà soát");
      const firstRowTds = [...modal.querySelectorAll(".qlWrap tbody tr:first-child td")];
      const detailTd = detailIdx >= 0 ? firstRowTds[detailIdx] : null;
      const inner = detailTd?.querySelector(".qlWrapInner") || detailTd;
      const cs = inner ? getComputedStyle(inner) : null;
      const rect = detailTd ? detailTd.getBoundingClientRect() : null;
      const errCells = [...modal.querySelectorAll(".qlWrap tbody td.qlErrCell")];
      const errCellStyle = errCells[0] ? getComputedStyle(errCells[0]) : null;
      const firstRows = [...modal.querySelectorAll(".qlWrap tbody tr")].slice(0, 10).map((tr) => {
        const tds = [...tr.querySelectorAll("td")].map((td) => td.textContent.trim());
        return { stt: Number(tds[0]), maBn: tds[1], src: Number(tds[2]), count: Number(tds[3]), logic: tds[4], detail: tds[5] };
      });
      return {
        title,
        note,
        legendText,
        headers: ths,
        detailWhiteSpace: cs ? cs.whiteSpace : null,
        detailWidth: rect ? Math.round(rect.width) : null,
        errCellCount: errCells.length,
        errCellBg: errCellStyle ? errCellStyle.backgroundColor : null,
        errCellColor: errCellStyle ? errCellStyle.color : null,
        firstRows,
      };
    });

    assert.equal(modalInfo.title, "Hồ sơ có ít nhất 1 lỗi logic");
    assert.ok(modalInfo.legendText.includes("Ô tô đỏ là trường gây lỗi"), "Modal phải có chú thích 'Ô tô đỏ là trường gây lỗi'");
    assert.deepEqual(
      modalInfo.headers.slice(0, 6),
      ["STT", "Mã BN", "Dòng trong file HIV INFO", "Số lỗi logic", "Lỗi logic", "Nội dung cần rà soát"],
      "Hộp xem phải hiện đúng 6 cột đầu gồm Mã BN",
    );
    assert.ok(modalInfo.firstRows.some((r) => r.maBn && r.maBn.length > 0), "Tuyến TINH phải có dữ liệu cột Mã BN");
    assert.ok(modalInfo.errCellCount > 0, "Hộp xem phải tô đỏ các ô gây lỗi (.qlErrCell)");
    assert.equal(modalInfo.detailWhiteSpace, "normal", "Cột Nội dung cần rà soát phải xuống dòng (white-space: normal)");
    assert.ok(modalInfo.detailWidth <= 370, `Cột Nội dung cần rà soát không kéo rộng bảng (width=${modalInfo.detailWidth}px)`);

    // 1. Xuất Excel mục này từ modal
    const beforeSingle = downloads.length;
    await page(() => document.querySelector('#qListModal [data-x="1"]').click());
    const singleFile = await waitForExport(beforeSingle);
    await pause(200);
    const singleWb = XLSX.read(fs.readFileSync(singleFile.path), { type: "buffer" });
    const singleSheetName = singleWb.SheetNames.find((s) => s !== "Muc luc");
    assert.equal(singleSheetName, "C-Tổng lỗi logic", "Tên sheet xuất mục này phải là 'C-Tổng lỗi logic'");
    const singleWs = singleWb.Sheets[singleSheetName];
    const singleParsed = parseSheetTable(singleWs, true);
    assert.ok(singleParsed.titleRow.includes("Hồ sơ có ít nhất 1 lỗi logic"), "Dòng tiêu đề sheet phải giữ tên đầy đủ");
    assert.ok(singleParsed.legendRow.includes("Ô tô đỏ là trường gây lỗi"), "Dòng 2 phải ghi chú thích ô tô đỏ");
    assert.deepEqual(
      singleParsed.headers.slice(0, 6),
      ["STT", "Mã BN", "Dòng trong file HIV INFO", "Số lỗi logic", "Lỗi logic", "Nội dung cần rà soát"],
    );
    assert.equal(singleParsed.data.length, cardInfo.screenCount, "Xuất mục này phải có tổng số dòng bằng số trên màn hình");

    const singleXml = inspectXlsxXml(singleFile.path);
    assert.equal(singleXml.hasErrFill, true, "styles.xml của xuất mục này phải có fill F8D7DA");
    assert.equal(singleXml.hasErrFont, true, "styles.xml của xuất mục này phải có font 842029");
    const singleSheetXml = singleXml.sheets.get(singleSheetName);
    assert.ok(singleSheetXml && singleSheetXml.styledRefs.length > 0, "Sheet xuất mục này phải có ô được tô đỏ");
    assert.ok(singleSheetXml.autoFilterRef && singleSheetXml.autoFilterRef.startsWith("A3:"), "Sheet phải có AutoFilter bắt đầu từ hàng tiêu đề A3");
    assert.ok(
      singleSheetXml.pane && singleSheetXml.pane.state === "frozen" && singleSheetXml.pane.xSplit === 3 && singleSheetXml.pane.ySplit === 3,
      `Sheet phải cố định hàng tiêu đề và 3 cột đầu, nhận: ${JSON.stringify(singleSheetXml.pane)}`,
    );

    // Đóng modal và bấm Xuất danh sách chất lượng dữ liệu (toàn bộ tuyến TP. HCM)
    await page(() => document.querySelector('#qListModal [data-c="1"]').click());
    await wait("đóng hộp xem", () => page(() => !document.getElementById("qListModal").classList.contains("on")));

    const beforeFull = downloads.length;
    await page(() => document.getElementById("qListExportBtn").click());
    const fullFile = await waitForExport(beforeFull);
    await pause(200);
    const wb = XLSX.read(fs.readFileSync(fullFile.path), { type: "buffer" });
    const fullXml = inspectXlsxXml(fullFile.path);

    assert.equal(fullXml.hasErrFill, true, "styles.xml phải có fill F8D7DA");
    assert.equal(fullXml.hasErrFont, true, "styles.xml phải có font 842029");

    const tocRows = XLSX.utils.sheet_to_json(wb.Sheets["Muc luc"], { header: 1, defval: "" });
    assert.ok(
      tocRows.some((r) => r.some((cell) => String(cell).includes("Ô tô đỏ là trường gây lỗi"))),
      "Sheet Muc luc phải có chú thích 'Ô tô đỏ là trường gây lỗi'",
    );
    const tocHdrIdx = tocRows.findIndex((r) => r[0] === "STT" && r[1] === "Nhóm" && r[2] === "Mục");
    assert.ok(tocHdrIdx >= 0, "Phải có bảng mục lục trong sheet Muc luc");
    const tocItems = tocRows.slice(tocHdrIdx + 1).filter((r) => r[1] && r[2]).map((r) => ({
      stt: Number(r[0]),
      sec: String(r[1]),
      label: String(r[2]),
      count: Number(r[3]),
      sheet: String(r[4]),
    }));

    // Kiểm tra mọi tên sheet: <= 31 ký tự, theo quy ước rút gọn có nghĩa, không bị cắt giữa chữ
    for (const sheetName of wb.SheetNames) {
      assert.ok(sheetName.length <= 31, `Tên sheet vượt 31 ký tự: "${sheetName}"`);
      assert.ok(!/^\d{2}\s/.test(sheetName), `Tên sheet không được dùng định dạng cũ bị cắt: "${sheetName}"`);
      assert.ok(
        sheetName === "Muc luc" || /^[ABCDG](?:\d{2}|-).+/.test(sheetName),
        `Tên sheet phải theo định dạng rút gọn có nghĩa: "${sheetName}"`,
      );
      assert.ok(!/loạ$/i.test(sheetName), `Tên sheet bị cắt giữa chữ: "${sheetName}"`);
    }

    // Kiểm tra nhóm cột, freeze pane, AutoFilter cho mọi sheet trong workbook TP. HCM
    for (const item of tocItems) {
      if (!item.count || !wb.Sheets[item.sheet]) continue;
      const expectsLogic = item.sec === "C. Lỗi logic" || item.sec === "Gộp trùng và cờ";
      const parsed = parseSheetTable(wb.Sheets[item.sheet], expectsLogic);
      const sheetXml = fullXml.sheets.get(item.sheet);
      assert.ok(parsed.titleRow.includes(item.label), `Sheet "${item.sheet}" phải ghi tên đầy đủ "${item.label}" ở dòng 1`);
      if (expectsLogic) {
        assert.ok(parsed.legendRow.includes("Ô tô đỏ là trường gây lỗi"), `Sheet "${item.sheet}" phải có dòng chú thích ô tô đỏ`);
        assert.deepEqual(
          parsed.headers.slice(0, 6),
          ["STT", "Mã BN", "Dòng trong file HIV INFO", "Số lỗi logic", "Lỗi logic", "Nội dung cần rà soát"],
          `Sheet "${item.sheet}" (${item.sec}) phải có 6 cột đầu gồm Mã BN`,
        );
        assert.ok(sheetXml && sheetXml.autoFilterRef && sheetXml.autoFilterRef.startsWith("A3:"), `Sheet "${item.sheet}" phải có AutoFilter ở A3`);
        assert.ok(
          sheetXml.pane && sheetXml.pane.state === "frozen" && sheetXml.pane.xSplit === 3 && sheetXml.pane.ySplit === 3,
          `Sheet "${item.sheet}" phải có freeze pane (3 cột, 3 dòng)`,
        );
        if (item.sec === "Gộp trùng và cờ") {
          assert.ok(parsed.headers.includes("Bước gộp trùng"), `Sheet "${item.sheet}" phải giữ cột Bước gộp trùng`);
        }
      } else {
        assert.ok(!parsed.headers.includes("Số lỗi logic"), `Sheet "${item.sheet}" (${item.sec}) không được có cột Số lỗi logic`);
        assert.ok(!parsed.headers.includes("Lỗi logic"), `Sheet "${item.sheet}" (${item.sec}) không được có cột Lỗi logic`);
        assert.ok(!parsed.headers.includes("Nội dung cần rà soát"), `Sheet "${item.sheet}" (${item.sec}) không được có cột Nội dung cần rà soát`);
      }
    }

    // Kiểm tra sheet "Hồ sơ có ít nhất 1 lỗi logic" (C-Tổng lỗi logic)
    const anyItem = tocItems.find((x) => x.sec === "C. Lỗi logic" && x.label === "Hồ sơ có ít nhất 1 lỗi logic");
    assert.ok(anyItem && anyItem.sheet === "C-Tổng lỗi logic" && wb.Sheets[anyItem.sheet], "Phải có sheet 'C-Tổng lỗi logic'");
    const anyParsed = parseSheetTable(wb.Sheets[anyItem.sheet], true);
    const anyData = anyParsed.data;
    assert.equal(anyData.length, cardInfo.screenCount, "Tổng số dòng sheet 'C-Tổng lỗi logic' phải bằng số trên màn hình");
    assert.ok(anyData.some((r) => String(r[1] || "").trim().length > 0), "Cột Mã BN phải có giá trị ở tuyến TINH");

    // Kiểm tra sắp xếp: Số lỗi giảm dần -> Tỉnh/TP -> Phường/Xã -> Dòng
    const checkSortOrder = (parsed, sheetLabel) => {
      const pIdx = parsed.headers.findIndex((h) => /tỉnh\/tp hiện tại/i.test(String(h)));
      const cIdx = parsed.headers.findIndex((h) => /phường\/xã hiện tại|xã\/phường hiện tại/i.test(String(h)));
      assert.ok(pIdx >= 0 && cIdx >= 0, `${sheetLabel}: phải có cột Tỉnh/TP và Phường/Xã`);
      for (let k = 1; k < parsed.data.length; k++) {
        const prev = parsed.data[k - 1],
          curr = parsed.data[k];
        const pCnt = Number(prev[3]),
          cCnt = Number(curr[3]);
        const cmpProv = viCmp(prev[pIdx], curr[pIdx]);
        const cmpComm = viCmp(prev[cIdx], curr[cIdx]);
        const pSrc = Number(prev[2]),
          cSrc = Number(curr[2]);
        const ok =
          pCnt > cCnt ||
          (pCnt === cCnt &&
            (cmpProv < 0 || (cmpProv === 0 && (cmpComm < 0 || (cmpComm === 0 && pSrc <= cSrc)))));
        assert.ok(
          ok,
          `${sheetLabel}: sai thứ tự sắp xếp tại dòng ${k + 1}: (${pCnt}, ${prev[pIdx]}, ${prev[cIdx]}, ${pSrc}) -> (${cCnt}, ${curr[pIdx]}, ${curr[cIdx]}, ${cSrc})`,
        );
      }
    };
    checkSortOrder(anyParsed, anyItem.sheet);

    // Kiểm tra sheet "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)" (G-Có ít nhất 1 cờ)
    const rawFlagItem = tocItems.find(
      (x) => x.sec === "Gộp trùng và cờ" && x.label === "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)",
    );
    assert.ok(rawFlagItem && rawFlagItem.sheet === "G-Có ít nhất 1 cờ" && wb.Sheets[rawFlagItem.sheet], "Phải có sheet 'G-Có ít nhất 1 cờ'");
    const rawFlagParsed = parseSheetTable(wb.Sheets[rawFlagItem.sheet], true);
    const rawFlagData = rawFlagParsed.data;
    checkSortOrder(rawFlagParsed, rawFlagItem.sheet);

    // Kiểm tra các dòng chỉ bị cờ trùng trong G-Có ít nhất 1 cờ
    const dupOnlyRows = rawFlagData.filter((r) => Number(r[3]) === 0);
    assert.ok(dupOnlyRows.length > 0, "Phải có hồ sơ chỉ bị cờ trùng trong sheet 'G-Có ít nhất 1 cờ'");
    for (const r of dupOnlyRows) {
      assert.equal(r[4], "(không có lỗi logic – cờ trùng)", `Dòng ${r[2]} chỉ bị cờ trùng phải ghi đúng cột Lỗi logic`);
      assert.ok(
        /Gộp trùng bước (CCCD|CMND|XNKĐ) với dòng \d+|Trùng CCCD nhưng khác .+ với dòng \d+|Nghi trùng Họ tên \+ Năm sinh \+ Giới với dòng \d+|Nghi trùng \(cờ HIV INFO\)/.test(
          String(r[5] || ""),
        ),
        `Dòng ${r[2]} chỉ bị cờ trùng phải ghi lý do trùng kèm dòng đối ứng: "${r[5]}"`,
      );
    }

    // Kiểm tra số ô tô đỏ ở các sheet 2 trường có mặt ở TP. HCM (C02, C07, C08)
    const twoFieldSheetChecks = [];
    for (const errNum of [2, 7, 8]) {
      const errItem = tocItems.find((x) => x.sec === "C. Lỗi logic" && x.label.startsWith(`${errNum}. `));
      if (errItem && errItem.count > 0) {
        const sXml = fullXml.sheets.get(errItem.sheet);
        assert.equal(
          sXml.styledRefs.length,
          2 * errItem.count,
          `Sheet "${errItem.sheet}" phải tô đúng 2 x ${errItem.count} = ${2 * errItem.count} ô, nhận ${sXml.styledRefs.length}`,
        );
        twoFieldSheetChecks.push({ sheet: errItem.sheet, rows: errItem.count, styledCells: sXml.styledRefs.length });
      }
    }

    // Đối chiếu từng lỗi 1..15 trên cùng mẫu số
    const zzAllNums = new Set([6, 13, 14, 15]);
    const perErrorCheck = [];
    for (let errNum = 1; errNum <= 15; errNum++) {
      const errItem = tocItems.find((x) => x.sec === "C. Lỗi logic" && x.label.startsWith(`${errNum}. `));
      assert.ok(errItem, `Thiếu mục lục cho lỗi ${errNum}`);
      const errParsed = errItem.count && wb.Sheets[errItem.sheet] ? parseSheetTable(wb.Sheets[errItem.sheet], true) : null;
      const errSheetCount = errParsed ? errParsed.data.length : 0;
      const inAnyAliveCount = anyData.filter((r) => hasLogicErrorNum(r[4], errNum)).length;
      const inRawFlagCount = rawFlagData.filter((r) => hasLogicErrorNum(r[4], errNum)).length;

      if (zzAllNums.has(errNum)) {
        assert.equal(
          inRawFlagCount,
          errSheetCount,
          `Lỗi ${errNum} (toàn bộ hồ sơ thô): số dòng có "${errNum}. " (${inRawFlagCount}) phải bằng số dòng sheet lỗi ${errNum} (${errSheetCount})`,
        );
        const errSrcs = new Set(errParsed ? errParsed.data.map((r) => Number(r[2])) : []);
        const aliveOverlap = anyData.filter((r) => errSrcs.has(Number(r[2]))).length;
        assert.equal(inAnyAliveCount, aliveOverlap, `Lỗi ${errNum}: đối chiếu trên mẫu số còn sống phải khớp`);
      } else {
        assert.equal(
          inAnyAliveCount,
          errSheetCount,
          `Lỗi ${errNum} (còn sống): số dòng có "${errNum}. " trong 'C-Tổng lỗi logic' (${inAnyAliveCount}) phải bằng số dòng sheet lỗi ${errNum} (${errSheetCount})`,
        );
      }

      if (errNum === 1 && errParsed) {
        const e1Hdr = errParsed.headers;
        const idxCccd = e1Hdr.findIndex((h) => /cccd/i.test(String(h)));
        const idxCmnd = e1Hdr.findIndex((h) => /cmnd/i.test(String(h)));
        const idxBhyt = e1Hdr.findIndex((h) => /bhyt/i.test(String(h)));
        for (const r of errParsed.data) {
          const detail = String(r[5] || "");
          for (const idIdx of [idxCccd, idxCmnd, idxBhyt]) {
            if (idIdx >= 0) {
              const rawId = String(r[idIdx] || "").replace(/\s+/g, "");
              if (rawId.length >= 6) {
                assert.ok(!detail.includes(rawId), `Lỗi 1 dòng ${r[2]}: cột Nội dung cần rà soát bị lộ số giấy tờ`);
              }
            }
          }
        }
      }

      perErrorCheck.push({ errNum, denom: zzAllNums.has(errNum) ? "raw" : "alive", errSheetCount, inAnyAliveCount, inRawFlagCount });
    }

    // 2. Chuyển sang tuyến TINH — Tỉnh Tây Ninh (72) để kiểm tra thực tế sheet lỗi 3 (C03 ARV trước XNKĐ)
    await page(() => document.getElementById("wlcChangeTierBtn").click());
    await selectProvinceTier("72", "tây ninh");
    await wait("nút phân tích bật lại sau đổi tỉnh", () => page(() => !document.getElementById("analyze").disabled));
    await page(() => document.getElementById("analyze").click());
    await wait("phân tích Tây Ninh xong", () =>
      page(() => document.getElementById("status")?.textContent.includes("Phân tích xong")),
    );
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("tab chất lượng Tây Ninh hiển thị", () =>
      page(() => document.querySelectorAll("#qualityContent .qCard .qListBtn").length > 5),
    );

    const beforeTn = downloads.length;
    await page(() => document.getElementById("qListExportBtn").click());
    const tnFile = await waitForExport(beforeTn);
    await pause(200);
    const tnWb = XLSX.read(fs.readFileSync(tnFile.path), { type: "buffer" });
    const tnXml = inspectXlsxXml(tnFile.path);
    assert.equal(tnXml.hasErrFill, true, "styles.xml (Tây Ninh) phải có fill F8D7DA");

    const err3SheetName = "C03 ARV trước XNKĐ";
    assert.ok(tnWb.Sheets[err3SheetName], `File xuất Tây Ninh phải có sheet "${err3SheetName}"`);
    const err3Parsed = parseSheetTable(tnWb.Sheets[err3SheetName], true);
    assert.ok(err3Parsed.data.length > 0, "Sheet lỗi 3 Tây Ninh phải có ít nhất 1 dòng");
    assert.deepEqual(
      err3Parsed.headers.slice(0, 8),
      [
        "STT",
        "Mã BN",
        "Dòng trong file HIV INFO",
        "Số lỗi logic",
        "Lỗi logic",
        "Nội dung cần rà soát",
        "Ngày điều trị ARV lần đầu",
        "Ngày XN khẳng định đầu tiên",
      ],
      "Sheet lỗi 3 phải đưa Ngày ARV và Ngày XNKĐ ngay sau Nội dung cần rà soát",
    );
    const err3Xml = tnXml.sheets.get(err3SheetName);
    assert.equal(
      err3Xml.styledRefs.length,
      2 * err3Parsed.data.length,
      `Số ô được tô ở sheet lỗi 3 phải bằng 2 x ${err3Parsed.data.length} = ${2 * err3Parsed.data.length}, nhận ${err3Xml.styledRefs.length}`,
    );
    const suspSheetName = "G06 Nghi trùng HT-NS-Giới";
    assert.ok(tnWb.Sheets[suspSheetName], `File xuất Tây Ninh phải có sheet "${suspSheetName}"`);
    const suspParsed = parseSheetTable(tnWb.Sheets[suspSheetName], true);
    assert.equal(suspParsed.data.length, 3, `Sheet "${suspSheetName}" Tây Ninh phải có 3 hồ sơ`);
    assert.deepEqual(
      suspParsed.headers.slice(6, 9),
      ["Họ tên", "Năm sinh", "Giới tính"],
      `Sheet "${suspSheetName}" phải đưa 3 cột Họ tên, Năm sinh, Giới tính lên đầu sau Nội dung cần rà soát`,
    );
    const suspXml = tnXml.sheets.get(suspSheetName);
    assert.equal(
      suspXml.styledRefs.length,
      3 * suspParsed.data.length,
      `Sheet "${suspSheetName}" phải tô đúng 3 x ${suspParsed.data.length} = ${3 * suspParsed.data.length} ô`,
    );
    for (const r of suspParsed.data) {
      assert.match(
        String(r[5] || ""),
        /Nghi trùng Họ tên \+ Năm sinh \+ Giới với dòng \d+ \(HIV-\d+\)/,
        `Dòng ${r[2]} phải ghi lý do nghi trùng HT+NS+Giới kèm dòng và Mã BN đối ứng`,
      );
    }
    assert.ok(
      err3Xml.pane && err3Xml.pane.state === "frozen" && err3Xml.pane.xSplit === 3 && err3Xml.pane.ySplit === 3,
      "Sheet lỗi 3 phải có freeze pane cố định hàng tiêu đề và 3 cột đầu",
    );
    assert.ok(err3Xml.autoFilterRef && err3Xml.autoFilterRef.startsWith("A3:"), "Sheet lỗi 3 phải có AutoFilter");

    // Trích 5 dòng ví dụ đa dạng (không gồm họ tên hay số giấy tờ)
    const examples = [];
    const seenSigs = new Set();
    for (const r of anyData) {
      const sig = String(r[4] || "");
      if (seenSigs.has(sig)) continue;
      seenSigs.add(sig);
      examples.push({ srcRow: Number(r[2]), count: Number(r[3]), logic: sig, detail: String(r[5] || "") });
      if (examples.length >= 5) break;
    }

    const summary = {
      status: "PASS",
      sampleFile: path.basename(sampleData),
      modalScreenshot: modalShotPath,
      screenCount: cardInfo.screenCount,
      modalLegend: modalInfo.legendText,
      modalErrCellCount: modalInfo.errCellCount,
      modalDetailWhiteSpace: modalInfo.detailWhiteSpace,
      modalDetailWidth: modalInfo.detailWidth,
      singleExportFile: singleFile.path,
      singleExportSheet: singleSheetName,
      singleExportAutoFilter: singleSheetXml.autoFilterRef,
      singleExportFreeze: singleSheetXml.pane,
      fullExportFile: fullFile.path,
      fullExportSheets: wb.SheetNames,
      stylesHasF8D7DA: fullXml.hasErrFill,
      stylesHas842029: fullXml.hasErrFont,
      dupOnlyChecked: dupOnlyRows.length,
      twoFieldSheetChecks,
      tayNinhExportFile: tnFile.path,
      err3Check: {
        sheet: err3SheetName,
        rows: err3Parsed.data.length,
        styledCells: err3Xml.styledRefs.length,
        styledRefs: err3Xml.styledRefs,
        freeze: err3Xml.pane,
        autoFilter: err3Xml.autoFilterRef,
      },
      perErrorCheck,
      examples,
    };
    fs.writeFileSync(path.join(outputDir, "result.json"), JSON.stringify(summary, null, 2), "utf8");
    console.log(
      "PASS e2e-logic-detail:",
      JSON.stringify({
        screenCount: summary.screenCount,
        modalErrCellCount: summary.modalErrCellCount,
        stylesHasF8D7DA: summary.stylesHasF8D7DA,
        dupOnlyChecked: summary.dupOnlyChecked,
        err3Check: summary.err3Check,
        twoFieldSheetChecks,
        fullExportFile: fullFile.path,
        tayNinhExportFile: tnFile.path,
      }),
    );
    assert.equal(errors.length, 0, "Không được có lỗi console/CSP: " + errors.join("; "));
  } finally {
    try {
      app.exit(process.exitCode || 0);
    } catch {}
  }
}

if (process.versions && process.versions.electron) {
  runElectron().catch((err) => {
    console.error("FAIL e2e-logic-detail:", err);
    process.exitCode = 1;
    try {
      require("electron").app.exit(1);
    } catch {}
  });
} else {
  launch();
}
