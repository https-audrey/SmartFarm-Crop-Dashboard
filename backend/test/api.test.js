// Backend acceptance tests. Run with: npm test
// Uses a throw-away SQLite file and temp sensor files, so real data is never touched.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "smartfarm-"));
process.env.DB_PATH = path.join(tmp, "test.db");
const REAL_FILE = path.join(__dirname, "..", "data", "sensor-readings.json");
process.env.SENSOR_FILE = REAL_FILE;

const app = require("../server");
const { seedIfEmpty } = require("../db");

let server, base;
before(async () => {
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const call = async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const hash = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const maize = { crop_name: "Maize", location: "South Field", target_min: 50, target_max: 70, normal_water: 600, notes: "" };
const withSensorFile = async (mutate, fn) => {
  const data = JSON.parse(fs.readFileSync(REAL_FILE, "utf8"));
  const bad = path.join(tmp, "bad.json");
  fs.writeFileSync(bad, typeof mutate === "string" ? mutate : JSON.stringify(mutate(data)));
  process.env.SENSOR_FILE = bad;
  try { await fn(); } finally { process.env.SENSOR_FILE = REAL_FILE; }
};

test("seeds exactly Tomato, Lettuce, Wheat (not Maize) and does not duplicate on restart", async () => {
  let r = await call("GET", "/api/crops");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.map((c) => c.crop_name), ["Tomato", "Lettuce", "Wheat"]);
  assert.equal(seedIfEmpty(), false); // table not empty -> nothing inserted
  r = await call("GET", "/api/crops");
  assert.equal(r.body.length, 3);
  assert.equal(typeof r.body[0].target_min, "number");
});

test("GET /api/readings returns the 20 raw readings incl. the intentional invalid one", async () => {
  const r = await call("GET", "/api/readings");
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 20);
  assert.ok(r.body.some((x) => x.soil_moisture === 120));
  assert.equal(r.body[0].condition, undefined); // backend never analyses
});

