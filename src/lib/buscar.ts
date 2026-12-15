import type { Material } from './tipos'

/** minúsculas, sin tildes ni signos. */
export const normalizar = (s: string | null | undefined) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** Cómo suena en español: así "bloke", "sement" o "baryilla" encuentran bloque, cemento y varilla. */
const sonido = (w: string) => w
  .replace(/ch/g, 'C').replace(/h/g, '').replace(/qu/g, 'k').replace(/c([ei])/g, 's$1').replace(/c/g, 'k')
  .replace(/z/g, 's').replace(/v/g, 'b').replace(/ll/g, 'y').replace(/(.)\1+/g, '$1')

function distancia(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[b.length]
}

export interface Indexado { m: Material; nombre: string[]; resto: string[]; texto: string }

export function indexar(mats: Material[]): Indexado[] {
  return mats.map((m) => {
    const nombre = normalizar(m.nombre).split(' ').filter(Boolean)
    const resto = normalizar(`${m.sinonimos ?? ''} ${m.codigo} ${m.categoria ?? ''}`).split(' ').filter(Boolean)
    return { m, nombre: nombre.map(sonido), resto: resto.map(sonido), texto: normalizar(`${m.nombre} ${m.sinonimos ?? ''} ${m.codigo}`) }
  })
}

/** Puntaje de una palabra buscada contra las palabras de un producto (0 = no coincide). */
function puntaje(t: string, palabras: string[]) {
  let mejor = 0
  for (const w of palabras) {
    if (w === t) return 3
    if (w.startsWith(t)) { mejor = Math.max(mejor, 2.5); continue }
    if (/\d/.test(t)) continue // las medidas tienen que coincidir
    const tol = t.length >= 7 ? 2 : t.length >= 4 ? 1 : 0
    if (tol && distancia(t, w.slice(0, t.length)) <= tol) mejor = Math.max(mejor, 1.5)
    else if (tol && distancia(t, w) <= tol) mejor = Math.max(mejor, 1.2)
  }
  return mejor
}

/** Busca con tolerancia a errores de escritura. Todas las palabras deben aparecer. */
export function buscar(idx: Indexado[], q: string, max = 30): Material[] {
  const qn = normalizar(q)
  const ts = qn.split(' ').filter(Boolean).map(sonido)
  if (!ts.length) return []
  const res: { m: Material; s: number }[] = []
  for (const it of idx) {
    let s = 0
    let ok = true
    for (const t of ts) {
      const p = Math.max(puntaje(t, it.nombre), puntaje(t, it.resto) * 0.8)
      if (!p) { ok = false; break }
      s += p
    }
    if (!ok) continue
    if (it.texto.includes(qn)) s += 2
    if (it.m.estado === 'aprobado') s += 0.5
    res.push({ m: it.m, s: s - it.nombre.length * 0.05 })
  }
  return res.sort((a, b) => b.s - a.s).slice(0, max).map((r) => r.m)
}
