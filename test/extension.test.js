'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const {register,frame,local,saveNew}=require('../extension');
const {Unsupported}=require('../src/local');
const uri=file=>({scheme:'file',fsPath:file});
const fixture=name=>uri(path.join(__dirname,'fixtures',name));
function editor(){
  const commands={},inbox=[],opened=[],pick=[],write=[];
  let onReceive,disposed,opts,html;
  const mock={ViewColumn:{Active:1},Uri:{parse:s=>new URL(s),file:uri},
    env:{openExternal:u=>opened.push(u.href)},commands:{registerCommand:(key,cmd)=>{commands[key]=cmd;return {};}},
    window:{
      createWebviewPanel:(type,title,col,settings)=>{
        opts=settings;
        return {webview:{onDidReceiveMessage(cb){onReceive=cb;return {dispose(){}};},
          postMessage:m=>inbox.push(m),set html(t){html=t;}},onDidDispose(cb){disposed=cb;}};
      },showOpenDialog:async()=>pick.shift(),showSaveDialog:async()=>write.shift()
    }};
  register(mock,{subscriptions:[]});
  return {open:async(k,...args)=>{commands['surveyLens.'+k](...args);await onReceive({action:'ready'});},
    emit:(action,value)=>onReceive({action,value}),last:()=>inbox.at(-1),view:()=>inbox.filter(m=>m.action==='view').at(-1).state,
    info:()=>({opts,html}),dispose:()=>disposed(),opened,pick,write};
}
test('Webview uses fresh nonces, no dynamic HTML or file origins',async()=>{
  const e=editor();await e.open('demo');
  const {opts,html}=e.info();assert.deepEqual(opts.localResourceRoots,[]);
  assert.equal(opts.enableCommandUris,false);
  assert.match(html,/default-src 'none'/);assert.match(html,/connect-src 'none'/);
  const nonce=html.match(/script-src 'nonce-([^']+)'/)[1];
  assert.ok(!frame().includes(nonce));
  assert.doesNotMatch(html,/innerHTML|new Function|eval\(|\bfetch\(|file:\/\/|\/Users\//);
  assert.equal(e.view().data.counts.risk,3);assert.equal(e.view().demo,true);
  await e.emit('pick','x');await e.emit('ready');assert.ok(e.view().demo);
  await e.emit('clear');assert.equal(e.view().data,null);
  await e.emit('demo');assert.ok(e.view().demo);e.dispose();
});
test('Explorer one file, two files and palette two-step selection',async()=>{
  const e=editor(),a=fixture('Wave-1.sav'),b=fixture('Wave-2.zsav');
  await e.open('open',a);assert.equal(e.view().files[0],'Wave-1.sav');
  e.pick.push([b]);await e.emit('pick','b');assert.equal(e.view().data.detailCount,7);
  await e.open('compare',b,[a,b]);assert.deepEqual(e.view().files,['Wave-1.sav','Wave-2.zsav']);
  e.pick.push([a],[b]);await e.open('compare');assert.equal(e.view().data.detailCount,7);
  await e.open('compare',a);assert.equal(e.view().data.b,undefined);
  await e.emit('ready');assert.equal(e.view().files[0],'Wave-1.sav');
  e.pick.push([fixture('Wave-1-118.dta'),b]);await e.emit('pick','a');
  assert.equal(e.view().data.a.format,'Stata 118');
});
test('reject nonlocal inputs, invalid paths and arbitrary external destinations',async()=>{
  const e=editor(),a=fixture('Wave-1.sav');
  for(const bad of [{...a,authority:'localhost'},{...a,scheme:'ssh'},uri('C.invalid'),uri('//example/file.sav')]){
    assert.equal(local(bad),false);await e.open('open',bad);assert.equal(e.view().data,null);
    assert.match(e.last().text,/Choose a local/);
  }
  await e.open('open',fixture('verified.json'));assert.equal(e.view().data,null);
  await e.emit('redirect','https://example.test');assert.deepEqual(e.opened,[]);
  await e.emit('external','http://example.test');assert.equal(e.opened.length,1);
  assert.equal(new URL(e.opened[0]).origin,'https://scrollytellinggenerator.com');
  assert.doesNotMatch(e.opened[0],/example\.test|Wave-/);
});
test('only allow a new report with selected extension, preserve existing files and symlinks',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lens-reports-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const e=editor(),out=uri(path.join(dir,'out.md'));
  await e.open('demo');e.write.push(out);await e.emit('save','md');
  assert.match(await fs.readFile(out.fsPath,'utf8'),/Synthetic example/);
  await assert.rejects(()=>saveNew(out,'md','replace'),Unsupported);
  await assert.rejects(()=>saveNew(uri(path.join(dir,'survey.sav')),'md','wrong'),Unsupported);
  await assert.rejects(()=>saveNew({...out,scheme:'https'},'md','wrong'),Unsupported);
  const link=uri(path.join(dir,'link.json'));await fs.symlink(out.fsPath,link.fsPath);
  await assert.rejects(()=>saveNew(link,'json','replace'),Unsupported);
  assert.match(await fs.readFile(out.fsPath,'utf8'),/Synthetic example/);
  e.write.push(uri(path.join(dir,'out.json')));await e.emit('save','json');
  assert.equal(JSON.parse(await fs.readFile(path.join(dir,'out.json'))).report.detailCount,7);
  await e.emit('clear');await e.emit('save','json');assert.equal(e.view().data,null);
});
