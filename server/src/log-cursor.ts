import type { LogEntry } from '../../shared/src/types.js';

/**
 * 在按 seq 单调递增的日志数组里二分查找「第一个 seq 大于 cursor」的下标。
 *
 * 引擎只在尾部 push（`seq: ++logSeq`），因此天然有序；原实现每次广播 / 录帧都
 * `logs.filter(l => l.seq > cursor)` 从头扫全量，整局日志无界增长时累计是 O(logs²)。
 */
export function firstIndexAfter(logs: readonly LogEntry[], cursor: number): number {
  let lo = 0;
  let hi = logs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (logs[mid].seq <= cursor) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
