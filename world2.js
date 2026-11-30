window.World2 = {
    active: false,
    stageIndex: 0,
    timer: 0,
    dlcWorld: null,

    stages: [
        {
            id: 'dlc_lava',
            name: 'LAVA CALDERA',
            roadWidth: 26,
            gripMod: 1.0,
            hazardType: 'lava_geyser',
            hazardColor: '#ff3300',
            theme: {
                id: 'dlc_lava', name: 'Lava Caldera',
                skyTop: '#1a0200', skyBot: '#801b00',
                mtnFar: '#3b0900', mtnNear: '#240500',
                gndFar: '#2b120a', gndNear: '#170905',
                roadA: '#2e2725', roadB: '#241e1d',
                curbA: '#ff4500', curbB: '#ffbe0b',
                propType: 'lava'
            }
        },
        {
            id: 'dlc_abyss',
            name: 'SHATTERED SKYBRIDGE',
            roadWidth: 19,
            gripMod: 1.0,
            hazardType: 'laser_pylon',
            hazardColor: '#00f5d4',
            theme: {
                id: 'dlc_abyss', name: 'Shattered Skybridge',
                skyTop: '#030712', skyBot: '#172554',
                mtnFar: '#0f172a', mtnNear: '#020617',
                gndFar: '#090d16', gndNear: '#03050a',
                roadA: '#334155', roadB: '#1e293b',
                curbA: '#00f5d4', curbB: '#0284c7',
                propType: 'abyss'
            }
        },
        {
            id: 'dlc_ice',
            name: 'AVALANCHE RIDGE',
            roadWidth: 25,
            gripMod: 0.55,
            hazardType: 'falling_boulder',
            hazardColor: '#64748b',
            theme: {
                id: 'dlc_ice', name: 'Avalanche Ridge',
                skyTop: '#0c192c', skyBot: '#6495ed',
                mtnFar: '#334155', mtnNear: '#1e293b',
                gndFar: '#e2e8f0', gndNear: '#cbd5e1',
                roadA: '#475569', roadB: '#334155',
                curbA: '#38bdf8', curbB: '#ffffff',
                propType: 'ice'
            }
        }
    ],

    loadStage(index) {
        this.active = true;
        this.stageIndex = ((index % 3) + 3) % 3;
        this.timer = 0;
        if (window.DLCSpawner) {
            this.dlcWorld = DLCSpawner.buildDLCWorld(this.stages[this.stageIndex]);
            DLCWeapons.spawnCrates(this.dlcWorld);
        }
        return this.stages[this.stageIndex];
    },

    update(dt, raceMgr) {
        if (!this.active || !raceMgr || !raceMgr.player || !this.dlcWorld) return;
        this.timer += dt;
        const p = raceMgr.player;

        const segIdx = ((Math.floor(p.segProgress) % this.dlcWorld.totalSegs) + this.dlcWorld.totalSegs) % this.dlcWorld.totalSegs;
        for (const gap of this.dlcWorld.gaps) {
            if (segIdx >= gap.startSeg && segIdx <= gap.endSeg) {
                const segInfo = this.dlcWorld.sampleAt(segIdx);
                if (p.y <= segInfo.y + 1.1) {
                    p.segProgress = gap.endSeg + 1.5;
                    const land = this.dlcWorld.sampleAt(p.segProgress);
                    p.x = land.x;
                    p.y = land.y;
                    p.z = land.z;
                    p.yaw = land.yaw;
                    p.vy = 0;
                    p.speed *= 0.25;
                    if (raceMgr.sfx) raceMgr.sfx.playImpact(75, 0.35);
                    if (raceMgr.onPopup) raceMgr.onPopup('TOO SLOW! FELL INTO PIT!');
                }
            }
        }

        for (const h of this.dlcWorld.hazards) {
            if (h.type === 'lava_geyser') {
                h.active = Math.sin(this.timer * 2.6 + h.phase) > 0.15;
            } else if (h.type === 'falling_boulder') {
                const distToPlayer = Math.hypot(p.x - h.x, p.z - h.z);
                if (distToPlayer < 130 && h.dropY > 0) {
                    h.dropY = Math.max(0, h.dropY - 22 * dt);
                }
            }

            if (h.active) {
                const d = Math.hypot(p.x - h.x, p.z - h.z);
                const hy = h.baseY + (h.dropY || 0);
                if (d < 3.4 && Math.abs(p.y - hy) < 3.2) {
                    h.active = false;
                    p.speed *= 0.28;
                    if (raceMgr.sfx) raceMgr.sfx.playCrush();
                    if (raceMgr.onPopup) raceMgr.onPopup('HAZARD IMPACT! -70% SPEED');
                }
            }
        }
    },

    unload() {
        this.active = false;
        this.dlcWorld = null;
        if (window.DLCWeapons) DLCWeapons.hasRocket = false;
    }
};
window.DLCWeapons = {
    crates: [],
    rockets: [],
    hasRocket: false,
    lockedTarget: null,
    lastHitTime: 0,

    spawnCrates(worldObj) {
        this.crates = [];
        if (!worldObj) return;
        for (let i = 14; i < worldObj.totalSegs; i += 18) {
            const pt = worldObj.sampleAt(i);
            const lane = ((i % 3) - 1) * 6.5;
            this.crates.push({
                x: pt.x + Math.cos(pt.yaw) * lane,
                y: pt.y,
                z: pt.z - Math.sin(pt.yaw) * lane,
                active: true,
                respawn: 0
            });
        }
    },

    update(dt, raceMgr, eng) {
        if (!raceMgr || !raceMgr.player) return;
        const p = raceMgr.player;
        const fireBtn = document.getElementById('btn-fire-weapon');
        const reticle = document.getElementById('target-reticle');

        for (const c of this.crates) {
            if (!c.active) {
                c.respawn -= dt;
                if (c.respawn <= 0) c.active = true;
                continue;
            }
            if (Math.hypot(p.x - c.x, p.z - c.z) < 4.5 && Math.abs(p.y - c.y) < 3.5) {
                c.active = false;
                c.respawn = 6.0;
                this.hasRocket = true;
                if (raceMgr.onPopup) raceMgr.onPopup('🚀 HOMING ROCKET LOADED!');
            }
        }

        if (fireBtn) fireBtn.style.display = (World2.active && this.hasRocket) ? 'block' : 'none';

        this.lockedTarget = null;
        let bestDist = 180;
        for (const t of raceMgr.trucks) {
            if (t === p) continue;
            const d = Math.hypot(t.x - p.x, t.z - p.z);
            const ahead = t.segProgress > p.segProgress;
            if (ahead && d < bestDist) {
                bestDist = d;
                this.lockedTarget = t;
            }
        }

        if (reticle) {
            if (World2.active && this.hasRocket && this.lockedTarget && eng && typeof eng.project === 'function') {
                const proj = eng.project(this.lockedTarget.x, this.lockedTarget.y + 3.2, this.lockedTarget.z);
                if (proj && proj.z > 2) {
                    reticle.style.display = 'block';
                    reticle.style.left = proj.x + 'px';
                    reticle.style.top = proj.y + 'px';
                } else {
                    reticle.style.display = 'none';
                }
            } else {
                reticle.style.display = 'none';
            }
        }

        for (let i = this.rockets.length - 1; i >= 0; i--) {
            const rk = this.rockets[i];
            rk.life -= dt;
            if (rk.target) {
                rk.yaw = Math.atan2(rk.target.x - rk.x, rk.target.z - rk.z);
            }
            rk.x += Math.sin(rk.yaw) * rk.speed * dt;
            rk.z += Math.cos(rk.yaw) * rk.speed * dt;

            if (rk.target && Math.hypot(rk.target.x - rk.x, rk.target.z - rk.z) < 4.5) {
                rk.target.speed *= 0.2;
                if (eng && eng.cam) eng.cam.shake = 14;
                if (raceMgr.sfx) raceMgr.sfx.playCrush();
                if (raceMgr.onPopup) raceMgr.onPopup('💥 DIRECT HIT!');
                if (window.OnlineMenu && typeof OnlineMenu.sendState === 'function') {
                    OnlineMenu.sendState({ dlcHit: Date.now() });
                }
                rk.life = 0;
            }
            if (rk.life <= 0) this.rockets.splice(i, 1);
        }
    },

    fireHoming() {
        if (!this.hasRocket || typeof race === 'undefined' || !race || !race.player) return;
        const p = race.player;
        this.hasRocket = false;
        this.rockets.push({
            x: p.x + Math.sin(p.yaw) * 4,
            y: p.y + 2.5,
            z: p.z + Math.cos(p.yaw) * 4,
            yaw: p.yaw,
            speed: Math.max(85, (p.speed || 50) + 65),
            target: this.lockedTarget,
            life: 3.5
        });
    }
};
(function initDLC2026System() {
    let menuObserver = null;
    let isMutating = false;

    const dlcPairs = [
        ['WORLD CIRCUIT', '🔥 TREACHEROUS DLC'],
        ['World Circuit', 'Treacherous DLC'],
        ['CIRCUIT TRACK', '⚠️ HAZARD ZONES (WEAPONS ARMED)'],
        ['Mojave Desert', '🌋 LAVA CALDERA'],
        ['Red Rock Canyon', '🌉 SKYBRIDGE'],
        ['Glacier Peak', '🏔️ AVALANCHE'],
        ['START RACE', '🚀 LAUNCH DLC']
    ];
    const restorePairs = dlcPairs.map(([a, b]) => [b, a]);

    function swapText(pairs) {
        if (isMutating || !document.body) return;
        isMutating = true;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
        let node;
        while ((node = walker.nextNode())) {
            let val = node.nodeValue;
            if (!val || !val.trim()) continue;
            let changed = false;
            for (const [fromS, toS] of pairs) {
                if (val.includes(fromS)) {
                    val = val.split(fromS).join(toS);
                    changed = true;
                }
            }
            if (changed) node.nodeValue = val;
        }
        isMutating = false;
    }

    function applyMenuOverride(enable) {
        if (!document.getElementById('dlc-override-styles')) {
            const st = document.createElement('style');
            st.id = 'dlc-override-styles';
            st.textContent = `
                body.dlc-theme, body.dlc-theme #menu, body.dlc-theme .menu-container { background: radial-gradient(circle at top, #360900 0%, #120303 65%, #070101 100%) !important; color: #ffd7c2 !important; }
                body.dlc-theme button, body.dlc-theme .card, body.dlc-theme [class*="btn"], body.dlc-theme [class*="card"] { background-color: #1f0806 !important; border-color: #ff3b1f !important; box-shadow: 0 0 10px rgba(255, 59, 31, 0.25) !important; }
                body.dlc-theme button.active, body.dlc-theme .active, body.dlc-theme .selected { background: linear-gradient(180deg, #ff3b1f 0%, #990f00 100%) !important; color: #fff !important; border-color: #ffbe0b !important; }
            `;
            document.head.appendChild(st);
        }
        document.body.classList.toggle('dlc-theme', enable);
        if (enable) {
            swapText(dlcPairs);
            if (!menuObserver) {
                menuObserver = new MutationObserver(() => {
                    if (World2.active && !isMutating) swapText(dlcPairs);
                });
                menuObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
            }
        } else {
            if (menuObserver) { menuObserver.disconnect(); menuObserver = null; }
            swapText(restorePairs);
        }
    }

    function mountUI() {
        if (!document.body) return;
        if (!document.getElementById('btn-fire-weapon')) {
            const fBtn = document.createElement('button');
            fBtn.id = 'btn-fire-weapon';
            fBtn.innerHTML = 'FIRE 🚀';
            fBtn.style.cssText = 'display:none;position:fixed;right:24px;bottom:145px;width:74px;height:74px;border-radius:50%;background:radial-gradient(circle,#ff4d00,#b30000);border:3px solid #fff;color:#fff;font-weight:900;font-size:14px;z-index:99999;box-shadow:0 4px 15px rgba(255,0,0,0.6);';
            fBtn.ontouchstart = (e) => { e.preventDefault(); DLCWeapons.fireHoming(); };
            fBtn.onclick = () => DLCWeapons.fireHoming();
            document.body.appendChild(fBtn);
        }
        if (!document.getElementById('dlc-campaign-toggle')) {
            const btn = document.createElement('button');
            btn.id = 'dlc-campaign-toggle';
            btn.innerHTML = '🔥 ENTER DLC';
            btn.style.cssText = 'position:fixed;top:12px;right:12px;z-index:99999;background:#2b0904;color:#ff6a00;border:2px solid #ff6a00;border-radius:8px;padding:8px 10px;font-weight:900;font-size:11px;';
            btn.onclick = () => {
                if (!World2.active) {
                    World2.loadStage(0);
                    applyMenuOverride(true);
                    btn.innerHTML = '🏁 CLASSIC MODE';
                } else {
                    World2.unload();
                    applyMenuOverride(false);
                    btn.innerHTML = '🔥 ENTER DLC';
                }
            };
            document.body.appendChild(btn);
        }
    }

    document.body ? mountUI() : window.addEventListener('DOMContentLoaded', mountUI);

    document.addEventListener('click', (e) => {
        const omStartBtn = e.target.closest('#om-start');
        if (omStartBtn) {
            const modal = document.getElementById('om-modal');
            if (modal) {
                const modalText = (modal.innerText || '').toUpperCase();
                if (modalText.includes('LAVA')) World2.loadStage(0);
                else if (modalText.includes('SKYBRIDGE')) World2.loadStage(1);
                else if (modalText.includes('AVALANCHE')) World2.loadStage(2);
                modal.style.display = 'none';
            }

            setTimeout(() => {
                const menuEl = document.getElementById('menu');
                if (menuEl && menuEl.classList.contains('hidden')) return;

                const realStartBtn = document.getElementById('btn-race')
                    || document.getElementById('btn-start')
                    || Array.from(document.querySelectorAll('button')).find(b =>
                        b.id !== 'om-start' &&
                        !b.closest('#om-modal') &&
                        (b.textContent.includes('START RACE') || b.textContent.includes('LAUNCH DLC'))
                    );
                if (realStartBtn) realStartBtn.click();
            }, 160);
            return;
        }

        if (!World2.active) return;
        const txt = (e.target.innerText || '').toUpperCase();
        if (txt.includes('LAVA CALDERA') || txt.includes('MOJAVE')) World2.loadStage(0);
        else if (txt.includes('SKYBRIDGE') || txt.includes('RED ROCK')) World2.loadStage(1);
        else if (txt.includes('AVALANCHE') || txt.includes('GLACIER')) World2.loadStage(2);
    });
})();
