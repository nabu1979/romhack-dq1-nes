// Audit initial counter-facing bits and normal-input counter conversations.
// node tools/test_counter_facing.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
// Tested JSNES revision: b8a45d088e922b6abcd87c4eb1b7237919e9d3d2.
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
const snapshot=JSON.stringify(nes.toJSON());
let stairsEntries=0, reveals=0;
function watch(){
 const execute2=nes.cpu.emulate.bind(nes.cpu);
 nes.cpu.emulate=()=>{const pc=(nes.cpu.REG_PC+1)&65535;if(pc===0xb1fd)loaded=Array.from(nes.cpu.mem.slice(0x51,0x8d));// Some audited actors can wander. At the game's own menu freeze point,
 // restore initial positions as a debugger fixture, not a ROM behaviour change.
 if(pc===0xcd77 && loaded)nes.cpu.mem.set(loaded,0x51);
 if(pc===0xcf01)target=nes.cpu.REG_Y;if(pc===0xd7af)stairsEntries++;if(pc===0xdf96)reveals++;return execute2();};
}
function place(map,x,y,flags=0) {
 nes.fromJSON(JSON.parse(snapshot));watch();const m=nes.cpu.mem;
 m[0x45]=map;m[0xcf]=flags;m[0xc5]=100;m[0xca]=100;
 for(const a of [0x3a,0x8e,0x90])m[a]=x;
 for(const a of [0x3b,0x8f,0x92])m[a]=y;
 nes.cpu.REG_PC=0xd74a;run([180]);
}
function tile(x,y){
 const cpu=nes.cpu,saved=JSON.stringify(cpu.toJSON());
 cpu.mem[0x3c]=x;cpu.mem[0x3e]=y;
 cpu.irqRequested=cpu.nmiPending=cpu.nmiRaised=cpu.nmiImmediate=false;
 cpu.push(0x3f);cpu.push(0xff);cpu.REG_PC=0xad94;
 for(let n=0;cpu.REG_PC!==0x3fff;n++){assert.ok(n<5000);cpu.emulate();}
 const t=cpu.mem[0x3c];cpu.fromJSON(JSON.parse(saved));return t;
}

const entries=JSON.parse(fs.readFileSync(new URL('../src/counter-facing.json',import.meta.url)));
const jp=fs.readFileSync(japanPath);
let loaded=null,target=null;
const inspected=[];
for(const e of entries){
 const [dx,dy]=[[0,-1],[1,0],[0,1],[-1,0]][e.direction];
 loaded=null;target=null;
 place(e.map,e.x+2*dx,e.y+2*dy);
 assert.ok(loaded,'NPC loader reached');
 const i=e.group*30+e.slot*3;
 assert.equal((loaded[i+1]>>5)&3,e.direction,'Initial counter-facing direction');
 assert.equal(loaded[i]&31,e.x);assert.equal(loaded[i+1]&31,e.y);
 assert.equal(tile(e.x+dx,e.y+dy),14,'Counter between hero and NPC');
 assert.ok(tile(e.x+2*dx,e.y+2*dy)<14,'Player side walkable');
 nes.cpu.mem[0x67f0]=(e.direction+2)&3;
 // A map's automatic status window can consume the first A press. Do not
 // assume exactly two presses at a fixed frame phase reach TALK.
 for(let tries=0;tries<4 && target===null;tries++)run([[0,8],240]);
 assert.equal(target,i,`Counter conversation ${e.map}/${e.x}/${e.y}`);
 assert.equal((nes.cpu.mem[0x52+i]>>5)&3,e.direction);
 inspected.push({map:e.map,x:e.x,y:e.y,direction:e.direction,conversationSlot:target});
}
// Entire new output differs from the preceding build only in the audited bits.
const offsets=new Set(entries.filter(e=>e.direction!==0).map(e=>parseInt(e.offset,16)+1));
for(let i=0x2978;i<0x2b30;i++){
 if(offsets.has(i))assert.equal((rom[i]^jp[i])&~0x60,0);
 else assert.equal(rom[i],jp[i]);
}
console.log(JSON.stringify({emulator:'jsnes b8a45d088e922b6abcd87c4eb1b7237919e9d3d2',fixture:'NPC initial positions restored at menu freeze; normal A input with bounded retries',output_sha1:createHash('sha1').update(rom).digest('hex'),checked:inspected.length,changed:offsets.size,inspected},null,2));
