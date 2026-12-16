import { copyFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const platformMap = {
  win32: { x64: 'win32-x64-msvc', arm64: 'win32-arm64-msvc' },
  linux: { x64: 'linux-x64-gnu', arm64: 'linux-arm64-gnu' },
  darwin: { x64: 'darwin-x64', arm64: 'darwin-arm64' },
};

const platformKey = platformMap[process.platform]?.[process.arch];
if (!platformKey) {
  process.exit(0);
}

const sourcePackage = `lightningcss-${platformKey}`;
const sourceFile = join(rootDir, "node_modules", sourcePackage, `lightningcss.${platformKey}.node`);
const targetFile = join(rootDir, "node_modules", "lightningcss", `lightningcss.${platformKey}.node`);

if (!existsSync(sourceFile) || existsSync(targetFile)) {
  process.exit(0);
}

copyFileSync(sourceFile, targetFile);
