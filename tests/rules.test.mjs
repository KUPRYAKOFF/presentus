import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {ref,set,get,update,remove,serverTimestamp,increment} from 'firebase/database';
let env,owner,teacher,stranger,student,remote;
const key='abcdef0123456789abcdef0123456789',IDLE=10800000;
const google=email=>({email,email_verified:true,firebase:{sign_in_provider:'google.com'}});
const meta=(title,count,rev='builtin-v1')=>({title,slideCount:count,latestRevision:rev,categoryId:'uncategorized',sortOrder:1,createdBy:'owner',createdAt:1,updatedAt:1,archived:false});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-presentus',database:{host:'127.0.0.1',port:9000,rules:await fs.readFile(new URL('../database.rules.json',import.meta.url),'utf8')}});
 owner=env.authenticatedContext('owner',google('owner@example.test')).database();teacher=env.authenticatedContext('teacher',google('teacher@example.test')).database();stranger=env.authenticatedContext('stranger',google('stranger@example.test')).database();student=env.authenticatedContext('student').database();remote=env.authenticatedContext('remote').database();
 await env.withSecurityRulesDisabled(c=>set(ref(c.database()),{serviceConfig:{ownerEmail:'owner@example.test'},trustedEmails:{'owner@example,test':true,'teacher@example,test':true},library:{presentations:meta('Лекция',32),web:meta('Веб',39)}}));
});
after(()=>env?.cleanup());
function room(uid='owner'){return {schemaVersion:3,owner:uid,deck:'presentations',deckRevision:'builtin-v1',deckTitle:'Лекция',slideCount:32,slide:0,deckEpoch:1,revision:1,createdAt:serverTimestamp(),lastActivityAt:serverTimestamp(),active:true,endedAt:0,studentQrVisible:false};}
async function create(db,c,uid='owner',email='owner@example.test'){await set(ref(db,'roomOwners/'+c),{uid,email});await set(ref(db,'rooms/'+c),room(uid));return (await get(ref(db,'rooms/'+c))).val();}
const activity=(changes,revision)=>({...changes,revision,lastActivityAt:serverTimestamp()});
const close=revision=>({active:false,endedAt:serverTimestamp(),revision});
async function pair(db,c,uid='owner',secret=key){await set(ref(db,'secrets/'+secret),{room:c,owner:uid});await set(ref(remote,'grants/'+c+'/remote'),secret);}

