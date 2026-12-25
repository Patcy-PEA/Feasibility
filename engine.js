/*
 * Feasibility calculation engine. No page code: it takes a project (plain JSON)
 * and returns numbers. Use FeasEngine in a page, or require() it in Node.
 *
 * Project shape
 *   years         operating years N; the cash flow runs from year 0 to year N
 *   discountRate  a rate field (see below)
 *   vars[]        named assumptions { key, label, value, unit, pct }
 *   capex[]       { id, name, amount, year }              year 0 = before opening
 *   revenue[]     line                                    line = {
 *   opex[]        line                                      id, name, mode,
 *     mode 'unit'       qty x price                         qty, qtyGrowth,
 *     mode 'fixed'      price is the amount per year        price, priceGrowth,
 *     mode 'link'       (opex) qty follows a revenue line   linkId, qty = ratio,
 *     mode 'pctCapex'   (opex) price = share of all capex
 *     mode 'pctRevenue' (opex) price = share of that year's revenue
 *                                                           start, end }
 *
 * A 'unit' line may set qtyMax, a yearly ceiling its growing quantity cannot pass.
 * Numeric fields hold a number or a text formula ("hubs*4*UR"). A plain number
 * in a rate field is a percentage: "3" and "3%" are both 0.03.
 * A line's amount is that of its first year; growth applies from the next one.
 *
 * calculate(project, changes) returns results without altering the project.
 * changes, all optional: vars {KEY: value}, varScale {KEY: factor},
 *   scale {capex, revenue, opex}, lineScale {lineId: factor}, discountRate,
 *   delayYears (operation moves later, operating life kept), fixedEnd: true
 *   (with a delay, keep the original final year and lose operating years).
 *
 * NPV = sum of net(t) / (1+r)^t for t = 0..N. Year 0 is NOT discounted.
 * (Excel's NPV() discounts its first value by one year, so year 0 must stay
 * outside it: =D85+NPV(rate,E85:N85).)
 */
