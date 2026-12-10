// terrain.js — kentät, proseduraalinen maasto, kivikko-osuudet, puut sekä maaston piirto.
// Koordinaatit metreinä, y ylöspäin.

'use strict';

// ---------- Kentät ----------
// waves: maaston aallot, taajuus (rad/m) ja amplitudi alussa (a0) ja vaikeimmillaan (a1).
// rocks: kivikko-osuuksien tiheys ja pituus, null = ei kivikoita.
// drag: hidastava vastus (suo, hiekka).

const LEVELS = {
  maaseutu: {
    name: 'Maaseutu',
    desc: 'Peltoteitä, mäkiä ja kallioisia kivikkoja.',
    unlockCost: 0,
    friction: 0.9,
    drag: 0,
    hardAt: 1600,
    waves: [
      { freq: 0.018, a0: 4.0, a1: 15.0 },
      { freq: 0.045, a0: 2.0, a1: 6.0 },
      { freq: 0.11, a0: 0.6, a1: 2.4 },
      { freq: 0.35, a0: 0.05, a1: 0.4 },
    ],
    rocks: { first: 130, gapMin: 200, gapMax: 340, lenMin: 22, lenMax: 48, scale: 1 },
    pits: { kind: 'mud', first: 420, gapMin: 240, gapMax: 400, lenMin: 9, lenMax: 16, depth: 0.5, depthMax: 1.0, resist: 0.55, water: 0.45 },
    trees: { density: 0.45, kinds: ['pine', 'birch', 'spruce'], snow: false },
    colors: {
      skyTop: '#6fb7e8',
      skyBottom: '#d8eef7',
      sun: 'rgba(255, 244, 200, 0.9)',
      hills: ['#a9c7b4', '#7fa889'],
      dirtTop: '#8a5a32',
      dirtBottom: '#4a2e19',
      top: '#5c9e2f',
      dust: '#a07850',
      topDark: '#447a22',
      rock: '#8d8880',
      rockDark: '#5e5a54',
      rockLight: '#b5b0a6',
    },
  },
  suo: {
    name: 'Suo',
    desc: 'Liukasta ja upottavaa. Pitkät matkat, vähän mäkiä.',
    unlockCost: 1500,
    friction: 0.62,
    drag: 0.18,
    hardAt: 1400,
    waves: [
      { freq: 0.02, a0: 2.0, a1: 7.0 },
      { freq: 0.06, a0: 1.0, a1: 3.0 },
      { freq: 0.2, a0: 0.3, a1: 1.1 },
      { freq: 0.5, a0: 0.05, a1: 0.3 },
    ],
    rocks: { first: 220, gapMin: 350, gapMax: 520, lenMin: 18, lenMax: 32, scale: 0.8 },
    pits: { kind: 'bog', first: 60, gapMin: 80, gapMax: 160, lenMin: 12, lenMax: 26, depth: 0.75, depthMax: 1.35, resist: 0.7, water: 0.2 },
    trees: { density: 0.65, kinds: ['birch', 'pine', 'dead'], snow: false },
    colors: {
      skyTop: '#8fa7b3',
      skyBottom: '#dfe6e3',
      sun: 'rgba(255, 250, 225, 0.6)',
      hills: ['#9aab98', '#6f8a6b'],
      dirtTop: '#4e3b26',
      dirtBottom: '#2a1f14',
      top: '#7a8a3a',
      dust: '#5a4a34',
      topDark: '#55602a',
      rock: '#7b776c',
      rockDark: '#4f4b44',
      rockLight: '#a39e92',
    },
  },
  hiekkakuoppa: {
    name: 'Hiekkakuoppa',
    desc: 'Jyrkkiä hiekkadyynejä. Pito on huono.',
    unlockCost: 3000,
    friction: 0.6,
    drag: 0.08,
    hardAt: 1100,
    waves: [
      { freq: 0.03, a0: 4.0, a1: 13.0 },
      { freq: 0.08, a0: 1.5, a1: 4.5 },
      { freq: 0.16, a0: 0.2, a1: 0.9 },
    ],
    rocks: null,
    pits: { kind: 'sand', first: 150, gapMin: 150, gapMax: 270, lenMin: 11, lenMax: 20, depth: 0.62, depthMax: 1.15, resist: 0.62 },
    trees: { density: 0.18, kinds: ['pine'], snow: false },
    colors: {
      skyTop: '#7fb6dc',
      skyBottom: '#f1e8d2',
      sun: 'rgba(255, 238, 190, 0.95)',
      hills: ['#c9bfa0', '#a99d78'],
      dirtTop: '#d9b77a',
      dirtBottom: '#a8844c',
      top: '#e6c98f',
      dust: '#e8d3a2',
      topDark: '#c9a463',
      rock: '#9a8f7c',
      rockDark: '#6c6354',
      rockLight: '#c2b8a2',
    },
  },
  tunturi: {
    name: 'Tunturi',
    desc: 'Lumisia rinteitä ja paljon kivikkoa. Vaikein.',
    unlockCost: 5000,
    friction: 0.75,
    drag: 0,
    hardAt: 1200,
    waves: [
      { freq: 0.015, a0: 6.0, a1: 19.0 },
      { freq: 0.05, a0: 2.0, a1: 6.5 },
      { freq: 0.12, a0: 0.6, a1: 2.3 },
      { freq: 0.35, a0: 0.1, a1: 0.45 },
    ],
    rocks: { first: 90, gapMin: 120, gapMax: 230, lenMin: 26, lenMax: 60, scale: 1.2 },
    pits: { kind: 'snow', first: 260, gapMin: 220, gapMax: 380, lenMin: 10, lenMax: 20, depth: 0.65, depthMax: 1.15, resist: 0.6, water: 0.35 },
    trees: { density: 0.22, kinds: ['spruce'], snow: true },
    colors: {
      skyTop: '#9cc3e0',
      skyBottom: '#eef4f8',
      sun: 'rgba(255, 255, 240, 0.8)',
      hills: ['#d5dde4', '#a7b5bf'],
      dirtTop: '#7c7468',
      dirtBottom: '#3f3a33',
      top: '#f4f7fa',
      dust: '#ffffff',
      topDark: '#c9d4dc',
      rock: '#858481',
      rockDark: '#55544f',
      rockLight: '#b2b1ab',
    },
  },
};
const LEVEL_ORDER = ['maaseutu', 'suo', 'hiekkakuoppa', 'tunturi'];

