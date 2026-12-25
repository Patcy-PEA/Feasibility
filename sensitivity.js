/* Sensitivity analysis for any feasibility model. No page code, no project-specific code.
 *
 *   const s = Sensitivity.create({ factors, evaluate });
 *   evaluate(inputs) -> { npv, irr, payback, ... }   (irr and payback may be null), or null if it cannot be calculated
 *   factors: [{ key, name, unit, min, max, integer, modes }]
 *     key    names a number in inputs
 *     modes  any of 'pct' (percent change), 'add' (plus/minus an amount), 'set' (new value)
 *
 * A case is a list of changes, applied in order to a copy of the base inputs:
 *   { key: 'capex', mode: 'pct', value: 10 }
 *   { item: true, name, sign: 1 | -1, amount, from, to, growth }  extra yearly income or cost,
 *     handed to the engine in inputs.items
 */
(function (root) {
  const STEPS = [5, 10, 20]; // NESDC manual (July 2567), section 6.3, p. 3-12

  function create({ factors, evaluate, scan = 5 }) { // scan: first step, in percent, of the search for the switching value
    const byKey = Object.fromEntries(factors.map(f => [f.key, f]));

    function apply(base, changes) {
      const inputs = { ...base, items: [...(base.items || [])] };
      const errors = [];
      for (const c of changes) {
        if (c.item) {
          if (![c.amount, c.from, c.to, c.growth].every(Number.isFinite)) errors.push({ change: c, reason: 'number' });
          else if (c.from > c.to) errors.push({ change: c, reason: 'years' });
          else inputs.items.push(c);
          continue;
        }
        const f = byKey[c.key];
        if (!f) { errors.push({ change: c, reason: 'unknown' }); continue; }
        if (!Number.isFinite(c.value)) { errors.push({ change: c, reason: 'number' }); continue; }
        const now = inputs[c.key];
        let next = c.mode === 'pct' ? now * (1 + c.value / 100) : c.mode === 'add' ? now + c.value : c.value;
        if (f.integer) next = Math.round(next);
        if ((f.min != null && next < f.min - 1e-9) || (f.max != null && next > f.max + 1e-9)) {
          errors.push({ change: c, reason: 'range', value: next, min: f.min, max: f.max });
          continue;
        }
        inputs[c.key] = next;
      }
      return { inputs, errors };
    }

    /* A case with an invalid change returns errors and no result, never a half-applied number. */
    function run(base, changes = []) {
      const { inputs, errors } = apply(base, changes);
      return errors.length ? { inputs, errors, result: null } : { inputs, errors, result: evaluate(inputs) };
    }

    const pct = (key, value) => ({ key, mode: 'pct', value });
    const ladder = (steps = STEPS) => [...steps.map(s => -s).sort((a, b) => a - b), 0, ...[...steps].sort((a, b) => a - b)];

    /* One factor at a time. */
    const oneWay = (base, keys, steps) => keys.map(key => ({
      key, cells: ladder(steps).map(p => ({ pct: p, ...run(base, [pct(key, p)]) })),
    }));

    /* Two factors together: rows follow keyA, columns keyB. */
    const twoWay = (base, keyA, keyB, steps) => ladder(steps).map(a => ({
      pct: a, cells: ladder(steps).map(b => ({ pct: b, ...run(base, [pct(keyA, a), pct(keyB, b)]) })),
    }));

    /* Percent change in one factor that brings NPV to zero, nearest to today; null if none in range. */
    function switching(base, key, lo = -99, hi = 400) {
      const npv = p => { const r = run(base, [pct(key, p)]).result; return r ? r.npv : null; };
      const zero = npv(0), f = byKey[key], reach = v => (v / base[key] - 1) * 100;
      if (f && f.min != null && base[key] > 0) lo = Math.max(lo, reach(f.min)); // stay where the factor may go
      if (f && f.max != null && base[key] > 0) hi = Math.min(hi, reach(f.max));
      if (zero === null || !base[key]) return null;
      if (zero === 0) return 0;
      const search = sign => {
        let dir = sign * scan;
        let prev = 0;
        for (let p = dir; prev !== (sign < 0 ? lo : hi) && (sign < 0 ? lo < 0 : hi > 0); p += dir *= 1.5) { // wider steps further out
          p = Math.max(lo, Math.min(hi, p));
          const v = npv(p);
          if (v === null) return null;
          if ((v > 0) !== (zero > 0)) {
            let a = prev, b = p;
            for (let i = 0; i < 32; i++) { const m = (a + b) / 2; (npv(m) > 0) === (zero > 0) ? a = m : b = m; }
            return (a + b) / 2;
          }
          prev = p;
        }
        return null;
      };
      const found = [search(-1), search(1)].filter(x => x !== null);
      return found.length ? found.reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b)) : null;
    }

    /* Which factor moves NPV most, for the same percent change either way. */
    const rank = (base, keys, size, find = true) => keys // find: also look for the switching value, the slow part
      .map(key => ({ key, low: run(base, [pct(key, -size)]).result, high: run(base, [pct(key, size)]).result, switching: find ? switching(base, key) : undefined }))
      .filter(r => r.low && r.high)
      .sort((a, b) => Math.abs(b.high.npv - b.low.npv) - Math.abs(a.high.npv - a.low.npv));

    return { factors, byKey, apply, run, oneWay, twoWay, rank, switching, ladder };
  }

  const api = { create, STEPS };
  if (typeof module !== 'undefined') module.exports = api; else root.Sensitivity = api;
})(this);
