// SineListem — uygulama


    const STORAGE_KEY = 'sinelistem_data_v5';
    // --- VERİ DÜZENİ ---
    // Düzen 3: her yapım kendi tam kaydıyla saklanır ve "uid" adlı kalıcı kimlikle eşitlenir.
    // Koddaki hazır liste (data.js) yalnızca eski düzendeki kayıtları bir kez dönüştürmek için,
    // gerektiği an yüklenir; yeni kullanıcı boş listeyle başlar.
    const SCHEMA_KEY = 'sinelistem_schema';
    const LEGACY = { initial: [], past: [], loaded: false };
    function isV3() { try { return localStorage.getItem(SCHEMA_KEY) === '3'; } catch (e) { return false; } }
    function markV3() { try { localStorage.setItem(SCHEMA_KEY, '3'); } catch (e) {} }
    let legacyLoading = null;
    function ensureLegacyData() {
      if (LEGACY.loaded) return Promise.resolve();
      if (typeof INITIAL_MOVIES !== 'undefined' && Array.isArray(INITIAL_MOVIES) && INITIAL_MOVIES.length >= 100) {
        LEGACY.initial = INITIAL_MOVIES; LEGACY.past = (typeof PAST_MOVIES !== 'undefined') ? PAST_MOVIES : []; LEGACY.loaded = true;
        rebuildLegacySets();
        return Promise.resolve();
      }
      if (!legacyLoading) {
        legacyLoading = new Promise((resolve, reject) => {
          const sc = document.createElement('script');
          sc.src = 'data.js';
          sc.onload = () => {
            // Ağ yokken yerine başka bir sayfa gelmiş olabilir: gerçek liste yoksa dönüşüm yapılmaz
            if (typeof INITIAL_MOVIES === 'undefined' || !Array.isArray(INITIAL_MOVIES) || INITIAL_MOVIES.length < 100) {
              legacyLoading = null;
              reject(new Error('Eski liste dosyası (data.js) yüklenemedi'));
              return;
            }
            LEGACY.initial = INITIAL_MOVIES;
            LEGACY.past = (typeof PAST_MOVIES !== 'undefined') ? PAST_MOVIES : [];
            LEGACY.loaded = true;
            rebuildLegacySets();
            resolve();
          };
          sc.onerror = () => { legacyLoading = null; reject(new Error('Eski liste dosyası (data.js) yüklenemedi')); };
          document.head.appendChild(sc);
        });
      }
      return legacyLoading;
    }
    function hasLegacyStorage() {
      try { return ['sinelistem_data_v5', 'sinelistem_data_v4', 'sinelistem_data_v3', 'sinelistem_data_v2', 'sinelistem_data'].some(k => localStorage.getItem(k)); } catch (e) { return false; }
    }
    // Yeni yapımlar için kalıcı kimlik
    function newUid() {
      try { if (crypto && crypto.randomUUID) return 'u' + crypto.randomUUID().replace(/-/g, '').slice(0, 16); } catch (e) {}
      return 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    // Eski düzendeki kayıttan, her cihazda aynı çıkan kimlik
    function legacyMovieKey(m) { return String(m.type || '') + '|' + String(m.title || '').trim().toLowerCase(); }
    function hashKey(str) {
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
      return h.toString(36);
    }
    function legacyUid(m) {
      const id = Number(m.id);
      if (LEGACY.initial.some(d => d.id === id) || LEGACY.past.some(d => d.id === id)) return 'd' + id;
      return 'c' + hashKey(legacyMovieKey(m));
    }
    function legacyKeyToUid(k) {
      const local = movies.find(x => x.uid && legacyMovieKey(x) === k);
      if (local) return local.uid;
      const d = LEGACY.initial.concat(LEGACY.past).find(x => legacyMovieKey(x) === k);
      return d ? 'd' + d.id : 'c' + hashKey(k);
    }
    let movies = [];
    let currentStatusTab = 'to_watch'; // 'to_watch', 'watched', 'dropped', 'favorites'
    let currentFormatFilter = 'all';  // 'all', 'Film', 'Dizi', 'Belgesel'
    let currentTagFilter = 'all';     // 'all' or specific tag like 'Zaman Döngüsü'
    let searchQuery = '';
    let currentSort = 'imdb-desc';     // Default sort by highest IMDb rating!
    let selectedMovieId = null;
    let detailDraft = null;
    let quickRateMovieId = null;
    let categoriesExpanded = false;
    let quickFilters = { imdb8: false, imdb85: false, short100: false, thisMonth: false, rated: false, noted: false, pinned: false };
    let renderLimit = 48;
    let loadMoreIO = null;
    let viewMode = 'card';
    let bulkMode = false;
    let bulkSelectedIds = new Set();
    let spotlightMovieId = null;
    let spotlightHidden = false;
    const VIEW_MODE_KEY = 'sinelistem_view_mode';
    const THEME_KEY = 'sinelistem_theme_v1';
    const CUSTOM_TAGS_KEY = 'sinelistem_custom_tags';
    const LAST_BACKUP_KEY = 'sinelistem_last_backup';

    // --- INITIALIZATION ---
    function initApp() {
      try {
        const savedView = localStorage.getItem(VIEW_MODE_KEY);
        viewMode = (savedView === 'compact' || savedView === 'poster') ? savedView : 'card';
      } catch (e) {}
      try { setTheme(localStorage.getItem(THEME_KEY) || 'navy', true); } catch (e) { setTheme('navy', true); }
      updateViewModeUI();
      bootData().then(() => {
        renderCustomTags();
        renderApp();
        updateBadgeCounts();
        syncNow();
      }).catch(e => {
        console.error(e);
        movies = [];
        renderApp();
        const st = document.getElementById('sync-status');
        showToast('⚠️ Listen bu açılışta yüklenemedi (' + e.message + '). Verin yerinde duruyor; internete bağlanıp sayfayı yenile.');
        if (st) st.textContent = 'Liste yüklenemedi; eşitleme durduruldu.';
      });
      renderCustomTags();
      renderApp();
      updateBadgeCounts();
      renderSyncSettings();
      renderOmdbKey();
      renderTmdbKey();
      try { localStorage.removeItem('sinelistem_poster_cache_v5'); } catch (e) {}
      // Tarayıcıdan bu sitenin verilerini kendiliğinden silmemesini iste (yer azalınca vb.)
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
      syncNow();
      checkBackupReminder();
      initSwipeGestures();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
      window.addEventListener('focus', () => syncNow());
      window.addEventListener('pageshow', () => syncNow());
      window.addEventListener('online', () => syncNow());
      setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine && getSyncCfg()) {
          syncNow();
        }
      }, 15000);
    }

    // Açılışta veriyi yükler: düzen 3 ise doğrudan, eski düzense bir kez dönüştürerek
    let bootDone = false;
    let bootPromise = null;
    async function bootData() {
      if (isV3()) {
        loadDataV3();
      } else if (hasLegacyStorage()) {
        await ensureLegacyData();
        loadData();
        seedPastMovies();
        try {
          const n = await repairMetaYears();
          if (n) { trackChanges(); showToast('🛠️ ' + n + ' yapımın yanlış bilgisi düzeltildi'); }
        } catch (e) {}
        convertToV3();
      } else {
        // Yeni kullanıcı: boş liste
        movies = [];
        markV3();
        rebuildLegacySets();
        initSigs();
      }
      bootDone = true;
    }
    function loadDataV3() {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch (e) { list = []; }
      if (!Array.isArray(list)) list = [];
      movies = list.filter(m => sanitizeItem(m));
      // aynı kimlikte iki kayıt kalmasın (en yenisi kalır)
      const byUid = new Map();
      movies.forEach(m => {
        if (!m.uid) m.uid = newUid();
        const prev = byUid.get(m.uid);
        if (!prev || (m.ts || 0) > (prev.ts || 0)) byUid.set(m.uid, m);
      });
      movies = Array.from(byUid.values());
      const seen = new Set();
      movies.forEach(m => { if (!Number.isFinite(Number(m.id)) || seen.has(Number(m.id))) m.id = nextCustomId(); m.id = Number(m.id); seen.add(m.id); });
      rebuildLegacySets();
      normalizeAllTags();
      initSigs();
    }
    // Eski düzenden düzen 3'e (bir kez, her cihazda aynı kimliklerle)
    function convertToV3() {
      movies.forEach(m => { if (!m.uid) m.uid = legacyUid(m); if (!m.ts) m.ts = 1; });
      const byUid = new Map();
      movies.forEach(m => { const prev = byUid.get(m.uid); if (!prev || (m.ts || 0) > (prev.ts || 0)) byUid.set(m.uid, m); });
      movies = Array.from(byUid.values());
      const tombs = new Map();
      getTombs().forEach(t => { if (!t || !t.k) return; const u = String(t.k).indexOf('|') >= 0 ? legacyKeyToUid(t.k) : t.k; if (!tombs.has(u) || tombs.get(u) < t.ts) tombs.set(u, t.ts); });
      // Eski sürümlerde silinen başlangıç yapımlarının silme kaydı yoktu (listede olmamalarıyla belliydi).
      // Diğer cihazlarda geri gelmesinler diye açık silme kaydı bırak (en eski damgayla: sonradan
      // bilerek eklenen ya da değiştirilen kayıt her zaman kazanır).
      const have = new Set(movies.map(m => m.uid));
      LEGACY.initial.forEach(d => { const u = 'd' + d.id; if (!have.has(u) && !tombs.has(u)) tombs.set(u, 2); });
      if (!safeSetStorage(STORAGE_KEY, JSON.stringify(movies), true)) {
        throw new Error('Cihazda yer kalmadı; liste yeni düzene çevrilemedi');
      }
      setTombs(Array.from(tombs, ([k, ts]) => ({ k, ts })));
      markV3();
      rebuildLegacySets();
      initSigs();
      lastPushedBody = null;
    }
    // Eski düzendeki bir eşitleme / geçmiş kaydını düzen 3'e çevirir (data.js yüklü olmalı)
    // untouched: 'all' (eşitleme: yeni cihaz da tam liste alsın), 'existing' (yalnızca bu cihazda duranlar),
    // 'none' (yalnızca o kayıtta dokunulmuş olanlar: aktarım kodu / yedek)
    function legacyDocToV3(doc, untouched) {
      untouched = untouched || 'all';
      const out = { sinelistem: 3, items: [], custom: [], tombs: [] };
      const docTombs = new Map((doc.tombs || []).filter(t => t && t.k).map(t => [String(t.k), t.ts || 0]));
      const localUids = new Set(movies.map(m => m.uid).filter(Boolean));
      // Eski kayıtta yalnızca dokunulmuş başlangıç yapımları bulunur; dokunulmamışlar o cihazda
      // başlangıç haliyle durur. Hepsini (en eski zaman damgasıyla) tam kayıt olarak çıkar.
      const touched = new Map((doc.items || []).filter(u => u && typeof u === 'object').map(u => [u.id, u]));
      LEGACY.initial.forEach(def => {
        const isTouched = touched.has(def.id);
        if (!isTouched && (untouched === 'none' || (untouched === 'existing' && !localUids.has('d' + def.id)))) return;
        const u = touched.get(def.id) || { ts: 1 };
        // o kayıtta silinmişse (silme kaydı kayıttan yeniyse) hiç çıkarma
        const dk = docTombs.get(legacyMovieKey(Object.assign({}, def, u.title ? { title: u.title } : {}))) || docTombs.get(legacyMovieKey(def)) || docTombs.get('d' + def.id);
        if (dk && dk >= (u.ts || 1)) return;
        const m = JSON.parse(JSON.stringify(def));
        ['status', 'rating', 'userNote', 'droppedTime', 'favorite', 'pinned', 'watchedAt', 'ts'].forEach(f => { if (f in u) m[f] = u[f]; });
        DEFAULT_META_FIELDS.forEach(f => { if (f in u) m[f] = u[f]; });
        if (!m.watchedAt) delete m.watchedAt;
        if (!m.ts) m.ts = 1;
        m.uid = 'd' + def.id;
        out.custom.push(m);
      });
      (doc.custom || []).forEach(u => {
        if (!u || typeof u !== 'object') return;
        const c = JSON.parse(JSON.stringify(u));
        if (!c.uid) c.uid = legacyUid(c);
        out.custom.push(c);
      });
      (doc.tombs || []).forEach(t => { if (t && t.k) out.tombs.push({ k: String(t.k).indexOf('|') >= 0 ? legacyKeyToUid(t.k) : t.k, ts: t.ts }); });
      return out;
    }

    function loadData() {
      // Smart migration: Load user interactions (watched status, rating, notes, favorites)
      movies = JSON.parse(JSON.stringify(LEGACY.initial));
      const oldKeys = ['sinelistem_data_v5', 'sinelistem_data_v4', 'sinelistem_data_v3', 'sinelistem_data_v2', 'sinelistem_data'];
      let stored = null;
      for (const k of oldKeys) {
        const val = localStorage.getItem(k);
        if (val) {
          stored = val;
          break;
        }
      }

      const tombs = new Map(getTombs().map(t => [t.k, t.ts]));
      const isTombBlocked = (m, t) => !!(t && t > (m.ts || 0));

      if (stored) {
        try {
          const userList = JSON.parse(stored);
          const userMap = new Map();
          const userIds = new Set(userList.map(m => m.id));
          userList.forEach(m => userMap.set(m.id, m));
          
          // Kullanıcı silmişse (tombstone daha yeniyse veya son kaydedilen userList'te yoksa)
          movies = movies.filter(m => {
            if (isTombBlocked(m, tombs.get(movieKey(m)))) return false;
            if (!userIds.has(m.id) && userMap.size > 0) return false;
            return true;
          });

          movies.forEach(m => {
            if (userMap.has(m.id)) {
              const u = userMap.get(m.id);
              m.status = u.status || m.status;
              if (u.rating !== undefined) m.rating = u.rating;
              m.droppedTime = u.droppedTime || m.droppedTime;
              m.userNote = u.userNote || m.userNote;
              if (u.favorite !== undefined) {
                m.favorite = u.favorite;
              }
              if (u.pinned !== undefined) {
                m.pinned = !!u.pinned;
              }
              if (u.watchedAt) m.watchedAt = u.watchedAt;
              if (u.ts) m.ts = u.ts;
              if (typeof u.title === 'string' && u.title) m.title = u.title;
              if (typeof u.type === 'string' && u.type) m.type = u.type;
              if (u.year !== undefined && u.year !== null) m.year = u.year;
              if (typeof u.duration === 'string') m.duration = u.duration;
              if ('imdb' in u) m.imdb = u.imdb;
              if (typeof u.genre === 'string') m.genre = u.genre;
              if (Array.isArray(u.tags)) m.tags = u.tags;
              if (typeof u.desc === 'string') m.desc = u.desc;
              if (typeof u.poster === 'string') m.poster = u.poster;
              if (typeof u.imdbId === 'string' && u.imdbId) m.imdbId = u.imdbId;
              if (u.plotEn) m.plotEn = u.plotEn;
              if (u.metaAt) m.metaAt = u.metaAt;
              if (u.metaFull) m.metaFull = true;
              if (u.metaV) m.metaV = u.metaV;
              if (u.tvmazeId) m.tvmazeId = u.tvmazeId;
            }
          });

          // Preserve any user-created custom entries
          userList.forEach(u => {
            if (!isTombBlocked(u, tombs.get(movieKey(u))) && !movies.some(m => m.id === u.id)) {
              movies.push(u);
            }
          });
        } catch (e) {
          console.error("Storage migration error", e);
        }
      } else {
        // stored yoksa bile mezarlıktaki silinmişleri temizle
        movies = movies.filter(m => !isTombBlocked(m, tombs.get(movieKey(m))));
      }
      normalizeCustomIds();
      movies = movies.filter(m => sanitizeItem(m));
      normalizeAllTags();
      initSigs();
      saveData();
    }

    // Toplu güncellemenin OMDb'den yanlış yazdığı yılları onarır (bir kez).
    // Başlangıç listesindeki yıl ile şimdiki yıl arasında büyük fark varsa ikinci bir kaynağa sorar;
    // ikinci kaynak başlangıçtaki yılı doğruluyorsa ona döner.
    async function repairMetaYears() {
      if (isV3() || !LEGACY.loaded) return 0;
      const FLAG = 'sinelistem_year_fix_v1';
      const src = new Map();
      LEGACY.initial.forEach(d => src.set(d.id, d));
      LEGACY.past.forEach(d => src.set(d.id, d));
      let fixed = 0;
      // IMDb numarası elle düzeltilmiş ama afişi hâlâ eski (yanlış) yapımınki olanlar
      try {
        if (!localStorage.getItem('sinelistem_poster_fix_v1')) {
          let p = 0;
          movies.forEach(m => {
            const d = src.get(m.id);
            if (d && d.imdbId && m.imdbId && m.imdbId !== d.imdbId && d.poster && m.poster === d.poster) { m.poster = ''; p++; }
          });
          localStorage.setItem('sinelistem_poster_fix_v1', String(p));
          fixed += p;
        }
      } catch (e) {}
      // v48-v49 toplu güncellemesinin bozduğu yıllar ve IMDb numaraları (bir kez):
      // o güne kadar başlangıç listesindeki yapımların yılları listeyle birebir aynıydı.
      try {
        if (!localStorage.getItem('sinelistem_year_fix_v2')) {
          let n = 0;
          movies.forEach(m => {
            const d = src.get(m.id);
            if (!d) return;
            let ch = false;
            if (d.imdbId && m.imdbId && m.imdbId !== d.imdbId && titleClose(m.title, d.title) && m.imdbId !== 'tt4132692') {
              m.imdbId = d.imdbId;
              if (d.poster) m.poster = d.poster;
              if (d.imdb) m.imdb = d.imdb;
              ch = true;
            }
            if (d.year && m.year && Math.abs(Number(m.year) - Number(d.year)) === 1) { m.year = d.year; ch = true; }
            if (ch) n++;
          });
          localStorage.setItem('sinelistem_year_fix_v2', String(n));
          fixed += n;
        }
      } catch (e) {}
      // Güncellemenin kaydırdığı yıllar (bir kez, v53 sonrası): başlangıç listesindeki yıla dön
      try {
        if (!localStorage.getItem('sinelistem_year_fix_v3')) {
          let n = 0;
          movies.forEach(m => {
            const d = src.get(m.id);
            if (!d || !d.year || !m.year) return;
            const diff = Math.abs(Number(m.year) - Number(d.year));
            if (diff >= 1 && diff <= 3) { m.year = d.year; n++; }
          });
          // Yanlış IMDb numaralı iki kayıt (Hurok, The Take): doğrusuna geçir, bilgileri yeniden çekilsin
          const fixIds = { 30: ['tt4029252', 'tt4118932', null], 38: ['tt14115412', 'tt2368619', 2016] };
          Object.keys(fixIds).forEach(k => {
            const m = movies.find(x => x.id === Number(k));
            const [bad, good, yr] = fixIds[k];
            if (m && (m.imdbId === bad || !m.imdbId)) {
              m.imdbId = good; m.poster = ''; if (yr) m.year = yr;
              delete m.metaAt; delete m.metaFull; delete m.metaV; n++;
            }
          });
          localStorage.setItem('sinelistem_year_fix_v3', String(n));
          fixed += n;
        }
      } catch (e) {}
      // Bozuk kısa film süreleri (bir kez): başlangıç listesinde 40 dk'dan uzun olan film "4 dk" olmuşsa geri al
      try {
        if (!localStorage.getItem('sinelistem_runtime_fix_v1')) {
          let n = 0;
          movies.forEach(m => {
            const d = src.get(m.id);
            if (!d || m.type === 'Dizi' || /sezon|bölüm/i.test(m.duration || '')) return;
            const cur = durationMinutes(m.duration), def = durationMinutes(d.duration);
            if (cur && cur < 40 && def >= 40) { m.duration = d.duration; n++; }
          });
          localStorage.setItem('sinelistem_runtime_fix_v1', String(n));
          fixed += n;
        }
      } catch (e) {}
      try { if (localStorage.getItem(FLAG)) return fixed; } catch (e) { return fixed; }
      const suspects = movies.filter(m => {
        const d = src.get(m.id);
        return d && d.year && m.year && m.imdbId && m.imdbId === d.imdbId && Math.abs(Number(m.year) - Number(d.year)) > 1;
      });
      let unsure = 0;
      for (const m of suspects) {
        const d = src.get(m.id);
        const vy = await verifiedYear(m.imdbId, m.type === 'Dizi');
        if (!vy) { unsure++; continue; }
        if (Math.abs(vy - Number(d.year)) <= 1 && movies.includes(m)) { m.year = d.year; fixed++; }
      }
      // Kaynaklara ulaşılamadıysa bir dahaki açılışta tekrar dene
      if (!unsure) { try { localStorage.setItem(FLAG, String(fixed)); } catch (e) {} }
      return fixed;
    }

    let lastStorageWarnAt = 0;
    function safeSetStorage(key, val, critical) {
      try {
        localStorage.setItem(key, val);
        return true;
      } catch (e) {
        if (key !== POSTER_CACHE_KEY) {
          try {
            const pc = getPosterCache();
            const keys = Object.keys(pc);
            if (keys.length > 0) {
              keys.slice(0, Math.ceil(keys.length / 2)).forEach(k => delete pc[k]);
              localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(pc));
              try {
                localStorage.setItem(key, val);
                return true;
              } catch (e2) {
                localStorage.removeItem(POSTER_CACHE_KEY);
                try {
                  localStorage.setItem(key, val);
                  return true;
                } catch (e3) {}
              }
            }
          } catch (cleanupErr) {}
        }
        if (critical && (Date.now() - lastStorageWarnAt > 10000)) {
          lastStorageWarnAt = Date.now();
          showToast('⚠️ Tarayıcı hafızası (5 MB) dolu! Değişiklik kaydedilemedi — Ayarlar’dan JSON yedek al.');
        }
        return false;
      }
    }

    function saveData() {
      // Liste açılışta yüklenemediyse hiçbir şey yazma: yarım liste asıl kaydın üstüne yazılmasın
      if (!bootDone) { showToast('Liste henüz yüklenmedi; internet bağlantını kontrol edip sayfayı yenile.'); return; }
      if (isV3()) movies.forEach(m => { if (!m.uid) m.uid = newUid(); });
      normalizeAllTags();
      trackChanges();
      safeSetStorage(STORAGE_KEY, JSON.stringify(movies), true);
      updateBadgeCounts();
      schedulePush();
    }

    // --- SECURITY: HTML ESCAPING ---
    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function updateBodyScrollLock() {
      const anyOpen = ['detail-modal', 'quick-rate-modal', 'add-modal', 'stats-modal', 'wizard-modal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
      document.body.classList.toggle('modal-open', anyOpen);
    }

    // --- TOAST NOTIFICATIONS ---
    function showToast(message, actionLabel, onAction) {
      const container = document.getElementById('toast-container');
      if (!container) return;
      const toast = document.createElement('div');
      toast.className = 'toast-anim bg-slate-900/95 text-amber-300 border border-amber-500/40 px-4 py-2 rounded-2xl text-xs font-bold shadow-xl backdrop-blur-md flex items-center gap-2.5 max-w-[90vw] text-center' + (actionLabel ? ' pointer-events-auto' : '');
      const span = document.createElement('span');
      span.textContent = message;
      toast.appendChild(span);
      if (actionLabel && typeof onAction === 'function') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 font-black text-[11px] hover:bg-amber-300 active:scale-95 transition shrink-0';
        btn.textContent = actionLabel;
        btn.onclick = () => {
          onAction();
          if (toast.parentElement) toast.parentElement.removeChild(toast);
        };
        toast.appendChild(btn);
        toast.style.animationDuration = '4.5s';
      }
      container.appendChild(toast);
      setTimeout(() => {
        if (toast.parentElement) toast.parentElement.removeChild(toast);
      }, actionLabel ? 4550 : 2350);
    }

    // --- FAVORITE TOGGLE ---
    function toggleFavorite(id) {
      const item = movies.find(m => m.id === id);
      if (!item) return;
      item.favorite = !item.favorite;
      saveData();
      renderApp();
      updateBadgeCounts();
      showToast(item.favorite ? `"${item.title}" favorilere eklendi ⭐` : `"${item.title}" favorilerden çıkarıldı`);
      
      // Update modal icon if open
      if (selectedMovieId === id) {
        updateModalFavButton(item.favorite);
      }
      if (typeof FX !== 'undefined') FX.favorite(id, item.favorite);
    }

    function toggleFavoriteFromModal() {
      if (!selectedMovieId) return;
      toggleFavorite(selectedMovieId);
    }

    function togglePin(id) {
      const item = movies.find(m => m.id === id);
      if (!item) return;
      item.pinned = !item.pinned;
      saveData();
      renderApp();
      if (selectedMovieId === id) updateModalPinButton(!!item.pinned);
      showToast(item.pinned ? `📌 "${item.title}" Bu Hafta listene sabitlendi` : `"${item.title}" sabitlemeden çıkarıldı`);
    }

    function togglePinFromModal() {
      if (!selectedMovieId) return;
      togglePin(selectedMovieId);
    }

    function updateModalPinButton(isPinned) {
      const btn = document.getElementById('modal-pin-btn');
      if (!btn) return;
      if (isPinned) {
        btn.classList.add('bg-sky-500/25', 'border', 'border-sky-400/50', 'text-sky-200');
      } else {
        btn.classList.remove('bg-sky-500/25', 'border', 'border-sky-400/50', 'text-sky-200');
      }
    }

    function updateModalFavButton(isFav) {
      const btn = document.getElementById('modal-fav-btn');
      const icon = document.getElementById('modal-fav-icon');
      if (!btn || !icon) return;
      if (isFav) {
        btn.classList.add('bg-amber-500/20', 'border-amber-500/40');
        icon.className = 'w-5 h-5 text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.6)]';
      } else {
        btn.classList.remove('bg-amber-500/20', 'border-amber-500/40');
        icon.className = 'w-5 h-5 text-slate-400 fill-none';
      }
    }

    // Liste ve "Ne İzlesem?" zarı aynı filtreleri kullansın diye tek yerde
    function matchesTab(m, tab) {
      if (tab === 'favorites') return !!m.favorite && m.status !== 'past';
      return m.status === tab;
    }
    // Türkçe küçük harf "I"yı "ı" yapar ("Interstellar" → "ınterstellar"); aramada ı ile i aynı sayılır
    function foldSearch(v) { return String(v == null ? '' : v).toLocaleLowerCase('tr').replace(/ı/g, 'i'); }
    function matchesSearch(m) {
      const q = foldSearch(searchQuery).trim();
      if (!q) return true;
      const titleMatch = foldSearch(m.title).includes(q);
      const genreMatch = m.genre && foldSearch(m.genre).includes(q);
      const descMatch = m.desc && foldSearch(m.desc).includes(q);
      const yearMatch = m.year && String(m.year).includes(q);
      return !!(titleMatch || genreMatch || descMatch || yearMatch);
    }
    // Arama yazılıyken sekme ve filtrelerden bağımsız olarak bütün listede aranır
    function isSearchAll() { return !!(searchQuery && searchQuery.trim()); }
    const STATUS_LABELS = { to_watch: '📋 İzleyeceklerim', watched: '✅ İzlendi', dropped: '⏸️ Yarım kaldı', past: '🕰️ Daha önce' };

    function matchesListFilters(m) {
        // Format filter
        if (currentFormatFilter !== 'all' && m.type !== currentFormatFilter) return false;

        // Tag filter
        if (currentTagFilter !== 'all') {
          if (!(Array.isArray(m.tags) && m.tags.includes(currentTagFilter))) return false;
        }

        // Search query
        if (searchQuery && !matchesSearch(m)) return false;

        // Quick filters
        if (quickFilters.imdb8 && (!m.imdb || Number(m.imdb) < 8)) return false;
        if (quickFilters.imdb85 && (!m.imdb || Number(m.imdb) < 8.5)) return false;
        if (quickFilters.short100) {
          const wm = watchMinutesOf(m);
          if (m.type === 'Dizi' || !wm || wm > 100) return false;
        }
        if (quickFilters.thisMonth) {
          const d = m.watchedAt ? new Date(m.watchedAt) : null;
          const now = new Date();
          if (!d || d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()) return false;
        }
        if (quickFilters.rated && (!m.rating || Number(m.rating) <= 0)) return false;
        if (quickFilters.noted && (!m.userNote || !m.userNote.trim())) return false;
        if (quickFilters.pinned && !m.pinned) return false;

        return true;
    }

    // --- RENDERING ---
    function renderApp(isLoadMore) {
      renderSpotlight();
      if (!isLoadMore) renderCustomTags();
      const listContainer = document.getElementById('movie-list');
      const emptyState = document.getElementById('empty-state');
      const statusText = document.getElementById('list-status-text');

      // 1. Filter
      let filtered = isSearchAll()
        ? movies.filter(m => matchesSearch(m))
        : movies.filter(m => matchesTab(m, currentStatusTab) && matchesListFilters(m));

      // 2. Sort (Pinned first on to_watch, then selected sort)
      filtered.sort((a, b) => {
        if (currentStatusTab === 'to_watch') {
          const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
        }
        if (currentSort === 'imdb-desc') return (b.imdb || 0) - (a.imdb || 0);
        if (currentSort === 'imdb-asc') return (a.imdb || 0) - (b.imdb || 0);
        if (currentSort === 'year-desc') return (b.year || 0) - (a.year || 0);
        if (currentSort === 'year-asc') return (a.year || 9999) - (b.year || 9999);
        if (currentSort === 'watched-desc') return (b.watchedAt || 0) - (a.watchedAt || 0);
        if (currentSort === 'id-asc') return a.id - b.id;
        if (currentSort === 'rating-desc') return (b.rating || 0) - (a.rating || 0);
        if (currentSort === 'title-asc') return a.title.localeCompare(b.title, 'tr');
        if (currentSort === 'title-desc') return b.title.localeCompare(a.title, 'tr');
        return 0;
      });

      // Update counters
      statusText.textContent = isSearchAll() ? `🔎 Bütün listede: ${filtered.length} sonuç` : `Gösterilen: ${filtered.length} yapım`;

      const loadMoreWrap = document.getElementById('load-more-wrap');
      const loadMoreText = document.getElementById('load-more-text');
      if (loadMoreIO) { loadMoreIO.disconnect(); loadMoreIO = null; }

      if (filtered.length === 0) {
        listContainer.innerHTML = '';
        emptyState.classList.remove('hidden');
        if (loadMoreWrap) loadMoreWrap.classList.add('hidden');
        if (typeof FX !== 'undefined') FX.rendered(false);
        return;
      }

      emptyState.classList.add('hidden');

      const visible = filtered.slice(0, renderLimit);
      const remaining = filtered.length - visible.length;

      // Render cards
      let html = '';
      let cardIdx = 0;
      for (const item of visible) {
        const isWatched = item.status === 'watched';
        const isDropped = item.status === 'dropped';
        const isFav = !!item.favorite;
        const enterDelay = (!isLoadMore && cardIdx < 16) ? `style="animation-delay: ${cardIdx * 22}ms"` : '';
        const enterClass = (!isLoadMore && cardIdx < 24) ? 'movie-card-enter' : '';
        cardIdx++;
        
        // Tags badges
        let tagsHtml = '';
        if (item.tags && item.tags.length > 0) {
          tagsHtml = item.tags.slice(0, 3).map(t => {
            let colorClass = 'bg-slate-800 text-slate-300 border-slate-700/70';
            if (t === 'Zaman Döngüsü') colorClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30 font-bold';
            if (t === 'Ters Köşe') colorClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30 font-bold';
            if (t === 'Bilim Kurgu') colorClass = 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30 font-bold';
            if (t === 'Korku') colorClass = 'bg-purple-500/15 text-purple-300 border-purple-500/30 font-bold';
            return `<span class="text-[11px] px-2 py-0.5 rounded-lg border ${colorClass}">${escapeHtml(t)}</span>`;
          }).join(' ');
        }

        // Action button based on status
        let actionBtn = '';
        if (item.status === 'to_watch') {
          actionBtn = `
            <button onclick="event.stopPropagation(); triggerQuickRate(${Number(item.id)})" title="İzlendi Olarak İşaretle" class="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 active:scale-90 transition shadow-sm">
              <svg class="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>
              <span>İzlendi</span>
            </button>
          `;
        } else if (item.status === 'watched') {
          actionBtn = `
            <div class="flex items-center gap-1.5">
              ${item.rating ? `<span class="text-xs font-black text-amber-300 bg-amber-500/15 px-2 py-1 rounded-xl border border-amber-500/40 shadow-sm">⭐ ${escapeHtml(item.rating)}</span>` : ''}
              <button onclick="event.stopPropagation(); moveToStatus(${Number(item.id)}, 'to_watch')" title="İzleneceklere Geri Al" class="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-rose-400 border border-slate-700/60 text-xs font-bold flex items-center active:scale-90 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"/></svg>
              </button>
            </div>
          `;
        } else if (item.status === 'dropped') {
          actionBtn = `
            <div class="flex flex-col items-end gap-1.5">
              ${item.droppedTime ? `<span class="text-xs font-extrabold text-amber-300 bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 rounded-lg flex items-center gap-1">⏸️ ${escapeHtml(item.droppedTime)}</span>` : `<span class="text-xs text-amber-400/90 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/30">Yarıda</span>`}
              <div class="flex items-center gap-1">
                <button onclick="event.stopPropagation(); moveToStatus(${Number(item.id)}, 'to_watch')" title="İzleneceklere Al" class="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold border border-slate-700 hover:text-white active:scale-95 transition">
                  Geri Al
                </button>
                <button onclick="event.stopPropagation(); triggerQuickRate(${Number(item.id)})" title="İzlendi Yap" class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-bold border border-emerald-500/40 active:scale-95 transition">
                  İzlendi
                </button>
              </div>
            </div>
          `;
        }

        if (item.status === 'past') {
          actionBtn = `<span class="text-[11px] font-bold text-violet-300 bg-violet-500/15 border border-violet-500/30 px-2 py-1 rounded-xl">📼 Daha önce izlendi</span>`;
        }

        // Format pill icon
        let typePill = item.type === 'Film' ? '🎬' : (item.type === 'Dizi' ? '📺' : '📜');
        const yearBadge = item.year ? ` (${Number(item.year)})` : '';
        const pinBadgeHtml = item.pinned
          ? `<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-200 border border-sky-400/40">📌 Bu Hafta</span>`
          : '';

        // IMDb badge on card (Yellow & High Contrast)
        let imdbBadge = item.imdb ? `
          <div class="inline-flex items-center gap-1 bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 rounded-md">
            <span class="bg-amber-400 text-slate-950 text-[9px] font-black px-1 rounded-sm leading-none">IMDb</span>
            <span class="text-[11px] font-black text-amber-300 leading-none">${escapeHtml(item.imdb)}</span>
          </div>
        ` : '';

        // Favorite Star Button on Card
        let favBtnHtml = `
          <button data-favid="${Number(item.id)}" onclick="event.stopPropagation(); toggleFavorite(${Number(item.id)})" class="p-1.5 -mr-1 -mt-0.5 rounded-xl hover:bg-amber-500/10 active:scale-75 transition-all duration-150" title="${isFav ? 'Favorilerden Çıkar' : 'Favorilere Ekle'}">
            <svg class="w-5 h-5 ${isFav ? 'text-amber-400 fill-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.6)] star-pop' : 'text-slate-500 hover:text-amber-400 fill-none'}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/>
            </svg>
          </button>
        `;

        const isSelected = bulkMode && bulkSelectedIds.has(item.id);
        const cardClick = bulkMode ? `toggleBulkSelect(${Number(item.id)})` : `openDetailModal(${Number(item.id)})`;
        const selRing = isSelected ? 'ring-2 ring-indigo-500 bg-indigo-950/30' : '';
        const seriesQuickHtml = (item.type === 'Dizi' && (item.status === 'to_watch' || item.status === 'dropped'))
          ? `<div class="flex items-center gap-1 mt-1.5 flex-wrap">
               <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">📺 ${escapeHtml(item.droppedTime || 'Başlanmadı')}</span>
               <button type="button" onclick="event.stopPropagation(); quickBumpEpisode(${Number(item.id)})" class="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/40 transition active:scale-90">+1 Böl</button>
             </div>`
          : '';

        if (viewMode === 'poster') {
          const pUrl = getResolvedPoster(item, 400);
          if (!pUrl) prefetchGalleryPoster(item);
          const posterImg = pUrl
            ? `<img src="${escapeHtml(pUrl)}" data-full="${escapeHtml(getResolvedPoster(item))}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" width="400" height="600" class="w-full h-full object-cover" onerror="if (this.dataset.full && this.src !== this.dataset.full) { this.src = this.dataset.full; } else { this.style.display = 'none'; }">`
            : `<div data-poster-fallback="${Number(item.id)}" class="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950"><span class="text-2xl mb-1.5">${typePill}</span><span class="text-xs font-bold text-slate-200 line-clamp-3">${escapeHtml(item.title)}</span></div>`;
          html += `
            <div data-card="${Number(item.id)}" onclick="${cardClick}" ${enterDelay} class="group movie-card ${enterClass} ${selRing} relative rounded-2xl overflow-hidden aspect-[2/3] bg-slate-900 border border-slate-800 cursor-pointer shadow-md">
              ${posterImg}
              <div class="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-black/15 pointer-events-none"></div>
              <div class="absolute top-2 left-2 right-2 flex items-start justify-between gap-1">
                ${imdbBadge || '<span></span>'}
                <div class="bg-black/60 rounded-xl">${favBtnHtml}</div>
              </div>
              <div class="absolute bottom-0 inset-x-0 p-2.5 space-y-1">
                <div class="flex items-center gap-1 text-[10px] font-semibold text-slate-300">
                  <span>${typePill}</span>
                  ${item.year ? `<span>${Number(item.year)}</span>` : ''}
                  ${item.rating ? `<span class="ml-auto text-amber-300 font-black">⭐ ${escapeHtml(item.rating)}</span>` : ''}
                </div>
                <h3 class="font-extrabold text-xs sm:text-[13px] text-white leading-tight line-clamp-2 drop-shadow">${escapeHtml(item.title)}</h3>
                ${item.type === 'Dizi' && item.droppedTime ? `<div class="text-[10px] font-bold text-sky-300 truncate">📺 ${escapeHtml(item.droppedTime)}</div>` : ''}
              </div>
            </div>
          `;
        } else if (viewMode === 'compact') {
          html += `
            <div data-card="${Number(item.id)}" onclick="${cardClick}" ${enterDelay} class="group movie-card ${enterClass} ${selRing} rounded-xl px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                ${bulkMode ? `<span class="w-4 h-4 rounded flex items-center justify-center text-[10px] font-black border shrink-0 ${isSelected ? 'bg-indigo-500 border-indigo-400 text-white' : 'border-slate-600 text-transparent'}">✓</span>` : ''}
                <span class="text-sm shrink-0">${typePill}</span>
                <span class="font-bold text-xs sm:text-sm text-white truncate">${escapeHtml(item.title)}</span>
                ${imdbBadge}
                <span class="hidden sm:inline text-[11px] text-slate-400 shrink-0">${escapeHtml(item.duration || '')}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${favBtnHtml}
                ${actionBtn}
              </div>
            </div>
          `;
        } else {
          html += `
            <div data-card="${Number(item.id)}" onclick="${cardClick}" ${enterDelay} class="group movie-card ${enterClass} ${selRing} h-full rounded-2xl p-4 flex flex-col justify-between cursor-pointer">
              <div class="flex items-start justify-between gap-3">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 text-xs text-slate-400 font-semibold mb-1.5 flex-wrap">
                    ${bulkMode ? `<span class="w-4 h-4 rounded flex items-center justify-center text-[10px] font-black border ${isSelected ? 'bg-indigo-500 border-indigo-400 text-white' : 'border-slate-600 text-transparent'}">✓</span>` : ''}
                    <span class="text-slate-300">${typePill} ${escapeHtml(item.type)}${yearBadge}</span>
                    <span>•</span>
                    <span>${escapeHtml(item.duration || 'Belirsiz')}</span>
                    ${imdbBadge}
                    ${pinBadgeHtml}
                    ${item.id < CUSTOM_ID_BASE ? `<span class="text-slate-400 font-mono text-[11px]">#${Number(item.id)}</span>` : ''}
                    ${(isSearchAll() && !(item.status === currentStatusTab || (currentStatusTab === 'favorites' && item.favorite))) ? `<span class="px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-200 text-[10px] font-bold">${STATUS_LABELS[item.status] || ''}</span>` : ''}
                  </div>
                  <!-- MOVIE TITLE -->
                  <h3 class="font-extrabold text-[15px] sm:text-base text-white tracking-tight leading-snug">${escapeHtml(item.title)}</h3>
                  <!-- CARD DESCRIPTION (2 lines) -->
                  <p class="text-xs text-slate-300 line-clamp-2 mt-1 leading-relaxed">${escapeHtml(item.desc || item.genre)}</p>
                  ${seriesQuickHtml}
                </div>
                <div class="flex flex-col items-end justify-between self-stretch shrink-0 pt-0.5 gap-2">
                  <div class="flex items-center gap-1">
                    ${favBtnHtml}
                  </div>
                  ${actionBtn}
                </div>
              </div>
              <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-800">
                <div class="flex flex-wrap gap-1.5">
                  ${tagsHtml}
                </div>
                <span class="text-xs text-indigo-400 group-hover:text-indigo-300 font-bold flex items-center gap-1 transition-colors">
                  Detay & Konu
                  <svg class="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
                </span>
              </div>
            </div>
          `;
        }
      }

      listContainer.innerHTML = html;
      if (loadMoreWrap && loadMoreText) {
        if (remaining > 0) {
          loadMoreText.textContent = `Daha Fazla Göster (${remaining} yapım kaldı)`;
          loadMoreWrap.classList.remove('hidden');
          if ('IntersectionObserver' in window) {
            loadMoreIO = new IntersectionObserver((entries) => {
              if (entries[0] && entries[0].isIntersecting) loadMoreMovies();
            }, { rootMargin: '240px' });
            loadMoreIO.observe(loadMoreWrap);
          }
        } else {
          loadMoreWrap.classList.add('hidden');
        }
      }
      // Animasyon katmanı yalnızca görünümü etkiler; film verisine dokunmaz.
      if (typeof FX !== 'undefined') FX.rendered(!isLoadMore);
    }

    function loadMoreMovies() {
      renderLimit += 48;
      renderApp(true);
    }

    function toggleQuickFilter(key) {
      quickFilters[key] = !quickFilters[key];
      renderLimit = 48;
      document.querySelectorAll('.qfilter-btn').forEach(btn => {
        const active = !!quickFilters[btn.dataset.qfilter];
        btn.className = active
          ? 'qfilter-btn px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/50 transition active:scale-95'
          : 'qfilter-btn px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-800/90 text-slate-300 border border-slate-700/70 hover:text-white transition active:scale-95';
      });
      renderApp();
    }

    function updateViewModeUI() {
      const btn = document.getElementById('view-mode-btn');
      const list = document.getElementById('movie-list');
      if (btn) {
        btn.textContent = viewMode === 'card' ? '🖼️ Galeri' : (viewMode === 'poster' ? '☰ Liste' : '⊞ Kart');
      }
      if (list) {
        if (viewMode === 'poster') {
          list.className = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 md:gap-4';
        } else if (viewMode === 'compact') {
          list.className = 'grid grid-cols-1 md:grid-cols-2 gap-2';
        } else {
          list.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 md:gap-4';
        }
      }
    }

    function toggleViewMode() {
      viewMode = viewMode === 'card' ? 'poster' : (viewMode === 'poster' ? 'compact' : 'card');
      try { localStorage.setItem(VIEW_MODE_KEY, viewMode); } catch (e) {}
      updateViewModeUI();
      renderApp();
    }

    function setTheme(theme, silent) {
      const allowed = ['navy', 'oled', 'cinema', 'emerald'];
      const t = allowed.includes(theme) ? theme : 'navy';
      document.documentElement.setAttribute('data-theme', t);
      try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
      document.querySelectorAll('.theme-btn').forEach(btn => {
        const active = btn.dataset.themeBtn === t;
        btn.className = active
          ? 'theme-btn py-2 px-2 rounded-xl text-[11px] font-bold border bg-indigo-500/25 text-white border-indigo-400/60 transition'
          : 'theme-btn py-2 px-2 rounded-xl text-[11px] font-bold border bg-slate-950 text-slate-400 border-slate-800 hover:text-white transition';
      });
      if (!silent) showToast('🎨 Tema güncellendi');
    }

    function renderSpotlight() {
      const box = document.getElementById('spotlight-banner');
      if (!box) return;
      const hasActiveFilter = searchQuery || currentFormatFilter !== 'all' || currentTagFilter !== 'all' || Object.values(quickFilters).some(Boolean);
      if (spotlightHidden || currentStatusTab !== 'to_watch' || hasActiveFilter) {
        box.classList.add('hidden');
        return;
      }
      const pool = movies.filter(m => m.status === 'to_watch' && (Number(m.imdb) >= 7.5 || m.poster));
      if (!pool.length) {
        box.classList.add('hidden');
        return;
      }
      let pick = pool.find(m => m.id === spotlightMovieId);
      if (!pick) {
        pick = pool[Math.floor(Math.random() * pool.length)];
        spotlightMovieId = pick.id;
      }
      const pSpot = getResolvedPoster(pick, 200);
      const posterHtml = pSpot
        ? `<img src="${escapeHtml(pSpot)}" alt="${escapeHtml(pick.title)}" class="w-14 h-20 sm:w-16 sm:h-24 rounded-xl object-cover border border-slate-700/80 shadow-md shrink-0">`
        : '';
      box.innerHTML = `
        <div class="flex items-center gap-3 sm:gap-4">
          ${posterHtml}
          <div class="flex-1 min-w-0 space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">✨ Bugün Ne İzlesem?</span>
              ${pick.imdb ? `<span class="text-[11px] font-black text-amber-300">⭐ ${escapeHtml(pick.imdb)}</span>` : ''}
              ${pick.year ? `<span class="text-[11px] text-slate-400 font-semibold">${Number(pick.year)}</span>` : ''}
              ${pick.duration ? `<span class="text-[11px] text-slate-400">${escapeHtml(pick.duration)}</span>` : ''}
            </div>
            <h3 class="text-sm sm:text-base font-extrabold text-white truncate">${escapeHtml(pick.title)}</h3>
            <p class="text-xs text-slate-300 line-clamp-1 sm:line-clamp-2">${escapeHtml(pick.desc || pick.genre || '')}</p>
          </div>
          <div class="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
            <button type="button" onclick="openDetailModal(${Number(pick.id)})" class="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold shadow transition active:scale-95">İncele</button>
            <button type="button" onclick="shuffleSpotlight()" title="Başka Öner" class="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition active:scale-95">🎲</button>
            <button type="button" onclick="toggleSpotlight()" title="Vitrini Gizle" class="px-2 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-bold border border-slate-800 transition">✕</button>
          </div>
        </div>
      `;
      box.classList.remove('hidden');
    }

    function shuffleSpotlight() {
      const pool = movies.filter(m => m.status === 'to_watch' && m.id !== spotlightMovieId && (Number(m.imdb) >= 7.5 || m.poster));
      if (!pool.length) return;
      spotlightMovieId = pool[Math.floor(Math.random() * pool.length)].id;
      renderSpotlight();
    }

    function toggleSpotlight() {
      spotlightHidden = !spotlightHidden;
      renderSpotlight();
    }

    function quickBumpEpisode(id) {
      const item = movies.find(m => m.id === id);
      if (!item) return;
      const cur = (item.droppedTime || '').trim();
      const re = /(\d+)\s*\.?\s*Bölüm/i;
      if (re.test(cur)) {
        item.droppedTime = cur.replace(re, (_, n) => (Number(n) + 1) + '. Bölüm');
      } else {
        item.droppedTime = cur ? (cur + ' 1. Bölüm') : '1. Sezon 1. Bölüm';
      }
      saveData();
      renderApp();
      showToast('📺 ' + item.title + ': ' + item.droppedTime);
    }

    function toggleBulkMode() {
      bulkMode = !bulkMode;
      if (!bulkMode) bulkSelectedIds.clear();
      const btn = document.getElementById('bulk-mode-btn');
      if (btn) {
        btn.className = bulkMode
          ? 'px-2 py-1 rounded-xl text-[11px] font-bold bg-indigo-500/30 text-indigo-200 border border-indigo-400/60 transition active:scale-95'
          : 'px-2 py-1 rounded-xl text-[11px] font-bold bg-slate-800/90 text-slate-300 border border-slate-700/70 hover:text-white transition active:scale-95';
      }
      updateBulkBar();
      renderApp();
    }

    function toggleBulkSelect(id) {
      if (bulkSelectedIds.has(id)) bulkSelectedIds.delete(id);
      else bulkSelectedIds.add(id);
      updateBulkBar();
      renderApp();
    }

    function updateBulkBar() {
      const bar = document.getElementById('bulk-bar');
      const cnt = document.getElementById('bulk-count');
      if (!bar || !cnt) return;
      if (bulkMode) {
        cnt.textContent = bulkSelectedIds.size + ' seçili';
        bar.classList.remove('hidden');
      } else {
        bar.classList.add('hidden');
      }
    }

    function applyBulkAction(action) {
      if (bulkSelectedIds.size === 0) {
        showToast('Önce en az 1 yapım seç');
        return;
      }
      let count = 0;
      movies.forEach(m => {
        if (!bulkSelectedIds.has(m.id)) return;
        if (action === 'watched' && m.status !== 'past') {
          m.status = 'watched';
          setWatchedAt(m, 'watched');
          count++;
        } else if (action === 'favorite') {
          m.favorite = true;
          count++;
        }
      });
      bulkSelectedIds.clear();
      bulkMode = false;
      const btn = document.getElementById('bulk-mode-btn');
      if (btn) btn.className = 'px-2 py-1 rounded-xl text-[11px] font-bold bg-slate-800/90 text-slate-300 border border-slate-700/70 hover:text-white transition active:scale-95';
      updateBulkBar();
      saveData();
      renderApp();
      showToast(action === 'watched' ? `✓ ${count} yapım izlendi yapıldı` : `⭐ ${count} yapım favorilere eklendi`);
    }

    // "Bilim kurgu / Gerilim" → ["Bilim Kurgu", "Gerilim"]: listede zaten olan etiket adlarıyla eşleştirir
    // --- TÜR / ETİKET DÜZENİ ---
    // Ana türler tek bir yazılışla tutulur: "drama", "Bilim kurgu", "korku.", "Psikolojik gerilim"
    // gibi farklı yazılışlar aynı türe bağlanır. Filtre, istatistik ve öneriler hep bu listeye bakar.
    const MAIN_TAGS = ['Dram', 'Gerilim', 'Gizem', 'Bilim Kurgu', 'Suç', 'Korku', 'Aksiyon', 'Komedi', 'Romantik', 'Macera',
      'Fantastik', 'Biyografi', 'Belgesel', 'Aile', 'Müzikal', 'Savaş', 'Tarih', 'Western', 'Animasyon', 'Spor',
      'Zaman Döngüsü', 'Ters Köşe', 'Hayatta Kalma'];
    const TAG_SYNONYMS = {
      'drama': ['Dram'], 'dram': ['Dram'], 'genç dram': ['Dram'], 'tıbbi dram': ['Dram'], 'romantik drama': ['Romantik', 'Dram'],
      'romantik dram': ['Romantik', 'Dram'], 'romantik komedi': ['Romantik', 'Komedi'], 'kara komedi': ['Komedi'], 'hiciv': ['Komedi'],
      'psikolojik gerilim': ['Gerilim'], 'psikolojik korku': ['Korku'], 'gotik korku': ['Korku'], 'slasher': ['Korku'],
      'bilim kurgu': ['Bilim Kurgu'], 'bilim-kurgu': ['Bilim Kurgu'], 'bilimkurgu': ['Bilim Kurgu'], 'distopya': ['Bilim Kurgu'],
      'cyberpunk': ['Bilim Kurgu'], 'bilim kurgu & fantazi': ['Bilim Kurgu', 'Fantastik'], 'fantazi': ['Fantastik'],
      'aksiyon & macera': ['Aksiyon', 'Macera'], 'savaş & politik': ['Savaş'], 'süper kahraman': ['Aksiyon'],
      'soygun': ['Suç'], 'noir': ['Suç'], 'gerçek suç': ['Suç'], 'belgesel dizi': ['Belgesel'], 'biyografik': ['Biyografi'],
      'tarihi': ['Tarih'], 'vahşi batı': ['Western'], 'müzik': ['Müzikal'], 'çocuklar': ['Aile'],
      'tv film': [], 'pembe dizi': [], 'gerçeklik': [], 'talk': [], 'haber': [], 'genel': []
    };
    let tagKnownCache = null, tagKnownCustom = '';
    function tagKnownMap() {
      const custom = getCustomTags();
      const sig = custom.join('\u0001');
      if (tagKnownCache && tagKnownCustom === sig) return tagKnownCache;
      const known = new Map();
      MAIN_TAGS.forEach(t => known.set(t.toLocaleLowerCase('tr'), t));
      custom.forEach(t => known.set(t.toLocaleLowerCase('tr'), t));
      tagKnownCache = known; tagKnownCustom = sig;
      return known;
    }
    function cleanTagWord(t) {
      return String(t || '').replace(/\([^)]*\)/g, ' ').replace(/[.;:!?]+/g, ' ').replace(/\s+/g, ' ').trim();
    }
    // strict: yalnızca bilinen türleri döndürür (tür yazısından etiket çıkarırken)
    function splitGenreToTags(text, strict) {
      const known = tagKnownMap();
      const out = [];
      const add = x => { if (x && !out.includes(x)) out.push(x); };
      const one = raw => {
        const t = cleanTagWord(raw);
        if (!t) return;
        const k = t.toLocaleLowerCase('tr');
        if (TAG_SYNONYMS[k]) { TAG_SYNONYMS[k].forEach(add); return; }
        const name = known.get(k) || known.get(k.replace(/-/g, ' '));
        if (name) { add(name); return; }
        if (k.includes('&')) { k.split('&').forEach(one); return; }
        if (!strict) add(t.charAt(0).toLocaleUpperCase('tr') + t.slice(1));
      };
      String(text || '').split(/[,/|]+/).forEach(one);
      return out;
    }
    // Bir yapımın etiketlerini düzenler: yazılışları birleştirir, tür yazısında olan ana türleri ekler.
    // Aynı girdiye hep aynı sonucu verir; kaç kez çalışırsa çalışsın değişmez.
    function normalizeItemTags(m) {
      if (!m) return false;
      const before = Array.isArray(m.tags) ? m.tags : [];
      const customLower = new Set(getCustomTags().map(t => t.toLocaleLowerCase('tr')));
      const out = [];
      const add = x => { if (x && !out.includes(x)) out.push(x); };
      before.forEach(t => {
        t = String(t || '').trim();
        if (!t) return;
        const lower = t.toLocaleLowerCase('tr');
        if (customLower.has(lower)) { add(tagKnownMap().get(lower) || t); return; }
        // Etiketin tamamı bilinen bir türse ya da her parçası bilinen türse düzelt;
        // değilse (başka cihazda açılmış koleksiyon: "Film/Dizi Gecesi") olduğu gibi bırak
        const strict = splitGenreToTags(t, true);
        const parts = t.split(/[,/|]+/).map(cleanTagWord).filter(Boolean);
        if (strict.length && parts.every(x => splitGenreToTags(x, true).length)) strict.forEach(add);
        else add(t);
      });
      splitGenreToTags(m.genre, true).forEach(add);
      if (m.type === 'Belgesel') add('Belgesel');
      if (out.length === before.length && out.every((x, i) => x === before[i])) return false;
      m.tags = out;
      return true;
    }
    // Yedekten ya da eski sürümden gelen bozuk alanları düzeltir (sayı yerine yazı, dizi yerine metin...)
    const VALID_STATUS = ['to_watch', 'watched', 'dropped', 'past'];
    const VALID_TYPES = ['Film', 'Dizi', 'Belgesel'];
    function sanitizeItem(x) {
      if (!x || typeof x !== 'object') return null;
      const str = v => typeof v === 'string' ? v : (v == null ? '' : String(v));
      x.title = str(x.title).trim();
      if (!x.title) return null;
      ['desc', 'genre', 'duration'].forEach(k => { if (typeof x[k] !== 'string') x[k] = str(x[k]); });
      ['userNote', 'imdbId', 'poster', 'droppedTime', 'plotEn'].forEach(k => { if (x[k] != null && typeof x[k] !== 'string') x[k] = str(x[k]); });
      if (!Array.isArray(x.tags)) x.tags = typeof x.tags === 'string' && x.tags.trim() ? x.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
      else x.tags = x.tags.filter(t => typeof t === 'string' && t.trim());
      if (!VALID_STATUS.includes(x.status)) x.status = 'to_watch';
      if (!VALID_TYPES.includes(x.type)) x.type = 'Film';
      ['rating', 'imdb', 'year', 'watchedAt', 'ts'].forEach(k => {
        if (x[k] != null && typeof x[k] !== 'number') { const n = Number(x[k]); x[k] = isFinite(n) ? n : 0; }
      });
      return x;
    }
    function normalizeAllTags() {
      let n = 0;
      movies.forEach(m => { if (normalizeItemTags(m)) n++; });
      return n;
    }

    function getCustomTags() {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(CUSTOM_TAGS_KEY) || '[]'); } catch (e) { list = []; }
      return Array.isArray(list) ? list.filter(t => typeof t === 'string' && t.trim()) : [];
    }
    function saveCustomTags(arr) {
      safeSetStorage(CUSTOM_TAGS_KEY, JSON.stringify(arr), true);
    }
    function addCustomTag() {
      const name = (prompt('Yeni koleksiyon / etiket adı (ör. Rewatch, Hafta Sonu):') || '').trim();
      if (!name) return;
      const list = getCustomTags();
      if (!list.some(t => t.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) {
        list.push(name);
        saveCustomTags(list);
      }
      renderCustomTags();
      showToast('🏷️ "' + name + '" etiketi eklendi');
    }
    function removeCustomTag(name) {
      if (!confirm(`"${name}" özel etiketi listeden kaldırılsın mı?`)) return;
      const list = getCustomTags().filter(t => t !== name);
      saveCustomTags(list);
      if (currentTagFilter === name) setTagFilter('all');
      renderCustomTags();
    }
    // Başka cihazda açılmış koleksiyonlar: yapımlarda olup bu cihazın listesinde olmayan etiketler
    function adoptCustomTagsFromItems() {
      const known = tagKnownMap();
      const list = getCustomTags();
      const lowerSet = new Set(list.map(t => t.toLocaleLowerCase('tr')));
      let changed = false;
      movies.forEach(m => (Array.isArray(m.tags) ? m.tags : []).forEach(t => {
        const k = String(t).toLocaleLowerCase('tr');
        if (!known.has(k) && !lowerSet.has(k)) { list.push(t); lowerSet.add(k); changed = true; }
      }));
      if (changed) saveCustomTags(list);
    }
    function renderCustomTags() {
      const row = document.getElementById('custom-tags-row');
      if (!row) return;
      adoptCustomTagsFromItems();
      const list = getCustomTags();
      row.innerHTML = '';
      if (!list.length) {
        row.classList.add('hidden');
        return;
      }
      row.classList.remove('hidden');
      list.forEach(tag => {
        const wrap = document.createElement('div');
        wrap.className = 'inline-flex items-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 overflow-hidden';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.tag = tag;
        btn.className = 'tag-btn h-7 px-2.5 text-[11px] font-bold text-emerald-300 hover:text-white transition';
        btn.textContent = '🏷️ ' + tag;
        btn.onclick = () => setTagFilter(tag);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'h-7 px-1.5 text-[10px] font-bold text-emerald-400/70 hover:text-rose-400 transition';
        del.textContent = '×';
        del.title = 'Etiketi sil';
        del.onclick = (e) => { e.stopPropagation(); removeCustomTag(tag); };
        wrap.appendChild(btn);
        wrap.appendChild(del);
        row.appendChild(wrap);
      });
    }

    // --- CATEGORY GRID TOGGLE ---
    function toggleCategories() {
      categoriesExpanded = !categoriesExpanded;
      const grid = document.getElementById('categories-grid');
      const text = document.getElementById('category-toggle-text');
      const icon = document.getElementById('category-toggle-icon');

      if (categoriesExpanded) {
        grid.classList.remove('hidden');
        text.textContent = "Küçült";
        icon.classList.remove('rotate-180');
      } else {
        grid.classList.add('hidden');
        text.textContent = "Genişlet (12)";
        icon.classList.add('rotate-180');
      }
    }

    // --- TAB SWITCHING ---
    function setStatusTab(tab) {
      const order = ['to_watch', 'watched', 'dropped', 'favorites', 'past'];
      const dir = order.indexOf(tab) >= order.indexOf(currentStatusTab) ? 1 : -1;
      currentStatusTab = tab;
      renderLimit = 48;
      if (typeof FX !== 'undefined') FX.tab(tab, dir);

      // Update Tab Styles
      document.querySelectorAll('.status-tab-btn').forEach(btn => {
        if (btn.dataset.tab === tab) {
          if (tab === 'favorites') {
            btn.classList.add('text-amber-400', 'bg-amber-500/10');
            btn.classList.remove('text-slate-400', 'text-rose-400', 'bg-rose-500/10', 'text-violet-300', 'bg-violet-500/15');
          } else if (tab === 'past') {
            btn.classList.add('text-violet-300', 'bg-violet-500/15');
            btn.classList.remove('text-slate-400', 'text-rose-400', 'bg-rose-500/10', 'text-amber-400', 'bg-amber-500/10');
          } else {
            btn.classList.add('text-rose-400', 'bg-rose-500/10');
            btn.classList.remove('text-slate-400', 'text-amber-400', 'bg-amber-500/10', 'text-violet-300', 'bg-violet-500/15');
          }
        } else {
          btn.classList.remove('text-rose-400', 'bg-rose-500/10', 'text-amber-400', 'bg-amber-500/10', 'text-violet-300', 'bg-violet-500/15');
          btn.classList.add('text-slate-400');
        }
      });

      renderApp();
      if (window.matchMedia('(max-width: 767px)').matches) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }

    // --- FILTERS & SEARCH ---
    function setFormatFilter(format) {
      currentFormatFilter = format;
      renderLimit = 48;
      document.querySelectorAll('.format-btn').forEach(btn => {
        if (btn.dataset.format === format) {
          btn.className = "format-btn px-3 py-1 rounded-xl text-xs font-bold transition active:scale-95 bg-indigo-600 text-white shadow-sm shadow-indigo-600/30 whitespace-nowrap";
        } else {
          btn.className = "format-btn px-3 py-1 rounded-xl text-xs font-bold transition active:scale-95 bg-slate-800/80 text-slate-300 hover:text-white border border-slate-700/60 whitespace-nowrap";
        }
      });
      renderApp();
    }

    function setTagFilter(tag) {
      currentTagFilter = tag;
      renderLimit = 48;
      document.querySelectorAll('.tag-btn').forEach(btn => {
        if (btn.dataset.tag === tag) {
          btn.className = "tag-btn h-8 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap bg-rose-500/20 text-rose-300 border border-rose-500/40 transition active:scale-95 shadow-sm";
        } else {
          btn.className = "tag-btn h-8 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap bg-slate-800/90 text-slate-200 border border-slate-700/70 hover:text-white transition active:scale-95 shadow-sm";
        }
      });
      renderApp();
    }

    let searchDebounceTimer = null;
    function handleSearch(val) {
      searchQuery = val;
      const clearBtn = document.getElementById('search-clear-btn');
      if (val && val.length > 0) {
        clearBtn.classList.remove('hidden');
      } else {
        clearBtn.classList.add('hidden');
      }
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => { renderLimit = 48; renderApp(); }, 120);
    }

    function clearSearch() {
      clearTimeout(searchDebounceTimer);
      const input = document.getElementById('search-input');
      input.value = '';
      searchQuery = '';
      renderLimit = 48;
      document.getElementById('search-clear-btn').classList.add('hidden');
      renderApp();
    }

    function handleSortChange(sortVal) {
      currentSort = sortVal;
      renderLimit = 48;
      renderApp();
    }

    // --- DETAIL MODAL ---
    function pickRandomMovie(fromReroll) {
      const targetTab = (currentStatusTab === 'watched' || currentStatusTab === 'past') ? 'to_watch' : currentStatusTab;
      let pool = movies.filter(m => matchesTab(m, targetTab) && matchesListFilters(m));

      if (pool.length === 0) {
        pool = movies.filter(m => m.status === 'to_watch');
      }
      if (pool.length === 0) {
        pool = movies.filter(m => m.status !== 'past');
      }
      if (pool.length === 0) {
        showToast('Listede önerilecek yapım bulunamadı');
        return;
      }

      if (fromReroll && selectedMovieId && pool.length > 1) {
        pool = pool.filter(m => m.id !== selectedMovieId);
      }

      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (typeof FX !== 'undefined') FX.dice(pool, pick, () => openDetailModal(pick.id, true));
      else openDetailModal(pick.id, true);
      showToast('🎲 Önerim: ' + pick.title);
    }

    function openDetailModal(id, fromDice) {
      selectedMovieId = id;
      const item = movies.find(m => m.id === id);
      if (!item) return;
      detailDraft = {
        id: item.id,
        status: item.status,
        watchedAt: item.watchedAt || 0,
        rating: item.rating || 0
      };

      const rerollBtn = document.getElementById('modal-reroll-btn');
      if (rerollBtn) rerollBtn.classList.toggle('hidden', !fromDice);

      document.getElementById('modal-id').textContent = item.id < CUSTOM_ID_BASE ? `#${item.id}` : '';
      const plotWrap = document.getElementById('modal-plot-wrap');
      document.getElementById('modal-plot-en').textContent = item.plotEn || '';
      plotWrap.classList.toggle('hidden', !item.plotEn);
      plotWrap.open = false;
      document.getElementById('modal-title').textContent = item.title;
      document.getElementById('modal-type-badge').textContent = item.year ? `${item.type} • ${item.year}` : item.type;
      document.getElementById('modal-duration').textContent = item.duration || 'Süre Belirsiz';
      document.getElementById('modal-imdb').textContent = `${item.imdb || '-'} / 10`;
      document.getElementById('modal-genre').textContent = item.genre || 'Tür Belirtilmedi';
      document.getElementById('modal-desc').textContent = item.desc || 'Bu yapım hakkında detaylı açıklama bulunmuyor.';
      document.getElementById('modal-notes').value = item.userNote || '';
      document.getElementById('modal-dropped-time').value = item.droppedTime || '';
      const trailerLink = document.getElementById('modal-trailer-link');
      if (trailerLink) trailerLink.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(item.title + (item.year ? ' ' + item.year : '') + ' türkçe altyazılı fragman');
      const imdbLink = document.getElementById('modal-imdb-link');
      if (imdbLink) imdbLink.href = item.imdbId ? ('https://www.imdb.com/title/' + encodeURIComponent(item.imdbId) + '/') : ('https://www.imdb.com/find/?q=' + encodeURIComponent(item.title));
      const jwLink = document.getElementById('modal-justwatch-link');
      if (jwLink) {
        const cleanJw = (item.title || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
        jwLink.href = 'https://www.justwatch.com/tr/arama?q=' + encodeURIComponent(cleanJw || item.title || '');
      }

      // Favorite & Pin state
      updateModalFavButton(!!item.favorite);
      updateModalPinButton(!!item.pinned);

      // Tags
      const tagsContainer = document.getElementById('modal-tags');
      tagsContainer.innerHTML = '';
      if (item.tags) {
        for (const t of item.tags) {
          const span = document.createElement('span');
          span.className = 'text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 font-semibold';
          span.textContent = t;
          tagsContainer.appendChild(span);
        }
      }

      // Status buttons highlight
      updateModalStatusButtons(item.status);

      // Star rating container
      renderModalStarRating(item.rating || 0);

      // Show/Hide Dropped Time / Series Episode Progress
      updateWatchedDateUI();
      const dropWrapper = document.getElementById('modal-dropped-wrapper');
      if (item.status === 'dropped' || item.type === 'Dizi') {
        dropWrapper.classList.remove('hidden');
      } else {
        dropWrapper.classList.add('hidden');
      }

      document.getElementById('detail-modal').classList.remove('hidden');
      updateBodyScrollLock();
      loadDetailPoster(item);
      renderModalCustomTags(item);
      renderModalSimilar(item);
      loadTmdbRecs(item);
    }

    function renderModalCustomTags(item) {
      const wrap = document.getElementById('modal-custom-tags-wrap');
      const listEl = document.getElementById('modal-custom-tags-list');
      if (!wrap || !listEl) return;
      const customTags = getCustomTags();
      listEl.innerHTML = '';
      if (!customTags.length) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      customTags.forEach(tag => {
        const active = Array.isArray(item.tags) && item.tags.includes(tag);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = active
          ? 'px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 transition active:scale-95'
          : 'px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200 transition active:scale-95';
        btn.textContent = (active ? '✓ ' : '+ ') + tag;
        btn.onclick = () => toggleMovieCustomTag(item.id, tag);
        listEl.appendChild(btn);
      });
    }

    function toggleMovieCustomTag(id, tag) {
      const item = movies.find(m => m.id === id);
      if (!item) return;
      if (!Array.isArray(item.tags)) item.tags = [];
      if (item.tags.includes(tag)) {
        item.tags = item.tags.filter(t => t !== tag);
      } else {
        item.tags.push(tag);
      }
      saveData();
      renderApp();
      renderModalCustomTags(item);
    }

    const SIMILAR_STOPWORDS = new Set([
      'bir','ve','ile','için','ama','ancak','olan','olanlar','olanları','olanların','olarak','gibi','kadar',
      'daha','sonra','önce','karşı','üzere','kendi','bütün','tüm','her','şey','bu','şu','o','da','de','ki',
      'mi','mı','mu','mü','ne','nasıl','neden','kim','kime','içinde','arasında','üzerinde','altında','doğru',
      'büyük','küçük','genç','eski','yeni','hayat','hayatı','hayatını','hayatının','dünya','dünyada',
      'insan','insanların','film','dizi','hikâye','hikâyesi','başlar','çalışır','kalır','bulur','fark','eder',
      'ettiği','olduğu','olduğunu','karar','verir','zorunda','kalırlar','ancak','birlikte','üzerine','kısa'
    ]);
    const TAG_WEIGHTS = {
      'Zaman Döngüsü': 11,
      'Ters Köşe': 10,
      'Bilim Kurgu': 9,
      'Korku': 9,
      'Gizem': 8,
      'Suç': 8,
      'Hayatta Kalma': 8,
      'Gerilim': 6,
      'Aksiyon': 6,
      'Komedi': 6,
      'Romantik': 6,
      'Dram': 3
    };
    function extractKeywords(text) {
      return new Set(
        String(text || '').toLocaleLowerCase('tr')
          .replace(/[^a-zçğıöşü0-9\s]/gi, ' ')
          .split(/\s+/)
          .filter(w => w.length >= 5 && !SIMILAR_STOPWORDS.has(w))
      );
    }
    function extractGenreTokens(genre) {
      return new Set(
        String(genre || '').toLocaleLowerCase('tr')
          .split(/[\s/,&-]+/)
          .filter(w => w.length >= 3)
      );
    }

    function renderModalSimilar(item) {
      const wrap = document.getElementById('modal-similar-wrap');
      const listEl = document.getElementById('modal-similar-list');
      if (!wrap || !listEl) return;
      const itemTags = new Set(item.tags || []);
      const itemGenres = extractGenreTokens(item.genre);
      const itemWords = extractKeywords(item.desc);

      const scored = movies
        .filter(m => m.id !== item.id && m.status === 'to_watch')
        .map(m => {
          const mTags = m.tags || [];
          const sharedTags = mTags.filter(t => itemTags.has(t));
          let tagScore = 0;
          sharedTags.forEach(t => { tagScore += (TAG_WEIGHTS[t] || 7); });
          const unionTags = new Set([...itemTags, ...mTags]).size;
          const jaccard = unionTags > 0 ? (sharedTags.length / unionTags) * 10 : 0;

          let genreScore = 0;
          extractGenreTokens(m.genre).forEach(g => {
            if (itemGenres.has(g)) genreScore += (g === 'drama' || g === 'dram' ? 2 : 5);
          });

          let wordHits = 0;
          extractKeywords(m.desc).forEach(w => {
            if (itemWords.has(w)) wordHits++;
          });
          const wordScore = Math.min(16, wordHits * 4);
          const typeScore = m.type === item.type ? 6 : 0;
          const total = tagScore + jaccard + genreScore + wordScore + (sharedTags.length || genreScore >= 5 ? typeScore : 0) + (Number(m.imdb) || 0) * 0.15;
          return { m, total, hasLink: sharedTags.length > 0 || genreScore > 0 || wordHits >= 2 };
        })
        .filter(x => x.hasLink && x.total >= 8)
        .sort((a, b) => b.total - a.total)
        .slice(0, 4);

      listEl.innerHTML = '';
      if (!scored.length) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      scored.forEach(({ m }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'text-left p-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/40 transition flex items-center justify-between gap-2';
        const left = document.createElement('div');
        left.className = 'min-w-0';
        const t = document.createElement('div');
        t.className = 'text-xs font-bold text-slate-100 truncate';
        t.textContent = m.title;
        const sub = document.createElement('div');
        sub.className = 'text-[10px] text-slate-400 truncate';
        sub.textContent = `${m.type} • ${m.duration || ''}`;
        left.appendChild(t);
        left.appendChild(sub);
        const badge = document.createElement('span');
        badge.className = 'text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/30 px-1.5 py-0.5 rounded shrink-0';
        badge.textContent = m.imdb ? `⭐ ${m.imdb}` : '→';
        btn.appendChild(left);
        btn.appendChild(badge);
        btn.onclick = () => openDetailModal(m.id);
        listEl.appendChild(btn);
      });
    }

    const POSTER_CACHE_KEY = 'sinelistem_poster_cache_v6';
    function getPosterCache() {
      try { return JSON.parse(localStorage.getItem(POSTER_CACHE_KEY) || '{}'); } catch (e) { return {}; }
    }
    function setPosterCache(id, data) {
      if (!data || (!data.poster && !(data.cast && data.cast.length) && !data.castFetched)) return;
      try {
        const c = getPosterCache();
        c[String(id)] = data;
        try {
          localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(c));
        } catch (e) {
          const keys = Object.keys(c).filter(k => k !== String(id));
          keys.slice(0, Math.ceil(keys.length / 2)).forEach(k => delete c[k]);
          try { localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(c)); } catch (e2) {}
        }
      } catch (e) {}
    }
    function getResolvedPoster(item, width) {
      if (!item) return '';
      const c = item.poster ? null : getPosterCache()[String(item.id)];
      const url = item.poster || ((c && c.poster) ? c.poster : '');
      return width ? posterAtWidth(url, width) : url;
    }
    // Afişin istenen genişlikteki küçük kopyası. IMDb'nin "_V1_.jpg" adresleri binlerce piksellik
    // orijinal resimlerdir; galeride onlarcası aynı anda çözülünce bilgisayar kasar.
    function posterAtWidth(url, width) {
      url = String(url || '');
      if (!url) return '';
      const w = Math.max(92, Math.min(1000, Math.round(width)));
      if (/m\.media-amazon\.com\/images\//.test(url)) {
        return url.replace(/\._V1_[^/]*?\.(jpe?g|png)$/i, `._V1_QL75_UX${w}_.$1`);
      }
      if (/image\.tmdb\.org\/t\/p\//.test(url)) {
        const size = w <= 92 ? 'w92' : w <= 154 ? 'w154' : w <= 185 ? 'w185' : w <= 342 ? 'w342' : w <= 500 ? 'w500' : 'w780';
        return url.replace(/\/t\/p\/(original|w\d+)\//, `/t/p/${size}/`);
      }
      return url;
    }
    const galleryPosterInFlight = new Set();
    async function prefetchGalleryPoster(item) {
      if (!item || galleryPosterInFlight.has(item.id)) return;
      galleryPosterInFlight.add(item.id);
      try {
        // Yalnızca IMDb numarasıyla birebir eşleşen kaynaktan; isimle tahmin yapılmaz.
        const posterUrl = await findPosterByImdb(item);
        if (posterUrl) {
          const prev = getPosterCache()[String(item.id)] || {};
          setPosterCache(item.id, Object.assign({}, prev, { poster: posterUrl }));
          const fb = document.querySelector(`[data-poster-fallback="${Number(item.id)}"]`);
          if (fb && fb.parentElement) {
            const img = document.createElement('img');
            img.src = posterUrl;
            img.alt = item.title || '';
            img.loading = 'lazy';
            img.className = 'w-full h-full object-cover';
            img.decoding = 'async';
            img.src = posterAtWidth(img.src, 400);
            fb.replaceWith(img);
          }
        }
      } catch (e) {}
    }
    function showModalPoster(url, title) {
      const wrap = document.getElementById('modal-poster-wrap');
      const img = document.getElementById('modal-poster');
      if (!wrap || !img) return;
      if (!url) {
        wrap.classList.add('hidden');
        img.classList.add('opacity-0');
        img.removeAttribute('src');
        return;
      }
      img.classList.add('opacity-0');
      const sized = posterAtWidth(url, 500);
      img.onerror = () => { if (img.src !== url && sized !== url) { img.src = url; } else wrap.classList.add('hidden'); };
      img.onload = () => { wrap.classList.remove('hidden'); img.classList.remove('opacity-0'); };
      img.alt = title + ' afişi';
      img.src = sized;
      wrap.classList.remove('hidden');
    }
    function renderModalCast(cast) {
      const wrap = document.getElementById('modal-cast-wrap');
      const listEl = document.getElementById('modal-cast-list');
      if (!wrap || !listEl) return;
      listEl.innerHTML = '';
      if (!Array.isArray(cast) || cast.length === 0) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      cast.slice(0, 6).forEach(actor => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'flex flex-col items-center w-16 shrink-0 text-center gap-1 group' + (actor.img ? ' cursor-zoom-in' : ' cursor-default');
        const avatar = document.createElement('div');
        avatar.className = 'w-12 h-12 rounded-full overflow-hidden bg-slate-800 border border-slate-700/80 group-hover:border-indigo-400/70 flex items-center justify-center text-xs font-extrabold text-slate-300 shadow transition group-active:scale-90';
        const initials = String(actor.name || '?').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase();
        if (actor.img) {
          const im = document.createElement('img');
          im.src = actor.img;
          im.alt = actor.name || '';
          im.className = 'w-full h-full object-cover';
          im.onerror = () => { avatar.textContent = initials; };
          avatar.appendChild(im);
          card.onclick = () => openImageLightbox(actor.img, actor.name);
        } else {
          avatar.textContent = initials;
        }
        const nm = document.createElement('span');
        nm.className = 'text-[10px] font-semibold text-slate-300 leading-tight line-clamp-2';
        nm.textContent = actor.name || '';
        card.appendChild(avatar);
        card.appendChild(nm);
        listEl.appendChild(card);
      });
    }

    function openImageLightbox(url, caption) {
      if (!url) return;
      const box = document.getElementById('image-lightbox');
      const img = document.getElementById('lightbox-img');
      const cap = document.getElementById('lightbox-caption');
      if (!box || !img || !cap) return;
      const hiRes = url.includes('commons.wikimedia.org/wiki/Special:FilePath/')
        ? url.replace(/width=\d+/, 'width=700')
        : url;
      img.onerror = () => { if (img.src !== url) img.src = url; };
      img.src = hiRes;
      img.alt = caption || '';
      cap.textContent = caption || '';
      box.classList.remove('hidden');
    }

    function closeImageLightbox() {
      closeModalAnimated('image-lightbox', () => {
        const img = document.getElementById('lightbox-img');
        if (img) img.removeAttribute('src');
      });
    }
    function extractYearFromTitle(title) {
      const m = String(title || '').match(/\((19\d{2}|20\d{2})\)/);
      return m ? Number(m[1]) : null;
    }

    function cleanSearchTitle(title) {
      return String(title || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function pickWikidataEraImage(p18Claims, targetYear) {
      if (!Array.isArray(p18Claims) || !p18Claims.length) return '';
      let fallback = '';
      let bestFile = '';
      let bestDiff = Infinity;
      for (const c of p18Claims) {
        const file = c && c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
        if (!file) continue;
        if (!fallback) fallback = file;
        const p585 = c.qualifiers && c.qualifiers.P585 && c.qualifiers.P585[0];
        const timeStr = p585 && p585.datavalue && p585.datavalue.value && p585.datavalue.value.time;
        if (timeStr && targetYear) {
          const ym = String(timeStr).match(/(\d{4})/);
          if (ym) {
            const diff = Math.abs(Number(ym[1]) - targetYear);
            if (diff <= 5 && diff < bestDiff) {
              bestDiff = diff;
              bestFile = file;
            }
          }
        }
      }
      const chosen = bestFile || fallback;
      return chosen ? ('https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(chosen) + '?width=220') : '';
    }

    async function fetchWikidataCast(qid, targetYear) {
      if (!qid) return [];
      try {
        const r1 = await fetch('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + encodeURIComponent(qid) + '&props=claims&format=json&origin=*');
        if (!r1.ok) return [];
        const d1 = await r1.json();
        const castIds = ((d1.entities && d1.entities[qid] && d1.entities[qid].claims && d1.entities[qid].claims.P161) || [])
          .slice(0, 6).map(c => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).filter(Boolean);
        if (!castIds.length) return [];
        const r2 = await fetch('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + castIds.join('|') + '&props=labels|claims&languages=tr|en&format=json&origin=*');
        if (!r2.ok) return [];
        const d2 = await r2.json();
        const baseCast = castIds.map(id => {
          const ent = d2.entities && d2.entities[id];
          if (!ent) return null;
          const name = (ent.labels && ((ent.labels.tr && ent.labels.tr.value) || (ent.labels.en && ent.labels.en.value))) || '';
          // Oyuncunun Wikidata'daki kendi fotoğrafı (isimle arama yapılmaz)
          const img = pickWikidataEraImage(ent.claims && ent.claims.P18, null);
          return name ? { name, img } : null;
        }).filter(Boolean);
        return baseCast;
      } catch (e) { return []; }
    }

    async function loadDetailPoster(item) {
      const startPoster = getResolvedPoster(item);
      showModalPoster(startPoster, item.title);
      renderModalCast([]);
      const cached = getPosterCache()[String(item.id)];
      // Boş oyuncu listesi eski sürümde önbelleğe alındıysa yeni kaynaklarla bir kez daha dene
      // Önbellek eski yöntemle (fotoğrafsız ya da boş) doldurulduysa yeni kaynaklarla bir kez daha dene
      const cachedCast = (cached && cached.cast) || [];
      const cacheOk = cached && cached.castFetched && (cached.castV === 3 || (cachedCast.length && cachedCast.every(c => c && c.img)));
      if (cacheOk) {
        if (selectedMovieId === item.id) {
          if (!startPoster && cached.poster) showModalPoster(cached.poster, item.title);
          renderModalCast(cached.cast || []);
        }
        return;
      }
      let posterUrl = startPoster;
      let cast = [];
      try {
        // Her şey IMDb numarasıyla birebir eşleştirilir; isimle tahmin yapılmaz.
        if (item.imdbId && !posterUrl && item.type !== 'Dizi') posterUrl = await findPosterByImdb(item);
        // Oyuncular: önce TMDB (yapımın kendi TMDB kaydı), olmazsa eski kaynaklar
        let tmdbId = item.tmdbId, tmdbType = item.tmdbType;
        // TMDB numarası kayıtlı değilse IMDb numarasıyla birebir bul (isimle tahmin yok)
        if (!tmdbId && item.imdbId && getTmdbKey()) {
          const f = await tmdbGet('/find/' + encodeURIComponent(item.imdbId), { external_source: 'imdb_id' }).catch(() => null);
          const tv = f && f.tv_results && f.tv_results[0], mv = f && f.movie_results && f.movie_results[0];
          const hit = item.type === 'Dizi' ? (tv || mv) : (mv || tv);
          if (hit && hit.id) { tmdbId = hit.id; tmdbType = hit === tv ? 'tv' : 'movie'; }
        }
        if (tmdbId && getTmdbKey()) {
          const kind = tmdbType === 'tv' ? 'tv' : 'movie';
          const cr = await tmdbGet('/' + kind + '/' + Number(tmdbId) + (kind === 'tv' ? '/aggregate_credits' : '/credits'), { language: 'tr-TR' }).catch(() => null);
          const seen = new Set();
          cast = ((cr && cr.cast) || []).map(c => ({ name: c && c.name, img: (c && c.profile_path) ? 'https://image.tmdb.org/t/p/w185' + c.profile_path : '' }))
            .filter(c => c.name && !seen.has(c.name) && seen.add(c.name)).slice(0, 6);
        }
        if (item.imdbId && !cast.length) {
          if (item.type === 'Dizi') {
            const show = await tvmazeByImdb(item.imdbId, item.tvmazeId);
            if (show && show.id) {
              const rawCast = await fetchJson('https://api.tvmaze.com/shows/' + Number(show.id) + '/cast');
              const seen = new Set();
              cast = (Array.isArray(rawCast) ? rawCast : []).map(c => ({
                name: c && c.person && c.person.name,
                img: (c && c.person && c.person.image && (c.person.image.medium || c.person.image.original)) || ''
              })).filter(c => c.name && !seen.has(c.name) && seen.add(c.name)).slice(0, 6);
              if (!posterUrl && show.image) posterUrl = show.image.medium || show.image.original || '';
            }
          }
          if (!cast.length) {
            const qid = await wikidataQidByImdb(item.imdbId);
            if (qid) cast = await fetchWikidataCast(qid);
          }
          // Son çare: OMDb'deki başrol oyuncularının adları (fotoğrafsız). Küçük yapımlar TMDB'de yoksa bile IMDb'de vardır.
          if (!cast.length && getOmdbKey()) {
            const om = await omdbById(item.imdbId).catch(() => null);
            if (om && om.Actors && om.Actors !== 'N/A') {
              cast = String(om.Actors).split(',').map(n => ({ name: n.trim(), img: '' })).filter(c => c.name).slice(0, 6);
            }
          }
        }
        // Fotoğrafı eksik oyuncular: TMDB'de aynı isimde TEK bir oyuncu varsa onun fotoğrafını kullan
        if (cast.length && getTmdbKey()) {
          await Promise.all(cast.map(async c => {
            if (c.img || !c.name) return;
            const r = await tmdbGet('/search/person', { query: c.name }).catch(() => null);
            const norm = x => String(x || '').trim().toLocaleLowerCase('en');
            const same = ((r && r.results) || []).filter(p => norm(p.name) === norm(c.name));
            if (same.length === 1 && same[0].profile_path) c.img = 'https://image.tmdb.org/t/p/w185' + same[0].profile_path;
          }));
        }
      } catch (e) {}
      setPosterCache(item.id, { poster: (posterUrl && posterUrl !== item.poster) ? posterUrl : '', cast: cast, castFetched: true, castV: 3 });
      if (selectedMovieId === item.id) {
        if (posterUrl && posterUrl !== startPoster) showModalPoster(posterUrl, item.title);
        renderModalCast(cast);
      }
    }
    function updateModalStatusButtons(status) {
      const btnToWatch = document.getElementById('btn-status-to-watch');
      const btnWatched = document.getElementById('btn-status-watched');
      const btnDropped = document.getElementById('btn-status-dropped');

      btnToWatch.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-slate-950 text-slate-400 border-slate-800";
      btnWatched.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-slate-950 text-slate-400 border-slate-800";
      btnDropped.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-slate-950 text-slate-400 border-slate-800";

      if (status === 'to_watch') {
        btnToWatch.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm";
      } else if (status === 'watched') {
        btnWatched.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-sm";
      } else if (status === 'dropped') {
        btnDropped.className = "py-2.5 px-2 rounded-xl text-xs font-bold border flex flex-col items-center gap-1 transition bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm";
      }
    }

    function setWatchedAt(item, newStatus) {
      if (newStatus === 'watched') {
        if (!item.watchedAt) item.watchedAt = Date.now();
      } else if (newStatus === 'to_watch') {
        delete item.watchedAt;
      }
    }

    // İzlenme tarihi: "İzledim" seçiliyken görünür; elle değiştirilebilir
    function toDateInputValue(ts) {
      const d = new Date(ts);
      const pad = n => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    function updateWatchedDateUI() {
      const wrap = document.getElementById('modal-watched-wrapper');
      const input = document.getElementById('modal-watched-date');
      if (!wrap || !input) return;
      const show = !!(detailDraft && detailDraft.status === 'watched');
      wrap.classList.toggle('hidden', !show);
      input.max = toDateInputValue(Date.now());
      input.value = (show && detailDraft.watchedAt) ? toDateInputValue(detailDraft.watchedAt) : '';
    }
    function onModalWatchedDate(v) {
      if (!detailDraft) return;
      detailDraft.watchedAt = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? new Date(v + 'T12:00:00').getTime() : 0;
    }

    function setModalStatus(newStatus) {
      if (!selectedMovieId || !detailDraft || detailDraft.id !== selectedMovieId) return;
      const item = movies.find(m => m.id === selectedMovieId);
      if (!item) return;

      detailDraft.status = newStatus;
      setWatchedAt(detailDraft, newStatus);
      updateModalStatusButtons(newStatus);
      updateWatchedDateUI();

      const dropWrapper = document.getElementById('modal-dropped-wrapper');
      if (newStatus === 'dropped' || item.type === 'Dizi') {
        dropWrapper.classList.remove('hidden');
      } else {
        dropWrapper.classList.add('hidden');
      }
    }

    function renderModalStarRating(currentRating) {
      const container = document.getElementById('star-rating-container');
      const display = document.getElementById('rating-display');
      container.innerHTML = '';

      display.textContent = currentRating > 0 ? `${currentRating} / 10 ⭐` : 'Puan Verilmedi';

      for (let i = 1; i <= 10; i++) {
        const star = document.createElement('button');
        star.setAttribute('aria-label', i + ' puan');
        star.type = 'button';
        star.className = `p-1 rounded-lg transition active:scale-75 ${i <= currentRating ? 'text-amber-400 font-black' : 'text-slate-600'}`;
        star.innerHTML = `
          <svg class="w-5 h-5 ${i <= currentRating ? 'fill-amber-400' : 'fill-none'}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/>
          </svg>
        `;
        star.onclick = () => {
          if (!selectedMovieId || !detailDraft || detailDraft.id !== selectedMovieId) return;
          detailDraft.rating = (detailDraft.rating === i) ? 0 : i;
          renderModalStarRating(detailDraft.rating);
        };
        container.appendChild(star);
      }
    }

    function saveModalChanges() {
      if (!selectedMovieId) return;
      const item = movies.find(m => m.id === selectedMovieId);
      if (!item) return;

      if (detailDraft && detailDraft.id === selectedMovieId) {
        item.status = detailDraft.status;
        if (detailDraft.status === 'to_watch') delete item.watchedAt;
        else if (detailDraft.watchedAt) item.watchedAt = detailDraft.watchedAt;
        else if (detailDraft.status === 'watched') delete item.watchedAt;
        item.rating = detailDraft.rating;
      }
      item.userNote = document.getElementById('modal-notes').value.trim();
      item.droppedTime = document.getElementById('modal-dropped-time').value.trim();

      saveData();
      renderApp();
      closeDetailModalDirect();
    }

    function moveToStatus(id, newStatus) {
      const item = movies.find(m => m.id === id);
      if (!item) return;
      const finish = () => {
        item.status = newStatus;
        setWatchedAt(item, newStatus);
        saveData();
        renderApp();
      };
      if (typeof FX !== 'undefined' && currentStatusTab !== 'favorites' && item.status !== newStatus) {
        FX.cardOut(id, finish);
      } else {
        finish();
      }
    }

    function triggerQuickRate(id) {
      quickRateMovieId = id;
      const item = movies.find(m => m.id === id);
      if (!item) return;

      document.getElementById('quick-rate-title').textContent = item.title;
      const container = document.getElementById('quick-stars-container');
      container.innerHTML = '';

      for (let r = 1; r <= 10; r++) {
        const btn = document.createElement('button');
        btn.className = "py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-amber-500/50 text-slate-200 hover:text-amber-300 font-extrabold text-xs active:scale-95 transition flex items-center justify-center gap-1";
        btn.innerHTML = `<span>⭐</span><span>${r}</span>`;
        btn.onclick = () => {
          item.status = 'watched';
          setWatchedAt(item, 'watched');
          item.rating = r;
          saveData();
          renderApp();
          closeQuickRateModal();
        };
        container.appendChild(btn);
      }

      document.getElementById('quick-rate-modal').classList.remove('hidden');
      updateBodyScrollLock();
    }

    function skipQuickRate() {
      if (!quickRateMovieId) return;
      const item = movies.find(m => m.id === quickRateMovieId);
      if (item) {
        item.status = 'watched';
        setWatchedAt(item, 'watched');
        saveData();
        renderApp();
      }
      closeQuickRateModalDirect();
    }

    function bumpDroppedUnit(unit) {
      const input = document.getElementById('modal-dropped-time');
      if (!input) return;
      const cur = (input.value || '').trim();
      const re = new RegExp('(\\d+)\\s*\\.?\\s*' + unit, 'i');
      if (re.test(cur)) {
        input.value = cur.replace(re, (_, n) => (Number(n) + 1) + '. ' + unit);
        // Yeni sezona geçince bölüm 1'den başlar
        if (unit === 'Sezon') input.value = input.value.replace(/(\d+)\s*\.?\s*Bölüm/i, '1. Bölüm');
      } else if (unit === 'Sezon') {
        input.value = cur ? ('1. Sezon ' + cur) : '1. Sezon 1. Bölüm';
      } else {
        input.value = cur ? (cur + ' 1. Bölüm') : '1. Sezon 1. Bölüm';
      }
    }

    let lastDeletedSnapshot = null;
    function undoLastDelete() {
      if (!lastDeletedSnapshot) return;
      const { item, index, tombKey } = lastDeletedSnapshot;
      lastDeletedSnapshot = null;
      setTombs(getTombs().filter(t => t.k !== tombKey));
      if (!movies.some(m => m.id === item.id)) {
        const pos = Math.min(Math.max(0, index), movies.length);
        // Yeni zaman damgası: buluttaki silme kaydından daha yeni olsun, eşitleme yeniden silmesin
        item.ts = Date.now() + 1;
        lastSig.delete(item.id);
        movies.splice(pos, 0, item);
      }
      saveData();
      renderApp();
      showToast('↩️ "' + item.title + '" geri alındı');
    }

    function deleteMovieFromModal() {
      if (!selectedMovieId) return;
      const idx = movies.findIndex(m => m.id === selectedMovieId);
      if (idx === -1) return;
      const item = movies[idx];

      if (confirm(`"${item.title}" yapımını listenden tamamen silmek istediğine emin misin?`)) {
        const idToDelete = selectedMovieId;
        lastDeletedSnapshot = {
          item: JSON.parse(JSON.stringify(item)),
          index: idx,
          tombKey: movieKey(item)
        };
        addTombstone(item);
        movies = movies.filter(m => m.id !== idToDelete);
        // Aynı ad + türde başka bir kayıt kaldıysa silme kaydı onu da silmesin
        const tombTs = Date.now();
        movies.forEach(m => { if (movieKey(m) === lastDeletedSnapshot.tombKey) { m.ts = tombTs + 1; lastSig.delete(m.id); } });
        try { const pc = getPosterCache(); if (pc[String(idToDelete)]) { delete pc[String(idToDelete)]; safeSetStorage(POSTER_CACHE_KEY, JSON.stringify(pc), false); } } catch (e) {}
        saveData();
        closeDetailModalDirect();
        const afterOut = () => {
          renderApp();
          showToast('🗑️ "' + item.title + '" silindi', 'Geri Al', undoLastDelete);
        };
        if (typeof FX !== 'undefined') FX.cardOut(idToDelete, afterOut);
        else afterOut();
      }
    }

    function closeModalAnimated(id, afterFn) {
      const el = document.getElementById(id);
      if (!el || el.classList.contains('hidden')) {
        if (afterFn) afterFn();
        updateBodyScrollLock();
        return;
      }
      if (el.classList.contains('closing')) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        el.classList.add('hidden');
        if (afterFn) afterFn();
        updateBodyScrollLock();
        return;
      }
      el.classList.add('closing');
      setTimeout(() => {
        el.classList.remove('closing');
        el.classList.add('hidden');
        if (el.firstElementChild) el.firstElementChild.style.transform = '';
        if (afterFn) afterFn();
        updateBodyScrollLock();
      }, 220);
    }

    function closeDetailModal(event) {
      if (event) event.stopPropagation();
      closeModalAnimated('detail-modal', () => { selectedMovieId = null; detailDraft = null; });
    }

    function closeDetailModalDirect() {
      closeModalAnimated('detail-modal', () => { selectedMovieId = null; detailDraft = null; });
    }

    function closeQuickRateModal() {
      closeModalAnimated('quick-rate-modal', () => { quickRateMovieId = null; });
    }

    function closeQuickRateModalDirect() {
      closeModalAnimated('quick-rate-modal', () => { quickRateMovieId = null; });
    }

    // --- ADD / EDIT MOVIE MODAL ---
    let editingMovieId = null;

    function openAddModal() {
      editingMovieId = null;
      document.getElementById('add-modal-title').textContent = '➕ Yeni Yapım Ekle';
      document.getElementById('add-submit-btn').textContent = 'Listeye Ekle';
      document.getElementById('new-title').value = '';
      document.getElementById('new-type').value = 'Film';
      document.getElementById('new-year').value = '';
      document.getElementById('new-duration').value = '';
      document.getElementById('new-imdb').value = '';
      document.getElementById('new-imdbid').value = '';
      document.getElementById('new-genre').value = '';
      document.getElementById('new-desc').value = '';
      resetAddSuggest(true);
      document.getElementById('add-modal').classList.remove('hidden');
      updateBodyScrollLock();
    }

    function editMovieFromModal() {
      if (!selectedMovieId) return;
      const item = movies.find(m => m.id === selectedMovieId);
      if (!item) return;
      editingMovieId = item.id;
      resetAddSuggest(false);
      document.getElementById('add-modal-title').textContent = '✏️ Yapımı Düzenle';
      document.getElementById('add-submit-btn').textContent = 'Değişiklikleri Kaydet';
      document.getElementById('new-title').value = item.title || '';
      document.getElementById('new-type').value = item.type || 'Film';
      document.getElementById('new-year').value = item.year || '';
      document.getElementById('new-duration').value = item.duration || '';
      document.getElementById('new-imdb').value = item.imdb || '';
      document.getElementById('new-imdbid').value = item.imdbId ? ('https://www.imdb.com/title/' + item.imdbId + '/') : '';
      document.getElementById('new-genre').value = item.genre || '';
      document.getElementById('new-desc').value = item.desc || '';
      closeDetailModalDirect();
      document.getElementById('add-modal').classList.remove('hidden');
      updateBodyScrollLock();
    }

    function closeAddModal(event) {
      if (event) event.stopPropagation();
      closeModalAnimated('add-modal', () => { editingMovieId = null; });
    }

    function closeAddModalDirect() {
      closeModalAnimated('add-modal', () => { editingMovieId = null; });
    }

    // --- YAPIM BİLGİLERİ: OMDb (IMDb verisi) + TVmaze (dizi sezon/bölüm) ---
    // Kural: her şey IMDb numarasıyla birebir eşleştirilir. İsimle bulunan bir sonuç ancak
    // adı ve yılı tutuyorsa kabul edilir; tutmuyorsa hiçbir şey değiştirilmez.
    const OMDB_KEY_STORE = 'sinelistem_omdb_key';
    const META_FIELD_LABELS = { imdb: 'IMDb', duration: 'Süre', year: 'Yıl', poster: 'Afiş', imdbId: 'IMDb no' };
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    function getOmdbKey() {
      try { return (localStorage.getItem(OMDB_KEY_STORE) || '').trim(); } catch (e) { return ''; }
    }
    function renderOmdbKey() {
      const el = document.getElementById('omdb-key');
      if (el) el.value = getOmdbKey();
    }
    function saveOmdbKey() {
      const el = document.getElementById('omdb-key');
      const v = el ? el.value.trim() : '';
      if (v) safeSetStorage(OMDB_KEY_STORE, v, true);
      else { try { localStorage.removeItem(OMDB_KEY_STORE); } catch (e) {} }
      showToast(v ? '🔑 OMDb anahtarı kaydedildi' : 'OMDb anahtarı silindi');
    }

    async function fetchJson(url, tries) {
      tries = tries || 4;
      for (let i = 0; i < tries; i++) {
        const r = await fetch(url);
        if (r.status === 429) { await sleep(2500 * (i + 1)); continue; } // TVmaze hız sınırı
        if (r.status === 404) return null;
        if (r.status === 401 && url.indexOf('omdbapi.com') !== -1) {
          const e = new Error('OMDb anahtarı geçersiz ya da bugünkü 1000 sorgu hakkı doldu');
          e.fatal = true;
          throw e;
        }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }
      throw new Error('Kaynak çok yoğun, biraz sonra tekrar dene');
    }

    async function omdbCall(params) {
      const key = getOmdbKey();
      if (!key) return null;
      const d = await fetchJson('https://www.omdbapi.com/?apikey=' + encodeURIComponent(key) + '&' + params);
      if (!d) return null;
      if (d.Response === 'False') {
        const err = String(d.Error || '');
        if (/limit|api key|invalid/i.test(err)) { const e = new Error('OMDb: ' + err); e.fatal = true; throw e; }
        return null; // bulunamadı
      }
      return d;
    }
    function omdbById(imdbId) {
      if (!/^tt\d+$/.test(imdbId || '')) return Promise.resolve(null);
      return omdbCall('i=' + encodeURIComponent(imdbId));
    }
    async function omdbFind(title, type, year) {
      const base = 't=' + encodeURIComponent(title) + (type ? '&type=' + type : '');
      let d = await omdbCall(base + (year ? '&y=' + year : ''));
      if (d) return d;
      if (year) { d = await omdbCall(base); if (d && yearsMatch(year, yearOf(d.Year))) return d; }
      const s = await omdbCall('s=' + encodeURIComponent(title) + (type ? '&type=' + type : ''));
      const hit = s && Array.isArray(s.Search)
        ? s.Search.find(x => titleClose(title, x.Title) && yearsMatch(year, yearOf(x.Year)))
        : null;
      return hit ? omdbById(hit.imdbID) : null;
    }

    async function tvmazeByImdb(imdbId, knownId) {
      if (knownId) {
        const s = await fetchJson('https://api.tvmaze.com/shows/' + Number(knownId));
        if (s && s.externals && s.externals.imdb === imdbId) return s;
      }
      if (!/^tt\d+$/.test(imdbId || '')) return null;
      return fetchJson('https://api.tvmaze.com/lookup/shows?imdb=' + encodeURIComponent(imdbId));
    }
    async function tvmazeSeasonCount(showId) {
      const list = await fetchJson('https://api.tvmaze.com/shows/' + Number(showId) + '/seasons');
      if (!Array.isArray(list)) return 0;
      const today = new Date().toISOString().slice(0, 10);
      // Duyurulmuş ama henüz başlamamış sezonlar sayılmaz
      return list.filter(x => x && x.premiereDate && x.premiereDate <= today).length;
    }
    // Yayınlanmış bölüm sayısı (özel bölümler ve henüz yayınlanmayanlar sayılmaz)
    async function tvmazeAiredEpisodes(showId) {
      const list = await fetchJson('https://api.tvmaze.com/shows/' + Number(showId) + '/episodes');
      if (!Array.isArray(list)) return 0;
      const today = new Date().toISOString().slice(0, 10);
      return list.filter(x => x && x.airdate && x.airdate <= today && x.type !== 'significant_special' && x.type !== 'insignificant_special').length;
    }
    // Dizi süresi yazısı: "3 sezon · 30 bölüm · 50 dk"
    function seriesDurationText(seasons, episodes, mins) {
      return [seasons > 0 ? seasons + ' sezon' : '', episodes > 0 ? episodes + ' bölüm' : '', mins > 0 ? mins + ' dk' : ''].filter(Boolean).join(' · ');
    }
    // Bilgi yenilemenin sürümü: 2 = dizilerde bölüm sayısı da alınıyor
    const META_VERSION = 2;
    async function wikidataQidByImdb(imdbId) {
      if (!/^tt\d+$/.test(imdbId || '')) return '';
      const d = await fetchJson('https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=' +
        encodeURIComponent('haswbstatement:P345=' + imdbId) + '&srlimit=1&format=json&origin=*');
      const hit = d && d.query && d.query.search && d.query.search[0];
      return hit && /^Q\d+$/.test(hit.title) ? hit.title : '';
    }

    async function wikidataFindImdb(title, year) {
      const d = await fetchJson('https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' + encodeURIComponent(title) +
        '&language=tr&uselang=tr&type=item&limit=7&format=json&origin=*');
      const ids = ((d && d.search) || []).map(x => x && x.id).filter(x => /^Q\d+$/.test(x || ''));
      if (!ids.length) return '';
      const e = await fetchJson('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + ids.join('|') + '&props=claims&format=json&origin=*');
      const val = (c, p) => { try { return c[p][0].mainsnak.datavalue.value; } catch (x) { return null; } };
      for (const id of ids) {
        const c = e && e.entities && e.entities[id] && e.entities[id].claims;
        if (!c) continue;
        const imdb = val(c, 'P345');
        if (!/^tt\d+$/.test(imdb || '')) continue;
        const t = val(c, 'P577') || val(c, 'P580');
        const y = yearOf(t && t.time);
        if (year && y && !yearsMatch(year, y)) continue;
        return imdb;
      }
      return '';
    }

    function yearOf(v) {
      const m = String(v || '').match(/(\d{4})/);
      return m ? Number(m[1]) : null;
    }
    function yearsMatch(a, b) {
      return !a || !b || Math.abs(Number(a) - Number(b)) <= 1;
    }
    function normTitleLoose(s) {
      return String(s || '').replace(/\s*\([^)]*\)/g, ' ').toLowerCase().replace(/ı/g, 'i')
        .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(the|a|an) /, '');
    }
    function titleClose(a, b) {
      const x = normTitleLoose(a), y = normTitleLoose(b);
      if (!x || !y) return false;
      return x === y || (x.length >= 4 && y.indexOf(x) !== -1) || (y.length >= 4 && x.indexOf(y) !== -1);
    }

    // TMDB'den IMDb numarasıyla Türkçe konu özeti (yoksa İngilizcesi)
    async function fillDescFromTmdb(item) {
      if (!item || !/^tt\d+$/.test(item.imdbId || '')) return;
      if (!getTmdbKey()) { showToast('Konunun otomatik gelmesi için Ayarlar’a TMDB anahtarı gir'); return; }
      try {
        const pick = f => f && ((item.type === 'Dizi' ? (f.tv_results || [])[0] : (f.movie_results || [])[0]) || (f.movie_results || [])[0] || (f.tv_results || [])[0]);
        let hit = pick(await tmdbGet('/find/' + item.imdbId, { external_source: 'imdb_id', language: 'tr-TR' }));
        let text = hit && (hit.overview || '').trim();
        if (!text) {
          hit = pick(await tmdbGet('/find/' + item.imdbId, { external_source: 'imdb_id', language: 'en-US' }));
          text = hit && (hit.overview || '').trim();
        }
        if (!text || !movies.includes(item) || text === item.desc) return;
        item.desc = text;
        saveData();
        renderApp();
        if (selectedMovieId === item.id && !document.getElementById('detail-modal').classList.contains('hidden')) openDetailModal(item.id);
        showToast('📝 Konu güncellendi: ' + item.title);
      } catch (e) { /* konu gelmezse eskisi kalır */ }
    }

    // TMDB'den IMDb numarasıyla afiş (anahtar varsa)
    async function tmdbPosterByImdb(imdbId) {
      if (!getTmdbKey() || !/^tt\d+$/.test(imdbId || '')) return '';
      try {
        const f = await tmdbGet('/find/' + imdbId, { external_source: 'imdb_id' });
        const hit = f && ((f.movie_results || [])[0] || (f.tv_results || [])[0]);
        return hit && hit.poster_path ? 'https://image.tmdb.org/t/p/w342' + hit.poster_path : '';
      } catch (e) { return ''; }
    }
    // Afişi olmayan bir yapım için: dizi → TVmaze, sonra OMDb, sonra TMDB (hepsi IMDb numarasıyla birebir)
    async function findPosterByImdb(item) {
      if (!item || !item.imdbId) return '';
      if (item.type === 'Dizi') {
        const show = await tvmazeByImdb(item.imdbId, item.tvmazeId).catch(() => null);
        if (show && show.image) return show.image.medium || show.image.original || '';
      }
      if (getOmdbKey()) {
        const om = await omdbById(item.imdbId).catch(() => null);
        if (om && om.Poster && om.Poster !== 'N/A') return om.Poster;
      }
      return tmdbPosterByImdb(item.imdbId);
    }

    // Yapımın ilk yayın yılı, OMDb dışında bir kaynaktan (TMDB, yoksa Wikidata)
    async function verifiedYear(imdbId, isSeries) {
      if (!/^tt\d+$/.test(imdbId || '')) return null;
      try {
        if (getTmdbKey()) {
          const f = await tmdbGet('/find/' + imdbId, { external_source: 'imdb_id' });
          const hit = f && (isSeries ? ((f.tv_results || [])[0] || (f.movie_results || [])[0]) : ((f.movie_results || [])[0] || (f.tv_results || [])[0]));
          const y = hit && yearOf(hit.release_date || hit.first_air_date);
          if (y) return y;
        }
      } catch (e) {}
      try {
        const qid = await wikidataQidByImdb(imdbId);
        if (!qid) return null;
        const e = await fetchJson('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + qid + '&props=claims&format=json&origin=*');
        const c = e && e.entities && e.entities[qid] && e.entities[qid].claims;
        const years = ['P577', 'P580'].flatMap(p => ((c && c[p]) || []).map(x => {
          try { return yearOf(x.mainsnak.datavalue.value.time); } catch (err) { return null; }
        })).filter(Boolean);
        return years.length ? Math.min.apply(null, years) : null;   // ilk gösterim yılı
      } catch (e) { return null; }
    }

    // Aynı yapım mı? OMDb bazen yapım yılı yerine ABD'de gösterim yılını verir (Mr. Nobody 2009 → 2013 gibi);
    // bu yüzden yıl tutmazsa isim ya da süre de kontrol edilir.
    function durationMinutes(text) {
      const m = String(text || '').match(/(\d+)\s*dk/i);
      return m ? Number(m[1]) : 0;
    }
    function sameWork(item, om, myYear) {
      const oy = yearOf(om.Year);
      if (yearsMatch(myYear, oy)) return true;
      const gap = (myYear && oy) ? Math.abs(myYear - oy) : 0;
      if (titleClose(item.title, om.Title) && gap <= 5) return true;
      const myMin = durationMinutes(item.duration), omMin = parseInt(om.Runtime, 10);
      if (item.type !== 'Dizi' && myMin && omMin && Math.abs(myMin - omMin) <= 3 && gap <= 8) return true;
      return false;
    }

    // Tek bir yapımın bilgilerini kaynaklardan tazeler. keep: kullanıcının elle yazdığı, dokunulmayacak alanlar.
    async function refreshItemMeta(item, opts) {
      opts = opts || {};
      const keep = opts.keep || {};
      const hasKey = !!getOmdbKey() && !opts.noOmdb;
      const isSeries = item.type === 'Dizi';
      const omType = item.type === 'Dizi' ? 'series' : (item.type === 'Film' ? 'movie' : '');
      const clean = cleanSearchTitle(item.title);
      const myYear = Number(item.year) || extractYearFromTitle(item.title) || null;
      const out = { changes: [], flag: '', notFound: false, needKey: !hasKey && !isSeries };
      let imdbId = item.imdbId || '';
      let om = null, tv = null;

      if (hasKey) {
        if (imdbId) {
          om = await omdbById(imdbId);
          if (om && !opts.trustId && !sameWork(item, om, myYear) && !titleClose(item.title, om.Title)) {
            // Kayıttaki IMDb numarası başka bir yapıma ait olabilir: adı ve yılı tutanı ara
            const alt = await omdbFind(clean, omType, myYear);
            if (alt && alt.imdbID !== imdbId && titleClose(item.title, alt.Title) && yearsMatch(myYear, yearOf(alt.Year))) {
              om = alt;
            } else {
              out.flag = 'IMDb numarası başka bir yapımı gösteriyor: ' + om.Title + ' (' + om.Year + '). Değiştirilmedi; doğrusunu Düzenle > IMDb linki kutusuna yapıştırabilirsin.';
              om = null;
            }
          }
        } else {
          const alt = await omdbFind(clean, omType, myYear);
          if (alt && titleClose(item.title, alt.Title) && yearsMatch(myYear, yearOf(alt.Year))) om = alt;
        }
        if (om) imdbId = om.imdbID;
      }

      // İsimle bulunamadıysa (Türkçe adlı yapımlar): Wikidata'daki Türkçe adıyla IMDb numarasını bul
      if (!om && !out.flag && !imdbId) {
        const wid = await wikidataFindImdb(clean, myYear);
        if (wid) {
          if (hasKey) {
            const o = await omdbById(wid);
            if (o && yearsMatch(myYear, yearOf(o.Year))) { om = o; imdbId = wid; }
          } else if (isSeries) {
            imdbId = wid;
          }
        }
      }

      const seriesLike = isSeries || (om && om.Type === 'series');
      let tmdbTv = null;
      if (seriesLike && !out.flag) {
        if (imdbId) tv = await tvmazeByImdb(imdbId, imdbId === item.imdbId ? item.tvmazeId : null);
        if (!tv) {
          // TVmaze'de IMDb bağlantısı olmayan diziler: adı ve yılı birebir tutuyorsa kabul et.
          // TVmaze başka bir IMDb numarası gösteriyorsa bu başka bir dizidir, alınmaz.
          const s = await fetchJson('https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(clean)).catch(() => null);
          const sImdb = s && s.externals && s.externals.imdb;
          if (s && titleClose(item.title, s.name) && myYear && yearsMatch(myYear, yearOf(s.premiered)) && (!imdbId || !sImdb || sImdb === imdbId)) {
            tv = s;
            if (sImdb && !imdbId) imdbId = sImdb;
          }
        }
        if (!tv && imdbId && getTmdbKey()) {
          // Son çare TMDB (IMDb numarasıyla birebir): sezon, bölüm, bölüm süresi
          const f = await tmdbGet('/find/' + imdbId, { external_source: 'imdb_id' }).catch(() => null);
          const hit = f && (f.tv_results || [])[0];
          if (hit) tmdbTv = await tmdbGet('/tv/' + hit.id, { language: 'tr-TR' }).catch(() => null);
        }
      }
      if (!om && !tv && !tmdbTv) { out.notFound = !out.flag && (hasKey || isSeries); if (!out.needKey) { item.metaAt = Date.now(); item.metaFull = hasKey; item.metaV = META_VERSION; } return out; }

      const upd = {};
      if (imdbId && imdbId !== item.imdbId) upd.imdbId = imdbId;
      const y = om ? yearOf(om.Year) : (tv ? yearOf(tv.premiered) : yearOf(tmdbTv && tmdbTv.first_air_date));
      if (y && !keep.year && y !== Number(item.year)) {
        const myY = Number(item.year) || 0;
        // Kayıtlı yıl hiç değiştirilmez, yalnızca boş yıl doldurulur. Kaynaklar (OMDb, TMDB) çoğu zaman
        // ilk gösterim yılını değil bir ülkedeki vizyon yılını verir: Ex Machina 2014 → 2015,
        // The Fall 2006 → 2008, Memento 2000 → 2001. Listedeki yıllar IMDb'deki yıllarla aynıdır.
        if (!myY) upd.year = y;
        else if (opts.trustId) {
          // IMDb linkini sen değiştirdin: yıl yeni yapımdan gelir. Kaynaklardan erken olanı (ilk gösterim) alınır.
          const vy = await verifiedYear(imdbId, seriesLike);
          const best = vy ? Math.min(vy, y) : y;
          if (best !== myY) upd.year = best;
        }
      }
      if (om && !keep.imdb) {
        const r = parseFloat(om.imdbRating);
        if (r > 0 && r !== Number(item.imdb)) upd.imdb = r;
      }
      if (!keep.duration) {
        const omMin = om ? parseInt(om.Runtime, 10) : NaN;
        let dur = '';
        if (seriesLike) {
          const seasons = tv ? await tvmazeSeasonCount(tv.id) : (tmdbTv ? tmdbAiredSeasons(tmdbTv) : parseInt(om && om.totalSeasons, 10));
          const episodes = tv ? await tvmazeAiredEpisodes(tv.id).catch(() => 0) : (tmdbTv ? tmdbAiredEpisodes(tmdbTv) : 0);
          const mins = tv ? (tv.averageRuntime || tv.runtime) : ((tmdbTv && tmdbEpisodeMinutes(tmdbTv)) || omMin);
          dur = seriesDurationText(seasons, episodes, mins);
        } else if (omMin > 0) {
          // Saçma kısa süreleri alma (85 dk'lık film "4 dk" olmasın): kısa filmse zaten kayıtlı süre de kısadır
          const myMin = durationMinutes(item.duration);
          if (omMin >= 40 || !myMin || Math.abs(omMin - myMin) <= 10) dur = omMin + ' dk';
        }
        if (dur && dur !== item.duration) upd.duration = dur;
      }
      let newPoster = (om && om.Poster && om.Poster !== 'N/A') ? om.Poster
        : ((tv && tv.image) ? (tv.image.medium || tv.image.original || '')
          : ((tmdbTv && tmdbTv.poster_path) ? 'https://image.tmdb.org/t/p/w342' + tmdbTv.poster_path : ''));
      if (!newPoster && imdbId && (!item.poster || upd.imdbId)) newPoster = await tmdbPosterByImdb(imdbId);
      if (newPoster && newPoster !== item.poster && (!item.poster || upd.imdbId)) upd.poster = newPoster;

      if (tv && tv.id) item.tvmazeId = tv.id;
      if (om && om.Plot && om.Plot !== 'N/A') item.plotEn = String(om.Plot).slice(0, 600);
      item.metaAt = Date.now();
      item.metaFull = hasKey; // anahtarsız kontrolde IMDb puanı bakılmadı
      item.metaV = META_VERSION;
      Object.keys(upd).forEach(k => {
        out.changes.push({ field: k, from: item[k], to: upd[k] });
        item[k] = upd[k];
      });
      if (upd.imdbId || upd.poster) {
        try {
          const c = getPosterCache();
          if (c[String(item.id)]) { delete c[String(item.id)]; safeSetStorage(POSTER_CACHE_KEY, JSON.stringify(c), false); }
        } catch (e) {}
      }
      return out;
    }

    function showMissingWatchDates() {
      const box = document.getElementById('missing-dates');
      const list = movies.filter(m => m.status === 'watched' && !m.watchedAt);
      box.innerHTML = '';
      box.classList.remove('hidden');
      if (!list.length) { box.textContent = 'Hepsinin izlenme tarihi var 👍'; return; }
      const head = document.createElement('p');
      head.className = 'text-slate-400 pb-1';
      head.textContent = list.length + ' yapımın tarihi yok. Dokun, açılan pencerede "İzlediğim tarih"i seç ve Kaydet:';
      box.appendChild(head);
      list.forEach(m => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'block w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200';
        b.textContent = '• ' + m.title;
        b.onclick = () => { closeStatsModalDirect(); openDetailModal(m.id); };
        box.appendChild(b);
      });
    }

    // --- BİLGİLERİ TMDB'DEN YENİLE (Türkçe konu, afiş, oyuncular) ---
    // Önce tarar ve rapor gösterir; sen onaylamadan hiçbir şey değişmez. Yıl, ad, durum, puan,
    // not, izleme tarihi ve etiketlere dokunmaz. Uygulamadan önce yedek alır; geri alınabilir.
    const TMDB_MIG_BACKUP_KEY = 'sinelistem_pre_tmdb_backup';
    let tmdbMig = null;
    function migTitle(t) { return String(t || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); }
    async function tmdbMatchItem(m) {
      const wantTv = m.type === 'Dizi' || /sezon|bölüm/i.test(m.duration || '');
      let hit = null, kind = null, how = '';
      if (/^tt\d+$/.test(m.imdbId || '')) {
        how = 'imdb';
        const f = await tmdbGet('/find/' + m.imdbId, { external_source: 'imdb_id', language: 'tr-TR' });
        const mv = ((f && f.movie_results) || [])[0], tv = ((f && f.tv_results) || [])[0];
        if (wantTv) { hit = tv || mv; kind = tv ? 'tv' : (mv ? 'movie' : null); }
        else { hit = mv || tv; kind = mv ? 'movie' : (tv ? 'tv' : null); }
      }
      if (!hit) {
        how = 'title';
        const q = { query: migTitle(m.title), language: 'tr-TR' };
        if (m.year) q[wantTv ? 'first_air_date_year' : 'year'] = Number(m.year);
        const r = await tmdbGet('/search/' + (wantTv ? 'tv' : 'movie'), q);
        hit = ((r && r.results) || [])[0] || null;
        kind = wantTv ? 'tv' : 'movie';
      }
      if (!hit) return { m, state: 'notfound' };
      const year = yearOf(hit.release_date || hit.first_air_date);
      const typeOk = (kind === 'tv') === wantTv;
      const yearOk = !m.year || !year || Math.abs(year - Number(m.year)) <= 2;
      const name = hit.title || hit.name || '';
      const titleOk = titleClose(migTitle(m.title), name) || titleClose(migTitle(m.title), hit.original_title || hit.original_name || '');
      // IMDb numarasıyla birebir ve türü tutan: güvenli. Diğerleri senin onayını bekler.
      const state = (how === 'imdb' && typeOk) ? 'ok' : 'check';
      return { m, state, how, preselect: state === 'check' && typeOk && yearOk && titleOk, tmdbId: hit.id, kind, name, year,
        overview: String(hit.overview || '').trim(), poster: hit.poster_path ? 'https://image.tmdb.org/t/p/w500' + hit.poster_path : '' };
    }
    async function tmdbMigrationScan() {
      const st = document.getElementById('tmdb-mig-status');
      const box = document.getElementById('tmdb-mig-report');
      if (!getTmdbKey()) { st.textContent = 'Önce yukarıya TMDB anahtarını girip kaydet.'; return; }
      if (tmdbMig && tmdbMig.running) return;
      box.classList.add('hidden');
      box.innerHTML = '';
      const queue = movies.slice();
      const total = queue.length;
      tmdbMig = { running: true, rows: [] };
      let done = 0, failed = 0;
      st.textContent = 'TMDB\'de aranıyor... 0/' + total;
      const worker = async () => {
        while (queue.length) {
          const m = queue.shift();
          try { tmdbMig.rows.push(await tmdbMatchItem(m)); }
          catch (e) { failed++; tmdbMig.rows.push({ m, state: 'error', msg: e.message }); }
          done++;
          if (done % 5 === 0 || done === total) st.textContent = 'TMDB\'de aranıyor... ' + done + '/' + total;
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      tmdbMig.running = false;
      if (failed > total / 2) { st.textContent = '⛔ TMDB\'ye ulaşılamadı ya da anahtar geçersiz. Hiçbir şey değiştirilmedi.'; return; }
      st.textContent = 'Tarama bitti. Aşağıdaki raporu kontrol et; "Uygula"ya basmadan hiçbir şey değişmez.';
      renderTmdbMigReport();
    }
    function renderTmdbMigReport() {
      const box = document.getElementById('tmdb-mig-report');
      if (!box || !tmdbMig) return;
      const rows = tmdbMig.rows;
      const ok = rows.filter(r => r.state === 'ok'), check = rows.filter(r => r.state === 'check'), miss = rows.filter(r => r.state === 'notfound' || r.state === 'error');
      const withTr = rows.filter(r => (r.state === 'ok' || r.state === 'check') && r.overview).length;
      box.innerHTML = '';
      box.classList.remove('hidden');
      const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      box.appendChild(el('p', 'text-emerald-300 font-bold', '✅ ' + ok.length + ' yapım IMDb numarasıyla birebir eşleşti.'));
      if (check.length) box.appendChild(el('p', 'text-amber-300 font-bold', '❓ ' + check.length + ' yapımı kontrol et (aşağıda, işaretlediklerin güncellenir).'));
      if (miss.length) box.appendChild(el('p', 'text-slate-400 font-bold', '➖ ' + miss.length + ' yapım TMDB\'de bulunamadı; olduğu gibi kalacak.'));
      box.appendChild(el('p', 'text-slate-400', withTr + ' tanesinin TMDB\'de Türkçe konusu var. Türkçe konusu olmayanlarda mevcut konu kalır.'));
      const opt = (id, label) => { const l = el('label', 'flex items-center gap-2 text-slate-200 font-semibold'); const c = document.createElement('input'); c.type = 'checkbox'; c.id = id; c.checked = true; l.appendChild(c); l.appendChild(document.createTextNode(label)); return l; };
      box.appendChild(opt('tmdb-mig-desc', 'Konuları TMDB\'nin Türkçe konusuyla değiştir'));
      box.appendChild(opt('tmdb-mig-poster', 'Afişleri TMDB\'den al'));
      box.appendChild(el('p', 'text-slate-500', 'Yıl, ad, durum, puan, not, izleme tarihi ve etiketlerine dokunulmaz. Oyuncular yapımın TMDB kaydından gelir.'));
      // Örnek konu değişiklikleri
      const samples = ok.filter(r => r.overview && r.overview !== r.m.desc).slice(0, 3);
      if (samples.length) {
        box.appendChild(el('p', 'text-slate-300 font-bold pt-1', 'Örnek konu değişiklikleri:'));
        samples.forEach(r => {
          const d = el('div', 'rounded-lg border border-slate-800 p-2 space-y-0.5');
          d.appendChild(el('p', 'text-slate-200 font-bold', r.m.title));
          d.appendChild(el('p', 'text-slate-500', 'Şimdiki: ' + String(r.m.desc || '—').slice(0, 140) + (String(r.m.desc || '').length > 140 ? '…' : '')));
          d.appendChild(el('p', 'text-emerald-200', 'TMDB: ' + r.overview.slice(0, 140) + (r.overview.length > 140 ? '…' : '')));
          box.appendChild(d);
        });
      }
      if (check.length) {
        box.appendChild(el('p', 'text-amber-300 font-bold pt-1', 'Kontrol etmen gerekenler:'));
        check.forEach(r => {
          const l = el('label', 'flex items-start gap-2 rounded-lg border border-slate-800 p-2');
          const c = document.createElement('input'); c.type = 'checkbox'; c.dataset.uid = r.m.uid; c.className = 'tmdb-mig-pick mt-0.5'; c.checked = !!r.preselect;
          const t = el('div', 'min-w-0');
          t.appendChild(el('p', 'text-slate-200 font-semibold', 'Listende: ' + r.m.title + (r.m.year ? ' (' + r.m.year + ')' : '') + ' · ' + r.m.type));
          t.appendChild(el('p', 'text-slate-400', 'TMDB: ' + r.name + (r.year ? ' (' + r.year + ')' : '') + ' · ' + (r.kind === 'tv' ? 'Dizi' : 'Film') + (r.how === 'title' ? ' · adıyla bulundu' : ' · türü farklı')));
          l.appendChild(c); l.appendChild(t);
          box.appendChild(l);
        });
      }
      if (miss.length) box.appendChild(el('p', 'text-slate-500 pt-1', 'Bulunamayanlar: ' + miss.map(r => r.m.title).join(', ')));
      const bar = el('div', 'flex gap-2 pt-2');
      const go = el('button', 'flex-1 py-2 rounded-lg bg-emerald-500 text-slate-950 font-bold', 'Uygula');
      go.type = 'button'; go.onclick = tmdbMigrationApply;
      const no = el('button', 'flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold', 'Vazgeç');
      no.type = 'button'; no.onclick = () => { box.classList.add('hidden'); box.innerHTML = ''; tmdbMig = null; document.getElementById('tmdb-mig-status').textContent = 'Vazgeçildi, hiçbir şey değişmedi.'; };
      bar.appendChild(go); bar.appendChild(no);
      box.appendChild(bar);
    }
    function tmdbMigrationApply() {
      if (!tmdbMig) return;
      const useDesc = !!(document.getElementById('tmdb-mig-desc') || {}).checked;
      const usePoster = !!(document.getElementById('tmdb-mig-poster') || {}).checked;
      const picked = new Set(Array.from(document.querySelectorAll('.tmdb-mig-pick')).filter(c => c.checked).map(c => c.dataset.uid));
      const accepted = tmdbMig.rows.filter(r => r.state === 'ok' || (r.state === 'check' && picked.has(r.m.uid)));
      if (!accepted.length) { document.getElementById('tmdb-mig-status').textContent = 'Uygulanacak yapım seçilmedi.'; return; }
      // Yedek: hem dosya olarak hem bu cihazda (geri al için)
      try { exportData(); } catch (e) {}
      const backup = [];
      accepted.forEach(r => {
        const m = movies.find(x => x.uid === r.m.uid);
        if (!m) return;
        backup.push({ uid: m.uid, desc: m.desc, poster: m.poster, tmdbId: m.tmdbId || null, tmdbType: m.tmdbType || null,
          newDesc: (useDesc && r.overview) ? r.overview : m.desc, newPoster: (usePoster && r.poster) ? r.poster : m.poster });
      });
      if (!safeSetStorage(TMDB_MIG_BACKUP_KEY, JSON.stringify({ at: Date.now(), items: backup }), true)) {
        document.getElementById('tmdb-mig-status').textContent = '⛔ Geri alma yedeği kaydedilemedi (cihazda yer yok). Hiçbir şey değiştirilmedi.';
        return;
      }
      let n = 0;
      accepted.forEach(r => {
        const m = movies.find(x => x.uid === r.m.uid);
        if (!m) return;
        m.tmdbId = r.tmdbId;
        m.tmdbType = r.kind;
        if (useDesc && r.overview) m.desc = r.overview;
        if (usePoster && r.poster) m.poster = r.poster;
        n++;
      });
      // Eski kaynaklardan önbelleğe alınmış oyuncular yerine TMDB'dekiler gelsin
      try { localStorage.removeItem(POSTER_CACHE_KEY); } catch (e) {}
      saveData();
      renderApp();
      tmdbMig = null;
      const box = document.getElementById('tmdb-mig-report');
      box.innerHTML = '';
      box.classList.add('hidden');
      document.getElementById('tmdb-mig-status').textContent = '✅ ' + n + ' yapımın bilgileri TMDB\'den yenilendi. Yedek dosyası indirildi.';
      updateTmdbUndoButton();
    }
    function updateTmdbUndoButton() {
      const b = document.getElementById('tmdb-mig-undo');
      if (!b) return;
      let has = false;
      try { has = !!localStorage.getItem(TMDB_MIG_BACKUP_KEY); } catch (e) {}
      b.classList.toggle('hidden', !has);
    }
    function tmdbMigrationUndo() {
      let bk = null;
      try { bk = JSON.parse(localStorage.getItem(TMDB_MIG_BACKUP_KEY) || 'null'); } catch (e) {}
      if (!bk || !Array.isArray(bk.items)) return;
      if (!confirm('TMDB yenilemesinden önceki konu ve afişlere dönülsün mü? (Durum, puan ve notların etkilenmez.)')) return;
      const by = new Map(bk.items.map(x => [x.uid, x]));
      movies.forEach(m => {
        const b = by.get(m.uid);
        if (!b) return;
        // Yenilemeden sonra elle değiştirdiğin konu / afiş korunur
        if (!('newDesc' in b) || m.desc === b.newDesc) m.desc = b.desc;
        if (!('newPoster' in b) || m.poster === b.newPoster) m.poster = b.poster;
        if (b.tmdbId) { m.tmdbId = b.tmdbId; m.tmdbType = b.tmdbType; } else { delete m.tmdbId; delete m.tmdbType; }
      });
      try { localStorage.removeItem(TMDB_MIG_BACKUP_KEY); localStorage.removeItem(POSTER_CACHE_KEY); } catch (e) {}
      saveData();
      renderApp();
      document.getElementById('tmdb-mig-status').textContent = '↩️ Eski konu ve afişlere dönüldü.';
      updateTmdbUndoButton();
    }

    // --- İKİ KEZ EKLENENLER ---
    // Aynı IMDb numarasına sahip kayıtlar aynı yapımdır (biri Türkçe, biri İngilizce adla eklenmiş olabilir)
    function findDuplicateGroups() {
      const by = new Map();
      movies.forEach(m => {
        if (!/^tt\d+$/.test(m.imdbId || '')) return;
        if (!by.has(m.imdbId)) by.set(m.imdbId, []);
        by.get(m.imdbId).push(m);
      });
      return Array.from(by.values()).filter(g => g.length > 1);
    }
    function updateDuplicateButton() {
      const btn = document.getElementById('dupes-btn');
      if (!btn) return;
      const n = findDuplicateGroups().length;
      btn.textContent = n ? `🔁 İki Kez Eklenenler (${n})` : '🔁 İki Kez Eklenenler';
      btn.classList.toggle('text-amber-200', !!n);
      btn.classList.toggle('border-amber-500/50', !!n);
    }
    const STATUS_RANK = { watched: 4, dropped: 3, to_watch: 2, past: 1 };
    // keep'e diğerlerinin izleme bilgilerini aktarır, diğerlerini siler
    function mergeDuplicatesInto(keepId, opts) {
      opts = opts || {};
      const keep = movies.find(m => m.id === keepId);
      if (!keep) return;
      const others = movies.filter(m => m.id !== keepId && m.imdbId === keep.imdbId);
      if (!others.length) return;
      if (!confirm(`"${keep.title}" kalacak; ${others.map(o => '"' + o.title + '"').join(', ')} silinecek.\n\nPuan, not, izleme tarihi ve favori bilgileri kalan kayda aktarılır. Devam edilsin mi?`)) return;
      others.forEach(o => {
        if ((STATUS_RANK[o.status] || 0) > (STATUS_RANK[keep.status] || 0)) {
          keep.status = o.status;
          if (o.droppedTime) keep.droppedTime = o.droppedTime;
        }
        if (Number(o.rating) > Number(keep.rating || 0)) keep.rating = o.rating;
        if (o.watchedAt && (!keep.watchedAt || o.watchedAt < keep.watchedAt)) keep.watchedAt = o.watchedAt;
        if (o.favorite) keep.favorite = true;
        if (o.pinned) keep.pinned = true;
        const notes = [keep.userNote, o.userNote].map(x => String(x || '').trim()).filter(Boolean);
        keep.userNote = Array.from(new Set(notes)).join('\n');
        (o.tags || []).forEach(t => { if (!(keep.tags || []).includes(t)) keep.tags = (keep.tags || []).concat(t); });
        addTombstone(o);
        try { const pc = getPosterCache(); if (pc[String(o.id)]) { delete pc[String(o.id)]; safeSetStorage(POSTER_CACHE_KEY, JSON.stringify(pc), false); } } catch (e) {}
      });
      const gone = new Set(others.map(o => o.id));
      movies = movies.filter(m => !gone.has(m.id));
      keep.ts = Date.now() + 1;
      saveData();
      renderApp();
      showDuplicates();
      showToast('🔁 Birleştirildi: ' + keep.title);
      // İki kayıttan birinin konusu yanlış olabilir: doğru konuyu yeniden al
      if (!opts.keepDesc) fillDescFromTmdb(keep);
    }
    function showDuplicates() {
      const box = document.getElementById('dupes-box');
      if (!box) return;
      updateDuplicateButton();
      const groups = findDuplicateGroups();
      box.innerHTML = '';
      box.classList.remove('hidden');
      if (!groups.length) { box.textContent = 'İki kez eklenmiş yapım yok 👍'; return; }
      const head = document.createElement('p');
      head.className = 'text-slate-400 pb-1';
      head.textContent = 'Aynı IMDb kaydına bağlı yapımlar. Hangi adla kalmasını istiyorsan onun düğmesine bas; diğeri silinir, puan ve notları kalan kayda aktarılır:';
      box.appendChild(head);
      const label = { watched: 'izlendi', dropped: 'yarım', to_watch: 'izlenecek', past: 'daha önce' };
      groups.forEach(g => {
        const wrap = document.createElement('div');
        wrap.className = 'rounded-lg border border-slate-800 p-2 space-y-1';
        const t = document.createElement('p');
        t.className = 'text-slate-300 font-bold';
        t.textContent = g.map(m => m.title).join('  =  ');
        wrap.appendChild(t);
        g.forEach(m => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'block w-full text-left px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200';
          b.textContent = '✓ "' + m.title + '" kalsın (' + (label[m.status] || m.status) + (m.rating ? ', ⭐' + m.rating : '') + ')';
          b.onclick = () => mergeDuplicatesInto(m.id);
          wrap.appendChild(b);
        });
        box.appendChild(wrap);
      });
    }

    // --- TMDB: listende olmayan benzer yapımlar ---
    const TMDB_KEY_STORE = 'sinelistem_tmdb_key';
    const tmdbRecCache = new Map();
    function getTmdbKey() {
      try { return (localStorage.getItem(TMDB_KEY_STORE) || '').trim(); } catch (e) { return ''; }
    }
    function renderTmdbKey() {
      const el = document.getElementById('tmdb-key');
      if (el) el.value = getTmdbKey();
    }
    function saveTmdbKey() {
      const el = document.getElementById('tmdb-key');
      const v = el ? el.value.trim() : '';
      if (v) safeSetStorage(TMDB_KEY_STORE, v, true);
      else { try { localStorage.removeItem(TMDB_KEY_STORE); } catch (e) {} }
      tmdbRecCache.clear();
      showToast(v ? '🔑 TMDB anahtarı kaydedildi' : 'TMDB anahtarı silindi');
    }
    async function tmdbGet(path, params, retried) {
      const key = getTmdbKey();
      if (!key) return null;
      const qs = new URLSearchParams(Object.assign({ api_key: key }, params || {}));
      const r = await fetch('https://api.themoviedb.org/3' + path + '?' + qs.toString());
      if (r.status === 401) throw new Error('TMDB anahtarı geçersiz; Ayarlar’dan kontrol et');
      if (r.status === 404) return null;
      if (r.status === 429 && !retried) { await sleep(1500); return tmdbGet(path, params, true); }
      if (!r.ok) throw new Error('TMDB yanıtı: ' + r.status);
      return r.json();
    }
    // TMDB tür adlarını listendeki etiketlere benzet
    function tmdbGenreTags(genres) {
      const out = [];
      const add = t => { if (t && !out.includes(t)) out.push(t); };
      (genres || []).forEach(g => {
        const n = String((g && g.name) || '');
        if (!n) return;
        if (/bilim/i.test(n)) { add('Bilim Kurgu'); if (/fantazi|fantastik/i.test(n)) add('Fantastik'); return; }
        if (/&/.test(n)) { n.split('&').map(x => x.trim()).forEach(x => add(x === 'Politik' ? '' : x)); return; }
        add(n);
      });
      return out.filter(Boolean);
    }
    // Sadece yayına girmiş sezonlar (duyurulmuş gelecek sezonlar ve "özel bölümler" sayılmaz)
    function tmdbAiredSeasons(tv) {
      if (!tv) return 0;
      const today = new Date().toISOString().slice(0, 10);
      const aired = (tv.seasons || []).filter(x => x && x.season_number > 0 && x.air_date && x.air_date <= today).length;
      return aired || tv.number_of_seasons || 0;
    }
    function tmdbAiredEpisodes(tv) {
      if (!tv) return 0;
      const last = tv.last_episode_to_air;
      if (last && last.season_number > 0 && last.episode_number > 0) {
        let n = 0;
        (tv.seasons || []).forEach(x => { if (x && x.season_number > 0 && x.season_number < last.season_number) n += x.episode_count || 0; });
        return n + last.episode_number;
      }
      return 0;
    }
    function tmdbEpisodeMinutes(tv) {
      if (!tv) return 0;
      if (Array.isArray(tv.episode_run_time) && tv.episode_run_time[0]) return tv.episode_run_time[0];
      const last = tv.last_episode_to_air;
      return (last && last.runtime) || 0;
    }
    function isInMyList(rec) {
      const t = normTitleLoose(rec.title), o = normTitleLoose(rec.orig);
      return movies.some(m => {
        const mt = normTitleLoose(m.title);
        if (mt !== t && mt !== o) return false;
        return yearsMatch(Number(m.year) || extractYearFromTitle(m.title), rec.year);
      });
    }
    // Öneriler: TMDB'nin hazır "öneriler" listesi az bilinen yapımlarda gelişigüzel olabildiği için
    // adaylar konu anahtar kelimeleri ve türe göre puanlanır; ortak noktası olmayanlar gösterilmez.
    async function fetchTmdbRecs(imdbId) {
      if (tmdbRecCache.has(imdbId)) return tmdbRecCache.get(imdbId);
      const f = await tmdbGet('/find/' + encodeURIComponent(imdbId), { external_source: 'imdb_id' });
      const mv = f && (f.movie_results || [])[0], tv = f && (f.tv_results || [])[0];
      const hit = mv ? { kind: 'movie', id: mv.id } : (tv ? { kind: 'tv', id: tv.id } : null);
      if (!hit) { tmdbRecCache.set(imdbId, []); return []; }
      const kind = hit.kind;
      const src = await tmdbGet('/' + kind + '/' + hit.id, { language: 'en-US', append_to_response: 'keywords,recommendations,similar' });
      if (!src) { tmdbRecCache.set(imdbId, []); return []; }
      const kwOf = d => (d && (d.keywords || d.results)) || [];
      const srcGenres = new Set((src.genres || []).map(g => g.id));
      const srcKw = new Map(kwOf(src.keywords).map(k => [k.id, k.name]));
      const pool = new Map();
      const add = (x, tag) => {
        if (!x || !x.id || x.id === hit.id || x.adult) return;
        const p = pool.get(x.id) || { raw: x, tags: new Set() };
        p.tags.add(tag);
        pool.set(x.id, p);
      };
      ((src.recommendations && src.recommendations.results) || []).forEach(x => add(x, 'rec'));
      ((src.similar && src.similar.results) || []).forEach(x => add(x, 'sim'));
      const minVotes = kind === 'movie' ? 150 : 50;
      if (srcKw.size && srcGenres.size) {
        // Aynı türlerde olup en az bir konu anahtar kelimesini paylaşan, bilinen yapımlar
        const g = [...srcGenres].filter(id => id !== 18 || srcGenres.size === 1).join(',');
        const d = await tmdbGet('/discover/' + kind, {
          with_genres: g, with_keywords: [...srcKw.keys()].slice(0, 25).join('|'),
          sort_by: 'vote_count.desc', 'vote_count.gte': minVotes, include_adult: 'false', language: 'en-US'
        });
        ((d && d.results) || []).forEach(x => add(x, 'kw'));
      }
      const jaccard = ids => {
        const set = new Set(ids || []);
        if (!set.size || !srcGenres.size) return 0;
        let inter = 0; set.forEach(id => { if (srcGenres.has(id)) inter++; });
        return inter / (set.size + srcGenres.size - inter);
      };
      let cands = [...pool.values()].filter(p => (p.raw.vote_count || 0) >= minVotes && (p.raw.vote_average || 0) >= 6)
        .map(p => {
          const jac = jaccard(p.raw.genre_ids);
          const pre = 4 * jac + (p.tags.has('rec') ? 1.5 : 0) + (p.tags.has('sim') ? 0.5 : 0) + (p.tags.has('kw') ? 1.5 : 0) + 0.3 * ((p.raw.vote_average || 6) - 6);
          return { p: p, jac: jac, pre: pre };
        })
        .filter(c => c.jac > 0)
        .sort((a, b) => b.pre - a.pre)
        .slice(0, 16);
      // En iyi adayların anahtar kelimelerini al, ortaklarını say
      const queue = cands.slice();
      const worker = async () => {
        while (queue.length) {
          const c = queue.shift();
          try {
            const k = await tmdbGet('/' + kind + '/' + c.p.raw.id + '/keywords');
            c.shared = kwOf(k).filter(x => srcKw.has(x.id)).map(x => x.name);
          } catch (e) { c.shared = []; }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      const recs = cands
        .map(c => Object.assign(c, { score: c.pre + 2.5 * (c.shared || []).length }))
        .filter(c => (c.shared || []).length >= 1 || (c.jac >= 0.66 && c.p.tags.has('rec')))
        .sort((a, b) => b.score - a.score)
        .map(c => {
          const x = c.p.raw;
          return {
            kind: kind, tmdbId: x.id,
            title: x.title || x.name || '', orig: x.original_title || x.original_name || '', lang: x.original_language || '',
            year: yearOf(x.release_date || x.first_air_date), vote: Number(x.vote_average) || 0,
            poster: x.poster_path ? 'https://image.tmdb.org/t/p/w185' + x.poster_path : '',
            why: (c.shared || []).slice(0, 2)
          };
        })
        .filter(x => x.title);
      tmdbRecCache.set(imdbId, recs);
      return recs;
    }
    async function loadTmdbRecs(item) {
      const wrap = document.getElementById('modal-tmdb-wrap');
      const list = document.getElementById('modal-tmdb-list');
      const status = document.getElementById('modal-tmdb-status');
      if (!wrap || !list || !status) return;
      list.innerHTML = '';
      if (!getTmdbKey() || !item.imdbId) { wrap.classList.add('hidden'); return; }
      wrap.classList.remove('hidden');
      status.textContent = 'Yükleniyor...';
      const forId = item.id;
      try {
        const recs = await fetchTmdbRecs(item.imdbId);
        if (selectedMovieId !== forId) return;
        const fresh = recs.filter(x => !isInMyList(x)).slice(0, 10);
        status.textContent = fresh.length ? 'Konusu ve türü benzeyenler. Eklemek için + Ekle’ye dokun.' : 'Konusu yeterince benzeyen yeni bir yapım bulunamadı.';
        fresh.forEach(rec => {
          const shown = (rec.lang === 'tr' && rec.orig) ? rec.orig : rec.title;
          const card = document.createElement('div');
          card.className = 'shrink-0 w-28 space-y-1';
          const link = document.createElement('a');
          link.href = 'https://www.themoviedb.org/' + rec.kind + '/' + Number(rec.tmdbId);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.className = 'block';
          if (rec.poster) {
            const img = document.createElement('img');
            img.src = rec.poster;
            img.alt = shown;
            img.loading = 'lazy';
            img.className = 'w-28 h-40 object-cover rounded-xl border border-slate-800 bg-slate-900';
            img.onerror = () => {
              const ph = document.createElement('div');
              ph.className = 'w-28 h-40 rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center text-2xl';
              ph.textContent = rec.kind === 'tv' ? '📺' : '🎬';
              img.replaceWith(ph);
            };
            link.appendChild(img);
          } else {
            const ph = document.createElement('div');
            ph.className = 'w-28 h-40 rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center text-2xl';
            ph.textContent = rec.kind === 'tv' ? '📺' : '🎬';
            link.appendChild(ph);
          }
          const t = document.createElement('p');
          t.className = 'text-[11px] font-bold text-slate-100 leading-tight line-clamp-2';
          t.textContent = shown;
          const meta = document.createElement('p');
          meta.className = 'text-[10px] text-slate-400';
          meta.textContent = (rec.kind === 'tv' ? 'Dizi' : 'Film') + (rec.year ? ' • ' + rec.year : '') + (rec.vote ? ' • ★ ' + rec.vote.toFixed(1) : '');
          const why = document.createElement('p');
          why.className = 'text-[10px] text-slate-500 truncate';
          why.textContent = rec.why && rec.why.length ? 'Ortak: ' + rec.why.join(', ') : 'Benzer tür';
          why.title = why.textContent;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'w-full py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-[11px] font-bold border border-indigo-500/30 transition';
          btn.textContent = '+ Ekle';
          btn.setAttribute('aria-label', shown + ' yapımını İzleyeceklerim’e ekle');
          btn.onclick = () => addFromTmdb(rec, btn);
          card.append(link, t, meta, why, btn);
          list.appendChild(card);
        });
      } catch (e) {
        if (selectedMovieId === forId) status.textContent = 'Öneriler alınamadı: ' + e.message;
      }
    }
    async function addFromTmdb(rec, btn) {
      btn.disabled = true;
      btn.textContent = '...';
      try {
        const path = '/' + rec.kind + '/' + Number(rec.tmdbId);
        const [tr, ext] = await Promise.all([tmdbGet(path, { language: 'tr-TR' }), tmdbGet(path + '/external_ids')]);
        const isTv = rec.kind === 'tv';
        const isDoc = ((tr && tr.genres) || []).some(g => g && g.id === 99);
        const type = isDoc ? 'Belgesel' : (isTv ? 'Dizi' : 'Film');
        const title = (rec.lang === 'tr' && rec.orig) ? rec.orig : rec.title;
        if (movies.some(m => legacyMovieKey(m) === legacyMovieKey({ title: title, type: type }))) {
          btn.textContent = '✓ Listende';
          showToast('Bu yapım zaten listende');
          return;
        }
        let duration = '';
        if (isTv) {
          const s = tmdbAiredSeasons(tr);
          const ep = tmdbEpisodeMinutes(tr);
          duration = seriesDurationText(s, tmdbAiredEpisodes(tr), ep);
        } else if (tr && tr.runtime) {
          duration = tr.runtime + ' dk';
        }
        const tags = tmdbGenreTags(tr && tr.genres);
        if (type === 'Belgesel' && !tags.includes('Belgesel')) tags.push('Belgesel');
        const newMovie = {
          id: nextCustomId(),
          title: title,
          type: type,
          year: rec.year || null,
          duration: duration,
          imdb: null,
          genre: tags.join(', ') || 'Genel',
          tags: tags,
          desc: (tr && tr.overview) || '',
          status: 'to_watch',
          rating: null,
          userNote: '',
          droppedTime: '',
          favorite: false,
          ts: Date.now()
        };
        if (ext && /^tt\d+$/.test(ext.imdb_id || '')) newMovie.imdbId = ext.imdb_id;
        if (rec.poster) newMovie.poster = rec.poster.replace('/w185/', '/w342/');
        removeTombstone(newMovie);
        movies.unshift(newMovie);
        saveData();
        renderApp();
        btn.textContent = '✓ Eklendi';
        showToast('➕ ' + title + ' İzleyeceklerim’e eklendi');
        // IMDb puanı ve kesin süre OMDb'den (IMDb numarasıyla birebir)
        if (newMovie.imdbId && (getOmdbKey() || isTv)) autoFillMeta(newMovie, { year: !!newMovie.year }, true);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '+ Ekle';
        showToast('Eklenemedi: ' + e.message);
      }
    }

    // --- EKLERKEN ARAYIP SEÇME: yazarken eşleşen yapımlar listelenir, seçilen yapımın bilgileri forma dolar ---
    let addSuggestTimer = null, addSuggestSeq = 0, addPick = null;
    const OMDB_GENRE_TR = { 'Drama': 'Dram', 'Thriller': 'Gerilim', 'Sci-Fi': 'Bilim Kurgu', 'Mystery': 'Gizem', 'Crime': 'Suç',
      'Horror': 'Korku', 'Action': 'Aksiyon', 'Comedy': 'Komedi', 'Romance': 'Romantik', 'Adventure': 'Macera', 'Fantasy': 'Fantastik',
      'Biography': 'Biyografi', 'Family': 'Aile', 'Documentary': 'Belgesel', 'Music': 'Müzikal', 'Musical': 'Müzikal', 'War': 'Savaş',
      'Sport': 'Spor', 'History': 'Tarih', 'Western': 'Western', 'Animation': 'Animasyon' };

    function resetAddSuggest(adding) {
      addPick = null;
      clearTimeout(addSuggestTimer);
      addSuggestSeq++;
      hideAddSuggest();
      document.getElementById('add-picked').classList.add('hidden');
      const hint = document.getElementById('add-suggest-hint');
      if (!adding) { hint.textContent = ''; return; }
      hint.textContent = (getTmdbKey() || getOmdbKey())
        ? 'Yazmaya başla, listeden doğru yapımı seç: bilgiler otomatik dolar.'
        : 'Otomatik bilgi için Ayarlar > Yapım Bilgileri’ne TMDB ya da OMDb anahtarı gir.';
    }
    function hideAddSuggest() {
      const box = document.getElementById('add-suggest');
      if (box) box.classList.add('hidden');
    }
    function clearAddPick(clearLink) {
      if (clearLink && addPick) {
        const link = document.getElementById('new-imdbid');
        if (link.value.indexOf(addPick.imdbId || '#') !== -1) link.value = '';
      }
      addPick = null;
      document.getElementById('add-picked').classList.add('hidden');
    }
    function onAddTitleInput() {
      if (editingMovieId) return;
      const q = document.getElementById('new-title').value.trim();
      if (addPick && q !== addPick.title) clearAddPick(true);
      clearTimeout(addSuggestTimer);
      if (q.length < 2 || (!getTmdbKey() && !getOmdbKey())) { addSuggestSeq++; hideAddSuggest(); return; }
      addSuggestTimer = setTimeout(() => runAddSuggest(q), 350);
    }
    async function runAddSuggest(q) {
      const seq = ++addSuggestSeq;
      const box = document.getElementById('add-suggest');
      box.innerHTML = '';
      box.classList.remove('hidden');
      const note = document.createElement('p');
      note.className = 'p-2.5 text-[11px] text-slate-400';
      note.textContent = 'Aranıyor...';
      box.appendChild(note);
      let items = [];
      try {
        if (getTmdbKey()) {
          const r = await tmdbGet('/search/multi', { query: q, language: 'tr-TR', include_adult: 'false', page: 1 });
          items = ((r && r.results) || []).filter(x => x.media_type === 'movie' || x.media_type === 'tv').slice(0, 8).map(x => ({
            src: 'tmdb', kind: x.media_type, id: x.id, title: x.title || x.name || '', orig: x.original_title || x.original_name || '',
            lang: x.original_language || '', year: yearOf(x.release_date || x.first_air_date), vote: Number(x.vote_average) || 0,
            poster: x.poster_path ? 'https://image.tmdb.org/t/p/w92' + x.poster_path : ''
          }));
        } else {
          const r = await omdbCall('s=' + encodeURIComponent(q));
          items = ((r && r.Search) || []).filter(x => x.Type === 'movie' || x.Type === 'series').slice(0, 8).map(x => ({
            src: 'omdb', kind: x.Type === 'series' ? 'tv' : 'movie', imdbId: x.imdbID, title: x.Title, orig: x.Title, lang: '',
            year: yearOf(x.Year), vote: 0, poster: (x.Poster && x.Poster !== 'N/A') ? x.Poster : ''
          }));
        }
      } catch (e) {
        if (seq === addSuggestSeq) note.textContent = 'Arama yapılamadı: ' + e.message;
        return;
      }
      if (seq !== addSuggestSeq) return;
      box.innerHTML = '';
      if (!items.length) {
        note.textContent = 'Eşleşen yapım bulunamadı. Adı farklı yazmayı (örneğin İngilizce adını) dene ya da bilgileri elle gir.';
        box.appendChild(note);
        return;
      }
      items.forEach(it => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'w-full flex items-center gap-2.5 p-2 text-left hover:bg-slate-800 transition';
        const pic = document.createElement(it.poster ? 'img' : 'div');
        pic.className = 'w-8 h-12 rounded-md bg-slate-950 object-cover shrink-0 flex items-center justify-center text-sm';
        if (it.poster) { pic.src = it.poster; pic.alt = ''; pic.loading = 'lazy'; } else { pic.textContent = it.kind === 'tv' ? '📺' : '🎬'; }
        const txt = document.createElement('div');
        txt.className = 'min-w-0 flex-1';
        const t = document.createElement('p');
        t.className = 'text-xs font-bold text-white truncate';
        t.textContent = it.title + (it.year ? ' (' + it.year + ')' : '');
        const sub = document.createElement('p');
        sub.className = 'text-[10px] text-slate-400 truncate';
        const inList = isInMyList(it);
        sub.textContent = [it.kind === 'tv' ? 'Dizi' : 'Film', (it.orig && it.orig !== it.title) ? it.orig : '', it.vote ? '★ ' + it.vote.toFixed(1) : '', inList ? '✓ Listende' : '']
          .filter(Boolean).join(' • ');
        txt.append(t, sub);
        row.append(pic, txt);
        row.addEventListener('pointerdown', ev => { ev.preventDefault(); pickAddSuggestion(it); });
        row.addEventListener('click', () => pickAddSuggestion(it));
        box.appendChild(row);
      });
    }
    async function pickAddSuggestion(it) {
      if (addPick && addPick.key === it.src + it.kind + (it.id || it.imdbId)) return;
      addSuggestSeq++;
      hideAddSuggest();
      const picked = document.getElementById('add-picked');
      const pText = document.getElementById('add-picked-text');
      const pSub = document.getElementById('add-picked-sub');
      const pImg = document.getElementById('add-picked-poster');
      picked.classList.remove('hidden');
      pImg.src = it.poster || '';
      pText.textContent = '⏳ ' + it.title + (it.year ? ' (' + it.year + ')' : '');
      pSub.textContent = 'Bilgiler alınıyor...';
      const key = it.src + it.kind + (it.id || it.imdbId);
      addPick = { key: key, title: '', imdbId: '', poster: '' };
      try {
        const d = { title: it.title, type: it.kind === 'tv' ? 'Dizi' : 'Film', year: it.year || '', duration: '', imdb: '', tags: [], desc: '', imdbId: it.imdbId || '', poster: '' };
        if (it.src === 'tmdb') {
          const path = '/' + it.kind + '/' + Number(it.id);
          const [tr, en, ext] = await Promise.all([tmdbGet(path, { language: 'tr-TR' }), tmdbGet(path, { language: 'en-US' }), tmdbGet(path + '/external_ids')]);
          const isTv = it.kind === 'tv';
          if (((tr && tr.genres) || []).some(g => g && g.id === 99)) d.type = 'Belgesel';
          // Listendeki adlandırmayla uyumlu: Türk yapımları orijinal, diğerleri İngilizce adıyla
          d.title = (it.lang === 'tr' && it.orig) ? it.orig : ((en && (en.title || en.name)) || it.title);
          if (isTv) {
            const s = tmdbAiredSeasons(tr);
            const ep = tmdbEpisodeMinutes(tr);
            d.duration = seriesDurationText(s, tmdbAiredEpisodes(tr), ep);
          } else if (tr && tr.runtime) {
            d.duration = tr.runtime + ' dk';
          }
          d.tags = tmdbGenreTags(tr && tr.genres);
          d.desc = (tr && tr.overview) || (en && en.overview) || '';
          if (ext && /^tt\d+$/.test(ext.imdb_id || '')) d.imdbId = ext.imdb_id;
          const pp = (tr && tr.poster_path) || (en && en.poster_path);
          d.poster = pp ? 'https://image.tmdb.org/t/p/w342' + pp : '';
        }
        // IMDb puanı (ve TMDB'de eksikse süre/afiş) OMDb'den, IMDb numarasıyla birebir
        if (d.imdbId && getOmdbKey()) {
          const om = await omdbById(d.imdbId).catch(() => null);
          if (om) {
            const r = parseFloat(om.imdbRating);
            if (r > 0) d.imdb = r;
            if (!d.year) d.year = yearOf(om.Year) || '';
            const mins = parseInt(om.Runtime, 10);
            if (!d.duration && mins > 0) d.duration = (d.type === 'Dizi' && om.totalSeasons ? om.totalSeasons + ' sezon · ' : '') + mins + ' dk';
            if (!d.poster && om.Poster && om.Poster !== 'N/A') d.poster = om.Poster;
            if (!d.tags.length && om.Genre) {
              d.tags = String(om.Genre).split(',').map(g => OMDB_GENRE_TR[g.trim()] || g.trim()).filter(Boolean);
              if (d.tags.includes('Belgesel')) d.type = 'Belgesel';
            }
            if (!d.desc && om.Plot && om.Plot !== 'N/A') d.desc = om.Plot;
            if (it.src === 'omdb') d.title = om.Title || d.title;
          }
        }
        if (addPick.key !== key) return; // bu arada başka bir seçim yapıldı
        if (d.type === 'Belgesel' && !d.tags.includes('Belgesel')) d.tags.push('Belgesel');
        document.getElementById('new-title').value = d.title;
        document.getElementById('new-type').value = d.type;
        document.getElementById('new-year').value = d.year || '';
        document.getElementById('new-duration').value = d.duration || '';
        document.getElementById('new-imdb').value = d.imdb || '';
        document.getElementById('new-imdbid').value = d.imdbId ? 'https://www.imdb.com/title/' + d.imdbId + '/' : '';
        document.getElementById('new-genre').value = d.tags.join(', ');
        document.getElementById('new-desc').value = d.desc;
        addPick = { key: key, title: d.title, imdbId: d.imdbId, poster: d.poster, tmdbId: it.src === 'tmdb' ? Number(it.id) : null, tmdbType: it.kind === 'tv' ? 'tv' : 'movie' };
        pImg.src = d.poster || it.poster || '';
        pText.textContent = '✓ ' + d.title + (d.year ? ' (' + d.year + ')' : '') + ' seçildi';
        const dup = (d.imdbId && movies.find(m => m.imdbId === d.imdbId)) || (isInMyList({ title: d.title, orig: it.orig, year: d.year }) ? { title: d.title } : null);
        pSub.textContent = dup
          ? '⚠️ Bu yapım zaten listende.'
          : 'Bilgiler dolduruldu. Kontrol edip "Listeye Ekle"ye bas.' + (d.imdbId ? '' : ' (IMDb numarası bulunamadı)');
      } catch (e) {
        if (addPick && addPick.key === key) {
          pText.textContent = it.title;
          pSub.textContent = 'Bilgiler alınamadı: ' + e.message;
        }
      }
    }

    // Yeni eklenen ya da adı değişen yapımın bilgilerini otomatik doldurur
    async function autoFillMeta(item, keep, trustId) {
      try {
        let res, omdbDown = false;
        try {
          res = await refreshItemMeta(item, { keep: keep || {}, trustId: !!trustId });
        } catch (e) {
          if (!e.fatal) throw e;
          // OMDb hakkı dolu: diziler TVmaze'den, afiş TMDB'den yine de gelsin
          omdbDown = true;
          res = await refreshItemMeta(item, { keep: keep || {}, trustId: !!trustId, noOmdb: true });
        }
        if (!movies.includes(item)) return;
        if (omdbDown) setTimeout(() => showToast('ℹ️ OMDb hakkı dolu: IMDb puanı hak yenilenince Ayarlar > Bilgileri Güncelle ile gelir'), 2600);
        if (res.changes.length) {
          saveData();
          renderApp();
          if (selectedMovieId === item.id && !document.getElementById('detail-modal').classList.contains('hidden')) openDetailModal(item.id);
          showToast('🎬 Bilgiler bulundu: ' + item.title + (item.year ? ' (' + item.year + ')' : '') + (item.imdb ? ' • IMDb ' + item.imdb : ''));
        } else if (res.flag) {
          showToast('⚠️ ' + res.flag);
        } else if (res.needKey) {
          showToast('Film bilgilerinin otomatik gelmesi için Ayarlar’a OMDb anahtarı gir');
        } else if (res.notFound) {
          showToast('Bu yapım kaynaklarda bulunamadı; bilgileri elle girebilirsin');
        }
      } catch (e) {
        showToast('Bilgiler alınamadı: ' + e.message);
      }
    }

    // Bütün listeyi tazeler ve ne değiştiğini raporlar
    let metaRunning = false;
    async function runMetaRefresh() {
      if (metaRunning) return;
      const statusEl = document.getElementById('meta-status');
      const reportEl = document.getElementById('meta-report');
      const btn = document.getElementById('meta-run-btn');
      const hasKey = !!getOmdbKey();
      if (!hasKey && !confirm('OMDb anahtarı girilmedi.\n\nSadece dizilerin sezon sayısı, bölüm süresi ve yılı güncellenecek. IMDb puanları ve film süreleri için önce anahtar girmen gerekir.\n\nYine de devam edilsin mi?')) return;
      metaRunning = true;
      if (btn) { btn.disabled = true; btn.classList.add('opacity-50'); }
      if (reportEl) { reportEl.classList.add('hidden'); reportEl.innerHTML = ''; }
      const WEEK = 7 * 24 * 3600 * 1000, now = Date.now();
      const eligible = movies.filter(m => hasKey || m.type === 'Dizi');
      let queue = eligible.filter(m => !(m.metaAt && now - m.metaAt < WEEK && (m.metaFull || !hasKey) && (m.type !== 'Dizi' || (m.metaV || 0) >= META_VERSION)));
      if (!queue.length) {
        if (!confirm('Bütün yapımlar son 7 gün içinde kontrol edildi.\n\nYine de hepsi yeniden kontrol edilsin mi? (Yaklaşık ' + eligible.length + ' sorgu harcar.)')) {
          metaRunning = false;
          if (btn) { btn.disabled = false; btn.classList.remove('opacity-50'); }
          return;
        }
        queue = eligible.slice();
      }
      let total = queue.length;
      const changed = [], flags = [], notFound = [];
      let done = 0, fatal = '', errors = 0, omdbDown = false, skippedNoOmdb = 0;
      const worker = async () => {
        while (queue.length && !fatal) {
          const item = queue.shift();
          const noOmdb = omdbDown;
          try {
            const res = await refreshItemMeta(item, { noOmdb });
            if (res.changes.length) changed.push({ item, changes: res.changes });
            if (res.flag) flags.push({ item, msg: res.flag });
            else if (res.notFound) notFound.push(item);
          } catch (e) {
            if (e.fatal && !noOmdb) {
              // OMDb hakkı doldu: filmler bekler, diziler OMDb'siz (TVmaze ile) güncellenmeye devam eder
              if (!omdbDown) {
                omdbDown = true;
                const before = queue.length;
                queue = queue.filter(m => m.type === 'Dizi');
                skippedNoOmdb += before - queue.length;
              }
              if (item.type === 'Dizi') { queue.unshift(item); continue; }
              skippedNoOmdb++;
              total = done + queue.length + skippedNoOmdb;
              continue;
            }
            errors++;
          }
          total = Math.max(done + 1 + queue.length, total);
          done++;
          if (statusEl) statusEl.textContent = `Güncelleniyor... ${done}/${total}`;
          if (done % 50 === 0) saveData();
          await sleep(120);
        }
      };
      try {
        await Promise.all([worker(), worker(), worker()]);
      } finally {
        saveData();
        renderApp();
        metaRunning = false;
        if (btn) { btn.disabled = false; btn.classList.remove('opacity-50'); }
      }
      let msg = `Bitti: ${done} yapım kontrol edildi, ${changed.length} tanesi güncellendi.`;
      if (flags.length) msg += ` ${flags.length} tanesi kontrol istiyor.`;
      if (notFound.length) msg += ` ${notFound.length} tanesi bulunamadı.`;
      if (errors) msg += ` ${errors} tanesinde bağlantı hatası oldu (tekrar çalıştırabilirsin).`;
      if (fatal) msg = '⛔ Durdu: ' + fatal + '. ' + msg;
      if (omdbDown) msg = `⚠️ OMDb'nin bugünkü sorgu hakkı dolu (ya da anahtar geçersiz). Diziler OMDb olmadan güncellendi; ${skippedNoOmdb} film ve IMDb puanları için hak yenilenince butona tekrar bas. ` + msg;
      if (statusEl) statusEl.textContent = msg;
      renderMetaReport(changed, flags, notFound, !!fatal);
    }

    function renderMetaReport(changed, flags, notFound, stopped) {
      const el = document.getElementById('meta-report');
      if (!el) return;
      el.innerHTML = '';
      const line = (text, cls, item) => {
        const row = document.createElement(item ? 'button' : 'div');
        if (item) {
          row.type = 'button';
          row.onclick = () => { closeStatsModalDirect(); openDetailModal(item.id); };
        }
        row.className = 'block w-full text-left leading-snug ' + (cls || 'text-slate-300');
        row.textContent = text;
        el.appendChild(row);
      };
      const fmt = c => {
        const label = META_FIELD_LABELS[c.field] || c.field;
        if (c.field === 'poster') return 'afiş yenilendi';
        return `${label} ${c.from === undefined || c.from === null || c.from === '' ? '—' : c.from} → ${c.to}`;
      };
      if (flags.length) {
        line('⚠️ Kontrol etmen gerekenler (dokunulmadı):', 'text-amber-300 font-bold');
        flags.forEach(f => line('• ' + f.item.title + ': ' + f.msg, 'text-amber-200', f.item));
      }
      if (notFound.length) {
        line('❓ Kaynaklarda bulunamayanlar:', 'text-slate-400 font-bold pt-1');
        notFound.slice(0, 60).forEach(m => line('• ' + m.title, 'text-slate-400', m));
      }
      if (changed.length) {
        line('✅ Güncellenenler:', 'text-emerald-300 font-bold pt-1');
        changed.slice(0, 300).forEach(c => line('• ' + c.item.title + ': ' + c.changes.map(fmt).join(', '), 'text-slate-300', c.item));
        if (changed.length > 300) line(`… ve ${changed.length - 300} yapım daha`, 'text-slate-500');
      }
      if (!el.childElementCount) {
        if (stopped) { el.classList.add('hidden'); return; }
        line('Değişiklik gerekmedi; bilgiler güncel.', 'text-slate-400');
      }
      el.classList.remove('hidden');
    }

    function submitNewMovie() {
      const title = document.getElementById('new-title').value.trim();
      if (!title) {
        alert("Lütfen en azından yapım adını gir!");
        return;
      }

      const type = document.getElementById('new-type').value;
      const yearInput = parseInt(document.getElementById('new-year').value, 10);
      const year = (yearInput >= 1888 && yearInput <= 2035) ? yearInput : extractYearFromTitle(title);
      const duration = document.getElementById('new-duration').value.trim();
      const imdb = parseFloat(document.getElementById('new-imdb').value) || null;
      const genre = document.getElementById('new-genre').value.trim() || 'Genel';
      const desc = document.getElementById('new-desc').value.trim() || '';
      // IMDb linki/numarası: linkin içinden tt1234567 kısmı alınır
      const idRaw = (document.getElementById('new-imdbid').value || '').trim();
      const idMatch = idRaw.match(/tt\d{6,10}/);
      if (idRaw && !idMatch) {
        alert('IMDb linki tanınmadı. imdb.com/title/tt... ile başlayan bir link ya da tt ile başlayan numarayı yapıştır.');
        return;
      }
      const idInput = idMatch ? idMatch[0] : '';
      if (!editingMovieId && idInput) {
        const same = movies.find(m => m.imdbId === idInput);
        if (same && !confirm('"' + same.title + '" zaten listende (aynı IMDb kaydı). Yine de eklensin mi?')) return;
      }
      // Kullanıcının elle yazdığı alanlar otomatik bilgiyle ezilmez
      const typed = {
        year: !!document.getElementById('new-year').value.trim(),
        duration: !!document.getElementById('new-duration').value.trim(),
        imdb: !!document.getElementById('new-imdb').value.trim()
      };

      const tags = splitGenreToTags(genre);
      if (type === 'Belgesel' && !tags.includes('Belgesel')) tags.push('Belgesel');

      const dupKey = legacyMovieKey({ type, title });
      const dup = movies.find(m => m.id !== editingMovieId && legacyMovieKey(m) === dupKey);
      if (dup && !confirm(`Listede "${dup.title}" (${dup.type}) zaten var. Yine de kaydedilsin mi?`)) {
        return;
      }

      if (editingMovieId !== null) {
        const item = movies.find(m => m.id === editingMovieId);
        if (item) {
          const titleChanged = item.title !== title || item.type !== type;
          // Ad değiştiyse: formda elle değiştirilen alanlar korunur, gerisi yeni yapıma göre doldurulur
          const keepOnRename = {
            year: (year || null) !== (item.year || null),
            duration: duration !== (item.duration || ''),
            imdb: (imdb || null) !== (item.imdb || null)
          };
          // Etiketler: tür yazısı değişmediyse dokunma. Değiştiyse yalnızca eski tür
          // yazısından gelen etiketleri yenileriyle değiştir; kategori (Zaman Döngüsü vb.)
          // ve özel koleksiyon etiketleri korunur.
          const normTag = x => String(x || '').trim().toLocaleLowerCase('tr');
          const oldTags = Array.isArray(item.tags) ? item.tags : [];
          let newTags;
          if (normTag(item.genre) === normTag(genre)) {
            newTags = [...oldTags];
          } else {
            const oldGenreSet = new Set(String(item.genre || '').split(/[,/|]+/).map(normTag).concat(splitGenreToTags(item.genre, true).map(normTag)).filter(Boolean));
            newTags = [];
            [...oldTags.filter(t => !oldGenreSet.has(normTag(t))), ...tags].forEach(t => {
              if (!newTags.some(x => normTag(x) === normTag(t))) newTags.push(t);
            });
          }
          if (type === 'Belgesel' && !newTags.includes('Belgesel')) newTags.push('Belgesel');
          if (titleChanged && !isV3() && !DEFAULT_IDS.has(item.id)) {
            // Kendi eklediğin yapımın adı değişti: diğer cihazlardaki eski adlı kopya silinsin, yenisi gelsin
            addTombstone(item);
            item.ts = Date.now() + 1;
          }
          item.title = title;
          item.type = type;
          item.year = year || item.year || null;
          item.duration = duration;
          item.imdb = imdb;
          item.genre = genre;
          item.tags = newTags;
          const oldDesc = item.desc || '';
          item.desc = desc;
          const idChanged = idInput !== (item.imdbId || '');
          // Konu yazısı: IMDb linki değişip konu elle değiştirilmediyse ya da konu kutusu boşaltıldıysa TMDB'den Türkçesi gelir
          const wantDesc = !!idInput && (!desc || ((idChanged || titleChanged) && desc === oldDesc));
          if (titleChanged || idChanged) {
            if (titleChanged) removeTombstone(item);
            delete item.imdbId;
            delete item.tvmazeId;
            delete item.metaAt; delete item.metaV; delete item.metaFull; // toplu güncelleme bunu yeniden kontrol etsin
            item.poster = ''; // eski afiş başka yapıma ait: boş bırak, kodun içindeki eski afiş geri gelmesin
            if (idInput) item.imdbId = idInput;
            try {
              const c = getPosterCache();
              delete c[String(item.id)];
              safeSetStorage(POSTER_CACHE_KEY, JSON.stringify(c), false);
            } catch (e) {}
          }
          saveData();
          renderApp();
          closeAddModalDirect();
          if (titleChanged || idChanged) autoFillMeta(item, keepOnRename, !!idInput);
          if (wantDesc) fillDescFromTmdb(item);
          showToast('✏️ "' + title + '" güncellendi');
          // Yapıştırılan IMDb linki listedeki başka bir kayda aitse: ikisi aynı yapım, birleştirmeyi öner
          const twin = idInput && movies.find(m => m.id !== item.id && m.imdbId === idInput);
          if (twin) setTimeout(() => mergeDuplicatesInto(item.id, { keepDesc: !!desc && desc !== oldDesc }), 300);
          return;
        }
      }

      const newMovie = {
        id: nextCustomId(),
        title: title,
        type: type,
        year: year || null,
        duration: duration,
        imdb: imdb,
        genre: genre,
        tags: tags,
        desc: desc,
        status: 'to_watch',
        rating: null,
        userNote: '',
        droppedTime: '',
        favorite: false,
        ts: Date.now()
      };

      if (idInput) newMovie.imdbId = idInput;
      if (addPick && addPick.poster && addPick.imdbId === idInput) newMovie.poster = addPick.poster;
      if (addPick && addPick.tmdbId && addPick.imdbId === idInput) { newMovie.tmdbId = addPick.tmdbId; newMovie.tmdbType = addPick.tmdbType; }
      addPick = null;
      removeTombstone(newMovie);
      movies.unshift(newMovie); // Add to top
      saveData();
      renderApp();
      closeAddModalDirect();
      autoFillMeta(newMovie, typed, !!idInput);
      showToast('➕ "' + title + '" listeye eklendi');
    }

    // --- STATS & DATA MANAGEMENT MODAL ---
    // Bir yapımın izleme süresi (dk). Dizide süre bir bölümün süresidir, bölüm sayısıyla çarpılır.
    // Bölüm sayısı bilinmeyen dizi için null döner (uydurma sayı yazılmaz).
    function watchMinutesOf(m) {
      const d = String(m.duration || '');
      const dm = d.match(/(\d+)\s*dk/i);
      if (m.type === 'Dizi' || /sezon|bölüm/i.test(d)) {
        const em = d.match(/(\d+)\s*bölüm/i);
        return (dm && em) ? Number(dm[1]) * Number(em[1]) : null;
      }
      return dm ? Number(dm[1]) : 0;
    }

    function openStatsModal() {
      try { updateDuplicateButton(); updateTmdbUndoButton(); } catch (e) {}
      const total = movies.filter(m => m.status !== 'past').length;
      const watchedList = movies.filter(m => m.status === 'watched');
      const watched = watchedList.length;
      const dropped = movies.filter(m => m.status === 'dropped').length;
      const ratedMovies = watchedList.filter(m => m.rating > 0);
      const avg = ratedMovies.length > 0 
        ? (ratedMovies.reduce((acc, m) => acc + m.rating, 0) / ratedMovies.length).toFixed(1)
        : '-';

      // Tahmini izleme süresi (dk cinsinden verisi olan izlenenler)
      let totalMins = 0, unknownSeries = 0;
      const minsByType = { Film: 0, Dizi: 0, Belgesel: 0 };
      const addMins = (m, v) => { totalMins += v; const k = minsByType[m.type] !== undefined ? m.type : 'Film'; minsByType[k] += v; };
      const tagCounts = new Map();
      watchedList.forEach(m => {
        const wm = watchMinutesOf(m);
        if (wm === null) unknownSeries++;
        else if (wm > 0) addMins(m, wm);
        (m.tags || []).forEach(t => tagCounts.set(t, (tagCounts.get(t) || 0) + 1));
      });
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      const timeEl = document.getElementById('stat-watch-time');
      if (timeEl) timeEl.textContent = totalMins > 0 ? (hrs > 0 ? `${hrs} sa ${mins} dk` : `${mins} dk`) : '0 sa';
      const fmtMins = v => { const h = Math.floor(v / 60), mm = v % 60; return h > 0 ? (mm ? `${h} sa ${mm} dk` : `${h} sa`) : `${mm} dk`; };
      const breakEl = document.getElementById('stat-watch-breakdown');
      if (breakEl) {
        const parts = [['🎬 Filmler', minsByType.Film], ['📺 Diziler', minsByType.Dizi], ['🎥 Belgeseller', minsByType.Belgesel]]
          .filter(x => x[1] > 0).map(x => `${x[0]}: ${fmtMins(x[1])}`);
        breakEl.innerHTML = '';
        parts.forEach(t => { const r = document.createElement('span'); r.className = 'block'; r.textContent = t; breakEl.appendChild(r); });
        breakEl.classList.toggle('hidden', parts.length < 2);
      }
      const timeNote = document.getElementById('stat-watch-time-note');
      if (timeNote) {
        timeNote.textContent = unknownSeries ? `${unknownSeries} dizinin bölüm sayısı bilinmiyor, eklenmedi. Ayarlar'dan bilgileri güncelle.` : '';
        timeNote.classList.toggle('hidden', !unknownSeries);
      }
      const dropEl = document.getElementById('stat-dropped');
      if (dropEl) dropEl.textContent = dropped;

      const nowD = new Date();
      const ym = nowD.getFullYear() * 12 + nowD.getMonth();
      let monthCnt = 0, yearCnt = 0;
      watchedList.forEach(m => {
        // Yalnızca gerçek izleme tarihi sayılır (son düzenlenme zamanı değil)
        const ts = m.watchedAt;
        if (!ts) return;
        const d = new Date(ts);
        if (d.getFullYear() === nowD.getFullYear()) yearCnt++;
        if (d.getFullYear() * 12 + d.getMonth() === ym) monthCnt++;
      });
      const myEl = document.getElementById('stat-month-year');
      if (myEl) myEl.textContent = `${monthCnt} bu ay • ${yearCnt} bu yıl`;

      const topTagsWrap = document.getElementById('stat-top-tags');
      const topTagsList = document.getElementById('stat-top-tags-list');
      if (topTagsWrap && topTagsList) {
        const top = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
        topTagsList.innerHTML = '';
        if (top.length > 0) {
          top.forEach(([tag, cnt]) => {
            const sp = document.createElement('span');
            sp.className = 'text-[11px] px-2.5 py-1 rounded-xl bg-indigo-500/15 text-indigo-200 border border-indigo-500/30 font-bold';
            sp.textContent = `${tag}: ${cnt}`;
            topTagsList.appendChild(sp);
          });
          topTagsWrap.classList.remove('hidden');
        } else {
          topTagsWrap.classList.add('hidden');
        }
      }

      if (typeof FX !== 'undefined') {
        FX.countUp('stat-total', total);
        FX.countUp('stat-watched', watched);
      } else {
        document.getElementById('stat-total').textContent = total;
        document.getElementById('stat-watched').textContent = watched;
      }
      document.getElementById('stat-avg-rating').textContent = avg !== '-' ? `${avg} ⭐` : '-';
      renderWrappedCard();
      renderTimelineCard();

      document.getElementById('stats-modal').classList.remove('hidden');
      updateBodyScrollLock();
    }

    function toggleTimelineCard() {
      const card = document.getElementById('timeline-card');
      if (!card) return;
      if (card.classList.contains('hidden')) renderTimelineCard();
      card.classList.toggle('hidden');
    }

    function renderTimelineCard() {
      const card = document.getElementById('timeline-card');
      if (!card) return;
      const watched = movies.filter(m => m.status === 'watched' && m.watchedAt);
      const undated = movies.filter(m => m.status === 'watched' && !m.watchedAt);
      const undatedHtml = undated.length ? `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-[11px] font-extrabold text-slate-400">
            <span>❔ Tarihi bilinmiyor</span>
            <span>${undated.length} yapım</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${undated.map(m => `<button type="button" onclick="closeStatsModalDirect(); openDetailModal(${Number(m.id)})" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-300 transition">${escapeHtml(m.title)}</button>`).join('')}
          </div>
        </div>` : '';
      if (!watched.length) {
        card.innerHTML = '<p class="text-xs text-slate-400">Henüz tarihli izleme kaydı yok.</p>' + undatedHtml;
        return;
      }
      const groups = new Map();
      const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
      watched.sort((a, b) => b.watchedAt - a.watchedAt).forEach(m => {
        const d = new Date(m.watchedAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = `${months[d.getMonth()]} ${d.getFullYear()}`;
        if (!groups.has(key)) groups.set(key, { label, items: [] });
        groups.get(key).items.push(m);
      });
      card.innerHTML = Array.from(groups.values()).slice(0, 12).map(g => `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-[11px] font-extrabold text-emerald-300">
            <span>🗓️ ${escapeHtml(g.label)}</span>
            <span class="text-slate-400">${g.items.length} yapım</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${g.items.map(m => `<button type="button" onclick="closeStatsModalDirect(); openDetailModal(${Number(m.id)})" class="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-200 transition">${escapeHtml(m.title)}${m.rating ? ` <span class="text-amber-300">⭐${escapeHtml(m.rating)}</span>` : ''}</button>`).join('')}
          </div>
        </div>
      `).join('') + undatedHtml;
    }

    function openWizardModal() {
      document.getElementById('wizard-modal').classList.remove('hidden');
      updateBodyScrollLock();
      runWizard();
    }

    function closeWizardModal(event) {
      if (event) event.stopPropagation();
      closeModalAnimated('wizard-modal');
    }

    function closeWizardModalDirect() {
      closeModalAnimated('wizard-modal');
    }

    function runWizard() {
      const resEl = document.getElementById('wiz-results');
      if (!resEl) return;
      const mood = document.getElementById('wiz-mood')?.value || 'all';
      const time = document.getElementById('wiz-time')?.value || 'all';
      const minImdb = Number(document.getElementById('wiz-imdb')?.value || 7);

      let pool = movies.filter(m => m.status === 'to_watch' && Number(m.imdb || 0) >= minImdb);
      if (mood !== 'all') {
        // Seçenek iki tür adı taşıyorsa ("Gerilim / Gizem") ikisinden biri yeter
        const WIZ_MOODS = { 'Gerilim': ['Gerilim', 'Gizem'], 'Komedi': ['Komedi', 'Romantik'], 'Aksiyon': ['Aksiyon', 'Suç'] };
        const want = WIZ_MOODS[mood] || [mood];
        pool = pool.filter(m => m.type === mood || want.some(t => (m.tags || []).includes(t)));
      }
      if (time === 'Dizi') {
        pool = pool.filter(m => m.type === 'Dizi');
      } else if (time === 'short' || time === 'long') {
        pool = pool.filter(m => {
          if (m.type === 'Dizi') return false;
          const dm = String(m.duration || '').match(/(\d+)\s*dk/i);
          if (!dm) return false;
          return time === 'short' ? Number(dm[1]) <= 105 : Number(dm[1]) > 105;
        });
      }
      if (!pool.length) {
        resEl.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">Bu kriterlere uyan izlenecek yapım bulunamadı; filtreyi biraz genişletmeyi dene.</p>';
        return;
      }
      const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
      resEl.innerHTML = shuffled.map(m => {
        const wp = getResolvedPoster(m, 150);
        return `
        <div onclick="closeWizardModalDirect(); openDetailModal(${Number(m.id)})" class="flex items-center gap-3 p-2.5 rounded-2xl bg-slate-950/90 hover:bg-slate-800/80 border border-slate-800 cursor-pointer transition">
          ${wp ? `<img src="${escapeHtml(wp)}" alt="" class="w-12 h-16 rounded-xl object-cover shrink-0 border border-slate-700/70">` : `<div class="w-12 h-16 rounded-xl bg-slate-800 flex items-center justify-center shrink-0 text-lg">${m.type === 'Dizi' ? '📺' : '🎬'}</div>`}
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 text-[11px] text-slate-400 font-semibold">
              <span class="text-amber-300 font-black">⭐ ${escapeHtml(m.imdb || '-')}</span>
              ${m.year ? `<span>${Number(m.year)}</span>` : ''}
              <span>${escapeHtml(m.duration || '')}</span>
            </div>
            <h4 class="text-sm font-extrabold text-white truncate">${escapeHtml(m.title)}</h4>
            <p class="text-[11px] text-slate-400 line-clamp-1">${escapeHtml(m.genre || m.desc || '')}</p>
          </div>
          <span class="text-xs font-bold text-indigo-400 shrink-0">Aç →</span>
        </div>
      `; }).join('');
    }

    async function shareMovieCardPng() {
      if (!selectedMovieId) return;
      const item = movies.find(m => m.id === selectedMovieId);
      if (!item) return;

      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 960;
      const ctx = canvas.getContext('2d');

      const grad = ctx.createLinearGradient(0, 0, 720, 960);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.55, '#1e1b4b');
      grad.addColorStop(1, '#090d16');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 960);

      // Try drawing poster image if CORS allows
      const cardPoster = getResolvedPoster(item);
      if (cardPoster) {
        try {
          const img = await new Promise((resolve, reject) => {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = cardPoster;
          });
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(190, 64, 340, 490, 24);
          ctx.clip();
          ctx.drawImage(img, 190, 64, 340, 490);
          ctx.restore();
        } catch (e) {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.roundRect(190, 64, 340, 490, 24);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 54px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(item.type === 'Dizi' ? '📺' : '🎬', 360, 325);
        }
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      const title = String(item.title || '').slice(0, 34);
      ctx.fillText(title, 360, 615);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 22px sans-serif';
      const meta = [item.type, item.year, item.duration, item.imdb ? `IMDb ${item.imdb}` : ''].filter(Boolean).join(' • ');
      ctx.fillText(meta, 360, 658);

      if (item.rating) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(`⭐ Puanım: ${item.rating} / 10`, 360, 722);
      }

      if (item.userNote) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'italic 21px sans-serif';
        ctx.fillText(`"${String(item.userNote).slice(0, 58)}"`, 360, 782);
      }

      ctx.fillStyle = '#818cf8';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('SineListem ile kaydedildi', 360, 905);

      const fileName = 'sinelistem-' + String(item.title || 'kart').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png';
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: item.title });
            return;
          } catch (e) {}
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast('📸 Puan kartı PNG olarak indirildi!');
      }, 'image/png');
    }

    function initSwipeGestures() {
      const list = document.getElementById('movie-list');
      if (!list) return;
      let startX = 0, startY = 0, targetId = null;
      list.addEventListener('touchstart', (e) => {
        if (bulkMode || !e.touches || e.touches.length !== 1) return;
        const card = e.target.closest('[data-card]');
        if (!card) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        targetId = Number(card.getAttribute('data-card'));
      }, { passive: true });
      list.addEventListener('touchend', (e) => {
        if (!targetId || !e.changedTouches || !e.changedTouches.length) { targetId = null; return; }
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        const id = targetId;
        targetId = null;
        if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
        if (dx > 0 && currentStatusTab === 'to_watch') {
          triggerQuickRate(id);
        } else if (dx < 0) {
          toggleFavorite(id);
        }
      }, { passive: true });
    }

    function toggleWrappedCard() {
      const card = document.getElementById('wrapped-card');
      if (!card) return;
      const willShow = card.classList.contains('hidden');
      if (willShow) renderWrappedCard();
      card.classList.toggle('hidden');
    }

    function renderWrappedCard() {
      const card = document.getElementById('wrapped-card');
      if (!card) return;
      const watchedList = movies.filter(m => m.status === 'watched');
      const allRated = watchedList.filter(m => Number(m.rating) > 0).sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.imdb || 0) - (a.imdb || 0));
      const top3 = allRated.slice(0, 3);
      let mins = 0;
      const tagMap = {};
      watchedList.forEach(m => {
        mins += watchMinutesOf(m) || 0;
        (m.tags || []).forEach(t => { tagMap[t] = (tagMap[t] || 0) + 1; });
      });
      const topGenre = Object.entries(tagMap).sort((a, b) => b[1] - a[1])[0];
      const hrs = Math.round(mins / 60);
      const badge = watchedList.length >= 30 ? '🏆 Sinema Gurmesi' : (watchedList.length >= 10 ? '🎬 Aktif Sinefil' : '🍿 Yeni Keşifçi');
      const topHtml = top3.length
        ? top3.map((m, i) => `<div class="flex items-center justify-between text-xs bg-black/30 px-2.5 py-1.5 rounded-xl border border-white/10"><span class="truncate font-bold text-slate-100">${i + 1}. ${escapeHtml(m.title)}</span><span class="text-amber-300 font-black shrink-0 ml-2">⭐ ${escapeHtml(m.rating)}</span></div>`).join('')
        : '<p class="text-xs text-slate-400">Henüz puan verdiğin yapım yok; izlediklerine puan verdikçe favorilerin burada sıralanır.</p>';
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-black uppercase tracking-wider text-indigo-300">SineListem Özeti</span>
          <span class="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/40">${badge}</span>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="bg-black/30 p-2 rounded-xl border border-white/10"><span class="text-lg font-black text-emerald-300 block">${watchedList.length}</span><span class="text-[10px] text-slate-400">İzlenen</span></div>
          <div class="bg-black/30 p-2 rounded-xl border border-white/10"><span class="text-lg font-black text-indigo-300 block">${hrs} sa</span><span class="text-[10px] text-slate-400">Süre</span></div>
          <div class="bg-black/30 p-2 rounded-xl border border-white/10"><span class="text-xs font-black text-purple-200 block truncate pt-1">${topGenre ? escapeHtml(topGenre[0]) : '-'}</span><span class="text-[10px] text-slate-400">Favori Tür</span></div>
        </div>
        <div class="space-y-1.5">
          <span class="text-[10px] font-bold uppercase text-slate-400 block">En Yüksek Puan Verdiklerin</span>
          ${topHtml}
        </div>
      `;
    }

    function closeStatsModal(event) {
      if (event) event.stopPropagation();
      closeModalAnimated('stats-modal');
    }

    function closeStatsModalDirect() {
      closeModalAnimated('stats-modal');
    }

    function exportData() {
      const blob = new Blob([JSON.stringify(movies, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `sinelistem-yedek-${date}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch (e) {}
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function importData(event) {
      const file = event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async function(e) {
        try {
          let parsed = JSON.parse(e.target.result);
          if (Array.isArray(parsed)) parsed = parsed.filter(x => sanitizeItem(x));
          parsed = await toV3Records(parsed);
          if (Array.isArray(parsed) && parsed.length) {
            const shouldMerge = confirm(
              'Yedek mevcut listenle BİRLEŞTİRİLSİN mi?\n\n' +
              'Tamam = Mevcut kayıtları koruyarak birleştir\n' +
              'İptal = Başka seçenekler'
            );
            if (!shouldMerge && !confirm(
              'Mevcut listen TAMAMEN SİLİNİP yerine bu yedek konulsun mu?\n\n' +
              'Tamam = Evet, listeyi yedekle değiştir\n' +
              'İptal = Hiçbir şey yapma'
            )) { return; }
            if (shouldMerge) {
              const res = mergeTransferData(parsed);
              seedPastMovies();
              saveData();
              renderApp();
              alert(`Başarılı! ${res.updated} kayıt güncellendi, ${res.added} yeni yapım eklendi.`);
            } else {
              replaceAllMovies(parsed);
              normalizeCustomIds();
              ensureUniqueIds();
              seedPastMovies();
              saveData();
              renderApp();
              alert(`Başarılı! ${movies.length} adet yapım geri yüklendi.`);
            }
            closeStatsModalDirect();
          } else {
            alert("Geçersiz yedek dosyası formatı!");
          }
        } catch (err) {
          alert("Dosya okunurken bir hata oluştu: " + err.message);
        } finally {
          event.target.value = '';
        }
      };
      reader.readAsText(file);
    }

    // --- OTOMATİK BULUT EŞİTLEME (Supabase REST) ---
    // Adres, anahtar ve kod koda yazılmaz; Ayarlar'dan her cihazda bir kez girilir.
    const SYNC_DEFAULT = { url: '', key: '', code: '' };
    const SYNC_CFG_KEY = 'sinelistem_sync_cfg';
    const TOMB_KEY = 'sinelistem_tombs';
    let DEFAULT_IDS = new Set();
    // Senin eklediğin yapımlar 1.000.000'dan başlar; koda yeni film eklense de çakışmaz.
    const CUSTOM_ID_BASE = 1000000;
    let PAST_IDS = new Set();
    function nextCustomId() {
      return movies.reduce((mx, x) => Math.max(mx, Number(x.id) || 0), CUSTOM_ID_BASE - 1) + 1;
    }
    // Eski düzende numara almış kendi yapımlarını güvenli aralığa taşır (433, 100088... gibi)
    function normalizeCustomIds() {
      if (isV3()) return false;
      const toFix = movies
        .filter(m => !DEFAULT_IDS.has(m.id) && !PAST_IDS.has(m.id) && !(Number(m.id) >= CUSTOM_ID_BASE))
        .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
      if (!toFix.length) return false;
      let next = nextCustomId();
      const cache = getPosterCache();
      let cacheChanged = false;
      toFix.forEach(m => {
        const oldId = m.id;
        m.id = next++;
        if (cache[String(oldId)]) { cache[String(m.id)] = cache[String(oldId)]; delete cache[String(oldId)]; cacheChanged = true; }
        if (lastSig.has(oldId)) { lastSig.set(m.id, lastSig.get(oldId)); lastSig.delete(oldId); }
        if (selectedMovieId === oldId) selectedMovieId = m.id;
        if (spotlightMovieId === oldId) spotlightMovieId = m.id;
      });
      if (cacheChanged) safeSetStorage(POSTER_CACHE_KEY, JSON.stringify(cache), false);
      return true;
    }
    let DEFAULT_BY_ID = new Map();
    const DEFAULT_META_FIELDS = ['title', 'type', 'year', 'duration', 'imdb', 'genre', 'tags', 'desc', 'poster', 'imdbId'];
    const normBaseTitle = s => String(s || '').toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
    let INIT_TITLE_SET = new Set();
    // Eski düzende "başlangıç listesi" kayıtları ayrı tutulurdu; düzen 3'te hepsi tam kayıt, bu kümeler boştur
    function rebuildLegacySets() {
      const on = !isV3() && LEGACY.loaded;
      DEFAULT_IDS = new Set(on ? LEGACY.initial.map(m => m.id) : []);
      PAST_IDS = new Set(on ? LEGACY.past.map(p => p.id) : []);
      DEFAULT_BY_ID = new Map(on ? LEGACY.initial.map(m => [m.id, m]) : []);
      INIT_TITLE_SET = new Set(on ? LEGACY.initial.map(m => normBaseTitle(m.title)) : []);
    }
    function isDuplicatePastOfInitial(m) {
      return !!(m && m.status === 'past' && !m.rating && !m.userNote && !m.favorite && INIT_TITLE_SET.has(normBaseTitle(m.title)));
    }
    function isDefaultMetaModified(m) {
      const def = DEFAULT_BY_ID.get(m.id);
      if (!def) return false;
      return DEFAULT_META_FIELDS.some(f => {
        if (f === 'tags') return JSON.stringify(m.tags || []) !== JSON.stringify(def.tags || []);
        return (m[f] ?? null) !== (def[f] ?? null);
      });
    }
    let lastSig = new Map();
    let suppressTs = false;
    let pushTimer = null;
    let syncing = false;
    let syncAgain = false;
    let lastPushedBody = null;
    let remoteNeedsCleanup = false;

    const movieSig = m => JSON.stringify([m.status, m.rating, m.userNote, m.droppedTime, m.favorite, !!m.pinned, m.watchedAt || 0,
      m.title, m.type, m.year || 0, m.desc, m.genre, m.duration, m.imdb, m.tags, m.poster || '', m.imdbId || '', m.tmdbId || 0, m.tmdbType || '']);
    // Eşleştirme anahtarı: düzen 3'te kalıcı kimlik (ad değişse de aynı kalır)
    const movieKey = m => (m && m.uid) ? String(m.uid) : legacyMovieKey(m);

    function initSigs() { lastSig = new Map(movies.map(m => [m.id, movieSig(m)])); }

    function trackChanges() {
      movies.forEach(m => {
        const sg = movieSig(m);
        if (lastSig.get(m.id) !== sg) {
          if (!suppressTs) m.ts = Date.now();
          lastSig.set(m.id, sg);
        }
      });
    }

    function getTombs() { try { return JSON.parse(localStorage.getItem(TOMB_KEY) || '[]'); } catch (e) { return []; } }
    function setTombs(t) { safeSetStorage(TOMB_KEY, JSON.stringify(t), true); }
    function addTombstone(item) {
      const k = movieKey(item);
      const tombs = getTombs().filter(t => t.k !== k);
      tombs.push({ k: k, ts: Date.now() });
      setTombs(tombs);
    }
    function removeTombstone(item) {
      const k = movieKey(item);
      const tombs = getTombs();
      const next = tombs.filter(t => t.k !== k);
      if (next.length !== tombs.length) setTombs(next);
    }

    function getSyncCfg() {
      let c = null;
      try { c = JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null'); } catch (e) {}
      c = c || SYNC_DEFAULT;
      if (c && c.url && c.key && c.code) return { url: c.url.replace(/\/+$/, ''), key: c.key, code: c.code };
      return null;
    }

    function setSyncStatus(msg) {
      const el = document.getElementById('sync-status');
      if (el) el.textContent = msg;
    }

    function renderSyncSettings() {
      let c = null;
      try { c = JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null'); } catch (e) {}
      c = c || SYNC_DEFAULT;
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
      set('sync-url', c.url); set('sync-key', c.key); set('sync-code', c.code);
      setSyncStatus(getSyncCfg() ? 'Eşitleme açık.' : 'Eşitleme kapalı.');
    }

    function saveSyncSettings() {
      const cfg = {
        url: document.getElementById('sync-url').value.trim(),
        key: document.getElementById('sync-key').value.trim(),
        code: document.getElementById('sync-code').value.trim()
      };
      if (!cfg.url || !cfg.key || !cfg.code) { alert('Üç alanı da doldur.'); return; }
      safeSetStorage(SYNC_CFG_KEY, JSON.stringify(cfg), true);
      lastPushedBody = null;
      lastRemoteStamp = null;
      stampSupported = true;
      expectedSupported = true;
      syncNow(true);
    }

    function generateSyncCode() {
      const cur = document.getElementById('sync-code').value.trim();
      if (cur && !confirm('Mevcut kod yerine yeni bir kod üretilecek. Diğer cihazlarda da bu yeni kodu girmen gerekir. Devam?')) return;
      const a = new Uint8Array(24);
      crypto.getRandomValues(a);
      const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      let code = 'sine-';
      a.forEach(n => { code += chars[n % chars.length]; });
      document.getElementById('sync-code').value = code;
      setSyncStatus('Yeni kod üretildi. Kopyalayıp sakla, sonra "Kaydet ve Eşitle"ye bas.');
    }

    function clearSyncSettings() {
      try { localStorage.removeItem(SYNC_CFG_KEY); } catch (e) {}
      renderSyncSettings();
      setSyncStatus('Eşitleme kapatıldı. Cihazdaki veriler yerinde duruyor.');
    }

    // Bu cihazdaki tüm anahtarları (Supabase, eşitleme kodu, OMDb) siler; listene dokunmaz
    function forgetAllKeys() {
      if (!confirm('Bu cihazdan Supabase adresi/anahtarı, eşitleme kodu, OMDb ve TMDB anahtarları silinecek. Listen yerinde kalır, eşitleme kapanır. Devam edilsin mi?')) return;
      try { localStorage.removeItem(SYNC_CFG_KEY); localStorage.removeItem(OMDB_KEY_STORE); localStorage.removeItem(TMDB_KEY_STORE); } catch (e) {}
      ['sync-url', 'sync-key', 'sync-code', 'omdb-key', 'tmdb-key'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      renderSyncSettings();
      renderOmdbKey();
      setSyncStatus('Anahtarlar bu cihazdan silindi. Eşitleme kapalı.');
      showToast('🧹 Anahtarlar silindi');
    }

    function syncRpc(cfg, name, args) {
      const headers = { 'apikey': cfg.key, 'Content-Type': 'application/json' };
      if (cfg.key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + cfg.key;
      return fetch(cfg.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: headers, body: JSON.stringify(args) });
    }

    // Supabase'in sakladığı eski sürümleri listeler (yarım saatte en fazla bir, son 30 sürüm)
    async function loadCloudVersions() {
      const cfg = getSyncCfg();
      const box = document.getElementById('cloud-versions');
      if (!cfg) { showToast('Önce eşitlemeyi kur'); return; }
      box.classList.remove('hidden');
      box.textContent = 'Yükleniyor...';
      try {
        const r = await syncRpc(cfg, 'sinelistem_history_list', { p_code: cfg.code });
        if (r.status === 404) { box.textContent = 'Bu özellik için supabase-kurulum.sql dosyasını Supabase’de tekrar çalıştır.'; return; }
        if (!r.ok) throw new Error('Sunucu yanıtı: ' + r.status);
        const list = await r.json();
        box.innerHTML = '';
        if (!Array.isArray(list) || !list.length) { box.textContent = 'Henüz saklanmış eski sürüm yok. Liste değiştikçe (yarım saatte en fazla bir) saklanır.'; return; }
        const head = document.createElement('p');
        head.className = 'text-slate-400 pb-1';
        head.textContent = 'Geri dönmek istediğin ana dokun:';
        box.appendChild(head);
        list.forEach(v => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'block w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200';
          const d = new Date(v.version_at);
          b.textContent = '🕘 ' + d.toLocaleString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
          b.onclick = () => restoreCloudVersion(Number(v.hid), d);
          box.appendChild(b);
        });
      } catch (e) {
        box.textContent = 'Eski sürümler alınamadı: ' + e.message;
      }
    }

    async function restoreCloudVersion(hid, when) {
      const cfg = getSyncCfg();
      if (!cfg) return;
      const whenText = when.toLocaleString('tr-TR', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' });
      try {
        const r = await syncRpc(cfg, 'sinelistem_history_get', { p_code: cfg.code, p_hid: hid });
        if (!r.ok) throw new Error('Sunucu yanıtı: ' + r.status);
        let doc = await r.json();
        if (!doc || typeof doc !== 'object') throw new Error('Sürüm bulunamadı');
        if (isV3() && doc.sinelistem !== 3) { await ensureLegacyData(); doc = legacyDocToV3(doc, 'existing'); }
        const n = (doc.items || []).filter(x => x.status === 'watched').length + (doc.custom || []).filter(x => x.status === 'watched').length;
        if (!confirm(whenText + ' tarihli sürüme dönülecek (o anda ' + n + ' yapım izlendi işaretliydi).\n\nŞu anki listen önce JSON dosyası olarak yedeklenecek. Geri yükleme bütün cihazlarına yayılır. Devam edilsin mi?')) return;
        try { exportData(); } catch (e) {}
        suppressTs = true;
        try { applySnapshot(doc); } finally { suppressTs = false; }
        initSigs();
        lastPushedBody = null;
        lastRemoteStamp = null;
        saveData();
        renderApp();
        showToast('🕘 ' + whenText + ' sürümü geri yüklendi');
        syncNow(true);
      } catch (e) {
        showToast('Geri yüklenemedi: ' + e.message);
      }
    }

    function toggleSyncVisibility() {
      ['sync-key', 'sync-code'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.type = el.type === 'password' ? 'text' : 'password';
      });
    }

    function copySyncConfig() {
      const url = (document.getElementById('sync-url').value || '').trim();
      const key = (document.getElementById('sync-key').value || '').trim();
      const code = (document.getElementById('sync-code').value || '').trim();
      if (!url && !key && !code) { alert('Önce eşitleme bilgilerini gir.'); return; }
      const text = `Adres: ${url}\nAnahtar: ${key}\nKod: ${code}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          () => showToast('📋 Eşitleme bilgileri kopyalandı'),
          () => alert(text)
        );
      } else {
        alert(text);
      }
    }

    // Yerelde değiştirilmiş ama zaman damgası olmayan eski kayıtları damgala
    function stampLegacy() {
      movies.forEach(m => {
        if (m.ts) return;
        const touched = DEFAULT_IDS.has(m.id)
          ? ((m.status && m.status !== 'to_watch') || m.rating || m.userNote || m.droppedTime || m.favorite || m.pinned || isDefaultMetaModified(m))
          : true;
        if (touched) m.ts = Date.now();
      });
    }

    function buildSyncDoc() {
      const items = [], custom = [];
      movies.forEach(m => {
        if (DEFAULT_IDS.has(m.id)) {
          if (m.ts) {
            const rec = { id: m.id, ts: m.ts, status: m.status, rating: m.rating || 0, userNote: m.userNote || '', droppedTime: m.droppedTime || '', favorite: !!m.favorite, pinned: !!m.pinned, watchedAt: m.watchedAt || 0 };
            const def = DEFAULT_BY_ID.get(m.id);
            if (def) {
              DEFAULT_META_FIELDS.forEach(f => {
                const changed = f === 'tags'
                  ? JSON.stringify(m.tags || []) !== JSON.stringify(def.tags || [])
                  : (m[f] ?? null) !== (def[f] ?? null);
                if (changed) rec[f] = m[f] ?? null;
              });
            }
            items.push(rec);
          }
        } else {
          custom.push(m);
        }
      });
      if (isV3()) {
        // Eski sürümdeki cihazlar başlangıç yapımlarını "items" içinde numarayla eşleştirir; onları orada
        // tam kayıt olarak gönder ki eski cihazda kopya oluşmasın. Yeni sürüm ikisini de aynı okur.
        const v3items = [], v3custom = [];
        custom.forEach(m => {
          const mm = /^d(\d+)$/.exec(String(m.uid || ''));
          if (mm && Number(mm[1]) < 100000 && Number(m.id) === Number(mm[1])) v3items.push(m); else v3custom.push(m);
        });
        return { sinelistem: 3, items: v3items, custom: v3custom, tombs: getTombs() };
      }
      return { sinelistem: 2, items: items, custom: custom, tombs: getTombs() };
    }

    function applyUserRecord(m, u) {
      m.status = u.status || m.status;
      m.rating = u.rating || null;
      m.userNote = u.userNote || '';
      m.droppedTime = u.droppedTime || '';
      m.favorite = !!u.favorite;
      m.pinned = !!u.pinned;
      if (u.watchedAt) m.watchedAt = u.watchedAt;
      else if (u.status === 'to_watch') delete m.watchedAt;
      const def = DEFAULT_BY_ID.get(m.id);
      if (def) {
        DEFAULT_META_FIELDS.forEach(f => {
          if (f in u) m[f] = f === 'tags' ? (Array.isArray(u.tags) ? [...u.tags] : []) : u[f];
          else if (f === 'tags') m.tags = Array.isArray(def.tags) ? [...def.tags] : [];
          else if (f in def) m[f] = def[f];
          else delete m[f];
        });
      }
      m.ts = u.ts;
    }

    // Anahtarları sıralı JSON: buluttaki kayıtla yerel kayıt aynı mı karşılaştırmak için
    function canonJSON(v) {
      if (Array.isArray(v)) return '[' + v.map(canonJSON).join(',') + ']';
      if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonJSON(v[k])).join(',') + '}';
      return JSON.stringify(v === undefined ? null : v);
    }

    // Eski bir sürümü mevcut listenin üzerine birebir uygular (geri yükleme)
    function applySnapshot(doc) {
      doc = v3DocAll(doc);
      const now = Date.now();
      const snapTombs = new Set((doc.tombs || []).map(t => t.k));
      const localTombs = new Set(getTombs().map(t => t.k));
      const items = new Map((doc.items || []).map(u => [u.id, u]));
      const newTombs = new Map((doc.tombs || []).map(t => [t.k, now]));
      const next = [];
      (isV3() ? [] : LEGACY.initial).forEach(def => {
        let m = movies.find(x => x.id === def.id);
        const u = items.get(def.id);
        const k = m ? movieKey(m) : movieKey(u && u.title ? Object.assign({}, def, u) : def);
        if (snapTombs.has(k)) return;                 // o sürümde silinmişti
        if (!m) {
          if (!localTombs.has(k)) return;             // çok önce (kayıtsız) silinmiş: silinmiş kalsın
          m = JSON.parse(JSON.stringify(def));        // o sürümden sonra silinmiş: geri gelsin
        }
        applyUserRecord(m, u || { status: 'to_watch' }); // o sürümde dokunulmamışsa başlangıç haline döner
        m.ts = now;
        next.push(m);
      });
      const snapKeys = new Set();
      (doc.custom || []).forEach(u => {
        if (isDuplicatePastOfInitial(u)) return;
        const k = movieKey(u);
        if (snapKeys.has(k)) return;
        if (isV3() && snapTombs.has(k)) return;   // o sürümde silinmişti
        snapKeys.add(k);
        const local = movies.find(x => !DEFAULT_IDS.has(x.id) && movieKey(x) === k);
        const copy = JSON.parse(JSON.stringify(u));
        // Numara: yereldeki kaydınki; yoksa o sürümdeki numara (başkası kullanmıyorsa)
        const idFree = id => Number.isFinite(Number(id)) && !next.some(x => x.id === Number(id)) && !movies.some(x => x.id === Number(id) && movieKey(x) !== k);
        copy.id = local ? local.id : (idFree(u.id) ? Number(u.id) : null);
        copy.ts = now;
        next.push(copy);
      });
      // o sürümden sonra eklenenler kaldırılır (diğer cihazlar geri getirmesin diye silindi işaretlenir)
      movies.filter(x => !DEFAULT_IDS.has(x.id) && !snapKeys.has(movieKey(x))).forEach(x => newTombs.set(movieKey(x), now));
      snapKeys.forEach(k => newTombs.delete(k));
      movies = next;
      movies.forEach(m => { if (m.id === null) m.id = nextCustomId(); });
      setTombs(Array.from(newTombs, ([k, ts]) => ({ k: k, ts: ts })));
      normalizeCustomIds();
      seedPastMovies();
    }

    // Uzaktaki veriyi yerel veriyle birleştir; her kayıtta zaman damgası yeni olan kazanır
    // Düzen 3 kaydında "items" da tam kayıttır: hepsini tek listede ele al
    function v3DocAll(doc) {
      if (!doc || doc.sinelistem !== 3) return doc;
      return Object.assign({}, doc, { items: [], custom: (doc.custom || []).concat(doc.items || []) });
    }
    function mergeRemote(doc) {
      if (!doc || typeof doc !== 'object') return false;
      doc = v3DocAll(doc);
      let changed = false;
      remoteNeedsCleanup = false;
      const applyUser = applyUserRecord;
      // silinmiş özel yapımlar
      const tombs = new Map(getTombs().map(t => [t.k, t.ts]));
      (doc.tombs || []).forEach(t => { if (!tombs.has(t.k) || tombs.get(t.k) < t.ts) tombs.set(t.k, t.ts); });
      movies.forEach(m => {
        const k = movieKey(m);
        const t = tombs.get(k);
        if (t && (m.ts || 0) >= t) { tombs.delete(k); remoteNeedsCleanup = true; }
      });
      const tombArr = Array.from(tombs, ([k, ts]) => ({ k: k, ts: ts }));
      setTombs(tombArr);
      const before = movies.length;
      movies = movies.filter(m => {
        const t = tombs.get(movieKey(m));
        return !(t && t > (m.ts || 0));
      });
      if (movies.length !== before) changed = true;

      (doc.items || []).forEach(u => {
        const m = movies.find(x => x.id === u.id);
        if (m && (u.ts || 0) > (m.ts || 0)) { applyUser(m, u); changed = true; }
      });
      (doc.custom || []).forEach(u => {
        if (isDuplicatePastOfInitial(u)) { remoteNeedsCleanup = true; return; }
        const k = movieKey(u);
        const t = tombs.get(k);
        if (t && t >= (u.ts || 0)) return;
        if (t) { tombs.delete(k); setTombs(Array.from(tombs, ([tk, tts]) => ({ k: tk, ts: tts }))); remoteNeedsCleanup = true; }
        const same = movies.find(x => !DEFAULT_IDS.has(x.id) && movieKey(x) === movieKey(u));
        if (same) {
          if ((u.ts || 0) > (same.ts || 0)) { const keepId = same.id; Object.assign(same, JSON.parse(JSON.stringify(u)), { id: keepId }); changed = true; }
        } else {
          const copy = JSON.parse(JSON.stringify(u));
          if (movies.some(x => x.id === copy.id)) copy.id = nextCustomId();
          movies.unshift(copy);
          changed = true;
        }
      });
      const beforeDup = movies.length;
      movies = movies.filter(m => !isDuplicatePastOfInitial(m));
      if (movies.length !== beforeDup) { changed = true; remoteNeedsCleanup = true; }
      if (normalizeCustomIds()) changed = true;
      return changed;
    }

    function schedulePush() {
      if (!getSyncCfg()) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => syncNow(), 400);
    }

    // Buluttaki kaydın son değişme zamanı. Değişmediyse tam listeyi indirmeye gerek yok.
    let lastRemoteStamp = null;
    let stampSupported = true;
    let expectedSupported = true;

    async function fetchRemoteStamp(cfg, jsonHeaders) {
      if (!stampSupported) return undefined;
      const r = await fetch(cfg.url + '/rest/v1/rpc/sinelistem_stamp', { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ p_code: cfg.code }) });
      if (r.status === 404) { stampSupported = false; return undefined; } // SQL güncellenmemiş: eski yönteme dön
      if (!r.ok) throw new Error('Sunucu yanıtı: ' + r.status);
      const st = await r.json();
      return (typeof st === 'string' && st) ? st : null;
    }

    function syncDoneStatus() {
      const t = new Date();
      setSyncStatus('Eşitlendi ✓ ' + t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    }

    async function syncNow(manual) {
      const cfg = getSyncCfg();
      if (!cfg || !bootDone) return;
      if (syncing) { syncAgain = true; return; }
      syncing = true;
      const headers = { 'apikey': cfg.key };
      if (cfg.key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + cfg.key; // eski (JWT) anahtarlar için; yeni sb_publishable_ anahtarlarında gerekmez
      try {
        stampLegacy();
        const jsonHeaders = Object.assign({ 'Content-Type': 'application/json' }, headers);

        // Hızlı kontrol: bulutta değişiklik yoksa ve bu cihazda gönderilecek bir şey yoksa dur
        const stamp = await fetchRemoteStamp(cfg, jsonHeaders);
        if (!manual && stamp && lastRemoteStamp && stamp === lastRemoteStamp &&
            lastPushedBody !== null && JSON.stringify(buildSyncDoc()) === lastPushedBody) {
          syncDoneStatus();
          return;
        }

        setSyncStatus('Eşitleniyor...');
        const r = await fetch(cfg.url + '/rest/v1/rpc/sinelistem_get', { method: 'POST', headers: jsonHeaders, body: JSON.stringify({ p_code: cfg.code }) });
        if (!r.ok) throw new Error('Sunucu yanıtı: ' + r.status + (r.status === 404 ? ' (supabase-kurulum.sql çalıştırılmamış olabilir)' : ''));
        let remote = await r.json();
        const hasRemote = !!remote && typeof remote === 'object';
        let changed = false;
        let remoteWasLegacy = false;
        if (hasRemote && isV3() && remote.sinelistem !== 3) {
          // Diğer cihaz / bulut henüz eski düzende: bir kez dönüştürüp birleştir, sonra yeni düzende yaz
          await ensureLegacyData();
          remote = legacyDocToV3(remote);
          remoteWasLegacy = true;
        }
        if (hasRemote) {
          suppressTs = true;
          try {
            changed = mergeRemote(remote);
            if (remoteWasLegacy) remoteNeedsCleanup = true;
            if (changed) { saveDataLocalOnly(); }
          } finally { suppressTs = false; }
        }
        if (changed) { renderApp(); }
        const doc = buildSyncDoc();
        const body = JSON.stringify(doc);
        if (hasRemote && !changed && !remoteNeedsCleanup && lastPushedBody === null &&
            canonJSON(remote) === canonJSON(JSON.parse(body))) {
          lastPushedBody = body; // bulut zaten bu cihazla aynı
        }
        if (!hasRemote || changed || remoteNeedsCleanup || body !== lastPushedBody) {
          // Çakışma kontrolü: buluttaki kayıt biz okuduktan sonra başka cihazca değiştiyse sunucu yazmayı reddeder
          const putBody = { p_code: cfg.code, p_data: doc };
          if (expectedSupported && stamp) putBody.p_expected = stamp;
          let p = await fetch(cfg.url + '/rest/v1/rpc/sinelistem_put', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(putBody) });
          if (p.status === 404 && putBody.p_expected) {
            // SQL henüz v38'e güncellenmemiş: kontrolsüz eski yönteme dön
            expectedSupported = false;
            delete putBody.p_expected;
            p = await fetch(cfg.url + '/rest/v1/rpc/sinelistem_put', { method: 'POST', headers: jsonHeaders, body: JSON.stringify(putBody) });
          }
          if (!p.ok) {
            let errText = '';
            try { const ej = await p.json(); errText = String((ej && (ej.message || ej.hint)) || ''); } catch (e) {}
            if (/cakisma/i.test(errText)) {
              // Başka cihaz az önce yazdı: önce onun değişikliklerini al, sonra tekrar dene
              lastRemoteStamp = null;
              syncAgain = true;
              setSyncStatus('Başka cihazdaki değişiklik alınıyor...');
              return;
            }
            if (/kayit siniri/i.test(errText)) throw new Error('Supabase kayıt sınırı doldu (20). Eski kayıtları sil.');
            throw new Error('Kaydedilemedi: ' + p.status);
          }
          lastPushedBody = body;
          let newStamp = null;
          try { newStamp = await p.json(); } catch (e) {}
          lastRemoteStamp = (typeof newStamp === 'string' && newStamp) ? newStamp : null;
        } else {
          lastRemoteStamp = stamp || null;
        }
        syncDoneStatus();
        if (manual) showToast('☁️ Eşitlendi');
        else if (changed) showToast('☁️ Diğer cihazdan güncellendi');
      } catch (e) {
        setSyncStatus('Eşitlenemedi: ' + e.message);
      } finally {
        syncing = false;
        if (syncAgain) { syncAgain = false; schedulePush(); }
      }
    }

    // saveData() zaten zaman damgalarını güncellediği için, uzaktan gelen değişiklikleri
    // damga değiştirmeden ve tekrar göndermeden kaydeder.
    function saveDataLocalOnly() {
      if (!bootDone) return;
      trackChanges();
      safeSetStorage(STORAGE_KEY, JSON.stringify(movies), true);
      updateBadgeCounts();
    }

    // --- CIHAZLAR ARASI AKTARIM (kopyala / yapıştır) ---
    function buildTransferCode() {
      const defaultIds = new Set(DEFAULT_IDS);
      const items = [];
      const custom = [];
      movies.forEach(m => {
        if (!defaultIds.has(m.id)) { custom.push(m); return; }
        const touched = (m.status && m.status !== 'to_watch') || m.rating || m.userNote || m.droppedTime || m.favorite || m.pinned || isDefaultMetaModified(m);
        if (touched) {
          const rec = { id: m.id, status: m.status, rating: m.rating || 0, userNote: m.userNote || '', droppedTime: m.droppedTime || '', favorite: !!m.favorite, pinned: !!m.pinned, watchedAt: m.watchedAt || 0 };
          const def = DEFAULT_BY_ID.get(m.id);
          if (def) {
            DEFAULT_META_FIELDS.forEach(f => {
              const changed = f === 'tags'
                ? JSON.stringify(m.tags || []) !== JSON.stringify(def.tags || [])
                : (m[f] ?? null) !== (def[f] ?? null);
              if (changed) rec[f] = m[f] ?? null;
            });
          }
          items.push(rec);
        }
      });
      return JSON.stringify({ sinelistem: isV3() ? 3 : 1, items: items, custom: custom });
    }
    // Eski düzendeki yedek / aktarım kodunu düzen 3 kayıtlarına çevirir
    async function toV3Records(parsed) {
      if (!isV3()) return parsed;
      if (parsed && parsed.sinelistem === 3) return v3DocAll(parsed);
      if (Array.isArray(parsed)) {
        if (parsed.some(u => u && !u.uid)) await ensureLegacyData();
        parsed.forEach(u => { if (u && !u.uid) u.uid = legacyUid(u); });
        return parsed;
      }
      if (parsed && parsed.sinelistem && parsed.sinelistem !== 3) {
        await ensureLegacyData();
        return { sinelistem: 3, items: [], custom: legacyDocToV3(parsed, 'none').custom };
      }
      return parsed;
    }
    // Aynı numarayı taşıyan iki kayıt kalmasın (ekrandaki düğmeler numarayla çalışır)
    function ensureUniqueIds() {
      const seen = new Set();
      movies.forEach(m => { let id = Number(m.id); if (!Number.isFinite(id) || seen.has(id)) { id = nextCustomId(); } m.id = id; seen.add(id); });
    }

    function mergeTransferData(parsed) {
      let updated = 0, added = 0;
      const defaultIds = new Set(DEFAULT_IDS);
      const norm = t => String(t || '').trim().toLowerCase();
      const applyUser = (m, u) => {
        if (u.status) m.status = u.status;
        if (u.rating) m.rating = u.rating;
        if (u.droppedTime) m.droppedTime = u.droppedTime;
        if (u.userNote) m.userNote = u.userNote;
        if (u.favorite !== undefined) m.favorite = u.favorite;
        if (u.pinned !== undefined) m.pinned = !!u.pinned;
        if (u.watchedAt) m.watchedAt = u.watchedAt;
        if (typeof u.title === 'string' && u.title) m.title = u.title;
        if (typeof u.desc === 'string') m.desc = u.desc;
        if (typeof u.poster === 'string') m.poster = u.poster;
        if (u.year) m.year = u.year;
        if (u.imdbId) m.imdbId = u.imdbId;
        if ('imdb' in u) m.imdb = u.imdb;
        if (u.duration) m.duration = u.duration;
        if (u.genre) m.genre = u.genre;
        if (Array.isArray(u.tags)) m.tags = u.tags;
        if (u.type) m.type = u.type;
      };
      // Yedekteki kayıt listendekinden eskiyse dokunma (yeni puanın, durumun geri gitmesin)
      const isOlder = (m, u) => (m.ts || 0) > 0 && (u.ts || 0) <= (m.ts || 0);
      const mergeById = u => {
        const m = movies.find(x => x.id === u.id);
        if (!m) return;
        if (isOlder(m, u)) return;
        applyUser(m, u);
        removeTombstone(m);
        updated++;
      };
      // Özel eklenen yapımlar: numaraya değil ad + türe göre eşleştir, numara çakışırsa yeni numara ver
      const mergeCustom = u => {
        if (isDuplicatePastOfInitial(u)) return;
        const same = isV3()
          ? movies.find(x => movieKey(x) === movieKey(u))
          : movies.find(x => !defaultIds.has(x.id) && norm(x.title) === norm(u.title) && x.type === u.type);
        if (same) { if (!isOlder(same, u)) { applyUser(same, u); removeTombstone(same); updated++; } return; }
        const copy = JSON.parse(JSON.stringify(u));
        if (movies.some(x => x.id === copy.id)) {
          copy.id = nextCustomId();
        }
        removeTombstone(copy);
        movies.push(copy);
        added++;
      };
      if (Array.isArray(parsed)) {
        // Eski tam yedek formatı: birleştirerek uygula
        parsed.filter(u => sanitizeItem(u)).forEach(u => { defaultIds.has(u.id) ? mergeById(u) : mergeCustom(u); });
      } else if (parsed && parsed.sinelistem) {
        // Kısmi kayıtlar: yanlış tipteki alanlar atılır, gerisi uygulanır
        (Array.isArray(parsed.items) ? parsed.items : []).forEach(u => {
          if (!u || typeof u !== 'object') return;
          if ('tags' in u && !Array.isArray(u.tags)) delete u.tags;
          ['title', 'desc', 'genre', 'duration', 'userNote'].forEach(k => { if (k in u && typeof u[k] !== 'string') delete u[k]; });
          if ('status' in u && !VALID_STATUS.includes(u.status)) delete u.status;
          mergeById(u);
        });
        (Array.isArray(parsed.custom) ? parsed.custom : []).filter(u => sanitizeItem(u)).forEach(mergeCustom);
      } else {
        throw new Error('Geçersiz aktarım kodu');
      }
      normalizeCustomIds();
      ensureUniqueIds();
      return { updated, added };
    }

    function copyTransferCode() {
      const code = buildTransferCode();
      const box = document.getElementById('transfer-box');
      box.value = code;
      try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch (e) {}
      const fallback = () => {
        box.focus(); box.select(); box.setSelectionRange(0, code.length);
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        alert(ok ? 'Kod kopyalandı. Şimdi bir yere yapıştırıp kendine gönderebilirsin.' : 'Otomatik kopyalama olmadı. Kutudaki yazıya uzun bas → Tümünü Seç → Kopyala.');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => alert('Kod kopyalandı. Şimdi bir yere yapıştırıp kendine gönderebilirsin.'),
          fallback
        );
      } else { fallback(); }
    }

    async function importFromTransferBox() {
      const box = document.getElementById('transfer-box');
      const text = (box.value || '').trim();
      if (!text) { alert('Önce kutuya aktarım kodunu yapıştır.'); return; }
      try {
        const res = mergeTransferData(await toV3Records(JSON.parse(text)));
        seedPastMovies();
        saveData();
        renderApp();
        box.value = '';
        alert('Başarılı! ' + res.updated + ' kayıt güncellendi, ' + res.added + ' yeni yapım eklendi.');
        closeStatsModalDirect();
      } catch (err) {
        alert('Kod okunamadı: ' + err.message);
      }
    }

    // Listeyi tamamen değiştirir. Yeni listede olmayanlar için silme kaydı bırakır; yoksa
    // eşitleme, buluttaki eski kopyalarından onları geri getirirdi.
    function replaceAllMovies(next) {
      const nextKeys = new Set(next.map(movieKey));
      const now = Date.now();
      const tombs = getTombs().filter(t => !nextKeys.has(t.k));
      movies.forEach(m => { const k = movieKey(m); if (!nextKeys.has(k) && !tombs.some(t => t.k === k)) tombs.push({ k, ts: now }); });
      setTombs(tombs);
      next.forEach(m => { m.ts = now; });
      movies = next;
    }

    function resetToDefaultData() {
      if (!confirm('Listendeki ' + movies.length + ' yapımın HEPSİ silinecek ve liste boş kalacak. Silme eşitlemeyle diğer cihazlarına da yayılır.\n\nÖnce yedek dosyası indirilecek. Emin misin?')) return;
      if (!confirm('Son kez soruyorum: bütün liste silinsin mi?')) return;
      try { exportData(); } catch (e) {}
      replaceAllMovies([]);
      saveData();
      renderApp();
      closeStatsModalDirect();
    }

    // --- COUNTER BADGES ---
    function updateBadgeCounts() {
      const main = movies.filter(m => m.status !== 'past');
      const toWatch = movies.filter(m => m.status === 'to_watch').length;
      const watched = movies.filter(m => m.status === 'watched').length;
      const dropped = movies.filter(m => m.status === 'dropped').length;
      const past = movies.filter(m => m.status === 'past').length;
      const favorites = movies.filter(m => m.favorite && m.status !== 'past').length;

      const applyBadge = (sel, val) => document.querySelectorAll(sel).forEach(el => {
        if (typeof FX !== 'undefined') FX.setBadge(el, val);
        else el.textContent = val;
      });
      applyBadge('[data-badge="to_watch"]', toWatch);
      applyBadge('[data-badge="watched"]', watched);
      applyBadge('[data-badge="dropped"]', dropped);
      applyBadge('[data-badge="favorites"]', favorites);
      applyBadge('[data-badge="past"]', past);

      const countFilms = main.filter(m => m.type === 'Film').length;
      const countSeries = main.filter(m => m.type === 'Dizi').length;
      const countDocs = main.filter(m => m.type === 'Belgesel').length;

      document.getElementById('count-all').textContent = main.length;
      document.getElementById('count-films').textContent = countFilms;
      document.getElementById('count-series').textContent = countSeries;
      document.getElementById('count-docs').textContent = countDocs;

      const pct = main.length > 0 ? Math.round((watched / main.length) * 100) : 0;
      document.getElementById('stats-summary').textContent = `${main.length} Yapım • ${watched} İzlendi (%${pct})`;
    }

    // Keyboard shortcuts on desktop: Escape closes modals, / or Ctrl+K focuses search
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const lb = document.getElementById('image-lightbox');
        if (lb && !lb.classList.contains('hidden')) {
          closeImageLightbox();
          return;
        }
        closeDetailModalDirect();
        closeQuickRateModalDirect();
        closeAddModalDirect();
        closeStatsModalDirect();
        closeWizardModalDirect();
        return;
      }
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !isTyping)) {
        e.preventDefault();
        const input = document.getElementById('search-input');
        if (input) { input.focus(); input.select(); }
        return;
      }
      if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'r') pickRandomMovie();
        else if (k === 'g') toggleViewMode();
        else if (k === 'w') openWizardModal();
        else if (e.key === '?') showToast('⌨️ Kısayollar: / Ara • R Zar • G Galeri • W Sihirbaz • Esc Kapat');
      }
    });

    function checkBackupReminder() {
      try {
        if (getSyncCfg()) return;
        if (sessionStorage.getItem('sinelistem_backup_reminded')) return;
        const hasActivity = movies.some(m => m.status !== 'to_watch' || m.rating > 0 || m.favorite || m.userNote);
        if (!hasActivity) return;
        const last = Number(localStorage.getItem(LAST_BACKUP_KEY) || 0);
        if (!last || (Date.now() - last) > 30 * 24 * 60 * 60 * 1000) {
          sessionStorage.setItem('sinelistem_backup_reminded', '1');
          setTimeout(() => showToast('💾 Ayarlar’dan yedek almayı unutma!', 'Yedekle', openStatsModal), 3500);
        }
      } catch (e) {}
    }

    // Start App
    window.addEventListener('DOMContentLoaded', initApp);
  

