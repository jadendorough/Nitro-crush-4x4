window.OnlineMenu = (function () {
  const DB_URL = 'https://firebaseio.com';

  const myId = 'p_' + Math.random().toString(36).substring(2, 8);
  const myName = 'Racer-' + myId.slice(-3).toUpperCase();
  const roster = new Map();
  let isHost = false;
  let activeCode = '';
  let myIndex = 0;
  let selectedTrack = 0;
  let localSoloMode = false;
  let raceLaunched = false;
  let roomStream = null;
  let stateStream = null;

  function setStatus(msg) {
    const el = document.getElementById('om-status');
    if (el) el.textContent = msg;
  }

  function renderRoster() {
    const box = document.getElementById('om-roster');
    if (!box) return;
    if (!roster.size) {
      box.innerHTML = '<div style="color:#888">No players in lobby yet</div>';
      return;
    }
    box.innerHTML = Array.from(roster.values())
      .sort((a, b) => a.index - b.index)
      .map(p => `<div style="padding:3px 6px;border-bottom:1px solid #333">
        ${p.isBot ? '🤖' : '🟢'} <b>P${p.index + 1}:</b> ${p.name}
        ${p.isHost ? '<span style="color:#ffd700">(HOST)</span>' : ''}
      </div>`).join('');
  }

  function closeStreams() {
    if (roomStream) { roomStream.close(); roomStream = null; }
    if (stateStream) { stateStream.close(); stateStream = null; }
  }

  function dbSet(path, data) {
    return fetch(`${DB_URL}/${path}.json`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  }

  function dbPatch(path, data) {
    return fetch(`${DB_URL}/${path}.json`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  }

  function launchGameRace(trackIndex) {
    const payload = {
      track: trackIndex,
      index: myIndex,
      isHost,
      roster: Array.from(roster.values())
    };
    if (typeof window.onOnlineStart === 'function') {
      window.onOnlineStart(payload);
      return;
    }

    // 1. Switch mode to QUICK RACE so track cards unlock
    document.querySelectorAll('button, div, [role="button"]').forEach((el) => {
      if (!el.closest('#om-modal') && el.textContent && el.textContent.includes('QUICK RACE')) {
        el.click();
      }
    });

    // 2. Click the selected track card
    const trackNames = ['Mojave Desert', 'Red Rock Canyon', 'Glacier Peak'];
    const targetName = trackNames[trackIndex] || trackNames;
    setTimeout(() => {
      document.querySelectorAll('button, div, [role="button"]').forEach((el) => {
        if (el.id !== 'om-track' && !el.closest('#om-modal') && el.textContent.includes(targetName)) {
          el.click();
        }
      });
    }, 60);

    // 3. Click the game's START RACE button
    setTimeout(() => {
      document.querySelectorAll('button, div, [role="button"]').forEach((btn) => {
        if (btn.id !== 'om-start' && !btn.closest('#om-modal') && btn.textContent.includes('START RACE')) {
          btn.click();
        }
      });
    }, 150);
  }
  function watchRoom(code) {
    closeStreams();
    raceLaunched = false;

    const refresh = () => {
      fetch(`${DB_URL}/rooms/${code}.json`)
        .then(r => r.json())
        .then(applyRoomData)
        .catch(() => {});
    };

    roomStream = new EventSource(`${DB_URL}/rooms/${code}.json`);
    roomStream.addEventListener('put', (e) => {
      const parsed = JSON.parse(e.data).data;
      if (parsed && parsed.players) applyRoomData(parsed);
      else refresh();
    });
    roomStream.addEventListener('patch', refresh);

    stateStream = new EventSource(`${DB_URL}/states/${code}.json`);
    const handleState = (e) => {
      const msg = JSON.parse(e.data);
      if (!msg.data || typeof window.onOnlineData !== 'function') return;
      if (msg.path === '/') {
        Object.entries(msg.data).forEach(([pid, st]) => {
          if (pid !== myId) window.onOnlineData(pid, st);
        });
      } else {
        const pid = msg.path.replace('/', '');
        if (pid !== myId) window.onOnlineData(pid, msg.data);
      }
    };
    stateStream.addEventListener('put', handleState);
    stateStream.addEventListener('patch', handleState);
  }

  function applyRoomData(room) {
    if (!room || !room.players) return;
    roster.clear();
    const entries = Object.entries(room.players);
    entries.forEach(([id, info], idx) => {
      const pIndex = info.isHost ? 0 : idx;
      roster.set(id, { ...info, index: pIndex });
      if (id === myId) myIndex = pIndex;
    });
    renderRoster();

    const trackSel = document.getElementById('om-track');
    if (trackSel && typeof room.track === 'number') {
      selectedTrack = room.track;
      trackSel.value = String(room.track);
      trackSel.disabled = !isHost;
    }

    setStatus(`In Lobby (${roster.size}/4) | Room: ${activeCode}${localSoloMode ? ' [LOCAL]' : ''}`);

    const startBtn = document.getElementById('om-start');
    if (startBtn) startBtn.style.display = isHost ? 'inline-block' : 'none';

    if (room.started && !raceLaunched) {
      raceLaunched = true;
      const modal = document.getElementById('om-modal');
      if (modal) modal.style.display = 'none';
      const payload = room.payload || { track: selectedTrack };
      launchGameRace(payload.track ?? selectedTrack);
    }
  }

  async function createLobby(customInput) {
    closeStreams();
    isHost = true;
    myIndex = 0;
    localSoloMode = false;

    let code = (customInput || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) code = Math.random().toString(36).substring(2, 6).toUpperCase();
    activeCode = code;
    setStatus('Creating room ' + code + '...');

    const roomData = {
      code,
      started: false,
      track: selectedTrack,
      createdAt: Date.now(),
      players: {
        [myId]: { name: 'Host-' + myId.slice(-3).toUpperCase(), isHost: true }
      }
    };

    try {
      await dbSet(`rooms/${code}`, roomData);
      await dbSet(`states/${code}`, null);
      document.getElementById('om-active-code').textContent = 'ROOM: ' + code;
      watchRoom(code);
    } catch (e) {
      localSoloMode = true;
      document.getElementById('om-active-code').textContent = 'SOLO ROOM: ' + code;
      applyRoomData(roomData);
    }
  }

  async function joinCode(code) {
    const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return setStatus('Enter a room code first');
    closeStreams();
    isHost = false;
    localSoloMode = false;
    activeCode = clean;
    setStatus('Joining ' + clean + '...');

    try {
      const res = await fetch(`${DB_URL}/rooms/${clean}.json`);
      const room = await res.json();
      if (!room || !room.players) {
        return setStatus('No room found for "' + clean + '"');
      }
      if (Object.keys(room.players).length >= 4) {
        return setStatus('Room "' + clean + '" is full (4/4)');
      }
      await dbPatch(`rooms/${clean}/players`, {
        [myId]: { name: myName, isHost: false }
      });
      document.getElementById('om-active-code').textContent = 'ROOM: ' + clean;
      watchRoom(clean);
    } catch (e) {
      setStatus('Join failed (Offline in preview — tap CREATE to test 1P)');
    }
  }
  async function scanOpenRooms(autoJoin = false) {
    const listEl = document.getElementById('om-open-list');
    listEl.textContent = 'Scanning open rooms...';

    try {
      const res = await fetch(`${DB_URL}/rooms.json`);
      const rooms = await res.json();
      listEl.innerHTML = '';
      if (!rooms) {
        listEl.textContent = 'No open rooms right now.';
        return;
      }

      const openCodes = Object.entries(rooms)
        .filter(([, r]) => r && !r.started && r.players && Object.keys(r.players).length < 4)
        .map(([code]) => code);

      if (!openCodes.length) {
        listEl.textContent = 'No open rooms right now.';
        return;
      }

      if (autoJoin) return joinCode(openCodes[0]);

      openCodes.forEach((code) => {
        const btn = document.createElement('button');
        btn.textContent = 'JOIN ' + code;
        btn.style.cssText = 'margin:3px;padding:6px 10px;background:#00aa66;color:#fff;border:none;border-radius:5px;cursor:pointer';
        btn.onclick = () => joinCode(code);
        listEl.appendChild(btn);
      });
    } catch (e) {
      listEl.textContent = 'Preview offline — tap CREATE to test 1P race.';
    }
  }

  function buildUI() {
    if (document.getElementById('om-wrap')) return;

    const wrap = document.createElement('div');
    wrap.id = 'om-wrap';
    const saved = JSON.parse(localStorage.getItem('nc4x4_btnPos') || '{"top":"14px","left":"14px"}');
    Object.assign(wrap.style, {
      position: 'fixed', top: saved.top, left: saved.left, zIndex: '9999',
      display: 'flex', gap: '4px', touchAction: 'none', userSelect: 'none'
    });

    const dragBtn = document.createElement('button');
    dragBtn.textContent = '⠿';
    Object.assign(dragBtn.style, {
      padding: '9px 8px', fontWeight: 'bold', background: '#333',
      color: '#fff', border: '1px solid #666', borderRadius: '8px', cursor: 'grab'
    });

    const mainBtn = document.createElement('button');
    mainBtn.textContent = '🌐 ONLINE';
    Object.assign(mainBtn.style, {
      padding: '9px 14px', fontWeight: 'bold', background: '#ff6600',
      color: '#fff', border: '2px solid #fff', borderRadius: '8px', cursor: 'pointer'
    });

    const hideBtn = document.createElement('button');
    hideBtn.textContent = '👁';
    Object.assign(hideBtn.style, {
      padding: '9px 8px', background: '#222', color: '#fff',
      border: '1px solid #666', borderRadius: '8px', cursor: 'pointer'
    });

    let hidden = false, offX = 0, offY = 0;
    dragBtn.addEventListener('pointerdown', (e) => {
      offX = e.clientX - wrap.offsetLeft;
      offY = e.clientY - wrap.offsetTop;
      const move = (ev) => {
        wrap.style.left = Math.max(0, ev.clientX - offX) + 'px';
        wrap.style.top = Math.max(0, ev.clientY - offY) + 'px';
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        localStorage.setItem('nc4x4_btnPos', JSON.stringify({ top: wrap.style.top, left: wrap.style.left }));
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });

    hideBtn.onclick = () => {
      hidden = !hidden;
      mainBtn.style.display = hidden ? 'none' : 'block';
      dragBtn.style.display = hidden ? 'none' : 'block';
      hideBtn.style.opacity = hidden ? '0.45' : '1';
    };

    const modal = document.createElement('div');
    modal.id = 'om-modal';
    Object.assign(modal.style, {
      display: 'none', position: 'fixed', inset: '0', zIndex: '10000',
      background: 'rgba(0,0,0,0.9)', color: '#fff', fontFamily: 'sans-serif',
      flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '9px', padding: '16px'
    });

    modal.innerHTML = `
      <h2 style="margin:0">ONLINE LOBBY</h2>
      <div id="om-active-code" style="font-size:20px;color:#ffd700;font-weight:bold"></div>
      <div id="om-roster" style="width:260px;min-height:60px;background:#181818;border:1px solid #444;border-radius:6px;padding:6px;font-size:13px">
        <div style="color:#888">No players in lobby yet</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;font-size:14px">
        <label for="om-track">Track:</label>
        <select id="om-track" style="padding:6px;background:#222;color:#fff;border:1px solid #555;border-radius:5px">
          <option value="0">Mojave Desert</option>
          <option value="1">Red Rock Canyon</option>
          <option value="2">Glacier Peak</option>
        </select>
      </div>
      <div style="display:flex;gap:6px">
        <input id="om-custom" maxlength="8" placeholder="CUSTOM CODE" style="padding:8px;width:130px;text-transform:uppercase;text-align:center">
        <button id="om-create" style="padding:8px 14px;background:#ff6600;color:#fff;border:none;border-radius:6px">CREATE</button>
      </div>
      <div style="display:flex;gap:6px">
        <input id="om-search" maxlength="8" placeholder="SEARCH CODE" style="padding:8px;width:130px;text-transform:uppercase;text-align:center">
        <button id="om-join" style="padding:8px 14px;background:#0077ff;color:#fff;border:none;border-radius:6px">JOIN</button>
      </div>
      <div style="display:flex;gap:8px">
        <button id="om-quick" style="padding:8px 12px;background:#00aa66;color:#fff;border:none;border-radius:6px">⚡ AUTO-JOIN</button>
        <button id="om-scan" style="padding:8px 12px;background:#444;color:#fff;border:none;border-radius:6px">🔍 SCAN</button>
      </div>
      <div id="om-open-list" style="min-height:24px;color:#ccc;font-size:13px"></div>
      <div id="om-status" style="color:#00ffcc;min-height:20px;text-align:center;font-size:14px">Ready</div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <button id="om-start" style="display:none;padding:8px 14px;background:#00cc44;color:#000;font-weight:bold;border:none;border-radius:6px">🏁 START RACE</button>
        <button id="om-close" style="padding:8px 16px">CLOSE</button>
      </div>
    `;

    wrap.append(dragBtn, mainBtn, hideBtn);
    document.body.append(wrap, modal);

    mainBtn.onclick = () => { modal.style.display = 'flex'; scanOpenRooms(false); };
    document.getElementById('om-close').onclick = () => { modal.style.display = 'none'; };
    document.getElementById('om-create').onclick = () => createLobby(document.getElementById('om-custom').value);
    document.getElementById('om-join').onclick = () => joinCode(document.getElementById('om-search').value);
    document.getElementById('om-quick').onclick = () => scanOpenRooms(true);
    document.getElementById('om-scan').onclick = () => scanOpenRooms(false);

    document.getElementById('om-track').onchange = async (e) => {
      selectedTrack = Number(e.target.value) || 0;
      if (isHost && activeCode && !localSoloMode) {
        await dbPatch(`rooms/${activeCode}`, { track: selectedTrack }).catch(() => {});
      }
    };

    document.getElementById('om-start').onclick = async () => {
      if (!activeCode) return;
      if (localSoloMode) {
        modal.style.display = 'none';
        launchGameRace(selectedTrack);
        return;
      }
      await dbPatch(`rooms/${activeCode}`, {
        started: true,
        payload: { track: selectedTrack }
      });
    };
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', buildUI);
  } else {
    buildUI();
  }

  let lastSend = 0;
  return {
    sendState: (state) => {
      if (!activeCode || localSoloMode || Date.now() - lastSend < 75) return;
      lastSend = Date.now();
      dbSet(`states/${activeCode}/${myId}`, { index: myIndex, ...state });
    },
    isHost: () => isHost,
    isConnected: () => roster.size > 1,
    getPlayerIndex: () => myIndex,
    getTrack: () => selectedTrack,
    getRoster: () => Array.from(roster.values())
  };
})();
