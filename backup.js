/* Backup files: { app, version, savedAt, projects: [project] }.
 * read() rebuilds every project from known fields only, because the file may come from someone else. It throws an Error whose message can be shown. */
(function (root) {
  'use strict';
  const APP = 'feasibility-study', VERSION = 1, MAX_BYTES = 5e6, MAX_PROJECTS = 200, MAX_ITEMS = 500;
  const ITEM = {
    vars: ['key', 'label', 'value', 'unit', 'pct', 'ask'],
    capex: ['name', 'amount', 'year'],
    revenue: ['name', 'mode', 'qty', 'qtyMax', 'qtyUnit', 'qtyGrowth', 'price', 'priceGrowth', 'start', 'end', 'linkId'],
  };
  ITEM.opex = ITEM.revenue; ITEM.benefits = [...ITEM.revenue, 'side'];
  const CHANGE = ['key', 'mode', 'value', 'item', 'sign', 'name', 'amount', 'growth', 'from', 'to'];
  const METRICS = ['npv', 'irr', 'eirr', 'eirrA', 'enpv', 'enpvA', 'payback'];

  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const scalar = (x) => (typeof x === 'string' ? x.length <= 5000 : typeof x === 'number' ? Number.isFinite(x) : typeof x === 'boolean' || x === null);
  const bad = (why) => { throw new Error(why); };
  const list = (x) => { if (x == null) return []; if (!Array.isArray(x) || x.length > MAX_ITEMS) bad('ข้อมูลโครงการในไฟล์ไม่ถูกต้อง'); return x; };
  const pick = (from, keys) => { const o = {}; keys.forEach((k) => { if (Object.hasOwn(from, k) && scalar(from[k])) o[k] = from[k]; }); return o; };
  const text = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '');
  const refs = (x) => (Array.isArray(x) ? x.slice(0, 50).filter(isObject).map((s) => ({ url: text(s.url).slice(0, 600), name: text(s.name).slice(0, 600), note: text(s.note).slice(0, 200) })).filter((s) => s.name) : []);
  const strings = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice(0, MAX_ITEMS) : []);
  const changes = (x) => list(x).filter(isObject).map((c) => pick(c, CHANGE));

  function items(group, from) {
    const seen = new Set();
    return list(from).map((x) => {
      if (!isObject(x) || typeof x.id !== 'string' || !/^[\w-]{1,60}$/.test(x.id) || x.id in {} || seen.has(x.id)) bad('ข้อมูลโครงการในไฟล์ไม่ถูกต้อง');
      seen.add(x.id);
      const o = Object.assign({ id: x.id }, pick(x, ITEM[group])), own = refs(x.refs);
      // The page does text work on these, so they are always text.
      ['key', 'label', 'value', 'unit', 'name', 'amount', 'year', 'qty', 'qtyMax', 'qtyUnit', 'qtyGrowth', 'price', 'priceGrowth', 'start', 'end', 'mode', 'linkId'].forEach((k) => { if (k in o) o[k] = text(o[k]); });
      if (Array.isArray(x.range) && x.range.length === 2 && x.range.every(Number.isFinite)) o.range = x.range.slice();
      if (Array.isArray(x.linkIds)) o.linkIds = strings(x.linkIds);
      if ('side' in o && o.side !== 'loss') delete o.side;
      if (own.length) o.refs = own;
      return o;
    });
  }
  function settings(s) {
    const o = Object.assign({ steps: '5, 10, 20', late: 1, size: 10, a: 'scale:capex', b: 'scale:revenue', fixedEnd: false }, pick(s, ['late', 'size', 'a', 'b', 'fixedEnd']));
    if (typeof s.steps === 'string') o.steps = s.steps.slice(0, 200);
    o.metric = METRICS.includes(s.metric) ? s.metric : 'npv';
    o.changes = changes(s.changes);
    o.one = strings(s.one);
    if (Array.isArray(s.rows)) o.rows = strings(s.rows);
    o.cases = list(s.cases).filter(isObject).map((c) => ({ name: text(c.name), note: text(c.note), changes: changes(c.changes) }));
    return o;
  }
  function project(p) {
    if (!isObject(p) || !['vars', 'capex', 'revenue', 'opex'].every((g) => Array.isArray(p[g]))) bad('ข้อมูลโครงการในไฟล์ไม่ถูกต้อง');
    const o = { name: text(p.name).slice(0, 120) || 'ไม่มีชื่อ', years: text(p.years), discountRate: text(p.discountRate) };
    ['vars', 'capex', 'revenue', 'opex'].forEach((g) => { o[g] = items(g, p[g]); });
    if (p.benefits != null) o.benefits = items('benefits', p.benefits);
    o.notes = text(p.notes).slice(0, 20000);
    ['excelNpv', 'excelEnpv'].forEach((k) => { if (p[k] === true) o[k] = true; });
    if (isObject(p.econ)) { o.econ = pick(p.econ, ['scf', 'rate', 'note']); }
    if (isObject(p.econRefs)) {
      const e = {};
      ['econ.rate', 'econ.scf'].forEach((k) => { const own = refs(p.econRefs[k]); if (own.length) e[k] = own; });
      if (Object.keys(e).length) o.econRefs = e;
    }
    if (isObject(p.sens)) o.sens = settings(p.sens);
    return o;
  }

  const write = (projects, date) => JSON.stringify({ app: APP, version: VERSION, savedAt: date.toISOString(), projects }, null, 1);
  function read(source) {
    let data = null;
    try { data = JSON.parse(source); } catch (e) { /* reported below */ }
    if (!isObject(data) || data.app !== APP || !Array.isArray(data.projects)) bad('ไฟล์นี้เปิดในเว็บนี้ไม่ได้ ใช้ไฟล์ .json ที่ได้จากเมนู "สำรองข้อมูลกันหาย"');
    if (data.version !== VERSION) bad('ไฟล์นี้มาจากเว็บคนละเวอร์ชัน เปิดหน้าเว็บใหม่แล้วลองอีกครั้ง');
    if (!data.projects.length) bad('ไม่มีโครงการในไฟล์นี้');
    if (data.projects.length > MAX_PROJECTS) bad('ไฟล์นี้มีโครงการมากเกินไป เปิดได้ครั้งละไม่เกิน ' + MAX_PROJECTS + ' โครงการ');
    return data.projects.map(project);
  }
  const api = { write, read, clean: project, MAX_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FeasBackup = api;
})(typeof window !== 'undefined' ? window : globalThis);
