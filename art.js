// art.js — maaston pintagrafiikka: tekstuurit ja spritet.
//
// WebGL-valmius: kaikki toistuva grafiikka piirretään KERRAN valmiiksi
// (maaperä- ja kalliolaatta sekä spriteatlas: ruohotupsut, kivet, juuret).
// Ruudulla ne vain sijoitetaan maailmaan kiinnitettyinä:
//  - laatta  = toistuva tekstuuri (WebGL: REPEAT-tekstuuri, uv = maailma / koko)
//  - spritet = atlaksen suorakulmiot (WebGL: instansoidut quadit yhdellä kutsulla)
//  - varjostus ja kerrokset = maanpinnan muotoa seuraavat nauhat (WebGL: kolmionauha)
// Paikat lasketaan hajautuksesta (hash01), joten ne pysyvät paikallaan ilman tallennusta.

'use strict';

const ART_PX_PER_M = 48; // tekstuurien tarkkuus
const SOIL_TILE_M = 6; // maaperälaatan koko metreinä
const ROCK_TILE_M = 4;
// Aurinko oikealla ylhäällä: rinteet, jotka viettävät oikealle, ovat valoisampia.
const SUN_DIR = [0.55, 0.835];

function artRng(seed) {
  return mulberry32(seed);
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a, b, t) {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Piirtää kuvion niin, että se jatkuu laatan reunojen yli (saumaton toisto).
function wrapDraw(size, x, y, r, fn) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (x + dx < -r || x + dx > size + r || y + dy < -r || y + dy > size + r) continue;
      fn(x + dx, y + dy);
    }
  }
}

// Sprite piirretään tavalliseen (y alas) kankaaseen ja käännetään pystysuunnassa,
// koska maailmakoordinaatisto on y ylös. Ankkuri: alareunan keskikohta.
function makeSprite(wM, hM, draw) {
  const w = wM * ART_PX_PER_M;
  const h = hM * ART_PX_PER_M;
  const a = makeCanvas(w, h);
  const g = a.getContext('2d');
  draw(g, a.width, a.height);
  const b = makeCanvas(a.width, a.height);
  const gb = b.getContext('2d');
  gb.translate(0, b.height);
  gb.scale(1, -1);
  gb.drawImage(a, 0, 0);
  return { img: b, w: wM, h: hM };
}

class TerrainArt {
  static get(levelId) {
    TerrainArt.cache = TerrainArt.cache || {};
    if (!TerrainArt.cache[levelId]) TerrainArt.cache[levelId] = new TerrainArt(levelId);
    return TerrainArt.cache[levelId];
  }

  constructor(levelId) {
    this.levelId = levelId;
    this.C = LEVELS[levelId].colors;
    this.soil = this.makeSoilTile(levelId);
    this.rock = this.makeRockTile();
    this.patterns = new WeakMap();
    this.tufts = this.makeTufts(levelId);
    this.stones = this.makeStones();
    this.roots = levelId === 'maaseutu' || levelId === 'suo' ? this.makeRoots() : [];
  }

