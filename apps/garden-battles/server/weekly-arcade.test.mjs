import {test} from 'node:test';import assert from 'node:assert/strict';
import {weeklyPeriod,recordResult,battleResult,buildWeekly,pollWeekly,collectWeekly} from './weekly-arcade.mjs';
const ms=s=>Date.parse(s),cut=ms('2026-11-09T01:00:00Z'),pid='a'.repeat(64),id='b'.repeat(32);
const ledger=()=>({startedAt:cut-86400000,cursors:{},records:{},health:{},reports:{}});
const result=(extra={})=>({game:'force',id,playerId:pid,completedAt:cut-1000,score:100,wave:5,badges:2,cleared:false,username:'Pilot',...extra});
const page={entries:[],cursor:{at:cut,key:''},hasMore:false};const fetchFn=async()=>({ok:true,json:async()=>page});const query=async()=>({edges:[],pageInfo:{endCursor:'end',hasNextPage:false}});
test('Sunday 7pm Central, summer/winter and before cutoff',()=>{assert.equal(weeklyPeriod(cut).end,cut);assert.equal(weeklyPeriod(cut-1).end,ms('2026-11-02T01:00Z'));assert.equal(weeklyPeriod(ms('2026-07-06T00:00Z')).end,ms('2026-07-06T00:00Z'));});
test('calendar weeks correctly span both DST changes',()=>{const fall=weeklyPeriod(ms('2026-11-02T01:00Z'));assert.equal(fall.end-fall.start,169*3600000);const spring=weeklyPeriod(ms('2026-03-09T00:00Z'));assert.equal(spring.end-spring.start,167*3600000);});
test('best per stable player ID despite changed names; different anonymous players stay separate',()=>{const w=ledger();for(const r of [result(),result({id:'c',score:200,username:'Renamed'}),result({id:'d',score:150,username:null,playerId:'c'.repeat(64)})])recordResult(w,r);const t=buildWeekly(w,weeklyPeriod(cut)).text;assert.match(t,/1\. Renamed — 200/);assert.match(t,/2\. Player cccccccc — 150/);assert.doesNotMatch(t,/3\. Pilot/);assert.match(t,/3 saved endings · 2 players/);});
test('exclusive week end, inclusive start, no pretracking results',()=>{const w=ledger();recordResult(w,result({completedAt:w.startedAt-1}));assert.equal(Object.keys(w.records).length,0);recordResult(w,result({id:'a',completedAt:w.startedAt}));recordResult(w,result({id:'c',completedAt:cut}));assert.match(buildWeekly(w,weeklyPeriod(cut)).text,/1 saved endings/);});
test('dedup repeated saved endings but retain improved continuation scores',()=>{const w=ledger();recordResult(w,result());recordResult(w,result({completedAt:cut-500}));recordResult(w,result({score:200}));assert.equal(Object.keys(w.records).length,2);});
test('battle dedup ignores repeated finish events; win rate uses all completed matches',()=>{const w=ledger();const ev=(battle,winner)=>({contents:{type:{repr:'::RankedBotBattleV2Update'},json:{battle_id:battle,player1:'0x1',player2:'0x2',winner:{vec:[winner]},last_move_ms:cut-1000}}});for(const e of [ev('0x10','0x1'),ev('0x10','0x1'),ev('0x11','0x2')])recordResult(w,battleResult(e));assert.match(buildWeekly(w,weeklyPeriod(cut)).text,/1 wins \/ 2 matches \(50%\)/);});
test('PvP results count both players, unfinished matches excluded',()=>{assert.equal(battleResult({contents:{json:{winner:{vec:[]}}}}),null);const w=ledger();recordResult(w,battleResult({contents:{type:{repr:'::BattleUpdate'},json:{battle_id:'0x10',player1:'0x1',player2:'0x2',winner:'0x2',is_bot_battle:false,last_move_ms:cut-1000}}}));const t=buildWeekly(w,weeklyPeriod(cut)).text;assert.match(t,/1 completed matches · 2 players/);assert.match(t,/100%/);});
test('complete but empty week publishes a game spotlight once',async()=>{
 const state={weeklyArcade:{...ledger(),startedAt:cut-10*86400000,activationSent:true}};
 const sent=[],opts={state,save:()=>{},send:async m=>sent.push(m),query,streams:[],fetchFn};
 await pollWeekly({...opts,now:cut});
 await pollWeekly({...opts,now:cut+1000,state:JSON.parse(JSON.stringify(state))});
 assert.equal(sent.length,1);
 assert.match(sent[0].text,/THIS WEEK IN TREE ARCADE[\s\S]*Featured game:/);
 assert.doesNotMatch(sent[0].text,/No recorded|standings|0 completed/i);
 assert.equal(state.weeklyArcade.reports['2026-11-08'].variant,'spotlight');
 assert.equal('variant' in sent[0],false);
});
test('empty week with failed feeds also sends only the spotlight',()=>{
 const w={...ledger(),startedAt:cut-10*86400000,health:{force:{error:true,lastFailureAt:cut-2000}}};
 const out=buildWeekly(w,weeklyPeriod(cut));
 assert.equal(out.variant,'spotlight');
 assert.deepEqual(out.incomplete,['force','canopy']);
 assert.doesNotMatch(out.text,/No recorded|0 completions|WEEKLY ROUNDUP/i);
});
test('recovered feeds retain their outage history and partial results do not assert zeroes',async()=>{
 const w={...ledger(),startedAt:cut-10*86400000};recordResult(w,result());
 await collectWeekly({weekly:w,save:()=>{},query,streams:[],fetchFn:async()=>({ok:false,status:503}),now:cut-1800000});
 await collectWeekly({weekly:w,save:()=>{},query,streams:[],fetchFn,now:cut});
 assert.equal(w.health.force.error,false);
 assert.equal(w.health.force.lastFailureAt,cut-1800000);
 const out=buildWeekly(JSON.parse(JSON.stringify(w)),weeklyPeriod(cut));
 assert.match(out.text,/Tracking coverage was incomplete/);
 assert.match(out.text,/Tree Force ’89[\s\S]*Pilot — 100/);
 assert.doesNotMatch(out.text,/No recorded|Canopy Breaker\n|Most recorded results/);
 assert.deepEqual(out.incomplete,['force','canopy']);
});
test('missing expected sources limit coverage, but previous-week failures do not',()=>{
 const p=weeklyPeriod(cut);
 const w={...ledger(),startedAt:p.start-1,health:{force:{at:cut,lastFailureAt:p.start-1},canopy:{at:cut}}};
 recordResult(w,result());
 assert.doesNotMatch(buildWeekly(w,p).text,/Tracking coverage was incomplete/);
 const out=buildWeekly(w,p,{streams:['example::BattleUpdate'],trialsEnabled:true});
 assert.match(out.text,/Tracking coverage was incomplete/);
 assert.deepEqual(out.incomplete,['chain:example::BattleUpdate','trials']);
});
test('weekly ingestion is independent from individual notification delivery',async()=>{const w=ledger();await collectWeekly({weekly:w,save:()=>{},query,streams:[],fetchFn:async()=>({ok:true,json:async()=>({...page,entries:[result()]})}),now:cut});assert.equal(Object.keys(w.records).length,2);});
test('missing player identity does not advance archive cursor',async()=>{const w=ledger();await collectWeekly({weekly:w,save:()=>{},query,streams:[],fetchFn:async()=>({ok:true,json:async()=>({...page,entries:[{...result(),playerId:undefined}]})}),now:cut});assert.equal(w.cursors.force,undefined);assert.equal(w.health.force.error,true);});
test('one weekly report survives restart; no old report on initial setup',async()=>{const state={};let sent=[];const opts={save:()=>{},send:async m=>sent.push(m.text),query,streams:[],fetchFn};await pollWeekly({...opts,state,now:cut-10000});assert.equal(sent.length,1);recordResult(state.weeklyArcade,result());await pollWeekly({...opts,state,now:cut});assert.equal(sent.length,2);await pollWeekly({...opts,state:JSON.parse(JSON.stringify(state)),now:cut+1000});assert.equal(sent.length,2);assert.match(sent[1],/First report: tracking began/);});
test('ambiguous weekly send failure is reserved across restarts',async()=>{const state={weeklyArcade:{...ledger(),activationSent:true}};let sent=0;const opts={save:()=>{},send:async()=>{sent++;throw Error('timeout');},query,streams:[],fetchFn,now:cut};await assert.rejects(pollWeekly({...opts,state}),/timeout/);await pollWeekly({...opts,state:JSON.parse(JSON.stringify(state))});assert.equal(sent,1);assert.equal(state.weeklyArcade.reports['2026-11-08'].status,'uncertain');});
test('first initialization after Sunday cutoff waits until next week',async()=>{const state={};let sent=0;await pollWeekly({state,save:()=>{},send:async()=>sent++,query,streams:[],fetchFn,now:cut+1000});assert.equal(sent,1);assert.equal(Object.keys(state.weeklyArcade.reports).length,0);});

test('explicit Telegram API rejection retries the same week',async()=>{const state={weeklyArcade:{...ledger(),activationSent:true}};let sent=0;const options={state,save:()=>{},query,streams:[],fetchFn,now:cut,send:async()=>{if(++sent===1)throw Error('Telegram sendMessage: Too Many Requests');}};await assert.rejects(pollWeekly(options));await pollWeekly(options);assert.equal(sent,2);assert.equal(state.weeklyArcade.reports['2026-11-08'].status,'sent');});
