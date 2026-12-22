'use strict';
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { check, extent, decode, Unsupported } = require('./read');
async function load(path) {
  const file=await fs.open(path,constants.O_RDONLY | (constants.O_NONBLOCK||0));
  try{
    const stat=await file.stat();check(stat.isFile(),'Choose a regular local file.');
    const result=await decode(async(pos,n)=>{
      const b=Buffer.alloc(extent(n)); let done=0;
      while(done<n) {
        const {bytesRead}=await file.read(b,done,n-done,pos+done);
        check(bytesRead>0);done+=bytesRead;
      }
      return b;
    },stat.size);
    const end=await file.stat();
    check(end.size===stat.size && end.mtimeMs===stat.mtimeMs,'The file changed while opening. Reload it.');
    return result;
  }finally{await file.close();}
}
module.exports={load,decode,Unsupported};
