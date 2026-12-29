import { getCharacterById } from '../utils/characters';

function hexToNum(hex, fallback = 0x38bdf8) {
  if (typeof hex === 'number') return hex;
  if (typeof hex === 'string' && hex.startsWith('#')) {
    const parsed = parseInt(hex.slice(1), 16);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Creates an original 2D chibi student character using Phaser Graphics
 * with separately animated legs (with shoes) and arms.
 */
export function createCharacterSprite(scene, x, y, characterId, outfitColor, depth = 8) {
  const ch = getCharacterById(characterId);
  const outfit = hexToNum(outfitColor, 0x38bdf8);
  const hair = hexToNum(ch.hairColor, 0x2d211c);
  const skin = hexToNum(ch.skinColor, 0xf5cfa8);
  const pants = hexToNum(ch.pantsColor, 0x1e293b);
  const shoe = hexToNum(ch.shoeColor, 0xe2e8f0);

  const root = scene.add.container(x, y).setDepth(depth);

  // Ground shadow
  const shadow = scene.add.ellipse(0, 14, 20, 6, 0x0f172a, 0.45);
  root.add(shadow);

  // Inner rig flips left/right when walking
  const rig = scene.add.container(0, 0);
  root.add(rig);

  // Two clearly separate legs + shoes (pivoted at hips y = 4)
  const makeLeg = (lx) => {
    const leg = scene.add.container(lx, 4);
    const g = scene.add.graphics();
    g.fillStyle(pants, 1);
    g.fillRoundedRect(-3, 0, 6, 8, 2);
    g.fillStyle(shoe, 1);
    g.lineStyle(1, 0x0f172a, 0.45);
    g.fillRoundedRect(-3.5, 7, 7.5, 3.5, 1.5);
    g.strokeRoundedRect(-3.5, 7, 7.5, 3.5, 1.5);
    leg.add(g);
    return leg;
  };
  const leftLeg = makeLeg(-4.5);
  const rightLeg = makeLeg(4.5);
  rig.add([leftLeg, rightLeg]);

  // Two separate arms (pivoted at shoulders y = -6)
  const shortSleeve = ch.id === 'tshirt' || ch.id === 'sports';
  const makeArm = (ax) => {
    const arm = scene.add.container(ax, -6);
    const g = scene.add.graphics();
    g.fillStyle(shortSleeve ? skin : outfit, 1);
    g.fillRoundedRect(-2.5, 0, 5, 9, 2.5);
    if (shortSleeve) {
      g.fillStyle(outfit, 1);
      g.fillRoundedRect(-2.5, 0, 5, 4.5, 2);
    }
    g.fillStyle(skin, 1);
    g.fillCircle(0, 9.5, 2.3);
    arm.add(g);
    return arm;
  };
  const leftArm = makeArm(-10);
  const rightArm = makeArm(10);
  rig.add([leftArm, rightArm]);

  // Torso (unique detail per outfit)
  const torso = scene.add.graphics();
  torso.fillStyle(outfit, 1);
  if (ch.id === 'kurta') {
    torso.fillRoundedRect(-8.5, -7, 17, 15, 3);
    torso.lineStyle(1.4, 0xffffff, 0.85);
    torso.lineBetween(0, -6.5, 0, 2);
    torso.fillStyle(0xfde68a, 1);
    torso.fillCircle(0, -3.5, 0.9);
    torso.fillCircle(0, -0.5, 0.9);
  } else {
    torso.fillRoundedRect(-8, -7, 16, 12, 3.5);
  }

  if (ch.id === 'hoodie') {
    torso.lineStyle(1.2, 0xffffff, 0.85);
    torso.lineBetween(-2, -6, -2, -1);
    torso.lineBetween(2, -6, 2, -1);
    torso.fillStyle(0x0f172a, 0.22);
    torso.fillRoundedRect(-5, 0, 10, 4, 1.5);
  } else if (ch.id === 'uniform') {
    torso.fillStyle(0xf8fafc, 1);
    torso.fillTriangle(-4, -7, 0, -2, 4, -7);
    torso.fillStyle(0xef4444, 1);
    torso.fillTriangle(-1.5, -4, 0, 2, 1.5, -4);
  } else if (ch.id === 'tshirt') {
    torso.fillStyle(0xffffff, 0.8);
    torso.fillRect(-8, -1.5, 16, 2.5);
  } else if (ch.id === 'jacket') {
    torso.fillStyle(0xf8fafc, 1);
    torso.fillRect(-2.5, -7, 5, 12);
    torso.lineStyle(1, 0x0f172a, 0.35);
    torso.lineBetween(-2.5, -7, -2.5, 5);
    torso.lineBetween(2.5, -7, 2.5, 5);
  } else if (ch.id === 'sports') {
    torso.fillStyle(0xf8fafc, 0.9);
    torso.fillRect(-8, -3.5, 16, 2);
  }
  rig.add(torso);

  // Hair behind head
  const hairBack = scene.add.graphics();
  hairBack.fillStyle(hair, 1);
  if (ch.hairStyle === 'ponytail') {
    hairBack.fillEllipse(-10, -16, 8, 12);
  } else if (ch.hairStyle === 'wavy') {
    hairBack.fillEllipse(0, -16, 23, 18);
  } else if (ch.hairStyle === 'curly') {
    hairBack.fillCircle(-8.5, -19, 4.5);
    hairBack.fillCircle(8.5, -19, 4.5);
    hairBack.fillCircle(-4.5, -23.5, 4.5);
    hairBack.fillCircle(4.5, -23.5, 4.5);
    hairBack.fillCircle(0, -24.5, 4.5);
  }
  rig.add(hairBack);

  // Round head
  const head = scene.add.graphics();
  head.fillStyle(skin, 1);
  head.lineStyle(1, 0x0f172a, 0.22);
  head.fillCircle(0, -16, 9.5);
  head.strokeCircle(0, -16, 9.5);
  // Eyes (slightly right of center so flipping reads clearly as facing left/right!)
  head.fillStyle(0x0f172a, 1);
  head.fillCircle(-2.2, -15, 1.5);
  head.fillCircle(4.2, -15, 1.5);
  head.fillStyle(0xffffff, 1);
  head.fillCircle(-1.6, -15.6, 0.6);
  head.fillCircle(4.8, -15.6, 0.6);
  // Blush
  head.fillStyle(0xf472b6, 0.35);
  head.fillEllipse(-4.5, -12.5, 3, 1.6);
  head.fillEllipse(6, -12.5, 3, 1.6);
  // Smile
  head.lineStyle(1.1, 0x78350f, 1);
  head.lineBetween(-0.5, -11.5, 2.5, -11.5);
  rig.add(head);

  // Front hairstyle
  const hairFront = scene.add.graphics();
  hairFront.fillStyle(hair, 1);
  if (ch.hairStyle === 'spiky') {
    hairFront.fillTriangle(-9, -18, -5, -28, -1, -20);
    hairFront.fillTriangle(-3, -20, 1, -29, 5, -20);
    hairFront.fillTriangle(3, -20, 8, -27, 9, -18);
  } else if (ch.hairStyle === 'parted') {
    hairFront.fillEllipse(-3, -22, 12, 8);
    hairFront.fillEllipse(5, -21, 10, 7);
  } else if (ch.hairStyle === 'ponytail') {
    hairFront.fillEllipse(0, -22, 18, 8);
    hairFront.fillStyle(outfit, 1);
    hairFront.fillRoundedRect(-10, -20, 3.5, 4.5, 1);
  } else if (ch.hairStyle === 'swept') {
    hairFront.fillEllipse(1, -22, 19, 9);
  } else if (ch.hairStyle === 'curly') {
    hairFront.fillEllipse(0, -22, 18, 7);
    hairFront.fillStyle(outfit, 1);
    hairFront.fillRect(-9.5, -20.5, 19, 2.8);
  } else {
    // wavy
    hairFront.fillEllipse(0, -22, 19, 8.5);
  }
  rig.add(hairFront);

  return {
    root,
    rig,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    facingX: 1,
    phase: 0,
    setPosition(nx, ny) {
      root.setPosition(nx, ny);
    },
    update(isMoving, dirX, dtSeconds, sitting = false, sitFacing = 1) {
      if (sitting) {
        this.facingX = sitFacing < 0 ? -1 : 1;
        rig.setScale(this.facingX, 1);
        this.phase = 0;
        // Proper sitting pose: bent legs forward, arms relaxed, lowered slightly onto slab
        leftLeg.setRotation(-1.15);
        rightLeg.setRotation(-0.98);
        leftArm.setRotation(-0.22);
        rightArm.setRotation(0.22);
        rig.setY(4);
        return;
      }

      if (dirX < -0.1) this.facingX = -1;
      else if (dirX > 0.1) this.facingX = 1;
      rig.setScale(this.facingX, 1);

      if (isMoving) {
        this.phase += dtSeconds * 11;
        const swing = Math.sin(this.phase) * 0.52;
        leftLeg.setRotation(swing);
        rightLeg.setRotation(-swing);
        leftArm.setRotation(-swing * 0.85);
        rightArm.setRotation(swing * 0.85);
        rig.setY(Math.abs(Math.sin(this.phase)) * -2);
      } else {
        this.phase = 0;
        leftLeg.setRotation(0);
        rightLeg.setRotation(0);
        leftArm.setRotation(0);
        rightArm.setRotation(0);
        rig.setY(0);
      }
    },
    destroy() {
      root.destroy();
    },
  };
}
