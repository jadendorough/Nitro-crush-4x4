if (!Object.prototype.at) {
  Object.defineProperty(Object.prototype, 'at', {
    value: function(n) {
      n = Math.trunc(n) || 0;
      if (n < 0 && this.length) n += this.length;
      return Reflect.get(this, n);
    },
    writable: true,
    configurable: true
  });
}

class SoundFX {
  constructor() {
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.ctx = null;
    this.engOsc1 = null;
    this.engOsc2 = null;
    this.lopeOsc = null;
    this.lopeGain = null;
    this.engFilter = null;
    this.engGain = null;
    this.nitroNoise = null;
    this.nitroFilter = null;
    this.nitroGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  makeDistortionCurve(amount = 35) {
    const n = 44100, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    if (!this.engOsc1) {
      this.engOsc1 = this.ctx.createOscillator();
      this.engOsc2 = this.ctx.createOscillator();
      this.lopeOsc = this.ctx.createOscillator();
      this.lopeGain = this.ctx.createGain();
      const shaper = this.ctx.createWaveShaper();
      this.engFilter = this.ctx.createBiquadFilter();
      this.engGain = this.ctx.createGain();

      this.engOsc1.type = 'sawtooth';
      this.engOsc2.type = 'sawtooth';
      this.engOsc1.frequency.value = 26;
      this.engOsc2.frequency.value = 39.2;

      this.lopeOsc.type = 'sine';
      this.lopeOsc.frequency.value = 6.5;
      this.lopeGain.gain.value = 9;
      this.lopeOsc.connect(this.lopeGain);
      this.lopeGain.connect(this.engOsc1.frequency);

      shaper.curve = this.makeDistortionCurve(28);
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 155;
      this.engFilter.Q.value = 3.2;
      this.engGain.gain.value = 0;

      this.engOsc1.connect(shaper);
      this.engOsc2.connect(shaper);
      shaper.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.ctx.destination);

      this.engOsc1.start();
      this.engOsc2.start();
      this.lopeOsc.start();

      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      this.nitroNoise = this.ctx.createBufferSource();
      this.nitroNoise.buffer = noiseBuf;
      this.nitroNoise.loop = true;

      this.nitroFilter = this.ctx.createBiquadFilter();
      this.nitroFilter.type = 'bandpass';
      this.nitroFilter.frequency.value = 320;
      this.nitroFilter.Q.value = 0.9;

      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;

      this.nitroNoise.connect(this.nitroFilter);
      this.nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.ctx.destination);
      this.nitroNoise.start();
    }

    if (this.musicEnabled && !this.musicTimer) this.startMusic();
  }
  updateEngine(speed, nitro, paused = false) {
    if (!this.engOsc1 || !this.engGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!this.sfxEnabled || paused) {
      this.engGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const s = Math.abs(speed);
    const gearSpeed = s < 26 ? s : (s < 54 ? (s - 26) * 1.12 + 8 : (s - 54) * 1.08 + 14);
    const baseFreq = 25 + gearSpeed * 1.05 + (nitro ? 10 : 0);

    this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engOsc2.frequency.setTargetAtTime(baseFreq * 1.51, now, 0.05);

    this.lopeOsc.frequency.setTargetAtTime(6 + gearSpeed * 0.25, now, 0.08);
    this.lopeGain.gain.setTargetAtTime(s < 12 ? 10 : 2.5, now, 0.08);

    const cutoff = 135 + gearSpeed * 5.2 + (nitro ? 180 : 0);
    this.engFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

    const engVol = s < 1 ? 0.08 : (nitro ? 0.20 : 0.14);
    this.engGain.gain.setTargetAtTime(engVol, now, 0.05);

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(nitro ? 0.16 : 0, now, 0.06);
      this.nitroFilter.frequency.setTargetAtTime(nitro ? 380 + gearSpeed * 4 : 260, now, 0.06);
    }
  }

  stopEngine() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.engGain) this.engGain.gain.setTargetAtTime(0, now, 0.06);
    if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
  }

  playImpact(freq = 90, dur = 0.28) {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + dur);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(); osc.stop(now + dur);
  }

  playCrush() { this.playImpact(135, 0.36); }

  startMusic() {
    if (this.musicTimer) return;
    const riff = new Array(82.41, 82.41, 98.00, 82.41, 110.00, 82.41, 123.47, 110.00);
    this.musicTimer = setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;

      const bass = this.ctx.createOscillator();
      const bFilt = this.ctx.createBiquadFilter();
      const bGain = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(riff.at(step), now);
      bFilt.type = 'lowpass';
      bFilt.frequency.setValueAtTime(340, now);
      bGain.gain.setValueAtTime(0.065, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      bass.connect(bFilt); bFilt.connect(bGain); bGain.connect(this.ctx.destination);
      bass.start(now); bass.stop(now + 0.22);

      if (step % 2 === 0) {
        const kick = this.ctx.createOscillator(), kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, now);
        kick.frequency.exponentialRampToValueAtTime(36, now + 0.12);
        kGain.gain.setValueAtTime(0.14, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kGain); kGain.connect(this.ctx.destination);
        kick.start(now); kick.stop(now + 0.14);
      }

      if (step === 2 || step === 6) {
        const sn = this.ctx.createOscillator(), sGain = this.ctx.createGain();
        sn.type = 'triangle';
        sn.frequency.setValueAtTime(190, now);
        sn.frequency.exponentialRampToValueAtTime(75, now + 0.1);
        sGain.gain.setValueAtTime(0.08, now);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        sn.connect(sGain); sGain.connect(this.ctx.destination);
        sn.start(now); sn.stop(now + 0.12);
      }

      this.musicStep++;
    }, 230);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

