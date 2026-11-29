import { describe, expect, it } from 'vitest';
import { MAPS } from '../shared/src/maps.js';
import { MAX_ROOM_SEATS } from '../shared/src/room-limits.js';

describe('悬浮遗迹人数房间布局', () => {
  it('每名玩家独占一个 R1 至 RN 房间', () => {
    expect(MAX_ROOM_SEATS).toBe(10);
    for (let count = 1; count <= MAX_ROOM_SEATS; count += 1) {
      const { layout } = MAPS['floating-ruins'](1, count);
      const rooms = Array.from({ length: count }, (_, index) => `R${index + 1}`);
      expect(layout.rooms).toEqual(rooms);
      expect(layout.spawn).toEqual(rooms);
      expect(new Set(layout.spawn).size).toBe(count);
      expect(layout.spawn.every(room => layout.rooms.includes(room))).toBe(true);
      expect(MAPS.classic(1, count).layout).toEqual(layout);
    }
  });
});
