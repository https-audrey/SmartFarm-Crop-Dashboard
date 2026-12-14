import { useState } from "react";
import { validateCropForm } from "../utils/validateCrop";

// One form for Create and Edit. In Edit mode crop_name is shown read-only.
function Field({ label, error, children }) {
  return (
    <div className="field">
      <label>
        {label}
        {children}
      </label>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}

export default function CropForm({ mode, crop, availableNames, onSubmit, onCancel }) {
  const isCreate = mode === "create";
  const [form, setForm] = useState({
    crop_name: crop?.crop_name ?? "",
    location: crop?.location ?? "",
    target_min: crop?.target_min ?? "",
    target_max: crop?.target_max ?? "",
    normal_water: crop?.normal_water ?? "",
    notes: crop?.notes ?? "",
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const noneAvailable = isCreate && availableNames.length === 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setServerError(null);
    const { errors: found, values } = validateCropForm(form, { isCreate });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      // Edit never sends a different crop_name; Create sends the chosen one.
      await onSubmit(isCreate ? { crop_name: form.crop_name, ...values } : values);
    } catch (err) {
      setServerError(err.message); // e.g. 409 "crop_name already exists"
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal" role="dialog" aria-modal="true" aria-label={isCreate ? "Add Crop Card" : "Edit Crop Card"} onSubmit={handleSubmit} noValidate>
        <h2>{isCreate ? "Add Crop Card" : `Edit ${crop.crop_name} card`}</h2>

        {serverError && <div className="banner error" role="alert">{serverError}</div>}

        <Field label="Crop name" error={errors.crop_name}>
          {isCreate ? (
            <select value={form.crop_name} onChange={set("crop_name")} disabled={noneAvailable}>
              <option value="">{noneAvailable ? "All crops already have a card" : "Select a crop..."}</option>
              {availableNames.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          ) : (
            <input type="text" value={crop.crop_name} readOnly disabled aria-readonly="true" />
          )}
        </Field>

        <Field label="Location" error={errors.location}>
          <input type="text" value={form.location} onChange={set("location")} maxLength={100} />
        </Field>

        <div className="row">
          <Field label="Target min (%)" error={errors.target_min}>
            <input type="number" step="any" value={form.target_min} onChange={set("target_min")} />
          </Field>
          <Field label="Target max (%)" error={errors.target_max}>
            <input type="number" step="any" value={form.target_max} onChange={set("target_max")} />
          </Field>
        </div>

        <Field label="Normal water (litres)" error={errors.normal_water}>
          <input type="number" step="any" value={form.normal_water} onChange={set("normal_water")} />
        </Field>

        <Field label="Notes (optional)" error={errors.notes}>
          <textarea rows={3} value={form.notes} onChange={set("notes")} />
        </Field>

        <div className="button-row">
          <button type="submit" disabled={saving || noneAvailable}>{saving ? "Saving..." : isCreate ? "Create card" : "Save changes"}</button>
          <button type="button" className="secondary" onClick={onCancel} disabled={saving}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