const MODES = new Array(
  { id: 'campaign', name: 'CAMPAIGN', desc: 'World Circuit' },
  { id: 'quick', name: 'QUICK RACE', desc: 'Pick Any Track' },
  { id: 'multi', name: 'MULTIPLAYER', desc: '2P Showdown' }
);

const DIFFS = new Array(
  { id: 'rookie', name: 'ROOKIE', skill: 0.80 },
  { id: 'pro', name: 'PRO', skill: 0.92 },
  { id: 'elite', name: 'ELITE', skill: 1.02 },
  { id: 'player', name: 'PLAYER AI', skill: 0.96 }
);

const TRUCKS = new Array(
  { name: 'CRUSHER X',    style: 'crusher',     body: '#e63946', trim: '#ffd166', spd: 1.00, acc: 1.05, nit: 1.00 },
  { name: 'APEX TITAN',   style: 'titan',       body: '#00b4d8', trim: '#ffffff', spd: 1.08, acc: 0.95, nit: 1.05 },
  { name: 'VENOM RIG',    style: 'venom',       body: '#70e000', trim: '#111111', spd: 0.96, acc: 1.12, nit: 1.12 },
  { name: 'DREADNOUGHT',  style: 'dreadnought', body: '#2b303a', trim: '#38b000', label: '#84cc16', spd: 1.04, acc: 1.06, nit: 1.08 },
  { name: 'THUNDERBOLT',  style: 'thunder',     body: '#1d4ed8', trim: '#facc15', spd: 1.02, acc: 1.08, nit: 1.02 },
  { name: 'SOLAR FLARE',  style: 'solar',       body: '#ea580c', trim: '#fef08a', spd: 1.07, acc: 1.02, nit: 1.10 },
  { name: 'GLACIER KING', style: 'glacier',     body: '#e2e8f0', trim: '#0284c7', spd: 1.05, acc: 1.04, nit: 1.04 },
  { name: 'IRON MAMMOTH', style: 'mammoth',     body: '#b91c1c', trim: '#f59e0b', spd: 1.03, acc: 1.10, nit: 1.00 },
  { name: 'HYPER VIPER',  style: 'viper',       body: '#9333ea', trim: '#22d3ee', spd: 1.10, acc: 0.98, nit: 1.15 }
);

const SAVE_KEY = 'nitro_crush_4x4_v3';
let save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') || {
  cash: 500, mode: 'campaign', diff: 'pro', stage: 0, truck: 0, track: 0,
  upg: { engine: 1, tires: 1, nitro: 1 }, ghosts: {}
};

const saveGame = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));
const canvas = document.getElementById('gameCanvas');
const engine = typeof Engine3D !== 'undefined' ? new Engine3D(canvas) : null;
const sfx = new SoundFX();
const input = { left: false, right: false, brake: false, nitro: false, tilt: 0 };

