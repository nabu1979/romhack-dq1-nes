// Compare floor/stair connectivity with automatic versus manual stair activation.
// node tools/test_stair_routes.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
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
 nes.cpu.emulate=()=>{const pc=(nes.cpu.REG_PC+1)&65535;if(pc===0xd7af)stairsEntries++;if(pc===0xdf96)reveals++;return execute2();};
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
const jp=fs.readFileSync(japanPath),maps={},stairs=new Map();
const triples=(offset)=>Array.from({length:51},(_,i)=>Array.from(jp.subarray(offset+i*3,offset+i*3+3)));
const source=triples(0xf11a),target=triples(0xf1b3);
for(let map=2;map<=29;map++){
 place(map,0,0,4);const m=nes.cpu.mem,width=m[0x13]+1,height=m[0x14]+1,base=m[0x11]+256*m[0x12];
 const cells=[];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const packed=m[base+y*Math.ceil(width/2)+(x>>1)];
  const raw=((x&1)?packed:packed>>4)&(map>=12?7:15);
  const t=m[0x8257+m[0x16]+raw];cells.push(t);
  if(t===3||t===5){
   // Resolve through the original ordered table (shared targets are intentional).
   const from=t===5?source:target,to=t===5?target:source;
   const i=from.findIndex(p=>p[0]===map&&p[1]===x&&p[2]===y);
   assert.ok(i>=0,`Unmapped stair ${map}/${x}/${y}`);stairs.set([map,x,y].join('/'),to[i]);
   assert.equal(tile(x,y),t);
  }
 }
 maps[map]={width,height,cells};
}
function neighbors([map,x,y],automatic){
 const result=[],m=maps[map];if(!m)return result;
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const nx=x+dx,ny=y+dy;
  if(nx<0||ny<0||nx>=m.width||ny>=m.height){
   // Original boundary exit uses first destination-table entry for this map.
   const i=target.findIndex(p=>p[0]===map);if(i>=0)result.push(source[i]);continue;
  }
  const t=m.cells[ny*m.width+nx];if(t>=14&&t!==17)continue;
  const p=[map,nx,ny];result.push(automatic?(stairs.get(p.join('/'))||p):p);
 }
 if(!automatic&&stairs.has([map,x,y].join('/')))result.push(stairs.get([map,x,y].join('/')));
 return result;
}
function reachable(start,automatic){
 const queue=[start],seen=new Set([start.join('/')]);
 for(let i=0;i<queue.length;i++)for(const p of neighbors(queue[i],automatic)){
  const key=p.join('/');if(!seen.has(key)){seen.add(key);queue.push(p);}
 }
 return seen;
}
// Compare connectivity from every arrival against the manual-stairs baseline.
// Doors are treated as open, movable NPCs and encounters ignored in both graphs.
const arrivals=[...new Map([...stairs.values()].filter(p=>p[0]!==1).map(p=>[p.join('/'),p])).values()];
let comparisons=0, floorComparisons=0;
for(const start of arrivals){
 const old=reachable(start,false),now=reachable(start,true);
 for(const key of old)if(!key.startsWith('1/')&&!stairs.has(key)){
  assert.ok(now.has(key),`Lost floor/item access ${start} -> ${key}`);floorComparisons++;
 }
 const exits=[...old].filter(k=>k.startsWith('1/'));
 assert.ok(!exits.length||exits.some(k=>now.has(k)),`No exit after arrival ${start}`);
 for(const end of arrivals)if(old.has(end.join('/'))){assert.ok(now.has(end.join('/')),`Lost staircase reachability ${start} -> ${end}`);comparisons++;}
}
console.log(JSON.stringify({output_sha1:createHash('sha1').update(rom).digest('hex'),frames:frameCount,maps:28,stair_tiles:stairs.size,arrival_positions:arrivals.length,connectivity_comparisons:comparisons,non_stair_access_comparisons:floorComparisons,
 no_new_stair_arrival_traps:true,limits:'Static movement graph from emulated map definitions, hidden stairs revealed, doors open; moving NPCs, encounters, key supply and event prerequisites are excluded. This complements normal-input stair tests, not a full playthrough.'},null,2));
