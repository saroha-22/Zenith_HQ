import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import CampusScene from '../game/CampusScene';
import { MAP_WIDTH, MAP_HEIGHT } from '../game/campusMap';

export default function CampusCanvas() {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const config = {
      type: Phaser.AUTO,
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      parent: containerRef.current,
      backgroundColor: '#0f172a',
      scene: [CampusScene],
    };

    const game = new Phaser.Game(config);

    return () => {
      game.destroy(true);
    };
  }, []);

  return <div ref={containerRef} id="phaser-campus" />;
}