// --- DAHA ÖNCE İZLEDİKLERİM SEED ---
    function seedPastMovies() {
      if (isV3()) return;
      const beforeLen = movies.length;
      movies = movies.filter(m => !isDuplicatePastOfInitial(m));
      let added = movies.length !== beforeLen;
      if (!LEGACY.past.length) {
        if (added) saveDataLocalOnly();
        return;
      }
      const tombs = new Map(getTombs().map(t => [t.k, t.ts]));
      LEGACY.past.forEach(p => {
        const have = movies.find(m => m.id === p.id);
        if (have) {
          if (have.status === 'past') {
            // Yalnızca boş alanları doldur; elle ya da güncellemeyle değişenleri geri alma
            if (p.desc && !have.desc) { have.desc = p.desc; added = true; }
            if (!have.duration && p.duration) { have.duration = p.duration; added = true; }
            if (!have.imdb && p.imdb) { have.imdb = p.imdb; added = true; }
            if (p.year && !have.year) { have.year = p.year; added = true; }
            if (p.imdbId && !have.imdbId) { have.imdbId = p.imdbId; added = true; }
            if (p.poster && typeof have.poster !== 'string') { have.poster = p.poster; added = true; }
          }
          return;
        }
        const rec = Object.assign({ status: 'past', rating: 0, userNote: '', tags: [], imdb: 0 }, p, { status: 'past' });
        const t = tombs.get(movieKey(rec));
        if (t && t > (rec.ts || 0)) return;
        movies.push(rec);
        added = true;
      });
      if (added) saveDataLocalOnly();
    }

    // PWA Install Bildirimi & Service Worker Kaydı
    window.addEventListener('appinstalled', () => {
      showToast('SineListem ana ekrana eklendi! 🎬');
    });
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
