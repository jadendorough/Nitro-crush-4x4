window.OnlineMenu = (function () {
  let peer = null;
  const peers = new Map();
  let isHost = false;
  let activeCode = '';
  const PUBLIC_SLOTS = ['OPEN1', 'OPEN2', 'OPEN3', 'OPEN4'];

  function setStatus(msg) {
    const el = document.getElementById('om-status');
    if (el) el.textContent = msg;
  }

  function wireConn(conn) {
    conn.on('open', () => {
      peers.set(conn.peer, conn);
      setStatus(`Connected (${peers.size + 1}/4 players) | Room: ${activeCode}`);
    });
    conn.on('data', (d) => {
      if (typeof window.onOnlineData === 'function') window.onOnlineData(conn.peer, d);
    });
    conn.on('close', () => {
      peers.delete(conn.peer);
      setStatus(`Player left (${peers.size + 1}/4 players)`);
    });
  }

  function createLobby(customInput, isPublic = true) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    if (peer) peer.destroy();
    isHost = true;

    let code = (customInput || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      code = isPublic
        ? PUBLIC_SLOTS[Math.floor(Math.random() * PUBLIC_SLOTS.length)]
        : Math.random().toString(36).substring(2, 6).toUpperCase();
    }
    activeCode = code;
    setStatus('Creating room ' + code + '...');

    peer = new Peer('nc4x4-' + code, {
      config: { iceServers: [{ urls: 'stun:://google.com' }] }
    });
    peer.on('open', () => {
      document.getElementById('om-active-code').textContent = 'ROOM: ' + code;
      setStatus('Hosting! Waiting for players...');
    });
    peer.on('connection', wireConn);
    peer.on('error', (e) => setStatus('Error: ' + e.type + ' (Try another code)'));
  }

  function joinCode(code) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return setStatus('Enter a room code first');
    if (peer) peer.destroy();
    isHost = false;
    activeCode = clean;
    setStatus('Joining ' + clean + '...');

    peer = new Peer({
      config: { iceServers: [{ urls: 'stun:://google.com' }] }
    });
    peer.on('open', () => {
      const conn = peer.connect('nc4x4-' + clean, { reliable: false });
      wireConn(conn);
      setTimeout(() => {
        if (!conn.open) setStatus('No room found for "' + clean + '"');
      }, 3500);
    });
    peer.on('error', (e) => setStatus('Join failed: ' + e.type));
  }

  function scanOrAutoJoin(skipCode = false) {
    if (typeof Peer === 'undefined') return setStatus('Error: PeerJS missing in index.html');
    const listEl = document.getElementById('om-open-list');
    listEl.innerHTML = 'Scanning open rooms...';
    if (peer) peer.destroy();

    peer = new Peer({
      config: { iceServers: [{ urls: 'stun:://google.com' }] }
    });

    peer.on('open', () => {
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
            document.getElementById('om-active-code').textContent = 'ROOM: ' + slot;
            setStatus('Auto-joined open room ' + slot + '!');
            return;
          }
          foundAny = true;
          probe.close();
          const btn = document.createElement('button');
          btn.textContent = 'JOIN ' + slot;
          btn.style.cssText = 'margin:3px;padding:6px 10px;background:#00aa66;color:#fff;border:none;border-radius:5px';
          btn.onclick = () => joinCode(slot);
          listEl.appendChild(btn);
        });
      });
      setTimeout(() => {
        if (!foundAny) listEl.textContent = 'No open public rooms right now.';
      }, 2500);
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
    Object.assign(modal.style, {
      display: 'none', position: 'fixed', inset: '0', zIndex: '10000',
      background: 'rgba(0,0,0,0.88)', color: '#fff', fontFamily: 'sans-serif',
      flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '16px'
    });

    modal.innerHTML = `
      <h2 style="margin:0">ONLINE LOBBY</h2>
      <div id="om-active-code" style="font-size:20px;color:#ffd700;font-weight:bold"></div>
      <div style="display:flex;gap:6px">
        <input id="om-custom" maxlength="8" placeholder="CUSTOM CODE" style="padding:8px;width:130px;text-transform:uppercase;text-align:center">
        <button id="om-create" style="padding:8px 14px;background:#ff6600;color:#fff;border:none;border-radius:6px">CREATE</button>
      </div>
      <div style="display:flex;gap:6px">
        <input id="om-search" maxlength="8" placeholder="SEARCH CODE" style="padding:8px;width:130px;text-transform:uppercase;text-align:center">
        <button id="om-join" style="padding:8px 14px;background:#0077ff;color:#fff;border:none;border-radius:6px">JOIN</button>
      </div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <button id="om-quick" style="padding:8px 14px;background:#00aa66;color:#fff;border:none;border-radius:6px">⚡ AUTO-JOIN OPEN</button>
        <button id="om-scan" style="padding:8px 14px;background:#444;color:#fff;border:none;border-radius:6px">🔍 SCAN ROOMS</button>
      </div>
      <div id="om-open-list" style="min-height:28px;color:#ccc;font-size:14px"></div>
      <div id="om-status" style="color:#00ffcc;min-height:20px;text-align:center">Ready</div>
      <button id="om-close" style="padding:8px 18px;margin-top:6px">CLOSE</button>
    `;

    wrap.append(dragBtn, mainBtn, hideBtn);
    document.body.append(wrap, modal);

    mainBtn.onclick = () => { modal.style.display = 'flex'; scanOrAutoJoin(false); };
    document.getElementById('om-close').onclick = () => { modal.style.display = 'none'; };
    document.getElementById('om-create').onclick = () => createLobby(document.getElementById('om-custom').value, true);
    document.getElementById('om-join').onclick = () => joinCode(document.getElementById('om-search').value);
    document.getElementById('om-quick').onclick = () => scanOrAutoJoin(true);
    document.getElementById('om-scan').onclick = () => scanOrAutoJoin(false);
  }

  window.addEventListener('DOMContentLoaded', buildUI);
  return {
    broadcast: (msg) => peers.forEach((c) => { if (c.open) c.send(msg); }),
    isHost: () => isHost,
    peers
  };
})();
