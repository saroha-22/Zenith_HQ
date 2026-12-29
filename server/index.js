const http = require('http');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

function loadFloor2Layout() {
  const candidates = [
    path.join(__dirname, 'floor2-layout.json'),
    path.join(__dirname, '..', 'client', 'src', 'game', 'floor2-layout.json'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (err) {
      console.warn(`Could not read layout from ${file}:`, err.message);
    }
  }
  return {
    tileSize: 32,
    width: 44,
    height: 100,
    spawn: [13, 95],
    rooms: [],
  };
}

const FLOOR2 = loadFloor2Layout();
const TILE_SIZE = FLOOR2.tileSize || 32;
const MAP_WIDTH = (FLOOR2.width || 44) * TILE_SIZE;
const MAP_HEIGHT = (FLOOR2.height || 100) * TILE_SIZE;

const PORT = process.env.PORT || 3001;
const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

const app = express();

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', CLIENT_URL);
  res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

app.get('/', (req, res) => {
  const studyRooms = {};
  for (const roomName of STUDY_ROOMS) {
    studyRooms[roomName] = getRoomMembers(roomName).length;
  }
  res.status(200).json({
    status: 'ok',
    app: 'Zenith HQ',
    online: players.size,
    studyRooms,
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CLIENT_URL,
    methods: ['GET', 'POST'],
  },
});

const PLAYER_COLORS = [
  '#38bdf8',
  '#34d399',
  '#f472b6',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#60a5fa',
];

const FACES = ['🙂', '😎', '🤓', '🥳', '🐱', '🦊'];
const CHARACTER_IDS = ['hoodie', 'uniform', 'tshirt', 'jacket', 'kurta', 'sports'];
const CHARACTER_ID_SET = new Set(CHARACTER_IDS);
const LEGACY_FACE_TO_CHARACTER = {
  '🙂': 'hoodie',
  '🤓': 'uniform',
  '🥳': 'tshirt',
  '😎': 'jacket',
  '🐱': 'kurta',
  '🦊': 'sports',
};
const STUDY_ROOMS = new Set(
  (FLOOR2.rooms || [])
    .filter((r) => r.side !== null && r.type === 'study')
    .map((r) => r.name),
);
const ATRIUM_BLOCK = (FLOOR2.blocks || []).find((b) => b.type === 'atrium');
const BENCH_SEATS = new Map();
if (ATRIUM_BLOCK) {
  const [ax, ay, aw, ah] = ATRIUM_BLOCK.rect;
  [0.125, 0.375, 0.625, 0.875].forEach((frac, i) => {
    BENCH_SEATS.set(`bench_l_${i}`, {
      id: `bench_l_${i}`,
      x: Math.round(ax * TILE_SIZE - 17),
      y: Math.round((ay + ah * frac) * TILE_SIZE),
      facing: -1,
    });
  });
  [0.375, 0.625].forEach((frac, i) => {
    BENCH_SEATS.set(`bench_r_${i}`, {
      id: `bench_r_${i}`,
      x: Math.round((ax + aw) * TILE_SIZE + 17),
      y: Math.round((ay + ah * frac) * TILE_SIZE),
      facing: 1,
    });
  });
}
const occupiedSeats = new Map(); // seatId -> socketId

// Anoop bot (lives strictly inside Zenith Office, read by name from floor2-layout.json)
const OFFICE_ROOM = (FLOOR2.rooms || []).find((r) => r.name === 'Zenith Office');
const OFFICE_BOUNDS = OFFICE_ROOM
  ? {
      minX: (OFFICE_ROOM.rect[0] + 1) * TILE_SIZE + 16,
      maxX: (OFFICE_ROOM.rect[0] + OFFICE_ROOM.rect[2] - 1) * TILE_SIZE - 16,
      minY: (OFFICE_ROOM.rect[1] + 1) * TILE_SIZE + 20,
      maxY: (OFFICE_ROOM.rect[1] + OFFICE_ROOM.rect[3] - 1) * TILE_SIZE - 16,
    }
  : null;
const MAX_HEALTH = 10;
const HIT_DAMAGE = 2;
const HIT_COOLDOWN_MS = 1000;
const HIT_RANGE = 42;
const HEAL_DELAY_MS = 3000;

const randomOfficePoint = () => {
  if (!OFFICE_BOUNDS) return { x: 0, y: 0 };
  return {
    x: Math.round(OFFICE_BOUNDS.minX + Math.random() * (OFFICE_BOUNDS.maxX - OFFICE_BOUNDS.minX)),
    y: Math.round(OFFICE_BOUNDS.minY + Math.random() * (OFFICE_BOUNDS.maxY - OFFICE_BOUNDS.minY)),
  };
};

const anoop = OFFICE_BOUNDS
  ? {
      x: Math.round((OFFICE_BOUNDS.minX + OFFICE_BOUNDS.maxX) / 2),
      y: Math.round((OFFICE_BOUNDS.minY + OFFICE_BOUNDS.maxY) / 2),
      facing: 1,
      angry: false,
      targetId: null,
      roamTarget: randomOfficePoint(),
      lastHitAt: 0,
    }
  : null;

function clampToOffice(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function isPlayerInOffice(p) {
  if (!p || !OFFICE_BOUNDS) return false;
  if (p.room === 'Zenith Office') return true;
  return (
    p.x >= OFFICE_BOUNDS.minX - 12 &&
    p.x <= OFFICE_BOUNDS.maxX + 12 &&
    p.y >= OFFICE_BOUNDS.minY - 12 &&
    p.y <= OFFICE_BOUNDS.maxY + 12
  );
}

function getAnoopPublicState() {
  if (!anoop) return null;
  return {
    x: Math.round(anoop.x),
    y: Math.round(anoop.y),
    facing: anoop.facing,
    angry: anoop.angry,
    targetId: anoop.targetId,
  };
}

const ANOOP_TICK_MS = 100;
if (anoop && OFFICE_BOUNDS) {
  setInterval(() => {
    const now = Date.now();
    const dt = ANOOP_TICK_MS / 1000;

    // 1. Handle out-of-office health refill for alive damaged players
    for (const p of players.values()) {
      if (p.isDead) continue;
      if (isPlayerInOffice(p)) {
        p.leftOfficeAt = 0;
      } else if (p.health < MAX_HEALTH) {
        if (!p.leftOfficeAt) {
          p.leftOfficeAt = now;
        } else if (now - p.leftOfficeAt >= HEAL_DELAY_MS) {
          p.health = MAX_HEALTH;
          p.leftOfficeAt = 0;
          io.to('campus').emit('player:health', {
            id: p.id,
            health: p.health,
            isDead: false,
          });
          broadcastState();
        }
      }
    }

    // 2. Find nearest alive player inside Zenith Office
    let nearest = null;
    let nearestDist = Infinity;
    for (const p of players.values()) {
      if (p.isDead || !isPlayerInOffice(p)) continue;
      const d = Math.hypot(p.x - anoop.x, p.y - anoop.y);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = p;
      }
    }

    if (nearest) {
      anoop.angry = true;
      anoop.targetId = nearest.id;
      const dx = nearest.x - anoop.x;
      const dy = nearest.y - anoop.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 1) anoop.facing = dx < 0 ? -1 : 1;

      if (dist > 24) {
        const chaseSpeed = 115;
        anoop.x = clampToOffice(
          anoop.x + (dx / dist) * chaseSpeed * dt,
          OFFICE_BOUNDS.minX,
          OFFICE_BOUNDS.maxX,
        );
        anoop.y = clampToOffice(
          anoop.y + (dy / dist) * chaseSpeed * dt,
          OFFICE_BOUNDS.minY,
          OFFICE_BOUNDS.maxY,
        );
      }

      if (dist <= HIT_RANGE && now - anoop.lastHitAt >= HIT_COOLDOWN_MS) {
        anoop.lastHitAt = now;
        nearest.health = Math.max(0, nearest.health - HIT_DAMAGE);
        nearest.leftOfficeAt = 0;
        io.to('campus').emit('anoop:hit', {
          targetId: nearest.id,
          damage: HIT_DAMAGE,
          health: nearest.health,
          x: Math.round(anoop.x),
          y: Math.round(anoop.y),
        });
        if (nearest.health <= 0) {
          nearest.isDead = true;
          if (nearest.seatId) {
            if (occupiedSeats.get(nearest.seatId) === nearest.id) {
              occupiedSeats.delete(nearest.seatId);
            }
            nearest.seatId = null;
          }
          io.to('campus').emit('player:died', { id: nearest.id });
        }
        broadcastState();
      }
    } else {
      anoop.angry = false;
      anoop.targetId = null;
      const dx = anoop.roamTarget.x - anoop.x;
      const dy = anoop.roamTarget.y - anoop.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) {
        anoop.roamTarget = randomOfficePoint();
      } else {
        const roamSpeed = 48;
        if (Math.abs(dx) > 1) anoop.facing = dx < 0 ? -1 : 1;
        anoop.x = clampToOffice(
          anoop.x + (dx / dist) * roamSpeed * dt,
          OFFICE_BOUNDS.minX,
          OFFICE_BOUNDS.maxX,
        );
        anoop.y = clampToOffice(
          anoop.y + (dy / dist) * roamSpeed * dt,
          OFFICE_BOUNDS.minY,
          OFFICE_BOUNDS.maxY,
        );
      }
    }

    if (players.size > 0) {
      io.to('campus').emit('anoop:state', getAnoopPublicState());
    }
  }, ANOOP_TICK_MS).unref();
}
const SPAWN_POINT = {
  x: Math.round((FLOOR2.spawn?.[0] ?? 13) * TILE_SIZE + TILE_SIZE / 2),
  y: Math.round((FLOOR2.spawn?.[1] ?? 95) * TILE_SIZE + TILE_SIZE / 2),
  room: 'Corridor',
};
const MIN_MOVE_INTERVAL_MS = 35;
const STATE_DEBOUNCE_MS = 50;
const CHAT_MAX_LEN = 200;
const CHAT_RATE_LIMIT_MS = 1000;
const CHAT_HISTORY_LIMIT = 50;
const CHAT_TTL_MS = 10 * 60 * 1000; // Auto-delete messages after 10 minutes
const players = new Map();
const lastMoveAt = new Map();
const lastChatAt = new Map();
const chatHistory = [];
let colorIndex = 0;
let stateTimer = null;

