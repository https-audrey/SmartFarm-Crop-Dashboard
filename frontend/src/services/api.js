// api.js - the only file that talks to the Express backend.
const API = import.meta.env?.VITE_API_URL ?? ""; // "" => same origin via the Vite proxy

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the backend running on http://localhost:3001?");
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) throw new Error(body?.error || `Request failed (HTTP ${res.status})`);
  return body;
}

export const getCrops = () => request("/api/crops");
export const createCrop = (crop) => request("/api/crops", { method: "POST", body: JSON.stringify(crop) });
export const updateCrop = (id, crop) => request(`/api/crops/${id}`, { method: "PUT", body: JSON.stringify(crop) });
export const deleteCrop = (id) => request(`/api/crops/${id}`, { method: "DELETE" });
export const getReadings = () => request("/api/readings"); // read-only: no write helpers exist
