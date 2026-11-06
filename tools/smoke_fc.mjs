// Read-only original-ROM smoke test. Requires a local JSNES source checkout.
// node tools/smoke_fc.mjs /path/to/jsnes/src/nes.js /path/to/Japan.nes
// Tested JSNES revision: b8a45d088e922b6abcd87c4eb1b7237919e9d3d2
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [emulator, romPath] = process.argv.slice(2);
if (!emulator || !romPath) throw new Error('Expected JSNES module path and Japanese ROM path');
const rom = fs.readFileSync(romPath);
assert.equal(createHash('sha1').update(rom).digest('hex'), '17aa26ecd1197a2cd2b5f02d71aec3342b229d25');
const { default: NES } = await import(pathToFileURL(emulator));
const nes = new NES({ emulateSound: false });
nes.loadROM(rom.toString('binary'));
const watched = [0xc94e, 0xc95d, 0xc96c, 0xc979, 0xce16, 0xb949, 0xbbfc, 0xee83];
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
run([...press(0, 60), ...press(0, 60)]);
assert.ok(hits.ce16 > 0, 'TALK direction-selection entry was not executed');
assert.equal(nes.cpu.mem[0xd8], 5, 'Direction selector mode was not reached');
const directionSelector = { entry: 'CE16', mode: nes.cpu.mem[0xd8] };
// Cancel direction selection and command window, then exercise all directions.
run([...press(1, 60), ...press(1, 60)]);
for (const b of [4, 5, 6, 7]) run([[b, 16], 30]);
for (const a of watched) assert.ok(hits[a.toString(16)] > 0, `No execution at ${a.toString(16)}`);
console.log(JSON.stringify({ emulator_revision: 'b8a45d088e922b6abcd87c4eb1b7237919e9d3d2',
  frames: frameCount, opening, directionSelector, final_position: position(), executed_addresses: hits,
  limits: 'Original-ROM startup/input smoke test only; no patch, ending reachability or full-game regression.' }, null, 2));
