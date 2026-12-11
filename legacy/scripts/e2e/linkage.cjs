const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const fixture = (...parts) => path.join(root, "testdata", ...parts);
const output = path.join(root, "out", "e2e-linkage");

function launch() {
  const variant = (process.argv[2] || "HEAD").toUpperCase();
  assert.ok(["HEAD", "TINH", "VIEN"].includes(variant), "Dùng node scripts/e2e/linkage.cjs [head|tinh|vien]");
  const release = path.resolve(root, "..", "HIV_Surveillance_Dashboard_TINH_v9.17.1.exe",
    "source code", "HIV_Dashboard_v9.17.1", "HIV_Dashboard_v9.17.1", "TINH", "app");
  const candidates = [process.env.ELECTRON_PATH, ...[root, release].map(base =>
    path.join(base, "node_modules", "electron", "dist", "electron.exe"))].filter(Boolean);
  const executable = candidates.find(file => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  assert.ok(executable, "Không tìm thấy electron.exe. Đặt ELECTRON_PATH trỏ đến file chạy HEAD đang có.");
  const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const { spawn } = require("node:child_process");
  const child = spawn(executable, [__filename, "--variant=" + variant], { cwd: root, env, stdio: "inherit" });
  const timeout = setTimeout(() => {
    console.error("Hết 300 giây chờ kiểm thử ghép nối.");
    process.exitCode = 124;
    child.kill();
  }, 300_000);
  child.once("error", error => {
    clearTimeout(timeout);
    console.error(error);
    process.exitCode = 1;
  });
  child.once("exit", code => {
    clearTimeout(timeout);
    process.exitCode ||= code ?? 1;
  });
}

async function runElectron() {
  const { app, dialog } = require("electron");
  const variant = process.argv.find(arg => arg.startsWith("--variant="))?.split("=")[1] || "HEAD";
  assert.ok(["HEAD", "TINH", "VIEN"].includes(variant));
  const build = path.join(root, "out", variant);
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;
  const expected = JSON.parse(fs.readFileSync(fixture("synth", "expected.json"), "utf8"));
  if (!fs.existsSync(fixture("synth", "tt05_expected.json"))) {
    require(path.join(root, "scripts", "make-synth-tt05.cjs")).main();
  }
  const tt05Expected = JSON.parse(fs.readFileSync(fixture("synth", "tt05_expected.json"), "utf8"));
  const fmtVi = (n) => Number(n).toLocaleString("vi-VN");
  const downloadPrefix = {
    reconciliation: "HEAD_Danh_sach_doi_soat",
    warnings: "HEAD_Ca_chua_khop_Canh_bao",
    combined: "HEAD_Bo_du_lieu_chung",
    deaths: "HEAD_Doi_soat_tu_vong_A6",
  };

  fs.mkdirSync(output, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-linkage-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";
  let win;
  const downloads = [];
  const errors = [];
  dialog.showSaveDialog = async (options) => {
    const filename = path.basename(options?.defaultPath || "export.xlsx");
    const target = path.join(output, filename);
    fs.rmSync(target, { force: true });
    const record = { filename, path: target, state: "progressing", method: "ipc-save" };
    downloads.push(record);
    return { canceled: false, filePath: target };
  };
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
    contents.session.on("will-download", (_event, item) => {
      const filename = path.basename(item.getFilename());
      const record = { filename, path: path.join(output, filename), state: "progressing" };
      item.setSavePath(record.path);
      item.once("done", (_event, state) => { record.state = state; });
      downloads.push(record);
    });
  });
  const pause = () => new Promise(resolve => setTimeout(resolve, 120));
  async function wait(label, probe, timeout = 30_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const result = await probe();
      if (result) return result;
      await pause();
    }
    throw new Error("Hết thời gian chờ " + label);
  }

  // Chạy chính bản build phát hành để kiểm thử CSP, preload và đường tải tệp.
  require(path.join(build, "main.js"));
  await wait("khởi động dashboard", () => win && win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  const page = (fn, ...args) => win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);
  await wait("khởi tạo module ghép nối", () => page(() => !!window.HEADData && !!window.HEADBridge));
  // Chọn tuyến TINH (TP. Hồ Chí Minh - 79) trên màn chào mừng trước khi nạp dữ liệu
  await wait("nạp danh sách tỉnh vào màn chọn tuyến", () => page(() => (document.querySelectorAll("#wlcProvinceSelect option").length || 0) > 1));
  await page(() => {
    document.querySelector('#wlcTierCards [data-tier="TINH"]')?.click();
    const sel = document.getElementById("wlcProvinceSelect");
    if (sel) {
      sel.value = "79";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

  async function file(selector, ...parts) {
    const source = fixture(...parts);
    const encoded = fs.readFileSync(source).toString("base64");
    await page((selector, filename, encoded) => {
      const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], filename));
      const input = document.querySelector(selector);
      input.files = data.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, selector, path.basename(source), encoded);
  }
  const click = selector => page(selector => {
    const button = document.querySelector(selector);
    if (!button || button.disabled) throw new Error("Nút chưa sẵn sàng: " + selector);
    button.click();
  }, selector);
  const select = (selector, value) => page((selector, value) => {
    const input = document.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, selector, value);
  const status = () => page(() => {
    const label = document.getElementById("lk-status");
    if (label.dataset.error === "true") throw new Error(label.textContent);
    return label.textContent;
  });
  const shot = async (name, selector) => {
    let timer;
    try {
      const destination = path.join(output, name);
      fs.rmSync(destination, { force: true });
      const image = await Promise.race([
        page((sel) => {
          if (sel) {
            const el = document.querySelector(sel);
            if (el) el.scrollIntoView({ block: "start" });
          } else {
            window.scrollTo(0, 0);
          }
        }, selector || null).then(pause).then(() => win.webContents.capturePage()),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Hết 8000 ms chờ chụp ảnh")), 8_000);
        }),
      ]);
      if (image.isEmpty()) throw new Error("Ảnh chụp rỗng");
      fs.writeFileSync(destination, image.toPNG());
    } catch (error) {
      console.warn("[e2e-linkage] WARN " + name + " - " + error.message);
    } finally {
      clearTimeout(timer);
    }
  };

  await file("#file", "HIV_INFO_DATA_mau.xlsx");
  await click("#analyze");
  const hivCount = await wait("phân tích HIV INFO", () => page(() => {
    const status = document.getElementById("status");
    if (status.querySelector(".bad") && !status.querySelector(".good")) throw new Error(status.textContent);
    return status.textContent.includes("Phân tích xong") && window.HEADBridge.getHivRecords().length;
  }), 120_000);
  const secInfo = await page(() => window.HEADBridge.getSecondaryRemovedCount?.() || { total: 0 });
  assert.equal(secInfo.total, 13);
  assert.equal(hivCount, expected.hivCount - 13);
  await click("#tabLinkage");
  await wait("hiển thị Nguồn dữ liệu", () => page(() => !document.getElementById("head-linkage").hidden));

  // Tuyến TINH: tab #tabA6 và nút chọn file A6 (#lk-pick-a6) phải ẩn hoàn toàn.
  const tinhBeforeRun = await page(() => ({
    tabA6Hidden: document.getElementById("tabA6")?.hidden === true,
    tabA6Rects: document.getElementById("tabA6")?.getClientRects().length ?? -1,
    a6PickerHidden: document.getElementById("lk-a6-picker")?.hidden === true,
    a6PickHidden: document.getElementById("lk-pick-a6")?.hidden === true,
    a6PickRects: document.getElementById("lk-pick-a6")?.getClientRects().length ?? -1,
    clearA6Hidden: document.getElementById("lk-clear-a6")?.hidden === true,
    a6PanelHidden: document.getElementById("lk-a6-panel")?.hidden === true,
  }));
  assert.equal(tinhBeforeRun.tabA6Hidden, true);
  assert.equal(tinhBeforeRun.tabA6Rects, 0);
  assert.equal(tinhBeforeRun.a6PickerHidden, true);
  assert.equal(tinhBeforeRun.a6PickHidden, true);
  assert.equal(tinhBeforeRun.a6PickRects, 0);
  assert.equal(tinhBeforeRun.clearA6Hidden, true);
  assert.equal(tinhBeforeRun.a6PanelHidden, true);

  await file("#lk-hmed", "synth", "HMED_synth.xlsx");
  await wait("nạp HMED", async () => {
    await status();
    return page(() => window.HEADData.hmed?.patients.length);
  });
  assert.equal(await page(() => document.getElementById("lk-cutoff").value), "2024-05-01");
  await select("#lk-cutoff", expected.cutoff);
  await wait("đổi ngày chốt", async () => {
    await status();
    return page(cutoff => window.HEADData.cutoff === cutoff && !document.getElementById("lk-run").disabled, expected.cutoff);
  });
  await click("#lk-run");
  await wait("ghép nối hoàn tất (TINH)", async () => {
    await status();
    return page(() => !!window.HEADData.link && !document.querySelector('[data-lk-export="reconciliation"]').disabled);
  }, 90_000);
  const actual = await page(() => {
    const number = id => Number(document.querySelector('[data-kpi="' + id + '"] strong').textContent.replace(/\D/g, ""));
    const data = window.HEADData;
    return {
      total: number("opc-total"),
      statuses: Object.fromEntries(["active", "transfer-in", "transfer-out", "lost", "missing-visit", "opc-dead", "no-episode"].map((key, index) =>
        [window.HEADLink.STATES[index], number(key)])),
      pairs: data.link.pairs.length, ambiguous: data.link.ambiguous.length,
      cascadeVisible: !!document.querySelector("#lk-cascade table"),
      cascadeDefsVisible: document.querySelectorAll("#lk-cascade-defs dt").length >= 4,
      hasA6MatchedKpi: Boolean(document.querySelector('[data-kpi="a6-matched"]')),
      hasMatchedThreeKpi: Boolean(document.querySelector('[data-kpi="matched-three"]')),
      hasUnmatchedA6Kpi: Boolean(document.querySelector('[data-kpi="a6-unmatched"]')),
      opcDeathSectionVisible: document.getElementById("lk-opc-death-section")?.hidden === false,
      visibleText: document.getElementById("head-linkage")?.innerText || "",
    };
  });
  assert.equal(actual.total, expected.hmedCount);
  assert.deepEqual(actual.statuses, { ...expected.statuses, "Thiếu ngày khám": 0 });
  assert.equal(actual.pairs, expected.pairs.length);
  assert.equal(actual.ambiguous, expected.ambiguous.length);
  assert.equal(actual.cascadeVisible, true);
  assert.equal(actual.cascadeDefsVisible, true);
  assert.equal(actual.hasA6MatchedKpi, false);
  assert.equal(actual.hasMatchedThreeKpi, false);
  assert.equal(actual.hasUnmatchedA6Kpi, false);
  assert.equal(actual.opcDeathSectionVisible, true);
  assert.doesNotMatch(actual.visibleText, /Sổ A6|Tử vong A6|Khớp cả 3|Số dòng A6/i);

  const uiChecks = await page(() => ({
    hmedInputHidden: document.getElementById("lk-hmed")?.hidden === true,
    a6InputHidden: document.getElementById("lk-a6")?.hidden === true,
    hmedPickText: document.getElementById("lk-pick-hmed")?.textContent.trim(),
    tabA6Hidden: document.getElementById("tabA6")?.hidden === true,
    tabA6Rects: document.getElementById("tabA6")?.getClientRects().length ?? -1,
    a6PickHidden: document.getElementById("lk-pick-a6")?.hidden === true,
    a6PickRects: document.getElementById("lk-pick-a6")?.getClientRects().length ?? -1,
    hmedTabInputHidden: document.getElementById("hmedFileInput")?.hidden === true,
    tt05InputHidden: document.getElementById("tt05_fileUp")?.hidden === true,
    priorityBadges: [...document.querySelectorAll("#lk-priorities .lk-shortcut")].every(
      btn => btn.querySelector(".lk-count") && /\s/.test(btn.textContent),
    ),
  }));
  assert.equal(uiChecks.hmedInputHidden, true);
  assert.equal(uiChecks.a6InputHidden, true);
  assert.equal(uiChecks.hmedPickText, "Chọn tệp…");
  assert.equal(uiChecks.tabA6Hidden, true);
  assert.equal(uiChecks.tabA6Rects, 0);
  assert.equal(uiChecks.a6PickHidden, true);
  assert.equal(uiChecks.a6PickRects, 0);
  assert.equal(uiChecks.hmedTabInputHidden, true);
  assert.equal(uiChecks.tt05InputHidden, true);
  assert.equal(uiChecks.priorityBadges, true);

  const readCascadeState = () => page(() => {
    const sec = document.getElementById("lk-cascade-section");
    return {
      hidden: Boolean(sec?.hidden),
      visibleRects: sec ? sec.getClientRects().length : 0,
      hasTable: Boolean(document.querySelector("#lk-cascade table")),
      bars: document.querySelectorAll("#lk-cascade-chart .lk-bar").length,
      deathNoteHidden: Boolean(document.getElementById("lk-death-cascade-note")?.hidden),
    };
  });
  const setTier = async (tierId) => {
    await click("#wlcChangeTierBtn");
    await wait("mở màn chọn tuyến", () => page(() => !document.getElementById("headWelcome")?.hidden));
    await page((tierId) => {
      document.querySelector('#wlcTierCards [data-tier="' + tierId + '"]')?.click();
      const prov = document.getElementById("wlcProvinceSelect");
      if (prov) {
        prov.value = "79";
        prov.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }, tierId);
    if (tierId === "XA") {
      await wait("nạp danh sách xã", () => page(() => Boolean(document.querySelector('#wlcCommuneSelect option[value="26758"]'))));
      await page(() => {
        const comm = document.getElementById("wlcCommuneSelect");
        comm.value = "26758";
        comm.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    await click("#wlcSkipBtn");
    await wait("đóng màn chọn tuyến", () => page(() => Boolean(document.getElementById("headWelcome")?.hidden)));
  };

  const cascadeDefault = await readCascadeState();
  assert.equal(cascadeDefault.hidden, false);
  assert.ok(cascadeDefault.visibleRects > 0);
  assert.equal(cascadeDefault.hasTable, true);
  assert.ok(cascadeDefault.bars >= 4);

  // Kiểm tra ô chọn nguồn số đang điều trị ARV trong 95-95-95 ở tuyến TINH (mặc định HIV INFO–HMED, chuyển TT05, khóa khi lọc giới)
  const readCascadeDetails = () => page(() => {
    const rows = Object.fromEntries(
      [...document.querySelectorAll("#lk-cascade tbody tr")].map(tr => {
        const tds = [...tr.querySelectorAll("td")].map(td => td.textContent.trim());
        return [tds[0], { value: tds[1], rate: tds[2], note: tds[3] }];
      }),
    );
    const sel = document.getElementById("lk-treatment-source");
    const tt05Opt = sel?.querySelector('option[value="tt05"]');
    return {
      source: sel?.value,
      tt05Disabled: Boolean(tt05Opt?.disabled),
      period: document.getElementById("lk-tt05-period")?.value,
      reason: document.getElementById("lk-source-reason")?.textContent.trim(),
      banner: document.getElementById("lk-cascade-source-banner")?.textContent.trim(),
      alerts: document.getElementById("lk-cascade-alerts")?.textContent.trim(),
      defs: document.getElementById("lk-cascade-defs")?.textContent.trim(),
      rows,
    };
  });
  const linkedDetailsBeforeUpload = await readCascadeDetails();
  assert.equal(linkedDetailsBeforeUpload.source, "linked");
  assert.equal(linkedDetailsBeforeUpload.tt05Disabled, true, "TT05 option must be disabled before uploading TT05 files");
  assert.match(linkedDetailsBeforeUpload.rows["95 thứ hai · Đang điều trị ARV"].note, /HMED:.*bổ sung từ HIV INFO \(chưa có HMED\):/);
  assert.match(linkedDetailsBeforeUpload.banner, /Bản ghi sau ghép HIV INFO – HMED/);
  assert.doesNotMatch(linkedDetailsBeforeUpload.defs, /Sổ A6|Tử vong A6/i);
  await shot("cascade-linked.png", "#lk-cascade-section");

  // Nạp file quý TT05 synth (Q4/2024 63 tỉnh + Q3/2026 34 tỉnh) qua tab TT05
  await click("#tabTt05");
  await wait("hiển thị tab TT05 trạng thái trống", () => page(() => !document.getElementById("tt05Root")?.hidden && !document.getElementById("tt05_emptyState")?.hidden));
  const emptyText = await page(() => document.getElementById("tt05_emptyMsg")?.textContent.trim() || "");
  assert.match(emptyText, /Chưa có số liệu TT05/);
  await page((files) => {
    const dt = new DataTransfer();
    for (const f of files) {
      const bytes = Uint8Array.from(atob(f.encoded), ch => ch.charCodeAt(0));
      dt.items.add(new File([bytes], f.name));
    }
    const input = document.getElementById("tt05_fileUp");
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, [
    { name: tt05Expected.files["2024-4"], encoded: fs.readFileSync(fixture("synth", tt05Expected.files["2024-4"])).toString("base64") },
    { name: tt05Expected.files["2026-3"], encoded: fs.readFileSync(fixture("synth", tt05Expected.files["2026-3"])).toString("base64") },
  ]);
  await wait("nạp xong file synth TT05", () => page(() => (window.HEADTT05?.getAvailablePeriods?.()?.length || 0) >= 2 && document.getElementById("tt05_emptyState")?.hidden === true));

  await click("#tabLinkage");
  await wait("quay lại tab Ghép nối", () => page(() => !document.getElementById("head-linkage").hidden));
  const linkedDetails = await readCascadeDetails();
  assert.equal(linkedDetails.source, "linked");
  assert.equal(linkedDetails.tt05Disabled, false, "TT05 option must enable after uploading synth TT05 files");

  await select("#lk-treatment-source", "tt05");
  await select("#lk-tt05-period", "2024-4");
  const tt05Details = await readCascadeDetails();
  const hcmQ4_2024 = tt05Expected.periods["2024-4"].byNew["Hồ Chí Minh"];
  assert.equal(tt05Details.source, "tt05");
  assert.equal(tt05Details.period, "2024-4");
  assert.equal(tt05Details.rows["95 thứ hai · Đang điều trị ARV"].value, fmtVi(hcmQ4_2024.b4_dang_dt));
  assert.equal(tt05Details.rows["Độ phủ xét nghiệm TLVR 12 tháng"].value, fmtVi(hcmQ4_2024.b4_tlvr12_xn));
  assert.equal(tt05Details.rows["95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml"].value, fmtVi(hcmQ4_2024.b4_tlvr12_ucche));
  assert.match(tt05Details.alerts, /TT05 đếm theo nơi điều trị, mẫu số HIV INFO đếm theo nơi cư trú; tỷ lệ có thể lệch hoặc vượt 100%/);
  assert.match(tt05Details.banner, /Số báo cáo TT05 \(Bảng 4\)/);
  assert.match(tt05Details.banner, /Quý 4\/2024/);
  assert.match(tt05Details.banner, /TP\. Hồ Chí Minh/);
  await shot("cascade-tt05.png", "#lk-cascade-section");

  await click('#tabs [data-tab="dash"]');
  await page(() => {
    const comparison = document.getElementById("yearComparison");
    comparison.value = "full";
    comparison.dispatchEvent(new Event("change", { bubbles: true }));
  });
  assert.equal(await page(() => window.HEADBridge.getFilterState().period.comparison), "same");
  await click("#applyFilters");
  assert.equal(await page(() => window.HEADBridge.getFilterState().period.comparison), "full");
  await click("#tabLinkage");
  await wait("quay lại chuỗi 95-95-95", () => page(() => !document.getElementById("head-linkage").hidden));
  const afterDashboardPeriod = await readCascadeDetails();
  assert.deepEqual(afterDashboardPeriod.rows, tt05Details.rows);
  assert.equal(afterDashboardPeriod.period, tt05Details.period);

  await select("#lk-sex", "Nam");
  const filteredDetails = await readCascadeDetails();
  assert.equal(filteredDetails.tt05Disabled, true);
  assert.equal(filteredDetails.source, "linked");
  assert.match(filteredDetails.reason, /giới tính/);
  assert.match(filteredDetails.reason, /TT05 không chia theo các chiều này/);
  await select("#lk-sex", "");
  const restoredDetails = await readCascadeDetails();
  assert.equal(restoredDetails.tt05Disabled, false);
  assert.equal(restoredDetails.source, "linked");

  assert.equal(await page(() => document.querySelectorAll("#lk-comparison tbody tr").length), 25);
  await click("#lk-comparison .lk-pager button:last-child");
  assert.match(await page(() => document.querySelector("#lk-comparison .lk-pager span").textContent), /^26/);
  await select("#lk-match-filter", "cmnd");
  assert.equal(await page(() => document.querySelectorAll("#lk-comparison tbody tr").length), 3);
  await click("#lk-reset-comparison");
  await shot("ghep-noi.png");

  async function exportWorkbook(kind, sheetCount, { forbidA6 = false } = {}) {
    const before = downloads.length;
    await click('[data-lk-export="' + kind + '"]');
    assert.match(await page(() => document.getElementById("lk-export-confirm").textContent), /File chứa thông tin định danh/);
    await click("#lk-export-save");
    const download = await wait("tải " + kind, async () => {
      const txt = await status();
      const item = downloads[before];
      if (item && item.method === "ipc-save" && item.state === "progressing") {
        const size = fs.statSync(item.path, { throwIfNoEntry: false })?.size ?? 0;
        if (size > 0 && /Đã gửi tệp Excel|Đã lưu/i.test(txt)) item.state = "completed";
      }
      if (item && !["progressing", "completed"].includes(item.state)) throw new Error("Lỗi tải tệp " + item.state);
      return item?.state === "completed" && item;
    }, 90_000);
    assert.match(download.filename, new RegExp("^" + downloadPrefix[kind] + "_\\d{4}-\\d{2}-\\d{2}\\.xlsx$"));
    const xlsx = require(path.join(root, "src", "vendor", "xlsx.js"));
    const book = xlsx.read(fs.readFileSync(download.path), { type: "buffer" });
    assert.equal(book.SheetNames.length, sheetCount);
    for (const name of book.SheetNames) {
      const csv = xlsx.utils.sheet_to_csv(book.Sheets[name]);
      assert.doesNotMatch(csv, /PHONETEST|chỉ sổ a6 mẫu|số điện thoại/i);
      if (forbidA6) {
        assert.doesNotMatch(name, /A6|3_file/i);
        assert.doesNotMatch(csv, /Nguồn Sổ A6|Sổ A6|Ngày tử vong A6|A6 trừ|Nơi tử vong A6|Nguyên nhân chính A6|A6,\s*sau đó/i);
      }
    }
    if (forbidA6 && kind === "reconciliation") {
      assert.ok(book.SheetNames.includes("Doi_soat_tu_vong_HIV_OPC"));
    }
    if (kind === "deaths") {
      assert.equal(xlsx.utils.sheet_to_json(book.Sheets.Doi_soat_tu_vong_A6).length, expected.a6Matched);
    }
    return download.filename;
  }

  await click('[data-lk-export="reconciliation"]');
  await click('#lk-export-confirm button[value="cancel"]');
  await wait("đóng hộp xác nhận", () => page(() => !document.getElementById("lk-export-confirm").open));
  assert.equal(downloads.length, 0);
  const exports = [];
  // Xuất ở tuyến TINH: không có sheet/cột A6 (reconciliation 5 sheet, warnings 5 sheet, combined 2 sheet).
  for (const [kind, count] of [["reconciliation", 5], ["warnings", 5], ["combined", 2]]) {
    exports.push(await exportWorkbook(kind, count, { forbidA6: true }));
  }

  // Chuyển sang tuyến XA (Phường Cầu Ông Lãnh - 26758, TP. Hồ Chí Minh - 79, có 141 ca trong HIV_INFO_DATA_mau.xlsx):
  // ẩn hoàn toàn chuỗi 95-95-95, đồng thời bật Sổ A6 và tab TỬ VONG A6.
  await setTier("XA");
  const cascadeXa = await readCascadeState();
  assert.equal(cascadeXa.hidden, true);
  assert.equal(cascadeXa.visibleRects, 0);
  assert.equal(cascadeXa.hasTable, false);
  assert.equal(cascadeXa.bars, 0);
  assert.equal(cascadeXa.deathNoteHidden, true);

  const xaControls = await page(() => ({
    tabA6Hidden: document.getElementById("tabA6")?.hidden === true,
    tabA6Rects: document.getElementById("tabA6")?.getClientRects().length ?? -1,
    a6PickerHidden: document.getElementById("lk-a6-picker")?.hidden === true,
    a6PickHidden: document.getElementById("lk-pick-a6")?.hidden === true,
    a6PickRects: document.getElementById("lk-pick-a6")?.getClientRects().length ?? -1,
    a6PickText: document.getElementById("lk-pick-a6")?.textContent.trim(),
  }));
  assert.equal(xaControls.tabA6Hidden, false);
  assert.ok(xaControls.tabA6Rects > 0);
  assert.equal(xaControls.a6PickerHidden, false);
  assert.equal(xaControls.a6PickHidden, false);
  assert.ok(xaControls.a6PickRects > 0);
  assert.equal(xaControls.a6PickText, "Chọn tệp…");

  // Nạp Sổ A6 và chạy ghép nối 3 bên ở tuyến XA.
  await file("#lk-a6", "synth", "A6_synth.xlsx");
  await wait("sẵn sàng chạy ghép nối 3 bên ở tuyến XA", async () => {
    await status();
    return page(() => !document.getElementById("lk-run").disabled);
  });
  await click("#lk-run");
  await wait("ghép nối 3 bên ở tuyến XA", async () => {
    await status();
    return page(() => !!window.HEADData.link && !!window.HEADData.a6Summary?.kpi?.a6Deaths && !document.getElementById("lk-run").disabled);
  }, 90_000);
  const cascadeAfterXaRun = await readCascadeState();
  assert.equal(cascadeAfterXaRun.hidden, true);
  assert.equal(cascadeAfterXaRun.hasTable, false);
  assert.equal(cascadeAfterXaRun.bars, 0);

  const a6Actual = await page((a6Idx) => {
    const number = id => Number(document.querySelector('[data-kpi="' + id + '"] strong').textContent.replace(/\D/g, ""));
    const data = window.HEADData;
    const beforeDiagnosis = data.a6Summary.cases.find(row => row.a6Idx === a6Idx);
    return {
      cutoff: data.a6Summary.cutoffDate,
      a6Matched: number("a6-matched"),
      unmatchedA6: number("a6-unmatched"),
      matchedThree: number("matched-three"),
      scenarios: data.a6Summary.scenarios,
      beforeDiagnosis: beforeDiagnosis && {
        hivStatus: beforeDiagnosis.hivStatus,
        scenario: beforeDiagnosis.scenario,
        deathDateSource: beforeDiagnosis.deathDateSource,
      },
    };
  }, expected.scenarios.find(row => row.scenario === "TH2").a6Idx);
  assert.equal(a6Actual.cutoff, expected.cutoff);
  assert.equal(a6Actual.a6Matched, expected.a6Matched);
  assert.equal(a6Actual.unmatchedA6, expected.unmatchedA6);
  assert.equal(a6Actual.matchedThree, expected.matchedThree);
  // Ca dự kiến TH2 có XNKĐ 2025-11-08, sau mốc đối soát 2024-07-01.
  assert.deepEqual(a6Actual.scenarios, { TH1: 1, TH2: 0, TH3: 1, TH4: 1, TH5: 1, TH6: 1 });
  assert.deepEqual(a6Actual.beforeDiagnosis, {
    hivStatus: "Ngoài quần thể tại ngày chốt",
    scenario: "",
    deathDateSource: "A6",
  });

  // Xuất reconciliation tuyến XA vẫn giữ đủ 6 sheet gồm A6.
  exports.push(await exportWorkbook("reconciliation", 6));

  await click("#tabA6");
  await wait("mở tab Tử vong A6", () => page(() => !document.getElementById("lk-a6-panel").hidden));
  const a6BadgeChecks = await page(() => ({
    actionBadges: [...document.querySelectorAll("#lk-death-actions .lk-shortcut")].every(
      btn => btn.querySelector(".lk-count") && /\s/.test(btn.textContent),
    ),
    matrixBadges: [...document.querySelectorAll("#lk-matrix .lk-shortcut")].every(
      btn => btn.querySelector(".lk-count") && /\s/.test(btn.textContent),
    ),
  }));
  assert.equal(a6BadgeChecks.actionBadges, true);
  assert.equal(a6BadgeChecks.matrixBadges, true);
  await click("#lk-matrix tbody tr:first-child button");
  assert.equal(await page(() => document.getElementById("lk-death-filter").value), "TH1");
  assert.equal(await page(() => document.querySelectorAll("#lk-death-table tbody tr").length), 1);
  await select("#lk-death-filter", "");
  const viewText = await page(() => document.getElementById("head-linkage").textContent);
  assert.doesNotMatch(viewText, /SYNTH-OPC-|SYNTH-UUID-|PHONETEST|chỉ sổ a6 mẫu/i);
  await shot("tu-vong-a6.png");
  exports.push(await exportWorkbook("deaths", 2));

  // Chuyển lại sang tuyến TINH: tự động ẩn tab #tabA6 và #lk-pick-a6, xóa dữ liệu A6 và hiện lại 95-95-95 sau khi chạy lại.
  await setTier("TINH");
  await click("#tabLinkage");
  await wait("mở lại tab Ghép nối ở tuyến TINH", () => page(() => !document.getElementById("head-linkage").hidden));
  const tinhAfterXa = await page(() => ({
    tabA6Hidden: document.getElementById("tabA6")?.hidden === true,
    tabA6Rects: document.getElementById("tabA6")?.getClientRects().length ?? -1,
    a6PickRects: document.getElementById("lk-pick-a6")?.getClientRects().length ?? -1,
    a6PanelHidden: document.getElementById("lk-a6-panel")?.hidden === true,
  }));
  assert.equal(tinhAfterXa.tabA6Hidden, true);
  assert.equal(tinhAfterXa.tabA6Rects, 0);
  assert.equal(tinhAfterXa.a6PickRects, 0);
  assert.equal(tinhAfterXa.a6PanelHidden, true);
  await click("#lk-run");
  await wait("hiển thị lại 95-95-95 tuyến TINH", async () => {
    await status();
    const s = await readCascadeState();
    return !s.hidden && s.hasTable && s.bars >= 4;
  }, 90_000);
  const cascadeTinh = await readCascadeState();
  assert.equal(cascadeTinh.hidden, false);
  assert.ok(cascadeTinh.visibleRects > 0);
  assert.equal(cascadeTinh.hasTable, true);
  assert.ok(cascadeTinh.bars >= 4);

  // Kiểm thử xếp hàng xuất khi có tác vụ busy đang chạy trong lúc hộp xác nhận đang mở:
  // Chuyển sang tuyến XA (không nạp A6) và chạy ghép nối để results.population = null,
  // mở hộp xác nhận xuất, kích hoạt tác vụ busy (syncCascadeTier khi chuyển về TINH),
  // rồi bấm Lưu ngay khi HEADLinkUI.isBusy() === true -> file vẫn phải được xuất.
  await setTier("XA");
  await click("#lk-run");
  await wait("ghép nối không A6 ở tuyến XA", async () => {
    await status();
    return page(() => !!window.HEADData.link && !document.querySelector('[data-lk-export="reconciliation"]').disabled);
  }, 90_000);
  const beforeQueuedExport = downloads.length;
  const busyExportCheck = await page(() => {
    const exportBtn = document.querySelector('[data-lk-export="reconciliation"]');
    const dlg = document.getElementById("lk-export-confirm");
    const saveBtn = document.getElementById("lk-export-save");
    exportBtn.click();
    const opened = Boolean(dlg?.open);
    // Kích hoạt tác vụ busy thật (tính chuỗi 95-95-95 khi chuyển về tuyến TINH) trong lúc hộp xác nhận đang mở
    document.querySelector('#wlcTierCards [data-tier="TINH"]')?.click();
    const prov = document.getElementById("wlcProvinceSelect");
    if (prov && prov.value !== "79") {
      prov.value = "79";
      prov.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const wasBusyBeforeSave = Boolean(window.HEADLinkUI?.isBusy?.());
    saveBtn.click();
    return { opened, wasBusyBeforeSave };
  });
  assert.equal(busyExportCheck.opened, true, "Hộp xác nhận xuất phải mở");
  assert.equal(busyExportCheck.wasBusyBeforeSave, true, "Tác vụ syncCascadeTier phải đang busy ngay trước khi bấm Lưu");
  const queuedDownload = await wait("xuất đối soát sau khi xếp hàng chờ tác vụ busy", async () => {
    const txt = await status();
    const item = downloads[beforeQueuedExport];
    if (item && item.method === "ipc-save" && item.state === "progressing") {
      const size = fs.statSync(item.path, { throwIfNoEntry: false })?.size ?? 0;
      if (size > 0 && /Đã gửi tệp Excel|Đã lưu/i.test(txt)) item.state = "completed";
    }
    if (item && !["progressing", "completed"].includes(item.state)) throw new Error("Lỗi tải tệp " + item.state);
    return item?.state === "completed" && item;
  }, 90_000);
  assert.match(queuedDownload.filename, new RegExp("^" + downloadPrefix.reconciliation + "_\\d{4}-\\d{2}-\\d{2}\\.xlsx$"));
  exports.push(queuedDownload.filename);

  // Kiểm thử đổi revision/dữ liệu trong lúc hộp xác nhận xuất đang mở -> phải báo lỗi rõ ràng, không im lặng.
  const beforeInvalidatedExport = downloads.length;
  await page(() => {
    document.querySelector('[data-lk-export="reconciliation"]').click();
    document.dispatchEvent(new CustomEvent("head:hiv-ready"));
    document.getElementById("lk-export-save").click();
  });
  await wait("thông báo dữ liệu đổi trong lúc xuất", () => page(() => {
    const el = document.getElementById("lk-status");
    return !window.HEADLinkUI.isBusy() && el.dataset.error === "true" &&
      el.textContent === "Dữ liệu đã thay đổi trong lúc xuất. Hãy ghép lại rồi xuất lại.";
  }));
  assert.equal(downloads.length, beforeInvalidatedExport, "Không được xuất file khi dữ liệu đã đổi revision");

  const auditFile = path.join(profile, "offline-audit.log");
  if (fs.existsSync(auditFile)) assert.equal(fs.readFileSync(auditFile, "utf8").trim(), "");
  fs.writeFileSync(path.join(output, "result-" + variant + ".json"), JSON.stringify({ variant, actual: { ...actual, ...a6Actual }, exports }, null, 2));
  console.log("PASS ghép nối " + variant + " • " + output);
}

if (process.versions.electron) {
  runElectron().then(() => require("electron").app.exit(0)).catch(error => {
    console.error(error);
    require("electron").app.exit(1);
  });
} else if (require.main === module) {
  launch();
}
