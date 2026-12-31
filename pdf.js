function encode(canvas,type) {
  return new Promise((resolve,reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(Error("Falha de codificação")),
    "image/" + type, 0.93));
}

// A4 portrait. Only local JPEG bytes and numeric dimensions enter the PDF.
async function createPDF(parts) {
  const chunks = [], offsets = [0], pages = [];
  let length = 0;
  function append(data) {
    chunks.push(data);
    length += typeof data === "string" ? data.length : data.size;
  }
  function object(id, body, stream) {
    offsets[id] = length;
    append(id + " 0 obj\n<< " + body);
    if (stream) {
      append(" /Length " + (stream.size ?? stream.length) + " >>\nstream\n");
      append(stream);
      append("\nendstream");
    } else append(" >>");
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object(1,"/Type /Catalog /Pages 2 0 R");
  const slice = document.createElement("canvas");
  slice.width = parts[0].width;
  const rows = Math.max(1,Math.floor(slice.width*842/595));
  let i = 0, y = 0;
  while (i < parts.length) {
    slice.height = Math.min(rows,parts.slice(i).reduce((n,c) => n+c.height,0)-y);
    const ctx = slice.getContext("2d",{alpha:false});
    let filled = 0;
    while (filled < slice.height) {
      const c = parts[i];
      const n = Math.min(c.height-y,slice.height-filled);
      ctx.drawImage(c,0,y,c.width,n,0,filled,c.width,n);
      filled += n;
      y += n;
      if (y === c.height) { i++; y = 0; }
    }
    const id = 3 + pages.length*3;
    pages.push(id + " 0 R");
    object(id, `/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im ${id+1} 0 R >> >> /Contents ${id+2} 0 R`);
    object(id+1, `/Type /XObject /Subtype /Image /Width ${slice.width} /Height ${filled} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, await encode(slice,"jpeg"));
    const h = filled*595/slice.width;
    object(id+2,"",`q 595 0 0 ${h.toFixed(4)} 0 ${(842-h).toFixed(4)} cm /Im Do Q`);
  }
  object(2,`/Type /Pages /Count ${pages.length} /Kids [${pages.join(" ")}]`);
  const start = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10,"0")+" 00000 n \n");
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(chunks,{type:"application/pdf"});
}
