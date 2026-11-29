window.Net = {
  peer: null,
  conns: [],
  hostConn: null,
  isHost: false,
  isOnline: false,
  mySlot: 0,
  roomCode: '',
  fairMode: 'balanced',
  remoteStates: {},
  onStartRace: null,
  onPlayerCount: null,
  joinTimer: null,
  syncInterval: null,

  iceConfig: {
    iceServers: [
      { urls: 'stun:://google.com' },
      { urls: 'stun:://google.com' },
      { urls: 'stun:://google.com' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ],
    iceCandidatePoolSize: 10
  },

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  },

  hostRoom(fairMode, customCode, onCodeReady, onStatus) {
    if (typeof Peer === 'undefined') {
      if (onStatus) onStatus('ERROR: PeerJS missing in index.html!');
      return;
    }
    this.cleanup();
    this.isHost = true;
    this.isOnline = true;
    this.mySlot = 0;
    this.fairMode = fairMode || 'balanced';
    const clean = (customCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.roomCode = clean.length >= 2 ? clean : this.generateCode();

    if (onStatus) onStatus('Creating room ' + this.roomCode + '...');
    this.peer = new Peer('nc4x4-' + this.roomCode, {
      debug: 1,
      config: this.iceConfig
    });

    this.peer.on('open', () => {
      if (onCodeReady) onCodeReady(this.roomCode);
      if (onStatus) onStatus('Room Open! Players: 1/4 (Start at 2+)');
      if (this.onPlayerCount) this.onPlayerCount(1);
    });

    this.peer.on('connection', (conn) => {
      if (this.conns.length >= 3) {
        conn.on('open', () => { conn.send({ type: 'full' }); conn.close(); });
        return;
      }
      const slot = this.conns.length + 1;
      conn.slot = slot;
      this.conns.push(conn);
      this.setupHostConn(conn, onStatus);
    });

    this.peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        if (onStatus) onStatus('Code taken! Try another code.');
      } else if (onStatus) {
        onStatus('Host Error (' + err.type + ') - Try again!');
      }
    });
  },

  setupHostConn(conn, onStatus) {
    conn.on('open', () => {
      conn.send({ type: 'welcome', slot: conn.slot, fairMode: this.fairMode });
      const total = this.conns.length + 1;
      this.broadcast({ type: 'count', total });
      if (onStatus) onStatus(`Players Ready: ${total}/4`);
      if (this.onPlayerCount) this.onPlayerCount(total);
    });

    conn.on('data', (data) => {
      if (data && data.type === 'state') {
        data.slot = conn.slot;
        this.remoteStates[conn.slot] = data;
        this.broadcast(data, conn.slot);
      }
    });

    conn.on('close', () => {
      this.conns = this.conns.filter(c => c !== conn);
      delete this.remoteStates[conn.slot];
      const total = this.conns.length + 1;
      this.broadcast({ type: 'count', total });
      if (onStatus) onStatus(`Player left (${total}/4)`);
      if (this.onPlayerCount) this.onPlayerCount(total);
    });
  },

  joinRoom(code, onStatus) {
    if (typeof Peer === 'undefined') {
      if (onStatus) onStatus('ERROR: PeerJS missing in index.html!');
      return;
    }
    this.cleanup();
    this.isHost = false;
    this.roomCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (onStatus) onStatus('Connecting to ' + this.roomCode + '...');
    this.peer = new Peer({
      debug: 1,
      config: this.iceConfig
    });

    this.joinTimer = setTimeout(() => {
      if (!this.isOnline && onStatus) {
        onStatus('Timed out joining ' + this.roomCode + ' — try cellular data or check code!');
      }
    }, 25000);

    this.peer.on('open', () => {
      if (onStatus) onStatus('Found server, handshaking with ' + this.roomCode + '...');
      this.hostConn = this.peer.connect('nc4x4-' + this.roomCode);

      this.hostConn.on('data', (data) => {
        if (!data) return;
        if (data.type === 'full') {
          clearTimeout(this.joinTimer);
          if (onStatus) onStatus('Room is full (4/4)!');
          this.cleanup();
        } else if (data.type === 'welcome') {
          clearTimeout(this.joinTimer);
          this.isOnline = true;
          this.mySlot = data.slot;
          this.fairMode = data.fairMode;
          if (onStatus) onStatus('Joined! Waiting for Host to start...');
        } else if (data.type === 'count') {
          if (onStatus) onStatus(`In Lobby (${data.total}/4) - Waiting for Host...`);
        } else if (data.type === 'start') {
          if (this.onStartRace) this.onStartRace(data);
        } else if (data.type === 'state') {
          this.remoteStates[data.slot] = data;
        }
      });

      this.hostConn.on('error', () => {
        clearTimeout(this.joinTimer);
        if (onStatus) onStatus('Connection failed - Check code!');
      });

      this.hostConn.on('close', () => {
        clearTimeout(this.joinTimer);
        if (onStatus) onStatus('Host closed room');
        this.cleanup();
      });
    });

    this.peer.on('error', (err) => {
      clearTimeout(this.joinTimer);
      if (err.type === 'peer-unavailable') {
        if (onStatus) onStatus('Room ' + this.roomCode + ' not found! Host must create it first.');
      } else if (onStatus) {
        onStatus('Error: ' + err.type);
      }
    });
  },
  startOnlineRace(trackIdx) {
    if (!this.isHost) return;
    const payload = {
      type: 'start',
      trackIdx,
      fairMode: this.fairMode,
      totalPlayers: this.conns.length + 1
    };
    this.broadcast(payload);
    if (this.onStartRace) this.onStartRace(payload);
  },

  broadcast(payload, skipSlot = -1) {
    this.conns.forEach(c => {
      if (c.open && c.slot !== skipSlot) c.send(payload);
    });
  },

  sendState(state) {
    if (!this.isOnline) return;
    state.type = 'state';
    state.slot = this.mySlot;
    if (this.isHost) this.broadcast(state);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(state);
  },

  startSyncLoop(getMyTruckState, onRemoteUpdate) {
    clearInterval(this.syncInterval);
    this.syncInterval = setInterval(() => {
      if (!this.isOnline) return;
      if (getMyTruckState) {
        const myState = getMyTruckState();
        if (myState) this.sendState(myState);
      }
      if (onRemoteUpdate) {
        onRemoteUpdate(this.remoteStates);
      }
    }, 50);
  },

  cleanup() {
    clearTimeout(this.joinTimer);
    clearInterval(this.syncInterval);
    this.conns.forEach(c => c.close());
    this.conns = [];
    if (this.hostConn) { this.hostConn.close(); this.hostConn = null; }
    if (this.peer) { this.peer.destroy(); this.peer = null; }
    this.isOnline = false;
    this.remoteStates = {};
  }
};

