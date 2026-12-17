// game.js — pelisilmukka, syöte, kamera, HUD, polttoaine, kaatumisen tunnistus ja valikot.

'use strict';

const DT = 1 / 60;
const SPAWN_X = 2;
const LEVEL_SURFACE = { maaseutu: 'grass', suo: 'mud', hiekkakuoppa: 'sand', tunturi: 'snow' };
const UPSIDE_DOWN_LIMIT = 1.5; // sekuntia katollaan ennen game overia

const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d');
const worldCtx = ctx;
// WebGL-jälkikäsittely (post.js): maailma -> GL-kangas, käyttöliittymä omalle kankaalleen.
let post = null;
let hudCanvas = null;
let hudCtx = null;
let DPR = 1;
let postOn = localStorage.getItem('maastoajo.gl') !== '0';
function initPost() {
  if (typeof PostFX === 'undefined') return;
  post = PostFX.create(canvas);
  if (!post) return;
  hudCanvas = document.createElement('canvas');
  hudCanvas.id = 'hud';
  for (const c of [post.canvas, hudCanvas]) {
    c.style.position = 'fixed';
    c.style.left = '0';
    c.style.top = '0';
    c.style.pointerEvents = 'none';
  }
  canvas.after(post.canvas, hudCanvas);
  hudCtx = hudCanvas.getContext('2d');
  applyPostMode();
}
function applyPostMode() {
  if (!post) return;
  const on = postOn;
  canvas.style.visibility = on ? 'hidden' : 'visible';
  post.canvas.style.display = on ? 'block' : 'none';
  hudCanvas.style.display = on ? 'block' : 'none';
}
function postParams() {
  const { night, sun } = dayPhase();
  const nk = night / 0.58;
  const ev = Math.max(0, Math.min(1, (sun - 0.3) / 0.5)) * (1 - nk);
  const tint = [1 + 0.1 * ev - 0.12 * nk, 1 - 0.03 * ev - 0.05 * nk, 1 - 0.14 * ev + 0.14 * nk];
  return {
    bloom: 0.2 + nk * 0.7 + ev * 0.25,
    threshold: 0.9 - nk * 0.4 - ev * 0.08,
    tint,
    tintK: 1,
    sat: 1.08 - nk * 0.18,
    contrast: 1.04,
    vignette: 0.2 + nk * 0.18,
  };
}
const overlay = document.getElementById('overlay');
const panel = document.getElementById('panel');

let W = 0;
let H = 0;
let basePpm = 40; // pikseliä per metri ilman zoomia
let ppm = 40; // nykyinen (zoomattu)

const save = loadSave();
const sound = new Sound();
sound.muted = save.muted;
sound.setMode(isElectric() ? 'electric' : 'diesel');
sound.setVolumes(save.vol.engine, save.vol.fx);

const game = {
  state: 'menu', // menu | playing | paused | crashed | over
  levelId: save.level,
  world: null,
  terrain: null,
  pickups: null,
  car: null,
  cfg: null,
  distance: 0,
  runCoins: 0,
  fuel: 1, // 0..1
  low: false,
  upsideTimer: 0,
  emptyTimer: 0,
  stuckTimer: 0,
  crashTimer: 0,
  crashReason: '',
  newRecord: false,
  lowFuelWarned: false,
  rockTipShown: false,
  camX: 0,
  camY: 0,
  alpha: 0,
  time: 0,
  floaters: [],
  particles: [],
  airTime: 0,
  flipAcc: 0,
  tracks: [],
  trackSet: new Set(),
  zoom: 1,
  toast: null,
  anchorInRange: false,
};

// ---------- Syöte ----------

const keys = { gas: false, brake: false, winch: false };
const touch = { gas: false, brake: false, winch: false };

const KEYMAP = {
  ArrowRight: 'gas',
  KeyD: 'gas',
  ArrowLeft: 'brake',
  KeyA: 'brake',
  ArrowUp: 'winch',
  KeyW: 'winch',
};

window.addEventListener('keydown', (e) => {
  const k = KEYMAP[e.code];
  if (k) {
    keys[k] = true;
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  switch (e.code) {
    case 'ArrowDown':
    case 'KeyS':
      toggleLow();
      break;
    case 'Escape':
    case 'KeyP':
      togglePause();
      break;
    case 'KeyM':
      toggleMute();
      break;
    case 'KeyT':
      honk();
      break;
    case 'KeyB':
      // Grafiikan jälkikäsittely (WebGL) päälle/pois
      if (post) {
        postOn = !postOn;
        localStorage.setItem('maastoajo.gl', postOn ? '1' : '0');
        applyPostMode();
        showToast(postOn ? 'WebGL-tehosteet päällä' : 'WebGL-tehosteet pois', 1.5);
      }
      break;
    case 'KeyG':
      toggleGhost();
      break;
    case 'KeyH':
    case 'F1':
      showHelp();
      break;
    case 'KeyR':
      if (game.state === 'over') startRun(game.daily);
      else if (game.state === 'paused') {
        game.state = 'playing';
        hideOverlay();
        startRun(game.daily);
      } else return;
      break;
    case 'Enter':
    case 'Space':
      if (game.state === 'menu') startRun();
      else if (game.state === 'over') startRun(game.daily);
      else if (game.state === 'paused') togglePause();
      break;
    default:
      return;
  }
  e.preventDefault();
});
// Välilehden vaihtuessa peli pysähtyy itsestään.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') togglePause();
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
});

window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) keys[k] = false;
});
window.addEventListener('blur', () => {
  for (const o of [keys, touch]) o.gas = o.brake = o.winch = false;
  if (game.state === 'playing') togglePause();
});

function bindHold(id, name) {
  const btn = document.getElementById(id);
  const down = (e) => {
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    touch[name] = true;
    btn.classList.add('pressed');
  };
  const up = (e) => {
    e.preventDefault();
    touch[name] = false;
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
bindHold('btn-gas', 'gas');
bindHold('btn-brake', 'brake');
bindHold('btn-winch', 'winch');
document.getElementById('btn-low').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  toggleLow();
});
document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-help').addEventListener('click', showHelp);
document.getElementById('btn-horn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  honk();
});

// Äänitorvi: mallin oma ääni, ja lähistön linnut pelästyvät.
let hornT = 0;
function honk() {
  if (game.state !== 'playing' || game.time - hornT < 0.4) return;
  hornT = game.time;
  sound.unlock();
  sound.horn(game.cfg.model.horn);
  const x = game.car.position.x;
  for (const b of game.birds) {
    if (!b.fly && Math.abs(b.x - x) < 30) b.delay = Math.min(b.delay, Math.random() * 0.25), (b.scare = true);
  }
  scareAnimals(x);
}
const soundBtn = document.getElementById('btn-sound');
soundBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  toggleMute();
});
function updateSoundButton() {
  soundBtn.textContent = save.muted ? '🔇' : '🔊';
  soundBtn.classList.toggle('off', save.muted);
  soundBtn.title = save.muted ? 'Äänet pois (M)' : 'Äänet päällä (M)';
}
updateSoundButton();

if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  document.body.classList.add('touch');
}
window.addEventListener('touchstart', () => document.body.classList.add('touch'), {
  once: true,
});

function currentInput() {
  return {
    gas: keys.gas || touch.gas,
    brake: keys.brake || touch.brake,
    winch: keys.winch || touch.winch,
  };
}

function toggleLow() {
  if (game.state !== 'playing') return;
  game.low = !game.low;
  game.highTipShown = false;
  game.lowClearT = 0;
  document.getElementById('btn-low').classList.toggle('on', game.low);
  showToast(game.low ? 'Alavaihde 4L päällä' : 'Suurivaihde 4H', 1.2);
  sound.click();
}

// Liukusäädin muuttui: esimerkkiääni tehosteille.
let volPreviewT = 0;
function onVolumeChange(id) {
  sound.unlock();
  sound.setVolumes(save.vol.engine, save.vol.fx);
  const now = performance.now();
  if (id === 'fx' && now - volPreviewT > 250) {
    volPreviewT = now;
    sound.coin(10);
  }
}

function setEngineSound(id) {
  sound.unlock();
  save.engineSound = id;
  sound.setMode(isElectric() ? 'electric' : 'diesel');
  writeSave(save);
}

function toggleMute() {
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  writeSave(save);
  updateSoundButton();
  if (game.state === 'menu') showMenu();
  else if (game.state === 'paused') {
    game.state = 'playing';
    togglePause();
  } else showToast(save.muted ? 'Äänet pois' : 'Äänet päällä', 1.2);
}

// ---------- Maailma ja ajo ----------

function buildWorld(levelId, fixedSeed) {
  game.levelId = levelId;
  const level = LEVELS[levelId];
  const cfg = buildVehicleConfig(save.upgrades, save.color, save.car);
  game.cfg = cfg;
  const seed = fixedSeed !== undefined ? fixedSeed : (Math.random() * 2 ** 31) | 0;
  game.world = new planck.World({ gravity: planck.Vec2(0, -10) });
  game.terrain = new Terrain(game.world, levelId, seed);
  game.terrain.update(SPAWN_X);
  game.pickups = new Pickups(game.terrain, seed);
  game.pickups.ensure(SPAWN_X);
  const spawnY = game.terrain.heightAt(SPAWN_X) + cfg.wheelRadius - cfg.wheelY + 0.05;
  game.car = new Vehicle(game.world, SPAWN_X, spawnY, cfg, level);
  game.distance = 0;
  game.runCoins = 0;
  game.fuel = 1;
  game.low = false;
  game.highTipShown = false;
  game.lowClearT = 0;
  game.upsideTimer = 0;
  game.emptyTimer = 0;
  game.stuckTimer = 0;
  game.newRecord = false;
  game.lowFuelWarned = false;
  game.rockTipShown = false;
  game.stage = 0;
  game.tracks = [];
  game.trackSet = new Set();
  game.trackWet = new Map();
  game.ripples = [];
  game.airStartX = 0;
  game.airDist = 0;
  game.wheelieStartX = null;
  game.wheelieDist = 0;
  game.wheelieGrace = 0;
  game.shake = 0;
  game.missionT = 0;
  game.run = { maxAir: 0, maxWheelie: 0, flips: 0, rocks: 0, picked: 0, pits: 0, crates: 0, newAir: false, newWheelie: false };
  game.mud = 0;
  game.pit = null;
  game.pitWarned = null;
  game.pitIn = null;
  game.drown = 0;
  game.drownWarned = false;
  game.animals = [];
  game.animalNextX = SPAWN_X + 140 + Math.random() * 120;
  game.towed = false;
  game.committed = null;
  game.splats = [];
  game.runSteps = 0;
  game.ghostRec = [];
  game.ghost = null;
  game.ghostCar = null;
  game.ghostPassed = false;
  game.floaters = [];
  game.particles = [];
  game.birds = [];
  game.crates = [];
  game.shards = [];
  game.crateNextX = SPAWN_X + 40 + Math.random() * 40;
  sound.voice = cfg.model.voice || { pitch: 1, tone: 1, knock: 1 };
  game.birdNextX = SPAWN_X + 25 + Math.random() * 30;
  game.combo = 0;
  game.comboT = 0;
  game.gauge = { rpm: 0, gear: 0, power: 0 };
  game.car.dirt = 0;
  game.car.dirtColor = DIRT_COLORS[LEVEL_SURFACE[levelId]] || DIRT_COLORS.grass;
  game.airTime = 0;
  game.flipAcc = 0;
  game.toast = null;
  game.camX = SPAWN_X + 3;
  game.camY = spawnY + 1;
  document.getElementById('btn-low').classList.remove('on');
  document.body.classList.toggle('has-winch', cfg.hasWinch);
}

// daily === true: päivän haaste (sama maasto kaikille samana päivänä).
function startRun(daily) {
  sound.unlock();
  sound.setMuted(save.muted);
  game.daily = daily === true;
  if (game.daily) {
    const di = dailyInfo();
    if (save.daily.key !== di.key) save.daily = { key: di.key, best: 0, rewarded: false, runs: 0 };
    buildWorld(di.level, di.seed);
  } else buildWorld(save.level);
  loadGhost();
  game.state = 'playing';
  game.sputtered = false;
  sound.start();
  hideOverlay();
  document.body.classList.add('driving');
  if (!save.tips.help) {
    save.tips.help = 1;
    writeSave(save);
    showHelp();
  }
}

const DIRT_COLORS = { grass: '#4e3f26', mud: '#3d2f1a', sand: '#b89c68', snow: '#eef3f8' };
const DIRT_RATE = { water: 0, grass: 0.0035, mud: 0.014, sand: 0.006, snow: 0.007, rock: 0.002 };
const COMBO_GAP = 1.3; // s: kolikkosarja katkeaa, jos seuraavaa ei tule tässä ajassa
const COMBO_MIN = 8;

const AIR_BONUS_MIN = 6; // m
const WHEELIE_BONUS_MIN = 3; // m

function runSnapshot() {
  return {
    distance: game.distance,
    coins: game.run.picked,
    stage: game.stage,
    maxAir: Math.max(game.run.maxAir, game.airDist),
    maxWheelie: Math.max(game.run.maxWheelie, game.wheelieDist),
    flips: game.run.flips,
    rocks: game.run.rocks,
    pits: game.run.pits,
    crates: game.run.crates || 0,
    beatGhost: !!game.run.beatGhost,
    fords: game.run.fords || 0,
    animals: game.run.animals || 0,
  };
}

function endWheelie(car) {
  const dist = game.wheelieDist;
  game.wheelieStartX = null;
  game.wheelieDist = 0;
  if (dist < WHEELIE_BONUS_MIN || game.state !== 'playing') return;
  const bonus = Math.round(dist * 3);
  game.runCoins += bonus;
  const p = car.position;
  game.floaters.push({ x: p.x, y: p.y + 1.8, text: `KEULINTA ${dist.toFixed(1)} m +${bonus}`, t: 0, color: '#ffb0f0' });
  sound.coin(25);
  game.run.maxWheelie = Math.max(game.run.maxWheelie, dist);
  if (dist > (save.records.wheelie || 0)) {
    save.records.wheelie = Math.round(dist * 10) / 10;
    if (!game.run.newWheelie) showToast('Uusi keulintaennätys!', 2);
    game.run.newWheelie = true;
  }
}

// Kova alastulo: kameran tärähdys ja puhelimen värinä.
// Kolikkosarjan päätös: pitkästä sarjasta bonus.
function endCombo(car) {
  const n = game.combo;
  game.combo = 0;
  if (n < COMBO_MIN || game.state !== 'playing') return;
  const bonus = n * 3;
  game.runCoins += bonus;
  const p = car.position;
  game.floaters.push({ x: p.x, y: p.y + 2.4, text: `KOLIKKOSARJA ${n} × +${bonus}`, t: 0, color: '#ffe27a' });
  sound.coin(50);
}

function landingImpact(airTime) {
  const v = Math.min(1, (airTime - 0.25) / 1.2);
  if (v <= 0.1) return;
  game.shake = Math.max(game.shake, 0.06 + v * 0.22);
  vibrate(Math.round(20 + v * 60));
}

function vibrate(ms) {
  if (navigator.vibrate && document.body.classList.contains('touch')) {
    try {
      navigator.vibrate(ms);
    } catch (e) {
      /* ei tuettu */
    }
  }
}

function crash(reason) {
  if (game.state !== 'playing') return;
  game.state = 'crashed';
  game.crashReason = reason;
  game.crashTimer = 1.2; // annetaan auton pyöriä hetki ennen ilmoitusta
  if (reason === 'Katolleen!') {
    sound.crash();
    game.shake = 0.35;
    vibrate(150);
  }
  if (game.wheelieStartX !== null) endWheelie(game.car);
  game.run.maxAir = Math.max(game.run.maxAir, game.airDist);
  commitRun();
}

