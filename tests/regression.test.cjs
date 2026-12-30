const { test, mock } = require("node:test");
const assert = require("node:assert/strict");
const { world, request } = require("./load.cjs");
const { simTrajectory, moodWord } = require("../lib/sim.ts");
const { loadWorld } = require("../lib/world.ts");
const run = (w, choice) => simTrajectory(w, w.dims, choice);

test("001 rejects arbitrary messages, model parameters and untrusted biographies", async () => {
  const twin = require("../app/api/twin/route.ts");
  const voice = require("../app/api/agent-voice/route.ts");
  assert.equal((await twin.POST(request({ messages: [{ role: "system", content: "fixture" }], params: { max_tokens: 9999 } }))).status, 400);
  assert.equal((await voice.POST(request({ agent: { name: "fixture" } }))).status, 400);
});
test("002 reader effect is independent of actor effects, including fallback", () => {
  const changed = structuredClone(world);
  changed.sim.effects.nietzsche = [{ thought: 20, health: -30 }];
  for (const word of ["山", "圆"]) {
    const direct = w => run(w, {0:word})[0].godDeltas;
    assert.deepEqual(direct(world),direct(changed));
  }
  assert.deepEqual(run(world,{0:"山"})[0].godDeltas, {freedom:8, solitude:2});
});
test("002 identical seed, zero intervention, original after clearing", () => {
  const original = run(world,{});
  assert.deepEqual(run(world,{0:"  "}),original);
  assert.ok(original.every(f=>Object.keys(f.godDeltas).length===0));
  const choices = {2:"和解"};
  const alternate = run(world,choices);
  assert.deepEqual(run(world,choices),alternate);
  assert.notDeepEqual(original[3],alternate[3]);
  assert.deepEqual(original.slice(0,2),alternate.slice(0,2));
  delete choices[2];
  assert.deepEqual(run(world,choices),original);
});
test("005 first 404, then incomplete data, then twelve chapters", async () => {
  const replies = [new Response("",{status:404}), Response.json({...world,chronology:undefined}), Response.json(world)];
  const stub = mock.method(global,"fetch",async()=>replies.shift());
  try {
    await assert.rejects(loadWorld());
    await assert.rejects(loadWorld());
    const valid = await loadWorld();
    assert.equal(valid.chronology.length,12);
    assert.equal(await loadWorld(),valid);
    assert.equal(stub.mock.callCount(),3);
  } finally {stub.mock.restore()}
});
test("006 distinct mood words, deterministic and neutral fallback",()=>{
  const w = structuredClone(world);
  const label = word => {
    w.sim.moodBank=Object.fromEntries(w.agents.map(a=>[a.id,[word]]));
    return moodWord(run(w,{})[0].res.worldMood);
  };
  assert.notEqual(label("灼热"),label("孤绝"));
  assert.equal(label("未知"),label("静水"));
  assert.deepEqual(run(world,{}),run(world,{}));
});
test("004 DB replacement rejects invalid scores and chapters before insert, lists latest 12",async()=>{
  const sql=[];
  const rows=Array.from({length:201},(_,i)=>({text:"合成 "+i,score:i===200?-8:3,chapter:2,role:"读者",_t:i}));
  const pool={query:async (q,params)=>{
    sql.push([q,params]);
    if(q.includes("COUNT"))return {rows:[{c:201}]};
    if(q.includes("SELECT"))return {rows:[...rows].sort((a,b)=>q.includes("DESC")?b._t-a._t:a._t-b._t).slice(0,Number(q.match(/LIMIT (\d+)/)[1]))};
    return {rows:[]};
  }};
  const id = require.resolve("../lib/db.ts");
  require.cache[id]={id,loaded:true,exports:{pool,getPool:()=>pool}};
  const api=require("../app/api/feedback/route.ts");
  for(const [score,chapter] of [[-1,1],[1.5,1],[6,1],[1,12],[0,-1],[1,2.5],["1",1]]){
    assert.equal((await api.POST(request({text:"合成",score,chapter}))).status,400);
  }
  assert.equal(sql.length,0);
  for(const [score,chapter] of [[0,0],[5,11]]){
    assert.equal((await api.POST(request({text:"合成",score,chapter}))).status,200);
  }
  assert.equal(sql.length,2);
  const data = await (await api.GET()).json();
  assert.equal(data.length,12);
  assert.deepEqual(data.map(d=>d.text),rows.slice(-12).reverse().map(d=>d.text));
  assert.equal(data[0].score,0);
  pool.query=async()=>{throw new Error("isolated DB failure")};
  assert.equal((await api.POST(request({text:"合成",score:4,chapter:1}))).status,500);
  assert.equal((await api.GET()).status,500);
});
test("002 rest preset distinguishes taking a break from continued writing",()=>{
  const choices=require("../lib/world.ts").BRANCHES[0];
  const [rest,work]=choices.map(b=>run(world,{0:b.v})[0].godDeltas);
  assert.ok((rest.health||0)>0 && (rest.thought||0)<work.thought);
  assert.ok(work.health<0);
});
