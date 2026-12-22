(() => {
  "use strict";
  let current = null;

  function post(room, action, body = "") {
    const closing = action === "close";
    return fetch("/"+action, {
      method:"POST", body, mode:"same-origin",
      headers:{"X-Nightfront-Room":room.id},
      keepalive:closing, signal:closing ? undefined : room.controller.signal
    });
  }

  function close() {
    if (!current) return;
    const room = current;
    current = null;
    room.controller.abort();
    post(room,"close").catch(()=>{});
  }

  function failed(room, reason = "本机连接中断，请确认 PC 启动窗口仍在运行") {
    if (room !== current) return;
    close();
    window.lanEvent("closed",reason);
  }

  async function start(action, address) {
    close();
    const room = current = {id:crypto.randomUUID(), controller:new AbortController(), pending:[]};
    try {
      const res = await post(room,action,address);
      if (!res.ok) return failed(room);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let line = "";
      while (room === current) {
        const {done,value} = await reader.read();
        if (done) break;
        const records = (line+value).split("\n");
        line = records.pop();
        for (const record of records) {
          if (room !== current) return;
          const [type,data] = JSON.parse(record);
          window.lanEvent(type,data);
        }
      }
      failed(room);
    } catch {
      failed(room);
    }
  }

  // Serialize requests: concurrent fetches over separate HTTP connections
  // are otherwise free to deliver a later order before an earlier one.
  async function send(text) {
    const room = current;
    if (!room || !text) return;
    if (room.pending.length >= 32) return failed(room,"传输拥堵，请重新连接");
    if (room.pending.push(text) > 1) return;
    try {
      while (room === current && room.pending.length) {
        const res = await post(room,"send",room.pending[0]);
        if (res.status === 413) return failed(room,"战局数据过大，连接已断开");
        if (!res.ok) return failed(room);
        room.pending.shift();
      }
    } catch {
      failed(room);
    }
  }

  window.Room = Object.freeze({desktop:true, host:()=>start("host"), join:ip=>start("join",ip),
    send, close, exitGame:close});
  window.addEventListener("pagehide",close);
})();
