const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { gunzipSync } = require("node:zlib");

const root = join(__dirname, "..");
const originalRoot = join(
  root,
  "..",
  "HIV_Surveillance_Dashboard_TINH_v9.17.1.exe",
  "source code",
  "HIV_Dashboard_v9.17.1",
  "HIV_Dashboard_v9.17.1",
);

const payloadIds = ["pl_xlsx", "pl_chart", "pl_maprows", "pl_geo", "pl_pptx"];
const requiredFiles = [
  "dashboard.html",
  "main.js",
  "preload.js",
  "offline-lock.js",
  "bien_ban_v29.html",
  "package.json",
  "icon.png",
];

function extractScripts(html, file) {
  const payloads = new Map();
  const inlineScripts = [];
  html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_tag, attrs, body) => {
    if (!attrs.trim()) {
      inlineScripts.push(body);
    } else {
      const m = /^\s*type="application\/octet-stream"\s+id="([^"]+)"\s*$/.exec(attrs);
      if (!m || !payloadIds.includes(m[1])) {
        throw new Error(file + ": unexpected script tag attributes " + attrs);
      }
      if (payloads.has(m[1])) {
        throw new Error(file + ": duplicate payload " + m[1]);
      }
      payloads.set(m[1], body);
    }
    return "";
  });
  return { payloads, inlineScripts };
}

function decodePayload(encoded) {
  return gunzipSync(Buffer.from(encoded.trim(), "base64"));
}

async function verify(parse = require("acorn").parse) {
  const { build, cspMeta } = await import("./build.mjs");
  build({ selected: ["HEAD"], brand: "red-ribbon" });

  const outDir = join(root, "out", "HEAD");
  const failures = [];
  const rows = [];
  const record = (Check, Result, Detail = "") => {
    rows.push({ Check, Result, Detail });
    if (Result !== "PASS") failures.push(Check + ": " + Detail);
  };

  // 1. Required files & manifest
  const missingFiles = requiredFiles.filter((f) => !existsSync(join(outDir, f)));
  record(
    "Unified files",
    missingFiles.length === 0 ? "PASS" : "FAIL",
    missingFiles.length ? "Missing: " + missingFiles.join(", ") : requiredFiles.length + " files present",
  );

  const dashboardPath = join(outDir, "dashboard.html");
  const minutesPath = join(outDir, "bien_ban_v29.html");
  const dashboardHtml = readFileSync(dashboardPath, "utf8");
  const minutesHtml = readFileSync(minutesPath, "utf8");

  // 2. CSP in head
  const cspOk =
    dashboardHtml.split(cspMeta).length === 2 &&
    dashboardHtml.indexOf(cspMeta) < dashboardHtml.indexOf("</head>") &&
    minutesHtml.split(cspMeta).length === 2 &&
    minutesHtml.indexOf(cspMeta) < minutesHtml.indexOf("</head>");
  record("CSP meta", cspOk ? "PASS" : "FAIL", cspOk ? "Present in dashboard & bien_ban_v29" : "Missing CSP");

  // 3. Tiers & welcome blocks
  const blocksOk =
    dashboardHtml.includes("<!--@module:tiers:start-->") &&
    dashboardHtml.includes("<!--@module:tiers:end-->") &&
    dashboardHtml.includes("<!--@welcome:start-->") &&
    dashboardHtml.includes("<!--@welcome:end-->") &&
    dashboardHtml.includes("<!--@module:tt05:start-->") &&
    dashboardHtml.includes("<!--@module:linkage:start-->") &&
    dashboardHtml.includes("<!--@module:hmed:start-->");
  record("Unified blocks", blocksOk ? "PASS" : "FAIL", blocksOk ? "tiers + welcome + tt05 + linkage + hmed" : "Missing block");

  // 4. Inline scripts syntax (AST parse)
  let extracted;
  try {
    extracted = extractScripts(dashboardHtml, dashboardPath);
    for (let i = 0; i < extracted.inlineScripts.length; i++) {
      parse(extracted.inlineScripts[i], { ecmaVersion: "latest" });
    }
    parse(readFileSync(join(outDir, "main.js"), "utf8"), { ecmaVersion: "latest" });
    parse(readFileSync(join(outDir, "preload.js"), "utf8"), { ecmaVersion: "latest" });
    record("JS syntax (AST)", "PASS", extracted.inlineScripts.length + " inline scripts + main + preload");
  } catch (error) {
    record("JS syntax (AST)", "FAIL", error.message);
  }

  // 5. Payload parity against original release (if original release exists)
  const origFile = join(originalRoot, "TINH", "app", "dashboard.html");
  const origExtracted = existsSync(origFile) ? extractScripts(readFileSync(origFile, "utf8"), origFile) : null;
  for (const id of payloadIds) {
    try {
      const builtPayload = extracted?.payloads.get(id);
      if (!builtPayload) throw new Error("missing in out/HEAD/dashboard.html");
      const builtBuf = decodePayload(builtPayload);
      if (origExtracted) {
        const origPayload = origExtracted.payloads.get(id);
        if (!origPayload) throw new Error("missing in original");
        const origBuf = decodePayload(origPayload);
        if (!builtBuf.equals(origBuf)) throw new Error("differs from original");
        record(id, "PASS", builtBuf.length + " bytes (matches original)");
      } else {
        record(id, "PASS", builtBuf.length + " bytes (decoded)");
      }
    } catch (error) {
      record(id, "FAIL", error.message);
    }
  }

  console.table(rows);
  for (const failure of failures) console.error("Verify FAIL: " + failure);
  return failures.length === 0;
}

module.exports = { verify };

if (require.main === module) {
  verify().then((passed) => {
    if (!passed) process.exitCode = 1;
  }).catch((error) => {
    console.error("Verify FAIL: " + error.message);
    process.exitCode = 1;
  });
}
