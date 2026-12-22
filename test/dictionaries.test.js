'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {load,decode,Unsupported}=require('../src/local');
const {build,rules,markdown}=require('../src/model');
const {controller,publicName}=require('../src/controller');
const demo=require('../src/demo.json');
const f=n=>path.join(__dirname,'fixtures',n);
const [a,b]=demo.map(v=>v.dict);
const decodeBytes=buf=>decode(async(p,n)=>buf.subarray(p,p+n),buf.length);
const variable=(data,name)=>data.variables.find(v=>v.name===name);
for(const wave of [1,2]){
  for(const suffix of ['.sav','-raw.sav','.zsav']){
    test('SPSS wave '+wave+suffix,async()=>{
      const d=await load(f('Wave-'+wave+suffix));
      assert.equal(d.rows,120);
      assert.equal(d.variables.length,5);
      assert.equal(variable(d,'city').label,'City / 城市 🗺');
      assert.deepEqual(variable(d,'overall_rating').missing,wave===1?[['-99']]:[]);
      assert.deepEqual(d.variables,demo[wave-1].dict.variables);
    });
  }
  for(const rev of [117,118,119])test('Stata '+rev+' wave '+wave,async()=>{
    const data=await fs.readFile(f('Wave-'+wave+'-'+rev+'.dta'));
    const start=data.indexOf('<data>')+6,end=data.indexOf('</data>');
    let read=0;
    const d=await decode(async(p,n)=>{
      assert.ok(p+n<=start||p>=end);read+=n;return data.subarray(p,p+n);
    },data.length);
    assert.equal(d.format,'Stata '+rev);
    assert.equal(d.rows,120);assert.ok(read<data.length+1024);
    assert.equal(variable(d,'channel').values.find(([n])=>n==='1')[1],wave===1?'Web':'Store');
    assert.equal(variable(d,'overall_rating').values.find(([n])=>n==='-99')[1],'Skipped');
    if(rev!==117)assert.equal(variable(d,'city').label,'City / 城市 🗺');
    else assert.match(d.warnings[0],/Windows/);
  });
}
test('range plus discrete user missing and short text codes',async()=>{
  const d=await load(f('Range.sav'));assert.equal(rules(variable(d,'grade')),'98 to 100, 9');
  assert.equal(rules(variable(d,'city')),'TX');
  assert.deepEqual(variable(d,'city').values,[['NY','New York'],['TX','Austin']]);
});
test('known risks are directional and a rename is not silently matched',()=>{
  const report=build(a,b);
  assert.deepEqual(report.counts,{risk:3,review:0,added:1,same:2,single:0});
  assert.equal(report.detailCount,7);
  assert.equal(report.rows.find(r=>r.name==='period').details[0].kind,'Variable removed');
  assert.equal(report.rows.find(r=>r.name==='quarter').severity,'added');
  const md=markdown(report);
  assert.ok(md.includes('Code 1 changed meaning | Web | Store'));
  assert.ok(md.includes('Missing codes changed | -99 | None declared'));
  assert.ok(!md.includes('record_id'));
  assert.equal(build(a,a).counts.same,5);
  assert.equal(build(b,a).rows.find(r=>r.name==='period').severity,'added');
});
test('different file families warn, without artificial storage or format differences',async()=>{
  const d=build(a,await load(f('Wave-1-118.dta')));
  assert.equal(d.counts.risk,1);assert.equal(d.counts.same,4);
  assert.equal(d.detailCount,1);assert.match(d.warnings.join(' '),/Stata/);
});
test('a changed type is high priority and labels are matched by code',()=>{
  const copy=structuredClone(a);variable(copy,'channel').values.reverse();
  assert.equal(build(a,copy).detailCount,0);
  variable(copy,'city').type='number';
  assert.equal(build(a,copy).counts.risk,1);
  variable(copy,'channel').storage='byte';assert.equal(build(a,copy).counts.review,1);
});
test('independently checked synthetic means correspond to missing value definitions',()=>{
  const facts=require('./fixtures/verified.json');
  assert.equal(facts.length,6);
  for(const [n,count,avg] of facts){
    assert.equal(count,n.startsWith('Wave-1')?100:120);assert.equal(avg,count===100?3:-14);
  }
});
test('filenames, source paths and responses do not become report data',async()=>{
  const state=controller(demo);
  state.example();
  assert.match(state.export('md').data,/Synthetic example/);
  await state.choose('b',[{name:'/private/company/record-QX.sav'}],()=>a);
  assert.equal(state.snapshot().demo,false);assert.deepEqual(state.snapshot().files,['record-QX.sav',undefined]);
  const md=state.export('md').data;assert.ok(md.includes('Skipped'));
  assert.ok(!/private|record-QX|Paříž/.test(md+state.export('json').data));
  assert.equal(publicName('C:\\hidden\\name\u202E.sav'),'name.sav');
  state.clear();assert.equal(state.export('json'),null);
});
test('failed second file cannot replace a usable pair and pending reads respect a clear',async()=>{
  const state=controller(demo);const prior=state.example();
  await assert.rejects(()=>state.choose('a',[{name:'a'},{name:'b'}],v=>{if(v.name==='b')throw new Unsupported();return a;}));
  assert.deepEqual(state.snapshot(),prior);
  let finish;
  const p=state.choose('b',[{name:'unrelated'}],()=>new Promise(r=>{finish=r;}));
  state.clear();finish(a);assert.equal(await p,null);assert.equal(state.snapshot().data,null);
  await assert.rejects(()=>state.choose('a',[1,2,3],()=>a),Unsupported);
});
test('Markdown escapes raw HTML, line breaks and inline links in untrusted labels',()=>{
  const copy=structuredClone(a);
  copy.variables[0].label='<b> | \n[link](file:///example) ![x](http://example.test) \u202e';
  const md=markdown(build(copy));
  assert.ok(md.includes('&lt;b&gt;'));assert.doesNotMatch(md,/<b>|\n\[link\]|\u202e/);
  assert.ok(md.includes('\\[link\\]'));
});
test('reject incomplete, mismatched and oversized sections',async()=>{
  const sav=await fs.readFile(f('Wave-1.sav')),dta=await fs.readFile(f('Wave-1-119.dta'));
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(100),sav.subarray(0,179),dta.subarray(0,dta.length-1)])
    await assert.rejects(()=>decodeBytes(bytes),Unsupported);
  const wrong=Buffer.from(dta);wrong.write('999',wrong.indexOf('119'));await assert.rejects(()=>decodeBytes(wrong),Unsupported);
  const huge=Buffer.from(dta);huge.writeUInt32LE(1000000,huge.indexOf('<K>')+3);
  await assert.rejects(()=>decodeBytes(huge),Unsupported);
  const bad=Buffer.from(sav);bad.writeInt32LE(0x7fffffff,176);await assert.rejects(()=>decodeBytes(bad),Unsupported);
  await assert.rejects(()=>load(__dirname),Unsupported);
});
test('Stata 64-bit record count and sparse offsets require only bounded reads',async()=>{
  const buf=await fs.readFile(f('Wave-1-119.dta'));
  const map=buf.indexOf('<map>')+5, start=buf.indexOf('<data>')+6;
  const extra=2**33;
  buf.writeBigUInt64LE(5000000000n,buf.indexOf('<N>')+3);
  for(let i=10;i<14;i++){
    const pos=map+8*i;
    buf.writeBigUInt64LE(buf.readBigUInt64LE(pos)+BigInt(extra),pos);
  }
  let bytesRead=0;
  const record=await decode(async(pos,len)=>{
    bytesRead+=len;if(pos>=start+extra)pos-=extra;return buf.subarray(pos,pos+len);
  },buf.length+extra);
  assert.equal(record.rows,5000000000);assert.ok(bytesRead<11000);
});
