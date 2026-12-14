// analysis.js - ALL dashboard decision logic lives here, in one place.
// Dashboard cards AND the Sensor History view both call analyseCrop(), so the
// rules are never copied into components. The backend never does this work.

export const NA = "N/A";
export const HIGH_TEMPERATURE_LIMIT = 35; // > 35 C is high (exactly 35 is not)
export const RAIN_ALERT_MM = 5; //          >= 5 mm adds "Rain detected"

// Business ranges for an Online reading.
const RANGES = {
  soil_moisture: [0, 100],
  temperature: [0, 50],
  rainfall: [0, 50],
};

// Exact, case-sensitive match on crop_name, then the GREATEST timestamp.
// Never assumes the last object in the array is the latest. The fixed-format
// timestamp (YYYY-MM-DDTHH:mm:ss) sorts correctly as a string.
export function getLatestReading(cropName, readings) {
  const matches = (readings ?? []).filter((r) => r.crop_name === cropName);
  return [...matches].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0] ?? null;
}

// All readings for one crop, newest first (used by Sensor History).
export function getReadingsNewestFirst(cropName, readings) {
  return (readings ?? [])
    .filter((r) => r.crop_name === cropName)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

// Unique crop names in the sensor feed that do not already have a card.
export function getAvailableCropNames(readings, crops) {
  const used = new Set((crops ?? []).map((c) => c.crop_name));
  return [...new Set((readings ?? []).map((r) => r.crop_name))].filter((n) => !used.has(n)).sort();
}

export function getInvalidFields(reading) {
  return Object.entries(RANGES)
    .filter(([field, [min, max]]) => reading[field] < min || reading[field] > max)
    .map(([field]) => field);
}

// Condition, recommendation, alerts and action for ONE card + ONE reading.
// Main-condition rows are checked top to bottom; the first match wins.
export function analyseCrop(crop, reading) {
  const result = {
    crop: {
      id: crop.id,
      crop_name: crop.crop_name,
      location: crop.location,
      target_min: crop.target_min,
      target_max: crop.target_max,
      normal_water: crop.normal_water,
      notes: crop.notes,
    },
    latest_reading: reading
      ? {
          timestamp: reading.timestamp,
          soil_moisture: reading.soil_moisture,
          temperature: reading.temperature,
          rainfall: reading.rainfall,
          sensor_status: reading.sensor_status,
          notes: reading.notes,
        }
      : null,
    condition: NA,
    recommended_water: NA,
    alerts: [],
    action: NA,
    invalid_fields: [],
  };

  // No sensor data at all (first sensor request failed): everything is N/A.
  if (!reading) return result;

  // 1. Sensor status is checked FIRST (Faulty + moisture 120 => Sensor Problem).
  if (reading.sensor_status === "Offline" || reading.sensor_status === "Faulty") {
    return { ...result, condition: "Sensor Problem", recommended_water: NA, alerts: ["Check sensor"], action: "Check sensor" };
  }

  // 2. Online reading with a value outside its business range.
  const invalid = getInvalidFields(reading);
  if (invalid.length > 0) {
    return {
      ...result,
      condition: "Invalid Data",
      recommended_water: NA,
      alerts: invalid.map((f) => `Invalid ${f}`),
      action: "Check reading",
      invalid_fields: invalid,
    };
  }

  // 3-5. Moisture against the target range (boundaries are Healthy).
  const m = reading.soil_moisture;
  if (m < crop.target_min) {
    Object.assign(result, { condition: "Dry", recommended_water: crop.normal_water, action: "Water crop" });
  } else if (m <= crop.target_max) {
    Object.assign(result, { condition: "Healthy", recommended_water: 0, action: "Monitor" });
  } else {
    Object.assign(result, { condition: "Too Wet", recommended_water: 0, action: "Stop watering" });
  }

  // Extra alerts: valid Online readings only; they never change recommended water.
  if (reading.temperature > HIGH_TEMPERATURE_LIMIT) result.alerts.push("High temperature");
  if (reading.rainfall >= RAIN_ALERT_MM) result.alerts.push("Rain detected");
  return result;
}

// Overall Farm Status from the current dashboard results.
// `sensorAvailable` = at least one GET /api/readings has succeeded.
export function calculateFarmStatus(results, sensorAvailable = true) {
  if (results.length === 0) return "No Crops"; //                       takes priority
  if (!sensorAvailable) return "Sensor Feed Unavailable";
  if (results.some((r) => r.condition === "Sensor Problem" || r.condition === "Invalid Data")) return "Critical";
  if (results.some((r) => r.condition === "Dry" || r.condition === "Too Wet" || r.alerts.includes("High temperature"))) {
    return "Watch"; //                                        "Rain detected" alone does not count
  }
  return "Normal";
}

// Builds one analysed result per Crop Card from the current readings state.
export function buildDashboard(crops, readings) {
  return crops.map((crop) => analyseCrop(crop, readings ? getLatestReading(crop.crop_name, readings) : null));
}

export function formatWater(value) {
  return typeof value === "number" ? `${value} L` : NA;
}
