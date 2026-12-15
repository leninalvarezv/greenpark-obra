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

/** Requerimiento de materiales para enviar a cotizar (sin precios). */
export async function pdfRequerimiento(r: { numero: number; fecha: string; fecha_necesaria: string | null; nota: string | null; creado_por_nombre: string },
  obra: string, items: { codigo: string; nombre: string; unidad: string; cantidad: number; nota: string; foto: string | null }[]) {
  const n = String(r.numero).padStart(4, '0')
  await pdfTabla({
    titulo: `Requerimiento de materiales N° ${n}`,
    lineas: [`Obra: ${obra}`, `Fecha: ${r.fecha}`, ...(r.fecha_necesaria ? [`Se necesita para: ${r.fecha_necesaria}`] : []), `Solicita: ${r.creado_por_nombre || '—'}`],
    cabecera: ['#', 'Código', 'Material', 'Unidad', 'Cantidad', 'Observación'],
    filas: items.map((i, k) => [k + 1, i.codigo, i.nombre, i.unidad, i.cantidad, [i.nota, i.foto ? `Foto: ${i.foto}` : ''].filter(Boolean).join(' · ')]),
    archivo: `Requerimiento-${n}-${obra.replace(/[^\w-]+/g, '_')}.pdf`,
    pie: [r.nota ? `Nota: ${r.nota}` : '', 'Favor cotizar precio unitario sin IVA, disponibilidad y tiempo de entrega de cada ítem. GREENPARK S.A.S.'].filter(Boolean).join('\n'),
  })
}
