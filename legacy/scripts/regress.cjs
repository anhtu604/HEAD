const fs = require("node:fs");

function readSnapshot(file) {
  const snapshot = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!["TINH", "VIEN"].includes(snapshot?.variant) ||
      !snapshot.kpis?.total || !Object.keys(snapshot.charts ?? {}).length ||
      !Object.keys(snapshot.reports ?? {}).length) {
    throw new Error(file + " không phải snapshot KPI, biểu đồ và bảng báo cáo hợp lệ.");
  }
  return snapshot;
}

function compare(actual, expected, path, report) {
  if (Object.is(actual, expected)) return;
  if (actual && expected && typeof actual === "object" && typeof expected === "object" &&
      Array.isArray(actual) === Array.isArray(expected)) {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const key of keys) {
      compare(actual[key], expected[key], path + "[" + JSON.stringify(key) + "]", report);
    }
    return;
  }
  report(path + ": " + (JSON.stringify(expected) ?? "(thiếu)") +
    " → " + (JSON.stringify(actual) ?? "(thiếu)"));
}

function main(args) {
  if (args.length !== 2) {
    console.error("Dùng: node scripts/regress.cjs <snapshot> <baseline>");
    return 2;
  }
  try {
    const [actual, expected] = args.map(readSnapshot);
    let differences = 0;
    compare(actual, expected, "$", (line) => {
      differences++;
      if (differences <= 100) console.error(line);
    });
    if (differences) {
      console.error("FAIL: " + differences + " khác biệt (baseline → snapshot)" +
        (differences > 100 ? ", hiển thị 100 khác biệt đầu tiên." : "."));
      return 1;
    }
    console.log("PASS: snapshot " + actual.variant + " khớp baseline về KPI, bảng báo cáo và số điểm biểu đồ.");
    return 0;
  } catch (error) {
    console.error(error.message);
    return 2;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = main;
