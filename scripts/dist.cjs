const { accessSync } = require("node:fs");
const { join } = require("node:path");
const branding = require("../branding.json");
const { build: commonConfig } = require("../package.json");

const root = join(__dirname, "..");
const variants = {
  HEAD: require("../electron/builder.json"),
  TINH: require("../electron/builder.tinh.json"),
  VIEN: require("../electron/builder.vien.json"),
};

function builderConfig(variant = "HEAD") {
  const key = (variant || "HEAD").toUpperCase();
  if (!Object.hasOwn(variants, key)) throw new Error("Usage: node scripts/dist.cjs [head|tinh|vien]");
  const artifactTemplate =
    key === "HEAD" ? branding.artifactName : (branding.legacyArtifactName || branding.artifactName);
  return {
    ...commonConfig,
    ...variants[key],
    productName: branding.productName[key] || branding.appName,
    artifactName: artifactTemplate.replace("${variant}", key),
  };
}

async function dist(variant = "HEAD") {
  const config = builderConfig(variant);
  for (const icon of [config.win.icon, join(config.directories.app, "icon.png")]) {
    try {
      accessSync(join(root, icon));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new Error("Missing required icon: " + icon);
    }
  }
  const { Arch, build, Platform } = require("electron-builder");
  await build({
    projectDir: root,
    targets: Platform.WINDOWS.createTarget(["portable"], Arch.x64),
    config,
    publish: "never",
  });
}

module.exports = { builderConfig };

if (require.main === module) {
  dist(process.argv[2]?.toUpperCase() || "HEAD").catch((error) => {
    console.error("Packaging failed: " + error.message);
    process.exitCode = 1;
  });
}
