// Six-command menu and search/take regression; placements are debugger fixtures.
// node tools/test_menu.mjs /path/to/jsnes/src/nes.js patched.nes Japan.nes USA-Rev1.nes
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
const handlers=[0xce16,0xdeee,0xda30,0xd810,0xda09,0xcd97,0xdfce,0xde66,0xde06,0xe1a1];
let hits={};
function restore(){nes.fromJSON(JSON.parse(snapshot));hits={};const execute=nes.cpu.emulate.bind(nes.cpu);nes.cpu.emulate=()=>{const pc=(nes.cpu.REG_PC+1)&65535;if(handlers.includes(pc))hits[pc]=(hits[pc]||0)+1;return execute();};}
function open(){run([[0,8],180]);assert.equal(nes.cpu.mem[0xd7],3);assert.equal(nes.cpu.mem[0xd8],0);assert.equal(nes.cpu.mem[0xd9],0);}
function move(button){run([[button,8],30]);}
restore();open();
const rgb=Buffer.alloc(256*240*3);for(let i=0;i<256*240;i++){let c=nes.ppu.buffer[i];rgb[i*3]=c&255;rgb[i*3+1]=(c>>8)&255;rgb[i*3+2]=(c>>16)&255;}
fs.writeFileSync('/tmp/menu.ppm',Buffer.concat([Buffer.from('P6\n256 240\n255\n'),rgb]));
for(let col=0;col<2;col++)for(let row=0;row<3;row++){
 restore();open();if(col)move(7);for(let i=0;i<row;i++)move(5);
 assert.equal(nes.cpu.mem[0xd8],col);assert.equal(nes.cpu.mem[0xd9],row);
 run([[0,8],180]);assert.ok(hits[handlers[col*3+row]],`Missing handler ${col}/${row} ${JSON.stringify(hits)}`);
}
restore();open();move(4);assert.equal(nes.cpu.mem[0xd9],0);move(6);assert.equal(nes.cpu.mem[0xd8],0);
move(5);move(5);move(5);assert.equal(nes.cpu.mem[0xd9],2);move(7);move(7);assert.equal(nes.cpu.mem[0xd8],1);
move(4);move(4);move(4);assert.equal(nes.cpu.mem[0xd9],0);move(6);assert.equal(nes.cpu.mem[0xd8],0);
run([[1,8],120]);assert.deepEqual(position(),{map:5,x:3,y:4});
function place(map,x,y){
 restore();const m=nes.cpu.mem;m[0x45]=map;m[0xc5]=m[0xca]=100;
 for(const a of [0x3a,0x8e,0x90])m[a]=x;
 for(const a of [0x3b,0x8f,0x92])m[a]=y;
 nes.cpu.REG_PC=0xd74a;run([180]);
}
function search(){open();move(5);run([[0,8],240]);}
function until(predicate){for(let i=0;i<5&&!predicate();i++)run([[0,8],240]);assert.ok(predicate(),`Action incomplete ${JSON.stringify(hits)}`);}
const inventory=()=>Array.from(nes.cpu.mem.slice(0xc1,0xc5));
place(5,4,4);search();until(()=>nes.cpu.mem[0xbc]===120);
assert.ok(hits[0xdfce]);assert.ok(hits[0xe1a1]);assert.deepEqual(Array.from(nes.cpu.mem.slice(0x2a,0x2c)),[4,4]);
run([[0,8],360,[1,8],180]);const taken=hits[0xdfce];search();
assert.equal(hits[0xdfce],taken);assert.ok(hits[0xdeee]);assert.equal(nes.cpu.mem[0xbc],120);
place(5,5,4);search();until(()=>inventory()[0]===1);assert.ok(hits[0xdfce]);assert.ok(hits[0xde06]);
place(5,5,4);nes.cpu.mem.fill(0x11,0xc1,0xc5);search();until(()=>hits[0xde66]);assert.deepEqual(inventory(),[0x11,0x11,0x11,0x11]);
for(const [map,x,y,address] of [[5,6,1,0xbf],[9,8,6,0xc0]])for(const count of [0,6]){
 place(map,x,y);nes.cpu.mem[address]=count;search();until(()=>hits[0xe1a1]);assert.equal(nes.cpu.mem[address],count===6?6:1);
}
for(const [map,x,y,item] of [[1,83,113,7],[7,9,6,5]]){
 place(map,x,y);search();until(()=>inventory()[0]===item);assert.ok(hits[0xdeee]);assert.ok(!hits[0xdfce]);
}
place(3,18,12);search();until(()=>(nes.cpu.mem[0xbe]&0x1c)===0x1c);assert.ok(hits[0xdeee]);assert.ok(!hits[0xdfce]);
place(5,3,4);const emptyInventory=inventory();search();run([[0,8],240]);assert.ok(hits[0xdeee]);assert.ok(!hits[0xdfce]);assert.deepEqual(inventory(),emptyInventory);
const jp=fs.readFileSync(japanPath);
assert.deepEqual(rom.subarray(0x5efe,0x61df),jp.subarray(0x5efe,0x61df)); // original SEARCH and TAKE bodies
console.log(JSON.stringify({output_sha1:createHash('sha1').update(rom).digest('hex'),frames:frameCount,six_command_dispatch:true,cursor_six_positions_and_bounds:true,cancel:true,
 search_chest_gold_and_repeat:true,search_chest_item:true,full_inventory_original_handler:true,key_and_herb_caps:true,
 hidden_token_flute_armor:true,empty_search:true,original_search_and_take_bodies_unchanged:true,
 limits:'JSNES with debugger map/position/inventory fixtures; menu selections and discovery/collection use normal controller input.'},null,2));
