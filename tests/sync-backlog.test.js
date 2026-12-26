const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('js/safe-sync.js','utf8');
const message=i=>({id:i,syncId:'key-'+i,sender:'user',text:'message '+i,timestamp:'2026-12-26T00:00:00Z'});
function setup({messages=[],cloud=new Map(),values=new Map(),failBatch=0}={}){
 const writes=[],reads=[],local=new Map(),timers=[];
 let uploadCalls=0;
 class Query{
  constructor(){this.filters=[];this.max=Infinity;this.desc=false;}
  select(){return this;}
  eq(key,value){this.filters.push(row=>(key==='message->>sender'?row.message.sender:row[key])===value);return this;}
  in(key,keys){const allowed=new Set(keys);this.filters.push(row=>allowed.has(row[key]));return this;}
  order(_,options){this.desc=options?.ascending===false;return this;}
  limit(n){this.max=n;return this;}
  async upsert(rows,options){
   writes.push(rows);assert.equal(options.ignoreDuplicates,true);
   if(writes.length===failBatch)return {error:new Error('network unavailable')};
   rows.forEach(row=>{if(!cloud.has(row.message_key))cloud.set(row.message_key,{...row,created_at:row.message.timestamp});});
   return {error:null};
  }
  then(resolve,reject){
   const rows=[...cloud.values()].filter(row=>this.filters.every(filter=>filter(row)));
   if(this.desc)rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));
   reads.push(rows.length);return Promise.resolve({data:rows.slice(0,this.max),error:null}).then(resolve,reject);
  }
 }
 const client={from:()=>new Query(),storage:{from:()=>({upload:async()=>{uploadCalls++;return {error:null};},createSignedUrls:async()=>({data:[],error:null})})}};
 const window={MilkCloudSync:{getClient:()=>client,currentUser:async()=>({id:'owner'})}};
 const context=vm.createContext({window,messages,console:{warn(){}},crypto:webcrypto,TextEncoder,Date,Math,Promise,fetch,
  localStorage:{getItem:key=>local.get(key)||null,setItem:(key,value)=>local.set(key,String(value))},
  localforage:{getItem:async key=>values.get(key),setItem:async(key,value)=>values.set(key,structuredClone(value))},
  document:{hidden:false,getElementById:()=>null,addEventListener(){}},saveData:async()=>{},renderMessages(){},
  setTimeout:(fn,ms)=>{if(!ms)return setTimeout(fn,0);timers.push(fn);return timers.length;},clearTimeout(){},setInterval(){}});
 vm.runInContext(source,context);
 return {api:window.MilkSafeSync,writes,reads,values,cloud,get uploadCalls(){return uploadCalls;}};
}
test('more than 50,000 acknowledgements survive reload and old cloud media is only confirmed',async()=>{
 const messages=Array.from({length:50120},(_,i)=>message(i));
 const cloud=new Map(messages.map(m=>[m.syncId,{user_id:'owner',message_key:m.syncId,message:m,created_at:m.timestamp}]));
 messages[0].image='data:image/png;base64,AA==';
 const values=new Map([['milkSafeAck:owner',messages.slice(-50000).map(m=>m.syncId)]]);
 const app=setup({messages,cloud,values});
 const result=await app.api.flush();
 assert.equal(result.confirmed,120);assert.equal(result.pending,0);
 assert.equal(app.writes.length,0);assert.equal(app.uploadCalls,0);
 assert.equal(values.get('milkSafeAck:owner').length,50120);
 const reloaded=setup({messages,cloud,values});
 assert.equal((await reloaded.api.flush()).pending,0);
 assert.equal(reloaded.reads.length,0,'confirmed history must not be reconciled again');
});
test('bulk sync is idempotent, concurrent flushes share work, and failed batches stay pending',async()=>{
 const messages=Array.from({length:245},(_,i)=>message(i));
 const app=setup({messages,failBatch:2});
 const [first,concurrent]=await Promise.all([app.api.flush(),app.api.flush()]);
 assert.equal(first.pending,145);assert.equal(concurrent.pending,145);
 assert.equal(app.values.get('milkSafeAck:owner').length,100,'successful batch remains acknowledged after later failure');
 assert.equal(app.cloud.size,100);
 const retry=await app.api.flush();
 assert.equal(retry.pending,0);assert.equal(app.cloud.size,245);
 assert.equal(app.writes.length,4,'100+failed 100, then 100+45 rather than 245 individual requests');
 const before=app.writes.length;await app.api.flush();assert.equal(app.writes.length,before);
});
test('last own message can be fetched without loading the missing history',async()=>{
 const own=message(1),partner={...message(2),sender:'partner'};
 const cloud=new Map([own,partner].map(m=>[m.syncId,{user_id:'owner',message_key:m.syncId,message:m,created_at:m.timestamp}]));
 const messages=[partner],app=setup({messages,cloud});
 assert.equal((await app.api.loadLastOwnMessage()).syncId,own.syncId);
 assert.equal(messages.length,2);assert.equal(app.writes.length,0);
 assert.equal((await app.api.flush()).pending,0);
});
