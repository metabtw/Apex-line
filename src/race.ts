export type Tyre = 'soft' | 'medium' | 'hard' | 'wet';
export type EventKind = 'start' | 'apex' | 'drs' | 'pass' | 'pit';
export type Phase = 'start' | 'racing' | 'event' | 'finished';
export interface Driver { id: number; time: number; tyre: Tyre; wear: number; skill: number; condition: number; }
export interface Race { version: 1; seed: number; lap: number; phase: Phase; wet: boolean; drivers: Driver[]; pending: EventKind | null; lastEventLap: number; lastPitPromptLap?: number; }
export interface Action { score: number; tyre?: Tyre; stayOut?: boolean; falseStart?: boolean; skip?: boolean; }
const tyres = { soft: [3, -0.45], medium: [2, 0], hard: [1.4, 0.35], wet: [1.8, 0.6] } as const;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
function random(r: Race): number { r.seed = (Math.imul(1664525, r.seed) + 1013904223) >>> 0; return r.seed / 4294967296; }
export function standings(r: Race): Driver[] { return [...r.drivers].sort((a,b) => a.time-b.time || a.id-b.id); }
export function position(r: Race): number { return standings(r).findIndex(d=>d.id===0)+1; }
export function createRace(seed: number, grid: number, tyre: Tyre, skill=50, condition=100): Race {
  if (!Number.isFinite(seed) || !Number.isInteger(grid) || grid<1 || grid>20 || !Object.hasOwn(tyres,tyre) || !Number.isFinite(skill) || !Number.isFinite(condition)) throw new Error('Invalid configuration');
  const r: Race = { version:1, seed:seed>>>0, lap:0, phase:'start', wet:false, drivers:[], pending:'start', lastEventLap:0 };
  const slots = Array.from({length:20},(_,i)=>i).filter(i=>i!==grid-1);
  r.drivers = Array.from({length:20},(_,id)=>({id,time:(id===0?grid-1:slots[id-1]!)*0.35,tyre:id===0?tyre:'medium',wear:100,skill:id===0?clamp(skill,0,100):45+random(r)*15,condition:id===0?clamp(condition,0,100):100}));
  return r;
}
export function step(input: Race): Race {
  if(input.phase!=='racing') return input;
  const r=structuredClone(input); r.lap++;
  const changed=random(r)<0.035; if(changed) r.wet=!r.wet;
  for(const d of r.drivers){
    const [wear,pace]=tyres[d.tyre]; const mismatch=r.wet !== (d.tyre==='wet');
    d.wear=clamp(d.wear-wear*(1.15-d.skill/300)*(mismatch?1.6:1),0,100);
    d.time+=90+pace+(50-d.skill)*0.025+(100-d.condition)*0.018+(100-d.wear)*0.017+(mismatch?3.2:0)+(d.wear<15?2:0)+(random(r)-0.5)*0.8;
    d.condition=clamp(d.condition-0.35,0,100);
    if(d.id!==0 && r.lap<60 && (d.wear<20 || mismatch)){d.time+=22+random(r)*2; d.tyre=r.wet?'wet':'medium'; d.wear=100;}
  }
  if(r.lap===60){r.phase='finished';return r;}
  const player = r.drivers[0]!;
  const ordered = standings(r);
  const ahead = ordered[ordered.findIndex(driver => driver.id === 0) - 1];
  const gap = ahead ? player.time - ahead.time : Infinity;
  const lapsSinceControl = r.lap - r.lastEventLap;
  const needsTyres = player.wear < 20 || r.wet !== (player.tyre === 'wet');
  const canOfferPit = changed || r.lastPitPromptLap === undefined || r.lap - r.lastPitPromptLap >= 6;
  if (needsTyres && canOfferPit) {
    r.pending = 'pit';
    r.lastPitPromptLap = r.lap;
  } else if (gap <= 2.5 && lapsSinceControl >= 3 && r.lap % 3 !== 0) {
    r.pending = 'pass';
  } else if (lapsSinceControl >= 4) {
    r.pending = gap <= 8 && r.lap % 3 !== 0 ? 'pass' : 'apex';
  }
  if(r.pending){r.phase='event';r.lastEventLap=r.lap;}
  return r;
}
export function resolve(input: Race, action: Action): Race {
  if(!input.pending || !['start','event'].includes(input.phase)) throw new Error('No pending event');
  if(!Number.isFinite(action.score) || action.score<0 || action.score>1) throw new Error('Invalid score');
  const r=structuredClone(input); const p=r.drivers[0]!; const score=action.score;
  switch(r.pending){
    case 'start': p.time+=action.falseStart?5:1.2-2.4*score; break;
    case 'apex': p.time+=1.5-3*score; if(score<0.35)p.wear=clamp(p.wear-15,0,100); break;
    case 'drs': if (!action.skip) p.time += 0.8 - 2.8 * score; break;
    case 'pass': if (!action.skip) p.time += 0.65 - (r.wet ? 3.5 : 4.5) * score; break;
    case 'pit': if(!action.stayOut){if(!action.tyre || !Object.hasOwn(tyres,action.tyre))throw new Error('Choose tyre'); p.tyre=action.tyre;p.wear=100;p.time+=20+4.8-2.7*score;} break;
  }
  r.pending=null;r.phase='racing';return r;
}
export function save(r: Race): string { return JSON.stringify(r); }
export function restore(raw: string): Race {
  const r=JSON.parse(raw) as Race;
  if(!r || r.version!==1 || !Number.isInteger(r.seed) || r.seed<0 || r.seed>4294967295 || !Number.isInteger(r.lap) || r.lap<0 || r.lap>60 || typeof r.wet!=='boolean' || !Number.isInteger(r.lastEventLap) || r.lastEventLap<0 || r.lastEventLap>r.lap || !Array.isArray(r.drivers) || r.drivers.length!==20 || !r.drivers.every((d,i)=>d && d.id===i && Number.isFinite(d.time) && Object.hasOwn(tyres,d.tyre) && [d.wear,d.skill,d.condition].every(n=>Number.isFinite(n)&&n>=0&&n<=100))) throw new Error('Invalid save');
  if (r.lastPitPromptLap !== undefined && (!Number.isInteger(r.lastPitPromptLap) || r.lastPitPromptLap < 1 || r.lastPitPromptLap > r.lap)) throw new Error('Invalid pit prompt');
  const valid=(r.phase==='start'&&r.lap===0&&r.pending==='start')||(r.phase==='racing'&&r.lap<60&&r.pending===null)||(r.phase==='event'&&r.lap>0&&r.lap<60&&['apex','drs','pass','pit'].includes(r.pending??''))||(r.phase==='finished'&&r.lap===60&&r.pending===null);
  if(!valid)throw new Error('Invalid state'); return r;
}
