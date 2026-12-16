import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ErrorConexion, subirFoto } from '../lib/api'
import { useSesion } from '../lib/sesion'
import { agregarCola, cacheGet, cacheSet, cancelarPendiente, uid } from '../lib/sincronia'
import type { Actividad, Grupo, Trabajador } from '../lib/tipos'
import { esLaborable, fechaLarga, mayuscula, num, repartir, sumarDias } from '../lib/util'
import { BotonConfirmar, ElegirCasa, Foto, Modal, useToast } from '../components/ui'

export default function Jornada() {
  const { obra, hoy, puede, horasJornada, casas, todasCasas } = useSesion()
  const toast = useToast()
  const [fecha, setFecha] = useState(hoy)
  const [grupos, setGrupos] = useState<Grupo[] | null>(null)
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [acts, setActs] = useState<Actividad[]>([])
  const [editando, setEditando] = useState<{ g: Grupo | null; pre?: string } | null>(null)
  const [copiando, setCopiando] = useState(false)

  useEffect(() => {
    api<{ trabajadores: Trabajador[]; actividades: Actividad[] }>('catalogos').then((c) => {
      const trabajadores = c.trabajadores.sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))
      const actividades = c.actividades.sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))
      setTrab(trabajadores); setActs(actividades)
      cacheSet('catalogos', { trabajadores, actividades })
    }).catch((e) => {
      if (e instanceof ErrorConexion) {
        const c = cacheGet<{ trabajadores: Trabajador[]; actividades: Actividad[] }>('catalogos')
        if (c) { setTrab(c.trabajadores); setActs(c.actividades); return }
      }
      toast((e as Error).message)
    })
  }, [])
  const claveDia = obra ? `dia_${obra.id}_${fecha}` : ''
  const cargar = useCallback(async () => {
    if (!obra) return
    try {
      const { grupos } = await api<{ grupos: Grupo[] }>('dia', { obra_id: obra.id, fecha })
      setGrupos(grupos); cacheSet(claveDia, grupos)
    } catch (e) {
      if (e instanceof ErrorConexion) {
        const c = cacheGet<Grupo[]>(claveDia)
        if (c) { setGrupos(c); return }
      }
      toast((e as Error).message)
    }
  }, [obra?.id, fecha])
  useEffect(() => { setGrupos(null); cargar() }, [cargar])
  /** Aplica localmente (sin ir al servidor) un grupo recién guardado u eliminado sin señal. */
  const aplicarLocal = useCallback((grupo: Grupo | null, idBorrado?: string) => {
    setGrupos((prev) => {
      const base = prev ?? []
      const next = idBorrado ? base.filter((g) => g.id !== idBorrado) : grupo ? [...base.filter((g) => g.id !== grupo.id), grupo] : base
      if (claveDia) cacheSet(claveDia, next)
      return next
    })
  }, [claveDia])

  const tById = useMemo(() => Object.fromEntries(trab.map((t) => [t.id, t])), [trab])
  const aById = useMemo(() => Object.fromEntries(acts.map((a) => [a.id, a])), [acts])
  const asignados = new Set((grupos ?? []).flatMap((g) => g.personas.map((p) => p.trabajador_id)))
  const sinAsignar = trab.filter((t) => t.activo && !asignados.has(t.id))
  const editable = fecha === hoy || (fecha < hoy && puede('corregir'))
  const sinAvance = (grupos ?? []).filter((g) => g.cantidad == null).length
  const nombreCasa = (id: string | null) => todasCasas.find((c) => c.id === id)?.nombre ?? 'Sin casa'
  /** Casa de cada trabajador ya asignado (para avisar si está en otro grupo). */
  const dondeEsta = useMemo(() => {
    const m: Record<string, string[]> = {}
    ;(grupos ?? []).forEach((g) => g.personas.forEach((p) => (m[p.trabajador_id] ??= []).push(g.id)))
    return m
  }, [grupos])
  const porCasa = useMemo(() => {
    const orden = (id: string | null) => { const i = todasCasas.findIndex((c) => c.id === id); return i < 0 ? 999 : i }
    const m = new Map<string | null, Grupo[]>()
    ;[...(grupos ?? [])].sort((a, b) => orden(a.casa_id) - orden(b.casa_id)).forEach((g) => m.set(g.casa_id, [...(m.get(g.casa_id) ?? []), g]))
    return [...m.entries()]
  }, [grupos, todasCasas])

  async function repetir() {
    if (!obra) return
    setCopiando(true)
    try {
      const r = await api<{ desde: string; grupos: number }>('repetirDia', { obra_id: obra.id, fecha })
      toast(`Se copiaron ${r.grupos} grupo(s) del ${fechaLarga(r.desde)}`); cargar()
    } catch (e) { toast((e as Error).message) }
    setCopiando(false)
  }

  return (
    <>
      <div className="fila entre" style={{ marginTop: 4 }}>
        <button className="sm" aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))}>◀</button>
        <div style={{ textAlign: 'center', flex: 1 }}>
          <h1 style={{ fontSize: 22 }}>{fecha === hoy ? 'Hoy, ' + fechaLarga(fecha) : mayuscula(fechaLarga(fecha))}</h1>
          <input type="date" aria-label="Elegir fecha" value={fecha} max={hoy} onChange={(e) => e.target.value && setFecha(e.target.value)}
            style={{ width: 'auto', minHeight: 34, padding: '2px 8px', fontSize: 14, marginTop: 4 }} />
        </div>
        <button className="sm" aria-label="Día siguiente" disabled={fecha >= hoy} onClick={() => setFecha(sumarDias(fecha, 1))}>▶</button>
      </div>
      {!esLaborable(fecha) && <p className="chip ambar" style={{ marginTop: 8 }}>Fin de semana: no es día de jornada normal.</p>}
      {!editable && <p className="mute" style={{ textAlign: 'center' }}>Solo lectura: para cambiar días pasados se necesita el permiso “Corregir días pasados”.</p>}

      {grupos === null ? <p className="vacio">Cargando…</p> : (
        <>
          <div className="kpis" style={{ marginTop: 12 }}>
            <div className="kpi"><b>{asignados.size}</b><span>personas trabajando</span></div>
            <div className="kpi"><b>{grupos.length}</b><span>grupos</span></div>
            <div className={'kpi' + (sinAvance ? ' alerta' : '')}><b>{sinAvance}</b><span>sin avance</span></div>
          </div>

          {grupos.length === 0 ? (
            <div className="card verde">
              <h3>En la mañana: ¿en qué trabaja cada uno?</h3>
              <p className="mute">Arma un grupo por cada actividad: elige la actividad, dónde y quiénes. Cada persona entra con {horasJornada} horas (7:00 a 12:00 y 13:00 a 17:00).</p>
              {editable && (
                <div className="fila envolver">
                  <button className="pri" style={{ flex: 1 }} onClick={() => setEditando({ g: null })}>+ Asignar grupo</button>
                  <button style={{ flex: 1 }} disabled={copiando} onClick={repetir}>{copiando ? 'Copiando…' : 'Repetir el último día'}</button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="fila entre"><h2>Grupos del día</h2>{editable && <button className="sm pri" onClick={() => setEditando({ g: null })}>+ Asignar grupo</button>}</div>
              {sinAvance > 0 && editable && <p className="mute" style={{ marginTop: -4 }}>En la tarde toca “Anotar avance” en cada grupo.</p>}
              {porCasa.map(([casaId, gs]) => (
                <div key={casaId ?? 'x'}>
                  {casas.length > 1 && <h3 className="titulo-casa">{nombreCasa(casaId)} <span className="mute">· {gs.reduce((s, g) => s + g.personas.length, 0)} personas</span></h3>}
                  {gs.map((g) => (
                    <TarjetaGrupo key={g.id} g={g} act={aById[g.actividad_id]} tById={tById} editable={editable} nombreCasa={nombreCasa(g.casa_id)}
                      onEditar={() => setEditando({ g })} onGuardado={cargar} onEncolado={aplicarLocal} />
                  ))}
                </div>
              ))}
            </>
          )}

          {sinAsignar.length > 0 && grupos.length > 0 && (
            <>
              <h2>Sin asignar ({sinAsignar.length})</h2>
              <div className="card">
                {sinAsignar.map((t) => editable
                  ? <button key={t.id} className="chip boton" onClick={() => setEditando({ g: null, pre: t.id })}>+ {t.nombre}</button>
                  : <span key={t.id} className="chip" style={{ margin: 3 }}>{t.nombre}</span>)}
                <p className="mute">Quien no está en ningún grupo cuenta como que no trabajó ese día.</p>
              </div>
            </>
          )}
        </>
      )}

      {editando && obra && (
        <FormGrupo obraId={obra.id} fecha={fecha} g={editando.g} pre={editando.pre} casas={casas}
          otroGrupo={(tid, gid) => (dondeEsta[tid] ?? []).filter((x) => x !== gid).map((x) => nombreCasa((grupos ?? []).find((g) => g.id === x)?.casa_id ?? null))} acts={acts.filter((a) => a.activo || a.id === editando.g?.actividad_id)}
          onActividadNueva={(a) => setActs([...acts.filter((x) => x.id !== a.id), a].sort((x, y) => (x.nombre ?? '').localeCompare(y.nombre ?? '')))}
          trab={trab} ocupados={asignados} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); cargar() }}
          onEncolado={(g, idBorrado) => { setEditando(null); aplicarLocal(g, idBorrado) }} />
      )}
    </>
  )
}

