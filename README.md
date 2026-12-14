# SmartFarm Crop IoT Dashboard

Assignment 2 (CSE3CWA / CSE5006, Semester 2 2026). Farm staff manage **Crop Cards** in SQLite; a
simulated sensor feed supplies **read-only JSON**; the React frontend joins the two by `crop_name`,
picks the latest reading and shows each crop's current condition.

Stack: React (Vite) · Node.js + Express · SQLite (`better-sqlite3`) · plain CSS.

## 1. Install and run

Requires Node.js 18+. Two applications run during development:

| App | URL | Start |
|---|---|---|
| Express backend | **http://localhost:3001** | `cd backend && npm install && npm start` |
| React frontend | **http://localhost:5173** | `cd frontend && npm install && npm run dev` |

Open **http://localhost:5173**. The Vite dev server proxies `/api/*` to the backend
(`frontend/vite.config.js`), and the backend also enables CORS, so no extra setup is needed.

Tests (optional): `cd backend && npm test` (9 API tests) and `cd frontend && npm test` (33 tests).
Sensor file check: `cd backend && npm run check-data`.

## 2. Database creation and seeding

- `backend/init.sql` holds the authoritative `crops` schema (`CREATE TABLE IF NOT EXISTS`).
- `backend/db.js` runs when the backend starts: it opens/creates `backend/smartfarm.db`, runs
  `init.sql`, counts the rows and **inserts Tomato, Lettuce and Wheat only when the table is empty**.
  Restarting never duplicates records. **Maize is deliberately not seeded** so it can be created in the UI.
- To reset during development: stop the backend, delete `backend/smartfarm.db`, start it again.
- SQLite stores Crop Cards only (never conditions, alerts, latest readings or farm status).

## 3. Project structure

```
backend/   server.js  db.js  init.sql  sensor.js  validation.js
           routes/crops.js  data/sensor-readings.json  scripts/  test/
frontend/  src/App.jsx  src/components/{CropCard,CropForm,SensorHistory}.jsx
           src/services/api.js  src/utils/{analysis,validateCrop}.js  src/test/
```

## 4. API routes and error format

| Method + route | Purpose | Success |
|---|---|---|
| `GET /api/crops` | all Crop Cards | 200 + array |
| `GET /api/crops/:id` | one card | 200 + object |
| `POST /api/crops` | create (crop_name must exist in the valid sensor file) | 201 + object |
| `PUT /api/crops/:id` | update allowed fields (crop_name immutable) | 200 + object |
| `DELETE /api/crops/:id` | delete the card only | 200 `{"deleted":true,"id":n}` |
| `GET /api/readings` | re-read + structurally validate the JSON, return raw readings | 200 + array |

There are **no POST/PUT/DELETE routes for readings**. Every failure is JSON `{ "error": "message" }`:
400 invalid/missing field, unknown `crop_name`, or attempt to change `crop_name` · 404 card not found ·
409 duplicate `crop_name` · 500 `Sensor data file is invalid` or `Internal server error`.
`target_min`, `target_max` and `normal_water` must be JSON numbers (numeric strings are rejected).
Backend validation is authoritative; the React form validates too for fast feedback.

## 5. Data ownership

| Data | Lives in | Changed by |
|---|---|---|
| Crop Cards | SQLite `crops` | the user (CRUD) |
| Sensor readings | `backend/data/sensor-readings.json` | nobody inside the app (read-only) |
| Conditions, water, alerts, action, Overall Farm Status, `lastRefresh` | React state only | calculated automatically |

The backend validates and returns raw readings; it never analyses them. All analysis is in
`frontend/src/utils/analysis.js`, and **both the cards and the Sensor History view call the same
`analyseCrop()`**. Deleting a card never touches the JSON file (checked by hashing the file in a test).

## 6. crop_name matching

`crop_name` is the only join key and matching is **exact and case-sensitive** (`filter(r => r.crop_name === cropName)`),
so `Tomato` matches `Tomato` but not `tomato`. The backend validates the same way on `POST`: the name must
exist in the valid sensor file, otherwise 400. The SQLite column is `UNIQUE` with a `CHECK` on the four names,
and the API returns 409 for duplicates before it ever hits that constraint.

## 7. Latest-timestamp selection

For each card, `getLatestReading()` filters the readings with the same `crop_name` and sorts them by
`timestamp` descending, taking the first. It never assumes the last array item is the latest. Because every
timestamp has the fixed format `YYYY-MM-DDTHH:mm:ss` (enforced by the backend), string comparison orders them
correctly. The JSON is deliberately in mixed order: none of the four latest readings is the last object.

## 8. Dashboard decision priority

Main conditions are checked top to bottom; the first match wins:

| # | Check | Condition | Water | Action |
|---|---|---|---|---|
| 1 | status is Offline or Faulty | Sensor Problem | N/A | Check sensor |
| 2 | Online but moisture outside 0-100, temperature outside 0-50 or rainfall outside 0-50 | Invalid Data (invalid field shown) | N/A | Check reading |
| 3 | moisture < target_min | Dry | normal_water | Water crop |
| 4 | target_min <= moisture <= target_max | Healthy | 0 L | Monitor |
| 5 | moisture > target_max | Too Wet | 0 L | Stop watering |

