const statusLine = document.querySelector("p");
const part = document.querySelector("#part");
const format = document.querySelector("#format");
const save = document.querySelector("#save");
const preview = document.querySelector("main div");
const token = location.search.slice(1);
const pieces = [];

async function assemble() {
  let done = 0, sx, sy;
  try {
    while (true) {
      const result = await chrome.runtime.sendMessage({token});
      if (!result || result.error) throw Error(result?.error || "Sessão expirada.");
      const {d,frame:{left,y,url},remaining} = result;
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!done) {
        sx = img.width/d.w;
        sy = img.height/d.h;
        const width = Math.round(d.width*sx), height = Math.round(d.height*sy);
        if (width > 16384 || width*height > 80000000)
          throw Error("Imagem grande demais para a memória reservada. Reduza o zoom ou a largura da janela.");
        for (let top=0; top<height; top+=16384) {
          const c = document.createElement("canvas");
          c.width = width;
          c.height = Math.min(16384,height-top);
          pieces.push(c);
        }
      }
      if (img.width !== Math.round(d.w*sx) || img.height !== Math.round(d.h*sy))
        throw Error("A resolução mudou durante a captura.");
      pieces.forEach((c,i) => {
        const dy = Math.round(y*sy)-i*16384;
        if (dy<c.height && dy+img.height>0) {
          const ctx = c.getContext("2d");
          ctx.drawImage(img,Math.round(left*sx),dy);
          if (ctx.isContextLost()) throw Error("Memória insuficiente para a captura.");
        }
      });
      done++;
      statusLine.textContent = "Montando captura " + done + " de " + (done+remaining);
      if (!remaining) break;
    }
    pieces.forEach((canvas,i)=>part.add(new Option("Parte " + (i+1),i)));
    show();
    document.querySelector("section").hidden = false;
  } catch (error) {
    pieces.length = 0;
    statusLine.textContent = error.message;
    chrome.runtime.sendMessage({token,finish:true}).catch(()=>{});
  }
}
assemble();

function show() {
  const c = pieces[Number(part.value)];
  const pdf = format.value === "PDF";
  part.hidden = pieces.length === 1 || pdf;
  preview.replaceChildren(...(pdf ? pieces : [c]));
  save.textContent = "Salvar " + format.value;
  const height = pdf ? pieces.reduce((n,p) => n+p.height,0) : c.height;
  statusLine.textContent = c.width + " × " + height + " px · " +
    (pdf ? "Todas as partes em um PDF" : "Clique na imagem para ajustar o zoom") +
    " · Salve antes de fechar ou recarregar";
}
part.onchange = format.onchange = show;
preview.onclick = () => preview.parentElement.classList.toggle("zoom");
save.onclick = async () => {
  save.disabled = true;
  try {
    const type = format.value.toLowerCase();
    const blob = type === "pdf" ? await createPDF(pieces) : await encode(pieces[part.value],type);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "captura-" + Date.now() + (part.hidden ? "" : "-" + (+part.value+1)) + "." + type;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),60000);
  } catch {
    statusLine.textContent = "Falha ao gerar o arquivo. Tente outro formato.";
  } finally {
    save.disabled = false;
  }
};
