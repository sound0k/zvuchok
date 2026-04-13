import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sourceDir = "dist";
const targetDir = "docs";

if (!existsSync(targetDir)) {
  mkdirSync(targetDir, { recursive: true });
}

function copyRecursive(source, target) {
  const stats = statSync(source);

  if (stats.isDirectory()) {
    if (!existsSync(target)) {
      mkdirSync(target, { recursive: true });
    }

    for (const entry of readdirSync(source)) {
      copyRecursive(join(source, entry), join(target, entry));
    }

    return;
  }

  copyFileSync(source, target);
}

function findBuiltAsset(directory, extension) {
  return readdirSync(directory).find((fileName) => fileName.startsWith("index-") && fileName.endsWith(extension));
}

function copyStableAsset(assetDirectory, extension, targetName) {
  const assetFile = findBuiltAsset(assetDirectory, extension);

  if (!assetFile) {
    return;
  }

  copyFileSync(join(assetDirectory, assetFile), join(assetDirectory, targetName));
}

if (existsSync(targetDir)) {
  rmSync(targetDir, { recursive: true, force: true });
}

mkdirSync(targetDir, { recursive: true });
copyRecursive(sourceDir, targetDir);
copyStableAsset(join(targetDir, "assets"), ".js", "app.js");
copyStableAsset(join(targetDir, "assets"), ".css", "app.css");

const appHtmlPath = join(targetDir, "app.html");
const indexHtmlPath = join(targetDir, "index.html");

if (existsSync(appHtmlPath)) {
  copyFileSync(appHtmlPath, indexHtmlPath);
}

writeFileSync(join(targetDir, ".nojekyll"), "");
