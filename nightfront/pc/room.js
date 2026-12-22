(() => {
  "use strict";
  let current = null;

  function post(tab,action,channel,body="",request) {
    const headers={"X-Nightfront-Room":tab.id};
    if (channel) headers["X-Nightfront-Channel"]=channel;
    if (request) headers["X-Nightfront-Request"]=request;
    const closing = action === "end";
    return fetch("/"+action, {
      method:"POST", body, mode:"same-origin", headers,
      keepalive:closing, signal:closing ? undefined : tab.controller.signal
    });
  }

  function shutdown() {
    if (!current) return;
    const tab = current;
    current = null;
    tab.controller.abort();
    post(tab,"end").catch(()=>{});
  }

  function failed(tab, reason = "本机连接中断，请确认 PC 启动窗口仍在运行") {
    if (tab !== current) return;
    shutdown();
    if (tab.mcp) window.mcpEvent("error","");
    if (tab.game) window.lanEvent("closed",reason);
  }

  async function read(tab,res) {
    try {
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let line = "";
      while (tab === current) {
        const {done,value} = await reader.read();
        if (done) break;
        const records = (line+value).split("\n");
        line = records.pop();
        for (const record of records) {
          if (tab !== current) return;
          if (!record) continue;
          const [id,type,...args] = JSON.parse(record);
          if (id === tab.game) {
            if (type === "closed" || type === "error") stop("game");
            window.lanEvent(type,...args);
          } else if (id === tab.mcp) {
            if (type === "error") stop("mcp");
            window.mcpEvent(type,...args);
          }
        }
      }
      failed(tab);
    } catch {
      failed(tab);
    }
  }

  // One event stream per active tab. All short requests share a FIFO so
  // opening, replacing and closing channels cannot race each other.
  function queue(tab,action,id,body,request) {
    if (tab.pending >= 64) return failed(tab,"传输拥堵，请重新连接");
    tab.pending++;
    tab.tail = tab.tail.then(async()=>{
      if (tab !== current) return;
      const res = await post(tab,action,id,body,request);
      tab.pending--;
      if (tab !== current) return;
      if (res.status === 413) {
        if (id === tab.game) {
          stop("game");
          window.lanEvent("closed","战局数据过大，连接已断开");
        } else if (id === tab.mcp) {
          stop("mcp");
          window.mcpEvent("error","");
        }
        return;
      }
      if (!res.ok) return failed(tab);
      if (action === "events") read(tab,res);
    }).catch(()=>failed(tab));
  }

  function start(kind,action,address) {
    if (!current) {
      current = {id:crypto.randomUUID(),controller:new AbortController(),tail:Promise.resolve(),pending:0};
      queue(current,"events");
    }
    current[kind] = crypto.randomUUID();
    queue(current,action,current[kind],address);
  }

  function stop(kind) {
    if (!current?.[kind]) return;
    const id = current[kind];
    current[kind] = null;
    if (!current.mcp && !current.game) return shutdown();
    queue(current,"close",id);
  }

  window.Room = Object.freeze({
    desktop:true, host:()=>start("game","host"), join:ip=>start("game","join",ip),
    send(text) { if (current?.game && text) queue(current,"send",current.game,text); },
    close:()=>stop("game"), exitGame:shutdown,
    mcpOpen() { if (!current?.mcp) start("mcp","mcp-open"); },
    mcpReply(id,json) {
      if (current?.mcp && typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) && typeof json === "string")
        queue(current,"mcp-reply",current.mcp,json,id);
    },
    mcpClose:()=>stop("mcp")
  });
  window.addEventListener("pagehide",shutdown);
})();
