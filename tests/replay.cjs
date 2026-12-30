const {world} = require("./load.cjs");
const {simTrajectory} = require("../lib/sim.ts");
const {READER_SEED,BRANCHES} = require("../lib/world.ts");
const {worldVersion} = require("../lib/session.ts");
const {branchProse,chapterProse} = require("../lib/prose.ts");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const out = process.argv[2];
if (!out) throw new Error("Specify an evidence folder");
const base = simTrajectory(world,world.dims,{});
for(const [name,choices] of [["原线",{}],["静养",{0:BRANCHES[0][0].v}]]){
  const trajectory=simTrajectory(world,world.dims,choices);
  const record={source:"本地规则，无模型",version:worldVersion(world),seed:READER_SEED,initial:world.base,choices,
    frames:trajectory.map((f,i)=>({
      chapter:i+1,label:world.chronology[i].label,
      direct:f.godDeltas,actors:f.res.actorDeltas,state:f.state,
      difference:Object.fromEntries(world.dims.map(({k})=>[k,+(f.state[k]-base[i].state[k]).toFixed(5)])),
      prose:chapterProse(world,i,f.res),
      branch:f.god||Object.keys(choices).length?branchProse(world,f,base[i]):null,
    }))};
  const file=path.join(out,name+".json");
  if(process.argv.includes("--write"))fs.writeFileSync(file,JSON.stringify(record,null,2)+"\n");
  assert.deepEqual(JSON.parse(fs.readFileSync(file,"utf8")),record);
  console.log(name,"12 frames × 8 dimensions matched, prose identical");
}
const baseline=path.join(out,"baseline-states.json");
if(fs.existsSync(baseline)){
  assert.deepEqual(base.map(f=>f.state),JSON.parse(fs.readFileSync(baseline)));
  console.log("All 96 pre-change original state values retained");
}