// Tallennetaan kolikot ja ennätys heti, ettei mitään menetetä.
function commitRun() {
  // Hinauksen jälkeen ajo tallennetaan uudelleen: lisätään vain erotus.
  const prev = game.committed || { coins: 0, distance: 0, flips: 0, km: 0 };
  const st = save.stats;
  if (!game.committed) st.runs += 1;
  st.distance += game.distance - prev.distance;
  st.flips += game.run.flips - prev.flips;
  st.maxStage = Math.max(st.maxStage, game.stage + 1);
  if (game.daily) {
    if (!game.committed) save.daily.runs = (save.daily.runs || 0) + 1;
    if (game.distance > save.daily.best) {
      save.daily.best = game.distance;
      game.newRecord = true;
    }
  } else {
    const best = save.best[game.levelId] || 0;
    if (game.distance > best) {
      save.best[game.levelId] = game.distance;
      game.newRecord = true;
    }
  }
  if (game.newRecord) saveGhost();
  for (const a of checkAchievements(save, runSnapshot())) unlockAchievement(a);
  // Kolikot vasta lopuksi, jotta saavutuspalkinnot tulevat mukaan
  save.coins += game.runCoins - prev.coins;
  st.coins += game.runCoins - prev.coins;
  const cs = (save.carStats[save.car] = save.carStats[save.car] || { best: 0, km: 0, runs: 0 });
  cs.best = Math.max(cs.best, game.distance);
  cs.km += (game.distance - prev.distance) / 1000;
  if (!game.committed) cs.runs += 1;
  game.committed = { coins: game.runCoins, distance: game.distance, flips: game.run.flips };
  writeSave(save);
}

// ---------- Valikot ----------

function showMenu() {
  game.state = 'menu';
  document.body.classList.remove('driving');
  if (game.levelId !== save.level || !game.world) buildWorld(save.level);
  renderGarage(panel, save, {
    onDrive: () => startRun(false),
    onDaily: () => startRun(true),
    onLevel: (id) => {
      sound.unlock();
      sound.click();
      save.level = id;
      writeSave(save);
      buildWorld(id);
      showMenu();
    },
    onChange: () => {
      sound.unlock();
      sound.coin(5);
      buildWorld(save.level);
      showMenu();
    },
    onHelp: showHelp,
    onVolume: onVolumeChange,
    onEngineSound: (id) => {
      setEngineSound(id);
      // Esikuuntelu: lyhyt käynnistys
      sound.start();
      showMenu();
    },
    onCar: (id) => {
      sound.unlock();
      sound.click();
      save.car = id;
      writeSave(save);
      sound.setMode(isElectric() ? 'electric' : 'diesel');
      buildWorld(save.level);
      showMenu();
    },
    onColor: (id) => {
      save.color = id;
      writeSave(save);
      buildWorld(save.level);
      showMenu();
    },
    onMute: () => {
      sound.unlock();
      toggleMute();
    },
  });
  overlay.classList.remove('hidden');
}

function currentBest() {
  return game.daily ? save.daily.best || 0 : save.best[game.levelId] || 0;
}

// Tulosteksti leikepöydälle tai puhelimen jakovalikkoon.
function shareResult(btn) {
  const r = game.run;
  const L = LEVELS[game.levelId].name;
  const lines = [
    `🚙 Maastoajo – ${game.daily ? `päivän haaste ${save.daily.key} (${L})` : L}`,
    `${game.distance} m · vaihe ${game.stage + 1} · ${game.runCoins} kolikkoa`,
  ];
  const extra = [];
  if (r.maxAir >= 1) extra.push(`ilmalento ${r.maxAir.toFixed(1)} m`);
  if (r.maxWheelie >= 1) extra.push(`keulinta ${r.maxWheelie.toFixed(1)} m`);
  if (r.flips) extra.push(`${r.flips} volttia`);
  if (extra.length) lines.push(extra.join(' · '));
  const text = lines.join('\n');
  const done = (msg) => {
    btn.textContent = msg;
    setTimeout(() => (btn.textContent = '📋 Jaa tulos'), 2000);
  };
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    navigator.share({ text }).catch(() => {});
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => done('✓ Kopioitu'), () => done('Kopiointi estetty'));
  } else done('Kopiointi ei onnistu');
}

function showGameOver() {
  game.state = 'over';
  document.body.classList.remove('driving');
  const best = currentBest();
  panel.innerHTML = '';
  const box = el('div', 'result');
  if (game.daily) box.append(el('p', 'daily-tag', `Päivän haaste · ${LEVELS[game.levelId].name}`));
  box.append(el('h1', null, game.crashReason));
  box.append(el('p', 'big', `${game.distance} m`));
  box.append(el('p', null, game.newRecord ? (game.daily ? 'Päivän paras tulos!' : 'Uusi ennätys!') : `${game.daily ? 'Tämän päivän paras' : 'Ennätys'}: ${best} m`));
  const c = el('p');
  c.append('Kerätty ', coinLabel(game.runCoins), ' · Yhteensä ', coinLabel(save.coins));
  box.append(c);
  const r = game.run;
  const stats = el('div', 'stats');
  const stat = (label, value, isNew) => {
    const d = el('div', 'stat' + (isNew ? ' new' : ''));
    d.append(el('b', null, value), el('small', null, label));
    stats.append(d);
  };
  stat('Vaihe', String(game.stage + 1));
  stat('Pisin ilmalento', `${r.maxAir.toFixed(1)} m`, r.newAir);
  stat('Pisin keulinta', `${r.maxWheelie.toFixed(1)} m`, r.newWheelie);
  stat('Voltit', String(r.flips));
  stat('Kivikot', String(r.rocks));
  if (r.fords) stat('Kahlaamot', String(r.fords));
  if (r.animals) stat('Säikytetyt', String(r.animals));
  box.append(stats);
  const prof = el('canvas', 'run-profile');
  box.append(prof);
  requestAnimationFrame(() => drawRunProfile(prof));
  box.append(el('h2', null, 'Tehtävät'));
  box.append(renderMissions(save, runSnapshot()));
  const actions = el('div', 'g-actions');
  const garage = el('button', 'ghost', 'Talliin');
  garage.onclick = showMenu;
  const share = el('button', 'ghost', '📋 Jaa tulos');
  share.onclick = () => shareResult(share);
  const again = el('button', 'primary', 'Aja uudelleen');
  again.onclick = () => startRun(game.daily);
  actions.append(garage, share);
  if (!game.towed && game.crashReason !== 'Ajo keskeytetty') {
    const tow = el('button', 'tow', `🚛 Hinaus ja jatka (${towCost()})`);
    tow.disabled = !canTow();
    if (!canTow()) tow.title = 'Kolikot eivät riitä';
    tow.onclick = towAndContinue;
    actions.append(tow);
  }
  actions.append(again);
  box.append(actions);
  panel.append(box);
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (game.state === 'playing') {
    game.state = 'paused';
    panel.innerHTML = '';
    const box = el('div', 'result');
    box.append(el('h1', null, 'Tauko'));
    const actions = el('div', 'g-actions');
    const quit = el('button', 'ghost', 'Lopeta ajo');
    quit.onclick = () => {
      game.state = 'playing';
      crash('Ajo keskeytetty');
      game.crashTimer = 0;
    };
    const cont = el('button', 'primary', 'Jatka');
    cont.onclick = togglePause;
    const help = el('button', 'ghost', 'Ohjeet');
    help.onclick = () => {
      game.state = 'playing';
      showHelp();
    };
    const mute = el('button', 'ghost', save.muted ? '🔇 Äänet pois' : '🔊 Äänet päällä');
    mute.onclick = toggleMute;
    const es = el('button', 'ghost', isElectric() ? '⚡ Sähkömoottori' : '🛢 Dieselmoottori');
    es.disabled = currentModel().electric;
    es.title = 'Moottorin ääni';
    es.onclick = () => {
      setEngineSound(save.engineSound === 'electric' ? 'diesel' : 'electric');
      game.state = 'playing';
      togglePause();
    };
    const restart = el('button', 'ghost', '↻ Alusta');
    restart.title = 'Aloita alusta (R)';
    restart.onclick = () => {
      game.state = 'playing';
      hideOverlay();
      startRun(game.daily);
    };
    actions.append(quit, restart, help, mute, es, cont);
    box.append(volumeSliders(save, onVolumeChange));
    box.append(actions);
    panel.append(box);
    overlay.classList.remove('hidden');
  } else if (game.state === 'paused') {
    game.state = 'playing';
    hideOverlay();
  }
}

const HELP_ROWS = [
  ['→ / D', 'Kaasu (ilmassa: keula ylös)'],
  ['← / A', 'Jarru ja peruutus (ilmassa: keula alas)'],
  ['↓ / S', 'Alavaihde 4L päälle/pois: hidas mutta vahva, kivikoihin ja mutaan'],
  ['↑ / W', 'Vinssi: vetää kohti lähintä puuta (ostettava tallista)'],
  ['Esc / P', 'Tauko'],
  ['H', 'Tämä ohje'],
  ['M / 🔊', 'Äänet päälle/pois (myös yläkulman napista)'],
  ['R', 'Uusi yritys (tauolla tai ajon jälkeen)'],
  ['T / 📯', 'Äänitorvi – jokaisella autolla oma'],
  ['G', 'Haamuauto (oma ennätysajo) näkyviin/piiloon'],
  ['B', 'WebGL-tehosteet (hehku, värisävyt) päälle/pois'],
];
const HELP_TIPS = [
  'Kerää polttoainekanistereita, muuten matka loppuu.',
  'Kivikossa: alavaihde, tasainen kaasu, ja peruuta jos jumitut.',
  'Muta, suo, upottava hiekka ja hanki: 4H-vaihteella renkaat kaivautuvat – kytke 4L tai vedä vinssillä.',
  'Pitkä ilmalento ja voltit antavat bonuskolikoita.',
  'Haamuauto ajaa ennätysajosi uudelleen – ohita se!',
  'Kahlaamoissa aja rauhassa: keula-aalto nostaa vettä ilmanottoon. Snorkkeli pitää moottorin kuivana.',
  'Hirvi tai poro tiellä? Tööttää (T), niin se väistää – ja saat kolikoita.',
  'Maasto vaikeutuu 400 m välein (vaihe). Jokaisesta vaiheesta saa bonuksen.',
  'Osta tallista isommat renkaat (35"), korotussarja ja vinssi kivikoita varten.',
];

