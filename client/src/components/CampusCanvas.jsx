import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import CampusScene from '../game/CampusScene';
import TouchJoystick from './TouchJoystick';

const VIEW_WIDTH = 920;
const VIEW_HEIGHT = 650;

export default function CampusCanvas({ playerName, socket, onRoomChange }) {
  const containerRef = useRef(null);
  const [sitPrompt, setSitPrompt] = useState({ canSit: false, isSitting: false });
  const [status, setStatus] = useState({ health: 10, maxHealth: 10, isDead: false, inOffice: false });

  useEffect(() => {
    const handleSitPrompt = (event) => {
      const d = event?.detail;
      if (!d) return;
      setSitPrompt({ canSit: Boolean(d.canSit), isSitting: Boolean(d.isSitting) });
    };
    const handleStatus = (event) => {
      const d = event?.detail;
      if (!d) return;
      setStatus({
        health: typeof d.health === 'number' ? d.health : 10,
        maxHealth: d.maxHealth || 10,
        isDead: Boolean(d.isDead),
        inOffice: Boolean(d.inOffice),
      });
    };
    window.addEventListener('zenith:sit-prompt', handleSitPrompt);
    window.addEventListener('zenith:player-status', handleStatus);
    return () => {
      window.removeEventListener('zenith:sit-prompt', handleSitPrompt);
      window.removeEventListener('zenith:player-status', handleStatus);
    };
  }, []);

  useEffect(() => {
    if (!containerRef.current || !socket) return;

    const el = containerRef.current;
    const initW = Math.max(320, Math.round(el.clientWidth || VIEW_WIDTH));
    const initH = Math.max(240, Math.round(el.clientHeight || VIEW_HEIGHT));

    const config = {
      type: Phaser.AUTO,
      width: initW,
      height: initH,
      parent: el,
      backgroundColor: '#0f172a',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: initW,
        height: initH,
      },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { y: 0 },
          debug: false,
        },
      },
      scene: [CampusScene],
    };

    const game = new Phaser.Game(config);
    game.registry.set('playerName', playerName);
    game.registry.set('socket', socket);
    game.registry.set('onRoomChange', onRoomChange);

    const handleResize = () => {
      if (!el) return;
      const w = Math.max(320, Math.round(el.clientWidth));
      const h = Math.max(240, Math.round(el.clientHeight));
      game.scale.resize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(el);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      game.destroy(true);
    };
  }, [playerName, socket, onRoomChange]);

  const showHealthBar = status.inOffice || status.health < status.maxHealth;
  const hpPct = Math.max(0, Math.min(100, (status.health / status.maxHealth) * 100));

  return (
    <div className="campus-canvas-wrap">
      <div ref={containerRef} id="phaser-campus" />

      {showHealthBar && !status.isDead && (
        <div className="health-hud" aria-label={`Health ${status.health} of ${status.maxHealth}`}>
          <span className="health-label">HP {status.health}/{status.maxHealth}</span>
          <div className="health-track">
            <div
              className={`health-fill${status.health <= 4 ? ' low' : ''}`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>
      )}

      {!status.isDead && (sitPrompt.canSit || sitPrompt.isSitting) && (
        <button
          type="button"
          className={`sit-button${sitPrompt.isSitting ? ' sitting' : ''}`}
          onClick={() => window.dispatchEvent(new Event('zenith:sit-toggle'))}
        >
          {sitPrompt.isSitting ? 'Stand' : 'Sit (E)'}
        </button>
      )}

      {status.isDead && (
        <div className="respawn-overlay" role="dialog" aria-label="Semester Back">
          <div className="respawn-card">
            <h2 className="respawn-title">Semester Back</h2>
            <p className="respawn-sub">Anoop caught you inside the Zenith Office.</p>
            <button
              type="button"
              className="entry-button respawn-btn"
              onClick={() => window.dispatchEvent(new Event('zenith:respawn'))}
            >
              Respawn
            </button>
          </div>
        </div>
      )}

      <TouchJoystick />
    </div>
  );
}
