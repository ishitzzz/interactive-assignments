// A closed vocabulary of units, and the check that keeps a quantity from wearing a word that is not
// a unit. A live lesson shipped "Oxygen produced: 50.00 water", "Light intensity (water)" and
// "Water available (water)": three quantities sharing one nonsense unit. Nothing in the gates looked
// at units at all, so nothing caught it.
//
// The rule is mechanical on purpose: a unit is one of the strings below, or it is blank. Anything
// else is refused with the offending string in the message, because "water" is not a unit and no
// model needs to be asked to see that.

const SIMPLE = [
  // length and area
  'm', 'cm', 'mm', 'km', 'um', 'nm', 'ft', 'in', 'mi', 'yd',
  'm^2', 'cm^2', 'm2', 'cm2', 'm^3', 'cm^3', 'l', 'ml', 'litre', 'liter',
  // time
  's', 'ms', 'min', 'h', 'hr', 'hrs', 'day', 'days', 'week', 'weeks', 'year', 'years', 'yr',
  // mass, force, energy, power
  'kg', 'g', 'mg', 't', 'n', 'kn', 'j', 'kj', 'kwh', 'w', 'kw', 'pa', 'kpa', 'nm_force',
  // motion
  'm/s', 'km/h', 'm/s^2', 'm/s2', 'rad/s', 'rpm', 'hz', 'khz', 'mhz',
  // physical chemistry and biology
  'mol', 'mmol', 'm', 'molar', 'ph', 'c', 'k', 'degc', 'degf', '°c', '°f', 'kpa',
  // angles and ratios
  'deg', '°', 'rad', '%', 'per cent', 'percent', 'ratio', 'fraction',
  // money and counting
  'rupees', 'rs', 'inr', '$', 'usd', 'eur', 'paise', 'cents',
  'units', 'unit', 'items', 'people', 'students', 'steps', 'moves', 'cells', 'molecules',
  'bubbles', 'bubbles/min', 'counts', 'points', 'questions', 'calories', 'kcal', 'kj/mol',
  // per-quantity forms built by the pair rule below
];

const norm = (u) => String(u == null ? '' : u).trim().toLowerCase().replace(/\s+/g, ' ');

// A unit is allowed if it is blank, if it is in the list, or if it is one allowed unit divided by
// another (m/s, mol/l, rupees/kg) or a per-time rate written with a slash.
export function unitAllowed(u) {
  const s = norm(u);
  if (!s) return true;
  if (SIMPLE.includes(s)) return true;
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length !== 2) return false;
    return unitAllowed(parts[0]) && unitAllowed(parts[1]);
  }
  if (s.includes('*') || s.includes('·')) {
    const parts = s.split(/[*·]/);
    return parts.length === 2 && parts.every(unitAllowed);
  }
  return false;
}

// The quantities a spec declares, each with its unit and a name for the message.
function declared(spec) {
  const out = [];
  const add = (label, unit) => { if (unit !== undefined && unit !== null && String(unit).trim() !== '') out.push({ label, unit: String(unit) }); };
  const x = spec.x || {};
  add(x.label || 'the slider', x.unit);
  for (const p of spec.params || []) add((p && p.label) || (p && p.name) || 'a parameter', p && p.unit);
  for (const r of spec.readout || []) add((r && r.label) || 'a readout', r && r.unit);
  for (const b of spec.bars || []) add((b && b.label) || 'a bar', b && b.unit);
  return out;
}

// Every declared unit must be a real unit, and two quantities that are not the same thing must not
// share a unit unless that unit is blank or a counting word like "units".
const COUNTING = new Set(['units', 'unit', 'items', 'people', 'students', 'steps', 'moves', 'counts', 'points', 'questions', '']);

export function checkUnits(spec) {
  const problems = [];
  const list = declared(spec);
  for (const q of list) {
    if (!unitAllowed(q.unit)) problems.push('the unit "' + q.unit + '" on ' + q.label + ' is not a unit: use a real one (m, s, kg, %, rupees, units) or leave it blank');
  }
  const byUnit = new Map();
  for (const q of list) {
    const u = norm(q.unit);
    if (!u || COUNTING.has(u)) continue;
    if (!byUnit.has(u)) byUnit.set(u, []);
    byUnit.get(u).push(q.label);
  }
  // Two labels that name the SAME quantity may share its unit: "Demand price" and "Supply price" are
  // both a price, and refusing them made a valid market spec unbuildable. The rule is about different
  // quantities wearing one unit, so the labels are reduced to the noun they are about before the
  // comparison: role and stage words (demand, supply, initial, total, min...) are not the quantity.
  const noun = (label) => String(label || '').toLowerCase()
    .replace(/\b(demand|supply|initial|final|start|end|min|max|minimum|maximum|total|average|mean|current|new|old|of|the)\b/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [u, labels] of byUnit) {
    const distinct = new Set(labels.map(noun).filter(Boolean));
    if (distinct.size > 1) problems.push('"' + labels.join('" and "') + '" all use the unit "' + u + '": two different quantities cannot share one unit unless it is blank');
  }
  return problems;
}