  // Laatta maailmakoordinaateissa: toistuu joka sizeM metri.
  pattern(ctx, tile, sizeM) {
    let m = this.patterns.get(tile);
    if (!m) {
      m = new Map();
      this.patterns.set(tile, m);
    }
    let p = m.get(ctx);
    if (!p) {
      p = ctx.createPattern(tile, 'repeat');
      const s = sizeM / tile.width;
      p.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0]));
      m.set(ctx, p);
    }
    return p;
  }

  // ---------- Maaperä ----------
  makeSoilTile(levelId) {
    const C = this.C;
    const size = SOIL_TILE_M * ART_PX_PER_M;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = artRng(levelId.length * 7919 + 17);
    g.fillStyle = mixHex(C.dirtTop, C.dirtBottom, 0.3);
    g.fillRect(0, 0, size, size);
    const dark = C.dirtBottom;
    const light = levelId === 'tunturi' ? '#a39b8d' : levelId === 'hiekkakuoppa' ? '#f0d8a4' : mixHex(C.dirtTop, '#ffffff', 0.2);
    // Isot pehmeät läiskät: maan vaihteleva kosteus ja koostumus
    for (let i = 0; i < 60; i++) {
      const x = r() * size;
      const y = r() * size;
      const rad = 20 + r() * 70;
      const col = r() < 0.5 ? dark : light;
      wrapDraw(size, x, y, rad, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, rad);
        gr.addColorStop(0, rgba(col.startsWith('#') ? col : '#000000', 0.14));
        gr.addColorStop(1, rgba(col.startsWith('#') ? col : '#000000', 0));
        g.fillStyle = gr;
        g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      });
    }
    // Hienojakoinen rakeisuus
    const grains = levelId === 'hiekkakuoppa' ? 5000 : 2600;
    for (let i = 0; i < grains; i++) {
      const x = r() * size;
      const y = r() * size;
      const s = 0.6 + r() * (levelId === 'hiekkakuoppa' ? 1.1 : 1.8);
      g.fillStyle = r() < 0.55 ? rgba(dark, 0.25 + r() * 0.3) : rgba(light.startsWith('#') ? light : '#ffffff', 0.18 + r() * 0.25);
      g.fillRect(x, y, s, s);
    }
    // Pienet kivet ja sora
    const pebbleCols = levelId === 'hiekkakuoppa' ? ['#b9a27a', '#9c8562', '#cdb78e'] : ['#7d7468', '#655d53', '#8f867a', '#544c43'];
    const pebbles = levelId === 'tunturi' ? 110 : levelId === 'suo' ? 18 : 55;
    for (let i = 0; i < pebbles; i++) {
      const x = r() * size;
      const y = r() * size;
      const rx = 1.2 + r() * r() * (levelId === 'tunturi' ? 8 : 6);
      const ry = rx * (0.55 + r() * 0.35);
      const rot = r() * Math.PI;
      const col = pebbleCols[Math.floor(r() * pebbleCols.length)];
      const alpha = 0.45 + r() * 0.4;
      wrapDraw(size, x, y, rx + 2, (px, py) => {
        g.globalAlpha = alpha;
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.ellipse(px + 0.8, py + 1.2, rx, ry, rot, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.beginPath();
        g.ellipse(px - rx * 0.3, py - ry * 0.35, rx * 0.45, ry * 0.35, rot, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      });
    }
    // Suolla turvekuituja, hiekassa kerrosviivoja
    if (levelId === 'suo' || levelId === 'maaseutu') {
      g.lineCap = 'round';
      for (let i = 0; i < (levelId === 'suo' ? 160 : 50); i++) {
        const x = r() * size;
        const y = r() * size;
        const len = 6 + r() * 18;
        const a = (r() - 0.5) * 0.8;
        g.strokeStyle = levelId === 'suo' ? rgba('#2a1d10', 0.35) : rgba('#3a2412', 0.25);
        g.lineWidth = 0.8 + r();
        wrapDraw(size, x, y, len, (px, py) => {
          g.beginPath();
          g.moveTo(px, py);
          g.quadraticCurveTo(px + len * 0.5, py + (r() - 0.5) * 6, px + Math.cos(a) * len, py + Math.sin(a) * len);
          g.stroke();
        });
      }
    }
    return c;
  }

  // ---------- Kallio ----------
  makeRockTile() {
    const C = this.C;
    const size = ROCK_TILE_M * ART_PX_PER_M;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = artRng(this.levelId.length * 31 + 5);
    g.fillStyle = C.rock;
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      const x = r() * size;
      const y = r() * size;
      const rad = 15 + r() * 50;
      const col = r() < 0.5 ? C.rockDark : C.rockLight;
      wrapDraw(size, x, y, rad, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, rad);
        gr.addColorStop(0, rgba(col, 0.22));
        gr.addColorStop(1, rgba(col, 0));
        g.fillStyle = gr;
        g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      });
    }
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = r() < 0.5 ? rgba(C.rockDark, 0.35) : rgba(C.rockLight, 0.35);
      g.fillRect(r() * size, r() * size, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    // Jäkälälaikkuja
    for (let i = 0; i < 8; i++) {
      const x = r() * size;
      const y = r() * size;
      const rad = 2 + r() * 5;
      wrapDraw(size, x, y, rad, (px, py) => {
        g.fillStyle = rgba(r() < 0.5 ? '#c8c48a' : '#9fae7a', 0.2);
        g.beginPath();
        g.arc(px, py, rad, 0, Math.PI * 2);
        g.fill();
      });
    }
    // Halkeamat
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      let x = r() * size;
      let y = r() * size;
      g.strokeStyle = rgba(C.rockDark, 0.8);
      g.lineWidth = 1 + r() * 1.2;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (r() - 0.5) * 30;
        y += 8 + r() * 18;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    return c;
  }

  // ---------- Pintakasvillisuus ----------
  makeTufts(levelId) {
    const C = this.C;
    const out = [];
    const blade = (g, x0, y0, len, lean, w, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(x0 - w, y0);
      g.quadraticCurveTo(x0 + lean * 0.4, y0 - len * 0.6, x0 + lean, y0 - len);
      g.quadraticCurveTo(x0 + lean * 0.4 + w * 0.3, y0 - len * 0.6, x0 + w, y0);
      g.closePath();
      g.fill();
    };
    const r = artRng(levelId.length * 101 + 3);
    const grassCols = levelId === 'suo' ? ['#6f7d34', '#8a9445', '#5b6a2c', '#a3a35a'] : levelId === 'hiekkakuoppa' ? ['#b4a25c', '#9c8a48', '#cbb977'] : levelId === 'tunturi' ? ['#6b6a4a', '#8a7a52', '#5a5a3e'] : ['#4f8f27', '#6aaa34', '#3d7a1e', '#86bf4a'];
    const n = 8;
    for (let v = 0; v < n; v++) {
      const wM = 0.5 + r() * 0.3;
      const hM = levelId === 'suo' ? 0.45 + r() * 0.25 : levelId === 'tunturi' ? 0.18 + r() * 0.1 : levelId === 'hiekkakuoppa' ? 0.3 + r() * 0.2 : 0.22 + r() * 0.14;
      out.push(
        makeSprite(wM, hM, (g, W, H) => {
          const blades = levelId === 'hiekkakuoppa' ? 6 : 12 + Math.floor(r() * 8);
          for (let i = 0; i < blades; i++) {
            const x0 = W * (0.2 + r() * 0.6);
            const len = H * (0.45 + r() * 0.55);
            const lean = (r() - 0.5) * W * 0.5;
            blade(g, x0, H, len, lean, 1.2 + r() * 1.3, grassCols[Math.floor(r() * grassCols.length)]);
          }
          // Kukkia ja tupasvillaa
          if (levelId === 'maaseutu' && r() < 0.45) {
            const fc = ['#f3e36a', '#ffffff', '#c8a2e8'][Math.floor(r() * 3)];
            for (let i = 0; i < 2; i++) {
              g.fillStyle = fc;
              g.beginPath();
              g.arc(W * (0.3 + r() * 0.4), H * (0.05 + r() * 0.3), 2.4, 0, Math.PI * 2);
              g.fill();
            }
          }
          if (levelId === 'suo' && r() < 0.5) {
            for (let i = 0; i < 3; i++) {
              const x = W * (0.25 + r() * 0.5);
              const y = H * (0.05 + r() * 0.2);
              g.strokeStyle = '#6b6a3a';
              g.lineWidth = 1;
              g.beginPath();
              g.moveTo(x, H);
              g.lineTo(x, y);
              g.stroke();
              g.fillStyle = '#f6f4ea';
              g.beginPath();
              g.ellipse(x, y, 3.2, 4.2, 0, 0, Math.PI * 2);
              g.fill();
            }
          }
          if (levelId === 'tunturi') {
            // Lumikerros varvikon päällä
            g.fillStyle = '#f4f7fa';
            for (let i = 0; i < 4; i++) {
              g.beginPath();
              g.ellipse(W * (0.2 + r() * 0.6), H * (0.3 + r() * 0.3), 5 + r() * 5, 2.5 + r() * 2, 0, 0, Math.PI * 2);
              g.fill();
            }
          }
        })
      );
    }
    return out;
  }

  makeStones() {
    const C = this.C;
    const r = artRng(this.levelId.length * 53 + 9);
    const out = [];
    for (let v = 0; v < 6; v++) {
      const wM = 0.25 + r() * 0.45;
      const hM = wM * (0.55 + r() * 0.3);
      out.push(
        makeSprite(wM, hM, (g, W, H) => {
          const pts = [];
          const k = 7 + Math.floor(r() * 4);
          for (let i = 0; i < k; i++) {
            const a = (i / k) * Math.PI * 2;
            const rr = 0.8 + r() * 0.2;
            pts.push([W / 2 + Math.cos(a) * (W / 2 - 2) * rr, H / 2 + Math.sin(a) * (H / 2 - 2) * rr]);
          }
          const gr = g.createLinearGradient(0, 0, W * 0.4, H);
          gr.addColorStop(0, C.rockLight);
          gr.addColorStop(1, C.rockDark);
          g.fillStyle = gr;
          g.beginPath();
          pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.closePath();
          g.fill();
          g.strokeStyle = 'rgba(0,0,0,0.3)';
          g.lineWidth = 1.2;
          g.stroke();
        })
      );
    }
    return out;
  }

  makeRoots() {
    const r = artRng(this.levelId.length * 71 + 1);
    const out = [];
    for (let v = 0; v < 4; v++) {
      const wM = 0.9 + r() * 0.8;
      const hM = 0.5 + r() * 0.3;
      out.push(
        makeSprite(wM, hM, (g, W, H) => {
          g.lineCap = 'round';
          const branch = (x, y, a, len, w) => {
            if (w < 0.6 || len < 4) return;
            const x2 = x + Math.cos(a) * len;
            const y2 = y + Math.sin(a) * len;
            g.strokeStyle = 'rgba(58,36,18,0.75)';
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(x, y);
            g.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * 8, (y + y2) / 2, x2, y2);
            g.stroke();
            branch(x2, y2, a + (r() - 0.5) * 0.9, len * 0.7, w * 0.7);
            if (r() < 0.6) branch(x2, y2, a + (r() < 0.5 ? -0.7 : 0.7), len * 0.55, w * 0.55);
          };
          branch(W * (0.3 + r() * 0.4), 0, Math.PI / 2 + (r() - 0.5) * 0.8, H * 0.35, 3.2);
        })
      );
    }
    return out;
  }
}