Extra alerts (valid Online readings only, never change the water): temperature **> 35** adds *High temperature*;
rainfall **>= 5** adds *Rain detected*. Sensor status is checked first, so Faulty with moisture 120 is Sensor Problem.

**Overall Farm Status:** No Crops (no cards) → Sensor Feed Unavailable (cards exist but no sensor request has
succeeded) → Critical (any Sensor Problem / Invalid Data) → Watch (any Dry, Too Wet or High temperature) → Normal.
Rain detected alone stays Normal.

**Loading / refresh behaviour:** both endpoints load on start. A failed card request shows an error with Retry and
no cards or forms. A failed *first* sensor request keeps the cards visible, shows Sensor Feed Unavailable, N/A
results, `Never`, and disables Add Crop Card. A failed *later* refresh keeps the last readings, results and refresh
time and shows an error banner. After create/edit/delete the cards are re-fetched and the dashboard is rebuilt from
the current readings without re-requesting them.

## 9. Sensor JSON: prompt, checks and corrections

### Final prompt used to create the first version

```
Generate a valid JSON array containing exactly 20 simulated SmartFarm sensor readings.
Use these crop_name values exactly and create exactly 5 readings for each:
Tomato, Lettuce, Wheat, Maize.
Every object must contain exactly these fields:
crop_name, timestamp, soil_moisture, temperature, rainfall, sensor_status, notes.
Use timestamps in YYYY-MM-DDTHH:mm:ss format. Timestamps must be distinct
within each crop. The same timestamp may be used by different crops. Mix the
array order so the latest reading is not always the last object.
Use sensor_status only as Online, Offline or Faulty. Most numeric values must
be realistic: soil_moisture 0-100, temperature 0-50, rainfall 0-50. Include
exactly one structurally valid older reading with one deliberately out-of-range
numeric value. That invalid reading must not be the latest reading for its crop.
Make the latest readings produce these cases with the default Crop Card settings:
- latest Tomato: Online, Dry, temperature above 35 C;
- latest Lettuce: Online and Healthy;
- latest Wheat: Online, Too Wet, rainfall at least 5 mm;
- latest Maize: sensor_status Faulty.
Return only the JSON array. Do not use Markdown or explanation.
```

### Checks performed on the final file

| Check | Result | How verified |
|---|---|---|
| Parses, top level is an array | pass | `npm run check-data`, backend tests |
| 20 objects, 5 per crop | pass | `npm run check-data` |
| Seven fields, correct types | pass | backend structural validator |
| Timestamps valid, distinct within a crop, array in mixed order | pass | validator + `check-data` shows each latest reading's array index |
| Latest cases (Tomato Dry+hot, Lettuce Healthy, Wheat Too Wet+rain, Maize Faulty) | pass | `frontend/src/test/analysis.test.js` against the real file |
| Exactly one out-of-range value, older, still structurally valid | pass | Wheat 2026-08-01 `soil_moisture` 120 (`check-data`; shown as Invalid Data in Sensor History) |

### Corrections made (AI-generated data and code)

- **Code defect found by testing:** in the first version of the form, validation error text was rendered *inside*
  the `<label>`, so a field's accessible name changed whenever an error appeared. The UI test caught it; errors now
  render outside the label (`Field` component in `CropForm.jsx`).
- **Data:** `[WRITE YOUR OWN: at least one weakness you found in the AI-generated JSON and how you corrected it,
  e.g. a duplicate timestamp, wrong crop count, or a latest reading that gave the wrong condition.]`

## 10. How the requirements were verified

- **crop_name uniqueness and exact matching:** API tests cover 409 on a duplicate, 400 for `tomato` / `Banana`, and
  400 when a PUT tries to change the name; UI tests cover the dropdown (only Maize offered, Maize returns after delete)
  and a unit test shows `getLatestReading("tomato", ...)` returns nothing.
- **Greatest timestamp and latest cases:** unit tests select the latest reading for all four crops from the
  mixed-order file and assert the four required conditions; `npm run check-data` prints each latest timestamp with its array index.
- **Boundaries:** tests for moisture = target_min/max (Healthy), 35 C (not high), 35.1 C (high), 5 mm (Rain detected), 4.9 mm (not).
- **Structural errors:** 16 mutated sensor files (bad JSON, wrong count, missing/extra field, string number, bad or impossible
  timestamp, hour 24, duplicate crop timestamp, bad status, unknown/lower-case crop) all return HTTP 500 `Sensor data file is invalid`.

## 11. AI use

- **Tool used:** Claude (Anthropic).
- **What it helped with:** project setup, Express routes, SQLite code, React components, the first version of the sensor JSON
  (using the prompt above), CSS, and the automated tests. After the initial version was working, Claude also helped me
  improve and polish the UI styling (colours, layout, animations) based on my design preferences.
- **What I checked myself:** `[WRITE YOUR OWN: what you personally ran/read/changed, e.g. the checks in section 9]`
- **One implementation decision I made and can explain:** `[WRITE YOUR OWN, e.g. why analysis lives only in the frontend,
  why PUT merges omitted fields with stored values, or why the dashboard is derived state rather than stored.]`

## 12. Limitation

All condition and status logic runs only in the browser (as the brief requires), so any other client, such as an SMS or
email alert service, would have to duplicate the decision rules instead of reusing them.
