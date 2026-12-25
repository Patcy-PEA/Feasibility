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
    return el('label', { className: width }, label, f, el('span', { className: 'hint' }));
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
    const about = [I('name', 'ชื่อรายการ', 'w6'), choice(group, l, 'mode', 'วิธีคิด', 'w6', MODES[group])], amount = [], price = [];
    if (l.mode === 'link') {
      const names = cur.revenue.filter((r) => r.mode !== 'fixed').map((r) => [r.id, r.name]);
      amount.push(choice(group, l, 'linkId', 'ใช้ปริมาณของรายได้', 'w6', [['', 'เลือกรายได้'], ...(group === 'benefits' ? [['all', 'ทุกรายการรวมกัน']] : []), ...names]), I('qty', 'หน่วยที่ใช้ต่อหน่วยขาย', 'w6'));
    }
    if (l.mode === 'unit') amount.push(I('qty', 'ปริมาณปีแรก', 'w12'), I('qtyUnit', 'หน่วย', 'w3'), I('qtyGrowth', 'เติบโต (%/ปี)', 'w3'), I('qtyMax', 'เพดานต่อปี (ถ้ามี)', 'w3', { placeholder: 'ไม่จำกัด' }));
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
  function sourceButton(v) {
    const n = (v.refs || []).length, b = el('button', { type: 'button', className: 'src-open' + (n || REFS[v.key] ? '' : ' none'), textContent: n ? 'แหล่งอ้างอิง (' + n + ')' : ECON[v.id] ? 'เปลี่ยนหรือเพิ่มแหล่งอ้างอิง' : REFS[v.key] ? 'ดูแหล่งอ้างอิง' : 'แนบแหล่งอ้างอิง' });
    b.dataset.src = v.id; b.setAttribute('aria-label', b.textContent + ' ของ ' + v.label);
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
    total.dataset.total = item.id; name.dataset.nameOf = item.id;
    return fold(item.id, { className: 'item' }, el('summary', {}, name, total, el('i')),
      ...fieldsFor(g, item).map(([title, fields]) => el('div', { className: 'part' }, el('h4', { textContent: title }), el('div', { className: 'fields' }, ...fields))),
      el('footer', {}, removeButton(g, item)));
  }

  const econ = (k) => { const v = (cur.econ || {})[k]; return v == null ? { rate: '7', scf: '0.7' }[k] : v; };
  function drawInputs() {
    $('name').value = cur.name;
    $('f-years').value = cur.years;
    $('f-rate').value = cur.discountRate;
    $('f-notes').value = cur.notes || '';
    $('f-econ.rate').value = econ('rate');
    $('f-econ.scf').value = econ('scf');
    ['rate', 'scf'].forEach((k) => { const v = econItem('econ.' + k); $('src-' + k).replaceChildren(...(v.refs ? v.refs.map(noted) : [refLink(v.key)]), sourceButton(v)); });
    $('vars').replaceChildren(...varSets().map(([title, list]) => el('div', { className: 'set-of' }, el('h3', { textContent: title }), el('div', { className: 'cells' }, ...list.map(varCell)))));
    ['capex', 'revenue', 'opex', 'benefits'].forEach((g) => $(g).replaceChildren(...(cur[g] || []).map((item) => lineItem(g, item))));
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
    opex: () => ({ name: 'ค่าใช้จ่ายใหม่', mode: 'fixed', price: '0', priceGrowth: '0', start: '', end: '' }),
  };
  document.querySelectorAll('[data-add]').forEach((b) => {
    b.onclick = () => {
      const g = b.dataset.add, item = Object.assign({ id: newId() }, BLANK[g]());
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
    if (t.id === 'name') cur.name = t.value;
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
    document.body.dataset.case = eco ? 'eirr' : 'firr';
    $('lensName').textContent = eco ? 'มุมมองเศรษฐศาสตร์ (EIRR)' : 'มุมมองการเงิน (FIRR)'; $('lensText').textContent = eco ? 'ดูว่าคุ้มต่อสังคมไหม นับประโยชน์ที่สังคมได้รับด้วย' : 'ดูว่าคุ้มเงินที่ลงทุนไหม นับเฉพาะเงินเข้าออกของโครงการ';
    const none = r.ok && !shown, some = !!(cur.benefits || []).length;
    document.body.classList.toggle('noecon', none);
    $('noEconText').textContent = some ? 'มีช่องในหมวดผลประโยชน์ทางเศรษฐกิจที่ต้องแก้ก่อน จึงจะคำนวณ EIRR ได้' : 'EIRR ต้องมีผลประโยชน์ต่อสังคมที่นอกเหนือจากรายได้ เช่น ลดมลพิษ หรือลดการนำเข้าน้ำมัน';
    $('noEconGo').textContent = some ? 'ไปแก้ผลประโยชน์' : 'ใส่ผลประโยชน์';
  }
  const setCase = (on) => { eco = on; stopAt = null; trayKeys = ''; try { localStorage.setItem('feas:case', on ? 'econ' : 'fin'); } catch (e) { /* private browsing */ } refresh(); };
  $('caseF').onclick = () => setCase(false); $('caseE').onclick = () => setCase(true);
  $('noEconGo').onclick = () => { location.hash = 'benefit'; if (!(cur.benefits || []).length) document.querySelector('[data-add=benefits]').click(); };

  // ---------- results ----------
  // The two cases side by side, then every assumption they share. All figures come from the open project.
  function drawCompare(r) {
    const run = r.ok && (cur.benefits || []).length ? model.engine.run(model.base, []).result : null, e = run && run.econ;
    $('compare').hidden = !e; if (!e) return;
    const big1 = (v) => { const b = model.base['vars:' + v.id], n = b == null ? NaN : b; return /^บาท/.test(v.unit || '') && Math.abs(n) >= 1e6 ? plain(n / 1e6) + ' ล้าน' + v.unit : (isFinite(n) ? plain(n) : v.value) + (v.pct ? '%' : v.unit ? ' ' + v.unit : ''); };
    const sets = varSets(), social = 'ผลประโยชน์ทางเศรษฐกิจ', pair = (a, b, help) => el('div', {}, el('dt', {}, a, help ? el('small', { textContent: help }) : ''), el('dd', { textContent: b }));
    const files = curId === SAMPLE ? ['Feas 50 hub_อัตรา.xlsx', 'Feas 50 hub_sen_eirr_อัตรา.xlsx'] : [];
    const card = (cls, title, asks, x, N, R, rate, rows, file) => el('article', { className: cls }, el('h3', { textContent: title }), el('p', { className: 'mute', textContent: asks }),
      el('p', { className: 'duo-n' }, el('span', { textContent: N }), el('b', { textContent: money(x.npv) }), el('span', { textContent: unit.name })),
      el('dl', {}, pair(R, x.irr == null ? 'หาค่าไม่ได้' : pct(x.irr)), pair('คืนทุน', yearsText(x.payback)), pair('อัตราคิดลด', pct(rate)), ...rows.map((y) => pair(...y)), ...(file ? [pair('ที่มา', file)] : [])));
    $('duo').replaceChildren(
      card('fin', 'การเงิน', 'โครงการได้เงินคืนคุ้มไหม', r, 'NPV', 'FIRR', r.discountRate, [['ผลตอบแทนที่นับ', 'รายได้ของโครงการ']], files[0]),
      card('soc', 'เศรษฐศาสตร์', 'สังคมได้ประโยชน์คุ้มไหม', { npv: e.npv, irr: e.irr, payback: E.payback(e.flows) }, 'ENPV', 'EIRR', run.econRate / 100,
        [['ผลตอบแทนที่นับ', 'รายได้ของโครงการ และ' + cur.benefits.map((l) => l.name).join(' ')], ...sets.filter(([k]) => k === social).flatMap(([, l]) => l).map((v) => [v.label.replace(/\s*\([^)]*\)/g, ''), big1(v)])], files[1]));
    $('same').replaceChildren(...[['โครงการ', [['อายุโครงการ', cur.years + ' ปี']]], ...sets.filter(([k]) => k !== social).map(([k, l]) => [k, l.map((v) => [v.label, big1(v), /O&M/.test(v.label) && VAR_HELP[v.key]])])]
      .map(([k, l]) => el('section', {}, el('h4', { textContent: k }), el('dl', {}, ...l.map((y) => pair(...y))))));
  }

  const VAR_HELP = {
    om_rate: 'O&M คือค่าดำเนินงานและบำรุงรักษา (Operation & Maintenance) เช่น ค่าตรวจเช็คและซ่อมเครื่องชาร์จ',
    om_growth: 'เผื่อค่าแรงและค่าอะไหล่ที่แพงขึ้น คิดเพิ่มจากปีก่อนหน้า',
  };
  const ROW_HELP = { 'ตัวคูณคิดลด': 'แปลงเงินปีนั้นเป็นค่าเงินวันนี้', 'มูลค่าปัจจุบัน': 'กระแสเงินสดสุทธิ × ตัวคูณ', 'มูลค่าปัจจุบันสะสม': 'ปีสุดท้ายคือ NPV' };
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
    if (!r.ok) {
      const first = r.errors[0], target = $('f-' + first.path) || document.querySelector('[data-path="' + CSS.escape(first.path) + '"]');
      const go = el('button', { textContent: 'ไปยังช่องที่ต้องแก้' });
      go.onclick = () => reveal(target);
      p.replaceChildren(el('p', { textContent: 'ต้องแก้ ' + r.errors.length + ' ช่องก่อนจึงจะคำนวณได้: ' + first.message }), ...(target ? [go] : []));
    }
    if (r.ok && shown) {
      const pvText = r.net.length > 4 ? [0, 1, 2].map(term).join(' + ') + ' + … + ' + term(r.net.length - 1) : r.net.map((_, t) => term(t)).join(' + ');
      $('formula').textContent = (eco ? 'ENPV = ' : 'NPV = ') + pvText + ' = ' + money(shown.npv) + ' ' + unit.name;
    } else $('formula').textContent = '';
    drawTotals(r, gains.lines); drawOverview(); if (shown) drawTable(shown); sens.update(); drawCompare(r); drawPicker();
  }
  const term = (t) => (t ? '(' + money(shown.net[t]) + ' ÷ ' + (1 + shown.discountRate).toFixed(4) + (t > 1 ? '^' + t : '') + ')' : '(' + money(shown.net[0]) + ')');

  const nameOf = (text) => { const v = cur.vars.find((x) => x.key === text.trim()); return v ? v.label + ' ' : ''; };
  function drawHints(r, more) {
    const errs = Object.fromEntries([...more, ...r.errors].map((e) => [e.path, e.message]));
    document.querySelectorAll('#lock [data-path]').forEach((f) => {
      const hint = f.parentElement.querySelector('.hint');
      if (!hint) return;
      const path = f.dataset.path, err = errs[path];
      f.setAttribute('aria-invalid', String(!!err));
      hint.className = err ? 'hint err' : 'hint';
      hint.textContent = err || '';
      if (err || f.tagName === 'SELECT' || !f.value.trim()) return;
      const [g, id, k] = path.split('.');
      const item = k ? cur[g].find((x) => x.id === id) : {};
      const key = k || g;
      if (!item || ['name', 'label', 'key', 'qtyUnit'].includes(key)) return;
      try {
        const v = E.evaluate(f.value, r.scope);
        if (!v.literal || /[^\d.,\s]/.test(f.value)) hint.textContent = nameOf(f.value) + '= ' + (isRate(item, key) ? plain(E.rate(f.value, r.scope) * 100) + '%' : plain(v.value));
        else if (v.value >= 1e6 && (/^บาท/.test(item.unit || '') || key === 'amount')) hint.textContent = 'เท่ากับ ' + plain(v.value / 1e6) + ' ล้านบาท';
      } catch (e) { /* the engine already reports it */ }
    });
  }

  function drawTotals(r, gains) {
    document.querySelectorAll('[data-name-of]').forEach((n) => { const x = ['vars', 'capex', 'revenue', 'opex', 'benefits'].flatMap((g) => cur[g] || []).find((y) => y.id === n.dataset.nameOf); if (x) n.textContent = x.label || x.name || 'ไม่มีชื่อ'; });
    document.querySelectorAll('#jump a').forEach((a) => a.classList.toggle('bad', !!$(a.hash.slice(1)).querySelector('[aria-invalid=true]')));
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
    $('tBenefits').textContent = all.length ? 'รวมตลอดโครงการ ' + money(sum(all.map(sum))) + ' ' + unit.name : '';
  }

  function tableRows(r) {
    const neg = (a) => a.map((x) => (x ? -x : 0));
    const of = (k) => r.lines.filter((l) => l.kind === k);
    return [
      ...of('revenue').map((l) => [l.name, l.values]), ['รวมรายได้', r.revenue, 1],
      ...of('opex').map((l) => [l.name, neg(l.values)]), ['รวมค่าใช้จ่าย', neg(r.opex), 1],
      ['EBITDA', r.revenue.map((x, t) => x - r.opex[t]), 1],
      ['เงินลงทุน', neg(r.capex)], ...of('benefit').map((l) => [l.name, l.values]), ...(r.benefits ? [['รวมผลประโยชน์ทางเศรษฐกิจ', r.benefits, 1]] : []), [r.benefits ? 'กระแสเงินสดสุทธิ รวมผลประโยชน์' : 'กระแสเงินสดสุทธิ', r.net, 1], ['กระแสเงินสดสะสม', r.cumulative],
      ['ตัวคูณคิดลด', r.discountFactor, 0, 1], ['มูลค่าปัจจุบัน', r.pv], ['มูลค่าปัจจุบันสะสม', r.cumulativePv, 1],
    ];
  }
  function drawTable(r) {
    $('cashUnit').textContent = r.ok ? 'หน่วย: ' + unit.name + ' ค่าติดลบคือเงินจ่ายออก' : 'แก้ช่องที่ผิดก่อน ตารางจึงจะแสดง';
    if (!r.ok) { $('table').replaceChildren(); return; }
    const head = el('tr', {}, el('th', { className: 'name', textContent: 'ปีที่' }), ...r.years.map((t) => el('th', { textContent: t })));
    $('table').replaceChildren(el('thead', {}, head), el('tbody', {}, ...tableRows(r).map(([name, values, sum, factor]) =>
      el('tr', { className: sum ? 'sum' : '' }, el('th', { className: 'name', scope: 'row' }, name, ROW_HELP[name] ? el('small', { textContent: ROW_HELP[name] }) : ''), ...values.map((x) => { const none = !factor && Math.abs(x) < 0.5 * unit.div / 10 ** unit.d; return el('td', { className: x < 0 && !none ? 'neg' : '', textContent: factor ? x.toFixed(4) : none ? '–' : money(x) }); })))));
  }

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
  const amountUnit = (f) => { const u = f.parts ? model.factors.find((x) => x.key === f.parts[0]).unit : unitOfRow(f); return (u === '%' ? '%' : ' ' + u) + (/^scale:(revenue|opex)$/.test(f.key) ? ' (ปีแรก)' : ''); };
  function setValue(f, text) {
    const typed = Number(String(text).replace(/[,%\s]/g, '').replace('−', '-')), blank = !String(text).trim(), whole = total(f) ? money2(total(f)) : 0;
    const x = blank ? model.base[f.key] : total(f) ? typed / whole * 100 : grouped(f) ? 100 + typed : typed * many(f);
    if (!Number.isFinite(x) || (f.min != null && x < f.min) || (f.max != null && x > f.max) || (f.integer && !Number.isInteger(x))) return false;
    if (!cur.sens) cur.sens = FeasSens.defaults(model);
    const list = cur.sens.changes, c = list.find((q) => q.key === f.key) || list[list.push({ key: f.key }) - 1];
    if (f.modes.includes('set')) Object.assign(c, { mode: 'set', value: x }); else Object.assign(c, { mode: 'pct', value: +(x / model.base[f.key] * 100 - 100).toFixed(9) });
    return true;
  }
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
        return [...top, el('tr', {}, el('td', {}, el('span', { textContent: nameOfRow(f) }), f.parts ? el('small', { className: 'joint', textContent: (f.key === 'group:price' ? 'ปรับราคา ' : 'ปรับ ') + f.parts.map((k) => nameOfRow(model.factors.find((x) => x.key === k)).replace(/\s*\([^)]*\)/g, '').replace(/^ราคาขาย(ช่วง)?\s*/, '')).join(' และ ') + ' พร้อมกัน เช่น -5 คือลด 5%' }) : '', el('span', { className: 'mu', textContent: unitOfRow(f) }), varOf(f) ? sourceButton(varOf(f)) : '', el('span', { className: 'hint' })), el('td'), el('td', {}, field), el('td', { className: 'u', textContent: unitOfRow(f) }))];
      }), ...items.map((c) => el('tr', { className: 'new' }, el('td', { textContent: 'รายการพิเศษ: ' + (c.name || '') }), el('td'), el('td', {}, el('button', { className: 'quiet', textContent: 'ลบ', onclick: () => { cur.sens.changes = cur.sens.changes.filter((x) => x !== c); commit(); refresh(); } })), el('td'))));
      const used = rows.map((f) => f.key), group = (label, test) => { const l = model.factors.filter((f) => test(f) && !used.includes(f.key)); return l.length ? [Object.assign(el('optgroup', {}, ...l.map((f) => el('option', { value: f.key, textContent: nameOfRow(f) }))), { label })] : []; };
      $('trayAdd').replaceChildren(el('option', { value: '', textContent: '+ เพิ่มตัวแปรอื่น' }), ...group('ตัวแปร', (f) => f.group === 'vars'), ...group('ยอดรวม', (f) => f.group === 'scale'), ...group('เวลา', (f) => f.group === 'other'), ...group('เศรษฐกิจ (EIRR)', (f) => /^econ:/.test(f.key)));
    }
    rows.forEach((f, i) => {
      const field = $('t-' + i), tr = field.closest('tr'), now = value(f.key);
      tr.cells[1].textContent = plain(+toShow(f, model.base[f.key]).toFixed(4));
      if (document.activeElement !== field || !tr.classList.contains('typing')) { field.value = plain(+toShow(f, now).toFixed(4)); mark2(tr, field, ''); }
      tr.classList.toggle('new', now !== model.base[f.key]);
    });
  }
  function mark2(tr, field, text) { field.setAttribute('aria-invalid', String(!!text)); const h = tr.querySelector('.hint'); h.textContent = text; h.className = text ? 'hint err' : 'hint'; }
  $('tray').addEventListener('input', (e) => {
    const f = model.factors.find((x) => x.key === e.target.dataset.key), tr = e.target.closest('tr');
    tr.classList.add('typing');
    const ok = setValue(f, e.target.value);
    mark2(tr, e.target, ok ? '' : f.integer ? 'กรอกจำนวนเต็ม' : 'กรอกเป็นตัวเลขที่ใช้ได้');
    if (ok) { tr.classList.toggle('new', value(f.key) !== model.base[f.key]); drawAnswer(); saveSoon(); }
  });
  $('tray').addEventListener('focusout', (e) => { const tr = e.target.closest('tr'); if (tr && tr.classList.contains('typing')) { tr.classList.remove('typing'); setTimeout(() => { if (result.ok) drawTray(); }); } });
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
  function drawSummary() {
    const r = shown, li = (cls, ...kids) => el('li', { className: cls }, ...kids), span = (t) => el('span', { textContent: t });
    ['marks', 'risks', 'proof', 'prose'].forEach((k) => $(k).replaceChildren());
    $('sumTitle').className = r.ok && r.npv >= 0 ? '' : 'low';
    $('copyProse').disabled = !r.ok;
    $('remarks').hidden = !r.ok; $('gains').hidden = !(r.ok && eco && r.benefits);
    if (!r.ok) { $('sumTitle').textContent = 'ยังสรุปไม่ได้'; ['sumText', 'riskTitle', 'riskNote'].forEach((k) => { $(k).textContent = ''; }); return; }
    const good = r.npv >= 0, life = r.years.length - 1, big = (x) => (unit.div > 1 ? money(x) + ' ล้านบาท' : money(x) + ' บาท'), whole = (x) => (unit.div > 1 ? plain(+(x / unit.div).toFixed(2)) + ' ล้านบาท' : big(x));
    // The verdict, then why: each figure is headed by the reason it gives for or against.
    const worth = (l) => l.reduce((s, x, t) => s + x * r.discountFactor[t], 0), ratio = (worth(r.revenue) + (r.benefits ? worth(r.benefits) : 0)) / (worth(r.opex) + worth(r.capex)); // each view holds only its own figures
    const RATE = eco ? 'EIRR' : 'FIRR', NPV = eco ? 'ENPV' : 'NPV', high = r.irr != null && r.irr >= r.discountRate;
    const why = (tool, text, reason, ok, small) => li(ok ? '' : 'low', span(tool), el('b', {}, text, ...(small ? [el('small', { textContent: small })] : [])), span(reason));
    const rateWhy = (ok, social, x) => (ok ? 'สูงกว่า' : 'ต่ำกว่า') + (social ? 'เกณฑ์ทางสังคม ' : 'ต้นทุนเงิน (WACC) ') + pct(x);
    $('sumTitle').textContent = eco ? (good ? 'คุ้มค่าต่อสังคม ถ้าเป็นไปตามแผน' : 'ยังไม่คุ้มค่าต่อสังคม ตามแผนนี้') : good ? 'น่าลงทุน ถ้าเป็นไปตามแผน' : 'ยังไม่น่าลงทุน ตามแผนนี้';
    $('sumText').textContent = 'เพราะลงทุน ' + whole(r.capexTotal) + ' ดำเนินงาน ' + life + ' ปี แล้วได้' + (eco ? 'ประโยชน์' : 'เงิน') + 'กลับมา' + (good ? 'มากกว่า' : 'น้อยกว่า') + 'ที่ลงทุน ' + big(Math.abs(r.npv)) + ' เมื่อคิดเป็นเงินวันนี้';
    $('marks').append(why(NPV, money(r.npv), good ? 'ได้คืนมากกว่าที่ลงทุน' : 'ได้คืนน้อยกว่าที่ลงทุน', good, unit.name),
      r.irr != null ? why(RATE, pct(r.irr), rateWhy(high, eco, r.discountRate), high) : li('', span(RATE), el('b', { textContent: r.irrs.length ? 'หลายค่า' : 'ไม่มี' }), span('ใช้ ' + NPV + ' ตัดสินแทน')),
      why('Payback', yearsText(r.payback), (r.payback != null ? 'คืนทุนก่อนครบอายุโครงการ ' : 'ไม่คืนทุนภายในอายุโครงการ ') + life + ' ปี', r.payback != null),
      ...(Number.isFinite(ratio) ? [why('B/C Ratio', fmt(ratio, 2) + ' เท่า', 'จ่าย 1 บาท ได้' + (eco ? 'ประโยชน์' : '') + 'กลับมา ' + fmt(ratio, 2) + ' บาท', ratio >= 1)] : []));
    // Only in the economic case: how much of the value is the project's own cash and how much is benefit to society.
    if (eco && r.benefits) {
      const soc = worth(r.benefits), names = (cur.benefits || []).map((l) => l.name);
      $('gainOwn').textContent = money(r.npv - soc); $('gainSoc').textContent = money(soc); $('gainAll').textContent = money(r.npv);
      $('gainName').textContent = names.length === 1 ? names[0] : 'ประโยชน์ต่อสังคม ' + names.length + ' รายการ';
      $('gainNote').textContent = 'หน่วย: ' + unit.name + ' เป็นเงินวันนี้ คิดลดที่ ' + pct(r.discountRate) + ' ทุกตัว';
    }
    // How far each main variable can move before the answer flips; the closest ones are the risks.
    const priced = cur.vars.filter((v) => cur.revenue.some((l) => String(l.price).trim() === v.key)).map((v) => 'vars:' + v.id);
    const parts = model.factors.filter((f) => f.parts).flatMap((f) => f.parts);
    const keys = [...new Set(['group:price', 'group:cost', ...[...model.ask, ...priced].filter((k) => !parts.includes(k)), 'scale:capex', ...(cur.vars.length ? [] : ['scale:revenue', 'scale:opex']), ...(eco ? (cur.benefits || []).map((l) => { const v = cur.vars.find((x) => x.key === String(l.price).trim()); return v ? 'vars:' + v.id : 'line:' + l.id; }) : [])])];
    const list = keys.map((k) => ({ f: model.factors.find((f) => f.key === k), p: model.base[k] ? judge().switching(model.base, k) : null })).filter((x) => x.f && x.p != null && Math.abs(x.p) <= 100 && !x.f.range).sort((a, b) => Math.abs(a.p) - Math.abs(b.p)).slice(0, 3);
    $('riskTitle').textContent = good ? 'โครงการยังคุ้มอยู่ ตราบใดที่' : 'โครงการจะคุ้ม ถ้าทำได้ข้อใดข้อหนึ่ง';
    const say2 = (f, x) => { const v = toShow(f, x), u = unitOfRow(f); return (Math.abs(v) >= 100 ? fmt(v, 0) : Math.abs(v) >= 10 ? fmt(v, 1) : fmt(v, 2)) + (u === '%' ? '%' : ' ' + u); };
    const partsText = (f) => f.parts.map((k) => plain(model.base[k])).join(f.key === 'group:cost' ? ' + ' : ' และ ') + ' ' + model.factors.find((x) => x.key === f.parts[0]).unit;
    // Each margin is one stretch of line, all on the same scale: from the plan to the point where the answer flips.
    const spanText = (f, k) => { const l = f.parts.map((x) => model.base[x] * k); return (f.key === 'group:cost' ? fmt(l.reduce((s, x) => s + x, 0), 2) : l.map((x) => fmt(x, 2)).join(' และ ')) + ' ' + model.factors.find((x) => x.key === f.parts[0]).unit; };
    const at = (f, k) => (grouped(f) ? spanText(f, k) : say2(f, model.base[f.key] * k));
    $('riskNote').textContent = list.length ? 'คิดทีละข้อ โดยให้ตัวเลขอื่นเป็นไปตามแผน' : '';
    $('risks').replaceChildren(...list.map(({ f, p }) => li('', el('b', { textContent: nameOfRow(f).replace(/\s*\([^)]*\)/g, '') }), el('strong', { textContent: (good ? (p > 0 ? 'ไม่เกิน ' : 'ไม่ต่ำกว่า ') : p > 0 ? 'เพิ่มเป็น ' : 'ลดเหลือ ') + at(f, 1 + p / 100) }),
        el('span', { textContent: 'ในแผนใช้ ' + at(f, 1) }), el('span', { textContent: (good ? (p > 0 ? 'เพิ่มได้อีก ' : 'ลดได้อีก ') : p > 0 ? 'ต้องเพิ่มอีก ' : 'ต้องลดอีก ') + fmt(Math.abs(p), 1) + '%' }))),
      ...(list.length ? [] : [li('mute', 'ไม่มีตัวแปรหลักตัวใดตัวเดียวที่เปลี่ยนคำตอบได้')]));
    // What the character points out: the tightest margin, the least proven number, and what is left out.
    const note = (head, text) => li('', el('b', { textContent: head }), span(text)), first = list[0];
    $('notesTitle').textContent = good ? 'ข้อสังเกต เรื่องที่ต้องระวัง' : 'ข้อสังเกต';
    $('notesPal').setAttribute('href', good ? '#palGood' : '#palWorry');
    $('notesList').replaceChildren(...[
      first && note(good ? 'ระวัง' + nameOfRow(first.f).replace(/\s*\([^)]*\)/g, '') : 'ทางที่เปลี่ยนน้อยที่สุด', (good ? (first.p > 0 ? 'เพิ่มขึ้น' : 'ลดลง') + 'เกิน ' + fmt(Math.abs(first.p), 1) + '% โครงการจะไม่คุ้ม' : (first.p > 0 ? 'เพิ่ม' : 'ลด') + nameOfRow(first.f).replace(/\s*\([^)]*\)/g, '') + ' ' + fmt(Math.abs(first.p), 1) + '% โครงการจึงจะคุ้ม')),
      note('ยังไม่รวมภาษีและดอกเบี้ย', 'ถ้านำมาคิดด้วย ผลตอบแทนจะต่ำกว่านี้'),
    ].filter(Boolean));
    // One row per topic: what it is, what the plan assumes, what would confirm it.
    const byKey = (key) => { const v = cur.vars.find((x) => x.key === key); return v && 'vars:' + v.id; }, gains = eco ? (cur.benefits || []).map((l) => byKey(String(l.price).trim()) || 'line:' + l.id) : [];
    const about = {
      [byKey('UR')]: ['สัดส่วนเวลาที่เครื่องชาร์จถูกใช้งานจริงใน 24 ชั่วโมง', 'ข้อมูลใช้งานจริงของแต่ละสถานี'],
      'group:cost': ['ค่าไฟที่ซื้อมาเพื่อขายต่อ ส่วน Ft คือค่าไฟที่ปรับขึ้นลงตามประกาศแต่ละงวด', 'อัตราค่าไฟที่จ่ายจริง และประกาศค่า Ft งวดล่าสุด'],
      'group:price': [byKey('peak_price') && byKey('offpeak_price') ? touNote() : 'ราคาที่เก็บจากลูกค้าต่อหน่วย', 'ราคาที่อนุมัติแล้ว เทียบกับราคาของคู่แข่ง'],
      'scale:capex': ['เงินที่ต้องจ่ายเพื่อสร้างและติดตั้งโครงการ', 'ใบเสนอราคาหรือราคากลาง ที่ครอบคลุมงานครบทุกส่วน'],
      ...Object.fromEntries(gains.map((g) => [g, ['ประโยชน์ที่สังคมได้รับ ไม่ใช่เงินเข้าโครงการ ใช้คิดเฉพาะ EIRR และ ENPV', 'ที่มาและวิธีคำนวณของตัวเลขนี้']])),
    };
    const topics = [...new Set([byKey('UR'), 'group:cost', 'group:price', ...list.map((x) => x.f.key), 'scale:capex', ...gains])].map((key) => model.factors.find((f) => f.key === key)).filter(Boolean);
    const cells = (name, what, plan, check) => el('tr', {}, el('th', { scope: 'row', textContent: name }), ...[['คืออะไร', what], ['ในแผนใช้', plan], ['ควรยืนยันด้วย', check]].map(([label, x]) => { const td = el('td', {}, ...[].concat(x)); td.dataset.label = label; return td; }));
    $('proof').replaceChildren(...topics.map((f) => cells(f.key === 'scale:capex' ? 'เงินลงทุน' : nameOfRow(f).replace(/\s*\([^)]*\)/g, ''), ...(([what, check]) => [what, f.key === 'scale:capex' ? whole(r.capexTotal) : f.parts ? partsText(f) : grouped(f) ? 'ตามที่กรอกไว้' : say2(f, model.base[f.key]), [check, ...refsOf((f.parts || [f.key]).map((k) => (cur.vars.find((v) => 'vars:' + v.id === k) || {}).key))]])(about[f.key] || ['ตัวเลขที่กรอกไว้ ซึ่งมีผลต่อคำตอบมาก', 'เอกสารหรือข้อมูลจริงที่รองรับ']))),
      cells('ภาษีและดอกเบี้ย', 'รายจ่ายที่ผลในหน้านี้ยังไม่ได้หักออก', 'ยังไม่รวม', 'ฝ่ายการเงินหรือบัญชี ว่าต้องนำมาคิดหรือไม่'));
    $('tryFields').replaceChildren(...topics.flatMap((f) => f.parts || [f.key]).map((key) => {
      const f = model.factors.find((x) => x.key === key), field = el('input', { inputMode: 'decimal', autocomplete: 'off' });
      field.dataset.key = key;
      return el('label', {}, nameOfRow(f).replace(/\s*\([^)]*\)/g, '') + ' (' + unitOfRow(f) + ')', field, el('span', { className: 'hint', textContent: 'ตามแผน ' + plain(+toShow(f, model.base[key]).toFixed(4)) }));
    }));
    $('tryHint').textContent = byKey('Ft') && Math.abs(model.base[byKey('Ft')] - 0.4) > 1e-9 ? 'เช่น ลองแก้ค่า Ft เป็น 0.40 ' : '';
    // The same figures as prose, for a memo: always both cases, whichever one is on screen.
    const all = model.engine.run(model.base, []).result, soc = all.econ, short = (f) => nameOfRow(f).replace(/\s*\([^)]*\)/g, ''), planOf = (f) => short(f) + ' ที่ ' + (f.parts ? partsText(f) : say2(f, model.base[f.key]));
    const against = (irr, rate, name) => (Math.abs(irr - rate) < 5e-5 ? 'เท่ากับ' : irr > rate ? 'สูงกว่า' : 'ต่ำกว่า') + name + ' ' + pct(rate) + (Math.abs(irr - rate) < 5e-5 ? '' : ' อยู่ ' + fmt(Math.abs(irr - rate) * 100, 2) + ' จุด');
    const returns = (x, rate, N, R, name) => N + ' เท่ากับ ' + big(x.npv) + (x.irr != null ? ' และ ' + R + ' เท่ากับ ' + pct(x.irr) + ' ซึ่ง' + against(x.irr, rate, name) : ' ส่วน ' + R + (x.many ? ' มีหลายค่า จึงใช้ ' : ' หาค่าไม่ได้ จึงใช้ ') + N + ' ตัดสิน');
    const back = (p) => (p == null ? ' และไม่คืนทุนภายในอายุโครงการ' : ' โดยคืนทุนใน ' + yearsText(p));
    const said = topics.filter((f) => f.key !== 'scale:capex' && !(cur.benefits || []).some((l) => f.key === 'line:' + l.id || f.key === byKey(String(l.price).trim())) && (f.parts || !grouped(f))).map(planOf);
    const yesF = all.npv >= 0, yesE = soc && soc.npv >= 0;
    const prose = [
      ['สมมติฐาน', 'โครงการใช้เงินลงทุน ' + whole(r.capexTotal) + ' และมีระยะเวลาดำเนินงาน ' + life + ' ปี' + (said.length ? ' โดยใช้' + said.map((t, n) => (n && n === said.length - 1 ? 'และ' : '') + t).join(' ') : ''),
        'การวิเคราะห์ทางการเงินใช้อัตราคิดลด (WACC) ' + pct(all.rate) + (soc ? ' ส่วนทางเศรษฐศาสตร์ใช้อัตราคิดลดทางสังคม ' + pct(all.econRate / 100) + ' และรวมผลประโยชน์ภายนอก ' + big(soc.benefits.find((x) => x) || 0) + ' ในปีแรก' : '') + ' ผลทั้งหมดยังไม่รวมภาษีและดอกเบี้ย'],
      ['ผลการวิเคราะห์', 'ด้านการเงิน ' + returns(all, all.rate, 'NPV', 'FIRR', ' WACC') + back(all.payback),
        soc ? 'ด้านเศรษฐศาสตร์ ' + returns(soc, all.econRate / 100, 'ENPV', 'EIRR', 'อัตราคิดลดทางสังคม') + back(E.payback(soc.flows)) : 'ยังไม่ได้วิเคราะห์ด้านเศรษฐศาสตร์ เพราะยังไม่ได้กรอกผลประโยชน์ต่อสังคม'],
      ['ข้อสรุป', 'ภายใต้สมมติฐานข้างต้น โครงการ' + (!soc ? (yesF ? 'คุ้มค่าทางการเงิน' : 'ยังไม่คุ้มค่าทางการเงิน') : yesF && yesE ? 'คุ้มค่าทั้งทางการเงินและทางเศรษฐศาสตร์' : yesF ? 'คุ้มค่าทางการเงิน แต่ยังไม่คุ้มค่าทางเศรษฐศาสตร์' : yesE ? 'คุ้มค่าทางเศรษฐศาสตร์ แต่ยังไม่คุ้มค่าทางการเงิน' : 'ยังไม่คุ้มค่าทั้งทางการเงินและทางเศรษฐศาสตร์'),
        (list.length ? 'ตัวแปรที่มีผลต่อคำตอบ' + (eco ? 'ทางเศรษฐศาสตร์' : 'ทางการเงิน') + 'มากที่สุดคือ' + short(list[0].f) + ' หาก' + (list[0].p > 0 ? 'เพิ่มขึ้น' : 'ลดลง') + 'เกิน ' + fmt(Math.abs(list[0].p), 1) + '% คำตอบจะเปลี่ยน ' : '') +
        'ก่อนอนุมัติควรยืนยันสมมติฐานหลักด้วยข้อมูลจริง'],
    ];
    $('prose').replaceChildren(...prose.map(([title, ...text]) => el('div', {}, el('h3', { textContent: title }), ...text.map((t) => el('p', { textContent: t })))));
    $('copyProse').onclick = async () => {
      try { await navigator.clipboard.writeText([cur.name, ...prose.map(([title, ...text]) => title + '\n' + text.join('\n'))].join('\n\n')); say('คัดลอกบทสรุปแล้ว'); } catch (e) { say('เบราว์เซอร์ไม่อนุญาตให้คัดลอก'); }
    };
  }

  // The summary's own fields write the same trial values as the Sensitivity page, never the plan.
  function drawTry() {
    const ok = result.ok && !!shown, fresh = ok && isNew(), run = (c) => lens(model.engine.run(model.base, c).result), rate = (x) => (!x ? '–' : x.irr != null ? pct(x.irr) : x.many ? 'หลายค่า' : 'ไม่มี');
    $('tryout').hidden = !ok; $('tryReset').hidden = !fresh; $('tryMore').hidden = !fresh; if (!ok) return;
    $('tryFields').querySelectorAll('input').forEach((field) => {
      const f = model.factors.find((x) => x.key === field.dataset.key); if (!f) return;
      const now = value(f.key); field.classList.toggle('new', now !== model.base[f.key]);
      if (document.activeElement !== field) { field.value = plain(+toShow(f, now).toFixed(4)); field.setAttribute('aria-invalid', 'false'); }
    });
    const a = run([]), b = fresh ? run(changesNow()) : null;
    const line = (name, f, bad, raw, gap) => { const x = a && raw(a), y = b && raw(b), d = x != null && y != null ? y - x : null;
      return el('tr', {}, el('th', { scope: 'row', textContent: name }), el('td', { textContent: a ? f(a) : '–' }), el('td', { className: b && bad(b) ? 'low' : '' }, b ? f(b) : '–', d == null ? '' : el('small', { textContent: Math.abs(d) < 1e-9 ? 'เท่าเดิม' : (d > 0 ? 'เพิ่มขึ้น ' : 'ลดลง ') + gap(Math.abs(d)) }))); };
    $('tryResult').replaceChildren(line((eco ? 'ENPV (' : 'NPV (') + unit.name + ')', (x) => money(x.npv), (x) => x.npv < 0, (x) => x.npv, money), line(eco ? 'EIRR' : 'FIRR', rate, (x) => x.irr != null && x.irr < x.rate, (x) => x.irr, (d) => fmt(d * 100, 2) + ' จุด'),
      line('คืนทุน', (x) => yearsText(x.payback), (x) => x.payback == null, (x) => x.payback, (d) => fmt(d, 1) + ' ปี'));
    const says = $('trySays'), kind = eco ? 'คุ้มค่าต่อสังคม' : 'คุ้มลงทุนทางการเงิน', was = a && a.npv >= 0, is = b && b.npv >= 0;
    says.className = b && !is ? 'low' : ''; const verdict = !fresh ? 'แก้ตัวเลขช่องใดก็ได้ แล้วดูผลใหม่เทียบกับผลเดิม' : !b ? 'คำนวณไม่ได้ด้วยตัวเลขชุดนี้' : is ? (was ? 'ถ้าเปลี่ยนแบบนี้ ยัง' : 'ถ้าเปลี่ยนแบบนี้ จะ') + kind : 'ถ้าเปลี่ยนแบบนี้ จะไม่' + kind;
    if (!says.firstChild) says.innerHTML = '<svg class="pal" aria-hidden="true"><use/></svg><span></span>';
    says.querySelector('use').setAttribute('href', (b || a) && (b || a).npv >= 0 ? '#palGood' : '#palWorry'); says.lastChild.textContent = verdict;
  }
  // Worked out without being asked: how far each variable goes, alone, before the answer turns. The value shown is rounded to the far side, so trying it really does turn it.
  let flipKey = '';
  function drawFlips() {
    const base = result.ok && judge().run(model.base, []).result; $('flips').hidden = !base; if (!base) { flipKey = ''; return; }
    const rows = trayRows().filter((f) => f.modes.includes('pct') || f.parts), key = JSON.stringify([curId, eco, base.npv, unit, rows.map((f) => [f.key, f.name, model.base[f.key]])]);
    if (key === flipKey) return; flipKey = key;
    const good = base.npv >= 0, N = eco ? 'ENPV' : 'NPV', round = (v, up) => { const k = 10 ** (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : Math.abs(v) >= 1 ? 2 : 3); return (up ? Math.ceil(v * k) : Math.floor(v * k)) / k; };
    const all = rows.map((f) => {
      const b = model.base[f.key], p = b ? judge().switching(model.base, f.key, -99, 5000) : null; if (p == null) return { f };
      const up = p * b > 0, v = round(toShow(f, b * (1 + p / 100)), up);
      return { f, p, up, v, change: grouped(f) ? v : (v / toShow(f, b) - 1) * 100 };
    }), found = all.filter((x) => x.p != null).sort((x, y) => Math.abs(x.p) - Math.abs(y.p)), rest = all.filter((x) => x.p == null), short = (f) => nameOfRow(f).replace(/\s*\([^)]*\)/g, '');
    $('flips').className = good ? 'sheet' : 'sheet up';
    $('flipTitle').textContent = good ? 'เปลี่ยนเท่าไร ' + N + ' ถึงติดลบ' : 'เปลี่ยนเท่าไร ' + N + ' ถึงกลับมาเป็นบวก'; $('flipHead').textContent = good ? N + ' ติดลบเมื่อ' : N + ' เป็นบวกเมื่อ';
    $('flipNote').textContent = 'คำนวณให้แล้วทีละตัว โดยให้ตัวอื่นเป็นไปตามแผน ตัวที่อยู่บนสุดเปลี่ยนน้อยที่สุดก็พลิกผล';
    $('flipRows').replaceChildren(...found.map((x) => { const u = amountUnit(x.f).trim();
      return el('tr', {}, el('th', { scope: 'row', textContent: short(x.f) }), el('td', { textContent: grouped(x.f) ? amount(x.f, 1) : plain(+toShow(x.f, model.base[x.f.key]).toFixed(4)) }),
        el('td', {}, el('b', { textContent: (x.up ? 'เพิ่มเป็น ' : 'ลดเหลือ ') + (grouped(x.f) ? amount(x.f, 1 + x.v / 100) : plain(x.v)) }), el('small', { textContent: ' ' + u })),
        el('td', { textContent: (x.change > 0 ? '+' : '') + fmt(x.change, Math.abs(x.change) >= 100 ? 0 : 1) + '%' }),
        el('td', {}, el('button', { textContent: 'ลองค่านี้', 'aria-label': 'ลองค่านี้กับ' + short(x.f), onclick: () => {
          if (!cur.sens) cur.sens = FeasSens.defaults(model);
          cur.sens.changes = []; if (!setValue(x.f, String(x.v))) { say('ใช้ค่านี้ไม่ได้'); return; }
          commit(); refresh(); $('tray').closest('.sheet').scrollIntoView({ block: 'start' }); say('ใส่ค่าใหม่ของ' + short(x.f) + 'แล้ว');
        } }))); }));
    $('flipRest').textContent = rest.length ? 'เปลี่ยนตัวเดียวแล้วผลไม่พลิก: ' + rest.map((x) => short(x.f)).join(', ') : '';
  }
  $('rename').addEventListener('click', () => { $('name').focus(); $('name').select(); });
  $('tryFields').addEventListener('input', (e) => {
    const f = model.factors.find((x) => x.key === e.target.dataset.key), ok = f && setValue(f, e.target.value);
    e.target.setAttribute('aria-invalid', String(!ok));
    if (ok) { drawTray(); drawAnswer(); saveSoon(); }
  });
  $('tryFields').addEventListener('focusin', (e) => { if (e.target.select) e.target.select(); });
  $('tryFields').addEventListener('focusout', () => setTimeout(drawTry));
  $('tryReset').onclick = () => $('s-reset').click();

  function drawAnswer() {
    drawTry(); drawFlips();
    const ok = result.ok, fresh = ok && isNew();
    $('after').hidden = !fresh;
    $('result').classList.toggle('changed', fresh);
    if (!ok) { $('verdict').textContent = 'ยังคำนวณไม่ได้'; $('verdict').className = 'low'; $('result').tBodies[0].replaceChildren(); $('caution').textContent = ''; $('impact').hidden = true; trial = null; drawTrial(); return; }
    const run = (c) => model.engine.run(model.base, c).result, a0 = run([]), b0 = fresh ? run(changesNow()) : a0, a = lens(a0), b = lens(b0), none = '–';
    const rate = (x) => (!x ? none : x.irr != null ? pct(x.irr) : x.many ? 'หลายค่า' : 'ไม่มี');
    const gap = (x, y, text) => (fresh && a && b && x != null && y != null ? (Math.abs(y - x) < 1e-9 ? 'เท่าเดิม' : (y > x ? '+' : '') + text(y - x)) : ''), points = (d) => fmt(d * 100, 2) + ' จุด';
    const row = (name, f, low, raw, text) => el('tr', {}, el('td', { textContent: name }), el('td', { textContent: a ? f(a) : none }), el('td', { className: b && low(b) ? 'low' : '' }, b ? f(b) : none), el('td', { textContent: gap(a && raw(a), b && raw(b), text) }));
    $('result').tBodies[0].replaceChildren(row((eco ? 'ENPV (' : 'NPV (') + unit.name + ')', (r) => money(r.npv), (r) => r.npv < 0, (r) => r.npv, money), row(eco ? 'EIRR' : 'FIRR', rate, (r) => r.irr != null && r.irr < r.rate, (r) => r.irr, points),
      row('คืนทุน', (r) => yearsText(r.payback), (r) => r.payback == null, (r) => r.payback, (d) => fmt(d, 1) + ' ปี'));
    drawImpact(a0, b0, fresh); trial = [a0, b0, fresh]; drawTrial();
    $('verdict').textContent = !b ? 'ยังคำนวณไม่ได้' : (b.npv >= 0 ? '' : 'ไม่') + (eco ? 'คุ้มค่าต่อสังคม' : 'คุ้มลงทุนทางการเงิน'); $('verdict').className = b && b.npv >= 0 ? '' : 'low';
    $('caution').textContent = b ? '' : model.settings.message;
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
    const every = Math.ceil(n / 5); for (let t = 0; t <= n; t += every) svg.append(text(X(t), H - 4, t ? String(t) : 'ปีที่ 0', { 'text-anchor': t ? 'middle' : 'start', style: 'fill:var(--mute)' }));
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
      ...(eco && a.econ && b.econ ? [cells('sum', 'ผลประโยชน์ทางเศรษฐกิจ', pick(a.econ.benefits), pick(b.econ.benefits), 1), cells('sum', 'กระแสเงินสดสุทธิ รวมผลประโยชน์', pick(a.econ.flows), pick(b.econ.flows), 1)] : []));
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
    svg.replaceChildren(); $('stop').replaceChildren();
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
    $('stop').replaceChildren(el('div', {}, el('dd', { textContent: 'ปีที่ ' + at })), row('รายได้', r.revenue[at]), row('ค่าใช้จ่าย', r.opex[at]), ...(r.benefits ? [row('ผลประโยชน์', r.benefits[at])] : []), ...(r.capex[at] ? [row('เงินลงทุน', r.capex[at])] : []), row(r.benefits ? 'สะสม' : 'เงินสดสะสม', c[at]), el('div', { className: 'mute', textContent: 'หน่วย: ' + unit.name }));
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
    $('del').textContent = SAMPLES[curId] ? 'คืนค่าตัวอย่าง' : 'ลบ';
    $('del').disabled = !!SAMPLES[curId] && JSON.stringify(cur) === JSON.stringify(original(curId));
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
    f.setAttribute('aria-invalid', String(!!message));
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
    const bad = [...E.calculate(p).errors, ...FeasSens.benefits(p).errors].filter((x) => at[x.path]);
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
  $('del').onclick = () => {
    const sample = !!SAMPLES[curId];
    $('delTitle').textContent = sample ? 'คืนค่าโครงการตัวอย่าง' : 'ลบโครงการนี้';
    $('delText').textContent = sample ? 'สิ่งที่แก้ไว้ในโครงการตัวอย่างจะหายไป' : '"' + cur.name + '" จะถูกลบถาวร';
    $('delYes').textContent = sample ? 'คืนค่า' : 'ลบโครงการ';
    $('dDel').showModal();
  };
  $('delYes').onclick = () => {
    $('dDel').close();
    const id = curId;
    delete projects[id]; delete dirty[id];
    queue(id, null);
    open(SAMPLES[id] ? id : SAMPLE);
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
  addEventListener('hashchange', route);
  document.querySelectorAll('#panes>section').forEach((s) => {
    const next = s.nextElementSibling;
    s.append(el('div', { className: 'onward' }, el('a', next ? { href: '#' + next.id, textContent: 'ถัดไป: ' + next.querySelector('h2').textContent } : { href: '#summary', textContent: 'ดูสรุป' })));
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
      say('กำลังสร้างไฟล์ ' + name + '…');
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
    try { await downloads.save({ filename: cleanName(name) + ' ' + day + '.json', data: FeasBackup.write(list, d) }); say('สำรอง ' + list.length + ' โครงการแล้ว'); }
    catch (e) { say('บันทึกไฟล์สำรองไม่สำเร็จ ลองอีกครั้งได้'); }
  }
  $('backOne').onclick = () => backup([clone(cur)], 'สำรอง ' + cur.name);
  $('backAll').onclick = () => {
    const all = Object.assign({}, projects, { [curId]: cur });
    const ids = Object.keys(all).filter((id) => !SAMPLES[id] || stable(all[id]) !== stable(original(id)));
    backup(clone(ids.length ? ids.map((id) => all[id]) : [cur]), 'สำรอง Feasibility ทุกโครงการ');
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
    } catch (e) { told('นำเข้าไม่ได้', e.message); return; }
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
      for (let n = 1; used.has(p.name); n++) p.name = base.slice(0, 100) + ' (นำเข้า' + (n > 1 ? ' ' + n : '') + ')';
      const id = newId();
      projects[id] = p;
      try { open(id); } catch (e) { console.error(e); delete projects[id]; failed++; return; }   // never save what this page cannot show
      used.add(p.name); added.push(id); names.push(p.name);
    });
    open(added[0] || from);
    added.forEach((id) => { dirty[id] = clone(projects[id]); });
    if (added.length) { say('กำลังบันทึก…'); flush(); location.hash = 'summary'; }
    told(added.length ? 'นำเข้าแล้ว ' + added.length + ' โครงการ' : 'ไม่มีโครงการใหม่ให้นำเข้า',
      [...names.slice(0, 10).map((n) => '• ' + n), names.length > 10 ? 'และอีก ' + (names.length - 10) + ' โครงการ' : '', same ? 'ข้าม ' + same + ' โครงการ เพราะมีข้อมูลเหมือนกันอยู่แล้ว' : '', failed ? 'เปิดไม่ได้ ' + failed + ' โครงการ จึงไม่ได้นำเข้า' : ''].filter(Boolean).join('\n'));
  };

  // ---------- saving ----------
  // store: { put(id, project|null) } in the artifact database, or this browser when there is none.
  let store = null, savedNote = '', timer = 0;
  const dirty = {}, busy = {};
  const LOCAL = 'feas:projects';
  function say(text, action, run) {
    $('statusText').textContent = text;
    $('retry').hidden = !action;
    if (action) { $('retry').textContent = action; $('retry').onclick = run; }
  }
  function saveSoon() {
    projects[curId] = clone(cur);
    dirty[curId] = projects[curId];
    if (!store) return;
    say('กำลังบันทึก…');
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
      say('บันทึกไม่สำเร็จ งานยังอยู่ในหน้านี้', 'ลองอีกครั้ง', () => { say('กำลังบันทึก…'); project ? flush() : queue(id, null); });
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
