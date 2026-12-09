// shop.js — tallennus (localStorage), päivitykset, kenttien avaaminen ja tallin käyttöliittymä.

'use strict';

const SAVE_KEY = 'maastoajo.save.v1';

const UPGRADES = [
  {
    id: 'engine',
    name: 'Moottori',
    max: 5,
    prices: [400, 900, 1800, 3200, 5500],
    info: (l) => (l ? `Teho +${l * 20} %` : 'Vakiomoottori'),
  },
  {
    id: 'suspension',
    name: 'Jousitus',
    max: 5,
    prices: [300, 700, 1400, 2600, 4500],
    info: (l) => (l ? `Taso ${l}: parempi vaimennus` : 'Vakiolehtijouset'),
  },
  {
    id: 'tires',
    name: 'Renkaat',
    max: TIRE_SIZES.length - 1,
    prices: [1200, 3500, 5500, 8000, 11000, 15000],
    info: (l) => `${TIRE_SIZES[l].inch}" ${TIRE_SIZES[l].inch > 35 ? 'mutarenkaat, kori nostettu' : 'maastorenkaat'}`,
  },
  {
    id: 'lift',
    name: 'Korotussarja',
    max: 3,
    prices: [600, 1500, 3200],
    info: (l) => (l ? `+${l * 2}" korotus: enemmän maavaraa` : 'Vakiokorkeus'),
  },
  {
    id: 'tank',
    name: 'Polttoainetankki',
    max: 4,
    prices: [350, 800, 1600, 3000],
    info: (l) => `${isElectric() ? 'Kapasiteetti' : 'Tilavuus'} ${100 + 30 * l} %`,
  },
  {
    id: 'winch',
    name: 'Vinssi',
    max: 1,
    prices: [2500],
    info: (l) => (l ? 'Asennettu: pidä ↑ / W puun lähellä' : 'Vetää auton kohti lähintä puuta'),
  },
];

// Lisävarusteet: ulkonäkö ja pieniä etuja.
const ACCESSORIES = [
  { id: 'snorkel', name: 'Snorkkeli', max: 1, prices: [700], info: () => 'Ilmanotto katon tasalle: syvätkään kahlaamot eivät sammuta moottoria' },
  { id: 'rack', name: 'Kattoteline', max: 1, prices: [1000], info: () => 'Varakanisterit: +15 % polttoainetta' },
  { id: 'bullbar', name: 'Puskurisuoja', max: 1, prices: [600], info: () => 'Putkipuskuri keulaan' },
  { id: 'lightbar', name: 'Lisävalot', max: 1, prices: [900], info: () => 'Valaisee tien hämärässä ja yöllä' },
];

// Päivän haaste: päivämäärästä johdettu siemen ja kenttä, joten maasto on
// kaikille sama koko päivän. Palkinto kerran päivässä tavoitematkasta.
const DAILY_GOAL = 800;
const DAILY_REWARD = 400;

function dailyInfo(date = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  const key = `${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`;
  let h = 2166136261;
  for (const ch of key) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const dayNum = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return { key, seed: h >>> 1, level: LEVEL_ORDER[dayNum % LEVEL_ORDER.length] };
}

function defaultSave() {
  return {
    coins: 0,
    upgrades: { engine: 0, suspension: 0, tires: 0, lift: 0, tank: 0, winch: 0, snorkel: 0, rack: 0, bullbar: 0, lightbar: 0 },
    unlocked: { maaseutu: true },
    best: {},
    level: 'maaseutu',
    color: 'red',
    car: 'bj40',
    cars: { bj40: true },
    carStats: {},
    muted: false,
    engineSound: 'diesel',
    vol: { engine: 1, fx: 1 },
    records: { air: 0, wheelie: 0 },
    stats: { runs: 0, distance: 0, flips: 0, coins: 0, maxStage: 1 },
    missionsDone: [],
    daily: { key: '', best: 0, rewarded: false, runs: 0 },
    tips: {},
    achievements: {},
    ghostOn: true,
  };
}

