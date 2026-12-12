// The shipped v16 entries contain live integrations missing from the recovered source.
// Preserve each byte except the exact player-label insertion. Require reviewed inputs.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
const component=`
function TreeStanding({address}){
 const host=p.useRef(null);
 p.useEffect(()=>{
  let active=true,stop;
  import("./tree-standings.js").then(({register})=>{
   if(active&&host.current)stop=register(host.current,address);
  }).catch(()=>{});
  return ()=>{active=false;stop?.()};
 },[address]);
 return a.jsx("span",{ref:host,className:"tree-standing",style:{display:"contents"}});
}
`;
for(const [file,digest] of Object.entries({
 'index-tree-lock-v16.js':'4e7baab3dcbd0d9fcf638698a8969a0b48ae9a5df48d447a0dc3dbb72c62840a',
 'garden-bot-same-origin-preview.js':'d619cdd7c4b298d5126b58300973cbfbaf6f507980f65690ed137cf3aa108909'
})){
 const input=fs.readFileSync(path.join(process.argv[2],file),'utf8');
 assert.equal(crypto.createHash('sha256').update(input).digest('hex'),digest);
 const start='function Dw({address:e,isMe:t,suinsName:n})';
 const end='className:"gb-leaderboard-player-secondary",children:r})';
 for(const key of [start,end])assert.equal(input.split(key).length,2);
 const out=input.replace(start,component+start).replace(end,end+',a.jsx(TreeStanding,{address:e},e)');
 fs.writeFileSync('dist/public/assets/'+file,out);
}
