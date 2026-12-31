import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import CampusCanvas from './components/CampusCanvas';
import Dashboard from './components/Dashboard';
import VoiceChatPanel from './components/VoiceChatPanel';
import StudyRoomVideo from './components/StudyRoomVideo';
import PublicChat from './components/PublicChat';
import CharacterAvatar from './components/CharacterAvatar';
import { STUDY_ROOMS } from './game/campusMap';
import {
  COLORS,
  CHARACTERS,
  DEFAULT_CHARACTER_ID,
  normalizeCharacterId,
} from './utils/characters';
import { supabase } from './utils/supabase';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const STUDY_ROOM_NAMES = new Set(STUDY_ROOMS.map((r) => r.name));
// Toggle to false and push to bring the live website back online
const SITE_OFFLINE = false;

function savedAvatar() {
  try {
    const a = JSON.parse(localStorage.getItem('avatar'));
    const color = COLORS.includes(a?.color) ? a.color : COLORS[0];
    const characterId = normalizeCharacterId(a?.characterId || a?.face);
    return { color, characterId };
  } catch {
    // storage unavailable or empty
  }
  return { color: COLORS[0], characterId: DEFAULT_CHARACTER_ID };
}

// Load this browser's saved profile (null if there is none yet)
async function loadProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;

  // Prefer character_id if the column exists; fall back to existing (name, color, face)
  let { data, error } = await supabase
    .from('profiles')
    .select('name, color, face, character_id')
    .eq('id', session.user.id)
    .maybeSingle();

  if (error) {
    const fallback = await supabase
      .from('profiles')
      .select('name, color, face')
      .eq('id', session.user.id)
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    data = fallback.data;
  }
  return data;
}

// Sign in as a guest if needed, then save the name, outfit color, and character
async function saveProfile(name, avatar) {
  let { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    session = data.session;
  }
  const characterId = normalizeCharacterId(avatar.characterId);
  const { error } = await supabase
    .from('profiles')
    .upsert({
      id: session.user.id,
      name,
      color: avatar.color,
      face: characterId,
      character_id: characterId,
    });

  // Backwards compatible if character_id column hasn't been added yet
  if (error) {
    const fallback = await supabase
      .from('profiles')
      .upsert({
        id: session.user.id,
        name,
        color: avatar.color,
        face: characterId,
      });
    if (fallback.error) throw fallback.error;
  }
}

const pick = (on, background) => ({
  width: 38,
  height: 38,
  borderRadius: '50%',
  cursor: 'pointer',
  fontSize: 20,
  background,
  border: on ? '3px solid #fff' : '3px solid transparent',
});