let tiltEnabled = false;
let isPaused = false;
let race = null;
let lastTime = performance.now();
let mpTurn = 1;
let showdown = { p1Rank: null, p1Time: 0, raceTimer: 0 };
const remotePeers = new Map();
function showPopup(text, ms = 1800) {
  const el = document.getElementById('popup');
  if (!el) return;
  el.textContent = text;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = ''; }, ms);
}

function setupPauseUI() {
  if (document.getElementById('btn-pause')) return;

  const pauseBtn = document.createElement('button');
  pauseBtn.id = 'btn-pause';
  pauseBtn.textContent = 'II';
  Object.assign(pauseBtn.style, {
    position: 'fixed', top: '48px', right: '12px', zIndex: '999',
    width: '40px', height: '40px', borderRadius: '10px', border: '2px solid #f59e0b',
    background: 'rgba(15,23,42,0.88)', color: '#fff', fontWeight: '900',
    fontSize: '15px', cursor: 'pointer', display: 'none'
  });

  const modal = document.createElement('div');
  modal.id = 'pause-modal';
  Object.assign(modal.style, {
    position: 'fixed', inset: '0', zIndex: '1000', background: 'rgba(2,6,23,0.88)',
    display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: '12px', padding: '20px', color: '#fff', fontFamily: 'sans-serif'
  });

  modal.innerHTML = `
    <div style="background:#0f172a;border:2px solid #f59e0b;border-radius:16px;padding:20px;width:270px;text-align:center;box-shadow:0 12px 30px rgba(0,0,0,0.6)">
      <h2 style="margin:0 0 14px;color:#f59e0b;letter-spacing:1px">PAUSED & SETTINGS</h2>
      <button id="pm-resume" style="width:100%;padding:11px;margin-bottom:8px;border-radius:10px;border:none;background:#22c55e;color:#052e16;font-weight:900;font-size:14px">RESUME RACE</button>
      <button id="pm-sfx" style="width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:700">ENGINE & SFX: ON</button>
      <button id="pm-music" style="width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:700">ROCK MUSIC: ON</button>
      <button id="pm-tilt" style="width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:700">TILT STEER: OFF</button>
      <button id="pm-restart" style="width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:none;background:#f59e0b;color:#000;font-weight:900">RESTART RACE</button>
      <button id="pm-quit" style="width:100%;padding:10px;border-radius:10px;border:none;background:#ef4444;color:#fff;font-weight:900">QUIT TO GARAGE</button>
    </div>
  `;

  document.body.appendChild(pauseBtn);
  document.body.appendChild(modal);

  const syncLabels = () => {
    document.getElementById('pm-sfx').textContent = 'ENGINE & SFX: ' + (sfx.sfxEnabled ? 'ON' : 'OFF');
    document.getElementById('pm-music').textContent = 'ROCK MUSIC: ' + (sfx.musicEnabled ? 'ON' : 'OFF');
    document.getElementById('pm-tilt').textContent = 'TILT STEER: ' + (tiltEnabled ? 'ON' : 'OFF');
    const menuSfx = document.getElementById('btn-sfx');
    if (menuSfx) menuSfx.textContent = 'SFX: ' + (sfx.sfxEnabled ? 'ON' : 'OFF');
    const menuTilt = document.getElementById('btn-tilt');
    if (menuTilt) menuTilt.textContent = 'TILT: ' + (tiltEnabled ? 'ON' : 'OFF');
  };

  window.setPaused = (state) => {
    if (!race) state = false;
    isPaused = state;
    modal.style.display = isPaused ? 'flex' : 'none';
    if (isPaused) {
      sfx.stopEngine();
      syncLabels();
    } else {
      lastTime = performance.now();
    }
  };

  pauseBtn.onclick = () => window.setPaused(!isPaused);
  document.getElementById('pm-resume').onclick = () => window.setPaused(false);

  document.getElementById('pm-sfx').onclick = () => {
    sfx.sfxEnabled = !sfx.sfxEnabled;
    if (sfx.sfxEnabled) sfx.unlock(); else sfx.stopEngine();
    syncLabels();
  };

  document.getElementById('pm-music').onclick = () => {
    sfx.musicEnabled = !sfx.musicEnabled;
    if (sfx.musicEnabled) { sfx.unlock(); sfx.startMusic(); } else sfx.stopMusic();
    syncLabels();
  };

  document.getElementById('pm-tilt').onclick = async () => {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return;
    }
    tiltEnabled = !tiltEnabled;
    if (!tiltEnabled) input.tilt = 0;
    syncLabels();
  };

  document.getElementById('pm-restart').onclick = () => {
    window.setPaused(false);
    startRace();
  };

  document.getElementById('pm-quit').onclick = () => {
    window.setPaused(false);
    sfx.stopEngine();
    input.nitro = false;
    mpTurn = 1;
    race = null;
    remotePeers.clear();
    if (typeof Net !== 'undefined' && Net.stopSyncLoop) Net.stopSyncLoop();
    pauseBtn.style.display = 'none';
    const onlineBtn = document.getElementById('btn-open-online');
    if (onlineBtn) onlineBtn.style.display = 'block';
    document.getElementById('hud')?.classList.add('hidden');
    document.getElementById('menu')?.classList.remove('hidden');
    renderMenu();
  };
}
function renderMenu() {
  setupPauseUI();

  const onlineBtn = document.getElementById('btn-open-online');
  if (onlineBtn) {
    Object.assign(onlineBtn.style, {
      position: 'static',
      display: 'block',
      margin: '0 auto 8px auto',
      width: 'fit-content'
    });
  }

  const custBtn = document.getElementById('btn-paint-shop');
  const raceBtn = document.getElementById('btn-race');
  if (custBtn && raceBtn && raceBtn.parentElement && raceBtn.parentElement.parentElement) {
    Object.assign(custBtn.style, {
      position: 'static',
      marginBottom: '8px',
      width: '100%'
    });
    raceBtn.parentElement.parentElement.insertBefore(custBtn, raceBtn.parentElement);
  }

  if (typeof save.mode !== 'string') save.mode = 'campaign';
  if (typeof save.diff !== 'string') save.diff = 'pro';
  if (!save.ghosts) save.ghosts = {};

  const cashEl = document.getElementById('m-cash');
  const stageEl = document.getElementById('m-stage');
  if (cashEl) cashEl.textContent = save.cash;
  if (stageEl) stageEl.textContent = `${save.stage + 1}/3`;

  const mList = document.getElementById('mode-list');
  if (mList) {
    mList.innerHTML = '';
    MODES.forEach(m => {
      const d = document.createElement('div');
      d.className = 'card' + (save.mode === m.id ? ' active' : '');
      d.innerHTML = `<b>${m.name}</b><br><span style="color:#94a3b8;font-size:10px">${m.desc}</span>`;
      d.onclick = () => {
        save.mode = m.id;
        if (m.id === 'campaign') save.track = save.stage;
        saveGame();
        renderMenu();
      };
      mList.appendChild(d);
    });
  }

  const dList = document.getElementById('diff-list');
  if (dList) {
    dList.innerHTML = '';
    DIFFS.forEach(df => {
      const d = document.createElement('div');
      d.className = 'card' + (save.diff === df.id ? ' active' : '');
      d.innerHTML = `<b>${df.name}</b>`;
      d.onclick = () => { save.diff = df.id; saveGame(); renderMenu(); };
      dList.appendChild(d);
    });
  }

  const tList = document.getElementById('truck-list');
  if (tList) {
    tList.innerHTML = '';
    TRUCKS.forEach((t, idx) => {
      const d = document.createElement('div');
      d.className = 'card' + (save.truck === idx ? ' active' : '');
      d.innerHTML = `<b style="color:${t.label || t.body}">${t.name}</b><br><span style="font-size:10px">SPD ${Math.round(t.spd * 100)}% | N2O ${Math.round(t.nit * 100)}%</span>`;
      d.onclick = () => { save.truck = idx; saveGame(); renderMenu(); };
      tList.appendChild(d);
    });
  }

  const uList = document.getElementById('upgrade-list');
  if (uList) {
    uList.innerHTML = '';
    new Array('engine', 'tires', 'nitro').forEach(key => {
      const lvl = Reflect.get(save.upg, key), cost = lvl * 250;
      const d = document.createElement('div');
      d.className = 'card';
      d.innerHTML = `<b>${key.toUpperCase()} Lv.${lvl}</b><br>${lvl >= 5 ? 'MAX' : '$' + cost}`;
      d.onclick = () => {
        if (lvl < 5 && save.cash >= cost) {
          save.cash -= cost;
          Reflect.set(save.upg, key, lvl + 1);
          saveGame();
          renderMenu();
        }
      };
      uList.appendChild(d);
    });
  }

  const trList = document.getElementById('track-list');
  if (trList && typeof TRACK_THEMES !== 'undefined') {
    trList.innerHTML = '';
    TRACK_THEMES.forEach((tr, idx) => {
      const locked = save.mode === 'campaign' && idx !== save.stage;
      const d = document.createElement('div');
      d.className = 'card' + (save.track === idx ? ' active' : '');
      d.style.opacity = locked ? '0.45' : '1';
      d.innerHTML = `<b>${tr.name}</b>${locked ? '<br><span style="font-size:10px">STAGE ' + (idx + 1) + '</span>' : ''}`;
      d.onclick = () => { if (!locked) { save.track = idx; saveGame(); renderMenu(); } };
      trList.appendChild(d);
    });
  }
}
function bindPad(id, key) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = e => { e.preventDefault(); sfx.unlock(); Reflect.set(input, key, true); };
  const off = e => { e.preventDefault(); Reflect.set(input, key, false); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}

