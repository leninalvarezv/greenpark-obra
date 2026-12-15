import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { Reporte, Rubro, Trabajador } from '../lib/tipos'
import { csv, descargarTexto, hoy, num, pct, repartir, sumarDias } from '../lib/util'
import { useToast } from '../components/ui'

interface AvanceIndividual { fecha: string; cuadrilla_id: string; rubro_id: string; trabajador_id: string; horas: number; avance: number | null }

/** Avance de cada persona: el de su cuadrilla repartido por horas (o el valor corregido a mano). */
function individual(rep: Reporte): AvanceIndividual[] {
  const out: AvanceIndividual[] = []
  for (const c of rep.cuadrillas) {
    const ms = rep.miembros.filter((m) => m.cuadrilla_id === c.id)
    if (!ms.length) continue
    const r = repartir(c.avance, ms)
    ms.forEach((m) => out.push({ fecha: c.fecha, cuadrilla_id: c.id, rubro_id: c.rubro_id, trabajador_id: m.trabajador_id, horas: Number(m.horas) || 0, avance: c.avance == null ? null : r[m.trabajador_id] }))
  }
  return out
}

export default function Personal() {
  const { obra } = useSesion()
  const toast = useToast()
  const [desde, setDesde] = useState(sumarDias(hoy(), -6))
  const [hasta, setHasta] = useState(hoy())
  const [filas, setFilas] = useState<AvanceIndividual[]>([])
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [rubros, setRubros] = useState<Rubro[]>([])
  const [diasObra, setDiasObra] = useState(0)
  const [vista, setVista] = useState<'personas' | 'cuadrillas'>('personas')
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    if (!obra) return
    setCargando(true)
    Promise.all([
      api<Reporte>('reporte', { obra_id: obra.id, desde, hasta }),
      api<{ trabajadores: Trabajador[]; rubros: Rubro[] }>('catalogos', { obra_id: obra.id }),
    ]).then(([rep, cat]) => {
      setFilas(individual({ ...rep, cuadrillas: rep.cuadrillas.filter((c) => c.fecha >= desde) }))
      setTrab(cat.trabajadores); setRubros(cat.rubros); setDiasObra(rep.jornadas.length)
    }).catch((e) => toast((e as Error).message)).finally(() => setCargando(false))
  }, [obra?.id, desde, hasta])

  const tById = useMemo(() => Object.fromEntries(trab.map((t) => [t.id, t])), [trab])
  const rById = useMemo(() => Object.fromEntries(rubros.map((r) => [r.id, r])), [rubros])

  const personas = useMemo(() => {
    const por: Record<string, AvanceIndividual[]> = {}
    filas.forEach((f) => (por[f.trabajador_id] ??= []).push(f))
    return Object.entries(por).map(([tid, fs]) => {
      const horas = fs.reduce((s, f) => s + Number(f.horas), 0)
      const dias = new Set(fs.map((f) => f.fecha)).size
      const pr: Record<string, { c: number; h: number }> = {}
      fs.forEach((f) => { if (f.avance == null) return; const o = (pr[f.rubro_id] ??= { c: 0, h: 0 }); o.c += Number(f.avance); o.h += Number(f.horas) })
      const rubrosP = Object.entries(pr).map(([rid, o]) => {
        const ru = rById[rid]; const rend = o.h ? (o.c / o.h) * 8 : 0; const ref = Number(ru?.rendimiento_referencia) || 0
        return { ru, ...o, rend, vs: ref ? (rend / ref) * 100 : null }
      })
      const conRef = rubrosP.filter((x) => x.vs != null)
      const hRef = conRef.reduce((s, x) => s + x.h, 0)
      const indice = hRef ? conRef.reduce((s, x) => s + (x.vs as number) * x.h, 0) / hRef : null
      return { t: tById[tid], tid, horas, dias, rubrosP, indice }
    }).sort((a, b) => (b.indice ?? -1) - (a.indice ?? -1))
  }, [filas, tById, rById])

  const cuadrillas = useMemo(() => {
    const porC: Record<string, AvanceIndividual[]> = {}
    filas.forEach((f) => (porC[f.cuadrilla_id] ??= []).push(f))
    const grupos: Record<string, { nombres: string; ru?: Rubro; c: number; hh: number; dias: number }> = {}
    Object.values(porC).forEach((fs) => {
      const nombres = fs.map((f) => tById[f.trabajador_id]?.nombre ?? '—').sort().join(' + ')
      const k = nombres + '|' + fs[0].rubro_id
      const g = (grupos[k] ??= { nombres, ru: rById[fs[0].rubro_id], c: 0, hh: 0, dias: 0 })
      g.c += fs.reduce((s, f) => s + (Number(f.avance) || 0), 0)
      g.hh += fs.reduce((s, f) => s + Number(f.horas), 0)
      g.dias += 1
    })
    return Object.values(grupos).sort((a, b) => a.nombres.localeCompare(b.nombres))
  }, [filas, tById, rById])

  function bajarCsv() {
    const out: (string | number | null | undefined)[][] = [['Trabajador', 'Cargo', 'Días', 'Ausencias', 'Horas', 'Rubro', 'Unidad', 'Cantidad', 'Por jornada', '% vs referencia']]
    personas.forEach((p) => p.rubrosP.forEach((x) => out.push([p.t?.nombre, p.t?.cargo, p.dias, Math.max(0, diasObra - p.dias), p.horas, x.ru?.nombre, x.ru?.unidad, x.c, Math.round(x.rend * 100) / 100, x.vs == null ? '' : Math.round(x.vs)])))
    descargarTexto(`rendimiento_${desde}_${hasta}.csv`, csv(out))
  }

  const chip = (v: number | null) => v == null ? null : <span className={'chip ' + (v >= 100 ? '' : v < 80 ? 'rojo' : 'ambar')}>{pct(v)} del ref.</span>

  return (
    <>
      <h2 style={{ marginTop: 4 }}>Rendimiento del personal</h2>
      <div className="card">
        <div className="grid2">
          <div><label htmlFor="d">Desde</label><input id="d" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div><label htmlFor="h">Hasta</label><input id="h" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
        </div>
        <p className="mute">Rendimiento = cantidad por jornada de 8 h. El avance de cada cuadrilla se reparte por las horas de cada integrante. {diasObra} jornada(s) en el periodo.</p>
        <div className="fila">
          <button className={vista === 'personas' ? 'pri sm' : 'sm'} onClick={() => setVista('personas')}>Por persona</button>
          <button className={vista === 'cuadrillas' ? 'pri sm' : 'sm'} onClick={() => setVista('cuadrillas')}>Por cuadrilla</button>
          <button className="sm" style={{ marginInlineStart: 'auto' }} onClick={bajarCsv}>CSV</button>
        </div>
      </div>

      {cargando ? <p className="vacio">Cargando…</p> : vista === 'personas' ? (
        personas.length === 0 ? <div className="card vacio">Sin avance registrado en el periodo.</div> :
        personas.map((p) => (
          <div className="card" key={p.tid}>
            <div className="fila entre" style={{ alignItems: 'flex-start' }}>
              <div><b>{p.t?.nombre ?? '—'}</b> <span className="mute">{p.t?.cargo}</span>
                <div className="mute">{p.dias} día(s) · {num(p.horas, 1)} h{diasObra > p.dias && ` · ${diasObra - p.dias} ausencia(s)`}</div></div>
              {chip(p.indice)}
            </div>
            <div className="scroll"><table style={{ marginTop: 8 }}>
              <thead><tr><th>Rubro</th><th className="n">Hecho</th><th className="n">Por jornada</th><th className="n">vs ref.</th></tr></thead>
              <tbody>{p.rubrosP.map((x, i) => <tr key={i}><td>{x.ru?.nombre ?? '—'}</td><td className="n">{num(x.c)} {x.ru?.unidad}</td><td className="n">{num(x.rend)}</td><td className="n">{x.vs == null ? '—' : pct(x.vs)}</td></tr>)}</tbody>
            </table></div>
          </div>
        ))
      ) : (
        cuadrillas.length === 0 ? <div className="card vacio">Sin cuadrillas con avance en el periodo.</div> :
        cuadrillas.map((g, i) => {
          const rend = g.hh ? (g.c / g.hh) * 8 : 0
          const ref = Number(g.ru?.rendimiento_referencia) || 0
          return (
            <div className="card" key={i}>
              <div className="fila entre" style={{ alignItems: 'flex-start' }}>
                <div><b>{g.nombres}</b><div className="mute">{g.ru?.nombre} · {g.dias} día(s) · {num(g.hh, 1)} horas-hombre</div></div>
                {chip(ref ? (rend / ref) * 100 : null)}
              </div>
              <p style={{ margin: '6px 0 0' }}>{num(g.c)} {g.ru?.unidad} en total · {num(rend)} {g.ru?.unidad} por persona-jornada</p>
            </div>
          )
        })
      )}
    </>
  )
}
