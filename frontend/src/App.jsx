import { useCallback, useEffect, useMemo, useState } from "react";
import * as api from "./services/api";
import { buildDashboard, calculateFarmStatus, getAvailableCropNames } from "./utils/analysis";
import CropCard from "./components/CropCard";
import CropForm from "./components/CropForm";
import SensorHistory from "./components/SensorHistory";

const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, "-");
const formatTime = (d) => (d ? d.toLocaleTimeString() : "Never");

// Header icons
const LeafIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-5px', marginRight: '8px', color: '#10b981' }}>
    <path d="M11 20A7 7 0 0 1 9.8 6.9C15.5 4.9 17 3.5 19 2c1 2 2 4.5 2 8 0 5.5-4.78 10-10 10Z"/>
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
  </svg>
);

const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-2px', marginRight: '4px' }}>
    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);

const RefreshIcon = ({ spinning }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-2px', marginRight: '4px', animation: spinning ? 'spin 0.8s linear infinite' : 'none' }}>
    <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
  </svg>
);

export default function App() {
  // ---- Crop Cards (SQLite, via GET /api/crops) ----
  const [crops, setCrops] = useState([]);
  const [cropsLoaded, setCropsLoaded] = useState(false);
  const [cropsLoading, setCropsLoading] = useState(true);
  const [cropsError, setCropsError] = useState(null);

  // ---- Sensor readings (read-only JSON, via GET /api/readings) ----
  const [readings, setReadings] = useState(null); //   null until the FIRST successful request
  const [sensorLoading, setSensorLoading] = useState(true);
  const [sensorError, setSensorError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null); // React state only, "Never" until success

  // ---- UI ----
  const [form, setForm] = useState(null); //            { mode: "create" } | { mode: "edit", crop }
  const [historyCrop, setHistoryCrop] = useState(null);
  const [notice, setNotice] = useState(null); //        { type: "success" | "error", text }

  const loadCrops = useCallback(async () => {
    setCropsLoading(true);
    try {
      setCrops(await api.getCrops());
      setCropsError(null);
      setCropsLoaded(true);
    } catch (err) {
      setCropsError(err.message);
    } finally {
      setCropsLoading(false);
    }
  }, []);

  const loadReadings = useCallback(async () => {
    setSensorLoading(true);
    try {
      setReadings(await api.getReadings()); // replace the raw readings
      setLastRefresh(new Date()); //            only a SUCCESS updates lastRefresh
      setSensorError(null);
    } catch (err) {
      setSensorError(err.message); //           a failure keeps the old readings & lastRefresh
    } finally {
      setSensorLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCrops();
    loadReadings();
  }, [loadCrops, loadReadings]);

  useEffect(() => {
    if (notice?.type !== "success") return undefined;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // Dashboard results are DERIVED state: they are never stored in SQLite.
  const sensorAvailable = readings !== null;
  const results = useMemo(() => buildDashboard(crops, readings), [crops, readings]);
  const farmStatus = calculateFarmStatus(results, sensorAvailable);
  const availableNames = useMemo(() => (readings ? getAvailableCropNames(readings, crops) : []), [readings, crops]);

  // ---- CRUD handlers: after success, re-fetch cards; the dashboard rebuilds
  //      from the current successful readings (no sensor re-request needed). ----
  async function handleCreate(values) {
    const created = await api.createCrop(values);
    await loadCrops();
    setForm(null);
    setNotice({ type: "success", text: `${created.crop_name} card created.` });
  }

  async function handleEdit(values) {
    const updated = await api.updateCrop(form.crop.id, values);
    await loadCrops();
    setForm(null);
    setNotice({ type: "success", text: `${updated.crop_name} card saved.` });
  }

  async function handleDelete(crop) {
    if (!window.confirm(`Delete the ${crop.crop_name} card? The sensor data is not affected.`)) return;
    try {
      await api.deleteCrop(crop.id);
      await loadCrops();
      if (historyCrop?.id === crop.id) setHistoryCrop(null);
      setNotice({ type: "success", text: `${crop.crop_name} card deleted. Its sensor readings are unchanged.` });
    } catch (err) {
      setNotice({ type: "error", text: `Could not delete: ${err.message}` });
    }
  }

  function retryLoad() {
    loadCrops();
    if (!sensorAvailable) loadReadings();
  }

  // ---- Render ----
  if (cropsLoading && !cropsLoaded) {
    return (
      <div className="app">
        <h1><LeafIcon />SmartFarm Crop Dashboard</h1>
        <p role="status" className="loading">Loading crop cards and sensor data...</p>
      </div>
    );
  }

  // Do not show editable cards or forms until GET /api/crops succeeds.
  if (cropsError) {
    return (
      <div className="app">
        <h1><LeafIcon />SmartFarm Crop Dashboard</h1>
        <div className="banner error" role="alert">
          <p>Could not load the crop cards: {cropsError}</p>
          <button onClick={retryLoad} disabled={cropsLoading}>{cropsLoading ? "Retrying..." : "Retry"}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="summary">
        <h1><LeafIcon />SmartFarm Crop Dashboard</h1>
        <div className="summary-stats">
          <span>
            Overall Status: <strong className={`badge status-${slug(farmStatus)}`} data-testid="farm-status">{farmStatus}</strong>
          </span>
          <span>Crop cards: <strong data-testid="card-count">{crops.length}</strong></span>
          <span>Last sensor refresh: <strong data-testid="last-refresh">{formatTime(lastRefresh)}</strong></span>
        </div>
        <div className="button-row">
          <button onClick={() => setForm({ mode: "create" })} disabled={!sensorAvailable} title={sensorAvailable ? "" : "Sensor data must load before a card can be added"}>
            <PlusIcon />Add Crop Card
          </button>
          <button className="secondary" onClick={loadReadings} disabled={sensorLoading}>
            <RefreshIcon spinning={sensorLoading} />{sensorLoading ? "Refreshing..." : "Refresh Sensor Data"}
          </button>
        </div>
      </header>

      {sensorLoading && !sensorAvailable && <p role="status" className="loading">Loading sensor data...</p>}

      {sensorError && (
        <div className="banner error" role="alert" data-testid="sensor-banner">
          {sensorAvailable
            ? `Sensor refresh failed: ${sensorError}. Showing the last successful data (refreshed ${formatTime(lastRefresh)}).`
            : `Sensor feed unavailable: ${sensorError}. Sensor results show N/A until a refresh succeeds.`}
        </div>
      )}

      {notice && (
        <div className={`banner ${notice.type === "success" ? "success" : "error"}`} role="status">
          {notice.text} <button className="link" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      {crops.length === 0 ? (
        <p className="empty" data-testid="empty-state">
          No crop cards yet. Click "Add Crop Card" to create one from the sensor feed.
        </p>
      ) : (
        <section className="grid">
          {results.map((result) => (
            <CropCard
              key={result.crop.id}
              result={result}
              onEdit={(crop) => setForm({ mode: "edit", crop })}
              onDelete={handleDelete}
              onHistory={setHistoryCrop}
            />
          ))}
        </section>
      )}

      {form && (
        <CropForm
          key={form.mode + (form.crop?.id ?? "")}
          mode={form.mode}
          crop={form.crop}
          availableNames={availableNames}
          onSubmit={form.mode === "create" ? handleCreate : handleEdit}
          onCancel={() => setForm(null)}
        />
      )}

      {historyCrop && (
        <SensorHistory
          crop={crops.find((c) => c.id === historyCrop.id) ?? historyCrop}
          readings={readings}
          onClose={() => setHistoryCrop(null)}
        />
      )}
    </div>
  );
}
