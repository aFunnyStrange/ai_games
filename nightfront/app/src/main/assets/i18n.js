// Match reports, orders and the wire protocol keep their original identifiers.
// Localize text nodes only, including the fragments inserted by HUD updates.
globalThis.NightfrontEN=Object.create(null);
globalThis.NightfrontRules=[];
globalThis.Locale=(()=>{
  const english=localStorage.getItem("nightfront.language")==="en";
  const han=/[\u3400-\u9fff]/;
  let phrases;
  const cache=new Map();
  function text(value) {
    if(!english || !value || !han.test(value))return value;
    if(cache.has(value))return cache.get(value);
    const key=value.trim();
    let translated=NightfrontEN[key];
    if(!translated){
      translated=key;
      for(const [pattern,to] of NightfrontRules)translated=translated.replace(pattern,to);
      translated=translated.replace(phrases,k=>NightfrontEN[k])
        .replace(/，/g,", ").replace(/。/g,".").replace(/[「」]/g,'"').replace(/、/g,", ");
    }
    const result=value.replace(key,()=>translated);
    if(cache.size>=1200)cache.clear();
    cache.set(value,result);
    return result;
  }
  const attrs=["aria-label","title","data-hotkey"];
  function attribute(node,key) {
    const src=node.getAttribute(key),dst=text(src);
    if(src!==dst)node.setAttribute(key,dst);
  }
  function translate(node) {
    if(node.nodeType===3) {
      // The HTML parser can append a script's text in a later mutation.
      // In the standalone build its exact bytes are covered by the CSP.
      if(node.parentElement?.closest("script,style"))return;
      const result=text(node.data);
      if(result!==node.data)node.data=result;
    } else if(node.nodeType===1 && !["SCRIPT","STYLE"].includes(node.tagName)) {
      for(const key of attrs)attribute(node,key);
      for(const child of node.childNodes)translate(child);
    }
  }
  function start(){
    const lang=document.querySelector("#language");
    if(!english)return;
    document.documentElement.lang="en";
    phrases=new RegExp(Object.keys(NightfrontEN).sort((a,b)=>b.length-a.length)
      .map(k=>k.replace(/[.*+?^${}()[\]\\]/g,"\\$&")).join("|"),"g");
    document.title="Nightfront";
    const brand=document.querySelector(".wordmark");
    if(brand)for(const child of brand.childNodes){
      if(child.nodeType===3 && child.data.includes("NIGHTFRONT"))child.data=" FIELD COMMAND ";
    }
    translate(document.body);
    lang.textContent="中文";
    lang.setAttribute("aria-label","Switch to Chinese");
    new MutationObserver(changes=>{
      for(const change of changes) {
        if(change.type==="attributes")attribute(change.target,change.attributeName);
        else if(change.type==="characterData")translate(change.target);
        else for(const child of change.addedNodes)translate(child);
      }
    }).observe(document.body,{childList:true,subtree:true,characterData:true,attributeFilter:attrs});
  }
  function toggle(){
    localStorage.setItem("nightfront.language",english?"zh":"en");
    location.reload();
  }
  return {text,english,start,toggle};
})();
