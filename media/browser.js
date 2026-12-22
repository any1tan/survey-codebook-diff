'use strict';
const dataControl=controller(demoFiles);
const openURL='https://scrollytellinggenerator.com/mac?utm_source=survey_lens&utm_medium=offline&utm_campaign=codebook';
let receive,notify;
async function choose(slot,arr){
  if(!arr.length)return;
  try{
    notify('Reading local dictionaries…');
    const state=await dataControl.choose(slot,arr,async file=>{
      if(!/\.(sav|zsav|dta)$/i.test(file.name))throw new Unsupported('Choose a SAV, ZSAV or DTA file.');
      return decode(async (p,n)=>new Uint8Array(await file.slice(p,p+n).arrayBuffer()),file.size);
    });
    if(state)receive(state);
  }catch(e){notify(e instanceof Unsupported?e.message:'Unable to read this file. Try a local copy.');}
}
const browser={
  rules,
  connect(render,log) {
    receive=render;notify=log;
    window.addEventListener('dragover',e=>e.preventDefault());
    window.addEventListener('drop',e=>e.preventDefault());
    for(const target of document.querySelectorAll('[data-slot]')){
      target.ondragover=e=>{e.preventDefault();target.classList.add('drag');};
      target.ondragleave=()=>target.classList.remove('drag');
      target.ondrop=e=>{e.preventDefault();target.classList.remove('drag');choose(target.dataset.slot,[...e.dataTransfer.files]);};
    }
    receive(dataControl.example());
  },
  send(action,value) {
    if(action==='pick'){
      const input=document.createElement('input');
      input.type='file';input.accept='.sav,.dta,.zsav';input.multiple=true;
      input.onchange=()=>choose(value,[...input.files]);input.click();
    }else if(action==='demo')receive(dataControl.example());
    else if(action==='clear')receive(dataControl.clear());
    else if(action==='save'){
      let output;
      try{output=dataControl.export(value);}catch(e){notify(e instanceof Unsupported?e.message:'Could not create the report.');return;}
      if(!output)return;
      const a=document.createElement('a');
      const url=URL.createObjectURL(new Blob([output.data],{type:value==='md'?'text/markdown;charset=utf-8':'application/json'}));
      a.href=url;a.download=output.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
      notify('Your browser received the report. Check your downloads.');
    }else if(action==='external'){
      window.open(openURL,'_blank','noopener,noreferrer');
    }
  }
};
launch(browser);
