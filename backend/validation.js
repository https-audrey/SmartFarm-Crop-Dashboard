// validation.js - Crop Card request validation (backend is authoritative).

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Validates the editable fields of a card. Returns an error message or null.
// `c` holds location, target_min, target_max, normal_water, notes.
function validateCardFields(c) {
  if (c.location === undefined || c.location === null) return "location is required";
  if (typeof c.location !== "string") return "location must be a string";
  const loc = c.location.trim();
  if (loc.length === 0) return "location is required";
  if (loc.length > 100) return "location must be 100 characters or fewer";

  // Numbers must be real JSON numbers - numeric strings such as "55" are rejected.
  for (const f of ["target_min", "target_max", "normal_water"]) {
    if (c[f] === undefined || c[f] === null) return `${f} is required`;
    if (typeof c[f] !== "number" || !Number.isFinite(c[f])) return `${f} must be a number`;
  }
  if (c.target_min < 0 || c.target_min > 100) return "target_min must be between 0 and 100";
  if (c.target_max < 0 || c.target_max > 100) return "target_max must be between 0 and 100";
  if (c.target_min >= c.target_max) return "target_min must be less than target_max";
  if (c.normal_water <= 0 || c.normal_water > 10000) return "normal_water must be greater than 0 and at most 10000";

  if (c.notes !== undefined && c.notes !== null) {
    if (typeof c.notes !== "string") return "notes must be a string";
    if (c.notes.length > 500) return "notes must be 500 characters or fewer";
  }
  return null;
}

// Produces the clean values that are written to SQLite.
function cleanCardFields(c) {
  return {
    location: c.location.trim(),
    target_min: c.target_min,
    target_max: c.target_max,
    normal_water: c.normal_water,
    notes: typeof c.notes === "string" ? c.notes : "", // omitted notes -> empty string
  };
}

module.exports = { isPlainObject, validateCardFields, cleanCardFields };
