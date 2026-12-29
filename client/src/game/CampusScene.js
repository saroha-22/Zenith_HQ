import Phaser from 'phaser';
import {
  MAP_COLS,
  MAP_ROWS,
  MAP_WIDTH,
  MAP_HEIGHT,
  TILE_SIZE,
  WALKABLE_RECTS,
  ROOMS,
  BLOCKS,
  DOORS,
  SPAWN_POINT,
  buildMapGrid,
  getRoomAtPosition,
} from './campusMap';
import { createCharacterSprite } from './createCharacterSprite';
import { normalizeCharacterId } from '../utils/characters';

const PLAYER_SPEED = 180;

const FLOOR_COLORS = {
  walkway: 0x334155,
  door: 0x5c4033,
  closed: 0x1f2937,
  'room:class': 0x1e3a5f,
  'room:lounge': 0x423824,
  'room:lab': 0x2e3654,
  'room:staff': 0x3b2f3f,
  'room:gaming': 0x3b2452,
  'room:study': 0x134e4a,
  'room:office': 0x1f3a3d,
  'room:computer': 0x23384a,
  'room:washroom': 0x2a2f3a,
};

const BLOCK_COLORS = {
  atrium: 0x0b1220,
  lift: 0x475569,
  stairs: 0x52525b,
};

const BLOCK_LABELS = {
  atrium: 'ATRIUM',
  lift: 'LIFT',
  stairs: 'STAIRS',
};

const SOLID_TYPES = new Set(['wall', 'closed', 'atrium', 'lift', 'stairs']);
const GLASS_ROOM_TYPES = new Set(['computer', 'office', 'lounge', 'lab']);
const ATRIUM_ROOM_TYPES = new Set(['study', 'washroom', 'gaming', 'staff']);
const ROOM_TYPE_BY_NAME = new Map(ROOMS.map((r) => [r.name, r.type]));

function getWalkableIndex(row, col) {
  for (let i = 0; i < WALKABLE_RECTS.length; i++) {
    const r = WALKABLE_RECTS[i];
    if (col >= r.x && col < r.x + r.w && row >= r.y && row < r.y + r.h) {
      return i;
    }
  }
  return -1;
}

function getWallRoom(row, col) {
  for (const room of ROOMS) {
    const [rx, ry, rw, rh] = room.rect;
    const onEdge =
      row >= ry &&
      row < ry + rh &&
      col >= rx &&
      col < rx + rw &&
      (row === ry || row === ry + rh - 1 || col === rx || col === rx + rw - 1);
    if (onEdge) return room;
  }
  return null;
}

function getWallRoomType(row, col) {
  const room = getWallRoom(row, col);
  return room && GLASS_ROOM_TYPES.has(room.type) ? 'glass' : null;
}

function getNearestWalkZone(row, col) {
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const idx = getWalkableIndex(row + dr, col + dc);
    if (idx !== -1) return idx;
  }
  return 5;
}

function isWarmAtriumWall(row, col) {
  const zone = getNearestWalkZone(row, col);
  if (zone === 2 || zone === 3) return true;
  const room = getWallRoom(row, col);
  return Boolean(room && ATRIUM_ROOM_TYPES.has(room.type));
}

export default class CampusScene extends Phaser.Scene {
  constructor() {
    super({ key: 'CampusScene' });
    this.remotePlayers = new Map();
    this.doors = [];
    this.lastEmitTime = 0;
    this.lastSentPos = { x: SPAWN_POINT.x, y: SPAWN_POINT.y, room: 'Corridor' };
    this.currentRoomName = 'Corridor';
  }

  create() {
    const grid = buildMapGrid();
    this.colliders = this.physics.add.staticGroup();

    this.drawMap(grid);
    this.drawBlocks();
    this.drawDoors();
    this.drawLabels();
    this.createLocalPlayer();
    this.setupControls();
    this.setupMultiplayer();
  }

