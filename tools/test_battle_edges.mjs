// Boundary tests with real ROM / JSNES. Debugger fixtures; not full playthrough.
// node tools/test_battle_edges.mjs /absolute/jsnes/src/nes.js new.nes previous.nes
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const [emu,newPath,oldPath]=process.argv.slice(2);
const {default:NES}=await import(pathToFileURL(emu));
const manifest=JSON.parse(fs.readFileSync(new URL('../build/manifest.json',import.meta.url)));
const specs=JSON.parse(fs.readFileSync(new URL('../src/battle-messages.json',import.meta.url)));
const symbols=manifest.symbols;
const result={limits:'JSNES debugger fixtures. Substitutions deliberately exceed ordinary names. Input during message is not a queued command, matching the previous ROM. No hardware or full-play claim.',variants:{}};
for(const [variant,path]of [['before',oldPath],['after',newPath]]){
 const rom=fs.readFileSync(path),nes=new NES({emulateSound:false});nes.loadROM(rom.toString('binary'));
 const base=nes.cpu.emulate.bind(nes.cpu);let observer=()=>{};
 nes.cpu.emulate=()=>{observer();return base();};
 let frame=0;const frames=n=>{for(let i=0;i<n;i++){nes.frame();frame++;}};
 const press=(b,n=180)=>{nes.buttonDown(1,b);frames(2);nes.buttonUp(1,b);frames(n);};
 frames(180);nes.buttonDown(1,3);frames(1);nes.buttonUp(1,3);frames(90);press(0,60);press(3,90);
 for(let i=0;i<3;i++)press(0,20);press(0);press(0,240);for(let i=0;i<6;i++)press(0);press(0,90);press(0,60);for(let i=0;i<4;i++)press(0,240);
 assert.equal(nes.cpu.mem[0x45],5);nes.cpu.REG_ACC=0;nes.cpu.REG_PC=0xe327;frames(600);
 const snapshot=JSON.stringify(nes.toJSON());
 const restore=()=>{observer=()=>{};for(let b=0;b<8;b++)nes.buttonUp(1,b);nes.fromJSON(JSON.parse(snapshot));const execute=nes.cpu.emulate.bind(nes.cpu);nes.cpu.emulate=()=>{observer();return execute();};frame=0;};
 const out={sha1:createHash('sha1').update(rom).digest('hex'),queue:[],input:[]};result.variants[variant]=out;
 // Every replacement, including voiced glyphs / dictionary / numerals.
 for(const spec of specs){
  restore();const m=nes.cpu.mem,id=parseInt(spec.id,16);let done=false,max=0,threshold=0,writes=0;
  m.fill(0x0a,0xa3,0xab);m[0xab]=0xfa;m.fill(0x0a,0xb5,0xb9);m[0xb9]=0xfa;m[0]=255;m[1]=0;
  m[0xd2]=m[0xd4];m[0xd3]=18;
  m.set([0x20,id>=256?0x10:0x16,0xc4,id&255,0x4c,0x04,0x6a],0x6a00);nes.cpu.REG_PC=0x69ff;
  observer=()=>{const pc=nes.cpu.REG_PC+1,q=m[0x04];max=Math.max(max,q);assert.ok(q<=0xc0,`queue overflow ${variant}/${spec.id} ${q}`);assert.equal(q%3,0);
   if(pc===parseInt(symbols.battle_text_ready,16)-3)threshold++;
   if(pc===0xaba4)writes++;
   if(pc===0x6a04)done=true;
  };
  while(!done&&frame<1200)frames(1);assert.ok(done,`not done ${variant} ${spec.id} pc=${(nes.cpu.REG_PC+1).toString(16)}`);out.queue.push({id:spec.id,max_bytes:max,threshold_flushes:threshold,enqueue_calls:writes});
 }
 // Force a valid 48-write backlog immediately before the bounded batch step.
 // This exercises the capacity branch even when ordinary short text drains sooner.
 if(variant==='after'){
  restore();const m=nes.cpu.mem;let injected=false,done=false,flush=0,max=0;
  m.fill(0x0a,0xa3,0xab);m[0xab]=0xfa;m[0]=255;m[1]=0;m[0xd2]=m[0xd4];m[0xd3]=18;
  m.set([0x20,0x16,0xc4,0xe6,0x4c,0x04,0x6a],0x6a00);nes.cpu.REG_PC=0x69ff;
  observer=()=>{const pc=nes.cpu.REG_PC+1;
   if(!injected&&pc===parseInt(symbols.battle_text_step,16)&&m[0x6806]){
    for(let i=0;i<0x90;i+=3)m.set([0x20,0x00,0x5f],0x300+i);
    m[0x03]=48;m[0x04]=0x90;injected=true;
   }
   max=Math.max(max,m[0x04]);assert.ok(m[0x04]<=0xc0);
   if(pc===parseInt(symbols.battle_text_ready,16)-3)flush++;
   if(pc===0x6a04)done=true;
  };
  while(!done&&frame<1200)frames(1);assert.ok(done);assert.ok(injected);assert.ok(flush>0,'Forced queue threshold was not exercised');
  out.forced_queue={initial_valid_writes:48,max_bytes:max,threshold_flushes:flush,completed:true};
 }
 // Consecutive enemy-name prefix then spell message, actual engine paths.
 restore();const m=nes.cpu.mem;let done=false,glyphs=[];m.fill(0x0a,0xa3,0xab);m[0xab]=0xfa;m[0xd2]=m[0xd4];m[0xd3]=18;
 const stub=[0x20,0x16,0xc4,0xfc];
 for(const [i,c]of [0x4b,0x49,0x6b,0x4e,0x46,0xfa].entries())stub.push(0xa9,c,0x8d,0xa3+i,0x00);
 stub.push(0x20,0x16,0xc4,0xfd);const end=0x6a00+stub.length;stub.push(0x4c,end&255,end>>8);
 m.set(stub,0x6a00);nes.cpu.REG_PC=0x69ff;
 observer=()=>{const pc=nes.cpu.REG_PC+1;if(pc===end)done=true;if(pc===0xbef0){const p=m[0x99]+256*m[0x9a];glyphs.push({column:m[0x97]-m[0xd4],row:m[0x98],byte:m[p]});}};
 while(!done&&frame<1200)frames(1);assert.ok(done);for(const g of glyphs)assert.ok(g.column>=0&&g.column<18,`combined prefix/spell overflow ${variant}`);
 out.enemy_prefix_spell={frames:frame,glyph_count:glyphs.length,max_columns:Math.max(...glyphs.map(g=>g.column))+1,rows:[...new Set(glyphs.map(g=>g.row))]};
 // Normal command followed by a 2-frame tap during damage display. Then issue
 // one fresh press when the command menu has returned; no phantom/duplicate hit.
 for(const mode of ['tap_during_damage','hold_across_ready']){
  restore();const m=nes.cpu.mem;m[0xe2]=255;m[0xc5]=255;m[0xca]=255;m[0xcc]=1;
  let attacks=0,damageStart=null,readyAt=null,pressed=false,released=false,commands=0;
  observer=()=>{const pc=nes.cpu.REG_PC+1;if(pc===0xe445)attacks++;if(pc===0xe43a&&attacks===1&&readyAt===null)readyAt=frame;
   if(pc===0xc416){const s=nes.cpu.REG_SP,ret=m[0x100|((s+1)&255)]|m[0x100|((s+2)&255)]<<8;if(m[ret+1]===0xfa&&damageStart===null)damageStart=frame;}
  };
  press(0,0);commands++;
  while(frame<1800){
   if(damageStart!==null&&!pressed&&frame>=damageStart+10){nes.buttonDown(1,0);pressed=true;}
   if(mode==='tap_during_damage'&&pressed&&!released&&frame>=damageStart+12){nes.buttonUp(1,0);released=true;}
   frames(1);if(readyAt!==null&&frame>=readyAt+20)break;
  }
  assert.notEqual(damageStart,null);assert.notEqual(readyAt,null);
  if(mode==='hold_across_ready'){nes.buttonUp(1,0);released=true;frames(10);}
  const afterBoundary=attacks;
  if(mode==='tap_during_damage')assert.equal(attacks,1,'Display tap must not queue phantom action');
  // A held key may be accepted at readiness, as in the previous implementation.
  if(afterBoundary===1){press(0,650);commands++;assert.equal(attacks,2,'Ready-menu press was lost');}
  out.input.push({mode,damage_start_frame:damageStart,menu_ready_frame:readyAt,attacks_at_boundary:afterBoundary,attacks_after_fresh_press:attacks,explicit_command_presses:commands});
 }
}
const a=result.variants.after.input,b=result.variants.before.input;
for(let i=0;i<a.length;i++)assert.equal(a[i].attacks_at_boundary,b[i].attacks_at_boundary,'Input acceptance semantics changed');
// Threshold forced-capacity fixture below verifies branch independently.
console.log(JSON.stringify(result,null,2));