bindPad('btn-left', 'left');
bindPad('btn-right', 'right');
bindPad('btn-brake', 'brake');

function syncNitroBtn() {
  const nb = document.getElementById('btn-nitro');
  const p = race ? (race.player || race.trucks?.at(0)) : null;

  let raw = p ? (p.nitro ?? p.boost ?? p.n2o ?? 100) : 100;
  if (raw > 0 && raw <= 1 && (p?.maxNitro ?? 100) > 1) raw *= 100;
  const pct = Math.max(0, Math.min(100, raw));

  if (pct <= 0.5 && input.nitro) {
    input.nitro = false;
  }

  const hudBar = document.getElementById('nitro-bar') || document.getElementById('hud-nitro') || document.getElementById('nitro-fill');
  if (hudBar) {
    if (hudBar.tagName === 'PROGRESS') {
      hudBar.value = pct;
    } else {
      hudBar.style.width = `${pct}%`;
    }
  }

  if (!nb) return;
  nb.style.boxShadow = input.nitro ? '0 0 14px #38bdf8' : '';
  nb.style.borderColor = input.nitro ? '#38bdf8' : '';

  const innerFill = nb.querySelector('.fill, .bar, div');
  if (innerFill && innerFill !== hudBar) {
    innerFill.style.width = `${pct}%`;
  } else {
    nb.style.background = `linear-gradient(90deg, #0284c7 ${pct}%, rgba(15, 23, 42, 0.85) ${pct}%)`;
  }
}

