import { useState } from 'react';
import CampusCanvas from './components/CampusCanvas';

export default function App() {
  const [nameInput, setNameInput] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [error, setError] = useState('');

  const handleEnter = (e) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Please enter your name to enter the campus.');
      return;
    }
    setError('');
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

  return (
    <div className="campus-shell">
      <header className="campus-header">
        <div className="campus-brand">
          <h1>Zenith HQ</h1>
          <span className="campus-tag">Virtual Campus</span>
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
          <CampusCanvas playerName={playerName} />
          <p className="campus-hint">
            Use Arrow keys or WASD to move around Zenith HQ
          </p>
        </div>
      </main>
    </div>
  );
}
