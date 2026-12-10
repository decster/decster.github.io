// Shared helpers for all games: storage, dialogs, level picker, input, RNG.
'use strict';
const G = (() => {
  const ROOT = new URL('../', document.currentScript.src).href;

  // ---- storage: everything a game saves lives under "g.<game>.<key>" ----
  function store(id) {
    const k = key => `g.${id}.${key}`;
    return {
      get(key, def) {
        try { const v = localStorage.getItem(k(key)); return v == null ? def : JSON.parse(v); }
        catch (e) { return def; }
      },
      set(key, val) { try { localStorage.setItem(k(key), JSON.stringify(val)); } catch (e) {} },
      del(key) { try { localStorage.removeItem(k(key)); } catch (e) {} },
    };
  }
  // Short progress text shown on the home page, e.g. "第 5 关".
  function setSummary(id, text) { store(id).set('summary', text); }

  // ---- seeded random ----
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rnd = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---- dialogs ----
  let overlay;
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'g-overlay';
    document.body.appendChild(overlay);
    return overlay;
  }
  // dialog({ title, big, sub, body: Element, buttons: [{ text, primary, onClick }] })
  function dialog(opt) {
    const o = ensureOverlay();
    o.innerHTML = '';
    const d = document.createElement('div');
    d.className = 'g-dialog';
    if (opt.title) { const h = document.createElement('h2'); h.textContent = opt.title; d.appendChild(h); }
    if (opt.big != null) { const b = document.createElement('div'); b.className = 'big'; b.textContent = opt.big; d.appendChild(b); }
    if (opt.sub) { const s = document.createElement('div'); s.className = 'sub'; s.textContent = opt.sub; d.appendChild(s); }
    if (opt.body) d.appendChild(opt.body);
    const row = document.createElement('div');
    row.className = 'row';
    for (const b of opt.buttons || []) {
      const btn = document.createElement('button');
      btn.className = 'btn' + (b.primary ? ' primary' : '');
      btn.textContent = b.text;
      btn.addEventListener('click', () => { close(); b.onClick && b.onClick(); });
      row.appendChild(btn);
    }
    d.appendChild(row);
    o.appendChild(d);
    o.classList.add('show');
  }
  function close() { if (overlay) overlay.classList.remove('show'); }
  function isOpen() { return !!overlay && overlay.classList.contains('show'); }

  // levelPicker({ count, unlocked, current, done: number[], onPick(level) })  levels are 1-based
  function levelPicker(opt) {
    const grid = document.createElement('div');
    grid.className = 'g-levels';
    const done = new Set(opt.done || []);
    for (let i = 1; i <= opt.count; i++) {
      const b = document.createElement('button');
      b.textContent = i;
      if (done.has(i)) b.classList.add('done');
      if (i === opt.current) b.classList.add('cur');
      if (i > opt.unlocked) b.disabled = true;
      b.addEventListener('click', () => { close(); opt.onPick(i); });
      grid.appendChild(b);
    }
    dialog({ title: opt.title || '选关', body: grid, buttons: [{ text: '关闭' }] });
    const cur = grid.querySelector('.cur');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }

  // ---- celebration ----
  function celebrate(emojis = ['🎉', '⭐', '🎈', '✨', '🌟', '🍬']) {
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('span');
      s.className = 'g-confetti';
      s.textContent = emojis[i % emojis.length];
      s.style.left = (Math.random() * 100) + 'vw';
      s.style.animationDuration = (1.4 + Math.random() * 1.4) + 's';
      s.style.animationDelay = (Math.random() * 0.4) + 's';
      document.body.appendChild(s);
      s.addEventListener('animationend', () => s.remove());
    }
    vibrate(40);
  }
  function vibrate(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }

  // ---- input ----
  // swipe(el, onSwipe(dir), onTap?(event)) ; dir is 'up' | 'down' | 'left' | 'right'
  function swipe(el, onSwipe, onTap) {
    let start = null;
    el.addEventListener('pointerdown', e => { start = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    window.addEventListener('pointerup', e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (isOpen()) return;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) { if (onTap) onTap(e); return; }
      if (Math.abs(dx) > Math.abs(dy)) onSwipe(dx > 0 ? 'right' : 'left');
      else onSwipe(dy > 0 ? 'down' : 'up');
    });
    window.addEventListener('pointercancel', () => { start = null; });
  }
  function arrowKeys(cb) {
    const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
                  w: 'up', s: 'down', a: 'left', d: 'right' };
    window.addEventListener('keydown', e => {
      if (map[e.key] && !isOpen()) { e.preventDefault(); cb(map[e.key]); }
    });
  }

  // ---- app shell ----
  document.addEventListener('contextmenu', e => e.preventDefault());
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register(ROOT + 'sw.js').catch(() => {}));
  }

  return { ROOT, store, setSummary, rng, shuffle, dialog, close, isOpen, levelPicker, celebrate, vibrate, swipe, arrowKeys };
})();
