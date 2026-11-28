export const BASE=new URL('./',import.meta.url);
export const LIMITS={html:5*1024*1024,mobile:1024*1024,slides:500};
export const BUILTINS={presentations:{title:'Виды компьютерных презентаций',file:'presentations.html',data:'presentations.json',slideCount:32},web:{title:'Основы веб-разработки',file:'web.html',data:'web.json',slideCount:39}};
export const DECKS=BUILTINS;
export const asset=path=>new URL(path,BASE).href;
export const emailKey=email=>email.trim().toLowerCase().replace(/\./g,',');
export function clampSlide(value,count){return Math.max(0,Math.min(count-1,Math.trunc(Number(value)||0)));}
export function randomKey(bytes=16){return [...crypto.getRandomValues(new Uint8Array(bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function code(length){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return [...crypto.getRandomValues(new Uint8Array(length))].map(x=>alphabet[x%32]).join('');}
export const roomCode=()=>code(8),controllerCode=()=>code(10);
export const validRoom=value=>/^[A-HJ-NP-Z2-9]{8}$/.test(value);
export const validControllerCode=value=>/^[A-HJ-NP-Z2-9]{10}$/.test(value);
export const normalizeControllerCode=value=>String(value).toUpperCase().replace(/[\s-]/g,'');
export const isActive=(room,now=Date.now())=>Boolean(room?.active&&room.expiresAt>now);
export const roomStatus=(room,now=Date.now())=>!room?.active?'Занятие завершено':room.expiresAt<=now?'Срок занятия истёк':'Занятие идёт';
export function urlFor(room,role,key='',base=BASE.href){const url=new URL(role==='remote'?'remote/':'./',base);url.searchParams.set('room',room);url.searchParams.set('role',role);if(key)url.hash=new URLSearchParams({key}).toString();return url.href;}
