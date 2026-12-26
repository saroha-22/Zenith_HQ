import Phaser from 'phaser';
import {
  MAP_COLS,
  MAP_ROWS,
  TILE_SIZE,
  ROOMS,
  SPAWN_POINT,
  buildMapGrid,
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

export default class CampusScene extends Phaser.Scene {
  constructor() {
    super({ key: 'CampusScene' });
  }

  create() {
    const grid = buildMapGrid();
    this.walls = this.physics.add.staticGroup();

    this.drawMap(grid);
    this.drawDecorations();
    this.drawLabels();
    this.createLocalPlayer();
    this.setupControls();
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
          // Subtle inner top bevel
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

    this.physics.add.existing(this.player);
    this.player.body.setCircle(11);
    this.player.body.setCollideWorldBounds(true);

    this.playerLabel = this.add
      .text(SPAWN_POINT.x, SPAWN_POINT.y - 22, playerName, {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(15, 23, 42, 0.8)',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(11);

    this.physics.add.collider(this.player, this.walls);
  }

  setupControls() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    });
  }

  update() {
    if (!this.player || !this.player.body) return;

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
  }
}
