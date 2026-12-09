// pickups.js — kolikot ja polttoainekanisterit: sijoittelu, keräys ja piirto.

'use strict';

class Pickups {
  constructor(terrain, seed) {
    this.terrain = terrain;
    this.rng = mulberry32(seed ^ 0x2f6b1c3d);
    this.items = [];
    this.nextCoinX = 30;
    this.nextFuelX = 180;
    this.generatedTo = 0;
  }

  coinValue(x) {
    const r = this.rng();
    if (x > 1500 && r < 0.15) return 100;
    if (x > 600 && r < 0.35) return 25;
    if (x > 250 && r < 0.4) return 10;
    return 5;
  }

  ensure(x) {
    const t = this.terrain;
    while (Math.min(this.nextCoinX, this.nextFuelX) < x + 120) {
      if (this.nextFuelX <= this.nextCoinX) {
        const fx = this.nextFuelX;
        this.items.push({ type: 'fuel', x: fx, y: t.surfaceAt(fx) + 0.9, taken: false });
        const d = t.difficulty(fx);
        // Vaiheesta 4 alkaen kanisterit harvenevat
        this.nextFuelX += (240 + 230 * d + this.rng() * 70) * (1 + 0.3 * t.extraHard(fx));
        if (Math.abs(this.nextCoinX - fx) < 8) this.nextCoinX = fx + 8;
      } else {
        const x0 = this.nextCoinX;
        const n = 5 + Math.floor(this.rng() * 6);
        const value = this.coinValue(x0);
        const lift = this.rng() < 0.3 ? 1.5 : 0;
        for (let i = 0; i < n; i++) {
          const cx = x0 + i * 1.4;
          const arc = lift * Math.sin((i / (n - 1)) * Math.PI);
          this.items.push({ type: 'coin', value, x: cx, y: t.surfaceAt(cx) + 0.95 + arc, taken: false });
        }
        this.nextCoinX = x0 + n * 1.4 + 45 + this.rng() * 70;
      }
    }
    // Poistetaan kaukana takana olevat.
    if (this.items.length > 200) this.items = this.items.filter((it) => it.x > x - 80);
  }

  // Palauttaa kerätyt esineet tältä askeleelta.
  collect(car) {
    const got = [];
    const p = car.position;
    const wheels = car.wheels.map((w) => w.getPosition());
    const r = car.cfg.wheelRadius;
    for (const it of this.items) {
      if (it.taken || Math.abs(it.x - p.x) > 4) continue;
      const near =
        Math.hypot(it.x - p.x, it.y - (p.y + 0.3)) < 1.6 ||
        wheels.some((w) => Math.hypot(it.x - w.x, it.y - w.y) < r + 0.4);
      if (near) {
        it.taken = true;
        got.push(it);
      }
    }
    return got;
  }

  // Piirto ruutukoordinaateissa (toScreen muuntaa metrit pikseleiksi).
  draw(ctx, toScreen, ppm, xMin, xMax, time) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of this.items) {
      if (it.taken || it.x < xMin - 1 || it.x > xMax + 1) continue;
      const bob = Math.sin(time * 3 + it.x) * 0.08;
      const [sx, sy] = toScreen(it.x, it.y + bob);
      if (it.type === 'coin') drawCoin(ctx, sx, sy, ppm, it.value, time + it.x * 0.3);
      else if (isElectric()) drawBatteryPack(ctx, sx, sy, ppm, time + it.x);
      else drawFuelCan(ctx, sx, sy, ppm);
    }
  }
}

