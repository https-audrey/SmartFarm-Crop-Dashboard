// sensor.js - reads and STRUCTURALLY validates data/sensor-readings.json.
// The backend returns raw readings only. It never analyses conditions.

const fs = require("fs");
const path = require("path");

const DEFAULT_FILE = path.join(__dirname, "data", "sensor-readings.json");
const CROPS = ["Tomato", "Lettuce", "Wheat", "Maize"];
const STATUSES = ["Online", "Offline", "Faulty"];
const FIELDS = ["crop_name", "timestamp", "soil_moisture", "temperature", "rainfall", "sensor_status", "notes"];
const NUMERIC_FIELDS = ["soil_moisture", "temperature", "rainfall"];
const EXPECTED_TOTAL = 20;
const EXPECTED_PER_CROP = 5;

class SensorFileError extends Error {}

// Valid calendar date-time in YYYY-MM-DDTHH:mm:ss (rejects 2026-02-30, 24:00:00 ...).
function isValidTimestamp(value) {
  if (typeof value !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d &&
    dt.getUTCHours() === h && dt.getUTCMinutes() === mi && dt.getUTCSeconds() === s
  );
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Returns a list of structural problems (empty list = file is valid).
// NOTE: an Online reading with an out-of-range number is NOT a structural error;
// the frontend labels it "Invalid Data".
function findStructuralProblems(data) {
  if (!Array.isArray(data)) return ["Top-level value is not an array"];
  const problems = [];
  if (data.length !== EXPECTED_TOTAL) problems.push(`Expected ${EXPECTED_TOTAL} readings, found ${data.length}`);

  const counts = Object.fromEntries(CROPS.map((c) => [c, 0]));
  const seen = new Set();

  data.forEach((r, i) => {
    const where = `reading[${i}]`;
    if (!isPlainObject(r)) return problems.push(`${where} is not an object`);

    const keys = Object.keys(r);
    const missing = FIELDS.filter((f) => !keys.includes(f));
    const extra = keys.filter((k) => !FIELDS.includes(k));
    if (missing.length) problems.push(`${where} is missing: ${missing.join(", ")}`);
    if (extra.length) problems.push(`${where} has unexpected fields: ${extra.join(", ")}`);

    if (typeof r.crop_name !== "string") problems.push(`${where}.crop_name must be a string`);
    else if (!CROPS.includes(r.crop_name)) problems.push(`${where}.crop_name "${r.crop_name}" is not an allowed crop`);
    else counts[r.crop_name] += 1;

    if (!isValidTimestamp(r.timestamp)) problems.push(`${where}.timestamp is not a valid YYYY-MM-DDTHH:mm:ss date-time`);
    for (const f of NUMERIC_FIELDS) {
      if (typeof r[f] !== "number" || !Number.isFinite(r[f])) problems.push(`${where}.${f} must be a number`);
    }
    if (!STATUSES.includes(r.sensor_status)) problems.push(`${where}.sensor_status must be Online, Offline or Faulty`);
    if (typeof r.notes !== "string") problems.push(`${where}.notes must be a string`);

    if (typeof r.crop_name === "string" && typeof r.timestamp === "string") {
      const key = `${r.crop_name}|${r.timestamp}`;
      if (seen.has(key)) problems.push(`${where} duplicates timestamp ${r.timestamp} for ${r.crop_name}`);
      seen.add(key);
    }
  });

  for (const c of CROPS) {
    if (counts[c] !== EXPECTED_PER_CROP) problems.push(`Expected ${EXPECTED_PER_CROP} ${c} readings, found ${counts[c]}`);
  }
  return problems;
}

// Re-reads the file on EVERY call so "Refresh Sensor Data" sees replaced files
// without restarting the server. Throws SensorFileError if invalid.
function loadSensorReadings() {
  const file = process.env.SENSOR_FILE || DEFAULT_FILE;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new SensorFileError(`Cannot read/parse sensor file: ${err.message}`);
  }
  const problems = findStructuralProblems(data);
  if (problems.length > 0) {
    throw new SensorFileError(problems.join("; "));
  }
  return data;
}

module.exports = { loadSensorReadings, findStructuralProblems, isValidTimestamp, SensorFileError, CROPS, DEFAULT_FILE };
