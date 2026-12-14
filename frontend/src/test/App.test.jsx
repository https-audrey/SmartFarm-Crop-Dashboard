// @vitest-environment jsdom
// End-to-end UI tests (acceptance tests, Section 18) against an in-memory fake of the
// Express API. The fake serves the REAL sensor-readings.json.
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import App from "../App";

const REAL = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../backend/data/sensor-readings.json"), "utf8"));
const SEED = () => [
  { id: 1, crop_name: "Tomato", location: "Greenhouse A", target_min: 55, target_max: 75, normal_water: 500, notes: "" },
  { id: 2, crop_name: "Lettuce", location: "Greenhouse B", target_min: 60, target_max: 80, normal_water: 400, notes: "" },
  { id: 3, crop_name: "Wheat", location: "North Field", target_min: 35, target_max: 55, normal_water: 300, notes: "" },
];

let db, nextId, mode, calls;
const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  db = SEED(); nextId = 4; calls = []; mode = { readings: "ok", crops: "ok" };
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal("fetch", async (url, opts = {}) => {
    const method = opts.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (url === "/api/crops" && method === "GET") return mode.crops === "ok" ? json(200, db.map((c) => ({ ...c }))) : json(500, { error: "Internal server error" });
    if (url === "/api/readings") return mode.readings === "ok" ? json(200, REAL) : json(500, { error: "Sensor data file is invalid" });
    if (url === "/api/crops" && method === "POST") {
      const b = JSON.parse(opts.body);
      if (db.some((c) => c.crop_name === b.crop_name)) return json(409, { error: "crop_name already exists" });
      const row = { id: nextId++, notes: "", ...b }; db.push(row); return json(201, row);
    }
    const id = Number(url.split("/").pop());
    if (method === "PUT") { const i = db.findIndex((c) => c.id === id); db[i] = { ...db[i], ...JSON.parse(opts.body) }; return json(200, db[i]); }
    if (method === "DELETE") { db = db.filter((c) => c.id !== id); return json(200, { deleted: true, id }); }
    return json(404, { error: "Route not found" });
  });
});

const status = () => screen.getByTestId("farm-status").textContent;
const card = (name) => screen.getByTestId(`card-${name}`);
const ready = async () => { await screen.findByTestId("card-Tomato"); await waitFor(() => expect(screen.getByTestId("last-refresh").textContent).not.toBe("Never")); };
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openCreate = async () => { fireEvent.click(screen.getByText("Add Crop Card")); return screen.findByRole("dialog"); };
async function createMaize() {
  await openCreate();
  type("Crop name", "Maize"); type("Location", "South Field");
  type("Target min (%)", "50"); type("Target max (%)", "70"); type("Normal water (litres)", "600");
  fireEvent.click(screen.getByText("Create card"));
  await screen.findByTestId("card-Maize");
}

