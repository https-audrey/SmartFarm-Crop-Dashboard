import { formatWater } from "../utils/analysis";

const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-");

// Icons as inline SVG for zero-dependency visual flair
const icons = {
  moisture: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>
    </svg>
  ),
  temp: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>
    </svg>
  ),
  rain: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <path d="M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25"/>
      <line x1="8" y1="16" x2="8.01" y2="21"/><line x1="12" y1="18" x2="12.01" y2="23"/><line x1="16" y1="16" x2="16.01" y2="21"/>
    </svg>
  ),
  clock: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  ),
  alert: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
  ),
  signal: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px' }}>
      <path d="M2 20h.01"/><path d="M7 20v-4"/><path d="M12 20v-8"/><path d="M17 20V8"/><path d="M22 4v16"/>
    </svg>
  ),
};

export default function CropCard({ result, onEdit, onDelete, onHistory }) {
  const { crop, latest_reading: r, condition, recommended_water, alerts, action, invalid_fields } = result;

  return (
    <article className="card" data-testid={`card-${crop.crop_name}`}>
      <h3>
        {crop.crop_name} — {crop.location}
      </h3>

      <p className="settings">
        Target moisture: {crop.target_min}–{crop.target_max}% · Normal water: {crop.normal_water} L
      </p>
      {crop.notes && <p className="card-notes">Notes: {crop.notes}</p>}

      {r ? (
        <>
          <p className="latest">{icons.clock} Latest: {r.timestamp}</p>
          <p className="values">
            {icons.moisture} Moisture: {r.soil_moisture}% · {icons.temp} Temperature: {r.temperature} C · {icons.rain} Rainfall: {r.rainfall} mm
          </p>
          <p>{icons.signal} Sensor status: {r.sensor_status}</p>
        </>
      ) : (
        <p className="latest">Sensor data: N/A</p>
      )}

      <p>
        Condition: <span className={`badge cond-${slug(condition)}`}>{condition}</span>
      </p>
      <p>Recommended: {formatWater(recommended_water)}</p>
      <p>
        {icons.alert} Alert: {alerts.length ? alerts.join(", ") : "None"}
        {invalid_fields.length > 0 && <span className="invalid-field"> (invalid field: {invalid_fields.join(", ")})</span>}
      </p>
      <p>
        Action: <strong>{action}</strong>
      </p>

      <div className="button-row">
        <button onClick={() => onEdit(crop)}>Edit</button>
        <button className="danger" onClick={() => onDelete(crop)}>
          Delete
        </button>
        <button className="secondary" onClick={() => onHistory(crop)}>
          View Sensor History
        </button>
      </div>
    </article>
  );
}
