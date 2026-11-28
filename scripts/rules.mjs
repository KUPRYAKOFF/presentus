import fs from 'node:fs/promises';
const IDLE=10800000;
const google="auth != null && auth.token.email != null && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com'";
const owner=`(${google} && auth.token.email === root.child('serviceConfig/ownerEmail').val())`;
const presenter=`(${google} && root.child('trustedEmails').child(auth.token.email.replace('.', ',')).val() === true)`;
const deadline=p=>`(${p}.child('schemaVersion').val() === 3 ? ${p}.child('lastActivityAt').val()+${IDLE} : ${p}.child('expiresAt').val())`;
const alive=p=>`(${p}.child('active').val() === true && ${deadline(p)} > now)`;
const permittedOwner=(p,room)=>`(!${p}.child('schemaVersion').exists() || root.child('trustedEmails').child(root.child('roomOwners').child(${room}).child('email').val().replace('.', ',')).val() === true)`;
const remoteFor=(p,room)=>`(auth != null && root.child('grants').child(${room}).child(auth.uid).isString() && root.child('secrets').child(root.child('grants').child(${room}).child(auth.uid).val()).child('room').val() === ${room} && ${permittedOwner(p,room)})`;
const remote=remoteFor('data','$room');
const legacy="!data.child('schemaVersion').exists()";
const manage=`(${owner} || (${presenter} && data.child('owner').val() === auth.uid) || (${legacy} && auth != null && data.child('owner').val() === auth.uid))`;
const unchanged=keys=>keys.map(k=>`newData.child('${k}').val() === data.child('${k}').val()`).join(' && ');
const str=(max=200)=>({'.validate':`newData.isString() && newData.val().length > 0 && newData.val().length <= ${max}`});
const sameDeck=unchanged(['deck','deckRevision','deckTitle','slideCount']);
const immutable=unchanged(['owner','createdAt','schemaVersion']);
const required=['schemaVersion','owner','deck','deckRevision','deckTitle','slideCount','slide','deckEpoch','revision','createdAt','active','endedAt'];
const validDeck="((newData.child('deckRevision').val() === 'builtin-v1' && ((newData.child('deck').val() === 'presentations' && newData.child('slideCount').val() === 32) || (newData.child('deck').val() === 'web' && newData.child('slideCount').val() === 39))) || newData.child('slideCount').val() === root.child('content').child(newData.child('deck').val()).child(newData.child('deckRevision').val()).child('meta/slideCount').val())";
const selected="root.child('library').child(newData.child('deck').val())";
const catalogMatch=`(${selected}.child('archived').val() === false && ${selected}.child('latestRevision').val() === newData.child('deckRevision').val() && ${selected}.child('title').val() === newData.child('deckTitle').val() && ${selected}.child('slideCount').val() === newData.child('slideCount').val())`;
const navigation=`((${sameDeck} && newData.child('deckEpoch').val() === data.child('deckEpoch').val()) || (newData.child('deckEpoch').val() === data.child('deckEpoch').val()+1 && newData.child('slide').val() === 0 && (${manage} || (${remote} && ${catalogMatch}))))`;
const closeUnchanged=unchanged(['deck','deckRevision','deckTitle','slideCount','slide','deckEpoch','studentQrVisible','lastActivityAt']);
const v3Existing=`(${immutable} && newData.child('revision').val() === data.child('revision').val()+1 && (newData.child('active').val() === true ? (${alive('data')} && newData.child('lastActivityAt').val() === now && newData.child('lastActivityAt').val() >= data.child('lastActivityAt').val() && newData.child('endedAt').val() === 0 && ${navigation}) : (${closeUnchanged} && newData.child('endedAt').val() === now)))`;
const v3New="newData.child('revision').val() === 1 && newData.child('deckEpoch').val() === 1 && newData.child('slide').val() === 0 && newData.child('active').val() === true && newData.child('endedAt').val() === 0 && newData.child('createdAt').val() === now && newData.child('lastActivityAt').val() === now && newData.child('studentQrVisible').val() === false";
const v2Existing=`(${immutable} && ${unchanged(['expiresAt'])} && newData.child('revision').val() === data.child('revision').val()+1 && ((${sameDeck} && newData.child('deckEpoch').val() === data.child('deckEpoch').val()) || (${manage} && newData.child('deckEpoch').val() === data.child('deckEpoch').val()+1 && newData.child('slide').val() === 0)) && (${manage} || ${unchanged(['deck','deckRevision','deckTitle','slideCount','deckEpoch'])}))`;
const roomValidation=`(newData.child('schemaVersion').val() === 3 ? (newData.hasChildren(${JSON.stringify([...required,'lastActivityAt','studentQrVisible'])}) && ${validDeck} && (data.exists() ? ${v3Existing} : (${v3New}))) : (data.exists() && (newData.child('schemaVersion').val() === 2 ? (newData.hasChildren(${JSON.stringify([...required,'expiresAt'])}) && ${validDeck} && ${v2Existing}) : (${legacy} && newData.hasChildren(['owner','deck','slideCount','slide','createdAt','expiresAt','active']) && ${unchanged(['owner','deck','slideCount','createdAt','expiresAt'])}))))`;
const timedOut="data.child('schemaVersion').val() === 3 && data.child('active').val() === true && "+deadline('data')+" <= now && newData.child('active').val() === false";
const roomAt="root.child('rooms').child($room)";
const pairRoom="root.child('rooms').child(data.child('room').val())";
const newPairRoom="root.child('rooms').child(newData.child('room').val())";
const contextCode="root.child('controllerAccess').child(auth.uid).child('room').val()";
const contextRoom=`root.child('rooms').child(${contextCode})`;
const controllerContext=`(auth != null && ${alive(contextRoom)} && ${remoteFor(contextRoom,contextCode)})`;
const accessRoom="root.child('rooms').child(newData.child('room').val())";
const contentRoom="root.child('rooms').child(root.child('contentAccess').child(auth.uid).child($deck).child($version).child('room').val())";
const rules={'.read':false,'.write':false,
 serviceConfig:{'.read':presenter,'.write':false},
 trustedEmails:{'.read':owner,'.write':owner,'.validate':"newData.child(root.child('serviceConfig/ownerEmail').val().replace('.', ',')).val() === true",'$email':{'.read':`(${google}) && $email === auth.token.email.replace('.', ',')`,'.validate':'newData.val() === true'}},
 categories:{'.read':`${presenter} || ${controllerContext}`,'$id':{'.write':presenter,'.validate':"newData.hasChildren(['title','sortOrder'])",title:str(100),sortOrder:{'.validate':'newData.isNumber()'},'$other':{'.validate':false}}},
 library:{'.read':`${presenter} || ${controllerContext}`,'$id':{'.write':`${presenter} && newData.exists()`,'.validate':"newData.hasChildren(['title','categoryId','sortOrder','latestRevision','slideCount','createdBy','createdAt','updatedAt','archived'])",title:str(),categoryId:str(64),sortOrder:{'.validate':'newData.isNumber()'},latestRevision:str(64),slideCount:{'.validate':'newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0 && newData.val() <= 500'},createdBy:{'.validate':"newData.isString() && (data.exists() ? newData.val() === data.val() : newData.val() === auth.uid)"},createdAt:{'.validate':"newData.isNumber() && (data.exists() ? newData.val() === data.val() : newData.val() <= now+60000)"},updatedAt:{'.validate':'newData.isNumber() && newData.val() <= now+60000'},archived:{'.validate':'newData.isBoolean()'},'$other':{'.validate':false}}},
 roomOwners:{'$room':{'.read':`${owner} || (${presenter} && auth.uid === data.child('uid').val())`,'.write':`${presenter} && (newData.exists() ? ($room.matches(/^[0-9]{6}$/) && newData.child('uid').val() === auth.uid && !data.exists()) : (${owner} || data.child('uid').val() === auth.uid))`,'.validate':"newData.hasChildren(['uid','email'])",uid:{'.validate':'newData.val() === auth.uid'},email:{'.validate':'newData.val() === auth.token.email'},'$other':{'.validate':false}}},
 rooms:{'.read':presenter,'.indexOn':['owner'],'$room':{
  '.read':`auth != null && (${manage} || (data.exists() && (data.child('schemaVersion').val() === 3 || ${deadline('data')} > now)))`,
  '.write':`auth != null && newData.exists() && ((!data.exists() && $room.matches(/^[0-9]{6}$/) && ${presenter} && newData.child('schemaVersion').val() === 3 && newData.child('owner').val() === auth.uid && root.child('roomOwners').child($room).child('uid').val() === auth.uid) || (data.exists() && ((${manage} && (${alive('data')} || (newData.child('active').val() === false && ${unchanged(['deck','slide','slideCount'])}))) || (${remote} && ${alive('data')}) || (${timedOut}))))`,
  '.validate':roomValidation,
  schemaVersion:{'.validate':'newData.val() === 2 || newData.val() === 3'},owner:str(128),deck:str(64),deckRevision:str(64),deckTitle:str(),
  slideCount:{'.validate':'newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0 && newData.val() <= 500'},
  slide:{'.validate':"newData.isNumber() && newData.val() % 1 === 0 && newData.val() >= 0 && newData.val() < newData.parent().child('slideCount').val()"},
  deckEpoch:{'.validate':'newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0'},revision:{'.validate':'newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0'},
  createdAt:{'.validate':"newData.isNumber() && (data.exists() || newData.val() === now)"},
  lastActivityAt:{'.validate':"newData.parent().child('schemaVersion').val() === 3 && newData.isNumber() && newData.val() > 0"},studentQrVisible:{'.validate':"newData.parent().child('schemaVersion').val() === 3 && newData.isBoolean()"},
  expiresAt:{'.validate':"newData.parent().child('schemaVersion').val() !== 3 && newData.isNumber() && data.exists() && newData.val() === data.val()"},
  active:{'.validate':"newData.isBoolean() && (data.val() !== false || newData.val() === false)"},endedAt:{'.validate':'newData.isNumber() && newData.val() >= 0 && newData.val() <= now+60000'},'$other':{'.validate':false}
 }},
 secrets:{'$key':{'.write':`auth != null && $key.matches(/^[0-9a-f]{32}$/) && (newData.exists() ? (!data.exists() && newData.child('owner').val() === auth.uid && ${newPairRoom}.child('owner').val() === auth.uid && ${alive(newPairRoom)}) : (data.child('owner').val() === auth.uid || ${owner}))`,'.validate':"newData.hasChildren(['room','owner'])",room:str(8),owner:{'.validate':'newData.val() === auth.uid'},'$other':{'.validate':false}}},
 pairings:{'$code':{'.read':`auth != null && data.child('expiresAt').val() > now && ${alive(pairRoom)}`,'.write':`auth != null && (newData.exists() ? ($code.matches(/^[0-9]{6}$/) && !data.exists() && newData.child('owner').val() === auth.uid && ${newPairRoom}.child('owner').val() === auth.uid) : (data.child('owner').val() === auth.uid || ${owner}))`,'.validate':`newData.hasChildren(['room','key','owner','expiresAt']) && ${alive(newPairRoom)} && root.child('secrets').child(newData.child('key').val()).child('room').val() === newData.child('room').val()`,room:str(8),key:{'.validate':"newData.isString() && newData.val().matches(/^[0-9a-f]{32}$/)"},owner:{'.validate':'newData.val() === auth.uid'},expiresAt:{'.validate':`newData.isNumber() && newData.val() > now && newData.val() <= now+600000 && newData.val() <= ${deadline("root.child('rooms').child(newData.parent().child('room').val())")}`},'$other':{'.validate':false}}},
 grants:{'$room':{'$uid':{'.read':'auth != null && auth.uid === $uid','.write':`auth != null && auth.uid === $uid && (newData.exists() ? (newData.isString() && root.child('secrets').child(newData.val()).child('room').val() === $room && ${alive(roomAt)} && ${permittedOwner(roomAt,'$room')}) : true)`}}},
 controllerAccess:{'$uid':{'.read':'auth != null && auth.uid === $uid','.write':`auth != null && auth.uid === $uid && newData.hasChildren(['room']) && ${alive(accessRoom)} && ${remoteFor(accessRoom,"newData.child('room').val()")}`,'.validate':"newData.hasChildren(['room'])",room:str(8),'$other':{'.validate':false}}},
 contentAccess:{'$uid':{'$deck':{'$version':{'.read':'auth != null && auth.uid === $uid','.write':`auth != null && auth.uid === $uid && newData.hasChildren(['room']) && ${alive(accessRoom)} && ${accessRoom}.child('deck').val() === $deck && ${accessRoom}.child('deckRevision').val() === $version`,'.validate':"newData.hasChildren(['room'])",room:str(8),'$other':{'.validate':false}}}}},
 content:{'$deck':{'$version':{
  '.read':`${presenter} || (auth != null && ${alive(contentRoom)} && ${contentRoom}.child('deck').val() === $deck && ${contentRoom}.child('deckRevision').val() === $version)`,
  '.write':`${presenter} && !data.exists() && newData.exists()`,'.validate':"newData.hasChildren(['meta','html','slidesJson'])",
  meta:{'.validate':"newData.hasChildren(['title','slideCount','adapter'])",title:str(),slideCount:{'.validate':'newData.isNumber() && newData.val() % 1 === 0 && newData.val() > 0 && newData.val() <= 500'},adapter:{'.validate':"newData.val() === 'lecture-v1'"},'$other':{'.validate':false}},
  html:{'.validate':'newData.isString() && newData.val().length > 0 && newData.val().length <= 5242880'},slidesJson:{'.validate':'newData.isString() && newData.val().length > 0 && newData.val().length <= 1048576'},'$other':{'.validate':false}
 }}}
};
await fs.writeFile(new URL('../database.rules.json',import.meta.url),JSON.stringify({rules},null,2));
console.log('Realtime Database rules generated');
