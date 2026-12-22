'use strict';
function launch(adapter) {
  const $ = id => document.getElementById(id);
  const set = (id,txt) => { $(id).textContent=txt; };
  function tag(t,text,cls='') {
    const node=document.createElement(t);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  function button(text,fn,cls='plain') {
    const b=tag('button',text,cls);b.type='button';b.onclick=fn;return b;
  }
  const names={same:'Match',risk:'Check',review:'Review',added:'New',single:'Field'};
  const num=n=>n.toLocaleString('en-US');
  let report=null,selection=null,filter='all',page=0,found=[],sample=false;
  const size=36;
  const go=async (action,value)=>{
    try{message(''); await adapter.send(action,value);}
    catch(e){message('That action could not be completed. Please try again.');}
  };
  function message(t){set('message',t);}
  function load({data,files=[],demo=false,notice=''}) {
    report=data;sample=demo;selection=null;page=0;filter=report?.b && report.detailCount?'changes':'all';
    $('query').value='';message(notice);
    $('report').disabled=$('clear').disabled=!report;
    $('demo').hidden=!demo;
    $('starter').hidden=!!report;
    $('work').hidden=$('summary').hidden=!report;
    $('open-b').disabled=!report;
    $('mac').open=false;
    for(const id of ['list','detail','summary','filters','pages'])$(id).replaceChildren();
    if(demo)selection=report.rows.find(r=>r.name==='overall_rating');
    set('headline', !report?'Compare survey codebooks':report.b?'Codebook comparison':'Variable dictionary');
    set('subtitle',report&&!report.b?'Review field names, coded answers and missing values.':'Check labels and missing codes before combining survey waves.');
    set('scope','Checks dictionary metadata only. Individual responses are excluded. Fields match by exact variable name.');
    $('warning').hidden=!report?.warnings.length;
    set('warning',report?.warnings.join(' ')||'');
    for(const [i,k] of ['a','b'].entries()){
      const s=report?.[k];
      const name=s?files[i]:(i?'Compare with a second file':'Open first file');
      set('name-'+k,name);$('name-'+k).title=name;
      set('details-'+k,s?s.format+' · '+ (s.rows==null?'Unknown rows':num(s.rows)+' rows')+' · '+num(s.count)+' fields':i?'Optional':'SAV, ZSAV or DTA');
      $('open-'+k).querySelector('.pick').textContent=demo?'Open file':s?'Replace':'Choose';
    }
    if(!report){found=[];return;}
    $('list').scrollTop=0;
    if(report.b) {
      const labels={risk:'check first',review:'to review',added:'added',same:'matched'};
      for(const [k,title] of Object.entries(labels)) {
        const n=report.counts[k];if(k==='review'&&!n)continue;
        const s=tag('span',null,k);s.append(tag('strong',num(n)),document.createTextNode(title));$('summary').append(s);
      }
    } else {
      for(const [title,amount] of [['fields',report.rows.length],['with value labels',report.rows.filter(r=>r.a.values.length).length],['with missing codes',report.rows.filter(r=>r.a.missing.length).length]]){
        const s=tag('span');s.append(tag('strong',num(amount)),document.createTextNode(title));$('summary').append(s);
      }
    }
    update();
  }
  function update(){
    if(!report)return;
    const q=$('query').value.trim().toLowerCase();
    const test=s=>s?.toLowerCase().includes(q);
    found=report.rows.filter(r=>(filter==='all'||(filter==='changes'&&r.severity!=='same')||filter===r.severity)&&
      (!q || test(r.name) || [r.a,r.b].some(v=>v && (test(v.label)||v.values.some(([c,t])=>test(c)||test(t))))));
    if(!found.includes(selection))selection=found[0];
    page=Math.floor(Math.max(found.indexOf(selection),0)/size);
    renderList();renderDetail();
  }
  function renderList(){
    const options=report.b?[['changes','Differences'],['all','All'],['same','Matches']]:[];
    $('filters').hidden=!report.b;
    $('filters').replaceChildren(...options.map(([k,title])=>{
      const b=button(title,()=>{filter=k;selection=null;update();$('filters').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});});
      b.setAttribute('aria-pressed',String(filter===k));return b;
    }));
    const list=$('list');
    const oldTop=list.scrollTop;
    list.replaceChildren();
    for(const r of found.slice(page*size,page*size+size)){
      const b=button(null,()=>select(r,true),'item');
      const s=tag('span');s.append(tag('b',r.name),tag('small',(r.a||r.b).label||'No question label'));
      const badge=tag('span',report.b?names[r.severity]:r.a.type,'pill '+r.severity);
      b.append(s,badge);b.setAttribute('aria-current',String(r===selection));
      list.append(b);
    }
    list.scrollTop=oldTop;
    if(!found.length)list.append(tag('p','No matching variables.','empty'));
    const jump=direction=>{
      page+=direction;selection=found[page*size];renderList();list.scrollTop=0;renderDetail();
      list.querySelector('.item')?.focus({preventScroll:true});
    };
    $('pages').replaceChildren();
    if(found.length>size){
      const left=button('Previous',()=>jump(-1)),right=button('Next',()=>jump(1));
      left.disabled=page===0;right.disabled=(page+1)*size>=found.length;
      $('pages').append(left,tag('span',num(page+1)+' / '+num(Math.ceil(found.length/size))),right);
    }
  }
  function select(r,user){
    selection=r;renderList();renderDetail();
    const node=$('list').querySelector('[aria-current="true"]');
    if(user&&innerWidth<=680){$('detail').focus({preventScroll:true});$('detail').scrollIntoView({block:'start'});}
    else if(user)node?.focus({preventScroll:true});
    if(node){
      const c=$('list').getBoundingClientRect(),n=node.getBoundingClientRect();
      if(n.top<c.top||n.bottom>c.bottom)$('list').scrollTop+=n.top-c.top;
    }
  }
  function matrix(head,rows) {
    const grid=tag('div',null,'matrix'+(head.length===2?' two':''));
    for(const x of head)grid.append(tag('div',x,'head'));
    for(const row of rows)for(const [i,x] of row.entries())
      grid.append(tag('div',x==null?'—':x===''?'(blank)':x,i===0?'key':row.length===3&&row[1]!==row[2]?'change':''));
    return grid;
  }
  function table(title,cols,rows){
    const d=tag('section');d.append(tag('h3',title,'group'));
    let pos=0;
    const body=tag('div');d.append(body);
    function display(){
      body.replaceChildren(matrix(cols,rows.slice(pos,pos+75)));
      if(rows.length<=75)return;
      const back=button('Previous',()=>{pos-=75;display();});
      const next=button('Next',()=>{pos+=75;display();});
      back.disabled=pos===0;next.disabled=pos+75>=rows.length;
      const tools=tag('div',null,'line steps');tools.append(back,tag('span',num(pos+1)+'–'+num(Math.min(pos+75,rows.length))+' of '+num(rows.length),'hint'),next);
      body.append(tools);
    }
    display();return d;
  }
  function renderDetail(){
    const d=$('detail'),r=selection;
    d.replaceChildren();
    if(!r){d.append(tag('p','Try a different search or switch to All.','empty'));return;}
    const title=tag('div',null,'rowtitle');title.append(tag('h2',r.name,'variable'));
    if(report.b)title.append(tag('span',names[r.severity],'pill '+r.severity));d.append(title);
    d.append(tag('p',(r.a||r.b).label||'No question label','hint'));
    let cue;
    if(sample && r.name==='overall_rating')cue='Wave A excludes −99. Wave B treats it as a response. Confirm skip codes and question wording before pooling the ratings.';
    else if(!r.a)cue='New in B. Check whether A stored this question under another name.';
    else if(!r.b && report.b)cue='Missing from B. Check for a rename before treating these responses as unavailable.';
    else if(r.details.some(x=>x.kind==='Missing codes changed'))cue='Check how skipped answers are coded. A missing code counted as a response can change the denominator.';
    else if(r.details.some(x=>x.kind.includes('changed meaning')))cue='A code has a different label in B. Check the questionnaire and align its meaning before combining rows.';
    else if(r.severity==='risk')cue='Review the original questionnaires and coding rules before merging.';
    else if(r.severity==='same')cue='The compared dictionary properties match. The underlying responses were not checked.';
    else if(r.severity==='review')cue='Check whether these changes affect interpretation or storage.';
    if(cue)d.append(tag('p',cue,'guide'));
    if(r.details.length)d.append(table('What changed',['Check','A · Original','B · Comparison'],r.details.map(c=>[c.kind,c.before,c.after])));
    const both=!!report.b;
    const fields=(name,fn)=>[name,...(both?[r.a,r.b]:[r.a]).map(v=>v?fn(v):null)];
    const props=[fields('Question',v=>v.label||'Unlabeled'),fields('Type',v=>v.type),fields('Storage',v=>v.storage),fields('Format',v=>v.format),fields('Missing codes',adapter.rules)];
    const cols=both?['Property','A','B']:['Property','Value'];
    const meta=table('Field details',cols,props);
    const av=new Map(r.a?.values),bv=new Map(r.b?.values);
    const codes=Array.from(new Set([...av.keys(),...bv.keys()]));
    if(codes.length){
      const div=tag('details');div.open=!both||(!r.details.length&&codes.length<=8);
      div.append(tag('summary',num(codes.length)+' value '+(codes.length===1?'label':'labels')));
      div.append(table('Coded answers',both?['Code','A','B']:['Code','Meaning'],codes.map(c=>both?[c,av.get(c),bv.get(c)]:[c,av.get(c)])));d.append(div);
    }
    if(!both||!r.details.length)d.append(meta);
    else{const wrap=tag('details');wrap.append(tag('summary','All field properties'),meta);d.append(wrap);}
  }
  $('query').oninput=()=>{selection=null;update();};
  $('show-risk').onclick=()=>{$('query').value='';filter='changes';update();select(found.find(r=>r.name==='overall_rating')||found[0],true);};
  for(const slot of ['a','b']) $('open-'+slot).onclick=()=>go('pick',slot);
  $('clear').onclick=()=>go('clear');$('example').onclick=()=>go('demo');
  for(const id of ['help','report'])$(id).onclick=()=>{
    $('guide').hidden=id!=='help';$('export').hidden=id!=='report';$('dialog').showModal();
  };
  $('close-guide').onclick=()=>$('dialog').close();
  for (const kind of ['md','json'])$('save-'+kind).onclick=()=>{$('dialog').close();go('save',kind);};
  $('external').onclick=()=>go('external');
  adapter.connect(load,message);
}
