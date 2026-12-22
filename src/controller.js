'use strict';
// Host-neutral state. A report never contains a full file path or a response record.
const {build,markdown}=require('./model');
const {Unsupported}=require('./read');
const publicName = s => String(s).split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g,'').slice(0,200);
function controller(demo) {
  let A=null,B=null,report=null,sample=false,rev=0;
  const snapshot=()=>({data:report,files:[A?.name,B?.name],demo:sample});
  function change(a,b,example) {
    const built=a?build(a.dict,b?.dict):null;
    A=a;B=b;report=built;sample=example;
    return snapshot();
  }
  return {
    snapshot,
    clear(){rev++;return change(null,null,false);},
    example(){rev++;return change(demo[0],demo[1],true);},
    async choose(slot,files,load){
      if(!files?.length)return null;
      if(!['a','b'].includes(slot) || files.length>2)throw new Unsupported('Choose one file or two files to compare.');
      const key=++rev;
      const open=async item=>({dict:await load(item),name:publicName(item.name)});
      const first=await open(files[0]);
      const second=files.length===2?await open(files[1]):null;
      if(key!==rev)return null;
      if(second)return change(first,second,false);
      // One real file must never be compared accidentally to the sample data.
      if(sample||!A)return change(first,null,false);
      return slot==='a'?change(first,B,false):change(A,first,false);
    },
    export(kind) {
      if(!report||!['md','json'].includes(kind))return null;
      const intro=sample?'Synthetic example':'Local files';
      const data=kind==='md'?markdown(report)+'\n'+intro+'\n\nNeed full row data exported to a 4-sheet labelled Excel workbook? [StatTableDesk for Mac](https://apps.apple.com/us/app/stattabledesk-sav-dta/id6841832475?mt=12) (free up to 100 rows; one-time Pro unlock).\n':JSON.stringify({source:intro,scope:'Supported dictionary properties only. Excludes case data.',report},null,2)+'\n';
      return {name:(sample?'example-':'')+(B?'codebook-comparison':'codebook')+'.'+kind,data};
    }
  };
}
module.exports={controller,publicName};
