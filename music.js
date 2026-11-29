(function initPhoneMusic() {
  if (typeof sfx === 'undefined') return;

  sfx.customAudio = null;
  sfx.customName = '';
  sfx.musicVol = 0.65;
  sfx.rockMode = 'BASE'; // 'BASE' | 'ALT'
  sfx._lastStart = 0;
  sfx._altTimer = null;
  sfx._altStep = 0;

  const origStart = sfx.startMusic.bind(sfx);
  const origStop = sfx.stopMusic.bind(sfx);

  function playAltStep() {
    if (!sfx.musicEnabled || sfx.customAudio || sfx.rockMode !== 'ALT') return;
    if (!sfx.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) sfx.ctx = new AC();
    }
    const ctx = sfx.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const riff = new Array(82.41, 82.41, 110.00, 98.00, 123.47, 110.00, 98.00, 73.42);
    const freq = riff.at(sfx._altStep % 8);
    const t = ctx.currentTime;
    const v = (sfx.musicVol || 0.65) * 0.22;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, t);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(filter); filter.connect(g); g.connect(ctx.destination);
    osc.onended = () => { osc.disconnect(); filter.disconnect(); g.disconnect(); };
    osc.start(t); osc.stop(t + 0.17);
    sfx._altStep++;
  }

  sfx.startMusic = function () {
    if (!this.musicEnabled) return;
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.customAudio) {
      origStop();
      if (this._altTimer) { clearInterval(this._altTimer); this._altTimer = null; }
      this.customAudio.volume = this.musicVol;
      if (this.customAudio.paused) this.customAudio.play().catch(() => {});
      return;
    }
    const now = Date.now();
    if (now - this._lastStart < 1500) return;
    this._lastStart = now;

    if (this.rockMode === 'ALT') {
      origStop();
      if (!this._altTimer) {
        this._altStep = 0;
        this._altTimer = setInterval(playAltStep, 185);
      }
    } else {
      if (this._altTimer) { clearInterval(this._altTimer); this._altTimer = null; }
      origStart();
    }
  };

  sfx.stopMusic = function () {
    this._lastStart = 0;
    origStop();
    if (this._altTimer) { clearInterval(this._altTimer); this._altTimer = null; }
    if (this.customAudio) this.customAudio.pause();
  };
  window.swapRockTrack = e => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (sfx.customAudio) {
      sfx.customAudio.pause();
      sfx.customAudio = null;
      sfx.customName = '';
    }
    sfx.rockMode = sfx.rockMode === 'BASE' ? 'ALT' : 'BASE';
    sfx.musicEnabled = true;
    sfx._lastStart = 0;
    sfx.startMusic();
    const label = '🎸 TRACK: ' + sfx.rockMode + ' ROCK';
    if (typeof showPopup === 'function') showPopup(label, 1600);
    const btn = document.getElementById('pm-swap-rock');
    if (btn) btn.textContent = label;
    const pmMusic = document.getElementById('pm-music');
    if (pmMusic) pmMusic.textContent = 'ROCK MUSIC: ON';
  };

  let fileInput = document.getElementById('phone-song-input');
  if (!fileInput) {
    fileInput = document.createElement('input');
    fileInput.id = 'phone-song-input';
    fileInput.type = 'file';
    fileInput.accept = 'audio/*';
    fileInput.style.cssText = 'position:fixed;left:-9999px;opacity:0;pointer-events:none';
    document.body.appendChild(fileInput);
  }

  fileInput.onchange = e => {
    const file = e.target.files && e.target.files.item(0);
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (sfx.customAudio) {
      sfx.customAudio.pause();
      try { URL.revokeObjectURL(sfx.customAudio.src); } catch (_) {}
    }
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = sfx.musicVol;
    sfx.customAudio = audio;
    sfx.customName = file.name.replace(/\.[^/.]+$/, '').slice(0, 14);
    sfx.musicEnabled = true;
    sfx._lastStart = 0;
    sfx.startMusic();
    if (typeof showPopup === 'function') showPopup('PLAYING: ' + sfx.customName, 2400);
    const pmMusic = document.getElementById('pm-music');
    if (pmMusic) pmMusic.textContent = 'MUSIC: ' + sfx.customName;
  };

  window.pickPhoneSong = e => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    fileInput.value = '';
    fileInput.click();
  };

  if (typeof setupPauseUI === 'function' && !setupPauseUI._phoneHooked) {
    const origSetupPause = setupPauseUI;
    setupPauseUI = function () {
      origSetupPause();
      const box = document.querySelector('#pause-modal > div');
      const musicBtn = document.getElementById('pm-music');
      if (box && musicBtn && !document.getElementById('pm-swap-rock')) {
        const sBtn = document.createElement('button');
        sBtn.type = 'button';
        sBtn.id = 'pm-swap-rock';
        sBtn.textContent = '🎸 TRACK: ' + sfx.rockMode + ' ROCK';
        sBtn.style.cssText = 'width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #f59e0b;background:#b45309;color:#fff;font-weight:900';
        sBtn.onclick = window.swapRockTrack;
        box.insertBefore(sBtn, musicBtn.nextSibling);

        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.id = 'pm-pick-song';
        pBtn.textContent = '🎵 PICK SONG FROM PHONE';
        pBtn.style.cssText = 'width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #38bdf8;background:#0284c7;color:#fff;font-weight:900';
        pBtn.onclick = window.pickPhoneSong;
        box.insertBefore(pBtn, sBtn.nextSibling);
      }
    };
    setupPauseUI._phoneHooked = true;
  }
})();

