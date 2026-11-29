class RaceManager {
  constructor(world, trucks, onPopup, onFinish, sfx) {
    this.world = world;
    this.trucks = trucks;
    this.player = trucks.at(0);
    this.onPopup = onPopup;
    this.onFinish = onFinish;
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
    if (this.finished) return;
    this.elapsed += dt;

    for (const t of this.trucks) {
      t.update(dt, this.world, input, this.player.segProgress);
    }

    if (this.sfx) {
      const n2o = input.nitro && this.player.nitro > 2 && !input.brake;
      this.sfx.updateEngine(this.player.speed, n2o);
    }

    if (!this.wasGrounded && this.player.grounded && this.sfx) {
      this.sfx.playImpact(90, 0.25);
    }
    this.wasGrounded = this.player.grounded;

    if (this.player.offTrack) {
      this.offWarnTimer -= dt;
      if (this.offWarnTimer <= 0) {
        this.onPopup('OFF TRACK! SLOWING DOWN');
        this.offWarnTimer = 1.4;
      }
    }

    if (!this.player.grounded) {
      this.lastAir = this.player.airTime;
    } else if (this.lastAir > 0.75) {
      const bonus = Math.round(this.lastAir * 60);
      this.raceCash += bonus;
      this.player.nitro = Math.min(100, this.player.nitro + 25);
      this.onPopup(`BIG AIR! +$${bonus} & +NITRO`);
      this.lastAir = 0;
    }

    for (const car of this.world.cars) {
      if (car.crushed) continue;
      const d = Math.hypot(this.player.x - car.x, this.player.z - car.z);
      if (d < 4.5 && this.player.y <= car.y + 2.6) {
        car.crushed = true;
        this.crushes++;
        this.raceCash += 50;
        this.player.nitro = Math.min(100, this.player.nitro + 30);
        engine.cam.shake = 12;
        if (this.sfx) this.sfx.playCrush();
        this.onPopup('CAR CRUSHED! +$50');
      }
    }

    const camDist = 16.5, camHeight = 7.4;
    const targetX = this.player.x - Math.sin(this.player.yaw) * camDist;
    const targetZ = this.player.z - Math.cos(this.player.yaw) * camDist;
    const targetY = this.player.y + camHeight;

    const lerp = Math.min(1, dt * 9);
    engine.cam.x += (targetX - engine.cam.x) * lerp;
    engine.cam.y += (targetY - engine.cam.y) * lerp;
    engine.cam.z += (targetZ - engine.cam.z) * lerp;

    let yawDiff = this.player.yaw - engine.cam.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    engine.cam.yaw += yawDiff * Math.min(1, dt * 8);
    engine.cam.shake *= Math.pow(0.05, dt);

    if (this.player.lap > this.totalLaps && !this.finished) {
      this.finished = true;
      if (this.sfx) this.sfx.stopEngine();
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
    for (let i = 1; i < this.trucks.length; i++) {
      if (this.trucks.at(i).segProgress > this.player.segProgress) rank++;
    }
    return rank;
  }

  render(engine) {
    engine.beginFrame(this.world.theme);
    this.world.render(engine, this.player.segProgress);
    for (const t of this.trucks) {
      t.render(engine);
    }
    engine.flush();
  }
}
