// audio.js — äänet Web Audio API:lla.
//
// Moottori soi oikeista nauhoituksista (sounds/, ks. CREDITS.md): matala
// dieselmäinen silmukka + kaasulla esiin tuleva kierrossilmukka, joiden
// toistonopeus seuraa kierroksia. Jos tiedostot eivät lataudu (esim. sivu
// avattu suoraan levyltä), käytetään alla olevaa syntetisoitua dieseliä.
//
// Dieselmoottori (Toyota 3B, 4-sylinterinen nelitahti):
// - perusääni: sytytystaajuus = kierrokset / 30 Hz, harmonisilla rikas aaltomuoto
//   resonoivan alipäästösuodattimen läpi (pakoputken "murina")
// - kampiakselin jyrinä: siniaalto puolella sytytystaajuudella
// - dieselnakutus: kaistanpäästetty kohina, jota sytytystahti sykkii
// - imuilma: matala kohina, voimistuu kaasulla
// Vaihteisto: neljä vaihdetta (4H) tai kaksi (4L), kierrokset putoavat vaihtaessa.

'use strict';

const IDLE_RPM = 750;
const MAX_RPM = 3000;
const GEARS_H = [0.22, 0.45, 0.72, 1.0]; // vaihteen huippunopeus osuutena ajonopeudesta
const GEARS_L = [0.55, 1.0];
const DIESEL_BASE_RPM = 1000; // äänipuskurin kierrosluku

// Alustojen rengasäänet: jyrinä (tread), kahina (swish).
const ROAD_SURFACES = {
  grass: { tread: 0.12, treadLp: 140, swish0: 0.004, swish: 0.018, swishF: 700, swishQ: 0.5, swishType: 'lowpass' },
  mud: { tread: 0.14, treadLp: 110, swish0: 0.01, swish: 0.035, swishF: 380, swishQ: 1.5, swishType: 'bandpass' },
  sand: { tread: 0.07, treadLp: 130, swish0: 0.01, swish: 0.035, swishF: 1100, swishQ: 0.5, swishType: 'lowpass' },
  snow: { tread: 0.08, treadLp: 150, swish0: 0.008, swish: 0.03, swishF: 850, swishQ: 0.5, swishType: 'lowpass' },
  rock: { tread: 0.12, treadLp: 220, swish0: 0.015, swish: 0.07, swishF: 750, swishQ: 0.8, swishType: 'bandpass' },
};

// Sytytyspulssit silmukaksi: 8 moottorisykliä, kukin 4 sytytystä (1-3-4-2).
// Pulssit ovat lyhyitä ja pehmeitä; ison koneen sävyn antavat kiinteät
// pakoputken ja korin resonanssit (suodattimet), eivät pulssit itse.
function makeDieselBuffers(ctx) {
  const sr = ctx.sampleRate;
  const cycle = 120 / DIESEL_BASE_RPM;
  const cycles = 24; // pitkä silmukka: ei kuultavaa toistoa
  const len = Math.round(cycle * cycles * sr);
  const pulseBuf = ctx.createBuffer(1, len, sr);
  const knockBuf = ctx.createBuffer(1, len, sr);
  const e = pulseBuf.getChannelData(0);
  const k = knockBuf.getChannelData(0);
  const cylAmp = [1, 0.88, 0.95, 0.83];
  const pw = Math.round(0.004 * sr);
  for (let c = 0; c < cycles; c++) {
    for (let cyl = 0; cyl < 4; cyl++) {
      const jitter = (Math.random() - 0.5) * 0.03 * (cycle / 4);
      const t0 = Math.round((((c * 4 + cyl) * cycle) / 4 + jitter) * sr);
      const amp = cylAmp[cyl] * (0.92 + Math.random() * 0.16);
      for (let i = 0; i < pw; i++) {
        // painepulssi: nopea nousu, pehmeä lasku, perään pieni alipaine
        const x = i / pw;
        const v = Math.sin(Math.PI * x) * (1 - x * 0.3) - 0.25 * Math.sin(2 * Math.PI * x) * x;
        e[(t0 + i) % len] += amp * v;
      }
      // Dieselnakutus: metallinen "tikitys" – palotilan paineisku soittaa
      // lohkon ja kannen epäharmonisia resonansseja (ei kohinaa).
      const kl = Math.round(0.012 * sr);
      const ka = amp * (0.55 + Math.random() * 0.6);
      const modes = [
        [1650 + Math.random() * 80, 0.004, 1],
        [2480 + Math.random() * 120, 0.003, 0.7],
        [3350 + Math.random() * 150, 0.0022, 0.45],
        [920 + Math.random() * 40, 0.006, 0.5],
      ];
      const ko = t0 + Math.round(0.0006 * sr);
      for (let i = 0; i < kl; i++) {
        const tt = i / sr;
        let v = 0;
        for (const [f, d, g] of modes) v += g * Math.exp(-tt / d) * Math.sin(2 * Math.PI * f * tt);
        k[(ko + i) % len] += ka * v;
      }
      // Ruiskutussuuttimen pieni naksahdus ennen sytytystä
      const io = t0 - Math.round(0.004 * sr);
      for (let i = 0; i < Math.round(0.002 * sr); i++) {
        const tt = i / sr;
        k[(io + i + len) % len] += 0.12 * amp * Math.exp(-tt / 0.0006) * Math.sin(2 * Math.PI * 4200 * tt);
      }
    }
  }
  for (const d of [e, k]) {
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] *= 0.9 / (peak || 1);
  }
  return [pulseBuf, knockBuf];
}

