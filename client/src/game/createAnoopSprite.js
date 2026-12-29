import { createCharacterSprite } from './createCharacterSprite';

/**
 * Cartoon guardian bot "Anoop" who lives strictly inside Zenith Office.
 * Holds a wooden stick that swings on hit, with angry eyebrows and "!" badge when chasing.
 */
export function createAnoopSprite(scene, x, y) {
  const base = createCharacterSprite(scene, x, y, 'kurta', '#991b1b', 9);

  // Wooden stick attached to right arm
  const stick = scene.add.graphics();
  stick.fillStyle(0x78350f, 1);
  stick.fillRoundedRect(-2, -1, 4, 24, 1.5);
  stick.lineStyle(1, 0x451a03, 0.9);
  stick.strokeRoundedRect(-2, -1, 4, 24, 1.5);
  stick.fillStyle(0xb45309, 0.7);
  stick.fillRect(-1, 2, 1.5, 18);
  stick.setPosition(1, 8);
  stick.setRotation(-0.6);
  base.rightArm.add(stick);

  // Angry eyebrows overlay (visible only when chasing)
  const brows = scene.add.graphics();
  brows.lineStyle(1.8, 0x1e1612, 1);
  brows.lineBetween(-5.5, -18.5, -0.5, -16.8);
  brows.lineBetween(1.5, -16.8, 6.5, -18.5);
  brows.setVisible(false);
  base.rig.add(brows);

  // Name above head (transparent background, dark outline)
  const label = scene.add
    .text(x, y - 36, 'Anoop', {
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#fde68a',
      stroke: '#0f172a',
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setDepth(10);

  // Bold red "!" alert mark when angry/chasing
  const alert = scene.add
    .text(x, y - 52, '!', {
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ef4444',
      stroke: '#ffffff',
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setDepth(11)
    .setVisible(false);

  return {
    base,
    stick,
    brows,
    label,
    alert,
    x,
    y,
    facing: 1,
    angry: false,
    lastMoveTime: 0,
    swingTime: 0,
    setState({ x: nx, y: ny, facing, angry }, now) {
      if (typeof nx === 'number' && typeof ny === 'number') {
        if (Math.hypot(nx - this.x, ny - this.y) > 0.5) {
          this.lastMoveTime = now;
        }
        this.x = nx;
        this.y = ny;
        this.base.setPosition(nx, ny);
        this.label.setPosition(nx, ny - 36);
        this.alert.setPosition(nx, ny - 52);
      }
      if (facing === -1 || facing === 1) this.facing = facing;
      this.angry = Boolean(angry);
      this.brows.setVisible(this.angry);
      this.alert.setVisible(this.angry);
    },
    triggerSwing(now) {
      this.swingTime = now;
    },
    update(now, dt) {
      const moving = now - this.lastMoveTime < 180;
      this.base.update(moving, this.facing, dt, false, 1);

      const swingElapsed = now - this.swingTime;
      if (swingElapsed >= 0 && swingElapsed < 280) {
        const t = swingElapsed / 280;
        const arc = Math.sin(t * Math.PI);
        this.base.rightArm.setRotation(-1.8 * arc);
        this.stick.setRotation(-0.6 - 0.9 * arc);
      } else {
        this.stick.setRotation(-0.6);
      }

      if (this.angry) {
        this.alert.y = this.y - 52 + Math.sin(now * 0.012) * 2.5;
      }
    },
    destroy() {
      this.base.destroy();
      this.label.destroy();
      this.alert.destroy();
    },
  };
}
