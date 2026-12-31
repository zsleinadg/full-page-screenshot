const { chromium } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"fps-"));
async function run() {
  for (const f of fs.readdirSync(".").filter(f=>/\.(js|html|png|json)$/.test(f)))
    fs.copyFileSync(f,path.join(dir,f));
  const context = await chromium.launchPersistentContext("",{
    executablePath:process.env.FPS_BROWSER,channel:"chromium",headless:true,timeout:15000,viewport:null,
    args:["--window-size=760,537","--enable-unsafe-extension-debugging","--disable-extensions-except="+dir,"--load-extension="+dir]
  });
  try {
    context.setDefaultTimeout(22000);
    const worker = context.serviceWorkers().find(w=>w.url().endsWith("/background.js")) || await context.waitForEvent("serviceworker",w=>w.url().endsWith("/background.js"));
    assert.ok(await worker.evaluate(()=>chrome.runtime.onConnect.hasListeners()));
    const source = await context.newPage();
    await source.bringToFront();
    await source.route("**/*",r=>r.fulfill({contentType:"text/html",
      body:fs.readFileSync("store/demo.html","utf8")}));
    await source.goto("http://127.0.0.1/");
    console.log(await source.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio,navigator.userAgent]));
    await source.evaluate(()=>scrollTo({top:120,behavior:"instant"}));
    async function startJob(){
      await worker.evaluate(async()=>{while(jobs.size) await new Promise(r=>setTimeout(r,50));});
      await source.waitForFunction(()=>!document.hidden);
      await source.waitForTimeout(400);
      const ready = context.waitForEvent("page", p=>p.url().includes('capture.html'));
      ready.catch(()=>{});


      const browserSession = await context.browser().newBrowserCDPSession();
      const {targetInfos} = await browserSession.send("Target.getTargets",{filter:[{type:"tab"}]});
      const targetInfo = targetInfos.find(t=>t.url.startsWith("http://127."));
      await browserSession.send("Extensions.triggerAction",{id:new URL(worker.url()).hostname,targetId:targetInfo.targetId});
      const page = await ready.catch(async e=>{
        console.log(await worker.evaluate(()=>[jobs.size,panels.size,results.size]));
        throw e;
      });

      page.on("pageerror",console.error);
      return page;
    }
    await worker.evaluate(()=>{
      globalThis.counts = [];
      const original = report;
      report = (id,data)=>{
        if (data?.total && panels.size) counts.push(data.done);
        original(id,data);
      };
    });

    const result = await startJob();
    await result.locator("canvas").waitFor();
    const counts = await worker.evaluate(()=>counts);
    console.log(counts);
    const download = result.waitForEvent("download");
    await result.click("#save");
    await (await download).saveAs("store/resultado.png");
    await result.setViewportSize({width:612,height:408});
    await result.screenshot({path:"store/02-previa.png"});
    await result.selectOption("#format","PDF");
    await result.evaluate(()=>scrollTo(0,345));
    await result.screenshot({path:"store/03-pdf.png"});
    await source.setViewportSize({width:612,height:408});
    await source.evaluate(()=>scrollTo(0,0));
    const panel=fs.readFileSync("popup.html","utf8").replace('<script src="popup.js"></script>',"");
    const script=fs.readFileSync("popup.js","utf8");
    await source.evaluate(({panel,script,counts})=>{
      const f=document.createElement("iframe");
      f.style.cssText="position:fixed;right:16px;top:16px;width:300px;border:0;box-shadow:0 8px 35px #1115;border-radius:6px";
      document.body.append(f);
      const doc=f.contentDocument;
      doc.open();doc.write(panel);doc.close();
      const done=counts[Math.ceil(counts.length/2)-1],total=counts.at(-1);
      const port={onMessage:{addListener:fn=>fn({done,total})},onDisconnect:{addListener:()=>{}}};
      new Function("chrome","document",script)({runtime:{connect:()=>port}},doc);
      f.style.height=doc.body.offsetHeight+"px";
    },{panel,script,counts});
    await source.waitForTimeout(300);
    await source.screenshot({path:"store/01-progresso.png"});
    const promo = await context.newPage();
    await promo.setViewportSize({width:300,height:188});
    await promo.goto(require("url").pathToFileURL(path.resolve("store/promo.html")).href);
    await promo.screenshot({path:"store/promo-pt.png"});
    await promo.locator("small").evaluate(el=>el.innerHTML="Capture full pages<br>as PNG, JPEG or PDF.");
    await promo.screenshot({path:"store/promo-en.png"});
  } finally {await context.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