function pruneExpiredChats(now = Date.now()) {
  const cutoff = now - CHAT_TTL_MS;
  while (chatHistory.length > 0 && chatHistory[0].ts <= cutoff) {
    chatHistory.shift();
  }
  return cutoff;
}

setInterval(() => {
  const before = chatHistory.length;
  const cutoff = pruneExpiredChats();
  if (chatHistory.length !== before) {
    io.to('campus').emit('chat:prune', { cutoff });
  }
}, 30 * 1000).unref();

function shouldReceiveMove(viewer, mover) {
  return Boolean(viewer) && viewer.id !== mover.id;
}

function getRoomMembers(roomName) {
  const members = [];
  for (const p of players.values()) {
    if (p.room === roomName) {
      members.push({
        id: p.id,
        name: p.name,
        color: p.color,
        face: p.face,
        characterId: p.characterId,
      });
    }
  }
  return members;
}

function syncStudyRoomMembership(socket, prevRoom, nextRoom) {
  if (prevRoom === nextRoom) return;

  if (STUDY_ROOMS.has(prevRoom)) {
    socket.leave(prevRoom);
    socket.emit('studyRoomLeft', { room: prevRoom });
    io.to(prevRoom).emit('studyRoomUpdated', {
      room: prevRoom,
      members: getRoomMembers(prevRoom),
    });
  }

  if (STUDY_ROOMS.has(nextRoom)) {
    socket.join(nextRoom);
    const members = getRoomMembers(nextRoom);
    socket.emit('studyRoomJoined', { room: nextRoom, members });
    io.to(nextRoom).emit('studyRoomUpdated', {
      room: nextRoom,
      members,
    });
  }
}

