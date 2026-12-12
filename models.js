// models.js — automallit: mitat, fysiikan kappaleet, ajoarvot ja piirto.
// Paikalliset koordinaatit metreinä, y ylöspäin, keula +x-suuntaan.
// BJ40:n piirto on vehicle.js:ssä (Vehicle.drawBody); muut mallit piirretään täällä.

'use strict';

// ---------- Piirtoapurit ----------

function mPoly(ctx, pts, fill, stroke = 'rgba(0,0,0,0.6)', lw = 0.025) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function mLine(ctx, pts, color, width, cap = 'butt') {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.lineCap = 'butt';
}

function mBox(ctx, x0, y0, x1, y1, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

function mCircle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// Korin maali: vaalea yläreuna, tumma alareuna.
function mPaint(ctx, cfg, y0, y1) {
  const g = ctx.createLinearGradient(0, y1, 0, y0);
  g.addColorStop(0, cfg.bodyLight);
  g.addColorStop(0.35, cfg.bodyColor);
  g.addColorStop(1, cfg.bodyShade);
  return g;
}

function mGlass(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y1, 0, y0);
  g.addColorStop(0, '#dcedf3');
  g.addColorStop(1, '#7aa6ba');
  return g;
}

// Ikkunan heijastusraita
function mGlare(ctx, x, y0, y1, w = 0.1) {
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(x, y1);
  ctx.lineTo(x + w, y1);
  ctx.lineTo(x + w - 0.16, y0);
  ctx.lineTo(x - 0.16, y0);
  ctx.closePath();
  ctx.fill();
}

// Kuljettaja ikkunassa: y = ikkunan alareuna. helmet: kypärän väri.
function mDriver(ctx, x, y, s = 1, helmet = null, wheel = true) {
  ctx.fillStyle = '#2f3b46';
  ctx.beginPath();
  ctx.ellipse(x - 0.02 * s, y + 0.06 * s, 0.16 * s, 0.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  mCircle(ctx, x, y + 0.24 * s, 0.095 * s, '#e2b48c');
  if (helmet) {
    mCircle(ctx, x - 0.01 * s, y + 0.26 * s, 0.12 * s, helmet);
    mBox(ctx, x + 0.02 * s, y + 0.2 * s, x + 0.11 * s, y + 0.28 * s, '#1d2a33');
  } else {
    ctx.fillStyle = '#3b5d34';
    ctx.beginPath();
    ctx.arc(x, y + 0.27 * s, 0.1 * s, 0, Math.PI);
    ctx.fill();
    mBox(ctx, x, y + 0.26 * s, x + 0.15 * s, y + 0.29 * s, '#3b5d34');
  }
  if (wheel) mLine(ctx, [[x + 0.28 * s, y + 0.02 * s], [x + 0.38 * s, y + 0.17 * s]], '#222', 0.035 * s);
}

// Pyöränaukot leikataan korista: piirretään fn() leikkausmaskin läpi.
// Kaari: [x, y, r, helmanKorkeus] tai puolisuunnikas { x, y0, y1, w0, w1 }.
function mArchPath(ctx, a, grow = 0) {
  if (Array.isArray(a)) {
    ctx.moveTo(a[0] + a[2] + grow, a[1]);
    ctx.arc(a[0], a[1], a[2] + grow, 0, Math.PI * 2, true);
  } else {
    ctx.moveTo(a.x - a.w0 - grow, a.y0);
    ctx.lineTo(a.x - a.w1 - grow, a.y1 + grow);
    ctx.lineTo(a.x + a.w1 + grow, a.y1 + grow);
    ctx.lineTo(a.x + a.w0 + grow, a.y0);
    ctx.closePath();
  }
}

function mCutArches(ctx, arches, fn) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-20, -20, 40, 40);
  for (const a of arches) mArchPath(ctx, a);
  ctx.clip('evenodd');
  fn();
  ctx.restore();
}

// Pyöränaukon reunus (lokasuojan levike) helman yläpuolella.
function mArchTrim(ctx, arches, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (const a of arches) {
    ctx.beginPath();
    if (Array.isArray(a)) {
      const [x, y, r, sill] = a;
      const ang = Math.asin(Math.max(-1, Math.min(1, (sill - y) / r)));
      ctx.arc(x, y, r + width * 0.3, Math.PI - ang, ang, true);
    } else {
      ctx.moveTo(a.x - a.w0, a.y0);
      ctx.lineTo(a.x - a.w1, a.y1);
      ctx.lineTo(a.x + a.w1, a.y1);
      ctx.lineTo(a.x + a.w0, a.y0);
    }
    ctx.stroke();
  }
}

// Takavalo: jarruttaessa kirkas ja hehkuva, peruuttaessa valkoinen peruutusvalo.
function mTail(ctx, car, x0, y0, x1, y1) {
  mBox(ctx, x0, y0, x1, y1, car.braking ? '#ff3a2a' : '#a8160f');
  if (car.braking) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.35);
    g.addColorStop(0, 'rgba(255,60,40,0.55)');
    g.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 0.35, cy - 0.35, 0.7, 0.7);
  }
  if (car.reversing) mBox(ctx, x0, y0 - 0.05, x1, y0, '#fffbe8');
}

function mHeadlight(ctx, car, x0, y0, x1, y1) {
  mBox(ctx, x0, y0, x1, y1, car.lightsOn ? '#fffbe0' : '#ece8d2');
}

