/** Lee las hojas de un .xlsx o un .csv en el navegador, sin librerías: devuelve filas de texto por hoja. */

async function inflar(datos: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([datos as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}

/** Archivos de un zip (solo lo necesario para un .xlsx: sin cifrado, stored o deflate). */
async function leerZip(buf: ArrayBuffer): Promise<Record<string, string>> {
  const v = new DataView(buf)
  const u8 = new Uint8Array(buf)
  let fin = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break }
  if (fin < 0) throw new Error('El archivo no es un Excel (.xlsx) válido')
  const n = v.getUint16(fin + 10, true)
  let p = v.getUint32(fin + 16, true)
  const out: Record<string, string> = {}
  const dec = new TextDecoder()
  for (let k = 0; k < n; k++) {
    const metodo = v.getUint16(p + 10, true)
    const tam = v.getUint32(p + 20, true)
    const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true)
    const local = v.getUint32(p + 42, true)
    const nombre = dec.decode(u8.subarray(p + 46, p + 46 + ln))
    p += 46 + ln + le + lc
    if (!/^xl\/(workbook\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml|_rels\/workbook\.xml\.rels)$/.test(nombre)) continue
    const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
    const crudo = u8.subarray(ini, ini + tam)
    out[nombre] = dec.decode(metodo === 0 ? crudo : await inflar(crudo))
  }
  return out
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const col = (ref: string) => ref.replace(/\d+/g, '').split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

async function leerXlsx(buf: ArrayBuffer): Promise<Record<string, string[][]>> {
  const z = await leerZip(buf)
  const comp = z['xl/sharedStrings.xml'] ? [...xml(z['xl/sharedStrings.xml']).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join('')) : []
  const rels: Record<string, string> = {}
  for (const r of xml(z['xl/_rels/workbook.xml.rels'] || '<x/>').getElementsByTagName('Relationship')) rels[r.getAttribute('Id')!] = r.getAttribute('Target')!.replace(/^\/?(xl\/)?/, '')
  const hojas: Record<string, string[][]> = {}
  for (const h of xml(z['xl/workbook.xml']).getElementsByTagName('sheet')) {
    const id = h.getAttribute('r:id') || h.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const doc = z['xl/' + rels[id!]]
    if (!doc) continue
    const filas: string[][] = []
    for (const row of xml(doc).getElementsByTagName('row')) {
      const f: string[] = []
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t')
        const vv = c.getElementsByTagName('v')[0]?.textContent ?? ''
        const txt = t === 's' ? comp[Number(vv)] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map((x) => x.textContent).join('') : vv
        f[col(c.getAttribute('r') || 'A')] = txt
      }
      filas[Number(row.getAttribute('r')) - 1] = Array.from(f, (x) => x ?? '')
    }
    hojas[h.getAttribute('name')!] = Array.from(filas, (x) => x ?? [])
  }
  return hojas
}

function leerCsv(texto: string): string[][] {
  texto = texto.replace(/^﻿/, '')
  const primera = texto.split('\n')[0]
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ','
  const filas: string[][] = []
  let f: string[] = [], c = '', q = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (q) { if (ch === '"') { if (texto[i + 1] === '"') { c += '"'; i++ } else q = false } else c += ch }
    else if (ch === '"') q = true
    else if (ch === sep) { f.push(c); c = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = '' }
    else c += ch
  }
  if (c || f.length) { f.push(c); filas.push(f) }
  return filas
}

export async function leerHojas(file: File): Promise<Record<string, string[][]>> {
  const buf = await file.arrayBuffer()
  const u = new Uint8Array(buf)
  if (u[0] === 0x50 && u[1] === 0x4b) return leerXlsx(buf)
  let t = new TextDecoder('utf-8', { fatal: false }).decode(buf)
  if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf)
  return { [file.name]: leerCsv(t) }
}
