'use strict';
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const fs=require('node:fs');
const {load,Unsupported}=require('./src/local');
const {controller}=require('./src/controller');
const examples=require('./src/demo.json');
const macURL='https://apps.apple.com/us/app/stattabledesk-sav-dta/id6841832475?mt=12';
const formats=['sav','zsav','dta'];
function frame(){
  const nonce=crypto.randomBytes(24).toString('base64');
  const read=f=>fs.readFileSync(path.join(__dirname,'media',f),'utf8');
  const policy=`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; connect-src 'none'; form-action 'none'; object-src 'none';`;
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${policy}">
  <title>Survey Lens</title><style nonce="${nonce}">${read('panel.css')}</style></head>
  <body>${read('panel.html')}<script nonce="${nonce}">${read('ui.js')}
  ${read('host.js')}</script></body></html>`;
}
function local(uri){
  return uri && uri.scheme==='file' && !uri.authority && !uri.query && !uri.fragment &&
    typeof uri.fsPath==='string' && path.isAbsolute(uri.fsPath) && !/^[\\/]{2}/.test(uri.fsPath);
}
function cleanSource(uri){
  if(!local(uri)||!formats.includes(path.extname(uri.fsPath).slice(1).toLowerCase()))
    throw new Unsupported('Choose a local SPSS SAV, ZSAV or Stata DTA file.');
  return {path:uri.fsPath,name:path.basename(uri.fsPath)};
}
async function saveNew(uri,kind,data){
  if(!local(uri)||!['md','json'].includes(kind)||path.extname(uri.fsPath).toLowerCase()!=='.'+kind)
    throw new Unsupported('Choose a new local file ending in .'+kind+'.');
  // Never replace a file, even if an existing path or a symlink is returned by the dialog.
  try{await fs.promises.writeFile(uri.fsPath,data,{encoding:'utf8',mode:0o600,flag:'wx'});}
  catch(e){throw new Unsupported(e.code==='EEXIST'?'That file already exists. Save again with a new name.':'Could not save here. Choose a writable local folder.');}
}
function open(vscode,context,mode,uri,selected){
  const panel=vscode.window.createWebviewPanel('surveyLens.inspector','Survey Lens',vscode.ViewColumn.Active,
    {enableScripts:true,localResourceRoots:[],enableCommandUris:false,retainContextWhenHidden:false});
  const state=controller(examples);
  let closed=false,busy=false,started=false,notice='',epoch=0;
  const send=m=>{if(!closed)void Promise.resolve(panel.webview.postMessage(m)).catch(()=>{});};
  function view(){send({action:'view',state:{...state.snapshot(),notice}});}
  function info(text){notice=text;send({action:'notice',text});}
  const ask=async (many,asB)=>{
    const at=epoch;
    const result=await vscode.window.showOpenDialog({
    title:asB?'Select the comparison file':many?'Select two surveys or start with the original':'Open a survey dictionary',
    canSelectFiles:true,canSelectFolders:false,canSelectMany:many,
    filters:{'SPSS and Stata':formats},openLabel:asB?'Add comparison':'Open in Survey Lens'
    });
    return at===epoch?result:null;
  };
  async function choose(slot,uris){
    if(closed||!uris?.length)return;
    info('Reading local dictionaries…');
    const result=await state.choose(slot,uris.map(cleanSource),f=>load(f.path));
    if(result&&!closed){notice='';view();}
  }
  async function initial(){
    if(mode==='demo'){state.example();view();return;}
    const multi=mode==='compare';
    let files=uri?[uri]:null;
    if(multi&&uri&&Array.isArray(selected)&&selected.length>1&&selected.some(v=>v?.fsPath===uri.fsPath))files=selected;
    if(!files)files=await ask(multi,false);
    if(closed||!files?.length)return;
    await choose('a',files);
    if(multi&&files.length===1&&!closed&&state.snapshot().data)await choose('b',await ask(false,true));
  }
  async function handle(msg){
    if(closed||!msg||typeof msg.action!=='string')return;
    const {action,value}=msg;
    if(action==='ready'){
      view();
      if(started)return;
      started=true;
    }
    if(!started)return;
    if(action==='clear'){
      // Invalidate reads that have started, including large dictionary files.
      epoch++;state.clear();notice='';view();return;
    }
    if(busy){info('Finish the current operation first.');return;}
    busy=true;
    try{
      if(action==='ready')await initial();
      else if(action==='demo'){state.example();notice='';view();}
      else if(action==='pick'&&['a','b'].includes(value))await choose(value,await ask(true,false));
      else if(action==='external')await vscode.env.openExternal(vscode.Uri.parse(macURL));
      else if(action==='save'&&['json','md'].includes(value)){
        const at=epoch;
        const result=state.export(value);
        if(!result)return;
        const where=await vscode.window.showSaveDialog({title:'Save a new survey report',
          saveLabel:'Save new report',defaultUri:vscode.Uri.file(path.join(os.homedir(),result.name)),
          filters:{[value==='md'?'Markdown':'JSON']:[value]}});
        if(closed||at!==epoch||!where)return;
        await saveNew(where,value,result.data);
        info('Report saved. Review labels before sharing.');
      }
    }catch(e){info(e instanceof Unsupported?e.message:'Unable to read this file. Try a local copy.');}
    finally{busy=false;}
  }
  const inbox=panel.webview.onDidReceiveMessage(handle);
  panel.onDidDispose(()=>{closed=true;inbox.dispose();state.clear();});
  panel.webview.html=frame();
}
function register(vscode,context){
  for(const mode of ['open','compare','demo']){
    context.subscriptions.push(vscode.commands.registerCommand('surveyLens.'+mode,(uri,selected)=>open(vscode,context,mode,uri,selected)));
  }
  context.subscriptions.push(vscode.commands.registerCommand('surveyLens.openDesktopApp',()=>vscode.env.openExternal(vscode.Uri.parse(macURL))));
}
function activate(context){register(require('vscode'),context);}
module.exports={activate,register,frame,local,saveNew};
