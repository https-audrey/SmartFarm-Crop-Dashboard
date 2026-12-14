// Unit tests for the decision logic, using the REAL backend/data/sensor-readings.json.
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  analyseCrop, calculateFarmStatus, getAvailableCropNames, getLatestReading,
  getReadingsNewestFirst, buildDashboard,
} from "../utils/analysis";

const readings = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../backend/data/sensor-readings.json"), "utf8"));
const card = (crop_name, location, target_min, target_max, normal_water, id = 1) => ({ id, crop_name, location, target_min, target_max, normal_water, notes: "" });
const tomato = card("Tomato", "Greenhouse A", 55, 75, 500, 1);
const lettuce = card("Lettuce", "Greenhouse B", 60, 80, 400, 2);
const wheat = card("Wheat", "North Field", 35, 55, 300, 3);
const maize = card("Maize", "South Field", 50, 70, 600, 4);
const reading = (o) => ({ crop_name: "Tomato", timestamp: "2026-08-05T09:00:00", soil_moisture: 60, temperature: 25, rainfall: 0, sensor_status: "Online", notes: "", ...o });

describe("latest timestamp + exact matching", () => {
  it("selects the greatest timestamp even though the array is in mixed order", () => {
    expect(getLatestReading("Maize", readings).timestamp).toBe("2026-08-06T09:00:00");
    expect(getLatestReading("Tomato", readings).timestamp).toBe("2026-08-05T09:00:00");
    expect(getLatestReading("Lettuce", readings).timestamp).toBe("2026-08-05T10:00:00");
    expect(getLatestReading("Wheat", readings).timestamp).toBe("2026-08-05T11:00:00");
    // none of the four latest readings is the last object in the file
    expect(readings[readings.length - 1].timestamp).toBe("2026-08-02T10:00:00");
  });
  it("is case-sensitive: Tomato does not match tomato", () => {
    expect(getLatestReading("tomato", readings)).toBeNull();
    expect(getLatestReading("Tomato", [reading({ crop_name: "tomato" })])).toBeNull();
  });
  it("sorts history newest first", () => {
    const h = getReadingsNewestFirst("Maize", readings);
    expect(h).toHaveLength(5);
    expect(h.map((r) => r.timestamp)).toEqual([...h.map((r) => r.timestamp)].sort().reverse());
  });
});

describe("four required latest cases with the default card settings", () => {
  const latest = (c) => analyseCrop(c, getLatestReading(c.crop_name, readings));
  it("Tomato: Dry + High temperature, recommends normal water", () => {
    const a = latest(tomato);
    expect(a.condition).toBe("Dry");
    expect(a.recommended_water).toBe(500);
    expect(a.alerts).toEqual(["High temperature"]);
    expect(a.action).toBe("Water crop");
  });
  it("Lettuce: Online and Healthy", () => {
    const a = latest(lettuce);
    expect([a.condition, a.recommended_water, a.action, a.alerts]).toEqual(["Healthy", 0, "Monitor", []]);
  });
  it("Wheat: Too Wet with Rain detected", () => {
    const a = latest(wheat);
    expect([a.condition, a.recommended_water, a.action]).toEqual(["Too Wet", 0, "Stop watering"]);
    expect(a.alerts).toEqual(["Rain detected"]);
  });
  it("Maize: Faulty => Sensor Problem even though 58% would be Healthy", () => {
    const a = latest(maize);
    expect([a.condition, a.recommended_water, a.action, a.alerts]).toEqual(["Sensor Problem", "N/A", "Check sensor", ["Check sensor"]]);
  });
  it("historical Wheat reading (120%) is labelled Invalid Data, not the latest", () => {
    const old = readings.find((r) => r.soil_moisture === 120);
    expect(old).not.toBe(getLatestReading("Wheat", readings));
    const a = analyseCrop(wheat, old);
    expect([a.condition, a.recommended_water, a.action, a.invalid_fields]).toEqual(["Invalid Data", "N/A", "Check reading", ["soil_moisture"]]);
  });
});

