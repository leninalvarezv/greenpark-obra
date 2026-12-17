import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { Contratista, Material, Salida, Trabajador } from '../lib/tipos'
import { indexar, normalizar } from '../lib/buscar'
import { fechaCorta, n4, num } from '../lib/util'
import { BotonConfirmar, ElegirCasa, useToast } from '../components/ui'
import { BuscarMaterial, ProductoNuevo } from './Bodega'

export const ESPECIALIDADES = ['Eléctrico', 'Ceramiquero', 'Plomero', 'Pintor', 'Gypsum', 'Carpintero', 'Aluminio y vidrio']

type Personas = { trabajadores: Trabajador[]; contratistas: Contratista[] }

export default function Salidas({ mats, onProductoNuevo }: { mats: Material[]; onProductoNuevo: (m: Material) => void }) {
  const { obra, puede, perfil, todasCasas, casas } = useSesion()
  const toast = useToast()
  const [sals, setSals] = useState<Salida[] | null>(null)
  const [personas, setPersonas] = useState<Personas | null>(null)
  const [nueva, setNueva] = useState(false)
  const [filtroCasa, setFiltroCasa] = useState('')
  const [cuantas, setCuantas] = useState(30)
  const [q, setQ] = useState('')
  const mById = useMemo(() => Object.fromEntries(mats.map((m) => [m.id, m])), [mats])
  const nCasa = (id: string | null) => todasCasas.find((c) => c.id === id)?.nombre ?? '—'

  const cargar = useCallback(async () => {
    if (!obra) return
    try { setSals(await api<Salida[]>('salidas', { obra_id: obra.id })) } catch (e) { toast((e as Error).message) }
  }, [obra?.id])
  useEffect(() => { setSals(null); cargar() }, [cargar])
  const cargarPersonas = () => api<Personas>('catalogos').then(setPersonas).catch((e) => toast((e as Error).message))
  useEffect(() => { cargarPersonas() }, [])

  async function borrar(s: Salida) {
    try { await api('borrarSalida', { id: s.id }); toast(`Salida N° ${n4(s.numero)} borrada`); cargar() } catch (e) { toast((e as Error).message) }
  }

  if (nueva && personas && obra) return (
    <FormSalida obraId={obra.id} mats={mats} personas={personas} onProductoNuevo={onProductoNuevo}
      onContratista={(c) => setPersonas({ ...personas, contratistas: [...personas.contratistas.filter((x) => x.id !== c.id), c] })}
      onCancelar={() => setNueva(false)} onListo={() => { setNueva(false); cargar() }} />
  )

  const qn = normalizar(q)
  const lista = (sals ?? []).filter((s) => (!filtroCasa || s.casa_id === filtroCasa) && (!qn
    || n4(s.numero).includes(qn) || normalizar(s.retira_nombre).includes(qn) || normalizar(s.nota).includes(qn)
    || s.items.some((i) => normalizar(mById[i.material_id]?.nombre).includes(qn) || normalizar(mById[i.material_id]?.codigo).includes(qn) || normalizar(i.nota).includes(qn))))
  return (
    <>
      <div className="fila entre">
        <h2>Salidas de bodega</h2>
        {puede('salidas') && <button className="sm pri" onClick={() => setNueva(true)} disabled={!personas}>+ Registrar salida</button>}
      </div>
      {casas.length > 1 && <ElegirCasa casas={casas} valor={filtroCasa} onCambiar={setFiltroCasa} opcional etiquetaVacia="Todas" />}
      <input type="search" autoComplete="off" aria-label="Buscar material o N° de salida" placeholder="Buscar material o N° de salida…"
        value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      {sals === null ? <p className="vacio">Cargando…</p> : lista.length === 0 ? <p className="vacio">{sals.length ? (qn ? 'No encontré ese material en las salidas.' : 'No hay salidas para esa casa.') : 'Todavía no hay salidas registradas.'}</p> : (
        <>
          {lista.slice(0, cuantas).map((s) => {
            const reciente = Date.now() - new Date(s.creado_en).getTime() < 24 * 3600e3
            return (
              <div key={s.id} className="card">
                <div className="fila entre" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <b>N° {n4(s.numero)}</b> <span className="chip">{nCasa(s.casa_id)}</span>
                    <div className="mute">{fechaCorta(s.fecha)} · retira <b style={{ color: 'var(--negro)' }}>{s.retira_nombre}</b>
                      {s.retira_tipo === 'contratista' && <span className="chip ambar" style={{ marginInlineStart: 4 }}>contratista</span>}</div>
                  </div>
                </div>
                <div style={{ marginTop: 6 }}>
                  {s.items.map((i) => (
                    <div key={i.id} className="fila entre" style={{ padding: '3px 0', borderTop: '1px solid var(--linea)' }}>
                      <span>{mById[i.material_id]?.nombre ?? '(producto)'}{i.nota && <span className="mute"> · {i.nota}</span>}</span>
                      <b style={{ whiteSpace: 'nowrap' }}>{num(i.cantidad)} {mById[i.material_id]?.unidad}</b>
                    </div>
                  ))}
                </div>
                {s.nota && <p className="mute" style={{ margin: '6px 0 0' }}>{s.nota}</p>}
                <div className="fila entre" style={{ marginTop: 6 }}>
                  <span className="mute">Registró {s.registrado_por}</span>
                  {(puede('compras') || (s.creado_por === perfil?.id && reciente)) && <BotonConfirmar className="sm peligro" onConfirmar={() => borrar(s)}>Borrar</BotonConfirmar>}
                </div>
              </div>
            )
          })}
          {lista.length > cuantas && <button className="ancho" onClick={() => setCuantas(cuantas + 30)}>Ver más</button>}
        </>
      )}
    </>
  )
}

