// Run with: npm run check-data
// Prints the checks from Section 16 of the brief for backend/data/sensor-readings.json.
const fs = require("fs");
const { DEFAULT_FILE, findStructuralProblems, CROPS } = require("../sensor");

const file = process.env.SENSOR_FILE || DEFAULT_FILE;
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const problems = findStructuralProblems(data);

console.log(`File: ${file}`);
console.log(`Top-level array with ${data.length} objects`);
console.log(problems.length === 0 ? "Structural validation: PASS" : "Structural validation: FAIL\n  - " + problems.join("\n  - "));

console.log("\nPer crop (array position shows the file is NOT sorted):");
for (const crop of CROPS) {
  const rows = data.map((r, i) => ({ ...r, index: i })).filter((r) => r.crop_name === crop);
  const latest = [...rows].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
  console.log(
    `  ${crop.padEnd(8)} readings=${rows.length}  latest=${latest.timestamp}  (array index ${latest.index} of ${data.length - 1})` +
      `  status=${latest.sensor_status}  moisture=${latest.soil_moisture}  temp=${latest.temperature}  rain=${latest.rainfall}`
  );
}

const outOfRange = [];
data.forEach((r, i) => {
  [["soil_moisture", 0, 100], ["temperature", 0, 50], ["rainfall", 0, 50]].forEach(([f, lo, hi]) => {
    if (r[f] < lo || r[f] > hi) outOfRange.push(`index ${i}: ${r.crop_name} ${r.timestamp} ${f}=${r[f]}`);
  });
});
console.log(`\nOut-of-range numeric values (expected exactly 1): ${outOfRange.length}`);
outOfRange.forEach((l) => console.log("  " + l));
