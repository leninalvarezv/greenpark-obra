const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const hoy = () => ymd(new Date())
const aFecha = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const sumarDias = (s: string, n: number) => { const d = aFecha(s); d.setDate(d.getDate() + n); return ymd(d) }
/** 0 = domingo … 6 = sábado */
export const diaSemana = (s: string) => aFecha(s).getDay()
export const esLaborable = (s: string) => { const d = diaSemana(s); return d >= 1 && d <= 5 }
/** Lunes de la semana de esa fecha. */
export const lunes = (s: string) => sumarDias(s, -((diaSemana(s) + 6) % 7))
/** Siguiente día de lunes a viernes. */
export const siguienteLaborable = (s: string) => { let d = sumarDias(s, 1); while (!esLaborable(d)) d = sumarDias(d, 1); return d }
export const fechaLarga = (s: string) => aFecha(s).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })
export const fechaCorta = (s: string | null | undefined) => s ? aFecha(s).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' }) : '—'
export const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const num = (n: number | null | undefined, dec = 2) => Number(n || 0).toLocaleString('es-EC', { maximumFractionDigits: dec })
export const n4 = (n: number) => String(n).padStart(4, '0')

/** Reparte la cantidad del grupo entre sus personas según las horas de cada una. */
export function repartir(cantidad: number | null, personas: { trabajador_id: string; horas: number }[]) {
  const total = personas.reduce((s, m) => s + (Number(m.horas) || 0), 0)
  const out: Record<string, number> = {}
  for (const m of personas) out[m.trabajador_id] = total > 0 ? (Number(cantidad) || 0) * (Number(m.horas) || 0) / total : 0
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

/** CSV con punto y coma y BOM: Excel en español lo abre con columnas y tildes correctas. */
export const csv = (filas: (string | number | null | undefined)[][]) =>
  '﻿' + filas.map((f) => f.map((v) => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')