function loadSave() {
  const s = defaultSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw) {
      Object.assign(s, raw);
      s.upgrades = { ...defaultSave().upgrades, ...raw.upgrades };
      s.unlocked = { ...raw.unlocked, maaseutu: true };
      s.best = { ...raw.best };
      s.tips = { ...raw.tips };
      s.vol = { ...defaultSave().vol, ...raw.vol };
      s.records = { ...defaultSave().records, ...raw.records };
      s.stats = { ...defaultSave().stats, ...raw.stats };
      s.missionsDone = Array.isArray(raw.missionsDone) ? raw.missionsDone : [];
      s.daily = { ...defaultSave().daily, ...raw.daily };
      s.cars = { ...raw.cars, bj40: true };
      s.carStats = { ...raw.carStats };
      s.achievements = { ...raw.achievements };
      // Poistettu malli: hinta palautetaan
      if (s.cars.monkija) {
        delete s.cars.monkija;
        s.coins += 3000;
      }
    }
    // Vanha versio tallensi vain ennätyksen.
    const old = Number(localStorage.getItem('maastoajo.best'));
    if (old && !s.best.maaseutu) s.best.maaseutu = old;
  } catch (e) {
    /* rikkinäinen tallennus -> oletukset */
  }
  if (!LEVELS[s.level] || !s.unlocked[s.level]) s.level = 'maaseutu';
  if (!CAR_MODELS[s.car] || !s.cars[s.car]) s.car = 'bj40';
  return s;
}

