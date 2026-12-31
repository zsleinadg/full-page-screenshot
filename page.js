// Runs in the isolated world of the document selected by the user.
if (!globalThis.__fpsListener) {
  globalThis.__fpsListener = true;
  chrome.runtime.onMessage.addListener(({token,op,x,y},sender,reply)=>{
    if (sender.id === chrome.runtime.id && token) reply(pageStep(token,op,x,y));
  });
}

function pageStep(token, op, x, y) {
  const key = "__fullPageSession";
  let state = globalThis[key];
  if (op === "begin") {
    if (state) state.restore();
    const style = document.createElement("style");
    style.textContent = "html,body{scroll-behavior:auto!important;scroll-snap-type:none!important;overflow-anchor:none!important;scrollbar-width:none!important} html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important}";
    const original = {left:scrollX, top:scrollY, behavior:"instant"};
    state = globalThis[key] = {
      token, style,
      restore() {
        clearTimeout(state.timer);
        style.remove();
        window.scrollTo(original);
        removeEventListener("pagehide", state.restore);
        delete globalThis[key];
      }
    };
    addEventListener("pagehide", state.restore);
    document.documentElement.append(style);
  }
  if (state?.token !== token) return null;
  if (op === "end") {
    state.restore();
    return true;
  }
  clearTimeout(state.timer);
  state.timer = setTimeout(state.restore, 30000);
  const root = document.scrollingElement || document.documentElement;
  if (op === "move") {
    window.scrollTo({left:x, top:y, behavior:"instant"});
    return true;
  }
  return measure();

  function measure() {
    return {w:innerWidth, h:innerHeight, width:Math.max(innerWidth, root.scrollWidth),
      height:Math.max(innerHeight, root.scrollHeight), x:scrollX, y:scrollY,
      rtl:getComputedStyle(root).direction === "rtl", dpr:devicePixelRatio};
  }
}
