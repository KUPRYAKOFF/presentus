export const BASE=new URL('./',import.meta.url);
export const LIMITS={html:5*1024*1024,mobile:1024*1024,slides:500};
export const BUILTINS={presentations:{title:'Виды компьютерных презентаций',file:'presentations.html',data:'presentations.json',slideCount:32},web:{title:'Основы веб-разработки',file:'web.html',data:'web.json',slideCount:39}};
export const DECKS=BUILTINS;
export const asset=path=>new URL(path,BASE).href;
export const emailKey=email=>email.trim().toLowerCase().replace(/\./g,',');
export function clampSlide(value,count){return Math.max(0,Math.min(count-1,Math.trunc(Number(value)||0)));}
export function randomKey(bytes=16){return [...crypto.getRandomValues(new Uint8Array(bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function code(){const range=1000000,limit=Math.floor(2**32/range)*range;let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=limit);return String(n%range).padStart(6,'0');}
export const roomCode=()=>code(),controllerCode=()=>code();
export const validRoom=value=>/^\d{6}$/.test(value);
export const validRoomLink=value=>validRoom(value)||/^[A-HJ-NP-Z2-9]{8}$/.test(value);
export const validControllerCode=value=>/^\d{6}$/.test(value);
export const normalizeControllerCode=value=>String(value).toUpperCase().replace(/[\s-]/g,'');
export const IDLE_TIMEOUT=3*60*60*1000;
export const deadlineAt=room=>room?.schemaVersion===3?Number(room.lastActivityAt)+IDLE_TIMEOUT:Number(room?.expiresAt)||0;
export const isActive=(room,now=Date.now())=>Boolean(room?.active&&deadlineAt(room)>now);
export const roomStatus=(room,now=Date.now())=>room?.schemaVersion===3&&deadlineAt(room)<=now&&(room.active||room.endedAt>=deadlineAt(room))?'Завершено: 3 часа бездействия':!room?.active?'Занятие завершено':deadlineAt(room)<=now?'Срок занятия истёк':'Занятие идёт';
export function urlFor(room,role,key='',base=BASE.href){const url=new URL(role==='remote'?'remote/':'./',base);url.searchParams.set('room',room);url.searchParams.set('role',role);if(key)url.hash=new URLSearchParams({key}).toString();return url.href;}
