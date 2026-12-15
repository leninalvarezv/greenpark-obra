import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { Actividad, Grupo, Material, Pedido, Salida, Trabajador } from '../lib/tipos'
import { csv, descargarTexto, fechaCorta, lunes, num, repartir, sumarDias } from '../lib/util'
import { ElegirCasa, useToast } from '../components/ui'

type Vista = 'personal' | 'actividades' | 'asistencia' | 'material' | 'salidas'

export default function Informes() {
  const { obra, hoy, horasJornada: HJ, casas, todasCasas } = useSesion()
  const toast = useToast()
  const [desde, setDesde] = useState(lunes(hoy))
  const [hasta, setHasta] = useState(hoy)
  const [vista, setVista] = useState<Vista>('personal')
  const [casa, setCasa] = useState('')
  const [crudo, setCrudo] = useState<{ grupos: Grupo[]; acumulado: Record<string, Record<string, number>> } | null>(null)
  const [salidasTodas, setSalidas] = useState<Salida[] | null>(null)
  const [peds, setPeds] = useState<Pedido[] | null>(null)
  const [mats, setMats] = useState<Material[]>([])
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [acts, setActs] = useState<Actividad[]>([])

  useEffect(() => {
    api<{ trabajadores: Trabajador[]; actividades: Actividad[] }>('catalogos').then((c) => { setTrab(c.trabajadores); setActs(c.actividades) }).catch((e) => toast((e as Error).message))
    api<Material[]>('materiales').then(setMats).catch(() => {})
  }, [])
  useEffect(() => {
    if (!obra) return
    setCrudo(null)
    api<{ grupos: Grupo[]; acumulado: Record<string, Record<string, number>> }>('informe', { obra_id: obra.id, desde, hasta }).then(setCrudo).catch((e) => toast((e as Error).message))
    api<Pedido[]>('pedidos', { obra_id: obra.id, desde, hasta }).then(setPeds).catch(() => setPeds([]))
    api<Salida[]>('salidas', { obra_id: obra.id, desde, hasta }).then(setSalidas).catch(() => setSalidas([]))
  }, [obra?.id, desde, hasta])

  /** Todo filtrado por la casa elegida (vacío = todas). */
  const datos = useMemo(() => crudo && {
    grupos: crudo.grupos.filter((g) => !casa || g.casa_id === casa),
    acumulado: Object.fromEntries(Object.entries(crudo.acumulado).map(([aid, pc]) => [aid, Object.entries(pc).filter(([c]) => !casa || c === casa).reduce((s, [, n]) => s + n, 0)])),
  }, [crudo, casa])
  const sals = useMemo(() => salidasTodas?.filter((x) => !casa || x.casa_id === casa) ?? null, [salidasTodas, casa])
  const nCasa = (id: string | null) => todasCasas.find((c) => c.id === id)?.nombre ?? 'General'

  const tById = useMemo(() => Object.fromEntries(trab.map((t) => [t.id, t])), [trab])
  const aById = useMemo(() => Object.fromEntries(acts.map((a) => [a.id, a])), [acts])
  const mById = useMemo(() => Object.fromEntries(mats.map((m) => [m.id, m])), [mats])

  /** Una fila por persona, día y grupo, con su parte de la cantidad según sus horas. */
  const detalle = useMemo(() => (datos?.grupos ?? []).flatMap((g) => {
    const r = repartir(g.cantidad, g.personas)
    return g.personas.map((p) => ({ fecha: g.fecha, g, tid: p.trabajador_id, horas: Number(p.horas) || 0, cant: g.cantidad == null ? null : r[p.trabajador_id] }))
  }).sort((a, b) => a.fecha.localeCompare(b.fecha)), [datos])
  const diasObra = useMemo(() => [...new Set((datos?.grupos ?? []).map((g) => g.fecha))].sort(), [datos])

  const personal = useMemo(() => {
    const por = new Map<string, typeof detalle>()
    detalle.forEach((d) => por.set(d.tid, [...(por.get(d.tid) ?? []), d]))
    return [...por.entries()].map(([tid, ds]) => {
      const pa = new Map<string, { h: number; c: number; hMedidas: number; dias: Set<string> }>()
      ds.forEach((d) => {
        const o = pa.get(d.g.actividad_id) ?? { h: 0, c: 0, hMedidas: 0, dias: new Set() }
        o.h += d.horas; o.dias.add(d.fecha)
        if (d.cant != null) { o.c += d.cant; o.hMedidas += d.horas }
        pa.set(d.g.actividad_id, o)
      })
      return {
        tid, nombre: tById[tid]?.nombre ?? '—', dias: new Set(ds.map((d) => d.fecha)).size, horas: ds.reduce((s, d) => s + d.horas, 0),
        acts: [...pa.entries()].map(([aid, o]) => ({ a: aById[aid], ...o, rinde: o.hMedidas ? (o.c / o.hMedidas) * HJ : null })).sort((x, y) => y.h - x.h),
      }
    }).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))
  }, [detalle, tById, aById, HJ])

  const actividades = useMemo(() => {
    const pa = new Map<string, { c: number; hh: number; hhMedidas: number; dias: Set<string> }>()
    ;(datos?.grupos ?? []).forEach((g) => {
      const o = pa.get(g.actividad_id) ?? { c: 0, hh: 0, hhMedidas: 0, dias: new Set() }
      const hh = g.personas.reduce((s, p) => s + (Number(p.horas) || 0), 0)
      o.hh += hh; o.dias.add(g.fecha)
      if (g.cantidad != null) { o.c += g.cantidad; o.hhMedidas += hh }
      pa.set(g.actividad_id, o)
    })
    return [...pa.entries()].map(([aid, o]) => ({ a: aById[aid], ...o, rinde: o.hhMedidas ? (o.c / o.hhMedidas) * HJ : null, acu: datos?.acumulado[aid] ?? 0 }))
      .sort((x, y) => (x.a?.nombre ?? '').localeCompare(y.a?.nombre ?? ''))
  }, [datos, aById, HJ])

  const asistencia = useMemo(() => {
    const ids = new Set([...trab.filter((t) => t.activo).map((t) => t.id), ...detalle.map((d) => d.tid)])
    return [...ids].map((tid) => {
      const ds = detalle.filter((d) => d.tid === tid)
      const dias = new Set(ds.map((d) => d.fecha))
      return { tid, nombre: tById[tid]?.nombre ?? '—', dias: dias.size, horas: ds.reduce((s, d) => s + d.horas, 0), faltas: diasObra.filter((f) => !dias.has(f)) }
    }).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))
  }, [trab, detalle, diasObra, tById])

  const material = useMemo(() => {
    const pm = new Map<string, { pedido: number; recibido: number; salio: number }>()
    const de = (id: string) => pm.get(id) ?? { pedido: 0, recibido: 0, salio: 0 }
    ;(peds ?? []).filter((r) => r.estado !== 'anulado' && (!casa || r.casa_id === casa)).forEach((r) => r.items.forEach((i) => {
      const o = de(i.material_id)
      o.pedido += i.cantidad; o.recibido += i.recibido ?? 0
      pm.set(i.material_id, o)
    }))
    ;(sals ?? []).forEach((x) => x.items.forEach((i) => { const o = de(i.material_id); o.salio += i.cantidad; pm.set(i.material_id, o) }))
    return [...pm.entries()].map(([mid, o]) => ({ m: mById[mid], ...o, falta: Math.max(0, o.pedido - o.recibido) }))
      .sort((a, b) => (a.m?.nombre ?? '').localeCompare(b.m?.nombre ?? ''))
  }, [peds, sals, mById, casa])

  /** Salidas sumadas por quién retira, casa y material. */
  const salidas = useMemo(() => {
    const q = new Map<string, { nombre: string; tipo: string; filas: Map<string, { casa: string; m?: Material; c: number }> }>()
    ;(sals ?? []).forEach((x) => {
      const k = x.retira_tipo + '|' + x.retira_id
      const o = q.get(k) ?? { nombre: x.retira_nombre, tipo: x.retira_tipo, filas: new Map() }
      x.items.forEach((i) => {
        const kf = x.casa_id + '|' + i.material_id
        const f = o.filas.get(kf) ?? { casa: nCasa(x.casa_id), m: mById[i.material_id], c: 0 }
        f.c += i.cantidad; o.filas.set(kf, f)
      })
      q.set(k, o)
    })
    return [...q.values()].map((o) => ({ ...o, filas: [...o.filas.values()].sort((a, b) => a.casa.localeCompare(b.casa, undefined, { numeric: true }) || (a.m?.nombre ?? '').localeCompare(b.m?.nombre ?? '')) }))
      .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre))
  }, [sals, mById, todasCasas])

  const periodo = `${fechaCorta(desde)} al ${fechaCorta(hasta)}`
  const nombreArchivo = (t: string, ext: string) => `${t}_${obra?.nombre.replace(/[^\w-]+/g, '_')}_${desde}_${hasta}.${ext}`

  /** Cabecera y filas del informe que se está viendo (para PDF y Excel). */
  function tabla(): { titulo: string; cab: string[]; filas: (string | number)[][]; derecha: number[] } {
    if (vista === 'personal') return {
      titulo: 'Rendimiento del personal', derecha: [2, 3, 5, 6],
      cab: ['Trabajador', 'Actividad', 'Días', 'Horas', 'Unidad', 'Cantidad hecha', `Por jornada (${HJ} h)`],
      filas: personal.flatMap((p) => p.acts.map((x) => [p.nombre, x.a?.nombre ?? '—', x.dias.size, num(x.h, 1), x.a?.unidad ?? '', num(x.c), x.rinde == null ? '—' : num(x.rinde)])),
    }
    if (vista === 'actividades') return {
      titulo: 'Avance por actividad', derecha: [2, 3, 4, 5, 6],
      cab: ['Actividad', 'Unidad', 'Días', 'Horas-hombre', 'Hecho en el periodo', `Por persona y jornada (${HJ} h)`, 'Acumulado total'],
      filas: actividades.map((x) => [x.a?.nombre ?? '—', x.a?.unidad ?? '', x.dias.size, num(x.hh, 1), num(x.c), x.rinde == null ? '—' : num(x.rinde), num(x.acu)]),
    }
    if (vista === 'salidas') return {
      titulo: 'Salidas de bodega', derecha: [5],
      cab: ['Quién retira', 'Tipo', 'Casa', 'Material', 'Unidad', 'Cantidad'],
      filas: salidas.flatMap((q) => q.filas.map((f) => [q.nombre, q.tipo === 'contratista' ? 'Contratista' : 'Trabajador', f.casa, f.m?.nombre ?? '—', f.m?.unidad ?? '', num(f.c)])),
    }
    if (vista === 'asistencia') return {
      titulo: 'Asistencia del personal', derecha: [1, 2, 3],
      cab: ['Trabajador', 'Días trabajados', 'Horas', 'Días sin trabajar', 'Fechas sin trabajar'],
      filas: asistencia.map((x) => [x.nombre, x.dias, num(x.horas, 1), x.faltas.length, x.faltas.map(fechaCorta).join(', ')]),
    }
    return {
      titulo: 'Material pedido, recibido y entregado', derecha: [2, 3, 4, 5],
      cab: ['Material', 'Unidad', 'Pedido', 'Recibido', 'Falta llegar', 'Salió de bodega'],
      filas: material.map((x) => [x.m?.nombre ?? '—', x.m?.unidad ?? '', num(x.pedido), num(x.recibido), num(x.falta), num(x.salio)]),
    }
  }

  async function pdf() {
    const t = tabla()
    try {
      const { pdfTabla } = await import('../lib/pdf')
      await pdfTabla({
        titulo: t.titulo, horizontal: t.cab.length > 5, archivo: nombreArchivo(t.titulo.replace(/\s+/g, '-'), 'pdf'), derecha: t.derecha,
        lineas: [`Obra: ${obra?.nombre}${casa ? ' · ' + nCasa(casa) : casas.length > 1 ? ' · todas las casas' : ''}`, `Del ${periodo}`, ...(vista === 'material' || vista === 'salidas' ? [] : [`${diasObra.length} día(s) con registro`])],
        cabecera: t.cab, filas: t.filas,
        pie: vista === 'personal' || vista === 'actividades' ? `La cantidad de cada grupo se reparte entre sus integrantes según las horas trabajadas. "Por jornada" = cantidad hecha en ${HJ} horas.` : undefined,
      })
    } catch { toast('No se pudo generar el PDF') }
  }
  function excel() {
    const t = tabla()
    descargarTexto(nombreArchivo(t.titulo.replace(/\s+/g, '-'), 'csv'), csv([t.cab, ...t.filas]))
  }
  function detalleExcel() {
    descargarTexto(nombreArchivo('Detalle-diario', 'csv'), csv([
      ['Fecha', 'Casa', 'Trabajador', 'Actividad', 'Dónde', 'Horas', 'Unidad', 'Cantidad (su parte)', 'Cantidad del grupo', 'Nota'],
      ...detalle.map((d) => [d.fecha, nCasa(d.g.casa_id), tById[d.tid]?.nombre, aById[d.g.actividad_id]?.nombre, d.g.lugar, d.horas, aById[d.g.actividad_id]?.unidad, d.cant ?? '', d.g.cantidad ?? '', d.g.nota]),
    ]))
  }

  return (
    <>
      <h2 style={{ marginTop: 4 }}>Informes</h2>
      <div className="card">
        <div className="grid2">
          <div><label htmlFor="d">Desde</label><input id="d" type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} /></div>
          <div><label htmlFor="h">Hasta</label><input id="h" type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} /></div>
        </div>
        <div className="fila envolver" style={{ marginTop: 8 }}>
          <button className="sm" onClick={() => { setDesde(lunes(hoy)); setHasta(hoy) }}>Esta semana</button>
          <button className="sm" onClick={() => { const l = sumarDias(lunes(hoy), -7); setDesde(l); setHasta(sumarDias(l, 6)) }}>Semana pasada</button>
          <button className="sm" onClick={() => { setDesde(hoy.slice(0, 8) + '01'); setHasta(hoy) }}>Este mes</button>
        </div>
        {casas.length > 1 && (<><label>Casa</label><ElegirCasa casas={casas} valor={casa} onCambiar={setCasa} opcional etiquetaVacia="Todas" /></>)}
      </div>

      <div className="pestanas">
        <button className={vista === 'personal' ? 'activa' : ''} onClick={() => setVista('personal')}>Rendimiento</button>
        <button className={vista === 'actividades' ? 'activa' : ''} onClick={() => setVista('actividades')}>Avance</button>
        <button className={vista === 'asistencia' ? 'activa' : ''} onClick={() => setVista('asistencia')}>Asistencia</button>
        <button className={vista === 'material' ? 'activa' : ''} onClick={() => setVista('material')}>Material</button>
        <button className={vista === 'salidas' ? 'activa' : ''} onClick={() => setVista('salidas')}>Salidas</button>
      </div>

      {datos === null ? <p className="vacio">Cargando…</p> : (
        <>
          <div className="fila" style={{ marginBottom: 12 }}>
            <button className="pri" style={{ flex: 1 }} onClick={pdf}>Descargar PDF</button>
            <button style={{ flex: 1 }} onClick={excel}>Excel</button>
            {vista !== 'material' && vista !== 'salidas' && <button className="sm" onClick={detalleExcel} title="Una fila por persona y día">Detalle diario</button>}
          </div>
          <p className="mute" style={{ marginTop: -4 }}>{vista === 'material' || vista === 'salidas' ? `Del ${periodo}.` : `${diasObra.length} día(s) con registro del ${periodo}.`}</p>

          {vista === 'personal' && (personal.length === 0 ? <div className="card vacio">No hay registros en estas fechas.</div> : personal.map((p) => (
            <div className="card" key={p.tid}>
              <div className="fila entre"><b>{p.nombre}</b><span className="mute">{p.dias} día(s) · {num(p.horas, 1)} h</span></div>
              <div className="scroll"><table style={{ marginTop: 6 }}>
                <thead><tr><th>Actividad</th><th className="n">Hecho</th><th className="n">Por jornada</th></tr></thead>
                <tbody>{p.acts.map((x, i) => (
                  <tr key={i}><td>{x.a?.nombre ?? '—'}<div className="mute">{num(x.h, 1)} h</div></td>
                    <td className="n">{num(x.c)} {x.a?.unidad}</td><td className="n">{x.rinde == null ? '—' : `${num(x.rinde)} ${x.a?.unidad}`}</td></tr>
                ))}</tbody>
              </table></div>
            </div>
          )))}

          {vista === 'actividades' && (actividades.length === 0 ? <div className="card vacio">No hay registros en estas fechas.</div> : (
            <div className="card scroll"><table>
              <thead><tr><th>Actividad</th><th className="n">En el periodo</th><th className="n">Por persona y jornada</th><th className="n">Acumulado</th></tr></thead>
              <tbody>{actividades.map((x, i) => (
                <tr key={i}><td>{x.a?.nombre ?? '—'}<div className="mute">{x.dias.size} día(s) · {num(x.hh, 1)} horas-hombre</div></td>
                  <td className="n">{num(x.c)} {x.a?.unidad}</td><td className="n">{x.rinde == null ? '—' : num(x.rinde)}</td><td className="n">{num(x.acu)}</td></tr>
              ))}</tbody>
            </table></div>
          ))}

          {vista === 'asistencia' && (
            <div className="card scroll"><table>
              <thead><tr><th>Trabajador</th><th className="n">Días</th><th className="n">Horas</th><th className="n">Sin trabajar</th></tr></thead>
              <tbody>{asistencia.map((x) => (
                <tr key={x.tid}><td>{x.nombre}{x.faltas.length > 0 && <div className="mute">{x.faltas.map(fechaCorta).join(', ')}</div>}</td>
                  <td className="n">{x.dias}</td><td className="n">{num(x.horas, 1)}</td><td className="n">{x.faltas.length || '—'}</td></tr>
              ))}</tbody>
            </table></div>
          )}

          {vista === 'salidas' && (sals === null ? <p className="vacio">Cargando…</p> : salidas.length === 0 ? <div className="card vacio">No hay salidas en estas fechas.</div> : salidas.map((q, k) => (
            <div className="card" key={k}>
              <div className="fila entre"><b>{q.nombre}</b>{q.tipo === 'contratista' ? <span className="chip ambar">contratista</span> : <span className="chip">trabajador</span>}</div>
              <div className="scroll"><table style={{ marginTop: 6 }}>
                <thead><tr><th>Material</th>{casas.length > 1 && <th>Casa</th>}<th className="n">Cantidad</th></tr></thead>
                <tbody>{q.filas.map((f, i) => <tr key={i}><td>{f.m?.nombre ?? '—'}</td>{casas.length > 1 && <td style={{ whiteSpace: "nowrap" }}>{f.casa}</td>}<td className="n">{num(f.c)} {f.m?.unidad}</td></tr>)}</tbody>
              </table></div>
            </div>
          )))}

          {vista === 'material' && (peds === null || sals === null ? <p className="vacio">Cargando…</p> : material.length === 0 ? <div className="card vacio">No hay pedidos ni salidas en estas fechas.</div> : (
            <div className="card scroll"><table>
              <thead><tr><th>Material</th><th className="n">Pedido</th><th className="n">Llegó</th><th className="n">Falta</th><th className="n">Salió</th></tr></thead>
              <tbody>{material.map((x, i) => (
                <tr key={i}><td>{x.m?.nombre ?? '—'}<div className="mute">{x.m?.unidad}</div></td>
                  <td className="n">{num(x.pedido)}</td><td className="n">{num(x.recibido)}</td><td className="n">{x.falta ? <b>{num(x.falta)}</b> : '—'}</td><td className="n">{num(x.salio)}</td></tr>
              ))}</tbody>
            </table></div>
          ))}
        </>
      )}
    </>
  )
}
