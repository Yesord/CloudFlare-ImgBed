/**
 * React Bits Inspired Website Entrance Animation
 * - Zero-flash frosted luminous splash curtain synced to Dark/Light theme
 * - Orbiting StarBorder medallion around /logo.png
 * - React Bits BlurText staggered per-character title reveal ("Aoliba ImgHub")
 * - Silky dissolve into staggered page content entrance (html.rb-entered)
 * - Skippable via click / Escape; respects prefers-reduced-motion; safety timeout
 */
(function () {
  'use strict';

  if (window.__RB_INTRO_INITIALIZED__) return;
  window.__RB_INTRO_INITIALIZED__ = true;

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    document.documentElement.classList.add('rb-entered');
    return;
  }

  function predictDark() {
    if (document.documentElement.classList.contains('dark')) return true;
    try {
      var raw = localStorage.getItem('vuex');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.cusDarkMode && typeof parsed.useDarkMode === 'boolean') {
          return parsed.useDarkMode;
        }
      }
    } catch (e) {}
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return true;
    var h = new Date().getHours();
    return h >= 22 || h < 6;
  }

  var initialDark = predictDark();
  if (initialDark) {
    document.documentElement.classList.add('rb-intro-dark');
  }
  document.documentElement.classList.add('rb-intro-active');

  // Build React Bits BlurText staggered spans
  function buildSplitTitle(text, accentWord) {
    var html = '';
    var idx = 0;
    var parts = text.split(' ');
    for (var p = 0; p < parts.length; p++) {
      var word = parts[p];
      var isAccent = word === accentWord;
      html += '<span class="rb-intro-word' + (isAccent ? ' is-accent' : '') + '">';
      for (var c = 0; c < word.length; c++) {
        var delay = (0.14 + idx * 0.036).toFixed(3);
        html += '<span class="rb-intro-char" style="--rb-char-delay:' + delay + 's">' + word.charAt(c) + '</span>';
        idx++;
      }
      html += '</span>';
      if (p < parts.length - 1) {
        html += '<span class="rb-intro-space">&nbsp;</span>';
      }
    }
    return html;
  }

  var overlay = document.createElement('div');
  overlay.id = 'rb-intro-overlay';
  overlay.className = initialDark ? 'is-dark' : 'is-light';
  overlay.setAttribute('role', 'presentation');
  overlay.innerHTML =
    '<div class="rb-intro-aurora" aria-hidden="true">' +
      '<span class="rb-intro-orb rb-intro-orb-1"></span>' +
      '<span class="rb-intro-orb rb-intro-orb-2"></span>' +
      '<span class="rb-intro-orb rb-intro-orb-3"></span>' +
    '</div>' +
    '<div class="rb-intro-stage">' +
      '<div class="rb-intro-medallion">' +
        '<span class="rb-intro-ring" aria-hidden="true"></span>' +
        '<img class="rb-intro-logo" src="/logo.png" alt="Aoliba ImgHub" width="54" height="54" />' +
      '</div>' +
      '<div class="rb-intro-title">' + buildSplitTitle('Aoliba ImgHub', 'Aoliba') + '</div>' +
      '<div class="rb-intro-subtitle">CLOUD IMAGE STUDIO</div>' +
      '<div class="rb-intro-bar"><span class="rb-intro-bar-fill"></span></div>' +
    '</div>';

  document.body.appendChild(overlay);

  var dismissed = false;
  var startAt = performance.now();
  var MIN_DURATION = 980;
  var MAX_DURATION = 1850;
  var appMounted = false;
  var dismissTimer = 0;

  function dismissIntro(immediate) {
    if (dismissed) return;
    dismissed = true;
    if (dismissTimer) clearTimeout(dismissTimer);

    // Sync final theme class before fading out
    if (document.documentElement.classList.contains('dark')) {
      overlay.classList.add('is-dark');
      overlay.classList.remove('is-light');
    }

    document.documentElement.classList.remove('rb-intro-active');
    document.documentElement.classList.add('rb-entered');
    overlay.classList.add(immediate ? 'is-leaving-fast' : 'is-leaving');

    setTimeout(function () {
      if (overlay && overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      document.documentElement.classList.remove('rb-intro-dark');
    }, immediate ? 260 : 580);
  }

  function scheduleCheck() {
    if (dismissed) return;
    var elapsed = performance.now() - startAt;
    if (appMounted && elapsed >= MIN_DURATION) {
      dismissIntro(false);
    } else if (appMounted) {
      dismissTimer = setTimeout(function () { dismissIntro(false); }, Math.max(0, MIN_DURATION - elapsed));
    }
  }

  // Watch #app until Vue renders its first route view
  var appEl = document.getElementById('app');
  if (appEl && appEl.children.length > 0) {
    appMounted = true;
    scheduleCheck();
  } else if (appEl) {
    var mountObserver = new MutationObserver(function () {
      if (appEl.children.length > 0) {
        appMounted = true;
        mountObserver.disconnect();
        scheduleCheck();
      }
    });
    mountObserver.observe(appEl, { childList: true });
  }

  // Also sync dark/light class if Vue applies html.dark during splash
  var darkSync = new MutationObserver(function () {
    var isDark = document.documentElement.classList.contains('dark');
    overlay.classList.toggle('is-dark', isDark);
    overlay.classList.toggle('is-light', !isDark);
  });
  darkSync.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  // Safety ceiling so splash can never hang
  setTimeout(function () {
    darkSync.disconnect();
    dismissIntro(false);
  }, MAX_DURATION);

  // Allow instant skip on click or Escape key
  overlay.addEventListener('click', function () {
    darkSync.disconnect();
    dismissIntro(true);
  });

  window.addEventListener('keydown', function onEsc(e) {
    if (e.key === 'Escape') {
      window.removeEventListener('keydown', onEsc);
      darkSync.disconnect();
      dismissIntro(true);
    }
  });
})();
