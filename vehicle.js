// vehicle.js — Toyota Land Cruiser BJ40 (hardtop): fysiikka ja piirto.
// Paikalliset koordinaatit metreinä, y ylöspäin, keula +x-suuntaan.
// Mitat (BJ40 hardtop): akseliväli 2285 mm, pituus ~3870 mm, korkeus ~1950 mm,
// etuylitys 705 mm, takaylitys 880 mm. Origo akselien puolivälissä.

'use strict';

const TIRE_SIZES = [
  { inch: 31, r: 0.395 },
  { inch: 33, r: 0.42 },
  { inch: 35, r: 0.445 },
  { inch: 37, r: 0.47 },
  { inch: 40, r: 0.508 },
  { inch: 44, r: 0.559 },
  { inch: 47, r: 0.597 },
];
// Yli 35" renkaat eivät mahdu vakiokoteloihin: kori nousee automaattisesti
// niin, että renkaan yläreuna pysyy samalla kohdalla (korirunkokorotus).
const TIRE_FIT_R = 0.445;
// Runko pysyy kiinni korissa; korotus tehdään jousituksella (lehtijousilla
// kaari, korotuspalat ja ripustimet, kierrejousilla pidemmät coiloverit).
const FRAME_DROP = 0;
const frameDrop = (cfg) => Math.max(0, (cfg.rideHeight || 0) * FRAME_DROP);
const BUMP_STOP_TRAVEL = 0.13; // suurin jousto ylöspäin lepoasennosta (m)

// Korotussarja: 0, 2", 4", 6" (metreinä). Pyörät alemmas koriin nähden.
const LIFT_KITS = [0, 0.05, 0.1, 0.15];

const VEHICLE_BASE = {
  rearWheelX: -1.1425,
  frontWheelX: 1.1425,
  wheelY: -0.45, // pyörän napa suhteessa koriin levossa
  wheelDensity: 1.2,
  reverseSpeed: 6,
  brakeTorque: 110,
  rollResistTorque: 1.5,
  lowSpeed: 4.2, // alavaihde (4L)
  lowTorqueMul: 2.2,
  airControl: 5.5, // kulmakiihtyvyys ilmassa (rad/s²)
  maxAirSpin: 4.5,
  winchForce: 1.3, // kertaa auton paino
  winchRange: 22,
  bodyColor: '#a8382c', // "Freeborn Red"
  bodyShade: '#7c251c',
  bodyLight: '#c2493b',
  roofColor: '#f1ede2',
  roofShade: '#cfc9b8',
};

// Aikakauden värit (kori, vaalea, tumma).
const BODY_COLORS = {
  red: { name: 'Freeborn Red', c: ['#a8382c', '#c2493b', '#7c251c'] },
  blue: { name: 'Sky Blue', c: ['#6f9fc0', '#8cb8d6', '#4f7d9c'] },
  green: { name: 'Mist Green', c: ['#5f7f62', '#78997a', '#45604a'] },
  beige: { name: 'Beige', c: ['#c4b08a', '#d8c8a4', '#9f8b66'] },
  yellow: { name: 'Mustard', c: ['#c99a2e', '#dcb24a', '#a07a20'] },
  orange: { name: 'Oranssi', c: ['#d0661e', '#e38038', '#a24c12'] },
  olive: { name: 'Oliivi', c: ['#5c5f3a', '#74784c', '#43462a'] },
  white: { name: 'Valkoinen', c: ['#e4e2da', '#f4f2ec', '#b8b5aa'] },
  black: { name: 'Musta', c: ['#2c2d30', '#46474b', '#1a1b1d'] },
};

// Päivitystasot ja automalli -> ajoarvot.
function buildVehicleConfig(up, colorId = 'red', modelId = 'bj40') {
  const M = CAR_MODELS[modelId] || CAR_MODELS.bj40;
  const col = M.fixedColors || (BODY_COLORS[colorId] || BODY_COLORS.red).c;
  const tire = TIRE_SIZES[up.tires] || TIRE_SIZES[0];
  const ts = M.tireScale || 1;
  const r = M.tireR ? M.tireR(up.tires || 0) : tire.r * ts;
  const r0 = M.tireR ? M.tireR(0) : TIRE_SIZES[0].r * ts;
  const fitR = M.fitR || TIRE_FIT_R * ts;
  const lift = LIFT_KITS[up.lift || 0] || 0;
  const rideHeight = lift + Math.max(0, r - fitR);
  return {
    ...VEHICLE_BASE,
    model: M,
    electric: !!M.electric,
    rearWheelX: M.rearWheelX,
    frontWheelX: M.frontWheelX,
    hook: M.hook,
    wheelRadius: r,
    baseWheelRadius: r0,
    tireInch: tire.inch,
    tireFriction: 0.92 + 0.065 * up.tires,
    lift,
    rideHeight,
    ballastHeight: rideHeight + (M.ballastH || 0),
    wheelY: M.wheelY - rideHeight,
    // Isommissa renkaissa myös lyhyemmät välitykset -> pito säilyy.
    motorTorque: (50 + 10 * up.engine) * Math.max(1, r / (r0 * 1.063)) * (M.power || 1),
    maxSpeed: (15 + 1.3 * up.engine) * (M.speed || 1),
    suspensionHz: (3.6 + 0.18 * up.suspension) * (M.susp || 1),
    suspensionDamping: 0.5 + 0.07 * up.suspension + (M.damp || 0),
    airControl: VEHICLE_BASE.airControl * (M.air || 1),
    // Kattotelineen kanisterit / lisäakku: +15 % kapasiteettia
    fuelCapacity: (100 + 30 * up.tank + (up.rack ? 15 : 0)) * (M.fuel || 1),
    hasWinch: up.winch > 0,
    snorkel: !!up.snorkel,
    rack: !!up.rack,
    bullbar: !!up.bullbar,
    lightbar: !!up.lightbar,
    bodyColor: col[0],
    bodyLight: col[1],
    bodyShade: col[2],
  };
}

// Korin mittapisteet (x). Maanpinta on levossa n. y = -0,85.
const BJ40 = {
  bumper: 1.88, // etupuskurin kärki
  nose: 1.79, // lokasuojan etureuna (1,1425 + 0,705 - puskuri)
  grille: 1.74, // säleikön etupinta
  cowl: 0.72, // tuulilasin juuri / oven etureuna
  wsTop: 0.66, // tuulilasin yläreuna
  bPillar: -0.36, // oven takareuna
  rear: -2.02, // korin takapää (takaylitys 880 mm)
  sill: -0.285, // korin alareuna (n. 0,56 m maasta)
  fender: 0.225, // lokasuojan yläpinta
  hood: 0.31, // konepellin yläpinta
  belt: 0.255, // vyötärölinja (n. 1,10 m maasta)
  winTop: 0.86, // ikkunoiden yläreuna
  roofFront: 1.0, // katon etulippa
  roof: 1.085, // katto (n. 1,93 m maasta)
};

const V2 = (p) => planck.Vec2(p[0], p[1]);