const nitroBtn = document.getElementById('btn-nitro');
if (nitroBtn) {
  const toggleNitro = e => {
    e.preventDefault();
    sfx.unlock();
    const playerTruck = race ? (race.player || race.trucks?.at(0)) : null;
    const lvl = playerTruck ? (playerTruck.nitro ?? playerTruck.boost ?? 100) : 100;
    if (lvl <= 1) {
      input.nitro = false;
    } else {
      input.nitro = !input.nitro;
    }
    syncNitroBtn();
  };
  nitroBtn.addEventListener('touchstart', toggleNitro, { passive: false });
  nitroBtn.addEventListener('mousedown', toggleNitro);
}

window.addEventListener('keydown', e => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (race && window.setPaused) window.setPaused(!isPaused);
  }
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = true;
  if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') input.brake = true;
  if ((e.key === ' ' || e.key === 'Shift') && !e.repeat) {
    input.nitro = !input.nitro;
    syncNitroBtn();
  }
});

window.addEventListener('keyup', e => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = false;
  if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') input.brake = false;
});

window.addEventListener('deviceorientation', e => {
  if (!tiltEnabled || e.gamma === null) return;
  const g = Math.max(-38, Math.min(38, e.gamma));
  if (Math.abs(g) < 9) {
    input.tilt = 0;
  } else {
    const sign = g > 0 ? 1 : -1;
    input.tilt = sign * Math.pow((Math.abs(g) - 9) / 34, 1.35);
  }
});

const tiltBtn = document.getElementById('btn-tilt');
if (tiltBtn) {
  tiltBtn.onclick = async () => {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return;
    }
    tiltEnabled = !tiltEnabled;
    if (!tiltEnabled) input.tilt = 0;
    tiltBtn.textContent = 'TILT: ' + (tiltEnabled ? 'ON' : 'OFF');
  };
}

