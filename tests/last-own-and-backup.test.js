const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('jumping to own old message renders a bounded window and new arrivals remain stored',async()=>{
 const core=fs.readFileSync('js/core.js','utf8'),utils=fs.readFileSync('js/utils.js','utf8');
 const rendered=[],highlighted=[],loader={style:{}},button={disabled:false};
 function element(){return {style:{},children:[],appendChild(child){this.children.push(child);},querySelectorAll:()=>[],querySelector:()=>null,
  set innerHTML(value){this.children=[];rendered.length=0;},get scrollHeight(){return this.children.length*30;},scrollTop:0};}
 const chat=element(),target={getAttribute:key=>key==='data-msg-id'?'10':null,
  scrollIntoView(){highlighted.push(10);},classList:{add(){},remove(){}}};
 const messages=Array.from({length:20000},(_,i)=>({id:i+1,sender:i===9?'user':'partner',text:'msg '+i,timestamp:new Date(2026,0,1,0,i),type:'normal'}));
 const context=vm.createContext({window:{},messages,displayedMessageCount:20,DOMElements:{chatContainer:chat,emptyState:element()},
  DocumentFragment:class{constructor(){this.children=[];}appendChild(child){this.children.push(child);}},
  document:{createElement:element,getElementById:id=>id==='history-loader'?loader:button,querySelectorAll:()=>[target]},
  createMessageFragment:msg=>{rendered.push(msg.id);return element();},throttledSaveData(){},isChatNearBottom:()=>true,
  requestAnimationFrame:fn=>fn(),setTimeout:()=>0,Date,console,showNotification(){throw new Error('unexpected notification');}});
 vm.runInContext(core.slice(core.indexOf('let focusedChatMessageId'),core.indexOf('        window._addCallEvent')),context);
 vm.runInContext(utils.slice(utils.indexOf('let jumpingToOwnMessage'),utils.indexOf('async function importAllData')),context);
 await context.window.jumpToLastOwnMessage();
 assert.equal(rendered.length,60);assert.ok(rendered.includes(10));assert.deepEqual(highlighted,[10]);
 assert.equal(loader.style.display,'none');assert.equal(button.disabled,false);
 context.incoming={id:20001,sender:'partner',text:'new',timestamp:new Date(),type:'normal'};
 vm.runInContext('addMessage(incoming)',context);
 assert.equal(messages.length,20001);assert.equal(rendered.length,60,'incoming messages do not fill an old focused window');
 chat.children.at(-1).onclick();
 assert.equal(rendered.length,20);assert.equal(rendered.at(-1),20001);
});

test('backup excludes device ack cache while retaining messages, dates, and original media',async()=>{
 const image='data:image/png;base64,'+'A'.repeat(1200);
 const original=[{id:1,timestamp:new Date('2026-12-26T00:00:00Z'),image}];
 const values=new Map([['CHAT_APP_V3_main_chatMessages',original],['CHAT_APP_V3_main_customReplies',['抱抱']],
  ['milkSafeAck:owner',Array.from({length:50120},(_,i)=>'key-'+i)],['milkSafeCursor:latest:owner',{messageKey:'key-9'}]]);
 const window={};
 const context=vm.createContext({window,Map,Date,console,APP_PREFIX:'CHAT_APP_V3_',SESSION_ID:'main',
  localStorage:{length:0},localforage:{keys:async()=>[...values.keys()],getItem:async key=>values.get(key)}});
 vm.runInContext(fs.readFileSync('js/backup-engine.js','utf8'),context);
 const payload=await window.ChatBackup.buildBackupPayload({inclMsgs:true,inclCustom:true});
 assert.equal(payload.localforage['milkSafeAck:owner'],undefined);
 assert.equal(payload.localforage['milkSafeCursor:latest:owner'],undefined);
 const saved=payload.localforage['CHAT_APP_V3_main_chatMessages'];
 assert.equal(saved[0].timestamp,'2026-12-26T00:00:00.000Z');assert.ok(saved[0].image.__mRef);
 assert.equal(original[0].image,image);assert.ok(original[0].timestamp instanceof Date);
 assert.equal(window.ChatBackup.inlineMediaTree(saved,payload.mediaStore)[0].image,image);
});
