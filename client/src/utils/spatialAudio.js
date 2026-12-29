import { STUDY_ROOM_NAMES } from '../game/campusMap.js';

export { STUDY_ROOM_NAMES };
export const FULL_VOLUME_DISTANCE = 48; // ~1.5 tiles
export const MAX_HEAR_DISTANCE = 260; // ~8 tiles

/**
 * Compute audio gain (0..1) from speaker to listener.
 * - Study room isolation: if either person is in a study room,
 *   they can ONLY hear people in that exact same study room.
 * - Outside study rooms: nearby voices are louder and distant voices fade to 0.
 */
export function computePeerGain(listener, speaker) {
  if (!listener || !speaker) return 0;

  const listenerInStudy = STUDY_ROOM_NAMES.has(listener.room);
  const speakerInStudy = STUDY_ROOM_NAMES.has(speaker.room);

  if (listenerInStudy || speakerInStudy) {
    return listener.room === speaker.room ? 1 : 0;
  }

  if (
    typeof listener.x !== 'number' ||
    typeof listener.y !== 'number' ||
    typeof speaker.x !== 'number' ||
    typeof speaker.y !== 'number'
  ) {
    return 0;
  }

  const dist = Math.hypot(speaker.x - listener.x, speaker.y - listener.y);
  if (dist <= FULL_VOLUME_DISTANCE) return 1;
  if (dist >= MAX_HEAR_DISTANCE) return 0;

  const t =
    1 - (dist - FULL_VOLUME_DISTANCE) / (MAX_HEAR_DISTANCE - FULL_VOLUME_DISTANCE);
  return Math.max(0, Math.min(1, Number((t * t).toFixed(3))));
}