type Linea = { material_id: string; cantidad: string; nota: string }

function FormSalida({ obraId, mats, personas, onProductoNuevo, onContratista, onCancelar, onListo }: {
  obraId: string; mats: Material[]; personas: Personas; onProductoNuevo: (m: Material) => void; onContratista: (c: Contratista) => void
  onCancelar: () => void; onListo: () => void
}) {
  const { hoy, casas, puede } = useSesion()
  const toast = useToast()
  const [casaId, setCasaId] = useState(casas.length === 1 ? casas[0].id : '')
  const [tipo, setTipo] = useState<'trabajador' | 'contratista'>('trabajador')
  const [quien, setQuien] = useState<{ id: string; nombre: string } | null>(null)
  const [qp, setQp] = useState('')
  const [nuevoC, setNuevoC] = useState<{ nombre: string; especialidad: string } | null>(null)
  const [fecha, setFecha] = useState(hoy)
  const [lineas, setLineas] = useState<Linea[]>([])
  const [nota, setNota] = useState('')
  const [crear, setCrear] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const activos = useMemo(() => mats.filter((m) => m.activo), [mats])
  const idx = useMemo(() => indexar(activos), [activos])
  const mById = useMemo(() => Object.fromEntries(mats.map((m) => [m.id, m])), [mats])

  const candidatos = (tipo === 'trabajador'
    ? personas.trabajadores.filter((t) => t.activo).map((t) => ({ id: t.id, nombre: t.nombre, extra: t.cargo }))
    : personas.contratistas.filter((c) => c.activo).map((c) => ({ id: c.id, nombre: c.nombre, extra: c.especialidad })))
    .filter((x) => !qp.trim() || normalizar(`${x.nombre} ${x.extra ?? ''}`).includes(normalizar(qp)))
    .sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))

  function agregar(m: Material) {
    if (!lineas.some((l) => l.material_id === m.id)) setLineas([...lineas, { material_id: m.id, cantidad: '', nota: '' }])
    setTimeout(() => (document.getElementById('sal_' + m.id) as HTMLInputElement | null)?.focus(), 50)
  }
  const cambiar = (i: number, c: Partial<Linea>) => setLineas(lineas.map((l, k) => (k === i ? { ...l, ...c } : l)))

  async function crearContratista() {
    if (!nuevoC || nuevoC.nombre.trim().length < 3) return toast('Escribe el nombre del contratista')
    try {
      const c = await api<Contratista>('guardarContratista', { fila: nuevoC })
      onContratista(c); setQuien({ id: c.id, nombre: c.nombre }); setNuevoC(null); setQp('')
    } catch (e) { toast((e as Error).message) }
  }

  async function guardar() {
    if (!casaId) return toast('Elige para qué casa sale el material')
    if (!quien) return toast('Elige quién retira el material')
    const items = lineas.map((l) => ({ material_id: l.material_id, cantidad: Number(l.cantidad.replace(',', '.')), nota: l.nota.trim() }))
    if (!items.length) return toast('Agrega al menos un material')
    if (items.some((i) => !(i.cantidad > 0))) return toast('Falta la cantidad de algún material')
    setGuardando(true)
    try {
      const r = await api<{ numero: number }>('guardarSalida', { obra_id: obraId, casa_id: casaId, retira_tipo: tipo, retira_id: quien.id, fecha, nota, items })
      toast(`Salida N° ${n4(r.numero)} registrada`); onListo()
    } catch (e) { toast((e as Error).message) }
    setGuardando(false)
  }

  return (
    <>
      <div className="fila entre"><h2>Registrar salida</h2><button className="sm" onClick={onCancelar}>Cancelar</button></div>
      <div className="card">
        {casas.length > 1 && (<><label style={{ marginTop: 0 }}>¿Para qué casa?</label><ElegirCasa casas={casas} valor={casaId} onCambiar={setCasaId} /></>)}

        <label>¿Quién retira?</label>
        {quien ? (
          <div className="fila entre elegido">
            <span><b>{quien.nombre}</b> <span className="mute">({tipo})</span></span>
            <button type="button" className="sm" onClick={() => setQuien(null)}>Cambiar</button>
          </div>
        ) : (
          <>
            <div className="fila">
              <button type="button" className={'sm' + (tipo === 'trabajador' ? ' pri' : '')} style={{ flex: 1 }} onClick={() => { setTipo('trabajador'); setNuevoC(null) }}>Trabajador</button>
              <button type="button" className={'sm' + (tipo === 'contratista' ? ' pri' : '')} style={{ flex: 1 }} onClick={() => setTipo('contratista')}>Contratista</button>
            </div>
            <input type="search" aria-label="Buscar quién retira" placeholder={tipo === 'trabajador' ? 'Buscar trabajador…' : 'Buscar contratista…'} value={qp} onChange={(e) => setQp(e.target.value)} style={{ marginTop: 8 }} />
            <div className="lista-personas">
              {candidatos.map((x) => (
                <button key={x.id} type="button" className="resultado" onClick={() => { setQuien({ id: x.id, nombre: x.nombre }); setQp('') }}>
                  <span><b>{x.nombre}</b>{x.extra && <span className="mute" style={{ display: 'block' }}>{x.extra}</span>}</span><span className="mas">›</span>
                </button>
              ))}
              {candidatos.length === 0 && <p className="mute">{tipo === 'contratista' && !personas.contratistas.length ? 'Todavía no hay contratistas.' : 'No hay coincidencias.'}</p>}
            </div>
            {tipo === 'contratista' && (puede('salidas', 'personal')) && (!nuevoC ? (
              <button type="button" className="sm" style={{ marginTop: 6 }} onClick={() => setNuevoC({ nombre: qp, especialidad: '' })}>+ Nuevo contratista</button>
            ) : (
              <div className="card verde" style={{ marginTop: 8, marginBottom: 0 }}>
                <b>Contratista nuevo</b>
                <label htmlFor="cn">Nombre</label>
                <input id="cn" value={nuevoC.nombre} onChange={(e) => setNuevoC({ ...nuevoC, nombre: e.target.value })} placeholder="Ej.: Juan Loja" autoFocus />
                <label>Especialidad</label>
                <div className="fila envolver">
                  {ESPECIALIDADES.map((e) => <button key={e} type="button" className={'sm' + (nuevoC.especialidad === e ? ' pri' : '')} onClick={() => setNuevoC({ ...nuevoC, especialidad: e })}>{e}</button>)}
                </div>
                <div className="fila" style={{ marginTop: 10 }}>
                  <button type="button" className="sm" onClick={() => setNuevoC(null)}>Cancelar</button>
                  <button type="button" className="sm pri" style={{ flex: 1 }} onClick={crearContratista}>Crear y elegir</button>
                </div>
              </div>
            ))}
          </>
        )}

        <label htmlFor="sf">Fecha</label>
        <input id="sf" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
      </div>

      <BuscarMaterial idx={idx} onElegir={agregar} onCrear={puede('pedir', 'compras') ? (q) => setCrear(q) : undefined} etiqueta="Material que sale" />

      <div className="card verde">
        <h3>Materiales ({lineas.length})</h3>
        {lineas.length === 0 && <p className="mute">Busca arriba y toca cada material.</p>}
        {lineas.map((l, i) => {
          const m = mById[l.material_id]
          return (
            <div key={l.material_id} className="linea">
              <div className="fila entre">
                <b>{m?.nombre}</b>
                <button type="button" className="sm peligro" aria-label={'Quitar ' + m?.nombre} onClick={() => setLineas(lineas.filter((_, k) => k !== i))}>Quitar</button>
              </div>
              <div className="fila">
                <input id={'sal_' + l.material_id} aria-label={'Cantidad de ' + m?.nombre} type="number" inputMode="decimal" step="any" min="0" placeholder="Cantidad"
                  value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} style={{ width: 120 }} />
                <span className="mute" style={{ minWidth: 48 }}>{m?.unidad}</span>
                <input aria-label="Observación" placeholder="Observación (opcional)" value={l.nota} onChange={(e) => cambiar(i, { nota: e.target.value })} />
              </div>
            </div>
          )
        })}
        <label htmlFor="sn">Nota (opcional)</label>
        <input id="sn" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Para el tablero de la planta alta…" />
        <button className="pri ancho" style={{ marginTop: 14 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Registrar salida'}</button>
      </div>

      {crear !== null && <ProductoNuevo nombre={crear} idx={idx} onCerrar={() => setCrear(null)}
        onElegir={(m) => { setCrear(null); agregar(m) }}
        onCreado={(m) => { onProductoNuevo(m); setCrear(null); agregar(m) }} />}
    </>
  )
}