// Yleinen alusta: pyöränkoteloiden pimeä sisus, runko ja iskunvaimentimet.
function drawUnderGeneric(ctx, car, wl) {
  const cfg = car.cfg;
  const M = cfg.model;
  // Korotus: runko laskeutuu korin alle ja kori nojaa korotuspalojen varaan,
  // jotta isoilla renkailla pyörät eivät näytä irrallisilta.
  const drop = frameDrop(cfg);
  const sill = M.dirt ? M.dirt[2] : -10;
  ctx.save();
  // Pyöränkotelon sisus vain korin sisällä (ei korin alareunan alapuolella)
  ctx.beginPath();
  ctx.rect(-10, sill, 20, 20);
  ctx.clip();
  ctx.fillStyle = '#121212';
  for (const a of M.arches) {
    ctx.beginPath();
    if (Array.isArray(a)) {
      ctx.arc(a[0], a[1], a[2] - 0.01, Math.PI, 0, true);
      ctx.closePath();
    } else {
      mArchPath(ctx, a, -0.01);
    }
    ctx.fill();
  }
  ctx.restore();
  const [fx0, fx1, fy0r, fy1r] = M.frame;
  const fy0 = fy0r - drop;
  const fy1 = fy1r - drop;
  if (drop > 0.03) {
    for (const x of [fx0 + 0.35, (fx0 + fx1) / 2, fx1 - 0.35]) mBox(ctx, x - 0.07, fy1, x + 0.07, Math.max(fy1, sill + 0.03), '#2a2a2a');
  }
  mBox(ctx, fx0, fy0, fx1, fy1, '#1e1e1e');
  if (M.subframe) {
    const [sx0, sx1, sy0, sy1] = M.subframe;
    mBox(ctx, sx0, sy0 - drop, sx1, sy1, '#232323');
    for (let x = sx0 + 0.15; x < sx1; x += 0.55) mBox(ctx, x - 0.04, sy0 - drop, x + 0.04, sy1, '#2e2e2e');
  }
}

// Lisävarusteet malleille, joilla ei ole omaa piirtoa (BJ40:llä on).
function drawAccessoriesGeneric(ctx, car) {
  const cfg = car.cfg;
  const A = cfg.model.acc || {};
  const tube = (pts, color, w) => mLine(ctx, pts, color, w, 'round');
  if (cfg.bullbar && A.bull) {
    const [bx, yb, yt] = A.bull;
    tube([[bx - 0.06, yb], [bx + 0.06, yb + 0.03], [bx + 0.09, yt - 0.06], [bx - 0.06, yt]], '#1d1d1d', 0.05);
    tube([[bx + 0.075, (yb + yt) / 2], [bx - 0.04, (yb + yt) / 2]], '#1d1d1d', 0.035);
  }
  if (cfg.snorkel && A.snorkel) {
    const [sx, y0, y1] = A.snorkel;
    tube([[sx, y0], [sx, y1]], '#1b1b1b', 0.075);
    ctx.fillStyle = '#262626';
    ctx.beginPath();
    ctx.roundRect(sx - 0.06, y1 - 0.04, 0.18, 0.1, 0.03);
    ctx.fill();
  }
  const R = A.roof;
  if (!R) return;
  const surf = R.surf || (() => R.y);
  const rail = R.y + 0.08;
  if (cfg.rack) {
    ctx.fillStyle = '#2a2a2a';
    const n = Math.max(2, Math.round((R.x1 - R.x0) / 0.55));
    for (let i = 0; i <= n; i++) {
      const x = R.x0 + ((R.x1 - R.x0) * i) / n;
      ctx.fillRect(x - 0.02, surf(x) - 0.01, 0.04, rail - surf(x) + 0.02);
    }
    tube([[R.x0, rail], [R.x1, rail]], '#2a2a2a', 0.035);
    for (const x of [R.x0 + 0.08, R.x0 + 0.36]) {
      if (x + 0.24 > R.x1) break;
      ctx.fillStyle = '#4b5b2c';
      ctx.beginPath();
      ctx.roundRect(x, rail + 0.01, 0.24, 0.3, 0.03);
      ctx.fill();
      ctx.fillStyle = '#3a4722';
      ctx.fillRect(x + 0.04, rail + 0.31, 0.08, 0.04);
    }
  }
  if (cfg.lightbar) {
    const lx = R.x1 - 0.42;
    const ly = cfg.rack ? rail + 0.04 : surf(lx + 0.18) + 0.04;
    ctx.fillStyle = '#222';
    ctx.fillRect(lx, ly, 0.36, 0.1);
    ctx.fillStyle = car.lightsOn ? '#fffbe0' : '#cfd6dc';
    ctx.fillRect(lx + 0.33, ly + 0.015, 0.035, 0.07);
  }
}

// ---------- Mallikohtaiset piirrot ----------