(function (root) {
  'use strict';

  const NAME = /[\p{L}_][\p{L}\p{M}\p{N}_]*/u;
  const TOKEN = /\s*(?:((?:\d[\d,]*\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([\p{L}_][\p{L}\p{M}\p{N}_]*)|(.))/uy;

  /*
   * Read a formula of + - * / ^ % ( ) numbers and names, and build a result with ops:
   * number(n), name(id), negate(a), percent(a), binary(op, a, b). Evaluation and the
   * Excel export share this reader, so both follow the same precedence.
   * Throws Error with a Thai message. literal is true when there is no name and no %.
   */
  function parse(source, ops) {
    const text = String(source == null ? '' : source).trim();
    if (!text) throw new Error('ยังไม่ได้กรอกค่า');
    const tokens = [];
    TOKEN.lastIndex = 0;
    let m;
    while (TOKEN.lastIndex < text.length && (m = TOKEN.exec(text))) {
      if (m[1]) tokens.push({ n: Number(m[1].replace(/,/g, '')) });
      else if (m[2]) tokens.push({ id: m[2] });
      else if (m[3]) tokens.push({ op: m[3].replace('×', '*').replace('÷', '/').replace('−', '-') });
    }
    let i = 0;
    let literal = true;
    const isOp = (o) => tokens[i] && tokens[i].op === o;

    function sum() {
      let v = product();
      while (isOp('+') || isOp('-')) v = ops.binary(tokens[i++].op, v, product());
      return v;
    }
    function product() {
      let v = unary();
      while (isOp('*') || isOp('/')) v = ops.binary(tokens[i++].op, v, unary());
      return v;
    }
    function unary() {
      if (isOp('-')) { i++; return ops.negate(unary()); }
      if (isOp('+')) { i++; return unary(); }
      const base = postfix();
      if (isOp('^')) { i++; return ops.binary('^', base, unary()); }
      return base;
    }
    function postfix() {
      let v = atom();
      while (isOp('%')) { i++; literal = false; v = ops.percent(v); }
      return v;
    }
    function atom() {
      const t = tokens[i++];
      if (!t) throw new Error('สูตรไม่ครบ');
      if (t.n !== undefined) return ops.number(t.n);
      if (t.id) { literal = false; return ops.name(t.id); }
      if (t.op === '(') {
        const v = sum();
        if (!isOp(')')) throw new Error('วงเล็บไม่ครบ');
        i++;
        return v;
      }
      throw new Error('ใช้เครื่องหมาย ' + t.op + ' ตรงนี้ไม่ได้');
    }

    const value = sum();
    if (i < tokens.length) throw new Error('อ่านสูตรไม่ได้ที่ ' + (tokens[i].op || tokens[i].id || tokens[i].n));
    return { value, literal };
  }

  const NOT_NUMBER = 'กรอกเป็นตัวเลข เช่น 1,000,000';
  function evaluate(source, scope) {
    if (typeof source === 'number') {
      if (!Number.isFinite(source)) throw new Error('ไม่ใช่ตัวเลข');
      return { value: source, literal: true };
    }
    const r = parse(source, {
      number: (n) => n,
      name: (id) => {
        if (!scope || !Object.prototype.hasOwnProperty.call(scope, id)) throw Object.assign(new Error('ไม่รู้จัก "' + id + '" กรอกเป็นตัวเลข หรือใช้ชื่อย่อจากหน้าค่าที่ใช้ในการคำนวณ'), { unknown: true });
        return scope[id];
      },
      negate: (a) => -a,
      percent: (a) => a / 100,
      binary: (op, a, b) => {
        if (op === '/' && b === 0) throw new Error('หารด้วยศูนย์');
        return op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : Math.pow(a, b);
      },
    });
    if (!Number.isFinite(r.value)) throw new Error('ผลลัพธ์ไม่ใช่ตัวเลข');
    return r;
  }

  function rate(source, scope) {
    const r = evaluate(source, scope);
    return r.literal ? r.value / 100 : r.value;
  }

  /** Replace a name in a formula, for when an assumption is renamed. */
  function renameIn(source, from, to) {
    if (typeof source !== 'string') return source;
    return source.replace(new RegExp(NAME.source, 'gu'), (w) => (w === from ? to : w));
  }

  function npv(r, flows) {
    return flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
  }

  function signChanges(flows) {
    const signs = flows.filter((f) => f !== 0).map(Math.sign);
    return signs.filter((s, i) => i && s !== signs[i - 1]).length;
  }

  /** All rates in (-99%, 1000%) where NPV crosses zero, lowest first. */
  function irrs(flows) {
    if (!signChanges(flows)) return [];
    const grid = [];
    for (let r = -0.99; r < 1; r += 0.01) grid.push(r);
    for (let r = 1; r <= 10; r += 0.1) grid.push(r);
    const found = [];
    for (let k = 1; k < grid.length; k++) {
      let lo = grid[k - 1], hi = grid[k];
      const a = npv(lo, flows), b = npv(hi, flows);
      if (a === 0) { found.push(lo); continue; }
      if (a * b >= 0) continue;
      for (let n = 0; n < 100; n++) {
        const mid = (lo + hi) / 2;
        if (npv(mid, flows) * a > 0) lo = mid; else hi = mid;
      }
      found.push((lo + hi) / 2);
    }
    return found;
  }

  /** Years from year 0 until the running total turns positive for good, interpolated. */
  function payback(flows) {
    let total = 0, at = null, negative = false;
    flows.forEach((f, t) => {
      const before = total;
      total += f;
      if (total < 0) { at = null; negative = true; }
      else if (before < 0) at = t - total / f;
    });
    return negative ? at : null;
  }

  // Assumptions of the station model that have a natural range, in the numbers people type (22.5 = 22.5%).
  const FROM_ZERO = ['hubs', 'chargers', 'hours', 'kWh', 'investment', 'peak_price', 'offpeak_price', 'power_base', 'om_rate', 'land_lease'];
  function limits(v) {
    if (v.pct && ['UR', 'UR_max', 'peak_share'].includes(v.key)) return { min: 0, max: 100 };
    if (['workdays', 'holidays'].includes(v.key)) return { min: 0, max: 366 };
    return FROM_ZERO.includes(v.key) ? { min: 0 } : {};
  }
  function outside(x, l) {
    if ((l.min == null || x >= l.min - 1e-9) && (l.max == null || x <= l.max + 1e-9)) return '';
    return l.max == null ? 'ต้องไม่ติดลบ' : 'ต้องอยู่ระหว่าง ' + l.min + ' ถึง ' + l.max;
  }

  function buildScope(project, changes, errors) {
    const scope = {};
    (project.vars || []).forEach((v) => {
      const path = 'vars.' + v.id + '.value';
      if (!v.key || !new RegExp('^' + NAME.source + '$', 'u').test(v.key)) {
        errors.push({ path: 'vars.' + v.id + '.key', message: 'ชื่อย่อต้องขึ้นต้นด้วยตัวอักษร และไม่มีเว้นวรรค' });
        return;
      }
      if (Object.prototype.hasOwnProperty.call(scope, v.key)) {
        errors.push({ path: 'vars.' + v.id + '.key', message: 'ชื่อย่อซ้ำกัน' });
        return;
      }
      try {
        let x = v.pct ? rate(v.value, {}) : evaluate(v.value, {}).value;
        if (changes.vars && v.key in changes.vars) x = changes.vars[v.key];
        if (changes.varScale && v.key in changes.varScale) x *= changes.varScale[v.key];
        scope[v.key] = x;
        const wrong = outside(v.pct ? x * 100 : x, limits(v));
        if (wrong) errors.push({ path, message: wrong });
      } catch (e) { // an assumption is a plain number, so any name in it is a slip
        errors.push({ path, message: e.unknown ? NOT_NUMBER : e.message });
        scope[v.key] = 0;
      }
    });
    return scope;
  }

  function calculate(project, changes) {
    changes = changes || {};
    const scale = Object.assign({ capex: 1, revenue: 1, opex: 1 }, changes.scale);
    const lineScale = changes.lineScale || {};
    const errors = [], warnings = [];
    const scope = buildScope(project, changes, errors), clear = !errors.length; // a bad assumption is named once, not again in every line it feeds
    const field = (fn, source, path) => {
      try { return fn(source, scope); } catch (e) { errors.push({ path, message: e.message }); return 0; }
    };
    const num = (s, p) => field((a, b) => evaluate(a, b).value, s, p);
    const pct = (s, p) => field(rate, s, p);
    const whole = (s, p, min, max, dflt) => {
      if (s === '' || s == null) return dflt;
      const v = num(s, p);
      if (!Number.isInteger(v) || v < min || v > max) {
        errors.push({ path: p, message: 'ต้องเป็นปีเต็มระหว่าง ' + min + ' ถึง ' + max });
        return dflt;
      }
      return v;
    };

    const life = whole(project.years, 'years', 1, 60, 1);
    const delay = changes.delayYears || 0;
    if (!Number.isInteger(delay) || delay < 0) errors.push({ path: 'delayYears', message: 'จำนวนปีที่เริ่มช้าต้องเป็นจำนวนเต็ม' });
    const N = changes.fixedEnd ? life : life + delay;
    const years = Array.from({ length: N + 1 }, (_, t) => t);
    const zeros = () => years.map(() => 0);
    let r = pct(project.discountRate, 'discountRate');
    if (changes.discountRate !== undefined) r = changes.discountRate;
    const badRate = outside(r * 100, { min: 0, max: 100 });
    if (badRate) errors.push({ path: 'discountRate', message: badRate });

    const sizeOf = (l) => (l.id in lineScale ? lineScale[l.id] : 1);
    const capexLines = (project.capex || []).map((l) => {
      const p = 'capex.' + l.id + '.';
      const year = whole(l.year, p + 'year', 0, life, 0);
      const values = zeros();
      values[year] = num(l.amount, p + 'amount') * scale.capex * sizeOf(l);
      return { id: l.id, name: l.name, kind: 'capex', values };
    });
    const addUp = (lines) => years.map((t) => lines.reduce((s, l) => s + l.values[t], 0));
    const capex = addUp(capexLines);
    const capexTotal = capex.reduce((a, b) => a + b, 0);

    const growth = (s, p) => (s === '' || s == null ? 0 : pct(s, p));
    // Fills a year-by-year list from the line's first to last active year.
    function series(l, p, at) {
      const start = whole(l.start, p + 'start', 1, life, 1);
      const end = whole(l.end, p + 'end', 1, life, life);
      if (end < start) errors.push({ path: p + 'end', message: 'ปีสิ้นสุดต้องไม่ก่อนปีเริ่ม' });
      const values = zeros();
      for (let t = start; t <= end && t + delay <= N; t++) values[t + delay] = at(t - start, t + delay);
      return values;
    }

    const capped = [];
    // Yearly quantity of a 'unit' line, held at its optional ceiling.
    function quantityOf(l, p) {
      const qty = num(l.qty, p + 'qty');
      const g = growth(l.qtyGrowth, p + 'qtyGrowth');
      const max = l.qtyMax === '' || l.qtyMax == null ? Infinity : num(l.qtyMax, p + 'qtyMax');
      if (qty < 0 && clear) errors.push({ path: p + 'qty', message: 'ปริมาณติดลบ ตรวจสัดส่วนที่ใช้ในสูตร' });
      if (max < 0 && clear) errors.push({ path: p + 'qtyMax', message: 'เพดานปริมาณติดลบ' });
      let from = null;
      const q = series(l, p, (n, t) => {
        const want = qty * Math.pow(1 + g, n);
        if (want > max * (1 + 1e-9) && from === null) from = t;
        return Math.min(want, max);
      });
      if (from !== null) capped.push({ name: l.name, year: from });
      return q;
    }

    const quantities = {};
    const revenueLines = (project.revenue || []).map((l) => {
      const p = 'revenue.' + l.id + '.';
      const price = num(l.price, p + 'price');
      const gp = growth(l.priceGrowth, p + 'priceGrowth');
      const unit = l.mode !== 'fixed';
      const q = unit ? quantityOf(l, p) : series(l, p, () => 1);
      quantities[l.id] = q;
      const values = series(l, p, (n, t) => q[t] * price * Math.pow(1 + gp, n) * scale.revenue * sizeOf(l));
      return { id: l.id, name: l.name, kind: 'revenue', values, quantity: unit ? q : null };
    });
    const revenue = addUp(revenueLines);

    const opexLines = (project.opex || []).map((l) => {
      const p = 'opex.' + l.id + '.';
      const share = l.mode === 'pctCapex' || l.mode === 'pctRevenue';
      const price = (share ? pct : num)(l.price, p + 'price');
      const gp = l.mode === 'pctRevenue' ? 0 : growth(l.priceGrowth, p + 'priceGrowth');
      let quantity = null, base;
      if (l.mode === 'link') {
        const linked = quantities[l.linkId];
        if (!linked) errors.push({ path: p + 'linkId', message: 'เลือกรายได้ที่ต้องการอ้างอิงปริมาณ' });
        const ratio = l.qty === '' || l.qty == null ? 1 : num(l.qty, p + 'qty');
        quantity = (linked || zeros()).map((q) => q * ratio);
        base = (n, t) => quantity[t];
      } else if (l.mode === 'unit') {
        quantity = quantityOf(l, p);
        base = (n, t) => quantity[t];
      } else if (l.mode === 'pctCapex') base = () => capexTotal;
      else if (l.mode === 'pctRevenue') base = (n, t) => revenue[t];
      else base = () => 1;
      const values = series(l, p, (n, t) => base(n, t) * price * Math.pow(1 + gp, n) * scale.opex * sizeOf(l));
      return { id: l.id, name: l.name, kind: 'opex', values, quantity };
    });
    const opex = addUp(opexLines);

    // One field can be read twice (a quantity and its value); report it once.
    const seen = new Set();
    const uniqueErrors = errors.filter((e) => !seen.has(e.path) && seen.add(e.path));
    const net = years.map((t) => revenue[t] - opex[t] - capex[t]);
    if (!uniqueErrors.length && net.some((x) => !Number.isFinite(x))) uniqueErrors.push({ path: '', message: 'ผลลัพธ์มีค่ามากเกินไป ตรวจอัตราเติบโต' });
    if (uniqueErrors.length) {
      return { ok: false, errors: uniqueErrors, warnings, scope, npv: null, irr: null, payback: null, discountedPayback: null, bcr: null };
    }

    const discountFactor = years.map((t) => 1 / Math.pow(1 + r, t));
    const pv = net.map((f, t) => f * discountFactor[t]);
    const running = (a) => { let s = 0; return a.map((x) => (s += x)); };
    const roots = irrs(net);
    const pvOf = (a) => a.reduce((s, x, t) => s + x * discountFactor[t], 0);
    const pvCosts = pvOf(capex) + pvOf(opex);
    if (capped.length) warnings.push('ปริมาณชนเพดาน จึงถูกจำกัดไว้: ' + capped.map((c) => c.name + ' (ตั้งแต่ปีที่ ' + c.year + ')').join(', '));
    if (roots.length > 1) warnings.push('กระแสเงินสดเปลี่ยนเครื่องหมายหลายครั้ง จึงมี IRR ได้หลายค่า ควรใช้ NPV ตัดสินใจ');
    if (!roots.length) warnings.push('คำนวณ IRR ไม่ได้ เพราะไม่มีอัตราใดที่ทำให้ NPV เป็นศูนย์');
    return {
      ok: true, errors: [], warnings, scope, discountRate: r,
      npv: npv(r, net), irr: roots.length === 1 ? roots[0] : null, irrs: roots,
      payback: payback(net), discountedPayback: payback(pv),
      bcr: pvCosts > 0 ? pvOf(revenue) / pvCosts : null,
      capexTotal, years, capex, revenue, opex, net, discountFactor, pv,
      cumulative: running(net), cumulativePv: running(pv),
      lines: [].concat(capexLines, revenueLines, opexLines),
    };
  }

  /** Everything a sensitivity run may change, for any project. */
  function inputs(project) {
    const scope = buildScope(project, {}, []);
    const list = (project.vars || []).filter((v) => v.key in scope).map((v) => ({
      id: 'vars:' + v.key, kind: 'vars', key: v.key, label: v.label || v.key, value: scope[v.key], unit: v.unit || '', pct: !!v.pct,
    }));
    const totals = { capex: 'เงินลงทุนรวม', revenue: 'รายได้รวม', opex: 'ค่าใช้จ่ายดำเนินงานรวม' };
    Object.keys(totals).forEach((k) => list.push({ id: 'scale:' + k, kind: 'scale', key: k, label: totals[k], value: 1, unit: 'เท่า', pct: false }));
    ['capex', 'revenue', 'opex'].forEach((g) => (project[g] || []).forEach((l) => list.push({
      id: 'lineScale:' + l.id, kind: 'lineScale', key: l.id, label: l.name, value: 1, unit: 'เท่า', pct: false,
    })));
    let r = null;
    try { r = rate(project.discountRate, scope); } catch (e) { /* reported by calculate() */ }
    list.push({ id: 'discountRate', kind: 'discountRate', key: null, label: 'อัตราคิดลด', value: r, unit: '', pct: true });
    list.push({ id: 'delayYears', kind: 'delayYears', key: null, label: 'เริ่มให้บริการช้า', value: 0, unit: 'ปี', pct: false });
    return list;
  }

  const api = { calculate, inputs, parse, evaluate, rate, limits, renameIn, npv, irrs, payback };
  root.FeasEngine = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
