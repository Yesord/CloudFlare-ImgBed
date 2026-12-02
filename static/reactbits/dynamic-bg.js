/**
 * React Bits Inspired Dynamic Background Engine
 * Presets:
 *  - aurora      : Aurora Silk (GLSL FBM northern lights + silk caustics + micro starlight)
 *  - iridescence : Iridescence (GLSL pearlescent prism waves reacting to pointer)
 *  - lightrays   : Light Rays (GLSL volumetric beams + atmospheric shimmer)
 *  - particles   : Constellation (Interactive 3D-depth luminous particle field)
 *
 * Syncs with `html.dark` immediately (including persisted vuex dark state on boot),
 * pauses when hidden, respects `prefers-reduced-motion`, and falls back to 2D Canvas.
 */
(function () {
  'use strict';

  if (window.__RB_BG_INITIALIZED__) return;
  window.__RB_BG_INITIALIZED__ = true;

  var STORAGE_KEY = 'rb_imgbed_bg_preset';
  var PRESETS = [
    { id: 'aurora', label: '极光流纱', sub: 'Aurora Silk', dot: 'linear-gradient(135deg,#38bdf8,#818cf8,#2dd4bf)' },
    { id: 'iridescence', label: '虹彩流光', sub: 'Iridescence', dot: 'linear-gradient(135deg,#c084fc,#6366f1,#38bdf8)' },
    { id: 'lightrays', label: '圣光射线', sub: 'Light Rays', dot: 'linear-gradient(135deg,#a5f3fc,#6366f1,#e879f9)' },
    { id: 'particles', label: '星云粒子', sub: 'Particles', dot: 'linear-gradient(135deg,#60a5fa,#c084fc,#34d399)' }
  ];

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getSavedPreset() {
    try {
      var val = localStorage.getItem(STORAGE_KEY);
      if (PRESETS.some(function (p) { return p.id === val; })) return val;
    } catch (e) {}
    return 'aurora';
  }

  function savePreset(id) {
    try { localStorage.setItem(STORAGE_KEY, id); } catch (e) {}
  }

  function predictInitialDark() {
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

  function isDarkMode() {
    return document.documentElement.classList.contains('dark');
  }

  // -------------------- GLSL Shaders --------------------
  var VERT_SRC = [
    'attribute vec2 a_pos;',
    'varying vec2 v_uv;',
    'void main() {',
    '  v_uv = a_pos * 0.5 + 0.5;',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG_COMMON = [
    'precision highp float;',
    'varying vec2 v_uv;',
    'uniform vec2 u_res;',
    'uniform float u_time;',
    'uniform vec2 u_mouse;',
    'uniform float u_dark;',
    'uniform float u_mode;',
    '',
    'vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }',
    'vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }',
    'vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }',
    '',
    'float snoise(vec2 v) {',
    '  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);',
    '  vec2 i  = floor(v + dot(v, C.yy));',
    '  vec2 x0 = v - i + dot(i, C.xx);',
    '  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);',
    '  vec4 x12 = x0.xyxy + C.xxzz;',
    '  x12.xy -= i1;',
    '  i = mod289(i);',
    '  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));',
    '  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);',
    '  m = m * m;',
    '  m = m * m;',
    '  vec3 x = 2.0 * fract(p * C.www) - 1.0;',
    '  vec3 h = abs(x) - 0.5;',
    '  vec3 ox = floor(x + 0.5);',
    '  vec3 a0 = x - ox;',
    '  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);',
    '  vec3 g;',
    '  g.x  = a0.x  * x0.x  + h.x  * x0.y;',
    '  g.yz = a0.yz * x12.xz + h.yz * x12.yw;',
    '  return 130.0 * dot(m, g);',
    '}',
    '',
    'float fbm(vec2 p) {',
    '  float f = 0.0;',
    '  float amp = 0.5;',
    '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
    '  for (int i = 0; i < 4; i++) {',
    '    f += amp * snoise(p);',
    '    p = rot * p * 2.02 + vec2(1.7, 9.2);',
    '    amp *= 0.5;',
    '  }',
    '  return f;',
    '}',
    '',
    'float hash21(vec2 p) {',
    '  p = fract(p * vec2(234.34, 435.345));',
    '  p += dot(p, p + 34.23);',
    '  return fract(p.x * p.y);',
    '}',
    '',
    // Mode 0: React Bits Aurora Silk
    'vec3 renderAurora(vec2 uv, vec2 aspectUv, vec2 mouseN, float t, float dark) {',
    '  vec2 mShift = (mouseN - 0.5) * 0.14;',
    '  vec2 p = aspectUv * 1.15 + mShift;',
    '',
    '  float q1 = fbm(p * 1.1 + vec2(t * 0.11, -t * 0.07));',
    '  float q2 = fbm(p * 1.45 + vec2(q1 * 1.25 - t * 0.08, t * 0.09));',
    '  float ribbon1 = exp(-pow((uv.y - 0.66 - 0.16 * q1 - 0.09 * sin(uv.x * 3.1 + t * 0.42)) * 3.5, 2.0));',
    '  float ribbon2 = exp(-pow((uv.y - 0.40 + 0.15 * q2 + 0.08 * cos(uv.x * 2.6 - t * 0.35)) * 3.1, 2.0));',
    '  float silkWave = 0.5 + 0.5 * sin((p.x * 2.2 + p.y * 1.4 + q2 * 2.4) * 2.1 - t * 0.48);',
    '  silkWave = pow(silkWave, 2.0);',
    '',
    '  // Dark palette: obsidian midnight + iridescent cyan / violet / aurora teal',
    '  vec3 dBase = mix(vec3(0.022, 0.030, 0.072), vec3(0.050, 0.064, 0.138), uv.y * 0.85 + 0.15 * (1.0 - uv.x));',
    '  vec3 dCyan = vec3(0.15, 0.72, 0.96);',
    '  vec3 dViolet = vec3(0.49, 0.44, 0.98);',
    '  vec3 dTeal = vec3(0.14, 0.84, 0.74);',
    '  vec3 dRose = vec3(0.72, 0.44, 0.94);',
    '  vec3 colDark = dBase;',
    '  colDark += mix(dCyan, dTeal, 0.5 + 0.5 * sin(uv.x * 2.2 + t * 0.25)) * ribbon1 * (0.46 + 0.22 * silkWave);',
    '  colDark += mix(dViolet, dRose, 0.5 + 0.5 * cos(uv.x * 2.5 - t * 0.22)) * ribbon2 * (0.42 + 0.20 * silkWave);',
    '  colDark += vec3(0.18, 0.34, 0.68) * silkWave * 0.09;',
    '',
    '  // Subtle twinkling starlight dust in dark mode',
    '  vec2 sg = floor(uv * vec2(85.0, 52.0));',
    '  vec2 sf = fract(uv * vec2(85.0, 52.0)) - 0.5;',
    '  float sh = hash21(sg);',
    '  if (sh > 0.935) {',
    '    float twinkle = 0.45 + 0.55 * sin(t * (1.6 + fract(sh * 73.1) * 2.4) + sh * 62.8);',
    '    float star = smoothstep(0.14, 0.01, length(sf)) * twinkle * 0.62;',
    '    colDark += vec3(0.80, 0.92, 1.0) * star;',
    '  }',
    '',
    '  // Light palette: porcelain pearl + glacial sky / soft periwinkle / mint / pearl rose',
    '  vec3 lBase = mix(vec3(0.955, 0.968, 0.996), vec3(0.916, 0.944, 0.992), uv.y * 0.75 + 0.25 * uv.x);',
    '  vec3 lSky = vec3(0.56, 0.82, 0.99);',
    '  vec3 lLav = vec3(0.72, 0.74, 0.99);',
    '  vec3 lMint = vec3(0.56, 0.92, 0.86);',
    '  vec3 lPearl = vec3(0.92, 0.77, 0.98);',
    '  vec3 colLight = lBase;',
    '  colLight = mix(colLight, mix(lSky, lMint, 0.5 + 0.5 * sin(uv.x * 2.3 + t * 0.28)), ribbon1 * (0.36 + 0.16 * silkWave));',
    '  colLight = mix(colLight, mix(lLav, lPearl, 0.5 + 0.5 * cos(uv.x * 2.1 - t * 0.24)), ribbon2 * (0.32 + 0.14 * silkWave));',
    '  colLight += vec3(0.025, 0.028, 0.038) * silkWave;',
    '',
    '  // Interactive soft cursor aura',
    '  float mDist = length((uv - mouseN) * vec2(u_res.x / max(u_res.y, 1.0), 1.0));',
    '  float mGlow = exp(-mDist * mDist * 5.5);',
    '  colDark += vec3(0.24, 0.52, 0.92) * mGlow * 0.15;',
    '  colLight = mix(colLight, vec3(1.0, 1.0, 1.0), mGlow * 0.22);',
    '',
    '  return mix(colLight, colDark, dark);',
    '}',
    '',
    // Mode 1: React Bits Iridescence (Refined cosmic sapphire / pearl prism)
    'vec3 renderIridescence(vec2 uv, vec2 aspectUv, vec2 mouseN, float t, float dark) {',
    '  vec2 p = (uv - 0.5) * 1.85;',
    '  p.x *= u_res.x / max(u_res.y, 1.0);',
    '  p += (mouseN - 0.5) * 0.26;',
    '',
    '  float d = -t * 0.30;',
    '  float a = 0.0;',
    '  for (float i = 0.0; i < 6.0; i += 1.0) {',
    '    a += cos(i - d - a * p.x);',
    '    d += sin(p.y * i + a);',
    '  }',
    '  d += t * 0.30;',
    '  float band1 = 0.5 + 0.5 * cos(p.x * 1.3 + d + 0.4);',
    '  float band2 = 0.5 + 0.5 * cos(p.y * 1.3 + a + 2.1);',
    '  float band3 = 0.5 + 0.5 * cos((p.x + p.y) * 1.1 + d + a + 4.0);',
    '',
    '  // Cohesive refined dark prism (no muddy olive greens)',
    '  vec3 colDark = vec3(0.032, 0.042, 0.095);',
    '  colDark += vec3(0.11, 0.42, 0.68) * band1 * 0.52;',
    '  colDark += vec3(0.36, 0.24, 0.72) * band2 * 0.48;',
    '  colDark += vec3(0.16, 0.56, 0.62) * band3 * 0.28;',
    '  colDark += vec3(0.58, 0.34, 0.78) * pow(band1 * band2, 2.0) * 0.32;',
    '',
    '  // Airy opalescent pearl light mode',
    '  vec3 colLight = vec3(0.955, 0.966, 0.996);',
    '  colLight = mix(colLight, vec3(0.76, 0.89, 0.99), band1 * 0.44);',
    '  colLight = mix(colLight, vec3(0.84, 0.81, 0.99), band2 * 0.38);',
    '  colLight = mix(colLight, vec3(0.76, 0.95, 0.92), band3 * 0.28);',
    '',
    '  return mix(colLight, colDark, dark);',
    '}',
    '',
    // Mode 2: React Bits Light Rays
    'vec3 renderLightRays(vec2 uv, vec2 aspectUv, vec2 mouseN, float t, float dark) {',
    '  vec2 origin = vec2(0.5 + (mouseN.x - 0.5) * 0.22, 1.18);',
    '  vec2 dir = uv - origin;',
    '  dir.x *= u_res.x / max(u_res.y, 1.0);',
    '  float dist = length(dir);',
    '  float angle = atan(dir.y, dir.x);',
    '',
    '  float ray1 = 0.5 + 0.5 * sin(angle * 11.0 + t * 0.55 + snoise(vec2(angle * 3.0, t * 0.25)) * 1.6);',
    '  float ray2 = 0.5 + 0.5 * sin(angle * 19.0 - t * 0.42 + snoise(vec2(angle * 5.0, -t * 0.2)) * 1.2);',
    '  float shafts = pow(ray1, 2.6) * 0.65 + pow(ray2, 3.2) * 0.45;',
    '  float falloff = exp(-dist * 1.18) * smoothstep(0.0, 0.92, uv.y + 0.12);',
    '  float glow = shafts * falloff;',
    '',
    '  vec3 dBg = mix(vec3(0.025, 0.032, 0.072), vec3(0.06, 0.08, 0.17), uv.y);',
    '  vec3 dRayCol = mix(vec3(0.32, 0.74, 0.99), vec3(0.68, 0.50, 0.99), 0.5 + 0.5 * sin(angle * 4.0 + t * 0.3));',
    '  vec3 colDark = dBg + dRayCol * glow * 1.02 + vec3(0.20, 0.48, 0.85) * exp(-dist * 2.1) * 0.34;',
    '',
    '  vec3 lBg = mix(vec3(0.945, 0.96, 0.995), vec3(0.89, 0.935, 0.995), uv.y);',
    '  vec3 lRayCol = mix(vec3(0.55, 0.80, 1.0), vec3(0.76, 0.72, 1.0), 0.5 + 0.5 * sin(angle * 4.0 + t * 0.3));',
    '  vec3 colLight = mix(lBg, lRayCol, clamp(glow * 0.62, 0.0, 0.65));',
    '  colLight += vec3(0.05, 0.055, 0.07) * exp(-dist * 1.8);',
    '',
    '  return mix(colLight, colDark, dark);',
    '}',
    '',
    'void main() {',
    '  vec2 uv = v_uv;',
    '  vec2 aspectUv = (uv - 0.5) * vec2(u_res.x / max(u_res.y, 1.0), 1.0);',
    '  vec3 col;',
    '  if (u_mode < 0.5) {',
    '    col = renderAurora(uv, aspectUv, u_mouse, u_time, u_dark);',
    '  } else if (u_mode < 1.5) {',
    '    col = renderIridescence(uv, aspectUv, u_mouse, u_time, u_dark);',
    '  } else {',
    '    col = renderLightRays(uv, aspectUv, u_mouse, u_time, u_dark);',
    '  }',
    '',
    '  float vig = 1.0 - dot(uv - 0.5, uv - 0.5) * mix(0.14, 0.48, u_dark);',
    '  col *= vig;',
    '  float dither = (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) / 255.0;',
    '  gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function createProgram(gl, vSrc, fSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fSrc);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  // -------------------- Particle Constellation 2D Renderer --------------------
  function createParticlesRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var particles = [];
    var count = 78;
    var width = 0;
    var height = 0;
    var dpr = 1;

    function initParticles() {
      particles = [];
      for (var i = 0; i < count; i++) {
        var depth = 0.35 + Math.random() * 0.65;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.38 * depth,
          vy: (Math.random() - 0.5) * 0.34 * depth,
          r: (1.1 + Math.random() * 2.1) * depth,
          depth: depth,
          phase: Math.random() * Math.PI * 2,
          hueShift: Math.random()
        });
      }
    }

    function resize(w, h) {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = w;
      height = h;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!particles.length) initParticles();
    }

    function draw(timeSec, mouseN, darkFactor) {
      var mx = mouseN.x * width;
      var my = (1 - mouseN.y) * height;

      var grad = ctx.createLinearGradient(0, 0, width, height);
      if (darkFactor > 0.5) {
        grad.addColorStop(0, '#060917');
        grad.addColorStop(0.5, '#0c132b');
        grad.addColorStop(1, '#101028');
      } else {
        grad.addColorStop(0, '#f3f7ff');
        grad.addColorStop(0.5, '#eef2ff');
        grad.addColorStop(1, '#f5f0ff');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      var g1 = ctx.createRadialGradient(
        width * (0.25 + 0.08 * Math.sin(timeSec * 0.25)),
        height * (0.28 + 0.06 * Math.cos(timeSec * 0.22)),
        10,
        width * 0.3,
        height * 0.3,
        Math.max(width, height) * 0.55
      );
      if (darkFactor > 0.5) {
        g1.addColorStop(0, 'rgba(56, 189, 248, 0.20)');
        g1.addColorStop(0.55, 'rgba(129, 140, 248, 0.08)');
        g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        g1.addColorStop(0, 'rgba(125, 211, 252, 0.36)');
        g1.addColorStop(0.55, 'rgba(196, 181, 253, 0.16)');
        g1.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      var g2 = ctx.createRadialGradient(
        width * (0.76 + 0.07 * Math.cos(timeSec * 0.2)),
        height * (0.72 + 0.07 * Math.sin(timeSec * 0.28)),
        10,
        width * 0.72,
        height * 0.72,
        Math.max(width, height) * 0.52
      );
      if (darkFactor > 0.5) {
        g2.addColorStop(0, 'rgba(168, 85, 247, 0.18)');
        g2.addColorStop(0.6, 'rgba(45, 212, 191, 0.07)');
        g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        g2.addColorStop(0, 'rgba(216, 180, 254, 0.34)');
        g2.addColorStop(0.6, 'rgba(153, 246, 228, 0.18)');
        g2.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      var linkDist = Math.min(155, Math.max(105, width * 0.1));
      var linkDistSq = linkDist * linkDist;

      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        if (!reducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          var dxm = p.x - mx;
          var dym = p.y - my;
          var dmSq = dxm * dxm + dym * dym;
          if (dmSq < 22500 && dmSq > 1) {
            var d = Math.sqrt(dmSq);
            var force = (1 - d / 150) * 0.35 * p.depth;
            p.x += (dxm / d) * force;
            p.y += (dym / d) * force;
          }
          if (p.x < -20) p.x = width + 20;
          if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          if (p.y > height + 20) p.y = -20;
        }
      }

      ctx.lineWidth = 0.85;
      for (var a = 0; a < particles.length; a++) {
        var pa = particles[a];
        for (var b = a + 1; b < particles.length; b++) {
          var pb = particles[b];
          var dx = pa.x - pb.x;
          var dy = pa.y - pb.y;
          var dSq = dx * dx + dy * dy;
          if (dSq < linkDistSq) {
            var alpha = (1 - Math.sqrt(dSq) / linkDist) * (darkFactor > 0.5 ? 0.26 : 0.20) * Math.min(pa.depth, pb.depth);
            ctx.strokeStyle = darkFactor > 0.5
              ? 'rgba(125, 211, 252, ' + alpha.toFixed(3) + ')'
              : 'rgba(99, 102, 241, ' + alpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
          }
        }
      }

      for (var k = 0; k < particles.length; k++) {
        var pk = particles[k];
        var pulse = 0.65 + 0.35 * Math.sin(timeSec * 1.8 + pk.phase);
        var radius = pk.r * (0.9 + 0.2 * pulse);
        var color = darkFactor > 0.5
          ? (pk.hueShift < 0.33 ? 'rgba(56,189,248,' : pk.hueShift < 0.66 ? 'rgba(165,180,252,' : 'rgba(94,234,212,')
          : (pk.hueShift < 0.33 ? 'rgba(37,99,235,' : pk.hueShift < 0.66 ? 'rgba(124,58,237,' : 'rgba(13,148,136,');
        ctx.fillStyle = color + (pulse * (darkFactor > 0.5 ? 0.88 : 0.64)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return { resize: resize, draw: draw };
  }

  // -------------------- Mount & Run --------------------
  function initBackground() {
    var host = document.createElement('div');
    host.id = 'rb-bg-layer';
    host.setAttribute('aria-hidden', 'true');

    var glCanvas = document.createElement('canvas');
    glCanvas.id = 'rb-bg-webgl';
    glCanvas.className = 'rb-bg-canvas';

    var c2dCanvas = document.createElement('canvas');
    c2dCanvas.id = 'rb-bg-particles';
    c2dCanvas.className = 'rb-bg-canvas';

    var grain = document.createElement('div');
    grain.className = 'rb-bg-grain';

    host.appendChild(glCanvas);
    host.appendChild(c2dCanvas);
    host.appendChild(grain);
    document.body.insertBefore(host, document.body.firstChild);

    var gl = null;
    var prog = null;
    var uniforms = {};
    try {
      gl = glCanvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }) ||
           glCanvas.getContext('experimental-webgl');
      if (gl) {
        prog = createProgram(gl, VERT_SRC, FRAG_COMMON);
        if (prog) {
          gl.useProgram(prog);
          var buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
          var loc = gl.getAttribLocation(prog, 'a_pos');
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
          uniforms.res = gl.getUniformLocation(prog, 'u_res');
          uniforms.time = gl.getUniformLocation(prog, 'u_time');
          uniforms.mouse = gl.getUniformLocation(prog, 'u_mouse');
          uniforms.dark = gl.getUniformLocation(prog, 'u_dark');
          uniforms.mode = gl.getUniformLocation(prog, 'u_mode');
        } else {
          gl = null;
        }
      }
    } catch (e) {
      gl = null;
    }

    var particlesRenderer = createParticlesRenderer(c2dCanvas);
    var currentPreset = getSavedPreset();
    var targetMouse = { x: 0.5, y: 0.5 };
    var smoothMouse = { x: 0.5, y: 0.5 };
    var initialDark = predictInitialDark() ? 1 : 0;
    var targetDark = initialDark;
    var smoothDark = initialDark;
    var startTime = performance.now();

    function syncActiveCanvas() {
      var useParticles = currentPreset === 'particles' || !gl;
      glCanvas.style.opacity = useParticles ? '0' : '1';
      c2dCanvas.style.opacity = useParticles ? '1' : '0';
      document.documentElement.setAttribute('data-rb-bg', currentPreset);
    }

    function resizeAll() {
      var w = window.innerWidth || 1280;
      var h = window.innerHeight || 720;
      if (gl) {
        var glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        glCanvas.width = Math.max(1, Math.floor(w * glDpr));
        glCanvas.height = Math.max(1, Math.floor(h * glDpr));
        gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      }
      particlesRenderer.resize(w, h);
    }

    function setPreset(id) {
      if (!PRESETS.some(function (p) { return p.id === id; })) return;
      currentPreset = id;
      savePreset(id);
      syncActiveCanvas();
      updateSwitcherUI();
    }

    function renderFrame(now) {
      requestAnimationFrame(renderFrame);
      if (document.hidden) return;

      // Always stay synced with authoritative html.dark class once Vue mounts
      var liveDark = isDarkMode() ? 1 : 0;
      if (now - startTime > 300) {
        targetDark = liveDark;
      } else if (liveDark === 1) {
        targetDark = 1;
        smoothDark = 1;
      }

      var t = reducedMotion ? 0.8 : (now - startTime) * 0.001;
      smoothMouse.x += (targetMouse.x - smoothMouse.x) * 0.055;
      smoothMouse.y += (targetMouse.y - smoothMouse.y) * 0.055;
      smoothDark += (targetDark - smoothDark) * 0.09;

      var useParticles = currentPreset === 'particles' || !gl;
      if (useParticles) {
        particlesRenderer.draw(t, smoothMouse, smoothDark);
      } else {
        var modeIndex = currentPreset === 'aurora' ? 0.0 : currentPreset === 'iridescence' ? 1.0 : 2.0;
        gl.useProgram(prog);
        gl.uniform2f(uniforms.res, glCanvas.width, glCanvas.height);
        gl.uniform1f(uniforms.time, t);
        gl.uniform2f(uniforms.mouse, smoothMouse.x, smoothMouse.y);
        gl.uniform1f(uniforms.dark, smoothDark);
        gl.uniform1f(uniforms.mode, modeIndex);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    window.addEventListener('pointermove', function (e) {
      var w = window.innerWidth || 1;
      var h = window.innerHeight || 1;
      targetMouse.x = Math.min(1, Math.max(0, e.clientX / w));
      targetMouse.y = Math.min(1, Math.max(0, 1 - e.clientY / h));
    }, { passive: true });

    window.addEventListener('resize', resizeAll, { passive: true });

    var themeObserver = new MutationObserver(function () {
      targetDark = isDarkMode() ? 1 : 0;
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    // -------------------- Refined Floating Preset Switcher --------------------
    var switcherWrap = document.createElement('div');
    switcherWrap.className = 'rb-bg-switcher';

    var menu = document.createElement('div');
    menu.className = 'rb-bg-menu';
    menu.setAttribute('role', 'menu');

    var menuHeader = document.createElement('div');
    menuHeader.className = 'rb-bg-menu-title';
    menuHeader.textContent = '动态背景 · React Bits';
    menu.appendChild(menuHeader);

    var optionEls = [];
    PRESETS.forEach(function (preset) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rb-bg-option';
      btn.setAttribute('data-preset', preset.id);
      btn.innerHTML =
        '<span class="rb-bg-swatch" style="background:' + preset.dot + '"></span>' +
        '<span class="rb-bg-option-text"><strong>' + preset.label + '</strong><small>' + preset.sub + '</small></span>' +
        '<span class="rb-bg-check" aria-hidden="true">✓</span>';
      btn.addEventListener('click', function () {
        setPreset(preset.id);
      });
      menu.appendChild(btn);
      optionEls.push(btn);
    });

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'rb-bg-trigger';
    trigger.setAttribute('title', '切换动态背景特效');
    trigger.setAttribute('aria-label', '切换动态背景特效');
    trigger.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>' +
      '<path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z"/>' +
      '</svg>' +
      '<span class="rb-bg-trigger-label"></span>';

    function updateSwitcherUI() {
      var active = PRESETS.find(function (p) { return p.id === currentPreset; }) || PRESETS[0];
      var lbl = trigger.querySelector('.rb-bg-trigger-label');
      if (lbl) lbl.textContent = active.label;
      optionEls.forEach(function (el) {
        var isActive = el.getAttribute('data-preset') === currentPreset;
        el.classList.toggle('is-active', isActive);
      });
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      switcherWrap.classList.toggle('is-open');
    });

    document.addEventListener('click', function (e) {
      if (!switcherWrap.contains(e.target)) {
        switcherWrap.classList.remove('is-open');
      }
    });

    switcherWrap.appendChild(menu);
    switcherWrap.appendChild(trigger);
    document.body.appendChild(switcherWrap);

    resizeAll();
    syncActiveCanvas();
    updateSwitcherUI();
    requestAnimationFrame(renderFrame);

    window.__RB_BG__ = {
      setPreset: setPreset,
      getPreset: function () { return currentPreset; },
      presets: PRESETS
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBackground, { once: true });
  } else {
    initBackground();
  }
})();
