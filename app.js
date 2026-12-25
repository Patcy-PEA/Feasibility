/* Screens only. All financial numbers come from engine.js. */
{
  const E = FeasEngine, SAMPLE = 'sample-sen';
  const SAMPLES = { [SAMPLE]: FeasSample.project };
  const original = (id) => SAMPLES[id] || FeasSample.project;
  const $ = (id) => document.getElementById(id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const newId = () => Math.random().toString(36).slice(2, 10);
  const el = (tag, props, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  // A field's hint or error is read out together with the field.
  let hints = 0;
  const tie = (f, h) => { if (!h.id) h.id = 'hint-' + ++hints; f.setAttribute('aria-describedby', h.id); };

  // ---------- state ----------
  let projects = {};          // saved projects by id
  let curId = SAMPLE;
  let cur = clone(FeasSample.project);
  let last = JSON.stringify(cur);
  let undo = [];
  let result = null;
  let stopAt = null, shown = null; // shown: the result in the chosen case
  let model = null, trayKeys = '';

  // Sample names reworded on 25 Dec 2026. Saved copies still hold the old ones; a name the reader typed is left alone.
  const REWORDED = {
    ev_growth: ['การเติบโตของปริมาณชาร์จต่อปี', 'ปริมาณชาร์จเพิ่มขึ้นปีละ'],
    price_growth: ['การเพิ่มราคาขายต่อปี', 'ราคาขายเพิ่มขึ้นปีละ'],
    power_growth: ['การเพิ่มต้นทุนค่าไฟฟ้าต่อปี', 'ต้นทุนค่าไฟฟ้าเพิ่มขึ้นปีละ'],
    om_growth: ['การเพิ่มค่า O&M ต่อปี', 'ค่า O&M เพิ่มขึ้นปีละ'],
    externality_growth: ['การเพิ่มผลประโยชน์ภายนอกต่อปี', 'ผลประโยชน์ภายนอกเพิ่มขึ้นปีละ'],
  };
  const reword = (p) => { (p.vars || []).forEach((v) => { const w = Object.hasOwn(REWORDED, v.key) && REWORDED[v.key]; if (w && v.label === w[0]) v.label = w[1]; }); return p; };

  // ---------- number formats ----------
  const fmt = (x, d) => (Math.abs(x) < 0.5 / 10 ** d ? 0 : x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  let unit = { div: 1, name: 'บาท', d: 0 };
  const pickUnit = (r) => {
    const top = r.ok ? Math.max(...r.net.map(Math.abs), ...r.revenue) : 0;
    return top >= 1e7 ? { div: 1e6, name: 'ล้านบาท', d: 2 } : { div: 1, name: 'บาท', d: 0 };
  };
  const money = (x) => fmt(x / unit.div, unit.d);
  const plain = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 4 });
  const pct = (x) => fmt(x * 100, 2) + '%';
  const yearsText = (x) => (x == null ? 'ไม่คืนทุน' : fmt(x, 1) + ' ปี');

  // ---------- input cards ----------
  const MODES = {
    revenue: [['unit', 'ปริมาณ × ราคา'], ['fixed', 'จำนวนเงินต่อปี']],
    benefits: [['link', 'ใช้ปริมาณเดียวกับรายได้'], ['unit', 'ปริมาณ × มูลค่าต่อหน่วย'], ['fixed', 'จำนวนเงินต่อปี']],
    opex: [['fixed', 'จำนวนเงินต่อปี'], ['unit', 'ปริมาณ × ต้นทุนต่อหน่วย'], ['link', 'ใช้ปริมาณเดียวกับรายได้'], ['pctCapex', '% ของเงินลงทุน'], ['pctRevenue', '% ของรายได้']],
  };
  const RATE_KEYS = ['discountRate', 'qtyGrowth', 'priceGrowth'];
  const isRate = (item, key) => RATE_KEYS.includes(key) || (key === 'price' && /^pct/.test(item.mode || '')) || (key === 'value' && item.pct);

  function input(group, item, key, label, width, extra) {
    const path = group + '.' + item.id + '.' + key;
    const f = el('input', Object.assign({ id: 'f-' + path, value: item[key] == null ? '' : item[key], maxLength: 300 }, extra));
    f.dataset.path = path;
    const box = el('label', { className: width }, label, f, el('span', { className: 'hint' }));
    return group === 'vars' || !usedIn(item[key]).length || ['name', 'qtyUnit'].includes(key) ? box : reads(box, label, f, width);
  }
  // A field worked out from assumptions is shown in words; the formula itself waits behind "แก้สูตร".
  const usedIn = (text) => [...new Set(String(text == null ? '' : text).match(/[\p{L}_][\p{L}\p{M}\p{N}_]*/gu) || [])].map((w) => cur.vars.find((v) => v.key === w)).filter(Boolean);
  const inWords = (text) => String(text).replace(/[\p{L}_][\p{L}\p{M}\p{N}_]*/gu, (w) => { const v = cur.vars.find((x) => x.key === w); return v ? String(v.label || w).replace(/\s*\((?!Peak และ)[^)]*\)/g, '') : w; })
    .replace(/\s*([*/+])\s*/g, (m, o) => ' ' + { '*': '×', '/': '÷', '+': '+' }[o] + ' ').replace(/\s*-\s*/g, ' − ').trim();
  const raw = new Set(); // items whose formulas are open for editing
  function reads(box, label, f, width) {
    const go = el('button', { type: 'button', className: 'quiet', textContent: 'แก้ตัวเลข', onclick: () => { const v = usedIn(f.value)[0]; if (v) reveal($('f-vars.' + v.id + '.value')); } });
    go.setAttribute('aria-label', 'แก้ตัวเลขของ ' + label);
    return el('div', { className: 'reads ' + width }, box, el('div', { className: 'words' }, el('span', { textContent: label }), el('p', {}), el('small', {}), go));
  }
  function choice(group, item, key, label, width, options) {
    const path = group + '.' + item.id + '.' + key;
    const s = el('select', { id: 'f-' + path }, ...options.map(([value, text]) => el('option', { value, textContent: text })));
    s.value = item[key] || (key === 'linkId' && item.linkIds ? 'all' : ''); // linkIds: how projects saved on 2026-12-24 listed them
    s.dataset.path = path;
    return el('label', { className: width }, label, s, el('span', { className: 'hint' }));
  }

  function fieldsFor(group, l) {
    const I = (key, label, w, x) => input(group, l, key, label, w, x);
    if (group === 'capex') return [['รายการ', [I('name', 'ชื่อรายการ', 'w12')]], ['จำนวนเงิน', [I('amount', 'จำนวนเงิน (บาท)', 'w6'), I('year', 'จ่ายในปีที่ (0 = ก่อนเปิด)', 'w6')]]];
    const about = [I('name', 'ชื่อรายการ', 'w12'), choice(group, l, 'mode', 'วิธีคิด', 'w12', MODES[group])], amount = [], price = [];
    if (l.mode === 'link') {
      const names = cur.revenue.filter((r) => r.mode !== 'fixed').map((r) => [r.id, r.name]);
      amount.push(choice(group, l, 'linkId', 'ใช้ปริมาณของรายได้', 'w6', [['', 'เลือกรายได้'], ...(group === 'benefits' ? [['all', 'ทุกรายการรวมกัน']] : []), ...names]), I('qty', 'หน่วยที่ใช้ต่อหน่วยขาย', 'w6'));
    }
    if (l.mode === 'unit') amount.push(I('qty', 'ปริมาณปีแรก', 'w12'), I('qtyUnit', 'หน่วย', 'w6'), I('qtyGrowth', 'ปริมาณเพิ่มขึ้นปีละ (%)', 'w6'), I('qtyMax', group === 'revenue' ? 'ขายได้มากสุดกี่หน่วยต่อปี (ถ้ามี)' : 'ปริมาณสูงสุดต่อปี (ถ้ามี)', 'w12', { placeholder: 'ไม่จำกัด' }));
    const worth = 'มูลค่าต่อหน่วย (บาท)';
    const priceName = group === 'benefits' ? { link: worth, unit: worth, fixed: 'มูลค่าปีแรก (บาท)' }[l.mode] : { unit: group === 'revenue' ? 'ราคาต่อหน่วย (บาท)' : 'ต้นทุนต่อหน่วย (บาท)', link: 'ต้นทุนต่อหน่วย (บาท)', fixed: 'จำนวนเงินปีแรก (บาท)', pctCapex: '% ของเงินลงทุนต่อปี', pctRevenue: '% ของรายได้' }[l.mode];
    price.push(I('price', priceName, 'w6'));
    if (l.mode !== 'pctRevenue') price.push(I('priceGrowth', 'เพิ่มขึ้น (%/ปี)', 'w6'));
    const heads = { unit: group === 'revenue' ? 'ราคา' : group === 'benefits' ? 'มูลค่า' : 'ต้นทุน', link: group === 'benefits' ? 'มูลค่า' : 'ต้นทุน', pctCapex: 'สัดส่วน', pctRevenue: 'สัดส่วน' };
    return [['รายการ', about], ...(amount.length ? [['ปริมาณ', amount]] : []), [heads[l.mode] || 'จำนวนเงิน', price],
      ['ช่วงเวลา', [I('start', 'เริ่มปีที่', 'w6', { placeholder: '1' }), I('end', 'ถึงปีที่', 'w6', { placeholder: 'สุดท้าย' })]]];
  }

  // Assumptions are shown under what they feed: the samples' own headings, else the part of the project that uses them.
  const VAR_SETS = { 'สถานีและเครื่องชาร์จ': ['hubs', 'chargers', 'hours', 'kWh'], 'การใช้งาน': ['UR', 'UR_max', 'workdays', 'holidays', 'peak_share', 'ev_growth'], 'ราคาขายไฟ': ['peak_price', 'offpeak_price', 'price_growth'], 'ต้นทุนค่าไฟฟ้า': ['power_base', 'Ft', 'power_growth'] };
  function varSets() {
    const parts = { capex: 'เงินลงทุน', revenue: 'รายได้', opex: 'ค่าใช้จ่าย', benefits: 'ผลประโยชน์ทางเศรษฐกิจ' }, sets = new Map([...Object.keys(VAR_SETS), 'ใช้ร่วมกันหลายส่วน', ...Object.values(parts), 'ค่าอื่น ๆ'].map((k) => [k, []]));
    const uses = (g, key) => (cur[g] || []).some((l) => ['amount', 'year', 'qty', 'qtyMax', 'price', 'qtyGrowth', 'priceGrowth', 'start', 'end'].some((k) => E.renameIn(l[k], key, key + '_') !== l[k]));
    const sample = cur.vars.some((v) => v.key === 'chargers') && cur.vars.some((v) => v.key === 'UR');
    cur.vars.forEach((v) => {
      const own = sample && Object.keys(VAR_SETS).find((k) => VAR_SETS[k].includes(v.key)), used = Object.keys(parts).filter((g) => uses(g, v.key));
      sets.get(own || (used.length > 1 ? 'ใช้ร่วมกันหลายส่วน' : used.length ? parts[used[0]] : 'ค่าอื่น ๆ')).push(v);
    });
    return [...sets].filter(([, l]) => l.length);
  }
  const opened = new Set(); // which items and settings are unfolded, kept while the fields are redrawn
  function fold(id, props, ...kids) {
    const d = el('details', Object.assign({ open: opened.has(id) }, props), ...kids);
    d.addEventListener('toggle', () => { if (d.isConnected) opened[d.open ? 'add' : 'delete'](id); });
    return d;
  }
  function removeButton(g, item) {
    const b = el('button', { className: 'quiet', textContent: 'ลบรายการนี้' });
    b.setAttribute('aria-label', 'ลบ ' + (item.label || item.name || 'รายการ'));
    b.onclick = () => { cur[g] = cur[g].filter((x) => x !== item); commit(); drawInputs(); refresh(); say('ลบรายการแล้ว กด "เลิกทำ" เพื่อคืนค่า'); };
    return b;
  }
  function formulaButton(item) {
    const b = el('button', { type: 'button', className: 'quiet formulas' }), draw = () => { b.textContent = raw.has(item.id) ? 'ซ่อนสูตร' : 'แก้สูตร'; b.setAttribute('aria-pressed', String(raw.has(item.id))); };
    b.setAttribute('aria-label', 'แสดงช่องสูตรของ ' + (item.name || 'รายการ')); draw();
    b.onclick = () => { raw[raw.has(item.id) ? 'delete' : 'add'](item.id); b.closest('.item').classList.toggle('raw', raw.has(item.id)); draw(); };
    return b;
  }
  // Public pages where a number can be checked, by the short name of the assumption. Checked 25 Dec 2026.
  const REFS = {
    Ft: ['https://www.pea.co.th/our-services/tariff/ft-statistics', 'ค่า Ft ล่าสุดและย้อนหลัง กฟภ.', 'ม.ค. ถึง เม.ย. 2570: 0.1623 สำหรับบ้านและธุรกิจขนาดเล็ก และ 1.0334 สำหรับประเภทอื่น (บาท/kWh)'],
    power_base: ['https://www.erc.or.th/web-upload/200xf869baf82be74c18cc110e974eea8d5c/202305/m_publichearing/8776/494/file_download/d6f777383e001f3759fcd98d462dfb47.pdf', 'อัตราค่าไฟสถานีชาร์จ กกพ. (2566)', ''],
    peak_price: ['https://www.pea.co.th/en/knowledge/ev-charging', 'อัตราค่าชาร์จ PEA VOLTA', ''],
    offpeak_price: ['https://www.pea.co.th/en/knowledge/ev-charging', 'อัตราค่าชาร์จ PEA VOLTA', ''],
    'econ.rate': ['https://www.nesdc.go.th/download/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B9%81%E0%B8%99%E0%B8%A7%E0%B8%97%E0%B8%B2%E0%B8%87%E0%B9%81%E0%B8%A5%E0%B8%B0%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B9%80%E0%B8%81%E0%B8%93/', 'คู่มือ สศช. 2567 หน้า 3-11', ''],
    'econ.scf': ['https://www.nesdc.go.th/download/%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B9%81%E0%B8%99%E0%B8%A7%E0%B8%97%E0%B8%B2%E0%B8%87%E0%B9%81%E0%B8%A5%E0%B8%B0%E0%B8%AB%E0%B8%A5%E0%B8%B1%E0%B8%81%E0%B9%80%E0%B8%81%E0%B8%93/', 'คู่มือ สศช. 2567 หน้า 3-10', ''],
    externality: ['https://opendata.tgo.or.th/en/dataset/carboncredit', 'สถิติราคาคาร์บอนเครดิต อบก.', ''],
  };
  const refLink = (k) => el('a', { className: 'ref', href: REFS[k][0], target: '_blank', rel: 'noopener', textContent: REFS[k][1] });
  // Time-of-use hours as announced by the ERC (erc.or.th/th/tariff/1288); the calendar lists each year's Off-Peak days.
  const touNote = () => ['ราคาที่เก็บจากลูกค้าต่อหน่วย แบ่งตามช่วงเวลา',
    el('p', {}, el('b', { textContent: 'Peak' }), ' ช่วงที่คนใช้ไฟมาก จันทร์ถึงศุกร์ 09.00–22.00 น.'),
    el('p', {}, el('b', { textContent: 'Off-Peak' }), ' ช่วงที่คนใช้ไฟน้อย จันทร์ถึงศุกร์ 22.00–09.00 น. และทั้งวันในวันเสาร์ วันอาทิตย์ และวันหยุดราชการ (ไม่รวมวันหยุดชดเชยและวันพืชมงคล)'),
    el('a', { className: 'ref', href: 'https://www.pea.co.th/announcements/off-peak-calendar', target: '_blank', rel: 'noopener', textContent: 'ปฏิทินวัน Off-Peak กฟภ.' })];
  // Sources the reader attached to an assumption are kept on it as { url, name, note }, so they are saved, copied and undone with the project.
  const webUrl = (s) => { const t = /^(www\.|[\w-]+(\.[\w-]+)+\/)/i.test(s) ? 'https://' + s : s; try { const u = new URL(t); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (e) { return ''; } };
  function sourceLine(s) {
    const url = webUrl(s.url || '');
    return url ? el('a', { className: 'ref', href: url, target: '_blank', rel: 'noopener', textContent: s.name }) : el('span', { className: 'ref-doc', textContent: s.name });
  }
  const noted = (s) => el('div', { className: 'src' }, sourceLine(s), s.note ? el('p', { textContent: s.note }) : '');
  function refsOf(keys) {
    const vars = keys.map((k) => cur.vars.find((v) => v.key === k)).filter(Boolean), own = vars.flatMap((v) => v.refs || []), seen = new Set(own.map((s) => s.url).filter(Boolean));
    return [...own.map(sourceLine), ...vars.filter((v) => REFS[v.key] && !seen.has(REFS[v.key][0]) && seen.add(REFS[v.key][0])).map((v) => refLink(v.key))];
  }
  function sourceButton(v, words) { // words: say it in full instead of the paperclip
    const n = (v.refs || []).length, bare = !words && !n && !REFS[v.key] && !ECON[v.id], pen = !words && (n || ECON[v.id]), b = el('button', { type: 'button', className: 'src-open' + (bare ? ' none' : pen ? ' pen' : '') }), text = pen ? 'เปลี่ยนหรือเพิ่มแหล่งอ้างอิง' : n ? 'แหล่งอ้างอิง (' + n + ')' : ECON[v.id] ? 'ดูแหล่งอ้างอิง' : REFS[v.key] ? 'ดูแหล่งอ้างอิง' : 'แนบแหล่งอ้างอิง';
    if (bare) { b.title = text; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.500 3.500 0 0 1 5 5l-8.500 8.500a1.800 1.800 0 0 1-2.500-2.500L14.500 7.500"/></svg>'; } else b.textContent = text;
    if (pen) { b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM13 7l4 4"/></svg>'; b.title = text; }   // the sources are already listed beside it
    b.dataset.src = v.id; b.setAttribute('aria-label', text + ' ของ ' + v.label);
    b.onclick = () => openSources(v.id);
    return b;
  }
  // The two economic criteria are not in cur.vars; their sources live in cur.econRefs.
  const ECON = { 'econ.rate': ['อัตราคิดลดทางสังคม', '%'], 'econ.scf': ['ตัวปรับค่าต้นทุน (SCF)', 'เท่า'] };
  const econItem = (id) => ({ id, key: id, label: ECON[id][0], unit: ECON[id][1], value: econ(id.slice(5)), refs: (cur.econRefs || {})[id] });
  const sourced = (id) => (ECON[id] ? econItem(id) : cur.vars.find((x) => x.id === id));
  function setRefs(id, list) {
    const at = ECON[id] ? (cur.econRefs = cur.econRefs || {}) : sourced(id), key = ECON[id] ? id : 'refs';
    if (list.length) at[key] = list; else delete at[key];
  }
  let srcId = null, editing = null;
  function editSource(s) {
    editing = s;
    $('srcText').value = s ? s.url || s.name : ''; $('srcNote').value = s ? s.note || '' : '';
    $('srcMode').textContent = s ? 'แก้ไข ' + s.name : 'แนบแหล่งของตัวเอง'; $('srcGo').textContent = s ? 'บันทึก' : 'แนบ';
    if (s) $('srcText').focus();
  }
  function drawSources() {
    const v = sourced(srcId), own = v.refs || [], ready = REFS[v.key];
    const keep = (list, text) => { setRefs(srcId, list); editSource(null); commit(); drawInputs(); refresh(); drawSources(); $('srcSay').textContent = text; };
    const add = (s) => keep([...own, s], 'แนบแล้ว');
    $('srcTitle').textContent = 'แหล่งอ้างอิงของ ' + v.label;
    $('srcNow').textContent = 'ในแผนใช้ ' + v.value + ' ' + (v.pct ? '%' : v.unit || '');
    $('srcOwn').replaceChildren(...(own.length ? [el('h3', { textContent: 'แนบไว้แล้ว' }), ...own.map((s) => {
      const b = el('button', { type: 'button', className: 'quiet', textContent: 'เอาออก' }); b.setAttribute('aria-label', 'เอา ' + s.name + ' ออก');
      b.onclick = () => keep(own.filter((x) => x !== s), 'เอาออกแล้ว');
      const edit = el('button', { type: 'button', className: 'quiet', textContent: 'แก้ไข', onclick: () => { $('srcSay').textContent = ''; editSource(s); } }); edit.setAttribute('aria-label', 'แก้ไข ' + s.name);
      return el('div', { className: 'src-row' }, noted(s), el('div', { className: 'src-do' }, edit, b));
    })] : []));
    const free = ready && !own.some((s) => s.url === ready[0]);
    $('srcReady').replaceChildren(...(free ? [el('h3', { textContent: 'แหล่งที่ใช้อ้างอิงได้' }), el('div', { className: 'src-row' }, noted({ url: ready[0], name: ready[1], note: ready[2] }),
      el('button', { type: 'button', textContent: 'แนบแหล่งนี้', onclick: () => add({ url: ready[0], name: ready[1], note: ready[2] }) }))] : []));
    $('srcForm').onsubmit = (e) => {
      e.preventDefault();
      const text = $('srcText').value.trim(), url = webUrl(text);
      if (!text) { $('srcSay').textContent = 'ใส่ลิงก์หรือชื่อเอกสารก่อน'; $('srcText').focus(); return; }
      const note = $('srcNote').value.trim(), was = editing;
      const next = { url, name: was && url && was.url === url ? was.name : url ? url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 60) : text, note };
      if (was) keep(own.map((x) => (x === was ? next : x)), 'แก้ไขแล้ว'); else add(next);
    };
  }
  function openSources(id) {
    srcId = id; $('srcSay').textContent = ''; editSource(null);
    drawSources(); $('dSrc').showModal();
  }
  $('dSrc').addEventListener('close', () => { const b = [...document.querySelectorAll('[data-src]')].find((x) => x.dataset.src === srcId && x.offsetParent); if (b) b.focus(); });
  function varCell(v) {
    const value = input('vars', v, 'value', '', ''), name = el('span', { className: 'with', textContent: v.label }), unitName = v.pct ? '%' : v.unit || '';
    name.dataset.nameOf = v.id;
    value.replaceChildren(name, ...value.children, el('span', { className: 'unit', textContent: unitName }));
    value.style.setProperty('--u', unitName.length);
    return el('div', { className: 'cell' }, value, el('div', { className: 'refs' }, ...(v.refs || []).map(noted), sourceButton(v)), fold(v.id, {}, el('summary', { textContent: 'ชื่อและหน่วย', tabIndex: -1 }), el('div', { className: 'own' },
      input('vars', v, 'label', 'ชื่อที่แสดง', ''), input('vars', v, 'key', 'ชื่อย่อสำหรับใช้ในสูตร', '', { autocapitalize: 'off', spellcheck: false }),
      choice('vars', v, 'unitKind', 'ชนิดของค่า', '', [['', v.unit && !v.pct ? v.unit : 'จำนวน'], ['%', '%']]), removeButton('vars', v))));
  }
  function lineItem(g, item) {
    const total = el('span', { className: 'mute' }), name = el('b', { textContent: item.name });
    const terms = el('span', { className: 'terms' }); terms.dataset.terms = item.id;
    total.dataset.total = item.id; name.dataset.nameOf = item.id;
    return fold(item.id, { className: raw.has(item.id) ? 'item raw' : 'item' }, el('summary', {}, name, total, el('i'), terms),
      ...fieldsFor(g, item).map(([title, fields]) => el('div', { className: 'part' }, el('h3', { textContent: title }), el('div', { className: 'fields' }, ...fields))),
      el('footer', {}, formulaButton(item), removeButton(g, item)));
  }

  // Harms to society are benefit lines with side 'loss'. Once there is one, every total is named as a net figure.
  const harms = () => (cur.benefits || []).filter((l) => l.side === 'loss'), socName = () => (harms().length ? 'ผลต่อสังคมสุทธิ' : 'ประโยชน์ต่อสังคม');
  const econ = (k) => { const v = (cur.econ || {})[k]; return v == null ? { rate: '7', scf: '0.7' }[k] : v; };
  // Browsers without field-sizing get the name's height, and its full width, from here.
  function sizeName() {
    if (CSS.supports('field-sizing', 'content')) return;
    const f = $('name'); f.style.flex = '1 1 auto'; f.style.height = 'auto'; f.style.height = f.scrollHeight + 2 + 'px';
  }
  function drawInputs() {
    $('name').value = cur.name; sizeName();
    $('f-years').value = cur.years;
    $('f-rate').value = cur.discountRate;
    $('f-notes').value = cur.notes || '';
    $('f-econ.rate').value = econ('rate');
    $('f-econ.scf').value = econ('scf');
    ['rate', 'scf'].forEach((k) => { const v = econItem('econ.' + k); $('src-' + k).replaceChildren(...(v.refs ? v.refs.map(noted) : [refLink(v.key)]), sourceButton(v)); });
    $('vars').replaceChildren(...varSets().map(([title, list]) => el('div', { className: 'set-of' }, el('h3', { textContent: title }), el('div', { className: 'cells' }, ...list.map(varCell)))));
    ['capex', 'revenue', 'opex', 'benefits'].forEach((g) => $(g).replaceChildren(...(cur[g] || []).filter((item) => item.side !== 'loss').map((item) => lineItem(g, item)))); $('losses').replaceChildren(...harms().map((item) => lineItem('benefits', item)));
  }

  $('names').onclick = () => {
    const show = $('names').getAttribute('aria-pressed') !== 'true';
    $('names').setAttribute('aria-pressed', String(show)); $('names').textContent = show ? 'ซ่อนชื่อและหน่วย' : 'แก้ชื่อและหน่วย';
    document.querySelectorAll('#vars details').forEach((d) => { d.open = show; });
  };

  const BLANK = {
    vars: () => ({ key: 'x' + (cur.vars.length + 1), label: 'สมมติฐานใหม่', value: '0', unit: '', pct: false }),
    capex: () => ({ name: 'เงินลงทุนใหม่', amount: '0', year: '0' }),
    revenue: () => ({ name: 'รายได้ใหม่', mode: 'unit', qty: '0', qtyUnit: 'หน่วย/ปี', qtyGrowth: '0', price: '0', priceGrowth: '0', start: '', end: '' }),
    benefits: () => ({ name: 'ผลประโยชน์ใหม่', mode: 'fixed', price: '0', priceGrowth: '0', start: '', end: '' }),
    losses: () => ({ name: 'ผลเสียใหม่', side: 'loss', mode: 'fixed', price: '0', priceGrowth: '0', start: '', end: '' }),
    opex: () => ({ name: 'ค่าใช้จ่ายใหม่', mode: 'fixed', price: '0', priceGrowth: '0', start: '', end: '' }),
  };
  document.querySelectorAll('[data-add]').forEach((b) => {
    b.onclick = () => {
      const g = b.dataset.add === 'losses' ? 'benefits' : b.dataset.add, item = Object.assign({ id: newId() }, BLANK[b.dataset.add]());
      while (g === 'vars' && cur.vars.some((v) => v.key === item.key)) item.key += '_';
      (cur[g] = cur[g] || []).push(item);
      opened.add(item.id);
      commit(); drawInputs(); refresh();
      $('f-' + g + '.' + item.id + '.' + (g === 'vars' ? 'label' : 'name')).select();
    };
  });

  function setPath(path, value) {
    const [group, id, key] = path.split('.');
    if (group === 'econ') { cur.econ = Object.assign({}, cur.econ, { [id]: value }); return false; }
    if (!key) { cur[group] = value; return false; }
    const item = (cur[group] || []).find((x) => x.id === id);
    if (!item) return false;
    if (key === 'unitKind') { item.pct = value === '%'; return true; }
    item[key] = value;
    if (key === 'mode') {
      if (value === 'link' && !item.linkId) { item.linkId = ''; item.qty = '1'; }
      if (value === 'unit' && !item.qty) { item.qty = '0'; item.qtyGrowth = item.qtyGrowth || '0'; }
      if (item.priceGrowth == null) item.priceGrowth = '0';
      return true;
    }
    return false;
  }
  // An assumption's unit list is '' or '%'; its stored form is the pct flag.
  const syncUnits = () => cur.vars.forEach((v) => { const s = $('f-vars.' + v.id + '.unitKind'); if (s) s.value = v.pct ? '%' : ''; });

  let keyBefore = null;
  $('lock').addEventListener('focusin', (e) => { keyBefore = /^vars\..*\.key$/.test(e.target.dataset.path || '') ? e.target.value : null; });
  $('lock').addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'name') { if (/[\r\n]/.test(t.value)) t.value = t.value.replace(/\s*[\r\n]+\s*/g, ' '); cur.name = t.value; sizeName(); }
    else if (!t.dataset.path || t.tagName === 'SELECT') return;
    else setPath(t.dataset.path, t.value);
    refresh(); saveSoon();
  });
  $('lock').addEventListener('change', (e) => {
    const t = e.target, path = t.dataset.path || '';
    if (t.tagName === 'SELECT' && path) {
      if (setPath(path, t.value)) { drawInputs(); syncUnits(); $('f-' + path).focus(); }
    }
    if (keyBefore && /\.key$/.test(path) && t.value !== keyBefore && !cur.vars.some((v) => v.key === keyBefore)) {
      // Formulas follow a renamed assumption.
      let n = 0;
      ['capex', 'revenue', 'opex', 'benefits'].forEach((g) => (cur[g] || []).forEach((l) => ['amount', 'year', 'qty', 'qtyMax', 'price', 'qtyGrowth', 'priceGrowth', 'start', 'end'].forEach((k) => {
        const s = E.renameIn(l[k], keyBefore, t.value); if (s !== l[k]) { l[k] = s; n++; }
      })));
      ['years', 'discountRate'].forEach((k) => { cur[k] = E.renameIn(cur[k], keyBefore, t.value); });
      keyBefore = t.value;
      if (n) { drawInputs(); syncUnits(); }
    }
    if (/revenue\..*\.(name|mode)$/.test(path)) { drawInputs(); syncUnits(); }
    commit(); refresh();
  });

  function commit() {
    const now = JSON.stringify(cur);
    if (now === last) return;
    undo.push(last);
    if (undo.length > 100) undo.shift();
    last = now;
    $('undo').disabled = false;
    saveSoon();
  }
  $('undo').onclick = () => {
    commit();
    if (!undo.length) return;
    last = undo.pop();
    cur = JSON.parse(last);
    drawAll(); saveSoon();
  };

  // The sensitivity section keeps its settings in cur.sens, so they are saved and undone with the project.
  // Two ways to judge a project: financial (NPV, FIRR) and economic (ENPV, EIRR). The choice is the reader's, not part of the project.
  let eco = false; try { eco = localStorage.getItem('feas:case') === 'econ'; } catch (e) { /* private browsing */ }
  const sens = FeasSens.mount({
    eco: () => eco,
    project: () => cur, result: () => result, unit: () => unit,
    span: (f, k) => { const a = amount(f, 1); return a && 'จาก ' + a + ' เป็น ' + amount(f, k) + amountUnit(f); },
    about: (f) => about(f),
    // Saved values are back in the boxes at the top: go there and say so.
    goTry: (c) => { const field = c && $('tray').querySelector('[data-key="' + c.key + '"]') || $('tray'); field.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' }); if (field.focus && matchMedia('(pointer:fine)').matches) field.focus({ preventScroll: true }); say('ใส่ค่าที่บันทึกไว้ในช่อง "ค่าใหม่" แล้ว ปรับต่อได้ แผนจริงไม่ถูกแก้'); },
    typed: () => saveSoon(), commit: () => { commit(); refresh(); }, say: (t) => say(t),
  });

  // ---------- financial or economic ----------
  // One sensitivity run seen through the chosen case; other is the rate of the case not chosen.
  const lens = (r) => (!r ? null : !eco ? { npv: r.npv, irr: r.irr, many: r.many, rate: r.rate, payback: r.payback, other: r.econ }
    : r.econ && { npv: r.econ.npv, irr: r.econ.irr, many: r.econ.many, rate: r.econRate / 100, payback: E.payback(r.econ.flows), other: r });
  const judge = () => (eco ? model.social : model.engine);
  // The project's result in the same shape for both cases, so that every screen reads it alike.
  function caseResult(r) {
    if (!r.ok || !eco) return r;
    const x = model.engine.run(model.base, []).result, e = x && x.econ; if (!e) return null;
    const rate = x.econRate / 100, discountFactor = r.years.map((t) => 1 / Math.pow(1 + rate, t)), pv = e.flows.map((v, t) => v * discountFactor[t]), running = (l) => { let s = 0; return l.map((v) => (s += v)); };
    const lines = FeasSens.benefits(cur).lines, name = (id) => ((cur.benefits || []).find((l) => l.id === id) || {}).name;
    return Object.assign({}, r, { npv: e.npv, irr: e.irr, irrs: e.many ? [0, 0] : [], discountRate: rate, payback: E.payback(e.flows), net: e.flows, benefits: e.benefits, discountFactor, pv, cumulative: running(e.flows), cumulativePv: running(pv),
      lines: r.lines.concat(Object.keys(lines).map((id) => ({ id, name: name(id), kind: 'benefit', values: lines[id] }))) });
  }
  function drawCase(r) {
    $('caseF').setAttribute('aria-pressed', String(!eco)); $('caseE').setAttribute('aria-pressed', String(eco));
    $('caseText').textContent = eco ? 'รวมผลประโยชน์ต่อสังคมด้วย' : 'เฉพาะรายได้และต้นทุนของโครงการ';
    document.body.dataset.case = eco ? 'eirr' : 'firr'; drawCaseNow();
    $('lensName').textContent = eco ? 'มุมมองเศรษฐศาสตร์ (EIRR)' : 'มุมมองการเงิน (FIRR)'; $('lensText').textContent = eco ? 'ดูว่าคุ้มต่อสังคมไหม นับประโยชน์ที่สังคมได้รับด้วย' : 'ดูว่าคุ้มเงินที่ลงทุนไหม นับเฉพาะเงินเข้าออกของโครงการ';
    const none = r.ok && !shown, some = !!(cur.benefits || []).length;
    document.body.classList.toggle('noecon', none);
    $('noEconText').textContent = some ? 'มีช่องในหมวดผลประโยชน์ทางเศรษฐกิจที่ต้องแก้ก่อน จึงจะคำนวณ EIRR ได้' : 'EIRR ต้องมีผลประโยชน์ต่อสังคมที่นอกเหนือจากรายได้ เช่น ลดมลพิษ หรือลดการนำเข้าน้ำมัน';
    $('noEconGo').textContent = some ? 'ไปแก้ผลประโยชน์' : 'ใส่ผลประโยชน์';
  }
  // On a phone the switch scrolls away with the page; the tab bar then says which view is on, and changes it.
  function drawCaseNow() {
    const b = $('caseNow'), name = (e) => (e ? 'เศรษฐศาสตร์ (EIRR)' : 'การเงิน (FIRR)');
    b.textContent = eco ? 'EIRR' : 'FIRR'; b.setAttribute('aria-label', 'กำลังดูมุมมอง' + name(eco) + ' กดเพื่อสลับเป็น' + name(!eco)); b.title = 'สลับเป็น' + name(!eco);
  }
  $('caseNow').onclick = () => setCase(!eco);
  new IntersectionObserver(([x]) => { $('caseNow').hidden = x.isIntersecting; }, { rootMargin: '-56px 0px 0px' }).observe($('caseBar'));
  const setCase = (on) => { eco = on; stopAt = null; trayKeys = ''; try { localStorage.setItem('feas:case', on ? 'econ' : 'fin'); } catch (e) { /* private browsing */ } refresh(); };
  $('caseF').onclick = () => setCase(false); $('caseE').onclick = () => setCase(true);
  $('noEconGo').onclick = () => { location.hash = 'benefit'; if (!(cur.benefits || []).length) document.querySelector('[data-add=benefits]').click(); };

  // ---------- results ----------
  // The two cases side by side, then every assumption they share. All figures come from the open project.
  function drawCompare(r) {
    const run = r.ok && (cur.benefits || []).length ? model.engine.run(model.base, []).result : null, e = run && run.econ;
    drawIrrs(r, run, e); drawAdds(r, run, e);
    $('compare').hidden = !e; if (!e) return;
    const big1 = (v) => { const b = model.base['vars:' + v.id], n = b == null ? NaN : b; return /^บาท/.test(v.unit || '') && Math.abs(n) >= 1e6 ? plain(n / 1e6) + ' ล้าน' + v.unit : (isFinite(n) ? plain(n) : v.value) + (v.pct ? '%' : v.unit ? ' ' + v.unit : ''); };
    const sets = varSets(), social = 'ผลประโยชน์ทางเศรษฐกิจ', pair = (a, b, help) => el('div', {}, el('dt', {}, a, help ? el('small', { textContent: help }) : ''), el('dd', { textContent: b }));
    const files = curId === SAMPLE ? ['Feas 50 hub_อัตรา.xlsx', 'Feas 50 hub_sen_eirr_อัตรา.xlsx'] : [];
    // The mascot holds a coin on the money card and a leaf on the society card, and looks worried when that case loses.
    const perch = (cls, good) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 130 105'); s.setAttribute('class', 'perch'); s.setAttribute('aria-hidden', 'true');
      s.innerHTML = '<svg x="-10" y="-30" width="150" height="124" viewBox="-10 -30 150 124" style="overflow:hidden"><use href="#' + (good ? 'palGood' : 'palWorry') + '" x="0" y="0" width="120" height="112"/></svg><g fill="#fff"><rect x="18" y="84" width="24" height="19" rx="9.500"/><rect x="78" y="84" width="24" height="19" rx="9.500"/></g><path d="M27 97v5M33 97v5M87 97v5M93 97v5" stroke-width="2"/>'
        + (cls === 'fin' ? '<circle cx="112" cy="80" r="15" fill="#ffc53d"/><path d="M112 72v16M106 76h8a4 4 0 0 1 0 8h-8" stroke-width="2.400"/>' : '<path d="M102 95c-6-22 8-34 27-33 1 19-8 33-27 33zM102 95l15-19" fill="#8fd19a"/>'); return s; };
    const card = (cls, title, asks, x, N, R, rate, rows, file) => el('article', { className: cls }, perch(cls, x.npv >= 0), el('h3', { textContent: title }), el('p', { className: 'mute', textContent: asks }),
      el('p', { className: 'duo-n' }, el('span', { textContent: N }), el('b', { textContent: money(x.npv) }), el('span', { textContent: unit.name })),
      el('dl', {}, pair(R, x.irr == null ? 'หาค่าไม่ได้' : pct(x.irr)), pair('ระยะเวลาคืนทุน', yearsText(x.payback)), pair('อัตราคิดลด', pct(rate)), ...rows.map((y) => pair(...y)), ...(file ? [pair('ที่มา', file)] : [])));
    $('duo').replaceChildren(
      card('fin', 'การเงิน', 'โครงการได้เงินคืนคุ้มไหม', r, 'NPV', 'FIRR', r.discountRate, [['ผลตอบแทนที่นับ', 'รายได้ของโครงการ']], files[0]),
      card('soc', 'เศรษฐศาสตร์', 'สังคมได้ประโยชน์คุ้มไหม', { npv: e.npv, irr: e.irr, payback: E.payback(e.flows) }, 'ENPV', 'EIRR', run.econRate / 100,
        [['ผลตอบแทนที่นับ', 'รายได้ของโครงการ' + cur.benefits.filter((l) => l.side !== 'loss').map((l) => ' และ' + l.name).join('')], ...(harms().length ? [['ผลเสียที่หัก', harms().map((l) => l.name).join(', ')]] : []), ...sets.filter(([k]) => k === social).flatMap(([, l]) => l).map((v) => [v.label.replace(/\s*\((?!Peak และ)[^)]*\)/g, ''), big1(v)])], files[1]));
    $('same').replaceChildren(...[['โครงการ', [['อายุโครงการ', cur.years + ' ปี']]], ...sets.filter(([k]) => k !== social).map(([k, l]) => [k, l.map((v) => [v.label, big1(v), /O&M/.test(v.label) && VAR_HELP[v.key]])])]
      .map(([k, l]) => el('section', {}, el('h4', { textContent: k }), el('dl', {}, ...l.map((y) => pair(...y))))));
  }

  // What FIRR and EIRR each ask, what goes into them, and the rate each has to beat, in this project's own numbers.
  function drawIrrs(r, run, e) {
    const gains = (cur.benefits || []).filter((l) => l.side !== 'loss').map((l) => l.name), bad = harms().map((l) => l.name);
    const say = (x, rate) => (!x || x.irr == null ? 'หาค่าไม่ได้' : pct(x.irr) + (x.npv >= 0 ? ' คุ้ม' : ' ไม่คุ้ม'));
    const row = (a, ...b) => el('div', {}, el('dt', { textContent: a }), el('dd', {}, ...b));
    const sum = (list) => list.map(([sign, text]) => el('span', { className: sign === '−' ? 'out' : 'in' }, el('i', { textContent: sign }), text));
    const money1 = [['+', 'รายได้'], ['−', 'เงินลงทุน'], ['−', 'ค่าใช้จ่าย']];
    $('irrs').replaceChildren(
      el('section', {}, el('h3', {}, 'FIRR ', el('small', { textContent: 'ด้านการเงิน' })), el('dl', {}, row('ดูว่า', 'เจ้าของโครงการได้เงินคืนคุ้มไหม'), row('คิดจาก', ...sum(money1)), row('ต้องไม่ต่ำกว่า', 'ต้นทุนเงิน (WACC) ' + pct(r.discountRate)), row('โครงการนี้ได้', el('b', { textContent: r.ok ? say(r) : '–' })))),
      el('section', {}, el('h3', {}, 'EIRR ', el('small', { textContent: 'ด้านเศรษฐศาสตร์' })), el('dl', {}, row('ดูว่า', 'สังคมได้ประโยชน์คุ้มไหม'), row('คิดจาก', ...sum([...money1, ['+', gains.length ? gains.join(', ') : 'ผลประโยชน์ต่อสังคม'], ['−', bad.length ? bad.join(', ') : 'ผลเสียต่อสังคม (ถ้ามี)']])), row('ต้องไม่ต่ำกว่า', 'อัตราคิดลดทางสังคม ' + (run ? pct(run.econRate / 100) : plain(+econ('rate')) + '%')), row('โครงการนี้ได้', e ? el('b', { textContent: say(e) }) : 'ยังไม่ได้ใส่ผลประโยชน์ต่อสังคม'))));
  }
  // In the economic view: what this case counts on top of the money, with its sign and size, and what else could be counted.
  function drawAdds(r, run, e) {
    $('adds').hidden = !(eco && e); if ($('adds').hidden) return;
    const lines = FeasSens.benefits(cur).lines, scope = run.scope || r.scope || {};
    const line = (l) => {
      const v = lines[l.id] || [], t = v.findIndex((x) => x), loss = l.side === 'loss'; let up = 0;
      try { up = String(l.priceGrowth || '').trim() ? E.rate(l.priceGrowth, scope) : 0; } catch (x) { /* the input page already says what is wrong */ }
      return el('li', { className: loss ? 'out' : 'in' }, el('i', { textContent: loss ? '−' : '+' }), el('div', {}, el('b', { textContent: l.name || 'ไม่มีชื่อ' }),
        el('span', { textContent: t < 0 ? 'ยังไม่มียอด' : money(Math.abs(v[t])) + ' ' + unit.name + ' ในปีที่ ' + t + (up ? ' แล้ว' + (up > 0 ? 'เพิ่ม' : 'ลด') + 'ปีละ ' + plain(+(Math.abs(up) * 100).toFixed(2)) + '%' : '') })));
    };
    const good = cur.benefits.filter((l) => l.side !== 'loss'), bad = harms(), none = (sign, text) => el('li', { className: 'none' }, el('i', { textContent: sign }), el('div', {}, el('span', { textContent: text })));
    $('addsNow').replaceChildren(...(good.length ? good.map(line) : [none('+', 'ยังไม่ได้ใส่ผลดีต่อสังคม')]), ...(bad.length ? bad.map(line) : [none('−', 'ยังไม่ได้ใส่ผลเสียต่อสังคม')]));
    // The same sum in one line beside the name of the view.
    const names = (list) => list.map((l) => l.name || 'ไม่มีชื่อ').join(' + ');
    $('lensText').textContent = 'ดูว่าคุ้มต่อสังคมไหม คิดเหมือนด้านการเงิน' + (good.length ? ' + ' + names(good) : '') + bad.map((l) => ' − ' + (l.name || 'ไม่มีชื่อ')).join('');
    $('addsRate').textContent = 'และคิดลดที่ ' + pct(run.econRate / 100) + ' แทน ' + pct(r.discountRate);
  }
  const VAR_HELP = {
    om_rate: 'O&M คือค่าดำเนินงานและบำรุงรักษา (Operation & Maintenance) เช่น ค่าตรวจเช็คและซ่อมเครื่องชาร์จ',
    om_growth: 'เผื่อค่าแรงและค่าอะไหล่ที่แพงขึ้น คิดเพิ่มจากปีก่อนหน้า',
  };
  const ROW_HELP = { 'ตัวคูณคิดลด': 'แปลงเงินปีนั้นเป็นค่าเงินวันนี้', 'มูลค่าปัจจุบัน': 'กระแสเงินสดสุทธิ × ตัวคูณ', 'มูลค่าปัจจุบันสะสม': 'ปีสุดท้ายคือ NPV' };
  const rowHelp = (name) => (ROW_HELP[name] || '').replace('NPV', eco ? 'ENPV' : 'NPV');
  function refresh() {
    result = E.calculate(cur);
    const r = result;
    if (r.ok) { unit = pickUnit(r); model = FeasSens.adapt(cur); model.settings.fixedEnd = !!(cur.sens && cur.sens.fixedEnd); }
    shown = caseResult(r); drawCase(r);
    const gains = FeasSens.benefits(cur);
    drawHints(r, gains.errors);
    $('undo').disabled = !undo.length && JSON.stringify(cur) === last;
    $('mini').textContent = r.ok ? (r.irr != null ? 'IRR ' + pct(r.irr) + '  ' : '') + 'NPV ' + money(r.npv) + ' ' + unit.name : 'มีช่องที่ต้องแก้';
    const p = $('problem');
    p.hidden = r.ok;
    $('lock').classList.toggle('broken', !r.ok); // figures and tables wait until every field can be read
    ['copyTable', 'csv', 'cashPdf'].forEach((k) => { $(k).disabled = !r.ok; });
    if (!r.ok) {
      const first = r.errors[0], target = $('f-' + first.path) || document.querySelector('[data-path="' + CSS.escape(first.path) + '"]');
      const [group, id] = first.path.split('.'), item = id && (cur[group] || []).find((x) => x.id === id);
      const where = item ? item.label || item.name : { years: 'อายุโครงการ', discountRate: 'อัตราคิดลด' }[group];
      const go = el('button', { textContent: 'ไปยังช่องที่ต้องแก้' });
      go.onclick = () => reveal(target);
      p.replaceChildren(el('p', { textContent: 'ต้องแก้ ' + r.errors.length + ' ช่องก่อนจึงจะคำนวณได้: ' + (where ? where + ' ' : '') + first.message }), ...(target ? [go] : []));
    }
    if (r.ok && shown) {
      const pvText = r.net.length > 4 ? [0, 1, 2].map(term).join(' + ') + ' + … + ' + term(r.net.length - 1) : r.net.map((_, t) => term(t)).join(' + ');
      $('formula').textContent = (eco ? 'ENPV = ' : 'NPV = ') + pvText + ' = ' + money(shown.npv) + ' ' + unit.name;
    } else $('formula').textContent = '';
    drawTotals(r, gains.lines); drawOverview(); if (shown) drawTable(shown); sens.update(); drawCompare(r); drawPicker();
  }
  const term = (t) => (t ? '(' + money(shown.net[t]) + ' ÷ ' + (1 + shown.discountRate).toFixed(4) + (t > 1 ? '^' + t : '') + ')' : '(' + money(shown.net[0]) + ')');

  const nameOf = (text) => { const v = cur.vars.find((x) => x.key === text.trim()); return v ? v.label + ' ' : ''; };
  // What yearly growth does to the amount, and what the ceiling means, in the item's own figures.
  function quantityHint(item, key, r) {
    const s = r.scope, unitName = String(item.qtyUnit || 'หน่วย').replace(/\/ปี$/, ''), say = (x) => (x >= 1e6 ? fmt(x / 1e6, 2) + ' ล้าน ' : plain(+x.toFixed(2)) + ' ') + unitName;
    const line = r.ok && r.lines.find((x) => x.id === item.id), q = (line && line.quantity) || [], t = q.findIndex((x) => x > 0);
    if (key === 'qtyGrowth') {
      const g = plain(+(E.rate(item.qtyGrowth, s) * 100).toFixed(4)) + '% ต่อปี';
      return '= ' + g + (t >= 0 && q[t + 1] > 0 ? ' เช่น จาก ' + say(q[t]) + ' ในปีที่ ' + t + ' เป็น ' + say(q[t + 1]) + ' ในปีที่ ' + (t + 1) : '');
    }
    const max = E.evaluate(item.qtyMax, s).value, last = q.reduce((k, x, i) => (x > 0 ? i : k), -1), hit = q.findIndex((x) => x > 0 && x >= max * (1 - 1e-9));
    const full = /(^|[^\w])UR_max([^\w]|$)/.test(item.qtyMax) && Number.isFinite(s.UR_max) ? ' ถ้าเครื่องชาร์จถูกใช้ ' + plain(+(s.UR_max * 100).toFixed(2)) + '% ของเวลา' : '';
    return '= ' + say(max) + full + ' ปริมาณจะโตได้ไม่เกินนี้' + (last < 0 ? '' : hit >= 0 ? ' ตามแผนถึงเพดานในปีที่ ' + hit : ' ตามแผนปีที่ ' + last + ' อยู่ที่ ' + say(q[last]) + ' จึงยังไม่ถึงเพดาน');
  }
  function drawHints(r, more) {
    const errs = Object.fromEntries([...more, ...r.errors].map((e) => [e.path, e.message]));
    document.querySelectorAll('#lock [data-path]').forEach((f) => {
      const hint = f.parentElement.querySelector('.hint');
      if (!hint) return;
      const path = f.dataset.path, err = errs[path];
      f.setAttribute('aria-invalid', String(!!err)); tie(f, hint);
      hint.className = err ? 'hint err' : 'hint';
      hint.textContent = err || '';
      if (err || f.tagName === 'SELECT' || !f.value.trim()) return;
      const [g, id, k] = path.split('.');
      const item = k ? cur[g].find((x) => x.id === id) : {};
      const key = k || g;
      if (!item || ['name', 'label', 'key', 'qtyUnit'].includes(key)) return;
      try {
        if (key === 'qtyGrowth' || key === 'qtyMax') { hint.textContent = quantityHint(item, key, r); return; }
        const v = E.evaluate(f.value, r.scope);
        if (!v.literal || /[^\d.,\s]/.test(f.value)) hint.textContent = nameOf(f.value) + '= ' + (isRate(item, key) ? plain(E.rate(f.value, r.scope) * 100) + '%' : plain(v.value));
        else if (v.value >= 1e6 && (/^บาท/.test(item.unit || '') || key === 'amount')) hint.textContent = 'เท่ากับ ' + plain(v.value / 1e6) + ' ล้านบาท';
      } catch (e) { /* the engine already reports it */ }
    });
    document.querySelectorAll('#lock .reads').forEach((box) => {
      const f = box.querySelector('input'), [, text, says] = box.querySelector('.words').children, hint = box.querySelector('.hint');
      box.classList.toggle('typed', !usedIn(f.value).length); text.textContent = inWords(f.value);
      says.textContent = hint.classList.contains('err') ? '' : hint.textContent.replace(nameOf(f.value), '');
    });
  }

  // The assumptions behind the numbers a line shows, by the names used in the assumptions group.
  function basisOf(item) {
    const sold = item.mode === 'link' ? cur.revenue.find((x) => x.id === item.linkId) : null;
    const days = item.mode === 'unit' ? usedIn(item.qty).filter((v) => /^(workdays|holidays|peak_share)$/.test(v.key)) : [];
    return [...new Set([...days, ...usedIn(item.price), ...usedIn(item.mode === 'unit' ? item.qtyGrowth : sold ? sold.qtyGrowth : ''), ...usedIn(item.priceGrowth)])];
  }
  const basisRow = (v, s) => {
    const n = s[v.key], value = !Number.isFinite(n) ? '' : v.pct ? plain(+(n * 100).toFixed(4)) + '%' : plain(n) + (v.unit ? ' ' + v.unit : '');
    return el('span', { textContent: (v.label || v.key) + ' ' + value });
  };
  // Under each income and cost: when it happens and what its first year is worked out from.
  function termsOf(item, r) {
    const line = r.ok && r.lines.find((x) => x.id === item.id), t = line ? line.values.findIndex((x) => x) : -1;
    if (t < 0) return line ? [['เงื่อนไข', 'แผนใส่ไว้ 0 บาท ผลลัพธ์จึงยังไม่รวมรายการนี้']] : [];
    const s = r.scope || {}, blank = (x) => !String(x == null ? '' : x).trim(), rate = (x) => (blank(x) ? 0 : E.rate(x, s)), num2 = (x) => plain(+x.toFixed(2)), out = [];
    const sold = item.mode === 'link' ? cur.revenue.find((x) => x.id === item.linkId) : item, qty = String((sold && sold.qty) || '').replace(/\s/g, ''), has = (k) => new RegExp('(^|[^\\w])' + k + '([^\\w]|$)').test(qty) && Number.isFinite(s[k]);
    const first = line.values[t], link = item.mode === 'link', byUnit = item.mode === 'unit' || link, price = byUnit ? E.evaluate(item.price, s).value : 0, n = price ? first / price : 0;
    const amount = (n >= 1e6 ? fmt(n / 1e6, 2) + ' ล้าน' : num2(n)) + ' ' + String((sold && sold.qtyUnit) || 'หน่วย').replace(/\/ปี$/, ''), total = ' = ' + money(first) + ' ' + unit.name;
    const work = has('workdays') && has('peak_share'), rest = !work && has('holidays'), off = qty.includes('1-peak_share');
    if (work) out.push(['ช่วงเวลา', 'จันทร์ถึงศุกร์ ' + (off ? '22.00–09.00' : '09.00–22.00') + ' น.']);
    if (rest) out.push(['ช่วงเวลา', 'เสาร์ อาทิตย์ และวันหยุดราชการ ตลอดวัน']);
    // A cost that follows a sale does not repeat the days and the share already shown under that sale.
    if (!link && work) out.push(['จำนวนวัน', num2(s.workdays) + ' วันต่อปี ไม่นับเสาร์ อาทิตย์ และวันหยุดราชการ']);
    if (!link && rest) out.push(['จำนวนวัน', num2(s.holidays) + ' วันต่อปี']);
    if (!link && work && n) out.push(['ไฟที่ขาย', amount + ' ในปีที่ ' + t + ' (แผนให้ช่วงนี้ขายได้ ' + num2((off ? 1 - s.peak_share : s.peak_share) * 100) + '% ของไฟที่ขายในวันทำงาน)']);
    else if (!link && rest && n) out.push(['ไฟที่ขาย', amount + ' ในปีที่ ' + t]);
    if (item.mode === 'pctCapex') out.push(['วิธีคิดปีที่ ' + t, 'เงินลงทุน ' + money(r.capexTotal) + ' ' + unit.name + ' × ' + num2(rate(item.price) * 100) + '%' + total]);
    if (n) out.push(['วิธีคิดปีที่ ' + t, amount + ' × ' + (link ? (work || rest ? 'ค่าไฟ' : 'ต้นทุน') : cur.opex.includes(item) ? 'ราคา' : 'ราคาขาย') + 'หน่วยละ ' + fmt(price, 2) + ' บาท' + total]);
    if (link && /^\s*power_base\s*\+\s*Ft\s*$/.test(item.price)) out.push(['ค่าไฟหน่วยละ', 'ค่าไฟฐาน ' + plain(s.power_base) + ' + ค่า Ft ' + plain(s.Ft) + ' บาท' + (cur.opex.filter((x) => x.mode === 'link').every((x) => x.price === item.price) ? ' เท่ากันทุกช่วงเวลา' : '')]);
    const up = (what, x) => what + (x > 0 ? 'เพิ่ม' : 'ลด') + 'ปีละ ' + num2(Math.abs(x) * 100) + '%';
    const grow = [[work || rest ? (link ? 'ไฟที่ซื้อ' : 'ไฟที่ขาย') : 'ปริมาณ', item.mode === 'unit' ? rate(item.qtyGrowth) : link && sold ? rate(sold.qtyGrowth) : 0], [byUnit ? (link && (work || rest) ? 'ค่าไฟ' : cur.opex.includes(item) ? 'ราคา' : 'ราคาขาย') : 'ยอด', rate(item.priceGrowth)]].filter(([, x]) => x);
    if (grow.length && line.values.length > t + 1) out.push(['ปีต่อไป', grow.map(([what, x]) => up(what, x)).join(' และ')]);
    return out;
  }
  function drawTotals(r, gains) {
    document.querySelectorAll('[data-terms]').forEach((n) => {
      const g = ['revenue', 'opex'].find((k) => cur[k].some((x) => x.id === n.dataset.terms)); let rows = [];
      if (g) try { rows = termsOf(cur[g].find((x) => x.id === n.dataset.terms), r); } catch (e) { /* the engine already reports it */ }
      const item = g && cur[g].find((x) => x.id === n.dataset.terms), basis = rows.length ? basisOf(item) : [];
      n.replaceChildren(...rows.map(([label, text]) => el('span', {}, el('span', { textContent: label + ' ' }), el('span', { textContent: text }))),
        ...(basis.length ? [el('span', {}, el('span', { textContent: 'สมมติฐานที่ใช้ ' }), el('span', { className: 'bases' }, ...basis.map((v) => basisRow(v, r.scope || {}))))] : []));
    });
    document.querySelectorAll('[data-name-of]').forEach((n) => { const x = ['vars', 'capex', 'revenue', 'opex', 'benefits'].flatMap((g) => cur[g] || []).find((y) => y.id === n.dataset.nameOf); if (x) n.textContent = x.label || x.name || 'ไม่มีชื่อ'; });
    document.querySelectorAll('#jump a').forEach((a) => {
      const s = $(a.hash.slice(1)), bad = !!s.querySelector('[aria-invalid=true]'), pal = s.querySelector('.helper');
      a.classList.toggle('bad', bad);
      if (pal) { pal.querySelector('use').setAttribute('href', bad ? '#palWorry' : '#palGood'); pal.querySelector('span').hidden = !bad; }
    });
    document.querySelectorAll('[data-total]').forEach((n) => {
      const l = r.ok && r.lines.find((x) => x.id === n.dataset.total), values = l ? l.values : gains[n.dataset.total];
      if (!values) { n.textContent = ''; return; }
      const t = values.findIndex((x) => x !== 0);
      n.textContent = t < 0 ? 'ยังไม่มียอด' : 'ปีที่ ' + t + ': ' + money(values[t]) + ' ' + unit.name;
    });
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    [['tCapex', 'capex'], ['tRevenue', 'revenue'], ['tOpex', 'opex']].forEach(([id, k]) => {
      $(id).textContent = r.ok ? 'รวมตลอดโครงการ ' + money(sum(r[k])) + ' ' + unit.name : '';
    });
    const all = Object.values(gains);
    $('tBenefits').textContent = all.length ? (harms().length ? 'สุทธิตลอดโครงการ ' : 'รวมตลอดโครงการ ') + money(sum(all.map(sum))) + ' ' + unit.name : '';
  }

  function tableRows(r) {
    const neg = (a) => a.map((x) => (x ? -x : 0));
    const of = (k) => r.lines.filter((l) => l.kind === k);
    return [
      ...of('revenue').map((l) => [l.name, l.values]), ['รวมรายได้', r.revenue, 1],
      ...of('opex').map((l) => [l.name, neg(l.values)]), ['รวมค่าใช้จ่าย', neg(r.opex), 1],
      ['EBITDA', r.revenue.map((x, t) => x - r.opex[t]), 1],
      ['เงินลงทุน', neg(r.capex)], ...of('benefit').map((l) => [l.name, l.values]), ...(r.benefits ? [[harms().length ? 'รวมผลต่อสังคมสุทธิ' : 'รวมผลประโยชน์ทางเศรษฐกิจ', r.benefits, 1]] : []), [r.benefits ? 'กระแสเงินสดสุทธิ รวมผล' + (harms().length ? 'ต่อสังคม' : 'ประโยชน์') : 'กระแสเงินสดสุทธิ', r.net, 1], ['กระแสเงินสดสะสม', r.cumulative],
      ['ตัวคูณคิดลด', r.discountFactor, 0, 1], ['มูลค่าปัจจุบัน', r.pv], ['มูลค่าปัจจุบันสะสม', r.cumulativePv, 1],
    ];
  }
  function drawTable(r) {
    $('cashUnit').textContent = r.ok ? 'หน่วย: ' + unit.name + ' ค่าติดลบคือเงินจ่ายออก' : 'แก้ช่องที่ผิดก่อน ตารางจึงจะแสดง';
    if (!r.ok) { $('table').replaceChildren(); return; }
    const head = el('tr', {}, el('th', { className: 'name', scope: 'col', textContent: 'ปีที่' }), ...r.years.map((t) => el('th', { scope: 'col', textContent: t })));
    $('table').replaceChildren(el('thead', {}, head), el('tbody', {}, ...tableRows(r).map(([name, values, sum, factor]) =>
      el('tr', { className: sum ? 'sum' : '' }, el('th', { className: 'name', scope: 'row' }, name, ROW_HELP[name] ? el('small', { textContent: rowHelp(name) }) : ''), ...values.map((x) => { const none = !factor && Math.abs(x) < 0.5 * unit.div / 10 ** unit.d; return el('td', { className: x < 0 && !none ? 'neg' : '', textContent: factor ? x.toFixed(4) : none ? '–' : money(x) }); })))));
  }

  // Whether every year fits decides how the table scrolls, and whether the reader is told that it does.
  const fitCash = () => {
    const box = $('cashBox'), seen = box.clientWidth > 0, fits = seen && $('table').offsetWidth <= box.clientWidth + 1; // hidden counts as not fitting, so opening the page never widens it
    box.classList.toggle('fits', fits); $('cashHint').hidden = fits || !seen;
    if (fits) box.removeAttribute('tabindex'); else box.tabIndex = 0;
  };
  const cashSize = new ResizeObserver(fitCash); cashSize.observe($('cashBox')); cashSize.observe($('table'));

  // ---------- overview ----------
  // The changeable values live in cur.sens.changes, as the sensitivity section keeps them, so saved cases can be loaded here.
  const money2 = (k) => (k === 'capex' ? result.capexTotal : (result[k].find((x) => x) || 0)) / unit.div;
  const changesNow = () => (cur.sens ? cur.sens.changes : []);
  const HEADS = { cost: 'ต้นทุน', income: 'รายได้และการใช้งาน', gain: 'ผลประโยชน์ต่อสังคม', other: 'อื่น ๆ' };
  const uses = (text, v) => String(text == null ? '' : text).split(/[^\p{L}\p{M}\p{N}_]+/u).includes(v.key);
  function headOf(f) {
    const [kind, id] = f.key.split(':');
    if (kind === 'group') return id === 'cost' ? 'cost' : 'income';
    if (kind === 'scale') return id === 'revenue' ? 'income' : 'cost';
    if (kind === 'econ') return 'other';
    if (kind !== 'vars') return 'other';
    const v = cur.vars.find((x) => x.id === id), hit = (list, keys) => (list || []).some((l) => keys.some((k) => uses(l[k], v)));
    return hit(cur.revenue, ['qty', 'price', 'qtyGrowth', 'priceGrowth', 'qtyMax']) ? 'income' : hit(cur.capex, ['amount']) || hit(cur.opex, ['qty', 'price', 'qtyGrowth', 'priceGrowth']) ? 'cost' : hit(cur.benefits, ['qty', 'price', 'qtyGrowth', 'priceGrowth']) ? 'gain' : 'other';
  }
  function trayRows() {
    const m = model, has = (k) => m.base[k] !== undefined && m.factors.some((f) => f.key === k);
    const direct = (list, k) => cur.vars.filter((v) => (list || []).some((l) => String(l[k]).trim() === v.key)).map((v) => 'vars:' + v.id);
    const first = [...m.ask, 'group:cost', 'scale:capex', ...(cur.vars.length ? ['group:price', ...direct(cur.revenue, 'price')] : ['scale:revenue', 'scale:opex']), ...(eco ? [...direct(cur.benefits, 'price'), 'econ:sdr'] : ['discountRate'])];
    const moved = changesNow().filter((c) => !c.item && has(c.key) && value(c.key) !== m.base[c.key]).map((c) => c.key);
    const all = [...new Set([...first, ...((cur.sens && cur.sens.rows) || []), ...moved])].filter(has).map((k) => m.factors.find((f) => f.key === k));
    return Object.keys(HEADS).flatMap((h) => all.filter((f) => headOf(f) === h));
  }
  function value(key) {
    const c = changesNow().find((x) => x.key === key);
    if (!c || c.value == null) return model.base[key];
    const r = model.engine.apply(model.base, [c]).inputs[key];
    return r === undefined ? model.base[key] : r;
  }
  // Totals are kept as a share of the plan (100) but shown as money.
  const total = (f) => (/^scale:/.test(f.key) ? f.key.slice(6) : null);
  const grouped = (f) => !!f.parts; // several prices moved together: shown as a percent change from the plan
  const many = (f) => (/^บาท/.test(f.unit) && Math.abs(model.base[f.key]) >= 1e6 ? 1e6 : 1); // large baht amounts are typed in millions
  const toShow = (f, x) => (total(f) ? money2(total(f)) * x / 100 : grouped(f) ? x - 100 : x / many(f));
  const nameOfRow = (f) => ({ 'scale:capex': 'เงินลงทุนรวม', 'scale:revenue': 'รายได้ปีแรก', 'scale:opex': 'ค่าใช้จ่ายปีแรก' }[f.key] || f.name);
  const unitOfRow = (f) => (total(f) ? unit.name : grouped(f) ? '% จากแผน' : many(f) > 1 ? 'ล้าน' + f.unit : f.unit);
  // The real amounts behind a percentage: a variable at k times its plan, without and with its unit. Empty for a line that only has a share.
  const amount = (f, k) => {
    const say = (v) => plain(+v.toFixed(Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 4));
    if (f.parts) { const l = f.parts.map((x) => model.base[x] * k); return f.key === 'group:cost' ? say(l.reduce((a, b) => a + b, 0)) : l.map(say).join(' และ '); }
    return /^(line|econ:scf|delay)/.test(f.key) || !model.base[f.key] ? '' : say(toShow(f, model.base[f.key] * k));
  };
  // One small line under a name in the lists: what it is, and what the plan uses.
  const MEANS = { hubs: 'สถานีที่จะเปิดทั้งหมด', chargers: 'แต่ละ Hub มีเครื่องชาร์จกี่เครื่อง', hours: 'รถหนึ่งคันชาร์จนานเท่าไร', kWh: 'รถหนึ่งคันชาร์จไฟเท่าไร', UR_max: 'เครื่องชาร์จถูกใช้งานได้มากที่สุดเท่าไร',
    workdays: 'จันทร์ถึงศุกร์ ไม่นับวันหยุดราชการ', holidays: 'เสาร์ อาทิตย์ และวันหยุดราชการ', ev_growth: 'รถมาชาร์จมากขึ้นปีละเท่าไร' };
  const about = (f) => { const v = varOf(f), a = amount(f, 1); return a || (v && MEANS[v.key]) ? el('small', {}, ((v && MEANS[v.key]) || '') + ' ', el('span', { className: 'whole', textContent: a && 'ตามแผน ' + a + amountUnit(f) })) : ''; };
  const listed = (f, name) => { const t = about(f); return el('option', { value: f.key }, el('span', {}, name + ' ', t)); };
  const amountUnit = (f) => { const u = f.parts ? model.factors.find((x) => x.key === f.parts[0]).unit : unitOfRow(f); return (u === '%' ? '%' : ' ' + u) + (/^scale:(revenue|opex)$/.test(f.key) ? ' (ปีแรก)' : ''); };
  function typedValue(f, text) {
    const typed = Number(String(text).replace(/[,%\s]/g, '').replace('−', '-')), blank = !String(text).trim(), whole = total(f) ? money2(total(f)) : 0;
    return blank ? model.base[f.key] : total(f) ? typed / whole * 100 : grouped(f) ? 100 + typed : typed * many(f);
  }
  // Why a typed trial value cannot be used; empty when it can.
  function whyNot(f, text) {
    const x = typedValue(f, text);
    if (!Number.isFinite(x)) return 'กรอกเป็นตัวเลข';
    if (f.integer && !Number.isInteger(x)) return 'กรอกจำนวนเต็ม';
    if ((f.min == null || x >= f.min) && (f.max == null || x <= f.max)) return '';
    if (grouped(f)) return 'ลดได้ไม่เกิน 100%';
    return f.max == null ? (f.min ? 'ต้องไม่น้อยกว่า ' + plain(f.min) : 'ต้องไม่ติดลบ') : 'กรอกได้ตั้งแต่ ' + plain(f.min) + ' ถึง ' + plain(f.max);
  }
  // A variable at k times its plan, rounded the same way wherever a limit is shown.
  // way: 1 rounds up, -1 rounds down, so a limit is never printed on the wrong side of the point where the answer turns.
  const near = (v, way) => { const a = Math.abs(v), k = a >= 100 ? 1 : a >= 10 ? 10 : a >= 1 ? 100 : 1000; if (way) v = (way > 0 ? Math.ceil(v * k - 1e-7) : Math.floor(v * k + 1e-7)) / k; return a >= 100 ? fmt(v, 0) : a >= 10 ? fmt(v, 1) : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: a >= 1 ? 2 : 3 }); };
  const atShare = (f, k, way) => { if (!grouped(f)) return near(toShow(f, model.base[f.key] * k), way); const l = f.parts.map((x) => model.base[x] * k); return f.key === 'group:cost' ? near(l.reduce((s, x) => s + x, 0), way) : l.map((x) => near(x, way)).join(' และ '); };
  function setValue(f, text) {
    const x = typedValue(f, text);
    if (whyNot(f, text)) return false;
    if (!cur.sens) cur.sens = FeasSens.defaults(model);
    const list = cur.sens.changes, c = list.find((q) => q.key === f.key) || list[list.push({ key: f.key }) - 1];
    Object.assign(c, changeTo(f, x));
    return true;
  }
  const changeTo = (f, x) => (f.modes.includes('set') ? { mode: 'set', value: x } : { mode: 'pct', value: +(x / model.base[f.key] * 100 - 100).toFixed(9) });
  const isNew = () => changesNow().some((c) => c.item || (model.base[c.key] !== undefined && value(c.key) !== model.base[c.key]));

  function drawOverview() {
    if (!shown) return; // the economic case waits for benefits
    if (result.ok) drawTray();
    $('tray').hidden = $('trayAdd').hidden = !result.ok;
    drawSummary(); drawAnswer(); drawChart();
  }
  const varOf = (f) => cur.vars.find((v) => 'vars:' + v.id === f.key);
  function drawTray() {
    const rows = trayRows(), items = changesNow().filter((c) => c.item), key = JSON.stringify([curId, rows.map((f) => [f.key, f.name, f.unit, ((varOf(f) || {}).refs || []).length]), items.length]);
    if (key !== trayKeys) {
      trayKeys = key;
      $('tray').tBodies[0].replaceChildren(...rows.flatMap((f, i) => {
        const field = el('input', { id: 't-' + i, inputMode: 'decimal', autocomplete: 'off' });
        field.setAttribute('aria-label', 'ค่าใหม่ของ ' + nameOfRow(f)); field.dataset.key = f.key;
        const head = headOf(f), top = !i || headOf(rows[i - 1]) !== head ? [el('tr', { className: 'head2' }, el('th', { colSpan: 4, scope: 'colgroup', textContent: HEADS[head] }))] : [];
        return [...top, el('tr', {}, el('td', {}, el('span', { textContent: nameOfRow(f) }), f.parts ? el('small', { className: 'joint', textContent: (f.key === 'group:price' ? 'ปรับราคา ' : 'ปรับ ') + f.parts.map((k) => nameOfRow(model.factors.find((x) => x.key === k)).replace(/\s*\((?!Peak และ)[^)]*\)/g, '').replace(/^ราคาขาย(ช่วง)?\s*/, '')).join(' และ ') + ' พร้อมกัน เช่น -5 คือลด 5%' }) : '', varOf(f) ? sourceButton(varOf(f), true) : '', el('span', { className: 'hint' })), el('td'), el('td', {}, field), el('td', { className: 'u', textContent: unitOfRow(f) }))];
      }), ...items.map((c) => el('tr', { className: 'new' }, el('td', { textContent: 'รายการพิเศษ: ' + (c.name || '') }), el('td'), el('td', {}, el('button', { className: 'quiet', textContent: 'ลบ', onclick: () => { cur.sens.changes = cur.sens.changes.filter((x) => x !== c); commit(); refresh(); } })), el('td'))));
      const used = rows.map((f) => f.key), named = rows.map(nameOfRow), group = (label, test) => { const l = model.factors.filter((f) => test(f) && !used.includes(f.key) && !named.includes(nameOfRow(f))); return l.length ? [Object.assign(el('optgroup', {}, ...l.map((f) => listed(f, nameOfRow(f)))), { label })] : []; };
      $('trayAdd').replaceChildren(el('option', { value: '', textContent: '+ เพิ่มตัวแปรอื่น', hidden: true }), ...group('ตัวแปร', (f) => f.group === 'vars'), ...group('ยอดรวม', (f) => f.group === 'scale'), ...group('เวลา', (f) => f.group === 'other'), ...group('เศรษฐศาสตร์ (EIRR)', (f) => /^econ:/.test(f.key)));
    }
    rows.forEach((f, i) => {
      const field = $('t-' + i), tr = field.closest('tr'), now = value(f.key);
      tr.cells[1].replaceChildren(plain(+toShow(f, model.base[f.key]).toFixed(4)), el('span', { className: 'mu', textContent: (unitOfRow(f) === '%' ? '\u00a0' : ' ') + unitOfRow(f) }));
      if (document.activeElement !== field || !tr.classList.contains('typing')) { field.value = plain(+toShow(f, now).toFixed(4)); mark2(tr, field, ''); }
      tr.classList.toggle('new', now !== model.base[f.key]);
    });
  }
  function mark2(tr, field, text) { field.setAttribute('aria-invalid', String(!!text)); const h = tr.querySelector('.hint'); tie(field, h); h.textContent = text; h.className = text ? 'hint err' : 'hint'; }
  $('tray').addEventListener('input', (e) => {
    const f = model.factors.find((x) => x.key === e.target.dataset.key), tr = e.target.closest('tr');
    tr.classList.add('typing');
    const ok = setValue(f, e.target.value);
    mark2(tr, e.target, whyNot(f, e.target.value));
    if (!ok) setValue(f, ''); // back to the plan, never to the half-typed number before the mistake
    tr.classList.toggle('new', value(f.key) !== model.base[f.key]); saveSoon(); drawAnswer();
  });
  $('tray').addEventListener('focusout', (e) => { const tr = e.target.closest('tr'); if (tr && tr.classList.contains('typing')) { tr.classList.remove('typing'); const bad = e.target.getAttribute('aria-invalid') === 'true'; setTimeout(() => { if (result.ok) { drawTray(); if (bad) drawAnswer(); } }); } });
  $('tray').addEventListener('focusin', (e) => { if (e.target.select) e.target.select(); });
  $('tray').addEventListener('keydown', (e) => { // Enter goes down a row, as in a spreadsheet
    if (e.key !== 'Enter' || !e.target.dataset.key) return;
    e.preventDefault(); const all = [...$('tray').querySelectorAll('input')], next = all[(all.indexOf(e.target) + (e.shiftKey ? all.length - 1 : 1)) % all.length]; next.focus();
  });
  $('trayAdd').onchange = (e) => {
    const key = e.target.value; if (!key) return;
    if (!cur.sens) cur.sens = FeasSens.defaults(model);
    cur.sens.rows = [...(cur.sens.rows || []), key];
    drawTray(); const f = $('tray').querySelector('[data-key="' + CSS.escape(key) + '"]'); if (f) f.focus();
  };

  // ---------- summary for a decision maker ----------
  // ---------- what a charging-station plan usually leaves out ----------
  // Each case is an example, worked on this project's own yearly figures and never written to the plan.
  function advise(r) {
    const s = r.scope || {}, has = (k) => Object.hasOwn(s, k) && Number.isFinite(s[k]), linked = new Set((cur.opex || []).filter((l) => l.mode === 'link').map((l) => l.id));
    const ys = r.years, n = ys.length - 1, zero = ys.map(() => 0), power = r.lines.filter((l) => l.kind === 'opex' && linked.has(l.id)).reduce((sum, l) => sum.map((x, t) => x + l.values[t]), zero);
    if (!has('UR') || !has('hubs') || !has('chargers') || !power.some((x) => x) || n < 3) return null;
    const cap = has('UR_max') ? s.UR_max : 1, grow = has('ev_growth') ? s.ev_growth : 0, ur = ys.map((t) => (t ? Math.min(cap, s.UR * (1 + grow) ** (t - 1)) : 0)), up = has('price_growth') ? s.price_growth : 0;
    const one = ys.map(() => 1), swap = Math.max(1, Math.round(n * 0.7)), top = 0.6, base = { e: one, p: one, w: 1, fee: 0, x: zero };
    const npvOf = (list) => {
      const c = list.reduce((c, m) => ({ e: m.e ? c.e.map((x, t) => x * m.e[t]) : c.e, p: m.p ? c.p.map((x, t) => x * m.p[t]) : c.p, w: c.w * (m.w || 1), fee: c.fee + (m.fee || 0), x: m.x ? c.x.map((v, t) => v + m.x[t]) : c.x }), base);
      return r.npv + ys.reduce((sum, t) => sum + r.discountFactor[t] * (r.revenue[t] * (c.e[t] * c.p[t] * (1 - c.fee) - 1) - power[t] * (c.e[t] * c.w - 1) + (r.benefits ? r.benefits[t] * (c.e[t] - 1) : 0) - c.x[t]), 0);
    };
    const flex = has('power_base') && s.power_base > 2.9162 ? (2.9162 + (has('Ft') ? s.Ft : 0)) / (s.power_base + (has('Ft') ? s.Ft : 0)) : null;
    const risks = [
      up > 0 && { name: 'ราคาขายที่ปรับขึ้นไม่ได้', why: 'คู่แข่งเพิ่มขึ้นและราคาอาจถูกกำกับ แต่แผนให้ราคาขึ้นทุกปี', test: 'ราคาขายคงที่ตลอดโครงการ แต่ค่าไฟยังขึ้นตามแผน', do: { p: ys.map((t) => (t ? (1 + up) ** (1 - t) : 1)) } },
      { name: 'ช่วงเริ่มเปิดที่คนยังใช้น้อย', why: 'สถานีใหม่ต้องใช้เวลาสร้างฐานลูกค้า แต่แผนให้ใช้งานเต็มค่าตั้งแต่ปีแรก', test: 'ปีแรกขายได้ 50% ของแผน ปีที่สอง 75%', do: { e: ys.map((t) => (t === 1 ? 0.5 : t === 2 ? 0.75 : 1)) } },
      ur[n] > top && { name: 'เพดานการใช้งานจริง', why: 'รถมาชาร์จกระจุกบางช่วง พอใช้งานสูงมากจะเกิดคิวและลูกค้าไปที่อื่น', test: 'UR ไม่เกิน 60% แม้ความต้องการโตต่อ', do: { e: ur.map((x) => (x > top ? top / x : 1)) } },
      { name: 'ไฟที่สูญเสียในเครื่องชาร์จ', why: 'ไฟที่ซื้อเข้ามากกว่าไฟที่ขายได้ เพราะเสียไปตอนแปลงไฟและระบบระบายความร้อน', test: 'ขายได้ 95 หน่วยจากไฟที่ซื้อ 100 หน่วย', do: { w: 1 / 0.95 } },
      { name: 'เปลี่ยนชิ้นส่วนหลักกลางโครงการ', why: 'โมดูลจ่ายไฟ สายและหัวชาร์จเสื่อมก่อนครบอายุโครงการ O&M มักไม่ครอบคลุม', test: 'จ่ายเพิ่ม 15% ของเงินลงทุนในปีที่ ' + swap, do: { x: ys.map((t) => (t === swap ? r.capexTotal * 0.15 : 0)) } },
      !(has('land_lease') && s.land_lease > 0) && { name: 'ค่าเช่าที่ดิน', why: 'แผนใส่ไว้ 0 บาท ถ้าไม่ใช่พื้นที่ของตัวเองจะมีรายจ่ายนี้ทุกปี', test: 'Hub ละ 20,000 บาทต่อเดือน', do: { x: ys.map((t) => (t ? s.hubs * 240000 : 0)) } },
      { name: 'ค่าธรรมเนียมรับเงินและแพลตฟอร์ม', why: 'บัตร QR แอป และการเชื่อมกับเครือข่ายอื่นมักหักจากยอดขาย', test: 'ถูกหัก 3% ของรายได้', do: { fee: 0.03 } },
      { name: 'เครื่องเสียและไฟดับ', why: 'เครื่องที่ใช้ไม่ได้คือรายได้ที่หายไป ควรกำหนดเป้าความพร้อมใช้งานในสัญญาซ่อม', test: 'ใช้งานได้จริง 97% ของเวลา', do: { e: ys.map((t) => (t ? 0.97 : 1)) } },
    ].filter(Boolean).map((x) => ({ ...x, npv: npvOf([x.do]) })).sort((x, y) => x.npv - y.npv);
    const gain = flex && { name: 'อัตราค่าไฟ Low Priority', why: 'อัตราสำหรับสถานีชาร์จ แลกกับการยอมให้การไฟฟ้าลดกำลังไฟได้เมื่อระบบตึงตัว', test: 'ใช้ 2.9162 บาท/kWh แทน ' + plain(+s.power_base.toFixed(4)) + ' บาท/kWh', npv: npvOf([{ w: flex }]) };
    return { risks, gain, all: npvOf(risks.map((x) => x.do)), ur0: s.UR, ur: ur[n], n };
  }
  function drawAdvice(r, a) {
    $('advice').hidden = !a; if (!a) return;
    $('adviceCount').textContent = 'ดูทั้ง ' + a.risks.length + ' เรื่อง ว่าแต่ละเรื่องเสียเงินเท่าไร' + (a.gain ? ' และวิธีลดค่าไฟ' : '');
    const NPV = eco ? 'ENPV' : 'NPV', link = (text, href) => el('a', { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' }), d = (x) => (x < r.npv ? 'ลดลง ' : 'เพิ่มขึ้น ') + money(Math.abs(x - r.npv));
    const US = 0.16, busy = a.ur0 > 0.17, grows = a.ur > a.ur0 + 1e-9, hours = (u) => fmt(u * 24, 1) + ' ชั่วโมง';
    const cell = (label, u) => el('div', {}, el('dt', { textContent: label }), el('dd', {}, 'วันละ ' + hours(u), el('small', { textContent: 'UR ' + fmt(u * 100, u === US ? 0 : 1) + '%' })));
    $('adviceLead').replaceChildren(el('b', { textContent: 'เช็คข้อนี้ก่อน: จะมีรถมาชาร์จมากพอตามแผนไหม' }),
      el('p', { textContent: 'แผนให้เครื่องชาร์จแต่ละเครื่องมีรถชาร์จอยู่นานเท่านี้' }),
      el('dl', {}, cell(grows ? 'ปีแรก' : 'ทุกปี', a.ur0), ...(grows ? [cell('ปีที่ ' + a.n, a.ur)] : []), ...(busy ? [cell('เฉลี่ยในสหรัฐฯ ปี 2025', US)] : [])),
      el('p', {}, busy ? 'แผนสูงกว่าค่าเฉลี่ยของเครื่องชาร์จเร็วสาธารณะในสหรัฐฯ ราว ' + fmt(a.ur0 / US, 1) + ' เท่าตั้งแต่ปีแรก ไทยอาจต่างออกไป ให้ดูข้อมูลจริงของสถานีที่เปิดอยู่ก่อน ถ้ารถมาน้อยกว่าแผน รายได้จะลดตาม' : 'ให้ดูข้อมูลจริงของสถานีที่เปิดอยู่ก่อน ถ้ารถมาน้อยกว่าแผน รายได้จะลดตาม',
        ...(busy ? [el('br'), link('ที่มา: Paren ผ่าน EVChargingStations', 'https://evchargingstations.com/chargingnews/parens-2025-state-of-the-us-dc-fast-charging-industry-report/')] : [])));
    const row = (x, more) => el('tr', {}, el('th', { scope: 'row', textContent: x.name }), ...[['ทำไมต้องคิด', [x.why, ...(more || [])]], ['ลองสมมติว่า', [x.test]], [NPV + ' จะเหลือ', [el('b', { className: x.npv < 0 ? 'low' : '', textContent: money(x.npv) }), el('small', { textContent: d(x.npv) })]]].map(([label, kids]) => { const td = el('td', {}, ...kids); td.dataset.label = label; return td; }));
    $('adviceNpv').replaceChildren(NPV + ' จะเหลือ ', el('span', { textContent: '(' + unit.name + ')', style: 'white-space:nowrap' }));
    $('adviceRows').replaceChildren(...a.risks.map((x) => row(x)), ...(a.gain ? [row(a.gain, [' ', link('ดูเงื่อนไขของ PEA', 'https://peavoltaev.pea.co.th/low-priority/')])] : []));
  }

  // ---------- how each headline figure is worked out ----------
  const howButton = (tool) => { const b = el('button', { type: 'button', className: 'how', textContent: 'ดูวิธีคำนวณ', onclick: () => explain(tool) }); b.setAttribute('aria-label', 'ดูวิธีคำนวณ ' + tool); b.setAttribute('aria-haspopup', 'dialog'); return b; };
  function explain(tool) {
    const r = shown; if (!r || !r.ok) return;
    const NPV = eco ? 'ENPV' : 'NPV', RATE = eco ? 'EIRR' : 'FIRR', WACC = eco ? 'อัตราคิดลดทางสังคม' : 'ต้นทุนเงิน (WACC)', n = r.years.length - 1, d = r.discountFactor, i = pct(r.discountRate), u = ' ' + unit.name;
    const sum = (l) => l.reduce((s, x) => s + x, 0), off = (l) => l.map((x, t) => x * d[t]), sup = (x) => el('sup', { textContent: x }), f4 = (x) => x.toFixed(4), minus = (x) => (x < 0 ? '(' + money(x) + ')' : money(x));
    const h = (x) => el('h3', { textContent: x }), p = (...x) => el('p', {}, ...x), formula = (...x) => el('p', { className: 'formula' }, ...x), step = (text, ...sums) => el('li', {}, text, ...sums.map((s) => el('b', {}, ...[].concat(s))));
    const terms = (...rows) => el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));
    const cell = (x) => (typeof x === 'number' ? el('td', { className: x < 0 && money(x) !== money(0) ? 'neg' : '', textContent: money(x) }) : el('td', { textContent: x }));
    const table = (name, heads, rows, foot, hit) => {
      const box = el('div', { className: 'scroll', tabIndex: 0 }, el('p', { className: 'unit', textContent: 'หน่วย: ' + unit.name }), el('table', {}, el('thead', {}, el('tr', {}, ...heads.map((x) => el('th', { scope: 'col', textContent: x })))),
        el('tbody', {}, ...rows.map(([a, ...x], t) => el('tr', { className: t === hit ? 'hit' : '' }, el('th', { scope: 'row', textContent: a }), ...x.map(cell)))),
        ...(foot ? [el('tfoot', {}, el('tr', {}, el('th', { scope: 'row', textContent: foot[0] }), ...foot.slice(1).map(cell)))] : [])));
      box.setAttribute('role', 'region'); box.setAttribute('aria-label', name); return box;
    };
    const flowName = 'เงินสดสุทธิ' + (eco ? 'รวม' + socName() : ''), flowIs = (eco ? 'รายได้ + ' + socName() : 'รายได้') + ' − ค่าใช้จ่าย − เงินลงทุน', k = Math.min(1, n);
    const ledger = (...rows) => el('dl', { className: 'ledger' }, ...rows.filter(Boolean).map(([a, x]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: x }))));
    const shownSum = [r.revenue[k], r.benefits ? r.benefits[k] : 0, -r.opex[k], -r.capex[k]].reduce((s, x) => s + Number(money(x).replace(/,/g, '')), 0), rounded = Math.abs(shownSum - Number(money(r.net[k]).replace(/,/g, ''))) > 1e-6;
    const factorNote = (rate, last) => p('ตัวคูณคิดลด บอกว่าเงิน 1 บาทของปีนั้นมีค่ากี่บาทในวันนี้ ยิ่งไกลยิ่งน้อย เพราะเงินที่มีวันนี้เอาไปลงทุนให้งอกได้ปีละ ' + pct(rate) + ' เช่น ปีที่ ' + n + ' ตัวคูณคือ ' + f4(last) + ' แปลว่าเงิน 1 บาทที่จะได้ในปีที่ ' + n + ' มีค่าเท่ากับ ' + fmt(last, 2) + ' บาทในวันนี้');
    // The same sum as a sheet: figures at full precision and live formulas, ready to paste at A1.
    const N = n + 2, num = (x) => String(+(x / unit.div).toPrecision(15)), rate = +(r.discountRate * 100).toFixed(6) + '%';
    const excel = (heads, row, ...results) => {
      const said = el('span', { className: 'mute' }), b = el('button', { type: 'button', textContent: 'คัดลอกตารางพร้อมสูตร', onclick: async () => {
        const text = [heads, ...r.years.map((t) => row(t, t + 2)), [], ...results].map((x) => x.join('\t')).join('\n');
        try { await navigator.clipboard.writeText(text); said.textContent = 'คัดลอกแล้ว เปิดชีตเปล่า คลิกช่อง A1 แล้ววาง'; } catch (e) { said.textContent = 'เบราว์เซอร์ไม่อนุญาตให้คัดลอก'; }
      } });
      said.setAttribute('role', 'status');
      return [h('คำนวณเองใน Excel'), p('คอลัมน์ ' + heads.map((x, k) => 'ABCDE'[k] + ' คือ' + x).join(', ') + ' เริ่มข้อมูลปีที่ 0 ที่แถว 2'),
        el('dl', { className: 'cells2' }, ...results.map(([a, x]) => el('div', {}, el('dt', { textContent: a }), el('dd', {}, el('code', { textContent: x }))))), el('div', { className: 'copy' }, b, said)];
    };
    let out;
    if (tool === 'NPV' || tool === 'ENPV') out = [
      h('คืออะไร'), p('กำไรทั้งโครงการเมื่อคิดเป็นเงินวันนี้ คือ' + (eco ? 'ประโยชน์' : 'เงิน') + 'ที่จะได้ทุกปีหลังปรับเป็นค่าเงินวันนี้ หักด้วยเงินที่ต้องจ่ายทั้งหมด'),
      h('สูตร'), formula(NPV + ' = เงินที่เหลือของทุกปี คิดเป็นเงินวันนี้ แล้วบวกกัน'),
      terms(['คิดเป็นเงินวันนี้', 'เงินสดสุทธิของปีนั้น × ตัวคูณคิดลด'], ['เงินสดสุทธิ', flowIs], ['ตัวคูณคิดลด', '1 ÷ (1 + ' + i + ') ยกกำลังเลขปี โดย ' + i + ' คือ' + WACC]),
      h('คำนวณทีละขั้น'), el('ol', {},
        el('li', {}, 'ดูก่อนว่าแต่ละปีเหลือเงินเท่าไร เรียกว่าเงินสดสุทธิ ตัวอย่างของปีที่ ' + k,
          ledger(['รายได้', money(r.revenue[k])], r.benefits && ['บวก ' + socName(), money(r.benefits[k])], ['หัก ค่าใช้จ่าย', money(-r.opex[k])], r.capex[k] && ['หัก เงินลงทุน', money(-r.capex[k])], ['เหลือเงินสดสุทธิ' + (rounded ? ' (คิดจากค่าเต็มก่อนปัดเศษ)' : ''), money(r.net[k])])),
        step('หาว่าเงิน 1 บาทของปีที่ ' + k + ' มีค่ากี่บาทในวันนี้ เรียกว่าตัวคูณคิดลด', ['1 ÷ (1 + ' + i + ')', sup(k), ' = ' + f4(d[k]) + ' บาท']),
        step('คูณกัน จะได้ว่าเงินที่เหลือในปีที่ ' + k + ' มีค่าเท่าไรในวันนี้', 'เงินสดสุทธิ ' + minus(r.net[k]) + ' × ตัวคูณคิดลด ' + f4(d[k]) + ' = ' + money(r.pv[k]) + u),
        step('ทำแบบนี้ให้ครบทุกปีตามตารางด้านล่าง แล้วบวกช่องขวาสุดเข้าด้วยกัน', NPV + ' = ' + money(r.npv) + u)),
      factorNote(r.discountRate, d[n]),
      table('มูลค่าปัจจุบันรายปี', ['ปีที่', 'เงินสดสุทธิ', 'ตัวคูณคิดลด', 'คิดเป็นเงินวันนี้'], r.years.map((t) => [t, r.net[t], f4(d[t]), r.pv[t]]), ['รวม', sum(r.net), '', r.npv]),
      ...excel(['ปีที่', 'เงินสดสุทธิ', 'ตัวคูณคิดลด', 'คิดเป็นเงินวันนี้'], (t, R) => [t, num(r.net[t]), '=1/(1+' + rate + ')^A' + R, '=B' + R + '*C' + R], [NPV, '=SUM(D2:D' + N + ')'], ['ตรวจด้วยฟังก์ชัน NPV', '=NPV(' + rate + ',B3:B' + N + ')+B2']),
      h('สรุป'), p(r.npv >= 0 ? NPV + ' ไม่ติดลบ แปลว่าโครงการให้ผลตอบแทนถึง ' + i + ' ต่อปีตามเกณฑ์แล้ว และยังเหลืออีก ' + money(r.npv) + u + ' จึงถือว่าคุ้ม' : NPV + ' ติดลบ แปลว่าผลตอบแทนยังไม่ถึง ' + i + ' ต่อปีตามเกณฑ์ ยังขาดอีก ' + money(-r.npv) + u + ' จึงถือว่ายังไม่คุ้ม'),
    ];
    else if (tool === 'FIRR' || tool === 'EIRR') {
      const x = r.irr, all = E.irrs(r.net), rates = x == null ? [0, r.discountRate, 0.1, 0.2] : [0, r.discountRate, x, Math.ceil(x * 100 + 3) / 100], tries = [...new Set(rates)].sort((a, b) => a - b), gap = x == null ? 0 : (x - r.discountRate) * 100;
      out = [
        h('คืออะไร'), p('อัตราผลตอบแทนเฉลี่ยต่อปีของโครงการ คืออัตราคิดลดที่ทำให้ ' + NPV + ' เท่ากับ 0 พอดี'),
        h('สูตร'), formula(RATE + ' = อัตราคิดลดที่ใส่แล้วทำให้ ' + NPV + ' = 0'),
        terms([NPV, 'เงินสดสุทธิทุกปีคิดเป็นเงินวันนี้ แล้วบวกกัน'], ['เงินสดสุทธิ', flowIs]),
        h('คำนวณทีละขั้น'), el('ol', {},
          step('ใช้เงินสดสุทธิรายปีชุดเดียวกับ ' + NPV),
          step('ย้ายข้างสมการหาคำตอบตรง ๆ ไม่ได้ จึงลองอัตราคิดลดหลายค่า แล้วบีบช่วงให้แคบลงจน ' + NPV + ' เป็น 0 หลักการเดียวกับสูตร IRR ใน Excel'),
          ...(x == null ? [] : [step('อัตราที่ทำให้ ' + NPV + ' เป็น 0', RATE + ' = ' + pct(x))])),
        table('ลองอัตราคิดลด', ['อัตราคิดลดที่ลอง', NPV], tries.map((q) => [pct(q) + (q === x ? ' = ' + RATE : q === r.discountRate ? (eco ? ' (เกณฑ์)' : ' (WACC)') : ''), E.npv(q, r.net)]), null, tries.indexOf(x)),
        ...(x == null ? [] : [h('ตรวจคำตอบ'), p('ใช้ ' + pct(x) + ' คิดลดเงินทุกปี ผลรวมต้องเป็น 0'),
          table('ตรวจคำตอบรายปี', ['ปีที่', 'เงินสดสุทธิ', 'ตัวคูณคิดลดที่ ' + pct(x), 'คิดเป็นเงินวันนี้'], r.years.map((t) => [t, r.net[t], f4(1 / (1 + x) ** t), r.net[t] / (1 + x) ** t]), ['รวม', sum(r.net), '', E.npv(x, r.net)]),
          ...excel(['ปีที่', 'เงินสดสุทธิ'], (t) => [t, num(r.net[t])], [RATE, '=IRR(B2:B' + N + ')'])]),
        h('สรุป'), p(x == null ? (all.length > 1 ? 'เงินสดสุทธิสลับบวกลบหลายครั้ง จึงมีคำตอบได้หลายค่า คือ ' + all.map(pct).join(', ') + ' ให้ใช้ ' + NPV + ' ตัดสินแทน' : 'ไม่มีอัตราใดที่ทำให้ ' + NPV + ' เป็น 0 ให้ใช้ ' + NPV + ' ตัดสินแทน')
          : Math.abs(gap) < 0.005 ? RATE + ' เท่ากับ' + WACC + ' ' + i + ' พอดี โครงการเสมอตัว' : RATE + ' ' + (gap > 0 ? 'สูงกว่า' : 'ต่ำกว่า') + WACC + ' ' + i + ' อยู่ ' + fmt(Math.abs(gap), 2) + ' จุด จึงถือว่า' + (gap > 0 ? 'คุ้ม' : 'ยังไม่คุ้ม')),
      ];
    } else if (tool === 'ระยะเวลาคืนทุน') {
      const c = r.cumulative, at = r.payback, y = at == null ? -1 : Math.ceil(at - 1e-9), later = E.payback(r.pv), end = c[n];
      out = [
        h('คืออะไร'), p('จำนวนปีนับจากปีที่ลงทุน (Payback) จนเงินที่ได้สะสมกลับมาเท่ากับเงินที่จ่ายไป ยังไม่คิดว่าค่าเงินลดลงตามเวลา'),
        h('สูตร'), formula('ระยะเวลาคืนทุน = ปีสุดท้ายที่ยอดสะสมยังติดลบ + (ยอดที่ยังขาด ÷ เงินสดสุทธิของปีถัดไป)'),
        terms(['ยอดสะสม', 'เงินสดสุทธิบวกต่อกันมาตั้งแต่ปีที่ 0'], ['เงินสดสุทธิ', flowIs]),
        h('คำนวณทีละขั้น'), ...(at == null ? [p(end < 0 ? 'เมื่อครบ ' + n + ' ปี ยอดสะสมยังติดลบ ' + money(-end) + u + ' จึงไม่คืนทุนภายในอายุโครงการ' : 'ยอดสะสมไม่เคยติดลบ จึงไม่มีช่วงที่ต้องรอคืนทุน')] : [el('ol', {},
          step('บวกเงินสดสุทธิสะสมไปทีละปี จนยอดเปลี่ยนจากลบเป็นบวก ซึ่งเกิดในปีที่ ' + y),
          step('สิ้นปีที่ ' + (y - 1) + ' ยังขาดอยู่', money(-c[y - 1]) + u),
          step('ปีที่ ' + y + ' ได้เงินสดสุทธิ ' + money(r.net[y]) + u + ' จึงใช้เวลาอีกเพียงบางส่วนของปี', 'เงินที่ยังขาด ' + money(-c[y - 1]) + ' ÷ เงินที่ได้ทั้งปี ' + money(r.net[y]) + ' = ' + fmt(-c[y - 1] / r.net[y], 2) + ' ปี'),
          step('รวมกัน', (y - 1) + ' + ' + fmt(-c[y - 1] / r.net[y], 2) + ' = ' + fmt(at, 2) + ' ปี หรือประมาณ ' + yearsText(at)))]),
        table('ยอดสะสมรายปี', ['ปีที่', 'เงินสดสุทธิ', 'ยอดสะสม', 'สะสมหลังคิดลด'], r.years.map((t) => [t, r.net[t], c[t], r.cumulativePv[t]]), null, y),
        ...(at == null ? [] : excel(['ปีที่', 'เงินสดสุทธิ', 'ยอดสะสม'], (t, R) => [t, num(r.net[t]), '=SUM(B$2:B' + R + ')'], ['ระยะเวลาคืนทุน (ปี)', '=A' + (y + 1) + '+(-C' + (y + 1) + '/B' + (y + 2) + ')'])),
        h('สรุป'), p(at == null ? 'ระยะเวลาคืนทุนใช้ตัดสินโครงการนี้ไม่ได้ ให้ดู ' + NPV + ' ประกอบ' : 'คืนทุนใน ' + yearsText(at) + ' จากอายุโครงการ ' + n + ' ปี โดยถือว่าเงินเข้าสม่ำเสมอตลอดทั้งปี'),
        p(later == null ? 'ถ้าคิดค่าเงินที่ลดลงตามเวลาด้วยอัตรา ' + i + ' จะไม่คืนทุนภายในอายุโครงการ' : 'ถ้าคิดค่าเงินที่ลดลงตามเวลาด้วยอัตรา ' + i + ' จะคืนทุนใน ' + yearsText(later) + ' ดูได้จากช่องสะสมหลังคิดลด'),
      ];
    } else {
      const inc = off(r.revenue), soc = r.benefits ? off(r.benefits) : null, run = off(r.opex), cap = off(r.capex), good = soc ? inc.map((x, t) => x + soc[t]) : inc, cost = run.map((x, t) => x + cap[t]), B = sum(good), C = sum(cost), q = B / C, gain = eco ? 'ประโยชน์' : 'รายได้';
      out = [
        h('คืออะไร'), p('จ่ายไป 1 บาท ได้' + gain + 'กลับมากี่บาท โดยคิดทั้งสองฝั่งเป็นเงินวันนี้'),
        h('สูตร'), formula('B/C Ratio = มูลค่าปัจจุบันของ' + gain + 'ทั้งหมด ÷ มูลค่าปัจจุบันของรายจ่ายทั้งหมด'),
        terms([gain, eco ? 'รายได้ + ' + socName() : 'รายได้ของโครงการ'], ['รายจ่าย', 'เงินลงทุน + ค่าใช้จ่ายทุกปี'], ['คิดลดที่', WACC + ' ' + i]),
        h('คำนวณทีละขั้น'), el('ol', {},
          step('คูณ' + gain + 'แต่ละปีด้วยตัวคูณคิดลด แล้วรวมทุกปี', ...(soc ? ['รายได้ ' + money(sum(inc)) + ' + ' + socName() + ' ' + money(sum(soc)) + ' = ' + money(B) + u] : [money(B) + u])),
          step('ทำแบบเดียวกันกับรายจ่าย', 'เงินลงทุน ' + money(sum(cap)) + ' + ค่าใช้จ่าย ' + money(sum(run)) + ' = ' + money(C) + u),
          step('หารกัน', gain + ' ' + money(B) + ' ÷ รายจ่าย ' + money(C) + ' = ' + fmt(q, 2) + ' เท่า')),
        factorNote(r.discountRate, d[n]),
        table('มูลค่าปัจจุบันของ' + gain + 'และรายจ่าย', ['ปีที่', 'ตัวคูณคิดลด', gain + ' (เงินวันนี้)', 'รายจ่าย (เงินวันนี้)'], r.years.map((t) => [t, f4(d[t]), good[t], cost[t]]), ['รวม', '', B, C]),
        ...excel(['ปีที่', gain, 'รายจ่าย', 'ตัวคูณคิดลด'], (t, R) => [t, num(r.revenue[t] + (r.benefits ? r.benefits[t] : 0)), num(r.opex[t] + r.capex[t]), '=1/(1+' + rate + ')^A' + R], ['B/C Ratio', '=SUMPRODUCT(B2:B' + N + ',D2:D' + N + ')/SUMPRODUCT(C2:C' + N + ',D2:D' + N + ')']),
        h('สรุป'), p('จ่าย 1 บาท ได้' + gain + 'กลับมา ' + fmt(q, 2) + ' บาท ' + (q >= 1 ? 'ไม่ต่ำกว่า 1 เท่า จึงถือว่าคุ้ม' : 'ต่ำกว่า 1 เท่า จึงถือว่ายังไม่คุ้ม')),
        p('ตรวจคำตอบ: ' + money(B) + ' − ' + money(C) + ' = ' + money(B - C) + ' ซึ่งตรงกับ ' + NPV),
      ];
    }
    $('howTitle').textContent = tool + ' คำนวณอย่างไร';
    $('howBody').replaceChildren(...out, el('p', { className: 'mute', textContent: 'ตัวเลขที่แสดงปัดเศษแล้ว แต่คำนวณด้วยค่าเต็ม ผลบวกจึงอาจต่างกันที่ทศนิยมตัวท้าย', style: 'margin-top:22px' }));
    $('dHow').showModal(); $('dHow').scrollTop = 0;
  }
  $('dHow').onclick = (e) => { if (e.target === $('dHow')) $('dHow').close(); };   // a press on the backdrop

  // The character: its face follows the result, and it moves once when the face changes or it is pressed.
  function react(use) {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const sad = use.getAttribute('href') === '#palWorry';
    use.parentNode.animate({ transform: sad ? ['none', 'translateX(-5px) rotate(-4deg)', 'translateX(5px) rotate(4deg)', 'translateX(-4px) rotate(-3deg)', 'none'] : ['none', 'scale(1.08,.9)', 'translateY(-16px) scale(.96,1.06)', 'scale(1.06,.94)', 'none'] }, { duration: 620, easing: 'ease-out' });
  }
  function setFace(use, id) { if (use.getAttribute('href') === '#' + id) return; use.setAttribute('href', '#' + id); react(use); }
  $('notesPal').parentNode.onclick = () => react($('notesPal'));

  function drawSummary() {
    const r = shown, li = (cls, ...kids) => el('li', { className: cls }, ...kids), span = (t) => el('span', { textContent: t });
    ['marks', 'risks', 'proof', 'prose'].forEach((k) => $(k).replaceChildren());
    $('sumTitle').className = r.ok && r.npv >= 0 ? '' : 'low';
    $('copyProse').disabled = !r.ok;
    $('remarks').hidden = !r.ok; $('gains').hidden = !(r.ok && eco && r.benefits);
    if (!r.ok) { $('sumTitle').textContent = 'ยังสรุปไม่ได้'; $('sumText').textContent = 'แก้ช่องที่แจ้งไว้ด้านบนก่อน ผลจึงจะแสดง'; return; }
    const good = r.npv >= 0, life = r.years.length - 1, big = (x) => (unit.div > 1 ? money(x) + ' ล้านบาท' : money(x) + ' บาท'), whole = (x) => (unit.div > 1 ? plain(+(x / unit.div).toFixed(2)) + ' ล้านบาท' : big(x));
    // The verdict, then why: each figure is headed by the reason it gives for or against.
    const worth = (l) => l.reduce((s, x, t) => s + x * r.discountFactor[t], 0), ratio = (worth(r.revenue) + (r.benefits ? worth(r.benefits) : 0)) / (worth(r.opex) + worth(r.capex)); // each view holds only its own figures
    const RATE = eco ? 'EIRR' : 'FIRR', NPV = eco ? 'ENPV' : 'NPV', high = r.irr != null && r.irr >= r.discountRate;
    const why = (tool, text, reason, ok, small) => li(ok ? '' : 'low', span(tool), el('b', {}, text, ...(small ? [el('small', { textContent: small })] : [])), span(reason), howButton(tool));
    const rateWhy = (ok, social, x) => (ok ? 'สูงกว่า' : 'ต่ำกว่า') + (social ? 'เกณฑ์ทางสังคม ' : 'ต้นทุนเงิน (WACC) ') + pct(x);
    $('sumTitle').replaceChildren(...(eco ? (good ? 'คุ้มค่าต่อสังคม ถ้าเป็นไปตามแผน' : 'ยังไม่คุ้มค่าต่อสังคม ตามแผนนี้') : good ? 'น่าลงทุน ถ้าเป็นไปตามแผน' : 'ยังไม่น่าลงทุน ตามแผนนี้').split(' ').flatMap((t, n) => [n ? ' ' : '', el('span', { textContent: t, style: 'display:inline-block' })]));
    $('sumText').textContent = 'เพราะลงทุน ' + whole(r.capexTotal) + ' ดำเนินงาน ' + life + ' ปี แล้วได้' + (eco ? 'ประโยชน์' : 'เงิน') + 'กลับมา' + (good ? 'มากกว่า' : 'น้อยกว่า') + 'ที่ลงทุน ' + big(Math.abs(r.npv)) + ' เมื่อคิดเป็นเงินวันนี้';
    $('marks').append(why(NPV, money(r.npv), good ? 'ได้คืนมากกว่าที่ลงทุน' : 'ได้คืนน้อยกว่าที่ลงทุน', good, unit.name),
      r.irr != null ? why(RATE, pct(r.irr), rateWhy(high, eco, r.discountRate), high) : li('', span(RATE), el('b', { textContent: r.irrs.length ? 'หลายค่า' : 'ไม่มี' }), span('ใช้ ' + NPV + ' ตัดสินแทน')),
      why('ระยะเวลาคืนทุน', yearsText(r.payback), (r.payback != null ? 'คืนทุนก่อนครบอายุโครงการ ' : 'ไม่คืนทุนภายในอายุโครงการ ') + life + ' ปี', r.payback != null),
      ...(Number.isFinite(ratio) ? [why('B/C Ratio', fmt(ratio, 2) + ' เท่า', 'จ่าย 1 บาท ได้' + (eco ? 'ประโยชน์' : '') + 'กลับมา ' + fmt(ratio, 2) + ' บาท', ratio >= 1)] : []));
    // Only in the economic case: how much of the value is the project's own cash and how much is benefit to society.
    if (eco && r.benefits) {
      const soc = worth(r.benefits), names = (cur.benefits || []).map((l) => l.name);
      $('gainOwn').textContent = money(r.npv - soc); $('gainSoc').textContent = money(Math.abs(soc)); $('gainSoc').parentNode.previousElementSibling.textContent = soc < 0 ? '−' : '+'; $('gainAll').textContent = money(r.npv);
      $('gainName').textContent = names.length === 1 ? names[0] : socName() + ' ' + names.length + ' รายการ';
      $('gainNote').textContent = 'หน่วย: ' + unit.name + ' เป็นเงินวันนี้ คิดลดที่ ' + pct(r.discountRate) + ' ทุกตัว';
    }
    const byKey = (key) => { const v = cur.vars.find((x) => x.key === key); return v && 'vars:' + v.id; };
    // How far each main variable can move before the answer flips; the closest ones are the risks.
    const priced = cur.vars.filter((v) => cur.revenue.some((l) => String(l.price).trim() === v.key)).map((v) => 'vars:' + v.id);
    const parts = model.factors.filter((f) => f.parts).flatMap((f) => f.parts);
    const keys = [...new Set(['group:price', 'group:cost', ...[...model.ask, ...priced].filter((k) => !parts.includes(k)), 'scale:capex', ...(cur.vars.length ? [] : ['scale:revenue', 'scale:opex']), ...(eco ? (cur.benefits || []).map((l) => { const v = cur.vars.find((x) => x.key === String(l.price).trim()); return v ? 'vars:' + v.id : 'line:' + l.id; }) : [])])];
    const list = keys.map((k) => ({ f: model.factors.find((f) => f.key === k), p: model.base[k] ? judge().switching(model.base, k) : null })).filter((x) => x.f && x.p != null && Math.abs(x.p) <= 100 && !x.f.range).sort((a, b) => Math.abs(a.p) - Math.abs(b.p)).slice(0, 3);
    $('riskTitle').textContent = good ? 'โครงการยังคุ้มอยู่ ตราบใดที่' : 'โครงการจะคุ้ม ถ้าทำได้ข้อใดข้อหนึ่ง';
    const partsText = (f) => f.parts.map((k) => plain(model.base[k])).join(f.key === 'group:cost' ? ' + ' : ' และ ') + ' ' + model.factors.find((x) => x.key === f.parts[0]).unit;
    // Each margin is one stretch of line, all on the same scale: from the plan to the point where the answer flips.
    const at = (f, k, way) => { const u = grouped(f) ? model.factors.find((x) => x.key === f.parts[0]).unit : unitOfRow(f); return atShare(f, k, way) + (u === '%' ? '%' : ' ' + u); };
    $('riskNote').textContent = list.length ? 'คิดทีละข้อ โดยให้ตัวเลขอื่นเป็นไปตามแผน' : '';
    // Every row shares one axis with the plan in the middle, coloured like the payback chart: green where the project is worthwhile.
    const reach = Math.max(1, ...list.map(({ p }) => Math.abs(p))) * 1.35, spot = (p) => 50 + (p / reach) * 50;
    $('riskKey').hidden = !list.length;
    const limitWay = (f, p) => ((p * model.base[f.key] > 0) === good ? -1 : 1);   // a limit that still holds: rounded towards the worthwhile side
    // Prices that move together are still listed one by one, each with its own limit and plan.
    const splitTable = (f, p, limit, sum, tou) => {
      const way = limitWay(f, p), small = (x, w) => (Math.abs(x) < 1 ? (w ? (w > 0 ? Math.ceil(x * 1e4 - 1e-7) : Math.floor(x * 1e4 + 1e-7)) / 1e4 : x).toFixed(4) : near(x, w)), part = (k) => model.factors.find((x) => x.key === k), k1 = 1 + p / 100;
      const nameOfPart = (k) => (tou && k === byKey('peak_price') ? ['Peak', 'จันทร์ถึงศุกร์ 09.00–22.00\u00a0น.'] : tou && k === byKey('offpeak_price') ? ['Off-Peak', 'เวลาอื่นและวันหยุด'] : [part(k).name.replace(/\s*\((?!Peak และ)[^)]*\)/g, '')]);
      const row = ([name, when], a, b, cls) => el('tr', { className: cls || '' }, el('th', { scope: 'row' }, name, ...(when ? [el('small', { textContent: when })] : [])), el('td', {}, el('b', { textContent: a })), el('td', { textContent: b }));
      return el('table', { className: 'split' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: part(f.parts[0]).unit }), el('th', { scope: 'col', textContent: limit }), el('th', { scope: 'col', textContent: 'ในแผน' }))),
        el('tbody', {}, ...f.parts.map((k) => row(nameOfPart(k), small(model.base[k] * k1, way), small(model.base[k]))), ...(sum ? [row(['รวม'], atShare(f, k1, way), atShare(f, 1), 'sum')] : [])));
    };
    $('risks').replaceChildren(...list.map(({ f, p }) => {
      const track = el('div', { className: 'track' }, el('i'), el('u'), el('s')), [zone, edge] = track.children, right = good === p < 0;   // which side of the edge is worthwhile
      zone.style.left = right ? spot(p) + '%' : '0'; zone.style.right = right ? '0' : 100 - spot(p) + '%'; edge.style.left = spot(p) + '%'; track.setAttribute('aria-hidden', 'true');
      const isUR = f.key === byKey('UR'), limit = good ? (p > 0 ? 'ไม่เกิน' : 'ไม่ต่ำกว่า') : p > 0 ? 'เพิ่มเป็น' : 'ลดเหลือ', cost = f.key === 'group:cost', tou = f.key === 'group:price' && byKey('peak_price') && byKey('offpeak_price');
      const what = isUR ? 'UR ย่อมาจาก Utilization Rate คือสัดส่วนเวลาที่เครื่องชาร์จถูกใช้งานจริงใน 24 ชั่วโมง ในแผนเท่ากับวันละ ' + fmt(model.base[f.key] * 0.24, 1) + ' ชั่วโมง'
        : cost ? 'ค่าไฟที่ซื้อมาเพื่อขายต่อ มีสองส่วนบวกกัน คือค่าไฟฟ้าฐาน และค่า Ft ที่ปรับขึ้นลงตามประกาศแต่ละงวด'
          : tou ? 'ราคาที่เก็บจากลูกค้า แบ่งเป็นสองช่วงเวลา ข้อนี้คิดว่าปรับทั้งสองราคาพร้อมกันในสัดส่วนเท่ากัน' : '';
      return li('', el('div', {}, el('b', { textContent: isUR ? nameOfRow(f) : nameOfRow(f).replace(/\s*\((?!Peak และ)[^)]*\)/g, '') }), ...(what ? [el('span', { textContent: what })] : []),
        ...(f.parts ? [splitTable(f, p, limit, cost, tou)] : [el('strong', { textContent: limit + ' ' + at(f, 1 + p / 100, limitWay(f, p)) }), el('span', { textContent: 'ในแผนใช้ ' + at(f, 1) })])),
        track, el('p', {}, good ? (p > 0 ? 'เพิ่มได้อีก ' : 'ลดได้อีก ') : p > 0 ? 'ต้องเพิ่มอีก ' : 'ต้องลดอีก ', el('b', { textContent: fmt(Math.abs(p), 1) + '%' }), 'ของค่าในแผน'));
    }), ...(list.length ? [] : [li('mute', 'ไม่มีตัวแปรหลักตัวใดตัวเดียวที่เปลี่ยนคำตอบได้')]));
    // What the character points out: the tightest margin, the least proven number, and what is left out.
    const note = (head, text) => li('', el('b', { textContent: head }), span(text)), first = list[0];
    const advice = advise(r); drawAdvice(r, advice);
    $('notesTitle').textContent = good ? 'ข้อควรระวัง แม้ผลจะออกมาคุ้ม' : 'ข้อสังเกต';
    setFace($('notesPal'), !good ? 'palWorry' : first && Math.abs(first.p) < 10 ? 'palCare' : 'palGood');   // careful: a change under 10% would turn the answer
    $('notesList').replaceChildren(...[
      first && (() => { const name = nameOfRow(first.f).replace(/\s*\((?!Peak และ)[^)]*\)/g, ''), by = fmt(Math.abs(first.p), 1) + '%', two = first.f.key === 'group:price' && byKey('peak_price') && byKey('offpeak_price');
        const text = good ? 'ถ้า' + (first.p > 0 ? 'เพิ่มขึ้น' : 'ลดลง') + (two ? 'ทั้งสองช่วงพร้อมกัน' : '') + 'เกิน ' + by + ' โครงการจะไม่คุ้ม' : (first.p > 0 ? 'เพิ่ม' : 'ลด') + (two ? 'ทั้งสองช่วงพร้อมกัน ' : ' ') + by + ' โครงการจึงจะคุ้ม';
        return li('', el('b', { textContent: (good ? 'ระวัง' : 'ทางที่เปลี่ยนน้อยที่สุด: ') + name }), span(text), ...(two ? [span('ช่วง Peak คือจันทร์ถึงศุกร์ 09.00–22.00 น. ช่วง Off-Peak คือเวลาอื่นและวันหยุด')] : [])); })(),
      eco && !harms().length && note('ยังไม่ได้หักผลเสียต่อสังคม', 'แผนนี้นับแต่ผลดี เช่น มลพิษจากการผลิตไฟที่ใช้ชาร์จยังไม่ได้หัก ถ้าผลดีที่กรอกยังไม่ได้หักไว้ EIRR จะสูงเกินจริง ใส่เพิ่มได้ในหน้า Input'),
      eco ? note('ไม่นับภาษีและดอกเบี้ย', 'การวิเคราะห์ในมุมสังคมปกติไม่นับสองรายการนี้ เพราะเป็นเงินที่เปลี่ยนมือกันในสังคม ไม่ใช่ต้นทุนที่เพิ่มขึ้น')
        : li('', el('b', { textContent: 'ยังไม่ได้หักภาษีและดอกเบี้ย' }), el('span', {}, el('strong', { textContent: 'ดอกเบี้ย ' }), 'ปกติไม่หักใน FIRR เพราะต้นทุนเงินกู้อยู่ใน WACC ' + pct(r.discountRate) + ' แล้ว จะหักเมื่อคิดผลตอบแทนเฉพาะเงินของผู้ลงทุน'),
          el('span', {}, el('strong', { textContent: 'ภาษี ' }), 'บริษัททั่วไปเสีย 20% ของกำไรสุทธิ ถ้าต้องเสีย ผลตอบแทนจะต่ำกว่านี้ รัฐวิสาหกิจอาจไม่เหมือนกัน ให้ถามฝ่ายบัญชี')),
      advice && li('unplanned', el('div', {}, el('b', { textContent: 'ยังมีอีก ' + advice.risks.length + ' เรื่องที่แผนไม่ได้เผื่อไว้' }), span('ลองให้เกิดทีละเรื่อง 3 เรื่องนี้ทำให้ ' + NPV + ' ลดลงมากที่สุด'),
        el('ol', {}, ...advice.risks.slice(0, 3).map((x) => li('', el('span', {}, x.name), el('b', { textContent: 'ลดลง ' + money(r.npv - x.npv) })))), el('small', { textContent: 'หน่วย: ' + unit.name + ' ลองด้วยค่าสมมติทีละเรื่อง' }),
        el('button', { type: 'button', className: 'how', textContent: 'ดูทั้ง ' + advice.risks.length + ' เรื่อง', onclick: () => { $('adviceMore').open = true; $('advice').querySelector('.more-part').open = true; $('advice').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); } })),
        el('dl', {}, ...[[NPV + ' ตามแผน', r.npv], [NPV + ' ถ้าเกิดพร้อมกันทั้ง ' + advice.risks.length + ' เรื่อง', advice.all]].map(([label, x]) => el('div', {}, el('dt', { textContent: label }), el('dd', { className: x < 0 ? 'low' : '' }, money(x), el('small', { textContent: unit.name })))))),
    ].filter(Boolean));
    // One row per topic: what it is, what the plan assumes, what would confirm it.
    const gains = eco ? (cur.benefits || []).map((l) => byKey(String(l.price).trim()) || 'line:' + l.id) : [];
    const about = {
      [byKey('UR')]: ['สัดส่วนเวลาที่เครื่องชาร์จถูกใช้งานจริงใน 24 ชั่วโมง', 'ข้อมูลใช้งานจริงของแต่ละสถานี'],
      'group:cost': ['ค่าไฟที่ซื้อมาเพื่อขายต่อ ส่วน Ft คือค่าไฟที่ปรับขึ้นลงตามประกาศแต่ละงวด', 'อัตราค่าไฟที่จ่ายจริง และประกาศค่า Ft งวดล่าสุด'],
      'group:price': [byKey('peak_price') && byKey('offpeak_price') ? touNote() : 'ราคาที่เก็บจากลูกค้าต่อหน่วย', 'ราคาที่อนุมัติแล้ว เทียบกับราคาของคู่แข่ง'],
      'scale:capex': ['เงินที่ต้องจ่ายเพื่อสร้างและติดตั้งโครงการ', 'ใบเสนอราคาหรือราคากลาง ที่ครอบคลุมงานครบทุกส่วน'],
      ...Object.fromEntries(gains.map((g, i) => [g, [cur.benefits[i].side === 'loss' ? 'ผลเสียที่สังคมต้องแบกรับ ไม่ใช่เงินออกจากโครงการ หักเฉพาะใน EIRR และ ENPV' : 'ประโยชน์ที่สังคมได้รับ ไม่ใช่เงินเข้าโครงการ ใช้คิดเฉพาะ EIRR และ ENPV', 'ที่มาและวิธีคำนวณของตัวเลขนี้']])),
    };
    const topics = [...new Set([byKey('UR'), 'group:cost', 'group:price', ...list.map((x) => x.f.key), 'scale:capex', ...gains])].map((key) => model.factors.find((f) => f.key === key)).filter(Boolean);
    const cells = (name, what, plan, check) => el('tr', {}, el('th', { scope: 'row', textContent: name }), ...[['คืออะไร', what], ['ในแผนใช้', plan], ['ควรยืนยันด้วย', check]].map(([label, x]) => { const td = el('td', {}, ...[].concat(x)); td.dataset.label = label; return td; }));
    $('proof').replaceChildren(...topics.map((f) => cells(f.key === 'scale:capex' ? 'เงินลงทุน' : nameOfRow(f).replace(/\s*\((?!Peak และ)[^)]*\)/g, ''), ...(([what, check]) => [what, f.key === 'scale:capex' ? whole(r.capexTotal) : f.parts ? partsText(f) : grouped(f) ? 'ตามที่กรอกไว้' : at(f, 1), [check, ...refsOf((f.parts || [f.key]).map((k) => (cur.vars.find((v) => 'vars:' + v.id === k) || {}).key))]])(about[f.key] || ['ตัวเลขที่กรอกไว้ ซึ่งมีผลต่อคำตอบมาก', 'เอกสารหรือข้อมูลจริงที่รองรับ']))),
      cells('ภาษีและดอกเบี้ย', 'ดอกเบี้ยปกติไม่หัก เพราะคิดอยู่ในต้นทุนเงิน (WACC) แล้ว ส่วนภาษีคิดจากกำไรสุทธิ', 'ยังไม่ได้หัก', 'ฝ่ายการเงินหรือบัญชี ว่าโครงการนี้ต้องเสียภาษีหรือไม่'));
    const flip = list[0];
    $('proofWhy').textContent = 'ผลที่เห็นด้านบนคิดจากตัวเลขที่กรอกไว้ ยังไม่ใช่ตัวเลขจริง ' + (flip ? 'ถ้าของจริงต่างไป คำตอบเปลี่ยนได้ เช่น ' + nameOfRow(flip.f).replace(/\s*\((?!Peak และ)[^)]*\)/g, '') + (flip.p > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + fmt(Math.abs(flip.p), 1) + '% ' + (good ? 'โครงการก็เริ่มไม่คุ้มแล้ว' : 'โครงการก็เริ่มคุ้มแล้ว') : 'จึงควรมีเอกสารรองรับก่อนใช้เงินจริง');
    $('proofNames').replaceChildren(...[...$('proof').rows].map((x) => el('li', { textContent: x.cells[0].textContent })));
    $('proofHead').textContent = 'ก่อนลงทุน หาหลักฐานจริงมายืนยัน ' + $('proof').rows.length + ' เรื่องนี้';
    $('tryFields').replaceChildren(...topics.flatMap((f) => f.parts || [f.key]).map((key) => {
      const f = model.factors.find((x) => x.key === key), field = el('input', { inputMode: 'decimal', autocomplete: 'off' });
      field.dataset.key = key;
      const hint = el('span', { className: 'hint' }); hint.dataset.plan = 'ตามแผน ' + plain(+toShow(f, model.base[key]).toFixed(4)); hint.textContent = hint.dataset.plan; tie(field, hint);
      return el('label', {}, nameOfRow(f).replace(/\s*\((?!Peak และ)[^)]*\)/g, '') + ' (' + unitOfRow(f) + ')', field, hint);
    }));
    $('tryHint').textContent = byKey('Ft') && Math.abs(model.base[byKey('Ft')] - 0.4) > 1e-9 ? 'เช่น ลองแก้ค่า Ft เป็น 0.40 ' : '';
    // The same figures as prose, for a memo: always both cases, whichever one is on screen.
    const all = model.engine.run(model.base, []).result, soc = all.econ, short = (f) => nameOfRow(f).replace(/\s*\((?!Peak และ)[^)]*\)/g, '');
    const gapText = (irr, rate, name) => { const g = (irr - rate) * 100; return Math.abs(g) < 0.005 ? 'เท่ากับ' + name + 'พอดี' : (g > 0 ? 'สูงกว่า' : 'ต่ำกว่า') + name + 'อยู่ ' + fmt(Math.abs(g), 2) + ' จุด'; };
    const returns = (x, rate, N, R, name) => '**' + N + ' ' + big(x.npv) + '** ' + (x.irr != null ? 'และผลตอบแทน **' + R + ' ' + pct(x.irr) + '** ต่อปี ซึ่ง' + gapText(x.irr, rate, name) : 'ส่วน ' + R + (x.many ? ' มีหลายค่า จึงใช้ ' : ' หาค่าไม่ได้ จึงใช้ ') + N + ' ตัดสิน');
    const back = (p) => (p == null ? ' และไม่คืนทุนภายในอายุโครงการ' : ' และคืนทุนใน **' + yearsText(p) + '**');
    const said = topics.filter((f) => f.key !== 'scale:capex' && !(cur.benefits || []).some((l) => f.key === 'line:' + l.id || f.key === byKey(String(l.price).trim())) && (f.parts || !grouped(f))).map((f) => short(f) + ' ' + at(f, 1));
    const yesF = all.npv >= 0, yesE = soc && soc.npv >= 0, first1 = list[0];
    // Read from top to bottom: the answer, what it rests on, the two views, then what could change it. ** marks a key figure.
    const prose = [
      'ถ้าเป็นไปตามแผน โครงการนี้' + (!soc ? (yesF ? 'คุ้มค่าทางการเงิน' : 'ยังไม่คุ้มค่าทางการเงิน') : yesF && yesE ? 'คุ้มค่าทั้งต่อผู้ลงทุนและต่อสังคม' : yesF ? 'คุ้มค่าต่อผู้ลงทุน แต่ยังไม่คุ้มค่าต่อสังคม' : yesE ? 'คุ้มค่าต่อสังคม แต่ยังไม่คุ้มค่าต่อผู้ลงทุน' : 'ยังไม่คุ้มค่าทั้งต่อผู้ลงทุนและต่อสังคม'),
      'โครงการใช้เงินลงทุน **' + whole(r.capexTotal) + '** และดำเนินงาน ' + life + ' ปี' + (said.length ? ' ตัวเลขหลักที่แผนนี้ตั้งไว้คือ ' + said.map((t, n) => (!n ? '' : n === said.length - 1 ? ' และ' : ', ') + t).join('') : ''),
      'ในมุมของผู้ลงทุน เมื่อคิดต้นทุนเงิน (WACC) ' + pct(all.rate) + ' ต่อปีแล้ว โครงการให้ ' + returns(all, all.rate, 'NPV', 'FIRR', 'ต้นทุนเงิน') + back(all.payback),
      soc ? 'ในมุมของสังคม เมื่อนับ' + (harms().length ? 'ผลดีหักผลเสียต่อสังคม' : 'ผลประโยชน์ภายนอก') + 'ซึ่งเริ่มที่ ' + big(soc.benefits.find((x) => x) || 0) + ' ในปีแรกเข้าไปด้วย และคิดลดที่ ' + pct(all.econRate / 100) + ' ต่อปี โครงการให้ ' + returns(soc, all.econRate / 100, 'ENPV', 'EIRR', 'เกณฑ์ทางสังคม') + back(E.payback(soc.flows)) : 'ส่วนมุมของสังคมยังไม่ได้วิเคราะห์ เพราะยังไม่ได้กรอกผลประโยชน์ต่อสังคม',
      (first1 ? (good ? 'จุดที่เสี่ยงที่สุด' + (eco ? 'ในมุมของสังคม' : 'ในมุมของผู้ลงทุน') + 'คือ' + short(first1.f) + ' หาก' + (first1.p > 0 ? 'เพิ่มขึ้น' : 'ลดลง') + 'เกิน **' + fmt(Math.abs(first1.p), 1) + '%** ' + (eco ? 'ENPV จะติดลบ และ EIRR จะต่ำกว่า ' + pct(all.econRate / 100) : 'NPV จะติดลบ และ FIRR จะต่ำกว่า ' + pct(all.rate)) + ' โครงการจึงไม่คุ้ม ' : 'ทางที่เปลี่ยนน้อยที่สุดเพื่อให้คุ้ม' + (eco ? 'ในมุมของสังคม' : 'ในมุมของผู้ลงทุน') + 'คือ' + (first1.p > 0 ? 'เพิ่ม' : 'ลด') + short(first1.f) + ' **' + fmt(Math.abs(first1.p), 1) + '%** ') : '') + 'ผลทั้งหมดนี้ยังไม่รวมภาษีและดอกเบี้ย ก่อนอนุมัติจึงควรยืนยันตัวเลขหลักด้วยข้อมูลจริง',
    ];
    const marked = (text) => text.split('**').map((x, n) => (n % 2 ? el('b', { textContent: x }) : x));
    $('prose').replaceChildren(...prose.map((text, n) => el('p', { className: ['say ' + (yesF && (!soc || yesE) ? 'yes' : 'no'), 'plan', yesF ? 'yes' : 'no', soc ? (yesE ? 'social' : 'no') : '', 'risk'][n] }, ...marked(text))));
    $('copyProse').onclick = async () => {
      try { await navigator.clipboard.writeText([cur.name, ...prose.map((text) => text.replace(/\*\*/g, ''))].join('\n\n')); say('คัดลอกบทสรุปแล้ว'); } catch (e) { say('เบราว์เซอร์ไม่อนุญาตให้คัดลอก'); }
    };
  }

  function markTry(field, text) {
    const hint = field.parentElement.querySelector('.hint');
    field.setAttribute('aria-invalid', String(!!text)); hint.className = text ? 'hint err' : 'hint'; hint.textContent = text || hint.dataset.plan;
  }
  // The summary's own fields write the same trial values as the Sensitivity page, never the plan.
  function drawTry() {
    const ok = result.ok && !!shown, run = (c) => lens(model.engine.run(model.base, c).result), rate = (x) => (!x ? '–' : x.irr != null ? pct(x.irr) : x.many ? 'หลายค่า' : 'ไม่มี');
    $('tryout').hidden = !ok; if (!ok) return;
    $('tryFields').querySelectorAll('input').forEach((field) => {
      const f = model.factors.find((x) => x.key === field.dataset.key); if (!f) return;
      const now = value(f.key); field.classList.toggle('new', now !== model.base[f.key]);
      if (document.activeElement !== field) { field.value = plain(+toShow(f, now).toFixed(4)); markTry(field, ''); }
    });
    const wrong = !!$('tryFields').querySelector('[aria-invalid=true]'), fresh = isNew() && !wrong;
    $('tryReset').hidden = !fresh; $('tryMore').hidden = !fresh;
    const a = run([]), b = fresh ? run(changesNow()) : null;
    const line = (name, f, bad, raw, gap, wait) => { const x = a && raw(a), y = b && raw(b), d = x != null && y != null ? y - x : null;
      return el('tr', {}, el('th', { scope: 'row' }, name, wait ? el('small', { textContent: unit.name }) : ''), el('td', { textContent: a ? f(a) : '–' }), !fresh ? (wait ? el('td', { id: 'tryWait', rowSpan: 3, textContent: wrong ? 'แก้ช่องที่กรอกผิดก่อน' : 'ผลใหม่จะขึ้นตรงนี้' }) : '') : el('td', { className: b && bad(b) ? 'low' : '' }, b ? f(b) : '–', d == null ? '' : el('small', { textContent: Math.abs(d) < 1e-9 ? 'เท่าเดิม' : (d > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + gap(Math.abs(d)).replace(' ', '\u00a0') }))); };
    $('tryResult').replaceChildren(line(eco ? 'ENPV' : 'NPV', (x) => money(x.npv), (x) => x.npv < 0, (x) => x.npv, money, true), line(eco ? 'EIRR' : 'FIRR', rate, (x) => x.irr != null && x.irr < x.rate, (x) => x.irr, (d) => fmt(d * 100, 2) + ' จุด'),
      line('ระยะเวลา\u200bคืน\u2060ทุน', (x) => yearsText(x.payback), (x) => x.payback == null, (x) => x.payback, (d) => fmt(d, 1) + ' ปี'));
    const says = $('trySays'), kind = eco ? 'คุ้มค่าต่อสังคม' : 'คุ้มลงทุนทางการเงิน', was = a && a.npv >= 0, is = b && b.npv >= 0;
    $('tryTable').className = b && !is ? 'loss' : ''; says.className = wrong || (b && !is) ? 'low' : ''; const verdict = wrong ? 'แก้ช่องที่กรอกผิดก่อน จึงจะเห็นผลใหม่' : !fresh ? 'แก้ตัวเลขช่องใดก็ได้ แล้วดูผลใหม่เทียบกับผลเดิม' : !b ? 'คำนวณไม่ได้ด้วยตัวเลขชุดนี้' : is ? (was ? 'ถ้าเปลี่ยนแบบนี้ ยัง' : 'ถ้าเปลี่ยนแบบนี้ จะ') + kind : 'ถ้าเปลี่ยนแบบนี้ จะไม่' + kind;
    if (!says.firstChild) says.innerHTML = '<svg class="pal" aria-hidden="true"><use/></svg><span></span>';
    setFace(says.querySelector('use'), (b || a) && (b || a).npv >= 0 ? 'palGood' : 'palWorry'); says.lastChild.textContent = verdict;
  }
  // Worked out without being asked: how far each variable goes, alone, before the answer turns. The value shown is rounded to the far side, so trying it really does turn it.
  let flipKey = '';
  // The short guide on top of the page: each step leads to its part, below the bar that stays on screen.
  $('guide').onclick = (e) => { const b = e.target.closest('[data-to]'); if (!b) return; const t = $(b.dataset.to), to = t.closest('.desk') || t.closest('section'), bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav')) || 64;
    scrollTo({ top: to.getBoundingClientRect().top + scrollY - bar - 16, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
  function drawFlips() {
    const base = result.ok && judge().run(model.base, []).result; $('flips').hidden = !base; if (!base) { flipKey = ''; return; }
    const rows = trayRows().filter((f) => f.modes.includes('pct') || f.parts), key = JSON.stringify([curId, eco, base.npv, unit, rows.map((f) => [f.key, f.name, model.base[f.key]])]);
    if (key === flipKey) return; flipKey = key;
    const good = base.npv >= 0, N = eco ? 'ENPV' : 'NPV';
    // The value printed is the first one, at the decimals shown, that really turns the answer; "ลองค่านี้" uses the same one.
    const turned = (f, v) => { const r = judge().run(model.base, [Object.assign({ key: f.key }, changeTo(f, typedValue(f, String(v))))]).result; return !!r && (good ? r.npv < 0 && !/^[^1-9]*$/.test(money(r.npv)) : r.npv >= 0); };
    const counted = (f) => f.integer || /^(แห่ง|เครื่อง|หัว|วัน|คัน)/.test(unitOfRow(f));   // things that come whole
    const all = rows.map((f) => {
      const b = model.base[f.key], p = b ? judge().switching(model.base, f.key, -99, 5000) : null; if (p == null) return { f };
      const up = p * b > 0, x = toShow(f, b * (1 + p / 100)), a = Math.abs(x), k = counted(f) || a >= 100 ? 1 : a >= 10 ? 10 : a >= 1 ? 100 : 1000;
      let n = up ? Math.ceil(x * k - 1e-7) : Math.floor(x * k + 1e-7); for (let i = 0; i < 2 && !turned(f, n / k); i++) n += up ? 1 : -1;
      const v = n / k; return whyNot(f, String(v)) || !turned(f, v) ? { f } : { f, p, up, v };
    }), found = all.filter((x) => x.p != null).sort((x, y) => Math.abs(x.p) - Math.abs(y.p)), rest = all.filter((x) => x.p == null), short = (f) => nameOfRow(f).replace(/\s*\((?!Peak และ)[^)]*\)/g, '');
    $('flips').className = good ? 'sheet' : 'sheet up';
    // NPV is zero exactly where the IRR equals the discount rate, so one list answers for both.
    const seen = lens(model.engine.run(model.base, []).result), irr = seen && seen.irr != null && !seen.many ? (eco ? 'EIRR' : 'FIRR') + (good ? ' ต่ำกว่า ' : ' ถึง ') + pct(seen.rate) : '', part = (text) => el('span', { className: 'whole', textContent: text });
    $('flipTitle').replaceChildren(part('เปลี่ยนเท่าไร ' + N + (good ? ' ถึงติดลบ' : ' ถึงกลับมาเป็นบวก')), ...(irr ? [' ', part('และ ' + irr)] : []));
    $('flipNote').textContent = (irr ? 'ทั้งสองอย่างเกิดที่จุดเดียวกัน ' : '') + 'ลองเปลี่ยนให้แล้วทีละตัว ตัวอื่นยังเป็นไปตามแผน ' + (good ? 'แถบยิ่งสั้น ยิ่งเสี่ยง' : 'แถบยิ่งสั้น ยิ่งใกล้คุ้ม') + ' แถบเต็มคือเปลี่ยน 50% ขึ้นไป';
    // Three groups by how far each one is from turning the answer; the bar shows that distance, full at 50%.
    const atTurn = (x) => (grouped(x.f) ? atShare(x.f, 1 + x.v / 100, x.up ? 1 : -1) : counted(x.f) ? plain(x.v) : near(x.v)), unitAfter = (f) => { const u = amountUnit(f).trim(); return u[0] === '%' ? u : '\u00a0' + u; };
    const row = (x) => { const far = Math.abs(x.p), way = (x.up ? 'เพิ่มขึ้น ' : 'ลดลง ') + fmt(far, 1) + '%', bar = el('i'); bar.style.width = Math.max(3, Math.min(100, far * 2)) + '%';
      return el('li', {}, el('div', { className: 'who' }, el('b', { textContent: short(x.f) }), el('small', { textContent: 'ตามแผน ' + (grouped(x.f) ? amount(x.f, 1) : plain(+toShow(x.f, model.base[x.f.key]).toFixed(4))) })),
        el('div', { className: 'far' }, el('span', { textContent: way }), el('s', {}, bar)),
        el('div', { className: 'turn' }, el('b', { textContent: (x.up ? '≥\u00a0' : '≤\u00a0') + atTurn(x) }), el('small', { textContent: unitAfter(x.f) })),
        tryButton(x)); };
    // The result opens under the row that was pressed. Nothing else moves and no trial value is touched until the reader asks for it.
    const tryButton = (x) => { const b = el('button', { type: 'button', textContent: 'ลองค่านี้' });
      const close = () => { b.closest('li').querySelector('.tried').remove(); b.textContent = 'ลองค่านี้'; b.setAttribute('aria-expanded', 'false'); };
      b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', 'ลองค่านี้กับ' + short(x.f)); b.closeTried = close;
      b.onclick = () => {
        if (b.getAttribute('aria-expanded') === 'true') { close(); return; }
        const other = $('flipRows').querySelector('[aria-expanded=true]'), top = b.getBoundingClientRect().top; if (other) { other.closeTried(); scrollBy(0, b.getBoundingClientRect().top - top); }   // closing one above must not move this row
        const to = typedValue(x.f, String(x.v)), change = Object.assign({ key: x.f.key }, changeTo(x.f, to)), run = (c) => lens(model.engine.run(model.base, c).result), was = run([]), now = run([change]);
        if (whyNot(x.f, String(x.v)) || !now) { say('ใช้ค่านี้ไม่ได้'); return; }
        const rate = (r) => (r.irr != null ? pct(r.irr) : r.many ? 'หลายค่า' : 'ไม่มี'), value = atTurn(x) + unitAfter(x.f), smooth = matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth';
        const line = (name, f) => el('div', {}, el('dt', { textContent: name }), el('dd', {}, el('span', { textContent: f(was) }), ' → ', el('b', { textContent: f(now) })));
        const save = el('button', { type: 'button', textContent: 'บันทึกไว้เทียบ', onclick: () => {
          if (save.dataset.saved) { $('sens').scrollIntoView({ behavior: smooth }); return; }
          if (!cur.sens) cur.sens = FeasSens.defaults(model);
          cur.sens.cases.push({ name: short(x.f) + ' ' + value, note: '', changes: [clone(change)] }); commit(); refresh(); say('บันทึกไว้เทียบแล้ว');
          save.dataset.saved = 1; save.textContent = 'บันทึกแล้ว ดูตารางเทียบ';
        } });
        const edit = el('button', { type: 'button', textContent: 'ปรับตัวเลขต่อเอง', onclick: () => {
          if (!cur.sens) cur.sens = FeasSens.defaults(model);
          cur.sens.changes = [clone(change)]; commit(); refresh();
          const field = $('tray').querySelector('[data-key="' + x.f.key + '"]'); field.scrollIntoView({ behavior: smooth, block: 'center' }); if (matchMedia('(pointer:fine)').matches) field.focus({ preventScroll: true });
          say('ใส่ค่าให้แล้วในช่องสี ปรับต่อได้เลย');
        } });
        const box = el('div', { className: now.npv < 0 ? 'tried bad' : 'tried' }, el('p', {}, el('b', { textContent: 'ถ้า' + short(x.f) + (x.up ? ' เพิ่มเป็น ' : ' ลดเหลือ ') + value + ' ' + (now.npv < 0 ? 'โครงการจะเริ่มไม่คุ้ม' : 'โครงการจะเริ่มคุ้ม') })),
          el('dl', {}, line(N + ' (' + unit.name + ')', (r) => money(r.npv)), line(eco ? 'EIRR' : 'FIRR', rate), line('ระยะเวลาคืนทุน', (r) => yearsText(r.payback))),
          el('p', { className: 'mute', textContent: 'เป็นการลองเท่านั้น แผนของคุณไม่ถูกแก้' }), el('div', { className: 'row' }, save, edit));
        box.setAttribute('role', 'status'); b.closest('li').append(box); b.textContent = 'ปิดผล'; b.setAttribute('aria-expanded', 'true');
        const low = box.getBoundingClientRect().bottom - (innerHeight - 90); if (low > 0) scrollBy({ top: low, behavior: smooth });   // only as far as needed to see it
      };
      return b; };
    const both = (link) => N + link + (good ? 'ติดลบ' : 'เป็นบวก') + (irr ? ' และ ' + irr : '');   // what happens at the turn, in both figures
    const tiers = [['near', good ? 'เสี่ยงมาก' : 'ใกล้คุ้มที่สุด', 'เปลี่ยนไม่ถึง 10% ' + both(' ก็'), 0, 10], ['mid', good ? 'เสี่ยงปานกลาง' : 'ต้องเปลี่ยนพอสมควร', 'เปลี่ยน 10–25% ' + both(' จึง'), 10, 25], ['wide', good ? 'เสี่ยงน้อย' : 'ต้องเปลี่ยนมาก', 'ต้องเปลี่ยนเกิน 25% ' + both(' จึง'), 25, Infinity]];
    $('flipRows').replaceChildren(...tiers.flatMap(([cls, title, note, from, to]) => { const list = found.filter((x) => Math.abs(x.p) >= from && Math.abs(x.p) < to);
      return list.length ? [el('section', { className: cls }, el('h3', {}, title, el('small', { textContent: note })), el('ul', {}, ...list.map(row)))] : []; }));
    $('flipRest').replaceChildren(...(rest.length ? [(good ? 'เปลี่ยนตัวนี้ตัวเดียว โครงการก็ยังคุ้ม: ' : 'เปลี่ยนตัวนี้ตัวเดียว โครงการก็ยังไม่คุ้ม: ') + rest.map((x) => short(x.f)).join(', '), el('br')] : []), ...(found.length ? ['แบ่งกลุ่มที่ 10% และ 25% เป็นเกณฑ์ที่เว็บนี้ตั้งเอง ไม่ใช่มาตรฐานทางการ และไม่ได้บอกว่ามีโอกาสเกิดขึ้นแค่ไหน'] : []));
  }
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  addEventListener('resize', sizeName);
  $('rename').addEventListener('click', () => { $('name').focus(); $('name').select(); });
  $('tryFields').addEventListener('input', (e) => {
    const f = model.factors.find((x) => x.key === e.target.dataset.key), ok = f && setValue(f, e.target.value);
    if (!f) return;
    markTry(e.target, whyNot(f, e.target.value));
    if (!ok) setValue(f, '');
    drawTray(); saveSoon(); drawAnswer();
  });
  $('tryFields').addEventListener('focusin', (e) => { if (e.target.select) e.target.select(); });
  $('tryFields').addEventListener('focusout', () => setTimeout(drawTry));
  $('tryReset').onclick = () => $('s-reset').click();

  function drawAnswer() {
    drawTry(); drawFlips();
    const ok = result.ok, wrong = ok && !!$('tray').querySelector('.typing [aria-invalid=true]'), fresh = ok && !wrong && isNew();
    $('after').hidden = !fresh;
    [...$('s-save').elements].forEach((x) => { x.disabled = !fresh; });   // nothing to save until a number is changed
    $('result').classList.toggle('changed', fresh);
    if (!ok) { $('verdict').textContent = 'ยังคำนวณไม่ได้'; $('verdict').className = 'low'; $('result').tBodies[0].replaceChildren(); $('caution').textContent = ''; $('impact').hidden = true; trial = null; drawTrial(); return; }
    const run = (c) => model.engine.run(model.base, c).result, a0 = run([]), b0 = wrong ? null : fresh ? run(changesNow()) : a0, a = lens(a0), b = lens(b0), none = '–';
    const rate = (x) => (!x ? none : x.irr != null ? pct(x.irr) : x.many ? 'หลายค่า' : 'ไม่มี');
    const gap = (x, y, text) => (fresh && a && b && x != null && y != null ? (Math.abs(y - x) < 1e-9 ? 'เท่าเดิม' : (y > x ? '+' : '') + text(y - x)) : ''), points = (d) => fmt(d * 100, 2) + ' จุด';
    const row = (name, f, low, raw, text) => el('tr', {}, el('td', { textContent: name }), el('td', { textContent: a ? f(a) : none }), el('td', { className: b && low(b) ? 'low' : '' }, b ? f(b) : none), el('td', { textContent: gap(a && raw(a), b && raw(b), text) }));
    $('result').tBodies[0].replaceChildren(row((eco ? 'ENPV (' : 'NPV (') + unit.name + ')', (r) => money(r.npv), (r) => r.npv < 0, (r) => r.npv, money), row(eco ? 'EIRR' : 'FIRR', rate, (r) => r.irr != null && r.irr < r.rate, (r) => r.irr, points),
      row('ระยะเวลาคืนทุน', (r) => yearsText(r.payback), (r) => r.payback == null, (r) => r.payback, (d) => fmt(d, 1) + ' ปี'));
    drawImpact(a0, b0, fresh); trial = [a0, b0, fresh]; drawTrial();
    $('verdict').textContent = wrong ? 'แก้ช่องที่กรอกผิดก่อน' : !b ? 'ยังคำนวณไม่ได้' : (b.npv >= 0 ? '' : 'ไม่') + (eco ? 'คุ้มค่าต่อสังคม' : 'คุ้มลงทุนทางการเงิน'); $('verdict').className = b && b.npv >= 0 ? '' : 'low';
    $('caution').textContent = b || wrong ? '' : model.settings.message;
  }
  // The stretches of a running total that are below zero (or not). The colour changes straight across the line at each crossing, so both colours meet at full width.
  const bands = (c, X, W, H, loss) => {
    const cuts = [0], sides = [c[0] < 0];
    c.forEach((m, t) => { if (t && (m < 0) !== sides[sides.length - 1]) { cuts.push(X(t - 1 + c[t - 1] / (c[t - 1] - m))); sides.push(m < 0); } });
    cuts.push(W);
    return sides.map((s, i) => (s === loss ? svgEl('rect', { x: cuts[i], width: cuts[i + 1] - cuts[i], height: H }) : null)).filter(Boolean);
  };
  // The summary's line again, beside the new values: the plan stays as a thin line, the new case runs on top.
  let trial = null;
  function drawTrial() {
    $('trialBox').hidden = !(trial && trial[2] && trial[0] && trial[1] && (!eco || (trial[0].econ && trial[1].econ)));
    const svg = $('trial'), W = svg.clientWidth, H = svg.clientHeight, run = (r) => { let s = 0; return (eco ? r.econ.flows : r.amounts.net).map((x) => (s += x)); };
    svg.replaceChildren();
    if ($('trialBox').hidden || !W) return;
    const brief = (x) => fmt(x / unit.div, unit.div > 1 && Math.abs(x / unit.div) < 100 ? 1 : 0);
    const was = run(trial[0]), now = run(trial[1]), n = Math.max(was.length, now.length) - 1, all = [...was, ...now, 0], lo = Math.min(...all), hi = Math.max(...all), end = 30 + 9.6 * Math.max(brief(was[was.length - 1]).length, brief(now[now.length - 1]).length) + (trial[2] ? 36 : 0), X = (t) => 10 + t / n * (W - 10 - end), Y = (m) => 14 + (hi - m) / (hi - lo || 1) * (H - 52), ground = Y(0);
    const path = (c) => 'M' + c.map((m, t) => X(t) + ' ' + Y(m)).join('L'), text = (x, y, t, more) => svgEl('text', Object.assign({ x, y, 'font-size': 16 }, more), t);
    svg.append(svgEl('defs', {}, svgEl('clipPath', { id: 'tAbove' }, ...bands(now, X, W, H, false)), svgEl('clipPath', { id: 'tBelow' }, ...bands(now, X, W, H, true))),
      svgEl('line', { x1: 0, x2: W - end + 10, y1: ground, y2: ground, style: 'stroke:var(--mute);stroke-width:1.5;stroke-dasharray:5 5' }));
    if (trial[2]) svg.append(svgEl('path', { d: path(was), fill: 'none', style: 'stroke:var(--mute)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    [['tBelow', '--track-low'], ['tAbove', '--track']].forEach(([id, c]) => svg.append(svgEl('path', { d: path(now), fill: 'none', style: 'stroke:var(' + c + ')', 'stroke-width': 8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'clip-path': 'url(#' + id + ')' })));
    const ends = [[now, 'ใหม่ ', 600], ...(trial[2] ? [[was, 'เดิม ', 400]] : [])].map(([c, name, weight]) => ({ y: Y(c[c.length - 1]) + 6, t: (trial[2] ? name : '') + brief(c[c.length - 1]), weight }));
    if (ends[1] && Math.abs(ends[0].y - ends[1].y) < 22) { const up = ends[0].y < ends[1].y ? 0 : 1, mid = Math.max(27, (ends[0].y + ends[1].y) / 2); ends[up].y = mid - 11; ends[1 - up].y = mid + 11; }
    ends.forEach((e) => svg.append(text(W - end + 16, e.y, e.t, { 'font-weight': e.weight })));
    const every = Math.ceil(n / Math.max(2, Math.min(5, Math.floor((W - 10 - end) / 50)))); for (let t = 0; t <= n; t += every) svg.append(text(X(t), H - 4, t ? String(t) : 'ปีที่ 0', { 'text-anchor': t ? 'middle' : 'start', style: 'fill:var(--mute)' }));
    svg.setAttribute('aria-label', 'เงินสดสะสมปีสุดท้าย เดิม ' + money(was[was.length - 1]) + ' ใหม่ ' + money(now[now.length - 1]) + ' ' + unit.name);
    $('trialUnit').textContent = 'หน่วย: ' + unit.name;
  }
  new ResizeObserver(drawTrial).observe($('trial'));
  // What the new values do to the money: NPV step by step for each variable, then every amount that moved.
  let impactYear = '';
  function drawImpact(a, b, fresh) {
    $('impact').hidden = !fresh; $('impactBody').hidden = !(fresh && a && b);
    if (!(fresh && a && b)) { $('impactNote').textContent = 'ค่าใหม่คำนวณไม่ได้ ' + model.settings.message; return; }
    const signed = (x) => (x > 0 ? '+' : '') + money(x), tone = (x) => (x > 0 ? 'up' : x < 0 ? 'low' : '');
    const moved = changesNow().filter((c) => c.item || (model.base[c.key] !== undefined && value(c.key) !== model.base[c.key]));
    const order = trayRows().map((f) => f.key); moved.sort((x, y) => (x.item ? 999 : order.indexOf(x.key)) - (y.item ? 999 : order.indexOf(y.key)));
    // Each change is added on top of the ones before it, so the steps always add up to the new NPV.
    const npvOf = (r) => (eco ? r.econ && r.econ.npv : r.npv), NAME = eco ? 'ENPV' : 'NPV', first = npvOf(a), final = npvOf(b);
    const steps = [], held = []; let last = first;
    moved.forEach((c, i) => {
      const f = model.factors.find((x) => x.key === c.key), show = (x) => plain(+toShow(f, x).toFixed(4));
      held.push(c.item ? { name: 'รายการพิเศษ: ' + (c.name || ''), text: '' } : { name: nameOfRow(f), text: show(model.base[c.key]) + ' เป็น ' + show(value(c.key)) + ' ' + unitOfRow(f) });
      const r = model.engine.run(model.base, moved.slice(0, i + 1)).result; if (!r || npvOf(r) == null) return; // cannot stand alone: shown together with the next one
      steps.push({ name: held.map((h) => h.name).join(' และ '), text: held.map((h) => h.text).filter(Boolean).join(', '), from: last, to: npvOf(r) }); last = npvOf(r); held.length = 0;
    });
    const all = [0, first, final, ...steps.map((s) => s.to)], lo = Math.min(...all), span = Math.max(...all) - lo || 1, at = (x) => (x - lo) / span * 100;
    const bar = (x, y) => el('div', { className: 'bar' }, el('u', { style: 'left:' + at(0) + '%' }), el('i', { style: 'left:' + at(Math.min(x, y)) + '%;width:' + Math.abs(at(x) - at(y)) + '%' }));
    const line = (cls, name, text, x, y, amount) => el('li', { className: cls }, el('div', {}, name, ...(text ? [el('small', { textContent: text })] : [])), bar(x, y), el('strong', { textContent: amount }));
    $('bridge').replaceChildren(line('end', NAME + ' เดิม', '', 0, first, money(first)), ...steps.map((s) => line(tone(s.to - s.from), s.name, s.text, s.from, s.to, signed(s.to - s.from))), line('end', NAME + ' ใหม่', '', 0, final, money(final)));
    $('impactNote').textContent = 'หน่วย: ' + unit.name + (steps.length > 1 ? ' คิดผลทีละตัวตามลำดับ ผลของตัวหลังจึงรวมค่าที่เปลี่ยนไปก่อนหน้าแล้ว' : '');
    const A = a.amounts, B = b.amounts, life = Math.max(A.net.length, B.net.length) - 1;
    if (impactYear !== '' && +impactYear > life) impactYear = '';
    $('impactYear').replaceChildren(el('option', { value: '', textContent: 'รวมทั้งโครงการ' }), ...Array.from({ length: life + 1 }, (_, t) => el('option', { value: String(t), textContent: 'ปีที่ ' + t }))); $('impactYear').value = impactYear;
    const pick = (v) => (!v ? 0 : impactYear === '' ? v.reduce((s, x) => s + x, 0) : v[+impactYear] || 0);
    const cells = (cls, name, x, y, good) => { const d = y - x, still = Math.abs(d) < 0.005; return el('tr', { className: cls }, el('td', { textContent: name }), el('td', { textContent: money(x) }), el('td', { textContent: money(y) }), el('td', { className: still ? '' : tone(d * good), textContent: still ? 'เท่าเดิม' : signed(d) + (x ? ' (' + (d / Math.abs(x) > 0 ? '+' : '') + fmt(d / Math.abs(x) * 100, 1) + '%)' : '') })); };
    const group = (kind, name, good) => {
      const ids = [...new Set([...A.lines, ...B.lines].filter((l) => l.kind === kind).map((l) => l.id))], of = (R, id) => R.lines.find((l) => l.id === id);
      const rows = ids.map((id) => ({ name: (of(B, id) || of(A, id)).name, x: pick((of(A, id) || {}).values), y: pick((of(B, id) || {}).values) })).filter((l) => Math.abs(l.x - l.y) >= 0.005);
      return [cells('sum', name, pick(A[kind]), pick(B[kind]), good), ...rows.map((l) => cells('', l.name, l.x, l.y, good))];
    };
    $('amounts').tBodies[0].replaceChildren(...group('revenue', 'รายได้', 1), ...group('opex', 'ค่าใช้จ่ายดำเนินงาน', -1), ...group('capex', 'เงินลงทุน', -1), cells('sum', 'กระแสเงินสดสุทธิ', pick(A.net), pick(B.net), 1),
      ...(eco && a.econ && b.econ ? [cells('sum', harms().length ? 'ผลต่อสังคมสุทธิ' : 'ผลประโยชน์ทางเศรษฐกิจ', pick(a.econ.benefits), pick(b.econ.benefits), 1), cells('sum', 'กระแสเงินสดสุทธิ รวมผล' + (harms().length ? 'ต่อสังคม' : 'ประโยชน์'), pick(a.econ.flows), pick(b.econ.flows), 1)] : []));
    const flat = Math.abs(pick(A.net) - pick(B.net)) < 0.005 && (!eco || Math.abs(pick(a.econ.benefits) - pick(b.econ.benefits)) < 0.005), only = !eco && Math.abs(a.npv - b.npv) < 0.005 && a.econ && b.econ && Math.abs(a.econ.npv - b.econ.npv) >= 0.005;
    $('impactSame').textContent = only ? 'ค่าที่เปลี่ยนมีผลเฉพาะด้านเศรษฐศาสตร์ กด "เศรษฐศาสตร์ (EIRR)" ด้านบนเพื่อดูผล' : impactYear === '' && flat && Math.abs(first - final) >= 0.005 ? 'ยอดเงินรวมไม่เปลี่ยน แต่ ' + NAME + ' เปลี่ยนเพราะเวลาหรืออัตราคิดลดเปลี่ยน' : '';
  }
  $('impactYear').onchange = (e) => { impactYear = e.target.value; drawAnswer(); };

  // Makes the new values the project's own. What cannot be written into a field stays as a trial.
  $('adopt').onclick = () => {
    const literal = (x) => /^\s*-?[\d,]*\.?\d+\s*$/.test(String(x)), left = [];
    [...changesNow()].sort((x, y) => /^group:/.test(x.key) - /^group:/.test(y.key)).forEach((c) => {
      if (c.item) { left.push(c); return; }
      const x = value(c.key); if (x === model.base[c.key] || model.base[c.key] === undefined) return;
      const [kind, id] = c.key.split(':'), text = String(+x.toPrecision(12)), lines = kind === 'scale' && cur[id], k = id === 'capex' ? 'amount' : 'price';
      const parts = kind === 'group' && model.factors.find((f) => f.key === c.key).parts.map((k) => cur.vars.find((v) => v.id === k.slice(5)));
      if (parts && parts.every((v) => literal(v.value))) parts.forEach((v) => { v.value = String(+(Number(String(v.value).replace(/,/g, '')) * x / 100).toFixed(6)); });
      else if (kind === 'vars') cur.vars.find((v) => v.id === id).value = text;
      else if (kind === 'discountRate' || kind === 'years') cur[kind] = text;
      else if (kind === 'econ') cur.econ = Object.assign({}, cur.econ, { [id === 'sdr' ? 'rate' : id]: text });
      else if (id === 'capex' && lines && lines.every((l) => cur.vars.some((v) => v.key === String(l.amount).trim() && literal(v.value)))) // each amount is an assumption of its own
        cur.vars.filter((v) => lines.some((l) => String(l.amount).trim() === v.key)).forEach((v) => { v.value = String(+(Number(String(v.value).replace(/,/g, '')) * x / 100).toFixed(4)); });
      else if (lines && lines.every((l) => literal(l[k]) && (id === 'capex' || l.mode === 'fixed'))) lines.forEach((l) => { l[k] = String(+(Number(String(l[k]).replace(/,/g, '')) * x / 100).toFixed(4)); });
      else left.push(c);
    });
    cur.sens.changes = left; commit(); drawInputs(); syncUnits(); refresh();
    say(left.length ? 'บันทึกแล้ว ยกเว้นตัวแปรที่ต้องแก้ใน Input' : 'ใช้ค่าใหม่กับโครงการแล้ว กด "เลิกทำ" เพื่อย้อนกลับ');
  };

  // ---------- the route: cumulative cash as a subway line that surfaces at payback ----------
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, ...kids) => {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    n.append(...kids);
    return n;
  };
  const chosenYear = () => { const n = shown.years.length - 1; return Math.min(n, stopAt == null ? (shown.payback == null ? n : Math.ceil(shown.payback)) : stopAt); };
  function drawChart() {
    const svg = $('svg'), r = shown, W = svg.clientWidth, H = svg.clientHeight;
    if (!W) return;
    svg.replaceChildren(); ['stop', 'stopHead', 'stopSum'].forEach((k) => $(k).replaceChildren());
    if (!r || !r.ok) return;
    const c = r.cumulative, n = c.length - 1, small = W < 700, edge = 34, top = 62, bottom = H - 66;
    const lo = Math.min(...c, 0), hi = Math.max(...c, -lo * 0.6, lo < 0 ? 0 : 1), X = (t) => edge + (t / n) * (W - 2 * edge), Y = (m) => top + ((hi - m) / (hi - lo)) * (bottom - top), ground = Y(0);
    const brief = (x) => (x > 0 ? '+' : '') + (unit.div > 1 ? fmt(x / unit.div, Math.abs(x / unit.div) < 100 ? 1 : 0) + ' ล้าน' : fmt(x, 0));
    const path = 'M' + c.map((m, t) => X(t) + ' ' + Y(m)).join('L'), at = chosenYear(), every = Math.ceil(n / (small ? 6 : 20)), gap = (W - 2 * edge) / n, dense = gap < 22;
    const text = (x, y, s, more) => svgEl('text', Object.assign({ x, y, 'font-size': 16, 'font-weight': 600, 'pointer-events': 'none' }, more), s);
    svg.append(svgEl('defs', {}, svgEl('clipPath', { id: 'above' }, ...bands(c, X, W, H, false)), svgEl('clipPath', { id: 'below' }, ...bands(c, X, W, H, true))),
      svgEl('rect', { y: ground, width: W, height: H - ground, style: 'fill:var(--soil)' }),
      svgEl('line', { x1: 0, x2: W, y1: ground, y2: ground, style: 'stroke:var(--mute);stroke-width:1.5;stroke-dasharray:5 5' }),
      ...[['below', '--track-low'], ['above', '--track']].map(([id, color]) => svgEl('path', { d: path, fill: 'none', style: 'stroke:var(' + color + ')', 'stroke-width': small ? 8 : 11, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'clip-path': 'url(#' + id + ')' })));
    const spot = r.payback == null ? X(n) : X(r.payback), dot = X(Math.round(r.payback == null ? n : r.payback)), px = Math.abs(spot - dot) < 12 ? dot : spot, wide = 142, left = Math.max(8, Math.min(W - wide - 4, px - wide + (small ? 12 : 24)));
    svg.append(svgEl('path', { d: 'M' + px + ' ' + ground + 'V' + (ground - 64), style: 'stroke:var(--ink)', 'stroke-width': 4 }), svgEl('rect', { x: left, y: ground - 104, width: wide, height: 42, rx: 6, style: 'fill:var(--sign)' }),
      text(left + wide / 2, ground - 77, r.payback == null ? 'ยังไม่คืนทุน' : 'คืนทุน ' + yearsText(r.payback), { 'text-anchor': 'middle', 'font-size': 16, style: 'fill:var(--sign-ink)' }));
    c.forEach((m, t) => {
      const on = t === at, size = on ? (small ? 10 : 12) : dense ? 3 : small ? 5 : 7;
      const g = svgEl('g', { class: 'st', 'data-t': t, tabindex: on ? 0 : -1, role: 'button', 'aria-label': 'ปีที่ ' + t + ' เงินสดสะสม ' + money(m) + ' ' + unit.name },
        svgEl('rect', { x: X(t) - gap / 2, width: gap, height: H, fill: 'transparent' }), svgEl('circle', { class: 'hit', cx: X(t), cy: Y(m), r: size + 7, fill: 'none' }),
        svgEl('circle', { cx: X(t), cy: Y(m), r: size, style: 'fill:var(--bg);stroke:var(--ink)', 'stroke-width': on ? 5 : dense ? 2 : 3 }));
      if (on || (t % every === 0 && Math.abs(t - at) >= every)) g.append(text(X(t), H - 14, on || !t ? 'ปีที่ ' + t : String(t), { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': on ? 600 : 400 }));
      svg.append(g);
    });
    if (c[0]) svg.append(text(X(0) + 20, Y(c[0]) + 6 + (c[1] > c[0] ? 16 : 0), brief(c[0])));
    svg.append(text(X(n) + 10, X(n) - px < 80 && c[n] < hi * 0.75 ? Math.max(18, Math.min(Y(c[n]) - 24, ground - 116)) : Y(c[n]) - 24, brief(c[n]), { 'text-anchor': 'end' }));
    const row = (name, x) => el('div', {}, el('dt', { textContent: name }), el('dd', { className: x < 0 ? 'low' : '', textContent: money(x) }));
// The chosen year as the sum it is, then what that year does to the running total. The notch points at its place on the chart.
    const net = c[at] - (at ? c[at - 1] : 0), first = c.findIndex((x, t) => t && x >= 0 && c[t - 1] < 0), sign = (x) => (x < 0 && money(x) !== money(0) ? 'neg' : '');
    const term = (op, label, x, cls) => el('div', { className: cls || '' }, ...(op ? [el('i', { textContent: op })] : []), el('dt', { textContent: label }), el('dd', { className: sign(x), textContent: money(x) }));
    const used = [['รายได้', r.revenue[at], '+'], [socName(), r.benefits ? r.benefits[at] : 0, '+'], ['ค่าใช้จ่าย', r.opex[at], '−'], ['เงินลงทุน', r.capex[at], '−']].filter((x) => Math.abs(x[1]) > 1e-9);
    const state = at === first ? 'คืนทุนในปีนี้' : c[at] >= 0 ? 'คืนทุนแล้ว' : 'ยังไม่คืนทุน';
    $('stop').parentNode.style.setProperty('--at', X(at) + 'px');
    $('stopHead').replaceChildren(el('strong', { textContent: 'ปีที่ ' + at }), el('span', { className: c[at] >= 0 ? 'ok' : 'wait', textContent: state }), el('small', { textContent: 'หน่วย: ' + unit.name }));
    $('stop').replaceChildren(...used.map(([label, x, op], n) => term(n || op === '−' ? op : '', label, x)), term('=', net < 0 ? 'ขาดในปีนี้' : 'เหลือในปีนี้', net, 'total'));
    $('stopSum').replaceChildren(...(at ? ['สะสมจากปีก่อน ', el('b', { className: sign(c[at - 1]), textContent: money(c[at - 1]) }), ' รวมกับปีนี้แล้ว '] : ['']), 'เงินสดสะสมเป็น ', el('b', { className: sign(c[at]), textContent: money(c[at]) }));
  }
  const goStop = (t) => { stopAt = t; drawChart(); $('svg').querySelector('[data-t="' + t + '"]').focus({ preventScroll: true }); };
  $('svg').addEventListener('click', (e) => { const g = e.target.closest('.st'); if (g) goStop(+g.dataset.t); });
  $('svg').addEventListener('keydown', (e) => {
    const g = e.target.closest('.st'); if (!g || !/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault(); goStop(Math.max(0, Math.min(shown.years.length - 1, +g.dataset.t + (e.key === 'ArrowLeft' ? -1 : 1))));
  });
  const sizeWatch = new ResizeObserver(drawChart);
  sizeWatch.observe($('svg'));

  // ---------- project list ----------
  function drawPicker() {
    const pick = $('pick');
    const nameOf = (id) => (id === curId ? cur.name : (projects[id] || original(id)).name) || 'ไม่มีชื่อ';
    const ids = Object.keys(projects).filter((id) => !SAMPLES[id]);
    if (!SAMPLES[curId] && !ids.includes(curId)) ids.push(curId);
    ids.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'th'));
    pick.replaceChildren(...[...Object.keys(SAMPLES), ...ids].map((id) => el('option', { value: id, textContent: (SAMPLES[id] ? 'ตัวอย่าง: ' : '') + nameOf(id) })));
    pick.value = curId;
    // A sample can only be put back, so the red delete button shows on the user's own projects alone.
    $('del').hidden = !!SAMPLES[curId]; $('reset').hidden = !SAMPLES[curId];
    $('reset').disabled = !!SAMPLES[curId] && JSON.stringify(cur) === JSON.stringify(original(curId));
  }
  function drawAll() { drawInputs(); syncUnits(); refresh(); }
  function open(id) {
    curId = id;
    cur = reword(clone(projects[id] || original(id)));
    last = JSON.stringify(cur); undo = [];
    stopAt = null; trayKeys = ''; opened.clear();
    $('names').setAttribute('aria-pressed', 'false'); $('names').textContent = 'แก้ชื่อและหน่วย';
    ['capex', 'revenue', 'opex', 'benefits'].forEach((g) => { if ((cur[g] || []).length === 1) opened.add(cur[g][0].id); });
    try { localStorage.setItem('feas:last', id); } catch (e) { /* private browsing */ }
    drawAll();
  }
  function create(project) {
    flush();
    const id = newId();
    projects[id] = project;
    open(id); saveSoon(); flush();
    location.hash = 'summary'; scrollTo({ top: 0 });
  }
  $('pick').onchange = (e) => { const id = e.target.value; commit(); flush(); open(id); };
  $('copy').onclick = () => { const p = clone(cur); p.name = (p.name + ' (สำเนา)').slice(0, 120); create(p); };

  const NEW = ['capex', 'years', 'rev', 'revg', 'opex', 'opexg', 'rate', 'ben', 'beng'];
  $('new').onclick = () => { $('fNew').reset(); ['name', ...NEW].forEach((k) => mark($('n-' + k), '')); $('dNew').showModal(); ask(0); };
  // One question at a time; each step shows only the errors of its own fields.
  const STEPS = [['name'], ['capex'], ['years'], ['rev', 'revg'], ['opex', 'opexg'], ['rate'], ['ben', 'beng']];
  const pages = [...document.querySelectorAll('#fNew .q')];
  let step = 0;
  function ask(i) {
    step = i;
    pages.forEach((q, k) => { q.hidden = k !== i; });
    $('dNew').setAttribute('aria-label', pages[i].querySelector('h2').textContent);
    $('n-stops').setAttribute('aria-label', 'คำถามที่ ' + (i + 1) + ' จาก ' + pages.length);
    $('n-stops').replaceChildren(...pages.flatMap((_, k) => [...(k ? [el('i', { className: k <= i ? 'on' : '' })] : []), el('b', { className: k <= i ? 'on' : '' })]));
    $('n-back').hidden = !i; $('n-cancel').hidden = !!i;
    $('n-next').textContent = i === pages.length - 1 ? 'สร้างโครงการ' : 'ถัดไป';
    $('n-' + STEPS[i][0]).focus();
  }
  $('n-back').onclick = () => ask(step - 1);
  pages.filter((q) => 'money' in q.dataset).forEach((q) => {
    const f = q.querySelector('input'), num = () => Number(f.value.replace(/[,\s]/g, '')) || 0;
    const read = () => { mark(f, ''); // the hint reads large amounts back in millions
      if (num() >= 1e6) f.parentElement.querySelector('.hint').textContent = 'เท่ากับ ' + plain(num() / 1e6) + ' ล้านบาท'; };
    f.addEventListener('input', () => { if (/^[\d,]+$/.test(f.value) && f.selectionStart === f.value.length) f.value = num().toLocaleString('en-US'); read(); });
    f.parentElement.after(el('div', { className: 'chips' }, ...[['+1 แสน', 1e5], ['+1 ล้าน', 1e6], ['+10 ล้าน', 1e7], ['+100 ล้าน', 1e8]].map(([t, x]) => el('button', { type: 'button', textContent: t, onclick: () => { f.value = (num() + x).toLocaleString('en-US'); read(); } }))));
  });
  function mark(f, message) {
    const h = f.parentElement.querySelector('.hint');
    h.textContent = message; h.className = message ? 'hint err' : 'hint';
    f.setAttribute('aria-invalid', String(!!message)); tie(f, h);
  }
  $('fNew').onsubmit = (e) => {
    e.preventDefault();
    const val = (k) => $('n-' + k).value.trim();
    const p = {
      name: val('name') || 'โครงการใหม่', years: val('years'), discountRate: val('rate'), vars: [], notes: '',
      capex: [{ id: newId(), name: 'เงินลงทุนเริ่มต้น', amount: val('capex'), year: '0' }],
      revenue: [{ id: newId(), name: 'รายได้หลัก', mode: 'fixed', price: val('rev'), priceGrowth: val('revg') || '0', start: '', end: '' }],
      opex: [{ id: newId(), name: 'ค่าใช้จ่ายดำเนินงาน', mode: 'fixed', price: val('opex'), priceGrowth: val('opexg') || '0', start: '', end: '' }],
      benefits: val('ben') ? [{ id: newId(), name: 'ผลประโยชน์ต่อสังคม', mode: 'fixed', price: val('ben'), priceGrowth: val('beng') || '0', start: '', end: '' }] : [], econ: { scf: '0.7', rate: '7' },
    };
    STEPS[step].forEach((k) => mark($('n-' + k), ''));
    if (!val('name')) { ask(0); mark($('n-name'), 'ตั้งชื่อโครงการก่อน'); return; }
    const at = { ['capex.' + p.capex[0].id + '.amount']: 'capex', years: 'years', discountRate: 'rate',
      ['revenue.' + p.revenue[0].id + '.price']: 'rev', ['revenue.' + p.revenue[0].id + '.priceGrowth']: 'revg',
      ['opex.' + p.opex[0].id + '.price']: 'opex', ['opex.' + p.opex[0].id + '.priceGrowth']: 'opexg' };
    if (p.benefits.length) Object.assign(at, { ['benefits.' + p.benefits[0].id + '.price']: 'ben', ['benefits.' + p.benefits[0].id + '.priceGrowth']: 'beng' });
    // Here a field takes a plain number, so the reasons are simpler than those of the formula reader.
    const plainly = (k) => { const t = val(k), n = Number(t.replace(/[,\s%]/g, '')); return !t ? '' : !Number.isFinite(n) ? 'กรอกเป็นตัวเลข เช่น ' + (/^(capex|rev|opex|ben)$/.test(k) ? '1,000,000' : '10') : n < 0 && /^(capex|rev|opex|ben)$/.test(k) ? 'ต้องไม่ติดลบ' : ''; };
    const own = Object.keys(at).map((path) => ({ path, message: plainly(at[path]) })).filter((x) => x.message);
    const bad = [...own, ...[...E.calculate(p).errors, ...FeasSens.benefits(p).errors].filter((x) => at[x.path] && !own.some((y) => y.path === x.path))];
    const here = bad.filter((x) => step === pages.length - 1 || STEPS[step].includes(at[x.path]));
    if (here.length) {
      const key = at[here[0].path];
      ask(STEPS.findIndex((s) => s.includes(key)));
      here.forEach((x) => mark($('n-' + at[x.path]), x.message)); $('n-' + key).focus();
      return;
    }
    if (step < pages.length - 1) { ask(step + 1); return; }
    $('dNew').close();
    create(p);
  };
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
  $('del').onclick = $('reset').onclick = () => {
    const sample = !!SAMPLES[curId];
    $('dDel').classList.toggle('sample', sample);
    $('delTitle').textContent = sample ? 'คืนค่าตัวอย่างไหม' : 'ลบโครงการนี้ไหม';
    $('delName').textContent = cur.name || 'ไม่มีชื่อ';
    $('delText').textContent = sample ? 'สิ่งที่แก้ไว้จะหายไป' : 'ลบแล้วเอาคืนไม่ได้';
    $('delYes').textContent = sample ? 'คืนค่า' : 'ลบโครงการ';
    $('dDel').showModal();
  };
  $('delYes').onclick = () => {
    $('dDel').close();
    const id = curId;
    delete projects[id]; delete dirty[id];
    queue(id, null);
    open(SAMPLES[id] ? id : SAMPLE);
    if (!SAMPLES[id]) $('pick').focus({ preventScroll: true });   // the delete button has gone with its project
  };

  // ---------- views and menus ----------
  // The hash names a view, or a section inside one.
  let target = null;
  function route() {
    const at = $(location.hash.slice(1)), view = (at && at.closest('.view')) || $('summary');
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v !== view; });
    document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + view.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (view.id === 'inputs') { // one group of fields at a time
      const groups = [...document.querySelectorAll('#panes>section')], now = groups.find((s) => s.contains(target || at)) || groups[0];
      groups.forEach((s) => { s.hidden = s !== now; });
      document.querySelectorAll('#jump a').forEach((a) => (a.hash === '#' + now.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
      const tab = $('jump').querySelector('[aria-current]'); $('jump').scrollLeft = tab.offsetLeft - $('jump').offsetLeft - 40; // on a phone the groups are a row that scrolls
      if (!target && at && at.id !== 'notes') { target = null; scrollTo(0, 0); return; }
    }
    if (target) for (let d = target.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    if (target && view.contains(target)) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'center' }); }
    else if (at && at !== view && view.contains(at)) at.scrollIntoView();
    else scrollTo(0, 0);
    target = null;
  }
  function reveal(node) {
    target = node;
    const id = (node.closest('#panes>section') || node.closest('.view')).id;
    if (location.hash === '#' + id) route(); else location.hash = id;
  }
  // The detail sections of the summary fold on a phone and stay open everywhere else.
  const phone = matchMedia('(max-width:600px), (max-height:500px) and (pointer:coarse)'), parts = document.querySelectorAll('#summary .more-part');
  const foldParts = () => parts.forEach((d) => { d.open = !phone.matches; d.classList.toggle('still', !phone.matches); d.firstElementChild.tabIndex = phone.matches ? 0 : -1; });
  phone.addEventListener('change', foldParts); foldParts();
  addEventListener('hashchange', route);
  // The mascot at the foot of each input group holds something that belongs to it, and worries when a box there needs fixing.
  const HOLDS = {
    general: '<circle r="15" fill="#fff"/><path d="M0-9V0l6 4"/>',
    invest: '<path d="M-6-16v8M6-16v8M-11-8h22v6c0 7-5 10-11 10s-11-3-11-10zM0 8v9" fill="#ffab7a"/>',
    income: '<circle r="15" fill="#ffc53d"/><path d="M0-9V9M-5-5h7a3.500 3.500 0 0 1 0 6h-7M-5 1h8a3 3 0 0 1 0 5h-8" stroke-width="2.200"/>',
    cost: '<path d="M4-17L-11 4h9l-4 14L11-5H2z" fill="#ffd84d"/>',
    assume: '<rect x="-12" y="-16" width="24" height="32" rx="4" fill="#cfe3f7"/><path d="M-6-9H6" /><path d="M-6 0h.01M0 0h.01M6 0h.01M-6 8h.01M0 8h.01M6 8h.01" stroke-width="4"/>',
    benefit: '<path d="M-13 13C-17-8-2-17 15-15c2 17-7 32-28 28zM-13 13L5-5" fill="#8fd19a"/>',
  };
  function helper(id) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'pal'); s.setAttribute('viewBox', '0 0 140 112'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<use href="#palGood" width="120" height="112"/><g transform="translate(116 88) scale(1.25)">' + (HOLDS[id] || '') + '</g>';
    return el('div', { className: 'helper' }, s, el('span', { textContent: 'หมวดนี้มีช่องที่ต้องแก้', hidden: true }));
  }
  document.querySelectorAll('#panes>section').forEach((s) => {
    const next = s.nextElementSibling;
    s.append(el('div', { className: 'onward' }, helper(s.id), el('a', next ? { href: '#' + next.id, textContent: 'ถัดไป: ' + next.querySelector('h2').textContent } : { href: '#summary', textContent: 'ดูสรุป' })));
  });
  document.addEventListener('click', (e) => document.querySelectorAll('.menu[open]').forEach((d) => { if (!d.contains(e.target) || e.target.closest('.menu button')) d.open = false; }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.querySelectorAll('.menu[open]').forEach((d) => { d.open = false; }); } });

  // ---------- table export ----------
  const cells = () => [['ปีที่', ...shown.years], ...tableRows(shown).map(([name, values]) => [name, ...values])];
  // A name that starts like a formula must stay text in a spreadsheet.
  const safe = (x) => (typeof x === 'string' && /^[=+\-@\t]/.test(x) ? "'" + x : String(x));
  $('copyTable').onclick = async () => {
    if (!result.ok) return;
    try { await navigator.clipboard.writeText(cells().map((r) => r.map((x) => safe(x).replace(/[\t\n]/g, ' ')).join('\t')).join('\n')); say('คัดลอกตารางแล้ว วางใน Excel ได้ (หน่วยบาท)'); }
    catch (e) { say('เบราว์เซอร์ไม่อนุญาตให้คัดลอก'); }
  };
  let downloads = null;
  $('csv').onclick = async () => {
    if (!result.ok) return;
    const data = '\ufeff' + cells().map((r) => r.map((x) => '"' + safe(x).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    try { await downloads.save({ filename: 'cash-flow.csv', data }); } catch (e) { say('ยังไม่ได้ดาวน์โหลดไฟล์'); }
  };

  // ---------- Excel and PDF ----------
  const scripts = {};
  const load = (src) => scripts[src] || (scripts[src] = new Promise((done, fail) => {
    const s = el('script', { src, onload: done, onerror: () => { delete scripts[src]; s.remove(); fail(new Error('load')); } });
    document.head.append(s);
  }));
  async function fontData(name) {
    const res = await fetch(name);
    if (!res.ok) throw new Error('load');
    const url = await res.blob().then((b) => new Promise((done, fail) => { const f = new FileReader(); f.onload = () => done(f.result); f.onerror = fail; f.readAsDataURL(b); }));
    return url.slice(url.indexOf(',') + 1);
  }
  const makers = {
    async xlsx(input) { await load('exceljs.min.js'); return FeasExport.workbook(ExcelJS, input); },
    async pdf(input) {
      const [regular, bold] = await Promise.all([fontData('report-regular.ttf'), fontData('report-bold.ttf'), load('pdfmake.min.js')]);
      const doc = pdfMake.createPdf(FeasExport.document(input), null, { Report: { normal: 'regular.ttf', bold: 'bold.ttf', italics: 'regular.ttf', bolditalics: 'bold.ttf' } }, { 'regular.ttf': regular, 'bold.ttf': bold });
      return new Promise((done, fail) => { try { doc.getBlob(done); } catch (e) { fail(e); } });
    },
  };
  ['xlsx', 'pdf', 'cashPdf'].forEach((button) => {
    const kind = button === 'xlsx' ? 'xlsx' : 'pdf', cash = button === 'cashPdf';
    $(button).onclick = async () => {
      if (!result.ok) { say('แก้ช่องที่ผิดก่อนจึงจะส่งออกได้'); return; }
      const name = kind === 'pdf' ? 'PDF' : 'Excel';
      $('xlsx').disabled = $('pdf').disabled = $('cashPdf').disabled = true;
      say('กำลังสร้างไฟล์ ' + name);
      let data;
      try {
        await new Promise((r) => setTimeout(r, 350));   // the sensitivity tables follow an edit by 0.2 s
        data = await makers[kind]({ project: clone(cur), ...(cash ? { only: 'cash' } : {}), result, tables: sens.tables(), eco, unit, date: new Date() });
      } catch (e) { console.error(e); say('สร้างไฟล์ ' + name + ' ไม่สำเร็จ ลองอีกครั้งได้'); }
      if (data) {
        const file = (cur.name || 'feasibility').replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 60) || 'feasibility';
        try { await downloads.save({ filename: file + (cash ? ' Cash Flow.' : '.') + kind, data }); say('ส่งออก ' + name + ' แล้ว'); }
        catch (e) { say(e && e.code === 'declined' ? 'ยกเลิกการส่งออกแล้ว' : 'บันทึกไฟล์ไม่สำเร็จ ลองอีกครั้งได้'); }
      }
      $('xlsx').disabled = $('pdf').disabled = $('cashPdf').disabled = false;
    };
  });

  // ---------- backup and restore ----------
  const cleanName = (s) => s.replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 60) || 'feasibility';
  async function backup(list, name) {
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
    try { await downloads.save({ filename: cleanName(name) + ' ' + day + '.json', data: FeasBackup.write(list, d) }); say('สำรองเป็นไฟล์แล้ว ' + list.length + ' โครงการ'); }
    catch (e) { say('สำรองไม่สำเร็จ ลองอีกครั้งได้'); }
  }
  $('backOne').onclick = () => backup([clone(cur)], cur.name);
  $('backAll').onclick = () => {
    const all = Object.assign({}, projects, { [curId]: cur });
    const ids = Object.keys(all).filter((id) => !SAMPLES[id] || stable(all[id]) !== stable(original(id)));
    backup(clone(ids.length ? ids.map((id) => all[id]) : [cur]), 'Feasibility ทุกโครงการ');
  };
  const told = (title, text) => { $('inTitle').textContent = title; $('inText').textContent = text; $('dIn').showModal(); };
  $('restore').onclick = () => { $('restoreFile').value = ''; $('restoreFile').click(); };
  $('restoreFile').onchange = async () => {
    const file = $('restoreFile').files[0];
    if (!file) return;
    let list;
    try {
      if (file.size > FeasBackup.MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 5 MB');
      list = FeasBackup.read(await file.text());
    } catch (e) { told('เปิดไฟล์ไม่ได้', e.message); return; }
    commit(); flush();
    // Always added beside what is here, never over it. A project that is already here is left alone.
    const here = Object.assign({}, projects, { [curId]: cur }), from = curId, added = [], names = [];
    const key = (p) => { try { return stable(reword(FeasBackup.clean(clone(p)))); } catch (e) { return ''; } };   // compare in the form a file has
    const known = new Set([...Object.values(SAMPLES), ...Object.values(here)].map(key)), used = new Set([...Object.values(SAMPLES), ...Object.values(here)].map((p) => p.name));
    let same = 0, failed = 0;
    list.forEach((p) => {
      if (known.has(key(p))) { same++; return; }
      known.add(key(p));
      const base = p.name;
      for (let n = 1; used.has(p.name); n++) p.name = base.slice(0, 100) + ' (จากไฟล์' + (n > 1 ? ' ' + n : '') + ')';
      const id = newId();
      projects[id] = p;
      try { open(id); } catch (e) { console.error(e); delete projects[id]; failed++; return; }   // never save what this page cannot show
      used.add(p.name); added.push(id); names.push(p.name);
    });
    open(added[0] || from);
    added.forEach((id) => { dirty[id] = clone(projects[id]); });
    if (added.length) { say('กำลังบันทึก'); flush(); location.hash = 'summary'; }
    told(added.length ? 'เพิ่มจากไฟล์แล้ว ' + added.length + ' โครงการ' : 'ไม่มีโครงการใหม่ในไฟล์นี้',
      [...names.slice(0, 10).map((n) => '• ' + n), names.length > 10 ? 'และอีก ' + (names.length - 10) + ' โครงการ' : '', same ? 'ข้าม ' + same + ' โครงการ เพราะมีข้อมูลเหมือนกันอยู่แล้ว' : '', failed ? 'เปิดไม่ได้ ' + failed + ' โครงการ จึงไม่ได้เพิ่ม' : ''].filter(Boolean).join('\n'));
  };

  // ---------- saving ----------
  // store: { put(id, project|null) } in the artifact database, or this browser when there is none.
  let store = null, savedNote = '', timer = 0;
  const dirty = {}, busy = {};
  const LOCAL = 'feas:projects';
  function say(text, action, run) {
    $('statusText').textContent = text;
    $('status').classList.toggle('rest', !action && (text === savedNote || text === 'กำลังบันทึก')); // a phone shows only news
    $('retry').hidden = !action;
    if (action) { $('retry').textContent = action; $('retry').onclick = run; }
  }
  function saveSoon() {
    projects[curId] = clone(cur);
    dirty[curId] = projects[curId];
    if (!store) return;
    say('กำลังบันทึก');
    clearTimeout(timer);
    timer = setTimeout(flush, 700);
  }
  function flush() {
    clearTimeout(timer);
    Object.keys(dirty).forEach((id) => { const p = dirty[id]; delete dirty[id]; queue(id, p); });
  }
  // One write at a time per project; only the newest waiting version is sent.
  async function queue(id, project) {
    if (!store) { if (project) dirty[id] = project; return; }
    if (busy[id]) { busy[id].next = { project }; return; }
    busy[id] = {};
    let failed = false;
    try { await store.put(id, project); }
    catch (e) {
      await new Promise((r) => setTimeout(r, 600 + Math.random() * 600));
      if (!busy[id].next) try { await store.put(id, project); } catch (e2) { failed = true; }
    }
    const next = busy[id].next;
    delete busy[id];
    if (next) { queue(id, next.project); return; }
    if (failed) {
      if (project && !dirty[id]) dirty[id] = project;
      say('บันทึกไม่สำเร็จ งานยังอยู่ในหน้านี้', 'ลองอีกครั้ง', () => { say('กำลังบันทึก'); project ? flush() : queue(id, null); });
    } else if (!Object.keys(busy).length && !Object.keys(dirty).length) say(savedNote);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && store) flush(); });

  const localStore = {
    all() { try { return JSON.parse(localStorage.getItem(LOCAL)) || {}; } catch (e) { return {}; } },
    async put(id, project) { const a = localStore.all(); if (project) a[id] = project; else delete a[id]; localStorage.setItem(LOCAL, JSON.stringify(a)); },
  };

  let ready = false, restored = null;
  function unlock(note) {
    ready = true; savedNote = note;
    let id = SAMPLE;
    try { id = localStorage.getItem('feas:last') || SAMPLE; } catch (e) { /* private browsing */ }
    if (restored) { Object.assign(projects, clone(restored.dirty)); Object.assign(dirty, clone(restored.dirty)); id = restored.id; }
    open(projects[id] || SAMPLES[id] ? id : SAMPLE);
    $('lock').disabled = false;
    ['new', 'copy', 'pick'].forEach((k) => { $(k).disabled = false; });
    say(note);
    if (Object.keys(dirty).length) flush();
  }
  function useLocal(note) { store = localStore; projects = localStore.all(); unlock(note); }

  async function connect() {
    const LOCAL_NOTE = 'บันทึกเฉพาะในเบราว์เซอร์นี้';
    if (!window.claude || !claude.use) { useLocal(LOCAL_NOTE); return; }
    claude.use('downloads').then((d) => { downloads = d; ['csv', 'xlsx', 'pdf', 'cashPdf', 'backOne', 'backAll'].forEach((k) => { $(k).hidden = !d; }); }).catch(() => {});
    const slow = setTimeout(() => { if (!ready) say('ยังเปิดข้อมูลที่บันทึกไว้ไม่ได้ กำลังลองต่อ', 'ทำงานในเบราว์เซอร์นี้ก่อน', () => { if (!ready) useLocal(LOCAL_NOTE); }); }, 10000);
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = db && user ? await user.id() : null;
      if (ready) return;
      if (!id) { clearTimeout(slow); useLocal(LOCAL_NOTE); return; }
      const mine = db.collection('data/users/' + id);   // private to this person
      const remote = { put: (pid, project) => (project ? mine.doc(pid).set({ project, savedAt: Date.now() }) : mine.doc(pid).delete()) };
      mine.onSnapshot((snap) => {
        if (snap.metadata.fromCache || (ready && store !== remote)) return;
        const seen = {};
        snap.docs.forEach((d) => { const p = d.data().project; if (p && Array.isArray(p.capex) && Array.isArray(p.vars) && Array.isArray(p.revenue) && Array.isArray(p.opex)) seen[d.id] = clone(p); });
        // Never let an older copy replace work that is still being saved here.
        [...Object.keys(dirty), ...Object.keys(busy)].forEach((pid) => { if (projects[pid]) seen[pid] = projects[pid]; else delete seen[pid]; });
        projects = seen;
        if (!ready) { clearTimeout(slow); store = remote; unlock('บันทึกแล้ว เห็นเฉพาะคุณ'); return; }
        const mineNow = projects[curId];
        const typing = $('lock').contains(document.activeElement) && document.activeElement.dataset.path;
        // Key order can differ after a round trip, so compare what the screen shows.
        if (mineNow && !typing && !dirty[curId] && !busy[curId] && stable(mineNow) !== stable(cur)) { cur = clone(mineNow); last = JSON.stringify(cur); undo = []; drawAll(); }
        else drawPicker();
      }, () => {
        clearTimeout(slow);
        if (!ready) useLocal(LOCAL_NOTE);
        else { store = null; say('การเชื่อมต่อขาด การแก้ไขต่อจากนี้ยังไม่ถูกบันทึก โปรดเปิดหน้าใหม่'); }
      });
    } catch (e) { clearTimeout(slow); if (!ready) useLocal(LOCAL_NOTE); }
  }
  const stable = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

  // Unsaved work survives a new version of the page.
  const hot = window.claude && claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => {
    const d = clone(dirty);
    Object.keys(busy).forEach((id) => { if (projects[id] && !d[id]) d[id] = clone(projects[id]); });
    return { id: curId, dirty: d };
  });
  const start = (data) => { if (data && data.dirty && data.id) restored = data; connect(); };

  ['new', 'copy', 'pick'].forEach((k) => { $(k).disabled = true; });
  drawAll(); route();
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
