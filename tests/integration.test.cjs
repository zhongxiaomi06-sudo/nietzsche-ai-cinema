const {test} = require("node:test");
const assert = require("node:assert/strict");
const {world,request} = require("./load.cjs");
const {createNarrator} = require("../lib/narrator.ts");
const {editStory,emptyStory,undoStory,restoreStory,worldVersion,Pending} = require("../lib/session.ts");
const {parseReport,localReport} = require("../lib/ai.ts");
const {simTrajectory} = require("../lib/sim.ts");
const {displayFeedback} = require("../lib/input.ts");
const result = {choices:[{message:{content:"离线模型桩"}}]};
const rewrite = {task:"rewrite",chapter:0,choices:{0:"山"}};

test("001 four server templates use trusted actors and fixed token caps",async()=>{
  const calls=[];
  const run=createNarrator(async arg=>{calls.push(arg);return result},async()=>world,()=>true);
  const tasks=[rewrite,{task:"voice",chapter:0,agentId:"lou"},{task:"dialogue",chapter:2,question:"为何？"},{task:"finale",chapter:11}];
  for(const task of tasks){
    const res=await run(request(task),task.task==="voice");
    assert.equal(res.status,200);
    assert.equal((await res.json()).content,"离线模型桩");
  }
  assert.deepEqual(calls.map(c=>c.params.max_tokens),[1600,200,1200,2500]);
  assert.equal(JSON.parse(calls[1].messages[1].content).agent.name,world.agents.find(a=>a.id==="lou").name);
  assert.ok(calls.every(c=>c.messages.length===2&&c.messages[0].role==="system"));
});
test("001 rejects unknown chapters, agents, tasks, extra parameters, future and oversized data without calling upstream",async()=>{
  let calls=0;
  const run=createNarrator(async()=>{calls++;return result},async()=>world,()=>true);
  for(const bad of [{task:"other",chapter:0},{task:"voice",agentId:"none",chapter:1},{...rewrite,chapter:12},{...rewrite,params:{}},
    {...rewrite,choices:{1:"tomorrow"}},{...rewrite,choices:{0:"x".repeat(601)}},{task:"dialogue",chapter:0,question:"x".repeat(401)}]){
    assert.equal((await run(request(bad),bad.task==="voice")).status,400);
  }
  assert.equal((await run(request({...rewrite,choices:{0:"界".repeat(11000)}}))).status,413);
  const disabled=createNarrator(async()=>{calls++;return result},async()=>world,()=>false);
  assert.equal((await disabled(request(rewrite))).status,503);
  assert.equal(calls,0);
});
test("001 HTTP-only session and process budgets are shared across tasks and reset on the hour",async()=>{
  let calls=0, now=1000;
  const run=createNarrator(async()=>{calls++;return result},async()=>world,()=>true,
    {sessionTokens:1600,totalTokens:3200,now:()=>now});
  const first=await run(request(rewrite));
  assert.equal(first.status,200);
  const next=request({task:"voice",chapter:0,agentId:"lou"});
  next.headers.set("cookie",first.headers.get("set-cookie").split(";")[0]);
  assert.equal((await run(next,true)).status,429);
  assert.equal((await run(request(rewrite))).status,200);
  assert.equal((await run(request(rewrite))).status,429);
  assert.equal(calls,2);
  now+=3600000;
  assert.equal((await run(request(rewrite))).status,200);
});
test("001 model timeout aborts in-flight local stub and returns 504",async()=>{
  const keepAlive=setTimeout(()=>{},1000);
  let aborted=false;
  const run=createNarrator(({signal})=>new Promise((resolve,reject)=>signal.addEventListener("abort",()=>{
    aborted=true;reject(signal.reason)
  })),async()=>world,()=>true,{timeout:15});
  try {
    assert.equal((await run(request(rewrite))).status,504);
    assert.equal(aborted,true);
  } finally {clearTimeout(keepAlive)}
});
test("003 reversed responses ignore canceled jobs and preserve untouched upstream",async()=>{
  const jobs=new Pending(), received=[];
  const start=(idx,label)=>{
    const token=jobs.start(idx);
    let done;
    const promise=new Promise(resolve=>{done=resolve}).then(()=>{if(token.current())received.push(label)});
    return {done,promise,signal:token.signal};
  };
  const upstream=start(0,"upstream"),stale=start(2,"stale"),review=start("finale","stale review");
  jobs.invalidate(2);
  const latest=start(2,"new");
  for(const item of [latest,stale,review,upstream]){item.done();await item.promise}
  assert.deepEqual(received,["new","upstream"]);
  assert.ok(stale.signal.aborted&&review.signal.aborted);
});
test("003 undo, clear, invalid old data, upstream lines and fallback to last valid snapshot",()=>{
  const version=worldVersion(world);
  const a=editStory(emptyStory(),0,"山");
  a.current.lines={0:"原桩",1:"过期",3:"过期"};
  a.current.report={summary:"旧版"};
  a.current.chat=[{role:"u",text:"问题"}];
  const b=editStory(a,1,"和解");
  assert.deepEqual(b.current.lines,{0:"原桩"});
  assert.equal(b.current.report,undefined);
  assert.deepEqual(undoStory(b),a);
  assert.deepEqual(editStory(b,0,"").current.lines,{});
  const raw=JSON.stringify({version,...b});
  assert.deepEqual(restoreStory(raw,version),b);
  assert.equal(restoreStory(raw,"other"),null);
  assert.equal(restoreStory("{",version),null);
  assert.deepEqual(restoreStory(JSON.stringify({version,...b,current:{chapter:99}}),version),a);
});
test("003 malformed model reviews cannot become a report; local summary distinguishes original",()=>{
  for (const content of ["{}",'{"summary":8}','{"summary":"ok","themes":42}','{"summary":"ok","why":{}}'])assert.equal(parseReport(content),null);
  const base=simTrajectory(world,world.dims,{});
  assert.match(localReport(world,base,base,{}).summary,/原线/);
});
test("004 normalize 201 legacy feedback rows client-side without mutating them",()=>{
  const data=Array.from({length:201},(_,i)=>({text:String(i),score:i%2?-1:7.8,_t:i}));
  const latest=displayFeedback(data);
  assert.equal(latest.length,12);
  assert.equal(latest[0].text,"200");
  assert.ok(latest.every(d=>d.score===0));
  assert.equal(data[0].score,7.8);
});
test("002 all relation-graph interventions fit the input contract without losing people",()=>{
  const {gambitToGod, GAMBIT_ACTIONS} = require("../lib/sim.ts");
  const {validChoices} = require("../lib/input.ts");
  const people=world.agents.filter(a=>a.id!=="nietzsche");
  const choices=Object.fromEntries(people.map((a,i)=>[a.id,GAMBIT_ACTIONS[i%3]]));
  const line=gambitToGod(world,choices);
  assert.ok(validChoices({0:line}));
  assert.ok(people.every(p=>line.includes(p.name)));
});
test("005 invalid world dimensions, references and nested content cannot reach React",()=>{
  const {validateWorld}=require("../lib/world.ts");
  for (const corrupt of [w=>w.dims.pop(),w=>w.chronology[0].actors.push("unknown"),w=>w.agents[0].bio={},w=>w.sim.effects=null]){
    const w=structuredClone(world);corrupt(w);
    assert.throws(()=>validateWorld(w));
  }
});