describe("decision table priority and boundaries", () => {
  it("Faulty with moisture 120 is Sensor Problem (status first), Offline too", () => {
    expect(analyseCrop(tomato, reading({ sensor_status: "Faulty", soil_moisture: 120 })).condition).toBe("Sensor Problem");
    expect(analyseCrop(tomato, reading({ sensor_status: "Offline" })).condition).toBe("Sensor Problem");
  });
  it("Online out-of-range moisture / temperature / rainfall is Invalid Data", () => {
    expect(analyseCrop(tomato, reading({ soil_moisture: 101 })).invalid_fields).toEqual(["soil_moisture"]);
    expect(analyseCrop(tomato, reading({ soil_moisture: -1 })).condition).toBe("Invalid Data");
    expect(analyseCrop(tomato, reading({ temperature: 51 })).invalid_fields).toEqual(["temperature"]);
    expect(analyseCrop(tomato, reading({ rainfall: 50.5 })).invalid_fields).toEqual(["rainfall"]);
  });
  it("Invalid Data is checked before moisture and adds no temperature/rain alerts", () => {
    const a = analyseCrop(tomato, reading({ soil_moisture: 10, temperature: 60 }));
    expect(a.condition).toBe("Invalid Data");
    expect(a.alerts).not.toContain("High temperature");
  });
  it("moisture equal to target_min or target_max is Healthy", () => {
    expect(analyseCrop(tomato, reading({ soil_moisture: 55 })).condition).toBe("Healthy");
    expect(analyseCrop(tomato, reading({ soil_moisture: 75 })).condition).toBe("Healthy");
    expect(analyseCrop(tomato, reading({ soil_moisture: 54.9 })).condition).toBe("Dry");
    expect(analyseCrop(tomato, reading({ soil_moisture: 75.1 })).condition).toBe("Too Wet");
  });
  it("35 C is not high, 35.1 is; 5 mm adds Rain detected, 4.9 does not", () => {
    expect(analyseCrop(tomato, reading({ temperature: 35 })).alerts).toEqual([]);
    expect(analyseCrop(tomato, reading({ temperature: 35.1 })).alerts).toEqual(["High temperature"]);
    expect(analyseCrop(tomato, reading({ rainfall: 5 })).alerts).toEqual(["Rain detected"]);
    expect(analyseCrop(tomato, reading({ rainfall: 4.9 })).alerts).toEqual([]);
  });
  it("extra alerts never change the recommended water", () => {
    const a = analyseCrop(tomato, reading({ soil_moisture: 10, temperature: 40, rainfall: 10 }));
    expect(a.condition).toBe("Dry");
    expect(a.recommended_water).toBe(500);
    expect(a.alerts).toEqual(["High temperature", "Rain detected"]);
  });
  it("returns N/A everywhere when there is no reading", () => {
    const a = analyseCrop(tomato, null);
    expect([a.condition, a.recommended_water, a.action, a.latest_reading]).toEqual(["N/A", "N/A", "N/A", null]);
  });
});

describe("Overall Farm Status", () => {
  const results = (...pairs) => pairs.map(([c, r]) => analyseCrop(c, r));
  it("No Crops takes priority, then Sensor Feed Unavailable", () => {
    expect(calculateFarmStatus([], true)).toBe("No Crops");
    expect(calculateFarmStatus([], false)).toBe("No Crops");
    expect(calculateFarmStatus(buildDashboard([tomato], null), false)).toBe("Sensor Feed Unavailable");
  });
  it("Critical > Watch > Normal", () => {
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 60 })], [maize, reading({ sensor_status: "Faulty" })]))).toBe("Critical");
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 60, temperature: 40 })]))).toBe("Watch");
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 10 })]))).toBe("Watch");
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 90 })]))).toBe("Watch");
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 60 })]))).toBe("Normal");
  });
  it("Rain detected alone stays Normal", () => {
    expect(calculateFarmStatus(results([tomato, reading({ soil_moisture: 60, rainfall: 20 })]))).toBe("Normal");
  });
  it("seeded cards + real feed => Watch; adding Maize => Critical", () => {
    expect(calculateFarmStatus(buildDashboard([tomato, lettuce, wheat], readings))).toBe("Watch");
    expect(calculateFarmStatus(buildDashboard([tomato, lettuce, wheat, maize], readings))).toBe("Critical");
  });
});

describe("Create dropdown names", () => {
  it("lists unique feed names minus existing cards; deleting makes a name available again", () => {
    expect(getAvailableCropNames(readings, [tomato, lettuce, wheat])).toEqual(["Maize"]);
    expect(getAvailableCropNames(readings, [tomato, lettuce, wheat, maize])).toEqual([]);
    expect(getAvailableCropNames(readings, [tomato, lettuce])).toEqual(["Maize", "Wheat"]);
  });
});
