import { describe, expect, it } from 'vitest';
import { boardMm, caliper, freeLeaves, paperBudget, stockMm } from './book-paper';

describe('casebound paper stock', () => {
  it('counts each free recto/verso pair once and excludes both boards and pastedowns', () => {
    expect(freeLeaves(36)).toBe(16);
    expect(freeLeaves(38)).toBe(17);
    expect(freeLeaves(4)).toBe(0);
    expect(16 * stockMm + 2 * boardMm).toBeCloseTo(5.32);
    expect(caliper(148, stockMm)).toBeCloseTo(.12);
  });
  it('debits only the lifted sheets and credits them after landing in both directions', () => {
    for (const [from,to,packet] of [[1,3,1], [31,7,12], [1,33,16], [0,1,0], [33,35,0]]) {
      const sheet = caliper(500,stockMm);
      for (const p of [0,.04,.15,.5,.85,.94,1]) {
        const {left,right,flight} = paperBudget(16,from,to,p,sheet);
        expect(left+right+flight).toBeCloseTo(16*sheet,8);
        expect(Math.min(left,right,flight)).toBeGreaterThanOrEqual(0);
        if(p===.5) expect(flight).toBeCloseTo(packet*sheet,8);
        if(p===0 || p===1) expect(flight).toBeCloseTo(0);
      }
    }
  });
});
