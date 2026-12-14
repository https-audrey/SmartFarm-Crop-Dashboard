import { analyseCrop, formatWater, getReadingsNewestFirst } from "../utils/analysis";

const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-");

// Shows all read-only readings for one crop, newest first, each analysed with
// the SAME analyseCrop function used by the dashboard cards.
export default function SensorHistory({ crop, readings, onClose }) {
  const rows = readings ? getReadingsNewestFirst(crop.crop_name, readings) : [];

  return (
    <div className="modal-backdrop">
      <div className="modal wide" role="dialog" aria-modal="true" aria-label={`Sensor history for ${crop.crop_name}`}>
        <h2>Sensor History - {crop.crop_name}</h2>
        <p className="settings">
          Analysed with this card's target range {crop.target_min}-{crop.target_max}% and normal water {crop.normal_water} L. Readings are read-only.
        </p>

        {!readings ? (
          <p className="banner warning">Sensor data is unavailable, so there is no history to show.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Timestamp</th><th>Moisture</th><th>Temp (C)</th><th>Rain (mm)</th><th>Status</th>
                  <th>Condition</th><th>Recommended</th><th>Alerts</th><th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((reading, i) => {
                  const a = analyseCrop(crop, reading);
                  return (
                    <tr key={reading.timestamp}>
                      <td>{reading.timestamp}{i === 0 && <span className="tag">latest</span>}</td>
                      <td className={a.invalid_fields.includes("soil_moisture") ? "bad" : ""}>{reading.soil_moisture}</td>
                      <td className={a.invalid_fields.includes("temperature") ? "bad" : ""}>{reading.temperature}</td>
                      <td className={a.invalid_fields.includes("rainfall") ? "bad" : ""}>{reading.rainfall}</td>
                      <td>{reading.sensor_status}</td>
                      <td><span className={`badge cond-${slug(a.condition)}`}>{a.condition}</span></td>
                      <td>{formatWater(a.recommended_water)}</td>
                      <td>{a.alerts.length ? a.alerts.join(", ") : "None"}</td>
                      <td>{a.action}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="button-row">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
