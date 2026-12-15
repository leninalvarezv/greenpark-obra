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
export async function pdfTabla(opts: {
  titulo: string; lineas: string[]; cabecera: string[]; filas: (string | number)[][]; archivo: string; pie?: string
  horizontal?: boolean; derecha?: number[]; resaltar?: (fila: (string | number)[]) => boolean
}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: opts.horizontal ? 'landscape' : 'portrait' })
  const ancho = doc.internal.pageSize.getWidth()
  const img = await logo()
  if (img) doc.addImage(img, 'PNG', 14, 10, 42, 25)
  doc.setFontSize(16); doc.setTextColor(60, 107, 71)
  doc.text(opts.titulo, ancho - 14, 18, { align: 'right' })
  doc.setFontSize(10); doc.setTextColor(40, 40, 40)
  opts.lineas.forEach((l, i) => doc.text(l, ancho - 14, 25 + i * 5, { align: 'right' }))
  const derecha = Object.fromEntries((opts.derecha ?? []).map((i) => [i, { halign: 'right' as const }]))
  autoTable(doc, {
    startY: Math.max(40, 30 + opts.lineas.length * 5),
    head: [opts.cabecera], body: opts.filas.map((f) => f.map(String)),
    headStyles: { fillColor: [60, 107, 71] }, styles: { fontSize: 9, cellPadding: 1.8 }, columnStyles: derecha,
    didParseCell: (d) => {
      if (d.section === 'body' && opts.resaltar?.(opts.filas[d.row.index])) { d.cell.styles.fillColor = [253, 228, 226]; d.cell.styles.fontStyle = 'bold' }
    },
    didDrawPage: () => {
      const n = doc.getNumberOfPages()
      doc.setFontSize(8); doc.setTextColor(120)
      doc.text(`GREENPARK S.A.S. · página ${n}`, ancho - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' })
    },
  })
  if (opts.pie) {
    const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
    doc.setFontSize(9); doc.setTextColor(40); doc.text(doc.splitTextToSize(opts.pie, ancho - 28), 14, y)
  }
  doc.save(opts.archivo)
}
