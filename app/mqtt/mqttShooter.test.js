const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("MQTT launcher finds the packaged or overridden configuration and propagates exit codes", t => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "mqtt launcher "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "app", "mqtt");
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, "mqttShooter.js");
  fs.copyFileSync(path.join(__dirname, "mqttShooter.js"), script);
  fs.writeFileSync(path.join(root, "mosquitto"), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  const run = env => spawnSync(process.execPath, [script], {
    cwd: root, env: { PATH: root, ...env }, encoding: "utf8", timeout: 15000
  });
  const config = path.join(dir, "mosquitto.conf");
  fs.writeFileSync(config, "test-only");
  const local = run();
  assert.equal(local.status, 0, local.stderr);
  assert.ok(local.stdout.endsWith(`-c\n${config}\n-v\n`));
  const override = path.join(root, "custom.conf");
  fs.writeFileSync(override, "test-only");
  const custom = run({ MOSQUITTO_CONFIG: override });
  assert.equal(custom.status, 0, custom.stderr);
  assert.ok(custom.stdout.endsWith(`-c\n${override}\n-v\n`));

  const binary = path.join(root, "custom broker");
  fs.writeFileSync(binary, '#!/bin/sh\nexit 7\n', { mode: 0o755 });
  assert.equal(run({ MOSQUITTO_BIN: binary }).status, 7);
  assert.equal(run({ MOSQUITTO_BIN: path.join(root, "absent") }).status, 1);
  assert.equal(run({ MOSQUITTO_CONFIG: "missing.conf" }).status, 1);
});
