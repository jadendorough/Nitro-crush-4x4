const TRACK_THEMES = [
  {
    id: 'desert', name: 'Mojave Desert',
    skyTop: '#1b6ca8', skyBot: '#f5b971',
    mtnFar: '#a8643b', mtnNear: '#7d4323',
    gndFar: '#d99b52', gndNear: '#b87634',
    roadA: '#7a5230', roadB: '#6b4627', curbA: '#e04f33', curbB: '#f2e8cf',
    propType: 'desert'
  },
  {
    id: 'canyon', name: 'Red Rock Canyon',
    skyTop: '#243b6b', skyBot: '#ff7b54',
    mtnFar: '#8c2d19', mtnNear: '#5e1914',
    gndFar: '#b84228', gndNear: '#8f2d19',
    roadA: '#59291e', roadB: '#4a2017', curbA: '#ffb26b', curbB: '#3d1c15',
    propType: 'canyon'
  },
  {
    id: 'glacier', name: 'Glacier Peak',
    skyTop: '#0f2c59', skyBot: '#a6d1e6',
    mtnFar: '#5c89b5', mtnNear: '#3b648c',
    gndFar: '#dcebf7', gndNear: '#b6d5eb',
    roadA: '#52687a', roadB: '#435766', curbA: '#00c3ff', curbB: '#ffffff',
    propType: 'glacier'
  }
];

class World {
  constructor(trackIndex = 0) {
    this.theme = TRACK_THEMES.at(trackIndex) || TRACK_THEMES.at(0);
    this.totalSegs = 240;
    this.roadWidth = 30;
    this.segments = [];
    this.ramps = [];
    this.cars = [];
    this.props = [];
    this.build();
  }

