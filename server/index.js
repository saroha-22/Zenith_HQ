const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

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
const STUDY_ROOMS = new Set(['Study Room A', 'Study Room B']);
const SPAWN_POINT = { x: 400, y: 464, room: 'Entrance' };
const players = new Map();
let colorIndex = 0;

function getRoomMembers(roomName) {
  const members = [];
  for (const p of players.values()) {
    if (p.room === roomName) {
      members.push({ id: p.id, name: p.name, color: p.color, face: p.face });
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
  io.emit('stateUpdate', {
    players: Array.from(players.values()),
  });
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

    const player = {
      id: socket.id,
      name: cleanName,
      x: SPAWN_POINT.x,
      y: SPAWN_POINT.y,
      color,
      face,
      room: SPAWN_POINT.room,
    };

    players.set(socket.id, player);
    socket.emit('currentPlayers', Array.from(players.values()));
    socket.broadcast.emit('playerJoined', player);
    broadcastState();
  });

  socket.on('move', ({ x, y, room } = {}) => {
    const player = players.get(socket.id);
    if (!player) return;

    const prevRoom = player.room;
    if (typeof x === 'number') player.x = x;
    if (typeof y === 'number') player.y = y;
    if (typeof room === 'string' || room === null) player.room = room;

    socket.broadcast.emit('playerMoved', {
      id: socket.id,
      x: player.x,
      y: player.y,
      room: player.room,
    });

    if (prevRoom !== player.room) {
      syncStudyRoomMembership(socket, prevRoom, player.room);
      broadcastState();
    }
  });

  socket.on('disconnect', (reason) => {
    console.log(`Socket disconnected: ${socket.id} (${reason})`);
    const player = players.get(socket.id);
    if (player) {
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
});

server.listen(PORT, () => {
  console.log(`Zenith HQ server listening on http://localhost:${PORT}`);
});
