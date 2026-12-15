const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const hoy = () => ymd(new Date())
export const sumarDias = (s: string, n: number) => {
  const [y, m, d] = s.split('-').map(Number)
  return ymd(new Date(y, m - 1, d + n))
}
export const fechaLarga = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })
}
export const num = (n: number | null | undefined, dec = 2) =>
  Number(n || 0).toLocaleString('es-EC', { maximumFractionDigits: dec })
export const pct = (n: number | null | undefined) => `${Math.round(n || 0)}%`

/** Reparte el avance de la cuadrilla entre sus miembros según sus horas (o el valor manual). */
export function repartir(avance: number | null, miembros: { trabajador_id: string; horas: number; avance_manual: number | null }[]) {
  const total = miembros.reduce((s, m) => s + (Number(m.horas) || 0), 0)
  const out: Record<string, number> = {}
  for (const m of miembros) {
    out[m.trabajador_id] = m.avance_manual != null
      ? Number(m.avance_manual)
      : total > 0 ? (Number(avance) || 0) * (Number(m.horas) || 0) / total : 0
  }
  return out
}

export function descargarTexto(nombre: string, contenido: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const csv = (filas: (string | number | null | undefined)[][]) =>
  '﻿' + filas.map((f) => f.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')
