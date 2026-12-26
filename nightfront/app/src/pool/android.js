// The frozen classic policy uses its own per-match clock. A state may
// still switch to a custom opponent before the first simulation tick.
Commander.validate({...model,format:"nightfront-1"});
const clocks=new WeakMap();
globalThis.NightmarePool={
  available:s=>!!s.ai && s.difficulty===4 && !s.customAI && !s.sandbox &&
    !s.range && !s.relay && !s.variant && s.attacker===undefined,
  turn(s){
    let clock=clocks.get(s);
    if(!clock){
      clock={};
      clocks.set(s,clock);
      s.customAI="AI · "+model.name;
    }
    field.turn(s,1,clock,model);
    if(!s.tick)globalThis.Diagnostics?.snapshot("Pool-2");
  },
  active:s=>clocks.has(s)
};
