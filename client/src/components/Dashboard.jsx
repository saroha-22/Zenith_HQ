import { useEffect, useState } from 'react';
import { ROOMS } from '../game/campusMap';
import CharacterAvatar from './CharacterAvatar';

export default function Dashboard({
  playerName,
  avatar,
  serverUrl,
  onEnterCampus,
  onEditProfile,
}) {
  const [serverStatus, setServerStatus] = useState('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${serverUrl}/`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setServerStatus('online');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setServerStatus('offline');
        }
      });

    return () => controller.abort();
  }, [serverUrl]);

  const statusLabel =
    serverStatus === 'online'
      ? 'Server Online'
      : serverStatus === 'checking'
        ? 'Checking Server...'
        : 'Server Offline';

  return (
    <main className="dashboard-screen">
      <section className="dashboard-card">
        <div className="dashboard-header">
          <div className="dashboard-profile">
            <div className="dashboard-avatar-wrap">
              <CharacterAvatar
                characterId={avatar.characterId}
                color={avatar.color}
                size={58}
                walking={true}
              />
            </div>
            <div>
              <span className="entry-badge">Student Dashboard</span>
              <h1 className="dashboard-title">Welcome, {playerName}</h1>
              <p className="dashboard-subtitle">
                Ready to explore Zenith HQ and join classmates?
              </p>
            </div>
          </div>

          <span className={`server-pill ${serverStatus}`}>
            <span className="server-dot" />
            {statusLabel}
          </span>
        </div>

        <div className="dashboard-grid">
          <div className="dashboard-panel">
            <h2 className="panel-title">Campus Areas</h2>
            <ul className="dashboard-rooms">
              {ROOMS.filter((room) => !room.isClosed).map((room) => (
                <li key={room.id} className="dashboard-room-item">
                  <span>{room.name}</span>
                  {room.isStudyRoom && (
                    <span className="study-badge">Study Room</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="dashboard-panel">
            <h2 className="panel-title">Quick Guide</h2>
            <ul className="dashboard-tips">
              <li>Use <strong>Arrow keys</strong> or <strong>WASD</strong> to walk around.</li>
              <li>The camera smoothly follows your avatar across campus.</li>
              <li>Walk into any <strong>Study</strong> pod to join automatically.</li>
              <li>Your name and avatar are saved automatically in your browser and Supabase.</li>
            </ul>
          </div>
        </div>

        {serverStatus === 'offline' && (
          <p className="dashboard-warning">
            Could not reach the campus server at <code>{serverUrl}</code>. Start
            the server before entering if you want live multiplayer.
          </p>
        )}

        <div className="dashboard-actions">
          <button
            className="leave-button"
            type="button"
            onClick={onEditProfile}
          >
            Edit Profile
          </button>
          <button
            className="entry-button dashboard-enter-btn"
            type="button"
            onClick={onEnterCampus}
          >
            Enter Campus
          </button>
        </div>
      </section>
    </main>
  );
}
