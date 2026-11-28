import DOMPurify from './vendor/purify.js';
import {LIMITS,randomKey} from './core.js';
export function cleanMobile(html){return DOMPurify.sanitize(html,{ALLOWED_TAGS:['h1','h2','h3','h4','p','br','strong','b','em','i','u','s','ul','ol','li','table','thead','tbody','tfoot','tr','th','td','pre','code','blockquote','div','span','dl','dt','dd','sup','sub','hr','figure','figcaption'],ALLOWED_ATTR:['class','colspan','rowspan','scope'],FORBID_TAGS:['style','script','svg','math'],ALLOW_DATA_ATTR:false});}
export function parseUpload(html,mobileText=''){
 if(new TextEncoder().encode(html).length>LIMITS.html)throw Error('HTML превышает лимит 5 МБ');
 const doc=new DOMParser().parseFromString(html,'text/html');
 let manifest,mobile;try{manifest=JSON.parse(doc.querySelector('#lecture-manifest')?.textContent||'null');mobile=JSON.parse(mobileText||doc.querySelector('#lecture-mobile')?.textContent||'null');}catch{throw Error('Ошибка в JSON-данных презентации');}
 if(manifest?.schema!=='lecture-deck/v1'||!manifest.title||manifest.title.length>200)throw Error('Нет корректного lecture-manifest. Подготовьте HTML по инструкции.');
 const slides=Array.isArray(mobile)?mobile:mobile?.slides;
 if(!Array.isArray(slides)||!slides.length||slides.length>LIMITS.slides||manifest.slideCount!==slides.length)throw Error('Количество слайдов HTML и мобильного конспекта не совпадает');
 const safe=slides.map((s,i)=>{if(typeof s.title!=='string'||!s.title.trim()||s.title.length>200||typeof s.html!=='string')throw Error('Неверные данные слайда '+(i+1));return {title:s.title.trim(),html:cleanMobile(s.html)};});
 if(new TextEncoder().encode(JSON.stringify(safe)).length>LIMITS.mobile)throw Error('Мобильный конспект превышает лимит 1 МБ');
 return {meta:{title:manifest.title.trim(),slideCount:safe.length,adapter:'lecture-v1'},html,slides:safe};
}
export function frameSource(html,adapter){
 const doc=new DOMParser().parseFromString(html,'text/html');doc.querySelectorAll('base,meta[http-equiv="Content-Security-Policy"]').forEach(n=>n.remove());
 const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";doc.head.prepend(policy);
 const bridge=doc.createElement('script');
 const legacy=adapter==='legacy-presentations'?"const original=go;go=n=>request(n);api={getSlideCount:()=>titles.length,setSlide:original};":adapter==='legacy-web'?"const original=show;show=n=>request(n);api={getSlideCount:()=>items.length,setSlide:original};":"api=window.LectureDeck;";
 bridge.textContent=`(()=>{let api,channel,epoch;function request(n){if(channel)parent.postMessage({type:'lecture:navigate',channel,epoch,index:n},'*');} ${legacy} window.LectureRequestSlide=request;addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;if(m?.type==='lecture:init'&&!channel){channel=m.channel;epoch=m.epoch;if(!api||typeof api.setSlide!=='function'){parent.postMessage({type:'lecture:error',channel,epoch},'*');return;}parent.postMessage({type:'lecture:ready',channel,epoch,count:api.getSlideCount()},'*');}if(m?.type==='lecture:set-slide'&&m.channel===channel&&m.epoch===epoch&&Number.isInteger(m.index)&&m.index>=0&&m.index<api.getSlideCount())api.setSlide(m.index);});})();`;
 doc.body.append(bridge);return '<!doctype html>'+doc.documentElement.outerHTML;
}
export function newChannel(){return randomKey();}
