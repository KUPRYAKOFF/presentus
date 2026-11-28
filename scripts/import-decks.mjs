import fs from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=process.argv[2]||'C:/Users/kupri/Downloads';
const out=path.join(root,'public/decks');await fs.mkdir(out,{recursive:true});
const names=[['presentations','vidy-kompyuternyh-prezentaciy.html'],['web','osnovy-web-razrabotki.html']];
const stub=()=>({style:{},addEventListener(){},querySelector(){return stub();},querySelectorAll(){return[];}});
for(const [id,name] of names){
  const html=await fs.readFile(path.join(source,name),'utf8');
  const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).join('\n');
  const ctx=vm.createContext({document:{querySelector:stub,querySelectorAll:()=>[]},matchMedia:()=>({matches:true}),console});
  const prefix=id==='presentations'?script.slice(0,script.indexOf('const start=k=>')):script.slice(0,script.indexOf('let index=0,active=null;'));
  const expr=id==='presentations'?`views.map((fn,i)=>{idx=i;return {title:titles[i],html:fn(),notes:talks[i]};})`:`items.map((d,i)=>({title:(d.html.match(/<h[12][^>]*>([\\s\\S]*?)<\\/h[12]>/i)?.[1]||'Слайд '+(i+1)).replace(/<[^>]*>/g,' ').trim(),html:d.html}))`;
  const data=vm.runInContext(prefix+'\n;'+expr,ctx,{timeout:10000});
  // Reading data contains text and tables. Keep large embedded illustrations
  // in the original desktop deck so joining a room stays quick on phones.
  for(const slide of data)slide.html=slide.html.replace(/<img\b[^>]*>/gi,tag=>{
    const alt=tag.match(/\balt="([^"]*)"/i)?.[1];
    return '<p class="image-caption">'+(alt?alt.replace(/</g,'&lt;').replace(/>/g,'&gt;'):'Иллюстрация показана на основном экране.')+'</p>';
  });
  await fs.writeFile(path.join(out,id+'.json'),JSON.stringify(data));
  const fn=id==='presentations'?'go':'show',idx=id==='presentations'?'idx':'index',count=id==='presentations'?'titles.length':'items.length';
  const bridge=`\n<script>\n(()=>{if(!new URLSearchParams(location.search).has('linked'))return;const original=${fn};let receiving=false;const canControl=new URLSearchParams(location.search).get('control')==='1';${fn}=function(n){if(receiving)return original(n);if(canControl&&Number.isInteger(n)&&n>=0&&n<${count})parent.postMessage({type:'lecture:navigate',index:n},location.origin);};addEventListener('message',e=>{if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='lecture:set-slide')return;const n=e.data.index;if(!Number.isInteger(n)||n<0||n>=${count})return;receiving=true;try{${fn}(n);}finally{receiving=false;}});parent.postMessage({type:'lecture:ready',index:${idx}},location.origin);})();\n</script>\n`;
  await fs.writeFile(path.join(out,id+'.html'),html.replace('</body>',bridge+'</body>'));
  console.log(`${id}: ${data.length} slides imported`);
}
