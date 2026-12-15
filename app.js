/* Ellenial Party games — family version.
   Plain JavaScript, no build step, no tracking. One tiny server function: the daily visit +1 (api/visit.js).
   Everything a family types (names, own packs) stays on this phone. */
(function () {
  'use strict';

  // ---------- No zoom (Ellen, 20 Nov 2026) ----------
  // iPhone Safari ignores user-scalable=no, so block its pinch gestures here.
  // Two-finger moves are cancelled; one-finger scrolling still works.
  (function () {
    var stop = function (e) { e.preventDefault(); };
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
      document.addEventListener(t, stop, { passive: false });
    });
    document.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
  })();

  // ---------- Storage (only on this phone; fails quietly in private mode) ----------
  var store = {
    get: function (k, fallback) {
      try { var v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: game still works */ }
    }
  };

  var LANGS = ['sv', 'en'];
  function autoLang() { return (navigator.language || 'en').toLowerCase().indexOf('sv') === 0 ? 'sv' : 'en'; }
  var GAMES = ['pannben', 'imposter', 'charades', 'samething', 'hatt', 'wolf'];

  var S = {
    pbRot: 'l', // PANNBEN: which way the phone is turned sideways (see setRot)
    lang: store.get('ep.lang', null) || autoLang(),
    copy: {},
    packs: {},
    own: store.get('ep.ownPacks', []),
    view: { name: 'home' },
    setup: { game: null, packId: 'animals', ownId: null, level: 'easy', seconds: 60, players: 4, names: [] },
    imp: null,
    round: null,
    groupTotal: 0,
    motion: 'unknown', // 'on' | 'off' | 'unknown'
    st: null,          // Don't say the same thing: the game in progress
    focusAdd: false
  };
  if (LANGS.indexOf(S.lang) < 0) S.lang = 'en';
  if (!Array.isArray(S.own)) S.own = [];

  var app = document.getElementById('app');
  // TV mode: tv.ellenial.app (or ?tv) runs in a TV's own browser, played with the remote:
  // arrows move between buttons, OK presses, Back leaves. Only games that suit one shared screen.
  var TV = /^tv\./.test(location.hostname) || /[?&]tv(=|&|$)/.test(location.search);
  var TV_GAMES = ['samething'];
  if (TV) document.documentElement.classList.add('tv');

  // ---------- Helpers ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function t(path, vars) {
    var v = path.split('.').reduce(function (o, k) { return o && o[k] !== undefined ? o[k] : undefined; }, S.copy);
    if (v === undefined) return path;
    v = String(v);
    if (vars) Object.keys(vars).forEach(function (k) { v = v.split('{' + k + '}').join(vars[k]); });
    return v;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function saveOwn() { store.set('ep.ownPacks', S.own); }

  var I = {
    back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    pause: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14"/><path d="M15 5v14"/></svg>',
    minus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
    eye: '<svg class="big" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    chat: '<svg class="big" width="72" height="72" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01"/><path d="M12 11h.01"/><path d="M15.5 11h.01"/></svg>',
    phone: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M8 3l4 3 4-3"/></svg>',
    phoneSmall: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/></svg>',
    up: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>',
    down: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>',
    moon: '<svg class="w-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    moonBig: '<svg class="big" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/><path d="M17 3.5v3"/><path d="M15.5 5h3"/></svg>',
    sun: '<svg class="w-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>',
    users: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/></svg>',
    // Ellen's drawings, one per game (8 Nov 2026), in place of the old line icons. Also in ellenial.app/drawings.
    game: ['pannben', 'imposter', 'charades', 'samething', 'hatt', 'wolf', 'packs'].reduce(function (o, g) {
      o[g] = '<img src="art/game-' + g + '.webp" alt="" width="74" height="74" decoding="async">';
      return o;
    }, {})
  };

  function backBtn(act, label) {
    return '<button type="button" class="round-btn" data-act="' + act + '" aria-label="' + esc(label || t('back')) + '">' + I.back + '</button>';
  }
  // Two rows, the same in every Ellenial app (Ellen, 8–15 Dec 2026): icon, "Ellenial" and the app's name on
  // top with a thin line under it; then ☰ settings, Back (inner screens), the screen's own buttons, "?" last.
  // The home screen's name is its h1; inner screens put their own h1 under the header.
  function appHead(backAct, isHome, extra) {
    var tag = isHome ? 'h1' : 'span';
    return '<header class="app-head"><div class="es-row1 brand-row"><img class="brand-icon" src="icons/icon-192.png" alt="" width="44" height="44">' +
      '<span class="brand-name"><span class="ellenial-eyebrow">Ellenial</span><' + tag + ' class="app-title">' + esc(t('appName')) + '</' + tag + '></span></div>' +
      '<div class="es-row2">' + menuBtn() + (backAct ? backBtn(backAct) : '') + '<span class="es-push"></span>' + (extra || '') + helpBtn() + '</div></header>';
  }
  // The shared Ellenial ☰ (ellenial-settings.js): opens Settings with language first, then theme.
  function menuBtn() {
    return '<button type="button" class="es-menu" data-act="settings" aria-haspopup="dialog" aria-label="' + esc(t('settings.label')) + '">' +
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>';
  }

  // ---------- Words ----------
  function builtIn() { return (S.packs[S.lang] && S.packs[S.lang].packs) || []; }
  function packsFor(game) { return builtIn().filter(function (p) { return p.games.indexOf(game) >= 0; }); }
  function ownPack(id) { return S.own.filter(function (p) { return p.id === id; })[0] || null; }

  function wordPool() {
    var st = S.setup;
    if (st.ownId) {
      var op = ownPack(st.ownId);
      return op ? op.words.map(function (w) { return { word: w, cat: op.name }; }) : [];
    }
    var list = st.packId === 'mix' ? packsFor(st.game) : builtIn().filter(function (p) { return p.id === st.packId; });
    var out = [];
    list.forEach(function (p) {
      (p.levels[st.level] || []).forEach(function (w) { out.push({ word: w, cat: p.name }); });
    });
    return out;
  }
  // Words already shown on this phone, per word list (lang|game|pack|own pack|level), so nothing
  // comes back until the whole list has been used, across turns, reloads and "Next turn" (20 Nov 2026:
  // PANNBEN repeated animals in one round, because Animals/Easy has 15 words and the old deck reshuffled
  // as soon as it ran out, even mid-turn).
  function poolKey() { var st = S.setup; return [S.lang, st.game, st.packId, st.ownId, st.level].join('|'); }
  function seenAll() { var v = store.get('ep.seen', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  // The other levels of the same pack(s): borrowed only when one turn alone has used up the whole list.
  function extraPool() {
    var st = S.setup;
    if (st.ownId) return [];
    var list = st.packId === 'mix' ? packsFor(st.game) : builtIn().filter(function (p) { return p.id === st.packId; });
    var out = [];
    ['easy', 'medium', 'hard'].forEach(function (lv) {
      if (lv === st.level) return;
      list.forEach(function (p) { (p.levels[lv] || []).forEach(function (w) { out.push({ word: w, cat: p.name }); }); });
    });
    return out;
  }
  // Returns null when this turn has shown every word there is (the turn then ends, see nextWord).
  function draw() {
    var key = poolKey(), all = seenAll();
    var seen = Array.isArray(all[key]) ? all[key] : [];
    var r = S.round;
    var turn = r && r.game === S.setup.game && r.shown ? r.shown : null;
    function notInTurn(w) { return !turn || turn.indexOf(w.word) < 0; }
    var pool = wordPool();
    var fresh = pool.filter(function (w) { return seen.indexOf(w.word) < 0 && notInTurn(w); });
    if (!fresh.length) {
      // Every word has been shown on this phone: start over, but never with this turn's words or the last one.
      seen = [];
      fresh = pool.filter(function (w) { return notInTurn(w) && w.word !== S.lastWord; });
    }
    if (!fresh.length && turn) fresh = extraPool().filter(notInTurn);
    if (!fresh.length) return null;
    var item = fresh[Math.floor(Math.random() * fresh.length)];
    seen.push(item.word); all[key] = seen; store.set('ep.seen', all);
    if (turn) turn.push(item.word);
    S.lastWord = item.word;
    return item;
  }
  function selectionValid() {
    var st = S.setup;
    if (st.ownId) { var op = ownPack(st.ownId); return !!op && op.words.length >= 3; }
    return wordPool().length > 0;
  }

  // ---------- Timer, wake lock, motion ----------
  var timerId = null;
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function startTimer(onEnd) {
    stopTimer();
    var r = S.round;
    r.endsAt = Date.now() + r.seconds * 1000;
    timerId = setInterval(function () {
      var left = Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000));
      if (left !== r.left) { r.left = left; paintTimer(); }
      if (left <= 0) { stopTimer(); onEnd(); }
    }, 200);
  }
  function fmt(sec) { var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function paintTimer() {
    var r = S.round; if (!r) return;
    var els = app.querySelectorAll('[data-timer]');
    for (var i = 0; i < els.length; i++) els[i].textContent = fmt(r.left);
    var ring = app.querySelector('.ring');
    if (ring) {
      var c = 2 * Math.PI * 56;
      ring.querySelector('.fill').style.strokeDashoffset = String(c * (1 - r.left / r.seconds));
      ring.classList.toggle('low', r.left <= 10);
      ring.querySelector('svg').setAttribute('aria-label', r.left + ' s');
    }
  }

  var wakeLock = null;
  function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) {
        navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; l.addEventListener('release', function () { wakeLock = null; }); }).catch(function () {});
      } else if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
    } catch (e) { /* not supported: fine */ }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S.round && S.round.stage === 'play') keepAwake(true);
  });

  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // Ask for motion access (iPhone needs a tap first). Resolves to true when tilt can work.
  function askMotion() {
    var D = window.DeviceOrientationEvent;
    if (!D) return Promise.resolve(false);
    if (typeof D.requestPermission === 'function') {
      return D.requestPermission().then(function (r) { return r === 'granted'; }).catch(function () { return false; });
    }
    return Promise.resolve(true);
  }
  // Tilt detection. Phone held sideways and upright on the forehead: |gamma| is near 90.
  // Tilting the screen towards the floor or the ceiling brings |gamma| towards 0;
  // |beta| tells which way: near 180 = screen facing the floor (correct), near 0 = facing up (pass).
  var tilt = { armed: false, seen: false };
  // Which way the phone is turned sideways. iPhone ignores orientation lock for web pages,
  // so when the screen stays portrait the play screen is rotated by CSS instead (.rot-l / .rot-r).
  // zx = how far the phone's right edge points up (+1) or down (-1); continuous through the
  // gamma/beta flip that happens when the screen passes vertical on the forehead.
  function setRot(e) {
    var d = Math.PI / 180;
    var zx = -Math.sin(e.gamma * d) * Math.cos(e.beta * d);
    if (Math.abs(zx) < 0.8) return; // only decide while the phone is clearly sideways
    var side = zx > 0 ? 'l' : 'r';
    if (side === S.pbRot) return;
    S.pbRot = side;
    var el = app.querySelector('.pb');
    if (el) { el.classList.remove('rot-l', 'rot-r'); el.classList.add('rot-' + side); }
  }
  function onOrient(e) {
    if (e.gamma === null || e.beta === null) return;
    tilt.seen = true;
    var r = S.round;
    if (!r || r.game !== 'pannben' || (r.stage !== 'play' && r.stage !== 'count')) return;
    setRot(e);
    if (r.stage !== 'play') return;
    var g = Math.abs(e.gamma), b = Math.abs(e.beta);
    if (g > 65) { tilt.armed = true; return; }
    if (!tilt.armed || g > 35 || Date.now() < r.lockUntil) return;
    tilt.armed = false;
    pbAnswer(b > 90);
  }
  function listenTilt(on) {
    window.removeEventListener('deviceorientation', onOrient);
    if (on) { tilt.armed = false; window.addEventListener('deviceorientation', onOrient); }
  }

  function goFull(on, noLock) {
    try {
      if (on) {
        var el = document.documentElement;
        var req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req && !document.fullscreenElement) {
          var p = req.call(el);
          if (p && p.then) p.then(function () {
            if (noLock) return;
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
          }).catch(function () {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      }
    } catch (e) { /* iPhone Safari: no fullscreen for pages, that's fine */ }
  }

  function endRound() {
    stopTimer(); keepAwake(false); listenTilt(false);
    if (S.round && S.round.game === 'pannben') goFull(false);
    stEnd();
    if (WOLF && S.view.name !== 'wolf') WOLF.stop();
  }

  // ---------- Views ----------
  function viewTvHome() {
    var h = '<div class="tvh"><div class="tvh-head"><div><h1><span class="ellenial-eyebrow">Ellenial</span>' + esc(t('appName')) + '</h1><p>' + esc(t('tv.tagline')) + '</p></div>' +
      menuBtn() + '</div>' +
      '<div class="tvh-cards">';
    TV_GAMES.forEach(function (g, i) {
      h += '<button type="button" class="tvh-card" data-act="open" data-arg="' + g + '"' + (i === 0 ? ' data-tvfocus' : '') + '>' +
        '<span class="game-icon gi-' + g + '">' + I.game[g] + '</span>' +
        '<span class="game-text"><span class="tvh-name">' + esc(t('games.' + g + '.name')) + '</span>' +
        '<span class="tvh-desc">' + esc(t('games.' + g + '.desc')) + '</span></span></button>';
    });
    return h + '</div><p class="tvh-more">' + esc(t('tv.more')) + '</p></div>';
  }
  // The shared Ellenial footer (9 Nov 2026): same lines and order in every app. Not on the TV screen.
  function sharedFoot() {
    return '<footer class="ell-foot"><div class="ell-shared">' +
      '<p><a href="https://ellenial.app/drawings">' + esc(t('footerDrawn')) + '</a>' + esc(t('footerRest')) + '</p>' +
      '<p>' + esc(t('footPromise')) + '</p>' +
      '<p>' + esc(t('footCounter')) + '</p>' +
      '<p><a href="https://ellenial.app">' + esc(t('footTool')) + '</a> · <a href="https://github.com/phoenixcyberpunk/ellenial-party-games">' + esc(t('footSource')) + '</a> · <a href="https://ellenial.app/thanks">' + esc(t('footThanks')) + '</a> · <a href="' + esc(t('footFeedbackUrl')) + '">' + esc(t('footFeedback')) + '</a></p>' +
      '</div></footer>';
  }
  // The shared Ellenial "?" (ellenial-help.js, decided 8 Nov 2026): help only when someone asks for it.
  function helpBtn() {
    if (TV || !window.EllenialHelp) return '';
    return '<button type="button" class="eh-q" data-act="help" aria-haspopup="dialog" aria-label="' + esc(S.copy.help.label) + '">?</button>';
  }
  function mark(sym) { return '<span aria-hidden="true">' + sym + ' </span>'; } // never colour alone
  function viewHome() {
    if (TV) return viewTvHome();
    var draft = S.packs[S.lang] && S.packs[S.lang].draft;
    // Icon, eyebrow and buttons share the top row; the name gets the full width below,
    // so a long name (Sällskapsspel) never pushes the "?" off the screen (20 Nov 2026).
    var h = appHead(null, true) + '<p class="home-tagline">' + esc(t('tagline')) + '</p>';
    if (draft) h += '<p class="draft">' + esc(t('draftBanner')) + '</p>';
    h += '<div class="cards">';
    GAMES.forEach(function (g) {
      var sub = t('games.' + g + '.sub');
      h += '<button type="button" class="game-card" data-act="open" data-arg="' + g + '">' +
        '<span class="game-icon gi-' + g + '">' + I.game[g] + '</span>' +
        '<span class="game-text"><span class="game-name">' + esc(t('games.' + g + '.name')) +
        (sub ? '<span class="game-sub">' + esc(sub) + '</span>' : '') + '</span>' +
        '<span class="game-desc">' + esc(t('games.' + g + '.desc')) + '</span>' +
        '<span class="game-meta">' + esc(t('games.' + g + '.meta')) + '</span></span></button>';
    });
    h += '<button type="button" class="game-card" data-act="packs">' +
      '<span class="game-icon gi-packs">' + I.game.packs + '</span>' +
      '<span class="game-text"><span class="game-name">' + esc(t('yourPacks')) + '</span>' +
      '<span class="game-desc">' + esc(t('yourPacksDesc')) + '</span></span></button>';
    h += '</div><div class="foot-wrap">' + sharedFoot() + '</div>';
    return h;
  }

  function viewSetup() {
    var st = S.setup, g = st.game;
    var h = appHead('home') + '<h1 class="screen-title">' + esc(t('games.' + g + '.name')) + '</h1>';

    if (g === 'imposter') {
      h += '<section class="group"><h2 class="label">' + esc(t('setup.players')) + '</h2>' +
        '<div class="stepper"><button type="button" class="step-btn" data-act="fewer" aria-label="' + esc(t('setup.fewer')) + '"' + (st.players <= 3 ? ' disabled' : '') + '>' + I.minus + '</button>' +
        '<span class="step-num" aria-live="polite">' + st.players + '</span>' +
        '<button type="button" class="step-btn plus" data-act="more" aria-label="' + esc(t('setup.more')) + '"' + (st.players >= 12 ? ' disabled' : '') + '>' + I.plus + '</button></div>' +
        '<p class="help">' + esc(t('setup.playersHelp')) + '</p></section>';
      h += '<section class="group"><h2 class="label">' + esc(t('setup.names')) + '</h2><div class="names">';
      for (var i = 0; i < st.players; i++) {
        var ph = t('setup.playerN', { n: i + 1 });
        h += '<input type="text" maxlength="20" autocomplete="off" data-name="' + i + '" aria-label="' + esc(ph) + '" placeholder="' + esc(ph) + '" value="' + esc(st.names[i] || '') + '">';
      }
      h += '</div><p class="help">' + esc(t('setup.namesHelp')) + '</p></section>';
    }

    h += '<section class="group"><h2 class="label">' + esc(t('setup.pack')) + '</h2><div class="chips">';
    packsFor(g).forEach(function (p) {
      var on = !st.ownId && st.packId === p.id;
      h += '<button type="button" class="chip" data-act="pack" data-arg="' + esc(p.id) + '" aria-pressed="' + on + '">' + esc(p.name) + '</button>';
    });
    h += '<button type="button" class="chip" data-act="pack" data-arg="mix" aria-pressed="' + (!st.ownId && st.packId === 'mix') + '">' + esc(t('setup.mix')) + '</button></div>';
    if (S.own.length) {
      h += '<div class="chips"><span class="help">' + esc(t('setup.ownPacks')) + '</span>';
      S.own.forEach(function (p) {
        h += '<button type="button" class="chip own" data-act="own" data-arg="' + esc(p.id) + '" aria-pressed="' + (st.ownId === p.id) + '">' + esc(p.name) + ' · ' + p.words.length + '</button>';
      });
      h += '</div>';
    }
    h += '</section>';

    h += '<section class="group"><h2 class="label">' + esc(t('setup.level')) + '</h2><div class="seg" role="group" aria-label="' + esc(t('setup.level')) + '">';
    ['easy', 'medium', 'hard'].forEach(function (l) {
      h += '<button type="button" data-act="level" data-arg="' + l + '" aria-pressed="' + (!st.ownId && st.level === l) + '"' + (st.ownId ? ' disabled' : '') + '>' + esc(t('setup.levels.' + l)) + '</button>';
    });
    h += '</div><p class="help">' + esc(st.ownId ? t('setup.ownLevel') : t('setup.levelHelp.' + st.level)) + '</p></section>';

    if (g !== 'imposter') {
      h += '<section class="group"><h2 class="label">' + esc(t('setup.round')) + '</h2><div class="seg" role="group" aria-label="' + esc(t('setup.round')) + '">';
      [45, 60, 90].forEach(function (s) {
        h += '<button type="button" data-act="secs" data-arg="' + s + '" aria-pressed="' + (st.seconds === s) + '">' + esc(t('setup.seconds', { n: s })) + '</button>';
      });
      h += '</div></section>';
    }

    var ok = selectionValid();
    h += '<div class="bottom">';
    if (g === 'pannben') h += '<div class="tip">' + I.phone + '<p>' + esc(t('setup.pannbenTip')) + '</p></div>';
    if (g === 'charades') h += '<div class="tip">' + I.users + '<p>' + esc(t('setup.charadesTip')) + '</p></div>';
    if (!ok) h += '<p class="center-text">' + esc(st.ownId ? t('packs.needWords') : t('setup.emptyPack')) + '</p>';
    h += '<button type="button" class="btn btn-primary" data-act="begin"' + (ok ? '' : ' disabled') + '>' + esc(t('start')) + '</button></div>';
    return h;
  }

  // ----- Imposter -----
  function impName(i) {
    var n = (S.setup.names[i] || '').trim();
    return n || t('setup.playerN', { n: i + 1 });
  }
  function impNew() {
    var n = S.setup.players, item = draw() || { word: '—', cat: '' };
    S.imp = { n: n, word: item.word, cat: item.cat, imposter: Math.floor(Math.random() * n), starter: Math.floor(Math.random() * n), i: 0, open: false, stage: 'pass' };
  }
  function viewImposter() {
    var m = S.imp;
    var h = '<div class="bar center">' + backBtn('setup') + '<span class="bar-title">' + esc(t('games.imposter.name')) + '</span><span class="spacer"></span></div>';
    if (m.stage === 'pass') {
      h += '<div class="progress"><p>' + esc(t('imposter.playerOf', { i: m.i + 1, n: m.n })) + '</p><div class="dots" aria-hidden="true">';
      for (var d = 0; d < m.n; d++) h += '<span class="dot' + (d < m.i ? ' done' : d === m.i ? ' now' : '') + '"></span>';
      h += '</div></div>';
      if (!m.open) {
        h += '<button type="button" class="stage" data-act="peek">' + I.eye +
          '<span class="stage-text soft">' + esc(t('imposter.passTo', { name: impName(m.i) })) + '</span>' +
          '<span class="stage-title">' + esc(t('imposter.tapToSee')) + '</span>' +
          '<span class="stage-text soft">' + esc(t('imposter.noPeeking')) + '</span></button>';
      } else if (m.i === m.imposter) {
        h += '<div class="stage night" aria-live="polite"><span class="big-word">' + esc(t('imposter.youAreImposter')) + '</span>' +
          '<span class="stage-text">' + esc(t('imposter.imposterHint', { cat: m.cat })) + '</span></div>';
      } else {
        h += '<div class="stage teal" aria-live="polite"><span class="kicker">' + esc(t('imposter.yourWord')) + '</span>' +
          '<span class="big-word">' + esc(m.word) + '</span><span class="stage-text">' + esc(m.cat) + '</span></div>';
      }
      if (m.open) h += '<button type="button" class="btn btn-primary" data-act="hide">' + esc(m.i === m.n - 1 ? t('imposter.hideLast') : t('imposter.hideAndPass')) + '</button>';
    } else if (m.stage === 'talk') {
      h += '<div class="stage">' + I.chat + '<span class="stage-title">' + esc(t('imposter.allSeen')) + '</span>' +
        '<span class="stage-text soft">' + esc(t('imposter.takeTurns', { name: impName(m.starter) })) + '</span>' +
        '<span class="stage-title" style="margin-top:12px">' + esc(t('imposter.talkIt')) + '</span>' +
        '<span class="stage-text soft">' + esc(t('imposter.talkItDesc')) + '</span></div>' +
        '<button type="button" class="btn btn-primary" data-act="impwho">' + esc(t('imposter.reveal')) + '</button>';
    } else if (m.stage === 'who') {
      h += '<div class="stage night" aria-live="polite"><span class="kicker">' + esc(t('imposter.wasImposter')) + '</span>' +
        '<span class="big-word">' + esc(impName(m.imposter)) + '</span>' +
        '<span class="stage-text">' + esc(t('imposter.lastGuess', { name: impName(m.imposter) })) + '</span></div>' +
        '<button type="button" class="btn btn-primary" data-act="impword">' + esc(t('imposter.showWord')) + '</button>';
    } else {
      h += '<div class="stage teal" aria-live="polite"><span class="kicker">' + esc(t('imposter.wordWas')) + '</span>' +
        '<span class="big-word">' + esc(m.word) + '</span><span class="stage-text">' + esc(m.cat) + '</span>' +
        '<span class="stage-text" style="margin-top:8px">' + esc(t('imposter.guessedIt')) + '</span></div>' +
        '<div class="btn-row"><button type="button" class="btn btn-secondary" data-act="home">' + esc(t('done')) + '</button>' +
        '<button type="button" class="btn btn-primary" data-act="impagain">' + esc(t('imposter.newWord')) + '</button></div>' +
        '<p class="center-text">' + esc(t('imposter.newWordHelp')) + '</p>';
    }
    return h;
  }

  // ----- Charades & PANNBEN shared -----
  function newRound(game) {
    S.round = { game: game, stage: 'ready', seconds: S.setup.seconds, left: S.setup.seconds, turn: 0, item: null, lockUntil: 0, flash: '', shown: [] };
  }
  function nextWord() {
    var r = S.round, item = draw();
    if (!item) { // this turn has used every word in the list: end it rather than repeat one
      r.stage = 'end'; r.outOfWords = true; endRound(); go({ name: r.game }); return false;
    }
    r.item = item; r.lockUntil = Date.now() + 700; return true;
  }
  function viewTimesUp() {
    var g = S.round.game;
    return '<div class="bar center">' + backBtn('setup') + '<span class="bar-title">' + esc(t('games.' + g + '.name')) + '</span><span class="spacer"></span></div>' +
      '<div class="stage yellow" aria-live="polite"><span class="stage-title">' + esc(t(S.round.outOfWords ? 'outOfWords' : 'timesUp')) + '</span>' +
      // Charades starts without scores (decided 29 Oct); PANNBEN shows the group's running total.
      (g === 'charades'
        ? '<span class="stage-text" style="font-weight:700">' + esc(t('charades.wellActed')) + '</span>'
        : '<span class="kicker" style="margin-top:20px">' + esc(t('groupSoFar')) + '</span>' +
          '<span class="total">' + S.groupTotal + '</span>' +
          '<span class="stage-text" style="font-weight:700">' + esc(t('wordsTogether')) + '</span>') + '</div>' +
      '<p class="center-text">' + esc(t('handOn')) + '</p>' +
      '<div class="bottom" style="margin-top:0"><button type="button" class="btn btn-primary" data-act="nextturn">' + esc(t('nextTurn')) + '</button>' +
      '<button type="button" class="btn btn-secondary" data-act="home">' + esc(t('doneForNow')) + '</button></div>';
  }

  function viewCharades() {
    var r = S.round;
    if (r.stage === 'end') return viewTimesUp();
    if (r.stage === 'ready') {
      return '<div class="bar center">' + backBtn('setup') + '<span class="bar-title">' + esc(t('games.charades.name')) + '</span><span class="spacer"></span></div>' +
        '<div class="stage">' + I.eye + '<span class="stage-title">' + esc(t('charades.nextActor')) + '</span>' +
        '<span class="stage-text soft">' + esc(t('charades.nextActorDesc')) + '</span></div>' +
        '<button type="button" class="btn btn-primary" data-act="chgo">' + esc(t('charades.ready')) + '</button>';
    }
    var c = 2 * Math.PI * 56;
    return '<div class="bar center"><button type="button" class="round-btn" data-act="stopround" aria-label="' + esc(t('pause')) + '">' + I.pause + '</button>' +
      '<span class="spacer"></span></div>' +
      '<div class="ring"><svg viewBox="0 0 132 132" role="img" aria-label="' + r.left + ' s"><circle class="track" cx="66" cy="66" r="56" fill="none" stroke-width="10"/>' +
      '<circle class="fill" cx="66" cy="66" r="56" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - r.left / r.seconds)).toFixed(1) + '"/></svg>' +
      '<span data-timer>' + fmt(r.left) + '</span></div>' +
      '<div class="stage"><span class="kicker" style="color:var(--muted)">' + esc(t('charades.actThis')) + '</span>' +
      '<span class="big-word">' + esc(r.item.word) + '</span>' +
      (S.setup.ownId ? '' : '<span class="pill">' + esc(t('setup.levels.' + S.setup.level)) + '</span>') + '</div>' +
      '<p class="center-text">' + esc(t('charades.rules')) + '</p>' +
      '<div class="btn-row"><button type="button" class="btn btn-secondary" data-act="chskip">' + esc(t('charades.skip')) + '</button>' +
      '<button type="button" class="btn btn-primary" data-act="chgot">' + esc(t('charades.gotIt')) + '</button></div>';
  }

  function viewPannben() {
    var r = S.round;
    if (r.stage === 'end') return viewTimesUp();
    if (r.stage === 'ready') {
      return '<div class="bar center">' + backBtn('setup') + '<span class="bar-title">' + esc(t('games.pannben.name')) + '</span><span class="spacer"></span></div>' +
        '<div class="stage yellow"><span class="stage-title">' + esc(t('pannben.getReady')) + '</span>' +
        '<span class="stage-text">' + esc(t('pannben.howTo')) + '</span>' +
        '<span class="stage-text" style="font-weight:700">' + esc(t('pannben.tiltHow')) + '</span></div>' +
        '<p class="center-text">' + esc(S.motion === 'off' ? t('pannben.noMotion') : t('pannben.motionNote')) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="pbgo">' + esc(t('start')) + '</button>';
    }
    if (r.stage === 'count') {
      return '<div class="pb rot-' + S.pbRot + '"><div class="pb-mid"><span class="pb-count" aria-live="assertive">' + r.count + '</span></div></div>';
    }
    var flash = r.flash ? ' ' + r.flash : '';
    var label = r.flash === 'ok' ? t('pannben.correct') : r.flash === 'skip' ? t('pannben.passed') : r.item.word;
    var labelHtml = (r.flash === 'ok' ? mark('✓') : r.flash === 'skip' ? mark('✕') : '') + esc(label);
    return '<div class="pb rot-' + S.pbRot + flash + '">' +
      '<div class="pb-top"><button type="button" class="round-btn" data-act="stopround" aria-label="' + esc(t('pause')) + '">' + I.pause + '</button>' +
      '<span class="pb-badge">' + esc(t('groupSoFar')) + ': ' + S.groupTotal + '</span>' +
      '<span class="pb-time" data-timer>' + fmt(r.left) + '</span></div>' +
      '<div class="pb-mid" aria-live="polite"><span class="pb-word">' + labelHtml + '</span>' +
      (r.flash ? '' : '<span class="pb-cat">' + esc(r.item.cat) + (S.setup.ownId ? '' : ' · ' + esc(t('setup.levels.' + S.setup.level))) + '</span>') + '</div>' +
      '<div class="pb-bottom"><button type="button" class="pb-btn pb-pass" data-act="pbpass">' + I.up + esc(t('pannben.pass')) + '</button>' +
      '<span class="pb-hint">' + esc(t('pannben.tiltHow')) + '</span>' +
      '<button type="button" class="pb-btn pb-got" data-act="pbgot">' + esc(t('pannben.gotIt')) + I.down + '</button></div></div>';
  }
  function pbAnswer(correct) {
    var r = S.round;
    if (!r || r.stage !== 'play' || r.flash) return;
    if (correct) { S.groupTotal++; buzz(60); } else { buzz([30, 40, 30]); }
    r.flash = correct ? 'ok' : 'skip';
    render();
    setTimeout(function () {
      if (S.round !== r || r.stage !== 'play') return;
      r.flash = ''; if (nextWord()) render();
    }, 650);
  }

  // ----- Don't say the same thing -----
  // Two players, one (big) screen. A category shows alone for a moment (ST_READ), then counts
  // down from 3; on zero both say something
  // from it. Same answer = one point for the pair, and fewer points is better.
  // Categories come from packs/<lang>.json "categories"; see stNextCat for how they're drawn.
  var ST_ROUND = 10; // categories per round
  var ST_READ = 2000; // ms the category shows on its own before the 3-2-1, time to read and think
  var stTimer = null;
  function stClear() { if (stTimer) { clearTimeout(stTimer); stTimer = null; } }
  function stEnd() {
    stClear();
    if (S.st) { keepAwake(false); goFull(false); S.st = null; }
  }
  function stCats() { return (S.packs[S.lang] && S.packs[S.lang].categories) || []; }
  // Categories are drawn from what this phone/TV hasn't shown yet, remembered across rounds,
  // reloads and "New players" (by name, so editing the list never breaks it). Only when every
  // category has come up does it start over, and even then the last round's ones wait a round.
  function stSeenKey() { return 'ep.stSeen.' + S.lang; }
  function stNextCat() {
    var cats = stCats();
    var seen = store.get(stSeenKey(), []);
    if (!Array.isArray(seen)) seen = [];
    seen = seen.filter(function (c) { return cats.indexOf(c) !== -1; });
    var left = [];
    cats.forEach(function (c, i) { if (seen.indexOf(c) === -1) left.push(i); });
    if (!left.length) {
      seen = seen.slice(-ST_ROUND);
      cats.forEach(function (c, i) { if (seen.indexOf(c) === -1) left.push(i); });
      if (!left.length) { seen = []; left = cats.map(function (c, i) { return i; }); }
    }
    var pick = left[Math.floor(Math.random() * left.length)];
    seen.push(cats[pick]);
    store.set(stSeenKey(), seen);
    return pick;
  }
  function stNew() {
    stClear();
    S.st = { stage: 'ready', ready: [false, false], points: 0, i: 0, cat: -1, count: 3, flash: '' };
  }
  function stCount() {
    var m = S.st;
    m.cat = stNextCat(); m.i++; m.count = 3; m.flash = ''; m.stage = 'read';
    render();
    stClear();
    stTimer = setTimeout(function () {
      if (S.st !== m || m.stage !== 'read') return;
      m.stage = 'count'; render(); stTick();
    }, ST_READ);
  }
  function stTick() {
    stClear();
    stTimer = setTimeout(function () {
      var m = S.st; if (!m || m.stage !== 'count') return;
      m.count--;
      if (m.count <= 0) { m.stage = 'say'; buzz(80); }
      render();
      if (m.stage === 'count') stTick();
    }, 1000);
  }
  function stAnswer(same) {
    var m = S.st;
    if (!m || m.stage !== 'say' || m.flash) return;
    if (same) { m.points++; buzz([30, 40, 30]); }
    m.flash = same ? 'same' : 'diff';
    render();
    stClear();
    stTimer = setTimeout(function () {
      if (S.st !== m) return;
      if (m.i >= ST_ROUND) { m.stage = 'end'; m.flash = ''; keepAwake(false); render(); }
      else stCount();
    }, same ? 1100 : 600);
  }
  function stReady(who) {
    var m = S.st; if (!m || m.stage !== 'ready') return;
    if (who === 'both') { m.ready = [true, true]; } else { m.ready[Number(who)] = true; }
    render();
    if (m.ready[0] && m.ready[1]) {
      goFull(true, true); keepAwake(true);
      stClear();
      stTimer = setTimeout(function () { if (S.st === m && m.stage === 'ready') stCount(); }, 450);
    }
  }
  function viewSameThing() {
    var m = S.st;
    var top = function (left) {
      return '<div class="st-top">' + left +
        (m.stage === 'ready' ? '<span class="spacer"></span>' : '<span class="st-badge">' + esc(t('samething.catOf', { i: m.i, n: ST_ROUND })) + '</span>') +
        '<span class="st-badge st-pts">' + esc(t('samething.points', { n: m.points })) + '</span></div>';
    };
    var h = '<div class="st' + (m.flash ? ' ' + m.flash : '') + '">';
    if (m.stage === 'ready') {
      h += top(backBtn('home')) +
        '<div class="st-mid"><span class="st-title">' + esc(t('games.samething.name')) + '</span>' +
        '<span class="st-ask">' + esc(t('samething.ready')) + '</span>' +
        '<span class="st-how">' + esc(t('samething.how')) + '</span></div>' +
        '<div class="st-buttons">';
      if (TV) {
        h += '<button type="button" class="st-big st-go st-one" data-act="stready" data-arg="both" data-tvfocus>' + esc(t('tv.weReady')) + '</button>';
      } else [0, 1].forEach(function (p) {
        var on = m.ready[p];
        h += '<button type="button" class="st-ready' + (on ? ' on' : '') + '" data-act="stready" data-arg="' + p + '" aria-pressed="' + on + '">' +
          '<span class="st-who">' + esc(t('samething.p' + (p + 1))) + '</span>' +
          '<span>' + (on ? mark('✓') : '') + esc(on ? t('samething.isReady') : t('samething.imReady')) + '</span></button>';
      });
      h += '</div>' + (TV ? '<p class="st-keys">' + esc(t('tv.remoteHint')) + '</p>'
        : '<p class="st-keys kb">' + esc(t('samething.keysHint')) + '</p><p class="st-keys">' + esc(t('tv.phoneTip')) + '</p>');
    } else if (m.stage === 'end') {
      var msg = m.points === 0 ? 'msg0' : m.points <= 3 ? 'msgFew' : 'msgMany';
      h += top('<button type="button" class="round-btn" data-act="home" aria-label="' + esc(t('done')) + '">' + I.x + '</button>') +
        '<div class="st-mid" aria-live="polite"><span class="st-ask">' + esc(t('samething.roundOver')) + '</span>' +
        '<span class="st-total">' + m.points + '</span>' +
        '<span class="st-how" style="font-weight:700">' + esc(t('samething.pointsLabel')) + ' · ' + esc(t('samething.fewerBetter')) + '</span>' +
        '<span class="st-how">' + esc(t('samething.' + msg)) + '</span></div>' +
        '<div class="st-buttons"><button type="button" class="st-big st-neutral" data-act="stnewp">' + esc(t('samething.newPlayers')) + '</button>' +
        '<button type="button" class="st-big st-go" data-act="stagain" data-tvfocus>' + esc(t('samething.again')) + '</button></div>' +
        '<p class="st-keys">' + esc(t('samething.againHelp')) + '</p>';
    } else {
      var saying = m.stage === 'say', reading = m.stage === 'read';
      var cat = stCats()[m.cat] || '—';
      var under = m.flash === 'same' ? t('samething.flashSame') : m.flash === 'diff' ? t('samething.flashDiff') : saying ? t('samething.sayIt') : String(m.count);
      h += top('<button type="button" class="round-btn" data-act="home" aria-label="' + esc(t('pause')) + '">' + I.pause + '</button>') +
        '<div class="st-mid"><span class="st-cat">' + esc(cat) + '</span>' +
        (reading ? '<span class="st-count st-hold" aria-hidden="true">3</span>' // keeps the layout still while reading
          : '<span class="' + (m.flash ? 'st-say st-flash' : saying ? 'st-say' : 'st-count') + '" aria-live="assertive">' + esc(under) + '</span>') + '</div>' +
        '<div class="st-buttons"><button type="button" class="st-big st-same" data-act="stsame"' + (saying && !m.flash ? '' : ' disabled') + '><span>' + mark('=') + esc(t('samething.same')) + '</span></button>' +
        '<button type="button" class="st-big st-diff" data-act="stdiff"' + (saying && !m.flash ? '' : ' disabled') + '><span>' + mark('≠') + esc(t('samething.different')) + '</span></button></div>';
    }
    return h + '</div>';
  }
  document.addEventListener('keydown', function (e) {
    if (S.view.name !== 'samething' || !S.st || e.metaKey || e.ctrlKey || e.altKey) return;
    var m = S.st, k = e.key;
    var onButton = document.activeElement && document.activeElement.tagName === 'BUTTON' && app.contains(document.activeElement);
    if ((k === 'Enter' || k === ' ') && onButton) return; // the focused button presses itself
    if (TV && (m.stage === 'read' || m.stage === 'count') && k.indexOf('Arrow') === 0) { e.preventDefault(); return; }
    if (m.stage === 'ready' && (k === 'Enter' || k === ' ')) { e.preventDefault(); stReady('both'); }
    else if (m.stage === 'say' && k === 'ArrowLeft') { e.preventDefault(); stAnswer(true); }
    else if (m.stage === 'say' && k === 'ArrowRight') { e.preventDefault(); stAnswer(false); }
    else if (m.stage === 'end' && k === 'Enter') { e.preventDefault(); actions.stagain(); }
  });

  // ----- TV remote: move focus with the arrows, Back leaves -----
  function tvFocus(prev) {
    if (!TV) return;
    var m = S.st;
    if (S.view.name === 'samething' && m && (m.stage === 'read' || m.stage === 'count' || m.stage === 'say')) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      return; // arrows answer directly here; nothing to press by accident
    }
    var el = null;
    if (prev) el = app.querySelector('[data-act="' + prev.act + '"]' + (prev.arg !== null ? '[data-arg="' + prev.arg + '"]' : ''));
    if (!el || el.disabled) el = app.querySelector('[data-tvfocus]:not([disabled])') || app.querySelector('button:not([disabled])');
    if (el) el.focus({ preventScroll: true });
  }
  var BACK_KEYS = { Escape: 1, Backspace: 1, BrowserBack: 1, GoBack: 1 };
  document.addEventListener('keydown', function (e) {
    if (!TV || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (BACK_KEYS[e.key] || e.keyCode === 461 || e.keyCode === 10009) { // 461: LG, 10009: Samsung
      if (S.view.name !== 'home') { e.preventDefault(); actions.home(); }
      return;
    }
    var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    var all = Array.prototype.filter.call(app.querySelectorAll('button:not([disabled])'), function (b) { return b.offsetParent !== null || getComputedStyle(b).position === 'fixed'; });
    var cur = document.activeElement;
    if (all.indexOf(cur) < 0) { if (all[0]) all[0].focus(); return; }
    var r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, best = null, bestD = Infinity;
    all.forEach(function (b) {
      if (b === cur) return;
      var q = b.getBoundingClientRect(), x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy;
      var along = x * dir[0] + y * dir[1];
      if (along <= 4) return;
      var across = Math.abs(x * dir[1] + y * dir[0]);
      var d = along + across * 2;
      if (d < bestD) { bestD = d; best = b; }
    });
    if (best) best.focus({ preventScroll: true });
  });

  // ----- Own packs -----
  function viewPacks() {
    var h = appHead('home') + '<h1 class="screen-title">' + esc(t('packs.title')) + '</h1>' +
      '<div class="notice">' + I.phoneSmall + '<span>' + esc(t('packs.intro')) + '</span></div>';
    if (!S.own.length) h += '<p class="help">' + esc(t('packs.none')) + '</p>';
    S.own.forEach(function (p) {
      h += '<button type="button" class="pack-row" data-act="editpack" data-arg="' + esc(p.id) + '"><strong>' + esc(p.name) + '</strong><span>' + esc(t('packs.words', { n: p.words.length })) + '</span></button>';
    });
    h += '<div class="bottom"><button type="button" class="btn btn-teal" data-act="newpack">' + I.plus + esc(t('packs.newPack')) + '</button></div>';
    return h;
  }
  function viewPack() {
    var p = ownPack(S.view.id);
    if (!p) { S.view = { name: 'packs' }; return viewPacks(); }
    var h = appHead('packs') + '<div class="bar">' +
      '<label class="sr-only" for="packname">' + esc(t('packs.packName')) + '</label>' +
      '<input id="packname" class="name-input" type="text" maxlength="30" autocomplete="off" value="' + esc(p.name) + '"></div>' +
      '<div class="notice">' + I.phoneSmall + '<span>' + esc(t('packs.savedOnPhone')) + '</span></div>' +
      '<form class="add-row" data-form="addword"><label class="sr-only" for="newword">' + esc(t('packs.addWord')) + '</label>' +
      '<input id="newword" type="text" maxlength="40" autocomplete="off" placeholder="' + esc(t('packs.addWord')) + '">' +
      '<button type="submit">' + esc(t('packs.add')) + '</button></form>' +
      '<section class="group"><h2 class="label">' + esc(t('packs.words', { n: p.words.length })) + '</h2><ul class="word-list">';
    p.words.forEach(function (w, i) {
      h += '<li><span>' + esc(w) + '</span><button type="button" data-act="rmword" data-arg="' + i + '" aria-label="' + esc(t('packs.remove', { w: w })) + '">' + I.x + '</button></li>';
    });
    h += '</ul></section><p class="help">' + esc(t('packs.playIn')) + '</p>';
    if (p.words.length < 3) h += '<p class="help">' + esc(t('packs.needWords')) + '</p>';
    if (S.confirmDel === p.id) {
      h += '<div class="confirm" role="alert"><p>' + esc(t('packs.confirmDelete', { name: p.name })) + '</p>' +
        '<div class="btn-row"><button type="button" class="btn btn-secondary" data-act="keeppack">' + esc(t('packs.keep')) + '</button>' +
        '<button type="button" class="btn btn-primary" data-act="delpack">' + esc(t('packs.yesDelete')) + '</button></div></div>';
    } else {
      h += '<button type="button" class="link-danger" data-act="askdel">' + esc(t('packs.deletePack')) + '</button>';
    }
    return h;
  }

  // ---------- Render ----------
  function render() {
    document.documentElement.lang = S.lang;
    document.title = t('appName') + ' · Ellenial';
    var v = S.view.name, html;
    if (v !== 'wolf') document.documentElement.classList.remove('wolf-night');
    if (v === 'setup') html = viewSetup();
    else if (v === 'imposter') html = viewImposter();
    else if (v === 'charades') html = viewCharades();
    else if (v === 'pannben') html = viewPannben();
    else if (v === 'samething' && S.st) html = viewSameThing();
    else if (v === 'hatt' && HATT) html = HATT.view();
    else if (v === 'wolf' && WOLF) html = WOLF.view();
    else if (v === 'packs') html = viewPacks();
    else if (v === 'pack') html = viewPack();
    else html = viewHome();
    var a0 = document.activeElement, prev = TV && a0 && app.contains(a0) && a0.getAttribute('data-act') ? { act: a0.getAttribute('data-act'), arg: a0.getAttribute('data-arg') } : null;
    app.innerHTML = html;
    tvFocus(prev);
    if (S.focusAdd) { S.focusAdd = false; var a = document.getElementById('newword'); if (a) a.focus(); }
  }
  function go(view) {
    S.view = view; S.confirmDel = null; render();
    try { window.scrollTo(0, 0); } catch (e) {}
    var first = app.querySelector('h1, .bar-title, .stage-title');
    if (!TV && first && S.view.name !== 'pannben' && S.view.name !== 'samething') { first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
  }
  function toSetup() { endRound(); S.round = null; go({ name: 'setup' }); }

  // ---------- Actions ----------
  var actions = {
    help: function () {
      var hp = S.copy.help;
      window.EllenialHelp.open({ title: hp.title, lead: hp.lead, image: 'icons/icon-192.png', steps: hp.steps, note: hp.note, done: hp.done, close: hp.close });
    },
    settings: function () {
      if (!window.EllenialSettings) return;
      var c = S.copy.settings;
      window.EllenialSettings.open({
        title: c.title, done: c.done, close: c.close, saved: c.saved,
        lang: { label: c.lang, hint: c.langHint,
          get: function () { var v = store.get('ep.lang', null); return v === 'sv' || v === 'en' ? v : 'auto'; },
          set: function (v) {
            if (v === 'auto') { try { localStorage.removeItem('ep.lang'); } catch (e) {} } else store.set('ep.lang', v);
            S.lang = v === 'auto' ? autoLang() : v; S.copy = COPY[S.lang]; render();
          } },
        theme: { label: c.theme, hint: c.themeHint, labels: { auto: t('themeAuto'), light: t('themeLight'), dark: t('themeDark') } }
      });
    },
    home: function () { endRound(); if (WOLF) WOLF.stop(); S.round = null; S.imp = null; go({ name: 'home' }); },
    setup: toSetup,
    open: function (g) {
      if (g === 'samething') { stNew(); go({ name: 'samething' }); return; }
      if (g === 'hatt') { if (HATT) HATT.actions.hopen(); return; }
      if (g === 'wolf') { if (WOLF) WOLF.actions.wopen(); return; }
      S.setup.game = g;
      var ids = packsFor(g).map(function (p) { return p.id; });
      if (!S.setup.ownId && S.setup.packId !== 'mix' && ids.indexOf(S.setup.packId) < 0) S.setup.packId = ids[0] || 'mix';
      if (S.setup.ownId && !ownPack(S.setup.ownId)) S.setup.ownId = null;
      go({ name: 'setup' });
    },
    pack: function (id) { S.setup.packId = id; S.setup.ownId = null; render(); },
    own: function (id) { S.setup.ownId = id; render(); },
    level: function (l) { S.setup.level = l; render(); },
    secs: function (s) { S.setup.seconds = Number(s); render(); },
    fewer: function () { S.setup.players = Math.max(3, S.setup.players - 1); render(); },
    more: function () { S.setup.players = Math.min(12, S.setup.players + 1); render(); },
    begin: function () {
      if (!selectionValid()) return;
      S.groupTotal = 0;
      var g = S.setup.game;
      if (g === 'imposter') { impNew(); go({ name: 'imposter' }); }
      else { newRound(g); go({ name: g }); }
    },
    // Imposter
    peek: function () { S.imp.open = true; render(); },
    hide: function () {
      var m = S.imp; m.open = false;
      if (m.i < m.n - 1) m.i++; else m.stage = 'talk';
      go({ name: 'imposter' });
    },
    impwho: function () { S.imp.stage = 'who'; go({ name: 'imposter' }); },
    impword: function () { S.imp.stage = 'word'; go({ name: 'imposter' }); },
    impagain: function () { impNew(); go({ name: 'imposter' }); },
    // Charades
    chgo: function () {
      var r = S.round; r.stage = 'play'; r.left = r.seconds; if (!nextWord()) return; keepAwake(true);
      render();
      startTimer(function () { r.stage = 'end'; endRound(); go({ name: 'charades' }); });
    },
    chgot: function () { if (Date.now() < S.round.lockUntil) return; buzz(40); if (nextWord()) render(); },
    chskip: function () { if (Date.now() < S.round.lockUntil) return; if (nextWord()) render(); },
    nextturn: function () { var g = S.round.game; newRound(g); go({ name: g }); },
    stopround: toSetup,
    // PANNBEN
    pbgo: function () {
      var r = S.round;
      askMotion().then(function (ok) {
        S.motion = ok ? 'on' : 'off';
        listenTilt(ok);
        goFull(true); keepAwake(true);
        r.stage = 'count'; r.count = 3; render();
        var cd = setInterval(function () {
          if (S.round !== r || r.stage !== 'count') { clearInterval(cd); return; }
          r.count--;
          if (r.count > 0) { render(); return; }
          clearInterval(cd);
          r.stage = 'play'; r.left = r.seconds; if (!nextWord()) return; render();
          startTimer(function () { r.stage = 'end'; endRound(); go({ name: 'pannben' }); });
        }, 900);
      });
    },
    pbgot: function () { if (Date.now() >= S.round.lockUntil) pbAnswer(true); },
    pbpass: function () { if (Date.now() >= S.round.lockUntil) pbAnswer(false); },
    // Don't say the same thing
    stready: function (p) { stReady(p); },
    stsame: function () { stAnswer(true); },
    stdiff: function () { stAnswer(false); },
    stagain: function () { stNew(); go({ name: 'samething' }); },
    stnewp: function () { stNew(); go({ name: 'samething' }); },
    // Own packs
    packs: function () { go({ name: 'packs' }); },
    newpack: function () {
      var p = { id: uid(), name: t('packs.defaultName'), words: [] };
      S.own.push(p); saveOwn(); S.focusAdd = true; go({ name: 'pack', id: p.id });
    },
    editpack: function (id) { go({ name: 'pack', id: id }); },
    rmword: function (i) { var p = ownPack(S.view.id); if (!p) return; p.words.splice(Number(i), 1); saveOwn(); render(); },
    askdel: function () { S.confirmDel = S.view.id; render(); },
    keeppack: function () { S.confirmDel = null; render(); },
    delpack: function () {
      var p = ownPack(S.view.id); if (!p) return;
      S.confirmDel = null;
      S.own = S.own.filter(function (x) { return x.id !== p.id; }); saveOwn();
      if (S.setup.ownId === p.id) S.setup.ownId = null;
      go({ name: 'packs' });
    }
  };

  // Lapp i hatt lives in hatt.js; it gets the helpers it needs from here.
  var HATT = window.EPHatt ? window.EPHatt({
    S: S, t: t, esc: esc, I: I, app: app, store: store, shuffle: shuffle, buzz: buzz, fmt: fmt,
    keepAwake: keepAwake, builtIn: builtIn, backBtn: backBtn, appHead: appHead, go: go, render: render
  }) : null;
  if (HATT) Object.keys(HATT.actions).forEach(function (k) { actions[k] = HATT.actions[k]; });

  // Wolf in Sheep's Clothing lives in wolf.js (offline, one phone passed around).
  var WOLF = window.EPWolf ? window.EPWolf({
    S: S, t: t, esc: esc, I: I, app: app, buzz: buzz, fmt: fmt, keepAwake: keepAwake,
    backBtn: backBtn, appHead: appHead, go: go, render: render
  }) : null;
  if (WOLF) Object.keys(WOLF.actions).forEach(function (k) { actions[k] = WOLF.actions[k]; });

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled || !app.contains(el)) return;
    var fn = actions[el.getAttribute('data-act')];
    if (fn) fn(el.getAttribute('data-arg'));
  });
  app.addEventListener('input', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-name')) { S.setup.names[Number(el.getAttribute('data-name'))] = el.value; }
    if (el.id === 'packname') {
      var p = ownPack(S.view.id);
      if (p) { p.name = el.value.trim() || t('packs.defaultName'); saveOwn(); }
    }
  });
  app.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.getAttribute('data-form') !== 'addword') return;
    e.preventDefault();
    var input = document.getElementById('newword'), p = ownPack(S.view.id);
    var w = (input.value || '').trim();
    if (!p || !w) return;
    if (p.words.indexOf(w) < 0) p.words.unshift(w);
    saveOwn(); S.focusAdd = true; render();
  });

  // ---------- Boot ----------
  var COPY = {};
  function getJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.json(); }); }
  Promise.all([getJSON('copy/en.json'), getJSON('copy/sv.json'), getJSON('packs/en.json'), getJSON('packs/sv.json')])
    .then(function (res) {
      COPY.en = res[0]; COPY.sv = res[1];
      S.packs.en = res[2]; S.packs.sv = res[3];
      S.copy = COPY[S.lang];
      render();
      if (HATT) HATT.boot();
    })
    .catch(function () {
      app.innerHTML = '<p class="help">Could not load the game. Check your connection once, then it works offline.</p>';
    });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

  // Visit counter for Ellen's project board: one count per browser per day, nothing else.
  // The date is remembered in this browser only; the server just adds 1 to today's number.
  (function countVisit() {
    try {
      if (!(location.hostname === 'partygames.ellenial.app' || location.hostname === 'tv.ellenial.app')) return;
      var day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
      if (localStorage.getItem('ellenial-party-games:counted') === day) return;
      localStorage.setItem('ellenial-party-games:counted', day);
      if (navigator.sendBeacon) navigator.sendBeacon('/api/visit');
      else fetch('/api/visit', { method: 'POST', keepalive: true }).catch(function () {});
    } catch (e) { /* private mode or storage off: skip counting rather than count every load */ }
  })();
})();
