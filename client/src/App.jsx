import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import CampusCanvas from './components/CampusCanvas';
import { STUDY_ROOMS } from './game/campusMap';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const STUDY_ROOM_NAMES = new Set(STUDY_ROOMS.map((r) => r.name));

export default function App() {
  const [nameInput, setNameInput] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [error, setError] = useState('');
  const [socket, setSocket] = useState(null);
  const [players, setPlayers] = useState([]);
  const [currentRoom, setCurrentRoom] = useState('Entrance');

  useEffect(() => {
    if (!playerName) return;

    const s = io(SERVER_URL);
    setSocket(s);

    s.on('connect', () => {
      s.emit('join', { name: playerName });
    });

    s.on('stateUpdate', ({ players: list }) => {
      if (Array.isArray(list)) {
        setPlayers(list);
      }
    });

    return () => {
      s.disconnect();
      setSocket(null);
      setPlayers([]);
    };
  }, [playerName]);

  const handleRoomChange = useCallback((roomName) => {
    setCurrentRoom(roomName);
  }, []);

  const handleEnter = (e) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Please enter your name to enter the campus.');
      return;
    }
    setError('');
    setCurrentRoom('Entrance');
    setPlayerName(trimmed);
  };

  const handleLeave = () => {
    setPlayerName('');
    setNameInput('');
    setError('');
  };

  if (!playerName) {
    return (
      <main className="entry-screen">
        <section className="entry-card">
          <span className="entry-badge">2D Virtual College Campus</span>
          <h1 className="entry-title">Zenith HQ</h1>
          <p className="entry-subtitle">
            Explore the campus, meet classmates, and collaborate in study rooms.
          </p>

          <form className="entry-form" onSubmit={handleEnter}>
            <label className="entry-label" htmlFor="student-name">
              Your Name
            </label>
            <input
              id="student-name"
              className="entry-input"
              type="text"
              placeholder="e.g. Alex"
              maxLength={20}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              autoFocus
            />
            {error && <p className="entry-error">{error}</p>}
            <button className="entry-button" type="submit">
              Enter Campus
            </button>
          </form>
        </section>
      </main>
    );
  }

  const inStudyRoom = STUDY_ROOM_NAMES.has(currentRoom);

  return (
    <div className="campus-shell">
      <header className="campus-header">
        <div className="campus-brand">
          <h1>Zenith HQ</h1>
          <span className="campus-tag">{players.length} Online</span>
        </div>
        <div className="campus-user">
          <span>
            Signed in as <strong>{playerName}</strong>
          </span>
          <button className="leave-button" type="button" onClick={handleLeave}>
            Leave Campus
          </button>
        </div>
      </header>

      <main className="campus-main">
        <div className="campus-stage">
          <CampusCanvas
            playerName={playerName}
            socket={socket}
            onRoomChange={handleRoomChange}
          />
          <p className="campus-hint">
            Use Arrow keys or WASD to move. Walk into Study Room A or B to join!
          </p>
        </div>

        <aside className="campus-sidebar">
          <section className="panel">
            <h2 className="panel-title">Your Location</h2>
            <div className={`location-box${inStudyRoom ? ' in-study' : ''}`}>
              {inStudyRoom ? `Joined: ${currentRoom}` : currentRoom}
            </div>
          </section>

          <section className="panel">
            <h2 className="panel-title">
              Online Users
              <span className="count-pill">{players.length}</span>
            </h2>
            <ul className="user-list">
              {players.map((p) => (
                <li key={p.id} className="user-item">
                  <span className="user-info">
                    <span
                      className="user-dot"
                      style={{ backgroundColor: p.color || '#38bdf8' }}
                    />
                    {p.name}
                    {socket && p.id === socket.id ? ' (You)' : ''}
                  </span>
                  <span className="user-room">{p.room || 'Campus'}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <h2 className="panel-title">
              Study Rooms
              <span className="count-pill">{STUDY_ROOMS.length}</span>
            </h2>
            <ul className="room-list">
              {STUDY_ROOMS.map((room) => {
                const members = players.filter((p) => p.room === room.name);
                const isActive = currentRoom === room.name;
                return (
                  <li
                    key={room.id}
                    className={`room-card${isActive ? ' active' : ''}`}
                  >
                    <div className="room-card-header">
                      <span>{room.name}</span>
                      <span className="count-pill">{members.length}</span>
                    </div>
                    <p className="room-members">
                      {members.length > 0
                        ? members.map((m) => m.name).join(', ')
                        : 'Empty — walk in to join'}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </main>
    </div>
  );
}
