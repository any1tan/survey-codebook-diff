'use strict';
// File dictionaries only. No workspace code, native binaries or network dependencies.
const ascii = slice => String.fromCharCode(...slice);
const view = b => new DataView(b.buffer,b.byteOffset,b.byteLength);
const LIMIT = 12 * 1024 * 1024;
const MAX_VARS = 20000, MAX_CODES = 60000, MAX_LINKED = 120000;
class Unsupported extends Error {}
function check(ok, reason = 'The dictionary is incomplete or damaged.') {
  if (!ok) throw new Unsupported(reason);
}
function extent(n, cap = LIMIT) {
  check(Number.isSafeInteger(n) && n >= 0 && n <= cap, 'This file exceeds the supported dictionary size or has invalid lengths.');
  return n;
}
const budget = 'This codebook is too large for the viewer. Try a file with fewer variables or value labels.';
class Reader {
  constructor(b, le) { this.b = b; this.le = le; this.p = 0; }
  take(n) {
    check(Number.isSafeInteger(n) && n >= 0 && this.p + n <= this.b.length);
    const p = this.p; this.p += n; return this.b.subarray(p, this.p);
  }
  get n() { return this.b.length - this.p; }
  byte() { return this.take(1)[0]; }
  u16() { const b=this.take(2); return view(b).getUint16(0,this.le); }
  i32() { const b=this.take(4); return view(b).getInt32(0,this.le); }
  u32() { const b=this.take(4); return view(b).getUint32(0,this.le); }
  u64() { const b=this.take(8); return extent(Number(view(b).getBigUint64(0,this.le)), Number.MAX_SAFE_INTEGER); }
  expect(s) { check(ascii(this.take(s.length))===s, 'An expected dictionary section was missing. Check the file format and revision.'); }
}
function text(raw, encoding = 'utf-8') {
  const zero=raw.indexOf(0);
  const bytes=zero<0 ? raw : raw.subarray(0,zero);
  try {
    return new TextDecoder(encoding,{fatal:true}).decode(bytes)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g,'\uFFFD').trimEnd().normalize('NFC');
  } catch {throw new Unsupported('A label could not be decoded. Re-save this dataset with Unicode text.');}
}
function dictionary(vars, format, rows, warnings, family) {
  let cells=0, bytes=0;
  const seen=new Set();
  for(const v of vars) {
    check(v.name && !seen.has(v.name), 'The file has blank or duplicate variable names.');
    seen.add(v.name);
    cells+=v.values.length;
    check(cells<=MAX_LINKED,budget);
    const keys=new Set();
    for (const [code,label] of v.values) {
      check(!keys.has(code),'A value code has multiple labels in the same variable.');
      keys.add(code);
      bytes+=code.length+label.length;
      check(bytes<=LIMIT,budget);
    }
  }
  return {format,rows,warnings:[...new Set(warnings)],variables:vars,family};
}
function stataIndex(b,size) {
  const r=new Reader(b,true);
  r.expect('<stata_dta><header><release>');
  const ver=ascii(r.take(3));
  check(['117','118','119'].includes(ver),'Only tagged Stata releases 117, 118 and 119 are supported.');
  r.expect('</release><byteorder>'); const bo=ascii(r.take(3));
  check(bo==='LSF'||bo==='MSF'); r.le=bo==='LSF';
  r.expect('</byteorder><K>'); const count=ver==='119'?r.u32():r.u16();
  check(count>0 && count<=MAX_VARS,budget);
  r.expect('</K><N>'); const rows=ver==='117'?r.u32():r.u64();
  r.expect('</N><label>'); r.take(ver==='117'?r.byte():r.u16());
  r.expect('</label><timestamp>'); r.take(r.byte()); r.expect('</timestamp></header>');
  const mapStart=r.p;r.expect('<map>');
  const offsets=Array.from({length:14},()=>r.u64());
  r.expect('</map>');
  check(offsets[0]===0 && offsets[1]===mapStart && offsets[2]===r.p && offsets[13]===size &&
    offsets.every((v,i)=>!i||v>offsets[i-1]),'The Stata section map does not match this file.');
  extent(offsets[8]+offsets[12]-offsets[11]);
  return {offsets,ver,count,rows,le:r.le};
}
async function stata(read,index){
  const {offsets:o,ver,count:k,le,rows}=index;
  const b=await read(0,o[8]);
  const warnings=[];
  let enc='utf-8';
  if(ver==='117'){
    enc='windows-1252';
    warnings.push('Stata 117 has no Unicode guarantee. Labels are decoded as Windows-1252.');
  }
  function section(i,name,size) {
    const r=new Reader(b.subarray(o[i],o[i+1]),le);
    r.expect('<'+name+'>');const values=Array.from({length:k},()=>r.take(size));
    r.expect('</'+name+'>');check(!r.n);return values;
  }
  const width=ver==='117'?33:129;
  const types=section(2,'variable_types',2),names=section(3,'varnames',width);
  const fmt=section(5,'formats',ver==='117'?49:57);
  const sets=section(6,'value_label_names',width),labels=section(7,'variable_labels',ver==='117'?81:321);
  const valueSets=new Map();
  const r=new Reader(await read(o[11],o[12]-o[11]),le);
  r.expect('<value_labels>');
  let codes=0;
  while(r.n>15){
    r.expect('<lbl>');const len=extent(r.u32()), name=text(r.take(width),enc);
    check(name && !valueSets.has(name));
    r.take(3);const payload=new Reader(r.take(len),le);
    const n=extent(payload.u32(),MAX_CODES), bytes=extent(payload.u32());
    check((codes+=n)<=MAX_CODES,budget);
    check(len===8+8*n+bytes);
    const pointers=Array.from({length:n},()=>payload.u32());
    const vals=Array.from({length:n},()=>payload.i32());
    const strings=payload.take(bytes);
    let stringBytes=0;
    const pairs=pointers.map((pos,i)=>{
      check(pos<bytes && (pos===0||strings[pos-1]===0));
      const stop=strings.indexOf(0,pos);
      check(stop>=pos && (stringBytes+=stop-pos)<=bytes);
      const v=vals[i];
      const code=v>=2147483621 ? (v===2147483621?'.':'.'+String.fromCharCode(96+v-2147483621)):String(v);
      return [code,text(strings.subarray(pos,stop),enc)];
    });
    valueSets.set(name,pairs);r.expect('</lbl>');
  }
  r.expect('</value_labels>'); check(!r.n);
  const storage={65526:'double',65527:'float',65528:'long',65529:'int',65530:'byte',32768:'strL'};
  const vars=names.map((raw,i)=>{
    const type=new Reader(types[i],le).u16();
    check((type>0&&type<=2045)||storage[type]);
    const set=text(sets[i],enc);
    if(set&&!valueSets.has(set))warnings.push('At least one value-label set is referenced but undefined.');
    return {name:text(raw,enc),label:text(labels[i],enc),type:type<=32768?'string':'number',
      storage:storage[type]||'str'+type, format:text(fmt[i],enc), values:valueSets.get(set)||[],missing:[]};
  });
  return dictionary(vars,'Stata '+ver,rows,warnings,'dta');
}
function number(bytes,le) {
  const n=view(bytes).getFloat64(0,le);
  check(Number.isFinite(n),'A numeric dictionary value is not finite.');
  if(n===-Number.MAX_VALUE) return 'SYSMIS';
  if(n===Number.MAX_VALUE) return 'HIGHEST';
  if(n===-1.7976931348623155e308)return 'LOWEST';
  return String(n);
}
function sav(b) {
  const magic=ascii(b.subarray(0,4));
  check(['$FL2','$FL3'].includes(magic),'Choose an SPSS SAV, ZSAV or tagged Stata DTA file. Other files also use the .sav extension.');
  check(b.length>=176);
  const le=[2,3].includes(view(b).getInt32(64,true));
  const r=new Reader(b,le);
  r.take(64);check([2,3].includes(r.i32()));
  const slots=r.i32();const compression=r.i32();check([0,1,2].includes(compression));
  r.take(4);let rows=r.i32(); check(rows>=-1);
  r.take(176-r.p);
  const vars=[],bySlot=[null],warnings=[],extensions=new Map();
  let pending=0,totalCodes=0,linked=0,totalRefs=0,records=0;
  while(true) {
    check(++records<=200000,budget);
    const kind=r.i32();
    if(pending)check(kind===2);
    if(kind===999){ r.take(4);break; }
    if(kind===2){
      const width=r.i32(),hasLabel=r.i32(),miss=r.i32(),fmt=r.take(4);
      r.take(4);const nick=r.take(8);
      if(width===-1){check(pending>0 && !hasLabel && !miss);pending--;bySlot.push(null);continue;}
      check(!pending && width>=0 && width<=255 && (hasLabel===0||hasLabel===1));
      check([0,1,2,3,-2,-3].includes(miss) && (width===0||miss>=0));
      const label=hasLabel?r.take(extent(r.i32(),65535)):new Uint8Array();
      if(hasLabel)r.take((4-label.length%4)%4);
      const rules=Array.from({length:Math.abs(miss)},()=>r.take(8));
      check(vars.length<MAX_VARS,budget);
      const v={nick,width,label,rules,miss,fmt,values:[]};
      vars.push(v);bySlot.push(v);
      pending=Math.max(0,Math.ceil(width/8)-1);
    } else if(kind===3) {
      const n=extent(r.i32(),MAX_CODES);
      check((totalCodes+=n)<=MAX_CODES,budget);
      const items=Array.from({length:n},()=>{
        const key=r.take(8),len=r.byte(),value=r.take(len);
        r.take((7-(len%8)+8)%8);return [key,value];
      });
      check(r.i32()===4);
      const m=extent(r.i32(),MAX_VARS);
      check(m>0 && (linked+=n*m)<=MAX_LINKED && (totalRefs+=m)<=MAX_LINKED,budget);
      for(let i=0;i<m;i++) {
        const v=bySlot[r.i32()];
        check(v && v.values.length===0 && v.width<=8);
        v.values=items;
      }
    } else if(kind===6) {
      r.take(extent(r.i32())*80);
    } else if(kind===7) {
      const sub=r.i32(),sz=extent(r.i32()),count=extent(r.i32());
      const block=r.take(extent(sz*count));
      if([3,13,16,20].includes(sub)){check(!extensions.has(sub));extensions.set(sub,block);}
      if([14,21,22].includes(sub)&&block.length)
        throw new Unsupported('This SAV contains very long strings or extended string rules. Export a short-variable copy for comparison.');
    } else throw new Unsupported('Unsupported SPSS dictionary record. Re-save the file in a recent SAV format.');
  }
  check(!pending && vars.length>0 && (slots===-1||slots===bySlot.length-1));
  const machine=extensions.get(3);
  let enc=extensions.has(20)?text(extensions.get(20)):'';
  if(machine&&machine.length===32) {
    const platform=new Reader(machine,le);platform.take(16);
    check(platform.i32()===1,'Only IEEE floating point SPSS files are supported.');
    platform.take(8);const cp=platform.i32();
    if(!enc)enc=({65001:'utf-8',2:'windows-1252',3:'windows-1252',20127:'us-ascii',936:'gbk',950:'big5',932:'shift_jis',949:'euc-kr'})[cp]||('windows-'+cp);
  }
  if(!enc){ enc='utf-8';warnings.push('The SAV dictionary did not specify an encoding. UTF-8 was assumed.'); }
  if(rows<0 && extensions.get(16)?.length===16){
    const count=new Reader(extensions.get(16),le);count.take(8);rows=count.u64();
  }
  const longNames=new Map();
  if(extensions.has(13))for(const item of text(extensions.get(13),enc).split('\t').filter(Boolean)){
    const i=item.indexOf('=');check(i>0 && i<item.length-1);
    const key=item.slice(0,i).toUpperCase();check(!longNames.has(key));
    longNames.set(key,item.slice(i+1));
  }
  let expanded=0;
  const variables=vars.map(v=>{
    const nick=text(v.nick,enc),name=longNames.get(nick.toUpperCase())||nick;
    const value=bytes=>v.width?text(bytes,enc):number(bytes,le);
    const m=v.rules.map(value);
    const missing=v.miss<0?[[m[0],m[1]],...m.slice(2).map(x=>[x])]:m.map(x=>[x]);
    const values=v.values.map(([k,t])=>{
      check((expanded+=t.length+8)<=LIMIT,budget);return [value(k),text(t,enc)];
    });
    const f=new Reader(v.fmt,le).u32();
    const kind=({1:'A',2:'AHEX',3:'COMMA',4:'DOLLAR',5:'F',15:'E',20:'DATE',21:'TIME',22:'DATETIME',23:'ADATE',24:'JDATE',25:'DTIME',26:'WKDAY',27:'MONTH',28:'MOYR',29:'QYR',30:'WKYR',31:'PCT',32:'DOT',38:'EDATE',39:'SDATE'})[f>>>16]||('fmt'+(f>>>16)+'-');
    return {name,type:v.width?'string':'number',storage:v.width?'A'+v.width:'double',label:text(v.label,enc),
      format:kind+((f>>>8)&255)+((f&255)?'.'+(f&255):''),values,missing};
  });
  return dictionary(variables,compression===2?'SPSS ZSAV':'SPSS SAV',rows<0?null:rows,warnings,'sav');
}
async function decode(read,size) {
  check(Number.isSafeInteger(size)&&size>=64,'The selected file is too short to contain a dictionary.');
  const head=await read(0,Math.min(1024,size));
  check(head.length===Math.min(1024,size));
  if(ascii(head.subarray(0,11))==='<stata_dta>')return stata(read,stataIndex(head,size));
  return sav(size<=head.length?head:await read(0,Math.min(LIMIT,size)));
}
module.exports={decode,Unsupported,check,extent};
