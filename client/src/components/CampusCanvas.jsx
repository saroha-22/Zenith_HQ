import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import CampusScene from '../game/CampusScene';
import TouchJoystick from './TouchJoystick';
import { MAP_WIDTH, MAP_HEIGHT } from '../game/campusMap';

export default function CampusCanvas({ playerName, socket, onRoomChange }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || !socket) return;

    const config = {
      type: Phaser.AUTO,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      parent: containerRef.current,
      backgroundColor: '#0f172a',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: MAP_WIDTH,
        height: MAP_HEIGHT,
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
      <TouchJoystick />
    </div>
  );
}
