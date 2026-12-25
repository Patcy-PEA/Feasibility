/*
 * Excel and PDF files of one project. No page code: app.js passes the project, its
 * result from engine.js and the sensitivity tables, and saves the file this returns.
 *
 *   input = { project, result, tables, unit, date, eco }; eco: the reader is looking at the economic case, so the PDF opens with it
 *   FeasExport.workbook(ExcelJS, input)  -> Promise of the .xlsx contents
 *   FeasExport.document(input)           -> pdfmake document definition
 *
 * The workbook keeps live formulas, so changing an assumption in Excel recalculates it.
 * report-regular.ttf and report-bold.ttf are Sarabun (SIL Open Font License 1.1), renamed
 * and given an empty zero-width space, which marks where Thai words may break.
 */
(function (root) {
  'use strict';
  const E = root.FeasEngine || require('./engine.js');
  const VARS = 'สมมติฐาน', LINES = 'รายการ', CASH = 'กระแสเงินสด', ECON = 'เศรษฐศาสตร์';
  const MODE = { unit: 'ปริมาณ × ราคาต่อหน่วย', fixed: 'จำนวนเงินต่อปี', link: 'ใช้ปริมาณเดียวกับรายได้', pctCapex: '% ของเงินลงทุน', pctRevenue: '% ของรายได้' };
  const blank = (s) => s == null || String(s).trim() === '';
  const col = (n) => (n > 26 ? col(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + (n - 1) % 26);
  const irrText = (r) => (r.irrs.length ? 'หลายค่า' : 'ไม่มี');
  const verdict = (r) => (r.npv >= 0 ? 'คุ้มค่าทางการเงิน เพราะ NPV ไม่ติดลบ' : 'ไม่คุ้มค่าทางการเงิน เพราะ NPV ติดลบ') + ' ตามสมมติฐานชุดนี้';
  const share = (l) => l.mode === 'pctCapex' || l.mode === 'pctRevenue';

  /*
   * Economic case, or null when the project has no benefit lines. Benefits are revenue plus the benefit
   * lines. The main result uses costs as entered; costs x SCF (NESDC manual) is given for comparison.
   */
  function economics(project, r) {
    if (!(project.benefits || []).length) return null;
    const got = (root.FeasSens || require('./sens.js')).benefits(project);
    if (!got.ok) return { errors: got.errors };
    const set = Object.assign({ rate: '7', scf: '0.7' }, project.econ);
    const plainNumber = (v) => Number(String(v).replace(/[,\s%]/g, ''));   // both settings are numbers, never formulas
    const rate = plainNumber(set.rate) / 100, scf = plainNumber(set.scf);
    const lines = project.benefits.map((l) => ({ line: l, values: got.lines[l.id] }));
    const total = r.years.map((t) => r.revenue[t] + lines.reduce((s, l) => s + l.values[t], 0));
    const version = (factor) => {
      const flows = total.map((x, t) => x - factor * (r.capex[t] + r.opex[t])), roots = E.irrs(flows);
      return { flows, npv: E.npv(rate, flows), irr: roots.length === 1 ? roots[0] : null, irrs: roots };
    };
    return { set, rate, scf, lines, total, plain: version(1), adjusted: version(scf) };
  }
  const harm = (project) => (project.benefits || []).some((l) => l.side === 'loss');
  const mateName = (t) => (t && t.oneWayMate ? t.oneWayMate[0][0] : '');   // the partner table's own figure, IRR beside NPV
  const NOECO = 'ไม่ได้แสดง EIRR และ ENPV เพราะข้อมูลผลประโยชน์ทางเศรษฐศาสตร์ยังมีช่องที่ต้องแก้';
  // Ids of the revenue lines whose quantity a line follows.
  const linked = (project, l) => (l.linkIds ? l.linkIds : l.linkId === 'all' ? project.revenue.filter((x) => x.mode !== 'fixed').map((x) => x.id) : [l.linkId]);
  const linkName = (project, l) => (l.linkIds || l.linkId === 'all' ? 'ทุกรายการรวมกัน' : (project.revenue.find((x) => x.id === l.linkId) || {}).name || '');

  // ---------- Excel ----------
  async function workbook(ExcelJS, { project, result: r, tables, date }) {
    const wb = new ExcelJS.Workbook();
    wb.created = date;
    wb.calcProperties.fullCalcOnLoad = true;
    const MONEY = '#,##0;[Red]-#,##0;0', NUM = '#,##0.####', PCT = '0.00%';
    const font = { name: 'Tahoma', size: 10 };
    const view = (x, y) => [{ state: 'frozen', xSplit: x, ySplit: y, showGridLines: false }];
    const sum = wb.addWorksheet('สรุปผล', { views: [{ showGridLines: false }] });
    const va = wb.addWorksheet(VARS, { views: view(0, 3) });
    const li = wb.addWorksheet(LINES, { views: view(1, 3) });
    const cf = wb.addWorksheet(CASH, { views: view(1, 3) });
    const found = economics(project, r), eco = found && !found.errors ? found : null, ec = eco && wb.addWorksheet(ECON, { views: view(1, 3) });

    const put = (ws, at, value, format, style) => {
      const c = ws.getCell(at);
      c.value = value;
      c.font = Object.assign({}, font, style && style.font);
      if (format) c.numFmt = format;
      if (style && style.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style.fill } };
      if (style && style.align) c.alignment = style.align;
      return c;
    };
    const INPUT = { font: { color: { argb: 'FF0000FF' } } };
    const HEAD = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: 'FF101418', align: { vertical: 'middle', wrapText: true } };
    const RIGHT = Object.assign({}, HEAD, { align: Object.assign({ horizontal: 'right' }, HEAD.align) });
    const BOLD = { font: { bold: true } };
    const title = (ws, text, note) => { put(ws, 'A1', text, null, { font: { bold: true, size: 14 } }); put(ws, 'A2', note, null, { font: { color: { argb: 'FF5F6870' } } }); };
    const header = (ws, row, names, right) => names.forEach((n, i) => put(ws, col(i + 1) + row, n, null, right && right.includes(i) ? RIGHT : HEAD));

    // Assumptions: every formula elsewhere points at these cells.
    title(va, 'สมมติฐาน', 'ตัวเลขสีน้ำเงินแก้ไขได้ ผลลัพธ์ทุกชีตจะคำนวณใหม่ ยกเว้นชีต Sensitivity');
    header(va, 3, ['รายการ', 'ชื่อย่อ', 'ค่า', 'หน่วย'], [2]);
    const refs = {};
    (project.vars || []).forEach((v, i) => {
      const n = i + 4;
      refs[v.key] = "'" + VARS + "'!$C$" + n;
      put(va, 'A' + n, v.label || v.key); put(va, 'B' + n, v.key);
      put(va, 'C' + n, r.scope[v.key], v.pct ? PCT : NUM, INPUT);
      put(va, 'D' + n, v.pct ? '%' : v.unit || '');
    });

    // A field as the user wrote it: a plain number stays an input, a formula stays a formula.
    const formula = (source) => E.parse(source, {
      number: (n) => String(n), name: (id) => refs[id], negate: (a) => '(0-' + a + ')', percent: (a) => '(' + a + '/100)', binary: (op, a, b) => '(' + a + op + b + ')',
    });
    const field = (ws, at, source, format, isRate) => {
      const value = isRate ? E.rate(source, r.scope) : E.evaluate(source, r.scope).value;
      if (typeof source === 'number' || /^[\s\d.,%-]+$/.test(source)) return put(ws, at, value, format, INPUT);
      const f = formula(source);
      return put(ws, at, { formula: f.literal && isRate ? f.value + '/100' : f.value, result: value }, format);
    };
    const next = (project.vars || []).length + 5;
    put(va, 'A' + next, 'อัตราคิดลด (WACC)'); field(va, 'C' + next, project.discountRate, PCT, true);
    put(va, 'A' + (next + 1), 'อายุโครงการ (ปี)'); put(va, 'C' + (next + 1), r.years.length - 1, '0');
    put(va, 'D' + (next + 1), 'จำนวนปีในไฟล์คงที่ หากเปลี่ยนให้ส่งออกใหม่จากแอป');
    if (eco) {
      put(va, 'A' + (next + 2), 'อัตราคิดลดทางสังคม'); put(va, 'C' + (next + 2), eco.rate, PCT, INPUT);
      put(va, 'A' + (next + 3), 'ตัวปรับค่าต้นทุน (SCF)'); put(va, 'C' + (next + 3), eco.scf, NUM, INPUT);
    }
    const SOCIAL = "'" + VARS + "'!$C$" + (next + 2), SCF = "'" + VARS + "'!$C$" + (next + 3);
    const RATE = "'" + VARS + "'!$C$" + next, LIFE = r.years.length - 1;

    // One row per investment, revenue or cost.
    title(li, 'รายการเงินลงทุน รายได้ และค่าใช้จ่าย', 'ค่าของปีแรกที่เกิดรายการ การเติบโตเริ่มปีถัดไป');
    header(li, 3, ['รายการ', 'ประเภท', 'วิธีคิด', 'ปริมาณปีแรก / อัตราต่อหน่วยขาย', 'หน่วย', 'ปริมาณเติบโต', 'เพดานปริมาณ', 'จำนวนเงิน / ราคา / สัดส่วน', 'เพิ่มขึ้นต่อปี', 'เริ่มปีที่', 'ถึงปีที่'], [3, 5, 6, 7, 8, 9, 10]);
    let n = 4;
    const at = {};
    const year = (cell, source, dflt) => (blank(source) ? put(li, cell, dflt, '0', INPUT) : field(li, cell, source, '0'));
    const growth = (cell, source) => (blank(source) ? put(li, cell, 0, PCT, INPUT) : field(li, cell, source, PCT, true));
    [['capex', 'เงินลงทุน'], ['revenue', 'รายได้'], ['opex', 'ค่าใช้จ่าย'], ...(eco ? [['benefits', 'ผลประโยชน์']] : [])].forEach(([g, kind]) => (project[g] || []).forEach((l) => {
      at[l.id] = n;
      put(li, 'A' + n, l.name || ''); put(li, 'B' + n, l.side === 'loss' ? 'ผลเสียต่อสังคม' : kind);
      if (g === 'capex') {
        put(li, 'C' + n, 'จ่ายครั้งเดียว'); field(li, 'H' + n, l.amount, MONEY); year('J' + n, l.year, 0);
      } else {
        const mode = l.mode || 'fixed';
        put(li, 'C' + n, MODE[mode] + (mode === 'link' ? ': ' + linkName(project, l) : ''));
        if (mode === 'unit' || mode === 'link') {
          if (blank(l.qty)) put(li, 'D' + n, 1, NUM, INPUT); else field(li, 'D' + n, l.qty, NUM);
          put(li, 'E' + n, l.qtyUnit || '');
        }
        if (mode === 'unit') { growth('F' + n, l.qtyGrowth); if (!blank(l.qtyMax)) field(li, 'G' + n, l.qtyMax, NUM); }
        field(li, 'H' + n, l.price, share(l) ? PCT : '#,##0.00##', share(l));
        if (mode !== 'pctRevenue') growth('I' + n, l.priceGrowth);
        year('J' + n, l.start, 1); year('K' + n, l.end, LIFE);
      }
      n++;
    }));
    const L = (c, id) => "'" + LINES + "'!$" + c + '$' + at[id];

    // Cash flow, year 0 in column B.
    title(cf, 'กระแสเงินสดรายปี', 'หน่วย: บาท ค่าติดลบคือเงินจ่ายออก');
    header(cf, 3, ['ปีที่']);
    const C = r.years.map((t) => col(t + 2)), last = C[LIFE];
    r.years.forEach((t) => put(cf, C[t] + 3, t, '0', HEAD));
    let row = 4;
    const add = (name, cell, values, format, bold) => {
      const here = row++;
      put(cf, 'A' + here, name, null, bold ? BOLD : null);
      r.years.forEach((t) => {
        const c = put(cf, C[t] + here, { formula: cell(C[t], t), result: values[t] }, format || MONEY, bold ? BOLD : null);
        if (bold) c.border = { top: { style: 'thin' } };
      });
      return here;
    };
    const section = (name) => { put(cf, 'A' + row, name, null, { font: { bold: true, color: { argb: 'FF5F6870' } } }); row++; };
    const results = Object.fromEntries(r.lines.map((l) => [l.id, l]));
    const active = (id, c, body) => 'IF(AND(' + c + '$3>=' + L('J', id) + ',' + c + '$3<=' + L('K', id) + '),' + body + ',0)';
    const grow = (rateCol, id, c) => '*(1+' + L(rateCol, id) + ')^(' + c + '$3-' + L('J', id) + ')';
    const total = (from, to, c) => (to >= from ? 'SUM(' + c + from + ':' + c + to + ')' : '0');
    const minus = (a) => a.map((x) => (x ? -x : 0));

    const qty = {};
    const counted = ['revenue', 'opex'].flatMap((g) => (project[g] || []).filter((l) => l.mode === 'unit' || l.mode === 'link'));
    if (counted.length) section('ปริมาณ');
    counted.forEach((l) => {
      qty[l.id] = add(l.name + (l.qtyUnit ? ' (' + l.qtyUnit + ')' : ''), (c) => {
        if (l.mode === 'link') return qty[l.linkId] ? c + qty[l.linkId] + '*' + L('D', l.id) : '0';
        const want = L('D', l.id) + grow('F', l.id, c);
        return active(l.id, c, blank(l.qtyMax) ? want : 'MIN(' + want + ',' + L('G', l.id) + ')');
      }, results[l.id].quantity, '#,##0');
    });

    section('รายได้');
    const revFrom = row;
    (project.revenue || []).forEach((l) => add(l.name, (c) => active(l.id, c, (l.mode === 'fixed' ? '' : c + qty[l.id] + '*') + L('H', l.id) + grow('I', l.id, c)), results[l.id].values));
    const revTo = row - 1, rev = add('รวมรายได้', (c) => total(revFrom, revTo, c), r.revenue, null, true);

    section('ค่าใช้จ่ายดำเนินงาน');
    const capexRows = (project.capex || []).map((l) => at[l.id]);
    const capexAll = capexRows.length ? "SUM('" + LINES + "'!$H$" + capexRows[0] + ':$H$' + capexRows[capexRows.length - 1] + ')' : '0';
    const opFrom = row;
    (project.opex || []).forEach((l) => add(l.name, (c) => {
      const base = l.mode === 'pctCapex' ? capexAll + '*' : l.mode === 'pctRevenue' ? c + rev + '*' : l.mode === 'fixed' ? '' : c + qty[l.id] + '*';
      return '0-' + active(l.id, c, base + L('H', l.id) + (l.mode === 'pctRevenue' ? '' : grow('I', l.id, c)));
    }, minus(results[l.id].values)));
    const opTo = row - 1, op = add('รวมค่าใช้จ่าย', (c) => total(opFrom, opTo, c), minus(r.opex), null, true);
    const ebitda = add('EBITDA', (c) => c + rev + '+' + c + op, r.revenue.map((x, t) => x - r.opex[t]), null, true);

    section('เงินลงทุน');
    const cxFrom = row;
    (project.capex || []).forEach((l) => add(l.name, (c) => '0-IF(' + c + '$3=' + L('J', l.id) + ',' + L('H', l.id) + ',0)', minus(results[l.id].values)));
    const cxTo = row - 1, cx = add('รวมเงินลงทุน', (c) => total(cxFrom, cxTo, c), minus(r.capex), null, true);

    section('ผลลัพธ์');
    const net = add('กระแสเงินสดสุทธิ', (c) => c + ebitda + '+' + c + cx, r.net, null, true);
    const running = (of) => (c, t) => (t ? C[t - 1] + row0 + '+' : '') + c + of;
    let row0 = row;
    const cum = add('กระแสเงินสดสะสม', running(net), r.cumulative);
    const factor = add('ตัวคูณคิดลด = 1/(1+r)^t', (c) => '1/(1+' + RATE + ')^' + c + '$3', r.discountFactor, '0.0000');
    const pv = add('มูลค่าปัจจุบัน', (c) => c + net + '*' + c + factor, r.pv);
    row0 = row;
    const cumPv = add('มูลค่าปัจจุบันสะสม', running(pv), r.cumulativePv);
    // The year a running total turns positive, interpolated; blank in other years.
    const cross = (name, run, flow, values, flows) => add(name, (c, t) => (t ? 'IF(AND(' + C[t - 1] + run + '<0,' + c + run + '>=0),' + c + '$3-' + c + run + '/' + c + flow + ',"")' : '""'),
      r.years.map((t) => (t && values[t - 1] < 0 && values[t] >= 0 ? t - values[t] / flows[t] : '')), '0.00');
    const pay = cross('ปีที่คืนทุน', cum, net, r.cumulative, r.net), dpay = cross('ปีที่คืนทุนแบบคิดลด', cumPv, pv, r.cumulativePv, r.pv);

    // Economic case: same columns and year row as the cash flow, so the line formulas read alike.
    let ecoRows = null;
    if (ec) {
      title(ec, 'กระแสเงินสดทางเศรษฐศาสตร์', 'หน่วย: บาท ผลประโยชน์ = รายได้ + ผลประโยชน์ภายนอก' + (harm(project) ? ' − ผลเสียต่อสังคม' : '') + ' แถวต้นทุน × SCF เป็นค่าเปรียบเทียบตามคู่มือ สศช.');
      header(ec, 3, ['ปีที่']);
      r.years.forEach((t) => put(ec, C[t] + 3, t, '0', HEAD));
      let e = 4;
      const line = (name, cell, values, bold) => {
        const here = e++;
        put(ec, 'A' + here, name, null, bold ? BOLD : null);
        r.years.forEach((t) => put(ec, C[t] + here, { formula: cell(C[t]), result: values[t] }, MONEY, bold ? BOLD : null));
        return here;
      };
      const own = (c, k) => "'" + CASH + "'!" + c + k;
      const first = line('รายได้', (c) => own(c, rev), r.revenue);
      eco.lines.forEach(({ line: l, values }) => line(l.name || '', (c) => {
        const q = l.mode === 'link' ? '(' + linked(project, l).filter((id) => qty[id]).map((id) => own(c, qty[id])).concat('0').join('+') + ')*' + L('D', l.id) + '*'
          : l.mode !== 'unit' ? '' : (blank(l.qtyMax) ? L('D', l.id) + grow('F', l.id, c) : 'MIN(' + L('D', l.id) + grow('F', l.id, c) + ',' + L('G', l.id) + ')') + '*';
        return (l.side === 'loss' ? '0-' : '') + active(l.id, c, q + L('H', l.id) + grow('I', l.id, c));
      }, values));
      const all = line('รวมผลประโยชน์', (c) => total(first, e - 2, c), eco.total, true);
      const cost = line('เงินลงทุนและค่าใช้จ่าย', (c) => own(c, op) + '+' + own(c, cx), r.years.map((t) => 0 - r.opex[t] - r.capex[t]));
      ecoRows = {
        plain: line('กระแสเงินสดสุทธิ (ต้นทุนตามที่กรอก)', (c) => c + all + '+' + c + cost, eco.plain.flows, true),
        adjusted: line('กระแสเงินสดสุทธิ (ต้นทุน × SCF)', (c) => c + all + '+' + SCF + '*' + c + cost, eco.adjusted.flows, true),
      };
      ec.getColumn(1).width = 40; C.forEach((c) => { ec.getColumn(c).width = 17; });
    }

    // Summary
    const X = (a) => "'" + CASH + "'!" + a, across = (k, from) => X('$' + (from || 'B') + '$' + k + ':$' + last + '$' + k);
    title(sum, project.name || 'โครงการ', 'รายงานความเป็นไปได้ทางการเงิน ส่งออกเมื่อ ' + dateText(date));
    header(sum, 4, ['ตัวชี้วัด', 'ผลลัพธ์', 'วิธีคำนวณ'], [1]);
    const payCell = (k, run, value) => ({ formula: 'IF(' + X('$' + last + '$' + run) + '<0,"ไม่คืนทุน",IF(COUNT(' + across(k) + ')=0,"–",MAX(' + across(k) + ')))', result: value == null ? (r.cumulative[LIFE] < 0 || run === cumPv ? 'ไม่คืนทุน' : '–') : value });
    const npvCell = { formula: X('$B$' + net) + (LIFE ? '+NPV(' + RATE + ',' + across(net, 'C') + ')' : ''), result: r.npv };
    [
      ['NPV (บาท)', npvCell, MONEY, 'กระแสเงินสดปีที่ 0 + NPV(อัตราคิดลด, ปีที่ 1 ถึง ' + LIFE + ') ปีที่ 0 ไม่ถูกคิดลด'],
      ['IRR', r.irr == null ? irrText(r) : { formula: 'IRR(' + across(net) + ',' + Number(r.irr.toFixed(4)) + ')', result: r.irr }, PCT, 'อัตราคิดลดที่ทำให้ NPV เท่ากับศูนย์'],
      ['ระยะเวลาคืนทุน (ปี)', payCell(pay, cum, r.payback), '0.00', 'นับจากปีที่ 0 ถึงจุดที่กระแสเงินสดสะสมเป็นบวก'],
      ['ระยะเวลาคืนทุนแบบคิดลด (ปี)', payCell(dpay, cumPv, r.discountedPayback), '0.00', 'นับจากมูลค่าปัจจุบันสะสม'],
      ['B/C Ratio', r.bcr == null ? '–' : { formula: 'SUMPRODUCT(' + across(rev) + ',' + across(factor) + ')/-(SUMPRODUCT(' + across(op) + ',' + across(factor) + ')+SUMPRODUCT(' + across(cx) + ',' + across(factor) + '))', result: r.bcr }, '0.00', 'มูลค่าปัจจุบันของรายได้ ÷ มูลค่าปัจจุบันของเงินลงทุนและค่าใช้จ่าย'],
      ['อัตราคิดลด', { formula: RATE, result: r.discountRate }, PCT, ''],
      ...(eco ? [['plain', 'ต้นทุนตามที่กรอก', 'ผลหลัก ใช้ต้นทุนตามที่กรอก'], ['adjusted', 'ต้นทุน × SCF', 'ค่าเปรียบเทียบ ปรับต้นทุนด้วย SCF ตามคู่มือ สศช.']].flatMap(([k, name, how]) => {
        const cells = (from) => "'" + ECON + "'!$" + from + '$' + ecoRows[k] + ':$' + last + '$' + ecoRows[k];
        return [
          ['ENPV (บาท) ' + name, { formula: "'" + ECON + "'!$B$" + ecoRows[k] + '+NPV(' + SOCIAL + ',' + cells('C') + ')', result: eco[k].npv }, MONEY, how],
          ['EIRR ' + name, eco[k].irr == null ? irrText(eco[k]) : { formula: 'IRR(' + cells('B') + ',' + Number(eco[k].irr.toFixed(4)) + ')', result: eco[k].irr }, PCT, how],
        ];
      }) : []),
    ].forEach(([name, value, format, how], i) => {
      const k = i + 5;
      put(sum, 'A' + k, name, null, BOLD);
      put(sum, 'B' + k, value, format, Object.assign({ align: { horizontal: 'right' } }, i ? BOLD : { font: { bold: true, size: 14 }, fill: 'FFFFD84A' }));
      put(sum, 'C' + k, how, null, { align: { wrapText: true, vertical: 'top' } });
    });
    const under = 12 + (eco ? 4 : 0);
    put(sum, 'A' + under, { formula: 'IF(B5>=0,"คุ้มค่าทางการเงิน เพราะ NPV ไม่ติดลบ","ไม่คุ้มค่าทางการเงิน เพราะ NPV ติดลบ")&" ตามสมมติฐานชุดนี้"', result: verdict(r) }, null, BOLD);
    let k = under + 1;
    r.warnings.concat(found && found.errors ? NOECO : [], 'ผลลัพธ์เป็นค่าก่อนภาษีและดอกเบี้ย').forEach((w) => put(sum, 'A' + k++, w));
    if (!blank(project.notes)) {
      put(sum, 'A' + ++k, 'บันทึกและแหล่งที่มา', null, BOLD);
      String(project.notes).split('\n').forEach((t) => put(sum, 'A' + ++k, t));
    }

    // Sensitivity: values as worked out by the app.
    const T = [['เทียบผลที่เคยลองไว้', tables && tables.cases], ['เปลี่ยนทีละตัว', tables && tables.oneWay], ['เปลี่ยนทีละตัว: ' + mateName(tables), tables && tables.oneWayMate], ['เปลี่ยนสองตัวพร้อมกัน', tables && tables.twoWay], ['เปลี่ยนสองตัวพร้อมกัน: ' + mateName(tables), tables && tables.twoWayMate]].filter((x) => x[1]);
    if (T.length) {
      const se = wb.addWorksheet('Sensitivity', { views: [{ showGridLines: false }] });
      title(se, 'ผลวิเคราะห์ Sensitivity', 'ค่า ณ เวลาส่งออก ไม่คำนวณใหม่เมื่อแก้สมมติฐานในไฟล์นี้ IRR มีหน่วยเป็นร้อยละ');
      let q = 4;
      T.forEach(([name, rows]) => {
        put(se, 'A' + q++, name, null, { font: { bold: true, size: 12 } });
        rows.forEach((cells, i) => {
          cells.forEach((v, j) => put(se, col(j + 1) + q, v, typeof v === 'number' ? (Math.abs(v) >= 1000 ? MONEY : '#,##0.00') : null, i ? { align: { wrapText: true, vertical: 'top' } } : j && typeof rows[1][j] === 'number' ? RIGHT : HEAD));
          q++;
        });
        q++;
      });
      se.getColumn(1).width = 38; for (let j = 2; j <= 14; j++) se.getColumn(j).width = j === 2 ? 34 : 18;
    }

    [[sum, [34, 24, 70]], [va, [44, 16, 18, 14]], [li, [36, 12, 34, 20, 12, 12, 18, 20, 12, 10, 10]]].forEach(([ws, w]) => w.forEach((x, i) => { ws.getColumn(i + 1).width = x; }));
    li.getRow(3).height = 42;
    cf.getColumn(1).width = 40; C.forEach((c) => { cf.getColumn(c).width = 17; });
    const cited = sources(project);
    if (cited.length) {
      const so = wb.addWorksheet('แหล่งอ้างอิง');
      title(so, 'แหล่งอ้างอิงของสมมติฐาน', 'แหล่งที่แนบไว้ในแอป');
      header(so, 3, ['สมมติฐาน', 'แหล่งอ้างอิง', 'หมายเหตุ']);
      cited.forEach((c, i) => {
        const at = i + 4, top = { align: { wrapText: true, vertical: 'top' } };
        put(so, 'A' + at, c.of, null, top); put(so, 'C' + at, c.note, null, top);
        put(so, 'B' + at, c.url ? { text: c.name, hyperlink: c.url } : c.name, null, c.url ? { align: top.align, font: { color: { argb: 'FF1F6F9C' }, underline: true } } : top);
      });
      [40, 60, 60].forEach((w, i) => { so.getColumn(i + 1).width = w; });
    }
    wb.worksheets.forEach((ws) => { ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; });
    return wb.xlsx.writeBuffer();
  }

  // Sources the user attached to the assumptions, one row each. Only web addresses become links.
  function sources(project) {
    const web = (t) => { try { const u = new URL(/^(www\.|[\w-]+(\.[\w-]+)+\/)/i.test(t) ? 'https://' + t : t); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (e) { return ''; } };
    const own = project.econRefs || {}, econ = [['econ.rate', 'อัตราคิดลดทางสังคม'], ['econ.scf', 'ตัวปรับค่าต้นทุน (SCF)']].map(([id, label]) => ({ label, refs: own[id] }));
    return [...(project.vars || []), ...econ].flatMap((v) => (v.refs || []).map((s) => ({ of: v.label || v.key, name: String(s.name || s.url || ''), url: web(String(s.url || '')), note: String(s.note || '') })));
  }

  // ---------- PDF ----------
  const dateText = (d) => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
  const fmt = (x, d) => (Math.abs(x) < 0.5 / 10 ** d ? 0 : x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const plain = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 4 });
  // Thai has no spaces between words, so mark where a line may break.
  const words = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  function wrap(text) {
    const s = String(text);
    if (!words) return s;
    return Array.from(words.segment(s), (x) => x.segment).join('\u200b')
      .replace(/\u200b(?=[\s)\]%,.:;!?ๆฯ”"])/g, '').replace(/([\s(\["“=])\u200b/g, '$1').replace(/([\x21-\x7e])\u200b(?=[\x21-\x7e])/g, '$1');
  }

  const LATER = '#c2570c';   // the discounted line: orange and dashed, so it also reads apart in a black and white print
  const laterNote = (N) => ({ text: wrap('สะสมหลังคิดลด คือยอดสะสมที่ปรับเงินในอนาคตเป็นค่าเงินวันนี้แล้ว ค่าปีสุดท้ายคือ ' + N), fontSize: 8.5, color: '#56625b' });
  function chart(r, unit, W = 515, H = 190, color = '#007a3d') {
    const wide = Math.max(...r.cumulative.concat(r.cumulativePv).map(Math.abs)) / unit.div >= 1e6 ? 26 : 0, left = 52 + wide, right = 58 + wide / 2, top = 10, bottom = 22;
    const a = r.cumulative.map((x) => x / unit.div), b = r.cumulativePv.map((x) => x / unit.div), n = a.length - 1;
    const lo = Math.min(0, ...a, ...b), hi = Math.max(0, ...a, ...b);
    const raw = (hi - lo || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((q) => q * mag).find((q) => q >= raw);
    const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step || step;
    const x = (t) => left + (W - left - right) * t / n, y = (v) => top + (H - top - bottom) * (1 - (v - y0) / (y1 - y0));
    const text = (tx, ty, s, more) => '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" font-size="8.5" fill="#56625b" ' + (more || '') + '>' + s + '</text>';
    let s = '';
    for (let v = y0; v <= y1 + step / 2; v += step) {
      const zero = Math.abs(v) < step / 1e6;
      s += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="' + (zero ? '#17211b' : '#d9dfda') + '" stroke-width="0.7"/>' + text(left - 5, y(v) + 3, (zero ? 0 : v).toLocaleString('en-US', { maximumFractionDigits: 2 }), 'text-anchor="end"');
    }
    const every = Math.ceil((n + 1) / 16);
    r.years.forEach((t) => { if (t % every === 0) s += text(x(t), H - 6, t, 'text-anchor="middle"'); });
    const line = (v, c, more) => '<polyline fill="none" stroke="' + c + '" stroke-width="1.8" ' + (more || '') + ' points="' + v.map((q, t) => x(t).toFixed(1) + ',' + y(q).toFixed(1)).join(' ') + '"/>';
    s += line(a, color) + line(b, LATER, 'stroke-dasharray="6 3.5"');
    let ya = y(a[n]), yb = y(b[n]);
    if (Math.abs(ya - yb) < 11) { const mid = (ya + yb) / 2, d = ya <= yb ? 5.5 : -5.5; ya = mid - d; yb = mid + d; }
    [[a[n], ya, color], [b[n], yb, LATER]].forEach(([v, ly, c]) => { s += '<circle cx="' + x(n) + '" cy="' + y(v).toFixed(1) + '" r="2.6" fill="' + c + '"/>' + text(x(n) + 6, ly + 3, fmt(v, Math.abs(v) < 100 && unit.div > 1 ? 1 : 0), 'font-weight="bold"'); });
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="Report">' + s + '</svg>';
  }

  const RULE = { hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4), vLineWidth: () => 0, hLineColor: (i) => (i <= 1 ? '#17211b' : '#d9dfda'), paddingTop: () => 2.5, paddingBottom: () => 2.5, paddingLeft: () => 4, paddingRight: () => 4 };
  const ROW = 14.6;   // height of one row in the cash flow tables, in points
  const TIGHT = Object.assign({}, RULE, { paddingTop: () => 1, paddingBottom: () => 1 });
  const grid = (widths, body, size, more) => Object.assign({ table: { headerRows: 1, widths, body, dontBreakRows: true }, layout: RULE, fontSize: size || 9.5, margin: [0, 4, 0, 14] }, more);
  const th = (t, right) => ({ text: wrap(t), bold: true, alignment: right ? 'right' : 'left' });
  const num = (t, more) => Object.assign({ text: t, alignment: 'right', noWrap: true }, more);

  // only: 'cash' gives the cash flow pages alone, one topic to a page; otherwise the whole report.
  function document({ project, result: r, tables, unit, date, only, eco: social }) {
    const money = (x) => fmt(x / unit.div, unit.d);
    const pct = (x) => fmt(x * 100, 2) + '%';
    const span = (x) => (x == null ? 'ไม่คืนทุน' : fmt(x, 1) + ' ปี');
    const h = (t, more) => Object.assign({ text: wrap(t), fontSize: 14, bold: true, margin: [0, 8, 0, 4] }, more);
    const p = (t, more) => Object.assign({ text: wrap(t), margin: [0, 0, 0, 4] }, more);
    const key = (name, value, more) => ({ stack: [{ text: wrap(name), fontSize: 9 }, Object.assign({ text: value, fontSize: 15, bold: true }, more)], margin: [6, 5, 6, 5] });
    // A formula shows its value beside it, so that a reader can check it.
    const shown = (source, isRate) => {
      if (blank(source)) return '';
      const v = isRate ? E.rate(source, r.scope) * 100 : E.evaluate(source, r.scope).value;
      return plain(v) + (isRate ? '%' : '');
    };

    const found = economics(project, r), eco = found && !found.errors ? found : null;
    const box = (cells) => ({ table: { widths: cells.map(() => '*'), body: [cells] }, layout: { hLineColor: () => '#d9dfda', vLineColor: () => '#d9dfda', hLineWidth: () => 0.7, vLineWidth: () => 0.7 }, margin: [0, 4, 0, 8] });
    const alone = only === 'cash';
    const add = (list) => list.reduce((out, x) => out.concat((out.length ? out[out.length - 1] : 0) + x), []);
    let series = null, front = {
      title: 'ทางการเงิน', verdict: verdict(r), N: 'NPV', npv: r.npv, R: 'FIRR', irr: r, payback: r.payback, later: r.discountedPayback, bcr: r.bcr, rate: r.discountRate, chart: r, color: '#1f6f9c',
      other: eco && 'ผลทางเศรษฐศาสตร์: ENPV ' + money(eco.plain.npv) + ' EIRR ' + (eco.plain.irr == null ? irrText(eco.plain) : pct(eco.plain.irr)) + ' ที่อัตราคิดลด ' + pct(eco.rate),
    };
    if (eco) {
      const flows = eco.plain.flows, off = (v) => v.map((x, t) => x / (1 + eco.rate) ** t), sum = (v) => v.reduce((s, x) => s + x, 0);
      series = { years: r.years, cumulative: add(flows), cumulativePv: add(off(flows)) };
      const cost = sum(off(r.years.map((t) => r.capex[t] + r.opex[t]))), good = eco.plain.npv >= 0;
      if (social) front = {
        title: 'ทางเศรษฐศาสตร์', verdict: (good ? 'คุ้มค่าทางเศรษฐศาสตร์ เพราะ ENPV ไม่ติดลบ' : 'ไม่คุ้มค่าทางเศรษฐศาสตร์ เพราะ ENPV ติดลบ') + ' ตามสมมติฐานชุดนี้',
        N: 'ENPV', npv: eco.plain.npv, R: 'EIRR', irr: eco.plain, payback: E.payback(flows), later: E.payback(off(flows)), bcr: cost > 0 ? sum(off(eco.total)) / cost : null, rate: eco.rate, chart: series, color: '#007a3d',
        other: 'ผลทางการเงิน: NPV ' + money(r.npv) + ' FIRR ' + (r.irr == null ? irrText(r) : pct(r.irr)) + ' ที่อัตราคิดลด ' + pct(r.discountRate),
      };
    }
    const content = alone ? [] : [
      { text: wrap('รายงานความเป็นไปได้' + front.title), fontSize: 11, color: '#56625b' },
      { text: wrap(project.name || 'โครงการ'), fontSize: 22, bold: true, margin: [0, 0, 0, 2] },
      p('จัดทำเมื่อ ' + dateText(date) + ' หน่วยเงิน: ' + unit.name + ' ผลลัพธ์เป็นค่าก่อนภาษีและดอกเบี้ย', { color: '#56625b', margin: [0, 0, 0, 10] }),
      h('บทสรุปผู้บริหาร'),
      p(front.verdict, { bold: true }),
      box([key(front.N, money(front.npv)), key(front.R, front.irr.irr == null ? wrap(irrText(front.irr)) : pct(front.irr.irr)),
        key('ระยะเวลาคืนทุน', wrap(span(front.payback))), key('คืนทุนแบบคิดลด', wrap(span(front.later))), key('B/C Ratio', front.bcr == null ? '–' : fmt(front.bcr, 2))]),
      ...(front.other ? [p(front.other)] : []),
      ...r.warnings.concat(found && found.errors ? NOECO : []).map((w) => p('ข้อสังเกต: ' + w)),
      p('อายุโครงการ ' + (r.years.length - 1) + ' ปี อัตราคิดลด ' + pct(front.rate) + ' เงินลงทุนรวม ' + money(r.capexTotal) + ' ' + unit.name),
      { unbreakable: true, stack: [
        h('กระแสเงินสดสะสม'),
        { text: [{ text: '— ', color: front.color, bold: true }, wrap('กระแสเงินสดสะสม     '), { text: '- - - ', color: LATER, bold: true }, wrap('สะสมหลังคิดลด')], fontSize: 9 },
        { svg: chart(front.chart, unit, 515, 190, front.color), width: 515, margin: [0, 4, 0, 2] },
        { text: wrap('แกนนอนคือปีที่ หน่วย: ' + unit.name), fontSize: 8.5, color: '#56625b' },
        laterNote(front.N),
      ] },
    ];

    const when = (l) => (blank(l.start) ? 1 : shown(l.start)) + '–' + (blank(l.end) ? r.years.length - 1 : shown(l.end));
    if (!alone) {
    content.push(h('สมมติฐานและรายการ', { pageBreak: 'before' }));
    if ((project.vars || []).length) content.push(grid(['*', 90, 70, 60], [[th('สมมติฐาน'), th('ชื่อย่อในสูตร'), th('ค่า', 1), th('หน่วย')],
      ...project.vars.map((v) => [wrap(v.label || v.key), v.key, num(plain(r.scope[v.key] * (v.pct ? 100 : 1))), wrap(v.pct ? '%' : v.unit || '')])], 8.5));
    if (project.capex.length) content.push(grid(['*', 120, 60], [[th('เงินลงทุน'), th('จำนวนเงิน (บาท)', 1), th('ปีที่จ่าย', 1)], ...project.capex.map((l) => [wrap(l.name || ''), num(shown(l.amount)), num(blank(l.year) ? '0' : shown(l.year))])]));
    [['revenue', 'รายได้'], ['opex', 'ค่าใช้จ่ายดำเนินงาน']].forEach(([g, name]) => {
      if (!(project[g] || []).length) return;
      content.push(grid(['*', 92, 74, 42, 66, 42, 34], [[th(name), th('วิธีคิด'), th('ปริมาณปีแรก', 1), th('เติบโต', 1), th('ราคา / จำนวนเงิน', 1), th('เพิ่มขึ้น', 1), th('ปีที่', 1)],
        ...project[g].map((l) => {
          const q = r.lines.find((x) => x.id === l.id).quantity, first = q && q.find((x) => x !== 0);
          return [wrap(l.name || ''), wrap(MODE[l.mode]), num(q ? fmt(first || 0, 0) : ''), num(l.mode === 'unit' ? shown(l.qtyGrowth, true) : ''), num(shown(l.price, share(l))), num(l.mode === 'pctRevenue' ? '' : shown(l.priceGrowth, true)), num(when(l))];
        })], 8.5));
    });

    }

    // Cash flow on landscape pages: a topic keeps its figures, chart and table on one page while the table has up to twelve years.
    const neg = (a) => a.map((x) => (x ? -x : 0)), of = (k) => r.lines.filter((l) => l.kind === k);
    const rows = [
      ...of('revenue').map((l) => [l.name, l.values]), ['รวมรายได้', r.revenue, 1], ...of('opex').map((l) => [l.name, neg(l.values)]), ['รวมค่าใช้จ่าย', neg(r.opex), 1],
      ['EBITDA', r.revenue.map((x, t) => x - r.opex[t]), 1], ['เงินลงทุน', neg(r.capex)], ['กระแสเงินสดสุทธิ', r.net, 1], ['กระแสเงินสดสะสม', r.cumulative],
      ['ตัวคูณคิดลด', r.discountFactor, 0, 1], ['มูลค่าปัจจุบัน', r.pv], ['มูลค่าปัจจุบันสะสม', r.cumulativePv, 1],
    ];
    const wide = unit.div === 1 && Math.max(...rows.map(([, v, , f]) => (f ? 0 : Math.max(...v.map(Math.abs))))) >= 1e6;
    const per = wide ? 11 : 12;
    const pages = (name, note, keys, series, color, rows) => {
      const split = r.years.length > per;
      const lines = rows.reduce((k, [t]) => k + (String(t).length > 30 ? 2 : 1), 1);
      const room = Math.min(210, 511 - 155 - lines * ROW);   // what the table leaves for the chart on the same page
      const top = (t) => {
        const head = h(t, content.length ? { pageBreak: 'before' } : {});
        if (!content.some((x) => x.pageOrientation === 'landscape')) head.pageOrientation = 'landscape';
        content.push(...(alone ? [Object.assign(p(project.name || 'โครงการ', { fontSize: 9, color: '#56625b', margin: [0, 0, 0, 0] }), head.pageBreak ? { pageBreak: 'before' } : {}), Object.assign(head, { pageBreak: undefined, margin: [0, 0, 0, 2] })] : [head]));
      };
      const drawing = (height) => [
        { text: [{ text: '— ', color, bold: true }, wrap('กระแสเงินสดสะสม     '), { text: '- - - ', color: LATER, bold: true }, wrap('สะสมหลังคิดลด (หน่วย: ' + unit.name + ' แกนนอนคือปีที่)')], fontSize: 8.5 },
        { svg: chart(series, unit, 761, height, color), width: 761, margin: [0, 2, 0, 2] }, laterNote(series === r ? 'NPV' : 'ENPV')];
      const table = (ys) => grid([128, ...ys.map(() => '*')], [[th('ปีที่'), ...ys.map((t) => num(String(t), { bold: true }))], ...rows.map(([t, v, bold, f]) => [{ text: wrap(t), bold: !!bold }, ...ys.map((y) => num(f ? v[y].toFixed(4) : money(v[y]), { bold: !!bold }))])], wide ? 7.2 : 8, { layout: TIGHT, margin: [0, 2, 0, 0] });
      const info = p('หน่วย: ' + unit.name + ' ค่าติดลบคือเงินจ่ายออก ' + note, { fontSize: 9 });
      top(name); content.push(info, box(keys));
      if (!split && room >= 67) { content.push(...drawing(room), table(r.years)); return; }
      content.push(...drawing(300));
      for (let from = 0; from < r.years.length; from += per) {
        const ys = r.years.slice(from, from + per);
        top(name + (split ? ' (ปีที่ ' + ys[0] + '–' + ys[ys.length - 1] + ')' : ''));
        content.push(table(ys));
      }
    };
    const irrOf = (v) => (v.irr == null ? wrap(irrText(v)) : pct(v.irr));
    pages('กระแสเงินสดรายปีทางการเงิน', 'อัตราคิดลด ' + pct(r.discountRate), [key('NPV (' + unit.name + ')', money(r.npv)), key('FIRR', irrOf(r)), key('ระยะเวลาคืนทุน', wrap(span(r.payback))), key('คืนทุนแบบคิดลด', wrap(span(r.discountedPayback))), key('B/C Ratio', r.bcr == null ? '–' : fmt(r.bcr, 2))], r, '#1f6f9c', rows);
    if (eco) {
      const flows = eco.plain.flows;
      pages('กระแสเงินสดรายปีทางเศรษฐศาสตร์', 'อัตราคิดลด ' + pct(eco.rate), [key('ENPV (' + unit.name + ')', money(eco.plain.npv)), key('EIRR', irrOf(eco.plain)), key('ENPV ต้นทุน × ' + plain(eco.scf) + ' (เปรียบเทียบ)', money(eco.adjusted.npv)), key('EIRR ต้นทุน × ' + plain(eco.scf) + ' (เปรียบเทียบ)', irrOf(eco.adjusted))], series, '#007a3d', [
        ['รายได้', r.revenue], ...eco.lines.map((l) => [l.line.name || '', l.values]), ['รวมผลประโยชน์', eco.total, 1],
        ['เงินลงทุนและค่าใช้จ่าย', r.years.map((t) => 0 - r.opex[t] - r.capex[t])],
        ['สุทธิ (ต้นทุนตามที่กรอก)', flows, 1], ['สุทธิสะสม', series.cumulative], ['สุทธิสะสมหลังคิดลด', series.cumulativePv, 1],
        ['สุทธิ (ต้นทุน × ' + plain(eco.scf) + ' เปรียบเทียบ)', eco.adjusted.flows],
      ]);
    }

    if (!alone) {
    const S = tables || {};
    let turned = false;
    const portrait = (t) => { const x = h(t, turned ? {} : { pageBreak: 'before', pageOrientation: 'portrait' }); turned = true; return x; };
    const cell = (v, title) => (typeof v !== 'number' ? wrap(v === '' ? '–' : v) : /บาท/.test(title) ? money(v) : fmt(v, 2));
    const inUnit = (t) => wrap(String(t).replace('(บาท)', '(' + unit.name + ')'));
    if (eco) {
      const row = (name, v) => [wrap(name), num(money(v.npv)), num(v.irr == null ? wrap(irrText(v)) : pct(v.irr))];
      content.push(portrait('การวิเคราะห์ทางเศรษฐศาสตร์'),
        p('ผลประโยชน์ทางเศรษฐศาสตร์คือรายได้รวมกับผลประโยชน์ภายนอก' + (harm(project) ? ' หักด้วยผลเสียต่อสังคม' : '') + ' คิดลดที่ ' + pct(eco.rate) + ' ผลหลักใช้ต้นทุนตามที่กรอก อีกแถวเป็นค่าเปรียบเทียบ'),
        grid(['*', 100, 80], [[th('วิธีคิดต้นทุน'), th('ENPV (' + unit.name + ')', 1), th('EIRR', 1)], row('ต้นทุนตามที่กรอก', eco.plain), row('ต้นทุน × ' + plain(eco.scf) + ' ตามคู่มือ สศช. (เปรียบเทียบ)', eco.adjusted)]),
        grid(['*', 170, 80, 50, 40], [[th(harm(project) ? 'ผลดีและผลเสียต่อสังคม' : 'ผลประโยชน์ภายนอก'), th('วิธีคิด'), th('มูลค่าต่อหน่วย / ปีแรก', 1), th('เพิ่มขึ้น', 1), th('ปีที่', 1)],
          ...project.benefits.map((l) => [wrap((l.side === 'loss' ? 'หัก ' : '') + (l.name || '')), wrap(l.mode === 'link' ? 'ตามปริมาณ: ' + linkName(project, l) : MODE[l.mode]), num(shown(l.price)), num(shown(l.priceGrowth, true)), num(when(l))])], 8.5));
      if (!blank(eco.set.note)) content.push(p('ที่มา: ' + eco.set.note));
    }
    if (S.cases && S.cases.length > 1) {
      const H = S.cases[0], notes = S.cases.slice(1).some((c) => c[c.length - 1]);
      const cols = H.map((_, i) => i).filter((i) => notes || i < H.length - 1);
      content.push(portrait('เทียบผลที่เคยลองไว้'), grid(cols.map((i) => (i === 0 ? 70 : i === 1 || i === H.length - 1 ? '*' : i === 2 ? 58 : 42)),
        [cols.map((i) => ({ text: inUnit(H[i]), bold: true, alignment: i > 1 && i < H.length - 1 ? 'right' : 'left' })),
          ...S.cases.slice(1).map((c) => cols.map((i) => (i > 1 && i < H.length - 1 ? num(cell(c[i], H[i]), { noWrap: typeof c[i] === 'number' }) : wrap(c[i]))))], 8.5));
    }
    [['ผลวิเคราะห์ Sensitivity เปลี่ยนทีละตัว', S.oneWay], ['ผลวิเคราะห์ Sensitivity เปลี่ยนทีละตัว: ' + mateName(S), S.oneWayMate], ['ผลวิเคราะห์ Sensitivity เปลี่ยนสองตัวพร้อมกัน', S.twoWay], ['ผลวิเคราะห์ Sensitivity เปลี่ยนสองตัวพร้อมกัน: ' + mateName(S), S.twoWayMate]].forEach(([name, t]) => {
      if (!t) return;
      const n = t[0].length;
      content.push({ unbreakable: t.length < 20, stack: [Object.assign(portrait(name), {}), grid([130, ...Array(n - 1).fill('*')],
        t.map((c, i) => Array.from({ length: n }, (_, j) => (j === 0 ? { text: inUnit(c[0]), bold: !i } : num(c[j] === undefined ? '' : i ? cell(c[j], t[0][0]) : c[j], { bold: !i })))), 8)] });
    });
    // A page turn set inside an unbreakable block is ignored, so move it to the block.
    content.forEach((b) => { const f = b.stack && b.stack[0]; if (f && f.pageBreak) { b.pageBreak = f.pageBreak; b.pageOrientation = f.pageOrientation; delete f.pageBreak; delete f.pageOrientation; } });

    const how = portrait('วิธีคำนวณ'), { pageBreak, pageOrientation } = how;
    delete how.pageBreak; delete how.pageOrientation;
    content.push({ unbreakable: true, ...(pageBreak ? { pageBreak, pageOrientation } : {}), stack: [how,
      p('กระแสเงินสดสุทธิ = รายได้ − ค่าใช้จ่ายดำเนินงาน − เงินลงทุน ของแต่ละปี'),
      p('NPV = ผลรวมของ กระแสเงินสดสุทธิปีที่ t ÷ (1 + r)^t โดย r = ' + pct(r.discountRate) + ' ปีที่ 0 ไม่ถูกคิดลด'),
      p('IRR คืออัตราคิดลดที่ทำให้ NPV เท่ากับศูนย์ ระยะเวลาคืนทุนนับจากปีที่ 0 และเฉลี่ยภายในปีที่คืนทุน'),
      p('B/C Ratio = มูลค่าปัจจุบันของรายได้ ÷ มูลค่าปัจจุบันของเงินลงทุนและค่าใช้จ่าย')] });
    if (!blank(project.notes)) content.push(h('บันทึกและแหล่งที่มา'), ...String(project.notes).split('\n').map((t) => p(t)));
    const cited = sources(project);
    if (cited.length) content.push(h('แหล่งอ้างอิงของสมมติฐาน'), grid([150, '*', '*'], [[th('สมมติฐาน'), th('แหล่งอ้างอิง'), th('หมายเหตุ')],
      ...cited.map((c) => [wrap(c.of), c.url ? { text: wrap(c.name), link: c.url, color: '#1f6f9c', decoration: 'underline' } : wrap(c.name), wrap(c.note)])], 8.5));
    }

    return {
      pageSize: 'A4', ...(alone ? { pageOrientation: 'landscape' } : {}), pageMargins: [40, 40, 40, 44], defaultStyle: { font: 'Report', fontSize: 10.5, lineHeight: 1.15 },
      info: { title: project.name || 'Feasibility Study' }, content,
      footer: (page, pages) => ({ columns: [{ text: wrap(project.name || ''), fontSize: 8, color: '#56625b' }, { text: 'หน้า ' + page + ' / ' + pages, alignment: 'right', fontSize: 8, color: '#56625b', width: 80 }], margin: [40, 14, 40, 0] }),
    };
  }

  const api = { workbook, document };
  root.FeasExport = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
