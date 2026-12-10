const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "out", "e2e-filters");
const hivFile = path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx");
const hmedFile = path.join(root, "testdata", "synth", "HMED_synth.xlsx");

const parseIntVi = (text) => {
  const cleaned = String(text ?? "").replace(/[^\d-]/g, "");
  if (!cleaned) throw new Error("Không đọc được số KPI: " + JSON.stringify(text));
  return Number(cleaned);
};

function runE2e(extraArgs, label) {
  const args = [path.join(__dirname, "e2e.cjs"), "--tier=TINH", "--area=79", hivFile, ...extraArgs];
  console.log("[test-filters-e2e] Chạy:", label);
  const res = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (res.status !== 0) {
    throw new Error(label + " thất bại với mã thoát " + res.status);
  }
}

function kpiTuple(snapshot) {
  const total = parseIntVi(snapshot.kpis.total?.text);
  const alive = parseIntVi(snapshot.kpis.alive?.text);
  const dead = parseIntVi(snapshot.kpis.dead?.text);
  const report1TotalRow = snapshot.reports?.["1"]?.rows?.find((row) => /lũy tích/i.test(row[0] || ""));
  const report1Total = report1TotalRow ? parseIntVi(report1TotalRow[1]) : null;
  return { total, alive, dead, report1Total };
}

function sumTuples(items) {
  return items.reduce(
    (acc, item) => ({
      total: acc.total + item.total,
      alive: acc.alive + item.alive,
      dead: acc.dead + item.dead,
    }),
    { total: 0, alive: 0, dead: 0 },
  );
}