function drawCoin(ctx, sx, sy, ppm, value, t) {
  const big = value >= 25;
  const r = (big ? 0.36 : 0.3) * ppm;
  const squash = Math.abs(Math.cos(t * 1.5)) * 0.6 + 0.4; // pyörivä kolikko
  const colors = {
    5: ['#ffd84a', '#c8981a'],
    10: ['#ffe27a', '#c08a10'],
    25: ['#f2f2f2', '#9c9c9c'],
    100: ['#b48cff', '#6a3fc0'],
  }[value];
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(squash, 1);
  ctx.fillStyle = colors[1];
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors[0];
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  ctx.fill();
  if (squash > 0.6) {
    ctx.fillStyle = colors[1];
    ctx.font = `800 ${Math.round(r * (value >= 100 ? 0.8 : 1.0))}px system-ui, sans-serif`;
    ctx.fillText(String(value), 0, r * 0.05);
  }
  ctx.restore();
}

function drawFuelCan(ctx, sx, sy, ppm) {
  const w = 0.62 * ppm;
  const h = 0.78 * ppm;
  ctx.save();
  ctx.translate(sx, sy);
  // Hehku
  ctx.fillStyle = 'rgba(255, 220, 120, 0.3)';
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c62a1e';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.12);
  ctx.fill();
  ctx.strokeStyle = '#8a1a12';
  ctx.lineWidth = Math.max(1, ppm * 0.04);
  ctx.stroke();
  // Kahva ja korkki
  ctx.fillStyle = '#8a1a12';
  ctx.fillRect(-w * 0.35, -h / 2 - h * 0.14, w * 0.4, h * 0.14);
  ctx.fillStyle = '#d9b020';
  ctx.fillRect(w * 0.15, -h / 2 - h * 0.12, w * 0.22, h * 0.12);
  // X-prässäys
  ctx.strokeStyle = '#e0584a';
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.25);
  ctx.lineTo(w * 0.3, h * 0.35);
  ctx.moveTo(w * 0.3, -h * 0.25);
  ctx.lineTo(-w * 0.3, h * 0.35);
  ctx.stroke();
  ctx.restore();
}

// Onko valittuna sähkömoottori (vaikuttaa vain ulkoasuun ja ääniin).
function isElectric() {
  if (typeof save === 'undefined') return false;
  const M = typeof CAR_MODELS !== 'undefined' && CAR_MODELS[save.car];
  return (M && M.electric) || save.engineSound === 'electric';
}

// Paristopaketti: kaksi isoa paristoa vierekkäin, salamamerkki.
function drawBatteryPack(ctx, sx, sy, ppm, t) {
  const w = 0.36 * ppm;
  const h = 0.92 * ppm;
  ctx.save();
  ctx.translate(sx, sy);
  // Hehku (sähköisen sininen, sykkii)
  ctx.fillStyle = `rgba(120, 220, 255, ${0.25 + 0.1 * Math.sin(t * 5)})`;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.9, 0, Math.PI * 2);
  ctx.fill();
  for (const dx of [-w * 0.55, w * 0.55]) {
    ctx.save();
    ctx.translate(dx, 0);
    // Plusnapa
    ctx.fillStyle = '#b8bcc2';
    ctx.fillRect(-w * 0.18, -h / 2 - h * 0.07, w * 0.36, h * 0.08);
    // Kuori: vihreä yläosa, hopeinen alaosa
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, '#1f7a3a');
    g.addColorStop(0.45, '#4fcf6f');
    g.addColorStop(1, '#17592b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.18);
    ctx.fill();
    const m = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    m.addColorStop(0, '#8d9298');
    m.addColorStop(0.45, '#eef1f4');
    m.addColorStop(1, '#7b8086');
    ctx.fillStyle = m;
    ctx.beginPath();
    ctx.roundRect(-w / 2, h * 0.12, w, h * 0.38, [0, 0, w * 0.18, w * 0.18]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(1, ppm * 0.025);
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.18);
    ctx.stroke();
    // Salama
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, -h * 0.36);
    ctx.lineTo(-w * 0.22, -h * 0.04);
    ctx.lineTo(-w * 0.01, -h * 0.04);
    ctx.lineTo(-w * 0.1, h * 0.08);
    ctx.lineTo(w * 0.22, -h * 0.16);
    ctx.lineTo(w * 0.01, -h * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
