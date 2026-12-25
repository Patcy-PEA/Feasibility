/* Installing the site as an app, and saying so when there is no connection. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), KEY = 'feas:install', ua = navigator.userAgent;
  if ('serviceWorker' in navigator && window.isSecureContext) addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));

  const shell = matchMedia('(display-mode: standalone)');
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const inside = /\bLine\/|FBAN|FBAV|Instagram/.test(ua); // these open links in a browser of their own that cannot install
  let ask = null, done = false;
  const seen = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };

  function draw() {
    const app = done || shell.matches || navigator.standalone === true;
    $('appSet').hidden = app;
    $('appCard').hidden = app || !!seen() || !(ask || ios || android);
  }
  const STEPS = {
    inside: ['เปิดในเบราว์เซอร์ก่อน', ['ตอนนี้เปิดอยู่ในแอปแชตหรือโซเชียล ซึ่งติดตั้งไม่ได้', `กดเมนูของหน้านี้ แล้วเลือกเปิดใน ${ios ? 'Safari' : 'Chrome'}`, 'กด “ติดตั้ง” อีกครั้ง']],
    ios: ['ติดตั้งบน iPhone หรือ iPad', ['กดปุ่มแชร์ของเบราว์เซอร์ ถ้าไม่เห็นให้กด ⋯ ก่อน', 'เลือก “เพิ่มไปยังหน้าจอโฮม”', 'กด “เพิ่ม”']],
    android: ['ติดตั้งบน Android', ['เปิดหน้านี้ใน Chrome', 'กดเมนู ⋮ มุมขวาบน', 'เลือก “เพิ่มลงในหน้าจอหลัก” หรือ “ติดตั้งแอป”']],
    desk: ['ติดตั้งบนคอม', ['เปิดหน้านี้ใน Chrome หรือ Edge แล้วกดไอคอนติดตั้งในช่องที่อยู่เว็บ', 'ถ้าใช้ Safari บน Mac ให้เลือกเมนู ไฟล์ แล้วเลือก “เพิ่มไปยัง Dock”']],
  };
  async function install() {
    document.querySelectorAll('details.menu[open]').forEach((d) => d.removeAttribute('open'));
    if (ask) { const e = ask; ask = null; await e.prompt(); draw(); return; }
    const kind = inside ? 'inside' : ios ? 'ios' : android ? 'android' : 'desk', [title, steps] = STEPS[kind];
    $('appTitle').textContent = title;
    $('appSteps').replaceChildren(...steps.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
    $('appNote').hidden = kind !== 'ios';
    $('dApp').showModal();
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; draw(); });
  addEventListener('appinstalled', () => { done = true; ask = null; draw(); });
  shell.addEventListener('change', draw);
  $('appGo').onclick = $('appMenu').onclick = install;
  $('appNo').onclick = () => { try { localStorage.setItem(KEY, 'no'); } catch (e) { /* only hides it for now */ } $('appCard').hidden = true; };

  const net = () => { $('offline').hidden = navigator.onLine; };
  addEventListener('online', net); addEventListener('offline', net);
  draw(); net();
})();