  build() {
    const pts = [];
    const rx = 560, rz = 780;
    for (let i = 0; i < this.totalSegs; i++) {
      const a = (i / this.totalSegs) * Math.PI * 2;
      const x = Math.sin(a) * rx + Math.sin(a * 3) * 110;
      const z = (1 - Math.cos(a)) * rz + Math.sin(a * 2) * 90;
      const y = Math.sin(a * 4) * 12 + Math.cos(a * 2) * 6;
      pts.push({ x, y, z });
    }

    const colors = ['#d62828', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5'];
    for (let i = 0; i < this.totalSegs; i++) {
      const p1 = pts.at(i);
      const p2 = pts.at((i + 1) % this.totalSegs);
      const yaw = Math.atan2(p2.x - p1.x, p2.z - p1.z);
      this.segments.push({ i, x: p1.x, y: p1.y, z: p1.z, nx: p2.x, ny: p2.y, nz: p2.z, yaw, w: this.roadWidth });

      if (i > 10 && i % 34 === 0) {
        this.ramps.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, z: (p1.z + p2.z) * 0.5, yaw, w: 14, d: 18, h: 4.2 });
      }
      if (i > 8 && i % 18 === 0) {
        const side = ((i % 3) - 1) * 7.5;
        this.cars.push({
          x: (p1.x + p2.x) * 0.5 + Math.cos(yaw) * side,
          y: (p1.y + p2.y) * 0.5,
          z: (p1.z + p2.z) * 0.5 - Math.sin(yaw) * side,
          yaw: yaw + 0.35, color: colors.at(i % colors.length), crushed: false
        });
      }
      if (i % 2 === 0) {
        const dir = i % 4 === 0 ? 1 : -1;
        const dist = this.roadWidth + 14 + (i % 5) * 9;
        this.props.push({
          x: p1.x + Math.cos(yaw) * dir * dist,
          y: p1.y, z: p1.z - Math.sin(yaw) * dir * dist,
          yaw: i * 0.7, scale: 0.85 + (i % 4) * 0.35
        });
      }
    }
  }
  sampleAt(segFloat) {
    const len = this.totalSegs;
    const idx = ((Math.floor(segFloat) % len) + len) % len;
    const frac = segFloat - Math.floor(segFloat);
    const seg = this.segments.at(idx);
    return {
      x: seg.x + (seg.nx - seg.x) * frac,
      y: seg.y + (seg.ny - seg.y) * frac,
      z: seg.z + (seg.nz - seg.z) * frac,
      yaw: seg.yaw
    };
  }

  render(engine, playerSeg) {
    const len = this.totalSegs;
    const base = Math.floor(playerSeg);

    for (let offset = -5; offset <= 75; offset++) {
      const idx = (((base + offset) % len) + len) % len;
      const s = this.segments.at(idx);
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      const hw = s.w * 0.5, cw = hw + 2.5;
      const roadCol = idx % 2 === 0 ? this.theme.roadA : this.theme.roadB;
      const curbCol = idx % 2 === 0 ? this.theme.curbA : this.theme.curbB;

      engine.addQuad([
        [s.x - c * cw, s.y - 0.05, s.z + sn * cw],
        [s.x + c * cw, s.y - 0.05, s.z - sn * cw],
        [s.nx + c * cw, s.ny - 0.05, s.nz - sn * cw],
        [s.nx - c * cw, s.ny - 0.05, s.nz + sn * cw]
      ], curbCol, 0);

      engine.addQuad([
        [s.x - c * hw, s.y, s.z + sn * hw],
        [s.x + c * hw, s.y, s.z - sn * hw],
        [s.nx + c * hw, s.ny, s.nz - sn * hw],
        [s.nx - c * hw, s.ny, s.nz + sn * hw]
      ], roadCol, 0);
    }

    const startSeg = this.segments.at(0);
    if (Math.hypot(startSeg.x - engine.cam.x, startSeg.z - engine.cam.z) < 850) {
      const sc = Math.cos(startSeg.yaw), ssn = Math.sin(startSeg.yaw), hw = startSeg.w * 0.52;
      engine.addBox(startSeg.x - sc * hw, startSeg.y + 6, startSeg.z + ssn * hw, 1.4, 12, 1.4, startSeg.yaw, '#ffffff', 1);
      engine.addBox(startSeg.x + sc * hw, startSeg.y + 6, startSeg.z - ssn * hw, 1.4, 12, 1.4, startSeg.yaw, '#ffffff', 1);
      engine.addBox(startSeg.x, startSeg.y + 11.5, startSeg.z, startSeg.w + 2, 1.8, 1.6, startSeg.yaw, '#ff7b00', 1);
    }

    const pPos = this.sampleAt(playerSeg);
    for (const r of this.ramps) {
      if (Math.hypot(r.x - pPos.x, r.z - pPos.z) > 850) continue;
      const c = Math.cos(r.yaw), sn = Math.sin(r.yaw), hw = r.w * 0.5, hd = r.d * 0.5;
      const p = (lx, ly, lz) => [r.x + lx * c + lz * sn, r.y + ly, r.z - lx * sn + lz * c];
      engine.addQuad([p(-hw, 0.1, -hd), p(hw, 0.1, -hd), p(hw, r.h, hd), p(-hw, r.h, hd)], '#f59e0b', 1);
      engine.addQuad([p(-hw * 0.65, 0.14, -hd * 0.8), p(hw * 0.65, 0.14, -hd * 0.8), p(hw * 0.65, r.h + 0.05, hd * 0.9), p(-hw * 0.65, r.h + 0.05, hd * 0.9)], '#1e293b', 1);
      engine.addQuad([p(-hw * 0.3, 0.18, -hd * 0.5), p(hw * 0.3, 0.18, -hd * 0.5), p(hw * 0.3, r.h + 0.09, hd * 0.95), p(-hw * 0.3, r.h + 0.09, hd * 0.95)], '#38bdf8', 1);
      engine.addQuad([p(-hw, 0, -hd), p(-hw, 0, hd), p(-hw, r.h, hd), p(-hw, 0.1, -hd)], '#b45309', 1);
      engine.addQuad([p(hw, 0, -hd), p(hw, 0.1, -hd), p(hw, r.h, hd), p(hw, 0, hd)], '#92400e', 1);
      engine.addQuad([p(-hw, 0, hd), p(hw, 0, hd), p(hw, r.h, hd), p(-hw, r.h, hd)], '#78350f', 1);
    }

    for (const car of this.cars) {
      if (Math.hypot(car.x - pPos.x, car.z - pPos.z) > 850) continue;
      const h = car.crushed ? 0.55 : 2.1;
      engine.addBox(car.x, car.y + h * 0.5, car.z, 3.4, h, 6.4, car.yaw, car.color, 1);
      if (!car.crushed) engine.addBox(car.x, car.y + 2.5, car.z, 2.8, 1.1, 3.2, car.yaw, '#cbd5e1', 1);
    }

    for (const pr of this.props) {
      if (Math.hypot(pr.x - pPos.x, pr.z - pPos.z) > 950) continue;
      const sc = pr.scale;
      if (this.theme.propType === 'desert') {
        engine.addBox(pr.x, pr.y + 4 * sc, pr.z, 1.3 * sc, 8 * sc, 1.3 * sc, pr.yaw, '#2d6a4f', 1);
        engine.addBox(pr.x, pr.y + 4.5 * sc, pr.z, 3.6 * sc, 1.0 * sc, 1.0 * sc, pr.yaw, '#40916c', 1);
      } else if (this.theme.propType === 'canyon') {
        engine.addBox(pr.x, pr.y + 7 * sc, pr.z, 12 * sc, 14 * sc, 10 * sc, pr.yaw, '#9e2a2b', 1);
      } else {
        engine.addBox(pr.x, pr.y + 6 * sc, pr.z, 4 * sc, 12 * sc, 4 * sc, pr.yaw, '#90e0ef', 1);
        engine.addBox(pr.x, pr.y + 11 * sc, pr.z, 2 * sc, 6 * sc, 2 * sc, pr.yaw, '#caf0f8', 1);
      }
    }
  }
}
