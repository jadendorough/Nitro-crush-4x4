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
    const riff = [82.41, 82.41, 98.00, 82.41, 110.00, 82.41, 123.47, 110.00];
    this.musicTimer = setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;

      const bass = this.ctx.createOscillator();
      const bFilt = this.ctx.createBiquadFilter();
      const bGain = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(riff[step], now);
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
const MODES = [
  { id: 'campaign', name: 'CAMPAIGN', desc: 'World Circuit' },
  { id: 'quick', name: 'QUICK RACE', desc: 'Pick Any Track' },
  { id: 'multi', name: 'MULTIPLAYER', desc: '2P Showdown' }
];

const DIFFS = [
  { id: 'rookie', name: 'ROOKIE', skill: 0.80 },
  { id: 'pro', name: 'PRO', skill: 0.92 },
  { id: 'elite', name: 'ELITE', skill: 1.02 },
  { id: 'player', name: 'PLAYER AI', skill: 0.96 }
];

const TRUCKS = [
  { name: 'CRUSHER X',    style: 'crusher',     body: '#e63946', trim: '#ffd166', spd: 1.00, acc: 1.05, nit: 1.00 },
  { name: 'APEX TITAN',   style: 'titan',       body: '#00b4d8', trim: '#ffffff', spd: 1.08, acc: 0.95, nit: 1.05 },
  { name: 'VENOM RIG',    style: 'venom',       body: '#70e000', trim: '#111111', spd: 0.96, acc: 1.12, nit: 1.12 },
  { name: 'DREADNOUGHT',  style: 'dreadnought', body: '#2b303a', trim: '#38b000', label: '#84cc16', spd: 1.04, acc: 1.06, nit: 1.08 },
  { name: 'THUNDERBOLT',  style: 'thunder',     body: '#1d4ed8', trim: '#facc15', spd: 1.02, acc: 1.08, nit: 1.02 },
  { name: 'SOLAR FLARE',  style: 'solar',       body: '#ea580c', trim: '#fef08a', spd: 1.07, acc: 1.02, nit: 1.10 },
  { name: 'GLACIER KING', style: 'glacier',     body: '#e2e8f0', trim: '#0284c7', spd: 1.05, acc: 1.04, nit: 1.04 },
  { name: 'IRON MAMMOTH', style: 'mammoth',     body: '#b91c1c', trim: '#f59e0b', spd: 1.03, acc: 1.10, nit: 1.00 },
  { name: 'HYPER VIPER',  style: 'viper',       body: '#9333ea', trim: '#22d3ee', spd: 1.10, acc: 0.98, nit: 1.15 }
];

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
    position: 'fixed', top: '12px', right: '12px', zIndex: '999',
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
    pauseBtn.style.display = 'none';
    document.getElementById('hud')?.classList.add('hidden');
    document.getElementById('menu')?.classList.remove('hidden');
    renderMenu();
  };
}
function renderMenu() {
  setupPauseUI();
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
    ['engine', 'tires', 'nitro'].forEach(key => {
      const lvl = save.upg[key], cost = lvl * 250;
      const d = document.createElement('div');
      d.className = 'card';
      d.innerHTML = `<b>${key.toUpperCase()} Lv.${lvl}</b><br>${lvl >= 5 ? 'MAX' : '$' + cost}`;
      d.onclick = () => {
        if (lvl < 5 && save.cash >= cost) {
          save.cash -= cost;
          save.upg[key]++;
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
  const on = e => { e.preventDefault(); sfx.unlock(); input[key] = true; };
  const off = e => { e.preventDefault(); input[key] = false; };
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
  if (!nb) return;
  nb.style.boxShadow = input.nitro ? '0 0 14px #38bdf8' : '';
  nb.style.borderColor = input.nitro ? '#38bdf8' : '';
}

const nitroBtn = document.getElementById('btn-nitro');
if (nitroBtn) {
  const toggleNitro = e => {
    e.preventDefault();
    sfx.unlock();
    if (race && race.player && (race.player.nitro || 0) <= 1) {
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
  document.getElementById('btn-pause').style.display = 'block';

  sfx.unlock();
  window._audioCtx = sfx.ctx;
  showdown.raceTimer = 0;
  if (mpTurn === 1) {
    showdown.p1Rank = null;
    showdown.p1Time = 0;
  }

  const modeStr = String(save.mode || 'campaign').toUpperCase();
  const hudMode = document.getElementById('hud-mode');
  if (hudMode) {
    if (modeStr === 'MULTI') {
      hudMode.textContent = mpTurn === 1 ? 'SHOWDOWN: P1' : `P2 (BEAT #${showdown.p1Rank} ${showdown.p1Time.toFixed(1)}s)`;
    } else {
      hudMode.textContent = modeStr;
    }
  }

  document.getElementById('menu')?.classList.add('hidden');
  document.getElementById('hud')?.classList.remove('hidden');

  const trackIdx = save.mode === 'campaign' ? save.stage : save.track;
  const diffObj = DIFFS.find(d => d.id === save.diff) || DIFFS.at(1);
  const ghostData = (save.mode === 'multi' && mpTurn === 2 && save.ghosts._p1Showdown)
    ? save.ghosts._p1Showdown
    : (save.diff === 'player' ? (save.ghosts[trackIdx] || null) : null);

  const world = new World(trackIdx);
  const pSpec = TRUCKS.at(save.truck) || TRUCKS.at(0);
  const trucks = [];

  trucks.push(new Truck(world, {
    isPlayer: true, lane: -5, segOffset: 2,
    style: pSpec.style, bodyColor: pSpec.body, trimColor: pSpec.trim,
    maxSpeed: (66 + save.upg.engine * 6) * pSpec.spd,
    accel: (30 + save.upg.engine * 3.5) * pSpec.acc,
    turnRate: 1.7 + save.upg.tires * 0.14,
    nitroDrain: Math.max(10, 22 - save.upg.nitro * 2) / pSpec.nit
  }));

  const upgScale = 1 + (save.upg.engine - 1) * 0.045;
  for (let i = 1; i <= 3; i++) {
    const ai = TRUCKS.at((save.truck + i * 2) % TRUCKS.length);
    trucks.push(new Truck(world, {
      isPlayer: false, lane: i % 2 === 1 ? 5 : -5, segOffset: 2 + i,
      style: ai.style, bodyColor: ai.body, trimColor: ai.trim,
      maxSpeed: (62 + i * 2.5 + trackIdx * 2.5) * ai.spd * upgScale,
      accel: 29 * upgScale,
      turnRate: 1.9 + save.upg.tires * 0.08,
      aiSkill: diffObj.skill,
      ghostData: i === 1 ? ghostData : null
    }));
  }

  const s0 = world.sampleAt(2);
  engine.cam.x = s0.x - Math.sin(s0.yaw) * 16.5;
  engine.cam.y = s0.y + 7.4;
  engine.cam.z = s0.z - Math.cos(s0.yaw) * 16.5;
  engine.cam.yaw = s0.yaw;

  race = new RaceManager(world, trucks, showPopup, (a, b) => {
    sfx.stopEngine();
    input.nitro = false;
    syncNitroBtn();
    document.getElementById('btn-pause').style.display = 'none';
    const isObj = a && typeof a === 'object';
    const rank = isObj ? a.rank : a;
    const earned = isObj ? a.earned : b;
    const runTime = isObj && a.time ? Number(a.time) : Number(showdown.raceTimer.toFixed(1));

    save.cash += earned;

    const rec = trucks.at(0)?.recordedSamples;
    if (Array.isArray(rec) && rec.length > 20) {
      save.ghosts[trackIdx] = rec.slice(-260);
      if (save.mode === 'multi' && mpTurn === 1) save.ghosts._p1Showdown = rec.slice(-260);
    }

    if (save.mode === 'campaign' && rank <= 2) {
      save.stage = (save.stage + 1) % 3;
      save.track = save.stage;
    }
    saveGame();

    if (save.mode === 'multi' && mpTurn === 1) {
      showdown.p1Rank = rank;
      showdown.p1Time = runTime;
      showPopup(`P1 FINISHED #${rank} IN ${runTime.toFixed(1)}s! PASS TO P2`, 2600);
      setTimeout(() => { mpTurn = 2; startRace(); }, 2700);
      return;
    }

    if (save.mode === 'multi' && mpTurn === 2) {
      const verdict = getShowdownWinner(showdown.p1Rank, showdown.p1Time, rank, runTime);
      showPopup(`${verdict} +$${earned}`, 3600);
    } else {
      showPopup(`FINISHED #${rank}! ${runTime.toFixed(1)}s | +$${earned}`, 2500);
    }

    setTimeout(() => {
      mpTurn = 1;
      delete save.ghosts._p1Showdown;
      saveGame();
      race = null;
      document.getElementById('hud')?.classList.add('hidden');
      document.getElementById('menu')?.classList.remove('hidden');
      renderMenu();
    }, save.mode === 'multi' ? 3700 : 2600);
  }, sfx);
}

const raceBtn = document.getElementById('btn-race');
if (raceBtn) raceBtn.onclick = startRace;

function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (race && race.player) {
    if (!isPaused) {
      showdown.raceTimer += dt;
      race.update(dt, engine, input);
    }
    race.render(engine);

    const p = race.player;
    if ((p.nitro || 0) <= 0.5 && input.nitro) {
      input.nitro = false;
      syncNitroBtn();
    }
    sfx.updateEngine(p.speed || 0, input.nitro && (p.nitro || 0) > 0, isPaused);

    const posEl = document.getElementById('hud-pos');
    const lapEl = document.getElementById('hud-lap');
    const cashEl = document.getElementById('hud-cash');
    const mphEl = document.getElementById('hud-mph');
    const nitroEl = document.getElementById('nitro-fill');

    if (posEl) posEl.textContent = `${race.getRank()}/4`;
    if (lapEl) lapEl.textContent = `${Math.min(3, p.lap || 1)}/3`;
    if (cashEl) cashEl.textContent = save.cash + (race.raceCash || 0);
    if (mphEl) mphEl.textContent = Math.round((p.speed || 0) * 1.45);
    if (nitroEl) nitroEl.style.width = `${Math.round(p.nitro || 0)}%`;
  }
  requestAnimationFrame(loop);
}

renderMenu();
requestAnimationFrame(loop);
