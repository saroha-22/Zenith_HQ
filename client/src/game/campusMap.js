export const MAP_COLS = 25;
export const MAP_ROWS = 18;
export const TILE_SIZE = 32;
export const MAP_WIDTH = MAP_COLS * TILE_SIZE; // 800
export const MAP_HEIGHT = MAP_ROWS * TILE_SIZE; // 576

export const SPAWN_POINT = {
  x: 12 * TILE_SIZE + TILE_SIZE / 2, // col 12 center = 400
  y: 14 * TILE_SIZE + TILE_SIZE / 2, // row 14 center = 464
};

export const ROOMS = [
  {
    id: 'library',
    name: 'Library',
    isStudyRoom: false,
    color: 0x3b2f2f,
    bounds: { minCol: 1, maxCol: 11, minRow: 1, maxRow: 5 },
    labelPos: { x: 6 * TILE_SIZE, y: 1.5 * TILE_SIZE },
  },
  {
    id: 'classroom',
    name: 'Classroom',
    isStudyRoom: false,
    color: 0x1e3a5f,
    bounds: { minCol: 13, maxCol: 23, minRow: 1, maxRow: 5 },
    labelPos: { x: 18 * TILE_SIZE, y: 1.5 * TILE_SIZE },
  },
  {
    id: 'corridor',
    name: 'Corridor',
    isStudyRoom: false,
    color: 0x263244,
    bounds: { minCol: 1, maxCol: 23, minRow: 7, maxRow: 10 },
    labelPos: { x: 12.5 * TILE_SIZE, y: 9 * TILE_SIZE },
  },
  {
    id: 'study_a',
    name: 'Study Room A',
    isStudyRoom: true,
    color: 0x134e4a,
    bounds: { minCol: 1, maxCol: 7, minRow: 12, maxRow: 16 },
    labelPos: { x: 4.5 * TILE_SIZE, y: 12.6 * TILE_SIZE },
  },
  {
    id: 'entrance',
    name: 'Entrance',
    isStudyRoom: false,
    color: 0x423824,
    bounds: { minCol: 9, maxCol: 15, minRow: 12, maxRow: 16 },
    labelPos: { x: 12.5 * TILE_SIZE, y: 12.6 * TILE_SIZE },
  },
  {
    id: 'study_b',
    name: 'Study Room B',
    isStudyRoom: true,
    color: 0x312e81,
    bounds: { minCol: 17, maxCol: 23, minRow: 12, maxRow: 16 },
    labelPos: { x: 20.5 * TILE_SIZE, y: 12.6 * TILE_SIZE },
  },
];

export const STUDY_ROOMS = ROOMS.filter((room) => room.isStudyRoom);

const DOOR_TILES = new Set([
  // Library door (row 6, cols 5-6)
  '5,6',
  '6,6',
  // Classroom door (row 6, cols 17-18)
  '17,6',
  '18,6',
  // Study Room A door (row 11, cols 3-4)
  '3,11',
  '4,11',
  // Entrance opening (row 11, cols 11-13)
  '11,11',
  '12,11',
  '13,11',
  // Study Room B door (row 11, cols 19-20)
  '19,11',
  '20,11',
]);

export function buildMapGrid() {
  const grid = [];

  for (let row = 0; row < MAP_ROWS; row++) {
    const rowTiles = [];
    for (let col = 0; col < MAP_COLS; col++) {
      // Outer boundary walls
      if (row === 0 || row === MAP_ROWS - 1 || col === 0 || col === MAP_COLS - 1) {
        rowTiles.push('wall');
        continue;
      }

      // Doors
      if (DOOR_TILES.has(`${col},${row}`)) {
        rowTiles.push('door');
        continue;
      }

      // Top horizontal wall separating top rooms from corridor (row 6)
      if (row === 6) {
        rowTiles.push('wall');
        continue;
      }

      // Vertical wall separating Library and Classroom (col 12, rows 1-5)
      if (row >= 1 && row <= 5 && col === 12) {
        rowTiles.push('wall');
        continue;
      }

      // Bottom horizontal wall separating corridor from bottom rooms (row 11)
      if (row === 11) {
        rowTiles.push('wall');
        continue;
      }

      // Vertical walls separating Study Room A, Entrance, Study Room B (cols 8 and 16, rows 12-16)
      if (row >= 12 && row <= 16 && (col === 8 || col === 16)) {
        rowTiles.push('wall');
        continue;
      }

      // Interior floors
      if (row >= 1 && row <= 5) {
        rowTiles.push(col < 12 ? 'library' : 'classroom');
      } else if (row >= 7 && row <= 10) {
        rowTiles.push('corridor');
      } else {
        if (col < 8) rowTiles.push('study_a');
        else if (col < 16) rowTiles.push('entrance');
        else rowTiles.push('study_b');
      }
    }
    grid.push(rowTiles);
  }

  return grid;
}

export function getRoomAtPosition(x, y) {
  const col = Math.floor(x / TILE_SIZE);
  const row = Math.floor(y / TILE_SIZE);

  for (const room of ROOMS) {
    const { minCol, maxCol, minRow, maxRow } = room.bounds;
    if (col >= minCol && col <= maxCol && row >= minRow && row <= maxRow) {
      return room;
    }
  }
  return null;
}
