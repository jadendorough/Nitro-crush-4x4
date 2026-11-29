(function initPhoneMusic() {
  if (typeof sfx === 'undefined') return;

  sfx.customAudio = null;
  sfx.customName = '';
  sfx.musicVol = 0.65;

  const origStart = sfx.startMusic.bind(sfx);
  const origStop = sfx.stopMusic.bind(sfx);

  sfx.startMusic = function () {
    if (!this.musicEnabled) return;
    if (this.customAudio) {
      origStop();
      this.customAudio.volume = this.musicVol;
      this.customAudio.play().catch(() => {});
    } else {
      origStart();
    }
  };

  sfx.stopMusic = function () {
    origStop();
    if (this.customAudio) this.customAudio.pause();
  };

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'audio/*';
  fileInput.style.display = 'none';
  document.body.appendChild(fileInput);

  fileInput.onchange = e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    if (sfx.customAudio) {
      sfx.customAudio.pause();
      try { URL.revokeObjectURL(sfx.customAudio.src); } catch (_) {}
    }

    const audio = new Audio();
    audio.src = url;
    audio.loop = true;
    audio.volume = sfx.musicVol;
    sfx.customAudio = audio;
    sfx.customName = file.name.replace(/\.[^/.]+$/, '').slice(0, 14);
    sfx.musicEnabled = true;

    sfx.unlock();
    sfx.startMusic();
    if (typeof showPopup === 'function') showPopup('PLAYING: ' + sfx.customName, 2400);

    const pmMusic = document.getElementById('pm-music');
    if (pmMusic) pmMusic.textContent = 'MUSIC: ' + sfx.customName;
    const mSong = document.getElementById('btn-song');
    if (mSong) mSong.textContent = '🎵 ' + sfx.customName;
  };

  window.pickPhoneSong = () => {
    fileInput.value = '';
    fileInput.click();
  };

  const origSetupPause = setupPauseUI;
  setupPauseUI = function () {
    origSetupPause();
    const box = document.querySelector('#pause-modal > div');
    if (box && !document.getElementById('pm-pick-song')) {
      const btn = document.createElement('button');
      btn.id = 'pm-pick-song';
      btn.textContent = 'PICK SONG FROM PHONE';
      btn.style.cssText = 'width:100%;padding:10px;margin-bottom:8px;border-radius:10px;border:1px solid #38bdf8;background:#0284c7;color:#fff;font-weight:900';
      btn.onclick = window.pickPhoneSong;
      const musicBtn = document.getElementById('pm-music');
      if (musicBtn) box.insertBefore(btn, musicBtn.nextSibling);
    }
  };

  const resetBtn = document.getElementById('btn-reset');
  if (resetBtn && resetBtn.parentElement && !document.getElementById('btn-song')) {
    const songBtn = document.createElement('button');
    songBtn.id = 'btn-song';
    songBtn.className = resetBtn.className;
    songBtn.textContent = '🎵 SONG';
    songBtn.style.borderColor = '#38bdf8';
    songBtn.style.color = '#38bdf8';
    songBtn.onclick = window.pickPhoneSong;
    resetBtn.parentElement.insertBefore(songBtn, resetBtn);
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
