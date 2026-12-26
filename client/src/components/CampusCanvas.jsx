import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import CampusScene from '../game/CampusScene';
import { MAP_WIDTH, MAP_HEIGHT } from '../game/campusMap';

export default function CampusCanvas({ playerName }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const config = {
      type: Phaser.AUTO,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      parent: containerRef.current,
      backgroundColor: '#0f172a',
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

    return () => {
      game.destroy(true);
    };
  }, [playerName]);

  return <div ref={containerRef} id="phaser-campus" />;
}
