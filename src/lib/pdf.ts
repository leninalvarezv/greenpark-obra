import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

async function logo(): Promise<string | null> {
  try {
    const r = await fetch('./logo.png')
    const b = await r.blob()
    return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result as string); f.readAsDataURL(b) })
  } catch { return null }
}

/** PDF con encabezado de Greenpark, líneas de datos y una tabla. */
export async function pdfTabla(opts: { titulo: string; lineas: string[]; cabecera: string[]; filas: (string | number)[][]; archivo: string; pie?: string }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const img = await logo()
  if (img) doc.addImage(img, 'PNG', 14, 10, 42, 25)
  doc.setFontSize(16); doc.setTextColor(60, 107, 71)
  doc.text(opts.titulo, 196, 18, { align: 'right' })
  doc.setFontSize(10); doc.setTextColor(40, 40, 40)
  opts.lineas.forEach((l, i) => doc.text(l, 196, 25 + i * 5, { align: 'right' }))
  autoTable(doc, {
    startY: Math.max(40, 28 + opts.lineas.length * 5),
    head: [opts.cabecera], body: opts.filas.map((f) => f.map(String)),
    headStyles: { fillColor: [60, 107, 71] }, styles: { fontSize: 9 },
  })
  if (opts.pie) {
    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
    doc.setFontSize(9); doc.text(doc.splitTextToSize(opts.pie, 182), 14, y)
  }
  doc.save(opts.archivo)
}
