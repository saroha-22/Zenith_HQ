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
  BENCHES,
  SPAWN_POINT,
  buildMapGrid,
  getRoomAtPosition,
} from './campusMap';
import { createCharacterSprite } from './createCharacterSprite';
import { createAnoopSprite } from './createAnoopSprite';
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
    this.drawLandmarks();
    this.drawLoungeInterior();
    this.drawDoors();
    this.drawLabels();
    this.localHealth = 10;
    this.localDead = false;
    this.lastHudKey = '';
    this.anoopBot = null;

    const emitHud = () => {
      const key = `${this.localHealth}:${this.localDead ? 1 : 0}:${this.currentRoomName === 'Zenith Office' ? 1 : 0}`;
      if (key === this.lastHudKey) return;
      this.lastHudKey = key;
      window.dispatchEvent(
        new CustomEvent('zenith:player-status', {
          detail: {
            health: this.localHealth,
            maxHealth: 10,
            isDead: this.localDead,
            inOffice: this.currentRoomName === 'Zenith Office',
          },
        }),
      );
    };
    this.emitHud = emitHud;

    const handleRespawnClick = () => {
      const sock = this.registry.get('socket');
      if (sock?.connected) sock.emit('player:respawn');
    };
    window.addEventListener('zenith:respawn', handleRespawnClick);
    this.events.once('shutdown', () => {
      window.removeEventListener('zenith:respawn', handleRespawnClick);
      window.dispatchEvent(
        new CustomEvent('zenith:player-status', {
          detail: { health: 10, maxHealth: 10, isDead: false, inOffice: false },
        }),
      );
    });

    const officeRoom = ROOMS.find((r) => r.name === 'Zenith Office');
    if (officeRoom) {
      const [ox, oy, ow, oh] = officeRoom.rect;
      const startX = (ox + ow / 2) * TILE_SIZE;
      const startY = (oy + oh / 2) * TILE_SIZE;
      this.anoopBot = createAnoopSprite(this, startX, startY);
    }

    this.events.once('shutdown', () => {
      this.anoopBot?.destroy();
      this.anoopBot = null;
    });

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
    this.atriumPool = null;
    this.poolShimmer = null;

    for (const block of BLOCKS) {
      if (block.type === 'atrium') {
        this.drawAtrium(block);
        continue;
      }
      if (block.type === 'lift') {
        this.drawLiftBlock(block);
        continue;
      }
      if (block.type === 'stairs') {
        this.drawStairsBlock(block);
        continue;
      }

      const cx = (block.x + block.w / 2) * TILE_SIZE;
      const cy = (block.y + block.h / 2) * TILE_SIZE;
      const w = block.w * TILE_SIZE;
      const h = block.h * TILE_SIZE;

      const outline = this.add.graphics().setDepth(1);
      outline.lineStyle(2, 0x94a3b8, 0.7);
      outline.strokeRect(block.x * TILE_SIZE + 2, block.y * TILE_SIZE + 2, w - 4, h - 4);

      if (w >= 48 || h >= 48) {
        this.add
          .text(cx, cy, BLOCK_LABELS[block.type] || block.type.toUpperCase(), {
            fontFamily: 'Inter, Segoe UI, sans-serif',
            fontSize: '11px',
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

  drawLiftBlock(block) {
    const lx = block.x * TILE_SIZE;
    const ly = block.y * TILE_SIZE;
    const lw = block.w * TILE_SIZE;
    const lh = block.h * TILE_SIZE;
    const g = this.add.graphics().setDepth(2);

    // Dark grey ribbed panelling around the lift block
    g.fillStyle(0x374151, 1);
    g.fillRect(lx, ly, lw, lh);
    g.fillStyle(0x1f2937, 0.75);
    for (let rx = 4; rx < lw; rx += 7) {
      g.fillRect(lx + rx, ly + 2, 2, lh - 4);
    }

    // Speckled grey stone frame
    const fx = lx + 10;
    const fy = ly + 8;
    const fw = lw - 20;
    const fh = lh - 16;
    g.fillStyle(0x94a3b8, 1);
    g.fillRect(fx, fy, fw, fh);
    for (let i = 0; i < 12; i++) {
      g.fillStyle(i % 2 === 0 ? 0x475569 : 0xe2e8f0, 0.4);
      g.fillRect(fx + 4 + ((i * 19) % (fw - 8)), fy + 4 + ((i * 13) % (fh - 8)), 2, 2);
    }

    // Brushed steel double doors
    const dx = fx + 6;
    const dy = fy + 6;
    const dw = fw - 12;
    const dh = fh - 12;
    const midX = dx + dw / 2;
    g.fillStyle(0xcbd5e1, 1);
    g.fillRect(dx, dy, dw, dh);
    g.fillStyle(0xe2e8f0, 0.6);
    g.fillRect(dx + 2, dy + 2, dw / 2 - 4, dh - 4);
    g.fillStyle(0x94a3b8, 0.35);
    g.fillRect(midX + 2, dy + 2, dw / 2 - 4, dh - 4);
    // Center seam
    g.lineStyle(2, 0x334155, 0.9);
    g.lineBetween(midX, dy, midX, dy + dh);
    g.lineStyle(1, 0x475569, 0.7);
    g.strokeRect(dx, dy, dw, dh);

    // Small call button beside the door
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(lx + lw - 9, ly + lh / 2 - 5, 5, 10, 1);
    g.fillStyle(0xfbbf24, 0.95);
    g.fillCircle(lx + lw - 6.5, ly + lh / 2 - 1.5, 1.2);
    g.fillStyle(0x38bdf8, 0.95);
    g.fillCircle(lx + lw - 6.5, ly + lh / 2 + 2, 1.2);

    this.add
      .text(lx + lw / 2, ly + lh / 2, 'LIFT', {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#0f172a',
        strokeThickness: 2.5,
      })
      .setOrigin(0.5)
      .setDepth(3);
  }

  drawStairsBlock(block) {
    const sx = block.x * TILE_SIZE;
    const sy = block.y * TILE_SIZE;
    const sw = block.w * TILE_SIZE;
    const sh = block.h * TILE_SIZE;
    const g = this.add.graphics().setDepth(2);

    // Outer frame
    g.fillStyle(0x111827, 1);
    g.fillRect(sx, sy, sw, sh);

    // Black steps with grey edges
    const stepH = 12;
    for (let y = sy + 2; y < sy + sh - 4; y += stepH) {
      g.fillStyle(0x1f2937, 1);
      g.fillRect(sx + 2, y, sw - 4, stepH - 2);
      g.fillStyle(0x9ca3af, 0.85);
      g.fillRect(sx + 2, y, sw - 4, 2);
    }

    // Black handrail along center (or side on narrow stairs)
    const railX = sw >= 48 ? sx + sw / 2 : sx + 5;
    g.lineStyle(3, 0x030712, 0.95);
    g.lineBetween(railX, sy + 4, railX, sy + sh - 4);
    g.lineStyle(1, 0x6b7280, 0.55);
    g.lineBetween(railX - 1, sy + 4, railX - 1, sy + sh - 4);

    g.lineStyle(1.5, 0x475569, 0.85);
    g.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
  }

  drawLandmarks() {
    const g = this.add.graphics().setDepth(2);

    // 1. Floor between the two top lifts: light grey granite + black diamond lattice + thin black top border
    const betX = 19 * TILE_SIZE;
    const betY = 23 * TILE_SIZE;
    const betW = 2 * TILE_SIZE;
    const betH = 2 * TILE_SIZE;
    g.fillStyle(0xb0b8c1, 1);
    g.fillRect(betX, betY, betW, betH);
    g.lineStyle(1.4, 0x0f172a, 0.72);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const tx = betX + c * TILE_SIZE;
        const ty = betY + r * TILE_SIZE;
        g.lineBetween(tx + 16, ty, tx + 32, ty + 16);
        g.lineBetween(tx + 32, ty + 16, tx + 16, ty + 32);
        g.lineBetween(tx + 16, ty + 32, tx, ty + 16);
        g.lineBetween(tx, ty + 16, tx + 16, ty);
      }
    }
    // Thin black border where the top passage starts (row 17, y = 544)
    g.lineStyle(2.5, 0x0f172a, 0.9);
    g.lineBetween(16 * TILE_SIZE, 17 * TILE_SIZE + 1, 23 * TILE_SIZE, 17 * TILE_SIZE + 1);

    // 2. Red double doors with narrow black windows (scenery only)
    const drawRedDoubleDoor = (cx, cy, vertical = false) => {
      const dw = vertical ? 12 : 44;
      const dh = vertical ? 44 : 12;
      g.fillStyle(0x991b1b, 1);
      g.fillRect(cx - dw / 2, cy - dh / 2, dw, dh);
      g.lineStyle(1.5, 0x450a0a, 1);
      g.strokeRect(cx - dw / 2, cy - dh / 2, dw, dh);
      if (vertical) {
        g.lineBetween(cx - dw / 2, cy, cx + dw / 2, cy);
        g.fillStyle(0x0f172a, 0.9);
        g.fillRect(cx - 2, cy - 14, 4, 9);
        g.fillRect(cx - 2, cy + 5, 4, 9);
      } else {
        g.lineBetween(cx, cy - dh / 2, cx, cy + dh / 2);
        g.fillStyle(0x0f172a, 0.9);
        g.fillRect(cx - 14, cy - 2, 9, 4);
        g.fillRect(cx + 5, cy - 2, 9, 4);
      }
    };
    // Beside the bottom lift (shifted -5 from row 95 to 90)
    drawRedDoubleDoor(7 * TILE_SIZE + 8, 90 * TILE_SIZE, true);
    // Beside the left lift near Gaming Room
    drawRedDoubleDoor(15 * TILE_SIZE + 22, 24 * TILE_SIZE, true);

    // 3. White louvred cupboard doors near the lift area (tucked on back wall)
    const cupX = 19 * TILE_SIZE + 6;
    const cupY = 21 * TILE_SIZE + 8;
    const cupW = 52;
    const cupH = 16;
    g.fillStyle(0xf8fafc, 1);
    g.fillRect(cupX, cupY, cupW, cupH);
    g.lineStyle(1.2, 0x94a3b8, 1);
    g.strokeRect(cupX, cupY, cupW, cupH);
    g.lineBetween(cupX + cupW / 2, cupY, cupX + cupW / 2, cupY + cupH);
    for (let ly = cupY + 4; ly < cupY + cupH - 2; ly += 3) {
      g.lineStyle(1, 0xcbd5e1, 0.9);
      g.lineBetween(cupX + 4, ly, cupX + cupW / 2 - 4, ly);
      g.lineBetween(cupX + cupW / 2 + 4, ly, cupX + cupW - 4, ly);
    }

    // 4. Top end of top passage: navy & white checkered backdrop + "Zenith Premier League"
    const bdX = 16 * TILE_SIZE + 16;
    const bdY = 6;
    const bdW = 7 * TILE_SIZE - 32;
    const bdH = 34;
    const sq = 16;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < Math.ceil(bdW / sq); c++) {
        const w = Math.min(sq, bdW - c * sq);
        const h = Math.min(sq, bdH - r * sq);
        g.fillStyle((r + c) % 2 === 0 ? 0x1e3a8a : 0xf8fafc, 1);
        g.fillRect(bdX + c * sq, bdY + r * sq, w, h);
      }
    }
    g.lineStyle(2, 0x0f172a, 0.85);
    g.strokeRect(bdX, bdY, bdW, bdH);
    this.add
      .text(bdX + bdW / 2, bdY + bdH / 2, 'Zenith Premier League', {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f8fafc',
        backgroundColor: 'rgba(15, 23, 42, 0.82)',
        padding: { x: 8, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(3);

    // 5. Two stacked 3-cube purple display stands at the atrium end of the walkway
    // between the labs and classrooms (wide open gap in the center for easy walking)
    const drawCubeStand = (cx, baseY) => {
      const w = 36;
      const topH = 22;
      const faceH = 12;

      // Ground shadow under bottom cube
      g.fillStyle(0x0f172a, 0.3);
      g.fillRoundedRect(cx - w / 2 + 2, baseY - 2, w, 10, 2);

      // Helper for one slightly-raised top-down cube level
      const drawCube = (yTop, topColor, frontColor, sideColor) => {
        g.fillStyle(frontColor, 1);
        g.fillRect(cx - w / 2, yTop + topH, w, faceH);
        g.fillStyle(sideColor, 0.55);
        g.fillRect(cx + w / 2 - 6, yTop + topH, 6, faceH);
        g.fillStyle(topColor, 1);
        g.fillRect(cx - w / 2, yTop, w, topH);
        g.lineStyle(1, 0x2e1065, 0.75);
        g.strokeRect(cx - w / 2, yTop, w, topH);
        g.strokeRect(cx - w / 2, yTop + topH, w, faceH);
      };

      // Bottom cube (white panel + simple chip/circuit icon)
      const y3 = baseY - (topH + faceH);
      drawCube(y3, 0x6d28d9, 0x4c1d95, 0x3b0764);
      g.fillStyle(0xf8fafc, 1);
      g.fillRect(cx - 12, y3 + topH + 2, 24, faceH - 4);
      g.fillStyle(0x5b21b6, 1);
      g.fillRect(cx - 3, y3 + topH + 3.5, 6, 5);
      g.lineStyle(1, 0x7c3aed, 1);
      g.lineBetween(cx - 7, y3 + topH + 6, cx + 7, y3 + topH + 6);

      // Middle cube (white panel + simple node/star icon)
      const y2 = y3 - (faceH + 4);
      drawCube(y2, 0x7c3aed, 0x5b21b6, 0x4c1d95);
      g.fillStyle(0xf8fafc, 1);
      g.fillRect(cx - 12, y2 + topH + 2, 24, faceH - 4);
      g.lineStyle(1, 0x6d28d9, 0.9);
      g.lineBetween(cx - 5, y2 + topH + 6, cx, y2 + topH + 3.5);
      g.lineBetween(cx, y2 + topH + 3.5, cx + 5, y2 + topH + 6);
      g.fillStyle(0x7c3aed, 1);
      g.fillCircle(cx - 5, y2 + topH + 6, 1.4);
      g.fillCircle(cx, y2 + topH + 3.5, 1.4);
      g.fillCircle(cx + 5, y2 + topH + 6, 1.4);

      // Top cube ("Zenith School of AI")
      const y1 = y2 - (faceH + 4);
      drawCube(y1, 0x8b5cf6, 0x6d28d9, 0x5b21b6);
      this.add
        .text(cx, y1 + topH / 2, 'Zenith\nSchool of AI', {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: '7px',
          fontStyle: 'bold',
          color: '#ffffff',
          align: 'center',
          lineSpacing: 1,
        })
        .setOrigin(0.5)
        .setDepth(4);

      // Solid collider box on the bottom footprint only (leaves wide center path clear)
      const box = this.add.rectangle(cx, baseY - 12, w, 24, 0x000000, 0);
      this.colliders.add(box);
    };

    drawCubeStand(17 * TILE_SIZE + 22, 59 * TILE_SIZE + 14);
    drawCubeStand(24 * TILE_SIZE - 22, 59 * TILE_SIZE + 14);

    // 6. Water cooler & green dustbin near Pods 1-3 (well clear of pod doors)
    const wcX = 27 * TILE_SIZE + 12;
    const wcY = 26 * TILE_SIZE + 14;
    g.fillStyle(0xe2e8f0, 1);
    g.fillRoundedRect(wcX - 8, wcY - 8, 16, 16, 3);
    g.fillStyle(0x38bdf8, 0.85);
    g.fillCircle(wcX, wcY, 5);
    g.lineStyle(1, 0x475569, 0.9);
    g.strokeRoundedRect(wcX - 8, wcY - 8, 16, 16, 3);
    // Green dustbin
    const binX = wcX;
    const binY = wcY + 20;
    g.fillStyle(0x16a34a, 1);
    g.fillCircle(binX, binY, 6.5);
    g.lineStyle(1.5, 0x14532d, 1);
    g.strokeCircle(binX, binY, 6.5);
    g.fillStyle(0x052e16, 0.8);
    g.fillRect(binX - 3, binY - 1, 6, 2);

    // 7. Small wooden ledge between Pod 2 & Pod 3 doors near Stairs 2
    const ledgeX = 27 * TILE_SIZE + 22;
    const ledgeY = 36 * TILE_SIZE + 4;
    g.fillStyle(0x0f172a, 0.25);
    g.fillRect(ledgeX + 1, ledgeY + 2, 10, 44);
    g.fillStyle(0x92400e, 1);
    g.fillRect(ledgeX, ledgeY, 10, 44);
    g.lineStyle(1.2, 0x451a03, 1);
    g.strokeRect(ledgeX, ledgeY, 10, 44);

    // 8. Bottom walkway: plain lettering "Zenith School of AI" on the wall (shifted -5 from row 91 to 86)
    this.add
      .text(12 * TILE_SIZE, 86 * TILE_SIZE + 16, 'Zenith School of AI', {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(3);

    // 9. Small red-orange wall decorations near classroom doors (scenery only)
    const drawWallDecor = (dx, dy) => {
      g.fillStyle(0xea580c, 1);
      g.fillRoundedRect(dx - 5, dy - 7, 10, 14, 2);
      g.fillStyle(0xf97316, 1);
      g.fillRect(dx - 3, dy - 5, 6, 4);
      g.fillStyle(0xfed7aa, 0.85);
      g.fillRect(dx - 3, dy + 1, 6, 4);
      g.lineStyle(1, 0x7c2d12, 0.8);
      g.strokeRoundedRect(dx - 5, dy - 7, 10, 14, 2);
    };
    drawWallDecor(15 * TILE_SIZE + 26, 4 * TILE_SIZE + 12); // near Bengio door
    drawWallDecor(15 * TILE_SIZE + 26, 12 * TILE_SIZE + 12); // near Hinton door
    drawWallDecor(24 * TILE_SIZE + 6, 61 * TILE_SIZE + 10); // near LeCun door (shifted -5)
    drawWallDecor(24 * TILE_SIZE + 6, 76 * TILE_SIZE + 10); // near Classroom door (shifted -5)

    // 10. Small white counter with navy panels near Stairs 2 (middle crossing)
    const cntX = 38 * TILE_SIZE + 4;
    const cntY = 56 * TILE_SIZE + 6;
    const cntW = 36;
    const cntH = 22;
    g.fillStyle(0x0f172a, 0.25);
    g.fillRect(cntX + 2, cntY + 3, cntW, cntH);
    g.fillStyle(0x1e3a8a, 1);
    g.fillRect(cntX, cntY + 6, cntW, cntH - 6);
    g.fillStyle(0xf8fafc, 1);
    g.fillRect(cntX - 1, cntY, cntW + 2, 10);
    g.lineStyle(1, 0x0f172a, 0.45);
    g.strokeRect(cntX - 1, cntY, cntW + 2, 10);
    g.strokeRect(cntX, cntY + 6, cntW, cntH - 6);
    g.lineStyle(1, 0x3b82f6, 0.55);
    g.lineBetween(cntX + cntW / 2, cntY + 11, cntX + cntW / 2, cntY + cntH - 2);

    // 11. Built-in concrete slab benches around the atrium (both sides, clear of doors & paths)
    for (const bench of BENCHES) {
      const bx = bench.x - bench.w / 2;
      const by = bench.y - bench.h / 2;
      g.fillStyle(0x0f172a, 0.25);
      g.fillRect(bx + 1, by + 2, bench.w, bench.h);
      g.fillStyle(0x64748b, 1);
      g.fillRect(bx, by, bench.w, bench.h);
      g.fillStyle(0x94a3b8, 1);
      g.fillRect(bx + 2, by + 2, bench.w - 4, bench.h - 4);
      g.lineStyle(1, 0x334155, 0.6);
      g.strokeRect(bx, by, bench.w, bench.h);
      g.fillStyle(0x475569, 0.45);
      g.fillRect(bx + 4, by + 14, 2, 2);
      g.fillRect(bx + 8, by + 44, 2, 2);
    }

    // 12. Top passage: green dustbin by glass wall, small blue pennants, "New Ideas Are Born Here" on Lounge glass
    const topBinX = 22 * TILE_SIZE + 14;
    const topBinY = 10 * TILE_SIZE + 16;
    g.fillStyle(0x16a34a, 1);
    g.fillCircle(topBinX, topBinY, 6.5);
    g.lineStyle(1.5, 0x14532d, 1);
    g.strokeCircle(topBinX, topBinY, 6.5);
    g.fillStyle(0x052e16, 0.8);
    g.fillRect(topBinX - 3, topBinY - 1, 6, 2);

    // Small blue pennants strung across top passage
    const penY = 3 * TILE_SIZE + 10;
    g.lineStyle(1, 0x1e293b, 0.55);
    g.lineBetween(16 * TILE_SIZE + 10, penY, 23 * TILE_SIZE - 10, penY);
    for (let px = 16 * TILE_SIZE + 22; px < 23 * TILE_SIZE - 20; px += 22) {
      g.fillStyle((px / 22) % 2 < 1 ? 0x2563eb : 0x38bdf8, 0.9);
      g.fillTriangle(px, penY, px + 14, penY, px + 7, penY + 12);
    }

    // "New Ideas Are Born Here" on the Lounge glass wall
    this.add
      .text(23 * TILE_SIZE + 16, 3.5 * TILE_SIZE, 'New Ideas Are\nBorn Here', {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#e0f2fe',
        stroke: '#0f172a',
        strokeThickness: 2.5,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(3);

    // 13. Small red fire alarm boxes mounted visually on walkway walls
    const drawFireAlarm = (fx, fy) => {
      g.fillStyle(0xdc2626, 1);
      g.fillRect(fx - 3.5, fy - 4.5, 7, 9);
      g.lineStyle(1, 0x7f1d1d, 1);
      g.strokeRect(fx - 3.5, fy - 4.5, 7, 9);
      g.fillStyle(0xf8fafc, 1);
      g.fillRect(fx - 2, fy - 2.5, 4, 3);
    };
    drawFireAlarm(16 * TILE_SIZE + 4, 9 * TILE_SIZE); // top passage
    drawFireAlarm(22 * TILE_SIZE + 28, 22 * TILE_SIZE + 16); // lift area
    drawFireAlarm(36 * TILE_SIZE, 55 * TILE_SIZE + 16); // middle crossing
    drawFireAlarm(16 * TILE_SIZE + 4, 87 * TILE_SIZE + 14); // bottom walkway (shifted -5)
  }

  drawLoungeInterior() {
    // Lounge interior: cols 24..31 (x=768..1024, w=256), rows 1..3 (y=32..128, h=96)
    // Door enters on the left at y=32..96 -> keep a clear >1-tile path across y=56..94
    const lx = 24 * TILE_SIZE;
    const ly = 1 * TILE_SIZE;
    const lw = 8 * TILE_SIZE;
    const lh = 3 * TILE_SIZE;
    const g = this.add.graphics().setDepth(1);

    // 1. Dark patterned carpet across the entire interior
    g.fillStyle(0x1f2430, 1);
    g.fillRect(lx, ly, lw, lh);
    g.lineStyle(1, 0x334155, 0.38);
    for (let cx = lx; cx < lx + lw; cx += 16) {
      g.lineBetween(cx, ly, cx, ly + lh);
    }
    for (let cy = ly; cy < ly + lh; cy += 16) {
      g.lineBetween(lx, cy, lx + lw, cy);
    }
    g.fillStyle(0x475569, 0.22);
    for (let cy = ly + 8; cy < ly + lh; cy += 16) {
      for (let cx = lx + 8; cx < lx + lw; cx += 16) {
        g.fillRect(cx - 1.5, cy - 1.5, 3, 3);
      }
    }

    // 2. Stepped wooden seating along the north long wall with warm yellow LED light strips
    const seatX = lx + 46;
    const seatW = 148;
    // Upper tier
    g.fillStyle(0x7c4a21, 1);
    g.fillRect(seatX, ly + 1, seatW, 11);
    // Lower tier
    g.fillStyle(0x9a5f2d, 1);
    g.fillRect(seatX, ly + 12, seatW, 10);
    g.lineStyle(1, 0x45220a, 0.8);
    g.strokeRect(seatX, ly + 1, seatW, 11);
    g.strokeRect(seatX, ly + 12, seatW, 10);
    // Warm yellow light strips glowing along step edges
    g.fillStyle(0xfde047, 0.9);
    g.fillRect(seatX + 2, ly + 10.5, seatW - 4, 2);
    g.fillRect(seatX + 2, ly + 20.5, seatW - 4, 2);
    g.fillStyle(0xfef08a, 0.22);
    g.fillRect(seatX + 2, ly + 22, seatW - 4, 4);

    // 3. Tall wooden shelf unit at the far right end
    const shX = lx + lw - 20;
    const shY = ly + 6;
    const shW = 18;
    const shH = lh - 12;
    g.fillStyle(0x0f172a, 0.35);
    g.fillRect(shX - 2, shY + 2, shW + 2, shH);
    g.fillStyle(0x5c3317, 1);
    g.fillRect(shX, shY, shW, shH);
    g.lineStyle(1.2, 0x3b1f0d, 1);
    g.strokeRect(shX, shY, shW, shH);
    const shelfColors = [0xef4444, 0x38bdf8, 0xfbbf24, 0x34d399, 0xa78bfa, 0xf472b6];
    for (let i = 0; i < 6; i++) {
      const by = shY + 6 + i * 12;
      g.fillStyle(0x3b1f0d, 0.9);
      g.fillRect(shX + 2, by + 7, shW - 4, 2);
      g.fillStyle(shelfColors[i % shelfColors.length], 0.85);
      g.fillRect(shX + 4, by, 5, 7);
      g.fillStyle(shelfColors[(i + 2) % shelfColors.length], 0.85);
      g.fillRect(shX + 10, by + 1, 4, 6);
    }

    // 4. Screen on a stand (facing seating/table, clear of main path)
    const scX = shX - 18;
    const scY = ly + 42;
    g.fillStyle(0x0f172a, 0.35);
    g.fillRect(scX - 3, scY - 12, 8, 28);
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(scX - 4, scY - 14, 8, 28, 2);
    g.fillStyle(0x0f172a, 1);
    g.fillRect(scX - 1, scY - 12, 4, 24);
    g.fillStyle(0x38bdf8, 0.75);
    g.fillRect(scX - 2.5, scY - 11, 2, 22);

    // 5. Long wooden table with 3 small office chairs (lower center)
    const tbX = lx + 74;
    const tbY = ly + lh - 22;
    const tbW = 86;
    const tbH = 17;
    // Small office chairs tucked along the bottom edge
    for (const chX of [tbX + 14, tbX + 43, tbX + 72]) {
      g.fillStyle(0x0f172a, 0.3);
      g.fillCircle(chX, tbY + tbH + 2, 4.5);
      g.fillStyle(0x334155, 1);
      g.fillCircle(chX, tbY + tbH + 1, 4);
      g.lineStyle(1, 0x64748b, 0.8);
      g.strokeCircle(chX, tbY + tbH + 1, 4);
    }
    g.fillStyle(0x0f172a, 0.35);
    g.fillRoundedRect(tbX + 1, tbY + 2, tbW, tbH, 3);
    g.fillStyle(0x8a5228, 1);
    g.fillRoundedRect(tbX, tbY, tbW, tbH, 3);
    g.lineStyle(1.4, 0x45220a, 1);
    g.strokeRoundedRect(tbX, tbY, tbW, tbH, 3);
    g.fillStyle(0xffffff, 0.14);
    g.fillRect(tbX + 3, tbY + 2, tbW - 6, 3);

    // 6. Two small dark sofas (flanking the table, leaving door path completely open)
    const drawSofa = (sx, sy, sw, sh) => {
      g.fillStyle(0x0f172a, 0.35);
      g.fillRoundedRect(sx + 1, sy + 2, sw, sh, 3);
      g.fillStyle(0x27272a, 1);
      g.fillRoundedRect(sx, sy, sw, sh, 3);
      g.fillStyle(0x3f3f46, 1);
      g.fillRoundedRect(sx + 3, sy + 2, sw - 6, sh - 6, 2);
      g.lineStyle(1, 0x18181b, 0.9);
      g.strokeRoundedRect(sx, sy, sw, sh, 3);
      g.lineBetween(sx + sw / 2, sy + 2, sx + sw / 2, sy + sh - 4);
    };
    drawSofa(lx + 16, ly + lh - 22, 44, 18); // left dark sofa
    drawSofa(lx + 174, ly + lh - 22, 44, 18); // right dark sofa
  }

  drawAtrium(block) {
    const ax = block.x * TILE_SIZE;
    const ay = block.y * TILE_SIZE;
    const aw = block.w * TILE_SIZE;
    const ah = block.h * TILE_SIZE;
    const cx = ax + aw / 2;

    const g = this.add.graphics().setDepth(1);

    // 1. Bright artificial grass with faint horizontal stripes (slightly darker for 2nd-floor depth)
    const stripeH = 24;
    for (let sy = 0; sy < ah; sy += stripeH) {
      const sh = Math.min(stripeH, ah - sy);
      const isLight = Math.floor(sy / stripeH) % 2 === 0;
      g.fillStyle(isLight ? 0x269249 : 0x207f3f, 1);
      g.fillRect(ax, ay + sy, aw, sh);
    }

    // 2. Top end (near the two lifts): shallow blue pool + stone-brick water wall
    const poolX = ax + 24;
    const poolY = ay + 14;
    const poolW = aw - 48;
    const poolH = 82;
    g.fillStyle(0x475569, 1);
    g.fillRoundedRect(poolX - 4, poolY - 4, poolW + 8, poolH + 8, 4);
    g.fillStyle(0x1d6fa5, 1);
    g.fillRect(poolX, poolY, poolW, poolH);
    g.fillStyle(0x38bdf8, 0.32);
    g.fillRect(poolX + 6, poolY + 18, poolW - 12, poolH - 24);

    // Stone-brick water wall along the top edge of the pool
    const wallH = 20;
    g.fillStyle(0x57534e, 1);
    g.fillRect(poolX, poolY, poolW, wallH);
    for (let row = 0; row < 2; row++) {
      const by = poolY + row * 10;
      const offset = row % 2 === 0 ? 0 : 12;
      for (let bx = poolX + offset; bx < poolX + poolW - 4; bx += 24) {
        const bw = Math.min(22, poolX + poolW - bx - 1);
        g.fillStyle(row === 0 ? 0x78716c : 0x6b655f, 1);
        g.fillRect(bx, by + 1, bw, 8);
      }
    }
    // Gentle white foam line where water meets pool
    g.fillStyle(0xe0f2fe, 0.55);
    g.fillRect(poolX + 8, poolY + wallH + 1, poolW - 16, 3);

    this.atriumPool = { x: poolX + 6, y: poolY + wallH + 8, w: poolW - 12, h: poolH - wallH - 12 };
    this.poolShimmer = this.add.graphics().setDepth(2);

    // 3. Grey granite path crossing horizontally in the lower third
    const pathY = ay + Math.round(ah * 0.68);
    const pathH = 60;
    g.fillStyle(0x6e7681, 1);
    g.fillRect(ax + 10, pathY, aw - 20, pathH);
    g.lineStyle(1, 0x334155, 0.45);
    for (let px = ax + 42; px < ax + aw - 12; px += 32) {
      g.lineBetween(px, pathY, px, pathY + pathH);
    }
    g.lineBetween(ax + 10, pathY + pathH / 2, ax + aw - 10, pathY + pathH / 2);
    for (let i = 0; i < 18; i++) {
      const sx = ax + 16 + ((i * 37) % (aw - 32));
      const sy = pathY + 6 + ((i * 19) % (pathH - 12));
      g.fillStyle(i % 2 === 0 ? 0xcbd5e1 : 0x334155, 0.3);
      g.fillRect(sx, sy, 2, 2);
    }

    // 4. Long grey planters with green shrubs along left & right edges
    const drawSidePlanter = (px, py, pw, ph) => {
      g.fillStyle(0x0f172a, 0.28);
      g.fillRect(px + 2, py + 3, pw, ph);
      g.fillStyle(0x64748b, 1);
      g.fillRect(px, py, pw, ph);
      g.fillStyle(0x475569, 1);
      g.fillRect(px + 3, py + 3, pw - 6, ph - 6);
      // Shrub clusters
      for (let sy = py + 12; sy < py + ph - 8; sy += 20) {
        g.fillStyle(0x14532d, 0.95);
        g.fillCircle(px + pw / 2, sy + 1, 7.5);
        g.fillStyle(0x16a34a, 0.95);
        g.fillCircle(px + pw / 2 - 1, sy - 1, 6);
        g.fillStyle(0x4ade80, 0.55);
        g.fillCircle(px + pw / 2 - 2.5, sy - 2.5, 2.6);
      }
    };

    const sideW = 22;
    const upperTop = poolY + poolH + 22;
    const upperH = pathY - upperTop - 16;
    const lowerTop = pathY + pathH + 16;
    const lowerH = ay + ah - lowerTop - 18;
    drawSidePlanter(ax + 16, upperTop, sideW, upperH);
    drawSidePlanter(ax + aw - 16 - sideW, upperTop, sideW, upperH);
    drawSidePlanter(ax + 16, lowerTop, sideW, lowerH);
    drawSidePlanter(ax + aw - 16 - sideW, lowerTop, sideW, lowerH);

    // 5. Three square grey stone planters in a vertical line, each with a small palm
    const palmYs = [ay + 185, ay + 285, ay + 385];
    const pSize = 44;
    for (const py of palmYs) {
      const px = cx - pSize / 2;
      const topY = py - pSize / 2;
      g.fillStyle(0x0f172a, 0.3);
      g.fillRect(px + 3, topY + 4, pSize, pSize);
      g.fillStyle(0x78716c, 1);
      g.fillRect(px, topY, pSize, pSize);
      g.lineStyle(1.5, 0x44403c, 1);
      g.strokeRect(px, topY, pSize, pSize);
      // Soil bed
      g.fillStyle(0x3f2e21, 1);
      g.fillRect(px + 6, topY + 6, pSize - 12, pSize - 12);
      // Radiating palm fronds (top-down)
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const fx = cx + Math.cos(ang) * 16;
        const fy = py + Math.sin(ang) * 16;
        g.lineStyle(5, 0x15803d, 0.95);
        g.lineBetween(cx, py, fx, fy);
        g.lineStyle(2.5, 0x4ade80, 0.7);
        g.lineBetween(cx, py, cx + Math.cos(ang) * 12, py + Math.sin(ang) * 12);
      }
      // Center crown
      g.fillStyle(0x713f12, 1);
      g.fillCircle(cx, py, 3.8);
    }

    // 6. Soft depth shadow along inside edges (shows atrium is 1 floor below)
    g.fillStyle(0x020617, 0.28);
    g.fillRect(ax, ay, aw, 12);
    g.fillRect(ax, ay, 10, ah);
    g.fillRect(ax + aw - 10, ay, 10, ah);
    g.fillRect(ax, ay + ah - 10, aw, 10);

    // 7. Orange parapet with speckled grey granite top + small hanging plants
    const pg = this.add.graphics().setDepth(3);
    const rim = 10;
    // Orange outer face
    pg.fillStyle(0xea580c, 1);
    pg.fillRect(ax - rim, ay - rim, aw + rim * 2, rim);
    pg.fillRect(ax - rim, ay + ah, aw + rim * 2, rim);
    pg.fillRect(ax - rim, ay, rim, ah);
    pg.fillRect(ax + aw, ay, rim, ah);
    // Speckled grey granite top cap
    const cap = 5;
    pg.fillStyle(0x94a3b8, 1);
    pg.fillRect(ax - rim + 2, ay - rim + 2, aw + rim * 2 - 4, cap);
    pg.fillRect(ax - rim + 2, ay + ah + 2, aw + rim * 2 - 4, cap);
    pg.fillRect(ax - rim + 2, ay, cap, ah);
    pg.fillRect(ax + aw + 2, ay, cap, ah);
    for (let sx = ax; sx < ax + aw; sx += 14) {
      pg.fillStyle(0x334155, 0.4);
      pg.fillRect(sx, ay - rim + 3, 2, 2);
      pg.fillRect(sx + 5, ay + ah + 4, 2, 2);
    }
    for (let sy = ay + 12; sy < ay + ah - 12; sy += 16) {
      pg.fillStyle(0x334155, 0.4);
      pg.fillRect(ax - rim + 3, sy, 2, 2);
      pg.fillRect(ax + aw + 4, sy + 6, 2, 2);
    }

    // Small hanging plants draped slightly inward along parapet
    const drawHangingPlant = (hx, hy) => {
      pg.fillStyle(0x166534, 0.95);
      pg.fillCircle(hx, hy, 5);
      pg.fillStyle(0x22c55e, 0.9);
      pg.fillCircle(hx - 2, hy + 2, 3.2);
      pg.fillCircle(hx + 2.5, hy + 1.5, 2.8);
    };
    for (let hy = ay + 48; hy < ay + ah - 40; hy += 96) {
      drawHangingPlant(ax + 1, hy);
      drawHangingPlant(ax + aw - 1, hy + 32);
    }
    for (let hx = ax + 56; hx < ax + aw - 40; hx += 72) {
      drawHangingPlant(hx, ay + ah - 1);
    }

    // 8. Round off-white columns with grey bases, evenly spaced on parapet (never blocking doors/paths)
    const colRows = [ay - 5, ay + ah * 0.25, ay + ah * 0.5, ay + ah * 0.75, ay + ah + 5];
    for (const cyPos of colRows) {
      for (const cxPos of [ax - 5, ax + aw + 5]) {
        pg.fillStyle(0x0f172a, 0.3);
        pg.fillCircle(cxPos + 1.5, cyPos + 2, 9.5);
        pg.fillStyle(0x64748b, 1);
        pg.fillCircle(cxPos, cyPos, 9);
        pg.fillStyle(0xf1f5f9, 1);
        pg.fillCircle(cxPos, cyPos, 6.2);
        pg.lineStyle(1, 0x94a3b8, 0.8);
        pg.strokeCircle(cxPos, cyPos, 6.2);
      }
    }
  }

  updatePoolShimmer(time) {
    if (!this.poolShimmer || !this.atriumPool) return;
    const { x, y, w, h } = this.atriumPool;
    const sg = this.poolShimmer;
    sg.clear();
    sg.fillStyle(0xe0f2fe, 0.28);
    for (let i = 0; i < 4; i++) {
      const ly = y + 6 + (i * (h - 10)) / 3;
      const wave = Math.sin(time * 0.002 + i * 1.4) * 14;
      const barW = 46 + (i % 2) * 20;
      const lx = x + w / 2 - barW / 2 + wave;
      sg.fillRect(lx, ly, barW, 2.5);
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
    this.localSeatId = null;
    this.localSitFacing = 1;
    this.lastSitPromptKey = '';
    this.occupiedSeats = new Map(); // seatId -> socketId

    const emitSitPrompt = (canSit, isSitting, seatId) => {
      const key = `${canSit ? 1 : 0}:${isSitting ? 1 : 0}:${seatId || ''}`;
      if (key === this.lastSitPromptKey) return;
      this.lastSitPromptKey = key;
      window.dispatchEvent(
        new CustomEvent('zenith:sit-prompt', {
          detail: { canSit, isSitting, seatId: seatId || null },
        }),
      );
    };
    this.emitSitPrompt = emitSitPrompt;

    this.findNearestFreeBench = () => {
      if (!this.player) return null;
      let best = null;
      let bestDist = 56;
      for (const b of BENCHES) {
        const holder = this.occupiedSeats.get(b.id);
        if (holder && holder !== this.registry.get('socket')?.id) continue;
        const d = Math.hypot(this.player.x - b.x, this.player.y - b.y);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      return best;
    };

    this.tryStand = () => {
      if (!this.localSeatId) return;
      const seat = BENCHES.find((b) => b.id === this.localSeatId);
      const oldSeatId = this.localSeatId;
      this.localSeatId = null;
      this.occupiedSeats.delete(oldSeatId);
      if (seat && this.player) {
        // Step off the slab slightly away from the atrium
        this.player.setPosition(seat.x + seat.facing * 20, seat.y);
      }
      const sock = this.registry.get('socket');
      if (sock?.connected) sock.emit('stand');
      emitSitPrompt(true, false, seat?.id || null);
    };

    this.tryToggleSit = () => {
      if (this.chatFocused) return;
      if (this.localSeatId) {
        this.tryStand();
        return;
      }
      const bench = this.findNearestFreeBench();
      if (!bench || !this.player) return;
      const sock = this.registry.get('socket');
      if (!sock?.connected) return;
      this.localSeatId = bench.id;
      this.localSitFacing = bench.facing;
      this.player.setPosition(bench.x, bench.y);
      this.player.body.setVelocity(0, 0);
      sock.emit('sit', { seatId: bench.id });
      emitSitPrompt(false, true, bench.id);
    };

    this.sitKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    const handleSitToggleEvent = () => this.tryToggleSit();
    window.addEventListener('zenith:sit-toggle', handleSitToggleEvent);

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
      window.removeEventListener('zenith:sit-toggle', handleSitToggleEvent);
      window.dispatchEvent(
        new CustomEvent('zenith:sit-prompt', {
          detail: { canSit: false, isSitting: false, seatId: null },
        }),
      );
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
        dirX: p.sitFacing || 1,
        seatId: p.seatId || null,
        sitFacing: p.sitFacing || 1,
        lastMoveTime: 0,
      });
      if (p.seatId) {
        this.occupiedSeats.set(p.seatId, p.id);
      }
    };

    const removeRemotePlayer = (id) => {
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      if (remote.seatId && this.occupiedSeats.get(remote.seatId) === id) {
        this.occupiedSeats.delete(remote.seatId);
      }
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

    const handlePlayerSat = ({ id, seatId, x, y, facing }) => {
      if (seatId) this.occupiedSeats.set(seatId, id);
      if (id === socket.id) {
        this.localSeatId = seatId;
        this.localSitFacing = facing || 1;
        this.player?.setPosition(x, y);
        return;
      }
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      remote.seatId = seatId;
      remote.sitFacing = facing || 1;
      remote.x = x;
      remote.y = y;
      remote.char.setPosition(x, y);
      remote.label.setPosition(x, y - 31);
    };

      const handlePlayerStood = ({ id, seatId }) => {
      if (seatId && this.occupiedSeats.get(seatId) === id) {
        this.occupiedSeats.delete(seatId);
      }
      if (id === socket.id) {
        this.localSeatId = null;
        return;
      }
      const remote = this.remotePlayers.get(id);
      if (!remote) return;
      remote.seatId = null;
      remote.label.setPosition(remote.x, remote.y - 35);
    };

    const showHitFeedback = (x, y, damage) => {
      // Cartoon red flash circle (no blood)
      const flash = this.add.circle(x, y - 6, 18, 0xef4444, 0.55).setDepth(12);
      this.tweens.add({
        targets: flash,
        alpha: 0,
        scale: 1.45,
        duration: 240,
        onComplete: () => flash.destroy(),
      });

      const pop = this.add
        .text(x, y - 34, `-${damage}`, {
          fontFamily: 'Inter, Segoe UI, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#fca5a5',
          stroke: '#7f1d1d',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(13);
      this.tweens.add({
        targets: pop,
        y: y - 62,
        alpha: 0,
        duration: 650,
        onComplete: () => pop.destroy(),
      });
    };

    const handleAnoopState = (state) => {
      if (!this.anoopBot || !state) return;
      this.anoopBot.setState(state, this.time.now);
    };

    const handleAnoopHit = ({ targetId, damage, health }) => {
      this.anoopBot?.triggerSwing(this.time.now);
      if (targetId === socket.id) {
        this.localHealth = typeof health === 'number' ? health : this.localHealth;
        if (this.player) showHitFeedback(this.player.x, this.player.y, damage || 2);
        this.cameras.main.flash(140, 239, 68, 68, false);
        this.emitHud?.();
      } else {
        const remote = this.remotePlayers.get(targetId);
        if (remote) showHitFeedback(remote.x, remote.y, damage || 2);
      }
    };

    const handlePlayerHealth = ({ id, health, isDead }) => {
      if (id === socket.id) {
        this.localHealth = typeof health === 'number' ? health : 10;
        this.localDead = Boolean(isDead);
        this.emitHud?.();
      }
    };

    const handlePlayerDied = ({ id }) => {
      if (id === socket.id) {
        this.localHealth = 0;
        this.localDead = true;
        this.localSeatId = null;
        if (this.player?.body) this.player.body.setVelocity(0, 0);
        this.emitHud?.();
      }
    };

    const handlePlayerRespawned = ({ id, x, y, room, health }) => {
      if (id === socket.id) {
        this.localDead = false;
        this.localHealth = typeof health === 'number' ? health : 10;
        this.localSeatId = null;
        if (this.player) this.player.setPosition(x, y);
        this.playerChar?.setPosition(x, y);
        this.playerLabel?.setPosition(x, y - 35);
        this.currentRoomName = room || 'Corridor';
        this.registry.get('onRoomChange')?.(this.currentRoomName);
        this.emitHud?.();
      } else {
        const remote = this.remotePlayers.get(id);
        if (remote) {
          remote.x = x;
          remote.y = y;
          remote.seatId = null;
          remote.char.setPosition(x, y);
          remote.label.setPosition(x, y - 35);
        }
      }
    };

    socket.on('currentPlayers', handleCurrentPlayers);
    socket.on('playerJoined', handlePlayerJoined);
    socket.on('playerMoved', handlePlayerMoved);
    socket.on('playerLeft', handlePlayerLeft);
    socket.on('playerSat', handlePlayerSat);
    socket.on('playerStood', handlePlayerStood);
    socket.on('anoop:state', handleAnoopState);
    socket.on('anoop:hit', handleAnoopHit);
    socket.on('player:health', handlePlayerHealth);
    socket.on('player:died', handlePlayerDied);
    socket.on('player:respawned', handlePlayerRespawned);

    this.events.once('shutdown', () => {
      socket.off('currentPlayers', handleCurrentPlayers);
      socket.off('playerJoined', handlePlayerJoined);
      socket.off('playerMoved', handlePlayerMoved);
      socket.off('playerLeft', handlePlayerLeft);
      socket.off('playerSat', handlePlayerSat);
      socket.off('playerStood', handlePlayerStood);
      socket.off('anoop:state', handleAnoopState);
      socket.off('anoop:hit', handleAnoopHit);
      socket.off('player:health', handlePlayerHealth);
      socket.off('player:died', handlePlayerDied);
      socket.off('player:respawned', handlePlayerRespawned);
      for (const id of this.remotePlayers.keys()) {
        removeRemotePlayer(id);
      }
    });
  }

  update(time, delta) {
    if (!this.player || !this.player.body) return;
    const dt = Math.min(0.05, (delta || 16) / 1000);

    for (const remote of this.remotePlayers.values()) {
      const remoteMoving = !remote.seatId && time - remote.lastMoveTime < 160;
      remote.char.update(remoteMoving, remote.dirX, dt, Boolean(remote.seatId), remote.sitFacing);
    }

    this.updateDoors(dt);
    this.updatePoolShimmer(time);
    this.anoopBot?.update(time, dt);
    this.emitHud?.();

    if (this.localDead) {
      this.player.body.setVelocity(0, 0);
      this.playerChar?.update(false, 0, dt, false, 1);
      return;
    }

    if (this.chatFocused) {
      this.player.body.setVelocity(0, 0);
      this.playerChar?.update(false, 0, dt, Boolean(this.localSeatId), this.localSitFacing);
      return;
    }

    if (this.sitKey && Phaser.Input.Keyboard.JustDown(this.sitKey)) {
      this.tryToggleSit();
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

    if (this.localSeatId && isMoving) {
      this.tryStand();
    }

    const mag = Math.hypot(vx, vy);
    if (mag > 1) {
      vx /= mag;
      vy /= mag;
    }

    if (this.localSeatId) {
      this.player.body.setVelocity(0, 0);
      this.playerChar?.setPosition(this.player.x, this.player.y);
      this.playerChar?.update(false, 0, dt, true, this.localSitFacing);
      this.playerLabel.setPosition(this.player.x, this.player.y - 31);
      this.emitSitPrompt?.(false, true, this.localSeatId);
      return;
    }

    this.player.body.setVelocity(vx * PLAYER_SPEED, vy * PLAYER_SPEED);
    this.playerChar?.setPosition(this.player.x, this.player.y);
    this.playerChar?.update(isMoving, vx, dt, false, 1);
    this.playerLabel.setPosition(this.player.x, this.player.y - 35);

    const nearBench = this.findNearestFreeBench?.();
    this.emitSitPrompt?.(Boolean(nearBench), false, nearBench?.id || null);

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
