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
import { createCharacterSprite } from './createCharacterSprite';
import { normalizeCharacterId } from '../utils/characters';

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

export default class CampusScene extends Phaser.Scene {
  constructor() {
    super({ key: 'CampusScene' });
    this.remotePlayers = new Map();
    this.doors = [];
    this.lastEmitTime = 0;
    this.lastSentPos = { x: SPAWN_POINT.x, y: SPAWN_POINT.y, room: 'Entrance' };
    this.currentRoomName = 'Entrance';
  }

  create() {
    const grid = buildMapGrid();
    this.walls = this.physics.add.staticGroup();
    this.furniture = this.physics.add.staticGroup();

    this.drawMap(grid);
    this.drawWallDecorations();
    this.drawDoors();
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
          // Keep exact same 32x32 physics wall body for unchanged collisions
          rect.setFillStyle(0x3b4a5e);
          this.walls.add(rect);

          const hasFloorBelow = row + 1 < MAP_ROWS && grid[row + 1][col] !== 'wall';
          const wg = this.add.graphics().setDepth(1);

          // Lighter top edge / wall cap
          wg.fillStyle(0x7c8ea6, 1);
          wg.fillRect(x - 16, y - 16, 32, 9);
          wg.fillStyle(0x94a3b8, 0.55);
          wg.fillRect(x - 16, y - 16, 32, 2);

          // Darker front face
          wg.fillStyle(0x334155, 1);
          wg.fillRect(x - 16, y - 7, 32, 19);
          wg.fillStyle(0x475569, 0.35);
          wg.fillRect(x - 16, y - 7, 32, 2);

          // Baseboard / skirting line
          wg.fillStyle(0x1e293b, 1);
          wg.fillRect(x - 16, y + 12, 32, 4);
          wg.lineStyle(1, 0x0f172a, 0.35);
          wg.strokeRect(x - 16, y - 16, 32, 32);

          // Soft drop shadow on the floor below this wall
          if (hasFloorBelow) {
            wg.fillStyle(0x0f172a, 0.24);
            wg.fillRect(x - 16, y + 16, 32, 6);
            wg.fillStyle(0x0f172a, 0.1);
            wg.fillRect(x - 16, y + 22, 32, 4);
          }
        } else if (tileType === 'door') {
          rect.setFillStyle(0x473325);
          rect.setStrokeStyle(1, 0x78553a, 0.35);
        } else {
          const fg = this.add.graphics().setDepth(0);
          const tx = x - 16;
          const ty = y - 16;
          if (tileType === 'library' || tileType === 'study_a' || tileType === 'study_b') {
            // Wood planks (warm oak in Library, distinct shades in Study Room A & B)
            const palette =
              tileType === 'library'
                ? [0x6e472d, 0x7a5033, 0x623f27]
                : tileType === 'study_a'
                  ? [0x295652, 0x2f615d, 0x234a46]
                  : [0x4c3f6e, 0x55477b, 0x423661];
            const plankH = 8;
            for (let i = 0; i < 4; i++) {
              const py = ty + i * plankH;
              const shade = palette[(row + col + i) % palette.length];
              fg.fillStyle(shade, 1);
              fg.fillRect(tx, py, 32, plankH);
              fg.lineStyle(1, 0x0f172a, 0.22);
              fg.lineBetween(tx, py + plankH - 0.5, tx + 32, py + plankH - 0.5);
              // Staggered vertical plank joint
              const jointX = tx + ((i % 2 === 0 ? 10 : 22) + ((row * 7) % 5));
              fg.lineBetween(jointX, py, jointX, py + plankH);
            }
          } else if (tileType === 'corridor' || tileType === 'entrance') {
            // Alternating ceramic tiles
            const isAlt = (row + col) % 2 === 0;
            const tileFill =
              tileType === 'corridor'
                ? (isAlt ? 0x334155 : 0x2b3749)
                : (isAlt ? 0x574c39 : 0x4a402f);
            fg.fillStyle(tileFill, 1);
            fg.fillRect(tx, ty, 32, 32);
            fg.lineStyle(1, 0x0f172a, 0.25);
            fg.strokeRect(tx, ty, 32, 32);
            fg.lineStyle(1, 0xffffff, 0.05);
            fg.lineBetween(tx + 2, ty + 2, tx + 29, ty + 2);
          } else if (tileType === 'classroom') {
            // Soft cool linoleum floor with fine grid & subtle speckles
            fg.fillStyle(0x284366, 1);
            fg.fillRect(tx, ty, 32, 32);
            fg.lineStyle(1, 0x60a5fa, 0.09);
            fg.strokeRect(tx + 1, ty + 1, 30, 30);
            fg.fillStyle(0x93c5fd, 0.14);
            fg.fillRect(tx + 6 + ((row * 5) % 8), ty + 8 + ((col * 3) % 6), 2, 2);
            fg.fillRect(tx + 18 + ((col * 4) % 8), ty + 20 + ((row * 2) % 6), 2, 2);
          }
          rect.setStrokeStyle(0);
        }
      }
    }
  }

  drawWallDecorations() {
    const g = this.add.graphics().setDepth(2);

    const drawWindow = (cx, cy, w = 44, h = 15) => {
      g.fillStyle(0x1e293b, 1);
      g.fillRoundedRect(cx - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 4, 2);
      g.fillStyle(0x7dd3fc, 0.82);
      g.fillRect(cx - w / 2, cy - h / 2, w, h);
      // Soft diagonal glass reflection
      g.fillStyle(0xe0f2fe, 0.55);
      g.fillTriangle(cx - w / 2, cy - h / 2, cx - w / 2 + 12, cy - h / 2, cx - w / 2, cy + h / 2);
      g.fillStyle(0xe0f2fe, 0.35);
      g.fillTriangle(cx + 2, cy - h / 2, cx + 10, cy - h / 2, cx - 2, cy + h / 2);
      // Mullion dividers
      g.fillStyle(0x334155, 1);
      g.fillRect(cx - 1, cy - h / 2, 2, h);
      g.fillRect(cx - w / 2, cy - 1, w, 2);
      // Window sill
      g.fillStyle(0x94a3b8, 1);
      g.fillRect(cx - w / 2 - 3, cy + h / 2 + 1, w + 6, 3);
    };

    const drawNoticeBoard = (cx, cy, w = 38, h = 16) => {
      g.fillStyle(0x78350f, 1);
      g.fillRoundedRect(cx - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 4, 2);
      g.fillStyle(0xb47b44, 1);
      g.fillRect(cx - w / 2, cy - h / 2, w, h);
      // Pinned sticky notes
      const notes = [
        { x: cx - 12, y: cy - 3, c: 0xfef08a },
        { x: cx - 1, y: cy - 1, c: 0xbae6fd },
        { x: cx + 9, y: cy - 3, c: 0xfbcfe8 },
      ];
      for (const n of notes) {
        g.fillStyle(n.c, 1);
        g.fillRect(n.x - 4, n.y - 3, 8, 8);
        g.fillStyle(0xef4444, 1);
        g.fillCircle(n.x, n.y - 2, 1.1);
      }
    };

    const drawClock = (cx, cy, r = 7.5) => {
      g.fillStyle(0x1e293b, 1);
      g.fillCircle(cx, cy, r + 1.5);
      g.fillStyle(0xf8fafc, 1);
      g.fillCircle(cx, cy, r);
      g.lineStyle(1.4, 0x0f172a, 1);
      g.lineBetween(cx, cy, cx, cy - 4.5);
      g.lineBetween(cx, cy, cx + 3.2, cy + 1.5);
      g.fillStyle(0xef4444, 1);
      g.fillCircle(cx, cy, 1.1);
    };

    const drawWhiteboard = (cx, cy, w = 68, h = 16) => {
      g.fillStyle(0x475569, 1);
      g.fillRoundedRect(cx - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 4, 2);
      g.fillStyle(0xf8fafc, 1);
      g.fillRect(cx - w / 2, cy - h / 2, w, h);
      // Subtle marker writing lines
      g.lineStyle(1.2, 0x3b82f6, 0.7);
      g.lineBetween(cx - 26, cy - 3, cx - 2, cy - 3);
      g.lineStyle(1.2, 0x0f172a, 0.45);
      g.lineBetween(cx - 26, cy + 2, cx + 10, cy + 2);
      g.lineStyle(1.2, 0x10b981, 0.7);
      g.lineBetween(cx + 14, cy - 2, cx + 26, cy - 2);
      // Marker tray
      g.fillStyle(0x94a3b8, 1);
      g.fillRect(cx - w / 2 + 8, cy + h / 2 + 1, w - 16, 2.5);
      g.fillStyle(0xef4444, 1);
      g.fillRect(cx - 6, cy + h / 2, 6, 2);
      g.fillStyle(0x2563eb, 1);
      g.fillRect(cx + 3, cy + h / 2, 6, 2);
    };

    // North outer wall decorations (row 0, y ≈ 18)
    drawWindow(3.5 * TILE_SIZE, 18);
    drawWindow(8.5 * TILE_SIZE, 18);
    drawWhiteboard(18 * TILE_SIZE, 18);
    drawWindow(22 * TILE_SIZE, 18);

    // Wall between top rooms and corridor (row 6, y ≈ 210)
    drawNoticeBoard(9.5 * TILE_SIZE, 210);
    drawClock(12.5 * TILE_SIZE, 210);
    drawNoticeBoard(15 * TILE_SIZE, 210);

    // Wall above Study Room A / Entrance / Study Room B (row 11, y ≈ 370)
    drawNoticeBoard(6.5 * TILE_SIZE, 370, 32, 14);
    drawClock(14.5 * TILE_SIZE, 370, 6.5);
    drawNoticeBoard(17.5 * TILE_SIZE, 370, 32, 14);
  }

  drawDoors() {
    this.doors = [];
    const doorways = [
      { cx: 6 * TILE_SIZE, cy: 6.5 * TILE_SIZE, width: 2 * TILE_SIZE }, // Library
      { cx: 18 * TILE_SIZE, cy: 6.5 * TILE_SIZE, width: 2 * TILE_SIZE }, // Classroom
      { cx: 4 * TILE_SIZE, cy: 11.5 * TILE_SIZE, width: 2 * TILE_SIZE }, // Study Room A
      { cx: 12.5 * TILE_SIZE, cy: 11.5 * TILE_SIZE, width: 3 * TILE_SIZE }, // Entrance
      { cx: 20 * TILE_SIZE, cy: 11.5 * TILE_SIZE, width: 2 * TILE_SIZE }, // Study Room B
    ];

    for (const dw of doorways) {
      const halfW = dw.width / 2;
      const frame = this.add.graphics().setDepth(3);
      // Warm threshold strip
      frame.fillStyle(0x3f2d1f, 0.9);
      frame.fillRect(dw.cx - halfW, dw.cy - 16, dw.width, 32);
      frame.lineStyle(1, 0x78553a, 0.7);
      frame.strokeRect(dw.cx - halfW, dw.cy - 16, dw.width, 32);

      // Left & right wooden door leaves (visual only — never block or trap players)
      const leafW = halfW - 2;
      const makeLeaf = (isRight) => {
        const c = this.add.container(dw.cx + (isRight ? 1 : -1) * (leafW / 2), dw.cy).setDepth(6);
        const lg = this.add.graphics();
        // Main wood plank
        lg.fillStyle(0x8a5228, 1);
        lg.fillRoundedRect(-leafW / 2, -9, leafW, 18, 2);
        lg.lineStyle(1.5, 0x45220a, 0.9);
        lg.strokeRoundedRect(-leafW / 2, -9, leafW, 18, 2);
        // Inner recessed panel
        lg.fillStyle(0x9c6234, 1);
        lg.fillRect(-leafW / 2 + 4, -5, Math.max(4, leafW - 8), 10);
        // Brass handle
        const hx = isRight ? -leafW / 2 + 5 : leafW / 2 - 5;
        lg.fillStyle(0xfbbf24, 1);
        lg.fillCircle(hx, 0, 2.2);
        lg.fillStyle(0x92400e, 0.65);
        lg.fillCircle(hx, 0.6, 0.9);
        c.add(lg);
        return c;
      };

      const leftLeaf = makeLeaf(false);
      const rightLeaf = makeLeaf(true);

      // Outer door frame posts on top edges
      const posts = this.add.graphics().setDepth(7);
      posts.fillStyle(0x45220a, 1);
      posts.fillRect(dw.cx - halfW - 2, dw.cy - 16, 4, 32);
      posts.fillRect(dw.cx + halfW - 2, dw.cy - 16, 4, 32);

      this.doors.push({
        cx: dw.cx,
        cy: dw.cy,
        leafW,
        leftLeaf,
        rightLeaf,
        open: 0,
        triggerDist: 64,
      });
    }
  }

  updateDoors(dt) {
    if (!this.doors || this.doors.length === 0) return;

    for (const door of this.doors) {
      let someoneNear = false;
      if (this.player) {
        const dLocal = Math.hypot(this.player.x - door.cx, this.player.y - door.cy);
        if (dLocal < door.triggerDist) someoneNear = true;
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
      const speed = 7.5;
      door.open += (target - door.open) * Math.min(1, dt * speed);
      if (Math.abs(target - door.open) < 0.01) door.open = target;

      const closedOffset = door.leafW / 2;
      const slide = door.open * (door.leafW - 2);
      door.leftLeaf.x = door.cx - closedOffset - slide;
      door.rightLeaf.x = door.cx + closedOffset + slide;
      door.leftLeaf.setAlpha(1 - door.open * 0.25);
      door.rightLeaf.setAlpha(1 - door.open * 0.25);
    }
  }

  drawDecorations() {
    const g = this.add.graphics().setDepth(3);

    const addCollider = (x, y, w, h) => {
      const box = this.add.rectangle(x, y, w, h, 0x000000, 0);
      this.furniture.add(box);
    };

    const drawBookshelf = (cx, cy, w = 54, h = 20) => {
      g.fillStyle(0x0f172a, 0.25);
      g.fillRoundedRect(cx - w / 2 + 2, cy - h / 2 + 4, w, h, 3);
      g.fillStyle(0x5c3317, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 3);
      g.lineStyle(1.5, 0x3b1f0d, 1);
      g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 3);
      // Colorful book spines
      const colors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x06b6d4];
      for (let i = 0; i < 7; i++) {
        g.fillStyle(colors[i % colors.length], 0.9);
        g.fillRect(cx - w / 2 + 5 + i * 6.5, cy - h / 2 + 4, 5, h - 8);
      }
      addCollider(cx, cy, w, h);
    };

    const drawChair = (cx, cy, color = 0x475569) => {
      g.fillStyle(0x0f172a, 0.22);
      g.fillCircle(cx + 1, cy + 2, 6);
      g.fillStyle(color, 1);
      g.fillCircle(cx, cy, 5.5);
      g.lineStyle(1, 0x1e293b, 0.8);
      g.strokeCircle(cx, cy, 5.5);
    };

    const drawTable = (cx, cy, w, h, topColor, rimColor, withChairs = false) => {
      if (withChairs) {
        drawChair(cx - w / 4, cy - h / 2 - 5);
        drawChair(cx + w / 4, cy - h / 2 - 5);
        drawChair(cx - w / 4, cy + h / 2 + 5);
        drawChair(cx + w / 4, cy + h / 2 + 5);
      }
      g.fillStyle(0x0f172a, 0.28);
      g.fillRoundedRect(cx - w / 2 + 2, cy - h / 2 + 4, w, h, 4);
      g.fillStyle(topColor, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 4);
      g.lineStyle(1.8, rimColor, 1);
      g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 4);
      // Soft wood shine strip
      g.fillStyle(0xffffff, 0.12);
      g.fillRect(cx - w / 2 + 4, cy - h / 2 + 3, w - 8, 4);
      addCollider(cx, cy, w, h);
    };

    const drawDesk = (cx, cy, w = 44, h = 20) => {
      drawChair(cx, cy + h / 2 + 5, 0x334155);
      g.fillStyle(0x0f172a, 0.25);
      g.fillRoundedRect(cx - w / 2 + 2, cy - h / 2 + 3, w, h, 3);
      g.fillStyle(0xb45309, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 3);
      g.lineStyle(1.5, 0x78350f, 1);
      g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 3);
      // Open notebook on desk
      g.fillStyle(0xf8fafc, 0.9);
      g.fillRect(cx - 8, cy - 5, 14, 9);
      addCollider(cx, cy, w, h);
    };

    const drawPlant = (cx, cy) => {
      g.fillStyle(0x0f172a, 0.25);
      g.fillEllipse(cx + 1, cy + 5, 16, 8);
      // Terracotta pot
      g.fillStyle(0xc2410c, 1);
      g.fillCircle(cx, cy + 1, 7.5);
      g.fillStyle(0x7c2d12, 1);
      g.fillCircle(cx, cy + 1, 5.2);
      // Green leaves
      g.fillStyle(0x16a34a, 1);
      g.fillEllipse(cx - 4, cy - 2, 8, 5);
      g.fillEllipse(cx + 4, cy - 2, 8, 5);
      g.fillEllipse(cx, cy - 5, 6, 8);
      g.fillStyle(0x4ade80, 0.85);
      g.fillCircle(cx - 1, cy - 3, 2.5);
      addCollider(cx, cy, 14, 14);
    };

    // Library: bookshelves on left & reading table on right (door center x=192 clear)
    drawBookshelf(80, 88);
    drawBookshelf(80, 136);
    drawTable(308, 114, 64, 28, 0x8a5228, 0x45220a, true);

    // Classroom: desks left & right (center aisle x=544..608 clear)
    drawDesk(492, 86);
    drawDesk(492, 134);
    drawDesk(660, 86);
    drawDesk(660, 134);

    // Study Room A: central study table & chairs (walkable on all 4 sides)
    drawTable(148, 468, 72, 30, 0x0f766e, 0x134e4a, true);

    // Entrance: reception desk on left (spawn 400,464 and doorway completely clear)
    drawTable(328, 444, 52, 22, 0x92400e, 0x451a03, false);
    // Tiny monitor on reception desk
    g.fillStyle(0x0f172a, 1);
    g.fillRect(321, 437, 14, 8);
    g.fillStyle(0x38bdf8, 0.85);
    g.fillRect(322.5, 438.5, 11, 5);

    // Entrance welcome mat (visual only, right inside door)
    g.fillStyle(0xb45309, 0.72);
    g.fillRoundedRect(358, 514, 84, 22, 3);
    g.lineStyle(1.5, 0xfbbf24, 0.8);
    g.strokeRoundedRect(358, 514, 84, 22, 3);

    // Study Room B: central study table & chairs (walkable on all 4 sides)
    drawTable(652, 468, 72, 30, 0x4338ca, 0x312e81, true);

    // Potted plants tucked neatly in corners
    drawPlant(48, 240);
    drawPlant(752, 240);
    drawPlant(48, 526);
    drawPlant(494, 526);
    drawPlant(752, 526);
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
    const auth = this.registry.get('socket')?.auth || {};
    const charId = normalizeCharacterId(auth.characterId || auth.face);
    const outfitColor = auth.color || '#38bdf8';

    // Keep exact same 11px circle physics collider for unchanged collisions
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

    this.physics.add.collider(this.player, this.walls);
    this.physics.add.collider(this.player, this.furniture);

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

    // Animate remote students even when local player is typing in chat
    for (const remote of this.remotePlayers.values()) {
      const remoteMoving = time - remote.lastMoveTime < 160;
      remote.char.update(remoteMoving, remote.dirX, dt);
    }

    // Smoothly open/close wooden doors when any player is nearby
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

    // Combine touch joystick input when keyboard isn't overriding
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
