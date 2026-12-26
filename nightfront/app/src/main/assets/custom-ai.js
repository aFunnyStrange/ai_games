(() => {
  "use strict";
  const pending=new Map();
  let seq=0;
  function local(host){
    if(typeof host!=="string")return false;
    const parts=host.split(".");
    if(parts.length!==4 || !parts.every(n=>/^(0|[1-9]\d{0,2})$/.test(n)&&+n<=255))return false;
    const [a,b]=parts.map(Number);
    return a===127 || a===10 || (a===192&&b===168) || (a===172&&b>=16&&b<=31) || (a===169&&b===254);
  }
  globalThis.policyReply=(id,text)=>pending.get(id)?.(text);
  async function query(host,x=Array(Commander.inputs).fill(0)){
    if(!local(host) || !Commander.vector(x,Commander.inputs))throw Error("Invalid LAN query");
    const id=++seq, native=globalThis.Room?.policy;
    let timer,data;
    try{
      if(native){
        const text=await new Promise((resolve,reject)=>{
          pending.set(id,resolve);
          timer=setTimeout(()=>reject(Error("No response")),3500);
          Room.policy(id,host,JSON.stringify(x));
        });
        data=JSON.parse(text);
      }else{
        const control=new AbortController();
        timer=setTimeout(()=>control.abort(),3500);
        const r=await fetch("http://"+host+":8765/v1/policy",{method:"POST",credentials:"omit",redirect:"error",
          headers:{"Content-Type":"application/json"},body:JSON.stringify({x}),signal:control.signal});
        if(!r.ok || !(Number(r.headers.get("Content-Length"))<=4096))throw Error("Service unavailable");
        data=await r.json();
      }
    }finally{clearTimeout(timer);pending.delete(id);}
    if(data?.format!==ScoutModel.format || typeof data.name!=="string" || !/^[\w.-]{1,32}$/.test(data.name) ||
       !Commander.vector(data.scores,Commander.outputs))throw Error("Invalid policy");
    return data;
  }
  function attach(s,host="",name=ScoutModel.name){
    s.customAI=(host?"LAN · ":"AI · ")+name;
    return {host,name,clock:{},next:0};
  }
  function tick(s,bot,failed){
    if(s.winner!==null || bot.busy)return;
    // Async replies belong to one match. Only execute on an unpaused game frame.
    if(bot.error){
      bot.host="";
      s.customAI="LAN → "+ScoutModel.name;
      bot.error=false;
      failed();
    }
    if(bot.scores){
      Commander.turn(s,1,bot.clock,()=>bot.scores);
      bot.scores=null;
      return;
    }
    if(s.time<bot.next)return;
    bot.next=s.time+1;
    if(!bot.host)return Commander.turn(s,1,bot.clock,x=>Commander.infer(ScoutModel,x));
    bot.busy=true;
    query(bot.host,Commander.observe(Sim.playerView(s,1),1).x).then(reply=>{
      if(reply.name!==bot.name)throw Error("Model changed");
      bot.scores=reply.scores;
    }).catch(()=>bot.error=true).finally(()=>bot.busy=false);
  }
  globalThis.CustomAI={local,query,attach,tick};
})();