function TarjetaGrupo({ g, act, tById, editable, nombreCasa, onEditar, onGuardado, onEncolado }: {
  g: Grupo; act?: Actividad; tById: Record<string, Trabajador>; editable: boolean; nombreCasa: string
  onEditar: () => void; onGuardado: () => void; onEncolado: (g: Grupo) => void
}) {
  const { horasJornada } = useSesion()
  const toast = useToast()
  const [abierto, setAbierto] = useState(false)
  const [cantidad, setCantidad] = useState(g.cantidad?.toString() ?? '')
  const [horas, setHoras] = useState<Record<string, string>>({})
  const [nota, setNota] = useState(g.nota ?? '')
  const [foto, setFoto] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const u = act?.unidad ?? ''
  const reparto = repartir(g.cantidad, g.personas)

  function abrir() {
    setCantidad(g.cantidad?.toString() ?? '')
    setHoras(Object.fromEntries(g.personas.map((p) => [p.trabajador_id, String(p.horas)])))
    setNota(g.nota ?? ''); setFoto(null); setAbierto(true)
  }
  async function guardar() {
    const c = cantidad.replace(',', '.')
    if (c === '' || isNaN(Number(c)) || Number(c) < 0) return toast('Escribe la cantidad hecha (puede ser 0)')
    setGuardando(true)
    let foto_id = g.foto_id
    let sinFoto = false
    if (foto) {
      try { foto_id = await subirFoto(foto) }
      catch (e) {
        if (e instanceof ErrorConexion) sinFoto = true
        else { toast((e as Error).message); setGuardando(false); return }
      }
    }
    const personas = g.personas.map((p) => ({ trabajador_id: p.trabajador_id, horas: Number(String(horas[p.trabajador_id]).replace(',', '.')) || 0 }))
    const datos = { id: g.id, cantidad: Number(c), nota, foto_id, personas }
    try {
      await api('avanceGrupo', datos)
      toast(sinFoto ? 'Avance guardado (la foto no se pudo subir, intenta de nuevo con señal)' : 'Avance guardado')
      setAbierto(false); onGuardado()
    } catch (e) {
      if (e instanceof ErrorConexion) {
        agregarCola({ clave: g.id + ':avance', accion: 'avanceGrupo', datos, resumen: `Avance: ${act?.nombre ?? 'actividad'} · ${nombreCasa}` })
        toast('Sin señal: el avance se guardó en el teléfono' + (sinFoto ? ' (sin la foto)' : ''))
        setAbierto(false)
        onEncolado({ ...g, cantidad: Number(c), nota, foto_id, personas: g.personas.map((p) => ({ ...p, horas: personas.find((x) => x.trabajador_id === p.trabajador_id)?.horas ?? p.horas })) })
      } else toast((e as Error).message)
    }
    setGuardando(false)
  }

  return (
    <div className={'card ' + (g.cantidad == null ? 'ambar' : 'verde')}>
      <div className="fila entre" style={{ alignItems: 'flex-start' }}>
        <div>
          <h3>{act?.nombre ?? 'Actividad'}</h3>
          <div className="mute">{g.lugar || 'Sin lugar indicado'}</div>
        </div>
        {g.cantidad != null ? <span className="chip grande">{num(g.cantidad)} {u}</span> : <span className="chip ambar">sin avance</span>}
      </div>
      {!abierto && (
        <div style={{ margin: '8px 0' }}>
          {g.personas.map((p) => (
            <div key={p.trabajador_id} className="fila entre" style={{ padding: '3px 0' }}>
              <span>{tById[p.trabajador_id]?.nombre ?? '—'}</span>
              <span className="mute">{num(p.horas, 1)} h{g.cantidad != null && <> · {num(reparto[p.trabajador_id])} {u}</>}</span>
            </div>
          ))}
          {g.foto_id && <Foto id={g.foto_id} />}
          {g.nota && <p className="mute" style={{ margin: '4px 0 0' }}>{g.nota}</p>}
        </div>
      )}

      {editable && !abierto && (
        <div className="fila">
          <button className="sm" onClick={onEditar}>Cambiar grupo</button>
          <button className="sm pri" style={{ flex: 1 }} onClick={abrir}>{g.cantidad == null ? 'Anotar avance' : 'Corregir avance'}</button>
        </div>
      )}

      {abierto && (
        <div style={{ borderTop: '1px solid var(--linea)', marginTop: 8, paddingTop: 4 }}>
          <label htmlFor={'c' + g.id}>Cantidad hecha hoy por el grupo ({u})</label>
          <input id={'c' + g.id} type="number" inputMode="decimal" step="any" min="0" value={cantidad} onChange={(e) => setCantidad(e.target.value)} autoFocus />
          <label>Horas de cada uno</label>
          <p className="mute" style={{ margin: '-2px 0 4px' }}>Cambia solo si alguien trabajó menos o más de {horasJornada} h.</p>
          {g.personas.map((p) => (
            <div key={p.trabajador_id} className="fila entre" style={{ padding: '4px 0', borderTop: '1px solid var(--linea)' }}>
              <span>{tById[p.trabajador_id]?.nombre}</span>
              <input type="number" inputMode="decimal" step="0.5" min="0" max="16" aria-label={'Horas de ' + tById[p.trabajador_id]?.nombre}
                value={horas[p.trabajador_id] ?? ''} onChange={(e) => setHoras({ ...horas, [p.trabajador_id]: e.target.value })} style={{ width: 90, minHeight: 40 }} />
            </div>
          ))}
          <label htmlFor={'n' + g.id}>Nota (opcional)</label>
          <input id={'n' + g.id} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Faltó material, lluvia…" />
          <label htmlFor={'f' + g.id}>Foto (opcional)</label>
          <input id={'f' + g.id} type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
          <div className="fila" style={{ marginTop: 12 }}>
            <button onClick={() => setAbierto(false)}>Cancelar</button>
            <button className="pri" style={{ flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar avance'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

function FormGrupo({ obraId, fecha, g, pre, casas, otroGrupo, acts, trab, ocupados, onActividadNueva, onCerrar, onGuardado, onEncolado }: {
  obraId: string; fecha: string; g: Grupo | null; pre?: string; casas: { id: string; nombre: string }[]; otroGrupo: (tid: string, gid?: string) => string[]
  acts: Actividad[]; trab: Trabajador[]; ocupados: Set<string>
  onActividadNueva: (a: Actividad) => void; onCerrar: () => void; onGuardado: () => void; onEncolado: (g: Grupo | null, idBorrado?: string) => void
}) {
  const { horasJornada } = useSesion()
  const toast = useToast()
  const propios = new Set(g?.personas.map((p) => p.trabajador_id) ?? [])
  const [casaId, setCasaId] = useState(g?.casa_id ?? (casas.length === 1 ? casas[0].id : casas.find((c) => c.id === localStorage.getItem('ultimaCasa'))?.id ?? ''))
  const [actId, setActId] = useState(g?.actividad_id ?? '')
  const [lugar, setLugar] = useState(g?.lugar ?? '')
  const [sel, setSel] = useState<Set<string>>(new Set(g ? propios : pre ? [pre] : []))
  const [guardando, setGuardando] = useState(false)
  const [nueva, setNueva] = useState<{ nombre: string; unidad: string } | null>(null)
  const [creando, setCreando] = useState(false)
  const otro = (id: string) => ocupados.has(id) && !propios.has(id)
  const lista = trab.filter((t) => t.activo || propios.has(t.id)).sort((a, b) => Number(otro(a.id)) - Number(otro(b.id)))
  const toggle = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s) }

  async function guardar() {
    if (!casaId) return toast('Elige la casa')
    if (!actId) return toast('Elige la actividad')
    if (sel.size === 0) return toast('Elige al menos un trabajador')
    setGuardando(true)
    localStorage.setItem('ultimaCasa', casaId)
    const id = g?.id ?? uid()
    const datos = { id, obra_id: obraId, casa_id: casaId, fecha, actividad_id: actId, lugar, trabajadores: [...sel] }
    try {
      await api('guardarGrupo', datos)
      toast('Grupo guardado'); onGuardado()
    } catch (e) {
      if (e instanceof ErrorConexion) {
        const horasPrevias = Object.fromEntries((g?.personas ?? []).map((p) => [p.trabajador_id, p.horas]))
        const grupoLocal: Grupo = {
          id, obra_id: obraId, casa_id: casaId, fecha, actividad_id: actId, lugar: lugar || null,
          cantidad: g?.cantidad ?? null, nota: g?.nota ?? null, foto_id: g?.foto_id ?? null,
          personas: [...sel].map((tid) => ({ grupo_id: id, trabajador_id: tid, horas: horasPrevias[tid] ?? horasJornada, fecha })),
        }
        const nombreAct = acts.find((a) => a.id === actId)?.nombre ?? 'actividad'
        const nombreCasa = casas.find((c) => c.id === casaId)?.nombre ?? ''
        agregarCola({ clave: id, accion: 'guardarGrupo', datos, resumen: `${nombreAct} · ${nombreCasa}` })
        toast('Sin señal: se guardó en el teléfono, se enviará solo')
        onEncolado(grupoLocal)
      } else toast((e as Error).message)
    }
    setGuardando(false)
  }
  async function crearActividad() {
    if (!nueva) return
    if (nueva.nombre.trim().length < 3) return toast('Escribe el nombre de la actividad')
    if (!nueva.unidad.trim()) return toast('Escribe en qué se mide (m2, m3, kg…)')
    setCreando(true)
    try {
      const a = await api<Actividad>('guardarActividad', { fila: nueva })
      onActividadNueva(a); setActId(a.id); setNueva(null); toast('Actividad lista')
    } catch (e) { toast((e as Error).message) }
    setCreando(false)
  }
  async function quitar() {
    if (!g) return
    try { await api('borrarGrupo', { id: g.id }); toast('Grupo eliminado'); onGuardado() }
    catch (e) {
      if (e instanceof ErrorConexion) {
        // si el grupo (y su avance) se habían guardado sin señal y todavía no se enviaron, se cancelan sin más: nunca llegaron a existir en el servidor
        const creacionPendiente = cancelarPendiente(g.id)
        cancelarPendiente(g.id + ':avance')
        if (!creacionPendiente) {
          const nombreAct = acts.find((a) => a.id === g.actividad_id)?.nombre ?? 'actividad'
          const nombreCasa = casas.find((c) => c.id === g.casa_id)?.nombre ?? ''
          agregarCola({ clave: g.id + ':borrar', accion: 'borrarGrupo', datos: { id: g.id }, resumen: `Eliminar: ${nombreAct} · ${nombreCasa}` })
        }
        toast('Grupo eliminado (se confirma cuando haya señal)')
        onEncolado(null, g.id)
      } else toast((e as Error).message)
    }
  }

  return (
    <Modal titulo={g ? 'Cambiar grupo' : 'Asignar grupo'} onCerrar={onCerrar}>
      {casas.length > 1 && (<><label>Casa</label><ElegirCasa casas={casas} valor={casaId} onCambiar={setCasaId} /></>)}
      <label htmlFor="ga">Actividad</label>
      <select id="ga" value={actId} onChange={(e) => setActId(e.target.value)}>
        <option value="">Elegir actividad</option>
        {acts.map((a) => <option key={a.id} value={a.id}>{a.nombre} ({a.unidad})</option>)}
      </select>
      {!nueva ? (
        <button type="button" className="sm" style={{ marginTop: 6 }} onClick={() => setNueva({ nombre: '', unidad: 'm2' })}>+ No está: crear actividad nueva</button>
      ) : (
        <div className="card verde" style={{ marginTop: 8, marginBottom: 0 }}>
          <b>Actividad nueva</b>
          <label htmlFor="nan">Nombre</label>
          <input id="nan" value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} placeholder="Ej.: Picado de paredes" autoFocus />
          <label htmlFor="nau">Se mide en</label>
          <div className="fila envolver">
            {['m2', 'm3', 'm', 'kg', 'pto', 'u', 'h'].map((u) => (
              <button key={u} type="button" className={'sm' + (nueva.unidad === u ? ' pri' : '')} onClick={() => setNueva({ ...nueva, unidad: u })}>{u}</button>
            ))}
            <input id="nau" aria-label="Otra unidad" value={nueva.unidad} onChange={(e) => setNueva({ ...nueva, unidad: e.target.value })} style={{ width: 90, minHeight: 38 }} />
          </div>
          <div className="fila" style={{ marginTop: 10 }}>
            <button type="button" className="sm" onClick={() => setNueva(null)}>Cancelar</button>
            <button type="button" className="sm pri" style={{ flex: 1 }} onClick={crearActividad} disabled={creando}>{creando ? 'Creando…' : 'Crear y usar'}</button>
          </div>
        </div>
      )}
      <label htmlFor="gl">Dónde (opcional)</label>
      <input id="gl" value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder="Planta alta, fachada, eje 3…" />
      <label>Quiénes ({sel.size})</label>
      <div className="lista-check">
        {lista.map((t) => (
          <label key={t.id}>
            <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} />
            <span style={{ flex: 1 }}>{t.nombre} <span className="mute">{t.cargo}</span></span>
            {otro(t.id) && <span className="chip ambar">{casas.length > 1 ? 'también en ' + [...new Set(otroGrupo(t.id, g?.id))].join(', ') : 'en otro grupo'}</span>}
          </label>
        ))}
        {lista.length === 0 && <p className="mute">Agrega trabajadores en Ajustes.</p>}
      </div>
      <div className="fila" style={{ marginTop: 12 }}>
        {g && <BotonConfirmar onConfirmar={quitar}>Eliminar</BotonConfirmar>}
        <button className="pri" style={{ flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </Modal>
  )
}