const sfxBtn = document.getElementById('btn-sfx');
if (sfxBtn) {
  sfxBtn.onclick = () => {
    sfx.sfxEnabled = !sfx.sfxEnabled;
    if (sfx.sfxEnabled) sfx.unlock(); else sfx.stopEngine();
    sfxBtn.textContent = 'SFX: ' + (sfx.sfxEnabled ? 'ON' : 'OFF');
  };
}

const resetBtn = document.getElementById('btn-reset');
if (resetBtn) {
  resetBtn.onclick = () => {
    if (!confirm('Reset all cash, upgrades, and campaign progress?')) return;
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  };
}
function getShowdownWinner(p1Rank, p1Time, p2Rank, p2Time) {
  if (p1Rank < p2Rank) return `P1 WINS SHOWDOWN! (#${p1Rank} vs #${p2Rank})`;
  if (p2Rank < p1Rank) return `P2 WINS SHOWDOWN! (#${p2Rank} vs #${p1Rank})`;
  if (p1Time < p2Time) return `P1 WINS BY ${(p2Time - p1Time).toFixed(1)}s!`;
  if (p2Time < p1Time) return `P2 WINS BY ${(p1Time - p2Time).toFixed(1)}s!`;
  return `SHOWDOWN TIE! (#${p1Rank} | ${p1Time.toFixed(1)}s)`;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function setupNetworkSync(trucks) {
  if (typeof Net === 'undefined' || typeof Net.startSyncLoop !== 'function') return;
  remotePeers.clear();

  Net.startSyncLoop(
    () => {
      const p = race ? (race.player || race.trucks?.at(0)) : null;
      if (!p) return null;
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        speed: p.speed,
        lap: p.lap || 1,
        seg: p.seg || 0,
        progress: p.progress || 0,
        nitro: input.nitro && (p.nitro || 0) > 0,
        truckIdx: save.truck
      };
    },
    (peerId, data) => {
      if (!race || !data) return;

      let assignedTruck = remotePeers.get(peerId);
      if (!assignedTruck) {
        assignedTruck = trucks.find(t => !t.isPlayer && !t.isRemote);
        if (!assignedTruck) return;

        assignedTruck.isRemote = true;
        assignedTruck.peerId = peerId;
        assignedTruck.aiSkill = 0;
        assignedTruck.ghostData = null;

        assignedTruck._origUpdate = assignedTruck.update;
        assignedTruck.update = function() {};

        assignedTruck.x = data.x;
        assignedTruck.y = data.y;
        assignedTruck.z = data.z;
        assignedTruck.yaw = data.yaw;

        remotePeers.set(peerId, assignedTruck);
        showPopup('ONLINE PLAYER JOINED!', 1500);
      }

      assignedTruck.netTarget = {
        x: data.x,
        y: data.y,
        z: data.z,
        yaw: data.yaw,
        speed: data.speed || 0,
        lap: data.lap || 1,
        seg: data.seg || 0,
        progress: data.progress || 0,
        nitro: !!data.nitro
      };
    }
  );
}

function interpolateRemoteTrucks(dt) {
  if (!race || remotePeers.size === 0) return;
  const smooth = Math.min(1, dt * 14);

  remotePeers.forEach((t) => {
    if (!t.netTarget) return;
    const trg = t.netTarget;

    const predX = trg.x + Math.sin(trg.yaw) * trg.speed * dt * 0.5;
    const predZ = trg.z + Math.cos(trg.yaw) * trg.speed * dt * 0.5;

    t.x += (predX - t.x) * smooth;
    t.y += (trg.y - t.y) * smooth;
    t.z += (predZ - t.z) * smooth;
    t.yaw = lerpAngle(t.yaw, trg.yaw, smooth);
    t.speed = trg.speed;
    t.lap = trg.lap;
    t.seg = trg.seg;
    t.progress = trg.progress;
    t.nitroActive = trg.nitro;
  });
}

