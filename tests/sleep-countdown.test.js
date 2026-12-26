const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('js/sleep-push.js','utf8');
test('messages continue until deadline, then stop; cancellation and failed sync preserve timing',async()=>{
  let now=Date.parse('2026-12-15T10:00:00Z');
  const expiry=now+10*3600000, store=new Map([['sleepPushActiveUntil',String(expiry)]]),writes=[];
  class Clock extends Date { constructor(...args){super(...(args.length?args:[now]));} static now(){return now;} }
  let fail=false;
  const client={from:()=>({update:updates=>{
    const query={eq(){return query;},gt(){return query;},then(resolve,reject){return Promise.resolve(fail?{error:{message:'offline'}}:{error:null}).then(result=>{if(!result.error) writes.push(updates);return resolve(result);},reject);}};
    return query;
  }})};
  function load(){
    const window={navigator:{},addEventListener(){},getEnabledReplyPool:()=>['你好'],
      MilkCloudSync:{getClient:()=>client,currentUser:async()=>({id:'owner'})}};
    const context=vm.createContext({window,Date:Clock,console,Promise,setTimeout:()=>1,clearTimeout(){},settings:{autoSendInterval:1},
      navigator:{},document:{addEventListener(){},getElementById:()=>null},manageAutoSendTimer(){},showNotification(){},
      localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}});
    vm.runInContext(source,context);return window.SleepPush;
  }
  let api=load();api.setSleepMinutes(30);await api.startSleepCountdown();
  assert.equal(api.isPaused(),false);
  const deadline=now+60*60000;
  assert.equal(api.stopAt(),deadline);
  assert.equal(Date.parse(writes.at(-1).active_until),deadline);
  assert.equal(writes.at(-1).reply_pool,undefined);
  assert.equal(writes.at(-1).next_push_at,undefined);
  now+=10*60000; api=load();assert.equal(api.stopAt(),deadline);assert.equal(api.isPaused(),false);
  await api.cancelSleepCountdown();assert.equal(api.isPaused(),false);assert.equal(api.stopAt(),0);
  assert.equal(Date.parse(writes.at(-1).active_until),expiry);
  await api.startSleepCountdown();const nextDeadline=api.stopAt();
  now=nextDeadline+1;api=load();assert.equal(api.isPaused(),true);assert.equal(api.stopAt(),0);
  now+=3600000;assert.equal(api.isPaused(),true);
  await api.togglePause();assert.equal(api.isPaused(),false);
  api.setSleepMinutes(720);await api.startSleepCountdown();
  assert.equal(api.stopAt(),now+240*60000,'slider must clamp to 4 hours');
  await api.cancelSleepCountdown();
  api.setSleepMinutes(95);await api.startSleepCountdown();
  assert.equal(api.stopAt(),now+90*60000,'slider uses 15 minute steps');
  await api.cancelSleepCountdown();
  fail=true;await api.startSleepCountdown();assert.equal(store.get('partnerMessagesStopPending'),'1');
  const failedDeadline=api.stopAt();now+=60000;fail=false;await api.startSleepCountdown();
  assert.equal(api.stopAt(),failedDeadline);assert.equal(api.isPaused(),false);
  assert.equal(Date.parse(writes.at(-1).active_until),failedDeadline);
});
