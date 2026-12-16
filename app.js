/* News Board · Information Detox - I🧠P
   Shows serving.json one screen at a time: opening line, then each item, then loops.
   Plain JavaScript, no dependencies. Every timer is a single setTimeout that is
   cleared before it is set again, so nothing piles up over days of running. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- settings
  var params = new URLSearchParams(window.location.search);

  var CONFIG = {
    dataUrl: 'serving.json',
    rotateMs: parseDuration(params.get('rotate'), 60 * 60 * 1000), // default 60 minutes
    refreshMs: parseDuration(params.get('refresh'), 5 * 60 * 1000), // default 5 minutes
    retryMs: 60 * 1000,             // retry sooner after a failed fetch
    minMs: 5 * 1000,                // nothing faster than 5 seconds
    fadeMs: 1400,                   // keep in step with --fade in style.css
    cursorHideMs: 3000,
    fetchTimeoutMs: 20000,
    nightlyReloadHour: 4,           // 4 AM local: refresh the page itself once a day
    storageKey: 'newsboard.lastGood.v1',
    quietLine: 'A quiet day. Nothing to catch up on.',
    // Good news only (default). Add ?show=all to the link to see every item again.
    goodNewsOnly: params.get('show') !== 'all',
    noGoodNewsLine: 'No good news made the cut today. Back tomorrow 🌱',
    debug: params.get('debug') === '1'
  };
  CONFIG.rotateMs = Math.max(CONFIG.rotateMs, CONFIG.minMs);
  CONFIG.refreshMs = Math.max(CONFIG.refreshMs, CONFIG.minMs);

  var CATEGORIES = ['rates', 'local', 'ai', 'markets', 'world', 'good_news'];

  // ------------------------------------------------------------------- state
  var state = {
    serving: null,       // last good serving (validated)
    servingKey: '',      // JSON string of it, to spot changes
    screens: [],         // [{type:'opening'}, {type:'item', item}, ...]
    index: 0,
    lastFetchOk: null,
    lastError: ''
  };
  var timers = { rotate: 0, fade: 0, refresh: 0, clock: 0, cursor: 0, reload: 0, resize: 0 };
  var wakeLock = null;

  // -------------------------------------------------------------------- DOM
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    frame: $('frame'),
    stage: $('stage'),
    opening: $('screen-opening'),
    openingDate: $('opening-date'),
    openingText: $('opening-text'),
    openingClock: $('opening-clock'),
    item: $('screen-item'),
    itemEmoji: $('item-emoji'),
    itemText: $('item-text'),
    itemSource: $('item-source'),
    dots: $('dots'),
    debug: $('debug')
  };

  // ---------------------------------------------------------------- helpers
  // "10s", "5m", "1h", "1500ms"; a bare number means minutes.
  function parseDuration(value, fallback) {
    if (!value) return fallback;
    var m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|min|h)?\s*$/i.exec(value);
    if (!m) return fallback;
    var n = parseFloat(m[1]);
    var unit = (m[2] || 'm').toLowerCase();
    var mult = { ms: 1, s: 1000, m: 60000, min: 60000, h: 3600000 }[unit];
    var ms = Math.round(n * mult);
    return ms > 0 ? ms : fallback;
  }

  function isString(v) { return typeof v === 'string'; }

  // Mirrors serving.schema.json. Returns a list of problems (empty = valid).
  function validateServing(d) {
    var errors = [];
    if (!d || typeof d !== 'object' || Array.isArray(d)) return ['top level must be an object'];
    if (d.schema_version !== 1) errors.push('schema_version must be 1');
    if (!isString(d.date)) errors.push('date must be a string');
    if (!isString(d.opening)) errors.push('opening must be a string');
    ['brand', 'timezone', 'updated_at'].forEach(function (k) {
      if (k in d && !isString(d[k])) errors.push(k + ' must be a string');
    });
    if ('quiet' in d && typeof d.quiet !== 'boolean') errors.push('quiet must be true or false');
    if (!Array.isArray(d.items)) {
      errors.push('items must be a list');
    } else {
      if (d.items.length > 5) errors.push('items has more than 5 entries');
      d.items.forEach(function (it, i) {
        var p = 'items[' + i + ']';
        if (!it || typeof it !== 'object' || Array.isArray(it)) { errors.push(p + ' must be an object'); return; }
        if (!isString(it.emoji)) errors.push(p + '.emoji must be a string');
        if (!isString(it.text)) errors.push(p + '.text must be a string');
        if ('category' in it && CATEGORIES.indexOf(it.category) === -1) errors.push(p + '.category is not one of ' + CATEGORIES.join(', '));
        if ('source_name' in it && !isString(it.source_name)) errors.push(p + '.source_name must be a string');
        if ('source_url' in it && !isString(it.source_url)) errors.push(p + '.source_url must be a string');
      });
    }
    return errors;
  }

  function displayItems(serving) {
    return serving.items.filter(function (it) { return it.text.trim() !== ''; });
  }

  // Good news = category "good_news"; if an item has no category, the 🌱 emoji counts.
  function isGoodNews(it) {
    if ('category' in it) return it.category === 'good_news';
    return it.emoji.indexOf('🌱') !== -1;
  }

  // The items that actually go on screen.
  function shownItems(serving) {
    var items = displayItems(serving);
    return CONFIG.goodNewsOnly ? items.filter(isGoodNews) : items;
  }

  // The serving's own opening line, unless the good-news filter removed items
  // (then the editor's line, e.g. "Four calm ones", would no longer be true).
  function openingLine(serving) {
    if (!serving) return CONFIG.quietLine;
    var all = displayItems(serving), shown = shownItems(serving);
    var own = serving.opening.trim();
    if (shown.length === all.length) return own || CONFIG.quietLine;
    if (shown.length === 0) return CONFIG.noGoodNewsLine;
    var day = servingDate(serving.date) || new Date();
    return 'Some good news for your ' + day.toLocaleDateString('en-US', { weekday: 'long' }) + ' 🌱';
  }

  // A serving is worth showing if it has items, or the editor marked the day quiet.
  function isUsable(serving) {
    return displayItems(serving).length > 0 || serving.quiet === true;
  }

  // "2026-12-10" -> "Thursday, December 10" (no timezone shifting).
  function servingDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d.getTime()) ? null : d;
  }
  function formatServingDate(s) {
    var d = servingDate(s);
    return d ? formatDate(d) : '';
  }
  function formatDate(d) {
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function formatClock(d) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function remPx() {
    return parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 10;
  }

  // ---------------------------------------------------------------- storage
  function saveLastGood(serving) {
    try { window.localStorage.setItem(CONFIG.storageKey, JSON.stringify(serving)); } catch (e) { /* storage off: fine */ }
  }
  function loadLastGood() {
    try {
      var raw = window.localStorage.getItem(CONFIG.storageKey);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return validateServing(data).length === 0 && isUsable(data) ? data : null;
    } catch (e) { return null; }
  }

  // -------------------------------------------------------------- rendering
  function buildScreens(serving) {
    var screens = [{ type: 'opening' }];
    if (serving) {
      shownItems(serving).forEach(function (item) { screens.push({ type: 'item', item: item }); });
    }
    return screens;
  }

  function buildDots() {
    var count = state.screens.length - 1; // items only
    while (el.dots.firstChild) el.dots.removeChild(el.dots.firstChild);
    if (count < 2) return;
    for (var i = 0; i < count; i++) el.dots.appendChild(document.createElement('li'));
  }

  function updateDots() {
    var lis = el.dots.children;
    for (var i = 0; i < lis.length; i++) {
      lis[i].className = (i === state.index - 1) ? 'is-active' : '';
    }
  }

  function renderScreen() {
    var screen = state.screens[state.index] || { type: 'opening' };
    if (screen.type === 'opening') {
      var s = state.serving;
      el.openingDate.textContent = (s && formatServingDate(s.date)) || formatDate(new Date());
      el.openingText.textContent = openingLine(s);
      updateClock();
      el.item.hidden = true;
      el.opening.hidden = false;
    } else {
      var it = screen.item;
      el.itemEmoji.textContent = it.emoji;
      el.itemText.textContent = it.text;
      el.itemSource.textContent = it.source_name || '';
      el.itemSource.hidden = !it.source_name;
      el.opening.hidden = true;
      el.item.hidden = false;
    }
    updateDots();
    fitText();
  }

  // Shrink the main text a little if a long item would not fit the screen.
  function fitText() {
    var isOpening = !el.opening.hidden;
    var screenEl = isOpening ? el.opening : el.item;
    var textEl = isOpening ? el.openingText : el.itemText;
    var max = isOpening ? 6.4 : 5.2;   // rem = % of screen height
    var min = isOpening ? 4.4 : 3.6;
    var size = max;
    textEl.style.fontSize = size + 'rem';

    var rem = remPx();
    var kids = screenEl.children;
    var first = null, last = null;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].hidden) continue;
      if (!first) first = kids[i];
      last = kids[i];
    }
    if (!first) return;
    var available = el.stage.clientHeight - 4 * rem; // minus vertical padding
    var guard = 0;
    while (guard++ < 20 && size > min &&
           last.getBoundingClientRect().bottom - first.getBoundingClientRect().top > available) {
      size = Math.max(min, size - 0.2);
      textEl.style.fontSize = size.toFixed(1) + 'rem';
    }
  }

  // Tiny drift of the whole frame, applied while fading, to protect old TVs from burn-in.
  function nudgeFrame() {
    var r = remPx() * 0.5;
    var x = Math.round((Math.random() * 2 - 1) * r);
    var y = Math.round((Math.random() * 2 - 1) * r);
    el.frame.style.transform = 'translate(' + x + 'px,' + y + 'px)';
  }

  // Soft fade out, swap, fade in. Calling again mid-fade simply replaces the pending swap.
  function goTo(index, withFade) {
    clearTimeout(timers.fade);
    clearTimeout(timers.rotate);
    var apply = function () {
      state.index = index;
      renderScreen();
      el.stage.classList.remove('is-faded');
    };
    scheduleRotate(); // counted from the start of the fade, so screens change exactly every `rotate`
    if (!withFade) { apply(); return; }
    el.stage.classList.add('is-faded');
    nudgeFrame();
    timers.fade = setTimeout(apply, CONFIG.fadeMs);
  }

  function scheduleRotate() {
    clearTimeout(timers.rotate);
    if (state.screens.length < 2) return;
    timers.rotate = setTimeout(function () {
      goTo((state.index + 1) % state.screens.length, true);
    }, CONFIG.rotateMs);
  }

  // ------------------------------------------------------------------ clock
  function updateClock() {
    el.openingClock.textContent = formatClock(new Date());
  }
  function scheduleClock() {
    clearTimeout(timers.clock);
    var now = new Date();
    var msToNextMinute = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50;
    timers.clock = setTimeout(function () {
      updateClock();
      scheduleClock();
    }, msToNextMinute);
  }

  // ------------------------------------------------------------------- data
  function applyServing(serving, isFirstPaint) {
    var key = JSON.stringify(serving);
    if (key === state.servingKey) return false;
    state.serving = serving;
    state.servingKey = key;
    state.screens = buildScreens(serving);
    buildDots();
    goTo(0, !isFirstPaint);   // a new serving starts gently from its opening line
    return true;
  }

  function fetchServing() {
    var url = CONFIG.dataUrl + '?t=' + Date.now();
    var controller = ('AbortController' in window) ? new AbortController() : null;
    var timeout = setTimeout(function () { if (controller) controller.abort(); }, CONFIG.fetchTimeoutMs);
    return fetch(url, { cache: 'no-store', signal: controller ? controller.signal : undefined })
      .then(function (res) {
        if (!res.ok) throw new Error('serving.json: HTTP ' + res.status);
        return res.text();
      })
      .then(function (text) {
        var data;
        try { data = JSON.parse(text); } catch (e) { throw new Error('serving.json is not valid JSON'); }
        var errors = validateServing(data);
        if (errors.length) throw new Error('serving.json does not match the schema: ' + errors.join('; '));
        if (!isUsable(data)) throw new Error('serving.json has no items and is not marked quiet');
        return data;
      })
      .then(function (data) { clearTimeout(timeout); return data; },
            function (err) { clearTimeout(timeout); throw err; });
  }

  var firstPaintDone = false;

  function refresh() {
    clearTimeout(timers.refresh);
    requestWakeLock();
    fetchServing().then(function (data) {
      state.lastFetchOk = new Date();
      state.lastError = '';
      if (applyServing(data, !firstPaintDone)) saveLastGood(data);
      firstPaintDone = true;
      updateDebug();
      timers.refresh = setTimeout(refresh, CONFIG.refreshMs);
    }, function (err) {
      // Keep whatever is on screen. If nothing ever loaded, show the calm quiet line.
      state.lastError = err && err.message ? err.message : String(err);
      if (window.console) console.warn('[news board]', state.lastError);
      if (!firstPaintDone) {
        state.screens = buildScreens(null);
        buildDots();
        goTo(0, false);
        firstPaintDone = true;
      }
      updateDebug();
      timers.refresh = setTimeout(refresh, Math.min(CONFIG.retryMs, CONFIG.refreshMs));
    });
  }

  function updateDebug() {
    if (!CONFIG.debug) return;
    el.debug.hidden = false;
    el.debug.textContent =
      (CONFIG.goodNewsOnly ? 'good news only · ' : 'all items · ') + 'rotate ' + Math.round(CONFIG.rotateMs / 1000) + 's · refresh ' + Math.round(CONFIG.refreshMs / 1000) + 's' +
      ' · last ok ' + (state.lastFetchOk ? formatClock(state.lastFetchOk) : '–') +
      (state.serving ? ' · serving ' + state.serving.date : '') +
      (state.lastError ? ' · ' + state.lastError : '');
  }

  // --------------------------------------------------------------- TV bits
  function requestWakeLock() {
    if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
      lock.addEventListener('release', function () { wakeLock = null; });
    }, function () { /* not allowed here (e.g. plain http); the OS setting covers it */ });
  }

  function onPointerMove() {
    document.body.classList.remove('cursor-hidden');
    clearTimeout(timers.cursor);
    timers.cursor = setTimeout(function () {
      document.body.classList.add('cursor-hidden');
    }, CONFIG.cursorHideMs);
  }

  // Once a day, reload the page itself (clears any browser-side build-up and picks up
  // page updates). Only reloads if the site answers, so a network blip never blanks the TV.
  function scheduleNightlyReload() {
    clearTimeout(timers.reload);
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), CONFIG.nightlyReloadHour, Math.floor(Math.random() * 20));
    if (next <= now) next.setDate(next.getDate() + 1);
    timers.reload = setTimeout(tryReload, next - now);
  }
  function tryReload() {
    fetch('index.html?t=' + Date.now(), { cache: 'no-store' }).then(function (res) {
      if (res.ok) window.location.reload();
      else timers.reload = setTimeout(tryReload, 15 * 60 * 1000);
    }, function () {
      timers.reload = setTimeout(tryReload, 15 * 60 * 1000);
    });
  }

  // ------------------------------------------------------------------ start
  function start() {
    document.body.classList.add('cursor-hidden');
    document.addEventListener('mousemove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') requestWakeLock();
    });
    window.addEventListener('resize', function () {
      clearTimeout(timers.resize);
      timers.resize = setTimeout(fitText, 200);
    });

    // Paint the last good serving right away (if this TV has one), then check for news.
    var saved = loadLastGood();
    if (saved) {
      applyServing(saved, true);
      firstPaintDone = true;
    }

    scheduleClock();
    scheduleNightlyReload();
    updateDebug();

    // Re-fit once the bundled font has loaded (text width changes slightly).
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitText);

    refresh();
  }

  start();
})();
