/* Movement: parts arrive when a page opens, answer a press, and show what changed.
 * It only plays over what the other scripts have drawn. Nothing waits for it, and it stays off when the device asks for less motion. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion:reduce)');
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)', EASE = 'cubic-bezier(.2,.8,.3,1)';
  const play = (node, frames, more) => { if (node && node.animate && !calm.matches) node.animate(frames, Object.assign({ duration: 450, easing: EASE, fill: 'backwards' }, more)); };
  const RISE = [{ opacity: 0, translate: '0 22px' }, { opacity: 1, translate: '0 0' }];
  const POP = [{ opacity: 0, scale: .82 }, { opacity: 1, scale: 1 }];
  const SIDE = [{ opacity: 0, translate: '-22px 0' }, { opacity: 1, translate: '0 0' }];
  const GROW = [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }];
  const HOP = [{ translate: '0 0', scale: '1 1' }, { scale: '1.08 .9', offset: .15 }, { translate: '0 -16px', scale: '.96 1.06', offset: .45 }, { translate: '0 0', scale: '1.06 .93', offset: .75 }, { translate: '0 0', scale: '1 1' }];
  const SHAKE = [0, -6, 6, -4, 4, 0].map((x) => ({ translate: x + 'px 0' }));

  // ---------- parts that arrive ----------
  // [what, how, gap between neighbours in ms, settings]
  const PARTS = [
    ['#title>*, #summary .lead>*, #adds li', RISE, 60],
    ['#marks>li', POP, 90, { easing: SPRING, duration: 520 }],
    ['#wrapUp, #remarks>div, #gains, .two>section>h2, .answer, #impact, #compare>h2, #guide>h2, #flips>h2, #tables>h2, #sens>h2', RISE, 70],
    ['#prose>*, #notesList>li, #stop>div, #same>section', RISE, 60],
    ['#risks>li, #flipRows li', SIDE, 60],
    ['#risks .track, #flipRows .far s', GROW, 60, { duration: 800 }],
    ['#svg', GROW, 0, { duration: 1300, easing: 'ease-in-out' }],
    ['#jump>a', SIDE, 45],
    ['#panes>section>.head, #panes .set-of, #panes .item, #panes .onward>a', RISE, 70],
    ['#table tr', SIDE, 28, { duration: 350 }],
    ['#duo>article', RISE, 140, { duration: 600 }],
    ['#guide li', POP, 90, { easing: SPRING }],
    ['#tray tr', SIDE, 30, { duration: 350 }],
    ['#s-one .cell, #s-two .cell, .s-bar', POP, 14, { duration: 320 }],
    ['.perch, #remarks>.pal, .helper .pal, .cellSay .pal', [{ opacity: 0, scale: .3, translate: '0 30px' }, { opacity: 1, scale: 1, translate: '0 0' }], 120, { duration: 650, easing: SPRING }],
  ];
  const seen = new WeakSet(), onScreen = (r) => r.width && r.bottom > 0 && r.top < innerHeight + 40;
  const styleOf = (node) => PARTS.find((p) => node.matches(p[0]));
  function arrive(nodes) {
    const turn = new Map();
    nodes.forEach((n) => {
      const p = styleOf(n); if (!p || seen.has(n)) return;
      seen.add(n);
      const i = turn.get(p) || 0; turn.set(p, i + 1);
      play(n, p[1], Object.assign({ delay: Math.min(i * p[2], 700) }, p[3]));
      if (n.matches('#marks>li')) count(n.querySelector('b'), i * p[2]);
    });
  }
  // Parts below the screen wait just out of sight, so they never blink off after being read.
  const watch = new IntersectionObserver((list) => arrive(list.filter((e) => e.isIntersecting).map((e) => { watch.unobserve(e.target); return e.target; })), { rootMargin: '0px 0px 40px 0px' });
  let shown = null;
  function enter() {
    const view = document.querySelector('.view:not([hidden])'); if (!view || calm.matches) return;
    const place = view.id === 'inputs' ? view.querySelector('#panes>section:not([hidden])') : view;
    if (place === shown) return;
    const newPage = !shown || shown.closest('.view') !== view; shown = place; watch.disconnect();
    const all = [...(newPage ? view : place).querySelectorAll(PARTS.map((p) => p[0]).join(','))].filter((n) => n.getClientRects().length);
    all.forEach((n) => seen.delete(n));
    arrive(all.filter((n) => onScreen(n.getBoundingClientRect())));
    all.forEach((n) => { if (!seen.has(n)) watch.observe(n); });
  }

  // ---------- figures ----------
  // Counts up to the figure already written there, and gives way at once if the page writes a new one.
  function count(b, delay) {
    const text = b && b.firstChild; if (!text || text.nodeType !== 3 || calm.matches) return;
    const end = text.data, m = end.match(/-?[\d,]+(?:\.\d+)?/); if (!m) return;
    const to = +m[0].replace(/,/g, ''), digits = (m[0].split('.')[1] || '').length, from = performance.now() + (delay || 0); let wrote = end;
    const step = (now) => {
      if (!text.isConnected || text.data !== wrote) return;
      const t = Math.min(1, Math.max(0, (now - from) / 800));
      wrote = t === 1 ? end : end.replace(m[0], (to * (1 - Math.pow(1 - t, 3))).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
      text.data = wrote; if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // A figure that has changed pops in its place.
  const BUMP = [{ scale: 1 }, { scale: 1.16, offset: .35 }, { scale: 1 }];
  function follow(id, pick) {
    const box = $(id); if (!box) return;
    let last = null;
    const read = () => [...box.querySelectorAll(pick)];
    new MutationObserver(() => {
      const now = read(), texts = now.map((n) => n.textContent);
      if (last && last.length === texts.length && box.getClientRects().length) now.forEach((n, i) => { if (texts[i] !== last[i]) play(n, BUMP, { duration: 420, easing: SPRING, fill: 'none' }); });
      last = texts;
    }).observe(box, { childList: true, subtree: true, characterData: true });
    last = read().map((n) => n.textContent);
  }
  follow('result', 'tbody td:nth-child(n+3)'); follow('stop', 'dd'); follow('stopHead', 'strong,span');
  follow('panes', '[data-total],.head>strong');

  // ---------- the mascot ----------
  const BITS = { good: ['M0 6C-9 0-7-6-3-6c1.600 0 2.800.800 3 2.400C.200-5.200 1.400-6 3-6c4 0 6 6-3 12z', ['#f2788a', '#ffc53d', '#8fd19a', '#9b84dd']], coin: ['M-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0z', ['#ffc53d', '#ffd84d']] };
  function burst(node, kind, n) {
    if (calm.matches || !node) return;
    const r = node.getBoundingClientRect(), [d, colors] = BITS[kind]; if (!r.width) return;
    for (let i = 0; i < n; i += 1) {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), turn = Math.PI * (1.1 + .8 * (i + .5) / n), far = 60 + Math.random() * 60;
      s.setAttribute('viewBox', '-8 -8 16 16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'bit');
      s.innerHTML = '<path d="' + d + '" fill="' + colors[i % colors.length] + '" stroke="#2b3a32" stroke-width="1"/>';
      s.style.left = r.left + r.width / 2 - 10 + 'px'; s.style.top = r.top + r.height / 3 + 'px';
      document.body.append(s);
      const x = Math.cos(turn) * far, y = Math.sin(turn) * far;
      s.animate([{ translate: '0 0', scale: .3, opacity: 1 }, { translate: x + 'px ' + y + 'px', scale: 1, opacity: 1, offset: .55 }, { translate: x * 1.15 + 'px ' + (y + 50) + 'px', scale: .8, opacity: 0, rotate: (i % 2 ? 80 : -80) + 'deg' }], { duration: 1000 + Math.random() * 300, easing: 'ease-out' }).finished.finally(() => s.remove());
    }
  }
  const hop = (pal, good) => play(pal, good ? HOP : SHAKE, { duration: good ? 600 : 420, easing: good ? 'ease-in-out' : 'linear', fill: 'none' });
  const mood = (pal) => { const u = pal && pal.querySelector('use'); return !u || u.getAttribute('href') !== '#palWorry'; };
  // The input helper reacts by itself when its group goes wrong or is put right.
  document.querySelectorAll('.helper use').forEach((u) => { let was = u.getAttribute('href'); new MutationObserver(() => { const now = u.getAttribute('href'); if (now === was) return; was = now; const pal = u.closest('.pal'); hop(pal, mood(pal)); if (mood(pal)) burst(pal, 'good', 6); }).observe(u, { attributes: true, attributeFilter: ['href'] }); });
  // The answer card celebrates when a trial turns the project from losing to paying.
  const says = $('verdict'), losing = () => (/^ไม่/.test(says.textContent.trim()) ? true : /คุ้ม/.test(says.textContent) ? false : null);
  let low = losing();
  new MutationObserver(() => {
    const now = losing(); if (now === null || now === low) return;
    const first = low === null; low = now;
    if (first || !says.getClientRects().length) return;
    play(says, now ? SHAKE : BUMP, { duration: 450, fill: 'none' }); if (!now) burst(says, 'coin', 12);
  }).observe(says, { childList: true, characterData: true, subtree: true });

  // ---------- presses ----------
  const cellSay = (cell) => {
    const say = $(cell.closest('#s-two') ? 's-say-two' : 's-say-one'), pal = say.querySelector('.pal');
    play(cell, BUMP, { duration: 320, fill: 'none' }); hop(pal, mood(pal));
    say.querySelectorAll('dd').forEach((n, i) => play(n, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: i * 60 }));
  };
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target; if (!t) return;
    const cell = t.closest('#tables .cell'), pal = t.closest('.pal');
    if (cell) cellSay(cell);
    else if (t.closest('#s-tabs button, #s-pick button')) document.querySelectorAll('#tables .cell, #tables .s-bar').forEach((n, i) => { if (n.getClientRects().length) play(n, POP, { duration: 300, delay: Math.min(i * 10, 500) }); });
    else if (t.closest('#caseBar button')) { shown = null; enter(); }
    else if (t.closest('#svg .st')) play($('stopHead'), BUMP, { duration: 350, fill: 'none' });
    else if (pal && !pal.closest('button, dialog')) { hop(pal, mood(pal)); burst(pal, 'good', 7); }
  });
  document.addEventListener('keyup', (e) => { if (/^Arrow/.test(e.key) && e.target.matches('#tables .cell')) cellSay(e.target); });
  $('pick').addEventListener('change', () => { shown = null; enter(); });

  addEventListener('hashchange', enter);
  enter();
})();