function broadcastState() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    io.emit('stateUpdate', {
      players: Array.from(players.values()),
    });
  }, STATE_DEBOUNCE_MS);
}

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  socket.on('join', ({ name } = {}) => {
    const cleanName = typeof name === 'string' && name.trim()
      ? name.trim().slice(0, 20)
      : 'Student';

    const picked = socket.handshake.auth || {};
    const color = PLAYER_COLORS.includes(picked.color)
      ? picked.color
      : PLAYER_COLORS[colorIndex++ % PLAYER_COLORS.length];
    const face = FACES.includes(picked.face) ? picked.face : FACES[0];
    const characterId = CHARACTER_ID_SET.has(picked.characterId)
      ? picked.characterId
      : (LEGACY_FACE_TO_CHARACTER[picked.face] || CHARACTER_IDS[0]);

    const player = {
      id: socket.id,
      name: cleanName,
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y,
      color,
      face,
      characterId,
      room: SPAWN_POINT.room,
      seatId: null,
      sitFacing: 1,
      health: MAX_HEALTH,
      isDead: false,
      leftOfficeAt: 0,
    };

    players.set(socket.id, player);
    socket.join('campus');
    pruneExpiredChats();
    socket.emit('currentPlayers', Array.from(players.values()));
    if (anoop) socket.emit('anoop:state', getAnoopPublicState());
    socket.emit('chat:history', chatHistory);
    socket.broadcast.emit('playerJoined', player);
    broadcastState();
  });

  socket.on('move', ({ x, y, room } = {}) => {
    const player = players.get(socket.id);
    if (!player || player.isDead) return;

    const nextRoom = typeof room === 'string' || room === null ? room : player.room;
    const prevRoom = player.room;
    if (player.seatId) {
      const seat = BENCH_SEATS.get(player.seatId);
      if (!seat || Math.hypot(x - seat.x, y - seat.y) > 6) {
        releaseSeat(player);
      }
    }
    const now = Date.now();
    const last = lastMoveAt.get(socket.id) || 0;
    if (nextRoom === prevRoom && now - last < MIN_MOVE_INTERVAL_MS) {
      return;
    }
    lastMoveAt.set(socket.id, now);

    if (typeof x === 'number' && Number.isFinite(x)) {
      player.x = Math.max(0, Math.min(MAP_WIDTH, Math.round(x)));
    }
    if (typeof y === 'number' && Number.isFinite(y)) {
      player.y = Math.max(0, Math.min(MAP_HEIGHT, Math.round(y)));
    }
    player.room = nextRoom;

    const payload = {
      id: socket.id,
      x: player.x,
      y: player.y,
      room: player.room,
    };

    for (const [viewerId, viewer] of players.entries()) {
      if (shouldReceiveMove(viewer, player)) {
        io.to(viewerId).emit('playerMoved', payload);
      }
    }

    if (prevRoom !== player.room) {
      syncStudyRoomMembership(socket, prevRoom, player.room);
      broadcastState();
    }
  });

  const releaseSeat = (player) => {
    if (!player || !player.seatId) return false;
    const prevSeatId = player.seatId;
    if (occupiedSeats.get(prevSeatId) === player.id) {
      occupiedSeats.delete(prevSeatId);
    }
    player.seatId = null;
    io.to('campus').emit('playerStood', { id: player.id, seatId: prevSeatId });
    return true;
  };

  socket.on('sit', ({ seatId } = {}) => {
    const player = players.get(socket.id);
    if (!player || typeof seatId !== 'string') return;
    const seat = BENCH_SEATS.get(seatId);
    if (!seat) return;

    // One person per seat
    const holder = occupiedSeats.get(seatId);
    if (holder && holder !== socket.id) return;

    // Must be reasonably close to the bench
    if (Math.hypot(player.x - seat.x, player.y - seat.y) > 96) return;

    if (player.seatId && player.seatId !== seatId) {
      releaseSeat(player);
    }

    occupiedSeats.set(seatId, socket.id);
    player.seatId = seatId;
    player.sitFacing = seat.facing;
    player.x = seat.x;
    player.y = seat.y;

    io.to('campus').emit('playerSat', {
      id: socket.id,
      seatId,
      x: seat.x,
      y: seat.y,
      facing: seat.facing,
    });
    broadcastState();
  });

  socket.on('stand', () => {
    const player = players.get(socket.id);
    if (releaseSeat(player)) {
      broadcastState();
    }
  });

  socket.on('player:respawn', () => {
    const player = players.get(socket.id);
    if (!player || !player.isDead) return;
    releaseSeat(player);
    player.isDead = false;
    player.health = MAX_HEALTH;
    player.leftOfficeAt = 0;
    player.x = SPAWN_POINT.x;
    player.y = SPAWN_POINT.y;
    player.room = SPAWN_POINT.room;
    io.to('campus').emit('player:respawned', {
      id: player.id,
      x: player.x,
      y: player.y,
      room: player.room,
      health: player.health,
    });
    broadcastState();
  });

  socket.on('disconnect', (reason) => {
    console.log(`Socket disconnected: ${socket.id} (${reason})`);
    lastMoveAt.delete(socket.id);
    lastChatAt.delete(socket.id);
    const player = players.get(socket.id);
    if (player) {
      releaseSeat(player);
      const prevRoom = player.room;
      players.delete(socket.id);
      if (STUDY_ROOMS.has(prevRoom)) {
        io.to(prevRoom).emit('studyRoomUpdated', {
          room: prevRoom,
          members: getRoomMembers(prevRoom),
        });
      }
      io.emit('playerLeft', socket.id);
      broadcastState();
    }
  });

  // WebRTC signalling (direct peer-to-peer relay)
  socket.on('webrtc-offer', ({ to, offer } = {}) => {
    if (!to || !offer || !players.has(to)) return;
    io.to(to).emit('webrtc-offer', { from: socket.id, offer });
  });

  socket.on('webrtc-answer', ({ to, answer } = {}) => {
    if (!to || !answer || !players.has(to)) return;
    io.to(to).emit('webrtc-answer', { from: socket.id, answer });
  });

  socket.on('webrtc-ice-candidate', ({ to, candidate } = {}) => {
    if (!to || !candidate || !players.has(to)) return;
    io.to(to).emit('webrtc-ice-candidate', { from: socket.id, candidate });
  });

  socket.on('media-status', ({ micEnabled, muted, camEnabled } = {}) => {
    const player = players.get(socket.id);
    if (!player) return;
    if (typeof micEnabled === 'boolean') player.micEnabled = micEnabled;
    if (typeof muted === 'boolean') player.muted = muted;
    if (typeof camEnabled === 'boolean') player.camEnabled = camEnabled;
    socket.broadcast.emit('peerMediaStatus', {
      id: socket.id,
      micEnabled: Boolean(player.micEnabled),
      muted: Boolean(player.muted),
      camEnabled: Boolean(player.camEnabled),
    });
  });

  // Study room video signalling (strictly isolated to same study room)
  const canShareVideo = (fromId, toId) => {
    const sender = players.get(fromId);
    const receiver = players.get(toId);
    if (!sender || !receiver) return false;
    return STUDY_ROOMS.has(sender.room) && sender.room === receiver.room;
  };

  socket.on('video-offer', ({ to, offer } = {}) => {
    if (!to || !offer || !canShareVideo(socket.id, to)) return;
    io.to(to).emit('video-offer', { from: socket.id, offer });
  });

  socket.on('video-answer', ({ to, answer } = {}) => {
    if (!to || !answer || !canShareVideo(socket.id, to)) return;
    io.to(to).emit('video-answer', { from: socket.id, answer });
  });

  socket.on('video-ice-candidate', ({ to, candidate } = {}) => {
    if (!to || !candidate || !canShareVideo(socket.id, to)) return;
    io.to(to).emit('video-ice-candidate', { from: socket.id, candidate });
  });

  // Public text chat (in-memory last 50 messages, 1 msg/sec, max 200 chars)
  socket.on('chat:send', (payload = {}) => {
    const player = players.get(socket.id);
    if (!player) return;

    const rawText = typeof payload?.text === 'string' ? payload.text : '';
    const cleanText = rawText.trim().slice(0, CHAT_MAX_LEN);
    if (!cleanText) return;

    const now = Date.now();
    const last = lastChatAt.get(socket.id) || 0;
    if (now - last < CHAT_RATE_LIMIT_MS) return;
    lastChatAt.set(socket.id, now);

    const message = {
      id: `${now}-${socket.id.slice(0, 6)}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: socket.id,
      name: player.name,
      color: player.color,
      face: player.face,
      characterId: player.characterId,
      text: cleanText,
      ts: now,
    };

    pruneExpiredChats(now);
    chatHistory.push(message);
    if (chatHistory.length > CHAT_HISTORY_LIMIT) {
      chatHistory.shift();
    }

    io.to('campus').emit('chat:message', message);
  });
});

server.listen(PORT, () => {
  console.log(`Zenith HQ server listening on http://localhost:${PORT}`);
});
