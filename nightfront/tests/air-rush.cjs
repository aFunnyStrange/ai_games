// Three live opening budgets. No free units, extra gold or time acceleration.
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const sim = globalThis.Sim;
function run(plan, defense, seconds=180) {
  const s = sim.create({ ai:defense==="nightmare", difficulty:4, seed:97 });
  const sites = plan==="rush" ? [] : ["mine","mine","factory","mine","mine"];
  const extra = defense==="barrage" ? ["sam","flakTower"] : [];
  const buy = (side,id,edge) => {
    const position = edge && sim.previewSite(s,side,id,edge);
    return !sim.command(s,side,{ type:"buy",id,position });
  };
  let built=0, peak=0, first=0;
  while (s.time<seconds && s.winner===null) {
    if (extra.length && buy(1,extra[0],sim.BUILD_MAX-80)) extra.shift();
    if (sites.length) {
      if (buy(0,sites[0],sim.BUILD_MIN)) sites.shift();
    } else {
      if (buy(0,"bomber") || (plan==="escort" && buy(0,"fighter"))) built++;
      const ready = s.units.filter(u=>!u.side && u.holding && sim.catalog[u.id].flyby).map(u=>u.uid);
      if (ready.length && (plan!=="escort" || ready.length>=4)) sim.command(s,0,{type:"attack",ids:ready});
    }
    sim.step(s,.5);
    if (!first && s.teams[1].line>1) first=Math.round(s.time);
    peak=Math.max(peak,s.units.filter(u=>!u.side && sim.catalog[u.id].flyby).length);
  }
  const remaining=s.units.filter(u=>u.side && u.line===1).reduce((total,u)=>total+u.hp,0);
  return { plan, defense, built, peak, remaining, first, line:s.teams[1].line, base:s.teams[1].hp };
}
if (require.main===module) {
  for (const defense of ["idle","barrage","nightmare"])
    for (const plan of ["rush","economy","escort"]) console.log(JSON.stringify(run(plan,defense,Number(process.argv[2])||180)));
}
module.exports=run;
