// validateCrop.js - front-end form validation (the backend re-validates everything).

// Returns { errors: {field: message}, values } where values holds JSON numbers.
export function validateCropForm(form, { isCreate }) {
  const errors = {};
  const values = {};

  if (isCreate && !form.crop_name) errors.crop_name = "Select a crop name.";

  const location = form.location.trim();
  if (!location) errors.location = "Location is required.";
  else if (location.length > 100) errors.location = "Location must be 100 characters or fewer.";
  values.location = location;

  for (const [field, label] of [["target_min", "Target min"], ["target_max", "Target max"], ["normal_water", "Normal water"]]) {
    const raw = String(form[field]).trim();
    const n = Number(raw);
    if (raw === "" || Number.isNaN(n)) errors[field] = `${label} is required and must be a number.`;
    values[field] = n; // a real number, never a numeric string
  }

  const { target_min: lo, target_max: hi, normal_water: water } = values;
  if (!errors.target_min && (lo < 0 || lo > 100)) errors.target_min = "Target min must be between 0 and 100.";
  if (!errors.target_max && (hi < 0 || hi > 100)) errors.target_max = "Target max must be between 0 and 100.";
  if (!errors.target_min && !errors.target_max && lo >= hi) errors.target_min = "Target min must be less than target max.";
  if (!errors.normal_water && (water <= 0 || water > 10000)) errors.normal_water = "Normal water must be greater than 0 and at most 10000 litres.";

  if (form.notes.length > 500) errors.notes = "Notes must be 500 characters or fewer.";
  values.notes = form.notes;

  return { errors, values };
}
