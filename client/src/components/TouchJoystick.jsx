import { useEffect, useRef, useState } from 'react';

const MAX_RADIUS = 38;
const DEAD_ZONE = 0.14;

function emitJoystick(x, y) {
  window.dispatchEvent(new CustomEvent('zenith:joystick', { detail: { x, y } }));
}

function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    navigator.maxTouchPoints > 0 ||
    'ontouchstart' in window
  );
}

export default function TouchJoystick() {
  const [show, setShow] = useState(isTouchDevice);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const baseRef = useRef(null);
  const activePointerRef = useRef(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (!mq?.addEventListener) return;
    const handleChange = () => setShow(isTouchDevice());
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    return () => {
      emitJoystick(0, 0);
    };
  }, []);

  if (!show) return null;

  const updateFromPointer = (clientX, clientY) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }

    setKnob({ x: dx, y: dy });

    const nx = dx / MAX_RADIUS;
    const ny = dy / MAX_RADIUS;
    const mag = Math.hypot(nx, ny);
    if (mag < DEAD_ZONE) {
      emitJoystick(0, 0);
    } else {
      emitJoystick(nx, ny);
    }
  };

  const resetStick = (pointerId) => {
    if (activePointerRef.current !== null && pointerId !== activePointerRef.current) {
      return;
    }
    activePointerRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    emitJoystick(0, 0);
  };

  const handlePointerDown = (e) => {
    if (activePointerRef.current !== null) return;
    activePointerRef.current = e.pointerId;
    setActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if browser doesn't support capture
    }
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e) => {
    if (e.pointerId !== activePointerRef.current) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e) => resetStick(e.pointerId);
  const handlePointerCancel = (e) => resetStick(e.pointerId);

  return (
    <div
      ref={baseRef}
      className={`touch-joystick${active ? ' active' : ''}`}
      role="application"
      aria-label="Movement joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handlePointerCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="touch-joystick-knob"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
}