function handleRaceFinish(result) {
  const rank = typeof result === 'object' ? result.rank : result;
  const earned = typeof result === 'object' ? (result.earned || 0) : 0;
  const recordedGhost = typeof result === 'object' ? result.ghost : null;

  sfx.stopEngine();
  input.nitro = false;
  syncNitroBtn();
  const finishTime = (typeof result === 'object' && result.time) ? result.time : showdown.raceTimer;
  const trackIdx = save.mode === 'campaign' ? save.stage : save.track;
  const isOnline = typeof Net !== 'undefined' && Net.isConnected;
  const onlineBtn = document.getElementById('btn-open-online');

  if (recordedGhost && recordedGhost.length > 20) {
    Reflect.set(save.ghosts, trackIdx, recordedGhost);
  }

  if (!isOnline && save.mode === 'multi') {
    if (mpTurn === 1) {
      showdown.p1Rank = rank;
      showdown.p1Time = finishTime;
      if (recordedGhost && recordedGhost.length > 20) {
        save.ghosts._p1Showdown = recordedGhost;
      }
      saveGame();
      mpTurn = 2;
      showPopup(`P1 FINISHED #${rank} (${finishTime.toFixed(1)}s)! PASS TO P2`, 2600);
      setTimeout(() => { if (race) startRace(); }, 2700);
      return;
    } else {
      const resultMsg = getShowdownWinner(showdown.p1Rank, showdown.p1Time, rank, finishTime);
      delete save.ghosts._p1Showdown;
      mpTurn = 1;
      const prize = (rank === 1 ? 350 : 150) + earned;
      save.cash += prize;
      saveGame();
      showPopup(`${resultMsg} +$${prize}`, 3200);
      setTimeout(() => {
        race = null;
        document.getElementById('btn-pause').style.display = 'none';
        if (onlineBtn) onlineBtn.style.display = 'block';
        document.getElementById('hud')?.classList.add('hidden');
        document.getElementById('menu')?.classList.remove('hidden');
        renderMenu();
      }, 3300);
      return;
    }
  }

  const prizes = new Array(300, 180, 100, 50);
  const prize = (prizes.at(rank - 1) || 60) + earned;
  save.cash += prize;

  let msg = `FINISHED #${rank}! +$${prize}`;
  if (save.mode === 'campaign' && rank === 1) {
    if (save.stage < 2) {
      save.stage++;
      save.track = save.stage;
      msg = `STAGE CLEARED! UNLOCKED STAGE ${save.stage + 1} (+$${prize})`;
    } else {
      msg = `WORLD CHAMPION! +$${prize}`;
    }
  }

  saveGame();
  showPopup(msg, 2800);

  setTimeout(() => {
    race = null;
    remotePeers.clear();
    if (typeof Net !== 'undefined' && Net.stopSyncLoop) Net.stopSyncLoop();
    document.getElementById('btn-pause').style.display = 'none';
    if (onlineBtn) onlineBtn.style.display = 'block';
    document.getElementById('hud')?.classList.add('hidden');
    document.getElementById('menu')?.classList.remove('hidden');
    renderMenu();
  }, 2900);
}
function placeTruckOnTrack(world, truck, segOffset, lane) {
  if (!world || !truck) return;
  const pts = world.points || world.waypoints || world.track || world.nodes;
  if (Array.isArray(pts) && pts.length > 1) {
    const idx = ((Math.floor(segOffset) % pts.length) + pts.length) % pts.length;
    const nextIdx = (idx + 1) % pts.length;
    const p0 = pts[idx];
    const p1 = pts[nextIdx];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const yaw = Math.atan2(dx, dz);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    truck.seg = idx;
    truck.yaw = yaw;
    truck.x = p0.x + rx * lane;
    truck.z = p0.z + rz * lane;
    truck.y = typeof world.getHeight === 'function' ? world.getHeight(truck.x, truck.z) : (p0.y || 0);
  }
}

