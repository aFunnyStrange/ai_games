// Persist short game-only snapshots through the local Android bridge.
// No player input, device identifiers, addresses or raw network messages.
(() => {
  "use strict";
  if (typeof window.Room?.diagnose!=="function") return;
  const pending=[];
  let context=null, nextSample=0, lastError=-Infinity, limited=false, nextWarning=0;
  const send=data=>{
    try { Room.diagnose(JSON.stringify(data).slice(0,1800)); }
    catch { /* A diagnostic failure must never interrupt the game. */ }
  };
  function snapshot(reason) {
    if(!context)return send({reason});
    const {s,side,mode}=context;
    const teams=s.teams.map((t,i)=>{
      const air={};
      let returning=0,active=0;
      for(const u of s.units) {
        if(u.side!==i || !u.y)continue;
        air[u.id]=(air[u.id]||0)+1;
        if(u.returning)returning++;
        else if(!u.holding)active++;
      }
      return {hp:t.hp,line:t.line,army:i===side || mode!=="guest"?Sim.armyCount(s,i):null,
        queue:t.queue.map(q=>q.id),air,returning,active};
    });
    send({reason,mode,side,second:Math.floor(s.time),winner:s.winner,teams,units:s.units.length,
      modifiers:mode==="solo"?s.modifiers:undefined,
      shots:s.shots?.length,wingDrones:s.wings?.length,events:s.events.length,recent:pending.splice(0)});
  }
  function recordError(message) {
    if(performance.now()-lastError<3000)return;
    lastError=performance.now();
    const text=String(message).replace(/(?:https?|file):\/\/\S*\//g,"")
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,"[address]").slice(0,1100);
    send({reason:"script_error",message:text});
    snapshot("exception");
  }
  addEventListener("error",event=>recordError(event.error?.stack || event.message || "asset load error"));
  addEventListener("unhandledrejection",event=>recordError(event.reason?.stack || event.reason));
  function start(s,side,mode) {
    context={s,side,mode};nextSample=15;nextWarning=0;limited=false;pending.length=0;
    snapshot("start");
  }
  function update(s) {
    if(!context)return;
    context.s=s;
    if(s.time>=nextSample) {
      nextSample=s.time+15;
      snapshot("progress");
    }
  }
  function order(action,error) {
    if(!context)return;
    const {s,side}=context;
    const record=Math.floor(s.time)+" "+action.type+(action.wave?" "+action.wave:"")+(action.id?" "+action.id:"")+(error?" rejected":"");
    if(pending[pending.length-1]!==record)pending.push(record);
    if(pending.length>12)pending.shift();
    const full=(!Sim.unlimitedArmy(s,side) && Sim.armyCount(s,side)>=Sim.MAX_ARMY) || !!error?.includes("兵力");
    if(full && (!limited || error && s.time>=nextWarning)) {
      nextWarning=s.time+15;
      snapshot(error?"capacity_rejected":"capacity_reached");
    } else if(action.type==="attack" && !error && s.time>=nextWarning) {
      nextWarning=s.time+5;
      snapshot("advance");
    }
    limited=full;
  }
  function end(reason) {
    if(context)snapshot(reason);
    context=null;
  }
  window.Diagnostics={start,order,update,end,snapshot};
  send({reason:"webview_loaded",width:innerWidth,height:innerHeight,ratio:devicePixelRatio});
})();
