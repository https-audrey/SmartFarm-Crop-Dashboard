// server.js - Express app. Exported for tests; listens only when run directly.
const express = require("express");
const cors = require("cors");
require("./db"); // creates the table and seeds Tomato / Lettuce / Wheat if empty

const { router: cropsRouter, HttpError } = require("./routes/crops");
const { loadSensorReadings, SensorFileError } = require("./sensor");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors()); // frontend (5173) and backend (3001) are different origins
app.use(express.json());

app.use("/api/crops", cropsRouter);

// Read-only sensor feed: re-read and re-validated on every request.
// There are deliberately NO POST / PUT / DELETE routes for readings.
app.get("/api/readings", (req, res) => {
  res.json(loadSensorReadings());
});

app.use((req, res) => res.status(404).json({ error: "Route not found" }));

// Consistent JSON error contract: { "error": "message" }
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof SensorFileError) {
    console.error("Sensor file invalid:", err.message);
    return res.status(500).json({ error: "Sensor data file is invalid" });
  }
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Request body is not valid JSON" });
  console.error(err);
  return res.status(500).json({ error: "Internal server error" });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`SmartFarm backend running on http://localhost:${PORT}`));
}

module.exports = app;
