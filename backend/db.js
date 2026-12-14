// db.js - opens the SQLite file, creates the crops table and seeds it.
// Runs automatically when the backend starts (and when `npm run initdb` is used).
// SQLite stores Crop Cards ONLY - never sensor readings, conditions or alerts.

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "smartfarm.db");
const SCHEMA_PATH = path.join(__dirname, "init.sql");

// Maize is deliberately NOT seeded so it can be created through the UI.
const SEED_CROPS = [
  { crop_name: "Tomato", location: "Greenhouse A", target_min: 55, target_max: 75, normal_water: 500 },
  { crop_name: "Lettuce", location: "Greenhouse B", target_min: 60, target_max: 80, normal_water: 400 },
  { crop_name: "Wheat", location: "North Field", target_min: 35, target_max: 55, normal_water: 300 },
];

const db = new Database(DB_PATH);
db.pragma("foreign_keys = ON");

function initDb() {
  db.exec(fs.readFileSync(SCHEMA_PATH, "utf8")); // CREATE TABLE IF NOT EXISTS
  seedIfEmpty();
}

// Seed ONLY when the table is empty, so restarting never duplicates records.
function seedIfEmpty() {
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM crops").get();
  if (count > 0) return false;
  const insert = db.prepare(
    `INSERT INTO crops (crop_name, location, target_min, target_max, normal_water)
     VALUES (@crop_name, @location, @target_min, @target_max, @normal_water)`
  );
  db.transaction((rows) => rows.forEach((r) => insert.run(r)))(SEED_CROPS);
  return true;
}

initDb();

if (require.main === module) {
  console.log(`Database ready at ${DB_PATH}`);
}

module.exports = { db, initDb, seedIfEmpty, DB_PATH };
