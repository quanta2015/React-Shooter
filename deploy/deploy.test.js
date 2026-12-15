const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("publish from another directory, replace stale assets and keep the working build on failure", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "deploy test "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const backend = path.join(root, "app/backend");
  const frontend = path.join(root, "app/frontend");
  const target = path.join(backend, "public");
  const script = path.join(root, "deploy/deploy.js");
  for (const dir of [backend, frontend, path.dirname(script)]) fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, "deploy.js"), script);
  fs.writeFileSync(path.join(backend, ".env"), "unrelated");
  fs.writeFileSync(path.join(root, "npm"), `#!/bin/sh
set -eu
case "$1 $2" in
  "ci --include=dev") mkdir -p node_modules/vite/bin; touch node_modules/vite/bin/vite.js ;;
  "run build")
    test -f node_modules/vite/bin/vite.js
    test "$VERSION" != failed
    mkdir -p dist/js
    printf "%s" "$VERSION" > dist/index.html
    echo "app" > dist/js/main.js ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });
  const run = version => spawnSync(process.execPath, [script], {
    cwd: path.dirname(script),
    env: { PATH: root + path.delimiter + process.env.PATH, VERSION: version },
    encoding: "utf8"
  });
  const read = file => fs.readFileSync(path.join(target, file), "utf8").trim();
  const first = run("v1");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(read("index.html"), "v1");
  assert.equal(read("js/main.js"), "app");
  fs.writeFileSync(path.join(target, "obsolete.js"), "old");

  assert.equal(run("failed").status, 1);
  assert.equal(run("").status, 1);
  assert.equal(read("index.html"), "v1");
  assert.equal(read("obsolete.js"), "old");

  const second = run("v2");
  assert.equal(second.status, 0, second.stderr);
  assert.equal(read("index.html"), "v2");
  assert.equal(fs.existsSync(path.join(target, "obsolete.js")), false);
  assert.equal(fs.readFileSync(path.join(backend, ".env"), "utf8"), "unrelated");
  assert.deepEqual(fs.readdirSync(backend).sort(), [".env", "public"]);
});
