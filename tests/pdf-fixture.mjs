// Small synthetic PDF for import tests; no external document or copyrighted sample.
export function fixturePdf() {
  const pages = [
    {
      width: 595,
      height: 842,
      title: "Workshop - Seite 1",
      subtitle: "Ideen sammeln",
      x: 48,
      y: 610,
      w: 499,
      h: 120,
    },
    {
      width: 842,
      height: 595,
      title: "Workshop - Seite 2",
      subtitle: "Naechste Schritte",
      x: 48,
      y: 363,
      w: 746,
      h: 120,
    },
  ];
  const streams = pages.map(
    (p) =>
      `q 0.92 0.96 0.92 rg 0 0 ${p.width} ${p.height} re f Q\nq 0.18 0.38 0.31 rg ${p.x} ${p.y} ${p.w} ${p.h} re f Q\nBT /F1 30 Tf 0.12 0.28 0.23 rg 48 ${p.height - 65} Td (${p.title}) Tj ET\nBT /F1 24 Tf 1 1 1 rg 70 ${p.y + 55} Td (${p.subtitle}) Tj ET\nBT /F1 16 Tf 0.12 0.28 0.23 rg 48 ${p.y - 50} Td (PDF-Seiten als eigene Objekte auf dem Board.) Tj ET\n`,
  );
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
  ];
  for (let n = 0; n < 2; n++) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pages[n].width} ${pages[n].height}] /Resources << /Font << /F1 7 0 R >> >> /Contents ${4 + n * 2} 0 R >>`,
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(streams[n])} >>\nstream\n${streams[n]}endstream`,
    );
  }
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let pdf = "%PDF-1.4\n",
    offsets = [0];
  objects.forEach((object, n) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${n + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1))
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