test("create Maize -> 201, duplicate -> 409, GET by id works", async () => {
  let r = await call("POST", "/api/crops", maize);
  assert.equal(r.status, 201);
  assert.equal(r.body.crop_name, "Maize");
  assert.equal(r.body.notes, "");
  assert.ok(r.body.id && r.body.created_at);
  const id = r.body.id;
  r = await call("POST", "/api/crops", maize);
  assert.equal(r.status, 409);
  assert.deepEqual(r.body, { error: "crop_name already exists" });
  r = await call("GET", `/api/crops/${id}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.location, "South Field");
});

test("POST validation returns 400 with { error }", async () => {
  const cases = [
    [{ ...maize, crop_name: "tomato" }, "crop_name does not exist in sensor data"], // case-sensitive
    [{ ...maize, crop_name: "Banana" }, "crop_name does not exist in sensor data"],
    [{ ...maize, crop_name: undefined }, "crop_name is required"],
    [{ ...maize, location: "" }, "location is required"],
    [{ ...maize, location: undefined }, "location is required"],
    [{ ...maize, location: "x".repeat(101) }, "location must be 100 characters or fewer"],
    [{ ...maize, target_min: "50" }, "target_min must be a number"], // numeric string rejected
    [{ ...maize, target_max: "70" }, "target_max must be a number"],
    [{ ...maize, normal_water: "600" }, "normal_water must be a number"],
    [{ ...maize, target_min: -1 }, "target_min must be between 0 and 100"],
    [{ ...maize, target_max: 101 }, "target_max must be between 0 and 100"],
    [{ ...maize, target_min: 70, target_max: 70 }, "target_min must be less than target_max"],
    [{ ...maize, target_min: 80, target_max: 60 }, "target_min must be less than target_max"],
    [{ ...maize, normal_water: 0 }, "normal_water must be greater than 0 and at most 10000"],
    [{ ...maize, normal_water: 10001 }, "normal_water must be greater than 0 and at most 10000"],
    [{ ...maize, notes: 5 }, "notes must be a string"],
    [{ ...maize, notes: "n".repeat(501) }, "notes must be 500 characters or fewer"],
  ];
  for (const [body, message] of cases) {
    const r = await call("POST", "/api/crops", body);
    assert.equal(r.status, 400, message);
    assert.deepEqual(r.body, { error: message });
  }
  assert.equal((await call("POST", "/api/crops", "{not json")).status, 400);
  assert.equal((await call("POST", "/api/crops", [1, 2])).status, 400);
});

test("PUT edits allowed fields; crop_name is immutable", async () => {
  const list = (await call("GET", "/api/crops")).body;
  const m = list.find((c) => c.crop_name === "Maize");
  let r = await call("PUT", `/api/crops/${m.id}`, { location: "East Field", target_min: 45, target_max: 65, normal_water: 650, notes: "edited" });
  assert.equal(r.status, 200);
  assert.equal(r.body.location, "East Field");
  assert.equal(r.body.target_min, 45);
  assert.equal(r.body.crop_name, "Maize");
  r = await call("PUT", `/api/crops/${m.id}`, { crop_name: "Maize", location: "West Field" }); // unchanged name allowed
  assert.equal(r.status, 200);
  assert.equal(r.body.target_min, 45); // omitted fields keep their value
  r = await call("PUT", `/api/crops/${m.id}`, { crop_name: "Wheat" });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: "crop_name cannot be changed" });
  r = await call("PUT", `/api/crops/${m.id}`, { target_min: "40" });
  assert.equal(r.status, 400);
  r = await call("PUT", `/api/crops/${m.id}`, { target_min: 90 }); // merged min >= stored max
  assert.equal(r.status, 400);
  r = await call("PUT", "/api/crops/9999", { location: "x" });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: "Crop card not found" });
});

test("DELETE removes only the card; sensor file is unchanged; Maize can be re-created", async () => {
  const before = hash(REAL_FILE);
  const m = (await call("GET", "/api/crops")).body.find((c) => c.crop_name === "Maize");
  let r = await call("DELETE", `/api/crops/${m.id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { deleted: true, id: m.id });
  assert.equal(hash(REAL_FILE), before);
  assert.equal((await call("GET", "/api/readings")).body.filter((x) => x.crop_name === "Maize").length, 5);
  r = await call("DELETE", `/api/crops/${m.id}`);
  assert.equal(r.status, 404);
  assert.equal((await call("DELETE", "/api/crops/abc")).status, 404);
  r = await call("POST", "/api/crops", maize);
  assert.equal(r.status, 201);
});

test("no write routes exist for sensor readings", async () => {
  for (const method of ["POST", "PUT", "DELETE"]) {
    const r = await call(method, "/api/readings", {});
    assert.equal(r.status, 404);
    assert.ok(r.body.error);
  }
});

test("structural sensor-file errors -> HTTP 500 { error: 'Sensor data file is invalid' }", async () => {
  const expected = { error: "Sensor data file is invalid" };
  const mutations = {
    "not valid JSON": "{ oops",
    "not an array": () => ({ readings: [] }),
    "wrong count (19)": (d) => d.slice(1),
    "wrong count (21)": (d) => [...d, d[0]],
    "missing field": (d) => { delete d[0].rainfall; return d; },
    "extra field": (d) => { d[0].extra = 1; return d; },
    "numeric string": (d) => { d[0].soil_moisture = "42"; return d; },
    "notes not string": (d) => { d[0].notes = null; return d; },
    "bad timestamp format": (d) => { d[0].timestamp = "2026-08-03 09:00:00"; return d; },
    "impossible date": (d) => { d[0].timestamp = "2026-02-30T09:00:00"; return d; },
    "hour 24": (d) => { d[0].timestamp = "2026-08-03T24:00:00"; return d; },
    "duplicate crop timestamp": (d) => { d[0].timestamp = d.find((x) => x !== d[0] && x.crop_name === d[0].crop_name).timestamp; return d; },
    "invalid status": (d) => { d[0].sensor_status = "online"; return d; },
    "unknown crop": (d) => { d[0].crop_name = "Banana"; return d; },
    "wrong crop counts": (d) => { d.find((x) => x.crop_name === "Wheat").crop_name = "Maize"; return d; },
    "lower-case crop": (d) => { d[0].crop_name = d[0].crop_name.toLowerCase(); return d; },
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    await withSensorFile(mutate, async () => {
      const r = await call("GET", "/api/readings");
      assert.equal(r.status, 500, name);
      assert.deepEqual(r.body, expected, name);
    });
  }
  // POST must also refuse to work from an invalid sensor file
  await withSensorFile((d) => d.slice(1), async () => {
    const r = await call("POST", "/api/crops", { ...maize, crop_name: "Lettuce" });
    assert.equal(r.status, 500);
  });
});

test("an out-of-range value is NOT a structural error, and the file is re-read on every request", async () => {
  await withSensorFile((d) => { d[0].temperature = 99; return d; }, async () => {
    const r = await call("GET", "/api/readings");
    assert.equal(r.status, 200);
    assert.equal(r.body[0].temperature, 99);
  });
  const r = await call("GET", "/api/readings");
  assert.notEqual(r.body[0].temperature, 99); // back to the real file immediately
});
