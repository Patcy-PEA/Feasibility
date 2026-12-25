/* Sample project: workbook "Feas 50 hub_sen_eirr_อัตรา.xlsx" (its copy "อัตรา1" holds the same cells), sheet "4. 50 Hub 960kW". Cell references are in the notes. */
(function (root) {
  'use strict';
  const v = (key, label, value, unit, pct) => ({ id: 'v-' + key, key, label, value, unit, pct: !!pct });
  const kwh = (days, share, use) => 'hubs*chargers*' + days + '*24*' + use + '*' + share + '/hours*kWh';
  const sale = (id, name, days, share, price) => ({
    id, name, mode: 'unit', qty: kwh(days, share, 'UR'), qtyMax: kwh(days, share, 'UR_max'), qtyUnit: 'kWh/ปี', qtyGrowth: 'ev_growth',
    price, priceGrowth: 'price_growth', start: '', end: '',
  });
  const power = (id, name, linkId) => ({
    id, name, mode: 'link', linkId, qty: '1', price: 'power_base + Ft', priceGrowth: 'power_growth', start: '', end: '',
  });

  // scf: NESDC manual p. 3-10, comparison only. rate: sheet D89.
  const econ = { scf: 0.7, rate: 7, note: 'ผลประโยชน์ภายนอกและอัตราคิดลด 7% มาจากแถว 78 และ 89 ของชีต' };

  const project = {
    name: 'PEA VOLTA 50 Hub 960 kW (การเงินและ EIRR)',
    years: '10',
    discountRate: '4.91', // from the financial version, "Feas 50 hub_อัตรา.xlsx", cell D87
    // Both NPV cells (D89 financial, D91 economic) put year 0 inside NPV(); show that figure beside the corrected one.
    excelNpv: true,
    excelEnpv: true,
    vars: [
      v('investment', 'เงินลงทุนรวม', '1000000000', 'บาท'),
      v('hubs', 'จำนวน Hub', '50', 'แห่ง'),
      v('chargers', 'เครื่องชาร์จต่อ Hub', '4', 'เครื่อง'),
      { ...v('UR', 'อัตราการใช้งานเครื่องชาร์จ (UR)', '45', '%', true), ask: 3 },
      v('UR_max', 'เพดาน UR (ค่าประมาณการ)', '100', '%', true),
      v('workdays', 'วันทำงานต่อปี', '248', 'วัน'),
      v('holidays', 'วันหยุดต่อปี', '117', 'วัน'),
      v('peak_share', 'สัดส่วนช่วง Peak ในวันทำงาน', '29.22', '%', true),
      v('hours', 'เวลาชาร์จต่อครั้ง', '0.44', 'ชั่วโมง'),
      v('kWh', 'พลังงานต่อครั้ง', '24', 'kWh'),
      v('ev_growth', 'การเติบโตของปริมาณชาร์จต่อปี', '6.57', '%', true),
      v('peak_price', 'ราคาขายช่วง Peak', '6.9', 'บาท/kWh'),
      v('offpeak_price', 'ราคาขายช่วง Off-Peak', '5.9', 'บาท/kWh'),
      v('price_growth', 'การเพิ่มราคาขายต่อปี', '3', '%', true),
      // C18 and C19 of the sheet. Its C20 has 3.331 typed in for their sum, 3.3305222.
      { ...v('power_base', 'ต้นทุนค่าไฟฟ้าฐาน (ไม่รวม Ft)', '3.29', 'บาท/kWh'), ask: 2 },
      { ...v('Ft', 'ค่า Ft', '0.0405222', 'บาท/kWh'), ask: 1, range: [-0.5, 1.5] },
      v('power_growth', 'การเพิ่มต้นทุนค่าไฟฟ้าต่อปี', '3', '%', true),
      v('om_rate', 'O&M ต่อปี (ร้อยละของเงินลงทุน)', '1.5', '%', true),
      v('om_growth', 'การเพิ่มค่า O&M ต่อปี', '3', '%', true),
      v('land_lease', 'ค่าเช่าที่ดินรวมทุก Hub', '0', 'บาท/ปี'),
      v('externality', 'ผลประโยชน์ภายนอก ปีแรก (ไฟล์เรียก carbon credit)', '43900000', 'บาท/ปี'),
      v('externality_growth', 'การเพิ่มผลประโยชน์ภายนอกต่อปี', '5.78', '%', true),
    ],
    benefits: [{ id: 'b1', name: 'ผลประโยชน์ภายนอก (carbon credit)', mode: 'fixed', price: 'externality', priceGrowth: 'externality_growth', start: '', end: '' }],
    econ,
    capex: [{ id: 'c1', name: 'เงินลงทุนระยะที่ 1', amount: 'investment', year: '0' }],
    revenue: [
      sale('r1', 'ขายไฟฟ้า วันทำงาน Peak', 'workdays', 'peak_share', 'peak_price'),
      sale('r2', 'ขายไฟฟ้า วันทำงาน Off-Peak', 'workdays', '(1-peak_share)', 'offpeak_price'),
      sale('r3', 'ขายไฟฟ้า วันหยุด Off-Peak', 'holidays', '1', 'offpeak_price'),
    ],
    opex: [
      { id: 'o1', name: 'O&M (ร้อยละของเงินลงทุน)', mode: 'pctCapex', price: 'om_rate', priceGrowth: 'om_growth', start: '', end: '' },
      power('o2', 'ค่าไฟฟ้า วันทำงาน Peak', 'r1'),
      power('o3', 'ค่าไฟฟ้า วันทำงาน Off-Peak', 'r2'),
      power('o4', 'ค่าไฟฟ้า วันหยุด Off-Peak', 'r3'),
      { id: 'o5', name: 'ค่าเช่าที่ดิน', mode: 'fixed', price: 'land_lease', priceGrowth: '', start: '', end: '' },
    ],
    notes: 'ที่มา: Feas 50 hub_sen_eirr_อัตรา.xlsx ชีต "4. 50 Hub 960kW"\n' +
      '• EIRR และ ENPV รวมผลประโยชน์ภายนอก 43.9 ล้านบาทต่อปี คิดลด 7% ตามไฟล์ ส่วน NPV และ IRR ทางการเงินไม่รวมรายการนี้\n' +
      '• กรณีการเงินและอัตราคิดลด 4.91% มาจาก Feas 50 hub_อัตรา.xlsx\n' +
      '• ไฟล์พิมพ์ค่าไฟฟ้ารวม 3.331 บาทไว้ในเซลล์ C20 การแก้ Ft ในเซลล์ C19 จึงไม่มีผล ในแอปใช้ 3.29 + Ft 0.0405222 = 3.3305222 NPV จึงสูงกว่าการใช้ 3.331 ราว 0.2 ล้านบาท\n' +
      '• ค่าเช่าที่ดินเป็น 0 ตามไฟล์ และสูตรในไฟล์ไม่ได้รวมแถวนี้ ในแอปจะรวมเมื่อใส่ค่า\n' +
      '• ผลลัพธ์เป็นค่าก่อนภาษีและก่อนดอกเบี้ย และยังไม่รวมมูลค่าซากหรือการเปลี่ยนอุปกรณ์',
  };

  const api = { project };
  root.FeasSample = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
