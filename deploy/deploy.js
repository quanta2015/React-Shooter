#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const frontend = path.resolve(__dirname, "../app/frontend");
const backend = path.resolve(__dirname, "../app/backend");
const publicDir = path.join(backend, "public");

function npm(...args) {
  execFileSync("npm", args, { cwd: frontend, stdio: "inherit" });
}

function deploy() {
  if (!fs.existsSync(path.join(frontend, "node_modules/vite/bin/vite.js"))) {
    npm("ci", "--include=dev");
  }
  npm("run", "build");

  // 在与 public 相同的文件系统准备完整版本，复制失败时不触碰现有页面。
  const stage = fs.mkdtempSync(path.join(backend, ".deploy-"));
  const next = path.join(stage, "next");
  const previous = path.join(stage, "previous");
  let published = false;
  try {
    fs.cpSync(path.join(frontend, "dist"), next, { recursive: true });
    const index = fs.statSync(path.join(next, "index.html"), { throwIfNoEntry: false });
    if (!index?.isFile() || !index.size) {
      throw new Error("构建结果缺少有效的 index.html");
    }
    const current = fs.lstatSync(publicDir, { throwIfNoEntry: false });
    if (current && !current.isDirectory()) throw new Error("backend/public 必须是普通目录");
    if (current) fs.renameSync(publicDir, previous);
    try {
      fs.renameSync(next, publicDir);
      published = true;
    } catch (error) {
      if (current) fs.renameSync(previous, publicDir);
      throw error;
    }
    console.log("前端已发布到 " + publicDir);
  } finally {
    if (!published && fs.existsSync(previous)) {
      console.error("旧版本保留在 " + previous);
    } else {
      try {
        fs.rmSync(stage, { recursive: true, force: true });
      } catch (error) {
        console.warn("临时发布目录未清理：" + error.message);
      }
    }
  }
}

try {
  deploy();
} catch (error) {
  console.error("发布失败：" + error.message);
  process.exitCode = 1;
}
