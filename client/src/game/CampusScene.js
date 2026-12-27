import Phaser from 'phaser';
import {
  MAP_COLS,
  MAP_ROWS,
  MAP_WIDTH,
  MAP_HEIGHT,
  TILE_SIZE,
  ROOMS,
  SPAWN_POINT,
  buildMapGrid,
  getRoomAtPosition,
} from './campusMap';

const TILE_COLORS = {
  wall: 0x334155,
  door: 0x92400e,
  library: 0x3b2f2f,
  classroom: 0x1e3a5f,
  corridor: 0x263244,
  study_a: 0x134e4a,
  entrance: 0x423824,
  study_b: 0x312e81,
};

const PLAYER_SPEED = 180;

function hexToNumber(hex) {
  if (typeof hex === 'number') return hex;
  if (typeof hex === 'string' && hex.startsWith('#')) {
    return parseInt(hex.slice(1), 16);
  }
  return 0x34d399;
}

export default class CampusScene extends Phaser.Scene {
  constructor() {
    super({ key: 'CampusScene' });
    this.remotePlayers = new Map();
    this.lastEmitTime = 0;
    this.lastSentPos = { x: SPAWN_POINT.x, y: SPAWN_POINT.y, room: 'Entrance' };
    this.currentRoomName = 'Entrance';
  }

  create() {
    const grid = buildMapGrid();
    this.walls = this.physics.add.staticGroup();

    this.drawMap(grid);
    this.drawDecorations();
    this.drawLabels();
    this.createLocalPlayer();
    this.setupControls();
    this.setupMultiplayer();
  }

