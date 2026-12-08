// All distances are material calipers scaled from an A5 sheet, independent of DPR.
export const pageWidthMm = 148;
export const stockMm = .12;
export const boardMm = 1.7;
export const jointMm = 4.5;
export const viewDrop = .16;
export const caliper = (pageWidth:number, millimetres:number) => pageWidth * millimetres / pageWidthMm;
const saturate = (x:number) => Math.max(0,Math.min(1,x));
const smooth = (x:number) => { const t=saturate(x); return t*t*(3-2*t); };

// Inside covers are pastedowns. Between them, each successive recto/verso
// pair is one leaf. A missing trailing verso counts as a blank surface.
export function freeLeaves(faceCount:number) { return Math.ceil(Math.max(0,faceCount-4)/2); }
export function leavesRead(index:number, count:number) {
  return Math.max(0,Math.min(count,Math.floor((index-1)/2)));
}
export function paperBudget(count:number, from:number, to:number, progress:number, sheet:number) {
  const before=leavesRead(from,count), after=leavesRead(to,count);
  const packet=Math.abs(after-before);
  const departed=smooth(progress/.15), landed=smooth((progress-.85)/.15);
  // The bending packet progressively breaks contact at departure and makes
  // contact at arrival. In free flight it belongs to neither support stack.
  const left = after>=before ? before+packet*landed : before-packet*departed;
  const moving=packet*(departed-landed);
  return {left:left*sheet,right:Math.max(0,count-left-moving)*sheet,flight:moving*sheet};
}

// Fraction of support carried by the stationary board. Fade only inside the
// short contact interval where the moving skin and resting case coincide.
export const openContact = (openness:number) => smooth((openness-.92)/.08);
