import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { Reporte, Rubro, Trabajador } from '../lib/tipos'
import { csv, descargarTexto, hoy, num, pct, sumarDias } from '../lib/util'
import { useToast } from '../components/ui'

interface Fila { rubro_id: string; avance: number | null; fecha: string }

export default function Avance() {
  const { obra } = useSesion()
  const toast = useToast()
  const [rubros, setRubros] = useState<Rubro[]>([])
  const [filas, setFilas] = useState<Fila[]>([])
  const [desde, setDesde] = useState(sumarDias(hoy(), -6))
  const [hasta, setHasta] = useState(hoy())
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    if (!obra) return
    setCargando(true)
    Promise.all([
      api<{ rubros: Rubro[]; trabajadores: Trabajador[] }>('catalogos', { obra_id: obra.id }),
      api<Reporte>('reporte', { obra_id: obra.id }),
    ]).then(([cat, rep]) => {
      setRubros(cat.rubros.filter((r) => r.activo).sort((a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? '', undefined, { numeric: true })))
      setFilas(rep.cuadrillas.filter((c) => c.avance != null))
    }).catch((e) => toast((e as Error).message)).finally(() => setCargando(false))
  }, [obra?.id])

  const datos = useMemo(() => rubros.map((r) => {
    const mis = filas.filter((f) => f.rubro_id === r.id)
    const acu = mis.filter((f) => f.fecha <= hasta).reduce((s, f) => s + Number(f.avance), 0)
    const per = mis.filter((f) => f.fecha >= desde && f.fecha <= hasta).reduce((s, f) => s + Number(f.avance), 0)
    const pres = Number(r.cantidad_presupuestada) || 0
    return { r, acu, per, pres, p: pres ? (acu / pres) * 100 : null }
  }), [rubros, filas, desde, hasta])

  const conPres = datos.filter((d) => d.pres > 0)
  const ponderado = conPres.length > 0 && conPres.every((d) => Number(d.r.precio_unitario) > 0)
  let tot = 0, ej = 0
  conPres.forEach((d) => { const w = ponderado ? d.pres * Number(d.r.precio_unitario) : 1; tot += w; ej += w * Math.min(1, d.acu / d.pres) })
  const general = tot ? (ej / tot) * 100 : 0
  const enPeriodo = datos.filter((d) => d.per > 0 || d.acu > 0)

  async function pdf() {
    if (!obra) return
    try {
      const { pdfTabla } = await import('../lib/pdf')
      await pdfTabla({
        titulo: 'Informe de avance de obra', archivo: `avance_${desde}_${hasta}.pdf`,
        lineas: [obra.nombre, `Periodo: ${desde} al ${hasta}`, `Avance general: ${pct(general)}`],
        cabecera: ['Código', 'Rubro', 'Unidad', 'Presupuesto', 'Periodo', 'Acumulado', '%'],
        filas: enPeriodo.map((d) => [d.r.codigo ?? '', d.r.nombre, d.r.unidad, d.pres ? num(d.pres) : '—', num(d.per), num(d.acu), d.p == null ? '—' : pct(d.p)]),
        pie: ponderado ? 'Avance general ponderado por el presupuesto de cada rubro.' : 'Avance general como promedio simple de rubros (agrega precios unitarios para ponderar).',
      })
    } catch { toast('No se pudo generar el PDF') }
  }
  function bajarCsv() {
    descargarTexto(`avance_${desde}_${hasta}.csv`, csv([
      ['Código', 'Rubro', 'Unidad', 'Presupuesto', 'Periodo', 'Acumulado', '%'],
      ...enPeriodo.map((d) => [d.r.codigo, d.r.nombre, d.r.unidad, d.pres, d.per, d.acu, d.p == null ? '' : Math.round(d.p)]),
    ]))
  }

  if (cargando) return <p className="vacio">Cargando…</p>
  return (
    <>
      <h2 style={{ marginTop: 4 }}>Avance de obra</h2>
      <div className="card">
        <div className="fila entre"><span className="mute">Avance general</span><b style={{ fontSize: 28, fontFamily: 'Quicksand' }}>{pct(general)}</b></div>
        <div className="barra"><i style={{ width: Math.min(100, general) + '%' }} /></div>
        <span className="mute">{ponderado ? 'Ponderado por presupuesto' : 'Promedio simple de rubros'}</span>
      </div>
      {datos.length === 0 && <div className="card vacio">Agrega rubros en Ajustes.</div>}
      {datos.map((d) => (
        <div className="card" key={d.r.id}>
          <div className="fila entre"><b>{d.r.codigo ? d.r.codigo + ' · ' : ''}{d.r.nombre}</b><b>{d.p == null ? '—' : pct(d.p)}</b></div>
          <div className="barra"><i style={{ width: Math.min(100, d.p ?? 0) + '%' }} /></div>
          <span className="mute">{num(d.acu)} de {d.pres ? num(d.pres) : 'sin presupuesto'} {d.r.unidad}</span>
        </div>
      ))}

      <h2>Informe por periodo</h2>
      <div className="card">
        <div className="grid2">
          <div><label htmlFor="d">Desde</label><input id="d" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div><label htmlFor="h">Hasta</label><input id="h" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
        </div>
        <div className="scroll" style={{ marginTop: 12 }}>
          <table>
            <thead><tr><th>Rubro</th><th className="n">Periodo</th><th className="n">Acumulado</th><th className="n">%</th></tr></thead>
            <tbody>
              {enPeriodo.map((d) => <tr key={d.r.id}><td>{d.r.nombre} <span className="mute">{d.r.unidad}</span></td><td className="n">{num(d.per)}</td><td className="n">{num(d.acu)}</td><td className="n">{d.p == null ? '—' : pct(d.p)}</td></tr>)}
              {enPeriodo.length === 0 && <tr><td colSpan={4} className="vacio">Sin avance registrado.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="fila" style={{ marginTop: 12 }}>
          <button className="pri" style={{ flex: 1 }} onClick={pdf}>Descargar PDF</button>
          <button style={{ flex: 1 }} onClick={bajarCsv}>Excel (CSV)</button>
        </div>
      </div>
    </>
  )
}
