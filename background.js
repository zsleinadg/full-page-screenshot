const jobs = new Map();
const panels = new Map();
const results = new Map();
const previewURL = chrome.runtime.getURL("capture.html?");
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: "fullPage", title: "Capturar página inteira", contexts: ["page"]
  }));
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "fullPage") start(tab);
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "progress" || port.sender.url !== chrome.runtime.getURL("popup.html")) return;
  let closed = false;
  port.onDisconnect.addListener(() => {
    closed = true;
    for (const [id,p] of panels) if (p === port) panels.delete(id);
  });
  chrome.tabs.query({active:true,lastFocusedWindow:true}).then(([tab]) => {
    if (!tab || closed) return;
    panels.set(tab.id,port);
    if (jobs.has(tab.id)) report(tab.id,jobs.get(tab.id).progress);
    else start(tab);
  });
});

function report(tabId,data) {
  if (!data) return;
  const job = jobs.get(tabId);
  if (job) job.progress = data;
  try { panels.get(tabId)?.postMessage(data); } catch { panels.delete(tabId); }
  const text = data.total ? Math.round(data.done*100/data.total)+"%" : "";
  chrome.action.setBadgeText({tabId,text}).catch(()=>{});
}

// Only the extension preview holding the random session URL can pull frames.
// Consume one PNG per message and release it immediately.
chrome.runtime.onMessage.addListener((msg,sender,reply) => {
  if (!msg.token || sender.url !== previewURL + msg.token) return;
  const result = results.get(msg.token);
  if (!result) return reply({error:"Sessão expirada. Inicie uma nova captura."});
  if (msg.finish || result.error) {
    results.delete(msg.token);
    reply({error:result.error});
    return;
  }
  const frame = result.frames.shift();
  reply({frame,remaining:result.frames.length,d:result.d});
  if (!result.frames.length) results.delete(msg.token);
});

function bounded(promise, stage, ms=8000) {
  let timer;
  const limit = new Promise((_,reject)=>{
    timer = setTimeout(()=>reject(Error("Tempo esgotado ao " + stage + ".")),ms);
  });
  return Promise.race([promise,limit]).finally(()=>clearTimeout(timer));
}
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const interrupted = "Captura interrompida. Mantenha a aba original ativa.";
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
  for (const [id,job] of jobs) {
    if (job.windowId === windowId && id !== tabId) job.changed = true;
  }
});

async function start(tab) {
  if (!tab || jobs.has(tab.id)) return;
  const {id:tabId,windowId} = tab;
  const token = crypto.randomUUID();
  const job = {windowId,changed:false};
  jobs.set(tabId,job);
  let result;
  try {
    result = await capture(tab,token,job);
  } catch (error) {
    result = {error:error.message};
    report(tabId,result);
  } finally {
    jobs.delete(tabId);
    chrome.action.setBadgeText({tabId,text:""}).catch(()=>{});
  }
  results.set(token,result);
  setTimeout(()=>results.delete(token),60000);
  try {
    await chrome.tabs.create({windowId,active:!job.changed,url:previewURL+token});
  } catch {
    results.delete(token);
    report(tabId,{error:"Não foi possível abrir a prévia."});
  }
}

function offsets(distance,step) {
  const list = [];
  for (let i=0;i<distance;i+=step) list.push(i);
  list.push(distance);
  return list;
}

async function capture(tab,token,job) {
  const {id:tabId,windowId} = tab;
  if (!/^https?:/.test(tab.url || "")) throw Error("Abra uma página HTTP ou HTTPS comum.");
  const check = async () => {
    const current = await bounded(chrome.tabs.get(tabId),"verificar a aba");
    if (job.changed || !current.active || current.windowId !== windowId) throw Error(interrupted);
  };
  async function step(op,x,y) {
    const data = await bounded(chrome.tabs.sendMessage(tabId,{token,op,x,y},{frameId:0}),
      op === "move" ? "rolar a página" : "consultar a página",op==="end" ? 1200 : 5000);
    if (!data) throw Error("A página mudou. Reinicie a captura.");
    return data;
  }
  await check();
  await bounded(chrome.scripting.executeScript({target:{tabId},files:["page.js"]}),"preparar a página");
  try {
    const d = await step("begin");
    const stride = d.h > 400 ? d.h-200 : d.h;
    const total = (Math.ceil((d.height-d.h)/stride)+1)*Math.ceil(d.width/d.w);
    if (!Number.isFinite(total) || total>180 || !stride || !d.w) throw Error("Página muito extensa ou sem área visível.");
    const frames = [];
    let nextShot = 0, bytes = 0;
    report(tabId,{done:0,total});
    for (const top of offsets(d.height-d.h,stride)) {
      const y = d.height-d.h-top;
      for (const left of offsets(d.width-d.w,d.w)) {
        const x = d.rtl ? left+d.w-d.width : left;
        await step("move",x,y);
        await wait(Math.max(300,nextShot-Date.now()));
        let url;
        for (let attempt=0;attempt<2;attempt++) {
          await check();
          nextShot = Date.now()+520;
          try {
            url = await bounded(chrome.tabs.captureVisibleTab(windowId,{format:"png"}),"capturar o trecho "+(frames.length+1));
            if (url) break;
          } catch (e) {
            if (attempt || /Tempo esgotado|permission/i.test(e.message)) throw e;
          }
          await wait(650);
        }
        if (!url) throw Error("O navegador não retornou a imagem.");
        await check();
        const m = await step("read");
        if (m.w!==d.w || m.h!==d.h || m.dpr!==d.dpr || Math.abs(m.x-x)>1 || Math.abs(m.y-y)>1)
          throw Error("A página mudou de tamanho ou impediu a rolagem.");
        bytes += url.length;
        if (bytes>160000000 || url.length>60000000) throw Error("Captura grande demais. Reduza o zoom.");
        frames.push({left,y,url});
        report(tabId,{done:frames.length,total});
      }
    }
    return {d,frames};
  } finally {
    await step("end").catch(()=>{});
  }
}
