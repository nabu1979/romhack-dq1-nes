// Patched-ROM integration test. Private ROMs stay outside the repository.
// node tools/test_patch.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
// Tested JSNES revision: b8a45d088e922b6abcd87c4eb1b7237919e9d3d2
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [emulator, romPath, japanPath, usaPath] = process.argv.slice(2);
if (!emulator || !romPath || !japanPath || !usaPath) throw new Error('Expected JSNES module, patched ROM, Japan ROM, USA Rev 1 ROM');
const rom = fs.readFileSync(romPath);
assert.equal(rom[6] >> 4, 1);
const { default: NES } = await import(pathToFileURL(emulator));
const nes = new NES({ emulateSound: false });
nes.loadROM(rom.toString('binary'));
const watched = [0xc94e, 0xc95d, 0xc96c, 0xc979, 0xce16, 0xb949, 0xbbfc, 0xee83, 0xcf01];
const hits = Object.fromEntries(watched.map(a => [a.toString(16), 0]));
const execute = nes.cpu.emulate.bind(nes.cpu);
nes.cpu.emulate = () => {
  const address = ((nes.cpu.REG_PC + 1) & 65535).toString(16);
  if (Object.hasOwn(hits, address)) hits[address]++;
  return execute();
};
let frameCount = 0;
function run(actions) {
  for (const action of actions) {
    const [button, count] = typeof action === 'number' ? [null, action] : action;
    if (button !== null) nes.buttonDown(1, button);
    for (let f = 0; f < count; f++) { nes.frame(); frameCount++; }
    for (let b = 0; b < 8; b++) nes.buttonUp(1, b);
  }
}
const press = (b, wait = 180) => [[b, 2], wait];
// Title -> START -> four-character name -> introductory king dialogue.
run([180, [3, 1], 90, ...press(0, 60), ...press(3, 90),
  ...press(0, 20), ...press(0, 20), ...press(0, 20), ...press(0), ...press(0, 240)]);
for (let i = 0; i < 6; i++) run(press(0));
run([...press(0, 90), ...press(0, 60)]);
for (let i = 0; i < 4; i++) run(press(0, 240));
const position = () => ({ map: nes.cpu.mem[0x45], x: nes.cpu.mem[0x3a], y: nes.cpu.mem[0x3b] });
assert.deepEqual(position(), { map: 5, x: 3, y: 4 });
const opening = position();


