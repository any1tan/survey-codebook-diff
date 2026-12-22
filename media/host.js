'use strict';
(() => {
  const vscode=acquireVsCodeApi();
  const rules=v=>v?.missing?.length?v.missing.map(x=>x.join(' to ')).join(', '):'None declared';
  launch({
    rules,
    connect(render,notify){
      window.addEventListener('message',({data})=>{
        if(data?.action==='view')render(data.state);
        if(data?.action==='notice'&&typeof data.text==='string')notify(data.text);
      });
      vscode.postMessage({action:'ready'});
    },
    send(action,value){vscode.postMessage({action,value});}
  });
})();
