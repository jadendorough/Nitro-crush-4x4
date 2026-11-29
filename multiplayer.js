class MultiplayerManager {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.connected = false;
    this.roomCode = '';
    this.remoteState = null;
    this.onMatchReady = null;
    this.connectTimeout = null;

    this.peerConfig = {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:://google.com' },
          { urls: 'stun:://google.com' },
          { urls: 'stun:://google.com' },
          { urls: 'stun:stun.relay.metered.ca:80' }
        ]
      }
    };
  }

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  hostRoom(localTruckId, trackId, modeId, onStatus, customCode = '') {
    this.cleanup();
    if (typeof Peer === 'undefined') {
      onStatus('PeerJS offline - check internet connection.');
      return;
    }

    this.isHost = true;
    const cleaned = (customCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.roomCode = cleaned.length >= 3 ? cleaned : this.generateCode();

    const peerId = 'nitro4x4-' + this.roomCode;
    onStatus('Creating room ' + this.roomCode + '...');

    this.peer = new Peer(peerId, this.peerConfig);

    this.peer.on('open', () => {
      onStatus('ROOM CODE: ' + this.roomCode + ' (Waiting for rival...)');
    });

    this.peer.on('connection', connection => {
      if (this.connected || this.conn) {
        connection.close();
        return;
      }
      this.conn = connection;
      this.setupConnection(localTruckId, trackId, modeId, onStatus);
    });

    this.peer.on('error', err => {
      if (err.type === 'unavailable-id') {
        onStatus('Code "' + this.roomCode + '" is already in use. Pick another.');
      } else {
        onStatus('Network error: ' + err.type);
      }
    });
  }
  joinRoom(code, localTruckId, onStatus) {
    this.cleanup();
    if (typeof Peer === 'undefined') {
      onStatus('PeerJS offline - check internet connection.');
      return;
    }

    const cleanCode = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 3) {
      onStatus('Enter a valid room code first.');
      return;
    }

    this.isHost = false;
    this.roomCode = cleanCode;
    onStatus('Joining ' + cleanCode + '...');

    this.peer = new Peer(this.peerConfig);

    this.peer.on('open', () => {
      this.conn = this.peer.connect('nitro4x4-' + cleanCode, { reliable: true });
      this.setupConnection(localTruckId, null, null, onStatus);

      this.connectTimeout = setTimeout(() => {
        if (!this.connected) {
          onStatus('Could not reach room ' + cleanCode + '. Check network or code.');
          this.cleanup();
        }
      }, 15000);
    });

    this.peer.on('error', err => {
      clearTimeout(this.connectTimeout);
      if (err.type === 'peer-unavailable') {
        onStatus('Room "' + cleanCode + '" not found.');
      } else {
        onStatus('Connection error: ' + err.type);
      }
    });
  }

  setupConnection(localTruckId, trackId, modeId, onStatus) {
    this.conn.on('open', () => {
      clearTimeout(this.connectTimeout);
      this.connected = true;
      onStatus('Rival connected! Starting race...');
      this.conn.send({
        type: 'handshake',
        truckId: localTruckId,
        trackId,
        modeId
      });
    });

    this.conn.on('data', data => {
      if (!data || !data.type) return;
      if (data.type === 'handshake' && this.onMatchReady) {
        this.onMatchReady(data);
      } else if (data.type === 'state') {
        this.remoteState = data;
      }
    });

    this.conn.on('close', () => {
      this.connected = false;
      this.remoteState = null;
      this.conn = null;
      onStatus('Rival disconnected.');
    });

    this.conn.on('error', err => {
      onStatus('Data error: ' + err);
    });
  }

  sendState(state) {
    if (this.connected && this.conn && this.conn.open) {
      this.conn.send({
        type: 'state',
        x: state.x,
        y: state.y,
        z: state.z,
        rotY: state.rotY,
        nitro: state.nitro,
        lap: state.lap,
        smash: state.smash
      });
    }
  }

  cleanup() {
    clearTimeout(this.connectTimeout);
    this.connected = false;
    this.remoteState = null;
    if (this.conn) {
      try { this.conn.close(); } catch (e) {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (e) {}
      this.peer = null;
    }
  }
}
