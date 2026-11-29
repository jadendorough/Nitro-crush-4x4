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

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  },

  hostRoom(fairMode, onCodeReady, onStatus) {
    this.cleanup();
    this.isHost = true;
    this.isOnline = true;
    this.mySlot = 0;
    this.fairMode = fairMode || 'balanced';
    this.roomCode = this.generateCode();

    if (onStatus) onStatus('Creating 4-Player Room...');
    this.peer = new Peer('nc4x4-' + this.roomCode);

    this.peer.on('open', () => {
      if (onCodeReady) onCodeReady(this.roomCode);
      if (onStatus) onStatus('Room Ready! Players: 1/4');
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
      if (onStatus) onStatus('Error: ' + err.type);
    });
  },

  setupHostConn(conn, onStatus) {
    conn.on('open', () => {
      conn.send({ type: 'welcome', slot: conn.slot, fairMode: this.fairMode });
      const total = this.conns.length + 1;
      this.broadcast({ type: 'count', total });
      if (onStatus) onStatus(`Players Connected: ${total}/4`);
      if (this.onPlayerCount) this.onPlayerCount(total);
    });

    conn.on('data', (data) => {
      if (data.type === 'state') {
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
      if (onStatus) onStatus(`Player left. Players: ${total}/4`);
      if (this.onPlayerCount) this.onPlayerCount(total);
    });
  },
  joinRoom(code, onStatus) {
    this.cleanup();
    this.isHost = false;
    this.roomCode = code.trim().toUpperCase();
    if (onStatus) onStatus('Joining ' + this.roomCode + '...');
    this.peer = new Peer();

    this.peer.on('open', () => {
      this.hostConn = this.peer.connect('nc4x4-' + this.roomCode, { reliable: false });
      this.hostConn.on('data', (data) => {
        if (data.type === 'full') { if (onStatus) onStatus('Room is full (4/4)!'); this.cleanup(); }
        else if (data.type === 'welcome') {
          this.isOnline = true;
          this.mySlot = data.slot;
          this.fairMode = data.fairMode;
          if (onStatus) onStatus(`Joined as Player ${data.slot + 1}! Waiting for host...`);
        } else if (data.type === 'count') {
          if (onStatus) onStatus(`In Lobby (${data.total}/4) - Waiting for host...`);
        } else if (data.type === 'start') {
          if (this.onStartRace) this.onStartRace(data);
        } else if (data.type === 'state') {
          this.remoteStates[data.slot] = data;
        }
      });
      this.hostConn.on('close', () => { if (onStatus) onStatus('Host disconnected'); this.cleanup(); });
    });
    this.peer.on('error', (err) => { if (onStatus) onStatus('Error: ' + err.type); });
  },

  startOnlineRace(trackIdx) {
    if (!this.isHost) return;
    const payload = { type: 'start', trackIdx, fairMode: this.fairMode, totalPlayers: this.conns.length + 1 };
    this.broadcast(payload);
    if (this.onStartRace) this.onStartRace(payload);
  },

  broadcast(payload, skipSlot = -1) {
    this.conns.forEach(c => { if (c.open && c.slot !== skipSlot) c.send(payload); });
  },

  sendState(state) {
    state.type = 'state';
    state.slot = this.mySlot;
    if (this.isHost) this.broadcast(state);
    else if (this.hostConn && this.hostConn.open) this.hostConn.send(state);
  },

  cleanup() {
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
    <h2 style="color:#38bdf8;margin-bottom:6px;">ONLINE MULTIPLAYER (UP TO 4P)</h2>
    <div id="net-status" style="color:#facc15;font-size:14px;margin-bottom:12px;">Create a room or enter a 4-letter code</div>
    <label style="margin-bottom:12px;font-size:14px;">
      <input type="checkbox" id="fair-toggle" checked> Balanced Stats (Fair Stock Trucks)
    </label>
    <button id="btn-host" style="padding:12px 24px;background:#22c55e;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:8px;width:230px;">CREATE ROOM</button>
    <div id="room-display" style="font-size:26px;font-weight:bold;letter-spacing:5px;color:#38bdf8;margin-bottom:8px;"></div>
    <button id="btn-net-start" style="display:none;padding:12px 24px;background:#f59e0b;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:14px;width:230px;">START RACE NOW</button>
    <input id="join-input" placeholder="ENTER 4-LETTER CODE" maxlength="4" style="padding:10px;border-radius:8px;border:1px solid #475569;text-align:center;text-transform:uppercase;width:210px;margin-bottom:8px;font-size:16px;">
    <button id="btn-join" style="padding:12px 24px;background:#38bdf8;border:none;border-radius:8px;color:#000;font-weight:bold;margin-bottom:14px;width:230px;">JOIN ROOM</button>
    <button id="btn-close-lobby" style="padding:8px 18px;background:#475569;border:none;border-radius:6px;color:#fff;">BACK</button>
  `;
  document.body.appendChild(lobby);

  const openBtn = document.createElement('button');
  openBtn.id = 'btn-open-online';
  openBtn.textContent = '🌐 ONLINE 4P';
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
    Net.hostRoom(mode, (code) => {
      document.getElementById('room-display').textContent = code;
    }, (msg) => { statusEl.textContent = msg; });
  };

  startBtn.onclick = () => { Net.startOnlineRace(0); };

  document.getElementById('btn-join').onclick = () => {
    const code = document.getElementById('join-input').value;
    if (code.length === 4) Net.joinRoom(code, (msg) => { statusEl.textContent = msg; });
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