const snapshot = JSON.stringify(nes.toJSON());
const restore = () => nes.fromJSON(JSON.parse(snapshot));
let directionMenus = 0, target;
const wrapped = nes.cpu.emulate.bind(nes.cpu);
nes.cpu.emulate = () => {
 const pc = (nes.cpu.REG_PC + 1) & 65535;
 if (pc === 0xbfcc) {
  const sp = nes.cpu.REG_SP;
  const ret = nes.cpu.mem[0x100 | ((sp+1)&255)] | (nes.cpu.mem[0x100 | ((sp+2)&255)] << 8);
  if (nes.cpu.mem[ret+1] === 5) directionMenus++;
 }
 if (pc === 0xcf01) target = nes.cpu.REG_Y;
 return wrapped();
};
// Normal input: direction persists even when the king blocks movement.
run([[4,2],30]);
assert.deepEqual(position(), opening);
assert.equal(nes.cpu.mem[0x67f0],0);
run([...press(0,60),...press(0,120)]);
assert.equal(directionMenus,0);
assert.equal(target,30);
assert.equal((nes.cpu.mem[0x52+target]>>5)&3,2);
for (const [b,d] of [[4,0],[5,2],[6,3],[7,1]]) {
 restore(); run([[b,16],30]);
 assert.equal(nes.cpu.mem[0x67f0],d);
}
// Bounded CPU subroutine tests, with interrupts disabled in this isolated harness.
function call(address) {
 const cpu = nes.cpu;
 cpu.irqRequested = cpu.nmiPending = cpu.nmiRaised = cpu.nmiImmediate = false;
 cpu.push(0x3f); cpu.push(0xff); cpu.REG_PC = address-1;
 let count = 0;
 while (cpu.REG_PC !== 0x3fff) {
  cpu.emulate();
  assert.ok(++count < 10000, `Subroutine ${address.toString(16)} failed to return`);
 }
}
const jp = fs.readFileSync(japanPath), us = fs.readFileSync(usaPath);
assert.equal(createHash('sha1').update(jp).digest('hex'),'17aa26ecd1197a2cd2b5f02d71aec3342b229d25');
assert.equal(createHash('sha1').update(us).digest('hex'),'1ecc63aaac50a9612eaa8b69143858c3e48dd0ae');
restore();
// Every original CHR bank must remain readable through the mapper adapter.
for (let bank=0; bank<4; bank++) {
 const cpu=nes.cpu;
 cpu.REG_ACC=0x30+bank; cpu.REG_X=0x95; cpu.REG_Y=0x37; cpu.setStatus(0xed);
 const p=cpu.getStatus(); call(0x6000);
 assert.equal(cpu.REG_ACC,0x30+bank); assert.equal(cpu.REG_X,0x95); assert.equal(cpu.REG_Y,0x37);
 assert.equal(cpu.getStatus() & 0xef,p & 0xef); // B is a stack marker, not a CPU flag
 assert.deepEqual(Buffer.from(nes.ppu.vramMem.slice(0,8192)),jp.subarray(0x8010+bank*8192,0xa010+bank*8192));
}
let heroCases=0;
for (const equipment of [0,0x20,1,0x21]) for (const princess of [0,1])
 for (const direction of [0,1,2,3]) for (const phase of [0,8]) {
 restore(); const m=nes.cpu.mem;
 m[0xbe]=equipment; m[0xdf]=princess; m[0x67f0]=direction;
 m[0x4f]=1; m[0x50]=phase; m[0x8d]=0; m[0xe0]=0;
 call(0xb8ed);
 const base=0x80+(equipment&0xe0 ? 16:0)+(equipment&3 ? 32:0)+phase;
 for(let tile=0;tile<4;tile++) {
  assert.equal(m[0x201+tile*4],us[0x1344+direction*256+base+tile*2]);
  assert.equal(m[0x202+tile*4],us[0x1345+direction*256+base+tile*2]);
 }
 heroCases++;
}
// Follower integration: actual input with the rescue flag set in a test fixture.
restore(); nes.cpu.mem[0xdf] |= 1;
run([30,[5,32],30]);
assert.equal(nes.cpu.mem[0x67f2],1);
assert.equal(nes.cpu.mem[0x67f3],5);
assert.deepEqual(position(),{map:5,x:3,y:5});
assert.equal(Math.abs(nes.cpu.mem[0x213]-128)+Math.abs(nes.cpu.mem[0x210]-111),16);
// Isolated path/OAM fixtures. Clear the window coverage buffer to expose the sprites.
restore();
const m=nes.cpu.mem;
m.fill(255,0x400,0x800); m[0xdf]=1; m[0x8d]=0; m[0x4f]=1; m[0x50]=0; m[0x67f2]=0;
function world(x,y) {
 m[0x90]=x&255; m[0x91]=x>>8; m[0x92]=y&255; m[0x93]=y>>8;
 m[0x3a]=x>>4; m[0x3b]=y>>4;
}
world(48,64); call(0x60fe);
const path=Array.from({length:16},()=>[48,64,2]);
let px=48,py=64, followerPixels=0;
for(const [dx,dy,dir] of [[1,0,1],[0,1,2],[-1,0,3],[0,-1,0]]) {
 for(let n=0;n<16;n++) {
  path.push([px,py,dir]); path.shift(); px+=dx; py+=dy; world(px,py); call(0x60fe);
  const [fx,fy,fd]=path[0]; const cursor=m[0x67f6];
  assert.equal(m[0x6900+cursor],fx&255); assert.equal(m[0x6920+cursor],fy&255);
  assert.equal(m[0x6940+cursor],fd);
  assert.equal(m[0x213],128+fx-px); assert.equal(m[0x210],111+fy-py);
  assert.equal(m[0x211],us[0x1344+fd*256+0xd0]);
  followerPixels++;
 }
}
const stopped=Buffer.from(m.slice(0x6900,0x69a0));
for(let n=0;n<10;n++) { m[0x67f0]=n%4; call(0x60fe); }
assert.deepEqual(Buffer.from(m.slice(0x6900,0x69a0)),stopped,'Idle/blocked turns must not consume path');
// A same-map 256-pixel warp must reinitialize, even when low coordinates match.
world(px+256,py); call(0x60fe);
assert.equal(m[0x67fe],1); assert.equal(m[0x67f6],0);
assert.equal(m[0x6960],(px+256)>>4);
// Map changes reset the path; normal coordinate wraps preserve it.
m[0x45]=4; world(248,80); call(0x60fe);
for(let x=249;x<=272;x++) { world(x,80); call(0x60fe); }
assert.equal(m[0x67fe],1); assert.equal(m[0x6900+m[0x67f6]],0);
assert.equal(m[0x6960+m[0x67f6]],16);
// Removing the rescue flag hides the follower. Battle OAM is never overwritten.
m[0xdf]=0; call(0x60fe); assert.equal(m[0x67f2],0);
for(const off of [0x210,0x214,0x218,0x21c]) assert.equal(m[off],240);
m.fill(0x88,0x210,0x220); m[0xdf]=1; m[0x8d]=0x80; call(0x60fe);
assert.deepEqual(Buffer.from(m.slice(0x210,0x220)),Buffer.alloc(16,0x88));
// Debugger placement on the existing throne-room stairs, followed by normal command input.
restore(); nes.cpu.mem[0xdf]=1; nes.cpu.mem[0x3a]=8; nes.cpu.mem[0x3b]=8;
run([...press(0,30),...press(5,20),...press(5,20),...press(0,240)]);
assert.deepEqual(position(),{map:4,x:7,y:7});
assert.equal(nes.cpu.mem[0x67f3],4);
assert.deepEqual(Buffer.from(nes.ppu.vramMem.slice(0,8192)),rom.subarray(0x10010,0x12010));
// Debugger-driven combat entry: validates CHR enemy-data fetch and rendering bank.
restore(); nes.cpu.mem[0xdf]=1; nes.cpu.REG_ACC=0; nes.cpu.REG_PC=0xe327; run([600]);
assert.equal(nes.cpu.mem[0x8d]&0x80,0x80);
assert.deepEqual(Buffer.from(nes.ppu.vramMem.slice(0,8192)),jp.subarray(0x8010,0xa010));
assert.ok(hits.ee83 > 0);
// Debugger-driven staff roll entry; original bank must be selected without altering RAM helper.
restore(); nes.cpu.REG_PC=0xf191; run([2400]);
assert.deepEqual(Buffer.from(nes.cpu.mem.slice(0x6000,0x6100)),rom.subarray(0x12010,0x12110));
console.log(JSON.stringify({frames:frameCount,opening,normal_input:'four directions, blocked movement, king dialogue without direction menu, NPC facing',
 hero_oam_cases:heroCases,follower_corner_path_pixels:followerPixels,original_chr_banks:4,debug_entries:['stairs map 5 to 4','slime battle','staff roll (2400 frames)'],
 limits:'JSNES only; debugger entries are not a complete playthrough or hardware validation.'},null,2));