test('only trusted Google accounts create numeric rooms; reserved codes cannot be overwritten',async()=>{
 await assertFails(set(ref(student,'roomOwners/100001'),{uid:'student',email:'owner@example.test'}));await assertFails(set(ref(stranger,'roomOwners/100001'),{uid:'stranger',email:'stranger@example.test'}));
 await assertFails(set(ref(student,'rooms/100001'),room('student')));await assertFails(set(ref(stranger,'rooms/100001'),room('stranger')));
 await assertSucceeds(create(owner,'100001'));await assertSucceeds(create(teacher,'100002','teacher','teacher@example.test'));
 await assertFails(set(ref(owner,'roomOwners/100001'),{uid:'owner',email:'owner@example.test'}));await assertFails(create(owner,'ABCDEFGH'));
 await assertFails(set(ref(teacher,'trustedEmails/stranger@example,test'),true));await assertSucceeds(set(ref(owner,'trustedEmails/stranger@example,test'),true));await remove(ref(owner,'trustedEmails/stranger@example,test'));await assertFails(remove(ref(owner,'trustedEmails/owner@example,test')));
});
test('paired remote can show QR, switch decks and move; students cannot control or read library',async()=>{
 await create(owner,'200001');await pair(owner,'200001');
 await assertFails(get(ref(student,'library')));await assertFails(set(ref(student,'controllerAccess/student'),{room:'200001'}));
 await assertSucceeds(set(ref(remote,'controllerAccess/remote'),{room:'200001'}));await assertSucceeds(get(ref(remote,'library')));
 await assertFails(update(ref(remote,'library/web'),{title:'Подмена'}));await assertFails(remove(ref(remote,'rooms/200001')));
 await assertSucceeds(update(ref(remote,'rooms/200001'),activity({studentQrVisible:true},2)));
 await assertFails(update(ref(student,'rooms/200001'),activity({studentQrVisible:false},3)));
 await assertSucceeds(update(ref(remote,'rooms/200001'),activity({deck:'web',deckTitle:'Веб',slideCount:39,deckEpoch:2,slide:0},3)));
 await assertFails(update(ref(remote,'rooms/200001'),activity({deck:'missing',deckTitle:'Нет',slideCount:39,deckEpoch:3,slide:0},4)));
 await assertFails(update(ref(remote,'rooms/200001'),activity({slide:40},4)));
 await assertSucceeds(update(ref(remote,'rooms/200001'),activity({slide:2},4)));
 await assertFails(get(ref(student,'secrets')));await assertFails(get(ref(student,'rooms')));await assertSucceeds(get(ref(student,'rooms/200001')));
 await assertSucceeds(update(ref(remote,'rooms/200001'),close(5)));await assertFails(update(ref(remote,'rooms/200001'),activity({slide:3},6)));await assertFails(get(ref(remote,'library')));
});
test('inactivity uses server timestamps; reads do not extend it, expired commands cannot revive it',async()=>{
 const r=await create(owner,'300001');const initial=r.lastActivityAt;
 await get(ref(student,'rooms/300001'));assert.equal((await get(ref(owner,'rooms/300001'))).val().lastActivityAt,initial);
 await assertFails(update(ref(owner,'rooms/300001'),{lastActivityAt:Date.now()+IDLE,revision:2}));await assertFails(update(ref(owner,'rooms/300001'),{expiresAt:Date.now()+IDLE,revision:2}));
 await assertSucceeds(update(ref(owner,'rooms/300001'),activity({slide:1},2)));
 await env.withSecurityRulesDisabled(c=>update(ref(c.database(),'rooms/300001'),{lastActivityAt:Date.now()-IDLE-1000}));
 await assertFails(update(ref(owner,'rooms/300001'),activity({slide:2},3)));await assertFails(update(ref(owner,'rooms/300001'),{active:true,revision:3,lastActivityAt:serverTimestamp()}));
 await assertSucceeds(get(ref(student,'rooms/300001')));
 await assertSucceeds(update(ref(student,'rooms/300001'),{active:false,endedAt:serverTimestamp(),revision:increment(1)}));
 assert.equal((await get(ref(owner,'rooms/300001'))).val().active,false);
 await assertFails(update(ref(owner,'rooms/300001'),activity({active:true},4)));
});
test('student cannot end an active session or alter its content while closing an expired one',async()=>{
 await create(owner,'300002');await assertFails(update(ref(student,'rooms/300002'),close(2)));
 await env.withSecurityRulesDisabled(c=>update(ref(c.database(),'rooms/300002'),{lastActivityAt:Date.now()-IDLE-1000}));
 await assertFails(update(ref(student,'rooms/300002'),{...close(2),slide:1}));
 await assertSucceeds(update(ref(student,'rooms/300002'),close(2)));
});
test('immutable uploaded versions are accessible only for the current active session deck',async()=>{
 const payload={meta:{title:'Новая',slideCount:2,adapter:'lecture-v1'},html:'<!doctype html><h1>Тест</h1>',slidesJson:'[{"title":"Тест","html":"<p>1</p>"},{"title":"Два","html":"<p>2</p>"}]'};
 await assertFails(set(ref(student,'content/new/v1'),payload));await assertSucceeds(set(ref(owner,'content/new/v1'),payload));await assertFails(set(ref(owner,'content/new/v1'),payload));await assertFails(get(ref(student,'content/new/v1')));
 await set(ref(owner,'library/new'),meta('Новая',2,'v1'));await create(owner,'400001');await pair(owner,'400001','owner','11111111111111111111111111111111');
 await assertFails(set(ref(student,'contentAccess/student/new/v1'),{room:'400001'}));
 await assertSucceeds(update(ref(remote,'rooms/400001'),activity({deck:'new',deckRevision:'v1',deckTitle:'Новая',slideCount:2,deckEpoch:2,slide:0},2)));
 await assertSucceeds(set(ref(student,'contentAccess/student/new/v1'),{room:'400001'}));await assertSucceeds(get(ref(student,'content/new/v1/slidesJson')));
 await assertSucceeds(update(ref(remote,'rooms/400001'),activity({deck:'web',deckRevision:'builtin-v1',deckTitle:'Веб',slideCount:39,deckEpoch:3,slide:0},3)));await assertFails(get(ref(student,'content/new/v1/slidesJson')));
});
test('private six digit pairing code expires independently and is never listed',async()=>{
 await create(owner,'500001');const secret='22222222222222222222222222222222';await pair(owner,'500001','owner',secret);
 await assertSucceeds(set(ref(owner,'pairings/987654'),{room:'500001',owner:'owner',key:secret,expiresAt:Date.now()+590000}));
 await assertFails(set(ref(owner,'pairings/123456'),{room:'500001',owner:'owner',key:secret,expiresAt:Date.now()+3600000}));
 await assertFails(get(ref(student,'pairings')));await assertSucceeds(get(ref(remote,'pairings/987654')));
 await env.withSecurityRulesDisabled(c=>update(ref(c.database(),'pairings/987654'),{expiresAt:1}));await assertFails(get(ref(remote,'pairings/987654')));
});
test('revoking a dotted Google email stops both its presenter and paired remote',async()=>{
 const email='first.last@dept.example.test',dotted=env.authenticatedContext('dotted',google(email)).database();await set(ref(owner,'trustedEmails/'+email.replace(/\./g,',')),true);await create(dotted,'600001','dotted',email);await pair(dotted,'600001','dotted','33333333333333333333333333333333');
 await assertSucceeds(update(ref(remote,'rooms/600001'),activity({slide:1},2)));await remove(ref(owner,'trustedEmails/'+email.replace(/\./g,',')));
 await assertFails(update(ref(remote,'rooms/600001'),activity({slide:2},3)));await assertFails(update(ref(dotted,'rooms/600001'),activity({slide:2},3)));
});
test('old anonymous and version 2 sessions keep their previous deadline without allowing new legacy sessions',async()=>{
 const now=Date.now(),legacy={owner:'student',deck:'web',slideCount:39,slide:0,active:true,createdAt:now,expiresAt:now+3600000};
 await env.withSecurityRulesDisabled(c=>set(ref(c.database(),'rooms/HJKLMNPQ'),legacy));await assertSucceeds(update(ref(student,'rooms/HJKLMNPQ'),{slide:1}));await assertFails(set(ref(student,'rooms/JKLMNPQR'),legacy));await assertSucceeds(update(ref(student,'rooms/HJKLMNPQ'),{active:false}));await assertFails(update(ref(student,'rooms/HJKLMNPQ'),{slide:2}));
 const v2={schemaVersion:2,owner:'owner',deck:'presentations',deckRevision:'builtin-v1',deckTitle:'Лекция',slideCount:32,slide:0,deckEpoch:1,revision:1,createdAt:now,expiresAt:now+3600000,active:true,endedAt:0};
 await env.withSecurityRulesDisabled(c=>set(ref(c.database(),'rooms/ABCDEFGH'),v2));await assertSucceeds(update(ref(owner,'rooms/ABCDEFGH'),{slide:1,revision:2}));await assertFails(update(ref(owner,'rooms/ABCDEFGH'),{expiresAt:now+7200000,revision:3}));
});
