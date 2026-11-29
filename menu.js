window.OnlineMenu = (function () {
  let peer = null;
  const peers = new Map();
  const roster = new Map();
  let isHost = false;
  let activeCode = '';
  let myName = 'Player';
  let myIndex = 0;

  const PUBLIC_SLOTS = ['OPEN1', 'OPEN2', 'OPEN3', 'OPEN4'];
  const ICE_CFG = {
    config: {
      iceServers: [
        { urls: 'stun:://google.com' },
        { urls: 'stun:://google.com' }
      ]
    }
  };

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
        🟢 <b>P${p.index + 1}:</b> ${p.name} ${p.isHost ? '<span style="color:#ffd700">(HOST)</span>' : ''}
      </div>`).join('');
  }

  function syncLobby() {
    if (!isHost) return;
    let idx = 1;
    roster.forEach((p, id) => {
      if (id !== peer.id) p.index = idx++;
    });
    const list = Array.from(roster.entries());
    broadcast({ _sys: 'roster', list, code: activeCode });
    renderRoster();
  }

  function broadcast(msg) {
    peers.forEach((c) => { if (c.open) c.send(msg); });
  }

  function handleSys(conn, d) {
    if (d._sys === 'hello' && isHost) {
      roster.set(conn.peer, { name: d.name || 'Racer', isHost: false, index: peers.size });
      syncLobby();
      setStatus(`Connected (${roster.size}/4) | Room: ${activeCode}`);
    } else if (d._sys === 'roster') {
      roster.clear();
      d.list.forEach(([id, info]) => {
        roster.set(id, info);
        if (peer && id === peer.id) myIndex = info.index;
      });
      renderRoster();
      setStatus(`In Lobby (${roster.size}/4) | Room: ${d.code}`);
    } else if (d._sys === 'ping') {
      conn.send({ _sys: 'pong', t: d.t });
    } else if (d._sys === 'pong') {
      setStatus(`✅ Working! Ping: ${Date.now() - d.t}ms`);
    } else if (d._sys === 'start') {
      const modal = document.getElementById('om-modal');
      if (modal) modal.style.display = 'none';
      if (typeof window.onOnlineStart === 'function') window.onOnlineStart(d.payload);
    }
  }

  function wireConn(conn) {
    conn.on('open', () => {
      peers.set(conn.peer, conn);
      if (!isHost) {
        conn.send({ _sys: 'hello', name: myName });
      }
      const pingBtn = document.getElementById('om-ping');
      if (pingBtn) pingBtn.style.display = 'inline-block';
      const startBtn = document.getElementById('om-start');
      if (startBtn && isHost) startBtn.style.display = 'inline-block';
    });

    conn.on('data', (d) => {
      if (d && d._sys) return handleSys(conn, d);
      if (typeof window.onOnlineData === 'function') window.onOnlineData(conn.peer, d);
    });

    conn.on('close', () => {
      peers.delete(conn.peer);
      roster.delete(conn.peer);
      if (isHost) syncLobby();
      renderRoster();
      setStatus(`Player left (${roster.size}/4)`);
    });
  }

  function resetPeer() {
    if (peer) peer.destroy();
    peers.clear();
    roster.clear();
    renderRoster();
  }

  function createLobby(customInput, isPublic = true) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    resetPeer();
    isHost = true;
    myIndex = 0;

    let code = (customInput || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      code = isPublic
        ? PUBLIC_SLOTS[Math.floor(Math.random() * PUBLIC_SLOTS.length)]
        : Math.random().toString(36).substring(2, 6).toUpperCase();
    }
    activeCode = code;
    setStatus('Creating room ' + code + '...');

    peer = new Peer('nc4x4-' + code, ICE_CFG);
    peer.on('open', (id) => {
      myName = 'Host-' + id.slice(-3).toUpperCase();
      roster.set(id, { name: myName, isHost: true, index: 0 });
      renderRoster();
      document.getElementById('om-active-code').textContent = 'ROOM: ' + code;
      setStatus('Hosting! Waiting for players...');
    });
    peer.on('connection', wireConn);
    peer.on('error', (e) => setStatus('Error: ' + e.type + ' (Code taken or offline)'));
  }

  function joinCode(code) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return setStatus('Enter a room code first');
    resetPeer();
    isHost = false;
    activeCode = clean;
    setStatus('Joining ' + clean + '...');

    peer = new Peer(ICE_CFG);
    peer.on('open', (id) => {
      myName = 'Racer-' + id.slice(-3).toUpperCase();
      const conn = peer.connect('nc4x4-' + clean, { reliable: false });
      wireConn(conn);
      setTimeout(() => {
        if (!conn.open) setStatus('No room found for "' + clean + '"');
      }, 4500);
    });
    peer.on('error', (e) => setStatus('Join failed: ' + e.type));
  }
  function scanOrAutoJoin(skipCode = false) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    const listEl = document.getElementById('om-open-list');
    listEl.innerHTML = 'Scanning open rooms...';
    resetPeer();

    peer = new Peer(ICE_CFG);
    peer.on('open', (id) => {
      myName = 'Racer-' + id.slice(-3).toUpperCase();
      let foundAny = false;
      listEl.innerHTML = '';

      PUBLIC_SLOTS.forEach((slot) => {
        const probe = peer.connect('nc4x4-' + slot, { reliable: false });
        probe.on('open', () => {
          if (skipCode && !foundAny) {
            foundAny = true;
            isHost = false;
            activeCode = slot;
            wireConn(probe);
            probe.send({ _sys: 'hello', name: myName });
            document.getElementById('om-active-code').textContent = 'ROOM: ' + slot;
            setStatus('Auto-joined ' + slot + '!');
            return;
          }
          foundAny = true;
          probe.close();
          const btn = document.createElement('button');
          btn.textContent = 'JOIN ' + slot;
          btn.style.cssText = 'margin:3px;padding:6px 10px;background:#00aa66;color:#fff;border:none;border-radius:5px;cursor:pointer';
          btn.onclick = () => joinCode(slot);
          listEl.appendChild(btn);
        });
      });

      setTimeout(() => {
        if (!foundAny) listEl.textContent = 'No open public rooms right now.';
      }, 3000);
    });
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
        <button id="om-ping" style="display:none;padding:8px 12px;background:#8844ff;color:#fff;border:none;border-radius:6px">📡 TEST PING</button>
        <button id="om-start" style="display:none;padding:8px 14px;background:#00cc44;color:#000;font-weight:bold;border:none;border-radius:6px">🏁 START RACE</button>
        <button id="om-close" style="padding:8px 16px">CLOSE</button>
      </div>
    `;

    wrap.append(dragBtn, mainBtn, hideBtn);
    document.body.append(wrap, modal);

    mainBtn.onclick = () => { modal.style.display = 'flex'; scanOrAutoJoin(false); };
    document.getElementById('om-close').onclick = () => { modal.style.display = 'none'; };
    document.getElementById('om-create').onclick = () => createLobby(document.getElementById('om-custom').value, true);
    document.getElementById('om-join').onclick = () => joinCode(document.getElementById('om-search').value);
    document.getElementById('om-quick').onclick = () => scanOrAutoJoin(true);
    document.getElementById('om-scan').onclick = () => scanOrAutoJoin(false);
    document.getElementById('om-ping').onclick = () => {
      setStatus('Pinging...');
      broadcast({ _sys: 'ping', t: Date.now() });
    };
    document.getElementById('om-start').onclick = () => {
      broadcast({ _sys: 'start', payload: { track: 0 } });
      modal.style.display = 'none';
      if (typeof window.onOnlineStart === 'function') window.onOnlineStart({ track: 0 });
    };
  }

  window.addEventListener('DOMContentLoaded', buildUI);

  return {
    broadcast,
    sendState: (state) => broadcast({ type: 'state', index: myIndex, ...state }),
    startRace: (payload) => broadcast({ _sys: 'start', payload }),
    isHost: () => isHost,
    isConnected: () => peers.size > 0,
    getPlayerIndex: () => myIndex,
    getRoster: () => Array.from(roster.values()),
    peers
  };
})();