class Vehicle {
  constructor(world, x, y, cfg, level) {
    this.world = world;
    this.cfg = cfg;

    this.chassis = world.createBody({
      type: 'dynamic',
      position: planck.Vec2(x, y),
      linearDamping: level.drag || 0,
      angularDamping: cfg.model.angDamp || 0,
    });
    const part = (pts, density, friction, userData) =>
      this.chassis.createFixture(new planck.Polygon(pts.map(V2)), { density, friction, userData });
    // Mallin kappaleet (models.js): alakori ja raskas runko alhaalla -> matala
    // painopiste, viistetyt alanurkat liukuvat kivien yli, 'cabin' = katto.
    for (const [pts, density, friction, ud] of cfg.model.fixtures) part(pts, density, friction, ud);

    // Akselit ja tasauspyörästöt pysyvät pyörien korkeudella, vaikka koria
    // nostetaan. Mallinnetaan ne anturi-kappaleina (eivät törmää, mutta painavat),
    // jolloin korotettu auto ei muutu liian kaatumisherkäksi.
    const baseMass = this.chassis.getMass();
    const rh = cfg.ballastHeight || 0;
    if (rh > 0) {
      const ballast = baseMass * 1.6 * rh;
      const ay = cfg.wheelY + 0.1;
      for (const ax of [cfg.rearWheelX, cfg.frontWheelX]) {
        this.chassis.createFixture(
          new planck.Polygon([[ax - 0.3, ay - 0.1], [ax + 0.3, ay - 0.1], [ax + 0.3, ay + 0.1], [ax - 0.3, ay + 0.1]].map(V2)),
          { density: ballast / 2 / 0.12, isSensor: true, userData: 'axle' }
        );
      }
    }
    // Lisäpaino ei saa heikentää kiihtyvyyttä. Eri mallien teho skaalataan
    // massan ja renkaan koon mukaan, jotta kiihtyvyys pysyy samaa luokkaa.
    this.torqueScale =
      (this.chassis.getMass() / baseMass) * (baseMass / BJ40_MASS) * (cfg.baseWheelRadius / TIRE_SIZES[0].r);

    // Jousen painuma auton painon alla. Pyörät asennetaan sen verran alemmas
    // (ja kori ylemmäs), että levossa kori on oikealla korkeudella.
    const wheelMass = cfg.wheelDensity * Math.PI * cfg.wheelRadius ** 2;
    const chassisMass = this.chassis.getMass();
    const effMass = 1 / (1 / chassisMass + 1 / wheelMass);
    const k = effMass * (2 * Math.PI * cfg.suspensionHz) ** 2;
    const sag = (chassisMass * 10) / 2 / k;
    y += sag;
    this.chassis.setPosition(planck.Vec2(x, y));

    this.wheels = [];
    this.joints = [];
    for (const wx of [cfg.rearWheelX, cfg.frontWheelX]) {
      const wheel = world.createBody({
        type: 'dynamic',
        position: planck.Vec2(x + wx, y + cfg.wheelY - sag),
        angularDamping: 0.05,
      });
      wheel.createFixture(new planck.Circle(cfg.wheelRadius), {
        density: cfg.wheelDensity,
        friction: cfg.tireFriction,
        userData: 'wheel',
      });
      const joint = world.createJoint(
        new planck.WheelJoint(
          {
            enableMotor: true,
            motorSpeed: 0,
            maxMotorTorque: cfg.rollResistTorque,
            frequencyHz: cfg.suspensionHz,
            dampingRatio: cfg.suspensionDamping,
          },
          this.chassis,
          wheel,
          wheel.getPosition(),
          planck.Vec2(0, 1)
        )
      );
      this.wheels.push(wheel);
      this.joints.push(joint);
    }
    this.bodies = [this.chassis, ...this.wheels];
    this.capture();

    this.winchTarget = null;
    this.wheelContacts = 0;
    this.cabinContacts = 0;
    this.chassisContacts = 0;
    this.wheelTouch = [0, 0]; // [taka, etu]
    this.braking = false;
    this.reversing = false;
    this.onBegin = (c) => this.countContact(c, +1);
    this.onEnd = (c) => this.countContact(c, -1);
    world.on('begin-contact', this.onBegin);
    world.on('end-contact', this.onEnd);
  }

  countContact(contact, delta) {
    const a = contact.getFixtureA();
    const b = contact.getFixtureB();
    let part = null;
    if (a.getUserData() === 'ground') part = b.getUserData();
    else if (b.getUserData() === 'ground') part = a.getUserData();
    if (part === 'wheel') {
      this.wheelContacts += delta;
      const body = (a.getUserData() === 'wheel' ? a : b).getBody();
      const i = this.wheels.indexOf(body);
      if (i >= 0) this.wheelTouch[i] += delta;
    } else if (part === 'cabin') this.cabinContacts += delta;
    else if (part === 'chassis') this.chassisContacts += delta;
  }

  destroy() {
    this.world.off('begin-contact', this.onBegin);
    this.world.off('end-contact', this.onEnd);
    for (const b of this.bodies) this.world.destroyBody(b);
  }

  get position() {
    return this.chassis.getPosition();
  }

  totalMass() {
    return this.bodies.reduce((m, b) => m + b.getMass(), 0);
  }

  get airborne() {
    return this.wheelContacts <= 0;
  }

  // Keulinta: vain takapyörä maassa, kori ei osu maahan.
  get wheelie() {
    return this.wheelTouch[0] > 0 && this.wheelTouch[1] <= 0 && this.chassisContacts <= 0 && this.cabinContacts <= 0;
  }

  forwardSpeed() {
    const v = this.chassis.getLinearVelocity();
    const a = this.chassis.getAngle();
    return v.x * Math.cos(a) + v.y * Math.sin(a);
  }

  // 1 = pystyssä, -1 = katollaan.
  uprightness() {
    return Math.cos(this.chassis.getAngle());
  }

  // Pyörien keskimääräinen kehänopeus (moottoriääntä varten).
  wheelSpeed() {
    let s = 0;
    for (const w of this.wheels) s += Math.abs(w.getAngularVelocity());
    return (s / this.wheels.length) * this.cfg.wheelRadius;
  }

  // Tallennetaan edellinen tila piirron interpolointia varten.
  capture() {
    this.prev = this.bodies.map((b) => {
      const p = b.getPosition();
      return { x: p.x, y: p.y, a: b.getAngle() };
    });
  }

  lerped(i, alpha) {
    const b = this.bodies[i];
    const p = b.getPosition();
    const q = this.prev[i];
    return {
      x: q.x + (p.x - q.x) * alpha,
      y: q.y + (p.y - q.y) * alpha,
      a: q.a + (b.getAngle() - q.a) * alpha,
    };
  }

  // input = { gas, brake, low, winch: {x,y}|null, noFuel }
  // Joustonrajoitin: planckin WheelJointissa ei ole rajoja, joten jäykkä
  // kumivaste estää pyörää painumasta lokasuojan sisään ja runkoa pohjaamasta.
  bumpStops() {
    const cfg = this.cfg;
    const ch = this.chassis;
    const up = ch.getWorldVector(planck.Vec2(0, 1));
    const m = ch.getMass();
    // Vain hitaassa ryöminnässä (kivikko): hypyistä alas tultaessa jäykkä
    // vaste heittäisi auton katolleen.
    const v = Math.abs(this.forwardSpeed());
    const blend = Math.max(0, Math.min(1, (4 - v) / 2));
    if (blend <= 0) return;
    const k = m * 220 * blend;
    const c = m * 20 * blend;
    this.wheels.forEach((w, i) => {
      const local = ch.getLocalPoint(w.getPosition());
      const comp = local.y - (cfg.wheelY + BUMP_STOP_TRAVEL);
      if (comp <= 0) return;
      const anchor = ch.getWorldPoint(planck.Vec2(local.x, cfg.wheelY));
      const vRel = planck.Vec2.dot(
        planck.Vec2.sub(w.getLinearVelocity(), ch.getLinearVelocityFromWorldPoint(anchor)),
        up
      );
      const f = Math.max(0, k * comp + c * vRel);
      w.applyForceToCenter(planck.Vec2.mul(up, -f), true);
      ch.applyForce(planck.Vec2.mul(up, f), anchor, true);
    });
  }

