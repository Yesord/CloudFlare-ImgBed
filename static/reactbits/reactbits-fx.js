/**
 * React Bits Universal Button & Card Micro-Interaction Engine (60–120 FPS)
 * Performance optimizations:
 *  - Coalesces pointermove to 1 update per animation frame (zero 240Hz reflow thrashing)
 *  - Batches MutationObserver scans into requestAnimationFrame
 *  - Attribute-driven enhancement (data-rb-btn="1") — immune to Vue :class patches
 *  - ClickSpark canvas runs rAF loop ONLY while sparks are alive (0% CPU when idle)
 *  - Avoids shadowBlur in ClickSpark (uses crisp double-stroke glow for 120fps)
 */
(function () {
  'use strict';

  if (window.__RB_FX_INITIALIZED__) return;
  window.__RB_FX_INITIALIZED__ = true;

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canHover = !window.matchMedia || window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  var BUTTON_SELECTOR = [
    'button',
    '.el-button',
    '.el-radio-button__inner',
    '.toggle-dark-button',
    '.toggle-dark',
    '#themeToggle',
    '.upload-method-button',
    '.info-container',
    '.toolbar-manage-button',
    '.toolbar-button',
    '.load-more',
    '.refresh-btn',
    '.el-pagination button',
    '.el-pagination .el-pager li',
    '.header-icon',
    '.tabs-dropdown-link',
    '.toggle-button',
    '.el-tabs__item',
    '.rb-bg-trigger',
    '.rb-bg-option'
  ].join(',');

  var SPOTLIGHT_SELECTOR = [
    '.el-upload-dragger',
    '.paste-card',
    '.upload-list-card',
    '.login-container',
    '.img-card',
    '.stats'
  ].join(',');

  var TONE_SPARK_COLORS = {
    primary: ['#38bdf8', '#818cf8', '#e0f2fe', '#60a5fa'],
    success: ['#34d399', '#2dd4bf', '#a7f3d0', '#10b981'],
    warning: ['#fbbf24', '#fb923c', '#fef08a', '#f59e0b'],
    danger:  ['#fb7185', '#f43f5e', '#fda4af', '#fb923c'],
    info:    ['#94a3b8', '#60a5fa', '#e2e8f0', '#a5b4fc'],
    glass:   ['#38bdf8', '#a78bfa', '#2dd4bf', '#ffffff'],
    ghost:   ['#38bdf8', '#818cf8', '#c4b5fd', '#2dd4bf']
  };

  function detectTone(el) {
    var cl = el.classList;
    if (cl.contains('el-button--primary') || cl.contains('submit')) return 'primary';
    if (cl.contains('el-button--success')) return 'success';
    if (cl.contains('el-button--warning')) return 'warning';
    if (cl.contains('el-button--danger')) return 'danger';
    if (cl.contains('el-button--info')) return 'info';
    if (
      cl.contains('is-link') ||
      cl.contains('is-text') ||
      cl.contains('el-button--text') ||
      cl.contains('el-dialog__headerbtn') ||
      cl.contains('el-message-box__headerbtn') ||
      cl.contains('header-icon') ||
      cl.contains('tabs-dropdown-link') ||
      cl.contains('toggle-button') ||
      cl.contains('el-tabs__item') ||
      cl.contains('rb-bg-option')
    ) {
      return 'ghost';
    }
    return 'glass';
  }

  function detectMagnetStrength(el) {
    var cl = el.classList;
    if (
      el.closest('.el-button-group') ||
      el.closest('.el-radio-group') ||
      cl.contains('el-radio-button__inner') ||
      cl.contains('el-tabs__item') ||
      cl.contains('rb-bg-option')
    ) {
      return 1.2;
    }
    if (
      cl.contains('toggle-dark-button') ||
      cl.contains('toggle-dark') ||
      cl.contains('upload-method-button') ||
      cl.contains('info-container') ||
      cl.contains('toolbar-manage-button') ||
      cl.contains('toolbar-button') ||
      cl.contains('is-circle') ||
      cl.contains('rb-bg-trigger')
    ) {
      return 4.6;
    }
    if (cl.contains('el-dialog__headerbtn') || cl.contains('el-message-box__headerbtn')) {
      return 2.0;
    }
    return 3.2;
  }

  function enhanceButton(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.classList.contains('el-tag__close')) return;
    if (el.id === 'themeToggle' && el.parentElement && el.parentElement.closest('.toggle-dark-button, .toggle-dark')) return;

    if (el.getAttribute('data-rb-btn') !== '1') {
      el.setAttribute('data-rb-btn', '1');
      var pos = window.getComputedStyle(el).position;
      if (pos === 'static') {
        el.setAttribute('data-rb-pos-rel', '1');
      }
    }

    var tone = detectTone(el);
    if (el.getAttribute('data-rb-tone') !== tone) {
      el.setAttribute('data-rb-tone', tone);
    }

    var magnet = String(detectMagnetStrength(el));
    if (el.getAttribute('data-rb-magnet') !== magnet) {
      el.setAttribute('data-rb-magnet', magnet);
    }
  }

  function enhanceSpotlight(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.getAttribute('data-rb-spot') === '1') return;
    el.setAttribute('data-rb-spot', '1');
    if (window.getComputedStyle(el).position === 'static') {
      el.setAttribute('data-rb-pos-rel', '1');
    }
  }

  function scanTree(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches(BUTTON_SELECTOR)) enhanceButton(root);
    if (root.matches && root.matches(SPOTLIGHT_SELECTOR)) enhanceSpotlight(root);

    var btns = root.querySelectorAll ? root.querySelectorAll(BUTTON_SELECTOR) : [];
    for (var i = 0; i < btns.length; i++) enhanceButton(btns[i]);

    var cards = root.querySelectorAll ? root.querySelectorAll(SPOTLIGHT_SELECTOR) : [];
    for (var j = 0; j < cards.length; j++) enhanceSpotlight(cards[j]);
  }

  // -------------------- High-FPS ClickSpark Canvas --------------------
  var sparkCanvas = null;
  var sparkCtx = null;
  var sparks = [];
  var sparkRaf = 0;
  var sparkWidth = 0;
  var sparkHeight = 0;

  function ensureSparkCanvas() {
    if (sparkCanvas) return;
    sparkCanvas = document.createElement('canvas');
    sparkCanvas.id = 'rb-spark-canvas';
    sparkCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(sparkCanvas);
    sparkCtx = sparkCanvas.getContext('2d');
    resizeSparkCanvas();
    window.addEventListener('resize', resizeSparkCanvas, { passive: true });
  }

  function resizeSparkCanvas() {
    if (!sparkCanvas || !sparkCtx) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    sparkWidth = window.innerWidth || 1280;
    sparkHeight = window.innerHeight || 720;
    sparkCanvas.width = Math.floor(sparkWidth * dpr);
    sparkCanvas.height = Math.floor(sparkHeight * dpr);
    sparkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnClickSparks(x, y, tone) {
    if (reducedMotion) return;
    ensureSparkCanvas();

    var palette = TONE_SPARK_COLORS[tone] || TONE_SPARK_COLORS.glass;
    var isDark = document.documentElement.classList.contains('dark');
    var count = 10;
    var now = performance.now();
    var baseAngle = Math.random() * Math.PI * 2;

    for (var i = 0; i < count; i++) {
      var angle = baseAngle + (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.24;
      var color = palette[i % palette.length];
      if (!isDark && color === '#ffffff') color = '#38bdf8';
      sparks.push({
        x: x,
        y: y,
        cos: Math.cos(angle),
        sin: Math.sin(angle),
        start: now,
        duration: 380 + Math.random() * 120,
        radius: 24 + Math.random() * 15,
        size: 8 + Math.random() * 5,
        color: color,
        width: 1.9 + Math.random() * 0.8
      });
    }

    if (!sparkRaf) {
      sparkRaf = requestAnimationFrame(tickSparks);
    }
  }

  function tickSparks(now) {
    if (!sparkCtx || !sparkCanvas) {
      sparkRaf = 0;
      return;
    }
    sparkCtx.clearRect(0, 0, sparkWidth, sparkHeight);
    sparkCtx.lineCap = 'round';

    var alive = [];
    for (var i = 0; i < sparks.length; i++) {
      var s = sparks[i];
      var elapsed = now - s.start;
      if (elapsed >= s.duration) continue;

      var t = elapsed / s.duration;
      var inv = 1 - t;
      var eased = 1 - inv * inv * inv;
      var dist = eased * s.radius;
      var lineLen = s.size * (1 - eased);

      var x1 = s.x + s.cos * dist;
      var y1 = s.y + s.sin * dist;
      var x2 = s.x + s.cos * (dist + lineLen);
      var y2 = s.y + s.sin * (dist + lineLen);

      sparkCtx.globalAlpha = inv;
      sparkCtx.strokeStyle = s.color;
      sparkCtx.lineWidth = s.width * (1 - t * 0.45);
      sparkCtx.beginPath();
      sparkCtx.moveTo(x1, y1);
      sparkCtx.lineTo(x2, y2);
      sparkCtx.stroke();

      alive.push(s);
    }
    sparkCtx.globalAlpha = 1;

    sparks = alive;
    if (sparks.length > 0) {
      sparkRaf = requestAnimationFrame(tickSparks);
    } else {
      sparkRaf = 0;
    }
  }

  // -------------------- rAF-Coalesced Magnet & Spotlight Tracking --------------------
  var activeMagnetBtn = null;
  var pendingMove = null;
  var moveRaf = 0;

  function resetMagnet(btn) {
    if (!btn) return;
    btn.style.setProperty('--rb-mx', '0px');
    btn.style.setProperty('--rb-my', '0px');
  }

  function flushPointerMove() {
    moveRaf = 0;
    var ev = pendingMove;
    pendingMove = null;
    if (!ev) return;

    var target = ev.target && ev.target.nodeType === 1 ? ev.target : null;
    var btn = target ? target.closest('[data-rb-btn="1"]') : null;
    var card = target ? target.closest('[data-rb-spot="1"]') : null;

    // Batch all DOM reads BEFORE writes to prevent layout thrashing
    var btnRect = (btn && !btn.classList.contains('is-disabled') && !btn.disabled)
      ? btn.getBoundingClientRect()
      : null;
    var cardRect = card ? card.getBoundingClientRect() : null;

    if (activeMagnetBtn && activeMagnetBtn !== btn) {
      resetMagnet(activeMagnetBtn);
      activeMagnetBtn = null;
    }

    if (btn && btnRect && btnRect.width > 0 && btnRect.height > 0) {
      var relX = ev.x - btnRect.left;
      var relY = ev.y - btnRect.top;
      btn.style.setProperty('--rb-x', relX.toFixed(1) + 'px');
      btn.style.setProperty('--rb-y', relY.toFixed(1) + 'px');

      var maxPull = parseFloat(btn.getAttribute('data-rb-magnet') || '3.2');
      var nx = (relX / btnRect.width - 0.5) * 2;
      var ny = (relY / btnRect.height - 0.5) * 2;
      var mx = Math.max(-maxPull, Math.min(maxPull, nx * maxPull));
      var my = Math.max(-maxPull, Math.min(maxPull, ny * maxPull));
      btn.style.setProperty('--rb-mx', mx.toFixed(2) + 'px');
      btn.style.setProperty('--rb-my', my.toFixed(2) + 'px');
      activeMagnetBtn = btn;
    }

    if (card && cardRect) {
      card.style.setProperty('--rb-cx', (ev.x - cardRect.left).toFixed(1) + 'px');
      card.style.setProperty('--rb-cy', (ev.y - cardRect.top).toFixed(1) + 'px');
    }
  }

  function bindInteractions() {
    if (canHover && !reducedMotion) {
      document.addEventListener('pointermove', function (e) {
        pendingMove = { target: e.target, x: e.clientX, y: e.clientY };
        if (!moveRaf) {
          moveRaf = requestAnimationFrame(flushPointerMove);
        }
      }, { passive: true });

      document.addEventListener('pointerleave', function () {
        if (activeMagnetBtn) {
          resetMagnet(activeMagnetBtn);
          activeMagnetBtn = null;
        }
      });

      window.addEventListener('blur', function () {
        if (activeMagnetBtn) {
          resetMagnet(activeMagnetBtn);
          activeMagnetBtn = null;
        }
      });
    }

    document.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var target = e.target && e.target.nodeType === 1 ? e.target : null;
      if (!target) return;
      var btn = target.closest('[data-rb-btn="1"]');
      if (!btn || btn.classList.contains('is-disabled') || btn.disabled) return;
      var tone = btn.getAttribute('data-rb-tone') || 'glass';
      spawnClickSparks(e.clientX, e.clientY, tone);
    }, { passive: true });
  }

  function initFX() {
    scanTree(document.body);
    bindInteractions();

    // Batch MutationObserver work into rAF so rapid Vue updates never jank frames
    var pendingNodes = new Set();
    var scanRaf = 0;

    function flushScan() {
      scanRaf = 0;
      pendingNodes.forEach(function (node) {
        if (node.isConnected) scanTree(node);
      });
      pendingNodes.clear();
    }

    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (m.type === 'childList') {
          var added = m.addedNodes;
          for (var j = 0; j < added.length; j++) {
            if (added[j].nodeType === 1) pendingNodes.add(added[j]);
          }
        } else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
          if (m.target.matches && m.target.matches(BUTTON_SELECTOR)) {
            pendingNodes.add(m.target);
          }
        }
      }
      if (pendingNodes.size > 0 && !scanRaf) {
        scanRaf = requestAnimationFrame(flushScan);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFX, { once: true });
  } else {
    initFX();
  }
})();
