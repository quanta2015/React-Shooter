const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const express = require("express");

test("importing the app does not start an HTTP listener", () => {
  const original = express.application.listen;
  let started = false;
  express.application.listen = () => {
    started = true;
    return { close() {} };
  };
  let module;
  try {
    module = require("../app");
  } finally {
    express.application.listen = original;
  }
  assert.equal(started, false);
  assert.equal(typeof module.createApp, "function");
});

test("health distinguishes database availability from MQTT readiness", async () => {
  const { createApp } = require("../app");
  const app = createApp({
    db: { query: async () => [{ ok: 1 }] },
    transport: { isReady: () => false },
    services: {}
  });
  const response = await request(app).get("/api/health");
  assert.equal(response.status, 200);
  assert.equal(response.body.data.database, "ready");
  assert.equal(response.body.data.mqtt, "offline");
});

test("database health failure is reported as unavailable without leaking connection details", async () => {
  const { createApp } = require("../app");
  const app = createApp({
    db: {
      query: async () => {
        throw new Error("private password");
      }
    },
    services: {}
  });
  const response = await request(app).get("/api/health");
  assert.equal(response.status, 503);
  assert.equal(JSON.stringify(response.body).includes("private password"), false);
});