// Ohje-ikkuna. Ajon aikana peli pysähtyy ohjeen ajaksi.
function showHelp() {
  const from = game.state;
  if (from === 'crashed' || from === 'over') return;
  if (from === 'playing') game.state = 'paused';
  panel.innerHTML = '';
  const box = el('div', 'result help-panel');
  box.append(el('h1', null, 'Ohjeet'));
  const table = el('div', 'keys');
  for (const [k, d] of HELP_ROWS) table.append(el('kbd', null, k), el('span', null, d));
  box.append(table);
  box.append(el('p', 'touch-note', 'Kosketusnäytöllä: JARRU ja KAASU alakulmissa, 4L ja VINSSI niiden yläpuolella.'));
  const tips = el('ul');
  for (const t of HELP_TIPS) {
    tips.append(el('li', null, isElectric() ? t.replace('polttoainekanistereita', 'paristoja') : t));
  }
  box.append(tips);
  box.append(
    el('p', 'credits', 'Moottoriäänet: Nayckron ja qubodup (CC-BY 3.0), looneybits (CC0) – OpenGameArt.org. Fysiikka: Planck.js.')
  );
  const actions = el('div', 'g-actions');
  const ok = el('button', 'primary', from === 'menu' ? 'Takaisin' : 'Jatka');
  ok.onclick = () => {
    if (from === 'menu') showMenu();
    else {
      game.state = 'playing';
      hideOverlay();
    }
  };
  actions.append(ok);
  box.append(actions);
  panel.append(box);
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
  // Liukusäädin ei saa jäädä kuuntelemaan nuolinäppäimiä ajon aikana.
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function showToast(text, dur = 2.5) {
  game.toast = { text, t: dur };
}

// ---------- Simulaatio ----------

function step() {
  const { car, terrain, cfg } = game;
  const playing = game.state === 'playing';
  const inp = playing ? currentInput() : { gas: false, brake: false, winch: false };
  const noFuel = game.fuel <= 0;

  const anchor = cfg.hasWinch ? terrain.winchAnchor(car.position.x, cfg.winchRange) : null;
  game.anchorInRange = !!anchor;
  const winch = playing && inp.winch && anchor && !noFuel ? anchor : null;

  // Kuinka syvällä pyörät ovat upottavassa kuopassa (0..1)
  let mud = 0;
  let pit = null;
  for (const w of car.wheels) {
    const wp = w.getPosition();
    const pt = terrain.pitAt(wp.x);
    if (!pt) continue;
    pit = pt;
    const sub = terrain.pitSurface(pt, wp.x) - (wp.y - cfg.wheelRadius);
    mud += Math.min(1, Math.max(0, sub / (cfg.wheelRadius * 1.6))) / 2;
  }
  game.mud = mud;
  game.pit = pit;

  car.capture();
  const drowned = game.drown > 0.45;
  car.update({
    gas: inp.gas, brake: inp.brake, low: game.low, winch, noFuel: noFuel || drowned,
    mud, mudResist: pit ? pit.resist : 0, mudDig: !pit || pit.kind !== 'water',
  });
  game.world.step(DT, 10, 4);
  const x = car.position.x;
  terrain.update(x);
  game.pickups.ensure(x);

  if (playing) {
    game.distance = Math.max(game.distance, Math.floor(x - SPAWN_X));
    recordGhost();
    updateWater(pit);
    updateAnimals();
    if (game.ghost && !game.ghostPassed && game.distance > game.ghost.d) {
      game.ghostPassed = true;
      game.run.beatGhost = true;
      showToast('Ohitit haamusi – uusi ennätys!', 2.5);
      sound.stage();
    }

    // Vaiheet: maasto vaikeutuu portaittain, jokaisesta portista bonus.
    const st = Math.floor(game.distance / STAGE_LEN);
    if (st > game.stage) {
      game.stage = st;
      const bonus = 50 * st;
      game.runCoins += bonus;
      const p = car.position;
      game.floaters.push({ x: p.x, y: p.y + 2.6, text: `VAIHE ${st + 1}  +${bonus}`, t: 0, color: '#ffb347' });
      showToast(`Vaihe ${st + 1} – maasto vaikeutuu!`, 2.5);
      sound.stage();
    }

    // Päivän haaste: palkinto kerran päivässä tavoitematkasta
    if (game.daily && !save.daily.rewarded && game.distance >= DAILY_GOAL) {
      save.daily.rewarded = true;
      game.runCoins += DAILY_REWARD;
      showToast(`Päivän haaste suoritettu! +${DAILY_REWARD}`, 3);
      game.floaters.push({ x, y: car.position.y + 3, text: `PÄIVÄN HAASTE ✓ +${DAILY_REWARD}`, t: 0, color: '#ffd84a' });
      sound.stage();
      writeSave(save);
    }

    // Lika kertyy maassa ajaessa, eniten sutiessa ja suolla
    if (!car.airborne) {
      const surf = game.pit ? (game.pit.kind === 'water' ? 'water' : 'mud') : terrain.isRocky(x) ? 'rock' : LEVEL_SURFACE[game.levelId];
      const spin = Math.abs(-car.wheels[0].getAngularVelocity() * cfg.wheelRadius - car.forwardSpeed());
      const v = Math.abs(car.forwardSpeed());
      car.dirt = Math.min(1, car.dirt + (DIRT_RATE[surf] || 0.003) * (1 + game.mud * 4) * Math.min(1.5, v / 6 + spin / 4 + game.mud) * DT);
    }

    updateCrates();

    // Kolikkosarja katkeaa tauossa
    if (game.combo > 0) {
      game.comboT -= DT;
      if (game.comboT <= 0) endCombo(car);
    }

    // Tehtävät: tarkistus puolen sekunnin välein
    game.missionT -= DT;
    if (game.missionT <= 0) {
      game.missionT = 0.5;
      game.run.rocks = terrain.zones.filter((z) => z.end < x).length;
      for (const a of checkAchievements(save, runSnapshot())) unlockAchievement(a);
      for (const m of checkMissions(save, runSnapshot())) {
        game.runCoins += m.reward;
        showToast(`Tehtävä suoritettu: +${m.reward}`, 3);
        game.floaters.push({ x, y: car.position.y + 3, text: `TEHTÄVÄ ✓ +${m.reward}`, t: 0, color: '#ffd84a' });
        sound.stage();
      }
    }

    // Polttoaine
    let burn = 0.35;
    if (inp.gas && !noFuel) burn += game.low ? 1.3 : 1.9;
    if (car.winchTarget) burn += 1.0;
    // Mudassa moottori rasittuu: 4H:lla sutiminen polttaa eniten
    if (inp.gas && game.mud > 0) burn += game.mud * (game.low ? 0.8 : 1.8);
    game.fuel = Math.max(0, game.fuel - (burn * DT) / cfg.fuelCapacity);
    if (game.fuel < 0.2 && !game.lowFuelWarned) {
      game.lowFuelWarned = true;
      showToast(isElectric() ? 'Akku vähissä!' : 'Polttoaine vähissä!');
      sound.warn();
    } else if (game.fuel > 0.3) game.lowFuelWarned = false;

    // Keräys
    for (const it of game.pickups.collect(car)) {
      if (it.type === 'coin') {
        game.runCoins += it.value;
        game.run.picked += it.value;
        game.combo += 1;
        game.comboT = COMBO_GAP;
        game.floaters.push({ x: it.x, y: it.y, text: `+${it.value}`, t: 0, color: '#ffd84a' });
        sound.coin(it.value);
      } else {
        game.fuel = 1;
        game.floaters.push({ x: it.x, y: it.y, text: isElectric() ? 'AKKU LADATTU' : 'TANKKI TÄYNNÄ', t: 0, color: isElectric() ? '#8ae4ff' : '#ff8a7a' });
        sound.fuel();
      }
    }

    // Ilmalento ja voltit: mittari ilmassa, bonus laskeutuessa
    if (car.airborne) {
      if (game.airTime === 0) game.airStartX = x;
      game.airTime += DT;
      game.airDist = Math.abs(x - game.airStartX);
      game.flipAcc += car.chassis.getAngularVelocity() * DT;
    } else if (game.airTime > 0) {
      if (game.airTime > 0.25) {
        sound.land(game.airTime / 1.5);
        landingImpact(game.airTime);
      }
      const flips = Math.floor((Math.abs(game.flipAcc) + 0.6) / (Math.PI * 2));
      const p = car.position;
      const dist = game.airDist;
      if (flips > 0 && car.uprightness() > 0.3) {
        const bonus = 50 * flips;
        game.runCoins += bonus;
        game.run.flips += flips;
        const name = flips === 1 ? 'VOLTTI' : flips === 2 ? 'TUPLAVOLTTI' : `${flips}× VOLTTI`;
        game.floaters.push({ x: p.x, y: p.y + 2.2, text: `${name}! +${bonus}`, t: 0, color: '#7fe0ff' });
        sound.coin(100);
      }
      if (dist >= AIR_BONUS_MIN && car.uprightness() > 0.3) {
        const bonus = Math.round(dist * 1.5);
        game.runCoins += bonus;
        game.floaters.push({ x: p.x, y: p.y + 1.6, text: `ILMALENTO ${dist.toFixed(1)} m +${bonus}`, t: 0, color: '#b6ff8a' });
        if (!flips) sound.coin(25);
        game.run.maxAir = Math.max(game.run.maxAir, dist);
        if (dist > (save.records.air || 0)) {
          save.records.air = Math.round(dist * 10) / 10;
          if (!game.run.newAir) showToast('Uusi ilmalentoennätys!', 2);
          game.run.newAir = true;
        }
      }
      game.airTime = 0;
      game.airDist = 0;
      game.flipAcc = 0;
    }

    // Keulinta: vain takapyörä maassa. Lyhyt armonaika pomppuja varten.
    if (car.wheelie && car.forwardSpeed() > 0.8) {
      if (game.wheelieStartX === null) game.wheelieStartX = x;
      game.wheelieGrace = 0.15;
      game.wheelieDist = x - game.wheelieStartX;
    } else if (game.wheelieStartX !== null) {
      game.wheelieGrace -= DT;
      if (game.wheelieGrace <= 0 || car.wheelTouch[1] > 0) endWheelie(car);
    }

    // Vinkki ennen upottavaa kuoppaa
    {
      const ahead = terrain.pitsInRange(x + 4, x + 28)[0];
      if (ahead && ahead.start > x && ahead !== game.pitWarned) {
        game.pitWarned = ahead;
        const tips = save.tips.pit || 0;
        if (ahead.kind === 'water') {
          if ((save.tips.water || 0) < 5 && !cfg.model.electric) {
            showToast(cfg.snorkel ? 'Kahlaamo edessä – snorkkeli pitää veden poissa' : 'Kahlaamo! Syvä vesi ilmanottoon sammuttaa moottorin', 3);
            save.tips.water = (save.tips.water || 0) + 1;
            writeSave(save);
          }
        } else if (tips < 6 && !game.low) {
          showToast(`${PIT_LOOK[ahead.kind].name} edessä! 4L (S / ↓)${cfg.hasWinch ? ' tai vinssi' : ''}`, 3);
          save.tips.pit = tips + 1;
          writeSave(save);
        }
      }
      game.run.pits = terrain.pits.filter((p) => p.end < x && p.start > SPAWN_X && p.kind !== 'water').length;
      game.run.fords = terrain.pits.filter((p) => p.end < x && p.kind === 'water').length;
      // Kuopasta selviämisen bonus (syvemmästä enemmän)
      if (game.pit && game.mud > 0.15) game.pitIn = game.pit;
      if (game.pitIn && x > game.pitIn.end + 0.5) {
        const pq = game.pitIn;
        game.pitIn = null;
        const bonus = Math.round(15 + pq.depth * 30);
        game.runCoins += bonus;
        const txt = { water: 'KAHLATTU', mud: 'MUDASTA YLÖS', bog: 'SUOSTA SELVITTY', sand: 'HIEKASTA IRTI', snow: 'HANGEN LÄPI' }[pq.kind] || 'SELVITTY';
        game.floaters.push({ x, y: car.position.y + 2, text: `${txt} +${bonus}`, t: 0, color: '#c8f08a' });
        sound.coin(25);
      }
      // Roiskeet ruudulle, kun renkaat sutivat kuopassa
      if (game.pit && game.mud > 0.2) {
        const spin = Math.abs(-car.wheels[0].getAngularVelocity() * cfg.wheelRadius);
        const rate = Math.min(6, spin / 3) * game.mud * DT;
        if (Math.random() < rate && game.splats.length < 18) addSplat(game.pit.kind);
      }

    }

    // Vinkki ennen ensimmäistä kivikkoa
    if (!game.rockTipShown && !game.low) {
      const z = terrain.zonesInRange(x, x + 25)[0];
      if (z && z.start > x) {
        game.rockTipShown = true;
        const tips = save.tips.rock || 0;
        if (tips < 4) {
          showToast('Kivikko edessä! Alavaihde 4L: S / ↓', 3);
          save.tips.rock = tips + 1;
          writeSave(save);
        }
      }
    }

    // Vinkki takaisin 4H:lle, kun este on ohitettu ja 4L on jäänyt päälle tasaisella
    if (game.low && !game.highTipShown) {
      const clear = !game.pit && !terrain.isRocky(x) && !terrain.zonesInRange(x - 3, x + 30).length
        && !terrain.pitsInRange(x - 3, x + 30).length;
      game.lowClearT = clear ? (game.lowClearT || 0) + DT : 0;
      if (game.lowClearT > 5 && !game.toast) {
        game.highTipShown = true;
        const tips = save.tips.high || 0;
        if (tips < 5) {
          showToast('Este ohi! Takaisin 4H: S / ↓ (kulkee lujempaa)', 3);
          save.tips.high = tips + 1;
          writeSave(save);
        }
      }
    }

    // Kaatuminen: hytti osuu maahan selvästi kallistuneena, tai auto jää katolleen.
    const up = car.uprightness();
    if (car.cabinContacts > 0 && up < 0.5) crash('Katolleen!');
    game.upsideTimer = up < -0.2 ? game.upsideTimer + DT : 0;
    if (game.upsideTimer > UPSIDE_DOWN_LIMIT) crash('Katolleen!');
    if (car.position.y < -500) crash('Putosit!');

    // Polttoaine loppu ja auto pysähtynyt
    if (noFuel && !game.sputtered) {
      game.sputtered = true;
      sound.sputter();
    }
    // Pysähtynyt tai valuu takaisin mäkeä alas: ajo päättyy, ettei auto heilu laaksossa loputtomiin.
    if (noFuel && car.forwardSpeed() < 0.5) game.emptyTimer += DT;
    else game.emptyTimer = 0;
    if (game.emptyTimer > 2) crash(isElectric() ? 'Akku loppui!' : 'Polttoaine loppui!');

    // Jumissa: auto ei liiku pitkään aikaan (esim. pohjasta kiinni kivessä).
    const moving = car.chassis.getLinearVelocity().length() > 0.3;
    game.stuckTimer = moving ? 0 : game.stuckTimer + DT;
    if (game.mud > 0.3 && !game.low && game.stuckTimer > 2.5 && game.stuckTimer - DT <= 2.5) {
      showToast('Juutuit! Kytke 4L (S / ↓)' + (cfg.hasWinch ? ' tai vinssi' : ''), 3);
    }
    if (game.stuckTimer > 8 && game.stuckTimer - DT <= 8) {
      showToast(cfg.hasWinch ? 'Jumissa? Kokeile vinssiä (↑ / W)' : 'Jumissa? Peruuta ja ota vauhtia', 3);
    }
    if (game.stuckTimer > 20) crash('Jumissa!');
  }
  if (playing || game.state === 'crashed') {
    emitDust(car, inp);
    recordTracks(car);
  }
  if (game.state === 'crashed') {
    game.crashTimer -= DT;
    if (game.crashTimer <= 0) showGameOver();
  }
}

// Pölyä, kiviä tai lunta pyöristä, kun ne sutivat tai auto ajaa kovaa.
// Renkaanjäljet pehmeällä alustalla: nappulakuvion painaumat maailman ruudukossa.
const LUG_STEP = 0.1;
function recordTracks(car) {
  const t = game.terrain;
  const r = car.cfg.wheelRadius;
  const set = game.trackSet;
  for (const w of car.wheels) {
    const p = w.getPosition();
    const wet = car.wet || 0;
    if (t.isRocky(p.x) && wet < 0.05) continue;
    const gy = t.heightAt(p.x);
    if (p.y - r - gy > 0.06) continue;
    // Kosketusalue n. 0,3 m: painetaan kaikki sen nappulat
    const k0 = Math.ceil((p.x - 0.15) / LUG_STEP);
    const k1 = Math.floor((p.x + 0.15) / LUG_STEP);
    for (let k = k0; k <= k1; k++) {
      if (!set.has(k)) {
        set.add(k);
        game.tracks.push(k);
      }
      if (wet > 0.05 && wet > (game.trackWet.get(k) || 0)) game.trackWet.set(k, wet);
    }
  }
  if (game.tracks.length > 1500) {
    for (const k of game.tracks.splice(0, game.tracks.length - 1500)) {
      set.delete(k);
      game.trackWet.delete(k);
    }
  }
}

function drawTracks(xMin, xMax) {
  const t = game.terrain;
  const snow = LEVEL_SURFACE[game.levelId] === 'snow';
  const dark = snow ? 'rgba(110,125,150,0.45)' : 'rgba(35,22,8,0.42)';
  const light = snow ? 'rgba(255,255,255,0.5)' : 'rgba(255,240,210,0.12)';
  // Märät jäljet: tumma, kiiltävä läikkä (vesi/muta renkaista), myös kalliolla
  for (const [k, wet] of game.trackWet) {
    const x = k * LUG_STEP;
    if (x < xMin || x > xMax) continue;
    const y = t.heightAt(x);
    ctx.fillStyle = snow ? `rgba(120,140,170,${0.35 * wet})` : `rgba(25,16,8,${0.5 * wet})`;
    ctx.fillRect(x - 0.055, y - 0.06, 0.11, 0.08);
    ctx.fillStyle = `rgba(255,255,255,${0.28 * wet})`;
    ctx.fillRect(x - 0.05, y + 0.004, 0.1, 0.012);
  }
  for (const k of game.tracks) {
    const x = k * LUG_STEP;
    if (x < xMin || x > xMax) continue;
    if (t.isRocky(x)) continue;
    // Vuorottelevat nappulat: syvä ja matala, vino reuna (V-kuvio)
    const deep = k % 2 === 0;
    const w = deep ? 0.065 : 0.045;
    const d = deep ? 0.095 : 0.06;
    const y = t.heightAt(x);
    const skew = deep ? 0.02 : -0.02;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + 0.003);
    ctx.lineTo(x + w / 2, y + 0.003);
    ctx.lineTo(x + w / 2 + skew, y - d);
    ctx.lineTo(x - w / 2 + skew, y - d);
    ctx.closePath();
    ctx.fill();
    // Painauman reunan korostus (kohollaan oleva maa nappuloiden välissä)
    ctx.fillStyle = light;
    ctx.fillRect(x + w / 2, y - 0.012, 0.012, 0.014);
  }
}

function emitDust(car, inp) {
  const t = game.terrain;
  // Dieselin pakokaasu: kaasun painalluksesta musta pöllähdys, tasaisella kaasulla ohut harmaa savu
  const ex = car.cfg.model.exhaust;
  car.gasT = inp.gas ? (car.gasT || 0) + DT : 0;
  if (ex && !isElectric() && game.fuel > 0 && game.particles.length < 200) {
    const kick = inp.gas ? Math.max(0, 1 - car.gasT / 1.2) : 0; // 1 heti painalluksen jälkeen -> 0
    const rate = inp.gas ? 0.22 + 0.4 * kick : 0.05;
    if (Math.random() < rate) {
      const p = car.chassis.getWorldPoint(planck.Vec2(ex[0], ex[1]));
      const back = car.chassis.getWorldVector(planck.Vec2(-1, 0));
      const v = car.chassis.getLinearVelocity();
      const shade = 10 * Math.round((70 + (1 - kick) * 60 + Math.random() * 20) / 10);
      game.particles.push({
        x: p.x,
        y: p.y,
        vx: back.x * (1.5 + Math.random()) + v.x * 0.5,
        vy: back.y * 1.5 + 0.4 + Math.random() * 0.4,
        t: 0,
        life: inp.gas ? 1.0 + Math.random() * 0.6 + kick * 0.6 : 0.9,
        size: 0.08 + Math.random() * 0.05 + kick * 0.04,
        color: inp.gas ? `rgb(${shade},${shade},${shade})` : '#a8a8a8',
        smoke: true,
        soft: true,
        grow: 3.5,
        alpha: inp.gas ? 0.28 + 0.32 * kick : 0.3,
      });
    }
  }
  const C = t.level.colors;
  const v = car.chassis.getLinearVelocity();
  const r = car.cfg.wheelRadius;
  const surfKind = LEVEL_SURFACE[game.levelId];
  car.wet = Math.max(0, (car.wet || 0) - DT / 9);
  for (const w of car.wheels) {
    const p = w.getPosition();
    const gy = t.heightAt(p.x);
    // Märkä rengas tiputtaa vettä/mutaa
    if (car.wet > 0.15 && Math.random() < car.wet * 0.25 && game.particles.length < 220) {
      game.particles.push({
        x: p.x + (Math.random() - 0.5) * r, y: p.y - r * 0.6, vx: v.x * 0.6, vy: -0.5, t: 0,
        life: 0.5, size: 0.025, color: car.wetColor || '#8fb6d0', drop: true,
      });
    }
    const pit0 = t.pitAt(p.x);
    if (pit0 && p.y - r < t.pitSurface(pit0, p.x) + 0.05) {
      car.wet = 1;
      car.wetColor = pit0.kind === 'water' ? '#a9cde6' : PIT_LOOK[pit0.kind].splash;
      if (pit0.kind === 'water') {
        waterFx(car, w, pit0, v, r);
        continue;
      }
    }
    if (p.y - r - gy > 0.15) continue; // ilmassa
    const surf = -w.getAngularVelocity() * r; // kehänopeus eteenpäin
    const slip = Math.abs(surf - v.x);
    const rate = Math.min(1, slip / 6) * 0.9 + (inp.gas && Math.abs(v.x) > 6 ? 0.25 : 0);
    if (Math.random() > rate || game.particles.length > 180) continue;
    const rocky = t.isRocky(p.x);
    const dir = surf >= 0 ? -1 : 1;
    const pitHere = t.pitAt(p.x);
    if (pitHere && game.mud > 0.05) {
      // Mutaroiske: isoja kokkareita korkealle taakse
      const L = PIT_LOOK[pitHere.kind];
      const sy = t.pitSurface(pitHere, p.x);
      for (let k = 0; k < 2; k++) {
        game.particles.push({
          x: p.x + dir * r * 0.5,
          y: Math.max(sy, gy + 0.08),
          vx: dir * (1.5 + Math.random() * 3.5) + v.x * 0.2,
          vy: 2 + Math.random() * 3.5,
          t: 0,
          life: 0.7 + Math.random() * 0.5,
          size: 0.07 + Math.random() * 0.1,
          color: L.splash,
          heavy: true,
        });
      }
      continue;
    }
    if (surfKind === 'snow' && !rocky) {
      if (slip < 2 && Math.random() < 0.5) continue; // tasaisessa ajossa vain ohut pöly
      // Lumipöly: kevyt, leijuva puuteripilvi + muutama paakku
      game.particles.push({
        x: p.x + dir * r * 0.5, y: gy + 0.12,
        vx: dir * (0.8 + Math.random() * 2.5) + v.x * 0.4, vy: 0.8 + Math.random() * 2.2, t: 0,
        life: 0.8 + Math.random() * 0.7, size: 0.1 + Math.random() * 0.14, color: '#ffffff',
        soft: true, grow: 2, alpha: 0.5, floaty: true,
      });
      if (Math.random() < 0.35) {
        game.particles.push({
          x: p.x + dir * r * 0.6, y: gy + 0.08, vx: dir * (1 + Math.random() * 2.5) + v.x * 0.3,
          vy: 1 + Math.random() * 2, t: 0, life: 0.6, size: 0.04 + Math.random() * 0.04, color: '#eef3f8', heavy: true,
        });
      }
      continue;
    }
    // Pöly (pehmeä pilvi) ja kokkareet/sora (painavat)
    game.particles.push({
      x: p.x + dir * r * 0.6,
      y: gy + 0.1,
      vx: dir * (0.8 + Math.random() * 2) + v.x * 0.35,
      vy: 0.5 + Math.random() * 1.4,
      t: 0,
      life: 0.8 + Math.random() * 0.7,
      size: 0.12 + Math.random() * 0.16,
      color: rocky ? C.rockLight : C.dust || C.dirtTop,
      soft: true,
      grow: 1.8,
      alpha: surfKind === 'sand' ? 0.7 : 0.5,
      floaty: true,
    });
    if (Math.random() < (surfKind === 'sand' ? 0.3 : 0.55)) {
      game.particles.push({
        x: p.x + dir * r * 0.6, y: gy + 0.08,
        vx: dir * (1.2 + Math.random() * 3) + v.x * 0.3, vy: 1 + Math.random() * 2.5, t: 0,
        life: 0.6 + Math.random() * 0.4, size: 0.025 + Math.random() * 0.04,
        color: rocky ? C.rockDark : C.dirtTop, heavy: true,
      });
    }
  }
}

