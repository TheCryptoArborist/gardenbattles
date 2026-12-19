const names=[['Sleigh Drop','sleigh-drop'],['Santa’s Canopy Run','canopy-run'],['Snowball Showdown','snowball-showdown'],['Present Panic','present-panic'],['Ornament Catch','ornament-catch'],['Deck the Grove','deck-the-grove']]
const root='https://tree-token.xyz/play/christmas/'
async function recent(env,since_ms){
 const res=await fetch(root+'highlights'+(since_ms===null?'':'?since='+since_ms),{redirect:'error',signal:AbortSignal.timeout(5500)})
 if(!res.ok)throw Error('Highlights unavailable')
 return res.json()
}
export async function pollGrove({state,save,send,target,env=process.env,now=Date.now(),read=recent}){
 if(env.GROVE26_ALERTS==='off'||!env.TELEGRAM_CHAT_ID||target.chat_id!==env.TELEGRAM_CHAT_ID||target.message_thread_id!==118856||env.TELEGRAM_ARCADE_TOPIC_ID!=='118856'||now<Date.parse('2026-12-01T06:00Z')||now>=Date.parse('2027-01-01T06:00Z'))return
 const since=state.grove26Until??null
 if(since!=null&&(!Number.isSafeInteger(since)||now-since<65000))return
 const {until,games}=await read(env,since)
 if(!Number.isSafeInteger(until)||Math.abs(now-until)>30000||until<=since||!Array.isArray(games)||games.length>6)throw Error('Invalid highlights')
 const rows=games.map(({game,finishes,best})=>{
  if(!Number.isInteger(game)||!names[game]||!Number.isSafeInteger(finishes)||finishes<1||!Number.isSafeInteger(best))throw Error('Invalid result')
  const [name,slug]=names[game]
  return {name,slug,text:name+' · '+(finishes===1?'1 finish':finishes+' finishes · best')+' · '+best.toLocaleString('en-US')+' pts'}
 })
 // Advance before delivery. Prefer missing an uncertain send over replaying it.
 state.grove26Until=since==null?until+5000:until
 save()
 if(since==null){console.log('[nftree-alerts] Christmas at The Grove baseline saved · TREE Arcade 118856');return}
 if(!rows.length)return
 const text='🎄 Christmas at The Grove\n\n'+rows.map(r=>r.text).join('\n')+'\n\nCan you beat the score? Play free in TREE Arcade.'
 const single=rows.length===1
 await send('sendMessage',{text,disable_notification:true,disable_web_page_preview:true,reply_markup:{inline_keyboard:[[{text:single?'Play '+rows[0].name:'Play Christmas games',url:root+(single?rows[0].slug+'/':'')}]]}})
}
