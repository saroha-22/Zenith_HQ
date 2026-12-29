import layout from './floor2-layout.json' with { type: 'json' };

export const TILE_SIZE = layout.tileSize || 32;
export const MAP_COLS = layout.width;
export const MAP_ROWS = layout.height;
export const MAP_WIDTH = MAP_COLS * TILE_SIZE;
export const MAP_HEIGHT = MAP_ROWS * TILE_SIZE;

export const SPAWN_POINT = {
  x: layout.spawn[0] * TILE_SIZE + TILE_SIZE / 2,
  y: layout.spawn[1] * TILE_SIZE + TILE_SIZE / 2,
};

export const WALKABLE_RECTS = layout.walkable.map(([x, y, w, h]) => ({ x, y, w, h }));

export const BLOCKS = layout.blocks.map((b, i) => ({
  id: `${b.type}_${i}`,
  type: b.type,
  rect: b.rect,
  x: b.rect[0],
  y: b.rect[1],
  w: b.rect[2],
  h: b.rect[3],
}));

export const ROOMS = layout.rooms.map((room, i) => {
  const [rx, ry, rw, rh] = room.rect;
  const isClosed = room.side === null;
  return {
    id: `${room.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${i}`,
    name: room.name,
    type: room.type,
    side: room.side,
    isClosed,
    isStudyRoom: !isClosed && room.type === 'study',
    rect: room.rect,
    door: room.door || null,
    bounds: {
      minCol: rx,
      maxCol: rx + rw - 1,
      minRow: ry,
      maxRow: ry + rh - 1,
    },
    labelPos: {
      x: (rx + rw / 2) * TILE_SIZE,
      y: (ry + rh / 2) * TILE_SIZE,
    },
  };
});

export const STUDY_ROOMS = ROOMS.filter((room) => room.isStudyRoom);
export const STUDY_ROOM_NAMES = new Set(STUDY_ROOMS.map((room) => room.name));

// Concrete slab benches around the atrium (one person per seat, facing away from atrium)
const atrBlock = BLOCKS.find((b) => b.type === 'atrium');
export const BENCHES = atrBlock
  ? [
      // Left (Gaming Room / Focus Pod) side — facing left (-1)
      ...[0.125, 0.375, 0.625, 0.875].map((frac, i) => ({
        id: `bench_l_${i}`,
        x: atrBlock.x * TILE_SIZE - 17,
        y: Math.round((atrBlock.y + atrBlock.h * frac) * TILE_SIZE),
        w: 14,
        h: 66,
        facing: -1,
      })),
      // Right (Pods 1-3) side — facing right (1)
      ...[0.375, 0.625].map((frac, i) => ({
        id: `bench_r_${i}`,
        x: (atrBlock.x + atrBlock.w) * TILE_SIZE + 17,
        y: Math.round((atrBlock.y + atrBlock.h * frac) * TILE_SIZE),
        w: 14,
        h: 66,
        facing: 1,
      })),
    ]
  : [];

export const DOORS = ROOMS.filter((room) => room.door && !room.isClosed).map((room) => {
  const [dx, dy, dw, dh] = room.door;
  return {
    id: `door_${room.id}`,
    roomName: room.name,
    side: room.side,
    x: dx,
    y: dy,
    w: dw,
    h: dh,
    cx: (dx + dw / 2) * TILE_SIZE,
    cy: (dy + dh / 2) * TILE_SIZE,
    widthPx: dw * TILE_SIZE,
    heightPx: dh * TILE_SIZE,
  };
});

export function buildMapGrid() {
  const grid = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => 'void'),
  );

  // 1. Mark walkways
  for (const r of WALKABLE_RECTS) {
    for (let row = r.y; row < r.y + r.h; row++) {
      for (let col = r.x; col < r.x + r.w; col++) {
        if (row >= 0 && row < MAP_ROWS && col >= 0 && col < MAP_COLS) {
          grid[row][col] = 'walkway';
        }
      }
    }
  }

  // 2. Mark room interiors
  for (const room of ROOMS) {
    const [rx, ry, rw, rh] = room.rect;
    for (let row = ry; row < ry + rh; row++) {
      for (let col = rx; col < rx + rw; col++) {
        if (row >= 0 && row < MAP_ROWS && col >= 0 && col < MAP_COLS) {
          grid[row][col] = room.isClosed ? 'closed' : `room:${room.type}`;
        }
      }
    }
  }

  // 3. Draw 1-tile walls around every room perimeter
  for (const room of ROOMS) {
    const [rx, ry, rw, rh] = room.rect;
    for (let row = ry; row < ry + rh; row++) {
      for (let col = rx; col < rx + rw; col++) {
        const onEdge =
          row === ry || row === ry + rh - 1 || col === rx || col === rx + rw - 1;
        if (onEdge && row >= 0 && row < MAP_ROWS && col >= 0 && col < MAP_COLS) {
          grid[row][col] = 'wall';
        }
      }
    }
  }

  // 4. Carve doors into open room walls
  for (const door of DOORS) {
    for (let row = door.y; row < door.y + door.h; row++) {
      for (let col = door.x; col < door.x + door.w; col++) {
        if (row >= 0 && row < MAP_ROWS && col >= 0 && col < MAP_COLS) {
          grid[row][col] = 'door';
        }
      }
    }
  }

  // 5. Mark impassable blocks (atrium, lift, stairs)
  for (const block of BLOCKS) {
    for (let row = block.y; row < block.y + block.h; row++) {
      for (let col = block.x; col < block.x + block.w; col++) {
        if (row >= 0 && row < MAP_ROWS && col >= 0 && col < MAP_COLS) {
          grid[row][col] = block.type;
        }
      }
    }
  }

  // 6. Seal any walkway edges touching void so players stay inside the building
  const isWalkway = (r, c) =>
    r >= 0 && r < MAP_ROWS && c >= 0 && c < MAP_COLS && grid[r][c] === 'walkway';

  for (let row = 0; row < MAP_ROWS; row++) {
    for (let col = 0; col < MAP_COLS; col++) {
      if (grid[row][col] !== 'void') continue;
      if (
        isWalkway(row - 1, col) ||
        isWalkway(row + 1, col) ||
        isWalkway(row, col - 1) ||
        isWalkway(row, col + 1)
      ) {
        grid[row][col] = 'wall';
      }
    }
  }

  return grid;
}

export function getRoomAtPosition(x, y) {
  const col = Math.floor(x / TILE_SIZE);
  const row = Math.floor(y / TILE_SIZE);

  for (const room of ROOMS) {
    if (room.isClosed) continue;
    const { minCol, maxCol, minRow, maxRow } = room.bounds;
    if (col >= minCol && col <= maxCol && row >= minRow && row <= maxRow) {
      return room;
    }
  }
  return null;
}
