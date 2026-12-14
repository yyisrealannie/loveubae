const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('js/sleep-push.js','utf8');
test('timed pause persists, defers cloud delivery and resumes without an open page',async()=>{
  let now=Date.parse('2026-12-14T10:00:00Z');
  const store=new Map(),writes=[];
  class Clock extends Date { constructor(...args){super(...(args.length?args:[now]));} static now(){return now;} }
  let fail=false;
  const client={from:()=>({update:updates=>{
    const query={eq(){return query;},then(resolve,reject){return Promise.resolve(fail?{error:{message:'offline'}}:{error:null}).then(result=>{if(!result.error) writes.push(updates);return resolve(result);},reject);}};
    return query;
  }})};
  function load(){
    const window={navigator:{},addEventListener(){},getEnabledReplyPool:()=>['你好'],
      MilkCloudSync:{getClient:()=>client,currentUser:async()=>({id:'owner'})}};
    const context=vm.createContext({window,Date:Clock,console,Promise,setTimeout,clearTimeout,settings:{autoSendInterval:1},
      navigator:{},document:{addEventListener(){},getElementById:()=>null},manageAutoSendTimer(){},showNotification(){},
      localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}});
    vm.runInContext(source,context);return window.SleepPush;
  }
  let api=load();api.setSleepMinutes(30);await api.startSleepCountdown();
  assert.equal(api.isPaused(),true);
  const until=now+30*60000;
  assert.equal(api.pauseUntil(),until);
  assert.equal(Date.parse(writes.at(-1).next_push_at),until+60000);
  assert.equal(writes.at(-1).reply_pool.join(','),'你好');
  now+=10*60000; api=load();assert.equal(api.pauseUntil(),until);assert.equal(api.isPaused(),true);
  now=until+1;api=load();assert.equal(api.isPaused(),false);assert.equal(api.pauseUntil(),0);
  await api.startSleepCountdown();await api.togglePause();assert.equal(api.isPaused(),false);assert.equal(api.pauseUntil(),0);
  assert.equal(Date.parse(writes.at(-1).next_push_at),now+60000);
  fail=true;await api.startSleepCountdown();assert.equal(store.get('partnerMessagesPausePending'),'1');
  const failedUntil=api.pauseUntil();now+=60000;fail=false;await api.togglePause();
  assert.equal(api.pauseUntil(),failedUntil);assert.equal(api.isPaused(),true);
  assert.equal(Date.parse(writes.at(-1).next_push_at),failedUntil+60000);
});