describe("SmartFarm dashboard", () => {
  it("initial load: three seeded cards, both endpoints requested, refresh time set, status Watch", async () => {
    render(<App />); await ready();
    expect(screen.getByTestId("card-count").textContent).toBe("3");
    expect(calls).toContain("GET /api/crops"); expect(calls).toContain("GET /api/readings");
    expect(status()).toBe("Watch");
    expect(within(card("Tomato")).getByText("Dry")).toBeTruthy();
    expect(card("Tomato").textContent).toContain("High temperature");
    expect(card("Tomato").textContent).toContain("Recommended: 500 L");
    expect(within(card("Lettuce")).getByText("Healthy")).toBeTruthy();
    expect(within(card("Wheat")).getByText("Too Wet")).toBeTruthy();
    expect(card("Wheat").textContent).toContain("Rain detected");
  });

  it("create Maize: only Maize offered, latest reading matched, Sensor Problem, status Critical", async () => {
    render(<App />); await ready();
    await openCreate();
    const options = within(screen.getByLabelText("Crop name")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Select a crop...", "Maize"]);
    fireEvent.click(screen.getByText("Cancel"));
    await createMaize();
    expect(screen.getByTestId("card-count").textContent).toBe("4");
    expect(card("Maize").textContent).toContain("Latest: 2026-08-06T09:00:00");
    expect(within(card("Maize")).getByText("Sensor Problem")).toBeTruthy();
    expect(card("Maize").textContent).toContain("Recommended: N/A");
    expect(card("Maize").textContent).toContain("Action: Check sensor");
    expect(status()).toBe("Critical");
  });

  it("form validation blocks bad input before any request is sent", async () => {
    render(<App />); await ready();
    await openCreate();
    fireEvent.click(screen.getByText("Create card"));
    expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(2);
    type("Crop name", "Maize"); type("Location", "x"); type("Target min (%)", "70"); type("Target max (%)", "50"); type("Normal water (litres)", "600");
    fireEvent.click(screen.getByText("Create card"));
    expect(await screen.findByText("Target min must be less than target max.")).toBeTruthy();
    expect(calls.filter((c) => c.startsWith("POST"))).toHaveLength(0);
  });

  it("edit: crop_name is read-only, saving recalculates immediately without re-requesting readings", async () => {
    render(<App />); await ready();
    const before = calls.filter((c) => c === "GET /api/readings").length;
    fireEvent.click(within(card("Lettuce")).getByText("Edit"));
    await screen.findByRole("dialog");
    expect(screen.getByLabelText("Crop name").disabled).toBe(true);
    type("Location", "Greenhouse C"); type("Target min (%)", "75"); type("Target max (%)", "85");
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(within(card("Lettuce")).getByText("Dry")).toBeTruthy()); // 70% < new min 75
    expect(card("Lettuce").textContent).toContain("Greenhouse C");
    expect(calls.filter((c) => c === "GET /api/readings").length).toBe(before);
  });

  it("delete only removes the card; Maize returns to the dropdown and can be re-created", async () => {
    render(<App />); await ready(); await createMaize();
    fireEvent.click(within(card("Maize")).getByText("Delete"));
    await waitFor(() => expect(screen.queryByTestId("card-Maize")).toBeNull());
    expect(screen.getByTestId("card-count").textContent).toBe("3");
    expect(calls.filter((c) => c.startsWith("DELETE"))).toEqual(["DELETE /api/crops/4"]);
    expect(status()).toBe("Watch");
    await openCreate();
    expect(within(screen.getByLabelText("Crop name")).getAllByRole("option").map((o) => o.textContent)).toContain("Maize");
  });

  it("duplicate crop shows the server's 409 message in the form", async () => {
    render(<App />); await ready();
    await openCreate();
    db.push({ id: 9, crop_name: "Maize", location: "x", target_min: 1, target_max: 2, normal_water: 1, notes: "" }); // created elsewhere meanwhile
    type("Crop name", "Maize"); type("Location", "South Field"); type("Target min (%)", "50"); type("Target max (%)", "70"); type("Normal water (litres)", "600");
    fireEvent.click(screen.getByText("Create card"));
    expect(await screen.findByText("crop_name already exists")).toBeTruthy();
  });

  it("Sensor History lists all five readings newest first and labels the invalid historical reading", async () => {
    render(<App />); await ready();
    fireEvent.click(within(card("Wheat")).getByText("View Sensor History"));
    const dialog = await screen.findByRole("dialog");
    const rows = within(dialog).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(5);
    expect(rows[0].textContent).toContain("2026-08-05T11:00:00");
    expect(rows[4].textContent).toContain("2026-08-01T09:00:00");
    expect(rows[4].textContent).toContain("Invalid Data");
    expect(rows[4].textContent).toContain("Check reading");
  });

  it("successful refresh re-requests readings and updates last refresh", async () => {
    render(<App />); await ready();
    const n = calls.filter((c) => c === "GET /api/readings").length;
    fireEvent.click(screen.getByText("Refresh Sensor Data"));
    await waitFor(() => expect(calls.filter((c) => c === "GET /api/readings").length).toBe(n + 1));
    await waitFor(() => expect(screen.getByText("Refresh Sensor Data")).toBeTruthy());
    expect(status()).toBe("Watch");
  });

  it("failed LATER refresh keeps previous results and last refresh, and shows a banner", async () => {
    render(<App />); await ready();
    const shown = screen.getByTestId("last-refresh").textContent;
    mode.readings = "fail";
    fireEvent.click(screen.getByText("Refresh Sensor Data"));
    const banner = await screen.findByTestId("sensor-banner");
    expect(banner.textContent).toContain("Sensor refresh failed");
    expect(screen.getByTestId("last-refresh").textContent).toBe(shown);
    expect(status()).toBe("Watch");
    expect(within(card("Tomato")).getByText("Dry")).toBeTruthy();
    expect(screen.getByText("Add Crop Card").disabled).toBe(false);
  });

  it("FIRST sensor failure: cards stay visible, Sensor Feed Unavailable, N/A, Never, Create disabled, recovers on refresh", async () => {
    mode.readings = "fail";
    render(<App />);
    await screen.findByTestId("card-Tomato");
    await screen.findByTestId("sensor-banner");
    expect(status()).toBe("Sensor Feed Unavailable");
    expect(screen.getByTestId("last-refresh").textContent).toBe("Never");
    expect(card("Tomato").textContent).toContain("Sensor data: N/A");
    expect(card("Tomato").textContent).toContain("Condition: N/A");
    expect(screen.getByText("Add Crop Card").disabled).toBe(true);
    mode.readings = "ok";
    fireEvent.click(screen.getByText("Refresh Sensor Data"));
    await waitFor(() => expect(status()).toBe("Watch"));
    expect(screen.getByText("Add Crop Card").disabled).toBe(false);
    expect(screen.queryByTestId("sensor-banner")).toBeNull();
  });

  it("empty crop list shows the empty state and No Crops", async () => {
    db = [];
    render(<App />);
    await screen.findByTestId("empty-state");
    expect(status()).toBe("No Crops");
  });

  it("deleting every card ends in No Crops", async () => {
    render(<App />); await ready();
    for (const n of ["Tomato", "Lettuce", "Wheat"]) {
      fireEvent.click(within(card(n)).getByText("Delete"));
      await waitFor(() => expect(screen.queryByTestId(`card-${n}`)).toBeNull());
    }
    expect(screen.getByTestId("empty-state")).toBeTruthy();
    expect(status()).toBe("No Crops");
  });

  it("crop-card request failure shows an error with Retry and no cards or forms", async () => {
    mode.crops = "fail";
    render(<App />);
    expect(await screen.findByText(/Could not load the crop cards/)).toBeTruthy();
    expect(screen.queryByText("Add Crop Card")).toBeNull();
    expect(screen.queryByTestId("card-Tomato")).toBeNull();
    mode.crops = "ok";
    fireEvent.click(screen.getByText("Retry"));
    await screen.findByTestId("card-Tomato");
  });
});
