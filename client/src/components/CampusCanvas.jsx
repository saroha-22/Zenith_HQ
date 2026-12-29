import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import CampusScene from '../game/CampusScene';
import TouchJoystick from './TouchJoystick';

const VIEW_WIDTH = 800;
const VIEW_HEIGHT = 576;

export default function CampusCanvas({ playerName, socket, onRoomChange }) {
  const containerRef = useRef(null);
  const [sitPrompt, setSitPrompt] = useState({ canSit: false, isSitting: false });

  useEffect(() => {
    const handleSitPrompt = (event) => {
      const d = event?.detail;
      if (!d) return;
      setSitPrompt({ canSit: Boolean(d.canSit), isSitting: Boolean(d.isSitting) });
    };
    window.addEventListener('zenith:sit-prompt', handleSitPrompt);
    return () => window.removeEventListener('zenith:sit-prompt', handleSitPrompt);
  }, []);

  useEffect(() => {
    if (!containerRef.current || !socket) return;

    const config = {
      type: Phaser.AUTO,
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      parent: containerRef.current,
      backgroundColor: '#0f172a',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: VIEW_WIDTH,
        height: VIEW_HEIGHT,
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
      game.scale.refresh();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      game.destroy(true);
    };
  }, [playerName, socket, onRoomChange]);

  return (
    <div className="campus-canvas-wrap">
      <div ref={containerRef} id="phaser-campus" />
      {(sitPrompt.canSit || sitPrompt.isSitting) && (
        <button
          type="button"
          className={`sit-button${sitPrompt.isSitting ? ' sitting' : ''}`}
          onClick={() => window.dispatchEvent(new Event('zenith:sit-toggle'))}
        >
          {sitPrompt.isSitting ? 'Stand' : 'Sit (E)'}
        </button>
      )}
      <TouchJoystick />
    </div>
  );
}
