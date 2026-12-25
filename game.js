/* Short breaks with the mascot: four games with stages, points from every round, and a dressing room to spend them in. Everything is kept in this browser. Opened from the button beside the project's name. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  const W = 360, H = 400, FLOOR = 388, WIDE = 72, TALL = 94, KEY = 'feas:play', INK = 'stroke="#2b3a32" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"';
  const ART = {
    bolt: '<path d="M4-17L-11 4h9l-4 14L11-5H2z" fill="#ffd84d" ' + INK + '/>',
    coin: '<circle r="15" fill="#ffc53d" ' + INK + '/><text y="7" text-anchor="middle" font-size="19" font-weight="700" fill="#2b3a32">฿</text>',
    rain: '<path d="M0-17C-7-6-12 0-12 6a12 12 0 0 0 24 0c0-6-5-12-12-23z" fill="#8cc4f2" ' + INK + '/>',
    leaf: '<path d="M-13 13C-17-8-2-17 15-15c2 17-7 32-28 28zM-13 13L5-5" fill="#8fd19a" ' + INK + '/>',
    bone: '<path d="M-8-4C-10-11-19-8-15-1c-5 6 3 12 7 5H8c4 7 12 1 7-5 4-7-5-10-7-3z" fill="#fff" ' + INK + '/>',
    car: '<path d="M-17 6v-7l5-2 4-8H6l6 8 5 2v7z" fill="#9b84dd" ' + INK + '/><path d="M-6-4l2-4h8l3 4z" fill="#e4f2fd"/><circle cx="-9" cy="7" r="4" fill="#fff" ' + INK + '/><circle cx="9" cy="7" r="4" fill="#fff" ' + INK + '/>',
    plug: '<path d="M-6-16v8M6-16v8M-11-8h22v6c0 7-5 10-11 10s-11-3-11-10zM0 8v9" fill="#ffab7a" ' + INK + '/>',
    cone: '<path d="M-6-20h12l9 30h-30z" fill="#ff9a56" ' + INK + '/><path d="M-9.500-8h19l2.500 9h-24z" fill="#fff" ' + INK + '/><path d="M-19 10h38v7h-38z" fill="#ff9a56" ' + INK + '/>',
    cloud: '<path d="M-20 6c-10-1-9-15 1-14 2-11 19-12 22-2 11-4 18 14 5 16z" fill="#f4f7fa" ' + INK + '/><path d="M-10 13l-3 7M2 13l-3 7M13 13l-3 7" fill="none" ' + INK + '/>',
    storm: '<path d="M-20 6c-10-1-9-15 1-14 2-11 19-12 22-2 11-4 18 14 5 16z" fill="#8798a8" ' + INK + '/><path d="M1 6l-7 9h5l-2 8 8-11H0z" fill="#ffd84d" stroke="#2b3a32" stroke-width="1.800" stroke-linejoin="round"/>',
    puddle: '<path d="M-36 4c0-7 12-7 20-7 6-5 22-5 28-1 12-1 25 1 24 8-1 5-14 6-36 6s-36-1-36-6z" fill="#8cc4f2" ' + INK + '/><path d="M-18 3h14M8 5h10" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round"/>',
    ball: '<circle r="15" fill="#ff7d8c" ' + INK + '/><path d="M-13-7C-4-3 4-3 13-7M-13 7C-4 3 4 3 13 7" fill="none" ' + INK + '/>',
    heart: '<path d="M0 15C-22 0-17-15-8-15c4 0 7 2 8 6 1-4 4-6 8-6 9 0 14 15-8 30z" fill="#f2788a" ' + INK + '/>',
    magnet: '<path d="M-14-13h9V2c0 7 10 7 10 0v-15h9V2C14 20-14 20-14 2z" fill="#f2788a" ' + INK + '/><path d="M-14-13h9v7h-9zM5-13h9v7H5z" fill="#fff" ' + INK + '/>',
  };
  const icon = (name) => '<svg viewBox="-22 -22 44 44" aria-hidden="true">' + ART[name] + '</svg>';
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  /* a weighted draw: [['bolt', 6], ['rain', 2]] */
  const draw = (odds) => { let n = Math.random() * odds.reduce((s, o) => s + o[1], 0); return (odds.find((o) => (n -= o[1]) < 0) || odds[0])[0]; };
  const shuffle = (list) => { for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };

  /* ---------- clothes, drawn on the mascot's own 140-wide grid ---------- */
  const TORSO = 'M49 98c-10 9-16 23-15 36 1 13 13 18 36 18s35-5 36-18c1-13-5-27-15-36z', TOP = 'M49 98c-10 9-16 22-15 35 0 4 1 6 2 8 11 5 57 5 68 0 1-2 2-4 2-8 1-13-5-26-15-35z', CAP = $('palCap').innerHTML;
  $('palBody').parentNode.insertAdjacentHTML('beforeend', '<clipPath id="palTop"><path d="' + TOP + '"/></clipPath>');
  const shirt = (fill, print) => '<path d="' + TOP + '" fill="' + fill + '"/><g clip-path="url(#palTop)">' + print + '</g><path d="' + TOP + '"/>';
  const toy = (name, more) => '<g transform="translate(116 126) ' + (more || '') + '">' + ART[name] + '</g>';
  const puffs = (list, fill) => '<g fill="' + fill + '">' + list.map((c) => '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '"/>').join('') + '</g><g stroke="none" fill="' + fill + '">' + list.map((c) => '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + (c[2] - 1.4) + '"/>').join('') + '</g>';
  const both = (path, more) => '<g ' + more + '><path d="' + path + '"/><path transform="matrix(-1 0 0 1 140 0)" d="' + path + '"/></g>';
  const CLOTHES = {
    fur: { name: 'สีขน', first: 'white', items: {
      white: { name: 'ขาวนวล', price: 0, fur: '#ffffff' },
      cream: { name: 'ครีม', price: 30, fur: '#ffe6bd', muzzle: '#48403f', nose: '#1a1313', lip: '#ffe6bd' },
      black: { name: 'ดำ', price: 60, fur: '#50545d', brow: '#f3e6d2', belly: '#ffffff33' },
      patch: { name: 'ขาวแต้มน้ำตาล', price: 60, fur: '#ffffff', spot: '#d49a6a' },
      caramel: { name: 'คาราเมล', price: 60, fur: '#e8b27c' },
      cow: { name: 'ลายวัวนม', price: 90, fur: '#ffffff', spot: '#75808d' },
      blue: { name: 'เทาฟ้า', price: 90, fur: '#b9c8d8' },
      cocoa: { name: 'โกโก้', price: 120, fur: '#b58a6c' },
      tiger: { name: 'ลายเสือ', price: 120, fur: '#454850', stripe: '#f3d9ad', brow: '#f3d9ad', muzzle: '#f3d9ad', belly: '#ffffff26' },
      pink: { name: 'สายไหม', price: 160, fur: '#ffcfe0', spot: '#bfe3fb' },
      gold: { name: 'น้องทอง', price: 280, fur: '#ffd968', spot: '#ffeeb0' },
    } },
    hair: { name: 'วิกและหมวก', first: 'cap', items: {
      none: { name: 'ไม่ใส่', price: 0, art: '' },
      cap: { name: 'หมวกสายฟ้า', price: 0, art: CAP },
      bob: { name: 'บ็อบชมพู', price: 60, art: '<path d="M70 12c-34 0-53 20-53 50 0 14 2 25 7 34 8-1 12-6 11-14V58c14-1 25-6 31-15 9 9 22 14 39 15v24c-1 8 3 13 11 14 5-9 7-20 7-34 0-30-19-50-53-50z" fill="#ff9fc0"/><path d="M50 24c5-4 11-5 17-5" stroke="#fff" stroke-width="4"/>' },
      buns: { name: 'มวยคู่', price: 80, art: '<g fill="#8a5a3c"><circle cx="34" cy="17" r="16"/><circle cx="106" cy="17" r="16"/><path d="M29 57c1-25 18-39 41-39s40 14 41 39c-13-2-24-9-30-19-13 12-31 18-52 19z"/></g>' + both('M28 13c3-4 8-5 12-3', 'stroke-width="2"') + both('M41 29l8-7', 'stroke="#ff7d8c" stroke-width="6"') },
      punk: { name: 'พังก์เขียว', price: 100, art: '<path d="M46 44L36 14l17 9 1-27 14 18 12-22 5 25 18-9-3 21 8 2-14 13c-14-6-32-6-48 0z" fill="#8fdc6a"/><path d="M62 34l2-14M78 34l4-13" stroke-width="2"/>' },
      afro: { name: 'แอฟโรฟู', price: 140, art: puffs([[27, 42, 16], [36, 20, 18], [57, 7, 19], [83, 7, 19], [104, 20, 18], [113, 42, 16], [50, 34, 14], [70, 29, 16], [90, 34, 14]], '#6b4630') },
      judge: { name: 'วิกผู้พิพากษา', price: 180, art: puffs([[22, 52, 11], [19, 70, 11], [20, 88, 11], [118, 52, 11], [121, 70, 11], [120, 88, 11], [32, 35, 13], [50, 22, 14], [70, 17, 15], [90, 22, 14], [108, 35, 13], [54, 38, 10], [70, 35, 11], [86, 38, 10]], '#f1f3f6') },
      crown: { name: 'มงกุฎทอง', price: 300, art: '<path d="M43 43L35 9l19 14L70-3l16 26 19-14-8 34c-17-6-37-6-54 0z" fill="#ffd23d"/><circle cx="70" cy="28" r="5" fill="#f2788a" stroke-width="2"/><circle cx="52" cy="32" r="3.500" fill="#8cc4f2" stroke-width="2"/><circle cx="88" cy="32" r="3.500" fill="#8cc4f2" stroke-width="2"/>' },
    } },
    shirt: { name: 'เสื้อ', first: 'none', items: {
      none: { name: 'ไม่ใส่', price: 0, art: '' },
      stripe: { name: 'ลายทะเล', price: 40, arm: '#5b9fe0', art: shirt('#fff', '<path d="M30 116h80M30 126h80M30 136h80" stroke="#3b82cf" stroke-width="5" stroke-linecap="butt"/>') },
      hoodie: { name: 'ฮู้ดเขียวมิ้นต์', price: 80, arm: '#7fd3bd', art: shirt('#7fd3bd', '<path d="M53 146l4-17h26l4 17" stroke-width="2.200"/><path d="M63 108v12M77 108v12" stroke="#fff" stroke-width="3"/>') },
      flower: { name: 'ลายดอกสงกรานต์', price: 100, arm: '#ff8f6b', art: shirt('#ff8f6b', '<g stroke="none">' + [[56, 119], [84, 116], [70, 130], [92, 133], [49, 135]].map((c) => '<g fill="#fff"><circle cx="' + (c[0] - 3) + '" cy="' + c[1] + '" r="3"/><circle cx="' + (c[0] + 3) + '" cy="' + c[1] + '" r="3"/><circle cx="' + c[0] + '" cy="' + (c[1] - 3) + '" r="3"/><circle cx="' + c[0] + '" cy="' + (c[1] + 3) + '" r="3"/></g><circle cx="' + c[0] + '" cy="' + c[1] + '" r="2" fill="#ffd23d"/>').join('') + '</g>') },
      vest: { name: 'เสื้อช่างไฟ', price: 120, arm: '#4a5f8f', art: shirt('#ff8a3c', '<path d="M54 100v48M86 100v48M30 129h80" stroke="#f6f3a8" stroke-width="5" stroke-linecap="butt"/><path d="M70 100v48" stroke-width="2"/>') },
      suit: { name: 'สูทผู้บริหาร', price: 180, arm: '#3f5173', art: shirt('#3f5173', '<path d="M54 100l16 33 16-33z" fill="#fff" stroke-width="2"/><path d="M70 109l-5 5 5 18 5-18z" fill="#e0525f" stroke-width="2"/><path d="M70 133v14" stroke-width="2"/>') },
      hero: { name: 'ฮีโร่ผ้าคลุม', price: 250, arm: '#4f7fe0', back: '<path d="M50 102c-24 12-37 32-36 52 16-5 36-6 56-4 20-2 40-1 56 4 1-20-12-40-36-52z" fill="#e0525f"/>', art: shirt('#4f7fe0', '<path d="M73 112l-12 15h8l-3 12 13-17h-8z" fill="#ffd23d" stroke-width="2"/>') },
    } },
    eyes: { name: 'แว่น', first: 'none', items: {
      none: { name: 'ไม่ใส่', price: 0, art: '' },
      round: { name: 'แว่นกลม', price: 50, art: '<g fill="#ffffff55"><circle cx="45" cy="66" r="15"/><circle cx="95" cy="66" r="15"/></g><path d="M60 63c6-4 14-4 20 0"/>' },
      sun: { name: 'แว่นกันแดด', price: 90, art: both('M26 57h37c1 15-6 22-17 22S26 72 26 57z', 'fill="#2b3a32"') + '<path d="M62 59h16"/><path d="M34 63l6 8M84 63l6 8" stroke="#fff" stroke-width="3"/>' },
      love: { name: 'แว่นหัวใจ', price: 130, art: both('M45 84C23 70 26 51 36 51c5 0 8 3 9 7 1-4 4-7 9-7 10 0 13 19-9 33z', 'fill="#ff7d9ddd"') + '<path d="M61 61c6-3 12-3 18 0"/>' },
    } },
  };
  CLOTHES.toy = { name: 'ของเล่น', first: 'none', items: {
    none: { name: 'ไม่ถือ', price: 0, art: '' },
    ball: { name: 'ลูกบอล', price: 30, art: toy('ball', 'scale(.95)') },
    bone: { name: 'กระดูก', price: 40, art: toy('bone', 'rotate(-35) scale(1.15)') },
    duck: { name: 'เป็ดยาง', price: 70, art: '<g transform="translate(116 125)"><path d="M-14 3c0 9 7 13 15 13 10 0 16-6 15-16-5 3-9 3-12 1 3-3 4-6 4-9 0-7-5-11-11-11S-13-14-13-8c0 4 2 6 4 8-3 0-5 1-5 3z" fill="#ffd84d" stroke-width="2.500"/><path d="M-13-9l-8 3 8 4z" fill="#ff9a56" stroke-width="2"/><circle cx="-5" cy="-10" r="1.800" fill="#3a2a2a" stroke="none"/></g>' },
    car: { name: 'รถ EV จิ๋ว', price: 90, art: toy('car', 'scale(1.05)') },
    plug: { name: 'หัวชาร์จ', price: 110, art: toy('plug', 'rotate(20)') },
    teddy: { name: 'ตุ๊กตาหมี', price: 150, art: '<g transform="translate(117 124)" fill="#c99468" stroke-width="2.300"><circle cx="-8" cy="-15" r="4.500"/><circle cx="8" cy="-15" r="4.500"/><ellipse cy="10" rx="10" ry="11"/><circle cy="-7" r="12"/><ellipse cy="-3" rx="5" ry="4" fill="#f3d9bd" stroke-width="1.600"/><g fill="#3a2a2a" stroke="none"><circle cx="-5" cy="-9" r="1.600"/><circle cx="5" cy="-9" r="1.600"/><circle cy="-4" r="1.600"/></g></g>' },
    wand: { name: 'คทาสายฟ้า', price: 220, art: '<path d="M102 142L114 116" stroke="#8f73d6" stroke-width="5"/><g transform="translate(118 103) rotate(12) scale(.85)">' + ART.bolt + '</g>' },
  } };
  const SLOTS = Object.keys(CLOTHES);
  const thing = (slot, id) => CLOTHES[slot].items[id] || CLOTHES[slot].items[CLOTHES[slot].first];
  const LIMB = 'M46 106c-10 4-17 14-17 24 0 9 13 10 15 1 1-6 4-10 8-13';
  const paw = (x) => '<circle class="fur" cx="' + x + '" cy="131" r="7.500"/>', foot = (x) => '<g class="foot"><ellipse class="fur" cx="' + x + '" cy="151" rx="14" ry="8.500"/><path d="M' + (x - 4) + ' 152v5M' + (x + 4) + ' 152v5" stroke-width="2"/></g>';
  const body = (w) => {
    const s = thing('shirt', w.shirt), arm = s.arm ? 'fill="' + s.arm + '"' : 'class="fur"';
    return (s.back || '') + '<path class="fur" d="M40 143c-15 3-25-9-18-20 3-5 10-3 9 3-1 4 3 7 9 6z"/><path class="fur" d="' + TORSO + '"/>' + (s.art || '<ellipse class="belly" cx="70" cy="130" rx="19" ry="16" stroke="none"/><path class="stripe" d="M59 121c7 3 15 3 22 0M56 130c9 4 19 4 28 0M61 139c6 2 12 2 18 0"/>') + foot(53) + foot(87) + both(LIMB, arm) + (s.arm ? '' : both('M35 115l7 4M31 123l6 2', 'class="stripe"')) + paw(36) + thing('toy', w.toy).art + paw(104);
  };
  /* a drawing that carries its own clothes, for the dressing room and the crowned mascot in the petting game */
  const bare = (() => { const g = $('palBody').cloneNode(true); g.querySelector('#palCap').remove(); return g.innerHTML; })();
  const looks = $('palGood').cloneNode(true); looks.querySelectorAll('use').forEach((u) => u.remove());
  /* a coat only names the colours it changes; the page's styles hold the usual ones */
  const COAT = ['fur', 'spot', 'stripe', 'muzzle', 'nose', 'lip', 'brow', 'belly'];
  const coat = (w) => { const f = thing('fur', w.fur); return COAT.map((k) => '--' + k + ':' + (f[k] || 'initial')).join(';'); };
  const dressed = (w, view) => '<svg class="pal" style="' + coat(w) + '" viewBox="' + view + '" aria-hidden="true">' + (w.shirt === undefined ? '' : body(w)) + bare + thing('hair', w.hair).art + looks.innerHTML + thing('eyes', w.eyes).art + '</svg>';
  const FULL = '6 -14 128 176', HEAD = '4 -14 132 130';

  /* ---------- what is remembered ---------- */
  let memory = {};
  const read = () => { let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* private browsing or a damaged record */ } return o && typeof o === 'object' && !Array.isArray(o) ? o : memory; };
  const save = (all) => { memory = all; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* the games work without a record */ } };
  const mine = (g, all) => { const r = (all || read())[g.id]; return r && r.plays > 0 && isFinite(r.best) ? { plays: +r.plays, best: +r.best } : { plays: 0, best: null }; };
  /* rounds finished before points existed count once, at their best score */
  const points = (all) => isFinite(all.points) && all.points >= 0 ? +all.points : GAMES.reduce((s, g) => s + (mine(g, all).best || 0), 0);
  const owns = (all, slot, id) => thing(slot, id).price === 0 || (Array.isArray(all.own) && all.own.includes(slot + ':' + id));
  const worn = (all) => Object.fromEntries(SLOTS.map((s) => { const id = all.wear && all.wear[s]; return [s, id && CLOTHES[s].items[id] && owns(all, s, id) ? id : CLOTHES[s].first]; }));
  function dress(w) { $('palCap').innerHTML = thing('hair', w.hair).art; $('palWear').innerHTML = thing('eyes', w.eyes).art; $('gameBody').innerHTML = body(w); const f = thing('fur', w.fur); COAT.forEach((k) => (f[k] ? document.body.style.setProperty('--' + k, f[k]) : document.body.style.removeProperty('--' + k))); }

  /* ---------- the stage ---------- */
  const tree = (x, s) => '<g transform="translate(' + x + ' 372) scale(' + s + ')"><path d="M-5 0h10v-26H-5z" fill="#b98a5e"/><circle cy="-46" r="28" fill="#a9d9a0"/></g>';
  const house = (x, w, h, c) => '<path d="M' + x + ' 372v-' + h + 'h' + w + 'v' + h + 'z" fill="' + c + '"/><path d="M' + (x + 10) + ' ' + (388 - h) + 'h' + (w - 20) + 'M' + (x + 10) + ' ' + (408 - h) + 'h' + (w - 20) + '" stroke="#ffffff99" stroke-width="7" stroke-dasharray="9 7"/>';
  const puff = (x, y, c) => '<path transform="translate(' + x + ' ' + y + ') scale(1.700)" d="M-20 6c-10-1-9-15 1-14 2-11 19-12 22-2 11-4 18 14 5 16z" fill="' + c + '"/>';
  const SCENES = {
    park: ['#e4f2fd', '#cfe8c9', puff(80, 70, '#fff') + puff(270, 110, '#fff') + tree(50, 1) + tree(300, 1.3)],
    town: ['#fdf0dc', '#d9d5cf', puff(200, 60, '#fff') + house(20, 70, 120, '#f3d3b4') + house(110, 56, 170, '#e8c6d2') + house(230, 90, 100, '#cfd9ec')],
    storm: ['#cddbe6', '#b5cdb4', puff(60, 60, '#a9bccb') + puff(180, 40, '#b7c8d5') + puff(300, 70, '#a9bccb') + '<path d="M40 130l-8 22M120 110l-8 22M210 140l-8 22M290 120l-8 22M330 190l-8 22M80 220l-8 22M170 230l-8 22" stroke="#9fb9cc" stroke-width="3" stroke-linecap="round"/>'],
    night: ['#4a5688', '#5f7f7a', '<circle cx="290" cy="70" r="26" fill="#fff3c4"/><path d="M60 60h.1M120 110h.1M190 50h.1M230 130h.1M40 160h.1M330 150h.1M150 180h.1" stroke="#fff3c4" stroke-width="5" stroke-linecap="round"/>' + house(20, 70, 110, '#5d699c') + house(210, 80, 140, '#5d699c')],
  };
  const stage = $('gameStage'), dog = $('gameDog'), face = $('gameFace'), sky = $('gameItems'), grid = $('gameGrid');
  let game = null, frame = 0, before = 0, score = 0, left = 0, level = 0, lives = 0, x = W / 2, y = 0, calm = 0, items = [], bannerOff = 0, trying = null, tab = 'hair';
  const look = (id) => face.setAttribute('href', '#' + id);
  const place = () => dog.setAttribute('transform', 'translate(' + (x - WIDE / 2).toFixed(1) + ' ' + (FLOOR - TALL - y).toFixed(1) + ')');
  const scene = (name) => { const s = SCENES[name]; $('gameScene').innerHTML = '<path d="M0 0h360v400H0z" fill="' + s[0] + '"/>' + s[2] + '<path d="M0 372h360v28H0z" fill="' + s[1] + '"/>'; $('gameBox').dataset.scene = name; };
  const move = (i) => i.node.setAttribute('transform', 'translate(' + i.x.toFixed(1) + ' ' + i.y.toFixed(1) + ')' + (i.size ? ' scale(' + i.size + ')' : ''));
  const add = (name, more) => { const node = document.createElementNS(NS, 'g'); node.innerHTML = ART[name]; sky.append(node); const i = Object.assign({ name, node }, more); items.push(i); move(i); return i; };
  function pop(says, good, atX, atY) {
    const t = document.createElementNS(NS, 'text');
    t.textContent = says; t.setAttribute('x', Math.max(30, Math.min(W - 30, atX))); t.setAttribute('y', atY); t.setAttribute('class', good ? 'up' : 'down');
    stage.append(t); setTimeout(() => t.remove(), 650);
  }
  const signed = (n) => (n > 0 ? '+' : '−') + Math.abs(n);
  const earn = (n) => { score = Math.max(0, score + n); };
  function shout(text) { $('gameBanner').textContent = text; $('gameBanner').hidden = false; bannerOff = 1.5; }
  function reach(n) { level = n; const l = game.levels[n]; if (l[1]) scene(l[1]); shout('ด่าน ' + (n + 1) + ' ' + l[0]); }

  /* each game: its stages, how many bones a score is worth, and how it runs */
  const catching = {
    id: 'catch', name: 'น้องเก็บไฟ', about: 'รับของดี หลบฝน ระวังลม', art: 'bolt', time: 45, bones: [20, 40, 60],
    levels: [['ฟ้าใส', 'park'], ['ลมแรง ของปลิว', 'town'], ['พายุเข้า', 'storm']],
    how: 'เลื่อนเมาส์หรือนิ้ว หรือกดปุ่มลูกศรซ้ายขวา', key: [['bolt', '+1'], ['coin', '+3'], ['bone', '+5'], ['magnet', 'ดูดของดี 5 วินาที'], ['rain', '−2']],
    odds: [[['bolt', 60], ['coin', 18], ['rain', 22]], [['bolt', 50], ['coin', 20], ['rain', 24], ['magnet', 6]], [['bolt', 40], ['coin', 18], ['rain', 34], ['magnet', 4], ['bone', 6]]],
    worth: { bolt: 1, coin: 3, bone: 5, rain: -2 },
    start() { this.aim = x; this.held = 0; this.wait = 0.3; this.pull = 0; },
    tick(dt) {
      const gone = 45 - left, now = Math.min(2, Math.floor(gone / 15)); if (now > level) reach(now);
      this.wait -= dt; this.pull = Math.max(0, this.pull - dt);
      if (this.wait <= 0) { add(draw(this.odds[level]), { x: 28 + Math.random() * (W - 56), y: -20, speed: 125 + Math.random() * 60 + gone * 2.5 }); this.wait = 0.72 - level * 0.11; }
      if (this.held) this.aim = x + this.held * 60;
      this.aim = Math.max(WIDE / 2 - 6, Math.min(W - WIDE / 2 + 6, this.aim));
      x += Math.max(-440 * dt, Math.min(440 * dt, this.aim - x));
      if (calm > 0 && (calm -= dt) <= 0) look('palGood');
      const wind = level ? Math.sin(gone * 1.1) * (45 + level * 25) : 0;
      items = items.filter((i) => {
        const good = i.name !== 'rain'; i.y += i.speed * dt; i.x = Math.max(18, Math.min(W - 18, i.x + wind * dt));
        if (this.pull && good && i.y > 90) i.x += Math.max(-260 * dt, Math.min(260 * dt, x - i.x));
        const caught = i.y > FLOOR - TALL && i.y < FLOOR - 14 && Math.abs(i.x - x) < WIDE / 2 + 9;
        if (caught) {
          if (i.name === 'magnet') { this.pull = 5; pop('แม่เหล็ก!', true, x, FLOOR - TALL - 12); } else { const p = this.worth[i.name]; earn(p); pop(signed(p), p > 0, i.x, FLOOR - TALL - 12); }
          look(good ? 'palGood' : 'palWorry'); calm = good ? 0 : 0.7;
        }
        if (caught || i.y > H + 20) { i.node.remove(); return false; }
        move(i); return true;
      });
    },
    point(at) { this.aim = at; },
    press(key) { const way = { ArrowLeft: -1, ArrowRight: 1 }[key]; if (way) this.held = way; return !!way; },
    release(key) { if ((key === 'ArrowLeft' && this.held < 0) || (key === 'ArrowRight' && this.held > 0)) { this.held = 0; this.aim = x; } },
  };
  /* what stands in the way: half its width, and whether the mascot at height h clears it */
  const BLOCKS = {
    cone: { half: 13, y: FLOOR - 17, clear: (h) => h > 30 },
    puddle: { half: 30, y: FLOOR - 6, clear: (h) => h > 3 },
    car: { half: 28, y: FLOOR - 21, size: 1.9, clear: (h) => h > 34 },
    storm: { half: 26, y: FLOOR - 146, size: 1.5, clear: (h) => h < 22 },
    ball: { half: 12, y: FLOOR - 15, clear: (h, i) => h > FLOOR - i.y + 6 },
  };
  const jumping = {
    id: 'jump', name: 'น้องผจญภัย', about: 'วิ่ง 4 ด่าน โดดข้ามสิ่งกีดขวาง', art: 'cone', lives: 3, bones: [15, 35, 65],
    levels: [['สวนสาธารณะ', 'park'], ['ในเมือง', 'town'], ['ฝ่าพายุ', 'storm'], ['กลางคืน', 'night']],
    how: 'แตะจอหรือกด Space เพื่อโดด แตะซ้ำโดดกลางอากาศได้อีกครั้ง เจอเมฆฟ้าผ่าอย่าโดด', key: [['cone', 'ข้ามได้ +1'], ['bolt', '+1'], ['coin', '+3'], ['heart', 'เพิ่มชีวิต']],
    odds: [[['cone', 1]], [['cone', 4], ['puddle', 3], ['car', 3]], [['cone', 3], ['puddle', 3], ['car', 2], ['storm', 4]], [['cone', 2], ['puddle', 2], ['car', 2], ['storm', 3], ['ball', 4]]],
    from: [0, 7, 17, 30],
    start() { x = 74; this.up = 0; this.speed = 195; this.wait = 1.2; this.jumps = 0; this.passed = 0; this.safe = 0; this.clock = 0; },
    tick(dt) {
      this.clock += dt; this.speed = Math.min(200 + level * 32 + this.passed * 1.2, 430, this.speed + 30 * dt); this.wait -= dt;
      if (y > 0 || this.up > 0) { y += this.up * dt; this.up -= 1700 * dt; if (y <= 0) { y = 0; this.up = 0; this.jumps = 0; } }
      if (this.wait <= 0) {
        const name = draw(this.odds[level]), b = BLOCKS[name]; add(name, { x: W + 50, y: b.y, size: b.size, block: b });
        this.wait = 1.25 + Math.random() * 0.7;
        if (Math.random() < 0.55) add(lives < 3 && Math.random() < 0.22 ? 'heart' : Math.random() < 0.22 ? 'coin' : 'bolt', { x: W + 50 + this.speed * this.wait / 2, y: FLOOR - pick([60, 135]) });
      }
      if (this.safe > 0 && (this.safe -= dt) <= 0) look('palGood');
      dog.style.opacity = this.safe > 0 && Math.floor(this.safe * 8) % 2 ? 0.35 : 1;
      let lost = false;
      items = items.filter((i) => {
        i.x -= this.speed * dt; const near = Math.abs(i.x - x);
        if (i.block) {
          if (i.name === 'ball') i.y = FLOOR - 15 - Math.abs(Math.sin(this.clock * 3.2)) * 46;
          if (!i.done && near < i.block.half + 17 && !i.block.clear(y, i) && this.safe <= 0) { i.done = true; lives -= 1; this.safe = 1.5; look('palWorry'); pop('โอ๊ย', false, x + 20, FLOOR - TALL - 12 - y); if (!lives) lost = true; }
          if (!i.passed && i.x < x - i.block.half - 20) { i.passed = true; this.passed += 1; if (!i.done) earn(1); const n = this.from.filter((f) => this.passed >= f).length - 1; if (n > level) reach(n); }
        } else if (near < 42 && Math.abs(i.y - (FLOOR - TALL / 2 - y)) < 56) {
          if (i.name === 'heart') { lives = Math.min(3, lives + 1); pop('+ชีวิต', true, x + 20, FLOOR - TALL - 12 - y); } else { const p = i.name === 'coin' ? 3 : 1; earn(p); pop(signed(p), true, x, FLOOR - TALL - 12 - y); }
          i.node.remove(); return false;
        }
        if (i.x < -70) { i.node.remove(); return false; }
        move(i); return true;
      });
      if (lost) finish();
    },
    tap() { if (this.jumps < 2) { this.up = this.jumps ? 520 : 620; this.jumps += 1; } },
    press(key) { const jump = key === ' ' || key === 'ArrowUp'; if (jump) this.tap(); return jump; },
  };
  const petting = {
    id: 'pet', name: 'ลูบหัวน้อง', about: 'โผล่เร็วขึ้น พร้อมกันหลายช่อง', art: 'heart', time: 36, bones: [20, 40, 60],
    levels: [['ทีละตัว', 'park'], ['สองช่องพร้อมกัน', 'town'], ['สามช่อง เมฆเยอะ', 'storm']],
    how: 'แตะน้องให้ทันก่อนหลบ หรือกดเลข 1 ถึง 9 ตามช่อง น้องใส่มงกุฎได้แต้มพิเศษ อย่าแตะเมฆ', key: [['heart', 'ลูบน้อง +1'], ['coin', 'น้องมงกุฎ +3'], ['cloud', '−2']],
    odds: [[['dog', 82], ['cloud', 18]], [['dog', 64], ['cloud', 24], ['king', 12]], [['dog', 54], ['cloud', 32], ['king', 14]]],
    faces: { dog: () => '<svg class="pal" viewBox="0 0 84 80" aria-hidden="true"><use href="#palGood" width="84" height="80"/></svg>', king: () => dressed({ hair: 'crown', eyes: 'none' }, HEAD), cloud: () => icon('cloud') },
    start() {
      this.wait = 0.4; this.up = {}; grid.className = 'holes';
      grid.replaceChildren(...Array.from({ length: 9 }, (_, n) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'ช่อง ' + (n + 1));
        b.onpointerdown = () => this.touch(n); b.onclick = (e) => { if (!e.detail) this.touch(n); }; return b;
      }));
    },
    hide(n) { delete this.up[n]; grid.children[n].replaceChildren(); grid.children[n].setAttribute('aria-label', 'ช่อง ' + (n + 1)); this.last = n; },
    tick(dt) {
      const gone = 36 - left, now = Math.min(2, Math.floor(gone / 12)); if (now > level) reach(now);
      Object.keys(this.up).forEach((n) => { if ((this.up[n].life -= dt) <= 0) this.hide(+n); });
      if ((this.wait -= dt) > 0) return;
      if (Object.keys(this.up).length > level) return;
      const n = pick([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !this.up[c] && c !== this.last)), kind = draw(this.odds[level]), b = grid.children[n];
      this.up[n] = { kind, life: (kind === 'king' ? 0.8 : 1.1) - gone * 0.006 }; b.innerHTML = this.faces[kind](); b.setAttribute('aria-label', 'ช่อง ' + (n + 1) + ' ' + { dog: 'น้องโผล่', king: 'น้องมงกุฎ', cloud: 'เมฆฝน' }[kind]);
      this.wait = 0.42 - level * 0.08;
    },
    touch(n) {
      if (!frame || !this.up[n]) return;
      const p = { dog: 1, king: 3, cloud: -2 }[this.up[n].kind], says = document.createElement('i');
      earn(p); this.hide(n); says.className = p > 0 ? 'up' : 'down'; says.textContent = signed(p); grid.children[n].append(says); setTimeout(() => says.remove(), 500);
    },
    press(key) { if (!/^[1-9]$/.test(key)) return false; this.touch(key - 1); return true; },
  };
  const matching = {
    id: 'pairs', name: 'จับคู่ภาพ', about: '3 กระดาน ระวังลมสลับไพ่', art: 'car', bones: [15, 26, 37],
    levels: [['3 คู่', 'park'], ['6 คู่ ลมสลับไพ่', 'town'], ['8 คู่ ลมแรงขึ้น', 'storm']], pairs: [3, 6, 8],
    how: 'เปิดทีละ 2 ใบหาภาพที่เหมือนกัน เจอคู่ได้ 3 คะแนน เปิดผิดเสีย 1 ตั้งแต่ด่าน 2 ถ้าเปิดผิดหลายครั้ง ลมจะสลับไพ่ 2 ใบ', key: [],
    names: { bolt: 'สายฟ้า', coin: 'เหรียญ', leaf: 'ใบไม้', car: 'รถ', plug: 'ปลั๊ก', pal: 'น้องหมา', cone: 'กรวย', heart: 'หัวใจ' },
    start() { this.deal(); },
    deal() {
      const names = shuffle(Object.keys(this.names)).slice(0, this.pairs[level]);
      this.open = []; this.found = 0; this.missed = 0; this.wait = 0; grid.className = 'cards of' + names.length * 2;
      grid.replaceChildren(...shuffle([...names, ...names]).map((name) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.name = name; b.onclick = () => this.turn(b); this.cover(b); return b; }));
      this.number();
    },
    number() { [...grid.children].forEach((b, n) => b.setAttribute('aria-label', 'ใบที่ ' + (n + 1) + ' ' + (b.classList.contains('open') ? this.names[b.dataset.name] : 'ยังไม่เปิด'))); },
    cover(b) { b.className = ''; b.innerHTML = icon('bone'); },
    turn(b) {
      if (!frame || b.classList.contains('open') || this.found === this.pairs[level]) return;
      if (this.open.length === 2) this.back();
      b.className = 'open'; b.innerHTML = b.dataset.name === 'pal' ? petting.faces.dog() : icon(b.dataset.name); this.open.push(b); this.number(); if (this.open.length < 2) return;
      if (this.open[0].dataset.name === this.open[1].dataset.name) { this.open.forEach((o) => { o.className = 'open pair'; }); this.open = []; this.found += 1; earn(3); this.wait = this.found === this.pairs[level] ? 1 : 0; } else { earn(-1); this.missed += 1; this.wait = 1; }
    },
    back() {
      this.open.forEach((o) => this.cover(o)); this.open = [];
      if (level && this.missed && this.missed % (level === 1 ? 4 : 3) === 0) {
        const [a, b] = shuffle([...grid.children].filter((c) => !c.classList.contains('open')));
        if (a && b) { const mark = document.createElement('i'); a.replaceWith(mark); b.replaceWith(a); mark.replaceWith(b); [a, b].forEach((c) => c.classList.add('blown')); shout('ลมพัด ไพ่ 2 ใบสลับที่'); }
      }
      this.number();
    },
    tick(dt) {
      if (!(this.wait > 0) || (this.wait -= dt) > 0) return;
      if (this.open.length === 2) this.back(); else if (this.found === this.pairs[level]) { if (level === 2) finish(); else { reach(level + 1); this.deal(); grid.firstChild.focus({ preventScroll: true }); } }
    },
  };
  const GAMES = [catching, jumping, petting, matching];

  /* ---------- the pages of the window ---------- */
  const bones = (g, n) => n === null ? 0 : g.bones.filter((b) => n >= b).length;
  const boneRow = (n) => '<span class="bones" role="img" aria-label="ได้กระดูก ' + n + ' จาก 3 ชิ้น">' + [0, 1, 2].map((i) => '<svg viewBox="-19 -13 38 24" class="' + (i < n ? 'got' : '') + '">' + ART.bone + '</svg>').join('') + '</span>';
  const heartRow = (n, of, says) => '<span class="hearts" role="img" aria-label="' + says + ' ' + n + ' จาก ' + of + '">' + Array.from({ length: of }, (_, i) => '<svg viewBox="0 0 24 24" class="' + (i < n ? 'got' : '') + '"><path d="M12 20C2 13 3 5 8 5c2 0 3 1 4 3 1-2 2-3 4-3 5 0 6 8-4 15z"/></svg>').join('') + '</span>';
  const FRIENDS = [[0, 'เพิ่งรู้จักกัน'], [3, 'เริ่มคุ้นหน้า'], [8, 'เพื่อนเล่น'], [15, 'เพื่อนซี้'], [30, 'ครอบครัวเดียวกัน']];
  const page = (id, title) => { ['gameMenu', 'gameShop', 'gamePlay'].forEach((p) => { $(p).hidden = p !== id; }); $('gameTitle').textContent = title; $('gameBack').hidden = id === 'gameMenu'; $('dGame').scrollTop = 0; };
  const affordable = (all) => SLOTS.some((s) => Object.keys(CLOTHES[s].items).some((id) => !owns(all, s, id) && thing(s, id).price <= points(all)));

  function menu() {
    stop(); game = null;
    const all = read(), plays = GAMES.reduce((s, g) => s + mine(g, all).plays, 0), got = GAMES.reduce((s, g) => s + bones(g, mine(g, all).best), 0);
    const close = FRIENDS.filter((f) => plays >= f[0]).length, next = FRIENDS[close];
    page('gameMenu', 'เล่นกับน้อง'); dress(worn(all));
    $('gameFriend').innerHTML = dressed(worn(all), FULL) + '<div><strong>' + FRIENDS[close - 1][1] + '</strong>' + heartRow(close, 5, 'ความสนิท') + '<p>เล่นแล้ว ' + plays + ' ครั้ง ได้กระดูก ' + got + ' จาก 12 ชิ้น</p>' + (next ? '<p>เล่นอีก ' + (next[0] - plays) + ' ครั้ง จะเป็น “' + next[1] + '”</p>' : '') + '</div>';
    $('shopOpen').innerHTML = '<span>แต่งตัวให้น้อง</span><span>มี ' + points(all) + ' แต้ม</span>';
    $('gameList').replaceChildren(...GAMES.map((g) => {
      const r = mine(g, all), b = document.createElement('button'); b.type = 'button';
      b.innerHTML = icon(g.art) + '<span><b>' + g.name + '</b><span>' + g.about + '</span></span><span class="rec">' + boneRow(bones(g, r.best)) + '<span>' + (r.plays ? 'สูงสุด ' + r.best : 'ยังไม่เคยเล่น') + '</span></span>';
      b.onclick = () => ready(g); return b;
    }));
  }

  /* the dressing room: a tap tries a piece on; points are spent only by the button under the mirror */
  function shop() {
    stop(); game = null; trying = null; page('gameShop', 'ห้องแต่งตัว'); mirror(); $('shopTabs').children[SLOTS.indexOf(tab)].focus({ preventScroll: true });
  }
  function mirror() {
    const all = read(), have = points(all), on = worn(all), t = trying && thing(tab, trying), w = t ? Object.assign({}, on, { [tab]: trying }) : on;
    $('shopPal').innerHTML = dressed(w, FULL); $('shopPoints').textContent = have + ' แต้ม';
    $('shopSays').textContent = t ? t.name + ' ' + t.price + ' แต้ม' + (have < t.price ? ' ขาดอีก ' + (t.price - have) + ' แต้ม เล่นเกมเก็บเพิ่มได้' : '') : 'แตะชิ้นไหนก็ได้เพื่อลองใส่ก่อน';
    $('shopGo').hidden = !t || have < t.price; if (t) $('shopGo').textContent = 'แลกและใส่เลย';
    if (!$('shopTabs').children.length) $('shopTabs').replaceChildren(...SLOTS.map((s) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = CLOTHES[s].name; b.onclick = () => { tab = s; trying = null; mirror(); }; return b; }));
    SLOTS.forEach((s, n) => $('shopTabs').children[n].setAttribute('aria-pressed', s === tab));
    const ids = Object.keys(CLOTHES[tab].items), was = [...$('shopList').children].indexOf(document.activeElement);
    $('shopList').className = tab; $('shopList').replaceChildren(...ids.map((id) => {
      const i = thing(tab, id), mineNow = owns(all, tab, id), b = document.createElement('button'); b.type = 'button';
      const whole = tab === 'shirt' || tab === 'toy', bit = Object.assign({ fur: on.fur, hair: on.hair, eyes: on.eyes }, whole ? { shirt: on.shirt, toy: tab === 'shirt' ? 'none' : on.toy } : {}, { [tab]: id });
      b.innerHTML = dressed(bit, whole ? FULL : HEAD) + '<b>' + i.name + '</b><span>' + (on[tab] === id ? 'ใส่อยู่' : !i.price ? 'ฟรี' : mineNow ? 'มีแล้ว' : i.price + ' แต้ม') + '</span>';
      b.className = (on[tab] === id ? 'on' : '') + (mineNow ? '' : ' locked'); b.setAttribute('aria-pressed', trying ? trying === id : on[tab] === id);
      b.onclick = () => { if (mineNow) { trying = null; const now = read(); now.points = points(now); now.wear = Object.assign(worn(now), { [tab]: id }); save(now); dress(worn(now)); } else trying = id; mirror(); };
      return b;
    }));
    if (was >= 0 && $('shopList').children[was]) $('shopList').children[was].focus({ preventScroll: true });
  }
  function buy() {
    const all = read(), have = points(all), t = trying && thing(tab, trying); if (!t || owns(all, tab, trying) || have < t.price) { mirror(); return; }
    all.points = have - t.price; all.own = (Array.isArray(all.own) ? all.own : []).concat(tab + ':' + trying); all.wear = Object.assign(worn(all), { [tab]: trying });
    save(all); dress(worn(all)); const at = Object.keys(CLOTHES[tab].items).indexOf(trying); trying = null; mirror(); $('shopSays').textContent = 'ได้ ' + t.name + ' แล้ว โฮ่ง!'; $('shopList').children[at].focus({ preventScroll: true });
  }

  function show() {
    $('gameScore').textContent = score; $('gameLevel').textContent = (level + 1) + '/' + game.levels.length;
    const l = game.time ? 'เหลือ <b>' + Math.max(0, Math.ceil(left)) + '</b>' : game.lives ? heartRow(lives, 3, 'ชีวิต') : ''; if ($('gameLeft').dataset.now !== l) { $('gameLeft').dataset.now = l; $('gameLeft').innerHTML = l; }
  }
  function board() { const r = mine(game); $('gameBest').textContent = r.best === null ? '–' : r.best; show(); }
  function stop() {
    cancelAnimationFrame(frame); frame = 0; items.forEach((i) => i.node.remove()); items = []; stage.querySelectorAll(':scope>text').forEach((t) => t.remove()); grid.hidden = true; grid.replaceChildren(); $('gameBanner').hidden = true;
    x = W / 2; y = 0; calm = 0; dog.style.opacity = 1; dog.classList.remove('run'); place();
  }
  function card(says, help, go) { $('gameSays').textContent = says; $('gameHelp').textContent = help; $('gameGo').textContent = go; $('gameCard').hidden = false; $('gameGo').focus({ preventScroll: true }); }
  const fresh = () => { score = 0; level = 0; left = game.time || 0; lives = game.lives || 0; look('palGood'); scene(game.levels[0][1]); };
  function ready(g) {
    stop(); game = g; fresh(); page('gamePlay', g.name); $('gameBones').innerHTML = ''; $('gameShopGo').hidden = true;
    $('gameKey').innerHTML = g.key.map((k) => '<span>' + icon(k[0]) + k[1] + '</span>').join(''); $('gameKey').hidden = !g.key.length;
    board(); card(g.levels.length + ' ด่าน' + (g.time ? ' ใน ' + g.time + ' วินาที' : ''), g.how, 'เริ่มเล่น');
  }
  function start() {
    stop(); fresh(); $('gameCard').hidden = true; frame = 1; stage.focus({ preventScroll: true }); game.start();
    grid.hidden = !grid.children.length; if (game === matching) grid.firstChild.focus({ preventScroll: true });
    dog.classList.toggle('run', game === jumping); reach(0); place(); board(); before = performance.now(); frame = requestAnimationFrame(step);
  }
  function step(now) {
    const dt = Math.max(0, Math.min(0.05, (now - before) / 1000)); before = now;
    if (bannerOff > 0 && (bannerOff -= dt) <= 0) $('gameBanner').hidden = true;
    if (game.time && (left -= dt) <= 0) { finish(); return; }
    game.tick(dt); if (!frame) return;
    place(); show(); frame = requestAnimationFrame(step);
  }
  function finish() {
    stop(); left = 0;
    const all = read(), r = mine(game, all), record = score > 0 && score > (r.best || 0), n = bones(game, score);
    all.points = points(all) + score; all[game.id] = { plays: r.plays + 1, best: Math.max(score, r.best || 0) }; save(all);
    board(); look(n ? 'palGood' : 'palCare'); $('gameKey').hidden = true; $('gameBones').innerHTML = boneRow(n); $('gameShopGo').hidden = !affordable(all);
    card('ได้ ' + score + ' คะแนน' + (record ? ' สถิติใหม่!' : ''), 'รับ ' + score + ' แต้ม รวมมี ' + all.points + ' แต้ม ' + (n === 3 ? 'ได้กระดูกครบแล้ว เก่งมาก โฮ่ง!' : 'ได้ ' + game.bones[n] + ' คะแนนจะได้กระดูก' + (n ? 'เพิ่ม' : 'ชิ้นแรก')), 'เล่นอีกครั้ง');
  }

  const at = (e) => { const box = stage.getBoundingClientRect(); return (e.clientX - box.left) / box.width * W; };
  stage.addEventListener('pointerdown', (e) => { if (frame) { if (game.tap) game.tap(); if (game.point) game.point(at(e)); } });
  stage.addEventListener('pointermove', (e) => { if (frame && game.point) game.point(at(e)); });
  $('dGame').addEventListener('keydown', (e) => { if (frame && game.press && !e.target.closest('header') && !(e.repeat && game === jumping) && game.press(e.key)) e.preventDefault(); });
  $('dGame').addEventListener('keyup', (e) => { if (frame && game.release) game.release(e.key); });
  $('dGame').addEventListener('close', stop);
  addEventListener('blur', () => { catching.held = 0; });
  $('gameGo').onclick = start; $('gameShopGo').onclick = $('shopOpen').onclick = shop; $('shopGo').onclick = buy;
  $('gameBack').onclick = () => { const was = GAMES.indexOf(game); menu(); (was < 0 ? $('shopOpen') : $('gameList').children[was]).focus({ preventScroll: true }); };
  $('play').onclick = () => { menu(); $('dGame').showModal(); $('gameList').firstChild.focus({ preventScroll: true }); };
  dress(worn(read()));
})();