  drawMap(grid) {
    for (let row = 0; row < MAP_ROWS; row++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const tileType = grid[row][col];
        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2;
        const color = TILE_COLORS[tileType] ?? 0x1e293b;

        const rect = this.add.rectangle(x, y, TILE_SIZE, TILE_SIZE, color);

        if (tileType === 'wall') {
          rect.setStrokeStyle(1, 0x475569, 0.9);
          this.walls.add(rect);
          this.add.rectangle(x, y - 10, TILE_SIZE - 4, 4, 0x64748b, 0.45);
        } else if (tileType === 'door') {
          rect.setStrokeStyle(1, 0xf59e0b, 0.55);
        } else {
          rect.setStrokeStyle(1, 0xffffff, 0.05);
        }
      }
    }
  }

  drawDecorations() {
    // Library bookshelves (visual props)
    this.add.rectangle(2.5 * TILE_SIZE, 3 * TILE_SIZE, 52, 18, 0x78350f).setStrokeStyle(1, 0xb45309);
    this.add.rectangle(2.5 * TILE_SIZE, 4.2 * TILE_SIZE, 52, 18, 0x78350f).setStrokeStyle(1, 0xb45309);
    this.add.rectangle(9.5 * TILE_SIZE, 3.5 * TILE_SIZE, 46, 30, 0x92400e, 0.75).setStrokeStyle(1, 0xd97706);

    // Classroom desks (visual props)
    for (let i = 0; i < 3; i++) {
      const dx = (15.5 + i * 2.5) * TILE_SIZE;
      this.add.rectangle(dx, 3.2 * TILE_SIZE, 36, 18, 0x2563eb, 0.5).setStrokeStyle(1, 0x60a5fa);
      this.add.rectangle(dx, 4.4 * TILE_SIZE, 36, 18, 0x2563eb, 0.5).setStrokeStyle(1, 0x60a5fa);
    }

    // Study Room A table
    this.add.rectangle(4.5 * TILE_SIZE, 14.5 * TILE_SIZE, 76, 36, 0x0f766e, 0.75).setStrokeStyle(1, 0x2dd4bf);

    // Entrance welcome mat
    this.add.rectangle(12.5 * TILE_SIZE, 15.8 * TILE_SIZE, 84, 24, 0xb45309, 0.65).setStrokeStyle(1, 0xfbbf24);

    // Study Room B table
    this.add.rectangle(20.5 * TILE_SIZE, 14.5 * TILE_SIZE, 76, 36, 0x4338ca, 0.75).setStrokeStyle(1, 0x818cf8);
  }

  drawLabels() {
    for (const room of ROOMS) {
      this.add
        .text(room.labelPos.x, room.labelPos.y, room.name.toUpperCase(), {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: room.id === 'corridor' ? '13px' : '14px',
          fontStyle: 'bold',
          color: '#f8fafc',
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5);
    }
  }

  createLocalPlayer() {
    const playerName = this.registry.get('playerName') || 'Student';

    this.player = this.add
      .circle(SPAWN_POINT.x, SPAWN_POINT.y, 11, 0x38bdf8)
      .setStrokeStyle(2, 0xffffff)
      .setDepth(10);

    this.playerFace = this.add
      .text(SPAWN_POINT.x, SPAWN_POINT.y, this.registry.get('socket')?.auth?.face || '🙂', { fontSize: '15px' })
      .setOrigin(0.5)
      .setDepth(10);

    this.physics.add.existing(this.player);
    this.player.body.setCircle(11);
    this.player.body.setCollideWorldBounds(true);

    this.playerLabel = this.add
      .text(SPAWN_POINT.x, SPAWN_POINT.y - 22, playerName, {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(15, 23, 42, 0.85)',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(11);

    this.physics.add.collider(this.player, this.walls);

    // Smooth camera follow zoomed in slightly so panning is visible across campus
    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.setZoom(1.45);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
  }

  setupControls() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    });

    // Pause Phaser keyboard capture while typing in chat; restore on blur or map click
    this.chatFocused = false;
    const handleChatFocus = (event) => {
      const focused = Boolean(event?.detail);
      this.chatFocused = focused;
      this.input.keyboard.enabled = !focused;
      if (focused) {
        this.input.keyboard.resetKeys();
        if (this.player?.body) this.player.body.setVelocity(0, 0);
      }
    };
    window.addEventListener('zenith:chat-focus', handleChatFocus);

    this.input.on('pointerdown', () => {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      this.chatFocused = false;
      this.input.keyboard.enabled = true;
    });

    this.events.once('shutdown', () => {
      window.removeEventListener('zenith:chat-focus', handleChatFocus);
      this.input.keyboard.enabled = true;
    });
  }

  setupMultiplayer() {
    const socket = this.registry.get('socket');
    if (!socket) return;

    const addRemotePlayer = (p) => {
      if (!p || p.id === socket.id || this.remotePlayers.has(p.id)) return;

      const sprite = this.add
        .circle(p.x, p.y, 11, hexToNumber(p.color))
        .setStrokeStyle(2, 0xe2e8f0)
        .setDepth(8);

      const label = this.add
        .text(p.x, p.y - 22, p.name || 'Student', {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          backgroundColor: 'rgba(15, 23, 42, 0.8)',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5)
        .setDepth(9);

      const face = this.add
        .text(p.x, p.y, p.face || '🙂', { fontSize: '15px' })
        .setOrigin(0.5)
        .setDepth(8);

      this.remotePlayers.set(p.id, { sprite, label, face });
    };

    const removeRemotePlayer = (id) => {
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      remote.sprite.destroy();
      remote.label.destroy();
      remote.face.destroy();
      this.remotePlayers.delete(id);
    };

    const handleCurrentPlayers = (list) => {
      if (!Array.isArray(list)) return;
      for (const p of list) {
        if (p.id === socket.id && p.color && this.player) {
          this.player.setFillStyle(hexToNumber(p.color));
        } else {
          addRemotePlayer(p);
        }
      }
    };

    const handlePlayerJoined = (p) => addRemotePlayer(p);

    const handlePlayerMoved = ({ id, x, y }) => {
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      remote.sprite.setPosition(x, y);
      remote.label.setPosition(x, y - 22);
      remote.face.setPosition(x, y);
    };

    const handlePlayerLeft = (id) => removeRemotePlayer(id);

    socket.on('currentPlayers', handleCurrentPlayers);
    socket.on('playerJoined', handlePlayerJoined);
    socket.on('playerMoved', handlePlayerMoved);
    socket.on('playerLeft', handlePlayerLeft);

    this.events.once('shutdown', () => {
      socket.off('currentPlayers', handleCurrentPlayers);
      socket.off('playerJoined', handlePlayerJoined);
      socket.off('playerMoved', handlePlayerMoved);
      socket.off('playerLeft', handlePlayerLeft);
      for (const id of this.remotePlayers.keys()) {
        removeRemotePlayer(id);
      }
    });
  }

  update(time) {
    if (!this.player || !this.player.body) return;

    if (this.chatFocused) {
      this.player.body.setVelocity(0, 0);
      return;
    }

    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.wasd.left.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.wasd.right.isDown) vx += 1;
    if (this.cursors.up.isDown || this.wasd.up.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.wasd.down.isDown) vy += 1;

    if (vx !== 0 && vy !== 0) {
      const norm = Math.SQRT1_2;
      vx *= norm;
      vy *= norm;
    }

    this.player.body.setVelocity(vx * PLAYER_SPEED, vy * PLAYER_SPEED);
    this.playerLabel.setPosition(this.player.x, this.player.y - 22);
    this.playerFace.setPosition(this.player.x, this.player.y);

    const detectedRoom = getRoomAtPosition(this.player.x, this.player.y);
    const roomName = detectedRoom ? detectedRoom.name : 'Hallway';

    if (roomName !== this.currentRoomName) {
      this.currentRoomName = roomName;
      const onRoomChange = this.registry.get('onRoomChange');
      if (typeof onRoomChange === 'function') {
        onRoomChange(roomName);
      }
    }

    const socket = this.registry.get('socket');
    if (socket && socket.connected) {
      const movedEnough =
        Math.abs(this.player.x - this.lastSentPos.x) > 1 ||
        Math.abs(this.player.y - this.lastSentPos.y) > 1 ||
        roomName !== this.lastSentPos.room;

      if (movedEnough && time - this.lastEmitTime > 40) {
        const rx = Math.round(this.player.x);
        const ry = Math.round(this.player.y);
        socket.emit('move', { x: rx, y: ry, room: roomName });
        this.lastSentPos = { x: rx, y: ry, room: roomName };
        this.lastEmitTime = time;
      }
    }
  }
}
