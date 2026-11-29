class RaceManager {
  constructor(world, trucks, onPopup, onFinish, sfx) {
    this.world = world;
    this.trucks = trucks || [];
    this.player = this.trucks[0] || null;
    this.onPopup = onPopup || (() => {});
    this.onFinish = onFinish || (() => {});
    this.sfx = sfx || null;
    this.totalLaps = 3;
    this.raceCash = 0;
    this.crushes = 0;
    this.elapsed = 0;
    this.finished = false;
    this.lastAir = 0;
    this.wasGrounded = true;
    this.offWarnTimer = 0;
  }

  update(dt, engine, input) {
    if (this.finished || !this.player || !engine) return;
    this.elapsed += dt;

    const safeInput = input || {};
    const playerProg = this.player.segProgress || 0;

    for (const t of this.trucks) {
      if (t.isRemote && t.netTarget) {
        const netLerp = Math.min(1, dt * 12);
        t.x += ((t.netTarget.x ?? t.x) - t.x) * netLerp;
        t.y += ((t.netTarget.y ?? t.y) - t.y) * netLerp;
        t.z += ((t.netTarget.z ?? t.z) - t.z) * netLerp;
        t.yaw += ((t.netTarget.yaw ?? t.yaw) - t.yaw) * netLerp;
        t.lap = t.netTarget.lap ?? t.lap;
        t.segProgress = t.netTarget.segProgress ?? t.segProgress;
        continue;
      }
      if (typeof t.update === 'function') {
        t.update(dt, this.world, safeInput, playerProg);
      }
    }

    const n2o = Boolean(safeInput.nitro && (this.player.nitro || 0) > 2 && !safeInput.brake);
    if (this.sfx && typeof this.sfx.updateEngine === 'function') {
      this.sfx.updateEngine(this.player.speed || 0, n2o);
    }

    if (!this.wasGrounded && this.player.grounded && this.sfx && typeof this.sfx.playImpact === 'function') {
      this.sfx.playImpact(90, 0.25);
    }
    this.wasGrounded = Boolean(this.player.grounded);

    if (this.player.offTrack) {
      this.offWarnTimer -= dt;
      if (this.offWarnTimer <= 0) {
        this.onPopup('OFF TRACK! SLOWING DOWN');
        this.offWarnTimer = 1.4;
      }
    }

    if (!this.player.grounded) {
      this.lastAir = this.player.airTime || 0;
    } else if (this.lastAir > 0.75) {
      const bonus = Math.round(this.lastAir * 60);
      this.raceCash += bonus;
      this.player.nitro = Math.min(100, (this.player.nitro || 0) + 25);
      this.onPopup(`BIG AIR! +$${bonus} & +NITRO`);
      this.lastAir = 0;
    }

    const cars = (this.world && this.world.cars) ? this.world.cars : [];
    for (const car of cars) {
      if (car.crushed) continue;
      const d = Math.hypot((this.player.x || 0) - car.x, (this.player.z || 0) - car.z);
      if (d < 4.5 && (this.player.y || 0) <= (car.y || 0) + 2.6) {
        car.crushed = true;
        this.crushes++;
        this.raceCash += 50;
        this.player.nitro = Math.min(100, (this.player.nitro || 0) + 30);
        if (engine.cam) engine.cam.shake = 12;
        if (this.sfx && typeof this.sfx.playCrush === 'function') this.sfx.playCrush();
        this.onPopup('CAR CRUSHED! +$50');
      }
    }

    if (engine.cam) {
      const px = this.player.x || 0;
      const py = this.player.y || 0;
      const pz = this.player.z || 0;
      const pyaw = this.player.yaw || 0;

      const camDist = n2o ? 18.2 : 16.5;
      const camHeight = n2o ? 7.0 : 7.4;
      const targetX = px - Math.sin(pyaw) * camDist;
      const targetZ = pz - Math.cos(pyaw) * camDist;
      const targetY = py + camHeight;

      const lerp = Math.min(1, dt * 9);
      engine.cam.x = (engine.cam.x || 0) + (targetX - (engine.cam.x || 0)) * lerp;
      engine.cam.y = (engine.cam.y || 0) + (targetY - (engine.cam.y || 0)) * lerp;
      engine.cam.z = (engine.cam.z || 0) + (targetZ - (engine.cam.z || 0)) * lerp;

      let yawDiff = pyaw - (engine.cam.yaw || 0);
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      engine.cam.yaw = (engine.cam.yaw || 0) + yawDiff * Math.min(1, dt * 8);
      engine.cam.shake = (engine.cam.shake || 0) * Math.pow(0.05, dt);
    }

    if ((this.player.lap || 1) > this.totalLaps && !this.finished) {
      this.finished = true;
      if (this.sfx && typeof this.sfx.stopEngine === 'function') this.sfx.stopEngine();
      const rank = this.getRank();
      const prize = Math.max(50, 550 - rank * 125);
      this.onFinish({
        rank,
        earned: this.raceCash + prize,
        time: Number(this.elapsed.toFixed(2)),
        crushes: this.crushes
      });
    }
  }

  getRank() {
    let rank = 1;
    const pProg = this.player ? (this.player.segProgress || 0) : 0;
    for (let i = 1; i < this.trucks.length; i++) {
      if ((this.trucks[i].segProgress || 0) > pProg) rank++;
    }
    return rank;
  }

  render(engine) {
    if (!engine || !this.world) return;
    engine.beginFrame(this.world.theme);
    this.world.render(engine, this.player ? (this.player.segProgress || 0) : 0);
    for (const t of this.trucks) {
      if (typeof t.render === 'function') t.render(engine);
    }
    engine.flush();
  }
}
