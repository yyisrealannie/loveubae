const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('js/features/envelope.js','utf8');
function setup(store = new Map()) {
  let now = new Date(2026,11,7,9).getTime(); // Monday in device local time
  class Clock extends Date { constructor(...args){ super(...(args.length?args:[now])); } static now(){return now;} }
  const context = vm.createContext({settings:{partnerName:'他'},window:{getEnabledReplyPool:()=>['你好']},Date:Clock,
    Math:Object.assign(Object.create(Math),{random:()=>0}),
    localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)},
    getStorageKey:key=>key,localforage:{setItem:()=>{}},addMessage:()=>{},playSound:()=>{}});
  vm.runInContext(source+'; showEnvelopeReplyPopup = () => {};',context);
  return {context,store,setTime:value=>{now=value;},send:()=>context.window.maybeTriggerProactiveEnvelope(['你好'])};
}
test('at most one letter per local day, persists after deletion and reload',()=>{
  const s=setup();
  assert.equal(s.send(),true);
  s.setTime(new Date(2026,11,7,18).getTime());
  assert.equal(s.send(),false);
  vm.runInContext('envelopeData.inbox = [];',s.context);
  assert.equal(s.send(),false);
  assert.equal(setup(s.store).send(),false);
});
test('different days can send, but the weekly maximum remains four',()=>{
  const s=setup();
  for(let day=7;day<=10;day++){
    s.setTime(new Date(2026,11,day,12).getTime()); assert.equal(s.send(),true);
  }
  s.setTime(new Date(2026,11,11,12).getTime()); assert.equal(s.send(),false);
  s.setTime(new Date(2026,11,14,12).getTime()); assert.equal(s.send(),true);
});
test('week rollover keeps the previous delivery cooldown',()=>{
  const s=setup();
  s.store.set('proactiveEnvelopeWeekState',JSON.stringify({weekStart:1,count:4,lastAt:new Date(2026,11,6,23,30).getTime()}));
  s.setTime(new Date(2026,11,7,0,30).getTime()); assert.equal(s.send(),false);
});
