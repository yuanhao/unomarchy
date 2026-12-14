// One outstanding RPC at a time. Never interpret PTY echo or replay as readiness.
export function matchResponse(line, id, type) {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message?.type !== "response" || message.command !== type || message.id !== id) return;
  if (message.success !== true) throw Error("Guest RPC failed for " + type);
  return message;
}

export function rpcSession(pty, timeout = 90000) {
  let text = "", pending, ended = false;
  const decoder = new TextDecoder();
  function finish() {
    ended = true;
    pending?.reject(Error("Guest terminal ended"));
  }
  pty.ended.catch(finish);
  pty.output.pipeTo(new WritableStream({
    write(chunk) {
      text += decoder.decode(chunk, { stream:true });
      if (text.length > 1024*1024) throw Error("Guest output too long");
      let newline;
      while ((newline = text.indexOf("\n")) >= 0) {
        const line = text.slice(0,newline);
        text = text.slice(newline+1);
        if (!pending) continue;
        try {
          const message = matchResponse(line,pending.id,pending.type);
          if (message) pending.resolve(message.data);
        } catch (e) { pending.reject(e); }
      }
    }
  })).then(finish,finish);
  return async function request(type, fields = {}) {
    if (pending || ended) throw Error("Guest session unavailable");
    const id = crypto.randomUUID();
    let timer;
    try {
      return await new Promise((resolve,reject) => {
        pending = { id,type,resolve,reject };
        timer = setTimeout(() => reject(Error("Guest RPC timeout for " + type)), timeout);
        pty.write(JSON.stringify({...fields,type,id}) + "\n").catch(reject);
      });
    } finally { clearTimeout(timer); pending = undefined; }
  };
}