(function fixOffroadRespawnLoop() {
  let offroadTimer = 0;
  let cooldown = 0;
  let hooked = false;

  function findNearestRoad(w, x, z, hintSeg) {
    let bestSeg = Math.floor(hintSeg || 0);
    let bestDist = Infinity;
    const total = Array.isArray(w.segments) ? w.segments.length : 240;

    // Check local window around hintSeg first, fallback to full track
    for (let offset = -25; offset <= 25; offset++) {
      const idx = (bestSeg + offset + total) % total;
      const s = w.sampleAt(idx);
      if (!s) continue;
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestSeg = idx;
      }
    }

    if (bestDist > 900) {
      for (let i = 0; i < total; i++) {
        const s = w.sampleAt(i);
        if (!s) continue;
        const d = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestSeg = i;
        }
      }
    }

    return { seg: bestSeg, dist: Math.sqrt(bestDist), sample: w.sampleAt(bestSeg) };
  }

  function doCleanRespawn() {
    if (!race || !race.player || !race.world) return;
    const p = race.player;
    const w = race.world;
    const nearest = findNearestRoad(w, p.x || 0, p.z || 0, p.seg);
    const safe = nearest.sample;
    if (!safe) return;

    p.x = safe.x;
    p.y = safe.y + 0.4;
    p.z = safe.z;
    p.yaw = safe.yaw;
    p.lane = 0;
    p.vy = 0;
    p.roll = 0;
    p.pitch = 0;
    p.offroad = false;
    p.isOffroad = false;
    p.offroadTimer = 0;
    p.stuckTimer = 0;
    p.speed = Math.max(28, (p.speed || 0) * 0.75);

    offroadTimer = 0;
    cooldown = 4.0;

    if (typeof sfx !== 'undefined') sfx.playImpact(120, 0.2);
    if (typeof showPopup === 'function') showPopup('BACK ON TRACK!', 1200);
  }

  const btn = document.getElementById('btn-respawn') || document.createElement('button');
  btn.id = 'btn-respawn';
  btn.textContent = '↺';
  Object.assign(btn.style, {
    position: 'fixed', top: '12px', right: '60px', zIndex: '999',
    width: '40px', height: '40px', borderRadius: '10px', border: '2px solid #38bdf8',
    background: 'rgba(15,23,42,0.88)', color: '#fff', fontWeight: '900',
    fontSize: '18px', cursor: 'pointer', display: 'none'
  });
  btn.onclick = doCleanRespawn;
  if (!btn.parentNode) document.body.appendChild(btn);

  setInterval(() => {
    const active = typeof race !== 'undefined' && race && race.player && !isPaused;
    btn.style.display = active ? 'block' : 'none';
    if (!active || !race.world) {
      offroadTimer = 0;
      cooldown = 0;
      hooked = false;
      return;
    }

    if (!hooked && typeof race.update === 'function') {
      hooked = true;
      const origUpdate = race.update.bind(race);
      race.update = function (dt, eng, inp) {
        if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
        origUpdate(dt, eng, inp);

        const p = this.player;
        if (!p || !this.world) return;

        // Always keep built-in sticky offroad timers cleared
        p.offroad = false;
        p.isOffroad = false;
        p.offroadTimer = 0;
        p.stuckTimer = 0;

        const nearest = findNearestRoad(this.world, p.x || 0, p.z || 0, p.seg);
        const halfRoad = (this.world.roadWidth || 24) * 0.5;

        // Generous allowance: road + 14 units of shoulder/corner-cutting room
        if (nearest.dist <= halfRoad + 14) {
          offroadTimer = Math.max(0, offroadTimer - dt * 2);
        } else if (cooldown <= 0) {
          offroadTimer += dt;
          // Only respawn if way off-track for 3.2 continuous seconds
          if (offroadTimer >= 3.2) doCleanRespawn();
        }
      };
    }
  }, 150);
})();
