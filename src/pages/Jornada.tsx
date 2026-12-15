import { useCallback, useEffect, useMemo, useState } from 'react'
import { subirFoto, supabase } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import type { Cuadrilla, Jornada as TJornada, Rubro, Trabajador } from '../lib/tipos'
import { fechaLarga, hoy, num, repartir } from '../lib/util'
import { BotonConfirmar, Foto, Modal, useToast } from '../components/ui'

export default function Jornada() {
  const { obra, perfil } = useSesion()
  const toast = useToast()
  const [fecha, setFecha] = useState(hoy())
  const [jornada, setJornada] = useState<TJornada | null>(null)
  const [cuadrillas, setCuadrillas] = useState<Cuadrilla[]>([])
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [rubros, setRubros] = useState<Rubro[]>([])
  const [cargando, setCargando] = useState(true)
  const [editando, setEditando] = useState<Cuadrilla | 'nueva' | null>(null)

  const cargar = useCallback(async () => {
    if (!obra) return
    setCargando(true)
    const [t, r, j] = await Promise.all([
      supabase.from('trabajadores').select('*').order('nombre'),
      supabase.from('rubros').select('*').eq('obra_id', obra.id).order('codigo'),
      supabase.from('jornadas').select('*').eq('obra_id', obra.id).eq('fecha', fecha).maybeSingle(),
    ])
    setTrab(t.data ?? [])
    setRubros(r.data ?? [])
    setJornada(j.data)
    if (j.data) {
      const c = await supabase.from('cuadrillas').select('*, cuadrilla_miembros(*)').eq('jornada_id', j.data.id).order('creado_en')
      setCuadrillas((c.data as Cuadrilla[]) ?? [])
    } else setCuadrillas([])
    setCargando(false)
  }, [obra?.id, fecha])
  useEffect(() => { cargar() }, [cargar])

  const tById = useMemo(() => Object.fromEntries(trab.map((t) => [t.id, t])), [trab])
  const rById = useMemo(() => Object.fromEntries(rubros.map((r) => [r.id, r])), [rubros])
  const asignados = new Set(cuadrillas.flatMap((c) => c.cuadrilla_miembros.map((m) => m.trabajador_id)))
  const sinAsignar = trab.filter((t) => t.activo && !asignados.has(t.id))
  const editable = jornada && (jornada.estado === 'abierta' || perfil?.rol === 'admin')
  const pendientes = cuadrillas.filter((c) => c.avance == null).length

  async function abrir() {
    if (!obra) return
    const { error } = await supabase.from('jornadas').insert({ obra_id: obra.id, fecha, abierta_por: perfil?.id })
    if (error) return toast('No se pudo abrir la jornada')
    toast('Jornada abierta'); cargar()
  }
  async function cambiarEstado(estado: 'abierta' | 'cerrada') {
    if (!jornada) return
    const extra = estado === 'cerrada' ? { cerrada_por: perfil?.id, cerrada_en: new Date().toISOString() } : { cerrada_por: null, cerrada_en: null }
    const { error } = await supabase.from('jornadas').update({ estado, ...extra }).eq('id', jornada.id)
    if (error) return toast('No se pudo cambiar el estado')
    toast(estado === 'cerrada' ? 'Jornada cerrada' : 'Jornada reabierta'); cargar()
  }
  async function guardarObs(campo: 'clima' | 'observaciones', valor: string) {
    if (!jornada || (jornada[campo] ?? '') === valor) return
    await supabase.from('jornadas').update({ [campo]: valor }).eq('id', jornada.id)
  }

  if (!obra) return <div className="card">Crea una obra en Ajustes para empezar.</div>

  return (
    <>
      <div className="fila entre envolver" style={{ marginTop: 4 }}>
        <div>
          <h1 style={{ textTransform: 'capitalize' }}>{fechaLarga(fecha)}</h1>
          {jornada && <span className={'chip ' + (jornada.estado === 'abierta' ? 'ambar' : '')}>{jornada.estado === 'abierta' ? 'Jornada abierta' : 'Jornada cerrada'}</span>}
        </div>
        <input type="date" aria-label="Fecha" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ width: 'auto' }} />
      </div>

      {cargando ? <p className="vacio">Cargando…</p> : !jornada ? (
        <div className="card verde" style={{ marginTop: 14 }}>
          <h3>Apertura de jornada</h3>
          <p className="mute">En la mañana abre la jornada y arma las cuadrillas: quién trabaja con quién y en qué rubro.</p>
          {rubros.length === 0 && <p className="chip ambar">Primero agrega los rubros de la obra en Ajustes.</p>}
          <button className="pri ancho" onClick={abrir} disabled={rubros.length === 0}>Abrir jornada</button>
        </div>
      ) : (
        <>
          <div className="kpis" style={{ marginTop: 14 }}>
            <div className="kpi"><b>{asignados.size}</b><span>personas en obra</span></div>
            <div className="kpi"><b>{cuadrillas.length}</b><span>cuadrillas</span></div>
            <div className="kpi"><b>{pendientes}</b><span>sin cierre</span></div>
          </div>

          <div className="fila entre"><h2>Cuadrillas</h2>{editable && <button className="sm pri" onClick={() => setEditando('nueva')}>+ Nueva cuadrilla</button>}</div>
          {cuadrillas.length === 0 && <div className="card vacio">Aún no hay cuadrillas. Crea la primera con “Nueva cuadrilla”.</div>}
          {cuadrillas.map((c) => (
            <TarjetaCuadrilla key={c.id} c={c} rubro={rById[c.rubro_id]} tById={tById} editable={!!editable}
              onEditar={() => setEditando(c)} onGuardado={cargar} obraId={obra.id} />
          ))}

          {sinAsignar.length > 0 && (
            <>
              <h2>Sin asignar hoy ({sinAsignar.length})</h2>
              <div className="card">{sinAsignar.map((t) => <span key={t.id} className="chip" style={{ margin: 3 }}>{t.nombre}</span>)}
                <p className="mute">Si alguien faltó, déjalo sin asignar: el informe lo cuenta como ausente.</p></div>
            </>
          )}

          <h2>Observaciones del día</h2>
          <div className="card">
            <label htmlFor="clima">Clima</label>
            <input id="clima" defaultValue={jornada.clima ?? ''} disabled={!editable} onBlur={(e) => guardarObs('clima', e.target.value)} placeholder="Soleado, lluvia en la tarde…" />
            <label htmlFor="obs">Novedades</label>
            <textarea id="obs" rows={3} defaultValue={jornada.observaciones ?? ''} disabled={!editable} onBlur={(e) => guardarObs('observaciones', e.target.value)} placeholder="Falta de material, visitas, incidentes…" />
          </div>

          {jornada.estado === 'abierta' ? (
            <div className="card verde">
              <h3>Cierre de jornada</h3>
              <p className="mute">{pendientes > 0 ? `Falta registrar el avance de ${pendientes} cuadrilla(s).` : 'Todas las cuadrillas tienen su avance. Ya puedes cerrar.'}</p>
              <button className="pri ancho" disabled={pendientes > 0 || cuadrillas.length === 0} onClick={() => cambiarEstado('cerrada')}>Cerrar jornada</button>
            </div>
          ) : perfil?.rol === 'admin' && (
            <BotonConfirmar className="" onConfirmar={() => cambiarEstado('abierta')}>Reabrir jornada</BotonConfirmar>
          )}
        </>
      )}

      {editando && jornada && (
        <FormCuadrilla jornadaId={jornada.id} c={editando === 'nueva' ? null : editando} rubros={rubros.filter((r) => r.activo)} trab={trab}
          ocupados={asignados} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); cargar() }} />
      )}
    </>
  )
}