function writeSave(s) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch (e) {
    /* yksityinen selaustila tms. */
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function coinLabel(n) {
  const span = el('span', 'coins');
  span.append(el('i', 'coin-icon'), document.createTextNode(String(n)));
  return span;
}

// Rakentaa tallin näkymän. handlers: { onDrive, onLevel, onChange, onMute }
function renderGarage(root, save, handlers) {
  root.innerHTML = '';
  const wrap = el('div', 'garage');

  const head = el('div', 'g-head');
  head.append(el('h1', null, 'Maastoajo'), coinLabel(save.coins));
  wrap.append(head);

  // Auton esikatselu ja värivalinta
  const show = el('div', 'showroom');
  show.append(el('canvas', null));
  show.firstChild.id = 'car-preview';
  const colors = el('div', 'colors');
  colors.append(el('small', null, 'Väri'));
  for (const [id, c] of Object.entries(BODY_COLORS)) {
    const sw = el('button', 'swatch' + ((save.color || 'red') === id ? ' on' : ''));
    sw.style.background = c.c[0];
    sw.title = c.name;
    sw.onclick = () => handlers.onColor(id);
    colors.append(sw);
  }
  show.append(colors);
  wrap.append(show);

  // Moottorin ääni
  const es = el('div', 'engine-sound');
  es.append(el('small', null, 'Moottorin ääni'));
  const forcedElectric = currentModel().electric;
  for (const [id, label] of [['diesel', '🛢 Diesel'], ['electric', '⚡ Sähkö']]) {
    const on = forcedElectric ? id === 'electric' : (save.engineSound || 'diesel') === id;
    const b = el('button', 'seg' + (on ? ' on' : ''), label);
    b.disabled = forcedElectric;
    b.onclick = () => handlers.onEngineSound(id);
    es.append(b);
  }
  if (forcedElectric) es.append(el('small', null, ' (aina sähkö)'));
  wrap.append(es);
  wrap.append(volumeSliders(save, handlers.onVolume));

  // Automallit
  wrap.append(el('h2', null, 'Autot'));
  const cars = el('div', 'cars');
  const thumbs = [];
  for (const id of CAR_ORDER) {
    const M = CAR_MODELS[id];
    const owned = !!save.cars[id];
    const card = el('div', 'car-card' + (save.car === id ? ' selected' : '') + (owned ? '' : ' locked'));
    const cv = el('canvas');
    cv.width = 360;
    cv.height = 170;
    thumbs.push([cv, id]);
    card.append(cv, el('b', null, M.name), el('small', null, M.desc));
    const st = el('div', 'car-stats');
    ['Teho', 'Nopeus', 'Vakaus'].forEach((label, i) => {
      const row = el('span');
      row.append(el('em', null, label));
      const bar = el('i');
      for (let k = 0; k < 5; k++) bar.append(el('u', k < M.stats[i] ? 'on' : ''));
      row.append(bar);
      st.append(row);
    });
    card.append(st);
    const cs = save.carStats[id];
    if (owned && cs && cs.runs) card.append(el('small', 'car-rec', `Paras ${cs.best} m · ${cs.km.toFixed(1)} km ajettu`));
    const btn = el('button');
    if (owned) {
      btn.textContent = save.car === id ? 'Valittu' : 'Valitse';
      btn.disabled = save.car === id;
      btn.onclick = () => handlers.onCar(id);
    } else {
      btn.append('Osta ', coinLabel(M.price));
      btn.disabled = save.coins < M.price;
      btn.onclick = () => {
        save.coins -= M.price;
        save.cars[id] = true;
        writeSave(save);
        handlers.onCar(id);
      };
    }
    card.append(btn);
    cars.append(card);
  }
  wrap.append(cars);

  // Tehtävät ja ennätykset
  wrap.append(el('h2', null, 'Tehtävät'));
  wrap.append(renderMissions(save, null));
  const rec = save.records || {};
  const st = save.stats;
  if (st.runs > 0) {
    const km = st.distance >= 10000 ? `${(st.distance / 1000).toFixed(1)} km` : `${st.distance} m`;
    wrap.append(
      el(
        'p',
        'records',
        `Ajoja ${st.runs} · Yhteensä ${km} · Ansaittu ${st.coins} · Voltteja ${st.flips} · Paras vaihe ${st.maxStage}` +
          ` · Pisin ilmalento ${(rec.air || 0).toFixed(1)} m · Pisin keulinta ${(rec.wheelie || 0).toFixed(1)} m`
      )
    );
  }

  // Saavutukset
  {
    const got = ACHIEVEMENTS.filter((a) => save.achievements[a.id]).length;
    const det = el('details', 'ach-box');
    det.append(el('summary', null, `🏆 Saavutukset ${got}/${ACHIEVEMENTS.length} – avaa lista`));
    const grid = el('div', 'achievements');
    for (const a of ACHIEVEMENTS) {
      const on = !!save.achievements[a.id];
      const b = el('div', 'ach' + (on ? ' on' : ''));
      b.title = `${a.name}: ${a.desc}` + (on ? ' ✓' : ` (+${ACHIEVEMENT_REWARD})`);
      b.append(el('span', 'ach-icon', on ? a.icon : '🔒'), el('b', null, a.name), el('small', null, a.desc));
      grid.append(b);
    }
    det.append(grid);
    wrap.append(det);
  }

  // Päivän haaste
  {
    const di = dailyInfo();
    const today = save.daily.key === di.key ? save.daily : { best: 0, rewarded: false, runs: 0 };
    const card = el('div', 'daily-card');
    const txt = el('div');
    txt.append(el('b', null, `📅 Päivän haaste: ${LEVELS[di.level].name}`));
    txt.append(
      el(
        'small',
        null,
        `Sama maasto kaikille tänään. ${today.rewarded ? 'Palkinto lunastettu ✓' : `Aja ${DAILY_GOAL} m → +${DAILY_REWARD} kolikkoa.`}` +
          (today.runs ? ` Paras tänään ${today.best} m (${today.runs} yritystä).` : '')
      )
    );
    const btn = el('button', 'primary', 'Aja haaste');
    btn.onclick = handlers.onDaily;
    card.append(txt, btn);
    wrap.append(card);
  }

  // Kentät
  wrap.append(el('h2', null, 'Kenttä'));
  const levels = el('div', 'levels');
  for (const id of LEVEL_ORDER) {
    const L = LEVELS[id];
    const card = el('div', 'level-card' + (save.level === id ? ' selected' : ''));
    card.append(el('b', null, L.name), el('small', null, L.desc));
    const best = save.best[id];
    card.append(el('small', 'best', best ? `Ennätys ${best} m` : ' '));
    const btn = el('button');
    if (save.unlocked[id]) {
      btn.textContent = save.level === id ? 'Valittu' : 'Valitse';
      btn.disabled = save.level === id;
      btn.onclick = () => handlers.onLevel(id);
    } else {
      btn.append('Avaa ', coinLabel(L.unlockCost));
      btn.disabled = save.coins < L.unlockCost;
      btn.onclick = () => {
        save.coins -= L.unlockCost;
        save.unlocked[id] = true;
        writeSave(save);
        handlers.onLevel(id);
      };
    }
    card.append(btn);
    levels.append(card);
  }
  wrap.append(levels);

  // Päivitykset
  wrap.append(el('h2', null, `Päivitykset: ${currentModel().name}`));
  wrap.append(el('p', 'help', 'Päivitykset ja lisävarusteet ovat yhteiset kaikille autoille.'));
  const ups = el('div', 'upgrades');
  for (const u of [...UPGRADES, null, ...ACCESSORIES]) {
    if (!u) {
      ups.append(el('h2', null, 'Lisävarusteet'));
      continue;
    }
    const lvl = save.upgrades[u.id];
    const row = el('div', 'up-row');
    const name = el('div', 'up-name');
    name.append(el('b', null, u.id === 'tank' && isElectric() ? 'Akusto' : u.name));
    const pips = el('span', 'pips');
    for (let i = 0; i < u.max; i++) pips.append(el('i', i < lvl ? 'on' : ''));
    name.append(pips, el('small', null, u.info(lvl)));
    const btn = el('button');
    if (lvl >= u.max) {
      btn.textContent = 'MAX';
      btn.disabled = true;
    } else {
      const price = u.prices[lvl];
      btn.append(coinLabel(price));
      btn.title = 'Seuraava: ' + u.info(lvl + 1);
      btn.disabled = save.coins < price;
      btn.onclick = () => {
        save.coins -= price;
        save.upgrades[u.id] = lvl + 1;
        writeSave(save);
        handlers.onChange();
      };
    }
    row.append(name, btn);
    ups.append(row);
  }
  wrap.append(ups);

  const actions = el('div', 'g-actions');
  const drive = el('button', 'primary', 'Aja!');
  drive.onclick = handlers.onDrive;
  const mute = el('button', 'ghost', save.muted ? '🔇 Äänet pois' : '🔊 Äänet');
  mute.onclick = handlers.onMute;
  const help = el('button', 'ghost', '? Ohjeet');
  help.onclick = handlers.onHelp;
  actions.append(help, mute, drive);
  wrap.append(
    el(
      'p',
      'help',
      'Kaasu → / D · Jarru ja peruutus ← / A · Alavaihde 4L ↓ / S · Vinssi ↑ / W · Torvi T · Tauko Esc · Ohjeet H'
    )
  );
  wrap.append(actions);
  root.append(wrap);
  for (const [cv, id] of thumbs) drawCarThumb(cv, id, save.upgrades, save.color);
}

// Äänenvoimakkuuden liukusäätimet: moottori ja tehosteet erikseen.
function volumeSliders(save, onVolume) {
  const box = el('div', 'volumes');
  for (const [id, label] of [['engine', 'Moottori'], ['fx', 'Tehosteet']]) {
    const row = el('label', 'vol-row');
    const val = el('span', 'vol-val', `${Math.round(save.vol[id] * 100)} %`);
    const input = el('input');
    input.type = 'range';
    input.min = 0;
    input.max = 100;
    input.step = 5;
    input.value = Math.round(save.vol[id] * 100);
    input.oninput = () => {
      save.vol[id] = input.value / 100;
      val.textContent = `${input.value} %`;
      onVolume(id);
    };
    input.onchange = () => writeSave(save);
    row.append(el('small', null, label), input, val);
    box.append(row);
  }
  return box;
}