class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rpm = IDLE_RPM;
    this.gear = 0;
    this.shiftT = 0;
    this.lastT = 0;
    this.started = false;
    this.mode = 'diesel'; // 'diesel' | 'electric'
    this.volEngine = 1;
    this.volFx = 1;
    this.eSpeed = 0;
    // Automallin äänen luonne: kierrosten sävelkorkeus, pakoputken sointi, nakutus
    this.voice = { pitch: 1, tone: 1, knock: 1 };
  }

  // Voimakkuudet 0..1 erikseen moottorille ja tehosteille.
  setVolumes(engine, fx) {
    this.volEngine = engine;
    this.volFx = fx;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineBus.gain.setTargetAtTime(engine * engine, t, 0.03);
    this.fxBus.gain.setTargetAtTime(fx * fx, t, 0.03);
  }

  setMode(mode) {
    this.mode = mode === 'electric' ? 'electric' : 'diesel';
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.mode === 'electric') this.engineGain.gain.setTargetAtTime(0, t, 0.05);
    else this.eGain.gain.setTargetAtTime(0, t, 0.05);
  }

  // Selaimet sallivat äänen vasta käyttäjän toiminnon jälkeen.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    // Kevyt kompressori pitää äänet tasaisina
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    // Yleinen ylätaajuuksien rajaus: ei kimeitä, korvia rasittavia ääniä
    const tame = ctx.createBiquadFilter();
    tame.type = 'lowpass';
    tame.frequency.value = 6000;
    tame.Q.value = 0.5;
    this.master.connect(tame).connect(comp).connect(ctx.destination);
    // Erilliset kanavat: moottori ja tehosteet
    this.engineBus = ctx.createGain();
    this.engineBus.gain.value = this.volEngine ** 2;
    this.engineBus.connect(this.master);
    this.fxBus = ctx.createGain();
    this.fxBus.gain.value = this.volFx ** 2;
    this.fxBus.connect(this.master);

    // Valkoinen kohina (silmukka) ja ruskea kohina
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * d[i]) / 1.02;
      b[i] = last * 3.5;
    }
    const loop = (buf) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start();
      return s;
    };

    // --- Moottori ---
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.engineBus);

    // Sytytyspulssit -> kiinteät resonanssit (pakoputki, äänenvaimennin, kori)
    // -> pehmeä saturaatio -> äänenvaimentimen alipäästö.
    const [pulses, knock] = makeDieselBuffers(ctx);
    this.exhSrc = ctx.createBufferSource();
    this.exhSrc.buffer = pulses;
    this.exhSrc.loop = true;
    this.knockSrc = ctx.createBufferSource();
    this.knockSrc.buffer = knock;
    this.knockSrc.loop = true;
    const body = ctx.createGain();
    for (const [f, q, g] of [[68, 1.4, 0.65], [135, 1.8, 0.95], [240, 2.2, 1.0], [390, 2.5, 0.35]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = g * 6;
      this.exhSrc.connect(bp).connect(gg).connect(body);
    }
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8);
    }
    shaper.curve = curve;
    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'lowpass';
    this.exhaust.Q.value = 0.5;
    this.exhaust.frequency.value = 450;
    this.exhGain = ctx.createGain();
    this.exhGain.gain.value = 0.9;
    // Pakoputken putkiresonanssi: viive takaisinkytkennällä (n. 2,4 m putki)
    const pipeIn = ctx.createGain();
    const pipeDelay = ctx.createDelay(0.05);
    pipeDelay.delayTime.value = 0.014;
    const pipeFb = ctx.createGain();
    pipeFb.gain.value = 0.42;
    const pipeLp = ctx.createBiquadFilter();
    pipeLp.type = 'lowpass';
    pipeLp.frequency.value = 700;
    pipeIn.connect(pipeDelay).connect(pipeLp).connect(pipeFb).connect(pipeDelay);
    const pipeOut = ctx.createGain();
    pipeIn.connect(pipeOut);
    pipeLp.connect(pipeOut);
    body.connect(shaper).connect(pipeIn);
    pipeOut.connect(this.exhaust).connect(this.exhGain).connect(this.engineGain);
    // Dieselnakutus: hillitty, keskitaajuinen
    const knockBp = ctx.createBiquadFilter();
    knockBp.type = 'bandpass';
    knockBp.frequency.value = 1100;
    knockBp.Q.value = 0.8;
    this.knockLevel = ctx.createGain();
    this.knockLevel.gain.value = 0;
    this.knockSrc.connect(knockBp).connect(this.knockLevel).connect(this.engineGain);
    this.exhSrc.start();
    this.knockSrc.start();

    // Imuilma
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'lowpass';
    this.intakeFilter.frequency.value = 500;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    loop(this.brown).connect(this.intakeFilter).connect(this.intakeGain).connect(this.engineGain);


    // --- Renkaat ---
    // Kahina / hiekan ja lumen suhina: suodatettu kohina alustan mukaan
    this.roadFilter = ctx.createBiquadFilter();
    this.roadFilter.type = 'bandpass';
    this.roadFilter.frequency.value = 700;
    this.roadFilter.Q.value = 0.8;
    this.roadGain = ctx.createGain();
    this.roadGain.gain.value = 0;
    loop(this.noise).connect(this.roadFilter).connect(this.roadGain).connect(this.fxBus);
    // Nappularenkaan rytmikäs jyrinä: matala kohina, jota nappuloiden tahti sykkii
    this.treadFilter = ctx.createBiquadFilter();
    this.treadFilter.type = 'lowpass';
    this.treadFilter.frequency.value = 260;
    this.treadAm = ctx.createGain();
    this.treadAm.gain.value = 0.75;
    this.treadOsc = ctx.createOscillator();
    this.treadOsc.type = 'sine';
    this.treadOsc.frequency.value = 20;
    const treadDepth = ctx.createGain();
    treadDepth.gain.value = 0.25;
    this.treadOsc.connect(treadDepth).connect(this.treadAm.gain);
    this.treadGain = ctx.createGain();
    this.treadGain.gain.value = 0;
    loop(this.brown).connect(this.treadFilter).connect(this.treadAm).connect(this.treadGain).connect(this.fxBus);
    this.treadOsc.start();

    // --- Vinssi: sähkömoottorin ulina + rattaiden räksytys ---
    this.winchGain = ctx.createGain();
    this.winchGain.gain.value = 0;
    this.winchOsc = ctx.createOscillator();
    this.winchOsc.type = 'sawtooth';
    this.winchOsc.frequency.value = 220;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 900;
    const wAm = ctx.createGain();
    const wLfo = ctx.createOscillator();
    wLfo.frequency.value = 28;
    const wDepth = ctx.createGain();
    wDepth.gain.value = 0.4;
    wLfo.connect(wDepth).connect(wAm.gain);
    this.winchOsc.connect(wf).connect(wAm).connect(this.winchGain).connect(this.fxBus);
    this.winchOsc.start();
    wLfo.start();

    this.buildElectric(loop);
    this.loadSamples();
  }

  // --- Nauhoitettu moottori ---
  loadSamples() {
    const ctx = this.ctx;
    const get = (name) =>
      fetch(`sounds/${name}.wav`)
        .then((r) => {
          if (!r.ok) throw new Error(r.status);
          return r.arrayBuffer();
        })
        .then((b) => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)));
    Promise.all([get('engine_low'), get('engine_high'), get('engine_start')])
      .then(([low, high, start]) => {
        // Sävynsäätö: alipäästö avautuu kaasulla ja kierroksilla
        this.sTone = ctx.createBiquadFilter();
        this.sTone.type = 'lowpass';
        this.sTone.frequency.value = 700;
        this.sTone.Q.value = 0.9;
        // Korin ja pakoputken matala resonanssi tuo möreyttä
        const boom = ctx.createBiquadFilter();
        boom.type = 'peaking';
        boom.frequency.value = 95;
        boom.Q.value = 0.9;
        boom.gain.value = 7;
        this.sGain = ctx.createGain();
        this.sGain.gain.value = 0;
        this.sTone.connect(boom).connect(this.sGain).connect(this.engineBus);
        // Kaksi rinnakkaista tietä: puhdas ja säröytetty (karhea murina kuormassa)
        this.sMix = ctx.createGain();
        this.sClean = ctx.createGain();
        this.sDirty = ctx.createGain();
        this.sDirty.gain.value = 0;
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(2048);
        for (let i = 0; i < 2048; i++) {
          const x = (i / 2047) * 2 - 1;
          // epäsymmetrinen saturaatio: parilliset harmoniset = "rouhea"
          curve[i] = Math.tanh(3.2 * x + 0.35 * x * x) / Math.tanh(3.2);
        }
        shaper.curve = curve;
        shaper.oversample = '2x';
        const preDirty = ctx.createGain();
        preDirty.gain.value = 1.6;
        this.sMix.connect(this.sClean).connect(this.sTone);
        this.sMix.connect(preDirty).connect(shaper).connect(this.sDirty).connect(this.sTone);
        const layer = (buf, offset, dest) => {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const g = ctx.createGain();
          g.gain.value = 0;
          src.connect(g).connect(dest || this.sMix);
          src.start(0, offset);
          return { src, g };
        };
        this.sLow = layer(low, 0);
        this.sHigh = layer(high, 1.3);
        // Oktaavia alempi jyrinä: sama nauhoitus puolella nopeudella, vain bassot
        const subLp = ctx.createBiquadFilter();
        subLp.type = 'lowpass';
        subLp.frequency.value = 170;
        subLp.Q.value = 0.7;
        subLp.connect(this.sGain);
        this.sSub = layer(low, 2.1, subLp);
        this.sWobble = 0;
        this.sWobbleT = 0;
        this.sStartBuf = start;
        this.samplesReady = true;
      })
      .catch(() => {
        this.samplesReady = false; // syntetisoitu diesel jää käyttöön
      });
  }

  sampleEngine(t, r01, load, running) {
    const V = this.voice;
    const pv = 1 + (V.pitch - 1) * 0.7;
    // Tyhjäkäynnin epätasaisuus: kierrokset huojuvat hieman, satunnaisesti
    this.sWobbleT -= 0.016;
    if (this.sWobbleT <= 0) {
      this.sWobbleT = 0.15 + Math.random() * 0.35;
      this.sWobbleTarget = (Math.random() - 0.5) * (0.07 - r01 * 0.05);
    }
    this.sWobble += ((this.sWobbleTarget || 0) - this.sWobble) * 0.08;
    const shifting = this.shiftT > 0;
    // Kierrokset -> toistonopeus: matala tyhjäkäynti, selvä nousu kaasulla.
    const base = 0.44 + r01 * 0.8 + load * 0.05 + this.sWobble;
    const rLow = Math.min(1.8, base * pv);
    const rHigh = Math.min(1.3, (0.42 + r01 * 0.7) * pv);
    this.sLow.src.playbackRate.setTargetAtTime(rLow, t, 0.04);
    this.sSub.src.playbackRate.setTargetAtTime(rLow * 0.5, t, 0.04);
    this.sHigh.src.playbackRate.setTargetAtTime(rHigh, t, 0.04);
    // Matala kerros kantaa aina, kierroskerros tulee esiin kaasulla ja kierroksilla
    const on = running ? 1 : 0;
    this.sLow.g.gain.setTargetAtTime(on * (0.8 - r01 * 0.2 + load * 0.15), t, 0.06);
    this.sSub.g.gain.setTargetAtTime(on * (0.9 + load * 0.5) * (1 - r01 * 0.35), t, 0.06);
    this.sHigh.g.gain.setTargetAtTime(on * r01 * (0.05 + load * 0.2), t, 0.08);
    // Kuorma: säröä ja avoimempi sävy. Kaasu pois: tukahtunut moottorijarru.
    this.sDirty.gain.setTargetAtTime(load * (0.25 + r01 * 0.25), t, 0.08);
    this.sClean.gain.setTargetAtTime(1 - load * 0.3, t, 0.08);
    const cut = shifting ? 340 : 380 + r01 * 500 + load * (420 + r01 * 380);
    this.sTone.frequency.setTargetAtTime(cut * V.tone, t, shifting ? 0.02 : 0.07);
    const g = running && this.started ? (shifting ? 0.17 : 0.24 + load * 0.15 + r01 * 0.04) : 0;
    this.sGain.gain.setTargetAtTime(g, t, running ? (shifting ? 0.02 : 0.07) : 0.35);
    // Dieselin luonne nauhoituksen alle: sytytystahdin jyske ja nakutus
    // oikealla tahdilla (4-sylinterinen: kierrokset / 30 sytytystä sekunnissa).
    const rate = Math.max(0.05, (this.rpm / DIESEL_BASE_RPM) * V.pitch * 0.92);
    this.exhSrc.playbackRate.setTargetAtTime(rate, t, 0.03);
    this.knockSrc.playbackRate.setTargetAtTime(rate, t, 0.03);
    this.exhaust.frequency.setTargetAtTime((240 + r01 * 260 + load * 200) * V.tone, t, 0.05);
    this.exhGain.gain.setTargetAtTime(0.55 + load * 0.35, t, 0.05);
    // Nakutus kuuluu tyhjäkäynnillä ja matalilla kierroksilla kuormassa
    this.knockLevel.gain.setTargetAtTime(on * (0.55 + load * 0.45) * (1 - r01 * 0.6) * V.knock, t, 0.05);
    this.intakeGain.gain.setTargetAtTime(on * (0.015 + load * r01 * 0.06), t, 0.08);
    this.intakeFilter.frequency.setTargetAtTime(250 + r01 * 450, t, 0.1);
    const sg = running && this.started ? (shifting ? 0.09 : 0.12 + load * 0.08) : 0;
    this.engineGain.gain.setTargetAtTime(sg, t, running ? 0.06 : 0.35);
  }

  // --- Sähkömoottori ---
  // Moottorin magneettinen vinkuna (taajuus seuraa kierroksia), alennusvaihteen
  // hammasrattaiden laulu, voimansiirron jyrinä, invertterin kytkentävinkuna ja suhina.
  buildElectric(loop) {
    const ctx = this.ctx;
    this.eGain = ctx.createGain();
    this.eGain.gain.value = 0;
    // Pehmentävä alipäästö koko sähkömoottorin äänelle
    const eLp = ctx.createBiquadFilter();
    eLp.type = 'lowpass';
    eLp.frequency.value = 1000;
    eLp.Q.value = 0.5;
    this.eGain.connect(eLp).connect(this.engineBus);
    const osc = (type, gain) => {
      const o = ctx.createOscillator();
      o.type = type;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(this.eGain);
      o.start();
      return { o, g };
    };
    this.eMotor = osc('sine', 0);
    this.eMotor2 = osc('sine', 0); // 2. harmoninen
    this.eMotor3 = osc('sine', 0); // napaluvun mukainen ylä-ääni
    this.eGear = osc('sine', 0); // hammasrattaiden ryntö
    // Invertterin PWM-vinkuna: korkea ääni, hieman huojuva
    this.eInv = ctx.createOscillator();
    this.eInv.type = 'sine';
    const invHp = ctx.createBiquadFilter();
    invHp.type = 'lowpass';
    invHp.frequency.value = 3000;
    this.eInvGain = ctx.createGain();
    this.eInvGain.gain.value = 0;
    const vib = ctx.createOscillator();
    vib.frequency.value = 7;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 25;
    vib.connect(vibDepth).connect(this.eInv.frequency);
    this.eInv.connect(invHp).connect(this.eInvGain).connect(this.eGain);
    this.eInv.start();
    vib.start();
    // Invertterin suhina
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 2500;
    this.eHiss = ctx.createGain();
    this.eHiss.gain.value = 0;
    loop(this.noise).connect(hiss).connect(this.eHiss).connect(this.eGain);
    // Voimansiirron jyrinä (vetoakselit, tasauspyörästöt)
    this.eRumbleF = ctx.createBiquadFilter();
    this.eRumbleF.type = 'lowpass';
    this.eRumbleF.frequency.value = 150;
    this.eRumble = ctx.createGain();
    this.eRumble.gain.value = 0;
    loop(this.brown).connect(this.eRumbleF).connect(this.eRumble).connect(this.eGain);
  }

  electric(speed, throttle, running, low) {
    const t = this.ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    this.engineGain.gain.setTargetAtTime(0, t, 0.05);
    if (this.sGain) this.sGain.gain.setTargetAtTime(0, t, 0.05);
    // Moottorin kierrokset seuraavat pyöriä suoraan (yksi välitys, 4L kertoo)
    const target = running ? Math.min(1.1, speed * (low ? 1.6 : 1)) : 0;
    this.eSpeed += (target - this.eSpeed) * Math.min(1, 8 * dt);
    const v = this.eSpeed;
    const load = running ? throttle : 0;
    const fm = 30 + v * 650;
    this.eMotor.o.frequency.setTargetAtTime(fm, t, 0.03);
    this.eMotor2.o.frequency.setTargetAtTime(fm * 2, t, 0.03);
    this.eMotor3.o.frequency.setTargetAtTime(fm * 3, t, 0.03);
    this.eGear.o.frequency.setTargetAtTime(fm * 0.5, t, 0.03);
    const spin = Math.min(1, v * 4); // ääni kuuluu vasta liikkeellä
    this.eMotor.g.gain.setTargetAtTime(spin * (0.004 + load * 0.007), t, 0.05);
    this.eMotor2.g.gain.setTargetAtTime(spin * (0.001 + load * 0.0015), t, 0.05);
    this.eMotor3.g.gain.setTargetAtTime(0, t, 0.05);
    this.eGear.g.gain.setTargetAtTime(spin * (0.008 + v * 0.01 + load * 0.004), t, 0.05);
    // Invertteri: hyvin hiljainen pehmeä vire, nousee portaittain lähdössä
    const step = Math.min(4, Math.floor(v * 12));
    const fInv = v < 0.33 ? 900 * Math.pow(1.122, step) : 1400 + v * 300;
    this.eInv.frequency.setTargetAtTime(fInv, t, 0.02);
    this.eInvGain.gain.setTargetAtTime(0, t, 0.05);
    this.eHiss.gain.setTargetAtTime(running ? 0.0004 + spin * load * 0.0012 : 0, t, 0.08);
    this.eRumble.gain.setTargetAtTime(Math.min(1, v * 1.5) * (0.12 + load * 0.1), t, 0.08);
    this.eRumbleF.frequency.setTargetAtTime(90 + v * 350, t, 0.1);
    this.eGain.gain.setTargetAtTime(this.started && this.ctx ? 1 : 0, t, 0.1);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  // Uusi ajo: käynnistysmoottori pyörittää ja diesel syttyy.
  start() {
    if (!this.ctx) return;
    this.rpm = IDLE_RPM;
    this.gear = 0;
    this.started = true;
    this.eSpeed = 0;
    if (this.mode === 'electric') {
      // Kontaktorin naksahdus ja invertterin käynnistysvinkaisu
      this.thump(0.12, 400);
      this.beep(1800, 0.35, 'sine', 0.03, 0.12, 3600);
      this.beep(2400, 0.15, 'sine', 0.025, 0.5);
      return;
    }
    if (this.samplesReady && this.sStartBuf) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.sStartBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      const g = this.ctx.createGain();
      g.gain.value = 0.55;
      s.connect(lp).connect(g).connect(this.engineBus);
      s.start();
      return;
    }
    for (let i = 0; i < 6; i++) {
      this.thump(0.18, 180, i * 0.11);
    }
    this.beep(95, 0.7, 'sawtooth', 0.06, 0, 140);
  }

  // speed 0..1 (pyörien nopeus suhteessa huippunopeuteen), throttle 0..1
  engine(speed, throttle, running, low) {
    if (!this.ctx) return;
    if (this.mode === 'electric') return this.electric(speed, throttle, running, low);
    this.eGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    const t = this.ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;

    // Vaihteen valinta hystereesillä
    const gears = low ? GEARS_L : GEARS_H;
    if (this.gear >= gears.length) this.gear = gears.length - 1;
    const prev = this.gear;
    while (this.gear < gears.length - 1 && speed > gears[this.gear] * 0.96) this.gear++;
    while (this.gear > 0 && speed < gears[this.gear - 1] * 0.7) this.gear--;
    if (this.gear !== prev) this.shiftT = 0.18;
    this.shiftT = Math.max(0, this.shiftT - dt);

    const lo = this.gear ? gears[this.gear - 1] * 0.6 : 0;
    const inGear = Math.min(1.08, Math.max(0, (speed - lo) / (gears[this.gear] - lo)));
    let target = IDLE_RPM + (MAX_RPM - IDLE_RPM) * inGear;
    if (throttle && speed < 0.05) target = Math.max(target, 1500); // kytkin luistaa lähdössä
    if (!running) target = 0;
    // Kierrokset nousevat ja laskevat moottorin hitaudella
    const follow = target > this.rpm ? (throttle ? 6 : 3) : 4;
    this.rpm += (target - this.rpm) * Math.min(1, follow * dt);
    const shifting = this.shiftT > 0;
    const load = shifting ? 0.15 : throttle;

    const r01 = Math.max(0, (this.rpm - IDLE_RPM) / (MAX_RPM - IDLE_RPM));
    if (this.samplesReady) {
      this.sampleEngine(t, r01, load, running);
      return;
    }
    const V = this.voice;
    const rate = Math.max(0.05, (this.rpm / DIESEL_BASE_RPM) * V.pitch);
    this.exhSrc.playbackRate.setTargetAtTime(rate, t, 0.03);
    this.knockSrc.playbackRate.setTargetAtTime(rate, t, 0.03);
    this.exhaust.frequency.setTargetAtTime((380 + r01 * 450 + load * 350) * V.tone, t, 0.05);
    this.exhGain.gain.setTargetAtTime(0.6 + load * 0.3, t, 0.05);
    // Diesel nakuttaa hieman tyhjäkäynnillä ja kuormassa matalilla kierroksilla
    this.knockLevel.gain.setTargetAtTime(running ? (0.6 + load * 0.3) * (1 - r01 * 0.55) * V.knock : 0, t, 0.05);
    this.intakeGain.gain.setTargetAtTime(running ? 0.03 + load * (0.08 + r01 * 0.15) : 0, t, 0.08);
    this.intakeFilter.frequency.setTargetAtTime(300 + r01 * 900, t, 0.1);
    const g = running && this.started ? 0.16 + load * 0.12 + r01 * 0.06 : 0;
    this.engineGain.gain.setTargetAtTime(g, t, running ? 0.06 : 0.35);
  }

  // Renkaiden ääni alustan mukaan: 'grass', 'mud', 'sand', 'snow' tai 'rock'.
  road(speed, surface, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sp = Math.abs(speed);
    const v = Math.min(1, sp / 18);
    const on = airborne ? 0 : 1;
    const P = ROAD_SURFACES[surface] || ROAD_SURFACES.grass;
    // Nappuloiden tahti: 18 nappulaa kierroksella
    this.treadOsc.frequency.setTargetAtTime(Math.max(2, sp * 7.2), t, 0.05);
    this.treadFilter.frequency.setTargetAtTime(P.treadLp + v * 120, t, 0.1);
    this.treadGain.gain.setTargetAtTime(on * Math.min(1, sp * 0.6) * (P.tread + v * P.tread), t, 0.08);
    this.roadFilter.frequency.setTargetAtTime(P.swishF + v * P.swishF * 0.4, t, 0.1);
    this.roadFilter.Q.value = P.swishQ;
    if (this.roadFilter.type !== P.swishType) this.roadFilter.type = P.swishType;
    this.roadGain.gain.setTargetAtTime(on * (P.swish0 * Math.min(1, sp) + v * P.swish), t, 0.08);
    if (airborne || sp < 0.3) return;
    const r = Math.random();
    if (surface === 'rock') {
      if (r < 0.015 + v * 0.05) this.thump(0.06 + Math.random() * 0.08, 200 + Math.random() * 200);
    } else if (surface === 'mud') {
      // Mudan litinä: harvakseltaan pehmeä matala "plops"
      if (r < 0.008 + v * 0.02) {
        const f = 150 + Math.random() * 80;
        this.beep(f, 0.14, 'sine', 0.025 + v * 0.025, 0, f * 0.5);
      }
    }
  }

  // Lyhyt suodatettu kohinanaksahdus (kivi, oksa, lumi).
  tick(vol, freq, dur) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.fxBus);
    src.start(t, Math.random() * 1.8, dur + 0.02);
  }

  // Alastulo / kolahdus: kohinapurske + matala tömähdys.
  thump(vol, freq = 90, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq * 4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f).connect(g).connect(this.fxBus);
    src.start(t, Math.random() * 1.5, 0.25);
    this.beep(freq, 0.16, 'sine', vol * 1.2, when, freq * 0.5);
  }

  // Lintuparven lähtö: nopea siipien räpytys (suodatettuja kohinapurskeita).
  flutter(n = 5) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let b = 0; b < n; b++) {
      const start = t0 + b * 0.05 + Math.random() * 0.06;
      const flaps = 6 + Math.floor(Math.random() * 4);
      const rate = 0.055 + Math.random() * 0.02;
      for (let i = 0; i < flaps; i++) {
        const t = start + i * rate * (1 + i * 0.04);
        const src = this.ctx.createBufferSource();
        src.buffer = this.noise;
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 900 + Math.random() * 500;
        f.Q.value = 0.9;
        const g = this.ctx.createGain();
        const v = 0.05 * (1 - i / flaps) / Math.sqrt(n / 3);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(v, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
        src.connect(f).connect(g).connect(this.fxBus);
        src.start(t, Math.random() * 1.5, 0.06);
      }
    }
  }

  // Mudan litinä / suon lotina / hangen narskahdus kuopassa.
  squelch(kind) {
    if (!this.ctx) return;
    if (kind === 'water') {
      this.tick(0.07 + Math.random() * 0.05, 700 + Math.random() * 500, 0.12);
      return;
    }
    if (kind === 'snow' || kind === 'sand') {
      this.tick(0.05 + Math.random() * 0.05, kind === 'snow' ? 2600 : 1600, 0.06);
      return;
    }
    const t = this.ctx.currentTime;
    const f0 = 180 + Math.random() * 160;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * (kind === 'bog' ? 2.2 : 0.5), t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + 0.15);
  }

  // Äänitorvi: freqs = sävelet (sointu), dur sekunteina.
  horn(freqs = [415, 523], dur = 0.45) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 / Math.sqrt(freqs.length), t + 0.02);
    g.gain.setValueAtTime(0.16 / Math.sqrt(freqs.length), t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.fxBus);
    for (const fr of freqs) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  land(intensity) {
    const v = Math.min(1, intensity);
    this.thump(0.2 + v * 0.5, 70);
    if (v > 0.4) this.beep(1200, 0.06, 'square', 0.03, 0.03, 700); // jousien kilahdus
  }

  winch(on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.winchGain.gain.setTargetAtTime(on ? 0.06 : 0, t, 0.05);
    this.winchOsc.frequency.setTargetAtTime(on ? 210 : 150, t, 0.3);
  }

  beep(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  coin(value) {
    const base = value >= 100 ? 1320 : value >= 25 ? 1175 : 988;
    this.beep(base, 0.08, 'square', 0.05);
    this.beep(base * 1.335, 0.14, 'square', 0.05, 0.06);
    this.beep(base * 2, 0.2, 'sine', 0.04, 0.06);
  }

  // Vaihe vaihtuu: lyhyt fanfaari.
  stage() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, i === 3 ? 0.4 : 0.14, 'square', 0.06, i * 0.1));
    this.beep(262, 0.6, 'triangle', 0.1, 0.3);
  }

  fuel() {
    if (this.mode === 'electric') {
      // Latausääni: nouseva kolmisointu ja sähköinen surahdus
      [660, 880, 1320].forEach((f, i) => this.beep(f, 0.18, 'sine', 0.12, i * 0.07));
      this.beep(120, 0.4, 'sawtooth', 0.05, 0, 240);
      return;
    }
    this.beep(330, 0.35, 'triangle', 0.2, 0, 880);
    // Lorina tankkiin
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(f).connect(g).connect(this.fxBus);
    src.start(t, 0, 0.6);
  }

  click() {
    this.beep(660, 0.05, 'square', 0.05);
  }

  warn() {
    this.beep(520, 0.12, 'square', 0.07);
    this.beep(390, 0.16, 'square', 0.07, 0.14);
  }

  // Moottori sammuu (polttoaine loppu): yskähdyksiä
  sputter() {
    if (this.mode === 'electric') {
      // Akku tyhjä: invertteri sammuu laskevalla vinkunalla
      this.beep(3000, 0.9, 'sine', 0.04, 0, 400);
      this.beep(880, 0.15, 'square', 0.04, 0.9);
      this.beep(660, 0.25, 'square', 0.04, 1.05);
      return;
    }
    for (let i = 0; i < 4; i++) this.thump(0.15, 60 + i * 10, i * 0.22 + Math.random() * 0.08);
  }

  crash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(f).connect(g).connect(this.fxBus);
    src.start(t, 0, 0.9);
    this.thump(0.5, 55);
    // Lasinsirpaleet
    for (let i = 0; i < 6; i++) this.beep(2500 + Math.random() * 2500, 0.08, 'triangle', 0.03, 0.05 + i * 0.05);
  }
}
