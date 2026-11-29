// multiplayer.js - PeerJS Room Hosting & Live 1v1 Sync

class MultiplayerManager {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    this.connected = false;
    this.roomCode = '';
    this.remoteState = null;
    this.onMatchReady = null;
  }

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  hostRoom(localTruckId, trackId, modeId, onStatus) {
    this.cleanup();
    if (typeof Peer === 'undefined') {
      onStatus('PeerJS offline - check internet connection.');
      return;
    }

    this.isHost = true;
    this.roomCode = this.generateCode();
    const peerId = 'nitro4x4-' + this.roomCode;
    onStatus('Creating room...');

    this.peer = new Peer(peerId);

    this.peer.on('open', () => {
      onStatus('ROOM CODE: ' + this.roomCode + ' (Waiting for rival...)');
    });

    this.peer.on('connection', connection => {
      this.conn = connection;
      this.setupConnection(localTruckId, trackId, modeId, onStatus);
    });

    this.peer.on('error', err => {
      onStatus('Network error: ' + err.type);
    });
  }

  joinRoom(code, localTruckId, onStatus) {
    this.cleanup();
    if (typeof Peer === 'undefined') {
      onStatus('PeerJS offline - check internet connection.');
      return;
    }

    const cleanCode = (code || '').trim().toUpperCase();
    if (cleanCode.length < 4) {
      onStatus('Enter a valid 4-character code.');
      return;
    }

    this.isHost = false;
    this.roomCode = cleanCode;
    onStatus('Connecting to ' + cleanCode + '...');

    this.peer = new Peer();
    this.peer.on('open', () => {
      this.conn = this.peer.connect('nitro4x4-' + cleanCode);
      this.setupConnection(localTruckId, null, null, onStatus);
    });

    this.peer.on('error', err => {
      onStatus('Could not find room ' + cleanCode + ' (' + err.type + ')');
    });
  }

  setupConnection(localTruckId, trackId, modeId, onStatus) {
    this.conn.on('open', () => {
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
