// CHR-read vblank regression. Placements are debugger fixtures; transitions use normal input.
// node tools/test_transitions.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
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

const results=[], allTransfers=[];
let transfers=[], active=null, stopAtReturn=false;
const returned=Symbol('subroutine returned');
function instrument() {
 const execute=nes.cpu.emulate.bind(nes.cpu);
 nes.cpu.emulate=()=>{
  const pc=(nes.cpu.REG_PC+1)&65535;
  if(stopAtReturn && pc===0x4000)throw returned;
  if(pc===0xf135)active={start:[nes.ppu.scanline,nes.ppu.curX],bytes:nes.cpu.mem[0x42],source_bank:nes.cpu.mem[0x43]>>5};
  if(pc===0xf16d && active){active.end=[nes.ppu.scanline,nes.ppu.curX];transfers.push(active);allTransfers.push(active);active=null;}
  return execute();
 };
}
function restore(){nes.fromJSON(JSON.parse(snapshot));transfers=[];active=null;instrument();}
function place(map,x,y){
 restore();const m=nes.cpu.mem;m[0x45]=map;m[0xc5]=100;m[0xca]=100;
 for(const a of [0x3a,0x8e,0x90])m[a]=x;
 for(const a of [0x3b,0x8f,0x92])m[a]=y;
 nes.cpu.REG_PC=0xd74a;run([180]);transfers=[];
}
const jp=fs.readFileSync(japanPath);
const pairs=Array.from({length:51},(_,i)=>({
 source:Array.from(jp.subarray(0xf11a+i*3,0xf11d+i*3)),
 target:Array.from(jp.subarray(0xf1b3+i*3,0xf1b6+i*3))
})).filter(p=>p.source[0]===1 && [2,3,4,7,8,9,10,11].includes(p.target[0]));
for(const {source,target} of pairs){
 // Approach from a passable adjacent square, using real walking/map-entry code.
 let entered=false;
 for(const [dx,dy,b] of [[0,-1,5],[-1,0,7],[1,0,6],[0,1,4]]){
  place(1,source[1]+dx,source[2]+dy);const from=position();
  run([[b,16],240]);
  if(position().map!==target[0])continue;
  assert.deepEqual(position(),{map:target[0],x:target[1],y:target[2]});
  assert.ok(transfers.length>=4);
  results.push({from,to:position(),transfers});entered=true;break;
 }
 assert.ok(entered,`No walking entrance found for ${target}`);
 place(...target);const m=nes.cpu.mem;
 const b=target[1]===0?6:target[2]===0?4:target[1]===m[0x13]?7:target[2]===m[0x14]?5:null;
 assert.notEqual(b,null,`Arrival must be on boundary: ${target}`);
 const from=position();run([[b,16],240]);
 assert.deepEqual(position(),{map:1,x:source[1],y:source[2]});
 assert.ok(transfers.length>=4);results.push({from,to:position(),transfers});
}
const transitionOverruns=allTransfers.filter(t=>t.end[0]>=20);
assert.equal(transitionOverruns.length,0,
 `Town transitions overrun vblank: ${JSON.stringify(transitionOverruns.slice(0,2))}`);
// Exercise all raw CHR banks, chunk/remainder boundaries and restore modes.
// IRQ/NMI and PPU timing remain running, unlike CPU-only subroutine tests.
let copyCases=0;
for(const bank of [0,1,2,3]) for(const b5 of [0,1]) for(const e0 of [0,0x27])
 for(const length of [1,79,80,81,112,153,256]){
  restore();const cpu=nes.cpu,m=cpu.mem,offset=0x1e0,dest=0x4f3;
  m[0x04]=0;m[0xb5]=b5;m[0xe0]=e0;m[0x6805]=e0===0x27?0x80:0;
  m[0x3c]=offset&255;m[0x3d]=(offset>>8)|(bank<<5);
  m[0x3e]=dest&255;m[0x3f]=dest>>8;m[0x40]=length&255;m[0x41]=length>>8;
  cpu.push(0x3f);cpu.push(0xff);cpu.REG_PC=0xf0f9;
  stopAtReturn=true;let didReturn=false;
  try{run([20]);}catch(e){if(e!==returned)throw e;didReturn=true;}finally{stopAtReturn=false;}
  assert.ok(didReturn);
  assert.equal(transfers.length,Math.ceil(length/80));
  assert.equal(transfers.reduce((sum,t)=>sum+t.bytes,0),length);
  assert.deepEqual(Buffer.from(m.slice(dest,dest+length)),jp.subarray(0x8010+bank*8192+offset,0x8010+bank*8192+offset+length));
  const restoreOffset=e0===0x27?0xc010:0x10010;
  assert.deepEqual(Buffer.from(nes.ppu.vramMem.slice(0,8192)),rom.subarray(restoreOffset,restoreOffset+8192));
  copyCases++;
 }
const violations=allTransfers.filter(t=>t.end[0]>=20);
const worst=allTransfers.reduce((a,b)=>a.end[0]*341+a.end[1]>b.end[0]*341+b.end[1]?a:b);
const report={output_sha1:createHash('sha1').update(rom).digest('hex'),
 chunk_bytes:rom[0xf10b-0x8000+16],frames:frameCount,normal_input_transitions:results,
 isolated_copy_cases:copyCases,transfer_count:allTransfers.length,
 transfers_outside_vblank:violations.length,worst_transfer:worst,
 limits:'JSNES fixed revision only. Debugger placements plus ordinary walking, and isolated timed CHR reads. Not hardware/other-emulator/full-playthrough validation.'};
console.log(JSON.stringify(report,null,2));
assert.equal(violations.length,0,'CHR read/graphics/scroll restore must finish before pre-render scanline 20');
