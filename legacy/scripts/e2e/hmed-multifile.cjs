"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const splitDir = path.join(root, "testdata", "hmed_split");
const output = path.join(root, "out", "e2e-hmed-multi");

function launch() {
  const variant = (process.argv[2] || "HEAD").toUpperCase();
  assert.ok(["HEAD", "TINH", "VIEN"].includes(variant), "Dùng node scripts/e2e/hmed-multifile.cjs [HEAD|TINH|VIEN]");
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
  assert.ok(executable, "Không tìm thấy electron.exe. Đặt ELECTRON_PATH trỏ đến file chạy HEAD đang có.");
  const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const { spawn } = require("node:child_process");
  const child = spawn(executable, [__filename, "--variant=" + variant], { cwd: root, env, stdio: "inherit" });
  const timeout = setTimeout(() => {
    console.error("Hết 240 giây chờ kiểm thử E2E HMED multifile.");
    process.exitCode = 124;
    child.kill();
  }, 240_000);
  child.once("error", (error) => {
    clearTimeout(timeout);
    console.error(error);
    process.exitCode = 1;
  });
  child.once("exit", (code) => {
    clearTimeout(timeout);
    process.exitCode ||= code ?? 1;
  });
}

async function runElectron() {
  const { app } = require("electron");
  const variant = process.argv.find((arg) => arg.startsWith("--variant="))?.split("=")[1] || "HEAD";
  const build = path.join(root, "out", variant);
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;

  if (!fs.existsSync(path.join(splitDir, "expected.json"))) {
    require(path.join(root, "scripts", "make-hmed-split.cjs")).generate();
  }
  const expected = JSON.parse(fs.readFileSync(path.join(splitDir, "expected.json"), "utf8"));

  fs.mkdirSync(output, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-hmed-multi-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const errors = [];
  app.on("browser-window-created", (_event, candidate) => {
    if (win) return;
    win = candidate;
    const contents = win.webContents;
    contents.setBackgroundThrottling(false);
    contents.on("preload-error", (_event, _file, error) => errors.push(String(error)));
    contents.on("render-process-gone", (_event, details) => errors.push("Renderer: " + details.reason));
    contents.on("console-message", (event, level, message) => {
      const msg = typeof event?.message === "string" ? event.message : message;
      const lvl = typeof event?.level === "string" || typeof event?.level === "number" ? event.level : level;
      if (lvl === "error" || lvl === 3 || /content security policy|\brefused\b/i.test(msg || "")) {
        errors.push("Console/CSP: " + msg);
      }
    });
  });

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function wait(label, probe, timeout = 30_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const result = await probe();
      if (result) return result;
      await sleep(120);
    }
    throw new Error("Hết thời gian chờ " + label);
  }

  require(path.join(build, "main.js"));
  await wait("khởi động dashboard", () => win && win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  const page = (fn, ...args) => win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
  await wait("khởi tạo HEADData & HEADLinkUI", () => page(() => !!window.HEADData && !!window.HEADLinkUI && !!window.HEADHmed));

  // Chọn tuyến TINH (TP. Hồ Chí Minh - 79) trên màn chào mừng
  await wait("nạp danh sách tỉnh", () => page(() => (document.querySelectorAll("#wlcProvinceSelect option").length || 0) > 1));
  await page(() => {
    document.querySelector('#wlcTierCards [data-tier="TINH"]')?.click();
    const sel = document.getElementById("wlcProvinceSelect");
    if (sel) {
      sel.value = "79";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

  async function setFiles(selector, fileNames) {
    const payload = fileNames.map((name) => ({
      name,
      encoded: fs.readFileSync(path.join(splitDir, name)).toString("base64"),
    }));
    await page(
      (sel, list) => {
        const dt = new DataTransfer();
        for (const item of list) {
          const bytes = Uint8Array.from(atob(item.encoded), (ch) => ch.charCodeAt(0));
          dt.items.add(new File([bytes], item.name));
        }
        const input = document.querySelector(sel);
        if (!input) throw new Error("Không tìm thấy input: " + sel);
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      },
      selector,
      payload,
    );
  }

  const click = (selector) =>
    page((sel) => {
      const btn = document.querySelector(sel);
      if (!btn || btn.disabled) throw new Error("Nút chưa sẵn sàng: " + sel);
      btn.click();
    }, selector);

  const setTheme = async (mode) => {
    await page((m) => {
      const btn = document.querySelector('#headThemeSwitch [data-theme-mode="' + m + '"]');
      if (!btn) throw new Error("Không tìm thấy nút chuyển giao diện: " + m);
      btn.click();
    }, mode);
    await wait("áp dụng giao diện " + mode, () =>
      page((m) => document.documentElement.getAttribute("data-theme") === m, mode),
    );
    await sleep(300);
  };

  const shot = async (name, selector) => {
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
    }, selector || null);
    await sleep(350);
    const img = await win.webContents.capturePage();
    assert.ok(!img.isEmpty(), "Ảnh chụp rỗng: " + name);
    const dest = path.join(output, name);
    fs.writeFileSync(dest, img.toPNG());
    return { dest, img };
  };

  const avgBrightness = (img) => {
    const bmp = img.toBitmap();
    let sum = 0;
    let count = 0;
    for (let i = 0; i < bmp.length; i += 400) {
      sum += (bmp[i] + bmp[i + 1] + bmp[i + 2]) / 3;
      count++;
    }
    return count ? sum / count : 0;
  };

  // 1. Mở tab Phân tích HMED, kiểm tra trạng thái trống
  await click("#tabHmed");
  await wait("mở tab HMED", () => page(() => !document.getElementById("hmedRoot").hidden && !document.getElementById("hmedEmptyState").hidden));

  // 2. Lần đầu nạp 2 file của bộ (a): a_part1.xlsx + a_part2.xlsx
  await setFiles("#lk-hmed", ["a_part1.xlsx", "a_part2.xlsx"]);
  const count2 = expected.setA.counts[0] + expected.setA.counts[1]; // 624
  await wait("nạp 2 file đầu bộ (a)", () =>
    page((exp) => window.HEADData.hmed?.patients?.length === exp && !document.getElementById("hmedWorkspace").hidden, count2),
  );
  const after2 = await page(() => ({
    kpiTotal: document.getElementById("hmedKpiTotal")?.textContent.trim(),
    summary: document.getElementById("hmedFilesSummary")?.textContent.trim(),
    rows: [...document.querySelectorAll("#hmedFilesList tbody tr td.hmed-file-name")].map((td) => td.textContent.trim()),
  }));
  assert.equal(after2.kpiTotal, String(count2));
  assert.equal(after2.summary, `Đã nạp 2 file · ${count2} bệnh nhân · gộp 0 bệnh nhân trùng giữa các file · nối 0 ca chuyển OPC · 0 nghi trùng`);
  assert.deepEqual(after2.rows, ["a_part1.xlsx", "a_part2.xlsx"]);

  // 3. Bấm nút "Thêm file HMED" (#hmedAddBtn) rồi nạp file thứ 3 (a_part3.xlsx)
  const triggeredInputId = await page(() => {
    let clickedId = "";
    const origClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      clickedId = this.id || "";
    };
    try {
      const btn = document.getElementById("hmedAddBtn");
      if (!btn || btn.disabled) throw new Error("Nút #hmedAddBtn chưa sẵn sàng");
      btn.click();
    } finally {
      HTMLInputElement.prototype.click = origClick;
    }
    return clickedId;
  });
  assert.equal(triggeredInputId, "lk-hmed-add", "Bấm Thêm file HMED phải kích hoạt #lk-hmed-add");
  await setFiles("#lk-hmed-add", ["a_part3.xlsx"]);
  await wait("nạp bổ sung file thứ 3", () =>
    page((exp) => window.HEADData.hmed?.patients?.length === exp && !window.HEADLinkUI.isBusy(), expected.setA.mergedTotal),
  );

  const after3Hmed = await page(() => ({
    kpiTotal: document.getElementById("hmedKpiTotal")?.textContent.trim(),
    kpiActive: document.getElementById("hmedKpiActive")?.textContent.trim(),
    kpiTransIn: document.getElementById("hmedKpiTransIn")?.textContent.trim(),
    kpiTransOut: document.getElementById("hmedKpiTransOut")?.textContent.trim(),
    summary: document.getElementById("hmedFilesSummary")?.textContent.trim(),
    rows: [...document.querySelectorAll("#hmedFilesList tbody tr td.hmed-file-name")].map((td) => td.textContent.trim()),
  }));
  assert.equal(after3Hmed.kpiTotal, String(expected.setA.mergedTotal));
  assert.equal(after3Hmed.summary, `Đã nạp 3 file · ${expected.setA.mergedTotal} bệnh nhân · gộp 0 bệnh nhân trùng giữa các file · nối 0 ca chuyển OPC · 3 nghi trùng (cùng cơ sở 3)`);
  assert.deepEqual(after3Hmed.rows, ["a_part1.xlsx", "a_part2.xlsx", "a_part3.xlsx"]);

  // 4. Thử nạp lại file trùng a_part1.xlsx => phải bỏ qua và báo cho người dùng
  await setFiles("#lk-hmed-add", ["a_part1.xlsx"]);
  await wait("bỏ qua file trùng", () =>
    page(() => !window.HEADLinkUI.isBusy() && (document.getElementById("hmedFileNotices")?.textContent || "").includes("a_part1.xlsx")),
  );
  const dupCheck = await page(() => ({
    total: window.HEADData.hmed?.patients?.length,
    rowCount: document.querySelectorAll("#hmedFilesList tbody tr").length,
    notice: document.getElementById("hmedFileNotices")?.textContent.trim(),
  }));
  assert.equal(dupCheck.total, expected.setA.mergedTotal);
  assert.equal(dupCheck.rowCount, 3);
  assert.match(dupCheck.notice, /bỏ qua 1 file trùng/i);

  // 5. Chụp ảnh danh sách file ở chế độ Sáng (tab HMED & tab Ghép nối)
  await setTheme("light");
  const screenshots = {};
  const sHmedLight = await shot("hmed-files-light.png", "#hmedFilesPanel");
  screenshots.hmedLight = sHmedLight.dest;
  assert.ok(avgBrightness(sHmedLight.img) > 180, "hmed-files-light.png phải ở chế độ sáng");

  await click("#tabLinkage");
  await wait("mở tab Ghép nối", () => page(() => !document.getElementById("head-linkage").hidden));
  const after3Linkage = await page(() => ({
    opcTotal: document.querySelector('[data-kpi="opc-total"] strong')?.textContent.trim(),
    summary: document.getElementById("lk-hmed-files-summary")?.textContent.trim(),
    rows: [...document.querySelectorAll("#lk-hmed-files-list tbody tr td:first-child")].map((td) => td.textContent.trim()),
  }));
  assert.equal(after3Linkage.opcTotal, String(expected.setA.mergedTotal));
  assert.equal(after3Linkage.summary, after3Hmed.summary);
  assert.deepEqual(after3Linkage.rows, ["a_part1.xlsx", "a_part2.xlsx", "a_part3.xlsx"]);
  const sLinkLight = await shot("linkage-files-light.png", "#lk-hmed-files-panel");
  screenshots.linkageLight = sLinkLight.dest;
  assert.ok(avgBrightness(sLinkLight.img) > 180, "linkage-files-light.png phải ở chế độ sáng");

  // 6. Chuyển sang chế độ Tối và chụp ảnh danh sách file ở cả 2 tab
  await setTheme("dark");
  const sLinkDark = await shot("linkage-files-dark.png", "#lk-hmed-files-panel");
  screenshots.linkageDark = sLinkDark.dest;
  assert.ok(avgBrightness(sLinkDark.img) < 80, "linkage-files-dark.png phải ở chế độ tối");

  await click("#tabHmed");
  await wait("quay lại tab HMED (chế độ tối)", () => page(() => !document.getElementById("hmedRoot").hidden));
  await sleep(300);
  const sHmedDark = await shot("hmed-files-dark.png", "#hmedFilesPanel");
  screenshots.hmedDark = sHmedDark.dest;
  assert.ok(avgBrightness(sHmedDark.img) < 80, "hmed-files-dark.png phải ở chế độ tối");

  // Quay lại chế độ sáng
  await setTheme("light");

  // 7. Gỡ một file (a_part2.xlsx) từ tab HMED => kiểm tra số liệu cả 2 tab cập nhật ngay
  const expectedAfterRemove = expected.setA.counts[0] + expected.setA.counts[2]; // 312 + 313 = 625
  await page(() => {
    const rows = [...document.querySelectorAll("#hmedFilesList tbody tr")];
    const target = rows.find((tr) => tr.querySelector("td.hmed-file-name")?.textContent.trim() === "a_part2.xlsx");
    if (!target) throw new Error("Không tìm thấy dòng a_part2.xlsx để gỡ");
    target.querySelector("button[data-remove-hmed-file]").click();
  });
  await wait("gỡ a_part2.xlsx", () =>
    page((exp) => window.HEADData.hmed?.patients?.length === exp && !window.HEADLinkUI.isBusy(), expectedAfterRemove),
  );
  const afterRemoveHmed = await page(() => ({
    kpiTotal: document.getElementById("hmedKpiTotal")?.textContent.trim(),
    summary: document.getElementById("hmedFilesSummary")?.textContent.trim(),
    rows: [...document.querySelectorAll("#hmedFilesList tbody tr td.hmed-file-name")].map((td) => td.textContent.trim()),
  }));
  assert.equal(afterRemoveHmed.kpiTotal, String(expectedAfterRemove));
  assert.equal(afterRemoveHmed.summary, `Đã nạp 2 file · ${expectedAfterRemove} bệnh nhân · gộp 0 bệnh nhân trùng giữa các file · nối 0 ca chuyển OPC · 3 nghi trùng (cùng cơ sở 3)`);
  assert.deepEqual(afterRemoveHmed.rows, ["a_part1.xlsx", "a_part3.xlsx"]);

  await click("#tabLinkage");
  await wait("kiểm tra tab Ghép nối sau khi gỡ 1 file", () => page(() => !document.getElementById("head-linkage").hidden));
  const afterRemoveLinkage = await page(() => ({
    opcTotal: document.querySelector('[data-kpi="opc-total"] strong')?.textContent.trim(),
    summary: document.getElementById("lk-hmed-files-summary")?.textContent.trim(),
    rows: [...document.querySelectorAll("#lk-hmed-files-list tbody tr td:first-child")].map((td) => td.textContent.trim()),
  }));
  assert.equal(afterRemoveLinkage.opcTotal, String(expectedAfterRemove));
  assert.equal(afterRemoveLinkage.summary, afterRemoveHmed.summary);
  assert.deepEqual(afterRemoveLinkage.rows, ["a_part1.xlsx", "a_part3.xlsx"]);

  // 8. Nạp bộ (c): 2 tỉnh cũ có 10 ca chuyển OPC => kiểm tra gộp đúng 10 trên cả 2 tab
  await setFiles("#lk-hmed", expected.setC.files);
  await wait("nạp bộ (c) 10 ca chuyển OPC", () =>
    page((exp) => window.HEADData.hmed?.patients?.length === exp && !window.HEADLinkUI.isBusy(), expected.setC.mergedTotal),
  );
  const setCLinkage = await page(() => ({
    opcTotal: document.querySelector('[data-kpi="opc-total"] strong')?.textContent.trim(),
    summary: document.getElementById("lk-hmed-files-summary")?.textContent.trim(),
  }));
  assert.equal(setCLinkage.opcTotal, String(expected.setC.mergedTotal));
  assert.equal(setCLinkage.summary, `Đã nạp 2 file · ${expected.setC.mergedTotal} bệnh nhân · gộp 10 bệnh nhân trùng giữa các file · nối 10 ca chuyển OPC (CCCD 10) · 0 nghi trùng`);

  await click("#tabHmed");
  await wait("xác nhận bộ (c) trên tab HMED", () => page(() => document.getElementById("hmedKpiTotal")?.textContent.trim() === "200"));
  const setCHmed = await page(() => ({
    kpiTotal: document.getElementById("hmedKpiTotal")?.textContent.trim(),
    summary: document.getElementById("hmedFilesSummary")?.textContent.trim(),
  }));
  assert.equal(setCHmed.summary, setCLinkage.summary);

  // 8b. Nạp bộ (d): chuyển OPC mang UUID mới theo 4 khóa + ca mồi nghi trùng => xác nhận dòng tóm tắt trên cả 2 tab
  await setFiles("#lk-hmed", expected.setD.files);
  await wait("nạp bộ (d) nối ca chuyển OPC theo 4 khóa", () =>
    page((exp) => window.HEADData.hmed?.patients?.length === exp && !window.HEADLinkUI.isBusy(), expected.setD.mergedTotal),
  );
  const expectedSetDSummary =
    `Đã nạp 2 file · ${expected.setD.mergedTotal} bệnh nhân · gộp ${expected.setD.mergedCrossFile} bệnh nhân trùng giữa các file · nối 17 ca chuyển OPC (CCCD 5 · CMND 4 · BHYT 4 · HT+NS+Giới+XNKĐ 4) · 5 nghi trùng (khớp nhiều hồ sơ 1 · mâu thuẫn thông tin 2 · đợt điều trị chồng lấn 1 · cùng cơ sở 1)`;
  await wait("cập nhật tab HMED cho bộ (d)", () =>
    page((exp) => document.getElementById("hmedKpiTotal")?.textContent.trim() === String(exp), expected.setD.mergedTotal),
  );
  const setDHmed = await page(() => ({
    kpiTotal: document.getElementById("hmedKpiTotal")?.textContent.trim(),
    summary: document.getElementById("hmedFilesSummary")?.textContent.trim(),
  }));
  assert.equal(setDHmed.summary, expectedSetDSummary);

  await click("#tabLinkage");
  await wait("xác nhận bộ (d) trên tab Ghép nối", () => page(() => !document.getElementById("head-linkage").hidden));
  const setDLinkage = await page(() => ({
    opcTotal: document.querySelector('[data-kpi="opc-total"] strong')?.textContent.trim(),
    summary: document.getElementById("lk-hmed-files-summary")?.textContent.trim(),
  }));
  assert.equal(setDLinkage.opcTotal, String(expected.setD.mergedTotal));
  assert.equal(setDLinkage.summary, expectedSetDSummary);
  await click("#tabHmed");
  await wait("quay lại tab HMED trước khi gỡ tất cả", () => page(() => !document.getElementById("hmedRoot").hidden));

  // 9. Bấm "Gỡ tất cả" => trở về trạng thái trống
  await click("#hmedClearFilesBtn");
  await wait("gỡ tất cả file HMED", () =>
    page(() => window.HEADData.hmed === null && !document.getElementById("hmedEmptyState").hidden && !window.HEADLinkUI.isBusy()),
  );

  // Kiểm tra offline audit log
  const auditFile = path.join(profile, "offline-audit.log");
  if (fs.existsSync(auditFile)) assert.equal(fs.readFileSync(auditFile, "utf8").trim(), "");

  const summaryOut = {
    variant,
    after2,
    after3Hmed,
    after3Linkage,
    dupCheck,
    afterRemoveHmed,
    afterRemoveLinkage,
    setCLinkage,
    setCHmed,
    screenshots: Object.fromEntries(Object.entries(screenshots).map(([k, v]) => [k, path.relative(root, v)])),
  };
  fs.writeFileSync(path.join(output, "result.json"), JSON.stringify(summaryOut, null, 2) + "\n");
  console.log("PASS E2E HMED multifile (" + variant + ") •", summaryOut.screenshots);
}

if (process.versions.electron) {
  runElectron()
    .then(() => require("electron").app.exit(0))
    .catch((error) => {
      console.error(error);
      require("electron").app.exit(1);
    });
} else if (require.main === module) {
  launch();
}
