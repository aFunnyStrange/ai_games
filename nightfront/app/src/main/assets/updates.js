// Only the fixed public games release can supply a download. Never execute
// remote HTML or follow links supplied by the release body.
window.Updates=(()=>{
  "use strict";
  const releases="https://github.com/aFunnyStrange/ai_games/releases";
  const api="https://api.github.com/repos/aFunnyStrange/ai_games/releases/tags/games";
  const native=typeof window.Room?.checkRelease==="function";
  const extension=native?"apk":window.WebPeer?"html":"zip";
  const prefix=native?"nightfront_v":"nightfront_pc_v";
  const file=v=>prefix+v+"."+extension;
  const valid=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
  function newer(v,current){
    const a=v.split("."),b=current.split(".");
    for(let i=0;i<3;i++)if(+a[i]!==+b[i])return +a[i]>+b[i];
    return false;
  }
  function latest(names){
    let best;
    for(const name of names){
      if(typeof name!=="string")continue;
      const version=name.slice(prefix.length,-extension.length-1);
      if(valid.test(version) && name===file(version) && (!best || newer(version,best)))best=version;
    }
    return best;
  }
  let checked=false,assetSize=0,active=null;
  const platform=native?"apk":extension;
  function cancel(){
    if(!active)return;
    active.abort();
    active=null;
    delete window.nightfrontProgress;
    if(native)Room.cancelUpdate();
  }
  async function download(version,report){
    if(!valid.test(version))return;
    if(platform==="html"){
      const link=document.createElement("a");
      link.href=releases+"/download/games/"+file(version);
      link.download=file(version);
      link.rel="noreferrer";
      link.click();
      return;
    }
    cancel();
    const job=active=new AbortController();
    const emit=(...args)=>{if(active===job)report(...args);};
    try{
      if(native){
        window.nightfrontProgress=emit;
        Room.downloadUpdate(version);
        return;
      }
      const response=await fetch("/update",{method:"POST",mode:"same-origin",signal:job.signal,
        headers:{"X-Nightfront-Update":version}});
      if(!response.ok)throw Error("update");
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let buffer="";
      for(;;){
        const {done,value}=await reader.read();
        if(done)throw Error("incomplete");
        buffer+=decoder.decode(value,{stream:true});
        const lines=buffer.split("\n");
        buffer=lines.pop();
        for(const line of lines){
          const event=JSON.parse(line);
          emit(...event);
          if(["staged","failed","invalid"].includes(event[0]))return;
        }
      }
    }catch(error){
      if(!job.signal.aborted){console.warn("[NF] download failed",error.name);emit("failed");}
    }
  }
  async function check(current,notify){
    if(checked || !valid.test(current))return;
    checked=true;
    const done=v=>{
      if(valid.test(v) && newer(v,current))notify(v,assetSize);
    };
    if(native){
      window.nightfrontRelease=(v,size)=>{delete window.nightfrontRelease;assetSize=Number(size)||0;done(v);};
      try{Room.checkRelease();}
      catch{delete window.nightfrontRelease;console.warn("[NF] update check unavailable");}
      return;
    }
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),6000);
    try{
      const response=await fetch(api,{signal:controller.signal,credentials:"omit",
        cache:"no-store",referrerPolicy:"no-referrer",redirect:"error"});
      if(!response.ok)throw Error("HTTP "+response.status);
      const release=await response.json();
      if(release.tag_name!=="games" || !Array.isArray(release.assets))throw Error("release");
      const v=latest(release.assets.map(a=>a.name));
      if(!v)throw Error("asset");
      assetSize=release.assets.find(a=>a.name===file(v)).size||0;
      done(v);
    }catch(err){
      console.warn("[NF] update check skipped",err.name);
    }finally{clearTimeout(timer);}
  }
  function open(version=""){
    if(version && !valid.test(version))return;
    if(native)return Room.openRelease(version);
    const path=version?"/download/games/"+file(version):"/tag/games";
    window.open(releases+path,"_blank","noopener,noreferrer");
  }
  return {check,open,platform,download,cancel};
})();