  drawMap(grid) {
    const g = this.add.graphics().setDepth(0);

    const drawSpeckles = (x, y, row, col, light = true) => {
      const darkDot = light ? 0x64748b : 0x334155;
      const brightDot = light ? 0xe2e8f0 : 0x94a3b8;
      for (let i = 0; i < 4; i++) {
        const sx = x + 3 + ((row * 31 + col * 17 + i * 11) % 25);
        const sy = y + 3 + ((row * 13 + col * 29 + i * 19) % 25);
        g.fillStyle(i % 2 === 0 ? darkDot : brightDot, light ? 0.35 : 0.28);
        g.fillRect(sx, sy, 2, 2);
      }
    };

    for (let row = 0; row < MAP_ROWS; row++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const tileType = grid[row][col];
        if (tileType === 'void') continue;

        const x = col * TILE_SIZE;
        const y = row * TILE_SIZE;

        if (tileType === 'wall') {
          const isWallAt = (r, c) =>
            r >= 0 && r < MAP_ROWS && c >= 0 && c < MAP_COLS && grid[r][c] === 'wall';
          const isWalkAt = (r, c) =>
            r >= 0 && r < MAP_ROWS && c >= 0 && c < MAP_COLS && grid[r][c] === 'walkway';

          const wallKind = getWallRoomType(row, col);
          if (wallKind === 'glass') {
            // Glass wall with thin bronze frame (clean edges only on outer borders)
            g.fillStyle(0x93c5fd, 0.34);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            g.fillStyle(0xe0f2fe, 0.22);
            g.fillTriangle(x + 2, y + 2, x + 12, y + 2, x + 2, y + 18);
            g.fillStyle(0x7c5332, 1);
            if (!isWallAt(row - 1, col)) g.fillRect(x, y, TILE_SIZE, 3);
            if (!isWallAt(row + 1, col)) g.fillRect(x, y + TILE_SIZE - 3, TILE_SIZE, 3);
            if (!isWallAt(row, col - 1)) g.fillRect(x, y, 2.5, TILE_SIZE);
            if (!isWallAt(row, col + 1)) g.fillRect(x + TILE_SIZE - 2.5, y, 2.5, TILE_SIZE);
          } else {
            // ONE clean thin top-down wall (no stacked white/grey bands per tile)
            const warm = isWarmAtriumWall(row, col);
            const wallFill = warm ? 0xd9cdb8 : 0xe8edf2;
            const panelColor = warm ? 0x6f4e37 : 0x64748b;
            const ribColor = warm ? 0x4e3422 : 0x475569;
            const edgeColor = warm ? 0x8c7a62 : 0x94a3b8;

            g.fillStyle(wallFill, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);

            // Show ribbed panel ONLY once, on the side facing a walkway
            const ribSize = 8;
            if (isWalkAt(row + 1, col)) {
              g.fillStyle(panelColor, 1);
              g.fillRect(x, y + TILE_SIZE - ribSize, TILE_SIZE, ribSize);
              g.fillStyle(ribColor, 0.72);
              for (let rx = 4; rx < TILE_SIZE; rx += 6) {
                g.fillRect(x + rx, y + TILE_SIZE - ribSize + 1, 2, ribSize - 2);
              }
            } else if (isWalkAt(row - 1, col)) {
              g.fillStyle(panelColor, 1);
              g.fillRect(x, y, TILE_SIZE, ribSize);
              g.fillStyle(ribColor, 0.72);
              for (let rx = 4; rx < TILE_SIZE; rx += 6) {
                g.fillRect(x + rx, y + 1, 2, ribSize - 2);
              }
            } else if (isWalkAt(row, col + 1)) {
              g.fillStyle(panelColor, 1);
              g.fillRect(x + TILE_SIZE - ribSize, y, ribSize, TILE_SIZE);
              g.fillStyle(ribColor, 0.72);
              for (let ry = 4; ry < TILE_SIZE; ry += 6) {
                g.fillRect(x + TILE_SIZE - ribSize + 1, y + ry, ribSize - 2, 2);
              }
            } else if (isWalkAt(row, col - 1)) {
              g.fillStyle(panelColor, 1);
              g.fillRect(x, y, ribSize, TILE_SIZE);
              g.fillStyle(ribColor, 0.72);
              for (let ry = 4; ry < TILE_SIZE; ry += 6) {
                g.fillRect(x + 1, y + ry, ribSize - 2, 2);
              }
            }

            // Thin crisp outer outline only where wall touches non-wall (merges adjacent walls)
            g.lineStyle(1, edgeColor, 0.65);
            if (!isWallAt(row - 1, col)) g.lineBetween(x, y + 0.5, x + TILE_SIZE, y + 0.5);
            if (!isWallAt(row + 1, col)) g.lineBetween(x, y + TILE_SIZE - 0.5, x + TILE_SIZE, y + TILE_SIZE - 0.5);
            if (!isWallAt(row, col - 1)) g.lineBetween(x + 0.5, y, x + 0.5, y + TILE_SIZE);
            if (!isWallAt(row, col + 1)) g.lineBetween(x + TILE_SIZE - 0.5, y, x + TILE_SIZE - 0.5, y + TILE_SIZE);
          }
        } else if (BLOCK_COLORS[tileType] !== undefined) {
          g.fillStyle(BLOCK_COLORS[tileType], 1);
          g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          g.lineStyle(1, 0x334155, 0.45);
          g.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
        } else if (tileType === 'walkway') {
          const zone = getWalkableIndex(row, col);
          if (zone === 5) {
            // Index 5 (bottom): large plain square tiles on light speckled grey granite
            const alt = (Math.floor(row / 2) + Math.floor(col / 2)) % 2 === 0;
            g.fillStyle(alt ? 0xa3adb8 : 0x9aa4b0, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            drawSpeckles(x, y, row, col, true);
            g.lineStyle(1, 0x64748b, 0.3);
            if (row % 2 === 0) g.lineBetween(x, y, x + TILE_SIZE, y);
            if (col % 2 === 0) g.lineBetween(x, y, x, y + TILE_SIZE);
          } else if (zone === 4 || zone === 0) {
            // Index 4 & 0: horizontal light stripes on speckled grey granite
            g.fillStyle(0x9aa4b0, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            if (row % 2 === 0) {
              g.fillStyle(0xc5cdd6, 0.65);
              g.fillRect(x, y + 10, TILE_SIZE, 10);
            }
            drawSpeckles(x, y, row, col, true);
            g.lineStyle(1, 0x64748b, 0.18);
            g.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
          } else if (zone === 3 || zone === 2) {
            // Index 3 & 2: darker granite floor with horizontal beige stripes
            g.fillStyle(0x525b66, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            if (row % 2 === 0) {
              g.fillStyle(0xcabca0, 0.55);
              g.fillRect(x, y + 10, TILE_SIZE, 9);
            }
            drawSpeckles(x, y, row, col, false);
            g.lineStyle(1, 0x1e293b, 0.22);
            g.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
          } else if (zone === 1) {
            // Index 1 (lift area): black diamond lattice on light speckled grey granite
            g.fillStyle(0xb0b8c1, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            drawSpeckles(x, y, row, col, true);
            g.lineStyle(1.4, 0x0f172a, 0.72);
            g.lineBetween(x + 16, y, x + 32, y + 16);
            g.lineBetween(x + 32, y + 16, x + 16, y + 32);
            g.lineBetween(x + 16, y + 32, x, y + 16);
            g.lineBetween(x, y + 16, x + 16, y);
          } else {
            g.fillStyle(0x9aa4b0, 1);
            g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            drawSpeckles(x, y, row, col, true);
          }
        } else {
          const fill = FLOOR_COLORS[tileType] ?? 0x263244;
          g.fillStyle(fill, 1);
          g.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          g.lineStyle(1, 0xffffff, 0.04);
          g.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
        }

        if (SOLID_TYPES.has(tileType)) {
          const box = this.add.rectangle(
            x + TILE_SIZE / 2,
            y + TILE_SIZE / 2,
            TILE_SIZE,
            TILE_SIZE,
            0x000000,
            0,
          );
          this.colliders.add(box);
        }
      }
    }

    // Subtle spawn marker on bottom walkway
    const marker = this.add.graphics().setDepth(1);
    marker.lineStyle(2, 0x38bdf8, 0.75);
    marker.strokeCircle(SPAWN_POINT.x, SPAWN_POINT.y, 14);
  }

  drawBlocks() {
    for (const block of BLOCKS) {
      const cx = (block.x + block.w / 2) * TILE_SIZE;
      const cy = (block.y + block.h / 2) * TILE_SIZE;
      const w = block.w * TILE_SIZE;
      const h = block.h * TILE_SIZE;

      const outline = this.add.graphics().setDepth(1);
      outline.lineStyle(2, block.type === 'atrium' ? 0x334155 : 0x94a3b8, 0.7);
      outline.strokeRect(block.x * TILE_SIZE + 2, block.y * TILE_SIZE + 2, w - 4, h - 4);

      if (w >= 48 || h >= 48) {
        this.add
          .text(cx, cy, BLOCK_LABELS[block.type] || block.type.toUpperCase(), {
            fontFamily: 'Inter, Segoe UI, sans-serif',
            fontSize: block.type === 'atrium' ? '15px' : '11px',
            fontStyle: 'bold',
            color: '#cbd5e1',
            stroke: '#0f172a',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(2);
      }
    }
  }

  drawDoors() {
    this.doors = [];
    for (const door of DOORS) {
      const roomType = ROOM_TYPE_BY_NAME.get(door.roomName);
      const isGlassDoor = GLASS_ROOM_TYPES.has(roomType);
      const isWhiteDoor = roomType === 'class';
      const w = door.widthPx - 12;
      const h = door.heightPx - 2;
      const handleX = door.side === 'left' ? w / 2 - 4 : -w / 2 + 4;

      const leaf = this.add.container(door.cx, door.cy).setDepth(5);
      const dg = this.add.graphics();

      if (isGlassDoor) {
        // Labs, office, and lounge: glass door with bronze frame & metal handle
        dg.fillStyle(0x93c5fd, 0.45);
        dg.fillRect(-w / 2, -h / 2, w, h);
        dg.fillStyle(0xe0f2fe, 0.35);
        dg.fillRect(-w / 2 + 2, -h / 2 + 3, Math.max(3, w / 2 - 2), h - 6);
        dg.lineStyle(2, 0x7c5332, 1);
        dg.strokeRect(-w / 2, -h / 2, w, h);
      } else if (isWhiteDoor) {
        // Classroom, LeCun, Bengio, Hinton: clean white door
        dg.fillStyle(0xf8fafc, 1);
        dg.fillRect(-w / 2, -h / 2, w, h);
        dg.lineStyle(2, 0xcbd5e1, 1);
        dg.strokeRect(-w / 2, -h / 2, w, h);
        dg.lineStyle(1, 0xe2e8f0, 0.9);
        dg.strokeRect(-w / 2 + 3, -h / 2 + 4, w - 6, h - 8);
      } else {
        // Pods & other rooms: grey-taupe, white frame, tall narrow glass window
        dg.fillStyle(0x8e867c, 1);
        dg.fillRect(-w / 2, -h / 2, w, h);
        dg.lineStyle(2.5, 0xf8fafc, 1);
        dg.strokeRect(-w / 2, -h / 2, w, h);
        // Tall narrow glass window
        const winW = Math.max(4, Math.min(6, w - 10));
        dg.fillStyle(0xbae6fd, 0.85);
        dg.fillRect(-winW / 2, -h / 2 + 7, winW, h - 18);
        dg.lineStyle(1, 0x475569, 0.65);
        dg.strokeRect(-winW / 2, -h / 2 + 7, winW, h - 18);
      }

      // Metal handle on every door
      dg.fillStyle(0xe2e8f0, 1);
      dg.fillCircle(handleX, 0, 2.3);
      dg.lineStyle(0.8, 0x334155, 0.9);
      dg.strokeCircle(handleX, 0, 2.3);

      leaf.add(dg);

      this.doors.push({
        cx: door.cx,
        cy: door.cy,
        heightPx: door.heightPx,
        side: door.side,
        leaf,
        open: 0,
        triggerDist: 64,
      });
    }
  }

  updateDoors(dt) {
    for (const door of this.doors) {
      let someoneNear = false;
      if (this.player) {
        if (Math.hypot(this.player.x - door.cx, this.player.y - door.cy) < door.triggerDist) {
          someoneNear = true;
        }
      }
      if (!someoneNear) {
        for (const remote of this.remotePlayers.values()) {
          if (Math.hypot(remote.x - door.cx, remote.y - door.cy) < door.triggerDist) {
            someoneNear = true;
            break;
          }
        }
      }

      const target = someoneNear ? 1 : 0;
      door.open += (target - door.open) * Math.min(1, dt * 8);
      if (Math.abs(target - door.open) < 0.01) door.open = target;

      // Slide vertically along the wall so doorways open smoothly and never trap anyone
      const shiftY = -door.open * (door.heightPx - 6);
      door.leaf.y = door.cy + shiftY;
      door.leaf.setAlpha(1 - door.open * 0.45);
    }
  }

  drawLabels() {
    for (const room of ROOMS) {
      const labelText = room.isClosed
        ? `${room.name}\n(Closed)`
        : room.isStudyRoom
          ? `${room.name}\n[Study]`
          : room.name;

      this.add
        .text(room.labelPos.x, room.labelPos.y, labelText, {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: room.isClosed ? '#94a3b8' : room.isStudyRoom ? '#99f6e4' : '#f8fafc',
          stroke: '#0f172a',
          strokeThickness: 3,
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(2);
    }
  }

  createLocalPlayer() {
    const playerName = this.registry.get('playerName') || 'Student';
    const auth = this.registry.get('socket')?.auth || {};
    const charId = normalizeCharacterId(auth.characterId || auth.face);
    const outfitColor = auth.color || '#38bdf8';

    this.player = this.add
      .circle(SPAWN_POINT.x, SPAWN_POINT.y, 11, 0x38bdf8)
      .setAlpha(0)
      .setDepth(10);

    this.playerChar = createCharacterSprite(
      this,
      SPAWN_POINT.x,
      SPAWN_POINT.y,
      charId,
      outfitColor,
      10,
    );

    this.physics.add.existing(this.player);
    this.player.body.setCircle(11);
    this.player.body.setCollideWorldBounds(true);

    this.playerLabel = this.add
      .text(SPAWN_POINT.x, SPAWN_POINT.y - 35, playerName, {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(11);

    this.physics.add.collider(this.player, this.colliders);

    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.setZoom(1.15);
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

    this.chatFocused = false;
    this.joystickVec = { x: 0, y: 0 };
    const handleChatFocus = (event) => {
      const focused = Boolean(event?.detail);
      this.chatFocused = focused;
      this.input.keyboard.enabled = !focused;
      if (focused) {
        this.input.keyboard.resetKeys();
        this.joystickVec = { x: 0, y: 0 };
        if (this.player?.body) this.player.body.setVelocity(0, 0);
      }
    };
    const handleJoystick = (event) => {
      const d = event?.detail;
      if (!d) {
        this.joystickVec = { x: 0, y: 0 };
        return;
      }
      this.joystickVec = {
        x: typeof d.x === 'number' ? d.x : 0,
        y: typeof d.y === 'number' ? d.y : 0,
      };
    };
    window.addEventListener('zenith:chat-focus', handleChatFocus);
    window.addEventListener('zenith:joystick', handleJoystick);

    this.input.on('pointerdown', () => {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      this.chatFocused = false;
      this.input.keyboard.enabled = true;
    });

    this.events.once('shutdown', () => {
      window.removeEventListener('zenith:chat-focus', handleChatFocus);
      window.removeEventListener('zenith:joystick', handleJoystick);
      this.input.keyboard.enabled = true;
    });
  }

  setupMultiplayer() {
    const socket = this.registry.get('socket');
    if (!socket) return;

    const addRemotePlayer = (p) => {
      if (!p || p.id === socket.id || this.remotePlayers.has(p.id)) return;

      const char = createCharacterSprite(
        this,
        p.x,
        p.y,
        p.characterId || p.face,
        p.color || '#34d399',
        8,
      );

      const label = this.add
        .text(p.x, p.y - 35, p.name || 'Student', {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#f8fafc',
          stroke: '#0f172a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(9);

      this.remotePlayers.set(p.id, {
        char,
        label,
        x: p.x,
        y: p.y,
        dirX: 1,
        lastMoveTime: 0,
      });
    };

    const removeRemotePlayer = (id) => {
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      remote.char.destroy();
      remote.label.destroy();
      this.remotePlayers.delete(id);
    };

    const handleCurrentPlayers = (list) => {
      if (!Array.isArray(list)) return;
      for (const p of list) {
        if (p.id !== socket.id) {
          addRemotePlayer(p);
        }
      }
    };

    const handlePlayerJoined = (p) => addRemotePlayer(p);

    const handlePlayerMoved = ({ id, x, y }) => {
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      const dx = x - remote.x;
      const dy = y - remote.y;
      if (Math.abs(dx) > 0.2) remote.dirX = dx < 0 ? -1 : 1;
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        remote.lastMoveTime = this.time.now;
      }
      remote.x = x;
      remote.y = y;
      remote.char.setPosition(x, y);
      remote.label.setPosition(x, y - 35);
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

  update(time, delta) {
    if (!this.player || !this.player.body) return;
    const dt = Math.min(0.05, (delta || 16) / 1000);

    for (const remote of this.remotePlayers.values()) {
      const remoteMoving = time - remote.lastMoveTime < 160;
      remote.char.update(remoteMoving, remote.dirX, dt);
    }

    this.updateDoors(dt);

    if (this.chatFocused) {
      this.player.body.setVelocity(0, 0);
      this.playerChar?.update(false, 0, dt);
      return;
    }

    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.wasd.left.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.wasd.right.isDown) vx += 1;
    if (this.cursors.up.isDown || this.wasd.up.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.wasd.down.isDown) vy += 1;

    if (vx === 0 && vy === 0 && this.joystickVec) {
      vx = this.joystickVec.x;
      vy = this.joystickVec.y;
    }

    const isMoving = Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05;
    const mag = Math.hypot(vx, vy);
    if (mag > 1) {
      vx /= mag;
      vy /= mag;
    }

    this.player.body.setVelocity(vx * PLAYER_SPEED, vy * PLAYER_SPEED);
    this.playerChar?.setPosition(this.player.x, this.player.y);
    this.playerChar?.update(isMoving, vx, dt);
    this.playerLabel.setPosition(this.player.x, this.player.y - 35);

    const detectedRoom = getRoomAtPosition(this.player.x, this.player.y);
    const roomName = detectedRoom ? detectedRoom.name : 'Corridor';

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