function drawHilux(ctx, car) {
  const cfg = car.cfg;
  const M = cfg.model;
  const R = -2.25, F = 2.05, S = -0.28, T = 0.3, CB = -0.36, CW = 0.8, RF = 1.0;
  mCutArches(ctx, M.arches, () => {
    mPoly(ctx, [[R, T], [R, S + 0.06], [R + 0.06, S], [F - 0.1, S], [F, S + 0.1], [F, 0.2], [F - 0.12, T], [CW, T + 0.01]], mPaint(ctx, cfg, S, T));
    // Klassiset kolmiväriraidat kyljessä
    const st = [['#f0d060', 0.07], ['#e07a10', 0.035], ['#b8381c', 0.0]];
    for (const [c, y] of st) mLine(ctx, [[R + 0.15, y], [F - 0.35, y]], c, 0.022);
  });
  mArchTrim(ctx, M.arches, '#1e1e1e', 0.08);
  // Ohjaamo
  mPoly(ctx, [[CB, T], [CB, RF - 0.05], [CB + 0.06, RF], [0.36, RF], [CW, T + 0.02]], mPaint(ctx, cfg, T, RF));
  mPoly(ctx, [[CB + 0.08, T + 0.07], [CB + 0.08, RF - 0.08], [0.33, RF - 0.08], [0.68, T + 0.07]], mGlass(ctx, T, RF), null);
  mDriver(ctx, 0.1, T + 0.07);
  mGlare(ctx, 0.0, T + 0.08, RF - 0.1);
  // Lava: sauma ohjaamon takana, laidan yläreuna, takalaita
  mLine(ctx, [[-0.42, T], [-0.42, S + 0.03]], 'rgba(0,0,0,0.45)', 0.02);
  mLine(ctx, [[R, T - 0.01], [-0.42, T - 0.01]], '#3a3a3a', 0.035);
  mLine(ctx, [[R + 0.04, T - 0.03], [R + 0.04, S + 0.04]], 'rgba(0,0,0,0.35)', 0.015);
  // Ovi ja kahva
  mLine(ctx, [[CB + 0.03, T], [CB + 0.03, S + 0.04], [CW + 0.02, S + 0.04], [CW + 0.02, T]], 'rgba(0,0,0,0.35)', 0.018);
  mBox(ctx, CB + 0.1, 0.16, CB + 0.24, 0.2, '#d0d0d0');
  // Peili
  mLine(ctx, [[CW - 0.04, T + 0.08], [CW + 0.06, T + 0.2]], '#333', 0.025);
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.ellipse(CW + 0.08, T + 0.25, 0.04, 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  // Keula: säleikkö, ajovalo, vilkku, konepellin reuna
  mBox(ctx, F - 0.03, -0.05, F + 0.01, 0.2, '#222');
  mHeadlight(ctx, car, F - 0.1, 0.08, F + 0.005, 0.17);
  mBox(ctx, F - 0.08, -0.02, F + 0.005, 0.04, '#f0a020');
  mLine(ctx, [[CW + 0.05, T - 0.005], [F - 0.14, T - 0.005]], 'rgba(255,255,255,0.25)', 0.012);
  // Puskurit (kromi)
  mBox(ctx, F - 0.06, -0.32, 2.15, -0.18, '#bdbdbd');
  mBox(ctx, F - 0.06, -0.27, 2.15, -0.24, '#e8e8e8');
  mBox(ctx, -2.32, -0.33, -2.1, -0.18, '#b0b0b0');
  mTail(ctx, car, R - 0.025, -0.12, R + 0.03, 0.14);
}

function cyberRoofY(x) {
  return x < 0.45 ? 1.15 - 0.206 * (0.45 - x) : 0.2 + 0.4008 * (2.82 - x);
}

function drawCyber(ctx, car) {
  const M = car.cfg.model;
  const steel = ctx.createLinearGradient(-2.4, 1.2, 2.2, -0.4);
  steel.addColorStop(0, '#eef0f2');
  steel.addColorStop(0.45, '#c3c7cc');
  steel.addColorStop(0.55, '#b0b5ba');
  steel.addColorStop(1, '#8e9399');
  mCutArches(ctx, M.arches, () => {
    mPoly(ctx, [[-2.85, -0.12], [-2.7, -0.32], [2.55, -0.32], [2.82, -0.08], [2.82, 0.2], [0.45, 1.15], [-2.85, 0.47]], steel, 'rgba(0,0,0,0.55)', 0.02);
    // Musta alahelma
    mPoly(ctx, [[-2.7, -0.32], [2.55, -0.32], [2.64, -0.22], [-2.79, -0.2]], '#2b2d30', null);
    // Ovien saumat ja vyötärön särmä
    for (const x of [1.45, 0.25, -0.95]) mLine(ctx, [[x, -0.2], [x, Math.min(0.55, cyberRoofY(x))]], 'rgba(0,0,0,0.3)', 0.012);
    mLine(ctx, [[2.3, 0.4], [-2.85, 0.4]], 'rgba(255,255,255,0.35)', 0.012);
    mLine(ctx, [[2.3, 0.385], [-2.85, 0.385]], 'rgba(0,0,0,0.12)', 0.01);
  });
  // Pyöränaukkojen muovireunukset
  mArchTrim(ctx, M.arches, '#2b2d30', 0.09);
  // Tummennetut ikkunat; kuski häämöttää läpi
  mDriver(ctx, 0.75, 0.55, 1, null, true);
  ctx.globalAlpha = 0.72;
  mPoly(ctx, [[1.77, 0.55], [0.45, 1.08], [-0.9, 0.8], [-0.9, 0.55]], '#20262c', null);
  ctx.globalAlpha = 1;
  mLine(ctx, [[1.6, 0.6], [0.6, 1.0]], 'rgba(255,255,255,0.18)', 0.05);
  mLine(ctx, [[0.25, 0.55], [0.25, 1.04]], 'rgba(160,165,170,0.9)', 0.04);
  // Peili
  mPoly(ctx, [[1.62, 0.6], [1.78, 0.6], [1.74, 0.7], [1.6, 0.68]], '#2b2d30', null);
  // Valopalkit: edessä valkoinen, takana punainen
  mLine(ctx, [[2.83, 0.2], [2.6, 0.29]], car.lightsOn ? '#ffffff' : '#e6f4ff', 0.03);
  if (car.lightsOn) mLine(ctx, [[2.83, 0.2], [2.6, 0.29]], 'rgba(200,230,255,0.4)', 0.09);
  mTail(ctx, car, -2.88, 0.36, -2.83, 0.47);
  // Lavan kansi (vault): sauma
  mLine(ctx, [[-0.95, 0.8], [-0.95, 0.55]], 'rgba(0,0,0,0.25)', 0.012);
}

function drawMonster(ctx, car) {
  const cfg = car.cfg;
  // Turvakaari lavalla
  mLine(ctx, [[-1.25, 0.4], [-0.98, 1.08], [-0.72, 1.08], [-0.64, 0.4]], '#222', 0.055, 'round');
  mPoly(ctx, [[-1.6, 0.4], [-1.6, -0.05], [-1.5, -0.15], [1.5, -0.15], [1.62, -0.02], [1.62, 0.3], [1.5, 0.4]], mPaint(ctx, cfg, -0.15, 0.4));
  // Liekit keulassa
  const fl = ctx.createLinearGradient(0.5, 0, 1.6, 0);
  fl.addColorStop(0, '#ffe25a');
  fl.addColorStop(1, '#ff6a1a');
  mPoly(ctx, [[1.6, -0.1], [0.95, -0.1], [0.45, 0.0], [0.85, 0.06], [0.5, 0.17], [0.95, 0.17], [0.7, 0.31], [1.1, 0.27], [1.6, 0.27]], fl, 'rgba(120,30,0,0.5)', 0.012);
  // Ohjaamo
  mPoly(ctx, [[-0.55, 0.4], [-0.55, 0.92], [-0.48, 0.98], [0.25, 0.98], [0.62, 0.4]], mPaint(ctx, cfg, 0.4, 0.98));
  mPoly(ctx, [[-0.47, 0.47], [-0.47, 0.9], [0.21, 0.9], [0.5, 0.47]], mGlass(ctx, 0.47, 0.9), null);
  mDriver(ctx, -0.12, 0.47, 1, '#e8e8e8');
  // Kattovalot
  mBox(ctx, -0.42, 0.99, 0.18, 1.03, '#1a1a1a');
  for (const x of [-0.33, -0.13, 0.07]) mCircle(ctx, x, 1.07, 0.055, car.lightsOn ? '#fff6c0' : '#ffd84a');
  // Lava ja ovi
  mLine(ctx, [[-0.6, 0.4], [-0.6, -0.12]], 'rgba(0,0,0,0.4)', 0.02);
  mLine(ctx, [[-1.6, 0.39], [-0.6, 0.39]], '#2a2a2a', 0.03);
  mLine(ctx, [[-0.52, 0.4], [-0.52, -0.1], [0.6, -0.1], [0.6, 0.4]], 'rgba(0,0,0,0.3)', 0.016);
  // Ajovalo ja puskuriputki
  mHeadlight(ctx, car, 1.55, 0.12, 1.625, 0.24);
  mLine(ctx, [[1.5, -0.2], [1.72, -0.18], [1.74, 0.1]], '#c8c8c8', 0.05, 'round');
  mTail(ctx, car, -1.63, 0.05, -1.58, 0.3);
}

// Hirviöauton alusta: putkirunko, näkyvät akselit ja kaksi jousta per pyörä.
function drawUnderMonster(ctx, car, wl) {
  const cfg = car.cfg;
  // Runko ulottuu korin pohjaan asti (kori pultattu runkoon)
  mBox(ctx, -1.25, -0.42, 1.25, -0.15, '#262626');
  mBox(ctx, -1.25, -0.2, 1.25, -0.16, '#1a1a1a');
  const axles = [cfg.rearWheelX, cfg.frontWheelX];
  wl.forEach((w, i) => {
    const ax = axles[i];
    const dir = ax < 0 ? 1 : -1;
    mLine(ctx, [[ax + dir * 0.75, -0.36], [w.x, w.y + 0.04]], '#3a3a3a', 0.06, 'round');
    mLine(ctx, [[ax + dir * 0.75, -0.2], [w.x, w.y + 0.12]], '#3a3a3a', 0.05, 'round');
    for (const off of [-0.22, 0.22]) {
      const top = [ax + off * 1.2, -0.15];
      const bot = [w.x + off * 0.5, w.y + 0.08];
      mLine(ctx, [top, bot], '#d82a20', 0.075, 'round');
      mLine(ctx, [top, bot], '#e8e8e8', 0.025, 'round');
    }
  });
}

function drawNiva(ctx, car) {
  const cfg = car.cfg;
  const M = cfg.model;
  const R = -1.95, F = 1.82, S = -0.26, B = 0.24;
  mCutArches(ctx, M.arches, () => {
    mPoly(ctx, [[R, B], [R, S + 0.06], [R + 0.06, S], [F - 0.08, S], [F, S + 0.08], [F, 0.18], [F - 0.06, 0.25], [0.75, 0.26]], mPaint(ctx, cfg, S, B));
    mLine(ctx, [[R + 0.1, 0.0], [F - 0.1, 0.0]], '#333', 0.03);
  });
  mArchTrim(ctx, M.arches, '#2a2a2a', 0.05);
  // Kori ikkunoiden ympärillä
  mPoly(ctx, [[-1.92, B], [-1.83, 0.95], [-1.72, 1.0], [0.3, 1.0], [0.78, 0.27]], mPaint(ctx, cfg, B, 1.0));
  mPoly(ctx, [[-0.38, 0.31], [-0.38, 0.93], [0.29, 0.93], [0.67, 0.31]], mGlass(ctx, 0.31, 0.93), null);
  mDriver(ctx, 0.0, 0.31);
  mPoly(ctx, [[-1.76, 0.31], [-1.69, 0.93], [-0.5, 0.93], [-0.5, 0.31]], mGlass(ctx, 0.31, 0.93), null);
  mGlare(ctx, -1.2, 0.33, 0.9);
  mGlare(ctx, 0.15, 0.33, 0.9);
  // Ovi, kahva, peili
  mLine(ctx, [[-0.42, B + 0.7], [-0.42, S + 0.04], [0.8, S + 0.04], [0.8, B]], 'rgba(0,0,0,0.35)', 0.018);
  mBox(ctx, -0.35, 0.12, -0.21, 0.16, '#c8c8c8');
  mPoly(ctx, [[0.72, 0.36], [0.84, 0.36], [0.82, 0.46], [0.7, 0.45]], '#222', null);
  // Muoviset puskurit, valot
  mBox(ctx, F - 0.06, -0.32, F + 0.08, -0.16, '#2a2a2a');
  mBox(ctx, R - 0.07, -0.32, R + 0.06, -0.16, '#2a2a2a');
  mBox(ctx, F - 0.02, -0.08, F + 0.012, 0.03, '#1a1a1a');
  mHeadlight(ctx, car, F - 0.03, 0.04, F + 0.006, 0.16);
  mBox(ctx, F - 0.16, 0.06, F - 0.06, 0.1, '#f0a020');
  mTail(ctx, car, R - 0.015, -0.06, R + 0.03, 0.18);
}

function drawUnimog(ctx, car) {
  const cfg = car.cfg;
  const M = cfg.model;
  // Pakoputki ohjaamon takana
  mLine(ctx, [[0.78, 0.5], [0.78, 1.55]], '#222', 0.07);
  mBox(ctx, 0.73, 1.52, 0.83, 1.6, '#111');
  // Lava: pohja ja laidat
  mBox(ctx, -2.05, 0.1, 0.75, 0.22, '#2a2a2a');
  mPoly(ctx, [[-2.05, 0.22], [0.75, 0.22], [0.75, 0.66], [-2.05, 0.66]], mPaint(ctx, cfg, 0.22, 0.66), 'rgba(0,0,0,0.55)', 0.02);
  for (let x = -1.85; x < 0.7; x += 0.4) mLine(ctx, [[x, 0.24], [x, 0.64]], 'rgba(0,0,0,0.25)', 0.025);
  mLine(ctx, [[-2.05, 0.64], [0.75, 0.64]], 'rgba(255,255,255,0.25)', 0.015);
  // Takalokasuoja
  const rx = cfg.rearWheelX;
  ctx.strokeStyle = '#1e1e1e';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.arc(rx, M.arches[0][1], M.arches[0][2] + 0.03, Math.PI * 0.95, Math.PI * 0.05, true);
  ctx.stroke();
  // Ohjaamo ja nokka (etupyörän aukko leikattu)
  mCutArches(ctx, M.arches, () => {
    mPoly(ctx, [[0.85, -0.12], [0.85, 1.3], [0.92, 1.36], [2.12, 1.36], [2.25, 0.55], [2.25, -0.12]], mPaint(ctx, cfg, -0.12, 1.36));
    mPoly(ctx, [[2.25, -0.08], [2.25, 0.55], [2.5, 0.42], [2.53, -0.08]], mPaint(ctx, cfg, -0.08, 0.55));
  });
  mArchTrim(ctx, [M.arches[1]], '#1e1e1e', 0.09);
  mPoly(ctx, [[0.95, 0.64], [0.95, 1.27], [2.08, 1.27], [2.18, 0.64]], mGlass(ctx, 0.64, 1.27), null);
  mDriver(ctx, 1.45, 0.64);
  mGlare(ctx, 1.3, 0.66, 1.25);
  mLine(ctx, [[1.62, 0.64], [1.62, 1.27]], cfg.bodyColor, 0.04);
  // Ovi ja astinlauta
  mLine(ctx, [[1.0, 1.3], [1.0, 0.0], [1.95, 0.0], [1.95, 1.3]], 'rgba(0,0,0,0.3)', 0.018);
  mBox(ctx, 1.05, 0.45, 1.2, 0.49, '#c8c8c8');
  mBox(ctx, 1.0, -0.2, 1.6, -0.14, '#333');
  // Valot ja puskuri, vetokoukku
  mCircle(ctx, 2.38, 0.3, 0.085, car.lightsOn ? '#fffbe0' : '#ece8d2');
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 0.02;
  ctx.stroke();
  mBox(ctx, 2.42, -0.24, 2.64, -0.02, '#1e1e1e');
  mBox(ctx, 2.44, -0.2, 2.62, -0.15, '#e8c020');
  mTail(ctx, car, -2.09, 0.0, -2.04, 0.2);
}

function kirppuRoofY(x) {
  return 1.0 - 0.12 * ((x + 0.35) / 0.6) ** 2;
}

function drawKirppu(ctx, car) {
  const cfg = car.cfg;
  const M = cfg.model;
  // Näkyvä moottori takana: lohko, ilmansuodatin, pakoputket
  mBox(ctx, -1.95, -0.15, -1.55, 0.2, '#3a3a3a');
  for (let y = -0.1; y < 0.18; y += 0.07) mLine(ctx, [[-1.93, y], [-1.58, y]], '#4a4a4a', 0.018);
  mCircle(ctx, -1.76, 0.3, 0.1, '#c8c8c8');
  mLine(ctx, [[-1.7, -0.05], [-2.05, 0.05], [-2.12, 0.42]], '#b8b8b8', 0.06, 'round');
  mLine(ctx, [[-1.65, -0.08], [-1.98, 0.0], [-2.04, 0.36]], '#9a9a9a', 0.05, 'round');
  mCutArches(ctx, M.arches, () => {
    ctx.beginPath();
    ctx.moveTo(1.6, -0.05);
    ctx.lineTo(1.6, 0.12);
    ctx.quadraticCurveTo(1.2, 0.32, 0.6, 0.36);
    ctx.lineTo(0.27, 0.93);
    ctx.quadraticCurveTo(-0.3, 1.08, -0.95, 0.88);
    ctx.quadraticCurveTo(-1.45, 0.72, -1.58, 0.28);
    ctx.lineTo(-1.58, -0.2);
    ctx.lineTo(1.45, -0.2);
    ctx.closePath();
    ctx.fillStyle = mPaint(ctx, cfg, -0.2, 1.0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 0.025;
    ctx.stroke();
    // Kilpanumero ovessa
    mCircle(ctx, 0.08, 0.12, 0.16, '#f4f1e6');
    ctx.save();
    ctx.translate(0.08, 0.12);
    ctx.scale(1, -1);
    ctx.fillStyle = '#222';
    ctx.font = 'bold 0.2px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('7', 0, 0.01);
    ctx.restore();
  });
  mArchTrim(ctx, M.arches, '#1e1e1e', 0.07);
  // Ikkunat ja kuski
  mPoly(ctx, [[0.52, 0.42], [0.26, 0.86], [-0.35, 0.92], [-0.35, 0.42]], mGlass(ctx, 0.42, 0.92), null);
  mDriver(ctx, 0.0, 0.42, 1, '#e8e8e8');
  mPoly(ctx, [[-0.45, 0.42], [-0.45, 0.91], [-0.88, 0.84], [-1.22, 0.48]], mGlass(ctx, 0.42, 0.92), null);
  mGlare(ctx, 0.15, 0.45, 0.85);
  // Astinlauta, ovi, kahva
  mBox(ctx, -0.75, -0.24, 0.7, -0.18, '#333');
  mLine(ctx, [[-0.4, 0.42], [-0.4, -0.15], [0.62, -0.15], [0.58, 0.37]], 'rgba(0,0,0,0.3)', 0.016);
  // Pullistunut ajovalo, putkipuskuri, takavalo
  mCircle(ctx, 1.16, 0.33, 0.1, '#bbb');
  mCircle(ctx, 1.18, 0.33, 0.075, car.lightsOn ? '#fffbe0' : '#ece8d2');
  mLine(ctx, [[1.45, -0.25], [1.72, -0.2], [1.75, 0.22], [1.55, 0.34]], '#222', 0.05, 'round');
  ctx.save();
  mTail(ctx, car, -1.56, 0.26, -1.5, 0.36);
  ctx.restore();
}

// ---------- Mallit ----------
// fixtures: [pisteet, tiheys, kitka, osa] — 'cabin' = katto (osuma kaatuu).
// power/speed/fuel: kertoimet BJ40:een nähden. Teho skaalautuu automaattisesti
// korin massan ja renkaan koon mukaan, joten power kuvaa tunnetta, ei newtoneita.
const CAR_MODELS = {
  bj40: {
    id: 'bj40',
    voice: { pitch: 1, tone: 1, knock: 1 },
    horn: [415, 523],
    name: 'Land Cruiser BJ40',
    desc: 'Klassikko. Tasapainoinen ja luotettava.',
    price: 0,
    stats: [3, 3, 3],
    rearWheelX: -1.1425,
    frontWheelX: 1.1425,
    wheelY: -0.45,
    fixtures: [
      [[[-2.02, -0.1], [-1.78, -0.3], [1.62, -0.3], [1.76, -0.14], [1.76, 0.3], [-2.02, 0.3]], 1.8, 0.2, 'chassis'],
      [[[-1.6, -0.33], [-1.35, -0.4], [1.35, -0.4], [1.6, -0.33], [1.6, -0.3], [-1.6, -0.3]], 7, 0.2, 'chassis'],
      [[[-2.02, 0.3], [0.72, 0.3], [0.66, 1.08], [-1.9, 1.11]], 0.4, 0.4, 'cabin'],
      [[[1.6, -0.36], [1.68, -0.42], [1.86, -0.34], [1.86, -0.24], [1.6, -0.24]], 1, 0.15, 'chassis'],
      [[[-2.1, -0.26], [-2.03, -0.35], [-1.94, -0.36], [-1.94, -0.2], [-2.1, -0.2]], 0.5, 0.1, 'chassis'],
      [[[-2.02, -0.24], [-2.12, -0.26], [-2.22, -0.14], [-2.24, 0.12], [-2.18, 0.36], [-2.02, 0.4]], 0.3, 0.1, 'chassis'],
    ],
    hook: [1.88, -0.33],
    exhaust: [-1.9, -0.36],
    headlight: [1.84, 0.085],
    lightbarBeam: [0.55, 1.18],
    length: 4.3,
    height: 2.0,
  },
  niva: {
    id: 'niva',
    leaf: true,
    voice: { pitch: 1.25, tone: 1.15, knock: 0.35 },
    horn: [440, 554],
    name: 'Niva',
    desc: 'Pieni ja kevyt neuvostoklassikko. Ketterä kivikossa.',
    price: 2000,
    stats: [2, 3, 3],
    power: 0.95,
    fuel: 0.9,
    tireScale: 0.92,
    rearWheelX: -1.1,
    frontWheelX: 1.1,
    wheelY: -0.42,
    fixtures: [
      [[[-1.95, -0.08], [-1.75, -0.26], [1.62, -0.26], [1.82, -0.1], [1.82, 0.26], [-1.95, 0.26]], 1.7, 0.2, 'chassis'],
      [[[-1.5, -0.31], [-1.3, -0.36], [1.3, -0.36], [1.5, -0.31], [1.5, -0.26], [-1.5, -0.26]], 6, 0.2, 'chassis'],
      [[[-1.92, 0.26], [0.78, 0.26], [0.3, 1.0], [-1.83, 1.0]], 0.35, 0.4, 'cabin'],
      [[[1.75, -0.32], [1.9, -0.3], [1.9, -0.16], [1.75, -0.16]], 0.8, 0.15, 'chassis'],
      [[[-2.02, -0.3], [-1.88, -0.32], [-1.88, -0.16], [-2.02, -0.16]], 0.5, 0.1, 'chassis'],
    ],
    arches: [[-1.1, -0.42, 0.44, -0.26], [1.1, -0.42, 0.44, -0.26]],
    frame: [-1.6, 1.6, -0.36, -0.26],
    dirt: [-1.95, 1.82, -0.26, 0.24],
    hook: [1.9, -0.25],
    exhaust: [-1.9, -0.32],
    headlight: [1.83, 0.1],
    lightbarBeam: [0.0, 1.1],
    acc: { bull: [1.9, -0.3, 0.25], snorkel: [0.86, 0.2, 1.05], roof: { x0: -1.65, x1: 0.25, y: 1.0 } },
    rim: { c: '#b8bcc0', ring: '#8f9398' },
    length: 3.9,
    height: 1.75,
    draw: drawNiva,
  },
  hilux: {
    id: 'hilux',
    leaf: true,
    voice: { pitch: 1.08, tone: 1.05, knock: 0.9 },
    horn: [392, 494],
    name: 'Hilux',
    desc: 'Pitkä lava-auto. Vakaa ja kestävä, iso tankki.',
    price: 3500,
    stats: [3, 4, 4],
    power: 1.05,
    speed: 1.08,
    fuel: 1.15,
    rearWheelX: -1.3,
    frontWheelX: 1.38,
    wheelY: -0.45,
    fixtures: [
      [[[-2.25, -0.1], [-2.0, -0.28], [1.78, -0.28], [2.05, -0.04], [2.05, 0.28], [-2.25, 0.28]], 1.6, 0.2, 'chassis'],
      [[[-1.8, -0.33], [-1.55, -0.4], [1.5, -0.4], [1.75, -0.33], [1.75, -0.3], [-1.8, -0.3]], 6.5, 0.2, 'chassis'],
      [[[-0.38, 0.28], [0.78, 0.28], [0.4, 0.98], [-0.36, 1.0]], 0.4, 0.4, 'cabin'],
      [[[1.98, -0.3], [2.1, -0.32], [2.15, -0.27], [2.15, -0.18], [1.98, -0.18]], 1, 0.1, 'chassis'],
      [[[-2.32, -0.24], [-2.25, -0.33], [-2.1, -0.34], [-2.1, -0.18], [-2.32, -0.18]], 0.5, 0.1, 'chassis'],
    ],
    arches: [[-1.3, -0.45, 0.47, -0.28], [1.38, -0.45, 0.48, -0.28]],
    frame: [-1.9, 1.85, -0.4, -0.29],
    dirt: [-2.25, 2.05, -0.28, 0.28],
    hook: [2.15, -0.3],
    exhaust: [-2.1, -0.36],
    headlight: [2.05, 0.12],
    lightbarBeam: [0.1, 1.12],
    acc: { bull: [2.15, -0.34, 0.3], snorkel: [0.88, 0.25, 1.08], roof: { x0: -0.3, x1: 0.34, y: 1.0 } },
    rim: { c: '#d8d8d8', ring: '#a8a8a8' },
    length: 4.6,
    height: 1.9,
    draw: drawHilux,
  },
  kirppu: {
    id: 'kirppu',
    voice: { pitch: 1.45, tone: 1.35, knock: 0.25 },
    horn: [523, 659],
    name: 'Hiekkakirppu',
    desc: 'Baja-kupla: kevyt, pitkä jousto ja kova huippunopeus.',
    price: 4500,
    stats: [3, 5, 2],
    power: 1.0,
    speed: 1.3,
    susp: 0.85,
    damp: 0.1,
    fuel: 0.9,
    rearWheelX: -1.2,
    frontWheelX: 1.2,
    wheelY: -0.5,
    fixtures: [
      [[[-1.95, -0.05], [-1.8, -0.22], [1.45, -0.22], [1.65, -0.05], [1.65, 0.3], [-1.95, 0.3]], 1.5, 0.2, 'chassis'],
      [[[-1.4, -0.3], [1.3, -0.3], [1.3, -0.22], [-1.4, -0.22]], 6, 0.2, 'chassis'],
      [[[-1.5, 0.3], [0.6, 0.3], [0.27, 0.95], [-0.95, 0.95]], 0.35, 0.4, 'cabin'],
      [[[1.45, -0.28], [1.75, -0.22], [1.75, 0.1], [1.6, 0.1]], 0.5, 0.1, 'chassis'],
    ],
    arches: [[-1.2, -0.5, 0.52, -0.2], [1.2, -0.5, 0.5, -0.2]],
    frame: [-1.5, 1.35, -0.3, -0.22],
    dirt: [-1.58, 1.6, -0.2, 0.36],
    hook: [1.75, -0.15],
    exhaust: [-2.12, 0.42],
    headlight: [1.25, 0.33],
    lightbarBeam: [0.0, 1.1],
    acc: { bull: [1.78, -0.22, 0.32], roof: { x0: -0.9, x1: 0.2, y: 0.99, surf: kirppuRoofY } },
    rim: { c: '#cfcfcf', ring: '#999' },
    shock: '#e0b020',
    length: 3.9,
    height: 1.6,
    draw: drawKirppu,
  },
  monster: {
    id: 'monster',
    voice: { pitch: 0.85, tone: 0.85, knock: 0.3 },
    horn: [262, 330, 392],
    name: 'Minimonsteri',
    desc: 'Valtavat renkaat ja pehmeä jousitus. Ajaa minkä yli vain.',
    price: 6500,
    stats: [4, 3, 2],
    power: 1.3,
    speed: 1.05,
    susp: 0.8,
    damp: 0.15,
    tireR: (t) => 0.6 + 0.03 * t,
    fitR: 0.6,
    ballastH: 0.6,
    angDamp: 0.8,
    wheelieStart: 0.7,
    wheelieGain: 8,
    reactionCancel: 1,
    rimMax: 0.36,
    rearWheelX: -1.15,
    frontWheelX: 1.15,
    wheelY: -0.8,
    fixtures: [
      [[[-1.6, 0.0], [-1.5, -0.15], [1.5, -0.15], [1.62, 0.0], [1.62, 0.4], [-1.6, 0.4]], 1.2, 0.2, 'chassis'],
      [[[-1.2, -0.42], [1.2, -0.42], [1.2, -0.3], [-1.2, -0.3]], 7, 0.2, 'chassis'],
      [[[-0.55, 0.4], [0.62, 0.4], [0.25, 0.98], [-0.55, 0.98]], 0.4, 0.4, 'cabin'],
    ],
    arches: [],
    frame: [-1.25, 1.25, -0.42, -0.15],
    dirt: [-1.6, 1.62, -0.15, 0.4],
    hook: [1.72, -0.1],
    exhaust: [-1.5, -0.2],
    headlight: [1.62, 0.18],
    lightbarBeam: [-0.1, 1.1],
    acc: { bull: [1.74, -0.18, 0.38], snorkel: [0.68, 0.4, 1.05], roof: { x0: -0.5, x1: 0.22, y: 1.05 } },
    rim: { c: '#d0d0d0', ring: '#9a9a9a' },
    length: 3.9,
    height: 2.6,
    draw: drawMonster,
    drawUnder: drawUnderMonster,
  },
  unimog: {
    id: 'unimog',
    voice: { pitch: 0.72, tone: 0.8, knock: 1.3 },
    horn: [196, 247],
    name: 'Unimog',
    desc: 'Portaaliakselit ja valtava vääntö. Hidas mutta pysäyttämätön.',
    price: 9000,
    stats: [5, 1, 4],
    power: 1.9,
    speed: 0.78,
    susp: 0.85,
    fuel: 1.5,
    tireScale: 1.4,
    rimMax: 0.36,
    rearWheelX: -1.45,
    frontWheelX: 1.45,
    wheelY: -0.6,
    fixtures: [
      [[[-2.0, -0.38], [2.4, -0.38], [2.4, -0.15], [-2.0, -0.15]], 6, 0.2, 'chassis'],
      [[[-2.05, -0.15], [0.85, -0.15], [0.85, 0.62], [-2.05, 0.62]], 0.8, 0.3, 'chassis'],
      [[[0.85, -0.15], [2.55, -0.15], [2.55, 0.45], [0.85, 0.45]], 2.0, 0.2, 'chassis'],
      [[[0.85, 0.45], [2.3, 0.45], [2.12, 1.36], [0.9, 1.36]], 0.4, 0.4, 'cabin'],
      [[[2.4, -0.25], [2.65, -0.2], [2.65, 0.0], [2.4, 0.0]], 1, 0.15, 'chassis'],
    ],
    arches: [[-1.45, -0.6, 0.66, -0.12], [1.45, -0.6, 0.66, -0.12]],
    frame: [-2.0, 2.4, -0.38, -0.15],
    // Lavan apurunko: lava lepää rungon päällä
    subframe: [-2.0, 0.75, -0.16, 0.1],
    dirt: [0.85, 2.53, -0.12, 0.55],
    hook: [2.64, -0.1],
    exhaust: [0.78, 1.58],
    headlight: [2.45, 0.3],
    lightbarBeam: [1.5, 1.45],
    acc: { bull: [2.66, -0.24, 0.45], snorkel: [2.22, 0.55, 1.5], roof: { x0: 0.95, x1: 2.05, y: 1.36 } },
    rim: { c: '#b8382c', ring: '#7c251c' },
    length: 4.9,
    height: 2.75,
    draw: drawUnimog,
  },
  cyber: {
    id: 'cyber',
    voice: { pitch: 1, tone: 1, knock: 1 },
    horn: [494, 622],
    name: 'Cybertruck',
    desc: 'Teräksinen sähköpickup. Valtava teho, aina sähköllä.',
    price: 12000,
    stats: [5, 5, 4],
    electric: true,
    power: 1.45,
    speed: 1.3,
    fuel: 1.3,
    tireScale: 1.1,
    rimMax: 0.4,
    rearWheelX: -1.9,
    frontWheelX: 1.9,
    wheelY: -0.45,
    fixtures: [
      [[[-2.85, -0.12], [-2.65, -0.32], [2.55, -0.32], [2.82, -0.1], [2.82, 0.2], [-2.85, 0.45]], 1.6, 0.2, 'chassis'],
      [[[-2.2, -0.38], [2.2, -0.38], [2.2, -0.32], [-2.2, -0.32]], 7, 0.2, 'chassis'],
      [[[-1.2, 0.5], [1.9, 0.37], [0.45, 1.15]], 0.4, 0.4, 'cabin'],
    ],
    arches: [
      { x: -1.9, y0: -0.5, y1: 0.04, w0: 0.66, w1: 0.5 },
      { x: 1.9, y0: -0.5, y1: 0.04, w0: 0.66, w1: 0.5 },
    ],
    frame: [-2.2, 2.2, -0.38, -0.3],
    dirt: [-2.85, 2.82, -0.32, 0.4],
    hook: [2.82, -0.15],
    exhaust: null,
    headlight: [2.82, 0.2],
    lightbarBeam: [0.45, 1.25],
    acc: { bull: [2.84, -0.3, 0.18], roof: { x0: -0.5, x1: 1.25, y: 1.12, surf: cyberRoofY } },
    rim: { c: '#3a3d40', ring: '#222', aero: true },
    fixedColors: ['#b9bdc2', '#d9dcdf', '#8b9096'],
    length: 5.8,
    height: 1.95,
    draw: drawCyber,
  },
};

const CAR_ORDER = ['bj40', 'niva', 'hilux', 'kirppu', 'monster', 'unimog', 'cyber'];

// Monikulmion massa (pinta-ala × tiheys).
function polyMass(pts, density) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return (Math.abs(a) / 2) * density;
}

function modelMass(M) {
  return M.fixtures.reduce((m, f) => m + polyMass(f[0], f[1]), 0);
}

const BJ40_MASS = modelMass(CAR_MODELS.bj40);

// Korkein kohta korin koordinaateissa (kuvan rajausta varten).
function modelTop(M) {
  let top = 0;
  for (const f of M.fixtures) for (const [, y] of f[0]) top = Math.max(top, y);
  return top + (M.topExtra || 0.15);
}

function currentModel() {
  const id = typeof save !== 'undefined' && save.car;
  return CAR_MODELS[id] || CAR_MODELS.bj40;
}

// Pieni kuva automallista tallin korttiin.
function drawCarThumb(canvas, modelId, upgrades, color) {
  const cfg = buildVehicleConfig(upgrades, color, modelId);
  const M = cfg.model;
  const fake = Object.create(Vehicle.prototype);
  fake.cfg = cfg;
  fake.lightsOn = false;
  fake.braking = false;
  fake.reversing = false;
  fake.dirt = 0;
  fake.winchTarget = null;
  const w = canvas.width;
  const h = canvas.height;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  const ground = cfg.wheelY - cfg.wheelRadius;
  const top = modelTop(M) - ground;
  const s = Math.min(w / (M.length + 1.1), (h - 8) / (top + 0.1));
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.beginPath();
  g.ellipse(w / 2, h - 5, s * M.length * 0.5, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(w / 2, h - 5);
  g.scale(s, -s);
  g.translate(-(cfg.rearWheelX + cfg.frontWheelX) / 2, -ground);
  fake.drawAt(g, { x: 0, y: 0, a: 0 }, [
    { x: cfg.rearWheelX, y: cfg.wheelY, a: 0 },
    { x: cfg.frontWheelX, y: cfg.wheelY, a: 0 },
  ]);
  g.restore();
}