// Kahlaamo: roiskeviuhka renkaista, keula-aallon suihku ja väreet pinnalla.
function waterFx(car, w, pit, v, r) {
  const t = game.terrain;
  const p = w.getPosition();
  const sy = t.pitSurface(pit, p.x);
  const speed = Math.abs(v.x);
  const spin = Math.abs(w.getAngularVelocity() * r);
  const rate = Math.min(1, (speed + spin * 0.5) / 5);
  if (game.particles.length < 230) {
    const n = Math.random() < rate ? 1 + Math.floor(rate * 3) : 0;
    const dir = v.x >= 0 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      game.particles.push({
        x: p.x + dir * r * (0.2 + Math.random() * 0.6), y: sy + 0.03,
        vx: dir * (0.5 + Math.random() * 2.5) + v.x * 0.5, vy: 1.5 + Math.random() * 3 * rate, t: 0,
        life: 0.5 + Math.random() * 0.4, size: 0.02 + Math.random() * 0.03, color: '#d9eefa', drop: true, heavy: true,
      });
    }
    // Keulasuihku vauhdissa
    if (speed > 3 && Math.random() < rate * 0.5) {
      game.particles.push({
        x: p.x + Math.sign(v.x) * r, y: sy + 0.05, vx: v.x * 0.8, vy: 0.6 + Math.random(), t: 0,
        life: 0.7, size: 0.12 + Math.random() * 0.1, color: '#eaf6fd', soft: true, grow: 2, alpha: 0.55,
      });
    }
  }
  if (!w.rippleT || game.time - w.rippleT > 0.35 - Math.min(0.2, speed * 0.03)) {
    w.rippleT = game.time;
    game.ripples.push({ x: p.x, pit, t: 0 });
    if (game.ripples.length > 30) game.ripples.shift();
  }
}

function drawRipples(xMin, xMax) {
  const t = game.terrain;
  ctx.lineWidth = 0.025;
  for (const rp of game.ripples) {
    rp.t += 1 / 60;
    if (rp.t > 1.6 || rp.x < xMin - 3 || rp.x > xMax + 3) continue;
    const k = rp.t / 1.6;
    const rad = 0.2 + k * 1.6;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
    for (const sx of [-1, 1]) {
      const x = rp.x + sx * rad;
      if (x < rp.pit.start || x > rp.pit.end) continue;
      const y = t.pitSurface(rp.pit, x);
      ctx.beginPath();
      ctx.moveTo(x - 0.15, y + 0.01);
      ctx.quadraticCurveTo(x, y + 0.05, x + 0.15, y + 0.01);
      ctx.stroke();
    }
  }
  game.ripples = game.ripples.filter((rp) => rp.t <= 1.6);
}

function updateParticles(dt) {
  for (const q of game.particles) {
    q.t += dt;
    q.vy -= (q.smoke ? -0.6 : q.heavy ? 9 : q.floaty ? 1.2 : 6) * dt;
    q.vx *= 1 - 1.5 * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
  }
  game.particles = game.particles.filter((q) => q.t < q.life);
}

// Hiukkaset valmiista kuvista (pehmeä pilvi tai kokkare); pisarat viiruina nopeuden suuntaan.
function drawParticles() {
  ctx.lineCap = 'round';
  for (const q of game.particles) {
    const life = q.t / q.life;
    if (q.drop) {
      ctx.globalAlpha = Math.max(0, 0.85 * (1 - life));
      ctx.strokeStyle = q.color;
      ctx.lineWidth = q.size;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03);
      ctx.stroke();
      continue;
    }
    const a = (q.alpha || 0.75) * (1 - life);
    if (a <= 0) continue;
    ctx.globalAlpha = q.soft ? a * Math.min(1, q.t * 12) : a;
    const s = q.size * (1 + q.t * (q.grow || (q.smoke ? 4 : 1))) * (q.soft ? 1.6 : 1.1);
    ctx.drawImage(particleSprite(q.color, !!q.soft), q.x - s, q.y - s, s * 2, s * 2);
  }
  ctx.globalAlpha = 1;
}

// ---------- Piirto ----------

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  DPR = dpr;
  if (post) {
    post.resize(canvas.width, canvas.height, W, H);
    hudCanvas.width = canvas.width;
    hudCanvas.height = canvas.height;
    hudCanvas.style.width = W + 'px';
    hudCanvas.style.height = H + 'px';
    hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // Näytetään n. 13 m pystysuunnassa, mutta myös kapealla ruudulla riittävästi eteenpäin.
  basePpm = Math.max(16, Math.min(70, Math.min(H / 13, W / 22)));
  ppm = basePpm * game.zoom;
}
window.addEventListener('resize', resize);

const ANCHOR_X = 0.35; // auton paikka ruudulla vaakasuunnassa
const ANCHOR_Y = 0.58;

function updateCamera(dt) {
  const car = game.car;
  const c = car.lerped(0, game.alpha);
  const v = car.chassis.getLinearVelocity();
  const lookAhead = Math.max(-3, Math.min(6, v.x * 0.35));
  game.camX += (c.x + lookAhead - game.camX) * (1 - Math.exp(-dt * 4));
  game.camY += (c.y + 1 - game.camY) * (1 - Math.exp(-dt * 3));
}

function toScreen(x, y) {
  return [W * ANCHOR_X + (x - game.camX) * ppm, H * ANCHOR_Y - (y - game.camY) * ppm];
}

// Auton esikatselu tallissa.
function drawPreview() {
  const pc = document.getElementById('car-preview');
  if (!pc || !game.car) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = pc.clientWidth;
  const ch = pc.clientHeight;
  if (pc.width !== Math.round(cw * dpr)) {
    pc.width = Math.round(cw * dpr);
    pc.height = Math.round(ch * dpr);
  }
  const g = pc.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cw, ch);
  const car = game.car;
  const M = car.cfg.model;
  const s = Math.min(cw / (M.length + 0.4), ch / (modelTop(M) - car.cfg.wheelY + car.cfg.wheelRadius + 0.3));
  const c = car.lerped(0, game.alpha);
  const groundY = Math.min(car.lerped(1, game.alpha).y, car.lerped(2, game.alpha).y) - car.cfg.wheelRadius;
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.beginPath();
  g.ellipse(cw / 2, ch - 10, s * 2.3, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(cw / 2, ch - 10);
  g.scale(s, -s);
  // Kori aina vaakatasossa ja maanpinnan päällä.
  g.translate(-c.x - (car.cfg.rearWheelX + car.cfg.frontWheelX) / 2, -groundY);
  car.draw(g, game.alpha);
  g.restore();
}

function render() {
  if (game.state === 'menu') drawPreview();
  const { terrain, car, camX, camY } = game;
  ctx.save();
  if (game.shake > 0) {
    const a = game.shake * ppm * 0.5;
    ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
  }
  terrain.light = dayPhase();
  terrain.drawBackground(ctx, W, H, camX, camY, ppm, game.time);

  const xMin = camX - (W * ANCHOR_X) / ppm;
  const xMax = camX + (W * (1 - ANCHOR_X)) / ppm;
  const yMin = camY - (H * (1 - ANCHOR_Y)) / ppm;

  ctx.save();
  ctx.translate(W * ANCHOR_X, H * ANCHOR_Y);
  ctx.scale(ppm, -ppm);
  ctx.translate(-camX, -camY);
  terrain.drawTrees(ctx, xMin, xMax);
  terrain.draw(ctx, xMin, xMax, yMin);
  drawTracks(xMin, xMax);
  ctx.restore();

  drawMarkers(xMin, xMax);
  game.pickups.draw(ctx, toScreen, ppm, xMin, xMax, game.time);

  ctx.save();
  ctx.translate(W * ANCHOR_X, H * ANCHOR_Y);
  ctx.scale(ppm, -ppm);
  ctx.translate(-camX, -camY);
  drawBirds(xMin, xMax);
  drawAnimals(xMin, xMax);
  drawCrates(xMin, xMax);
  drawShards(xMin, xMax);
  drawParticles();
  drawGhost();
  drawCarShadow(car);
  car.draw(ctx, game.alpha);
  terrain.drawPits(ctx, xMin, xMax, game.time);
  drawRipples(xMin, xMax);
  ctx.restore();

  drawTimeOfDay(car);
  drawWeather();

  drawFloaters();
  ctx.restore();
  if (post && postOn) {
    post.render(postParams());
    ctx = hudCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
    ctx.restore();
  }
  drawSplats();
  if (game.state !== 'menu') drawHud();
  ctx = worldCtx;
}

// ---------- Vuorokaudenaika ----------
// Vaiheiden edetessä päivä kääntyy illaksi ja yöksi: lämmin ilta-aurinko,
// sitten hämärä. Hämärässä syttyvät ajovalot (ja lisävalot).
function dayPhase() {
  if (game.state === 'menu') return { warm: 0, night: 0, sun: 0 };
  const sf = game.distance / STAGE_LEN;
  const warm = Math.max(0, 1 - Math.abs(sf - 3) / 1.3) * 0.22;
  const night = Math.max(0, Math.min(1, (sf - 3.6) / 1.6)) * 0.58;
  // Auringon lasku 0..1 (1 = laskenut harjanteiden taakse)
  const sun = Math.max(0, Math.min(1, (sf - 1.4) / 3.2));
  return { warm, night, sun };
}

// Auton varjo: pyörien ja korin alle pehmeät läiskät. Aurinko on oikealla,
// joten varjo siirtyy vasemmalle ja venyy illalla. Yöllä varjot haalistuvat.
function drawCarShadow(car) {
  const L = game.terrain.light || { warm: 0, night: 0, sun: 0 };
  car.light = L;
  if (!car.groundY) car.groundY = (x) => game.terrain.heightAt(x);
  const r = car.cfg.wheelRadius;
  const c = car.lerped(0, game.alpha);
  const ws = [car.lerped(1, game.alpha), car.lerped(2, game.alpha)];
  const fade = (1 - (L.night / 0.58) * 0.8) * (0.75 + (1 - L.sun) * 0.15);
  const lean = 0.35 + L.sun * 2.2; // varjon siirtymä per korkeusmetri
  const stretch = 1 + L.sun * 1.4;
  const T = game.terrain;
  // Kori: korkeus maasta keskikohdassa
  const midX = (ws[0].x + ws[1].x) / 2;
  const span = Math.abs(ws[1].x - ws[0].x) + r * 2.4;
  const hc = Math.max(0, c.y - T.heightAt(c.x));
  const ac = fade * 0.8 * Math.max(0, 1 - hc / 7);
  drawGroundShadow(ctx, T, midX - hc * lean, span * stretch * (1 + hc * 0.08), 0.5 + hc * 0.08, ac);
  for (const w of ws) {
    const hw = Math.max(0, w.y - r - T.heightAt(w.x));
    const aw = fade * Math.max(0, 1 - hw / 3);
    drawGroundShadow(ctx, T, w.x - hw * lean - r * L.sun * 0.6, r * 2.6 * stretch * (1 + hw * 0.15), 0.3 + hw * 0.06, aw);
  }
}