function formatTable(rows) {
  const headers = ["Kiểm tra", "Số mục", "Tổng bộ lọc", "Tổng gốc", "Còn sống / Tử vong", "Trạng thái"];
  const matrix = [headers, ...rows];
  const widths = headers.map((_, col) => Math.max(...matrix.map((row) => String(row[col]).length)));
  const sep = widths.map((w) => "-".repeat(w)).join(" | ");
  const line = (row) => row.map((cell, i) => String(cell).padEnd(widths[i])).join(" | ");
  return [line(headers), sep, ...rows.map(line)].join("\n");
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const hivSpecPath = path.join(outDir, "spec-hiv.json");
  const hivOutPath = path.join(outDir, "batch-hiv.json");
  const hmedSpecPath = path.join(outDir, "spec-hmed.json");
  const hmedOutPath = path.join(outDir, "batch-hmed.json");
  const cliOutDir = path.join(outDir, "cli-check");

  const hivFilterKeys = [
    "route",
    "ethnicity",
    "lifeStatus",
    "artStatus",
    "aids",
    "diagnosisFacility",
    "treatmentFacility",
  ];
  const hmedFilterKeys = ["hmedGroup", "hmedStatus"];

  fs.writeFileSync(
    hivSpecPath,
    JSON.stringify(
      {
        autoExpand: hivFilterKeys,
        cases: [
          { id: "multi:route", filters: { route: ["Tình dục", "Đường máu"] } },
        ],
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(
    hmedSpecPath,
    JSON.stringify({ autoExpand: hmedFilterKeys, cases: [] }, null, 2),
  );

  runE2e(
    [
      "--test-period",
      "--filters-batch=" + hivSpecPath,
      "--batch-out=" + hivOutPath,
      "--output=" + path.join(outDir, "run-hiv"),
    ],
    "Kéo thanh năm/tháng và kiểm tra 7 bộ lọc HIV INFO (không ghép HMED)",
  );
  runE2e(
    [
      "--hmed=" + hmedFile,
      "--filters-batch=" + hmedSpecPath,
      "--batch-out=" + hmedOutPath,
      "--output=" + path.join(outDir, "run-hmed"),
    ],
    "2 bộ lọc ghép nối HMED",
  );
  runE2e(
    [
      '--filters={"lifeStatus":["Còn sống"]}',
      "--snapshot-only",
      "--output=" + cliOutDir,
    ],
    "Kiểm tra tham số CLI --filters=<json>",
  );

  const hivBatch = JSON.parse(fs.readFileSync(hivOutPath, "utf8"));
  const hmedBatch = JSON.parse(fs.readFileSync(hmedOutPath, "utf8"));
  const cliSnapshot = JSON.parse(fs.readFileSync(path.join(cliOutDir, "snapshot.json"), "utf8"));

  const baseHiv = kpiTuple(hivBatch.unfiltered);
  const baseHmed = kpiTuple(hmedBatch.unfiltered);
  const tableRows = [];
  const failures = [];

  const record = (name, count, gotTotal, expTotal, detail, ok, failReason) => {
    tableRows.push([name, String(count), String(gotTotal), String(expTotal), detail, ok ? "PASS" : "FAIL"]);
    if (!ok) failures.push(name + ": " + failReason);
  };

  // Kiểm tra ẩn bộ lọc HMED trước khi ghép và hiện sau khi ghép.
  const hmedHiddenBefore =
    !hivBatch.filterMeta.filters.hmedGroup?.visible &&
    !hivBatch.filterMeta.filters.hmedStatus?.visible;
  const hmedVisibleAfter =
    Boolean(hmedBatch.filterMeta.filters.hmedGroup?.visible) &&
    Boolean(hmedBatch.filterMeta.filters.hmedStatus?.visible);
  record(
    "HMED ẩn trước / hiện sau ghép",
    2,
    hmedVisibleAfter ? 2 : 0,
    2,
    "ẩn=" + hmedHiddenBefore + ", hiện=" + hmedVisibleAfter,
    hmedHiddenBefore && hmedVisibleAfter,
    "Trạng thái ẩn/hiện bộ lọc HMED không đúng",
  );

  // Kiểm tra ô tìm kiếm ở 2 bộ lọc cơ sở.
  const searchOk =
    Boolean(hivBatch.filterMeta.filters.diagnosisFacility?.hasSearch) &&
    Boolean(hivBatch.filterMeta.filters.treatmentFacility?.hasSearch);
  record(
    "Ô tìm kiếm cơ sở XN & điều trị",
    2,
    searchOk ? 2 : 0,
    2,
    "diagnosis=" + hivBatch.filterMeta.filters.diagnosisFacility?.hasSearch +
      ", treatment=" + hivBatch.filterMeta.filters.treatmentFacility?.hasSearch,
    searchOk,
    "Thiếu ô tìm kiếm ở danh sách cơ sở",
  );

  // Kiểm tra từng bộ lọc HIV INFO.
  const byKeyHiv = (key) => hivBatch.cases.filter((item) => item.filterKey === key);
  const labels = {
    route: "Đường lây (route)",
    ethnicity: "Dân tộc (ethnicity)",
    lifeStatus: "Tình trạng sống (lifeStatus)",
    artStatus: "Tình trạng ARV (artStatus)",
    aids: "AIDS (aids)",
    diagnosisFacility: "Cơ sở XNKĐ / phát hiện",
    treatmentFacility: "Cơ sở điều trị hiện tại",
    hmedGroup: "Nhóm ghép HMED (hmedGroup)",
    hmedStatus: "Trạng thái HMED (hmedStatus)",
  };

  for (const key of hivFilterKeys) {
    const items = byKeyHiv(key);
    const tuples = items.map((item) => ({
      option: item.optionValue,
      advancedCount: item.advancedCount,
      chips: item.chips,
      ...kpiTuple(item.snapshot),
    }));
    const chipsOk = tuples.every(
      (t) => t.advancedCount === "1" && t.chips.some((chip) => !chip.startsWith("Kỳ:") && chip !== "Toàn bộ dữ liệu"),
    );
    const reportMatchOk = tuples.every((t) => t.report1Total === t.total);

    if (key === "ethnicity") {
      const minority = tuples.find((t) => t.option === "Dân tộc thiểu số");
      const kinh = tuples.find((t) => t.option === "Kinh");
      const unknown = tuples.find((t) => t.option === "Không rõ");
      const individuals = tuples.filter(
        (t) => !["Kinh", "Dân tộc thiểu số", "Không rõ"].includes(t.option),
      );
      const sumCoarse = sumTuples([kinh, minority, unknown].filter(Boolean));
      const sumFine = sumTuples([kinh, ...individuals, unknown].filter(Boolean));
      const sumMin = sumTuples(individuals);
      const ok =
        Boolean(minority && kinh) &&
        sumCoarse.total === baseHiv.total &&
        sumCoarse.alive === baseHiv.alive &&
        sumCoarse.dead === baseHiv.dead &&
        sumFine.total === baseHiv.total &&
        sumFine.alive === baseHiv.alive &&
        sumFine.dead === baseHiv.dead &&
        sumMin.total === minority.total &&
        chipsOk &&
        reportMatchOk;
      record(
        labels[key],
        tuples.length,
        sumCoarse.total,
        baseHiv.total,
        `Kinh+DTTS+KR=${sumCoarse.alive}/${sumCoarse.dead}, DTTS=${minority?.total}==sum(${sumMin.total})`,
        ok,
        `Sai tổng dân tộc: coarse=${JSON.stringify(sumCoarse)}, fine=${JSON.stringify(sumFine)}, min=${sumMin.total}/${minority?.total}, chips=${chipsOk}, report=${reportMatchOk}`,
      );
      continue;
    }

    const sum = sumTuples(tuples);
    let extraOk = true;
    let extraNote = `${sum.alive}/${sum.dead}`;
    if (key === "lifeStatus") {
      const aliveItem = tuples.find((t) => t.option === "Còn sống");
      const deadItem = tuples.find((t) => t.option === "Tử vong");
      extraOk =
        Boolean(aliveItem && deadItem) &&
        aliveItem.total === baseHiv.alive &&
        aliveItem.dead === 0 &&
        deadItem.total === baseHiv.dead &&
        deadItem.alive === 0;
      extraNote = `Sống=${aliveItem?.total}(TV=${aliveItem?.dead}), TV=${deadItem?.total}(S=${deadItem?.alive})`;
    }
    const ok =
      tuples.length > 0 &&
      sum.total === baseHiv.total &&
      sum.alive === baseHiv.alive &&
      sum.dead === baseHiv.dead &&
      extraOk &&
      chipsOk &&
      reportMatchOk;
    record(
      labels[key],
      tuples.length,
      sum.total,
      baseHiv.total,
      extraNote,
      ok,
      `sum=${JSON.stringify(sum)} vs base=${JSON.stringify(baseHiv)}, extra=${extraOk}, chips=${chipsOk}, report=${reportMatchOk}`,
    );
  }

  // Kiểm tra chọn nhiều (multi-select) trên đường lây.
  const routeItems = byKeyHiv("route");
  const multiRoute = hivBatch.cases.find((item) => item.id === "multi:route");
  const expectedMulti = sumTuples(
    routeItems
      .filter((item) => ["Tình dục", "Đường máu"].includes(item.optionValue))
      .map((item) => kpiTuple(item.snapshot)),
  );
  const actualMulti = kpiTuple(multiRoute.snapshot);
  const multiOk =
    actualMulti.total === expectedMulti.total &&
    actualMulti.alive === expectedMulti.alive &&
    actualMulti.dead === expectedMulti.dead;
  record(
    "Chọn nhiều (Tình dục + Đường máu)",
    2,
    actualMulti.total,
    expectedMulti.total,
    `${actualMulti.alive}/${actualMulti.dead}`,
    multiOk,
    `multi=${JSON.stringify(actualMulti)} vs expected=${JSON.stringify(expectedMulti)}`,
  );

  // Kiểm tra 2 bộ lọc HMED.
  for (const key of hmedFilterKeys) {
    const items = hmedBatch.cases.filter((item) => item.filterKey === key);
    const tuples = items.map((item) => ({
      option: item.optionValue,
      advancedCount: item.advancedCount,
      chips: item.chips,
      ...kpiTuple(item.snapshot),
    }));
    const sum = sumTuples(tuples);
    const chipsOk = tuples.every(
      (t) => t.advancedCount === "1" && t.chips.some((chip) => !chip.startsWith("Kỳ:") && chip !== "Toàn bộ dữ liệu"),
    );
    const reportMatchOk = tuples.every((t) => t.report1Total === t.total);
    const ok =
      tuples.length > 0 &&
      sum.total === baseHmed.total &&
      sum.alive === baseHmed.alive &&
      sum.dead === baseHmed.dead &&
      chipsOk &&
      reportMatchOk;
    record(
      labels[key],
      tuples.length,
      sum.total,
      baseHmed.total,
      `${sum.alive}/${sum.dead}`,
      ok,
      `sum=${JSON.stringify(sum)} vs base=${JSON.stringify(baseHmed)}, chips=${chipsOk}, report=${reportMatchOk}`,
    );
  }

  // Kiểm tra nút Bỏ lọc (#reset).
  const restoredHiv = kpiTuple(hivBatch.restored);
  const restoredHmed = kpiTuple(hmedBatch.restored);
  const resetOk =
    restoredHiv.total === baseHiv.total &&
    restoredHiv.alive === baseHiv.alive &&
    restoredHmed.total === baseHmed.total &&
    restoredHmed.alive === baseHmed.alive;
  record(
    "Nút Bỏ lọc (#reset)",
    2,
    restoredHiv.total,
    baseHiv.total,
    `${restoredHiv.alive}/${restoredHiv.dead}`,
    resetOk,
    "Bỏ lọc không khôi phục đúng số liệu gốc",
  );

  // Kiểm tra CLI --filters=<json>.
  const cliTuple = kpiTuple(cliSnapshot);
  const cliOk = cliTuple.total === baseHiv.alive && cliTuple.dead === 0 && cliTuple.report1Total === baseHiv.alive;
  record(
    'CLI --filters={"lifeStatus":["Còn sống"]}',
    1,
    cliTuple.total,
    baseHiv.alive,
    `Sống=${cliTuple.alive}, TV=${cliTuple.dead}`,
    cliOk,
    `CLI snapshot=${JSON.stringify(cliTuple)} vs expected alive=${baseHiv.alive}`,
  );

  console.log("\n=== BẢNG KẾT QUẢ KIỂM THỬ BỘ LỌC NÂNG CAO (E2E) ===");
  console.log(formatTable(tableRows));
  fs.writeFileSync(
    path.join(outDir, "summary.json"),
    JSON.stringify({ baseHiv, baseHmed, tableRows, failures }, null, 2) + "\n",
  );

  if (failures.length) {
    console.error("\nFAIL (" + failures.length + " mục):");
    for (const msg of failures) console.error(" - " + msg);
    process.exitCode = 1;
    return;
  }
  console.log("\nPASS: Toàn bộ " + tableRows.length + " kiểm tra bộ lọc nâng cao đạt chuẩn.");
}

main();
