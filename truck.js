class Truck {
  constructor(world, opts = {}) {
    this.isPlayer = Boolean(opts.isPlayer);
    this.style = opts.style || 'crusher';
    
    // Load saved customizer kit & paint for the player if available
    let savedPaint = null;
    let savedLook = null;
    if (this.isPlayer) {
      try {
        savedPaint = localStorage.getItem('nc4x4_paint');
        savedLook = localStorage.getItem('nc4x4_bodyLook');
      } catch (_) {}
    }

    this.bodyLook = opts.bodyLook || savedLook || 'stock';
    this.lane = opts.lane || 0;
    this.segProgress = opts.segOffset || 2;
    this.bodyColor = savedPaint || opts.bodyColor || '#e63946';
    this.trimColor = opts.trimColor || '#ffd166';
    this.maxSpeed = opts.maxSpeed || 72;
    this.accel = opts.accel || 32;
    this.turnRate = opts.turnRate || 1.75;
    this.nitroDrain = opts.nitroDrain || 18;
    this.aiSkill = opts.aiSkill || 1.0;
    this.ghostData = opts.ghostData || null;

    const start = world.sampleAt(this.segProgress);
    this.x = start.x + Math.cos(start.yaw) * this.lane;
    this.y = start.y;
    this.z = start.z - Math.sin(start.yaw) * this.lane;
    this.yaw = start.yaw;

    this.speed = 0;
    this.vy = 0;
    this.squat = 0;
    this.nitro = 100;
    this.grounded = true;
    this.offTrack = false;
    this.airTime = 0;
    this.wheelSpin = 0;
    this.lap = 1;
    this.recordedSamples = [];
  }

  update(dt, world, input = {}, playerSeg = 0) {
    // Safeguard in case null or undefined is explicitly passed for input
    const ctrl = input || {};
    let steer = 0, throttle = 1, useNitro = false;

    if (this.isPlayer) {
      if (ctrl.left) steer -= 1;
      if (ctrl.right) steer += 1;
      if (ctrl.tilt) steer += ctrl.tilt;
      steer = Math.max(-1, Math.min(1, steer));
      if (ctrl.brake) throttle = -0.6;
      if (ctrl.nitro && this.nitro > 2 && throttle > 0) {
        useNitro = true;
        this.nitro = Math.max(0, this.nitro - this.nitroDrain * dt);
      } else {
        this.nitro = Math.min(100, this.nitro + 5 * dt);
      }
      if (Math.random() < 0.35) {
        const segIdx = ((Math.floor(this.segProgress) % world.totalSegs) + world.totalSegs) % world.totalSegs;
        const cSeg = world.sampleAt(segIdx);
        const lateral = (this.x - cSeg.x) * Math.cos(cSeg.yaw) - (this.z - cSeg.z) * Math.sin(cSeg.yaw);
        this.recordedSamples.push({ seg: segIdx, lane: lateral, spd: this.speed, nit: useNitro });
      }
    } else {
      let targetLane = this.lane;
      const gap = playerSeg - this.segProgress;
      const rubberBand = gap > 4 ? Math.min(0.24, gap * 0.015) : (gap < -18 ? -0.06 : 0);
      let speedMult = this.aiSkill + rubberBand;

      if (this.ghostData && this.ghostData.length > 0) {
        const segIdx = ((Math.floor(this.segProgress + 2) % world.totalSegs) + world.totalSegs) % world.totalSegs;
        const g = this.ghostData.find(s => Math.abs(s.seg - segIdx) <= 2);
        if (g) {
          targetLane = g.lane + this.lane * 0.25;
          if (g.nit && this.nitro > 10) useNitro = true;
          speedMult = Math.max(this.aiSkill, g.spd / Math.max(40, this.maxSpeed)) + rubberBand;
        }
      } else if (this.aiSkill >= 1.05 && this.nitro > 20 && (gap > 3 || Math.sin(this.segProgress * 0.25) > 0.5)) {
        useNitro = true;
      }

      if (useNitro) this.nitro = Math.max(0, this.nitro - 12 * dt);
      else this.nitro = Math.min(100, this.nitro + 8 * dt);

      const look = world.sampleAt(this.segProgress + (this.aiSkill >= 1.1 ? 4 : 3));
      const tx = look.x + Math.cos(look.yaw) * targetLane;
      const tz = look.z - Math.sin(look.yaw) * targetLane;
      const desiredYaw = Math.atan2(tx - this.x, tz - this.z);
      let diff = desiredYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = Math.max(-1, Math.min(1, diff * (2.6 + this.aiSkill * 0.8)));
      this._aiMult = speedMult;
    }

    const mult = this.isPlayer ? 1.0 : (this._aiMult || this.aiSkill);
    const topSpd = this.maxSpeed * mult * (useNitro ? 1.38 : 1.0);
    const acc = this.accel * mult * (useNitro ? 1.6 : 1.0);
    if (throttle > 0) this.speed = Math.min(topSpd, this.speed + acc * dt);
    else this.speed = Math.max(-15, this.speed + this.accel * 1.8 * throttle * dt);

    this.yaw += steer * this.turnRate * dt * Math.min(1, Math.abs(this.speed) / 14);
    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;
    this.wheelSpin += (this.speed / 2.2) * dt;
    this.squat *= Math.pow(0.02, dt);

    const approxSeg = this.segProgress;
    let bestSeg = approxSeg, bestDist = Infinity;
    for (let s = Math.floor(approxSeg) - 2; s <= Math.floor(approxSeg) + 3; s++) {
      const pt = world.sampleAt(s);
      const d = Math.hypot(pt.x - this.x, pt.z - this.z);
      if (d < bestDist) { bestDist = d; bestSeg = s; }
    }
    if (bestDist < 30 && bestSeg > this.segProgress && bestSeg - this.segProgress <= 2.5) {
      this.segProgress = bestSeg;
    }

    const ground = world.sampleAt(this.segProgress);
    if (bestDist > 16) { this.speed *= Math.pow(0.28, dt); this.offTrack = true; }
    else { this.offTrack = false; }
    if (bestDist > 34) {
      this.x += (ground.x - this.x) * Math.min(1, dt * 6);
      this.z += (ground.z - this.z) * Math.min(1, dt * 6);
      this.speed *= 0.7;
    }

    this.lap = Math.floor(this.segProgress / world.totalSegs) + 1;
    let floorY = ground.y;
    for (const r of world.ramps) {
      const dx = this.x - r.x, dz = this.z - r.z;
      const localZ = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw);
      const localX = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw);
      if (Math.abs(localX) < r.w * 0.55 && Math.abs(localZ) < r.d * 0.5) {
        const p = (localZ + r.d * 0.5) / r.d;
        floorY = Math.max(floorY, r.y + p * r.h);
        if (p > 0.76 && this.grounded && this.speed > 38) { this.vy = 18 + this.speed * 0.14; this.grounded = false; }
      }
    }

    this.vy -= 36 * dt;
    this.y += this.vy * dt;
    if (this.y <= floorY) {
      if (!this.grounded && this.vy < -8) this.squat = Math.min(0.55, Math.abs(this.vy) * 0.022);
      this.y = floorY;
      this.vy = 0;
      this.grounded = true;
      this.airTime = 0;
    } else {
      this.grounded = false;
      this.airTime += dt;
    }
  }
  render(engine) {
    // Sync with customizer if it updated truck.color directly
    const activeBodyColor = this.color || this.bodyColor;

    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const pt = (lx, ly, lz) => [this.x + lx * c + lz * s, this.y + ly, this.z - lx * s + lz * c];
    const box = (lx, ly, lz, w, h, d, col) => { const [x, y, z] = pt(lx, ly, lz); engine.addBox(x, y, z, w, h, d, this.yaw, col, 1); };
    const by = 2.95 - this.squat + (this.grounded ? 0 : 0.22);

    // Wheels & Suspension
    for (const [wx, wy, wz] of [[-2.65, 1.72, 2.85], [2.65, 1.72, 2.85], [-2.65, 1.72, -2.85], [2.65, 1.72, -2.85]]) {
      const [px, py, pz] = pt(wx, wy, wz);
      engine.addWheel(px, py, pz, 1.72, 2.1, this.yaw, this.wheelSpin, this.trimColor);
      box(wx * 0.58, wy + 0.85 - this.squat * 0.5, wz, 0.34, 1.65 - this.squat, 0.34, '#ffd166');
    }
    for (const az of [2.85, -2.85]) {
      box(0, 1.65, az, 4.4, 0.42, 0.45, '#2b303a');
      box(0, 1.65, az, 0.95, 0.85, 0.85, '#181a1f');
    }

    // Chassis & Main Body
    box(0, 2.15 - this.squat * 0.6, 0, 2.5, 0.55, 6.4, '#1e2229');
    box(0, by, 0.15, 3.7, 1.2, 7.0, activeBodyColor);
    for (const side of [-1.45, 1.45]) box(side, by + 0.05, -3.42, 0.48, 0.36, 0.18, '#ff1e1e');

    // Truck Styles
    if (this.style === 'crusher') {
      box(0, by + 0.1, -3.38, 3.2, 0.85, 0.22, this.trimColor);
      box(0, by + 1.05, 0.35, 3.15, 1.05, 3.0, activeBodyColor);
      box(0, by + 1.05, -1.18, 2.6, 0.72, 0.18, '#1d3557');
      box(0, by + 1.0, -2.25, 2.6, 0.95, 0.28, this.trimColor);
    } else if (this.style === 'titan') {
      box(0, by + 1.05, -0.25, 3.3, 1.05, 5.4, activeBodyColor);
      box(0, by + 1.05, -2.98, 2.7, 0.72, 0.18, '#1d3557');
      box(0, by + 1.65, -0.4, 2.8, 0.22, 4.2, this.trimColor);
    } else if (this.style === 'venom') {
      box(0, by + 0.95, 0.5, 2.6, 0.95, 2.8, this.trimColor);
      box(0, by + 0.85, -1.8, 1.5, 0.9, 1.6, '#94a3b8');
      box(0, by + 1.65, -2.9, 3.5, 0.22, 1.1, activeBodyColor);
    } else if (this.style === 'dreadnought') {
      box(0, by + 1.35, 0.85, 3.4, 1.65, 2.8, activeBodyColor);
      box(0, by + 0.65, -1.8, 3.3, 0.25, 2.6, '#64748b');
      for (const sd of [-1.45, 1.45]) box(sd, by + 1.6, -0.7, 0.3, 2.2, 0.3, '#e2e8f0');
    } else if (this.style === 'thunder') {
      box(0, by + 0.95, 0.4, 3.1, 0.95, 2.8, activeBodyColor);
      for (const sd of [-1.2, 1.2]) box(sd, by + 0.95, -1.6, 0.25, 0.85, 3.2, this.trimColor);
      box(0, by + 0.75, -2.2, 1.8, 0.75, 1.6, '#334155');
    } else if (this.style === 'solar') {
      box(0, by + 0.85, 0.2, 2.9, 0.85, 3.4, activeBodyColor);
      for (const sd of [-1.1, 1.1]) box(sd, by + 1.2, -1.8, 0.25, 1.3, 0.25, this.trimColor);
      box(0, by + 1.85, -1.8, 2.6, 0.2, 0.4, this.trimColor);
    } else if (this.style === 'glacier') {
      box(0, by + 1.1, -0.1, 3.35, 1.1, 4.6, activeBodyColor);
      box(0, by + 1.72, 0.6, 2.9, 0.25, 0.6, '#38bdf8');
      box(0, by + 0.2, -3.4, 3.4, 0.7, 0.3, this.trimColor);
    } else if (this.style === 'mammoth') {
      box(0, by + 1.15, -0.3, 3.55, 1.25, 5.8, '#334155');
      box(0, by + 1.2, -3.22, 2.9, 0.85, 0.2, this.trimColor);
      box(0, by + 1.85, -0.3, 3.1, 0.22, 5.0, activeBodyColor);
    } else {
      box(0, by + 0.9, 0.45, 3.0, 0.9, 2.8, activeBodyColor);
      for (const sd of [-1.55, 1.55]) box(sd, by + 1.25, -2.7, 0.22, 1.1, 0.8, this.trimColor);
      box(0, by + 1.75, -2.7, 3.6, 0.22, 0.95, this.trimColor);
    }

    // --- ALTERNATE BODY LOOKS (PAINT & BODY SHOP) ---
    if (this.bodyLook === 'bull_horns' || this.bodyLook === 'horns') {
      box(0, by + 1.62, 0.8, 2.2, 0.2, 0.25, '#1e293b');
      for (const sd of [-1, 1]) {
        box(sd * 1.45, by + 1.75, 0.9, 0.9, 0.24, 0.24, '#f8fafc');
        box(sd * 2.05, by + 2.05, 1.15, 0.45, 0.55, 0.22, '#f1f5f9');
        box(sd * 2.25, by + 2.45, 1.35, 0.22, 0.45, 0.18, '#cbd5e1');
      }
    } else if (this.bodyLook === 'nitro_cage' || this.bodyLook === 'cage') {
      for (const sd of [-1.65, 1.65]) {
        box(sd, by + 1.25, -0.2, 0.18, 1.4, 4.8, '#334155');
        box(sd, by - 0.52, 0.15, 0.15, 0.15, 6.2, '#00f5d4');
      }
      box(0, by + 1.92, 0.2, 3.4, 0.18, 3.6, '#475569');
      box(0, by + 1.85, 2.05, 2.8, 0.22, 0.22, '#00f5d4');
      for (const sd of [-0.65, 0.65]) {
        box(sd, by + 0.85, -2.3, 0.48, 0.48, 1.4, '#0ea5e9');
      }
    }
  }
}