// Yö: pimeys piirretään omaan valokarttaan, josta valot "pyyhkivät" pimeyttä pois
// (WebGL: valokartta-tekstuuri, kerrotaan näkymän päälle).
let lightMap = null;
function drawTimeOfDay(car) {
  const { warm, night } = dayPhase();
  car.lightsOn = night > 0.12;
  if (warm > 0.005) {
    ctx.fillStyle = `rgba(255,130,50,${warm})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (night <= 0.005) return;
  if (!lightMap || lightMap.width !== W || lightMap.height !== H) {
    lightMap = document.createElement('canvas');
    lightMap.width = W;
    lightMap.height = H;
  }
  const lc = lightMap.getContext('2d');
  lc.globalCompositeOperation = 'source-over';
  lc.clearRect(0, 0, W, H);
  const dark = lc.createLinearGradient(0, 0, 0, H);
  dark.addColorStop(0, `rgba(10,16,48,${night * 1.0})`);
  dark.addColorStop(1, `rgba(6,8,28,${Math.min(0.85, night * 1.35)})`);
  lc.fillStyle = dark;
  lc.fillRect(0, 0, W, H);

  const k = night / 0.58;
  const ch = car.chassis;
  const M = car.cfg.model;
  const lamps = [];
  if (car.lightsOn) {
    lamps.push({ l: M.headlight, len: 12, spread: 0.2, a: 0.62 });
    if (car.cfg.lightbar && (M.acc ? M.acc.roof : true)) {
      lamps.push({ l: [M.lightbarBeam[0], M.lightbarBeam[1] + (car.cfg.rack ? 0.18 : 0)], len: 17, spread: 0.3, a: 0.75 });
    }
  }
  // Sama interpoloitu asento kuin auton piirrossa, muuten valot värisevät.
  const cp = car.lerped(0, game.alpha);
  const cs = Math.cos(cp.a);
  const sn = Math.sin(cp.a);
  const shapes = lamps.map((L) => {
    const p = { x: cp.x + L.l[0] * cs - L.l[1] * sn, y: cp.y + L.l[0] * sn + L.l[1] * cs };
    const a = cp.a;
    const [sx, sy] = toScreen(p.x, p.y);
    return { ...L, sx, sy, ang: a, R: L.len * ppm };
  });
  const beamPath = (g, S) => {
    g.beginPath();
    g.moveTo(S.sx, S.sy);
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const d = -S.spread + (2 * S.spread * i) / n;
      const ang = -(S.ang - 0.05 + d);
      g.lineTo(S.sx + Math.cos(ang) * S.R, S.sy + Math.sin(ang) * S.R);
    }
    g.closePath();
  };
  // Pyyhitään pimeyttä: keila + pehmeä hehku lampun ympärillä + heikko valo auton ympärillä
  lc.globalCompositeOperation = 'destination-out';
  const [cx, cy] = toScreen(cp.x, cp.y);
  const amb = lc.createRadialGradient(cx, cy, 0, cx, cy, 3.2 * ppm);
  amb.addColorStop(0, 'rgba(0,0,0,0.35)');
  amb.addColorStop(1, 'rgba(0,0,0,0)');
  lc.fillStyle = amb;
  lc.fillRect(cx - 4 * ppm, cy - 4 * ppm, 8 * ppm, 8 * ppm);
  for (const S of shapes) {
    const g = lc.createRadialGradient(S.sx, S.sy, 0, S.sx, S.sy, S.R);
    g.addColorStop(0, `rgba(0,0,0,${S.a})`);
    g.addColorStop(0.35, `rgba(0,0,0,${S.a * 0.55})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lc.fillStyle = g;
    beamPath(lc, S);
    lc.fill();
    const halo = lc.createRadialGradient(S.sx, S.sy, 0, S.sx, S.sy, 1.1 * ppm);
    halo.addColorStop(0, 'rgba(0,0,0,0.9)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    lc.fillStyle = halo;
    lc.fillRect(S.sx - 1.2 * ppm, S.sy - 1.2 * ppm, 2.4 * ppm, 2.4 * ppm);
  }
  ctx.drawImage(lightMap, 0, 0);

  // Valon lämmin sävy lisätään päälle
  if (!shapes.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const S of shapes) {
    const g = ctx.createRadialGradient(S.sx, S.sy, 0, S.sx, S.sy, S.R);
    g.addColorStop(0, `rgba(255,226,160,${0.1 * k})`);
    g.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = g;
    beamPath(ctx, S);
    ctx.fill();
    const glow = ctx.createRadialGradient(S.sx, S.sy, 0, S.sx, S.sy, 0.5 * ppm);
    glow.addColorStop(0, `rgba(255,250,220,${0.9 * k})`);
    glow.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(S.sx - 0.6 * ppm, S.sy - 0.6 * ppm, 1.2 * ppm, 1.2 * ppm);
  }
  ctx.restore();
}

// ---------- Sää ----------
// Ruutukoordinaateissa liikkuvat hiukkaset; kamera liikuttaa niitä parallaksina.
const WEATHER = {
  maaseutu: { kind: 'leaf', n: 14 },
  suo: { kind: 'rain', n: 140 },
  hiekkakuoppa: { kind: 'dust', n: 70 },
  tunturi: { kind: 'snow', n: 130 },
};

function updateWeather(dt) {
  const cfg = WEATHER[game.levelId];
  if (!cfg) return;
  const w = game.weather || (game.weather = []);
  while (w.length < cfg.n) {
    w.push({ x: Math.random() * W, y: Math.random() * H, s: Math.random(), ph: Math.random() * 6.28 });
  }
  if (w.length > cfg.n) w.length = cfg.n;
  const dcx = (game.camX - (game.lastCamX ?? game.camX)) * ppm;
  const dcy = (game.camY - (game.lastCamY ?? game.camY)) * ppm;
  game.lastCamX = game.camX;
  game.lastCamY = game.camY;
  for (const q of w) {
    let vx = 0;
    let vy = 0;
    if (cfg.kind === 'snow') {
      vx = -15 + Math.sin(game.time * 1.3 + q.ph) * 20;
      vy = 30 + q.s * 40;
    } else if (cfg.kind === 'rain') {
      vx = -90;
      vy = 650 + q.s * 250;
    } else if (cfg.kind === 'dust') {
      vx = -220 - q.s * 260;
      vy = Math.sin(game.time * 2 + q.ph) * 25;
    } else {
      vx = -30 + Math.sin(game.time * 0.9 + q.ph) * 40;
      vy = 25 + q.s * 20;
    }
    const par = 0.5 + q.s * 0.5; // lähemmät liikkuvat enemmän
    q.x += vx * dt - dcx * par;
    q.y += vy * dt + dcy * par;
    if (q.x < -20) q.x += W + 40;
    if (q.x > W + 20) q.x -= W + 40;
    if (q.y > H + 20) q.y -= H + 40;
    if (q.y < -20) q.y += H + 40;
  }
}

function drawWeather() {
  const cfg = WEATHER[game.levelId];
  if (!cfg || !game.weather) return;
  ctx.save();
  for (const q of game.weather) {
    if (cfg.kind === 'snow') {
      ctx.fillStyle = `rgba(255,255,255,${0.5 + q.s * 0.4})`;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 1.2 + q.s * 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (cfg.kind === 'rain') {
      ctx.strokeStyle = `rgba(200,220,240,${0.25 + q.s * 0.3})`;
      ctx.lineWidth = 1 + q.s * 0.6;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(q.x + 2, q.y - 10 - q.s * 8);
      ctx.stroke();
    } else if (cfg.kind === 'dust') {
      ctx.fillStyle = `rgba(225,195,140,${0.15 + q.s * 0.3})`;
      ctx.fillRect(q.x, q.y, 2 + q.s * 3, 1.5 + q.s);
    } else {
      // Lehdet: pieniä keltaisia ja oransseja, kieppuvat
      ctx.fillStyle = q.s > 0.5 ? 'rgba(230,170,40,0.8)' : 'rgba(200,100,40,0.8)';
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(game.time * 2 + q.ph);
      ctx.beginPath();
      ctx.ellipse(0, 0, 4 + q.s * 2, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

// Matkatolpat 100 m välein ja ennätyslippu.
function drawMarkers(xMin, xMax) {
  const t = game.terrain;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const start = Math.ceil((xMin - SPAWN_X) / 100) * 100;
  for (let d = Math.max(100, start); SPAWN_X + d <= xMax + 4; d += 100) {
    const x = SPAWN_X + d;
    if (d % STAGE_LEN === 0) {
      drawStageGate(x, d / STAGE_LEN + 1);
      continue;
    }
    const [sx, sy] = toScreen(x, t.heightAt(x));
    const hgt = 1.6 * ppm;
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(sx - 0.05 * ppm, sy - hgt, 0.1 * ppm, hgt);
    ctx.fillStyle = '#f4efe0';
    const bw = 1.3 * ppm;
    const bh = 0.5 * ppm;
    ctx.fillRect(sx - bw / 2, sy - hgt - bh / 2, bw, bh);
    ctx.fillStyle = '#333';
    ctx.font = `bold ${Math.round(0.3 * ppm)}px system-ui, sans-serif`;
    ctx.fillText(`${d} m`, sx, sy - hgt);
  }

  const best = game.state === 'menu' ? save.best[game.levelId] || 0 : currentBest();
  if (best > 0) {
    const x = SPAWN_X + best;
    if (x >= xMin - 2 && x <= xMax + 2) {
      const [sx, sy] = toScreen(x, t.heightAt(x));
      const hgt = 2.6 * ppm;
      ctx.fillStyle = '#333';
      ctx.fillRect(sx - 0.04 * ppm, sy - hgt, 0.08 * ppm, hgt);
      ctx.fillStyle = '#e8b020';
      ctx.beginPath();
      ctx.moveTo(sx, sy - hgt);
      ctx.lineTo(sx + 0.9 * ppm, sy - hgt + 0.3 * ppm);
      ctx.lineTo(sx, sy - hgt + 0.6 * ppm);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(0.28 * ppm)}px system-ui, sans-serif`;
      ctx.fillText('ENNÄTYS', sx, sy - hgt - 0.3 * ppm);
    }
  }
}

// Vaiheportti: kaksi tolppaa ja banderolli.
function drawStageGate(x, n) {
  const t = game.terrain;
  const span = 3.4;
  const [lx, ly] = toScreen(x - span / 2, t.heightAt(x - span / 2));
  const [rx, ry] = toScreen(x + span / 2, t.heightAt(x + span / 2));
  const top = Math.min(ly, ry) - 3.2 * ppm;
  ctx.fillStyle = '#5a3d22';
  ctx.fillRect(lx - 0.07 * ppm, top, 0.14 * ppm, ly - top);
  ctx.fillRect(rx - 0.07 * ppm, top, 0.14 * ppm, ry - top);
  const bh = 0.6 * ppm;
  ctx.fillStyle = '#e07a10';
  ctx.fillRect(lx, top, rx - lx, bh);
  ctx.fillStyle = '#2a2a2a';
  const sq = bh / 2;
  for (let i = 0, sx = lx; sx < rx; i++, sx += sq) {
    ctx.fillRect(sx, top + (i % 2 ? sq : 0), Math.min(sq, rx - sx), sq);
  }
  ctx.fillStyle = '#f4efe0';
  ctx.fillRect(lx + sq * 1.2, top + 0.06 * ppm, rx - lx - sq * 2.4, bh - 0.12 * ppm);
  ctx.fillStyle = '#7a2620';
  ctx.font = `800 ${Math.round(0.36 * ppm)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`VAIHE ${n}`, (lx + rx) / 2, top + bh / 2);
}

function drawFloaters() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(Math.max(14, 0.45 * ppm))}px system-ui, sans-serif`;
  for (const f of game.floaters) {
    const [sx, sy] = toScreen(f.x, f.y + f.t * 1.5);
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.2);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(f.text, sx + 1.5, sy + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}

// Kierroslukumittarin arvot: dieselissä samat kuin äänessä, muuten oma arvio.
function updateGauge(dt, speed01, throttle, running) {
  const g = game.gauge;
  if (isElectric()) {
    const target = running ? throttle * (0.25 + 0.75 * (1 - speed01 * 0.5)) : 0;
    g.power += (target - g.power) * Math.min(1, dt * 5);
    return;
  }
  if (sound.ctx && sound.mode === 'diesel' && sound.started) {
    g.rpm = sound.rpm;
    g.gear = sound.gear;
    return;
  }
  const gears = game.low ? GEARS_L : GEARS_H;
  if (g.gear >= gears.length) g.gear = gears.length - 1;
  while (g.gear < gears.length - 1 && speed01 > gears[g.gear] * 0.96) g.gear++;
  while (g.gear > 0 && speed01 < gears[g.gear - 1] * 0.7) g.gear--;
  const lo = g.gear ? gears[g.gear - 1] * 0.6 : 0;
  const inGear = Math.min(1.08, Math.max(0, (speed01 - lo) / (gears[g.gear] - lo)));
  let target = IDLE_RPM + (MAX_RPM - IDLE_RPM) * inGear;
  if (throttle && speed01 < 0.05) target = Math.max(target, 1500);
  if (!running) target = 0;
  g.rpm += (target - g.rpm) * Math.min(1, dt * (target > g.rpm ? 6 : 4));
}

// Pyöreä mittari: kierrokset ja vaihde (diesel) tai teho (sähkö).
function drawGauge(cx, cy, r) {
  const g = game.gauge;
  const elec = isElectric();
  const a0 = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const scaleMax = elec ? 1 : 3500;
  const val = elec ? g.power : g.rpm;
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // Punainen alue / sähkössä vihreä tehokaari
  ctx.lineWidth = 4;
  ctx.strokeStyle = elec ? 'rgba(90,220,140,0.8)' : 'rgba(230,60,40,0.9)';
  ctx.beginPath();
  if (elec) ctx.arc(cx, cy, r - 5, a0, a0 + sweep * 0.25);
  else ctx.arc(cx, cy, r - 5, a0 + sweep * (MAX_RPM / scaleMax), a0 + sweep);
  ctx.stroke();
  // Asteikko
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  const ticks = elec ? 4 : 7;
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (sweep * i) / ticks;
    const big = elec || i % 2 === 0;
    ctx.lineWidth = big ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.lineTo(cx + Math.cos(a) * (r - (big ? 10 : 7)), cy + Math.sin(a) * (r - (big ? 10 : 7)));
    ctx.stroke();
  }
  // Teksti keskellä
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 17px system-ui, sans-serif';
  const gearText = elec ? '⚡' : (game.low ? 'L' : '') + (g.gear + 1);
  ctx.fillText(gearText, cx, cy + r * 0.36);
  ctx.font = '700 8px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(elec ? 'TEHO' : 'RPM', cx, cy + r * 0.66);
  if (!elec) {
    // Lukemat 0–3 (×1000)
    ctx.font = '700 8px system-ui, sans-serif';
    for (let k = 0; k <= 3; k++) {
      const a = a0 + sweep * ((k * 1000) / scaleMax);
      ctx.fillText(String(k), cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
    }
  }
  // Neula
  const frac = Math.max(0, Math.min(1.02, val / scaleMax));
  const a = a0 + sweep * frac;
  ctx.strokeStyle = '#ff5a3a';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 5, cy - Math.sin(a) * 5);
  ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
  ctx.stroke();
  ctx.fillStyle = '#ddd';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- Puulaatikot ----------
// Kevyitä fysiikkalaatikoita maastossa: rytinällä läpi, palkkioksi kolikoita.
const CRATE = 0.55; // sivun pituus (m)
const CRATE_COINS = 10;

function addCrate(x, y) {
  const body = game.world.createBody({ type: 'dynamic', position: planck.Vec2(x, y), angularDamping: 0.3 });
  body.createFixture(new planck.Box(CRATE / 2, CRATE / 2), { density: 0.35, friction: 0.6, userData: 'crate' });
  body.setSleepingAllowed(true);
  game.crates.push({ body, hit: false, x0: x, seed: Math.random() });
}

function updateCrates() {
  const t = game.terrain;
  const x = game.car.position.x;
  while (game.crateNextX < x + 45) {
    const cx = game.crateNextX;
    game.crateNextX += 70 + Math.random() * 110;
    if (t.isRocky(cx) || t.isRocky(cx + 2) || t.pitsInRange(cx - 3, cx + 5).length) continue;
    // Tasainen kohta: pino tai rivi
    const slope = Math.abs(t.heightAt(cx + 1) - t.heightAt(cx - 1)) / 2;
    if (slope > 0.25) continue;
    const kind = Math.random();
    const gy = (xx) => t.heightAt(xx) + CRATE / 2 + 0.01;
    if (kind < 0.4) {
      addCrate(cx, gy(cx));
      addCrate(cx + CRATE + 0.02, gy(cx + CRATE + 0.02));
      addCrate(cx + CRATE / 2, Math.max(gy(cx), gy(cx + CRATE)) + CRATE + 0.01);
    } else if (kind < 0.75) {
      for (let i = 0; i < 3; i++) addCrate(cx + i * (CRATE + 0.02), gy(cx + i * (CRATE + 0.02)));
    } else addCrate(cx, gy(cx));
  }
  const wx = game.car.wheels.map((w) => w.getPosition().x);
  const wMin = Math.min(...wx) + 0.2;
  const wMax = Math.max(...wx) - 0.2;
  const carBodies = game.car.bodies;
  for (const c of game.crates) {
    // Auton alle kiilautunut laatikko murskautuu (ei jää pohjasta kiinni).
    const cp = c.body.getPosition();
    if (cp.x > wMin && cp.x < wMax && cp.y < game.car.position.y + 0.2) c.smash = true;
    // Auton puskema laatikko hajoaa hetken päästä, ettei auto työnnä edellään laatikkoriviä.
    if (!c.smash && touchesAny(c.body, carBodies)) {
      c.push = (c.push || 0) + DT;
      if (c.push > 0.25) c.smash = true;
    }
    if (c.hit && !c.smash) {
      c.hitT = (c.hitT || 0) + DT;
      if (c.hitT > 0.7 + c.seed * 0.6) c.smash = true;
      else continue;
    }
    const v = c.body.getLinearVelocity().length();
    if (c.smash || v > 2.2 || Math.abs(c.body.getAngle()) > 0.6) {
      if (c.smash && !c.gone) {
        c.gone = true;
        crateShards(c);
      }
      if (c.hit) continue;
      c.hit = true;
      game.runCoins += CRATE_COINS;
      game.run.crates = (game.run.crates || 0) + 1;
      const p = c.body.getPosition();
      // Samanaikaiset rikkoutumiset yhdeksi tekstiksi (ei päällekkäistä sotkua)
      const prev = game.floaters.find((f) => f.crates && f.t < 0.6);
      if (prev) {
        prev.crates++;
        prev.text = `RYTINÄ ×${prev.crates} +${prev.crates * CRATE_COINS}`;
        prev.t = Math.min(prev.t, 0.15);
      } else game.floaters.push({ x: p.x, y: p.y + 0.8, text: `RYTINÄ +${CRATE_COINS}`, t: 0, color: '#ffcf7a', crates: 1 });
      sound.thump(0.25, 220);
      sound.tick(0.12, 1800, 0.05);
      for (let i = 0; i < 8; i++) {
        game.particles.push({
          x: p.x, y: p.y, vx: (Math.random() - 0.3) * 5, vy: 1 + Math.random() * 3, t: 0,
          life: 0.6 + Math.random() * 0.4, size: 0.04 + Math.random() * 0.05, color: '#b98a4e',
        });
      }
    }
  }
  // Taakse jääneet pois
  game.crates = game.crates.filter((c) => {
    if (!c.gone && c.body.getPosition().x > x - 30 && c.body.getPosition().y > -400) return true;
    game.world.destroyBody(c.body);
    return false;
  });
}

function touchesAny(body, others) {
  for (let e = body.getContactList(); e; e = e.next) {
    if (e.contact.isTouching() && others.includes(e.other)) return true;
  }
  return false;
}

// Rikkoutuva laatikko: lautoja ja säleitä lentää.
function crateShards(c) {
  const p = c.body.getPosition();
  const v = c.body.getLinearVelocity();
  const cv = game.car.chassis.getLinearVelocity();
  sound.thump(0.18, 260);
  for (let i = 0; i < 6; i++) {
    game.shards.push({
      x: p.x + (Math.random() - 0.5) * CRATE,
      y: p.y + (Math.random() - 0.5) * CRATE,
      vx: v.x * 0.5 + cv.x * 0.6 + (Math.random() - 0.3) * 4,
      vy: 1.5 + Math.random() * 3.5,
      a: Math.random() * Math.PI,
      va: (Math.random() - 0.5) * 18,
      len: CRATE * (0.45 + Math.random() * 0.55),
      t: 0,
      life: 1.1 + Math.random() * 0.6,
    });
  }
  for (let i = 0; i < 6; i++) {
    game.particles.push({
      x: p.x, y: p.y, vx: (Math.random() - 0.3) * 4, vy: 0.5 + Math.random() * 2, t: 0,
      life: 0.5 + Math.random() * 0.4, size: 0.03 + Math.random() * 0.04, color: '#c9a06a',
    });
  }
}

function updateShards(dt) {
  const t = game.terrain;
  for (const s of game.shards) {
    s.t += dt;
    s.vy -= 9.8 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.a += s.va * dt;
    const gy = t.heightAt(s.x) + 0.03;
    if (s.y < gy) {
      // Lauta pomppaa ja jää maahan
      s.y = gy;
      s.vy = Math.abs(s.vy) * 0.25;
      s.vx *= 0.5;
      s.va *= 0.4;
      if (s.vy < 0.4) {
        s.vy = 0;
        s.va = 0;
        s.vx *= 0.8;
        // Maassa lauta asettuu maan suuntaiseksi
        const slope = Math.atan2(t.heightAt(s.x + 0.2) - t.heightAt(s.x - 0.2), 0.4);
        s.a = slope;
      }
    }
  }
  game.shards = game.shards.filter((s) => s.t < s.life + 2.5);
}

function drawShards(xMin, xMax) {
  if (!game.shards) return;
  ctx.lineCap = 'butt';
  for (const s of game.shards) {
    if (s.x < xMin - 1 || s.x > xMax + 1) continue;
    const fade = Math.max(0, Math.min(1, (s.life + 2.5 - s.t) / 0.8));
    if (fade <= 0) continue;
    ctx.globalAlpha = fade;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.fillStyle = '#b98a4e';
    ctx.fillRect(-s.len / 2, -0.045, s.len, 0.09);
    ctx.fillStyle = '#6e4a22';
    ctx.fillRect(-s.len / 2, 0.025, s.len, 0.02);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawCrates(xMin, xMax) {
  const h = CRATE / 2;
  for (const c of game.crates) {
    const p = c.body.getPosition();
    if (p.x < xMin - 1 || p.x > xMax + 1) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(c.body.getAngle());
    ctx.fillStyle = c.hit ? '#a0763e' : '#b98a4e';
    ctx.fillRect(-h, -h, CRATE, CRATE);
    ctx.strokeStyle = '#6e4a22';
    ctx.lineWidth = 0.04;
    ctx.strokeRect(-h + 0.02, -h + 0.02, CRATE - 0.04, CRATE - 0.04);
    // Laudat ja vinotuki
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (const y of [-h / 3, h / 3]) {
      ctx.moveTo(-h + 0.03, y);
      ctx.lineTo(h - 0.03, y);
    }
    ctx.stroke();
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(-h + 0.05, -h + 0.05);
    ctx.lineTo(h - 0.05, h - 0.05);
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- Linnut ----------
// Parvia maassa; ne pyrähtävät lentoon, kun auto lähestyy.
const BIRD_LOOK = {
  maaseutu: { body: '#1d1d1f', wing: '#2a2a2e', beak: '#333' }, // varikset
  suo: { body: '#5a4a36', wing: '#3e3226', beak: '#e0a020' }, // sorsat
  hiekkakuoppa: { body: '#f2f2ee', wing: '#9aa0a6', beak: '#e8b020' }, // lokit
  tunturi: { body: '#f7f7f4', wing: '#ffffff', beak: '#222' }, // riekot
};

function updateBirds(dt) {
  const car = game.car;
  const cx = car.position.x;
  const t = game.terrain;
  // Uusia parvia edessä
  while (game.birdNextX < cx + 60) {
    const x0 = game.birdNextX;
    game.birdNextX += 70 + Math.random() * 90;
    if (t.isRocky(x0) || t.pitsInRange(x0 - 1, x0 + 6).length) continue;
    const n = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 0.7 + Math.random() * 0.5;
      game.birds.push({ x, y: t.heightAt(x), vx: 0, vy: 0, fly: false, ph: Math.random() * 6, delay: Math.random() * 0.35, dir: 1 });
    }
  }
  let scared = 0;
  const speed = Math.abs(car.forwardSpeed());
  for (const b of game.birds) {
    if (!b.fly) {
      b.ph += dt * (2 + Math.random());
      const near = b.x - cx;
      if (b.scare || (near < 9 + speed * 0.6 && near > -4 && (speed > 0.5 || near < 4))) {
        b.delay -= dt;
        if (b.delay <= 0) {
          b.fly = true;
          b.vx = 3 + Math.random() * 3 + Math.max(0, car.forwardSpeed()) * 0.4;
          b.vy = 2.5 + Math.random() * 2;
          scared++;
        }
      }
    } else {
      b.ph += dt * 18;
      b.vy += dt * 1.2;
      b.vx += dt * 1.5;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
  }
  if (scared && game.state === 'playing') sound.flutter(Math.min(5, scared));
  game.birds = game.birds.filter((b) => b.x > cx - 30 && b.y < t.heightAt(b.x) + 40);
}

function drawBirds(xMin, xMax) {
  const L = BIRD_LOOK[game.levelId] || BIRD_LOOK.maaseutu;
  for (const b of game.birds) {
    if (b.x < xMin - 1 || b.x > xMax + 1) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(1.6, 1.6);
    if (!b.fly) {
      // Istuva lintu: nokkii välillä maata
      const peck = Math.max(0, Math.sin(b.ph)) > 0.92 ? 1 : 0;
      ctx.fillStyle = L.body;
      ctx.beginPath();
      ctx.ellipse(0, 0.13, 0.13, 0.08, -0.15, 0, Math.PI * 2);
      ctx.fill();
      const hx = 0.11;
      const hy = peck ? 0.1 : 0.22;
      ctx.beginPath();
      ctx.arc(hx, hy, 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = L.wing;
      ctx.beginPath();
      ctx.ellipse(-0.03, 0.14, 0.09, 0.045, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = L.beak;
      ctx.fillRect(hx + 0.04, hy - 0.012, 0.05, 0.024);
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 0.015;
      ctx.beginPath();
      ctx.moveTo(-0.01, 0.06);
      ctx.lineTo(-0.01, 0);
      ctx.moveTo(0.03, 0.06);
      ctx.lineTo(0.03, 0);
      ctx.stroke();
    } else {
      // Lentävä lintu: siivet räpyttävät
      const flap = Math.sin(b.ph) * 0.22;
      ctx.rotate(Math.atan2(b.vy, b.vx) * 0.4);
      ctx.fillStyle = L.body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.14, 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0.13, 0.02, 0.045, 0, Math.PI * 2);
      ctx.fill();
      // Pyrstö
      ctx.beginPath();
      ctx.moveTo(-0.12, 0);
      ctx.lineTo(-0.22, 0.04);
      ctx.lineTo(-0.22, -0.04);
      ctx.fill();
      // Siipi: kolmio, jonka kärki heilahtaa ylös ja alas
      ctx.fillStyle = L.wing;
      ctx.beginPath();
      ctx.moveTo(0.06, 0.01);
      ctx.lineTo(-0.07, 0.01);
      ctx.lineTo(-0.1, 0.01 + flap * 1.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------- Saavutukset ----------
function unlockAchievement(a) {
  game.runCoins += ACHIEVEMENT_REWARD;
  showToast(`${a.icon} Saavutus: ${a.name}! +${ACHIEVEMENT_REWARD}`, 3.5);
  const p = game.car.position;
  game.floaters.push({ x: p.x, y: p.y + 3.4, text: `${a.icon} ${a.name.toUpperCase()}`, t: 0, color: '#ffe27a' });
  sound.stage();
  writeSave(save);
}

// ---------- Haamuauto: oman ennätysajon toisinto ----------
const GHOST_EVERY = 6; // askelta näytteiden välillä (0,1 s)

function ghostKey() {
  return 'maastoajo.ghost.' + (game.daily ? 'daily.' + save.daily.key : game.levelId);
}

function loadGhost() {
  game.ghost = null;
  game.ghostCar = null;
  if (save.ghostOn === false) return;
  try {
    const g = JSON.parse(localStorage.getItem(ghostKey()) || 'null');
    // v2: [x, korkeus maasta] -parit (vanhat haamut sidottuja vanhaan maastoon)
    if (!g || g.v !== 2 || !Array.isArray(g.p) || g.p.length < 4) return;
    const model = CAR_MODELS[g.car] ? g.car : 'bj40';
    const cfg = buildVehicleConfig(save.upgrades, g.color || save.color, model);
    // Oma piirto-olio erillisessä maailmassa: ei törmää mihinkään.
    game.ghostCar = new Vehicle(new planck.World({ gravity: planck.Vec2(0, 0) }), 0, 0, cfg, LEVELS[game.levelId]);
    game.ghost = g;
  } catch (e) {
    game.ghost = null;
  }
}

// Auton asento maanpinnalla kohdassa x (pyörät maassa), annetulla mallilla.
// Jokainen ajo arpoo uuden maaston, joten haamu tallentaa vain etenemisen ja
// korkeuden maanpinnasta ja piirretään aina nykyisen maaston päälle.
function groundPose(cfg, x) {
  const t = game.terrain;
  const r = cfg.wheelRadius;
  const rx = x + cfg.rearWheelX;
  const fx = x + cfg.frontWheelX;
  const ry = t.heightAt(rx) + r;
  const fy = t.heightAt(fx) + r;
  const a = Math.atan2(fy - ry, fx - rx);
  const u = (cfg.rearWheelX + cfg.frontWheelX) / 2;
  const v = cfg.wheelY;
  const mx = (rx + fx) / 2;
  const my = (ry + fy) / 2;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return { x: mx - (u * cos - v * sin), y: my - (u * sin + v * cos), a, w: [{ x: rx, y: ry }, { x: fx, y: fy }] };
}

function recordGhost() {
  if (game.runSteps++ % GHOST_EVERY) return;
  if (game.ghostRec.length > 2 * 6000) return;
  const p = game.car.chassis.getPosition();
  const lift = Math.max(-0.5, Math.min(12, p.y - groundPose(game.cfg, p.x).y));
  game.ghostRec.push(Math.round(p.x * 100) / 100, Math.round(lift * 100) / 100);
}

function saveGhost() {
  if (game.ghostRec.length < 2 * 20) return;
  try {
    if (game.daily) {
      // Vain tämän päivän haamu säilytetään
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('maastoajo.ghost.daily.')) localStorage.removeItem(k);
      }
    }
    localStorage.setItem(ghostKey(), JSON.stringify({ v: 2, car: save.car, color: save.color, d: game.distance, p: game.ghostRec }));
  } catch (e) {
    /* tila täynnä: haamu jää tallentamatta */
  }
}

function toggleGhost() {
  save.ghostOn = save.ghostOn === false;
  writeSave(save);
  if (save.ghostOn && game.state === 'playing') loadGhost();
  if (!save.ghostOn) game.ghost = null;
  showToast(save.ghostOn ? 'Haamuauto näkyvissä' : 'Haamuauto piilotettu', 1.4);
}

function drawGhost() {
  const g = game.ghost;
  const gc = game.ghostCar;
  if (!g || !gc || game.state === 'menu') return;
  const n = g.p.length / 2;
  const f = Math.min(n - 1, (game.runSteps - 1 + game.alpha) / GHOST_EVERY);
  const i = Math.max(0, Math.min(n - 2, Math.floor(f)));
  const u = Math.max(0, Math.min(1, f - i));
  const P = g.p;
  const L = (k) => P[i * 2 + k] + (P[(i + 1) * 2 + k] - P[i * 2 + k]) * u;
  const gx = L(0);
  // Ei piirretä, jos haamu on kaukana näkymän ulkopuolella
  if (Math.abs(gx - game.camX) > 40) return;
  const lift = L(1);
  const pose = groundPose(gc.cfg, gx);
  // Ilmassa haamu nousee suoraan ylös; maassa se seuraa pintaa
  const c = { x: pose.x, y: pose.y + lift, a: pose.a };
  const wl = Math.max(0, lift);
  const wheels = pose.w.map((w) => ({ x: w.x, y: w.y + wl }));
  const done = f >= n - 1;
  ctx.save();
  ctx.globalAlpha = done ? 0.18 : 0.34;
  gc.dirt = 0;
  gc.lightsOn = game.car.lightsOn;
  gc.drawAt(ctx, c, wheels);
  ctx.restore();
  // Nimilappu
  ctx.save();
  ctx.translate(c.x, c.y + 1.9);
  ctx.scale(1 / ppm, -1 / ppm);
  ctx.globalAlpha = 0.75;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(`👻 ${g.d} m`, 0, 0);
  ctx.restore();
}

// ---------- Mutaroiskeet ruudulla ----------
function addSplat(kind) {
  const look = PIT_LOOK[kind] || PIT_LOOK.mud;
  const r = (10 + Math.random() * 26) * Math.max(0.7, W / 1100);
  // Epäsäännöllinen läiskä: säde vaihtelee kulman mukaan (pari aaltoa + kohinaa)
  const n = 18;
  const ph1 = Math.random() * 6.28, ph2 = Math.random() * 6.28;
  const edge = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    edge.push(0.78 + 0.14 * Math.sin(a * 3 + ph1) + 0.08 * Math.sin(a * 5 + ph2) + Math.random() * 0.12);
  }
  // Roiskepisarat lentävät yhteen suuntaan (sinne mistä kokkare tuli)
  const dir = Math.random() * Math.PI * 2;
  const drops = [];
  const nd = 3 + Math.floor(Math.random() * 5);
  for (let k = 0; k < nd; k++) {
    const a = dir + (Math.random() - 0.5) * 1.8;
    const d = r * (1.1 + Math.random() * 1.1);
    drops.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.06 + Math.random() * 0.13)]);
  }
  // 0–2 valumaa alareunasta
  const drips = [];
  const ndr = Math.random() < 0.35 ? 0 : Math.random() < 0.7 ? 1 : 2;
  for (let k = 0; k < ndr; k++) {
    drips.push({ x: (Math.random() - 0.5) * r * 1.1, w: r * (0.1 + Math.random() * 0.1), len: r * (0.6 + Math.random() * 1.4), d: 0 });
  }
  game.splats.push({
    x: W * (0.05 + Math.random() * 0.9),
    y: H * (0.2 + Math.random() * 0.75),
    r,
    rot: Math.random() * Math.PI * 2,
    edge,
    drops,
    drips,
    color: look.splash,
    rim: look.top,
    t: 0,
    life: 2.5 + Math.random() * 2,
  });
}

function splatPath(s, outlineOnly) {
  const n = s.edge.length;
  const pts = s.edge.map((e, k) => {
    const a = (k / n) * Math.PI * 2 + s.rot;
    return [s.x + Math.cos(a) * s.r * e, s.y + Math.sin(a) * s.r * e];
  });
  // Pehmeä ääriviiva: kaaret pisteiden puoliväleistä
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let k = 0; k < n; k++) {
    const p = pts[k], q = pts[(k + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
  if (outlineOnly) return;
  for (const [dx, dy, rr] of s.drops) {
    ctx.moveTo(s.x + dx + rr, s.y + dy);
    ctx.arc(s.x + dx, s.y + dy, rr, 0, Math.PI * 2);
  }
  // Valumat: kapeneva noru ja pisara päässä
  for (const d of s.drips) {
    if (d.d < 1) continue;
    // Kierretään samaan suuntaan kuin läiskä, muuten päällekkäinen kohta jää reiäksi.
    const x0 = s.x + d.x, y0 = s.y;
    ctx.moveTo(x0 + d.w, y0);
    ctx.quadraticCurveTo(x0 + d.w * 0.4, y0 + s.r * 0.3 + d.d * 0.6, x0 + d.w * 0.45, y0 + s.r * 0.3 + d.d);
    ctx.arc(x0, y0 + s.r * 0.3 + d.d, d.w * 0.45, 0, Math.PI, false);
    ctx.quadraticCurveTo(x0 - d.w * 0.4, y0 + s.r * 0.3 + d.d * 0.6, x0 - d.w, y0);
    ctx.closePath();
  }
}

function drawSplats() {
  if (!game.splats || !game.splats.length || game.state === 'menu') return;
  ctx.save();
  for (const s of game.splats) {
    s.t += 1 / 60;
    if (game.state === 'playing') {
      for (const d of s.drips) d.d = Math.min(d.len, d.d + d.len / 70);
    }
    const a = Math.max(0, 1 - Math.max(0, s.t - s.life * 0.6) / (s.life * 0.4));
    // Yksi polku ja yksi täyttö: päällekkäiset osat eivät tummu.
    ctx.globalAlpha = 0.72 * a;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    splatPath(s);
    ctx.fill();
    // Tummempi reuna antaa läiskälle paksuutta
    ctx.globalAlpha = 0.25 * a;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = Math.max(1, s.r * 0.06);
    ctx.beginPath();
    splatPath(s, true); // vain läiskän reuna: valumien ääriviivat eivät saa näkyä sen sisällä
    ctx.stroke();
    // Märkä kiilto
    ctx.globalAlpha = 0.4 * a;
    ctx.fillStyle = s.rim;
    ctx.beginPath();
    ctx.ellipse(s.x - s.r * 0.3, s.y - s.r * 0.32, s.r * 0.26, s.r * 0.1, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  game.splats = game.splats.filter((s) => s.t < s.life);
}

// ---------- Kahlaus ----------
// Ilmanoton paikka korin koordinaatistossa: snorkkelilla katon tasalla.
function intakePoint(cfg) {
  const A = cfg.model.acc || {};
  if (cfg.snorkel) return A.snorkel ? [A.snorkel[0], A.snorkel[2]] : [0.9, 1.05];
  return A.snorkel ? [A.snorkel[0], A.snorkel[1]] : [0.9, 0.2];
}

function updateWater(pit) {
  const { car, cfg, terrain } = game;
  let under = false;
  if (pit && pit.kind === 'water') {
    // Vesi pesee loskan pois
    if (game.mud > 0.3) car.dirt = Math.max(0, car.dirt - 0.12 * game.mud * DT);
    if (!cfg.model.electric) {
      const [ix, iy] = intakePoint(cfg);
      const ip = car.chassis.getWorldPoint(planck.Vec2(ix, iy));
      // Keula-aalto: kova vauhti nostaa vettä konepellille
      const v = Math.abs(car.forwardSpeed());
      game.bowWave = Math.min(0.5, Math.max(0, v - 2.5) * 0.06);
      const excess = terrain.pitAt(ip.x) === pit ? terrain.pitSurface(pit, ip.x) + game.bowWave - ip.y : -1;
      under = excess > 0;
      game.drownRate = 0.6 + 6 * Math.max(0, excess);
    }
  }
  if (under) {
    game.drown += DT * game.drownRate;
    if (!game.drownWarned) {
      game.drownWarned = true;
      showToast(cfg.snorkel ? 'Vettä ilmanottoon! Peruuta!' : 'Vettä ilmanottoon! Peruuta – snorkkeli auttaisi', 2.5);
      sound.warn();
    }
    if (Math.random() < 0.15) sound.squelch('water');
    if (game.drown > 1.1) crash('Moottori kasteli!');
  } else {
    game.drown = Math.max(0, game.drown - DT * 0.6);
    if (game.drown === 0) game.drownWarned = false;
  }
}

// ---------- Hirvet ja porot ----------
const LEVEL_ANIMAL = { maaseutu: 'hirvi', suo: 'hirvi', tunturi: 'poro' };
const ANIMAL_NAME = { hirvi: 'Hirvi', poro: 'Poro' };
const ANIMAL_PENALTY = 40;
const ANIMAL_BONUS = 15;

function updateAnimals() {
  const kind = LEVEL_ANIMAL[game.levelId];
  if (!kind) return;
  const { car, terrain } = game;
  const x = car.position.x;
  while (game.animalNextX < x + 60 + ANIMAL_SIGN_DIST) {
    const ax = game.animalNextX;
    game.animalNextX += 260 + Math.random() * 220;
    if (terrain.isRocky(ax) || terrain.isRocky(ax + 3) || terrain.pitsInRange(ax - 6, ax + 6).length) continue;
    const slope = Math.abs(terrain.heightAt(ax + 1) - terrain.heightAt(ax - 1)) / 2;
    if (slope > 0.3) continue;
    game.animals.push({ x: ax, kind, state: 'idle', vx: 0, t: Math.random() * 5, fade: 1, warned: false });
  }
  const front = x + (game.cfg.model.length || 4.2) / 2;
  for (const a of game.animals) {
    a.t += DT;
    if (a.state === 'idle') {
      const dx = a.x - x;
      if (!a.warned && dx > 0 && dx < 40) {
        a.warned = true;
        const tips = save.tips.animal || 0;
        if (tips < 4) {
          showToast(`${ANIMAL_NAME[a.kind]} tiellä! Tööttää: T / 📯`, 3);
          save.tips.animal = tips + 1;
          writeSave(save);
        }
      }
      if (front > a.x - 0.9 && x < a.x + 1) {
        const v = car.forwardSpeed();
        if (v > 3) {
          // Törmäys: auto pysähtyy rytinällä, eläin säikähtää karkuun (selviää säikähdyksellä).
          const lv = car.chassis.getLinearVelocity();
          for (const b of car.bodies) {
            const bv = b.getLinearVelocity();
            b.setLinearVelocity(planck.Vec2(bv.x * 0.3, bv.y));
          }
          const pen = Math.min(game.runCoins, ANIMAL_PENALTY);
          game.runCoins -= pen;
          game.shake = Math.max(game.shake, 0.3);
          vibrate(120);
          sound.thump(0.6, 90);
          game.floaters.push({ x: a.x, y: car.position.y + 2.4, text: `${a.kind === 'poro' ? 'POROKOLARI' : 'HIRVIKOLARI'} −${pen}`, t: 0, color: '#ff7a6a' });
          void lv;
        }
        a.state = 'flee';
      }
    } else {
      a.vx = Math.min(8, a.vx + 14 * DT);
      a.x += a.vx * DT;
      a.fade = Math.max(0, a.fade - DT * 0.8);
    }
  }
  game.animals = game.animals.filter((a) => a.fade > 0 && a.x > x - 40);
}

function scareAnimals(x) {
  if (!game.animals) return;
  for (const a of game.animals) {
    const dx = a.x - x;
    if (a.state !== 'idle' || dx < -2 || dx > 40) continue;
    a.state = 'flee';
    game.runCoins += ANIMAL_BONUS;
    game.run.animals = (game.run.animals || 0) + 1;
    save.stats.animals = (save.stats.animals || 0) + 1;
    game.floaters.push({ x: a.x, y: game.terrain.heightAt(a.x) + 3, text: `TÖÖT! +${ANIMAL_BONUS}`, t: 0, color: '#ffe27a' });
  }
}

// Varoitusmerkki (keltainen kolmio) hyvissä ajoin ennen eläintä.
const ANIMAL_SIGN_DIST = 45;
function drawAnimalSign(a) {
  const sx = a.x - ANIMAL_SIGN_DIST;
  const t = game.terrain;
  if (t.pitAt(sx)) return;
  const gy = t.heightAt(sx);
  const post = 1.5;
  const side = 1.1;
  const hgt = side * 0.866;
  const cy = gy + post + hgt * 0.35; // kolmion keskikohta
  ctx.save();
  // Tolppa
  ctx.fillStyle = '#7c8288';
  ctx.fillRect(sx - 0.035, gy - 0.1, 0.07, post + 0.2);
  // Kolmio: punainen reuna, keltainen pohja
  const tri = (k) => {
    ctx.beginPath();
    ctx.moveTo(sx, cy + hgt * 0.62 * k);
    ctx.lineTo(sx - (side / 2) * k, cy - hgt * 0.38 * k);
    ctx.lineTo(sx + (side / 2) * k, cy - hgt * 0.38 * k);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#c8261e';
  ctx.strokeStyle = '#c8261e';
  ctx.lineWidth = 0.08;
  tri(1);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f4c21a';
  tri(0.72);
  ctx.fill();
  // Siluetti (pää vasemmalle, samoin kuin eläin)
  ctx.translate(sx + 0.06, cy - hgt * 0.24);
  const k = 0.155;
  ctx.scale(k, k);
  const moose = a.kind === 'hirvi';
  ctx.fillStyle = '#1a1a1a';
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.17;
  // Jalat: etu- ja takapari hieman harallaan
  for (const [x0, x1] of [[-0.55, -0.7], [-0.4, -0.35], [0.45, 0.4], [0.6, 0.75]]) {
    ctx.beginPath();
    ctx.moveTo(x0, 0.95);
    ctx.lineTo(x1, 0);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, 1.18, 0.8, 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  if (moose) {
    ctx.beginPath();
    ctx.ellipse(-0.42, 1.36, 0.38, 0.26, 0.3, 0, Math.PI * 2); // säkä
    ctx.fill();
  }
  ctx.lineWidth = 0.24;
  ctx.beginPath();
  ctx.moveTo(-0.6, 1.3);
  ctx.lineTo(-0.98, moose ? 1.6 : 1.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-1.12, moose ? 1.52 : 1.82, moose ? 0.3 : 0.24, 0.13, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  if (moose) {
    // Lapiosarvet
    ctx.moveTo(-0.95, 1.7);
    ctx.quadraticCurveTo(-0.9, 2.05, -0.55, 2.0);
    ctx.lineTo(-0.7, 1.75);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.moveTo(-0.95, 1.95);
    ctx.lineTo(-0.85, 2.45);
    ctx.lineTo(-0.6, 2.6);
    ctx.moveTo(-0.88, 2.2);
    ctx.lineTo(-1.15, 2.35);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAnimals(xMin, xMax) {
  for (const a of game.animals || []) {
    const sx = a.x - ANIMAL_SIGN_DIST;
    if (sx > xMin - 2 && sx < xMax + 2) drawAnimalSign(a);
  }
  for (const a of game.animals || []) {
    if (a.x < xMin - 3 || a.x > xMax + 3) continue;
    const gy = game.terrain.heightAt(a.x);
    ctx.save();
    // Karkuun lähtiessä eläin loikkii metsään (pienenee ja haalistuu)
    const far = 1 - a.fade;
    ctx.globalAlpha = a.fade;
    ctx.translate(a.x, gy + far * 1.2);
    const sc = (a.kind === 'poro' ? 0.8 : 1.15) * (1 - far * 0.35);
    ctx.scale(sc, sc);
    drawDeer(ctx, a);
    ctx.restore();
  }
}

// Sivuprofiili, pää vasemmalle (kohti tulevaa autoa); pakeneva kääntyy oikealle.
function drawDeer(g, a) {
  const moose = a.kind === 'hirvi';
  const run = a.state === 'flee';
  if (run) g.scale(-1, 1);
  const body = moose ? '#4a3424' : '#7b6a58';
  const dark = moose ? '#2e2016' : '#56483a';
  const legH = moose ? 1.15 : 1.0;
  const ph = run ? a.t * 14 : 0;
  // Jalat
  g.strokeStyle = dark;
  g.lineWidth = 0.11;
  g.lineCap = 'round';
  const legs = [-0.55, -0.4, 0.45, 0.6];
  legs.forEach((lx, i) => {
    const sw = run ? Math.sin(ph + i * 1.6) * 0.35 : 0;
    g.beginPath();
    g.moveTo(lx, legH);
    g.lineTo(lx + sw * 0.5, legH * 0.5);
    g.lineTo(lx + sw, 0.02);
    g.stroke();
  });
  // Runko (hirvellä korkea säkä)
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, legH + 0.32, 0.85, 0.38, 0, 0, Math.PI * 2);
  g.fill();
  if (moose) {
    g.beginPath();
    g.ellipse(-0.45, legH + 0.5, 0.42, 0.32, 0.3, 0, Math.PI * 2);
    g.fill();
  }
  // Kaula ja pää
  const bob = run ? 0 : Math.sin(a.t * 1.3) * 0.08;
  const hx = -1.15;
  const hy = legH + (moose ? 0.75 : 0.95) + bob;
  g.strokeStyle = body;
  g.lineWidth = moose ? 0.32 : 0.24;
  g.beginPath();
  g.moveTo(-0.65, legH + 0.45);
  g.lineTo(hx + 0.2, hy);
  g.stroke();
  g.fillStyle = moose ? dark : body;
  g.beginPath();
  g.ellipse(hx, hy - 0.05, moose ? 0.34 : 0.26, moose ? 0.17 : 0.13, -0.35, 0, Math.PI * 2);
  g.fill();
  if (!moose) {
    // Valkoinen kaulus
    g.fillStyle = '#e8e2d6';
    g.beginPath();
    g.ellipse(-0.82, legH + 0.55, 0.16, 0.22, 0.5, 0, Math.PI * 2);
    g.fill();
  } else {
    // Parta
    g.strokeStyle = dark;
    g.lineWidth = 0.06;
    g.beginPath();
    g.moveTo(hx + 0.12, hy - 0.18);
    g.lineTo(hx + 0.1, hy - 0.42);
    g.stroke();
  }
  // Silmä
  g.fillStyle = '#111';
  g.beginPath();
  g.arc(hx - 0.02, hy + 0.04, 0.035, 0, Math.PI * 2);
  g.fill();
  // Sarvet: hirvellä lapiot, porolla haarat
  g.strokeStyle = moose ? '#c9b48a' : '#d8ccb2';
  g.fillStyle = '#c9b48a';
  g.lineWidth = 0.06;
  const ax0 = hx + 0.18;
  const ay0 = hy + 0.12;
  if (moose) {
    for (const s of [1, -0.6]) {
      g.beginPath();
      g.moveTo(ax0, ay0);
      g.quadraticCurveTo(ax0 + 0.2 * s, ay0 + 0.25, ax0 + 0.55 * s, ay0 + 0.32);
      g.lineTo(ax0 + 0.62 * s, ay0 + 0.55);
      g.lineTo(ax0 + 0.42 * s, ay0 + 0.4);
      g.lineTo(ax0 + 0.3 * s, ay0 + 0.58);
      g.lineTo(ax0 + 0.15 * s, ay0 + 0.28);
      g.closePath();
      g.fill();
    }
  } else {
    g.beginPath();
    g.moveTo(ax0, ay0);
    g.quadraticCurveTo(ax0 + 0.35, ay0 + 0.4, ax0 + 0.2, ay0 + 0.85);
    g.moveTo(ax0 + 0.22, ay0 + 0.35);
    g.lineTo(ax0 + 0.45, ay0 + 0.5);
    g.moveTo(ax0 + 0.28, ay0 + 0.62);
    g.lineTo(ax0 + 0.5, ay0 + 0.78);
    g.moveTo(ax0 + 0.05, ay0 + 0.15);
    g.lineTo(ax0 - 0.18, ay0 + 0.32);
    g.stroke();
  }
  // Häntätupsu
  g.fillStyle = moose ? dark : '#e8e2d6';
  g.beginPath();
  g.ellipse(0.85, legH + 0.42, 0.1, 0.06, 0.4, 0, Math.PI * 2);
  g.fill();
}

// ---------- Hinausauto: jatka ajoa kerran kolikoilla ----------
function towCost() {
  return 100 + 30 * game.stage;
}

function canTow() {
  return !game.towed && game.crashReason !== 'Ajo keskeytetty' && save.coins >= towCost();
}

function towAndContinue() {
  if (!canTow()) return;
  const cost = towCost();
  save.coins -= cost;
  game.towed = true;
  const t = game.terrain;
  // Turvallinen paikka: ennen kuoppaa tai kivikkoa, josta jäätiin
  let x = game.car.position.x;
  const pit = t.pitAt(x) || t.pitAt(x + 3);
  if (pit) x = pit.start - 5;
  const z = t.zoneAt(x) || t.zoneAt(x + 3);
  if (z) x = z.start - 5;
  x = Math.max(SPAWN_X, x);
  const cfg = game.cfg;
  const dirt = game.car.dirt;
  const dirtColor = game.car.dirtColor;
  game.car.destroy();
  const y = t.heightAt(x) + cfg.wheelRadius - cfg.wheelY + 0.3;
  game.car = new Vehicle(game.world, x, y, cfg, LEVELS[game.levelId]);
  game.car.dirt = dirt;
  game.car.dirtColor = dirtColor;
  game.fuel = Math.max(game.fuel, 0.4);
  game.upsideTimer = 0;
  game.emptyTimer = 0;
  game.stuckTimer = 0;
  game.drown = 0;
  game.sputtered = false;
  game.airTime = 0;
  game.flipAcc = 0;
  game.wheelieStartX = null;
  game.pitIn = null;
  game.state = 'playing';
  writeSave(save);
  sound.start();
  hideOverlay();
  document.body.classList.add('driving');
  showToast(`Hinausauto veti sinut tielle (−${cost})`, 2.5);
}

// ---------- Maastoprofiili tulosruudulle ----------
function drawRunProfile(canvasEl) {
  const t = game.terrain;
  const best = currentBest();
  const end = Math.max(300, Math.max(game.distance, best) * 1.12);
  const dpr = window.devicePixelRatio || 1;
  const cw = canvasEl.clientWidth || 440;
  const ch = canvasEl.clientHeight || 90;
  canvasEl.width = cw * dpr;
  canvasEl.height = ch * dpr;
  const g = canvasEl.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const N = 220;
  const hs = [];
  for (let i = 0; i <= N; i++) hs.push(t.heightAt(SPAWN_X + (end * i) / N));
  const hMin = Math.min(...hs);
  const hMax = Math.max(...hs);
  const pad = 14;
  const X = (d) => (d / end) * cw;
  const Y = (h) => ch - 6 - ((h - hMin) / Math.max(1, hMax - hMin)) * (ch - pad - 12);
  // Vaiheiden rajat
  g.strokeStyle = 'rgba(0,0,0,0.08)';
  g.lineWidth = 1;
  for (let d = STAGE_LEN; d < end; d += STAGE_LEN) {
    g.beginPath();
    g.moveTo(X(d), 0);
    g.lineTo(X(d), ch);
    g.stroke();
  }
  // Maasto: ajettu osuus tummempi
  const drawArea = (from, to, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(X(from), ch);
    for (let i = 0; i <= N; i++) {
      const d = (end * i) / N;
      if (d < from || d > to) continue;
      g.lineTo(X(d), Y(hs[i]));
    }
    g.lineTo(X(Math.min(to, end)), ch);
    g.closePath();
    g.fill();
  };
  drawArea(0, end, 'rgba(120,110,90,0.35)');
  drawArea(0, game.distance, LEVELS[game.levelId].colors.dirtTop || '#6d5a3a');
  // Kivikot ja kuopat
  for (const z of t.zones) {
    if (z.start - SPAWN_X > end) break;
    g.fillStyle = 'rgba(70,70,70,0.75)';
    g.fillRect(X(z.start - SPAWN_X), ch - 5, Math.max(2, X(z.end - z.start)), 5);
  }
  for (const p of t.pits) {
    if (p.start - SPAWN_X > end) break;
    g.fillStyle = p.kind === 'water' ? '#3f86c4' : PIT_LOOK[p.kind].fill;
    const px = X((p.start + p.end) / 2 - SPAWN_X);
    g.beginPath();
    g.arc(px, Y(t.heightAt((p.start + p.end) / 2)) - 4, 3.2, 0, Math.PI * 2);
    g.fill();
  }
  // Ennätys ja tämä ajo
  g.font = '700 11px system-ui, sans-serif';
  g.textBaseline = 'top';
  if (best > 0) {
    g.strokeStyle = '#e0a400';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(best), 2);
    g.lineTo(X(best), ch);
    g.stroke();
    g.fillStyle = '#b58400';
    g.textAlign = X(best) > cw - 60 ? 'right' : 'left';
    g.fillText(`🏁 ${best} m`, X(best) + (g.textAlign === 'right' ? -4 : 4), 2);
  }
  const cx = X(game.distance);
  const cy = Y(t.heightAt(SPAWN_X + game.distance));
  g.fillStyle = '#c62a1e';
  g.font = '800 15px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('✕', cx, cy - 9);
}

function drawHud() {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;

  // Matka ja ennätys
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  const big = Math.round(Math.max(24, Math.min(44, W / 18)));
  ctx.font = `800 ${big}px system-ui, sans-serif`;
  ctx.fillText(`${game.distance} m`, W / 2, 12);
  ctx.font = `600 ${Math.round(big * 0.45)}px system-ui, sans-serif`;
  const best = Math.max(currentBest(), game.distance);
  ctx.fillText(`${game.daily ? 'Päivän haaste · paras' : 'Ennätys'}: ${best} m  ·  Vaihe ${game.stage + 1}`, W / 2, 16 + big);
  // Edistyminen seuraavaan vaiheeseen
  {
    const pw = Math.min(220, W * 0.3);
    const py = 22 + big * 1.5;
    const frac = (game.distance % STAGE_LEN) / STAGE_LEN;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - pw / 2, py, pw, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#e07a10';
    ctx.beginPath();
    ctx.roundRect(W / 2 - pw / 2, py, Math.max(6, pw * frac), 6, 3);
    ctx.fill();
  }

  // Polttoainemittari / akun varaus
  const x0 = 16;
  const y0 = 16;
  const bw = Math.min(170, W * 0.22);
  const bh = 16;
  const f = game.fuel;
  const blink = f < 0.2 && Math.floor(game.time * 4) % 2 === 0;
  const level = f > 0.5 ? '#5cc43a' : f > 0.2 ? '#e8c020' : blink ? '#ff6a50' : '#c62a1e';
  if (isElectric()) {
    // Akkukuvake: kuori, napa, varauspalkki ja prosentit
    const aw = bw + 20;
    const ah = 24;
    const ay = y0 - 4;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(x0, ay, aw, ah, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.roundRect(x0 + aw + 1, ay + 7, 5, ah - 14, 2);
    ctx.fill();
    if (f > 0) {
      ctx.fillStyle = level;
      ctx.beginPath();
      ctx.roundRect(x0 + 4, ay + 4, (aw - 8) * f, ah - 8, 3);
      ctx.fill();
    }
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 3;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(`⚡ ${Math.ceil(f * 100)} %`, x0 + aw / 2, ay + ah / 2 + 1);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
  } else {
    ctx.fillStyle = '#c62a1e';
    ctx.beginPath();
    ctx.roundRect(x0, y0 - 3, 16, 22, 3);
    ctx.fill();
    ctx.fillStyle = '#d9b020';
    ctx.fillRect(x0 + 9, y0 - 6, 5, 4);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(x0 + 24, y0, bw, bh, 6);
    ctx.fill();
    ctx.fillStyle = level;
    if (f > 0) {
      ctx.beginPath();
      ctx.roundRect(x0 + 26, y0 + 2, (bw - 4) * f, bh - 4, 4);
      ctx.fill();
    }
  }

  // Matka seuraavaan kanisteriin / paristoon
  const nextFuel = game.pickups.items.find((it) => it.type === 'fuel' && !it.taken && it.x > game.car.position.x);
  if (nextFuel) {
    const dd = Math.round(nextFuel.x - game.car.position.x);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = game.fuel < 0.25 ? '#ffd0c0' : '#fff';
    ctx.fillText(`${isElectric() ? '🔋' : '⛽'} ${dd} m`, x0 + (isElectric() ? bw + 20 : bw + 24), y0 + 41);
  }

  // Kolikot
  ctx.fillStyle = '#c8981a';
  ctx.beginPath();
  ctx.arc(x0 + 8, y0 + 40, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd84a';
  ctx.beginPath();
  ctx.arc(x0 + 8, y0 + 40, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(String(game.runCoins), x0 + 24, y0 + 41);
  if (game.combo >= 3) {
    const cw = ctx.measureText(String(game.runCoins)).width;
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillStyle = game.combo >= COMBO_MIN ? '#ffe27a' : 'rgba(255,255,255,0.8)';
    ctx.fillText(`sarja ×${game.combo}`, x0 + 32 + cw, y0 + 42);
  }

  // Vaihde ja vinssi
  let bx = x0;
  const by = y0 + 62;
  const badge = (text, color) => {
    ctx.font = '800 14px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, 22, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, bx + 7, by + 11);
    bx += w + 6;
  };
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  badge(game.low ? '4L' : '4H', game.low ? '#e07a10' : 'rgba(0,0,0,0.4)');
  const kmh = Math.round(Math.abs(game.car.chassis.getLinearVelocity().x) * 3.6);
  badge(`${kmh} km/h`, 'rgba(0,0,0,0.4)');
  if (game.pit && game.mud > 0.25) {
    const name = PIT_LOOK[game.pit.kind].name.toUpperCase();
    const warn = !game.low && Math.floor(game.time * 3) % 2 === 0;
    if (game.pit.kind === 'water') {
      const blink = game.drown > 0 && Math.floor(game.time * 5) % 2 === 0;
      badge(game.drown > 0 ? 'VETTÄ IMUUN!' : name, blink ? '#c62a1e' : 'rgba(30,80,130,0.8)');
    } else badge(game.low ? name : `${name} – 4L!`, warn ? '#c62a1e' : 'rgba(90,60,30,0.75)');
  }
  if (game.cfg.hasWinch) {
    if (game.car.winchTarget) badge('VINSSI VETÄÄ', '#2f8f3a');
    else if (game.anchorInRange) badge('VINSSI ↑', '#2f8f3a');
    else badge('VINSSI', 'rgba(0,0,0,0.4)');
  }

  drawGauge(x0 + 40, y0 + 132, 36);

  // Ilmoitus
  if (game.toast) {
    ctx.globalAlpha = Math.min(1, game.toast.t * 2);
    ctx.textAlign = 'center';
    ctx.font = `800 ${Math.round(big * 0.6)}px system-ui, sans-serif`;
    const tw = ctx.measureText(game.toast.text).width + 30;
    const ty = H * 0.24;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - tw / 2, ty - big * 0.5, tw, big, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(game.toast.text, W / 2, ty);
    ctx.globalAlpha = 1;
  }

  // Reaaliaikaiset mittarit: ilmalento ja keulinta
  const live = [];
  if (game.airTime > 0.3 && game.airDist > 1) live.push([`ILMALENTO ${game.airDist.toFixed(1)} m`, '#b6ff8a', game.airDist >= AIR_BONUS_MIN]);
  if (game.wheelieStartX !== null && game.wheelieDist > 0.8) live.push([`KEULINTA ${game.wheelieDist.toFixed(1)} m`, '#ffb0f0', game.wheelieDist >= WHEELIE_BONUS_MIN]);
  live.forEach(([text, color, ok], i) => {
    const ly = H * 0.24 + big * (1.2 + i * 1.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pulse = ok ? 1 + 0.06 * Math.sin(game.time * 12) : 1;
    ctx.font = `900 ${Math.round(big * 0.7 * pulse)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(text, W / 2 + 2, ly + 2);
    ctx.fillStyle = ok ? color : '#ffffff';
    ctx.fillText(text, W / 2, ly);
  });
  ctx.restore();
}

function updateEffects(dt) {
  game.time += dt;
  game.shake = Math.max(0, game.shake - dt * 0.8);
  updateWeather(dt);
  for (const f of game.floaters) f.t += dt;
  game.floaters = game.floaters.filter((f) => f.t < 1.2);
  if (game.toast) {
    game.toast.t -= dt;
    if (game.toast.t <= 0) game.toast = null;
  }

  const car = game.car;
  const active = game.state === 'playing' || game.state === 'crashed';
  const inp = game.state === 'playing' ? currentInput() : { gas: false, brake: false };
  const top = game.low ? game.cfg.lowSpeed : game.cfg.maxSpeed;
  const rpm = Math.min(1, car.wheelSpeed() / top);
  const throttle = game.fuel > 0 && (inp.gas || inp.brake) ? 1 : 0;
  sound.engine(rpm, throttle, active && game.fuel > 0, game.low);
  updateGauge(dt, rpm, throttle, active && game.fuel > 0);
  if (game.state !== 'menu') updateBirds(dt);
  sound.winch(!!car.winchTarget && game.state === 'playing');
  const x = car.position.x;
  const surface = game.pit
    ? PIT_LOOK[game.pit.kind].surface
    : game.terrain.isRocky(x)
      ? 'rock'
      : LEVEL_SURFACE[game.levelId] || 'grass';
  if (active && game.mud > 0.2 && Math.random() < 0.02 + 0.06 * game.mud * Math.min(1, Math.abs(car.wheelSpeed()) / 3)) sound.squelch(game.pit.kind);
  sound.road(active ? car.forwardSpeed() : 0, surface, car.airborne);
}

// ---------- Silmukka ----------

let last = 0;
let acc = 0;

function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000 || 0);
  last = t;
  if (game.state !== 'paused') {
    acc += dt;
    let steps = 0;
    while (acc >= DT && steps < 6) {
      step();
      acc -= DT;
      steps++;
    }
    if (steps === 6) acc = 0;
    game.alpha = acc / DT;
    updateEffects(dt);
    updateParticles(dt);
    if (game.shards) updateShards(dt);
    updateCamera(dt);
    // Kamera loitontaa hieman vauhdissa.
    const speed = game.car.chassis.getLinearVelocity().length();
    const targetZoom = 1 - Math.min(0.15, speed / 110);
    game.zoom += (targetZoom - game.zoom) * (1 - Math.exp(-dt * 1.5));
    ppm = basePpm * game.zoom;
  }
  render();
  requestAnimationFrame(frame);
}

function boot() {
  initPost();
  resize();
  if (typeof planck === 'undefined') {
    panel.innerHTML =
      '<div class="result"><h1>Fysiikkakirjasto puuttuu</h1>' +
      '<p>Planck.js ei latautunut. Tarkista nettiyhteys ja lataa sivu uudelleen.</p></div>';
    overlay.classList.remove('hidden');
    return;
  }
  showMenu();
  requestAnimationFrame((t) => {
    last = t;
    requestAnimationFrame(frame);
  });
}

boot();
