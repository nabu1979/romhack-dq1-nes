// Automatic stairs regression. Test placements are debugger fixtures; actions use normal input.
// node tools/test_stairs.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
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
function walkOnce(button) {
 const before=JSON.stringify(position());nes.buttonDown(1,button);
 let moved=false;
 for(let f=0;f<240;f++){nes.frame();frameCount++;if(JSON.stringify(position())!==before){moved=true;break;}}
 nes.buttonUp(1,button);assert.ok(moved,`Walk blocked at ${before}, button ${button}`);run([180]);
}
// Actual walking into throne-room stairs, stationary arrival and walking return.
place(5,7,8);const initialEntries=stairsEntries;run([[7,16],180]);
assert.deepEqual(position(),{map:4,x:7,y:7});assert.equal(stairsEntries,initialEntries+1);
run([360]);assert.deepEqual(position(),{map:4,x:7,y:7});assert.equal(stairsEntries,initialEntries+1);
walkOnce(7);walkOnce(6);assert.deepEqual(position(),{map:5,x:8,y:8});
run([180]);assert.deepEqual(position(),{map:5,x:8,y:8});
// Leaving and then re-entering is a new walking event.
run([[6,16],30,[7,16],180]);assert.deepEqual(position(),{map:4,x:7,y:7});
// Merely spawning/standing on stairs cannot trigger the movement hook.
place(5,8,8);const idle=stairsEntries;run([360]);assert.equal(stairsEntries,idle);assert.deepEqual(position(),{map:5,x:8,y:8});

// Hidden stairs stay hidden until the original SEARCH command reveals them.
place(2,9,1);assert.equal(tile(10,1),0x0d);const hiddenEntry=stairsEntries;
walkOnce(7);assert.deepEqual(position(),{map:2,x:10,y:1});assert.equal(stairsEntries,hiddenEntry);
place(2,10,1);const beforeReveal=reveals;
run([[0,8],90,[5,8],30,[0,8],240,[0,8],240]);
assert.equal(reveals,beforeReveal+1);assert.equal(nes.cpu.mem[0xcf]&4,4);assert.equal(tile(10,1),5);
assert.deepEqual(position(),{map:2,x:10,y:1});
run([[0,8],360,[1,8],180]);
walkOnce(6);
assert.deepEqual(position(),{map:2,x:9,y:1});
walkOnce(7);
assert.deepEqual(position(),{map:15,x:9,y:0});
// Original castle exit and overworld entrance paths remain independent of stairs.
place(4,11,29);const beforeExit=stairsEntries;walkOnce(5);
assert.deepEqual(position(),{map:1,x:43,y:43});assert.equal(stairsEntries,beforeExit);
place(1,43,42);walkOnce(5);assert.deepEqual(position(),{map:4,x:11,y:29});assert.equal(stairsEntries,beforeExit);
// Every resolved staircase endpoint in the original transition tables.
const jp=fs.readFileSync(japanPath), matrix=[], skipped=[], seen=new Set();
assert.equal(createHash('sha1').update(jp).digest('hex'),'17aa26ecd1197a2cd2b5f02d71aec3342b229d25');
for(const [a,b] of [[0x5727,0x581a],[0x5f85,0x5fc3]]) assert.deepEqual(rom.subarray(a,b),jp.subarray(a,b));
for(let i=0;i<51;i++) for(const reverse of [false,true]) {
 const a=(reverse?0xf1b3:0xf11a)+i*3,b=(reverse?0xf11a:0xf1b3)+i*3;
 const [map,x,y]=jp.subarray(a,a+3);
 const key=[map,x,y].join('/');if(seen.has(key))continue;seen.add(key);
 place(map,x,y,4);
 const t=tile(x,y);if(t!==3&&t!==5){skipped.push({map,x,y,tile:t});continue;}
 // The original tables have shared destinations: use the first match in
 // the table selected by the actual tile, rather than assuming bijection.
 const source=t===5?0xf11a:0xf1b3,destination=t===5?0xf1b3:0xf11a;
 let target;
 for(let j=0;j<51;j++)if(jp[source+j*3]===map&&jp[source+j*3+1]===x&&jp[source+j*3+2]===y){target=[...jp.subarray(destination+j*3,destination+j*3+3)];break;}
 assert.ok(target);const [toMap,toX,toY]=target;
 let neighbor;
 for(const [dx,dy,button] of [[-1,0,7],[1,0,6],[0,-1,5],[0,1,4]]){
  const nx=x+dx,ny=y+dy,m=nes.cpu.mem;
  if(nx<0||ny<0||nx>m[0x13]||ny>m[0x14])continue;
  const nt=tile(nx,ny);if(nt>=14)continue;
  let occupied=false;for(let j=0;j<60;j+=3)if((m[0x51+j]&31)===nx&&(m[0x52+j]&31)===ny)occupied=true;
  if(m[0x8d]===0xff||!occupied){neighbor=[nx,ny,button];break;}
 }
 assert.ok(neighbor,`No walkable approach for ${map}/${x}/${y}: ${JSON.stringify([[-1,0],[1,0],[0,-1],[0,1]].map(([dx,dy])=>[x+dx,y+dy,tile(x+dx,y+dy)]))} bounds ${nes.cpu.mem[0x13]}/${nes.cpu.mem[0x14]}`);
 place(map,neighbor[0],neighbor[1],4);
 const entries=stairsEntries;walkOnce(neighbor[2]);
 assert.deepEqual(position(),{map:toMap,x:toX,y:toY},`Stairs ${map}/${x}/${y}`);
 assert.equal(stairsEntries,entries+1);
 run([60]);assert.deepEqual(position(),{map:toMap,x:toX,y:toY});
 process.stderr.write(`Verified stairs ${map}/${x}/${y} -> ${toMap}/${toX}/${toY}\n`);
 matrix.push({from:[map,x,y],to:[toMap,toX,toY],tile:t});
}
console.log(JSON.stringify({output_sha1:createHash('sha1').update(rom).digest('hex'),frames:frameCount,core_stairs_cases:true,hidden_search_and_reentry:true,castle_exit_and_entrance:true,
 all_stair_endpoints:matrix.length,transitions:matrix,non_stair_endpoints_skipped:skipped.length,
 limits:'JSNES; map/adjacent starting positions are debugger fixtures. Stair entry, walking return and hidden discovery use normal controller input.'},null,2));