const TERRAIN_STEP = 0.25; // metriä pisteiden välillä
const CHUNK_LEN = 40; // metriä per fysiikkapala
const FLAT_START = 15; // tasainen lähtöalue
const KEEP_BEHIND = 60;
const KEEP_AHEAD = 120;
const TREE_CELL = 9;
const ROCK_FRICTION = 1.6; // kumi kalliota vasten pitää hyvin
const STAGE_LEN = 400; // vaiheen pituus (m)
const ROCK_MAX_D = 1.3; // kivikoiden vaikeus kasvaa vielä tämän verran
const PIT_FRICTION = 0.85;
// Yleinen vaikeuskerroin: vaikeus kasvaa nopeammin ja maasto on jyrkempää.
const HARD_RAMP = 0.75; // hardAt kerrotaan tällä (pienempi = nopeammin vaikeaa)
const HILL_BOOST = 0.15; // mäkien lisäkorkeus täydellä vaikeudella

// Upottavat kuopat: mutalammikko, suosilmäke, upottava hiekka, syvä hanki.
const PIT_LOOK = {
  mud: { name: 'Mutakuoppa', fill: '#4a3520', deep: '#2f2214', top: '#7a5c38', shine: 'rgba(255,240,210,0.25)', splash: '#5a4028', surface: 'mud' },
  bog: { name: 'Suosilmäke', fill: '#3d3a22', deep: '#25241a', top: '#6b7444', shine: 'rgba(200,230,210,0.3)', splash: '#4a4528', surface: 'mud' },
  sand: { name: 'Upottava hiekka', fill: '#c9a466', deep: '#a8844c', top: '#e8cc92', shine: 'rgba(255,250,230,0.3)', splash: '#d8b878', surface: 'sand' },
  water: { name: 'Kahlaamo', fill: 'rgba(70,130,175,0.62)', deep: 'rgba(30,70,110,0.85)', top: '#cfe8f7', shine: 'rgba(255,255,255,0.55)', splash: '#a9d3ee', surface: 'mud' },
  snow: { name: 'Syvä hanki', fill: '#e8eef4', deep: '#c5d2de', top: '#ffffff', shine: 'rgba(255,255,255,0.6)', splash: '#ffffff', surface: 'snow' },
};

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministinen satunnaisluku 0..1 kokonaisluvuista (puiden paikat).
function hash01(a, b) {
  let h = Math.imul(a ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

class Terrain {
  constructor(world, levelId, seed) {
    this.world = world;
    this.levelId = levelId;
    this.level = LEVELS[levelId];
    this.seed = seed;
    const rnd = mulberry32(seed);
    // Satunnaistetaan vaiheet ja hieman taajuuksia, jotta jokainen ajo on erilainen.
    this.waves = this.level.waves.map((w) => ({
      freq: w.freq * (0.85 + rnd() * 0.3),
      a0: w.a0,
      a1: w.a1,
      phase: rnd() * Math.PI * 2,
    }));
    this.zoneRng = mulberry32(seed ^ 0x5bd1e995);
    this.zones = [];
    this.nextZoneX = this.level.rocks ? this.level.rocks.first : Infinity;
    this.chunks = new Map(); // indeksi -> body
    this.pitRng = mulberry32(seed ^ 0x1b873593);
    this.pits = [];
    this.nextPitX = this.level.pits ? this.level.pits.first * (0.8 + this.pitRng() * 0.4) : Infinity;

    // Näkymätön seinä lähdön takana, ettei autolla voi peruuttaa reunan yli.
    const wall = world.createBody();
    wall.createFixture(new planck.Edge(planck.Vec2(-8, -50), planck.Vec2(-8, 60)), {
      friction: 0.2,
      userData: 'ground',
    });
  }

  // Vaikeus vaiheittain: jokaisen STAGE_LEN-osuuden ajan tasainen, ja vaiheen
  // lopussa nousee seuraavalle tasolle. Kivikot jatkavat vaikeutumista yli 1:n.
  difficulty(x, cap = 1) {
    const s = Math.max(0, x) / STAGE_LEN;
    const stage = Math.floor(s);
    const ramp = stage + smoothstep(0.82, 1, s - stage);
    return Math.min(cap, 0.08 + (ramp * STAGE_LEN) / (this.level.hardAt * HARD_RAMP));
  }

  // Lisävaikeus vaiheesta 4 alkaen: 0 -> 1 vaiheeseen 8 mennessä.
  extraHard(x) {
    const s = Math.max(0, x) / STAGE_LEN;
    const stage = Math.floor(s);
    const ramp = stage + smoothstep(0.82, 1, s - stage);
    return Math.min(1, Math.max(0, (ramp - 1.5) * 0.2));
  }

  stageAt(x) {
    return Math.floor(Math.max(0, x) / STAGE_LEN);
  }

  // Aaltojen summa ilman kivikkoja.
  baseHeight(x) {
    if (x <= FLAT_START) return 0;
    const t = x - FLAT_START;
    const d = this.difficulty(x);
    const e = this.extraHard(x);
    let h = 0;
    for (const w of this.waves) {
      // Vaiheesta 4 alkaen jyrkemmät mäet ja isommat kumpareet
      const amp = (w.a0 + (w.a1 - w.a0) * d) * (1 + HILL_BOOST * d) * (1 + e * (w.freq > 0.08 ? 0.55 : 0.3));
      h += amp * (Math.sin(t * w.freq + w.phase) - Math.sin(w.phase));
    }
    return h * smoothstep(0, 60, t);
  }

  // ---------- Kivikko-osuudet ----------

  ensureZones(x) {
    while (this.nextZoneX < x + 60) {
      const z = this.makeZone(this.nextZoneX);
      this.zones.push(z);
      const R = this.level.rocks;
      const d = this.difficulty(z.end, ROCK_MAX_D + 0.8 * this.extraHard(z.end));
      const gap = R.gapMin + (R.gapMax - R.gapMin) * this.zoneRng();
      this.nextZoneX = z.end + gap * (1 - 0.3 * d) * 0.85;
    }
  }

  makeZone(start) {
    const r = this.zoneRng;
    const R = this.level.rocks;
    const d = this.difficulty(start, ROCK_MAX_D + 0.8 * this.extraHard(start));
    const len = R.lenMin + (R.lenMax - R.lenMin) * (0.45 * d + 0.55 * r());
    const end = start + len;
    const baseStart = this.baseHeight(start);
    const baseEnd = this.baseHeight(end);

    // Profiili: tasanteita ja jyrkkiä kallioportaita tasoitetun maan päällä.
    const profile = [[start, 0], [start + 4, 0]];
    let x = start + 4;
    let h = 0;
    const maxStep = (0.18 + 0.45 * d) * R.scale;
    while (x < end - 8) {
      const up = h < 0.3 ? true : h > 1.8 ? false : r() < 0.6;
      const dh = Math.min(0.85, 0.12 + r() * maxStep) * (up ? 1 : -1);
      const face = Math.abs(dh) * Math.max(0.28, 0.6 - 0.25 * d) + 0.05;
      x += face;
      h = Math.max(0, h + dh);
      profile.push([x, h]);
      x += Math.max(0.5, 1.4 - 0.6 * d) + r() * 2.0;
      h = Math.max(0, h + (r() - 0.5) * 0.12);
      profile.push([x, h]);
    }
    profile.push([end, 0]);

    // Lohkareet: ellipsin pisteitä (aina kupera), osittain maan sisässä.
    const boulders = [];
    const count = Math.floor(len / Math.max(2.2, 5.5 - 2.5 * d));
    for (let i = 0; i < count; i++) {
      const bx = start + 5 + r() * (len - 10);
      const w = (0.65 + r() * (0.55 + 0.6 * Math.min(d, 1.6))) * R.scale;
      const bh = w * (0.55 + 0.35 * r());
      const rot = (r() - 0.5) * 0.5;
      const n = 7;
      const local = [];
      for (let k = 0; k < n; k++) {
        const ang = ((k + (r() - 0.5) * 0.5) / n) * Math.PI * 2;
        const ex = Math.cos(ang) * w * 0.5;
        const ey = Math.sin(ang) * bh * 0.5;
        local.push([
          ex * Math.cos(rot) - ey * Math.sin(rot),
          ex * Math.sin(rot) + ey * Math.cos(rot),
        ]);
      }
      boulders.push({ x: bx, local, bh, verts: null });
    }

    return {
      start,
      end,
      baseStart,
      baseEnd,
      profile,
      boulders,
      // Vinssipuut: kalliomäntyjä kivikon sisällä ja yksi sen jälkeen.
      anchors: anchorsFor(start, end, r),
    };
  }

  zoneAt(x) {
    this.ensureZones(x);
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (x >= z.end) return null;
      if (x >= z.start) return z;
    }
    return null;
  }

  zonesInRange(x0, x1) {
    this.ensureZones(x1);
    return this.zones.filter((z) => z.end > x0 && z.start < x1);
  }

  profileAt(z, x) {
    const p = z.profile;
    let lo = 0;
    let hi = p.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (p[mid][0] <= x) lo = mid;
      else hi = mid;
    }
    const [x0, y0] = p[lo];
    const [x1, y1] = p[hi];
    if (x1 <= x0) return y1;
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }

  // ---------- Upottavat kuopat ----------

  ensurePits(x) {
    const P = this.level.pits;
    while (this.nextPitX < x + 60) {
      const r = this.pitRng;
      let start = this.nextPitX;
      const d = this.difficulty(start, 1.3) + this.extraHard(start);
      const len = P.lenMin + (P.lenMax - P.lenMin) * (0.4 * Math.min(1, d) + 0.6 * r());
      // Ei kivikon päälle eikä jyrkkään rinteeseen (sieltä ei pääsisi ylös).
      for (let guard = 0; guard < 14; guard++) {
        this.ensureZones(start + len + 20);
        const hit = this.zones.find((z) => z.end > start - 10 && z.start < start + len + 10);
        if (hit) start = hit.end + 14;
        else if (Math.abs(this.baseHeight(start + len) - this.baseHeight(start)) / len > 0.12) start += 9;
        else break;
      }
      const end = start + len;
      // Osa kuopista on vesistöjä: syvempiä, mutta pohja kantaa
      const water = P.water && r() < P.water;
      const depthRaw = (water ? 0.9 + 0.35 * this.extraHard(start) : 1) * Math.min(P.depthMax * 1.15, P.depth + (P.depthMax - P.depth) * Math.min(1, d * 0.8) + 0.2 * this.extraHard(start));
      // Vesistö enintään 1,5 m: snorkkelilla aina läpi
      const depth = water ? Math.min(1.5, depthRaw) : depthRaw;
      const pit = {
        start,
        end,
        depth,
        kind: water ? 'water' : P.kind,
        resist: water ? 0.45 : P.resist,
        baseStart: this.baseHeight(start),
        baseEnd: this.baseHeight(end),
        // Vinssipuu kuopan jälkeen (ja pitkässä kuopassa kelo keskellä)
        anchors: len > 17 ? [start + len * 0.5, end + 4 + r() * 3] : [end + 4 + r() * 3],
      };
      this.pits.push(pit);
      const gap = P.gapMin + (P.gapMax - P.gapMin) * r();
      this.nextPitX = end + gap * (1 - 0.35 * Math.min(1, d)) * (1 - 0.25 * this.extraHard(end)) * 0.85;
    }
  }

  pitAt(x) {
    if (!this.level.pits) return null;
    this.ensurePits(x);
    for (let i = this.pits.length - 1; i >= 0; i--) {
      const p = this.pits[i];
      if (x >= p.end) return null;
      if (x >= p.start) return p;
    }
    return null;
  }

  pitsInRange(x0, x1) {
    if (!this.level.pits) return [];
    this.ensurePits(x1);
    return this.pits.filter((p) => p.end > x0 && p.start < x1);
  }

  // Kuopan pinnan (mudan/lumen) korkeus.
  pitSurface(p, x) {
    return p.baseStart + ((p.baseEnd - p.baseStart) * (x - p.start)) / (p.end - p.start) - 0.1;
  }

  // Ylin kiinteä tai upottava pinta (kolikot, laatikot ym.)
  surfaceAt(x) {
    const p = this.pitAt(x);
    const h = this.heightAt(x);
    return p ? Math.max(h, this.pitSurface(p, x)) : h;
  }

  heightAt(x) {
    let h = this.baseHeight(x);
    const z = this.zoneAt(x);
    if (z) {
      const w = smoothstep(z.start, z.start + 4, x) * (1 - smoothstep(z.end - 4, z.end, x));
      const flat = z.baseStart + ((z.baseEnd - z.baseStart) * (x - z.start)) / (z.end - z.start);
      h += (flat - h) * w + this.profileAt(z, x);
    }
    const p = this.pitAt(x);
    if (p) {
      // Kuoppa: tasoitetaan ja kaivetaan malja, jonka reunat nousevat jyrkästi.
      const u = (x - p.start) / (p.end - p.start);
      const flat = p.baseStart + (p.baseEnd - p.baseStart) * u;
      const w = smoothstep(0, 0.12, u) * (1 - smoothstep(0.88, 1, u));
      const bowl = smoothstep(0.02, 0.3, u) * (1 - smoothstep(0.7, 0.98, u));
      h += (flat - h) * w - p.depth * bowl;
    }
    return h;
  }

  isRocky(x) {
    return this.zoneAt(x) !== null;
  }

  isPit(x) {
    return this.pitAt(x) !== null;
  }

  // Maaston pisteet välillä [x0, x1]: tasavälinen ruudukko + kallioportaiden kulmat.
  points(x0, x1) {
    const xs = [];
    const g0 = Math.ceil(x0 / TERRAIN_STEP) * TERRAIN_STEP;
    xs.push(x0);
    for (let x = g0; x < x1; x += TERRAIN_STEP) xs.push(x);
    xs.push(x1);
    for (const z of this.zonesInRange(x0, x1)) {
      for (const [px] of z.profile) if (px > x0 && px < x1) xs.push(px);
    }
    xs.sort((a, b) => a - b);
    const pts = [];
    let last = -Infinity;
    for (const x of xs) {
      if (x - last < 0.03) continue;
      pts.push([x, this.heightAt(x)]);
      last = x;
    }
    return pts;
  }

  // ---------- Fysiikkapalat ----------

  update(carX) {
    const first = Math.floor((carX - KEEP_BEHIND) / CHUNK_LEN);
    const last = Math.floor((carX + KEEP_AHEAD) / CHUNK_LEN);
    for (let i = Math.max(first, -1); i <= last; i++) {
      if (!this.chunks.has(i)) this.chunks.set(i, this.createChunk(i));
    }
    for (const [i, body] of this.chunks) {
      if (i < first - 1 || i > last + 1) {
        this.world.destroyBody(body);
        this.chunks.delete(i);
      }
    }
  }

  createChunk(index) {
    const x0 = index * CHUNK_LEN;
    const x1 = x0 + CHUNK_LEN;
    const zones = this.zonesInRange(x0, x1);
    // Pala jaetaan osiin kivikoiden rajoilla, jotta kalliolle saadaan oma (suurempi) kitka.
    const cuts = [x0];
    for (const z of [...zones, ...this.pitsInRange(x0, x1)]) {
      if (z.start > x0 && z.start < x1) cuts.push(z.start);
      if (z.end > x0 && z.end < x1) cuts.push(z.end);
    }
    cuts.push(x1);
    cuts.sort((a, b) => a - b);
    const body = this.world.createBody();
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i];
      const b = cuts[i + 1];
      if (b - a < 0.05) continue;
      const pts = this.points(a, b);
      if (pts.length < 2) continue;
      const chain = new planck.Chain(pts.map(([x, y]) => planck.Vec2(x, y)), false);
      // "Haamupisteet" naapureista, ettei pyörä nytkähdä saumoissa.
      const px = a - TERRAIN_STEP;
      const nx = b + TERRAIN_STEP;
      chain.setPrevVertex(planck.Vec2(px, this.heightAt(px)));
      chain.setNextVertex(planck.Vec2(nx, this.heightAt(nx)));
      const rocky = this.isRocky((a + b) / 2);
      const pit = this.isPit((a + b) / 2);
      body.createFixture(chain, {
        friction: rocky ? ROCK_FRICTION : pit ? PIT_FRICTION : this.level.friction,
        userData: 'ground',
      });
    }

    for (const z of zones) {
      for (const b of z.boulders) {
        if (b.x < x0 || b.x >= x1) continue;
        const gy = this.heightAt(b.x) - b.bh * 0.15;
        b.verts = b.local.map(([lx, ly]) => [b.x + lx, gy + ly]);
        body.createFixture(new planck.Polygon(b.verts.map(([x, y]) => planck.Vec2(x, y))), {
          friction: ROCK_FRICTION,
          userData: 'ground',
        });
      }
    }
    return body;
  }

  // ---------- Puut (koriste + vinssin kiinnityspisteet) ----------

  treesInRange(x0, x1) {
    const T = this.level.trees;
    const out = [];
    for (let i = Math.floor(x0 / TREE_CELL) - 1; i <= Math.floor(x1 / TREE_CELL) + 1; i++) {
      if (hash01(i, this.seed) > T.density) continue;
      const x = i * TREE_CELL + hash01(i, this.seed + 1) * (TREE_CELL - 2);
      if (x < 10 || x < x0 - 4 || x > x1 + 4 || this.isRocky(x) || this.isPit(x)) continue;
      const kind = T.kinds[Math.floor(hash01(i, this.seed + 2) * T.kinds.length)];
      out.push({ x, kind, h: 4 + hash01(i, this.seed + 3) * 3 });
    }
    for (const z of this.zonesInRange(x0 - 10, x1 + 10)) {
      for (const ax of z.anchors) out.push({ x: ax, kind: 'pine', h: 5.5, anchor: true });
    }
    for (const p of this.pitsInRange(x0 - 10, x1 + 10)) {
      for (const ax of p.anchors) {
        const inPit = ax < p.end;
        out.push({ x: ax, kind: inPit ? 'dead' : 'pine', h: inPit ? 4.5 : 5.5, anchor: true });
      }
    }
    return out;
  }

  // Lähin puu edessä vinssiä varten.
  winchAnchor(carX, range) {
    let best = null;
    for (const t of this.treesInRange(carX + 1.5, carX + range)) {
      if (t.x < carX + 1.5 || t.x > carX + range) continue;
      if (!best || t.x < best.x) best = t;
    }
    if (!best) return null;
    return { x: best.x, y: this.heightAt(best.x) + 0.8 };
  }

  // ---------- Piirto ----------

  // Taivas, pilvet ja parallaksikerrokset. Piirretään ruutukoordinaateissa.
  // Kerrokset kaukaa lähelle; jokaisen alaosaan ilmaperspektiivin usva.
  drawBackground(ctx, w, h, camX, camY, ppm, time = 0) {
    const C = this.level.colors;
    const id = this.levelId;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, C.skyTop);
    sky.addColorStop(1, C.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    this.drawSky(ctx, w, h, time);

    const art = typeof TerrainArt !== 'undefined' ? TerrainArt.get(id) : null;
    if (!art) {
      this.drawHillLayer(ctx, w, h, camX, camY, ppm, 0.15, C.hills[0], 0.55, 0.004, 90);
      this.drawHillLayer(ctx, w, h, camX, camY, ppm, 0.35, C.hills[1], 0.68, 0.009, 50);
      return;
    }
    const sc = Math.min(1.4, Math.max(0.6, h / 640));
    this.drawClouds(ctx, art, w, h, camX, ppm, time, 0.015, 3, 0.45 * sc, 0, id === 'suo' ? 0.75 : 0.55);
    const far = mixHex(C.hills[0], C.skyBottom, 0.45);
    const tunturi = id === 'tunturi';
    const dunes = id === 'hiekkakuoppa';
    this.drawRidge(ctx, art, w, h, camX, camY, ppm, {
      factor: 0.06, color: far, base: dunes ? 0.56 : 0.5, freq: 0.0021, amp: (dunes ? 70 : tunturi ? 150 : 110) * sc,
      sharp: tunturi ? 0.8 : 0.25, snow: tunturi, haze: 0.45, seed: 1,
    });
    this.drawClouds(ctx, art, w, h, camX, ppm, time, 0.04, 7, 0.65 * sc, 1, id === 'suo' ? 0.8 : 0.7);
    this.drawRidge(ctx, art, w, h, camX, camY, ppm, {
      factor: 0.15, color: C.hills[0], base: 0.57, freq: 0.004, amp: 90 * sc, sharp: tunturi ? 0.5 : 0, snow: tunturi,
      trees: 14 * sc, haze: 0.35, seed: 2,
    });
    this.drawRidge(ctx, art, w, h, camX, camY, ppm, {
      factor: 0.35, color: C.hills[1], base: 0.68, freq: 0.009, amp: 50 * sc, sharp: 0, trees: 26 * sc, haze: 0.22, seed: 3,
    });
  }

  // Aurinko laskee vaiheiden edetessä: hehku, iltarusko horisontissa, yöllä kuu ja tähdet.
  drawSky(ctx, w, h, time) {
    const C = this.level.colors;
    const L = this.light || { warm: 0, night: 0, sun: 0 };
    const sun = L.sun;
    const nightK = L.night / 0.58;
    const R = Math.min(w, h) * 0.06;
    const sx = w * (0.8 - sun * 0.08);
    const sy = h * (0.18 + sun * 0.52);
    // Iltarusko horisontissa
    if (sun > 0.25) {
      const k = Math.min(1, (sun - 0.25) / 0.5) * (1 - nightK * 0.7);
      const g = ctx.createLinearGradient(0, h * 0.25, 0, h * 0.75);
      g.addColorStop(0, 'rgba(255,150,80,0)');
      g.addColorStop(1, `rgba(255,140,70,${0.45 * k})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.25, w, h * 0.75);
    }
    // Tähdet (yöpimennys himmentää niitä myöhemmin, joten piirretään kirkkaina)
    if (nightK > 0.2) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, (nightK - 0.2) * 1.6)})`;
      for (let i = 0; i < 90; i++) {
        const x = hash01(i, 901) * w;
        const y = hash01(i, 902) * h * 0.5;
        const tw = 0.6 + 0.4 * Math.sin(time * 2 + i);
        const s = (hash01(i, 903) < 0.15 ? 2.2 : 1.3) * tw;
        ctx.fillRect(x, y, s, s);
      }
      const mx = w * 0.22;
      const my = h * 0.16;
      const halo = ctx.createRadialGradient(mx, my, 0, mx, my, R * 4);
      halo.addColorStop(0, `rgba(220,230,255,${0.35 * nightK})`);
      halo.addColorStop(1, 'rgba(220,230,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(mx - R * 4, my - R * 4, R * 8, R * 8);
      ctx.fillStyle = `rgba(245,245,230,${nightK})`;
      ctx.beginPath();
      ctx.arc(mx, my, R * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
    // Auringon hehku ja kiekko (ilta: punertuu ja suurenee)
    const warmCol = sun > 0.4 ? [255, 170 - (sun - 0.4) * 90, 90 - (sun - 0.4) * 60] : [255, 236, 170];
    const col = warmCol.map(Math.round).join(',');
    const halo = ctx.createRadialGradient(sx, sy, R * 0.8, sx, sy, R * (5 + sun * 3));
    halo.addColorStop(0, `rgba(${col},${0.45 * (1 - nightK)})`);
    halo.addColorStop(0.35, `rgba(${col},${0.14 * (1 - nightK)})`);
    halo.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(sx - R * 8, sy - R * 8, R * 16, R * 16);
    ctx.fillStyle = sun > 0.4 ? `rgba(${col},0.95)` : C.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, R * (1 + sun * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }

  drawClouds(ctx, art, w, h, camX, ppm, time, factor, speed, scale, layer, alpha) {
    const cell = 340 * scale;
    const off = camX * ppm * factor + time * speed;
    const seed = this.seed + 100 + layer * 17;
    ctx.globalAlpha = alpha;
    for (let i = Math.floor(off / cell) - 1; i <= Math.floor((off + w) / cell) + 1; i++) {
      if (hash01(i, seed) > (this.levelId === 'suo' ? 0.6 : 0.38)) continue;
      const img = art.cloud(Math.floor(hash01(i, seed + 1) * 4));
      const s = scale * (0.6 + hash01(i, seed + 2) * 0.7);
      const x = i * cell + hash01(i, seed + 3) * cell * 0.5 - off;
      const y = h * (0.03 + hash01(i, seed + 4) * (layer ? 0.3 : 0.2)) + (layer ? 20 : 0);
      ctx.drawImage(img, x, y, img.width * s, img.height * s);
    }
    ctx.globalAlpha = 1;
  }

  // Yksi parallaksiharjanne. Valmiiksi piirretyt laatat (512 px) siirretään ruudulla:
  // sama malli kuin WebGL:ssä (tekstuuri per laatta, liikutetaan vain quadia).
  drawRidge(ctx, art, w, h, camX, camY, ppm, o) {
    const TW = 512;
    const offset = camX * ppm * o.factor;
    const yShift = Math.round(camY * ppm * o.factor * 0.3);
    const cache = (this.ridgeTiles = this.ridgeTiles || new Map());
    const pad = Math.ceil(h * 0.5);
    for (let t = Math.floor(offset / TW); t <= Math.floor((offset + w) / TW); t++) {
      const key = `${o.seed}:${t}:${w}:${h}`;
      let tile = cache.get(key);
      if (!tile) {
        tile = makeCanvas(TW, h + pad);
        this.paintRidge(tile.getContext('2d'), art, TW, h, t * TW, o);
        cache.set(key, tile);
        if (cache.size > 40) cache.delete(cache.keys().next().value);
      }
      ctx.drawImage(tile, Math.round(t * TW - offset), yShift);
    }
    if (yShift < -pad) {
      ctx.fillStyle = rgba(this.level.colors.skyBottom, 1);
      ctx.fillRect(0, h + pad + yShift, w, -pad - yShift);
    }
  }

  paintRidge(ctx, art, w, h, offset, o) {
    const yShift = 0;
    const yAt = (u) => {
      const f = o.freq;
      const smooth = Math.sin(u * f) * 0.6 + Math.sin(u * f * 2.3 + 1.7 + o.seed) * 0.4;
      const peaks = 1 - Math.abs(Math.sin(u * f * 1.3 + o.seed)) * 2;
      return h * o.base + yShift - o.amp * (smooth * (1 - o.sharp) + peaks * o.sharp + Math.sin(u * f * 9 + o.seed) * 0.04);
    };
    ctx.beginPath();
    ctx.moveTo(0, yAt(offset));
    for (let sx = 0; sx <= w + 8; sx += 8) ctx.lineTo(sx, yAt(sx + offset));
    ctx.lineTo(w, h * 2);
    ctx.lineTo(0, h * 2);
    ctx.closePath();
    ctx.fillStyle = o.color;
    ctx.fill();
    if (o.snow) {
      ctx.save();
      ctx.clip();
      const capY = h * o.base + yShift - o.amp * 0.35;
      const g = ctx.createLinearGradient(0, capY - o.amp, 0, capY + 12);
      g.addColorStop(0, 'rgba(250,252,255,0.95)');
      g.addColorStop(0.8, 'rgba(250,252,255,0.8)');
      g.addColorStop(1, 'rgba(250,252,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, capY - o.amp * 1.5, w, o.amp * 1.5 + 12);
      ctx.restore();
    }
    if (o.trees) {
      const T = this.level.trees;
      const cell = o.trees * 2.2;
      const silCol = mixHex(o.color, '#1c2a22', o.factor > 0.2 ? 0.28 : 0.16);
      for (let i = Math.floor(offset / cell) - 1; i <= Math.floor((offset + w) / cell) + 1; i++) {
        // Metsiköt: tiheys vaihtelee aaltona, jotta syntyy aukeita ja metsänrajoja.
        const grove = 0.5 + 0.5 * Math.sin(i * 0.23 + o.seed * 3);
        if (hash01(i, this.seed + o.seed * 13) > T.density * (0.4 + grove * 1.1)) continue;
        const u = i * cell + hash01(i, this.seed + o.seed * 13 + 1) * cell;
        const y = yAt(u);
        if (o.snow && y < h * o.base + yShift - o.amp * 0.3) continue; // puuraja
        const k = T.kinds[Math.floor(hash01(i, this.seed + o.seed * 13 + 2) * T.kinds.length)];
        const img = art.silhouette(k === 'birch' ? 'round' : 'spruce', silCol);
        const th = o.trees * (0.7 + hash01(i, this.seed + o.seed * 13 + 3) * 0.6);
        ctx.drawImage(img, u - offset - th / 4, y - th * 0.92, th / 2, th);
      }
    }
    // Usva harjanteen juurella
    const top = h * o.base + yShift - o.amp * 0.2;
    const g = ctx.createLinearGradient(0, top, 0, top + h * 0.3);
    g.addColorStop(0, rgba(this.level.colors.skyBottom, 0));
    g.addColorStop(1, rgba(this.level.colors.skyBottom, o.haze));
    ctx.fillStyle = g;
    ctx.fillRect(0, top, w, h * 0.3);
    ctx.fillStyle = rgba(this.level.colors.skyBottom, o.haze);
    ctx.fillRect(0, top + h * 0.3, w, h * 2);
  }

  drawHillLayer(ctx, w, h, camX, camY, ppm, factor, color, baseFrac, freq, amp) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    const offset = camX * ppm * factor;
    const yShift = camY * ppm * factor * 0.3;
    for (let sx = 0; sx <= w + 10; sx += 10) {
      const u = sx + offset;
      const y =
        h * baseFrac +
        yShift -
        amp * (Math.sin(u * freq) * 0.6 + Math.sin(u * freq * 2.3 + 1.7) * 0.4);
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  drawTrees(ctx, xMin, xMax) {
    const snow = this.level.trees.snow;
    for (const t of this.treesInRange(xMin - 3, xMax + 3)) {
      const y = this.heightAt(t.x);
      if (typeof drawGroundShadow !== 'undefined') {
        const L = this.light || { night: 0, sun: 0 };
        drawGroundShadow(ctx, this, t.x - 0.3 - L.sun * 1.6, 1.6 + L.sun * 3, 0.35, 0.3 * (1 - L.night / 0.58));
      }
      drawTree(ctx, t.x, y, t.h, t.kind, snow, t.anchor);
    }
  }

  // Maaperä: tekstuuri, kerrokset, rinteiden varjostus, kivet ja juuret (art.js).
  drawSoil(ctx, art, pts, bottom, xMin, xMax, zones, inPit) {
    const C = this.level.colors;
    const id = this.levelId;
    ctx.fillStyle = art.pattern(ctx, art.soil, SOIL_TILE_M);
    fillBelow(ctx, pts, 0, bottom);

    // Humuskerros pinnassa ja vaalea savijuova syvemmällä (seuraavat pinnan muotoa).
    const seed = this.seed;
    const wob = (x) => Math.sin(x * 0.21 + seed) * 0.18 + Math.sin(x * 0.67 + seed * 0.3) * 0.07;
    if (id !== 'hiekkakuoppa') {
      ctx.fillStyle = id === 'tunturi' ? 'rgba(40,36,30,0.18)' : 'rgba(30,18,8,0.22)';
      fillBand(ctx, pts, 0, 0.45, (x) => wob(x * 1.7) * 0.35);
    }
    ctx.fillStyle = id === 'hiekkakuoppa' ? 'rgba(255,240,205,0.22)' : id === 'tunturi' ? 'rgba(190,182,168,0.2)' : 'rgba(196,150,96,0.2)';
    fillBand(ctx, pts, 1.15, 1.45, wob);
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    fillBand(ctx, pts, 1.45, 1.55, wob);
    if (id === 'hiekkakuoppa') {
      ctx.fillStyle = 'rgba(120,90,40,0.12)';
      fillBand(ctx, pts, 2.3, 2.6, (x) => wob(x + 40) * 0.6);
    }

    // Syvyys tummenee portaittain (pehmeä, pinnan muotoinen liukuma).
    ctx.fillStyle = rgba(C.dirtBottom, 0.16);
    for (const d of [0.9, 1.8, 2.8, 3.9, 5.2]) fillBelow(ctx, pts, -d, bottom);

    // Rinteiden valo: aurinko oikealla ylhäällä. Kvantisoidut tasot -> vähän täyttökutsuja.
    const buckets = new Map();
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const dot = (-dy * SUN_DIR[0] + dx * SUN_DIR[1]) / len;
      const q = Math.max(-4, Math.min(4, Math.round((dot - SUN_DIR[1]) * 14)));
      if (q === 0) continue;
      if (!buckets.has(q)) buckets.set(q, []);
      buckets.get(q).push(i);
    }
    for (const [q, idx] of buckets) {
      const a = Math.abs(q) * (q > 0 ? 0.035 : 0.045);
      for (const [d0, d1, f] of [[0, 0.35, 1], [0.35, 0.9, 0.5]]) {
        ctx.fillStyle = q > 0 ? `rgba(255,236,190,${a * f})` : `rgba(20,12,30,${a * f})`;
        ctx.beginPath();
        for (const i of idx) {
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          ctx.moveTo(x0, y0 - d0);
          ctx.lineTo(x1, y1 - d0);
          ctx.lineTo(x1, y1 - d1);
          ctx.lineTo(x0, y0 - d1);
          ctx.closePath();
        }
        ctx.fill();
      }
    }

    // Kivet maan sisällä (paikat hajautuksesta -> pysyvät paikoillaan).
    const inRock = (x) => zones.some((z) => x >= z.start + 1 && x <= z.end - 1);
    const SC = 1.4;
    for (let k = Math.floor((xMin - 1) / SC); k <= Math.ceil((xMax + 1) / SC); k++) {
      if (hash01(k, seed + 31) < 0.4) continue;
      const x = k * SC + hash01(k, seed + 32) * SC;
      const depth = 0.55 + hash01(k, seed + 33) * 3.2;
      if (inPit(x, 0.8) || (depth < 1.7 && inRock(x))) continue;
      const s = art.stones[Math.floor(hash01(k, seed + 34) * art.stones.length)];
      const sc = 0.7 + hash01(k, seed + 35) * 0.6;
      const y = this.heightAt(x) - depth;
      ctx.drawImage(s.img, x - (s.w * sc) / 2, y - (s.h * sc) / 2, s.w * sc, s.h * sc);
    }
    // Juuret pinnan alla
    if (art.roots.length) {
      const RC = 2.4;
      for (let k = Math.floor((xMin - 2) / RC); k <= Math.ceil((xMax + 2) / RC); k++) {
        if (hash01(k, seed + 41) > (id === 'suo' ? 0.3 : 0.4)) continue;
        const x = k * RC + hash01(k, seed + 42) * RC;
        if (inPit(x, 1) || inRock(x)) continue;
        const r = art.roots[Math.floor(hash01(k, seed + 43) * art.roots.length)];
        const top = this.heightAt(x) - 0.12;
        ctx.drawImage(r.img, x - r.w / 2, top - r.h, r.w, r.h);
      }
    }
  }

  // Ruohotupsut, varvut ja lumikasat pinnalla.
  drawTufts(ctx, art, xMin, xMax, inZone, inPit) {
    const density = { maaseutu: 0.85, suo: 0.8, hiekkakuoppa: 0.22, tunturi: 0.4 }[this.levelId] ?? 0.5;
    const TC = 0.45;
    const seed = this.seed;
    for (let k = Math.floor((xMin - 1) / TC); k <= Math.ceil((xMax + 1) / TC); k++) {
      if (hash01(k, seed + 51) > density) continue;
      const x = k * TC + hash01(k, seed + 52) * TC;
      if (inZone(x) || inPit(x, 0.4)) continue;
      const t = art.tufts[Math.floor(hash01(k, seed + 53) * art.tufts.length)];
      const sc = 0.75 + hash01(k, seed + 54) * 0.55;
      const w = t.w * sc;
      const h = t.h * sc;
      ctx.drawImage(t.img, x - w / 2, this.heightAt(x) - 0.07, w, h);
    }
  }

  // Maa, pinta ja kivikot maailmakoordinaateissa (konteksti valmiiksi muunnettu).
  draw(ctx, xMin, xMax, yMin) {
    const C = this.level.colors;
    const pts = this.points(xMin - 1, xMax + 1);
    const bottom = yMin - 5;

    const art = typeof TerrainArt !== 'undefined' ? TerrainArt.get(this.levelId) : null;
    const zones = this.zonesInRange(xMin - 1, xMax + 1);
    const pitsHere = this.pitsInRange(xMin - 1, xMax + 1);
    const inZone = (x) =>
      zones.some((z) => x >= z.start + 1.5 && x <= z.end - 1.5) || pitsHere.some((p) => x > p.start + 0.6 && x < p.end - 0.6);
    const inPit = (x, m) => pitsHere.some((p) => x > p.start - m && x < p.end + m);

    if (art) {
      this.drawSoil(ctx, art, pts, bottom, xMin, xMax, zones, inPit);
    } else {
      const dirt = ctx.createLinearGradient(0, pts[0][1], 0, bottom);
      dirt.addColorStop(0, C.dirtTop);
      dirt.addColorStop(1, C.dirtBottom);
      ctx.fillStyle = dirt;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], bottom);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.lineTo(pts[pts.length - 1][0], bottom);
      ctx.closePath();
      ctx.fill();
    }

    // Kivikoiden kalliopinta: harmaa vyöhyke pinnan alla.
    for (const z of zones) {
      const zp = pts.filter(([x]) => x >= z.start + 1.5 && x <= z.end - 1.5);
      if (zp.length < 2) continue;
      ctx.fillStyle = art ? art.pattern(ctx, art.rock, ROCK_TILE_M) : C.rock;
      ctx.beginPath();
      zp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let i = zp.length - 1; i >= 0; i--) ctx.lineTo(zp[i][0], zp[i][1] - 1.4);
      ctx.closePath();
      ctx.fill();
      // Halkeamia
      ctx.strokeStyle = C.rockDark;
      ctx.lineWidth = 0.04;
      // Halkeamat kiinteissä maailman kohdissa, jotta ne eivät liiku kameran mukana.
      ctx.beginPath();
      const c0 = Math.max(z.start + 2, Math.floor(xMin / 1.6) * 1.6);
      const c1 = Math.min(z.end - 2, xMax + 1);
      for (let cx = c0; cx < c1; cx += 1.6) {
        const k = Math.round(cx / 1.6);
        const x = cx + hash01(k, this.seed + 7) * 0.9;
        const y = this.heightAt(x);
        const len = 0.35 + hash01(k, this.seed + 8) * 0.6;
        const tilt = (hash01(k, this.seed + 9) - 0.5) * 0.5;
        ctx.moveTo(x, y - 0.08);
        ctx.lineTo(x + tilt, y - len);
      }
      ctx.stroke();
      ctx.strokeStyle = C.rockLight;
      ctx.lineWidth = 0.08;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      zp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }

    // Pintakerros (ruoho/lumi/hiekka) kivikoiden ulkopuolella.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const strokeSurface = (color, width, dy) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let pen = false;
      for (const [x, y] of pts) {
        if (inZone(x)) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(x, y + dy);
        else ctx.moveTo(x, y + dy);
        pen = true;
      }
      ctx.stroke();
    };
    strokeSurface(C.topDark, 0.55, -0.12);
    strokeSurface(C.top, 0.3, 0);
    if (art) this.drawTufts(ctx, art, xMin, xMax, inZone, inPit);

    // Lohkareet
    for (const z of zones) {
      for (const b of z.boulders) {
        if (b.x < xMin - 2 || b.x > xMax + 2) continue;
        if (!b.verts) {
          const gy = this.heightAt(b.x) - b.bh * 0.15;
          b.verts = b.local.map(([lx, ly]) => [b.x + lx, gy + ly]);
        }
        const top = Math.max(...b.verts.map((v) => v[1]));
        const g = ctx.createLinearGradient(0, top, 0, top - b.bh);
        g.addColorStop(0, C.rockLight);
        g.addColorStop(1, C.rockDark);
        ctx.fillStyle = g;
        ctx.beginPath();
        b.verts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 0.03;
        ctx.stroke();
      }
    }
  }

  // Kuopan täyte (muta/hiekka/lumi) piirretään auton PÄÄLLE, jotta auto näyttää uppoavan.
  drawPits(ctx, xMin, xMax, time) {
    for (const p of this.pitsInRange(xMin - 1, xMax + 1)) {
      const L = PIT_LOOK[p.kind];
      const x0 = Math.max(p.start, xMin - 1);
      const x1 = Math.min(p.end, xMax + 1);
      const top = [];
      const bot = [];
      for (let x = x0; x <= x1 + 1e-6; x += 0.2) {
        const g = this.heightAt(x);
        const s = this.pitSurface(p, x);
        // Pieni aaltoilu pinnassa (paitsi lumessa)
        const wave = p.kind === 'snow' || p.kind === 'sand' ? 0 : Math.sin(x * 2.1 + time * 1.6) * (p.kind === 'water' ? 0.04 : 0.015);
        top.push([x, Math.max(g, s + wave)]);
        bot.push([x, g - 0.05]);
      }
      if (top.length < 2) continue;
      const ys = top.map((q) => q[1]);
      const yTop = Math.max(...ys);
      const g = ctx.createLinearGradient(0, yTop, 0, yTop - p.depth - 0.3);
      g.addColorStop(0, L.fill);
      g.addColorStop(1, L.deep);
      ctx.globalAlpha = p.kind === 'snow' ? 0.96 : p.kind === 'water' ? 1 : 0.93;
      ctx.fillStyle = g;
      ctx.beginPath();
      top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      // Pintakerros ja kiilto
      ctx.strokeStyle = L.top;
      ctx.lineWidth = 0.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.strokeStyle = L.shine;
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      for (let x = Math.ceil(x0 / 1.7) * 1.7; x < x1 - 0.6; x += 1.7) {
        const k = Math.round(x / 1.7);
        const xx = x + hash01(k, this.seed + 11) * 0.8;
        const s = this.pitSurface(p, xx);
        if (s < this.heightAt(xx) + 0.05) continue;
        ctx.moveTo(xx, s - 0.06);
        ctx.lineTo(xx + 0.35 + hash01(k, this.seed + 12) * 0.4, s - 0.06);
      }
      ctx.stroke();
      // Kuplat suossa ja mudassa
      if (p.kind === 'bog' || p.kind === 'mud') {
        for (let k = 0; k < 3; k++) {
          const ph = (time * 0.6 + k * 0.37 + hash01(k, Math.floor(p.start)) * 3) % 1;
          const bx = p.start + (p.end - p.start) * (0.2 + 0.6 * hash01(k + 5, Math.floor(p.start)));
          const s = this.pitSurface(p, bx);
          if (s < this.heightAt(bx) + 0.1) continue;
          ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - ph)})`;
          ctx.lineWidth = 0.02;
          ctx.beginPath();
          ctx.arc(bx, s, 0.04 + ph * 0.1, 0, Math.PI);
          ctx.stroke();
        }
      }
    }
  }
}

function anchorsFor(start, end, r) {
  const out = [];
  for (let x = start + 12 + r() * 4; x < end - 4; x += 12 + r() * 5) out.push(x);
  out.push(end + 3 + r() * 3);
  return out;
}

function drawTree(ctx, x, y, h, kind, snow, anchor) {
  if (kind === 'birch') {
    ctx.fillStyle = '#eeeae0';
    ctx.fillRect(x - 0.12, y - 0.3, 0.24, h * 0.75);
    ctx.fillStyle = '#333';
    for (let k = 0; k < 5; k++) ctx.fillRect(x - 0.12, y + 0.4 + k * h * 0.13, 0.12, 0.06);
    ctx.fillStyle = '#7fae4a';
    for (const [dx, dy, r] of [[0, 0.8, 0.32], [-0.25, 0.62, 0.22], [0.28, 0.6, 0.24]]) {
      ctx.beginPath();
      ctx.arc(x + dx * h * 0.5, y + h * dy, h * r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (kind === 'dead') {
    ctx.strokeStyle = '#5a4a3a';
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(x, y - 0.3);
    ctx.lineTo(x, y + h * 0.8);
    ctx.moveTo(x, y + h * 0.45);
    ctx.lineTo(x + 0.6, y + h * 0.65);
    ctx.moveTo(x, y + h * 0.6);
    ctx.lineTo(x - 0.5, y + h * 0.75);
    ctx.stroke();
    return;
  }
  // Mänty/kuusi
  ctx.fillStyle = '#5b4030';
  ctx.fillRect(x - 0.14, y - 0.3, 0.28, h * (kind === 'pine' ? 0.6 : 0.4));
  const layers = kind === 'pine' ? 2 : 4;
  const base = kind === 'pine' ? h * 0.45 : h * 0.15;
  for (let k = 0; k < layers; k++) {
    const t = k / layers;
    const ly = y + base + (h - base) * t * 0.85;
    const half = (kind === 'pine' ? 1.0 : 1.3) * (1 - t * 0.7);
    ctx.fillStyle = kind === 'pine' ? '#3f6b35' : '#2f5a35';
    ctx.beginPath();
    ctx.moveTo(x - half, ly);
    ctx.lineTo(x + half, ly);
    ctx.lineTo(x, ly + (h - base) * (kind === 'pine' ? 0.6 : 0.45));
    ctx.closePath();
    ctx.fill();
    if (snow) {
      ctx.fillStyle = '#f4f7fa';
      ctx.beginPath();
      ctx.moveTo(x - half * 0.45, ly + (h - base) * 0.25);
      ctx.lineTo(x + half * 0.45, ly + (h - base) * 0.25);
      ctx.lineTo(x, ly + (h - base) * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (anchor) {
    // Puunsuojaliina vinssiä varten
    ctx.fillStyle = '#e0a020';
    ctx.fillRect(x - 0.17, y + 0.6, 0.34, 0.25);
  }
}
