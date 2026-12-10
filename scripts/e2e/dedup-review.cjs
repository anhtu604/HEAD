"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { pathToFileURL } = require("node:url");
const XLSX = require("../../src/vendor/xlsx.js");

const root = path.resolve(__dirname, "../..");
const sampleData = path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");
const outputDir = path.join(root, "out", "e2e-dedup");
const exportDir = path.join(outputDir, "exports");

function launch() {
  const variant = (process.argv[2] || "HEAD").toUpperCase();
  assert.ok(["HEAD", "TINH", "VIEN"].includes(variant), "Use node scripts/e2e/dedup-review.cjs [HEAD]");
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
    console.error("Hết 240 giây chờ kiểm thử E2E dedup-review.");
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
  const variant = process.argv.find((arg) => arg.startsWith("--variant="))?.split("=")[1] || "HEAD";
  const build = path.join(root, "out", variant);
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  fs.mkdirSync(exportDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-dedup-"));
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

  const pause = (ms = 220) => new Promise((r) => setTimeout(r, ms));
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
  const page = (fn, ...args) => win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);

  async function setFileInput(selector, filePath) {
    const dbg = win.webContents.debugger;
    if (!dbg.isAttached()) dbg.attach("1.3");
    const doc = await dbg.sendCommand("DOM.getDocument", { depth: -1 });
    const node = await dbg.sendCommand("DOM.querySelector", { nodeId: doc.root.nodeId, selector });
    assert.ok(node.nodeId, "Không tìm thấy input " + selector);
    await dbg.sendCommand("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [filePath] });
  }

  async function capture(name) {
    await pause(280);
    const img = await win.webContents.capturePage();
    const outPath = path.join(outputDir, name);
    fs.writeFileSync(outPath, img.toPNG());
    return outPath;
  }

  async function waitForFile(regex, prevCount) {
    return wait("tệp xuất " + regex, () => {
      for (let i = downloads.length - 1; i >= prevCount; i--) {
        const d = downloads[i];
        if (regex.test(d.filename) && fs.existsSync(d.path) && fs.statSync(d.path).size > 0) {
          return d;
        }
      }
      return null;
    });
  }

  try {
    require(path.join(build, "main.js"));
    await wait("cửa sổ HEAD mở", () => Boolean(win));
    win.setSize(1440, 920);
    await wait("dashboard sẵn sàng", async () => {
      if (win.webContents.getURL() !== dashboard || win.webContents.isLoading()) return false;
      return page(() => document.readyState === "complete" && Boolean(document.getElementById("pickBtn")));
    });

    // Ensure light theme first
    await page(() => window.HEADTheme.setMode("light"));

    // Select Tier TINH, area 79 (TP. Hồ Chí Minh)
    await wait("màn hình chọn tuyến", () =>
      page(() => {
        const el = document.getElementById("headWelcome");
        return Boolean(el && !el.hidden);
      }),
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
    await page(() => {
      const sel = document.getElementById("wlcProvinceSelect");
      const opt = [...sel.options].find((o) => o.value === "79" || /hồ chí minh/i.test(o.textContent || ""));
      if (!opt) throw new Error("Không thấy TP. Hồ Chí Minh (79)");
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      const btn = document.getElementById("wlcSkipBtn");
      if (!btn || btn.disabled) throw new Error("Nút Vào dashboard chưa sẵn sàng");
      btn.click();
    });
    await wait("đóng màn hình chào", () => page(() => Boolean(document.getElementById("headWelcome")?.hidden)));

    // Load HIV_INFO_DATA_mau.xlsx and analyze
    await setFileInput("#file", sampleData);
    await wait("nút phân tích bật", () => page(() => !document.getElementById("analyze").disabled));
    await page(() => document.getElementById("analyze").click());
    await wait("phân tích xong", () =>
      page(() => !document.getElementById("emptyState").hidden === false && /^\d/.test(document.getElementById("total").textContent.trim())),
    );

    const parseNum = (txt) => Number(String(txt || "").replace(/[^\d]/g, ""));
    const baseline = await page(() => ({
      totalText: document.getElementById("total").textContent.trim(),
      dupText: document.getElementById("duplicate").textContent.trim(),
      dupAudit: document.getElementById("dupAudit").textContent.trim(),
      status: document.getElementById("status").textContent.trim(),
    }));
    const baselineTotal = parseNum(baseline.totalText);
    const baselineDup = parseNum(baseline.dupText);
    assert.ok(baselineTotal > 0, "Tổng lũy tích phải > 0");
    assert.ok(baselineDup >= 1, "Phải có bản ghi trùng trong HCM mẫu");
    console.log("[e2e-dedup] Baseline:", { baselineTotal, baselineDup, dupAudit: baseline.dupAudit });

    // 1. Open Quality tab -> verify masked group list
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("danh sách gộp trùng hiển thị", () =>
      page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length > 0),
    );
    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));

    const maskedState = await page(() => {
      const sec = document.getElementById("dedupReviewSection");
      const text = sec.textContent || "";
      const cards = sec.querySelectorAll(".dedupGroupCard").length;
      const firstKey = sec.querySelector(".dedupKeyText")?.textContent || "";
      const privacy = document.getElementById("dedupPrivacyTag")?.textContent || "";
      return { text, cards, firstKey, privacy };
    });
    assert.equal(maskedState.cards, 8, "HCM trong HIV_INFO_DATA_mau.xlsx phải có 8 nhóm gộp trùng");
    assert.ok(maskedState.privacy.includes("Đang che họ tên, CCCD/CMND"), "Phải hiển thị nhãn Đang che họ tên, CCCD/CMND");
    assert.ok(!maskedState.text.includes("Võ Đức An"), "Mặc định không được hiện họ tên đầy đủ");
    assert.ok(!maskedState.text.includes("079089000098"), "Mặc định không được hiện CCCD đầy đủ");
    assert.ok(maskedState.text.includes("HIV-0099"), "Tuyến tỉnh phải hiện đầy đủ Mã BN (HIV-0099) kể cả ở chế độ che");
    assert.ok(!maskedState.text.includes("HI****99"), "Tuyến tỉnh không được che Mã BN thành dấu ***");
    assert.ok(maskedState.text.includes("V. Đ. A."), "Họ tên che phải hiện chữ cái đầu (V. Đ. A.)");
    assert.ok(maskedState.text.includes("********0098"), "CCCD che phải hiện 4 số cuối (********0098)");

    // Kiểm tra tìm kiếm theo Mã BN vẫn hoạt động ở chế độ che trên tuyến tỉnh
    await page(() => {
      const inp = document.getElementById("dedupSearch");
      inp.value = "HIV-0099";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const searchRes = await page(() => ({
      cards: document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length,
      text: document.getElementById("dedupGroupList")?.textContent || "",
    }));
    assert.equal(searchRes.cards, 1, "Tìm theo Mã BN HIV-0099 ở chế độ che phải lọc ra đúng 1 nhóm");
    assert.ok(searchRes.text.includes("HIV-0099"), "Kết quả tìm kiếm phải chứa Mã BN HIV-0099");
    await page(() => {
      const inp = document.getElementById("dedupSearch");
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(
      await page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length),
      8,
      "Xóa ô tìm kiếm phải trả lại đủ 8 nhóm",
    );
    console.log("[e2e-dedup] PASS 1: Tuyến tỉnh che họ tên & CCCD/CMND, hiện đầy đủ Mã BN (HIV-0099), tìm kiếm theo Mã BN hoạt động (8 nhóm).");

    await capture("01_masked_light.png");
    await page(() => window.HEADTheme.setMode("dark"));
    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));
    await capture("02_masked_dark.png");
    await page(() => window.HEADTheme.setMode("light"));
    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));

    // 2. Click "Hiện định danh" -> confirm -> verify full PII displayed
    await page(() => document.getElementById("dedupRevealBtn").click());
    await wait("hộp thoại xác nhận hiện định danh mở", () =>
      page(() => Boolean(document.getElementById("dedupConfirmDialog")?.open)),
    );
    await page(() => document.getElementById("dedupConfirmOk").click());
    await wait("hiển thị đầy đủ định danh", () =>
      page(() => (document.getElementById("dedupReviewSection")?.textContent || "").includes("Võ Đức An")),
    );
    const revealedState = await page(() => ({
      text: document.getElementById("dedupReviewSection").textContent || "",
      privacy: document.getElementById("dedupPrivacyTag")?.textContent || "",
    }));
    assert.ok(revealedState.text.includes("Võ Đức An"), "Sau xác nhận phải hiện họ tên đầy đủ");
    assert.ok(revealedState.text.includes("079089000098"), "Sau xác nhận phải hiện CCCD đầy đủ");
    assert.ok(revealedState.text.includes("HIV-0099"), "Sau xác nhận phải hiện Mã BN đầy đủ");
    assert.ok(revealedState.privacy.includes("Đang hiện định danh"), "Nhãn trạng thái phải báo đang hiện định danh");
    console.log("[e2e-dedup] PASS 2: Hiện định danh sau xác nhận.");

    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));
    await capture("03_revealed_light.png");
    await page(() => window.HEADTheme.setMode("dark"));
    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));
    await capture("04_revealed_dark.png");
    await page(() => window.HEADTheme.setMode("light"));
    await page(() => document.getElementById("dedupReviewSection").scrollIntoView({ behavior: "instant", block: "start" }));

    // 3. Unmerge 1 record -> click "Áp dụng gỡ trùng" -> total +1, transparency label appears
    await page(() => {
      const cb = document.querySelector("#dedupGroupList .dedupRowCheck");
      if (!cb) throw new Error("Không thấy ô chọn Gỡ khỏi nhóm");
      cb.click();
    });
    await wait("nút Áp dụng gỡ trùng bật", () => page(() => !document.getElementById("dedupApplyBtn").disabled));
    await page(() => document.getElementById("dedupApplyBtn").click());
    await wait("áp dụng gỡ trùng xong", () =>
      page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length === 7),
    );

    const afterUnmerge = await page(() => ({
      cards: document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length,
      status: document.getElementById("status").textContent || "",
      banner: document.getElementById("dedupUnmergeBanner")?.textContent || "",
      tag: document.getElementById("dedupUnmergeTag")?.textContent || "",
    }));
    const expectedLabel = "Đã gỡ 1 bản ghi khỏi gộp trùng theo quyết định người dùng";
    assert.equal(afterUnmerge.cards, 7, "Còn 7 nhóm gộp trùng sau khi gỡ 1 bản ghi");
    assert.ok(afterUnmerge.status.includes(expectedLabel), "Thanh trạng thái phải có nhãn gỡ trùng");
    assert.ok(afterUnmerge.banner.includes(expectedLabel), "Mục Gộp trùng tab Chất lượng phải có nhãn gỡ trùng");
    assert.ok(afterUnmerge.tag.includes(expectedLabel), "Tiêu đề Danh sách gộp trùng phải có nhãn gỡ trùng");

    await page(() => document.getElementById("dedupUnmergeBanner").scrollIntoView({ behavior: "instant", block: "start" }));
    await capture("05_unmerged_light.png");
    await page(() => window.HEADTheme.setMode("dark"));
    await page(() => document.getElementById("dedupUnmergeBanner").scrollIntoView({ behavior: "instant", block: "start" }));
    await capture("06_unmerged_dark.png");
    await page(() => window.HEADTheme.setMode("light"));

    // Verify Dashboard KPI total +1 & dup -1
    await page(() => document.querySelector('.tab[data-tab="dash"]').click());
    await wait("KPI cập nhật +1", async () => {
      const t = await page(() => document.getElementById("total").textContent.trim());
      return parseNum(t) === baselineTotal + 1;
    });
    const dashAfter = await page(() => ({
      total: document.getElementById("total").textContent.trim(),
      dup: document.getElementById("duplicate").textContent.trim(),
      dupAudit: document.getElementById("dupAudit").textContent.trim(),
    }));
    assert.equal(parseNum(dashAfter.total), baselineTotal + 1, "Lũy tích phải tăng +1");
    assert.equal(parseNum(dashAfter.dup), baselineDup - 1, "Số trùng phải giảm -1");
    assert.ok(dashAfter.dupAudit.includes(expectedLabel), "dupAudit trên Dashboard có nhãn gỡ trùng");
    console.log("[e2e-dedup] PASS 3: Gỡ 1 bản ghi -> lũy tích +1, nhãn minh bạch xuất hiện.");

    // 4. Verify Excel report contains transparency note (count only) & Table 13 updated
    await page(() => document.querySelector('.tab[data-tab="report"]').click());
    await wait("tab Báo cáo dựng xong", () => page(() => document.querySelectorAll("#reportTables table").length >= 13));
    const table13Text = await page(() => {
      const cards = [...document.querySelectorAll("#reportTables .reportCard")];
      const c13 = cards.find((c) => /13\.\s*Gộp trùng/i.test(c.textContent || ""));
      return c13 ? c13.textContent : "";
    });
    assert.ok(table13Text.includes(String(baselineDup - 1)), "Bảng 13 phản ánh đúng số bản ghi trùng sau gỡ");

    const prevDlReport = downloads.length;
    await page(() => document.getElementById("excelBtn").click());
    const reportXlsx = await waitForFile(/^Bao_cao_HIV_\d{8}\.xlsx$/i, prevDlReport);
    const reportWb = XLSX.read(fs.readFileSync(reportXlsx.path), { type: "buffer" });
    const boLocAoa = XLSX.utils.sheet_to_json(reportWb.Sheets["Bo loc"], { header: 1, defval: "" });
    const boLocFlat = boLocAoa.flat().join(" | ");
    assert.ok(boLocFlat.includes(expectedLabel), "Excel báo cáo (Bo loc) phải có nhãn gỡ trùng");
    const allReportText = reportWb.SheetNames.map((sn) =>
      XLSX.utils.sheet_to_json(reportWb.Sheets[sn], { header: 1, defval: "" }).flat().join(" | "),
    ).join("\n");
    assert.ok(
      !allReportText.includes("Võ Đức An") &&
        !allReportText.includes("079089000098") &&
        !/HIV-\d{4}/i.test(allReportText),
      "Excel báo cáo tổng hợp không được chứa định danh hoặc Mã BN",
    );
    console.log("[e2e-dedup] PASS 4a: Excel báo cáo & Bảng 13 cập nhật minh bạch, 0 Mã BN trên toàn bộ sheet.");

    // 5. Verify HTML export contains transparency note and ZERO PII (no names, no CCCD, no Mã BN)
    await page(() => document.getElementById("embedBtn").click());
    await wait("modal Xuất HTML mở", () => page(() => document.getElementById("embedModal").classList.contains("on")));
    await page(() => document.getElementById("embedMake").click());
    await wait("tạo mã HTML xong", () => page(() => (document.getElementById("embedCode").value || "").length > 1000));
    const prevDlHtml = downloads.length;
    await page(() => document.getElementById("embedSave").click());
    const htmlFile = await waitForFile(/Nhung_Web_\d{8}\.html$/i, prevDlHtml);
    await page(() => document.getElementById("embedClose").click());

    const htmlRaw = fs.readFileSync(htmlFile.path, "utf8");
    const gzMatch = /<script[^>]*class="hivx-gz"[^>]*>([^<]+)<\/script>/i.exec(htmlRaw);
    assert.ok(gzMatch, "HTML xuất phải có payload hivx-gz");
    const htmlJsonStr = zlib.gunzipSync(Buffer.from(gzMatch[1].trim(), "base64")).toString("utf8");
    const htmlData = JSON.parse(htmlJsonStr);
    assert.equal(htmlData.dedupUnmerged, 1, "HTML xuất phải ghi dedupUnmerged = 1");
    assert.ok(htmlData.foot.includes(expectedLabel), "Chân trang HTML xuất phải có nhãn gỡ trùng");
    const forbiddenPii = [
      "Võ Đức An", "Ngô Phương An", "Phạm Tuấn Bình", "Ngô Minh Châu",
      "Đỗ Hoài An", "Hoàng Khánh Anh", "Võ Hoài Cường", "Hồ Thùy Anh",
      "079089000098", "079093000148", "079059000663", "079063000808",
      "HIV-0099", "HIV-9005", "HIV-0149", "HIV-9006",
    ];
    for (const token of forbiddenPii) {
      assert.ok(!htmlRaw.includes(token) && !htmlJsonStr.includes(token), `HTML xuất KHÔNG được chứa định danh: ${token}`);
    }
    console.log("[e2e-dedup] PASS 4b: HTML xuất có ghi chú số N và 0 định danh (họ tên / CCCD / Mã BN).");

    // 6. Back to Quality tab -> Export Dedup Excel (HEAD_DS_gop_trung_<ngay>.xlsx)
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("nút xuất Excel gộp trùng", () => page(() => Boolean(document.getElementById("dedupExportXlsxBtn"))));
    const prevDlDedupXlsx = downloads.length;
    await page(() => document.getElementById("dedupExportXlsxBtn").click());
    await wait("hộp xác nhận xuất Excel mở", () => page(() => Boolean(document.getElementById("dedupConfirmDialog")?.open)));
    await page(() => document.getElementById("dedupConfirmOk").click());
    const dedupXlsx = await waitForFile(/^HEAD_DS_gop_trung_\d{8}\.xlsx$/i, prevDlDedupXlsx);
    const dedupWb = XLSX.read(fs.readFileSync(dedupXlsx.path), { type: "buffer" });
    const dedupAoa = XLSX.utils.sheet_to_json(dedupWb.Sheets[dedupWb.SheetNames[0]], { header: 1, defval: "" });
    assert.deepEqual(dedupAoa[0], [
      "Nhóm", "Bước", "Khóa đầy đủ", "Vai trò", "Dòng file", "Mã BN",
      "Họ tên", "Giới", "Năm sinh", "CCCD", "CMND", "Ngày XNKĐ", "Trạng thái gỡ",
    ]);
    assert.ok(dedupAoa.length >= 17, "Phải có 1 dòng tiêu đề + ít nhất 16 dòng bản ghi");
    const hasUnmergedRow = dedupAoa.slice(1).some((row) => row[12] === "Đã gỡ");
    assert.ok(hasUnmergedRow, "Excel danh sách gộp trùng phải có bản ghi trạng thái Đã gỡ");
    console.log("[e2e-dedup] PASS 5: Xuất Excel HEAD_DS_gop_trung (<ngày>.xlsx) hợp lệ:", dedupXlsx.filename);

    // 7. Export decisions JSON -> Undo All -> Verify baseline restored -> Import JSON -> Verify restored
    const prevDlJson = downloads.length;
    await page(() => document.getElementById("dedupExportJsonBtn").click());
    await wait("hộp xác nhận xuất JSON mở", () => page(() => Boolean(document.getElementById("dedupConfirmDialog")?.open)));
    await page(() => document.getElementById("dedupConfirmOk").click());
    const decJson = await waitForFile(/^HEAD_quyet_dinh_go_trung_\d{8}\.json$/i, prevDlJson);
    const parsedDec = JSON.parse(fs.readFileSync(decJson.path, "utf8"));
    assert.equal(parsedDec.schema, "head-dedup-exclusions");
    assert.equal(parsedDec.decisions.length, 1);
    assert.ok(parsedDec.exportedAt, "JSON quyết định phải có ngày xuất");
    console.log("[e2e-dedup] PASS 6a: Xuất quyết định gỡ trùng JSON:", decJson.filename, parsedDec.decisions);

    // Click "Hoàn tác tất cả" -> baseline restored
    await page(() => document.getElementById("dedupUndoAllBtn").click());
    await wait("hoàn tác về 8 nhóm", () =>
      page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length === 8),
    );
    await page(() => document.querySelector('.tab[data-tab="dash"]').click());
    await wait("lũy tích về ban đầu", async () => {
      const t = await page(() => document.getElementById("total").textContent.trim());
      return parseNum(t) === baselineTotal;
    });
    const afterUndo = await page(() => ({
      total: document.getElementById("total").textContent.trim(),
      dup: document.getElementById("duplicate").textContent.trim(),
      status: document.getElementById("status").textContent.trim(),
    }));
    assert.equal(parseNum(afterUndo.total), baselineTotal, "Hoàn tác: lũy tích phải về như ban đầu");
    assert.equal(parseNum(afterUndo.dup), baselineDup, "Hoàn tác: số trùng phải về như ban đầu");
    assert.ok(!afterUndo.status.includes("Đã gỡ"), "Hoàn tác: không còn nhãn Đã gỡ");
    console.log("[e2e-dedup] PASS 6b: Hoàn tác tất cả -> số liệu về đúng như ban đầu.");

    // Import JSON back -> verify matched 1, unmatched 0, total +1
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("input nạp JSON sẵn sàng", () => page(() => Boolean(document.getElementById("dedupImportJsonInput"))));
    await setFileInput("#dedupImportJsonInput", decJson.path);
    await wait("nạp quyết định xong", () =>
      page(() => (document.getElementById("dedupImportNote")?.textContent || "").includes("khớp 1 quyết định")),
    );
    const importState = await page(() => ({
      note: document.getElementById("dedupImportNote")?.textContent || "",
      cards: document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length,
    }));
    assert.ok(importState.note.includes("khớp 1 quyết định") && importState.note.includes("không khớp 0 quyết định"));
    assert.equal(importState.cards, 7, "Sau khi nạp quyết định: còn 7 nhóm gộp trùng");
    await page(() => document.querySelector('.tab[data-tab="dash"]').click());
    await wait("lũy tích +1 sau nạp quyết định", async () => {
      const t = await page(() => document.getElementById("total").textContent.trim());
      return parseNum(t) === baselineTotal + 1;
    });
    console.log("[e2e-dedup] PASS 6c: Nạp lại quyết định JSON -> khớp 1, lũy tích +1.");

    // Final undo so state is clean
    await page(() => document.querySelector('.tab[data-tab="quality"]').click());
    await wait("nút Hoàn tác sẵn sàng", () => page(() => !document.getElementById("dedupUndoAllBtn")?.disabled));
    await page(() => document.getElementById("dedupUndoAllBtn").click());
    await wait("trở về 8 nhóm", () =>
      page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length === 8),
    );

    // 8. Verify VIEN tier (allowIdentifiedExports === false): hides reveal/export buttons, shows count table, still allows masked unmerge
    await page(() => {
      const btn = document.getElementById("wlcChangeTierBtn");
      if (!btn) throw new Error("Không thấy nút Đổi tuyến");
      btn.click();
    });
    await wait("màn hình đổi tuyến mở", () => page(() => !document.getElementById("headWelcome").hidden));
    await page(() => {
      document.querySelector('#headWelcome [data-tier="VIEN"]').click();
    });
    await wait("dropdown Viện sẵn sàng", () =>
      page(() => {
        const sel = document.getElementById("wlcInstituteSelect");
        return Boolean(sel && sel.options.length > 1);
      }),
    );
    await page(() => {
      const sel = document.getElementById("wlcInstituteSelect");
      const opt = [...sel.options].find((o) => o.value === "IPHCM");
      sel.value = opt ? opt.value : sel.options[1].value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      document.getElementById("wlcSkipBtn").click();
    });
    await wait("banner phân tích lại hiện", () => page(() => !document.getElementById("tierReanalyzeBanner").hidden));
    await page(() => document.getElementById("tierReanalyzeBtn").click());
    await wait("phân tích lại tuyến Viện xong", () =>
      page(() => document.getElementById("tierReanalyzeBanner").hidden && Boolean(document.getElementById("dedupMaskedDetails"))),
    );
    const vienState = await page(() => ({
      hasRevealBtn: Boolean(document.getElementById("dedupRevealBtn")),
      hasExportXlsx: Boolean(document.getElementById("dedupExportXlsxBtn")),
      hasExportJson: Boolean(document.getElementById("dedupExportJsonBtn")),
      hasMaskedDetails: Boolean(document.getElementById("dedupMaskedDetails")),
      detailsOpenByDefault: Boolean(document.getElementById("dedupMaskedDetails")?.open),
      privacy: document.getElementById("dedupPrivacyTag")?.textContent || "",
      text: document.getElementById("dedupReviewSection")?.textContent || "",
    }));
    assert.equal(vienState.hasRevealBtn, false, "Tuyến Viện phải ẩn nút Hiện định danh");
    assert.equal(vienState.hasExportXlsx, false, "Tuyến Viện phải ẩn nút Xuất Excel gộp trùng");
    assert.equal(vienState.hasExportJson, false, "Tuyến Viện phải ẩn nút Xuất quyết định JSON");
    assert.equal(vienState.hasMaskedDetails, true, "Tuyến Viện vẫn cho gỡ trùng ở chế độ che định danh");
    assert.equal(vienState.detailsOpenByDefault, false, "Tuyến Viện mặc định chỉ hiện bảng đếm theo bước");
    assert.ok(vienState.privacy.includes("Đang che định danh"), "Tuyến Viện phải giữ nhãn che toàn bộ định danh");
    assert.ok(!vienState.text.includes("Võ Đức An") && !vienState.text.includes("079089000098"), "Tuyến Viện tuyệt đối không lộ họ tên/CCCD");
    assert.ok(!vienState.text.includes("HIV-0099") && !/HIV-\d{4}/i.test(vienState.text), "Tuyến Viện tuyệt đối không lộ Mã BN đầy đủ");
    assert.ok(vienState.text.includes("HI****99"), "Tuyến Viện phải vẫn che Mã BN (HI****99)");
    // Open masked details, verify searching by Mã BN does NOT leak matches on VIEN, and verify unmerge works!
    await page(() => {
      document.getElementById("dedupMaskedDetails").open = true;
      const inp = document.getElementById("dedupSearch");
      inp.value = "HIV-0099";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert.equal(
      await page(() => document.querySelectorAll("#dedupReviewSection .dedupGroupCard").length),
      0,
      "Tuyến Viện không cho tìm kiếm theo Mã BN",
    );
    await page(() => {
      const inp = document.getElementById("dedupSearch");
      inp.value = "";
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      const cb = document.querySelector("#dedupGroupList .dedupRowCheck");
      if (!cb) throw new Error("Không thấy checkbox gỡ trùng trên tuyến Viện");
      cb.click();
      document.getElementById("dedupApplyBtn").click();
    });
    await wait("gỡ trùng chế độ che trên tuyến Viện thành công", () =>
      page((lbl) => (document.getElementById("status")?.textContent || "").includes(lbl), expectedLabel),
    );
    console.log("[e2e-dedup] PASS 7: Tuyến Viện ẩn nút hiện/xuất định danh, giữ che Mã BN (HI****99), không cho tìm theo Mã BN, vẫn gỡ trùng được ở chế độ che.");

    // Check offline audit log & errors
    assert.equal(errors.length, 0, "Có lỗi runtime/CSP: " + errors.join("; "));
    const auditLogPath = path.join(profile, "offline-audit.log");
    const blocked = fs.existsSync(auditLogPath)
      ? fs.readFileSync(auditLogPath, "utf8").split(/\r?\n/).filter(Boolean)
      : [];
    assert.equal(blocked.length, 0, "Có request mạng bị chặn: " + blocked.join("; "));

    const report = {
      status: "PASS",
      variant,
      baselineTotal,
      baselineDup,
      screenshots: [
        "01_masked_light.png",
        "02_masked_dark.png",
        "03_revealed_light.png",
        "04_revealed_dark.png",
        "05_unmerged_light.png",
        "06_unmerged_dark.png",
      ],
      exports: {
        dedupXlsx: dedupXlsx.filename,
        decisionsJson: decJson.filename,
        reportXlsx: reportXlsx.filename,
        htmlEmbed: htmlFile.filename,
      },
      blockedRequests: blocked.length,
    };
    fs.writeFileSync(path.join(outputDir, "result.json"), JSON.stringify(report, null, 2) + "\n");
    console.log("PASS e2e/dedup-review:", JSON.stringify(report));
    app.exit(0);
  } catch (err) {
    console.error("FAIL e2e/dedup-review:", err);
    app.exit(1);
  } finally {
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {}
  }
}

if (process.versions.electron) runElectron();
else launch();