// Täyttää alueen maanpinnasta (pts siirrettynä dy) alaspäin.
function fillBelow(ctx, pts, dy, bottom) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], bottom);
  for (const [x, y] of pts) ctx.lineTo(x, y + dy);
  ctx.lineTo(pts[pts.length - 1][0], bottom);
  ctx.closePath();
  ctx.fill();
}

// Nauha maanpinnan alla: syvyydet d0..d1 (metriä pinnasta).
function fillBand(ctx, pts, d0, d1, wobble) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const w = wobble ? wobble(x) : 0;
    if (i) ctx.lineTo(x, y - d0 + w);
    else ctx.moveTo(x, y - d0 + w);
  });
  for (let i = pts.length - 1; i >= 0; i--) {
    const [x, y] = pts[i];
    ctx.lineTo(x, y - d1 + (wobble ? wobble(x) : 0));
  }
  ctx.closePath();
  ctx.fill();
}

// ---------- Tausta: pilvet ja metsänrajan siluetit (ruutukoordinaatit, ei käännetä) ----------

TerrainArt.prototype.cloud = function (i) {
  this.clouds = this.clouds || [];
  if (!this.clouds[i]) {
    const r = artRng(i * 977 + this.levelId.length);
    const W = 260;
    const H = 110;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const overcast = this.levelId === 'suo';
    g.filter = 'blur(1.5px)';
    const puffs = [];
    const n = 5 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const rad = 18 + Math.sin(t * Math.PI) * (22 + r() * 16);
      puffs.push([30 + t * (W - 60) + (r() - 0.5) * 14, H - 22 - rad * 0.55 - r() * 6, rad]);
    }
    // Varjopuoli alle, valopuoli päälle
    for (const [x, y, rad] of puffs) {
      g.fillStyle = overcast ? '#b7bfbf' : '#d5dee8';
      g.beginPath();
      g.arc(x, y + 5, rad, 0, Math.PI * 2);
      g.fill();
    }
    for (const [x, y, rad] of puffs) {
      g.fillStyle = overcast ? '#e4e8e6' : '#ffffff';
      g.beginPath();
      g.arc(x - 2, y - 3, rad * 0.88, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = 'none';
    // Tasainen pohja
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(0, H - 16, W, 16);
    this.clouds[i] = c;
  }
  return this.clouds[i];
};

// Puun siluetti annetulla värillä (kauempana olevat metsänrajat).
TerrainArt.prototype.silhouette = function (kind, color) {
  this.sils = this.sils || {};
  const key = kind + color;
  if (!this.sils[key]) {
    const W = 40;
    const H = 80;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = color;
    if (kind === 'birch' || kind === 'round') {
      g.fillRect(W / 2 - 1.5, H * 0.5, 3, H * 0.5);
      g.beginPath();
      g.ellipse(W / 2, H * 0.42, W * 0.36, H * 0.36, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      // kuusi/mänty: porrastettu kartio
      g.beginPath();
      g.moveTo(W / 2, 0);
      const tiers = 5;
      for (let t = 1; t <= tiers; t++) {
        const y = (H * 0.92 * t) / tiers;
        const hw = (W * 0.48 * t) / tiers;
        g.lineTo(W / 2 + hw, y);
        g.lineTo(W / 2 + hw * 0.55, y - 2);
      }
      for (let t = tiers; t >= 1; t--) {
        const y = (H * 0.92 * t) / tiers;
        const hw = (W * 0.48 * t) / tiers;
        g.lineTo(W / 2 - hw * 0.55, y - 2);
        g.lineTo(W / 2 - hw, y);
      }
      g.closePath();
      g.fill();
      g.fillRect(W / 2 - 1.5, H * 0.9, 3, H * 0.1);
    }
    this.sils[key] = c;
  }
  return this.sils[key];
};

// ---------- Valaistus ----------

// Pehmeä varjoläiskä (valmiiksi piirretty; WebGL: yksi tekstuuri, venytetty quad).
let SHADOW_BLOB = null;
function shadowBlob() {
  if (!SHADOW_BLOB) {
    const c = makeCanvas(128, 64);
    const g = c.getContext('2d');
    g.translate(64, 32);
    g.scale(1, 0.5);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 62);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.5, 'rgba(0,0,0,0.8)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 62, 0, Math.PI * 2);
    g.fill();
    SHADOW_BLOB = c;
  }
  return SHADOW_BLOB;
}

// Varjo maan pinnalle kohtaan x (maailmakoordinaatit), maan kaltevuuden suuntaisena.
function drawGroundShadow(ctx, terrain, x, width, thick, alpha) {
  if (alpha <= 0.01) return;
  const y = terrain.heightAt(x);
  const a = Math.atan2(terrain.heightAt(x + 0.4) - terrain.heightAt(x - 0.4), 0.8);
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.translate(0, thick * 0.22);
  ctx.drawImage(shadowBlob(), -width / 2, -thick / 2, width, thick);
  ctx.restore();
}

// ---------- Hiukkaset ----------
// Valmiiksi piirretyt hiukkaskuvat värin mukaan (WebGL: yksi atlas, instansoidut quadit).
const PARTICLE_SPRITES = new Map();
function particleSprite(color, soft) {
  const key = color + (soft ? 's' : 'h');
  let c = PARTICLE_SPRITES.get(key);
  if (!c) {
    c = makeCanvas(32, 32);
    const g = c.getContext('2d');
    if (soft) {
      // Pehmeä pöly/savu/lumipuuteri: reunat häipyvät
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, color);
      gr.addColorStop(0.5, color);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.globalAlpha = 1;
      // radialGradientin väri + läpinäkyvyys: piirretään väri ja leikataan alfalla
      g.fillRect(0, 0, 32, 32);
      g.globalCompositeOperation = 'destination-in';
      const a = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      a.addColorStop(0, 'rgba(0,0,0,0.9)');
      a.addColorStop(0.55, 'rgba(0,0,0,0.45)');
      a.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = a;
      g.fillRect(0, 0, 32, 32);
    } else {
      // Kokkare: täysi pallo, varjopuoli alhaalla
      g.fillStyle = color;
      g.beginPath();
      g.arc(16, 16, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.arc(17, 19, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = color;
      g.beginPath();
      g.arc(15, 14, 10, 0, Math.PI * 2);
      g.fill();
    }
    PARTICLE_SPRITES.set(key, c);
  }
  return c;
}
