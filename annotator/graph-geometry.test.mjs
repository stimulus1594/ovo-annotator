import test from 'node:test';
import assert from 'node:assert/strict';
import { manualPath, snapPosition, touches, freePosition } from './static/graph-geometry.mjs';

const card = (id, x, y) => ({id,x,y,w:100,h:60});

test('dragging snaps near aligned centres and keeps the complete card on the canvas', () => {
  const a = card('a',80,50), b = card('b',200,200);
  assert.deepEqual(snapPosition(b,85,120,[a]).guides, {x:80});
  assert.deepEqual(snapPosition(b,85,120,[a],false).guides, {});
  assert.equal(snapPosition(b,85,120,[a],false).point.x,85);
  const safe = snapPosition(a,-10,-40,[]).point;
  assert.ok(safe.x >= a.w/2 && safe.y >= a.h/2);
  assert.equal(a.x,80);
  assert.equal(b.x,200);
});

test('collision resolution keeps existing nodes intact when a new diamond appears', () => {
  const placed = [card('a',70,40),card('b',70,130),card('c',70,220)];
  const saved = structuredClone(placed);
  const gate = {id:'and',x:70,y:130,w:60,h:60,gate:true};
  const open = freePosition(gate,placed,180);
  assert.ok(placed.every(p => !touches(p,open)));
  assert.deepEqual(saved,placed);
  assert.deepEqual(freePosition(gate,[],180), gate);
});

test('manual paths attach to facing edges, including reversed and sideways links', () => {
  const a = card('a',80,50), b = card('b',80,270), c = card('c',260,50);
  assert.match(manualPath(a,b).tip,/^M80 240l-4 -7/);
  assert.match(manualPath(b,a).tip,/^M80 80l-4 7/);
  assert.match(manualPath(a,c).tip,/^M210 50l-7 -4/);
  assert.match(manualPath(c,a).tip,/^M130 50l7 -4/);
  const gate = {...b,w:60,gate:true};
  assert.match(manualPath(a,gate,[],10).tip,/^M90 250/);
  const bypass = manualPath(a,b,[a,card('middle',80,160),b]);
  assert.doesNotMatch(bypass.d, /^M80 80 /);
  for (const target of [a,b,c,gate]) assert.doesNotMatch(manualPath(a,target).d,/NaN|Infinity/);
});
