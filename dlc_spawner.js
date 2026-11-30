window.DLCSpawner = {
    buildDLCWorld(stage) {
        const totalSegs = 240;
        const roadWidth = stage.roadWidth || 24;
        const segments = [];
        const ramps = [];
        const cars = [];
        const props = [];
        const hazards = [];
        const gaps = [];

        const pts = [];
        const rx = 590, rz = 810;
        for (let i = 0; i < totalSegs; i++) {
            const a = (i / totalSegs) * Math.PI * 2;
            const x = Math.sin(a) * rx + Math.cos(a * 3) * 145;
            const z = (1 - Math.cos(a)) * rz + Math.sin(a * 2) * 125;
            const y = Math.sin(a * 5) * 18 + Math.cos(a * 3) * 9;
            pts.push({ x, y, z });
        }

        for (let i = 0; i < totalSegs; i++) {
            const p1 = pts[i];
            const p2 = pts[(i + 1) % totalSegs];
            const yaw = Math.atan2(p2.x - p1.x, p2.z - p1.z);
            const isGap = (i > 20 && i % 38 >= 33 && i % 38 <= 36);

            segments.push({
                i, x: p1.x, y: p1.y, z: p1.z,
                nx: p2.x, ny: p2.y, nz: p2.z,
                yaw, w: roadWidth, isGap
            });

            if (i > 20 && i % 38 === 31) {
                ramps.push({
                    x: (p1.x + p2.x) * 0.5,
                    y: (p1.y + p2.y) * 0.5,
                    z: (p1.z + p2.z) * 0.5,
                    yaw, w: roadWidth * 0.85, d: 18, h: 4.8
                });
                gaps.push({ startSeg: i + 2, endSeg: i + 5 });
            }

            if (i > 12 && i % 15 === 0 && !isGap) {
                const side = ((i % 3) - 1) * (roadWidth * 0.28);
                hazards.push({
                    x: (p1.x + p2.x) * 0.5 + Math.cos(yaw) * side,
                    baseY: (p1.y + p2.y) * 0.5,
                    dropY: stage.hazardType === 'falling_boulder' ? 28 : 0,
                    z: (p1.z + p2.z) * 0.5 - Math.sin(yaw) * side,
                    yaw, type: stage.hazardType, phase: i * 0.8, active: true
                });
            }

            if (i % 2 === 0) {
                const dir = i % 4 === 0 ? 1 : -1;
                const dist = roadWidth * 0.65 + 10 + (i % 4) * 8;
                props.push({
                    x: p1.x + Math.cos(yaw) * dir * dist,
                    y: p1.y,
                    z: p1.z - Math.sin(yaw) * dir * dist,
                    yaw: i * 0.6,
                    scale: 1.0 + (i % 3) * 0.45
                });
            }
        }
        return {
            theme: stage.theme, totalSegs, roadWidth,
            segments, ramps, cars, props, hazards, gaps,

            sampleAt(segFloat) {
                const idx = ((Math.floor(segFloat) % totalSegs) + totalSegs) % totalSegs;
                const frac = segFloat - Math.floor(segFloat);
                const seg = segments[idx];
                return {
                    x: seg.x + (seg.nx - seg.x) * frac,
                    y: seg.y + (seg.ny - seg.y) * frac,
                    z: seg.z + (seg.nz - seg.z) * frac,
                    yaw: seg.yaw
                };
            },

            render(eng, playerSeg) {
                const base = Math.floor(playerSeg);

                for (let offset = -5; offset <= 75; offset++) {
                    const idx = (((base + offset) % totalSegs) + totalSegs) % totalSegs;
                    const s = segments[idx];
                    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
                    const hw = s.w * 0.5, cw = hw + 2.2;

                    if (s.isGap) {
                        const pitCol = stage.id === 'dlc_lava' ? '#ff2a00' : '#020617';
                        eng.addQuad([
                            [s.x - c * hw, s.y - 1.2, s.z + sn * hw],
                            [s.x + c * hw, s.y - 1.2, s.z - sn * hw],
                            [s.nx + c * hw, s.ny - 1.2, s.nz - sn * hw],
                            [s.nx - c * hw, s.ny - 1.2, s.nz + sn * hw]
                        ], pitCol, 0);
                        continue;
                    }

                    const roadCol = idx % 2 === 0 ? stage.theme.roadA : stage.theme.roadB;
                    const curbCol = idx % 2 === 0 ? stage.theme.curbA : stage.theme.curbB;

                    eng.addQuad([
                        [s.x - c * cw, s.y - 0.05, s.z + sn * cw],
                        [s.x + c * cw, s.y - 0.05, s.z - sn * cw],
                        [s.nx + c * cw, s.ny - 0.05, s.nz - sn * cw],
                        [s.nx - c * cw, s.ny - 0.05, s.nz + sn * cw]
                    ], curbCol, 0);

                    eng.addQuad([
                        [s.x - c * hw, s.y, s.z + sn * hw],
                        [s.x + c * hw, s.y, s.z - sn * hw],
                        [s.nx + c * hw, s.ny, s.nz - sn * hw],
                        [s.nx - c * hw, s.ny, s.nz + sn * hw]
                    ], roadCol, 0);
                }

                const pPos = this.sampleAt(playerSeg);
                for (const r of ramps) {
                    if (Math.hypot(r.x - pPos.x, r.z - pPos.z) > 850) continue;
                    const c = Math.cos(r.yaw), sn = Math.sin(r.yaw), hw = r.w * 0.5, hd = r.d * 0.5;
                    const p = (lx, ly, lz) => [r.x + lx * c + lz * sn, r.y + ly, r.z - lx * sn + lz * c];
                    eng.addQuad([p(-hw, 0.1, -hd), p(hw, 0.1, -hd), p(hw, r.h, hd), p(-hw, r.h, hd)], '#ff6a00', 1);
                }

                for (const h of hazards) {
                    if (!h.active || Math.hypot(h.x - pPos.x, h.z - pPos.z) > 850) continue;
                    const hy = h.baseY + (h.dropY || 0);
                    if (h.type === 'lava_geyser') {
                        eng.addBox(h.x, hy + 3.5, h.z, 3.2, 7.0, 3.2, h.yaw, '#ff3300', 1);
                    } else if (h.type === 'laser_pylon') {
                        eng.addBox(h.x, hy + 3.0, h.z, 1.2, 6.0, 1.2, h.yaw, '#00f5d4', 1);
                    } else {
                        eng.addBox(h.x, hy + 2.2, h.z, 4.2, 4.2, 4.2, h.yaw, '#64748b', 1);
                    }
                }

                if (window.DLCWeapons) {
                    const bob = Math.sin(performance.now() * 0.006) * 0.4;
                    for (const c of DLCWeapons.crates) {
                        if (!c.active || Math.hypot(c.x - pPos.x, c.z - pPos.z) > 850) continue;
                        eng.addBox(c.x, c.y + 1.8 + bob, c.z, 2.4, 2.4, 2.4, performance.now() * 0.002, '#ffd000', 1);
                    }
                    for (const rk of DLCWeapons.rockets) {
                        eng.addBox(rk.x, rk.y, rk.z, 1.0, 1.0, 3.6, rk.yaw, '#ff0044', 1);
                    }
                }

                for (const pr of props) {
                    if (Math.hypot(pr.x - pPos.x, pr.z - pPos.z) > 950) continue;
                    const sc = pr.scale;
                    if (stage.theme.propType === 'lava') {
                        eng.addBox(pr.x, pr.y + 6 * sc, pr.z, 3.5 * sc, 12 * sc, 3.5 * sc, pr.yaw, '#1c1917', 1);
                    } else if (stage.theme.propType === 'abyss') {
                        eng.addBox(pr.x, pr.y + 8 * sc, pr.z, 2.0 * sc, 16 * sc, 2.0 * sc, pr.yaw, '#0ea5e9', 1);
                    } else {
                        eng.addBox(pr.x, pr.y + 7 * sc, pr.z, 5 * sc, 14 * sc, 5 * sc, pr.yaw, '#bae6fd', 1);
                    }
                }
            }
        };
    }
};

(function hookRaceManagerForDLC() {
    function patch() {
        if (typeof RaceManager === 'undefined' || RaceManager.prototype._dlcPatched) return;
        RaceManager.prototype._dlcPatched = true;

        const origUpdate = RaceManager.prototype.update;
        RaceManager.prototype.update = function(dt, engine, input) {
            if (window.World2 && World2.active && World2.dlcWorld && this.world !== World2.dlcWorld) {
                this.world = World2.dlcWorld;
                this.trucks.forEach((t, idx) => {
                    const startPt = this.world.sampleAt(2 + idx);
                    const lane = idx % 2 === 0 ? -4.5 : 4.5;
                    t.segProgress = 2 + idx;
                    t.x = startPt.x + Math.cos(startPt.yaw) * lane;
                    t.y = startPt.y;
                    t.z = startPt.z - Math.sin(startPt.yaw) * lane;
                    t.yaw = startPt.yaw;
                });
            }
            origUpdate.call(this, dt, engine, input);
            if (window.World2 && World2.active) {
                World2.update(dt, this);
                if (window.DLCWeapons) DLCWeapons.update(dt, this, engine);
            }
        };
    }
    patch();
    setInterval(patch, 500);
})();
