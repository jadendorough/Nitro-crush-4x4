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
      { urls: 'stun:://cloudflare.com' },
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
      const usedSlots = this.conns.map(c => c.slot);
      conn.slot = [1, 2, 3].find(s => !usedSlots.includes(s));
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
      this.hostConn = this.peer.connect('nc4x4-' + this.roomCode, { reliable: false });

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

  startRace(trackIndex) {
    if (!this.isHost) return;
    const payload = {
      type: 'start',
      track: trackIndex || 0,
      fairMode: this.fairMode,
      playerCount: this.conns.length + 1
    };
    this.broadcast(payload);
    if (this.onStartRace) this.onStartRace(payload);
  },

  sendState(state) {
    if (!this.isOnline) return;
    const msg = Object.assign({ type: 'state', slot: this.mySlot }, state);
    if (this.isHost) {
      this.broadcast(msg);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  },

  broadcast(data, excludeSlot) {
    this.conns.forEach(c => {
      if (c.open && c.slot !== excludeSlot) c.send(data);
    });
  },

  cleanup() {
    clearTimeout(this.joinTimer);
    clearInterval(this.syncInterval);
    this.conns.forEach(c => { try { c.close(); } catch (e) {} });
    this.conns = [];
    if (this.hostConn) { try { this.hostConn.close(); } catch (e) {} this.hostConn = null; }
    if (this.peer) { try { this.peer.destroy(); } catch (e) {} this.peer = null; }
    this.isHost = false;
    this.isOnline = false;
    this.mySlot = 0;
    this.remoteStates = {};
  }
};