window.addEventListener('DOMContentLoaded', () => {
  const lobby = document.createElement('div');
  lobby.id = 'online-lobby';
  lobby.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.96);z-index:9999;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-family:sans-serif;padding:20px;text-align:center;';
  lobby.innerHTML = `
    <h2 style="color:#38bdf8;margin-bottom:6px;">ONLINE MULTIPLAYER (2-4P)</h2>
    <div id="net-status" style="color:#facc15;font-size:14px;margin-bottom:10px;">Set a code to host, or enter a friend's code</div>
    <label style="margin-bottom:10px;font-size:14px;">
      <input type="checkbox" id="fair-toggle" checked> Balanced Stats (Fair Stock Trucks)
    </label>
    <input id="host-code-input" placeholder="SET CUSTOM CODE (OPTIONAL)" maxlength="8" style="padding:10px;border-radius:8px;border:1px solid #475569;text-align:center;text-transform:uppercase;width:230px;margin-bottom:8px;font-size:15px;">
    <button id="btn-host" style="padding:12px 24px;background:#22c55e;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:6px;width:230px;">CREATE ROOM</button>
    <div id="room-display" style="font-size:24px;font-weight:bold;letter-spacing:4px;color:#38bdf8;margin-bottom:6px;"></div>
    <button id="btn-net-start" style="display:none;padding:12px 24px;background:#f59e0b;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:12px;width:230px;">START RACE NOW</button>
    <hr style="width:200px;border-color:#334155;margin-bottom:12px;">
    <input id="join-input" placeholder="ENTER ROOM CODE" maxlength="8" style="padding:10px;border-radius:8px;border:1px solid #475569;text-align:center;text-transform:uppercase;width:230px;margin-bottom:8px;font-size:15px;">
    <button id="btn-join" style="padding:12px 24px;background:#38bdf8;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:14px;width:230px;">JOIN ROOM</button>
    <button id="btn-close-lobby" style="padding:8px 18px;background:#475569;border:none;border-radius:6px;color:#fff;">BACK</button>
  `;
  document.body.appendChild(lobby);

  const openBtn = document.createElement('button');
  openBtn.id = 'btn-open-online';
  openBtn.textContent = '🌐 ONLINE';
  openBtn.style.cssText = 'position:fixed;top:12px;left:12px;z-index:9000;padding:10px 14px;background:#0284c7;color:#fff;border:2px solid #38bdf8;border-radius:8px;font-weight:bold;font-size:13px;';
  openBtn.onclick = () => { lobby.style.display = 'flex'; };
  document.body.appendChild(openBtn);

  const statusEl = document.getElementById('net-status');
  const startBtn = document.getElementById('btn-net-start');

  Net.onPlayerCount = (total) => {
    startBtn.style.display = (Net.isHost && total >= 2) ? 'block' : 'none';
  };

  document.getElementById('btn-host').onclick = () => {
    const mode = document.getElementById('fair-toggle').checked ? 'balanced' : 'garage';
    const custom = document.getElementById('host-code-input').value;
    Net.hostRoom(mode, custom, (code) => {
      document.getElementById('room-display').textContent = 'CODE: ' + code;
    }, (msg) => { statusEl.textContent = msg; });
  };

  startBtn.onclick = () => { Net.startOnlineRace(0); };

  document.getElementById('btn-join').onclick = () => {
    const code = document.getElementById('join-input').value;
    if (code.trim().length >= 2) Net.joinRoom(code, (msg) => { statusEl.textContent = msg; });
  };

  document.getElementById('btn-close-lobby').onclick = () => {
    Net.cleanup();
    startBtn.style.display = 'none';
    document.getElementById('room-display').textContent = '';
    lobby.style.display = 'none';
  };
});

Net.onStartRace = () => {
  const lobby = document.getElementById('online-lobby');
  if (lobby) lobby.style.display = 'none';
  const startBtn = document.getElementById('btn-race');
  if (startBtn) startBtn.click();
};
