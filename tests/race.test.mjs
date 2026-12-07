import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRace,step,resolve,position,save,restore} from '../dist/race.js';
const start=()=>resolve(createRace(42,10,'medium'),{score:1});
function finish(r){while(r.phase!=='finished'){r=r.pending?resolve(r,{score:0.8,tyre:r.wet?'wet':'medium'}):step(r);}return r;}
test('20 drivers and grid',()=>{for(let i=1;i<=20;i++)assert.equal(position(createRace(1,i,'medium')),i);});
test('event pauses and false start adds five seconds',()=>{const r=createRace(1,10,'soft');assert.equal(step(r),r);assert.equal(resolve(r,{score:0,falseStart:true}).drivers[0].time,r.drivers[0].time+5);});
test('seeded full race is deterministic and bounded',()=>{for(let seed=0;seed<100;seed++){const r=resolve(createRace(seed,10,'soft'),{score:1});const a=finish(r);assert.deepEqual(a,finish(r));assert.equal(a.lap,60);assert.ok(position(a)>=1&&position(a)<=20);assert.ok(a.drivers.every(d=>d.wear>=0&&d.wear<=100&&d.condition>=0&&d.condition<=100));}});
test('save and restore resumes exactly',()=>{let r=start();for(let i=0;i<15;i++)r=r.pending?resolve(r,{score:.5,tyre:r.wet?'wet':'medium'}):step(r);assert.deepEqual(finish(restore(save(r))),finish(r));assert.throws(()=>restore('{}'));});
test('pit decision, timing and tyre reset',()=>{const r=start();r.drivers[0].wear=10;r.phase='event';r.pending='pit';assert.equal(resolve(r,{score:1,stayOut:true}).drivers[0].wear,10);const fast=resolve(r,{score:1,tyre:'wet'});const slow=resolve(r,{score:0,tyre:'wet'});assert.equal(fast.drivers[0].wear,100);assert.ok(Math.abs(slow.drivers[0].time-fast.drivers[0].time-2.7)<1e-8);});
test('apex error damages tyres and input is immutable',()=>{const r=start();r.phase='event';r.pending='apex';const after=resolve(r,{score:0});assert.equal(after.drivers[0].wear,85);assert.equal(r.drivers[0].wear,100);assert.throws(()=>resolve(r,{score:NaN}));});
