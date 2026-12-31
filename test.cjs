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
    args:["--window-size=900,650","--enable-unsafe-extension-debugging","--disable-extensions-except="+dir,"--load-extension="+dir]
  });
  try {
    context.setDefaultTimeout(22000);
    const worker = context.serviceWorkers().find(w=>w.url().endsWith("/background.js")) || await context.waitForEvent("serviceworker",w=>w.url().endsWith("/background.js"));
    assert.ok(await worker.evaluate(()=>chrome.runtime.onConnect.hasListeners()));
    const source = await context.newPage();
    await source.bringToFront();
    await source.route("**/*",r=>r.fulfill({contentType:"text/html",
      body:'<!doctype html><style>body{margin:0;width:1100px;height:1520px;background:linear-gradient(red,blue);scroll-behavior:smooth}</style>'}));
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
    const startTime = Date.now();
    const result = await startJob();
    await result.waitForFunction(()=>!document.querySelector("section").hidden ||
      !/^(Montando|Preparando|Capturando)/.test(document.querySelector("p").textContent));
    console.log(await result.locator("p").innerText(), Date.now()-startTime,"ms");
    const [w,h] = await source.evaluate(()=>[innerWidth,innerHeight]);
    const stride = h>400 ? h-200 : h;
    const total = Math.ceil(1100/w)*(1+Math.ceil((1520-h)/stride));
    assert.deepEqual(await worker.evaluate(()=>counts),Array.from({length:total+1},(_,i)=>i));
    assert.deepEqual(await result.locator("canvas").evaluate(c=>{
      const ctx = c.getContext("2d");
      return [c.width,c.height,...[0,649,650,1299,1519].map(y=>ctx.getImageData(1099,y,1,1).data[2])];
    }),[1100,1520,0,109,109,218,255]);
    assert.equal(await source.evaluate(()=>scrollY),120);
    for (const type of ["PNG","JPEG","PDF"]) {
      await result.selectOption("#format",type);
      const download = result.waitForEvent("download");
      await result.click("#save");
      const bytes = fs.readFileSync(await (await download).path());
      assert.equal(bytes.subarray(0,2).toString("hex"),{PNG:"8950",JPEG:"ffd8",PDF:"2550"}[type]);
      console.log(type,bytes.length);
    }
    await source.bringToFront();
    const pending = startJob();
    await source.waitForFunction(()=>scrollY===1520-innerHeight);
    await result.bringToFront();
    const interrupted = await pending;
    await interrupted.getByText(/interrompida/).waitFor();
    await source.waitForFunction(()=>scrollY===120);
    await source.bringToFront();
    await source.evaluate(()=>document.body.style.height="2400px");
    const longer = await startJob();
    await longer.locator("canvas").waitFor();
    await longer.selectOption("#format","PDF");
    const pdf = longer.waitForEvent("download");
    await longer.click("#save");
    const data = fs.readFileSync(await (await pdf).path()).toString("latin1");
    assert.match(data,/\/Count 2 /);
    const offset = Number(data.split("startxref\n").pop().split("\n")[0]);
    assert.equal(data.slice(offset,offset+4),"xref");
    await source.bringToFront();
    const sevenHeight = h+6*stride;
    await source.evaluate(height=>Object.assign(document.body.style,{width:"100%",height:height+"px"}),sevenHeight);
    await worker.evaluate(()=>counts.length=0);
    const seven = await startJob();
    await seven.locator("canvas").waitFor();
    assert.deepEqual(await worker.evaluate(()=>counts),[0,1,2,3,4,5,6,7]);
    assert.equal(await seven.locator("canvas").evaluate(c=>c.height),sevenHeight);
    console.log("OK 7/7");
    await source.bringToFront();
    const replacing = startJob();
    await source.waitForFunction(()=>scrollY===document.body.scrollHeight-innerHeight);
    await source.reload();
    const replaced = await replacing;
    await replaced.waitForFunction(()=>!/^(Montando|Preparando|Capturando)/.test(document.querySelector("p").textContent));
    assert.equal(await replaced.locator("canvas").count(),0);
    assert.equal(await replaced.locator("section").isHidden(),true);
    console.log("OK reload");
  } finally { await context.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1});
