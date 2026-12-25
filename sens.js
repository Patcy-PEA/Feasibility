/* Sensitivity section of the page, for any project. The sums come from engine.js and sensitivity.js.
 * Settings live in project.sens: { changes, cases, metric, steps, late, size, one, a, b, fixedEnd }. */
(function (root) {
  'use strict';
  const E = root.FeasEngine;
  const GROUPS = { scale: 'ยอดรวม', vars: 'ตัวแปร', lineScale: 'เงินแต่ละรายการ', field: 'อัตราเพิ่มต่อปี', other: 'อัตราคิดลดและเวลา', econ: 'เศรษฐศาสตร์ (EIRR)' };
  const SCALES = { capex: 'เงินลงทุน', opex: 'ค่าใช้จ่ายดำเนินงานทั้งหมด', revenue: 'รายได้' };
  const P = ['pct', 'add', 'set'], R = ['add', 'set', 'pct'];

  /* Economic case: benefits = revenue + project.benefits (lines like opex lines). Shown only when a project has
   * benefit lines, and always both ways: costs as entered, and costs x project.econ.scf as the NESDC manual asks. */
  function benefitLines(project) {
    const all = (project.revenue || []).filter((r) => r.mode !== 'fixed').map((r) => r.id);
    return (project.benefits || []).flatMap((b) => {
      const ids = b.mode !== 'link' ? null : b.linkId === 'all' ? all : !b.linkId && b.linkIds;
      return ids && ids.length ? ids.map((id, i) => Object.assign({}, b, { id: b.id + '~' + i, linkId: id })) : [b];
    });
  }
  const own = (id) => id.split('~')[0];
  // A harm to society sits among the benefits with side 'loss'. It is typed as a plain amount and taken off here, in the economic case only.
  const signs = (project) => Object.fromEntries((project.benefits || []).map((b) => [b.id, b.side === 'loss' ? -1 : 1]));
  const netBenefit = (project, r) => { const s = signs(project), sum = r.years.map(() => 0); r.lines.filter((l) => l.kind === 'opex').forEach((l) => l.values.forEach((v, t) => { sum[t] += v * s[own(l.id)]; })); return sum; };
  // Costs left out, benefits in the place of costs: volumes, delay and limits then carry over from the revenue lines.
  const runBenefits = (p, c) => E.calculate(Object.assign({}, p, { capex: [], opex: benefitLines(p) }), c);
  const number = (v) => (String(v == null ? '' : v).trim() === '' ? NaN : Number(String(v).replace(/[,\s%]/g, '')));
  const SET = { scf: 0.7, rate: 7 }; // NESDC manual p. 3-10 and 3-11
  const setting = (project, k) => { const v = (project.econ || {})[k], n = number(v); return v == null ? SET[k] : n >= 0 && n <= 100 ? n : null; };

  /* For the input section: yearly value of each benefit line, and errors under the paths of its fields. */
  function benefits(project) {
    const r = runBenefits(project, {}), lines = {}, errors = [], s = signs(project);
    if (r.ok) r.lines.filter((l) => l.kind === 'opex').forEach((l) => { const id = own(l.id); lines[id] = l.values.map((v, t) => (v ? v * s[id] : 0) + (lines[id] ? lines[id][t] : 0)); if (s[id] < 0 && l.values.some((v) => v < 0) && !errors.some((x) => x.path === 'benefits.' + id + '.price')) errors.push({ path: 'benefits.' + id + '.price', message: 'กรอกเป็นเลขบวก ระบบหักให้เอง' }); });
    else r.errors.forEach((e) => {
      const m = /^opex\.([^.]+)\.(.+)$/.exec(e.path), path = m && 'benefits.' + own(m[1]) + '.' + m[2];
      if (path && !errors.some((x) => x.path === path)) errors.push({ path, message: e.message });
    });
    Object.keys(SET).forEach((k) => { if (setting(project, k) === null) errors.push({ path: 'econ.' + k, message: 'ต้องเป็นตัวเลข 0 ถึง 100' }); });
    return { ok: r.ok && !errors.length, lines, errors };
  }

  /* What may change in a project, and how to work out a case. Values are as shown: 4.91 means 4.91%. */
  function adapt(project) {
    const list = E.inputs(project), factors = [], base = { items: [] }, apply = {};
    const put = (f, value, set) => { factors.push(f); base[f.key] = value; apply[f.key] = set; };
    list.filter((i) => i.kind === 'scale').sort((a, b) => Object.keys(SCALES).indexOf(a.key) - Object.keys(SCALES).indexOf(b.key)).forEach((i) =>
      put({ key: 'scale:' + i.key, name: SCALES[i.key], unit: '% ของแผน', min: 0, modes: ['pct'], group: 'scale' }, 100, (c, p, v) => { c.scale[i.key] = v / 100; }));
    (project.vars || []).forEach((v) => { // by id, so that renaming an assumption keeps its cases
      const i = list.find((x) => x.kind === 'vars' && x.key === v.key), by = i && i.pct ? 100 : 1;
      if (i) put({ key: 'vars:' + v.id, name: i.label, unit: i.pct ? '%' : i.unit, modes: i.pct || v.range ? R : P, range: v.range, group: 'vars', ...E.limits(v) }, +(i.value * by).toPrecision(12), (c, p, x) => { c.vars[v.key] = x / by; });
    });
    // Prices that a team moves together: every selling price, and the parts a unit cost is the sum of (base tariff + Ft).
    const used = (text) => (project.vars || []).filter((v) => base['vars:' + v.id] !== undefined && String(text == null ? '' : text).split(/[^\p{L}\p{M}\p{N}_]+/u).includes(v.key));
    const together = (key, name, list) => { if (list.length > 1) put({ key: 'group:' + key, name, unit: '% ของแผน', min: 0, modes: ['pct'], group: 'vars', parts: list.map((v) => 'vars:' + v.id) }, 100, (c, p, x) => { list.forEach((v) => { c.vars[v.key] = (v.key in c.vars ? c.vars[v.key] : list0[v.key]) * x / 100; }); }); };
    const list0 = {}; list.filter((i) => i.kind === 'vars').forEach((i) => { list0[i.key] = i.value; });
    const sums = (project.opex || []).filter((l) => /^[^-*/^%()]+\+[^-*/^%()]+$/.test(String(l.price)))[0];
    if (sums) together('cost', used(sums.price).map((v) => String(v.label || v.key).replace(/\s*\([^)]*\)/g, '')).join(' + '), used(sums.price));
    const prices = [...new Set((project.revenue || []).filter((l) => l.mode === 'unit').flatMap((l) => used(l.price)))], named = (k) => prices.some((v) => v.key === k);
    together('price', 'ราคาขายทุกช่วง' + (prices.length === 2 && named('peak_price') && named('offpeak_price') ? ' (Peak และ Off-Peak)' : ''), prices);
    ['capex', 'revenue', 'opex', 'benefits'].forEach((g) => (project[g] || []).forEach((l) => {
      put({ key: 'line:' + l.id, name: l.name, unit: '% ของแผน', min: 0, modes: ['pct'], group: g === 'benefits' ? 'econ' : 'lineScale' }, 100, (c, p, x) => { c.lineScale[l.id] = x / 100; });
      if (g === 'capex') return;
      [['qtyGrowth', 'ปริมาณเติบโต', l.mode === 'unit'], ['priceGrowth', l.mode === 'fixed' ? 'เพิ่มขึ้น' : 'ราคาเพิ่ม', l.mode !== 'pctRevenue']].forEach(([k, label, used]) => {
        // only typed numbers: a growth rate given as a formula is changed through its assumption
        if (!used || !/^[\s\d.,-]+$/.test(String(l[k] == null ? '' : l[k])) || !/\d/.test(l[k])) return;
        let x; try { x = E.rate(l[k], {}) * 100; } catch (e) { return; }
        put({ key: 'field:' + l.id + '.' + k, name: l.name + ': ' + label, unit: '% ต่อปี', min: -99, modes: R, group: g === 'benefits' ? 'econ' : 'field' }, +x.toPrecision(12), (c, p, v) => {
          p[g] = p[g].map((q) => (q.id === l.id ? Object.assign({}, q, { [k]: v }) : q));
        });
      });
    }));
    const r = list.find((i) => i.kind === 'discountRate');
    if (r && r.value != null) put({ key: 'discountRate', name: 'อัตราคิดลด', unit: '%', min: 0, max: 100, modes: R, group: 'other' }, +(r.value * 100).toPrecision(12), (c, p, x) => { c.discountRate = x / 100; });
    put({ key: 'delayYears', name: 'เริ่มให้บริการช้า', unit: 'ปี', min: 0, max: 10, integer: true, modes: ['set'], group: 'other' }, 0, (c, p, x) => { c.delayYears = x; });
    let life = null; try { life = E.evaluate(project.years, {}).value; } catch (e) { /* a formula: change its assumption */ }
    if (life) put({ key: 'years', name: 'อายุโครงการ', unit: 'ปี', min: 1, max: 60, integer: true, modes: ['set', 'add'], group: 'other' }, life, (c, p, x) => { p.years = String(x); });

    const econ = (project.benefits || []).length ? Object.assign({}, project.econ, { scf: setting(project, 'scf'), rate: setting(project, 'rate') }) : null;
    if (econ && econ.scf === null) econ.scf = SET.scf;
    if (econ && econ.rate === null) econ.rate = SET.rate;
    const badSetting = econ && Object.keys(SET).some((k) => setting(project, k) === null);
    if (econ) put({ key: 'econ:scf', name: 'ตัวปรับค่าต้นทุน (SCF)', unit: 'เท่า', min: 0, modes: ['set', 'pct'], group: 'econ' }, econ.scf, () => {});
    if (econ) put({ key: 'econ:sdr', name: 'อัตราคิดลดทางสังคม', unit: '%', min: 0, max: 100, modes: R, group: 'econ' }, econ.rate, () => {});

    const settings = { fixedEnd: false, message: '' };
    function evaluate(x) {
      const c = { scale: {}, vars: {}, lineScale: {}, fixedEnd: settings.fixedEnd }, p = Object.assign({}, project);
      factors.forEach((f) => { if (x[f.key] !== base[f.key]) apply[f.key](c, p, x[f.key]); });
      const q = E.calculate(p, c);
      settings.message = q.ok ? '' : q.errors[0].message;
      if (!q.ok) return null;
      // Extra items join after everything else, so no percentage change scales them.
      const income = q.years.map(() => 0), cost = income.slice(), delay = c.delayYears || 0, extra = [];
      x.items.forEach((i, n) => {
        const line = { id: 'item' + n, name: i.name || 'รายการพิเศษ', kind: i.sign > 0 ? 'revenue' : 'opex', values: income.map(() => 0) }; extra.push(line);
        for (let y = i.from; y <= i.to; y++) {
          const t = y === 0 ? 0 : y + delay;
          if (t < income.length) { const v = i.amount * Math.pow(1 + i.growth / 100, y - i.from); (i.sign > 0 ? income : cost)[t] += v; line.values[t] += v; }
        }
      });
      const net = q.net.map((v, t) => v + income[t] - cost[t]), roots = x.items.length ? E.irrs(net) : q.irrs;
      let sum = 0, eco = null;
      return {
        npv: E.npv(q.discountRate, net), irr: roots.length === 1 ? roots[0] : null, payback: E.payback(net), cumulative: net.map((v) => (sum += v)), rate: q.discountRate, many: roots.length > 1, econRate: x['econ:sdr'],
        // the yearly amounts behind the figures, for showing what a change does to each of them
        amounts: { net, capex: q.capex, revenue: q.revenue.map((v, t) => v + income[t]), opex: q.opex.map((v, t) => v + cost[t]), lines: q.lines.concat(extra) },
        get econ() {
          if (eco || !econ) return eco;
          const scale = {};
          benefitLines(p).forEach((l) => { if (own(l.id) in c.lineScale) scale[l.id] = c.lineScale[own(l.id)]; });
          const e = badSetting ? { ok: false } : runBenefits(p, Object.assign({}, c, { scale: {}, lineScale: scale }));
          if (!e.ok) return null;
          const social = netBenefit(p, e);
          const value = (factor) => {
            const flows = q.revenue.map((v, t) => v + income[t] + social[t] - factor * (q.capex[t] + q.opex[t] + cost[t])), all = E.irrs(flows);
            return { flows, npv: E.npv(x['econ:sdr'] / 100, flows), irr: all.length === 1 ? all[0] : null, many: all.length > 1 };
          };
          return (eco = Object.assign(value(1), { benefits: social, adjusted: value(x['econ:scf']) }));
        },
      };
    }
    const ask = (project.vars || []).filter((v) => v.ask && base['vars:' + v.id] !== undefined).sort((a, b) => a.ask - b.ask).map((v) => 'vars:' + v.id);
    // The same engine judged by the economic case, for switching values and ranking.
    const social = (x) => { const r = evaluate(x); return r && r.econ ? Object.assign({}, r.econ, { rate: r.econRate / 100 }) : null; };
    return { factors, base, settings, ask, econ, engine: root.Sensitivity.create({ factors, evaluate }), social: econ && root.Sensitivity.create({ factors, evaluate: social }) };
  }

  function defaults(m) {
    // Assumptions marked "ask" (1, 2, 3...) are the ones people most often want changed; they come first, in that order.
    const ask = m.ask.map((k) => m.factors.find((f) => f.key === k)), main = ['scale:capex', 'scale:opex', 'scale:revenue'];
    return {
      changes: ask.map((f) => ({ key: f.key, mode: 'set', value: m.base[f.key] })).concat(main.map((key) => ({ key, mode: 'pct', value: 0 })), { key: 'delayYears', mode: 'set', value: 0 }),
      cases: [], metric: 'npv', steps: '5, 10, 20', late: 1, size: 10, one: main.concat(ask.filter((f) => !f.range).map((f) => f.key)), a: 'scale:capex', b: 'scale:revenue', fixedEnd: false,
    };
  }

  function mount(host) {
    const $ = (id) => document.getElementById('s-' + id);
    const el = (tag, props, ...kids) => {
      const n = document.createElement(tag);
      Object.entries(props || {}).forEach(([k, v]) => (k in n && k !== 'list' ? (n[k] = v) : n.setAttribute(k, v)));
      n.append(...kids.filter((k) => k != null));
      return n;
    };
    const fmt = (x, d) => (Math.abs(x) < 0.5 / 10 ** d ? 0 : x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const plain = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 4 });
    const sign = (x, s) => (x > 0 ? '+' : '') + s;
    const pc = (x) => sign(x, plain(x)) + '%';
    const money = (x) => fmt(x / host.unit().div, host.unit().d);
    const eco = () => !!(m.econ && host.eco && host.eco()), judge = () => (eco() ? m.social : m.engine);
    const metricOf = (k) => (eco() ? { npv: 'enpv', irr: 'eirr', payback: 'enpv' }[k] || k : { enpv: 'npv', eirr: 'irr', enpvA: 'npv', eirrA: 'irr' }[k] || k);
    const METRIC = {
      npv: { name: () => 'NPV (' + host.unit().name + ')', show: (r) => money(r.npv), raw: (r) => r.npv },
      irr: { name: () => 'FIRR (%)', show: (r) => (r.irr != null ? fmt(r.irr * 100, 2) : r.many ? 'หลายค่า' : 'ไม่มี'), raw: (r) => (r.irr == null ? '' : r.irr * 100) },
      eirr: { name: () => 'EIRR (%)', show: (r) => (r.econ ? METRIC.irr.show(r.econ) : '–'), raw: (r) => (r.econ ? METRIC.irr.raw(r.econ) : '') },
      eirrA: { name: () => 'EIRR ต้นทุน × ' + m.econ.scf + ' (%)', show: (r) => (r.econ ? METRIC.irr.show(r.econ.adjusted) : '–'), raw: (r) => (r.econ ? METRIC.irr.raw(r.econ.adjusted) : '') },
      enpv: { name: () => 'ENPV (' + host.unit().name + ')', show: (r) => (r.econ ? money(r.econ.npv) : '–'), raw: (r) => (r.econ ? r.econ.npv : '') },
      enpvA: { name: () => 'ENPV ต้นทุน × ' + m.econ.scf + ' (' + host.unit().name + ')', show: (r) => (r.econ ? money(r.econ.adjusted.npv) : '–'), raw: (r) => (r.econ ? r.econ.adjusted.npv : '') },
      payback: { name: () => 'ระยะเวลาคืนทุน (ปี)', show: (r) => (r.payback == null ? 'ไม่คืนทุน' : fmt(r.payback, 2)), raw: (r) => (r.payback == null ? '' : r.payback) },
    };
    const MODE = { pct: 'เปลี่ยน %', add: 'บวก/ลบ', set: 'กำหนดเป็น' };

    const note = $('verdict').nextElementSibling; // the line under the verdict says what the economic figures rest on
    let m = null, rowsKey = '', heavyKey = '', timer = 0, drawn = null;
    const st = () => host.project().sens || defaults(m);
    const edit = () => { const p = host.project(); if (!p.sens) p.sens = defaults(m); return p.sens; };
    const known = (k) => m.engine.byKey[k];
    const run = (changes) => { m.settings.message = ''; const r = m.engine.run(m.base, changes); return Object.assign(r, { message: m.settings.message }); };
    const active = (list) => list.filter((c) => c.item || (c.mode === 'set' ? c.value !== m.base[c.key] : c.value !== 0));
    const pctFactors = () => m.factors.filter((f) => f.modes.includes('pct') && m.base[f.key]);

    function describe(c) {
      if (c.item) return (c.sign > 0 ? 'รายได้: ' : 'ค่าใช้จ่าย: ') + (c.name || 'ไม่มีชื่อ') + ' ' + plain(c.amount || 0) + ' บาทต่อปี (ปีที่ ' + c.from + ' ถึง ' + c.to + ')';
      const f = known(c.key);
      if (!f) return 'ตัวแปรที่ถูกลบไปแล้ว';
      if (c.value == null) return f.name;
      return c.mode === 'pct' ? f.name + ' ' + pc(c.value) : f.name + ' ' + (c.mode === 'add' ? sign(c.value, plain(c.value)) : '= ' + plain(c.value)) + ' ' + f.unit;
    }
    function explain(e) {
      if (e.reason === 'unknown') return 'ไม่มีตัวแปรนี้ในโครงการแล้ว ลบออกได้';
      if (e.reason === 'range') return 'ค่าที่ได้คือ ' + plain(e.value) + (e.min != null && e.value < e.min ? ' ต้องไม่น้อยกว่า ' + e.min : ' ต้องไม่เกิน ' + e.max);
      if (e.reason === 'years') return 'ปีเริ่มต้องไม่เกินปีสิ้นสุด';
      return 'กรอกตัวเลขให้ครบ';
    }
    function fill(select, first, keep, value) {
      const groups = Object.entries(GROUPS).map(([g, label]) => [label, m.factors.filter((f) => f.group === g && keep(f))]).filter(([, l]) => l.length);
      select.replaceChildren(...(first ? [el('option', { value: '', textContent: first, hidden: true })] : []),
        ...groups.map(([label, l]) => el('optgroup', { label }, ...l.map((f) => { return el('option', { value: f.key }, first ? el('span', {}, f.name + ' ', host.about(f)) : f.name); }))));
      select.value = value || '';
    }

    // ---------- conditions ----------
    function range(c) {
      const f = known(c.key), b = m.base[c.key];
      if (c.mode === 'pct') return [-50, 50, 1];
      if (f.key === 'delayYears') return [0, 5, 1];
      if (f.range && c.mode === 'set') return [...f.range, 0.001];
      if (f.integer) return c.mode === 'add' ? [-10, 10, 1] : [1, 40, 1];
      if (c.mode === 'add') return f.unit.startsWith('%') ? [-10, 10, 0.1] : [-Math.abs(b) || -10, Math.abs(b) || 10, 'any'];
      return [Math.min(0, b * 2), Math.max(0, b * 2) || 10, 'any'];
    }
    function drawRows() {
      const s = st();
      $('rows').replaceChildren(...s.changes.map((c, i) => {
        const f = c.item ? null : known(c.key), name = c.item ? 'รายการพิเศษ' : f ? f.name : 'ตัวแปรที่ถูกลบไปแล้ว';
        const remove = el('button', { className: 'quiet', textContent: 'ลบ', 'aria-label': 'ลบเงื่อนไข ' + name });
        remove.onclick = () => { edit().changes.splice(i, 1); host.commit(); };
        const box = el('div', { className: 's-line' }, el('header', {}, el('span', { textContent: name }), remove));
        const field = (k, props) => { const n = el('input', Object.assign({ id: 's-' + i + '-' + k, value: c[k] == null ? '' : c[k] }, props)); n.dataset.i = i; n.dataset.k = k; return n; };
        if (c.item) {
          const kind = el('select', { id: 's-' + i + '-sign' }, el('option', { value: '1', textContent: 'รายได้' }), el('option', { value: '-1', textContent: 'ค่าใช้จ่าย' }));
          kind.value = String(c.sign); kind.dataset.i = i; kind.dataset.k = 'sign';
          box.append(el('div', { className: 'grid', style: 'grid-template-columns:repeat(auto-fit,minmax(150px,1fr))' }, el('label', {}, 'ชื่อรายการ', field('name', { maxLength: 60 })), el('label', {}, 'ประเภท', kind),
            el('label', {}, 'บาทต่อปี', field('amount', { type: 'number', step: 'any' })), el('label', {}, 'เพิ่มขึ้น (%/ปี)', field('growth', { type: 'number', step: 'any' })),
            el('label', {}, 'เริ่มปีที่ (0 = ก่อนเปิด)', field('from', { type: 'number', min: 0, step: 1 })), el('label', {}, 'ถึงปีที่', field('to', { type: 'number', min: 0, step: 1 }))));
        } else if (f) {
          const [min, max, step] = range(c), set = el('div', { className: 'set' });
          if (f.modes.length > 1) {
            const mode = el('select', { id: 's-' + i + '-mode', 'aria-label': 'วิธีปรับ ' + name }, ...f.modes.map((k) => el('option', { value: k, textContent: MODE[k] })));
            mode.value = c.mode; mode.dataset.i = i; mode.dataset.k = 'mode'; set.append(mode);
          }
          const slide = el('input', { id: 's-' + i + '-range', type: 'range', min, max, step, 'aria-label': name }); // limits first: a range clamps its value to them
          slide.value = c.value == null ? 0 : c.value; slide.dataset.i = i; slide.dataset.k = 'value';
          set.append(slide, field('value', { type: 'number', step: 'any', 'aria-label': name + ' ตัวเลข' }), el('span', { textContent: c.mode === 'pct' ? '%' : f.unit }));
          box.append(set);
        }
        box.append(el('span', { className: 'hint' }));
        return box;
      }));
      const used = s.changes.map((c) => c.key);
      fill($('add'), '+ เพิ่มเงื่อนไข', (f) => !used.includes(f.key));
    }
    $('rows').addEventListener('input', (e) => {
      const { i, k } = e.target.dataset; if (!k) return;
      const c = edit().changes[+i];
      if (k === 'mode') { c.mode = e.target.value; c.value = c.mode === 'set' ? m.base[c.key] : 0; host.typed(); drawRows(); rowsKey = keyOfRows(); $(i + '-mode').focus(); drawCase(); return; }
      c[k] = k === 'name' ? e.target.value : e.target.value === '' ? null : Number(e.target.value);
      if (k === 'value' ) { const other = e.target.type === 'range' ? $(i + '-value') : $(i + '-range'); other.value = c.value == null ? 0 : c.value; }
      rowsKey = keyOfRows();
      host.typed(); drawCase();
    });
    $('add').onchange = (e) => {
      const f = known(e.target.value); if (!f) return;
      const s = edit(); s.changes.push({ key: f.key, mode: f.modes[0], value: f.modes[0] === 'set' ? m.base[f.key] : 0 });
      host.commit(); $((s.changes.length - 1) + '-value').focus();
    };
    $('addItem').onclick = () => {
      const s = edit(), r = host.result();
      s.changes.push({ item: true, name: 'รายการใหม่', sign: 1, amount: 0, from: 1, to: r.ok ? r.years.length - 1 : 10, growth: 0 });
      host.commit(); $((s.changes.length - 1) + '-name').select();
    };
    $('reset').onclick = () => { edit().changes = defaults(m).changes; host.commit(); host.say('กลับเป็นค่าตามแผนแล้ว ถ้าอยากได้ค่าที่ลองไว้ กด "เลิกทำ"'); };
    $('keep').onchange = (e) => { edit().fixedEnd = !e.target.checked; }; // the page's own change listener commits and redraws

    function drawCase() {
      const s = st(), r = run(s.changes), b = run([]).result, x = r.result;
      m.settings.fixedEnd = !!s.fixedEnd;
      document.querySelectorAll('#s-rows .s-line').forEach((box, i) => {
        const c = s.changes[i], bad = r.errors.find((e) => e.change === c), hint = box.querySelector('.hint'), f = !c.item && known(c.key);
        hint.className = bad ? 'hint err' : 'hint';
        if (bad) hint.textContent = explain(bad);
        else if (c.item) hint.textContent = '= ' + money(c.amount) + ' ' + host.unit().name + 'ต่อปี';
        else if (f && f.group !== 'scale' && f.group !== 'lineScale') {
          const now = m.engine.apply(m.base, [c]).inputs[c.key];
          hint.textContent = 'ฐาน ' + plain(m.base[c.key]) + (now === m.base[c.key] ? '' : ' เป็น ' + plain(now)) + ' ' + f.unit;
        } else hint.textContent = '';
      });
      const same = !active(s.changes).length;
      const diff = (a, z, show) => (same ? 'เท่าแผน' : !b || a == null || z == null ? '' : sign(a - z, show(a - z)) + ' จากแผน');
      const cellOf = (name, value, note, cls) => el('div', { className: cls || '' }, el('span', { textContent: name }), el('b', { textContent: value }), el('small', { textContent: note }));
      $('keys').replaceChildren(
        cellOf('NPV (' + host.unit().name + ')', x ? money(x.npv) : '–', x && b ? diff(x.npv, b.npv, money) : '', 'npv'),
        cellOf('IRR', x ? METRIC.irr.show(x) + (x.irr != null ? '%' : '') : '–', x && b ? diff(x.irr, b.irr, (v) => fmt(v * 100, 2)) : ''),
        cellOf('ระยะเวลาคืนทุน', x ? METRIC.payback.show(x) + (x.payback != null ? ' ปี' : '') : '–', x && b ? diff(x.payback, b.payback, (v) => fmt(v, 2)) : ''),
        ...(m.econ ? ['eirr', 'enpv'].map((k) => {
          const e = x && x.econ, z = b && b.econ, irr = k === 'eirr', u = irr ? '%' : '', get = (o) => (irr ? o.irr : o.npv);
          const tile = cellOf(METRIC[k].name().replace(' (%)', ''), e ? METRIC[k].show(x) + (get(e) != null ? u : '') : '–', e && z ? diff(get(e), get(z), irr ? (v) => fmt(v * 100, 2) : money) : '');
          tile.children[1].after(el('span', { textContent: 'ต้นทุน × ' + (r.inputs['econ:scf'] || m.econ.scf) + ': ' + (e ? METRIC[k + 'A'].show(x) + (get(e.adjusted) != null ? u : '') : '–') }));
          return tile;
        }) : []));
      note.textContent = m.econ && x && !x.econ ? 'ยังคำนวณ EIRR และ ENPV ไม่ได้ แก้ช่องที่มีข้อความแจ้งในหัวข้อผลประโยชน์ทางเศรษฐกิจ' : m.econ
        ? 'EIRR และ ENPV คิดลดที่ ' + plain(r.inputs['econ:sdr']) + '% ค่าหลักใช้ต้นทุนตามที่กรอก บรรทัดล่างแสดงไว้เปรียบเทียบ โดยแปลงต้นทุนตามคู่มือ สศช.' + (m.econ.note ? ' ' + m.econ.note : '')
        : 'โครงการนี้ยังไม่มีผลประโยชน์ทางเศรษฐกิจ จึงยังไม่แสดง EIRR และ ENPV เพิ่มได้ที่หัวข้อผลประโยชน์ทางเศรษฐกิจ';
      
      $('verdict').textContent = x ? (x.npv >= 0 ? 'ยังคุ้มค่าทางการเงิน' : 'ไม่คุ้มค่าทางการเงิน เพราะ NPV ติดลบ') + ' ที่อัตราคิดลด ' + fmt(x.rate * 100, 2) + '%' + (x.many ? ' มี IRR ได้หลายค่า ควรใช้ NPV ตัดสินใจ' : '') : 'ยังคำนวณไม่ได้' + (r.message ? ': ' + r.message : r.errors.length ? ' แก้เงื่อนไขที่มีข้อความแจ้ง' : '');
      drawn = x && b ? { now: x.cumulative, base: b.cumulative } : null;
      drawChart();
    }

    // ---------- chart ----------
    let geo = null;
    function drawChart(at) {
      const svg = $('svg'), W = svg.clientWidth, H = svg.clientHeight;
      svg.replaceChildren(); geo = null; $('tip').textContent = '';
      if (!drawn || !W) return;
      const make = (tag, a, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.entries(a).forEach(([k, v]) => n.setAttribute(k, v)); if (text != null) n.textContent = text; svg.append(n); };
      const all = drawn.now.concat(drawn.base, 0).map((v) => v / host.unit().div), lo = Math.min(...all), hi = Math.max(...all);
      const raw = (hi - lo || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw);
      const a = Math.floor(lo / step), z = Math.ceil(hi / step), n = Math.max(drawn.now.length, drawn.base.length) - 1;
      const L = Math.max(plain(a * step).length, plain(z * step).length) * 7.6 + 12, X = (t) => L + (W - L - 12) * t / n, Y = (v) => 10 + (H - 38) * (z * step - v) / ((z - a) * step || 1);
      const text = { 'font-size': 16, fill: 'var(--mute)' };
      for (let k = a; k <= z; k++) { make('line', { x1: L, x2: W - 12, y1: Y(k * step), y2: Y(k * step), stroke: k ? 'var(--line)' : 'var(--ink)' }); make('text', { ...text, x: L - 8, y: Y(k * step) + 4, 'text-anchor': 'end' }, plain(k * step)); }
      const every = Math.ceil(n / Math.max(2, (W - L) / 44));
      for (let t = 0; t <= n; t += every) make('text', { ...text, x: X(t), y: H - 6, 'text-anchor': 'middle' }, t || 'ปี 0');
      [[drawn.base, 'var(--mute)'], [drawn.now, 'var(--s1)']].forEach(([v, c]) => {
        make('polyline', { points: v.map((q, t) => X(t) + ',' + Y(q / host.unit().div)).join(' '), fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linejoin': 'round' });
        if (at != null && v[at] != null) make('circle', { cx: X(at), cy: Y(v[at] / host.unit().div), r: 4.5, fill: c, stroke: 'var(--bg)', 'stroke-width': 2 });
      });
      if (at != null) $('tip').textContent = 'ปีที่ ' + at + ': ค่าที่ลอง ' + (drawn.now[at] == null ? '–' : money(drawn.now[at])) + ' ตามแผน ' + (drawn.base[at] == null ? '–' : money(drawn.base[at])) + ' ' + host.unit().name;
      geo = { L, W: W - L - 12, n };
    }
    $('svg').addEventListener('pointermove', (e) => { if (geo) drawChart(Math.max(0, Math.min(geo.n, Math.round((e.clientX - $('svg').getBoundingClientRect().left - geo.L) / geo.W * geo.n)))); });
    $('svg').addEventListener('pointerleave', () => drawChart());
    const watch = new ResizeObserver(() => drawChart());
    watch.observe($('svg'));

    // ---------- tables ----------
    const copy = {};
    function drawCases() {
      const s = st(), rows = [{ name: 'ตามแผน', changes: [] }].concat(s.cases).map((c) => ({ c, r: run(c.changes).result }));
      const td = (t) => el('td', { textContent: t });
      const keys = eco() ? ['enpv', 'eirr'] : ['npv', 'irr'], change = (x) => { // "from this to that" reads easier than "= value"
        const f = !x.item && known(x.key), b = f && m.base[x.key], now = f && m.engine.apply(m.base, [x]).inputs[x.key], t = b && now !== undefined ? host.span(f, now / b) : '';
        return t ? f.name.replace(/\s*\([^)]*\)/g, '') + ' ' + t : describe(x);
      };
      $('cases').replaceChildren(el('thead', {}, el('tr', {}, ...['ผลที่ลอง', ...keys.map((k) => METRIC[k].name()), ...(eco() ? [] : ['ระยะเวลาคืนทุน (ปี)'])].map((t) => el('th', { textContent: t })))),
        el('tbody', {}, ...rows.flatMap(({ c, r }, i) => {
          const list = active(c.changes), tr = el('tr', {}, el('td', {}, el('b', { textContent: c.name }), ...(i ? list.map((x) => el('small', { textContent: change(x) })) : [el('small', { textContent: 'ไม่เปลี่ยนตัวแปรใด' })])),
            ...keys.concat(eco() ? [] : ['payback']).map((k) => { const v = r && METRIC[k].raw(r); return el('td', { className: typeof v === 'number' && v < 0 ? 'low' : '', textContent: r ? METRIC[k].show(r) : 'คำนวณไม่ได้' }); }));
          if (!i) return [tr];
          const note = el('input', { id: 's-note' + i, value: c.note || '', maxLength: 300, placeholder: 'เช่น คู่แข่งลดราคา รับมือด้วยโปรช่วง Off-Peak' }); note.setAttribute('aria-label', 'โน้ตของ ' + c.name);
          note.oninput = () => { edit().cases[i - 1].note = note.value; host.typed(); };
          const write = el('button', { className: 'quiet', textContent: '+ จดโน้ต' }); write.setAttribute('aria-label', 'จดโน้ตของ ' + c.name);   // the box stays out of the way until there is something to write
          note.hidden = !c.note; write.hidden = !!c.note; write.onclick = () => { note.hidden = false; write.hidden = true; note.focus(); };
          note.onblur = () => { if (!note.value.trim()) { note.hidden = true; write.hidden = false; } };
          const load = el('button', { textContent: 'ลองต่อจากค่านี้' }), del = el('button', { className: 'quiet', textContent: 'ลบ', 'aria-label': 'ลบ ' + c.name });
          load.onclick = () => { edit().changes = JSON.parse(JSON.stringify(c.changes)); $('name').value = c.name; host.commit(); host.goTry(active(c.changes)[0]); };
          del.onclick = () => { edit().cases.splice(i - 1, 1); host.commit(); host.say('ลบผลที่บันทึกไว้แล้ว กด "เลิกทำ" เพื่อคืนค่า'); };
          tr.className = 'has';
          return [tr, el('tr', {}, el('td', { colSpan: keys.length + (eco() ? 1 : 2) }, el('div', { className: 'acts' }, load, write, del), note))];
        })));
      copy.cases = () => [['ผลที่ลอง', 'เปลี่ยนอะไร', 'NPV (บาท)', 'FIRR (%)', ...(m.econ ? [METRIC.eirr.name(), METRIC.eirrA.name()] : []), 'ระยะเวลาคืนทุน (ปี)', 'โน้ต']].concat(rows.map(({ c, r }) => [c.name, active(c.changes).map(describe).join('; ') || 'ตามแผน', ...['npv', 'irr', ...(m.econ ? ['eirr', 'eirrA'] : []), 'payback'].map((k) => (r ? METRIC[k].raw(r) : '')), c.note || '']));
    }
    // The same save, next to the result it keeps. Once saved, the button leads to the table.
    const kept = (s) => { const now = JSON.stringify(active(s.changes)); return s.cases.some((c) => JSON.stringify(active(c.changes)) === now); };
    $('keepTry').onclick = () => { if (kept(st())) $('cases').closest('section').scrollIntoView({ behavior: root.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); else saveTry(); };
    $('save').onsubmit = (e) => { e.preventDefault(); saveTry(); };
    function saveTry() {
      const s = edit();
      if (!run(s.changes).result) { host.say('บันทึกไม่ได้ แก้ตัวเลขที่ผิดก่อน'); return; }
      s.cases.push({ name: $('name').value.trim() || 'ลองครั้งที่ ' + (s.cases.length + 1), note: '', changes: JSON.parse(JSON.stringify(active(s.changes))) });
      $('name').value = ''; host.commit(); host.say('บันทึกไว้เทียบแล้ว');
    }

    const parseSteps = (t) => { const l = [...new Set(String(t).split(/[,\s]+/).filter(Boolean).map(Number))]; return l.length && l.length <= 6 && l.every((v) => v > 0 && v < 100) ? l : null; };
    const flag = (id, text) => { const h = $(id).parentElement.querySelector('.hint'); h.textContent = text; h.className = text ? 'hint err' : 'hint'; $(id).setAttribute('aria-invalid', String(!!text)); };
    function drawTables() {
      const s = Object.assign({}, st()); s.metric = metricOf(s.metric);
      const steps = parseSteps(s.steps), lateOk = Number.isInteger(s.late) && s.late >= 1 && s.late <= 10, sizeOk = s.size >= 1 && s.size <= 50;
      flag('steps', steps ? '' : 'กรอกได้ไม่เกิน 6 ค่า มากกว่า 0 และน้อยกว่า 100'); flag('late', lateOk ? '' : 'กรอกปีเต็ม 1 ถึง 10'); flag('size', sizeOk ? '' : 'กรอก 1 ถึง 50');
      const live = pctFactors().map((f) => f.key), one = s.one.filter((k) => live.includes(k)), a = live.includes(s.a) ? s.a : 'scale:capex', b = live.includes(s.b) ? s.b : 'scale:revenue';
      fill($('addOne'), '+ เพิ่มตัวแปรในตาราง', (f) => live.includes(f.key) && !one.includes(f.key));
      fill($('a'), '', (f) => live.includes(f.key), a); fill($('b'), '', (f) => live.includes(f.key), b);
      if (steps) {
        const T = METRIC[s.metric], rows = m.engine.oneWay(m.base, one, steps), grid = m.engine.twoWay(m.base, a, b, steps), ladder = m.engine.ladder(steps);
        const late = lateOk ? run([{ key: 'delayYears', mode: 'set', value: s.late }]).result : null;
        const worth = (r) => (!/^e/.test(s.metric) ? r.npv : !r.econ ? 0 : /A$/.test(s.metric) ? r.econ.adjusted.npv : r.econ.npv), top = Math.max(1, ...rows.flatMap((r) => r.cells).concat(grid.flatMap((r) => r.cells)).map((c) => (c.result ? Math.abs(worth(c.result)) : 0)));
        const mate = { npv: 'irr', irr: 'npv', enpv: 'eirr', eirr: 'enpv', enpvA: 'eirrA', eirrA: 'enpvA' }[s.metric], judged = /^e/.test(s.metric) ? 'EIRR' : 'FIRR';
        cells = {};
        // Each answer is a button: pressing it spells the whole result out above the table.
        const td = (table, id, r, what, props) => {
          const shade = r ? 'background:color-mix(in srgb,var(' + (worth(r) >= 0 ? '--s1' : '--s2') + ') ' + Math.round(10 + 35 * Math.sqrt(Math.abs(worth(r)) / top)) + '%,var(--bg))' : '';
          if (!r) return el('td', props, '–');
          cells[table + id] = { r, what, good: worth(r) >= 0 };
          const b = el('button', { className: 'cell', tabIndex: -1, textContent: figure(s.metric, r), 'aria-label': what.map((w) => w.text).join(' ') + ' ' + shortName(s.metric) + ' ' + figure(s.metric, r) + (worth(r) >= 0 ? ' คุ้ม' : ' ไม่คุ้ม') });
          b.dataset.cell = id;
          return el('td', Object.assign({ style: shade }, props), b);
        };
        const moved = (k, p) => (p ? [{ text: known(k).name.replace(/\s*\([^)]*\)/g, '') + (p > 0 ? ' เพิ่มขึ้น ' : ' ลดลง ') + plain(Math.abs(p)) + '%', small: host.span(known(k), 1 + p / 100) }] : []);
        const what = (...list) => (list.length ? list : [{ text: 'ตามแผน' }]);
        const head = (first) => el('thead', {}, el('tr', {}, el('th', { textContent: first }), ...ladder.map((p) => el('th', { textContent: p ? pc(p) : 'ตามแผน' }))));
        const turn = (k) => { const p = judge().switching(m.base, k, -99, 5000); return el('td', { className: 'turn', textContent: p == null ? 'ไม่พบ' : sign(p, fmt(p, 1)) + '%' }); }, top1 = head(T.name()), now0 = judge().run(m.base, []).result;
        top1.firstChild.append(el('th', { textContent: now0 && now0.npv < 0 ? 'คุ้มเมื่อ' : 'ไม่คุ้มเมื่อ' }));
        $('one').replaceChildren(top1, el('tbody', {}, ...rows.map((r) => {
          const th = el('th', { scope: 'row', textContent: known(r.key).name });
          if (!/^scale:/.test(r.key)) { const x = el('button', { className: 'quiet', textContent: 'ลบ', 'aria-label': 'ลบ ' + known(r.key).name }); x.onclick = () => { const q = edit(); q.one = q.one.filter((k) => k !== r.key); host.commit(); }; th.append(x); }
          return el('tr', {}, th, ...r.cells.map((c) => td('one', r.key + '|' + c.pct, c.result, what(...moved(r.key, c.pct)), { className: c.pct ? '' : 'base' })), turn(r.key));
        }), el('tr', { className: 'lateRow' }, el('th', { scope: 'row' }, 'เริ่มให้บริการช้าไป ' + (lateOk ? s.late : '–') + ' ปี', el('small', { textContent: 'จ่ายเงินลงทุนแล้ว แต่รายได้มาช้า' })), td('one', 'late', late, [{ text: 'เริ่มให้บริการช้าไป ' + s.late + ' ปี', small: 'จ่ายเงินลงทุนแล้ว แต่รายได้มาช้าไป ' + s.late + ' ปี' }], { className: 'late', colSpan: ladder.length + 1 }))));
        $('two').replaceChildren(head(known(a).name + ' ↓ / ' + known(b).name + ' →'), el('tbody', {}, ...grid.map((r) => el('tr', {}, el('th', { scope: 'row', textContent: r.pct ? pc(r.pct) : 'ตามแผน' }), ...r.cells.map((c) => td('two', r.pct + '|' + c.pct, c.result, what(...moved(a, r.pct), ...moved(b, c.pct)), { className: c.pct || r.pct ? '' : 'base' }))))));
        const tried = rows.flatMap((r) => r.cells).filter((c) => c.pct);
        const NP = /^e/.test(s.metric) ? 'ENPV' : 'NPV';
        $('scale').textContent = 'สีเขียวคือคุ้ม สีส้มคือไม่คุ้ม ในตารางนี้ลองเปลี่ยน ' + tried.length + ' แบบ ยังคุ้ม ' + tried.filter((c) => c.result && worth(c.result) >= 0).length + ' แบบ' + (now0 ? ' โครงการคุ้มเมื่อ ' + NP + ' ไม่ติดลบ ซึ่งตรงกับ ' + judged + ' ไม่ต่ำกว่า ' + fmt(now0.rate * 100, 2) + '%' : '');
        // this one answer is not a percentage, so it says in words what it is
        const lateCell = $('one').querySelector('.lateRow .cell'); if (lateCell && now0) lateCell.replaceChildren(shortName(s.metric) + ' ' + figure(s.metric, late), el('small', { textContent: 'ตามแผน ' + figure(s.metric, run([]).result) }));
        ['one', 'two'].forEach((t) => pickCell(t));
        const raw = (r, k) => (r ? METRIC[k].raw(r) : ''), title = (k) => (k === 'npv' ? 'NPV (บาท)' : /^enpv/.test(k) ? METRIC[k].name().replace(/\([^)]*\)$/, '(บาท)') : METRIC[k].name());
        const one1 = (k) => [[title(k), ...ladder.map((p) => p + '%')], ...rows.map((r) => [known(r.key).name, ...r.cells.map((c) => raw(c.result, k))]), ['เริ่มให้บริการช้าไป ' + s.late + ' ปี', ...ladder.map((p) => (p ? '' : raw(late, k)))]]; // everything else as planned, so it belongs under 0%
        const two1 = (k) => [[title(k) + ' ' + known(a).name + ' / ' + known(b).name, ...ladder.map((p) => p + '%')], ...grid.map((r) => [r.pct + '%', ...r.cells.map((c) => raw(c.result, k))])];
        const pair = (of) => () => (mate ? [...of(s.metric), [], ...of(mate)] : of(s.metric));
        copy.one = pair(one1); copy.two = pair(two1); copy.apart = { oneWay: one1(s.metric), twoWay: two1(s.metric), ...(mate ? { oneWayMate: one1(mate), twoWayMate: two1(mate) } : {}) };
      }
      if (sizeOk) drawRank(live.filter((k) => !/^econ:/.test(k) && !(/^line:/.test(k) && host.project().vars.length)), s.size);
    }
    const shortName = (k) => (k === 'payback' ? 'คืนทุน' : METRIC[k].name().replace(/\s*\((%|[^)]*บาท[^)]*)\)/, ''));
    const figure = (k, r) => { const v = METRIC[k].raw(r); return METRIC[k].show(r) + (typeof v !== 'number' ? '' : /irr/.test(k) ? '%' : k === 'payback' ? ' ปี' : ''); };
    let cells = {};
    const picked = { one: '', two: '' };
    /* The mascot beside the result: smiles when the project pays, worries when it does not. */
    const mate = (good) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'pal'); s.setAttribute('viewBox', '0 0 120 112'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<use href="#' + (good ? 'palGood' : 'palWorry') + '" width="120" height="112"/>'; return s; };
    /* Marks one cell as chosen and writes its result above the table. A choice that has gone falls back to the plan. */
    function pickCell(t, id, focus) {
      const all = [...$(t).querySelectorAll('.cell')], plan = all.find((b) => /\|0$/.test(b.dataset.cell) && (t === 'one' || b.dataset.cell === '0|0')) || all[0];
      const on = all.find((b) => b.dataset.cell === (id || picked[t])) || plan;
      if (!on) { $('say-' + t).replaceChildren(); return; }
      if (id) picked[t] = id;
      $('say-' + t).classList.toggle('live', !!picked[t]);   // it follows the screen only once a cell has been pressed
      all.forEach((b) => { b.setAttribute('aria-pressed', String(b === on)); b.tabIndex = b === on ? 0 : -1; });
      if (focus) on.focus();
      const { r, what, good } = cells[t + on.dataset.cell], base = plan && cells[t + plan.dataset.cell].r, atPlan = what[0].text === 'ตามแผน';
      const keys = eco() ? (/A$/.test($('metric').value) ? ['enpvA', 'eirrA'] : ['enpv', 'eirr']) : ['npv', 'irr', 'payback'];
      $('say-' + t).replaceChildren(
        el('header', {}, el('div', {}, ...what.map((w) => el('b', {}, w.text, ...(w.small ? [el('small', { textContent: w.small })] : []))), ...(atPlan ? [el('small', { textContent: 'กดช่องในตาราง เพื่อดูผลของช่องนั้น' })] : []))),
        el('div', { className: 'mate' }, mate(good), el('span', { className: 'verdict' + (good ? '' : ' low'), textContent: good ? 'คุ้ม' : 'ไม่คุ้ม' })),
        el('dl', {}, ...keys.map((k) => { const v = METRIC[k].raw(r); return el('div', {}, el('dt', {}, shortName(k), ...(/npv/.test(k) ? [el('span', { className: 'wide', textContent: ' (' + host.unit().name + ')' })] : [])), el('dd', { className: typeof v === 'number' && (/irr/.test(k) ? !good : v < 0) ? 'low' : '' }, figure(k, r), ...(atPlan || !base ? [] : [el('small', {}, el('span', { className: 'wide', textContent: 'ตาม' }), 'แผน ' + figure(k, base))]))); })));
    }
    ['one', 'two'].forEach((t) => {
      $(t).addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b) pickCell(t, b.dataset.cell); });
      $(t).addEventListener('keydown', (e) => {
        const b = e.target.closest('.cell'), way = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
        if (!b || !way) return;
        e.preventDefault();
        const tr = b.closest('tr'), row = way[0] ? (way[0] < 0 ? tr.previousElementSibling : tr.nextElementSibling) : tr, line = row ? [...row.querySelectorAll('.cell')] : [];
        const next = way[0] ? line[Math.min(line.length - 1, [...tr.querySelectorAll('.cell')].indexOf(b))] : line[line.indexOf(b) + way[1]];
        if (next) pickCell(t, next.dataset.cell, true);
      });
    });
    // ---------- which question, and which figure ----------
    const tabs = [...$('tabs').children], panel = (b) => document.getElementById(b.getAttribute('aria-controls'));
    // A wide table opens with the plan in view, not its far left edge.
    const centre = (t) => { const on = $(t).querySelector('.cell[aria-pressed=true]'), box = $(t).parentElement; if (on && box.clientWidth) { const name = $(t).querySelector('th').offsetWidth; box.scrollLeft = on.parentElement.offsetLeft - name - (box.clientWidth - name - on.offsetWidth) / 2; } };
    const openTab = (b) => {
      tabs.forEach((x) => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; panel(x).hidden = x !== b; });
      $('view').hidden = b.id === 's-tab-rank';
      if (b.id === 's-tab-two') centre('two');
    };
    tabs.forEach((b, i) => {
      b.onclick = () => openTab(b);
      b.onkeydown = (e) => { const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (n == null) return; e.preventDefault(); const next = tabs[(n + tabs.length) % tabs.length]; openTab(next); next.focus(); };
    });
    function drawPick(keys, on) {
      const box = $('pick');
      if (box.dataset.keys !== keys.map(shortName).join()) {
        box.dataset.keys = keys.map(shortName).join(); box.classList.toggle('four', keys.length > 3);
        box.replaceChildren(...keys.map((k) => { const b = el('button', { textContent: shortName(k) }); b.dataset.k = k; b.onclick = () => { $('metric').value = k; $('metric').dispatchEvent(new Event('change', { bubbles: true })); drawPick(keys, k); }; return b; }));
      }
      [...box.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === on)));
    }
    function drawRank(keys, size) {
      const E2 = judge(), base = E2.run(m.base, []).result, rows = [];
      if (!base) { $('rank').replaceChildren(); return; }
      const parts = keys.flatMap((k) => known(k).parts || []); // a group already speaks for its parts
      E2.rank(m.base, keys.filter((k) => !parts.includes(k)), size, false).forEach((r) => { // factors that act identically share one row
        const twin = rows.find((q) => Math.abs(q.low.npv - r.low.npv) < 0.01 && Math.abs(q.high.npv - r.high.npv) < 0.01);
        if (!twin) rows.push(Object.assign(r, { names: [known(r.key).name, known(r.key)] })); else if (m.ask.includes(r.key)) twin.names = [known(r.key).name, known(r.key)];
      });
      const shown = rows.filter((r) => Math.abs(r.high.npv - r.low.npv) > 0.01);
      const N = eco() ? 'ENPV' : 'NPV', R = eco() ? 'EIRR' : 'FIRR', rate = (x) => (x == null ? 'หาค่าไม่ได้' : fmt(x * 100, 2) + '%'), all = shown.map((r) => { const up = r.high.npv < r.low.npv, bad = up ? r.high : r.low; return { name: r.names[0], f: r.names[1], up, npv: bad.npv, irr: bad.irr, loss: base.npv - bad.npv }; }).filter((r) => r.loss > 0).sort((p, q) => q.loss - p.loss).slice(0, 6), most = all.length ? all[0].loss : 1;
      document.getElementById('rankSay').textContent = 'ถ้าตัวแปรแต่ละตัวแย่ลง ' + size + '% ทีละตัว ' + N + ' และ ' + R + ' จะลดลงเท่าไร แถบยิ่งยาว ยิ่งต้องระวัง ตามแผน ' + N + ' คือ ' + money(base.npv) + ' ' + host.unit().name + ' ' + R + ' คือ ' + rate(base.irr) + ' โครงการคุ้มเมื่อ ' + R + ' ไม่ต่ำกว่า ' + fmt(base.rate * 100, 2) + '%';
      $('rank').replaceChildren(...all.map((r) => el('div', { className: 's-bar' }, el('span', {}, el('b', { textContent: r.name.replace(/\s*\([^)]*\)/g, '') }), ' ' + (r.up ? 'เพิ่มขึ้น ' : 'ลดลง ') + size + '%', el('small', { textContent: host.span(r.f, 1 + (r.up ? size : -size) / 100) })),
        el('div', { className: 's-track', 'aria-hidden': 'true' }, el('i', { style: 'width:' + r.loss / most * 100 + '%' })),
        el('span', {}, N + ' ลดลง ' + money(r.loss), el('small', { className: r.npv < 0 ? 'low' : '', textContent: 'เหลือ ' + money(r.npv) + (r.npv < 0 ? ' ไม่คุ้ม' : ' ยังคุ้ม') }), el('small', { className: r.npv < 0 ? 'low' : '', textContent: R + ' เหลือ ' + rate(r.irr) })))));
    }
    // The page's change listener commits and redraws after each of these.
    [['metric', 'metric', String], ['steps', 'steps', String], ['late', 'late', Number], ['size', 'size', Number], ['a', 'a', String], ['b', 'b', String]].forEach(([id, k, as]) => { $(id).addEventListener('change', (e) => { edit()[k] = as(e.target.value); }); });
    $('addOne').addEventListener('change', (e) => { if (e.target.value) edit().one.push(e.target.value); });
    document.querySelectorAll('#sens [data-copy], #tables [data-copy]').forEach((b) => {
      b.onclick = async () => {
        if (!copy[b.dataset.copy]) return;
        const safe = (x) => (typeof x === 'string' && /^[=+@\t]|^-(?![\d.]+%$)/.test(x) ? "'" + x : String(x)).replace(/[\t\n]/g, ' ');
        try { await navigator.clipboard.writeText(copy[b.dataset.copy]().map((r) => r.map(safe).join('\t')).join('\n')); host.say('คัดลอกตารางแล้ว วางใน Excel ได้'); } catch (e) { host.say('เบราว์เซอร์ไม่อนุญาตให้คัดลอก'); }
      };
    });

    const keyOfRows = () => JSON.stringify([st().changes, m.factors.map((f) => [f.key, f.name, f.unit, m.base[f.key]])]);
    function update() {
      const p = host.project();
      m = adapt(p);
      const s = st();
      m.settings.fixedEnd = !!s.fixedEnd;
      if (rowsKey !== keyOfRows()) { drawRows(); rowsKey = keyOfRows(); }
      $('keepTry').textContent = kept(s) ? 'บันทึกแล้ว ดูตารางเทียบ' : 'บันทึกไว้เทียบ';
      $('keep').checked = !s.fixedEnd;
      drawCase();
      const { name, notes, sens, ...sums } = p, { changes, ...tables } = s, now = JSON.stringify([sums, tables, eco()]);
      if (now === heavyKey) return;
      heavyKey = now;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!host.result().ok) { heavyKey = ''; return; }   // a box went wrong while waiting: draw once it is right again
        $('metric').replaceChildren(...(eco() ? ['enpv', 'eirr', 'enpvA', 'eirrA'] : ['npv', 'irr', 'payback']).map((k) => el('option', { value: k, textContent: METRIC[k].name() })));
        $('metric').value = metricOf(s.metric);
        drawPick([...$('metric').options].map((o) => o.value), $('metric').value);
        [['steps', s.steps], ['late', s.late], ['size', s.size]].forEach(([id, v]) => { if (document.activeElement !== $(id)) $(id).value = v; });
        if (!$('cases').contains(document.activeElement)) drawCases();
        drawTables();
      }, 200);
    }
    /* The three tables as rows of text and numbers, header first; money in baht. Null until first drawn. */
    const tables = () => ({ cases: copy.cases ? copy.cases() : null, oneWay: null, twoWay: null, ...copy.apart });
    return { update, tables };
  }

  const api = { adapt, defaults, benefits, mount };
  root.FeasSens = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
