// routes/crops.js - Crop Card CRUD (SQLite) with the required error contract.
const express = require("express");
const { db } = require("../db");
const { loadSensorReadings } = require("../sensor");
const { isPlainObject, validateCardFields, cleanCardFields } = require("../validation");

const router = express.Router();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const COLUMNS = "id, crop_name, location, target_min, target_max, normal_water, notes, created_at";
const getById = (id) => db.prepare(`SELECT ${COLUMNS} FROM crops WHERE id = ?`).get(id);

// Non-numeric / unknown ids are simply "not found".
function findCardOr404(rawId) {
  const id = Number(rawId);
  const card = Number.isInteger(id) && id > 0 ? getById(id) : undefined;
  if (!card) throw new HttpError(404, "Crop card not found");
  return card;
}

function requireObjectBody(req) {
  if (!isPlainObject(req.body)) throw new HttpError(400, "Request body must be a JSON object");
  return req.body;
}

router.get("/", (req, res) => {
  res.json(db.prepare(`SELECT ${COLUMNS} FROM crops ORDER BY id`).all());
});

router.get("/:id", (req, res) => {
  res.json(findCardOr404(req.params.id));
});

router.post("/", (req, res) => {
  const body = requireObjectBody(req);

  if (body.crop_name === undefined || body.crop_name === null || body.crop_name === "") {
    throw new HttpError(400, "crop_name is required");
  }
  if (typeof body.crop_name !== "string") throw new HttpError(400, "crop_name must be a string");

  const problem = validateCardFields(body);
  if (problem) throw new HttpError(400, problem);

  // The backend reads the SAME valid sensor file; exact, case-sensitive match.
  // (If the file is structurally invalid this throws SensorFileError -> HTTP 500.)
  const available = new Set(loadSensorReadings().map((r) => r.crop_name));
  if (!available.has(body.crop_name)) throw new HttpError(400, "crop_name does not exist in sensor data");

  if (db.prepare("SELECT id FROM crops WHERE crop_name = ?").get(body.crop_name)) {
    throw new HttpError(409, "crop_name already exists");
  }

  const info = db
    .prepare(
      `INSERT INTO crops (crop_name, location, target_min, target_max, normal_water, notes)
       VALUES (@crop_name, @location, @target_min, @target_max, @normal_water, @notes)`
    )
    .run({ crop_name: body.crop_name, ...cleanCardFields(body) });

  res.status(201).json(getById(info.lastInsertRowid));
});

router.put("/:id", (req, res) => {
  const existing = findCardOr404(req.params.id);
  const body = requireObjectBody(req);

  // crop_name is immutable: it may be omitted or unchanged, anything else is rejected.
  if (body.crop_name !== undefined && body.crop_name !== existing.crop_name) {
    throw new HttpError(400, "crop_name cannot be changed");
  }

  // Omitted fields keep their stored value; the merged card is then validated.
  const merged = {
    location: body.location !== undefined ? body.location : existing.location,
    target_min: body.target_min !== undefined ? body.target_min : existing.target_min,
    target_max: body.target_max !== undefined ? body.target_max : existing.target_max,
    normal_water: body.normal_water !== undefined ? body.normal_water : existing.normal_water,
    notes: body.notes !== undefined ? body.notes : existing.notes,
  };
  const problem = validateCardFields(merged);
  if (problem) throw new HttpError(400, problem);

  db.prepare(
    `UPDATE crops SET location = @location, target_min = @target_min, target_max = @target_max,
                      normal_water = @normal_water, notes = @notes
     WHERE id = @id`
  ).run({ ...cleanCardFields(merged), id: existing.id });

  res.json(getById(existing.id));
});

router.delete("/:id", (req, res) => {
  const existing = findCardOr404(req.params.id);
  // Deletes the Crop Card ONLY. The sensor JSON file is never touched.
  db.prepare("DELETE FROM crops WHERE id = ?").run(existing.id);
  res.json({ deleted: true, id: existing.id });
});

module.exports = { router, HttpError };
