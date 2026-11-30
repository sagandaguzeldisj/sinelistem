// SineListem animasyon katmanı. Veriye dokunmaz; yalnızca görsel efektler.
const FX = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const platform = ios ? 'ios' : android ? 'android' : 'desktop';
  document.documentElement.classList.add('platform-' + platform);
  const make = (cls, parent = document.body, tag = 'div') => {
    const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e;
  };
  const replay = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const buzz = p => { if (android && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } };
  const rand = (a, b) => a + Math.random() * (b - a);
 
  function sizeCanvas(c) {
    const d = Math.min(devicePixelRatio || 1, 2);
    c.width = innerWidth * d; c.height = innerHeight * d;
    c.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  }

  // ---------- arka plan: yalnızca soluk yıldızlar ----------
  function ambient() {
    if (calm) return;
    const c = make('fx-stars', document.body, 'canvas'), g = c.getContext('2d');
    let stars = [], last = 0;
    const reset = () => {
      sizeCanvas(c);
      stars = Array.from({ length: innerWidth < 768 ? 45 : 100 }, () => ({ x: rand(0, innerWidth), y: rand(0, innerHeight), s: rand(.5, 2), v: rand(.05, .28), p: rand(0, 6) }));
    };
    reset(); addEventListener('resize', reset);
    const frame = t => {
      requestAnimationFrame(frame);
      if (t - last < 33) return; // pil dostu: ~30 kare
      last = t; g.clearRect(0, 0, innerWidth, innerHeight);
      stars.forEach(s => {
        s.y -= s.v; if (s.y < -3) s.y = innerHeight + 3;
        g.globalAlpha = .25 + .55 * Math.abs(Math.sin(t / 900 + s.p)); g.fillStyle = '#c7d2fe';
        g.beginPath(); g.arc(s.x, s.y, s.s, 0, 7); g.fill();
      });
    };
    requestAnimationFrame(frame);
  }

  // ---------- açılış ekranı ----------
  function splash() {
    let seen = false;
    try { seen = sessionStorage.getItem('fx_splash'); sessionStorage.setItem('fx_splash', '1'); } catch (e) {}
    if (calm || seen) return;
    const s = make('fx-splash');
    s.innerHTML = '<div class="fx-splash-reel">🎬</div><div class="fx-splash-name">' +
      Array.from('SineListem', (ch, i) => `<span style="--i:${i}">${ch}</span>`).join('') + '</div><div class="fx-splash-bar"><i></i></div>';
    const end = () => { s.classList.add('out'); setTimeout(() => s.remove(), 450); };
    s.onclick = end; setTimeout(end, 1500);
  }

  // ---------- kayan sekme göstergesi ----------
  function movePills() {
    ['#desk-tabs', 'nav > div'].forEach(sel => {
      const box = $(sel); if (!box) return;
      const btn = $('.status-tab-btn.is-active', box) || $('.status-tab-btn[data-tab="to_watch"]', box);
      let pill = $('.fx-pill', box);
      if (!pill) { pill = document.createElement('div'); pill.className = 'fx-pill'; box.prepend(pill); }
      if (!btn.offsetWidth) return;
      pill.style.width = btn.offsetWidth + 'px'; pill.style.height = btn.offsetHeight + 'px';
      pill.style.transform = `translate(${btn.offsetLeft}px, ${btn.offsetTop}px)`;
      pill.dataset.tab = btn.dataset.tab;
    });
  }
  function markTab(tab) {
    $$('.status-tab-btn').forEach(b => b.classList.toggle('is-active', b.dataset.tab === tab));
    movePills();
  }
  function tab(name, dir) {
    markTab(name); buzz(10);
    const list = $('#movie-list');
    list.style.setProperty('--from', (dir || 1) * 48 + 'px');
    replay(list, 'fx-slide');
    $$(`.status-tab-btn[data-tab="${name}"]`).forEach(b => replay(b, 'fx-tabpop'));
  }

  // ---------- liste ----------
  let io;
  function rendered(animate) {
    if (io) io.disconnect();
    if (!$('#empty-state').classList.contains('hidden')) replay($('#empty-state'), 'fx-empty');
    if (!animate) return;
    replay($('#list-status-text'), 'fx-flash');
    if (calm || !('IntersectionObserver' in window)) return;
    io = new IntersectionObserver(entries => {
      let n = 0;
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        const c = en.target; io.unobserve(c);
        c.style.animationDelay = (n++ * 60) + 'ms';
        c.classList.remove('fx-wait'); c.classList.add('fx-reveal');
        c.addEventListener('animationend', () => { c.classList.remove('fx-reveal'); c.style.animationDelay = ''; }, { once: true });
      });
    }, { rootMargin: '0px 0px -4% 0px' });
    $$('#movie-list .movie-card').slice(16).forEach(c => { c.classList.add('fx-wait'); io.observe(c); });
  }
  function cardOut(id, done) {
    const el = $(`[data-card="${Number(id)}"]`);
    if (calm || !el) return done();
    el.classList.add('fx-out');
    setTimeout(done, 380);
  }
  function favorite(id, on) { buzz(on ? 25 : 10); }

  // ---------- zar: kayan isimler ----------
  let rolling = false;
  function dice(pool, pick, done) {
    if (calm) return done();
    if (rolling) return;
    rolling = true; buzz([15, 30, 15, 30, 15]);
    const o = make('fx-dice');
    o.innerHTML = '<div class="fx-dice-box"><div class="fx-dice-cube">🎲</div><div class="fx-dice-name"></div></div>';
    const name = $('.fx-dice-name', o);
    let i = 0, delay = 55, timer;
    const finish = () => {
      if (!rolling) return;
      rolling = false; clearTimeout(timer); o.remove(); done();
    };
    const step = () => {
      const last = i++ >= 13;
      name.textContent = (last ? pick : pool[Math.random() * pool.length | 0]).title;
      replay(name, 'fx-tick');
      if (last) { o.classList.add('won'); timer = setTimeout(finish, 650); return; }
      delay *= 1.12; timer = setTimeout(step, delay);
    };
    o.onclick = finish; step();
  }

  // ---------- sayaçlar ----------
  function setBadge(el, val) {
    const v = String(val);
    if (el.textContent === v) return;
    el.textContent = v; replay(el, 'fx-bump');
  }
  function countUp(id, to) {
    const el = document.getElementById(id);
    if (calm || !to) { el.textContent = to; return; }
    const t0 = performance.now();
    const tick = t => {
      const p = Math.max(0, Math.min(1, (t - t0) / 800));
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function progress(pct) {
    let bar = $('.fx-progress');
    if (!bar) { const h = $('header'); if (!h) return; bar = make('fx-progress', h); bar.appendChild(document.createElement('i')); bar.title = 'İzleme ilerlemesi'; }
    bar.firstChild.style.width = pct + '%';
  }

  // ---------- masaüstü: 3B eğilme, ışık, imleç halesi, mıknatıs ----------
  function desktop() {
    if (calm || !matchMedia('(hover: hover)').matches) return;
    let tilted, magnet;
    const clear = el => { if (el) ['--rx', '--ry'].forEach(p => el.style.removeProperty(p)); };
    addEventListener('pointermove', e => {
      const card = e.target.closest && e.target.closest('.movie-card');
      if (tilted && tilted !== card) clear(tilted);
      tilted = card;
      if (card) {
        const r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        card.style.setProperty('--rx', (.5 - py) * 9 + 'deg'); card.style.setProperty('--ry', (px - .5) * 9 + 'deg');
      }
      const btn = e.target.closest && e.target.closest('header button:not(.status-tab-btn)');
      if (magnet && magnet !== btn) magnet.style.translate = '';
      magnet = btn;
      if (btn) { const r = btn.getBoundingClientRect(); btn.style.translate = `${(e.clientX - r.left - r.width / 2) * .18}px ${(e.clientY - r.top - r.height / 2) * .25}px`; }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { clear(tilted); });
  }

  // ---------- dokunmatik: dalga, kaydırarak sekme, sürükleyerek kapatma ----------
  function touch() {
    if (android && !calm) addEventListener('pointerdown', e => {
      const el = e.target.closest('button, a, .movie-card, label');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const box = make('fx-ripple');
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(el).borderRadius });
      const dot = make('', box, 'i'), size = Math.hypot(r.width, r.height) * 2;
      Object.assign(dot.style, { width: size + 'px', height: size + 'px', left: e.clientX - r.left - size / 2 + 'px', top: e.clientY - r.top - size / 2 + 'px' });
      setTimeout(() => box.remove(), 600);
    }, { passive: true });
    // listede sağa/sola kaydır → sekme değiştir
    const order = ['to_watch', 'watched', 'dropped', 'favorites', 'past'];
    const main = $('main');
    let sx = null, sy = 0;
    main.addEventListener('touchstart', e => {
      const t = e.touches[0];
      // kenarlar iOS "geri" hareketine bırakılır
      sx = (e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28) ? t.clientX : null;
      sy = t.clientY;
    }, { passive: true });
    main.addEventListener('touchend', e => {
      if (sx === null) return;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; sx = null;
      if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2) return;
      const i = order.indexOf(($('.status-tab-btn.is-active') || {}).dataset?.tab || 'to_watch');
      const next = order[i + (dx < 0 ? 1 : -1)];
      if (next) setStatusTab(next);
    }, { passive: true });

    // alttan açılan pencereyi aşağı çekerek kapat
    const closers = { 'detail-modal': () => closeDetailModalDirect(), 'add-modal': () => closeAddModalDirect(), 'stats-modal': () => closeStatsModalDirect() };
    Object.keys(closers).forEach(id => {
      const sheet = document.getElementById(id).firstElementChild;
      let y0 = null, dy = 0;
      sheet.addEventListener('touchstart', e => {
        y0 = (innerWidth < 768 && sheet.scrollTop <= 0 && !e.target.closest('input, textarea, select')) ? e.touches[0].clientY : null;
        dy = 0;
      }, { passive: true });
      sheet.addEventListener('touchmove', e => {
        if (y0 === null) return;
        dy = e.touches[0].clientY - y0;
        if (dy <= 0) { sheet.style.transform = ''; return; }
        e.preventDefault();
        sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`;
      }, { passive: false });
      const end = () => {
        if (y0 === null) return;
        y0 = null; sheet.style.transition = 'transform .3s cubic-bezier(.22,1.3,.36,1)';
        if (dy > 110) { buzz(15); sheet.style.transform = 'translateY(100%)'; closers[id](); }
        else sheet.style.transform = '';
      };
      sheet.addEventListener('touchend', end); sheet.addEventListener('touchcancel', end);
    });
  }

  function init() {
    ambient(); desktop(); touch();
    markTab('to_watch');
    const up = make('fx-top', document.body, 'button');
    up.type = 'button'; up.textContent = '↑'; up.setAttribute('aria-label', 'Yukarı çık');
    up.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
    const onScroll = () => up.classList.toggle('show', scrollY > 600);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', movePills);
    if (document.fonts) document.fonts.ready.then(movePills);
    setTimeout(movePills, 400);
  }

  splash();
  return { init, rendered, favorite, cardOut, dice, countUp, setBadge, progress, tab };
})();
