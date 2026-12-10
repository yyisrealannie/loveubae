const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('pause empties server reply pool, resume keeps interval, and failed pause can retry', async () => {
  const store = new Map(), writes = [];
  let fail = false;
  const button = {setAttribute(){}};
  const client = {from:()=>({update:updates=>({eq:async()=>{
    if(fail) return {error:{message:'offline'}};
    writes.push(updates); return {error:null};
  }})})};
  const window = {addEventListener(){},navigator:{},
    getEnabledReplyPool:()=>['你好'],
    MilkCloudSync:{getClient:()=>client,currentUser:async()=>({id:'test-user'})}};
  const settings = {autoSendInterval:1};
  const context = vm.createContext({window,settings,console,Date,Promise,setTimeout,clearTimeout,
    navigator:{},document:{addEventListener(){},getElementById:id=>id==='partner-message-pause'?button:null},
    localStorage:{getItem:key=>store.get(key)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
    manageAutoSendTimer(){},showNotification(){}});
  vm.runInContext(fs.readFileSync('js/sleep-push.js','utf8'),context);
  await window.SleepPush.togglePause();
  assert.equal(window.SleepPush.isPaused(),true);
  assert.equal(writes.at(-1).reply_pool.length,0);
  assert.equal(settings.autoSendInterval,1);
  await window.SleepPush.togglePause();
  assert.equal(window.SleepPush.isPaused(),false);
  assert.equal(writes.at(-1).reply_pool.join(','),'你好');
  assert.equal(settings.autoSendInterval,1);
  fail=true; await window.SleepPush.togglePause();
  assert.equal(window.SleepPush.isPaused(),true);
  assert.match(button.textContent,/重试同步暂停/);
  fail=false; await window.SleepPush.togglePause();
  assert.equal(window.SleepPush.isPaused(),true);
  assert.equal(writes.at(-1).reply_pool.length,0);
  assert.equal(store.has('partnerMessagesPausePending'),false);
});
