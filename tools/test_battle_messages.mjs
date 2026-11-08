// Actual-ROM JSNES tests. Debugger fixtures are labelled, not full-play claims.
// node tools/test_battle_messages.mjs /path/to/jsnes/src/nes.js patched.nes previous.nes
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [modulePath,newPath,oldPath,originalPath]=process.argv.slice(2);
const {default:NES}=await import(pathToFileURL(modulePath));
const specs=JSON.parse(fs.readFileSync(new URL('../src/battle-messages.json',import.meta.url)));
const charMap=JSON.parse(fs.readFileSync(new URL('../research/fc-text-encoding.json',import.meta.url)));
charMap['4F']='。';
const previous=fs.readFileSync(oldPath),current=fs.readFileSync(newPath);
assert.equal(createHash('sha1').update(previous).digest('hex'),'b0cffb59d10e764ed9e0bfacae3c3ca3ef1563d1');
const allowedPrg=new Set([...[0xc46f,0xc481,0xc475].flatMap(a=>[a,a+1,a+2]),0xe436,0xe437,0xe438,0xe439]);
for(let a=0x8000;a<0x10000;a++)if(!allowedPrg.has(a))assert.equal(current[a-0x8000+16],previous[a-0x8000+16],`Unrelated PRG changed ${a.toString(16)}`);
assert.deepEqual(current.subarray(0x8010,0x10010),previous.subarray(0x8010,0x10010),'Original CHR stays exact');
assert.deepEqual(current.subarray(0x12010,0x12010+1045),previous.subarray(0x12010,0x12010+1045),'Existing helper code stays exact');
const results={emulator_revision:'b8a45d088e922b6abcd87c4eb1b7237919e9d3d2',limits:'JSNES/debugger fixtures. Not hardware or a complete playthrough. Frame time at nominal 60 Hz. Random draws can differ when display duration changes.',variants:{}};
const cases=[
 ['normal_attack',0xe445,{}],['miss',0xe49f,{}],['dodge',0xe4cc,{}],['critical',0xe46f,{}],
 ['enemy_attack',0xe9ea,{}],['enemy_miss',0xea06,{}],
 ['gira',0xe549,{0xc6:100,0xcb:100},1],['hoimi',0xe549,{0xc6:100,0xcb:100,0xc5:1},0],
 ['rariho',0xe549,{0xc6:100},2],['mahoton',0xe549,{0xc6:100},4],
 ['enemy_gira',0xea4a,{0xc5:100,0xca:100}],['enemy_sleep',0xeab9,{0xc5:255,0xca:255}],
 ['enemy_heal',0xeacd,{0xe2:1}],['breath',0xeb14,{0xc5:100}],
 ['victory',0xe79b,{}],['escape_success',0xe6b5,{0xdf:0x40}],
 ['escape_fail',0xe6b5,{0xc9:0,0x101:255}],['death',0xeb47,{0:255,0xc5:1}]
];
for(const [variant,path]of [...(originalPath?[['original_fc',originalPath]]:[]),['before',oldPath],['after',newPath]]){
 const rom=fs.readFileSync(path);let pixels;
 const nes=new NES({emulateSound:false,onFrame:b=>pixels=b.slice()});nes.loadROM(rom.toString('binary'));
 const frames=n=>{for(let i=0;i<n;i++)nes.frame();};
 const press=(b,n=180)=>{nes.buttonDown(1,b);frames(2);nes.buttonUp(1,b);frames(n);};
 frames(180);nes.buttonDown(1,3);frames(1);nes.buttonUp(1,3);frames(90);
 press(0,60);press(3,90);for(let i=0;i<3;i++)press(0,20);press(0);press(0,240);
 for(let i=0;i<6;i++)press(0);press(0,90);press(0,60);for(let i=0;i<4;i++)press(0,240);
 assert.equal(nes.cpu.mem[0x45],5);assert.equal(nes.cpu.mem[0x3a],3);assert.equal(nes.cpu.mem[0x3b],4);
 nes.cpu.REG_ACC=0;nes.cpu.REG_PC=0xe327;frames(600);
 const snap=JSON.stringify(nes.toJSON());
 const restore=()=>nes.fromJSON(JSON.parse(snap));
 const data={sha1:createHash('sha1').update(rom).digest('hex'),messages:[],scenarios:[]};results.variants[variant]=data;
 // Render every replacement through the real engine. Artificial eight-glyph name
 // and 3-digit values exceed the longest practical DQ1 battle substitutions.
 const renderSpecs=variant==='original_fc'?JSON.parse(fs.readFileSync(new URL('../research/dq1-message-metadata.json',import.meta.url))).filter(e=>e.id!=='0F1'):specs;
 for(const spec of renderSpecs){
  restore();const m=nes.cpu.mem,id=parseInt(spec.id,16);let frame=0,done=false,waits=0,keywaits=0,glyphs=[],lineBreaks=0;
  for(let i=0;i<8;i++)m[0xa3+i]=0x0a;m[0xab]=0xfa; // enemy/spell buffer
  for(let i=0;i<4;i++)m[0xb5+i]=0x0a;m[0xb9]=0xfa;
  m[0]=123;m[1]=0;m[0xd2]=m[0xd4];m[0xd3]=18;
  const stub=[0x20,id>=256?0x10:0x16,0xc4,id&255,0x4c,0x04,0x6a];
  for(let i=0;i<stub.length;i++)m[0x6a00+i]=stub[i];nes.cpu.REG_PC=0x69ff;
  const execute=nes.cpu.emulate.bind(nes.cpu);
  nes.cpu.emulate=()=>{
   const pc=nes.cpu.REG_PC+1;
   if(pc===0x6a04)done=true;
   if(pc===0xbd85)waits++;
   if(pc===0xbeb0)keywaits++;
   if(pc===0xbd4a)lineBreaks++;
   if(pc===0xbef0){const ptr=m[0x99]+256*m[0x9a],c=m[ptr],mod=m[ptr+1];
    let ch=charMap[c.toString(16).padStart(2,'0').toUpperCase()]??`<${c.toString(16)}>`;
    if(mod===0xf8)ch+='\u3099';if(mod===0xf9)ch+='\u309a';
    glyphs.push({frame,column:m[0x97]-m[0xd4],row:m[0x98],text:ch.normalize('NFC')});
   }return execute();
  };
  for(;frame<1000&&!done;frame++)nes.frame();
  assert.ok(done,`${variant} message ${spec.id} froze`);
  assert.equal(keywaits,0);
  if(variant==='after')for(const g of glyphs)assert.ok(g.column>=0&&g.column<18,`overflow ${spec.id} ${JSON.stringify(g)}`);
  data.messages.push({id:spec.id,frames:frame,first_glyph_frame:glyphs[0]?.frame,last_glyph_frame:glyphs.at(-1)?.frame,glyphs:glyphs.length,max_columns:Math.max(...glyphs.map(g=>g.column))+1,line_breaks:lineBreaks,fixed_waits:waits,key_waits:keywaits,text:glyphs.map(g=>g.text).join('')});
 }
 // Shared spell message remains byte-for-byte text-identical outside battle.
 restore();nes.cpu.mem[0x6805]=0;const m=nes.cpu.mem;m[0xd2]=m[0xd4];m[0xd3]=18;
 for(let i=0;i<8;i++)m[0xa3+i]=0x0a;m[0xab]=0xfa;
 for(let i=0;i<7;i++)m[0x6a00+i]=[0x20,0x16,0xc4,0x30,0x4c,0x04,0x6a][i];
 nes.cpu.REG_PC=0x69ff;let done=false,fieldGlyphs=[];const fieldExecute=nes.cpu.emulate.bind(nes.cpu);
 nes.cpu.emulate=()=>{const pc=nes.cpu.REG_PC+1;if(pc===0x6a04)done=true;if(pc===0xbef0){const p=m[0x99]+256*m[0x9a];fieldGlyphs.push([m[p],m[p+1]===0xf8?0xf8:m[p+1]===0xf9?0xf9:0]);}return fieldExecute();};
 for(let f=0;f<1000&&!done;f++)nes.frame();assert.ok(done);data.field_spell_glyphs=fieldGlyphs.slice();
 // Branch fixtures exercise actual combat code, including real calculations and
 // effects. No replacement of random/calculation routines is made in this test.
 for(const [name,pc,mem,acc]of cases){
  restore();let frame=0,end=0,logs=[],keywaits=0;
  for(const[k,v]of Object.entries(mem))nes.cpu.mem[+k]=v;
  nes.cpu.REG_PC=pc-1;if(acc!==undefined)nes.cpu.REG_ACC=acc;
  const execute=nes.cpu.emulate.bind(nes.cpu);
  nes.cpu.emulate=()=>{const pc=nes.cpu.REG_PC+1,m=nes.cpu.mem,s=nes.cpu.REG_SP;
   if(pc===0xc410||pc===0xc416||pc===0xc408){const ret=m[0x100|((s+1)&255)]|m[0x100|((s+2)&255)]<<8;logs.push({frame,id:((pc===0xc408?nes.cpu.REG_ACC:m[ret+1])+(pc===0xc410?256:0)).toString(16)});}
   if(pc===0xbeb0)keywaits++;
   if([0xe43a,0xec54,0xec5a,0xebcf].includes(pc))end=pc;
   return execute();
  };
  for(;frame<12000&&!end;frame++)nes.frame();
  assert.ok(end,`${variant} ${name}: no exit within 12000 frames`);
  if(variant==='after')assert.ok(!logs.some(x=>x.id==='e8'));
  data.scenarios.push({name,frames:frame,end:end.toString(16),messages:logs,hp:nes.cpu.mem[0xc5],mp:nes.cpu.mem[0xc6],key_waits:keywaits});
  if(name==='death'){
   const before=nes.cpu.mem[0xc5];frames(90);assert.equal(nes.cpu.mem[0xc5],before);
   press(0,180);assert.ok(nes.cpu.REG_PC+1!==0xebcf);data.death_input_continues=true;
  }
 }
 // Actual battle command input twice. No automatic new action is inserted.
 restore();let attacks=0;const inputExecute=nes.cpu.emulate.bind(nes.cpu);
 nes.cpu.emulate=()=>{if(nes.cpu.REG_PC+1===0xe445)attacks++;return inputExecute();};
 press(0,650);assert.equal(attacks,1);press(0,650);assert.equal(attacks,2);data.normal_button_presses=2;
}
assert.deepEqual(results.variants.before.field_spell_glyphs,results.variants.after.field_spell_glyphs,'Field spell text must not change');
for(const a of results.variants.after.messages){const b=results.variants.before.messages.find(x=>x.id===a.id);assert.ok(a.glyphs<b.glyphs,`No actual shortening ${a.id}`);assert.equal(a.fixed_waits,b.fixed_waits);}
results.message_savings=results.variants.after.messages.map(a=>{const b=results.variants.before.messages.find(x=>x.id===a.id);return {id:a.id,glyphs_saved:b.glyphs-a.glyphs,frames_saved:b.frames-a.frames};});
console.log(JSON.stringify(results,null,2));
