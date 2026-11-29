class Engine3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 8, z: -18, yaw: 0, pitch: 0.12, fov: 440, shake: 0 };
    this.queue = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.w = this.canvas.width = window.innerWidth;
    this.h = this.canvas.height = window.innerHeight;
  }

  beginFrame(theme) {
    this.queue.length = 0;
    const ctx = this.ctx, w = this.w, h = this.h;
    const horizon = h * (0.45 + this.cam.pitch * 0.45);

    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);

    this.drawMountains(horizon, theme.mtnFar, 0.25, 65, 190);
    this.drawMountains(horizon, theme.mtnNear, 0.55, 42, 130);

    const ground = ctx.createLinearGradient(0, horizon, 0, h);
    ground.addColorStop(0, theme.gndFar);
    ground.addColorStop(1, theme.gndNear);
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, w, h - horizon);
  }

  drawMountains(horizon, color, parallax, amp, step) {
    const ctx = this.ctx, w = this.w;
    const shift = ((this.cam.yaw * 380 * parallax) % step + step) % step;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = -step; x <= w + step; x += step) {
      const idx = Math.floor((x + this.cam.yaw * 380 * parallax) / step);
      const peak = Math.abs(Math.sin(idx * 1.73 + parallax * 5)) * amp + 14;
      ctx.lineTo(x - shift, horizon - peak);
      ctx.lineTo(x + step * 0.5 - shift, horizon - peak * 0.45);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
  }

  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cosY = Math.cos(this.cam.yaw), sinY = Math.sin(this.cam.yaw);
    const rx = dx * cosY - dz * sinY;
    const rz = dx * sinY + dz * cosY;
    const cosP = Math.cos(this.cam.pitch), sinP = Math.sin(this.cam.pitch);
    const ry = dy * cosP - rz * sinP;
    const fz = dy * sinP + rz * cosP;
    if (fz <= 1.0) return null;
    const scale = this.cam.fov / fz;
    const sx = this.w * 0.5 + rx * scale + (Math.random() - 0.5) * this.cam.shake;
    const sy = this.h * 0.5 - ry * scale + (Math.random() - 0.5) * this.cam.shake;
    return { x: sx, y: sy, z: fz, s: scale };
  }
  shade(hex, factor) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  addQuad(pts, color, layer = 1) {
    const p = pts.map(([vx, vy, vz]) => this.project(vx, vy, vz));
    if (p.some(v => !v)) return;
    const z = p.reduce((sum, v) => sum + v.z, 0) * 0.25;
    this.queue.push({ type: 'quad', p, color, z, layer });
  }

  addBox(cx, cy, cz, w, h, d, yaw, color, layer = 1) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const local = [
      [-hw, -hh, -hd], [hw, -hh, -hd], [hw, hh, -hd], [-hw, hh, -hd],
      [-hw, -hh, hd],  [hw, -hh, hd],  [hw, hh, hd],  [-hw, hh, hd]
    ];
    const v = local.map(([lx, ly, lz]) => [
      cx + lx * c + lz * s,
      cy + ly,
      cz - lx * s + lz * c
    ]);
    const faces = [
      { keys: '3267', shade: 1.15 },
      { keys: '0123', shade: 0.85 },
      { keys: '4567', shade: 0.72 },
      { keys: '1562', shade: 0.95 },
      { keys: '0473', shade: 0.80 }
    ];
    for (const f of faces) {
      const quad = f.keys.split('').map(k => v.at(Number(k)));
      this.addQuad(quad, this.shade(color, f.shade), layer);
    }
  }

  addWheel(cx, cy, cz, radius, width, yaw, spin, rimColor = '#ff8800') {
    const p = this.project(cx, cy, cz);
    if (!p) return;
    const relAngle = Math.abs(Math.sin(yaw - this.cam.yaw));
    const r = radius * p.s;
    const w = Math.max(r * 0.85, (width * 0.65 + radius * 1.15 * relAngle) * p.s);
    this.queue.push({ type: 'wheel', x: p.x, y: p.y, z: p.z, r, w, spin, rimColor, sideView: relAngle, layer: 1 });
  }

  flush() {
    this.queue.sort((a, b) => (a.layer !== b.layer ? a.layer - b.layer : b.z - a.z));
    const ctx = this.ctx;
    for (const item of this.queue) {
      if (item.type === 'quad') {
        const [p0, p1, p2, p3] = item.p;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.fill();
      } else if (item.type === 'wheel') {
        const { x, y, r, w, spin, rimColor, sideView } = item;
        const hw = w * 0.5;
        ctx.fillStyle = '#16181d';
        ctx.beginPath();
        ctx.roundRect(x - hw, y - r, w, r * 2, r * 0.38);
        ctx.fill();
        ctx.strokeStyle = '#0b0c0e';
        ctx.lineWidth = Math.max(1.5, r * 0.08);
        ctx.stroke();

        ctx.fillStyle = '#2c303a';
        for (let i = -2; i <= 2; i++) {
          const phase = ((spin * 1.4 + i * 1.1) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
          const ty = y + Math.cos(phase) * r * 0.78;
          const th = Math.max(2, Math.sin(phase) * r * 0.24);
          if (Math.sin(phase) > 0) {
            ctx.fillRect(x - hw * 0.82, ty - th * 0.5, w * 0.36, th);
            ctx.fillRect(x + hw * 0.10, ty - th * 0.5, w * 0.36, th);
          }
        }

        if (sideView > 0.22) {
          const rimR = r * 0.44;
          const rimX = x + hw * 0.35;
          ctx.fillStyle = '#111317';
          ctx.beginPath();
          ctx.ellipse(rimX, y, rimR * sideView, rimR, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rimColor;
          ctx.beginPath();
          ctx.ellipse(rimX, y, rimR * 0.78 * sideView, rimR * 0.78, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}