  update(input) {
    const cfg = this.cfg;
    const r = cfg.wheelRadius;
    this.bumpStops();
    this.updateSway();
    const low = input.low;
    const torqueMul = low ? cfg.model.lowTorqueMul || cfg.lowTorqueMul : 1;
    let speed = 0;
    let torque = cfg.rollResistTorque;
    const gas = input.gas && !input.noFuel;
    const reverse = input.brake && !input.noFuel;

    if (gas) {
      // Pyörän positiivinen kulmanopeus on vastapäivään, joten eteenpäin on negatiivinen.
      speed = -(low ? cfg.lowSpeed : cfg.maxSpeed) / r;
      torque = cfg.motorTorque * this.torqueScale * torqueMul;
      // Alavaihteen kytkeminen vauhdissa ei saa lukita pyöriä (auto kaatuisi keulalleen).
      if (low && this.forwardSpeed() > cfg.lowSpeed * 1.3) {
        torque = Math.min(torque, cfg.brakeTorque * this.torqueScale * 0.5);
      }
    } else if (input.brake) {
      if (this.forwardSpeed() > 0.8 || !reverse) {
        speed = 0;
        torque = cfg.brakeTorque * this.torqueScale * torqueMul;
      } else {
        speed = (low ? cfg.lowSpeed * 0.7 : cfg.reverseSpeed) / r;
        torque = cfg.motorTorque * this.torqueScale * 0.7 * torqueMul;
      }
    } else if (low) {
      // Alavaihteella moottorijarrutus pitää auton paikallaan rinteessä.
      torque = cfg.motorTorque * 0.8;
    }
    // Upottava kuoppa (muta, suo, hiekka, hanki): 4H-vaihteella moottori sakkaa
    // ja auto juuttuu; 4L:n vääntö riittää. Lisäksi muta imee autoa paikalleen.
    const mud = input.mud || 0;
    this.inMud = mud;
    if (mud > 0) {
      // 4H: renkaat sutivat ja kaivautuvat -> vääntö katoaa ja auto uppoaa syvemmälle
      // Vedessä pohja kantaa: ei kaivautumista, vain vastus.
      const spin = (gas || reverse) && !low && input.mudDig !== false ? 1 : 0;
      if (spin) torque *= Math.max(0.05, 1 - 1.3 * mud);
      // Vinssi vetää auton ylös kuopasta, jolloin renkaat eivät kaivaudu.
      const dig = spin && !(input.winch && cfg.hasWinch);
      const v = this.chassis.getLinearVelocity();
      const sp = v.length();
      if (sp > 0.02) {
        // Imu + vauhdissa kasvava vastus (roiske hidastaa rajusti)
        const F = this.totalMass() * 10 * mud * ((input.mudResist || 0.6) * Math.tanh(sp / 0.25) + 0.02 * sp * sp) * (dig ? 1.9 : 0.8);
        this.chassis.applyForceToCenter(planck.Vec2((-v.x / sp) * F, (-v.y / sp) * F * 0.5), true);
      }
    }
    for (const j of this.joints) {
      j.setMotorSpeed(speed);
      j.setMaxMotorTorque(torque);
    }
    this.braking = !!input.brake && speed === 0;
    this.reversing = !!input.brake && speed > 0;

    // Pystyyn nousun esto: jos keula nousee maassa liian jyrkästi (auto seisoisi
    // takapuskurinsa varassa), vääntöä leikataan ja keulaa painetaan alas.
    let pitch = this.chassis.getAngle() % (Math.PI * 2);
    if (pitch > Math.PI) pitch -= Math.PI * 2;
    if (pitch < -Math.PI) pitch += Math.PI * 2;
    const p0 = cfg.model.wheelieStart || 0.95;
    // Ennakoiva: nopeasti nouseva keula huomioidaan etukäteen, ja esto toimii
    // myös hetken, kun takapyörä pomppaa irti maasta.
    const wAng = this.chassis.getAngularVelocity();
    const pp = pitch + Math.max(0, wAng) * 0.3;
    const nearGround = !this.airborne || (this.airT || 0) < 0.35;
    if (nearGround && pp > p0 && pitch < 2.2) {
      const k = Math.min(1, (pp - p0) / 0.35);
      if (gas && pp > p0 + 0.15) {
        const cut = 1 - 0.8 * Math.min(1, (pp - p0 - 0.15) / 0.3);
        for (const j of this.joints) j.setMaxMotorTorque(torque * cut);
      }
      if (wAng > -1.5) {
        // Moottorin reaktiovääntö kumotaan (muuten auto nousee täydellä kaasulla pystyyn).
        const cancel = gas ? torque * 2 * k * (cfg.model.reactionCancel ?? 1) : 0;
        this.chassis.applyTorque(-(this.chassis.getInertia() * (cfg.model.wheelieGain || 4) * k + cancel), true);
      }
    }

    // Ilmassa kaasu kallistaa keulaa ylös, jarru alas.
    // Vasta oikeassa ilmalennossa (ei pikkupompuissa lähdössä tai kivikossa).
    this.airT = this.airborne ? (this.airT || 0) + 1 / 60 : 0;
    if (this.airT > 0.08 && (input.gas || input.brake)) {
      const dir = input.gas ? 1 : -1;
      const w = this.chassis.getAngularVelocity();
      if (dir * w < cfg.maxAirSpin) {
        this.chassis.applyTorque(dir * this.chassis.getInertia() * cfg.airControl, true);
      }
    }

    // Vinssi vetää puskurista kohti puuta.
    this.winchTarget = null;
    if (input.winch && cfg.hasWinch) {
      const hook = this.chassis.getWorldPoint(V2(cfg.hook));
      const dx = input.winch.x - hook.x;
      const dy = input.winch.y - hook.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.2) {
        this.winchTarget = input.winch;
        const v = this.chassis.getLinearVelocity();
        const towards = (v.x * dx + v.y * dy) / dist;
        if (towards < 2.5) {
          // Veto painopisteeseen (ei kaada autoa), pystykomponentti rajattu ettei auto nouse ilmaan.
          const weight = this.totalMass() * 10;
          const f = (cfg.winchForce * weight) / dist;
          const fy = Math.max(-0.7 * weight, Math.min(0.7 * weight, dy * f));
          this.chassis.applyForceToCenter(planck.Vec2(dx * f, fy), true);
        }
      }
    }
  }

  // Korin visuaalinen jousto: kiihdytys painaa perää, jarrutus keulaa, töyssyt
  // heilauttavat koria. Vain piirtoa varten (ei vaikuta fysiikkaan).
  updateSway() {
    const v = this.chassis.getLinearVelocity();
    const a = this.chassis.getAngle();
    const fwd = v.x * Math.cos(a) + v.y * Math.sin(a);
    const up = -v.x * Math.sin(a) + v.y * Math.cos(a);
    if (this.swayPrev) {
      const dF = fwd - this.swayPrev.f;
      const dU = up - this.swayPrev.u;
      const tLean = Math.max(-0.045, Math.min(0.045, dF * 0.22));
      this.leanV = ((this.leanV || 0) + (tLean - (this.lean || 0)) * 0.14) * 0.82;
      this.lean = (this.lean || 0) + this.leanV;
      const tBob = Math.max(-0.05, Math.min(0.05, -dU * 0.06));
      this.bobV = ((this.bobV || 0) + (tBob - (this.bob || 0)) * 0.18) * 0.8;
      this.bob = (this.bob || 0) + this.bobV;
    }
    this.swayPrev = { f: fwd, u: up };
  }

  // ---------- Piirto ----------

  // Piirtojärjestys kuten oikeassa autossa: pyöränkotelot ja alusta -> renkaat ->
  // korin paneelit (lokasuoja peittää renkaan yläosan) -> vinssivaijeri.
  // Auto piirretään ensin omaan puskuriinsa (WebGL: render target), jonka päälle
  // lisätään kiilto ja varjostus vain auton pikseleihin (source-atop).
  draw(ctx, alpha) {
    const c = this.lerped(0, alpha);
    const wheels = [this.lerped(1, alpha), this.lerped(2, alpha)];
    const m = ctx.getTransform();
    const k = Math.hypot(m.a, m.b);
    if (!(k > 0) || typeof document === 'undefined') {
      this.drawAt(ctx, c, wheels);
      return;
    }
    const span = 9;
    const S = Math.ceil(span * k);
    if (!this.buf || this.buf.width !== S) {
      this.buf = document.createElement('canvas');
      this.buf.width = this.buf.height = S;
    }
    const g = this.buf.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, S, S);
    g.setTransform(k, 0, 0, -k, S / 2 - c.x * k, S / 2 + c.y * k);
    this.drawAt(g, c, wheels, true);
    this.shade(g, c);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(1 / k, -1 / k);
    ctx.drawImage(this.buf, -S / 2, -S / 2);
    ctx.restore();
    this.drawWinch(ctx, c);
  }

  // Valaistus auton pinnoille: yläpinnat kiiltävät, alaosa varjossa, lasissa/maalissa
  // vinot heijastusjuovat, illalla lämmin sivuvalo auringon puolelta.
  shade(g, c) {
    const M = this.cfg.model;
    const roof = (M.lightbarBeam ? M.lightbarBeam[1] : 1.1) + 0.05;
    const low = -0.45 - this.cfg.wheelRadius;
    const L = this.light || { sun: 0, night: 0 };
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.translate(c.x, c.y);
    g.rotate(c.a);
    const v = g.createLinearGradient(0, roof, 0, low);
    v.addColorStop(0, 'rgba(255,255,255,0.2)');
    v.addColorStop(0.25, 'rgba(255,255,255,0.04)');
    v.addColorStop(0.55, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,10,0.3)');
    g.fillStyle = v;
    g.fillRect(-6, low, 12, roof - low);
    // Heijastusjuovat (vinot, kuin taivas heijastuisi kyljestä)
    const sill = M.dirt ? M.dirt[2] : -0.3;
    g.fillStyle = 'rgba(255,255,255,0.09)';
    for (const [x0, w] of [[-0.9, 0.35], [-0.35, 0.12], [0.9, 0.22]]) {
      g.beginPath();
      g.moveTo(x0, sill);
      g.lineTo(x0 + w, sill);
      g.lineTo(x0 + w + 0.7, roof);
      g.lineTo(x0 + 0.7, roof);
      g.closePath();
      g.fill();
    }
    // Aurinko oikealta: reunavalo; illalla lämmin ja voimakkaampi
    const sunK = 1 - (L.night || 0) / 0.58;
    const rim = g.createLinearGradient(3, 0, 0.5, 0);
    const warm = L.sun || 0;
    rim.addColorStop(0, `rgba(255,${Math.round(235 - warm * 90)},${Math.round(190 - warm * 120)},${(0.1 + warm * 0.18) * sunK})`);
    rim.addColorStop(1, 'rgba(255,200,150,0)');
    g.fillStyle = rim;
    g.fillRect(0.5, low, 4, roof - low);
    g.restore();
  }

  drawWinch(ctx, c) {
    if (!this.winchTarget) return;
    const cos = Math.cos(c.a);
    const sin = Math.sin(c.a);
    const [kx, ky] = this.cfg.hook;
    const hx = c.x + kx * cos - ky * sin;
    const hy = c.y + kx * sin + ky * cos;
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(this.winchTarget.x, this.winchTarget.y);
    ctx.stroke();
  }

  // c = korin paikka ja kulma, wheels = pyörien paikat (maailmakoordinaatit).
  drawAt(ctx, c, wheels, noWinch) {
    const M = this.cfg.model;
    const custom = !!M.draw;
    const cos = Math.cos(c.a);
    const sin = Math.sin(c.a);
    const local = wheels.map((w) => {
      const dx = w.x - c.x;
      const dy = w.y - c.y;
      return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
    });

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    if (custom) (M.drawUnder || drawUnderGeneric)(ctx, this, local);
    else this.drawUnderbody(ctx, local);
    ctx.restore();

    // Jousitus renkaan takana: näkyy korin ja renkaan välissä.
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    this.drawSuspension(ctx, local);
    ctx.restore();

    wheels.forEach((w) => this.drawWheel(ctx, w));

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    if (this.lean || this.bob) {
      // Kori kallistuu akselien korkeudelta
      ctx.translate(0, -0.3);
      ctx.rotate(this.lean || 0);
      ctx.translate(0, 0.3 + (this.bob || 0));
    }
    if (custom) {
      M.draw(ctx, this);
      this.drawDirt(ctx);
      drawAccessoriesGeneric(ctx, this);
    } else this.drawBody(ctx);
    ctx.restore();

    if (!noWinch && this.winchTarget) {
      const [kx, ky] = this.cfg.hook;
      const hx = c.x + kx * cos - ky * sin;
      const hy = c.y + kx * sin + ky * cos;
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(this.winchTarget.x, this.winchTarget.y);
      ctx.stroke();
    }
  }

  // BJ40, Niva ja Hilux: lehtijouset; muut: coiloverit ja tukivarret.
  drawSuspension(ctx, wl) {
    if (this.cfg.model.leaf || !this.cfg.model.draw) this.drawLeafSprings(ctx, wl);
    else this.drawCoilovers(ctx, wl);
  }

  // Iskunvaimennin + kierrejousi korista navalle ja tukivarsi rungosta navalle.
  // Yläpää on korin sisällä (kori peittää sen), joten jousi "tulee" korin alta.
  drawCoilovers(ctx, wl) {
    const cfg = this.cfg;
    const M = cfg.model;
    const r = cfg.wheelRadius;
    const sill = M.dirt ? M.dirt[2] : -0.3;
    const frameY = (M.frame ? M.frame[2] : sill - 0.06) - frameDrop(cfg);
    const axles = [cfg.rearWheelX, cfg.frontWheelX];
    const springCol = cfg.lift ? '#e0b020' : M.spring || '#c8402e';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    wl.forEach((w, i) => {
      const inward = axles[i] < 0 ? 1 : -1;
      const hub = [w.x, w.y];
      // Tukivarsi: rungosta navalle (paksu, tumma)
      const armRoot = [axles[i] + inward * Math.min(0.9, r * 1.5), frameY + 0.02];
      ctx.strokeStyle = '#1c1c1c';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(armRoot[0], armRoot[1]);
      ctx.lineTo(hub[0], hub[1]);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(armRoot[0], armRoot[1] + 0.03);
      ctx.lineTo(hub[0], hub[1] + 0.03);
      ctx.stroke();
      // Iskari: yläkiinnike hieman sisempänä korin alla
      const top = [axles[i] + inward * 0.22, sill + 0.12];
      const dx = hub[0] - top[0];
      const dy = hub[1] - top[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const mid = [top[0] + dx * 0.55, top[1] + dy * 0.55];
      // Mäntävarsi (kromi) alaosassa, runko-osa yläosassa
      ctx.strokeStyle = '#d9dcdf';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(mid[0], mid[1]);
      ctx.lineTo(hub[0], hub[1]);
      ctx.stroke();
      ctx.strokeStyle = '#2f3237';
      ctx.lineWidth = 0.085;
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      ctx.lineTo(mid[0], mid[1]);
      ctx.stroke();
      // Kierrejousi iskarin ympärillä (venyy ja painuu pyörän mukana)
      const coils = 6;
      const sLen = len * 0.62;
      const amp = 0.075;
      ctx.strokeStyle = springCol;
      ctx.lineWidth = 0.032;
      ctx.beginPath();
      for (let k = 0; k <= coils * 2; k++) {
        const t = k / (coils * 2);
        const side = k === 0 || k === coils * 2 ? 0 : k % 2 ? 1 : -1;
        const px = top[0] + ux * sLen * t + nx * amp * side;
        const py = top[1] + uy * sLen * t + ny * amp * side;
        if (k) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 0.01;
      ctx.stroke();
      // Jousilautanen ja napakiinnike
      ctx.strokeStyle = '#1c1c1c';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(top[0] + ux * sLen + nx * 0.1, top[1] + uy * sLen + ny * 0.1);
      ctx.lineTo(top[0] + ux * sLen - nx * 0.1, top[1] + uy * sLen - ny * 0.1);
      ctx.stroke();
      ctx.fillStyle = '#26282b';
      ctx.beginPath();
      ctx.arc(hub[0], hub[1], Math.min(r, M.rimMax || 0.43) * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a8d91';
      ctx.beginPath();
      ctx.arc(hub[0], hub[1], Math.min(r, M.rimMax || 0.43) * 0.09, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Lehtijousitus: kaareva lehtipaketti (lehdet lyhenevät
  // alaspäin), keskellä U-pultit akselille, sisäpäässä kiinteä ripustin ja
  // ulkopäässä heiluva sakkeli runkoon sekä iskunvaimennin. Jousi oikenee
  // joustaessa ja kaartuu roikkuessa; korotuksessa kaari ja korotuspala kasvavat.
  // Piirretään renkaan taakse, joten näkyvät jousen päät renkaan molemmin puolin.
  drawLeafSprings(ctx, wl) {
    const cfg = this.cfg;
    const M = cfg.model;
    const r = cfg.wheelRadius;
    const drop = frameDrop(cfg);
    const sill = M.dirt ? M.dirt[2] : BJ40.sill;
    const [fx0, fx1, fbRaw] = M.frame || [-1.75, 1.7, -0.42];
    const [bx0, bx1] = M.dirt ? [M.dirt[0], M.dirt[1]] : [BJ40.rear, BJ40.nose];
    const fb = fbRaw - drop; // rungon alareuna
    const axles = [cfg.rearWheelX, cfg.frontWheelX];
    const lift = cfg.lift || 0;
    const leaves = 5 + Math.round(lift / 0.05);
    const t = 0.03; // lehden paksuus
    const steel = '#3a3e44';
    const shine = '#80868e';
    ctx.lineJoin = 'round';
    const poly = (pts, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    };
    const seg = (x0, y0, x1, y1, col, w, cap = 'round') => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.lineCap = cap;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };
    const eye = (x, y) => {
      ctx.fillStyle = steel;
      ctx.beginPath();
      ctx.arc(x, y, 0.036, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d0d0d';
      ctx.beginPath();
      ctx.arc(x, y, 0.018, 0, Math.PI * 2);
      ctx.fill();
    };
    wl.forEach((w, i) => {
      const ax = axles[i];
      const out = ax < 0 ? -1 : 1; // auton päätyä kohti
      const dyLive = w.y - cfg.wheelY; // + = jousi painuu kasaan
      // Jousen puolipituudet: sisäpää (ripustin) ja ulkopää (sakkeli)
      const reach = Math.max(0.55, r + 0.34);
      const lin = Math.max(0.35, Math.min(reach, Math.abs(ax) - 0.25));
      const lout = Math.max(0.3, Math.min(reach, out > 0 ? bx1 - 0.15 - ax : ax - bx0 - 0.15));
      // Silmät rungon alla, mutta korin alareunan alapuolella, jotta ne näkyvät
      const eyeY = Math.min(fb, sill - 0.02) - 0.07;
      const arch0 = 0.1 + lift * 0.6; // kaari levossa
      const arch = Math.max(-0.05, arch0 - dyLive);
      const cy = eyeY - arch; // päälehden keskikohta (liikkuu akselin mukana)
      const cx = w.x;
      // Ripustin (kiinteä) ja sakkeli; sakkeli kääntyy kun jousi pitenee
      const hx = ax - out * lin;
      const sx0 = ax + out * lout;
      const S = 0.1;
      const P = [sx0 + out * 0.05, eyeY + Math.sqrt(S * S - 0.05 * 0.05)];
      const grow = Math.max(-0.07, Math.min(0.07, ((arch0 * arch0 - arch * arch) * 2) / (3 * lout)));
      const ex = sx0 + out * grow;
      const ey = P[1] - Math.sqrt(Math.max(0.0004, S * S - (ex - P[0]) ** 2));
      const ends = out > 0 ? [[hx, eyeY], [ex, ey]] : [[ex, ey], [hx, eyeY]];
      const [L, R] = ends;
      // Lehden käyrä: kaksi paraabelin puolikasta silmistä keskelle
      const leaf = (k) => {
        const f = k === 0 ? 1 : Math.max(0.22, 0.97 - k * (0.68 / leaves));
        const pts = [];
        const n = 14;
        for (let j = -n; j <= n; j++) {
          const u = (j / n) * f;
          const E = u < 0 ? L : R;
          const x = cx + (E[0] - cx) * Math.abs(u);
          const y = cy + (E[1] - cy) * u * u - k * t;
          pts.push([x, y]);
        }
        return pts;
      };
      const strokePts = (pts, col, wdt, oy = 0) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = wdt;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y + oy) : ctx.moveTo(x, y + oy)));
        ctx.stroke();
      };

      // Iskunvaimennin: kori -> akseli, vino sisäänpäin
      const top = [ax - out * (r * 0.55 + 0.12), Math.max(fb + 0.02, sill + 0.08)];
      const bot = [cx - out * 0.16, w.y - 0.04];
      const mid = [top[0] + (bot[0] - top[0]) * 0.55, top[1] + (bot[1] - top[1]) * 0.55];
      seg(mid[0], mid[1], bot[0], bot[1], '#d9dcdf', 0.035);
      seg(top[0], top[1], mid[0], mid[1], lift ? '#e0b020' : '#3a3d42', lift ? 0.08 : 0.07);
      if (lift) seg(top[0], top[1], mid[0], mid[1], 'rgba(255,255,255,0.25)', 0.015);
      eye(top[0], top[1]);
      eye(bot[0], bot[1]);

      // Ripustin: tukeva kolmiolevy rungosta silmälle
      const fy = fb + 0.04;
      poly([[hx - 0.07, fy], [hx + 0.07, fy], [hx + 0.03, eyeY - 0.01], [hx - 0.03, eyeY - 0.01]], '#1b1c1e');
      // Sakkelin kiinnike rungossa ja sakkelilevy
      poly([[P[0] - 0.05, fy], [P[0] + 0.05, fy], [P[0] + 0.025, P[1]], [P[0] - 0.025, P[1]]], '#1b1c1e');
      // Runko-ulokkeet, jos jousen pää menee rungon ohi
      const fe = out > 0 ? fx1 : fx0;
      if ((P[0] - fe) * out > -0.05) poly([[fe, fb], [P[0] + out * 0.06, fb], [P[0] + out * 0.06, fy + 0.06], [fe, fy + 0.06]], '#1e1e1e');

      // Lehtipaketti: lyhimmät alimpana
      for (let k = leaves - 1; k >= 0; k--) {
        const pts = leaf(k);
        strokePts(pts, '#121314', t + 0.004);
        strokePts(pts, steel, t - 0.004);
        strokePts(pts, shine, 0.006, t * 0.3);
      }
      // Ohjainpannat
      for (const k of [1, 3]) {
        if (k >= leaves) continue;
        const pts = leaf(k);
        for (const pIdx of [5, pts.length - 6]) {
          const [x, y] = pts[pIdx];
          ctx.fillStyle = '#34373b';
          ctx.fillRect(x - 0.015, y - 0.012 - (leaves - 1 - k) * t * 0.3, 0.03, t * (k + 1.2));
        }
      }
      eye(L[0], L[1]);
      eye(R[0], R[1]);
      seg(P[0], P[1], ex, ey, '#2c2e31', 0.045);
      eye(P[0], P[1]);
      eye(ex, ey);

      // Keskellä: korotuspala, U-pultit ja akselin putki (pääosin renkaan takana)
      const packBot = cy - (leaves - 1) * t - t / 2;
      const axTop = w.y + 0.075;
      const block = packBot - axTop;
      if (block > 0.01) {
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(cx - 0.08, axTop, 0.16, block);
      }
      const uTop = cy + t;
      const uBot = Math.min(w.y - 0.09, packBot - 0.02);
      ctx.fillStyle = '#1f2022';
      ctx.fillRect(cx - 0.1, uTop - 0.005, 0.2, 0.03);
      for (const sx of [-0.075, 0.075]) seg(cx + sx, uTop, cx + sx, uBot, '#9a9da1', 0.022, 'butt');
      ctx.fillRect(cx - 0.1, uBot - 0.02, 0.2, 0.025);
      ctx.fillStyle = '#26282b';
      ctx.beginPath();
      ctx.arc(cx, w.y, 0.075, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Pyöränaukot: [keskipiste x, y, säde]
  archGeometry() {
    const c = this.cfg;
    if (c.model.arches) return c.model.arches;
    return [
      [c.rearWheelX, -0.45, 0.47],
      [c.frontWheelX, -0.45, 0.48],
    ];
  }

  drawUnderbody(ctx, wheelsLocal) {
    const cfg = this.cfg;
    // Pyöränkoteloiden pimeä sisus (renkaan takana)
    ctx.fillStyle = '#121212';
    for (const [cx, cy, r] of this.archGeometry()) {
      ctx.beginPath();
      ctx.arc(cx, cy, r - 0.01, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
    }
    // Tikasrunko: korotuksessa runko laskeutuu korin alle korotuspalojen varaan
    const drop = frameDrop(cfg);
    if (drop > 0.03) {
      ctx.fillStyle = '#2a2a2a';
      for (const x of [-1.45, 0, 1.4]) ctx.fillRect(x - 0.07, -0.32 - drop, 0.14, drop + 0.04);
    }
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(-1.75, -0.42 - drop, 3.45, 0.13);
  }

  drawBody(ctx) {
    const cfg = this.cfg;
    const B = BJ40;
    const [rear, front] = this.archGeometry();
    const yb = B.belt;
    const box = (x0, y0, x1, y1, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    const line = (pts, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    };
    const outline = (w = 0.025) => {
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = w;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    // Kulma, jossa kaari leikkaa vaakaviivan y.
    const archAngle = ([, cy, r], y) => Math.asin(Math.max(-1, Math.min(1, (y - cy) / r)));
    const paint = (y0, y1) => {
      const g = ctx.createLinearGradient(0, y1, 0, y0);
      g.addColorStop(0, cfg.bodyLight);
      g.addColorStop(0.35, cfg.bodyColor);
      g.addColorStop(1, cfg.bodyShade);
      return g;
    };

    // --- Puskurit ---
    box(1.58, -0.37, B.bumper, -0.22, '#252525');
    box(1.6, -0.27, B.bumper, -0.245, '#5e5e5e');
    box(-2.1, -0.38, -1.94, -0.24, '#252525');
    if (cfg.hasWinch) {
      box(1.64, -0.22, 1.84, -0.08, '#3a3a3a');
      box(1.66, -0.19, 1.82, -0.11, '#8a8a8a');
      box(B.bumper - 0.03, -0.34, B.bumper + 0.05, -0.27, '#d0a020');
    }

    // --- Lava ja ovi: yksi paneeli takapyöränaukolla ---
    const ra = archAngle(rear, B.sill);
    ctx.beginPath();
    ctx.moveTo(B.rear, yb);
    ctx.lineTo(B.rear, B.sill + 0.1);
    ctx.quadraticCurveTo(B.rear, B.sill, B.rear + 0.1, B.sill);
    ctx.lineTo(rear[0] - rear[2] * Math.cos(ra), B.sill);
    ctx.arc(rear[0], rear[1], rear[2], Math.PI - ra, ra, true);
    ctx.lineTo(B.cowl + 0.04, B.sill);
    ctx.lineTo(B.cowl + 0.04, yb);
    ctx.closePath();
    ctx.fillStyle = paint(B.sill, yb);
    ctx.fill();
    outline();
    // Takakulman pyöristys: varjostus korin takareunassa
    const rc = ctx.createLinearGradient(B.rear, 0, B.rear + 0.16, 0);
    rc.addColorStop(0, 'rgba(0,0,0,0.3)');
    rc.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rc;
    ctx.fillRect(B.rear, B.sill + 0.04, 0.16, yb - B.sill - 0.04);
    // Takapyöränaukon reunus
    ctx.strokeStyle = cfg.bodyShade;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(rear[0], rear[1], rear[2] + 0.02, Math.PI - ra, ra, true);
    ctx.stroke();

    // --- Valkoinen hardtop: katto, B-pilari ja takaosan sivut ---
    ctx.beginPath();
    ctx.moveTo(B.bPillar, yb);
    ctx.lineTo(B.bPillar, B.winTop);
    ctx.lineTo(B.wsTop + 0.03, B.winTop);
    ctx.lineTo(B.wsTop + 0.02, B.winTop + 0.06);
    ctx.lineTo(B.wsTop + 0.1, B.roofFront); // lippa tuulilasin yllä
    ctx.quadraticCurveTo(B.wsTop - 0.6, B.roof + 0.015, -1.0, B.roof);
    ctx.lineTo(B.rear + 0.24, B.roof);
    ctx.quadraticCurveTo(B.rear, B.roof, B.rear, B.roof - 0.24); // pyöristetty takakulma
    ctx.lineTo(B.rear, yb);
    ctx.closePath();
    const roofG = ctx.createLinearGradient(0, B.roof, 0, yb);
    roofG.addColorStop(0, '#ffffff');
    roofG.addColorStop(0.2, cfg.roofColor);
    roofG.addColorStop(1, cfg.roofShade);
    ctx.fillStyle = roofG;
    ctx.fill();
    outline();
    // Katon reuna ja vesikouru
    line([[B.wsTop + 0.08, B.roofFront - 0.04], [-1.0, B.roof - 0.05], [B.rear + 0.22, B.roof - 0.05]], 'rgba(0,0,0,0.18)', 0.02);
    line([[B.wsTop + 0.04, B.winTop + 0.04], [B.rear + 0.04, B.winTop + 0.04]], cfg.roofShade, 0.03);
    // Hardtopin ja lavan sauma
    line([[B.rear, yb + 0.01], [B.bPillar, yb + 0.01]], 'rgba(0,0,0,0.35)', 0.02);

    // --- Oven ikkunakehys (korin väri) ja tuulilasin kehys ---
    ctx.beginPath();
    ctx.moveTo(B.bPillar, yb);
    ctx.lineTo(B.bPillar, B.winTop);
    ctx.lineTo(B.wsTop, B.winTop);
    ctx.lineTo(B.cowl, yb);
    ctx.closePath();
    ctx.fillStyle = cfg.bodyColor;
    ctx.fill();
    outline(0.02);

    // Kyljen vaakasuora prässilinja (lavasta oven etureunaan)
    line([[B.rear + 0.06, 0.085], [B.cowl, 0.085]], 'rgba(255,255,255,0.22)', 0.018);
    line([[B.rear + 0.06, 0.068], [B.cowl, 0.068]], 'rgba(0,0,0,0.22)', 0.014);

    // --- Ikkunat ---
    const glass = ctx.createLinearGradient(0, B.winTop, 0, yb);
    glass.addColorStop(0, '#dcedf3');
    glass.addColorStop(1, '#7aa6ba');
    ctx.fillStyle = glass;
    const wy0 = yb + 0.06;
    const wy1 = B.winTop - 0.06;
    ctx.beginPath(); // oven ikkuna
    ctx.moveTo(B.bPillar + 0.06, wy0);
    ctx.lineTo(B.cowl - 0.08, wy0);
    ctx.lineTo(B.wsTop + 0.02, wy1);
    ctx.lineTo(B.bPillar + 0.06, wy1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath(); // liukuikkunat
    ctx.roundRect(-1.5, wy0, 1.02, wy1 - wy0, 0.03);
    ctx.fill();
    ctx.beginPath(); // kiertävä takakulmaikkuna
    ctx.moveTo(-1.6, wy0);
    ctx.lineTo(-1.6, wy1);
    ctx.lineTo(B.rear + 0.2, wy1);
    ctx.quadraticCurveTo(B.rear + 0.05, wy1, B.rear + 0.05, wy1 - 0.15);
    ctx.lineTo(B.rear + 0.05, wy0);
    ctx.closePath();
    ctx.fill();
    // Kulmaikkunan kaartuminen ja heijastukset
    const wrap = ctx.createLinearGradient(B.rear + 0.05, 0, -1.6, 0);
    wrap.addColorStop(0, 'rgba(40,70,90,0.45)');
    wrap.addColorStop(0.5, 'rgba(255,255,255,0.15)');
    wrap.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = wrap;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (const x of [-1.28, 0.05]) {
      ctx.beginPath();
      ctx.moveTo(x, wy1 - 0.02);
      ctx.lineTo(x + 0.1, wy1 - 0.02);
      ctx.lineTo(x - 0.06, wy0 + 0.02);
      ctx.lineTo(x - 0.16, wy0 + 0.02);
      ctx.closePath();
      ctx.fill();
    }
    line([[-0.99, wy0], [-0.99, wy1]], cfg.roofShade, 0.03); // liukuikkunan puite
    // Kääntyvä tuuletusikkuna oven ikkunan etuosassa: korin värinen puite
    line([[B.cowl - 0.27, wy0], [B.cowl - 0.25, wy1 + 0.01]], cfg.bodyColor, 0.045);
    line([[B.cowl - 0.27, wy0], [B.cowl - 0.25, wy1 + 0.01]], 'rgba(0,0,0,0.35)', 0.01);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(B.cowl - 0.23, wy0 + 0.02);
    ctx.lineTo(B.cowl - 0.11, wy0 + 0.02);
    ctx.lineTo(B.wsTop - 0.04, wy1 - 0.02);
    ctx.lineTo(B.cowl - 0.22, wy1 - 0.02);
    ctx.closePath();
    ctx.fill();

    // Kuski
    const dx = 0.1;
    ctx.fillStyle = '#2f3b46';
    ctx.beginPath();
    ctx.ellipse(dx - 0.02, wy0 + 0.06, 0.16, 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2b48c';
    ctx.beginPath();
    ctx.arc(dx, wy0 + 0.24, 0.095, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b5d34';
    ctx.beginPath();
    ctx.arc(dx, wy0 + 0.27, 0.1, 0, Math.PI);
    ctx.fill();
    box(dx, wy0 + 0.26, dx + 0.15, wy0 + 0.29, '#3b5d34');
    line([[dx + 0.28, wy0 + 0.02], [dx + 0.38, wy0 + 0.17]], '#222', 0.035); // ratti

    // Pystysuora tuulilasin kehys saranoineen
    ctx.lineCap = 'round';
    line([[B.cowl + 0.01, yb + 0.03], [B.wsTop + 0.02, B.winTop + 0.04]], cfg.bodyColor, 0.075);
    ctx.lineCap = 'butt';
    line([[B.cowl + 0.01, yb + 0.03], [B.wsTop + 0.02, B.winTop + 0.04]], 'rgba(0,0,0,0.35)', 0.015);
    box(B.cowl - 0.02, yb - 0.01, B.cowl + 0.07, yb + 0.05, '#444');

    // Oven saumat, saranat, kahva, peili
    line([[B.bPillar, yb], [B.bPillar, B.sill + 0.02], [B.cowl + 0.04, B.sill + 0.02]], cfg.bodyShade, 0.022);
    box(B.cowl + 0.05, 0.08, B.cowl + 0.1, 0.17, '#6f6f6f');
    box(B.cowl + 0.05, -0.18, B.cowl + 0.1, -0.09, '#6f6f6f');
    box(B.bPillar + 0.08, 0.13, B.bPillar + 0.22, 0.17, '#d0d0d0');
    line([[B.cowl - 0.05, B.winTop - 0.25], [B.cowl + 0.07, B.winTop - 0.15]], '#333', 0.025);
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.ellipse(B.cowl + 0.09, B.winTop - 0.11, 0.04, 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lavan yksityiskohdat: tankkiluukku, takavalo
    ctx.fillStyle = cfg.bodyShade;
    ctx.beginPath();
    ctx.arc(-1.82, 0.06, 0.055, 0, Math.PI * 2);
    ctx.fill();
    box(B.rear - 0.02, -0.14, B.rear + 0.04, 0.08, this.braking ? '#ff3a2a' : '#a8160f');
    if (this.braking) {
      // Jarruvalon hehku
      const g = ctx.createRadialGradient(B.rear - 0.02, -0.03, 0, B.rear - 0.02, -0.03, 0.35);
      g.addColorStop(0, 'rgba(255,60,40,0.55)');
      g.addColorStop(1, 'rgba(255,60,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(B.rear - 0.4, -0.38, 0.5, 0.7);
    }
    // Peruutusvalo
    box(B.rear - 0.02, -0.2, B.rear + 0.04, -0.15, this.reversing ? '#fffbe0' : '#d8d2c0');
    if (this.reversing) {
      const g = ctx.createRadialGradient(B.rear - 0.02, -0.17, 0, B.rear - 0.02, -0.17, 0.3);
      g.addColorStop(0, 'rgba(255,255,230,0.6)');
      g.addColorStop(1, 'rgba(255,255,230,0)');
      ctx.fillStyle = g;
      ctx.fillRect(B.rear - 0.35, -0.47, 0.45, 0.6);
    }

    // --- Vararengas takaovessa (sivulta näkyy kulutuspinta) ---
    {
      const sr = 0.38;
      const cy = -0.3 + sr;
      const x0 = B.rear - 0.23;
      const x1 = B.rear - 0.01;
      // Kiinnike
      box(B.rear - 0.04, cy - 0.05, B.rear + 0.01, cy + 0.05, '#555');
      ctx.fillStyle = '#1b1b1b';
      ctx.beginPath();
      ctx.roundRect(x0, cy - sr, x1 - x0, sr * 2, 0.09);
      ctx.fill();
      // Kulutuspinnan nappulat
      ctx.fillStyle = '#2e2e2e';
      for (let y = cy - sr + 0.07; y < cy + sr - 0.06; y += 0.075) {
        ctx.fillRect(x0 + 0.02, y, 0.08, 0.035);
        ctx.fillRect(x0 + 0.12, y + 0.037, 0.08, 0.035);
      }
      // Sivupinnan pyöristys
      const sg = ctx.createLinearGradient(x0, 0, x1, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0.12)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0)');
      sg.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.roundRect(x0, cy - sr, x1 - x0, sr * 2, 0.09);
      ctx.fill();
      // Vanteen keskiö näkyy kapeana
      box(x1 - 0.03, cy - 0.12, x1 + 0.005, cy + 0.12, '#cfcabd');
    }

    // --- Konepelti: tasainen, nousee selvästi lokasuojien yläpuolelle ---
    const hoodFront = B.nose - 0.07;
    ctx.beginPath();
    ctx.moveTo(B.cowl, B.fender);
    ctx.lineTo(B.cowl, B.hood);
    ctx.lineTo(hoodFront - 0.03, B.hood);
    ctx.quadraticCurveTo(hoodFront, B.hood, hoodFront, B.hood - 0.03);
    ctx.lineTo(hoodFront, B.fender);
    ctx.closePath();
    const hoodG = ctx.createLinearGradient(0, B.hood, 0, B.fender);
    hoodG.addColorStop(0, cfg.bodyLight);
    hoodG.addColorStop(1, cfg.bodyShade);
    ctx.fillStyle = hoodG;
    ctx.fill();
    outline(0.02);
    line([[B.cowl + 0.03, B.hood - 0.012], [hoodFront - 0.04, B.hood - 0.012]], 'rgba(255,255,255,0.3)', 0.014);
    // Konepellin salpa
    box(hoodFront - 0.1, B.fender + 0.012, hoodFront - 0.05, B.hood - 0.025, '#8a8a8a');

    // Säleikön / etuhelman tumma rako lokasuojan alla puskurin yläpuolella
    box(B.nose - 0.2, -0.24, B.grille + 0.02, -0.1, '#202020');

    // --- Etulokasuoja: tasainen yläpinta, lähes pystysuora keula,
    // alakulma viistetty, suuri pyöreä pyöränaukko ---
    const fa0 = archAngle(front, -0.24);
    const fa1 = archAngle(front, B.sill);
    ctx.beginPath();
    ctx.moveTo(B.cowl + 0.04, B.fender);
    ctx.lineTo(B.nose - 0.05, B.fender);
    ctx.quadraticCurveTo(B.nose, B.fender, B.nose, B.fender - 0.05);
    ctx.lineTo(B.nose, -0.1);
    ctx.lineTo(B.nose - 0.1, -0.24);
    ctx.lineTo(front[0] + front[2] * Math.cos(fa0), -0.24);
    ctx.arc(front[0], front[1], front[2], fa0, Math.PI - fa1, false);
    ctx.lineTo(B.cowl + 0.04, B.sill);
    ctx.closePath();
    ctx.fillStyle = paint(B.sill, B.fender);
    ctx.fill();
    outline(0.028);
    // Lokasuojan yläreunan taite ja valoheijastus
    line([[B.cowl + 0.06, B.fender - 0.03], [B.nose - 0.06, B.fender - 0.03]], 'rgba(0,0,0,0.25)', 0.012);
    line([[B.cowl + 0.06, B.fender - 0.015], [B.nose - 0.06, B.fender - 0.015]], 'rgba(255,255,255,0.3)', 0.018);
    // Keulan pyöristys: varjo etureunassa
    const fs = ctx.createLinearGradient(B.nose, 0, B.nose - 0.12, 0);
    fs.addColorStop(0, 'rgba(0,0,0,0.28)');
    fs.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fs;
    ctx.fillRect(B.nose - 0.12, -0.08, 0.12, B.fender - 0.06 + 0.08);
    // Varjo oveen
    const sh = ctx.createLinearGradient(B.cowl + 0.04, 0, B.cowl - 0.08, 0);
    sh.addColorStop(0, 'rgba(0,0,0,0.3)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(B.cowl - 0.08, B.sill + 0.03, 0.12, B.fender - B.sill - 0.03);
    // Pyöränaukon rullattu reunus
    ctx.strokeStyle = cfg.bodyShade;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(front[0], front[1], front[2] + 0.02, fa0, Math.PI - fa1, false);
    ctx.stroke();

    // --- Pyöreä ajovalo lokasuojan etupinnassa: kromikehys työntyy eteen ---
    const hy = 0.085;
    ctx.fillStyle = '#d8d8d8';
    ctx.beginPath();
    ctx.moveTo(B.nose - 0.01, hy + 0.12);
    ctx.bezierCurveTo(B.nose + 0.07, hy + 0.11, B.nose + 0.07, hy - 0.11, B.nose - 0.01, hy - 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.015;
    ctx.stroke();
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.ellipse(B.nose + 0.045, hy, 0.014, 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    line([[B.nose + 0.005, hy + 0.1], [B.nose + 0.04, hy + 0.06]], 'rgba(255,255,255,0.8)', 0.012);
    // Suuntavilkku keulassa ajovalon alla
    box(B.nose - 0.005, -0.06, B.nose + 0.03, -0.01, '#f0a020');
    // Merkki ja sivuheijastin lokasuojassa
    box(0.98, 0.06, 1.26, 0.085, '#dadada');
    box(1.6, 0.0, 1.67, 0.04, '#f0a020');

    this.drawDirt(ctx);
    this.drawAccessories(ctx);
  }

  // Lika: roiskeita korin alaosaan sitä enemmän mitä pidempään ajetaan.
  // this.dirt 0..1 ja this.dirtColor asettaa peli alustan mukaan.
  drawDirt(ctx) {
    const d = this.dirt || 0;
    if (d < 0.02) return;
    const [x0, x1, y0, y1] = this.cfg.model.dirt || [BJ40.rear, BJ40.nose, BJ40.sill, BJ40.fender];
    const B = { rear: x0, nose: x1, sill: y0, fender: y1 };
    if (!this.dirtBlobs) {
      let s = 12345;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      this.dirtBlobs = [];
      for (let i = 0; i < 90; i++) {
        const y = B.sill + Math.pow(r(), 2.2) * 0.5;
        this.dirtBlobs.push({ x: B.rear + r() * (B.nose - B.rear), y, r: 0.015 + r() * 0.05, t: r() * 0.9 + (y - B.sill) * 0.6 });
      }
    }
    ctx.save();
    // Leikkaus: kori sivulta, pyöränaukot pois
    ctx.beginPath();
    ctx.rect(B.rear, B.sill, B.nose - B.rear, B.fender - B.sill);
    for (const a of this.archGeometry()) mArchPath(ctx, a, 0.02);
    ctx.clip('evenodd');
    const col = this.dirtColor || '#4a3a22';
    const g = ctx.createLinearGradient(0, B.sill, 0, B.sill + 0.35);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = Math.min(0.75, d * 0.9);
    ctx.fillStyle = g;
    ctx.fillRect(B.rear, B.sill, B.nose - B.rear, 0.35);
    ctx.fillStyle = col;
    for (const b of this.dirtBlobs) {
      if (b.t > d) continue;
      ctx.globalAlpha = Math.min(0.85, (d - b.t) * 4);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      // Valumajälki alaspäin
      ctx.fillRect(b.x - b.r * 0.35, b.y - b.r * 2.2, b.r * 0.7, b.r * 2.2);
    }
    ctx.restore();
  }

  // Lisävarusteet: snorkkeli, kattoteline kanistereineen, puskurisuoja, lisävalot.
  drawAccessories(ctx) {
    const cfg = this.cfg;
    const B = BJ40;
    const tube = (pts, color, w) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.lineCap = 'butt';
    };
    if (cfg.bullbar) {
      // Putkesta taivutettu puskurisuoja ajovalojen eteen
      const fx = B.bumper + 0.06;
      tube([[B.bumper - 0.05, -0.25], [fx, -0.22], [fx + 0.03, 0.18], [B.nose - 0.02, 0.27]], '#1d1d1d', 0.05);
      tube([[fx + 0.015, -0.02], [B.nose + 0.02, -0.02]], '#1d1d1d', 0.035);
      tube([[fx, -0.2], [fx + 0.025, 0.15]], 'rgba(255,255,255,0.25)', 0.012);
    }
    if (cfg.snorkel) {
      // Snorkkeli: lokasuojasta A-pilarin viertä katon tasalle, imupää eteenpäin
      const x0 = B.cowl + 0.1;
      tube([[x0, B.fender - 0.02], [x0, B.fender + 0.12], [B.wsTop + 0.13, B.winTop], [B.wsTop + 0.11, B.roof + 0.04]], '#1b1b1b', 0.075);
      ctx.fillStyle = '#262626';
      ctx.beginPath();
      ctx.roundRect(B.wsTop + 0.06, B.roof + 0.01, 0.18, 0.1, 0.03);
      ctx.fill();
      tube([[B.wsTop + 0.115, B.fender + 0.2], [B.wsTop + 0.135, B.winTop - 0.1]], 'rgba(255,255,255,0.2)', 0.015);
    }
    const ry = B.roof + 0.03;
    if (cfg.rack) {
      // Kattoteline: kaiteet ja tolpat
      ctx.fillStyle = '#2a2a2a';
      for (const x of [-1.8, -1.2, -0.6, 0.0, 0.45]) ctx.fillRect(x - 0.02, B.roof - 0.01, 0.04, 0.08);
      tube([[-1.85, ry + 0.06], [0.5, ry + 0.06]], '#2a2a2a', 0.035);
      tube([[-1.85, ry + 0.18], [0.5, ry + 0.18]], '#2a2a2a', 0.03);
      // Kaksi kanisteria ja kuormapeite
      for (const x of [-1.7, -1.42]) {
        ctx.fillStyle = '#4b5b2c';
        ctx.beginPath();
        ctx.roundRect(x, ry + 0.07, 0.24, 0.3, 0.03);
        ctx.fill();
        ctx.fillStyle = '#3a4722';
        ctx.fillRect(x + 0.04, ry + 0.37, 0.08, 0.04);
        ctx.strokeStyle = '#6b7c45';
        ctx.lineWidth = 0.015;
        ctx.beginPath();
        ctx.moveTo(x + 0.04, ry + 0.12);
        ctx.lineTo(x + 0.2, ry + 0.3);
        ctx.moveTo(x + 0.2, ry + 0.12);
        ctx.lineTo(x + 0.04, ry + 0.3);
        ctx.stroke();
      }
      ctx.fillStyle = '#6a5a40';
      ctx.beginPath();
      ctx.roundRect(-1.05, ry + 0.07, 0.85, 0.2, 0.06);
      ctx.fill();
      tube([[-0.85, ry + 0.07], [-0.85, ry + 0.27]], '#4a3d2a', 0.02);
      tube([[-0.45, ry + 0.07], [-0.45, ry + 0.27]], '#4a3d2a', 0.02);
    }
    if (cfg.lightbar) {
      // Lisävalot katon etureunassa
      const lx = cfg.rack ? 0.15 : 0.2;
      const ly = cfg.rack ? ry + 0.2 : ry + 0.02;
      ctx.fillStyle = '#222';
      ctx.fillRect(lx, ly, 0.36, 0.1);
      ctx.fillStyle = this.lightsOn ? '#fffbe0' : '#cfd6dc';
      ctx.fillRect(lx + 0.33, ly + 0.015, 0.035, 0.07);
      ctx.fillStyle = '#555';
      ctx.fillRect(lx + 0.05, ly - 0.04, 0.03, 0.04);
    }
  }

  drawWheel(ctx, w) {
    const r = this.cfg.wheelRadius;
    ctx.save();
    ctx.translate(w.x, w.y);
    // Rengas painuu maata vasten (litistyy alhaalta)
    if (this.groundY) {
      const pen = r - (w.y - this.groundY(w.x));
      if (pen > -0.04) {
        const q = Math.min(0.07, (pen + 0.04) * 0.7);
        ctx.translate(0, -r);
        ctx.scale(1 + q * 0.5, 1 - q);
        ctx.translate(0, r);
      }
    }
    ctx.rotate(w.a);

    // Rengas ja nappulat
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c2c2c';
    const lugs = 18;
    const lug = 0.07 + Math.max(0, r - 0.42) * 0.25; // mutarenkaissa isommat nappulat
    for (let i = 0; i < lugs; i++) {
      ctx.save();
      ctx.rotate((i / lugs) * Math.PI * 2);
      ctx.fillRect(r - lug, -lug * 0.57, lug + 0.005, lug * 1.14);
      ctx.restore();
    }
    // Kyljen kumikiilto
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    // Muta renkaassa: kertyy laikkuina ja pyörii renkaan mukana
    const d = this.dirt || 0;
    if (d > 0.03) {
      ctx.strokeStyle = this.dirtColor || '#4a3a22';
      for (let i = 0; i < 9; i++) {
        const t0 = i * 0.7 + (i % 3) * 0.4;
        const need = (i / 9) * 0.8;
        if (d < need) continue;
        ctx.globalAlpha = Math.min(0.9, (d - need) * 3);
        ctx.lineWidth = r * (0.14 + (i % 4) * 0.05);
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.9 - (i % 2) * 0.08), t0, t0 + 0.5 + (i % 3) * 0.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(r * 0.78, Math.min(r, this.cfg.model.rimMax || 0.43) * 0.78), 0, Math.PI * 2);
    ctx.stroke();

    // Valkoinen teräsvanne ja iso kromikuppi (vanne ei kasva renkaan mukana)
    const rim = this.cfg.model.rim || { c: '#eceae3', ring: '#bdb9ad' };
    const rr = Math.min(r, this.cfg.model.rimMax || 0.43);
    ctx.fillStyle = rim.c;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.58, 0, Math.PI * 2);
    ctx.fill();
    if (rim.aero) {
      // Umpinainen aerokuppi: kulmikas kuvio
      ctx.strokeStyle = '#55595e';
      ctx.lineWidth = 0.025;
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(t) * rr * 0.15, Math.sin(t) * rr * 0.15);
        ctx.lineTo(Math.cos(t + 0.4) * rr * 0.55, Math.sin(t + 0.4) * rr * 0.55);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    ctx.strokeStyle = rim.ring;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#c9c6bd';
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(t) * rr * 0.43, Math.sin(t) * rr * 0.43, rr * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    const chrome = ctx.createRadialGradient(-rr * 0.1, rr * 0.1, 0, 0, 0, rr * 0.33);
    chrome.addColorStop(0, '#ffffff');
    chrome.addColorStop(0.6, '#c8c8c8');
    chrome.addColorStop(1, '#7d7d7d');
    ctx.fillStyle = chrome;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.33, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#666';
    ctx.beginPath();
    ctx.arc(rr * 0.18, 0, rr * 0.035, 0, Math.PI * 2); // pyörimisen näkyvyys
    ctx.fill();
    ctx.restore();
  }
}
