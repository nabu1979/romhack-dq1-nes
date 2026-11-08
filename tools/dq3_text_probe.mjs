// Read-only DQ3 Rev 0A text observation harness. Requires private caller-created JSNES state.
// node dq3_text_probe.mjs /path/jsnes/src/nes.js DQ3.nes state.json output 0:2 9:30
// Actions button:frames; 9 means no input. CRIT=1 freezes test RAM $0567 bit5.
// Outputs text events and private state. Do not commit *-state.json.
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [emulator,romPath,statePath,out,...actions]=process.argv.slice(2); const {default:NES}=await import(pathToFileURL(emulator));const nes=new NES({emulateSound:false});nes.loadROM(fs.readFileSync(romPath).toString('binary'));nes.fromJSON(JSON.parse(fs.readFileSync(statePath)));
const ch={};function map(a,s){Array.from(s).forEach((c,i)=>ch[a+i]=c)}map(0,' 0123456789あいうえお');map(0x10,'かきくけこさしすせそたちつてとな');map(0x20,'にぬねのはひふへほまみむめもやゆ');map(0x30,'よらりるれろわをんっゃゅょアイオ');map(0x40,'カキクコサシスタテトナヌネハヒフ');map(0x50,'ホマミムメモラルレロンエニネノャ');map(0x60,'ッ');ch[0x68]='。';ch[0x69]='．';ch[0x6a]='゛';ch[0x6b]='゜';ch[0x6c]='〃';ch[0x6d]='。';ch[0x7f]='ー';ch[0x6e]='？';ch[0x6f]='！';
map(0x85,'ABCDEFGH');
const lines=()=>nes.ppu.nameTable[0].tile.slice(18*32,28*32).reduce((a,v,i)=>{if(i%32===0)a.push('');a[a.length-1]+=ch[v]??' ';return a},[]).map(x=>x.trimEnd());
let f=0,prev='',events=[];const go=(n,b)=>{if(b!==9)nes.buttonDown(1,b);for(let i=0;i<n;i++){if(process.env.CRIT)nes.cpu.mem[0x567]|=0x20;nes.frame();f++;let t=lines().join('\n');if(t!==prev){events.push({frame:f,text:t});prev=t;}}if(b!==9)nes.buttonUp(1,b)};
for(const a of actions){const [b,n]=a.split(':').map(Number);go(n,b)}fs.writeFileSync(out+'.json',JSON.stringify({events,state:undefined},null,2));fs.writeFileSync(out+'-state.json',JSON.stringify(nes.toJSON()));fs.writeFileSync(out+'.txt',events.map(e=>`${e.frame}\n${e.text}`).join('\n\n'));
