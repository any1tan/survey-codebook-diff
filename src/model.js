'use strict';
const { Unsupported } = require('./read');
const hints={
  risk:'Check before merging', review:'Review wording or storage', added:'New in B', same:'Match', single:'Variable'
};
const showRule = rule => rule.length===1 ? rule[0] : rule.join(' to ');
const rules = v => v?.missing?.length ? v.missing.map(showRule).join(', ') : 'None declared';
const sortRules = v => JSON.stringify(v.missing.map(x=>JSON.stringify(x)).sort());
const labelText = v => v?.label || '(no label)';
const original = v => v ? [v.type, v.storage, v.format].filter(Boolean).join(' · ') : 'Absent';
const storageText = v => v.storage + (v.format ? ' · '+v.format : '');
function compareField(a,b,across) {
  const name=(a||b).name;
  let severity='same';
  const details=[];
  function add(kind,level,before,after) {
    if (level==='risk'||severity==='same') severity=level;
    details.push({kind,level,before,after});
  }
  if (!b) add('Variable removed','risk',labelText(a),'Absent');
  else if (!a) add('Variable added','added','Absent',labelText(b));
  else {
    if(a.type!==b.type) add('Type changed','risk',original(a),original(b));
    else if(!across && a.storage!==b.storage) add('Storage changed','review',a.storage,b.storage);
    if(sortRules(a)!==sortRules(b))
      add('Missing codes changed','risk',rules(a),rules(b));
    const valsA=new Map(a.values), valsB=new Map(b.values);
    for(const [code,text] of valsA) {
      if(!valsB.has(code)) add('Label removed for '+code,'risk',text,'No label');
      else if(valsB.get(code)!==text) add('Code '+code+' changed meaning','risk',text,valsB.get(code));
    }
    for(const [code,text] of valsB) {
      if(!valsA.has(code)) add('Label added for '+code,'review','No label',text);
    }
    if (a.label!==b.label) add('Question text changed','review',labelText(a),labelText(b));
    if (!across && a.type===b.type && a.format!==b.format) add('Display format changed','review',a.format,b.format);
  }
  return {name,severity,a,b,details};
}
function build(A,B){
  const across=Boolean(B && A.family!==B.family);
  const warnings=[...new Set([...A.warnings,...(B?.warnings||[])])];
  if(across)warnings.push('Across file types, compare labels, numeric vs text fields and declared missing codes. Native storage and display formats differ. Stata’s built-in missing values are not SPSS user codes.');
  const rows=[];
  if(B) {
    const lookup=new Map(B.variables.map(v=>[v.name,v]));
    for(const a of A.variables){
      rows.push(compareField(a,lookup.get(a.name),across));
      lookup.delete(a.name);
    }
    for (const b of lookup.values()) rows.push(compareField(null,b,across));
    const priority={risk:0,added:1,review:2,same:3};
    rows.sort((x,y)=>priority[x.severity]-priority[y.severity]);
  }else{
    for(const a of A.variables) rows.push({name:a.name,severity:'single',a,details:[]});
  }
  let detailCount=0;
  const counts={risk:0,added:0,review:0,same:0,single:0};
  for(const row of rows){
    counts[row.severity]++;
    detailCount+=row.details.length;
    if(detailCount>100000)throw new Unsupported('Too many differences to display. Try comparing a smaller set of variables.');
  }
  const facts=d=>d&&({format:d.format,rows:d.rows,count:d.variables.length});
  return {a:facts(A),b:facts(B),warnings,counts,rows,detailCount};
}
const clean = s => String(s??'').replace(/[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]+/g,' ')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/[\\\x60*_[\]{}|~!$#]/g,x=>'\\'+x);
const literal = v => v==null?'—':clean(v);
function markdown(report,includeMatches=false){
  const compare=Boolean(report.b),counts=report.counts;
  const lines=[compare?'# Survey codebook comparison':'# Survey codebook',''];
  function source(which,v){ lines.push('- '+which+' · '+v.format+' · '+v.count+' variables · '+(v.rows??'unknown')+' cases declared'); }
  source('A',report.a);
  if(compare){
    source('B',report.b);
    lines.push('',counts.risk+' to check before merging · '+counts.review+' to review · '+counts.added+' added · '+counts.same+' matching');
    if(!includeMatches)lines.push('','Only differences are listed below.');
  }
  lines.push('','Dictionary metadata only. Exact variable names are used. No case data or response frequencies were compared.','');
  for(const w of report.warnings)lines.push('> '+clean(w),'');
  if(compare) lines.push('| Variable | Check | A | B |','| --- | --- | --- | --- |');
  else lines.push('| Variable | Question | Storage | Declared missing codes |','| --- | --- | --- | --- |');
  let length=0;
  function put(values) {
    const line='| '+values.map(literal).join(' | ')+' |';
    if((length+=line.length)>8000000)throw new Unsupported('The Markdown report is too large. Export the JSON dictionary instead.');
    lines.push(line);
  }
  for(const r of report.rows){
    if(!compare) put([r.name,labelText(r.a),storageText(r.a),rules(r.a)]);
    else if(r.severity!=='same') {
      for(const change of r.details)put([r.name,change.kind,change.before,change.after]);
    }else if(includeMatches)put([r.name,'Matching metadata',labelText(r.a),labelText(r.b)]);
  }
  if(!compare && report.rows.some(r=>r.a.values.length)){
    lines.push('','## Value labels','','| Variable | Code | Meaning |','| --- | --- | --- |');
    for(const r of report.rows)for(const [code,text] of r.a.values)put([r.name,code,text]);
  }
  if(compare&&!report.detailCount)lines.push('','No differences found in the supported metadata.');
  return lines.join('\n')+'\n';
}
module.exports={build,markdown,hints,rules,storageText};