function startRace() {
  if (typeof World === 'undefined' || typeof Truck === 'undefined' || typeof RaceManager === 'undefined' || !engine) {
    showPopup('MISSING ENGINE/WORLD/TRUCK/RACE FILE');
    return;
  }

  setupPauseUI();
  isPaused = false;
  input.nitro = false;
  syncNitroBtn();
  document.getElementById('pause-modal').style.display = 'none';
  const pauseBtn = document.getElementById('btn-pause');
  pauseBtn.style.display = 'block';
  pauseBtn.style.top = '48px';

  const onlineBtn = document.getElementById('btn-open-online');
  if (onlineBtn) onlineBtn.style.display = 'none';

  sfx.unlock();
  window._audioCtx = sfx.ctx;
  showdown.raceTimer = 0;
  if (mpTurn === 1) {
    showdown.p1Rank = null;
    showdown.p1Time = 0;
  }

  const isOnline = typeof Net !== 'undefined' && Net.isConnected;
  const modeStr = String(save.mode || 'campaign').toUpperCase();
  const hudMode = document.getElementById('hud-mode');
  if (hudMode) {
    if (isOnline) {
      hudMode.textContent = 'ONLINE MULTIPLAYER';
    } else if (modeStr === 'MULTI') {
      hudMode.textContent = mpTurn === 1 ? 'SHOWDOWN: P1' : `P2 (BEAT #${showdown.p1Rank} ${showdown.p1Time.toFixed(1)}s)`;
    } else {
      hudMode.textContent = modeStr;
    }
  }

  document.getElementById('menu')?.classList.add('hidden');
  document.getElementById('hud')?.classList.remove('hidden');

  if (typeof engine.resize === 'function') {
    engine.resize();
  }

  const trackIdx = save.mode === 'campaign' ? save.stage : save.track;
  const diffObj = DIFFS.find(d => d.id === save.diff) || DIFFS.at(1);
  const ghostData = (!isOnline && save.mode === 'multi' && mpTurn === 2 && save.ghosts._p1Showdown)
    ? save.ghosts._p1Showdown
    : (!isOnline && save.diff === 'player' ? (Reflect.get(save.ghosts, trackIdx) || null) : null);

  const world = new World(trackIdx);
  const pSpec = TRUCKS.at(save.truck) || TRUCKS.at(0);
  const trucks = new Array();

  const customPaint = typeof Customizer !== 'undefined' && Customizer.getPaint ? Customizer.getPaint(save.truck) : null;

  const playerTruck = new Truck(world, {
    isPlayer: true,
    lane: -4.5,
    segOffset: 2,
    style: pSpec.style,
    bodyColor: customPaint?.body || pSpec.body,
    trimColor: customPaint?.trim || pSpec.trim,
    spdMult: pSpec.spd,
    accMult: pSpec.acc,
    nitMult: pSpec.nit,
    upgrades: save.upg
  });
  if (playerTruck.x === 0 && playerTruck.z === 0) {
    placeTruckOnTrack(world, playerTruck, 2, -4.5);
  }
  trucks.push(playerTruck);

  const lanes = [-1.5, 1.5, 4.5];
  let aiCount = 0;
  TRUCKS.forEach((spec, idx) => {
    if (idx === save.truck || aiCount >= 3) return;
    const isGhost = aiCount === 0 && !!ghostData;
    const segOff = 2 - (aiCount + 1) * 0.6;
    const aiTruck = new Truck(world, {
      isPlayer: false,
      lane: lanes[aiCount],
      segOffset: segOff,
      style: spec.style,
      bodyColor: spec.body,
      trimColor: spec.trim,
      spdMult: spec.spd,
      accMult: spec.acc,
      nitMult: spec.nit,
      aiSkill: diffObj.skill,
      ghostData: isGhost ? ghostData : null
    });
    if (aiTruck.x === 0 && aiTruck.z === 0) {
      placeTruckOnTrack(world, aiTruck, segOff, lanes[aiCount]);
    }
    trucks.push(aiTruck);
    aiCount++;
  });

  race = new RaceManager(world, trucks, showPopup, handleRaceFinish, sfx);
  race.player = trucks.at(0);

  if (isOnline) setupNetworkSync(trucks);
  lastTime = performance.now();
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  if (!race || isPaused) {
    return;
  }

  showdown.raceTimer += dt;
  interpolateRemoteTrucks(dt);

  const player = race.player || race.trucks?.at(0);
  if (!player) return;

  if ((player.nitro ?? 0) <= 0) {
    input.nitro = false;
  }

  if (typeof race.update === 'function') {
    race.update(dt, engine, input);
  }
  if (typeof race.render === 'function') {
    race.render(engine);
  }

  const isNitroActive = Boolean(input && input.nitro && (player.nitro ?? 0) > 0);
  sfx.updateEngine(player.speed || 0, isNitroActive, isPaused);
  syncNitroBtn();
}

window.addEventListener('resize', () => {
  if (engine && typeof engine.resize === 'function') engine.resize();
});

document.getElementById('btn-race')?.addEventListener('click', () => {
  sfx.unlock();
  startRace();
});

renderMenu();
requestAnimationFrame(loop);
