const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const defaultData = fs.existsSync(path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx"))
  ? path.join(root, "testdata", "HIV_INFO_DATA_mau.xlsx")
  : path.resolve(root, "..", "HIV_INFO_DATA_mau.xlsx");
const electronPackages = [
  path.join(root, "node_modules", "electron"),
  path.join(
    "C:\\Users\\anhtu\\Dropbox\\Anh Tu\\Tu_dong_hoa_Dashboard",
    "HIV_Surveillance_Dashboard_TINH_v9.17.1.exe",
    "source code",
    "HIV_Dashboard_v9.17.1",
    "HIV_Dashboard_v9.17.1",
    "TINH", "app", "node_modules", "electron",
  ),
];

function usage() {
  console.error(
    "Usage: node scripts/e2e.cjs [--tier=XA|TINH|VIEN|TW] [--area=<code|prov:comm|inst>] [head|tinh|vien] [data_path] [--build=<dir>] [--filters=<json>] [--hmed=<file>] [--cutoff=<YYYY-MM-DD>] [--snapshot-only] [--test-period] [--keep-secondary] [--output=<dir>]",
  );
}

function launch(args) {
  const positionals = [];
  const forwarded = [];
  let outputDir;
  let tierArg;
  let hasBuild = false;
  for (const arg of args) {
    if (arg === "--snapshot-only" || arg === "--keep-secondary" || arg === "--test-period") {
      forwarded.push(arg);
    } else if (/^--(tier|area|build|filters|filters-batch|batch-out|hmed|cutoff|output|phcr-out)=/.test(arg)) {
      forwarded.push(arg);
      if (arg.startsWith("--output=")) outputDir = path.resolve(root, arg.slice("--output=".length));
      if (arg.startsWith("--tier=")) tierArg = arg.slice("--tier=".length).toUpperCase();
      if (arg.startsWith("--build=")) hasBuild = true;
    } else if (arg.startsWith("--")) {
      console.error("Unknown option: " + arg);
      usage();
      process.exitCode = 2;
      return;
    } else {
      positionals.push(arg);
    }
  }

  let edition = null;
  let dataArg;
  if (positionals.length && ["HEAD", "TINH", "VIEN"].includes(positionals[0].toUpperCase())) {
    edition = positionals[0].toUpperCase();
    dataArg = positionals[1];
    if (positionals.length > 2) {
      usage();
      process.exitCode = 2;
      return;
    }
  } else {
    dataArg = positionals[0];
    if (positionals.length > 1) {
      usage();
      process.exitCode = 2;
      return;
    }
  }

  const tier = tierArg || (edition === "VIEN" ? "VIEN" : "TINH");
  if (!["XA", "TINH", "VIEN", "TW"].includes(tier) || dataArg === "") {
    usage();
    process.exitCode = 2;
    return;
  }

  const variant = tier === "VIEN" || tier === "TW" ? "VIEN" : "TINH";
  if (!hasBuild) {
    forwarded.push("--build=" + path.join("out", "HEAD"));
  }
  if (!tierArg) {
    forwarded.push("--tier=" + tier);
  }

  const candidates = [
    process.env.ELECTRON_PATH,
    ...electronPackages.flatMap((dir) => [
      path.join(dir, "dist", "electron.exe"),
      path.join(dir, "electron.exe"),
    ]),
  ].filter(Boolean);
  const executable = candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  const data = dataArg === undefined ? defaultData : path.resolve(dataArg);
  const artifacts = outputDir || path.join(root, "out", "e2e-" + tier);
  console.log("[e2e] Electron search order:\n  " + candidates.join("\n  "));
  if (!executable) {
    console.error("[e2e] electron.exe not found.");
    process.exitCode = 1;
    return;
  }

  const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_DISABLE_SANDBOX;
  const electronArgs = [
    path.join(__dirname, "e2e", "main.cjs"),
    "--variant=" + variant,
    "--data=" + data,
    ...forwarded,
  ];
  console.log("[e2e] Launch", JSON.stringify({ executable, electronArgs, artifacts, audit: true }));
  const child = spawn(executable, electronArgs, { cwd: root, env, stdio: "inherit" });
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    console.error("[e2e] Hard timeout after 300 seconds. Partial diagnostics: " + artifacts);
    child.kill();
  }, 300_000);
  child.once("error", (error) => {
    clearTimeout(watchdog);
    console.error("[e2e] Electron launch failed:", error);
    process.exitCode = 1;
  });
  child.once("exit", (code, signal) => {
    clearTimeout(watchdog);
    process.exitCode = timedOut ? 124 : (code ?? 1);
    console.log("[e2e] Electron exited", JSON.stringify({ code, signal, timedOut, artifacts }));
  });
}

launch(process.argv.slice(2));
