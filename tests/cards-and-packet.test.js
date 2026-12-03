const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const games = fs.readFileSync('js/games.js', 'utf8');

test('whole cards include unused cards and count past the keyword sample limit', async () => {
  const block = games.slice(games.indexOf('var cardNormalize ='), games.indexOf('        readBlacklist();', games.indexOf('var cardNormalize =')));
  let yields = 0;
  const context = vm.createContext({
    window: {}, customReplies: ['抱抱', '要抱抱', '从未用过'],
    messages: [...Array.from({length: 12001}, () => ({sender:'partner', text:'抱抱',type:'normal'})),
      {sender:'user',text:'要抱抱'}, {sender:'partner',text:'想要抱抱'}, {sender:'partner',text:'抱抱',type:'system'}],
    renderVersion:1, wordCloudRenderVersion:1, container:{isConnected:true},
    nextFrame:async () => { yields++; }
  });
  const result = await vm.runInContext('(async () => {' + block + '; return lowCards; })()', context);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [{word:'从未用过',count:0},{word:'要抱抱',count:0},{word:'抱抱',count:12001}]);
  assert.ok(yields > 10);
});

test('deletion removes exact selected cards and group references but preserves messages', async () => {
  const start = games.indexOf('async function deleteLowCards(');
  const end = games.indexOf('        function renderLow(', start);
  const messages = [{sender:'partner',text:'抱抱'}];
  const disabled = new Set();
  const context = vm.createContext({customReplies:['抱抱','要抱抱','另一张'],messages,
    cardNormalize:value => value.trim(),confirm:() => true,
    window:{customReplyGroups:[{items:['抱抱','要抱抱']}],renderWordCloud:async()=>{}},
    _getDisabledItemsSet:() => disabled,_saveDisabledItemsSet:()=>{},throttledSaveData:()=>{},container:{}});
  await vm.runInContext(games.slice(start,end) + '; deleteLowCards([{word:"抱抱"}]);', context);
  assert.equal(context.customReplies.join(','),'要抱抱,另一张');
  assert.equal(context.window.customReplyGroups[0].items.join(','),'要抱抱');
  assert.equal(messages.length,1);
  assert.ok(disabled.has('抱抱'));
});

test('packet jump expands rendered history before locating an old packet', () => {
  const wallet = fs.readFileSync('js/wallet.js','utf8');
  const start = wallet.indexOf('function showPacketJump('), end = wallet.indexOf('    async function refresh()',start);
  const hint = {remove(){this.removed=true;}};
  const chat = {querySelectorAll:()=>[], getBoundingClientRect:()=>({top:0,bottom:500})};
  let jumped;
  const context = vm.createContext({byId:id=>id==='chat-container'?chat:hint,
    messages:Array.from({length:200},(_,i)=>({id:'wallet-'+i})),displayedMessageCount:10,
    renderMessages:()=>{},requestAnimationFrame:fn=>fn(),window:{scrollToMessage:id=>{jumped=id;}}});
  vm.runInContext(wallet.slice(start,end)+'; showPacketJump("wallet-1");',context);
  hint.onclick();
  assert.equal(context.displayedMessageCount,199);
  assert.equal(jumped,'wallet-1');
  assert.ok(hint.removed);
});
