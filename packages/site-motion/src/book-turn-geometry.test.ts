import {describe, expect, it} from 'vitest';
import {curlPose, hitPaperEdge, readBookCut, rigidPose} from './book-turn-geometry';

// Under fixed overhead viewing, switching the binding edge mirrors the paper's
// projected shape about x = width / 2, not its printed text or the room light.
describe('paper folds at the actual binding edge', () => {
  for (const [grip,lift] of [[14,109],[684,-109],[350,0]]) {
    it(`mirrors the material projection at grip y=${grip}`, () => {
      const w=520,h=700;
      for(const progress of [.01,.23,.49,.74,.99]) {
        const right=curlPose(w,h,1,progress,grip,lift);
        const left=curlPose(w,h,-1,progress,grip,lift);
        right.forEach((piece,i)=>{
          const a=piece.matrix,b=left[i].matrix;
          for(const {x,y} of piece.polygon) {
            const u=a.a*x+a.c*y+a.e, v=a.b*x+a.d*y+a.f;
            expect(b.a*(w-x)+b.c*y+b.e).toBeCloseTo(w-u,5);
            expect(b.b*(w-x)+b.d*y+b.f).toBeCloseTo(v,5);
          }
        });
      }
    });
  }
  it('grips only surviving material beside the actual contour on each face',()=>{
    const css='polygon(0% 0%,80% 0%,80% 25%,30% 25%,30% 70%,75% 70%,75% 100%,0% 100%)';
    const f=readBookCut(css,400,600)!;
    const b=readBookCut(css,400,600,true)!;
    expect(hitPaperEdge(117,210,400,600,1,false,f)).toBe(1);
    expect(hitPaperEdge(123,210,400,600,1,false,f)).toBe(0);
    expect(hitPaperEdge(399,210,400,600,1,false,f)).toBe(0);
    expect(hitPaperEdge(1,210,400,600,1,false,f)).toBe(0);
    expect(hitPaperEdge(283,210,400,600,0,false,b)).toBe(-1);
    expect(hitPaperEdge(277,210,400,600,0,false,b)).toBe(0);
    expect(hitPaperEdge(399,210,400,600,1,false,[])).toBe(0);
    expect(hitPaperEdge(119.5,210,400,600,1,false,f,true)).toBe(1);
    expect(hitPaperEdge(117,210,400,600,1,false,f,true)).toBe(0);
  });
  it('keeps the hard cover hinge still all the way to its opposite face',()=>{
    for(const dir of [-1,1]) for(const p of [0,.25,.5,.75,1]) {
      const x=dir<0?520:0, m=rigidPose(520,dir,p);
      expect(m.a*x+m.e).toBeCloseTo(x,6);
      expect(m.b*x+m.f).toBeCloseTo(0,6);
    }
  });
});