export default function App() {
  const [avatar, setAvatar] = useState(savedAvatar);
  const [nameInput, setNameInput] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [screen, setScreen] = useState('entry'); // 'entry' | 'dashboard' | 'campus'
  const [error, setError] = useState('');
  const [socket, setSocket] = useState(null);
  const [players, setPlayers] = useState([]);
  const [currentRoom, setCurrentRoom] = useState('Corridor');
  const [joinedStudyRoom, setJoinedStudyRoom] = useState(null);
  const [studyRoomMembers, setStudyRoomMembers] = useState([]);
  const joinedStudyRoomRef = useRef(null);
  // true once the player has changed something, so a slow load can't overwrite it
  const touched = useRef(false);

  useEffect(() => {
    loadProfile()
      .then((profile) => {
        if (!profile || touched.current) return;
        setNameInput(profile.name);
        setAvatar({
          color: COLORS.includes(profile.color) ? profile.color : COLORS[0],
          characterId: normalizeCharacterId(profile.character_id || profile.face),
        });
      })
      .catch((err) => console.warn('Could not load profile:', err.message));
  }, []);

  useEffect(() => {
    if (screen !== 'campus' || !playerName) return;

    const s = io(SERVER_URL, { auth: avatar });
    setSocket(s);

    s.on('connect', () => {
      s.emit('join', { name: playerName });
    });

    s.on('stateUpdate', ({ players: list }) => {
      if (Array.isArray(list)) {
        setPlayers(list);
      }
    });

    s.on('studyRoomJoined', ({ room, members }) => {
      joinedStudyRoomRef.current = room;
      setJoinedStudyRoom(room);
      if (Array.isArray(members)) setStudyRoomMembers(members);
    });

    s.on('studyRoomLeft', () => {
      joinedStudyRoomRef.current = null;
      setJoinedStudyRoom(null);
      setStudyRoomMembers([]);
    });

    s.on('studyRoomUpdated', ({ room, members }) => {
      if (joinedStudyRoomRef.current === room && Array.isArray(members)) {
        setStudyRoomMembers(members);
      }
    });

    return () => {
      s.disconnect();
      joinedStudyRoomRef.current = null;
      setSocket(null);
      setPlayers([]);
      setJoinedStudyRoom(null);
      setStudyRoomMembers([]);
    };
  }, [screen, playerName, avatar]);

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
    setCurrentRoom('Corridor');
    try {
      localStorage.setItem('avatar', JSON.stringify(avatar));
    } catch {
      // not essential
    }
    setPlayerName(trimmed);
    setScreen('dashboard');
    touched.current = true;
    // Saved in the background, so the dashboard opens even if Supabase is down
    saveProfile(trimmed, avatar).catch((err) => console.warn('Could not save profile:', err.message));
  };

  const handleEnterCampus = () => {
    setCurrentRoom('Corridor');
    setScreen('campus');
  };

  const handleEditProfile = () => {
    setError('');
    setScreen('entry');
  };

  const handleLeave = () => {
    setScreen('dashboard');
    setError('');
  };

  if (SITE_OFFLINE) {
    return (
      <main className="entry-screen">
        <section className="entry-card">
          <span className="entry-badge">Maintenance</span>
          <h1 className="entry-title">Zenith HQ is Offline</h1>
          <p className="entry-subtitle">
            The campus is currently closed. Please check back later when it is back online.
          </p>
        </section>
      </main>
    );
  }

  if (screen === 'entry' || !playerName) {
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
              onChange={(e) => { touched.current = true; setNameInput(e.target.value); }}
              autoFocus
            />
            <span className="entry-label">Outfit colour</span>
            <div className="entry-color-row">
              {COLORS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${i + 1}`}
                  aria-pressed={avatar.color === c}
                  style={pick(avatar.color === c, c)}
                  onClick={() => {
                    touched.current = true;
                    setAvatar({ ...avatar, color: c });
                  }}
                />
              ))}
            </div>

            <span className="entry-label">Choose your student</span>
            <div className="character-grid">
              {CHARACTERS.map((ch) => {
                const selected = avatar.characterId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    aria-pressed={selected}
                    className={`character-card${selected ? ' selected' : ''}`}
                    onClick={() => {
                      touched.current = true;
                      setAvatar({ ...avatar, characterId: ch.id });
                    }}
                  >
                    <CharacterAvatar
                      characterId={ch.id}
                      color={avatar.color}
                      size={46}
                      walking={true}
                    />
                    <span className="character-name">{ch.name}</span>
                    <span className="character-sub">{ch.subtitle}</span>
                  </button>
                );
              })}
            </div>
            {error && <p className="entry-error">{error}</p>}
            <button className="entry-button" type="submit">
              Continue to Dashboard
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (screen === 'dashboard') {
    return (
      <Dashboard
        playerName={playerName}
        avatar={avatar}
        serverUrl={SERVER_URL}
        onEnterCampus={handleEnterCampus}
        onEditProfile={handleEditProfile}
      />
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
          <div className="campus-stage-inner">
            <CampusCanvas
              playerName={playerName}
              socket={socket}
              onRoomChange={handleRoomChange}
            />
            <VoiceChatPanel
              socket={socket}
              players={players}
              currentRoom={currentRoom}
            />
          </div>
          <p className="campus-hint">
            Use Arrow keys, WASD, or joystick to move. Walk into any Study pod to join!
          </p>
        </div>

        <aside className="campus-sidebar">
          <section className="panel">
            <h2 className="panel-title">Your Location</h2>
            <div className={`location-box${inStudyRoom ? ' in-study' : ''}`}>
              {inStudyRoom ? `Joined: ${currentRoom}` : currentRoom}
            </div>
          </section>

          <StudyRoomVideo
            socket={socket}
            players={players}
            currentRoom={currentRoom}
          />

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
                const isJoined = joinedStudyRoom === room.name;
                const members =
                  isJoined && studyRoomMembers.length > 0
                    ? studyRoomMembers
                    : players.filter((p) => p.room === room.name);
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

        <div className="public-chat-dock">
          <PublicChat socket={socket} />
        </div>
      </main>
    </div>
  );
}
