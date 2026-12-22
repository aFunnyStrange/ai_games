const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const load = (env,name)=>vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets",name),"utf8"),env,{filename:name});

function boot(saved){
  let change, reloads=0;
  const lang={setAttribute(){}};
  const document={documentElement:{lang:"zh-CN"},body:{},querySelector:q=>q==="#language"?lang:null};
  const env=vm.createContext({document,localStorage:{
    getItem:key=>saved[key],setItem:(key,value)=>saved[key]=value
  },location:{reload(){reloads++}},MutationObserver:class{
    constructor(cb){change=cb;}
    observe(){}
  }});
  load(env,"tactics.js");
  load(env,"sim.js");
  for(const suffix of ["","-units","-review","-help","-desktop","-ui"])load(env,"i18n"+suffix+".js");
  return {env,change,lang,reloads:()=>reloads};
}

test("language toggles persist without changing gameplay names and stats",()=>{
  const saved={};
  const start=boot(saved);
  assert.equal(start.env.Locale.text("人机对战"),"人机对战");
  start.env.Locale.toggle();
  assert.equal(start.reloads(),1);
  const {env,lang}=boot(saved);
  load(env,"tutorial.js");
  for(const step of env.Tutorial.steps){
    for(const item of [step.title,step.action,step.tip,...(step.cues||[])])assert.doesNotMatch(env.Locale.text(item),/[\u3400-\u9fff]/,item);
  }
  assert.equal(env.document.documentElement.lang,"en");
  assert.equal(lang.textContent,"中文");
  assert.equal(env.Locale.text("人机对战"),"Vs AI");
  for(const def of [...Object.values(env.Sim.catalog),...env.Sim.difficulties,...Object.values(env.Tactics.skills),...Object.values(env.Tactics.supplies)]){
    for(const text of [def.name,def.desc,def.counter,def.hint].filter(Boolean)){
      assert.doesNotMatch(env.Locale.text(text),/[\u3400-\u9fff]/,text);
    }
  }
  assert.equal(env.Sim.catalog.ram.name,"自爆战车");
  const {seconds,radius}=env.Sim.ESCORT;
  assert.match(env.Locale.text("坦克向固定塔开火后 "+seconds+" 秒内，距坦克 "+radius+" 以内冲锋可获掩护"),/^Charge within \d+ of a tank/);
  assert.equal(env.Locale.text("前四发 0 / 0.16 / 2.45 / 2.61秒"),"First four 0 / 0.16 / 2.45 / 2.61s");
  env.Locale.toggle();
  assert.equal(boot(saved).env.Locale.english,false);
});

test("standalone inline scripts keep their exact bytes when the HTML parser adds text after localization starts",()=>{
  const {change}=boot({"nightfront.language":"en"});
  const script={nodeType:3,data:'const on="主力出击";',parentElement:{closest:q=>q.includes("script")}};
  const label={nodeType:3,data:"主力出击"};
  change([{type:"childList",addedNodes:[script,label]}]);
  assert.equal(script.data,'const on="主力出击";');
  assert.equal(label.data,"Main Push");
});
