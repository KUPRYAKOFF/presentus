import {firebaseConfig} from './config.js';
import {BUILTINS,asset,emailKey,isActive} from './core.js';
let singleton;
export function connectBackend(){return singleton??=(async()=>{
 const base='https://www.gstatic.com/firebasejs/12.6.0/';
 const [app,auth,db]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
 const localEmulator=['localhost','127.0.0.1'].includes(location.hostname)&&new URLSearchParams(location.search).get('emulator')==='1';
 const instance=app.initializeApp(localEmulator?{...firebaseConfig,projectId:'demo-presentus',databaseURL:'https://demo-presentus-default-rtdb.firebaseio.com'}:firebaseConfig),a=auth.getAuth(instance),d=db.getDatabase(instance),at=p=>p?db.ref(d,p):db.ref(d);
 if(localEmulator){auth.connectAuthEmulator(a,'http://127.0.0.1:9099',{disableWarnings:true});db.connectDatabaseEmulator(d,'127.0.0.1',9000);}
 await auth.setPersistence(a,auth.browserSessionPersistence);await a.authStateReady();
 if(!a.currentUser)await auth.signInAnonymously(a);
 let offset=0;db.onValue(at('.info/serverTimeOffset'),s=>offset=s.val()||0);
 const b={
  get uid(){return a.currentUser?.uid;},get user(){return a.currentUser;},now:()=>Date.now()+offset,
  connected:cb=>db.onValue(at('.info/connected'),s=>cb(s.val()===true)),
  onAuth:cb=>auth.onAuthStateChanged(a,cb),
  async login(){if(localEmulator){const encoded=x=>btoa(JSON.stringify(x)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');const token=encoded({alg:'none',typ:'JWT'})+'.'+encoded({sub:'local-owner',email:'owner@example.test',email_verified:true,iss:'https://accounts.google.com',aud:'local-test'})+'.';await auth.signInWithCredential(a,auth.GoogleAuthProvider.credential(token));return;}const provider=new auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await auth.signInWithPopup(a,provider);},
  async logout(){await auth.signOut(a);await auth.signInAnonymously(a);},
  async role(){const u=a.currentUser;if(!u?.email||!u.emailVerified||!u.providerData.some(p=>p.providerId==='google.com'))return {allowed:false,owner:false};const allowed=(await db.get(at('trustedEmails/'+emailKey(u.email)))).val()===true;if(!allowed)return {allowed:false,owner:false};const config=(await db.get(at('serviceConfig'))).val();return {allowed:true,owner:config?.ownerEmail===u.email.toLowerCase()};},
  library:cb=>db.onValue(at('library'),s=>cb(s.val()||{}),()=>{}),
  categories:cb=>db.onValue(at('categories'),s=>cb(s.val()||{}),()=>{}),
  sessions:cb=>db.onValue(db.query(at('rooms'),db.orderByChild('owner'),db.equalTo(a.currentUser.uid)),s=>cb(s.val()||{})),
  trusted:cb=>db.onValue(at('trustedEmails'),s=>cb(s.val()||{})),
  async trust(email,allow){await db.set(at('trustedEmails/'+emailKey(email)),allow?true:null);},
  async saveCategory(id,title,sortOrder){await db.set(at('categories/'+id),{title,sortOrder});},
  async deleteCategory(id,library){const changes={['categories/'+id]:null};for(const [key,deck] of Object.entries(library))if(deck.categoryId===id)changes['library/'+key+'/categoryId']='uncategorized';await db.update(at(''),changes);},
  async updateDeck(id,changes){await db.update(at('library/'+id),{...changes,updatedAt:b.now()});},
  async upload(id,version,content,meta){const {slides,...rest}=content;await db.set(at(`content/${id}/${version}`),{...rest,slidesJson:JSON.stringify(slides)});await db.set(at('library/'+id),meta);},
  async seedBuiltins(){const changes={};for(const [id,deck] of Object.entries(BUILTINS))if(!(await db.get(at('library/'+id))).exists())changes['library/'+id]={title:deck.title,categoryId:'uncategorized',sortOrder:id==='web'?20:10,latestRevision:'builtin-v1',slideCount:deck.slideCount,createdBy:b.uid,createdAt:b.now(),updatedAt:b.now(),archived:false};if(Object.keys(changes).length)await db.update(at(''),changes);},
  async deck(id,version,role,roomCode){
   if(version==='builtin-v1'||(!version&&BUILTINS[id])){const deck=BUILTINS[id];const slides=await fetch(asset('decks/'+deck.data)).then(r=>{if(!r.ok)throw Error('Не удалось загрузить конспект');return r.json();});const html=role==='screen'?await fetch(asset('decks/'+deck.file)).then(r=>r.text()):'';return {meta:{title:deck.title,slideCount:slides.length,adapter:'legacy-'+id},slides,html};}
   if(roomCode)await db.set(at(`contentAccess/${b.uid}/${id}/${version}`),{room:roomCode});
   const prefix=`content/${id}/${version}`;
   const [meta,slides,html]=await Promise.all([db.get(at(prefix+'/meta')),db.get(at(prefix+'/slidesJson')),role==='screen'?db.get(at(prefix+'/html')):null]);
   if(!meta.exists())throw Error('Версия презентации недоступна');return {meta:meta.val(),slides:JSON.parse(slides.val()),html:html?.val()||''};
  },
  async reserve(code){await db.set(at('roomOwners/'+code),{uid:b.uid,email:a.currentUser.email.toLowerCase()});},
  async createReserved(code,deck,id,key){await db.set(at('rooms/'+code),{schemaVersion:3,owner:b.uid,deck:id,deckRevision:deck.latestRevision,deckTitle:deck.title,slideCount:deck.slideCount,slide:0,deckEpoch:1,revision:1,createdAt:db.serverTimestamp(),lastActivityAt:db.serverTimestamp(),active:true,endedAt:0,studentQrVisible:false});await b.controllerKey(code,key);},
  async controllerKey(code,key){await db.set(at('secrets/'+key),{room:code,owner:b.uid});},
  async claim(code,key){await db.set(at(`grants/${code}/${b.uid}`),key);},
  async controllerAccess(code){await db.set(at('controllerAccess/'+b.uid),{room:code});},
  async pair(pairCode,code,key,expiresAt){await db.set(at('pairings/'+pairCode),{room:code,key,expiresAt,owner:b.uid});},
  async resolvePair(pairCode){const value=(await db.get(at('pairings/'+pairCode))).val();if(!value)throw Error('Код пульта не найден');return value;},
  watch:(code,cb,fail)=>db.onValue(at('rooms/'+code),s=>cb(s.val()),fail),
  async move(code,target,epoch){const result=await db.runTransaction(at('rooms/'+code),value=>{if(!value||!isActive(value,b.now())||(value.deckEpoch||0)!==epoch)return;return {...value,slide:target(value.slide),...(value.schemaVersion>=2?{revision:value.revision+1}:{}),...(value.schemaVersion===3?{lastActivityAt:db.serverTimestamp()}:{})};},{applyLocally:false});if(!result.committed)throw Error('Состояние изменилось. Повторите нажатие.');},
  async switchDeck(code,id,meta){const result=await db.runTransaction(at('rooms/'+code),r=>{if(!r||!isActive(r,b.now())||r.schemaVersion<2)return;return {...r,deck:id,deckRevision:meta.latestRevision,deckTitle:meta.title,slideCount:meta.slideCount,slide:0,deckEpoch:r.deckEpoch+1,revision:r.revision+1,...(r.schemaVersion===3?{lastActivityAt:db.serverTimestamp()}:{})};},{applyLocally:false});if(!result.committed)throw Error('Занятие уже завершено');},
  async activity(code,changes={}){const result=await db.runTransaction(at('rooms/'+code),r=>{if(!r||!isActive(r,b.now())||r.schemaVersion!==3)return;return {...r,...changes,lastActivityAt:db.serverTimestamp(),revision:r.revision+1};},{applyLocally:false});if(!result.committed)throw Error('Занятие уже завершено');},
  async expire(code){await db.update(at('rooms/'+code),{active:false,endedAt:db.serverTimestamp(),revision:db.increment(1)});},
  async end(code){await db.runTransaction(at('rooms/'+code),r=>r?{...r,active:false,...(r.schemaVersion>=2?{revision:r.revision+1,endedAt:db.serverTimestamp()}:{})}:undefined,{applyLocally:false});}
 };
 return b;
})();}