function TarjetaCuadrilla({ c, rubro, tById, editable, onEditar, onGuardado, obraId }: {
  c: Cuadrilla; rubro?: Rubro; tById: Record<string, Trabajador>; editable: boolean; onEditar: () => void; onGuardado: () => void; obraId: string
}) {
  const toast = useToast()
  const [avance, setAvance] = useState(c.avance?.toString() ?? '')
  const [horas, setHoras] = useState<Record<string, string>>(Object.fromEntries(c.cuadrilla_miembros.map((m) => [m.trabajador_id, String(m.horas)])))
  const [manual, setManual] = useState<Record<string, string>>(Object.fromEntries(c.cuadrilla_miembros.map((m) => [m.trabajador_id, m.avance_manual?.toString() ?? ''])))
  const [verManual, setVerManual] = useState(c.cuadrilla_miembros.some((m) => m.avance_manual != null))
  const [nota, setNota] = useState(c.nota_cierre ?? '')
  const [foto, setFoto] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [abierto, setAbierto] = useState(false)

  const miembros = c.cuadrilla_miembros.map((m) => ({
    trabajador_id: m.trabajador_id, horas: Number(horas[m.trabajador_id]) || 0,
    avance_manual: verManual && manual[m.trabajador_id] !== '' ? Number(manual[m.trabajador_id]) : null,
  }))
  const reparto = repartir(Number(avance) || 0, miembros)
  const u = rubro?.unidad ?? ''

  async function guardar() {
    if (avance === '') return toast('Escribe el avance de la cuadrilla (puede ser 0)')
    setGuardando(true)
    try {
      const foto_path = foto ? await subirFoto(foto, `${obraId}/cuadrillas`) : c.foto_path
      const { error } = await supabase.from('cuadrillas').update({ avance: Number(avance), nota_cierre: nota || null, foto_path }).eq('id', c.id)
      if (error) throw error
      for (const m of miembros) {
        const { error: e2 } = await supabase.from('cuadrilla_miembros').update({ horas: m.horas, avance_manual: m.avance_manual })
          .eq('cuadrilla_id', c.id).eq('trabajador_id', m.trabajador_id)
        if (e2) throw e2
      }
      toast('Avance guardado'); setAbierto(false); onGuardado()
    } catch { toast('No se pudo guardar. Revisa la conexión.') }
    setGuardando(false)
  }

  return (
    <div className={'card ' + (c.avance == null ? 'ambar' : 'verde')}>
      <div className="fila entre" style={{ alignItems: 'flex-start' }}>
        <div>
          <h3>{rubro ? `${rubro.codigo ? rubro.codigo + ' · ' : ''}${rubro.nombre}` : 'Rubro'}</h3>
          <div className="mute">{[c.frente, c.actividad].filter(Boolean).join(' · ') || 'Sin frente indicado'}</div>
        </div>
        {c.avance != null ? <span className="chip">{num(c.avance)} {u}</span> : <span className="chip ambar">sin cierre</span>}
      </div>
      <div style={{ margin: '8px 0' }}>
        {c.cuadrilla_miembros.map((m) => (
          <div key={m.trabajador_id} className="fila entre" style={{ padding: '3px 0' }}>
            <span>{tById[m.trabajador_id]?.nombre ?? '—'} <span className="mute">{tById[m.trabajador_id]?.cargo}</span></span>
            <span className="mute">{num(m.horas, 1)} h{c.avance != null && <> · {num(reparto[m.trabajador_id])} {u}</>}</span>
          </div>
        ))}
      </div>
      {c.foto_path && <Foto path={c.foto_path} />}
      {c.nota_cierre && <p className="mute">{c.nota_cierre}</p>}

      {editable && !abierto && (
        <div className="fila">
          <button className="sm" onClick={onEditar}>Editar cuadrilla</button>
          <button className="sm pri" onClick={() => setAbierto(true)}>{c.avance == null ? 'Registrar avance' : 'Corregir avance'}</button>
        </div>
      )}

      {abierto && (
        <div style={{ borderTop: '1px solid var(--linea)', marginTop: 8, paddingTop: 4 }}>
          <label htmlFor={'av' + c.id}>Avance de la cuadrilla ({u})</label>
          <input id={'av' + c.id} type="number" inputMode="decimal" step="any" min="0" value={avance} onChange={(e) => setAvance(e.target.value)} />
          <div className="miembro" style={{ borderTop: 0 }}><b className="mute">Trabajador</b><b className="mute">Horas</b><b className="mute">{verManual ? 'Avance' : 'Le toca'}</b></div>
          {c.cuadrilla_miembros.map((m) => (
            <div key={m.trabajador_id} className="miembro">
              <span>{tById[m.trabajador_id]?.nombre}</span>
              <input type="number" inputMode="decimal" step="0.5" min="0" max="24" aria-label="Horas" value={horas[m.trabajador_id]} onChange={(e) => setHoras({ ...horas, [m.trabajador_id]: e.target.value })} />
              {verManual
                ? <input type="number" inputMode="decimal" step="any" min="0" aria-label="Avance individual" placeholder={num(reparto[m.trabajador_id])} value={manual[m.trabajador_id]} onChange={(e) => setManual({ ...manual, [m.trabajador_id]: e.target.value })} />
                : <span>{num(reparto[m.trabajador_id])} {u}</span>}
            </div>
          ))}
          <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={verManual} onChange={(e) => setVerManual(e.target.checked)} /> Ajustar el reparto a mano</label>
          <label htmlFor={'n' + c.id}>Nota (opcional)</label>
          <input id={'n' + c.id} value={nota} onChange={(e) => setNota(e.target.value)} />
          <label htmlFor={'f' + c.id}>Foto del avance (opcional)</label>
          <input id={'f' + c.id} type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
          <div className="fila" style={{ marginTop: 12 }}>
            <button onClick={() => setAbierto(false)}>Cancelar</button>
            <button className="pri" style={{ flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar avance'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

function FormCuadrilla({ jornadaId, c, rubros, trab, ocupados, onCerrar, onGuardado }: {
  jornadaId: string; c: Cuadrilla | null; rubros: Rubro[]; trab: Trabajador[]; ocupados: Set<string>; onCerrar: () => void; onGuardado: () => void
}) {
  const toast = useToast()
  const propios = new Set(c?.cuadrilla_miembros.map((m) => m.trabajador_id) ?? [])
  const [rubroId, setRubroId] = useState(c?.rubro_id ?? '')
  const [frente, setFrente] = useState(c?.frente ?? '')
  const [actividad, setActividad] = useState(c?.actividad ?? '')
  const [sel, setSel] = useState<Set<string>>(new Set(propios))
  const [guardando, setGuardando] = useState(false)
  const lista = trab.filter((t) => t.activo || propios.has(t.id))
    .sort((a, b) => Number(ocupados.has(a.id) && !propios.has(a.id)) - Number(ocupados.has(b.id) && !propios.has(b.id)))

  const toggle = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s) }

  async function guardar() {
    if (!rubroId) return toast('Elige el rubro')
    if (sel.size === 0) return toast('Elige al menos un trabajador')
    setGuardando(true)
    try {
      let id = c?.id
      if (id) {
        const { error } = await supabase.from('cuadrillas').update({ rubro_id: rubroId, frente: frente || null, actividad: actividad || null }).eq('id', id)
        if (error) throw error
        const quitar = [...propios].filter((t) => !sel.has(t))
        if (quitar.length) await supabase.from('cuadrilla_miembros').delete().eq('cuadrilla_id', id).in('trabajador_id', quitar)
      } else {
        const { data, error } = await supabase.from('cuadrillas').insert({ jornada_id: jornadaId, rubro_id: rubroId, frente: frente || null, actividad: actividad || null }).select('id').single()
        if (error) throw error
        id = data.id
      }
      const nuevos = [...sel].filter((t) => !propios.has(t)).map((t) => ({ cuadrilla_id: id, trabajador_id: t, horas: 8 }))
      if (nuevos.length) { const { error } = await supabase.from('cuadrilla_miembros').insert(nuevos); if (error) throw error }
      toast('Cuadrilla guardada'); onGuardado()
    } catch { toast('No se pudo guardar la cuadrilla') }
    setGuardando(false)
  }
  async function borrar() {
    if (!c) return
    const { error } = await supabase.from('cuadrillas').delete().eq('id', c.id)
    if (error) return toast('No se pudo eliminar')
    toast('Cuadrilla eliminada'); onGuardado()
  }

  return (
    <Modal titulo={c ? 'Editar cuadrilla' : 'Nueva cuadrilla'} onCerrar={onCerrar}>
      <label htmlFor="cr">Rubro</label>
      <select id="cr" value={rubroId} onChange={(e) => setRubroId(e.target.value)}>
        <option value="">Elegir rubro</option>
        {rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo ? r.codigo + ' · ' : ''}{r.nombre} ({r.unidad})</option>)}
      </select>
      <div className="grid2">
        <div><label htmlFor="cf">Frente</label><input id="cf" value={frente} onChange={(e) => setFrente(e.target.value)} placeholder="Bloque A, 2.º piso" /></div>
        <div><label htmlFor="ca">Actividad</label><input id="ca" value={actividad} onChange={(e) => setActividad(e.target.value)} placeholder="Paredes eje 3" /></div>
      </div>
      <label>Integrantes ({sel.size})</label>
      <div className="lista-check">
        {lista.map((t) => {
          const otra = ocupados.has(t.id) && !propios.has(t.id)
          return (
            <label key={t.id}>
              <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} />
              <span style={{ flex: 1 }}>{t.nombre} <span className="mute">{t.cargo}</span></span>
              {otra && <span className="chip ambar">en otra cuadrilla</span>}
            </label>
          )
        })}
        {lista.length === 0 && <p className="mute">Agrega trabajadores en Ajustes.</p>}
      </div>
      <p className="mute">Las horas son 8 por defecto; en el cierre puedes ajustarlas si alguien trabajó medio día o en dos cuadrillas.</p>
      <div className="fila" style={{ marginTop: 12 }}>
        {c && <BotonConfirmar onConfirmar={borrar}>Eliminar</BotonConfirmar>}
        <button className="pri" style={{ flex: 1 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </Modal>
  )
}
