import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, subirFoto, urlFoto } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { EstadoPedido, Material, Pedido, Proveedor } from '../lib/tipos'
import Salidas from './Salidas'
import { buscar, indexar, normalizar } from '../lib/buscar'
import { csv, descargarTexto, fechaCorta, n4, num, siguienteLaborable } from '../lib/util'
import { BotonConfirmar, ElegirCasa, Modal, useToast } from '../components/ui'

const ESTADOS: Record<EstadoPedido, [string, string]> = {
  pendiente: ['Pendiente', 'ambar'], parcial: ['Llegó una parte', 'ambar'], recibido: ['Recibido', ''], anulado: ['Anulado', 'rojo'],
}
export const UNIDADES = ['u', 'saco', 'kg', 'lb', 'qq', 'm', 'm2', 'm3', 'galón', 'litro', 'caneca', 'rollo', 'caja', 'funda', 'par', 'juego', 'plancha', 'tira', 'varilla', 'tubo']

export default function Bodega() {
  const { obra, puede } = useSesion()
  const toast = useToast()
  const [vista, setVista] = useState<'pedidos' | 'nuevo' | 'salidas' | 'pdf'>(puede('pedir', 'recibir', 'compras') ? 'pedidos' : 'salidas')
  const [mats, setMats] = useState<Material[] | null>(null)
  const [peds, setPeds] = useState<Pedido[] | null>(null)
  const [editando, setEditando] = useState<Pedido | null>(null)
  const [proveedores, setProveedores] = useState<Proveedor[]>([])

  const cargarMats = useCallback(async () => {
    try { setMats(await api<Material[]>('materiales')) } catch (e) { toast((e as Error).message) }
  }, [])
  const cargarPeds = useCallback(async () => {
    if (!obra) return
    try { setPeds(await api<Pedido[]>('pedidos', { obra_id: obra.id })) } catch (e) { toast((e as Error).message) }
  }, [obra?.id])
  useEffect(() => { cargarMats() }, [cargarMats])
  useEffect(() => { setPeds(null); cargarPeds() }, [cargarPeds])
  useEffect(() => {
    if (!puede('compras')) return
    api<{ proveedores: Proveedor[] }>('catalogos').then((d) => setProveedores(d.proveedores)).catch((e) => toast((e as Error).message))
  }, [])
  const mById = useMemo(() => Object.fromEntries((mats ?? []).map((m) => [m.id, m])), [mats])
  const asignarProveedor = useCallback(async (materialId: string, proveedorId: string | null) => {
    try {
      const m = await api<Material>('asignarProveedor', { material_id: materialId, proveedor_id: proveedorId })
      setMats((prev) => (prev ?? []).map((x) => (x.id === m.id ? m : x)))
    } catch (e) { toast((e as Error).message) }
  }, [])

  if (!obra) return null
  return (
    <>
      <div className="pestanas">
        {puede('pedir', 'recibir', 'compras') && <button className={vista === 'pedidos' ? 'activa' : ''} onClick={() => setVista('pedidos')}>Pedidos</button>}
        {puede('pedir', 'compras') && <button className={vista === 'nuevo' ? 'activa' : ''} onClick={() => { setEditando(null); setVista('nuevo') }}>+ Nuevo pedido</button>}
        {puede('salidas', 'compras') && <button className={vista === 'salidas' ? 'activa' : ''} onClick={() => setVista('salidas')}>Salidas</button>}
        {puede('compras') && <button className={vista === 'pdf' ? 'activa' : ''} onClick={() => setVista('pdf')}>PDF de pedidos</button>}
      </div>

      {vista === 'pedidos' && <Pedidos peds={peds} mById={mById} recargar={cargarPeds} onEditar={(r) => { setEditando(r); setVista('nuevo') }} />}
      {vista === 'nuevo' && (mats === null ? <p className="vacio">Cargando materiales…</p> :
        <FormPedido key={editando?.id ?? 'nuevo'} mats={mats} inicial={editando} obraId={obra.id}
          onProductoNuevo={(m) => setMats([...(mats ?? []).filter((x) => x.id !== m.id), m])}
          onListo={() => { setEditando(null); setVista('pedidos'); cargarPeds() }} />)}
      {vista === 'salidas' && (mats === null ? <p className="vacio">Cargando materiales…</p> :
        <Salidas mats={mats} onProductoNuevo={(m) => setMats([...(mats ?? []).filter((x) => x.id !== m.id), m])} />)}
      {vista === 'pdf' && <PdfPedidos obraNombre={obra.nombre} peds={peds} mById={mById} proveedores={proveedores} onAsignarProveedor={asignarProveedor} />}
    </>
  )
}

// ------------------------------------------------------------------ lista de pedidos

function Pedidos({ peds, mById, recargar, onEditar }: { peds: Pedido[] | null; mById: Record<string, Material>; recargar: () => void; onEditar: (r: Pedido) => void }) {
  const { perfil, puede, todasCasas } = useSesion()
  const toast = useToast()
  const [abierto, setAbierto] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<'activos' | 'todos'>('activos')
  const [recibiendo, setRecibiendo] = useState<Pedido | null>(null)
  const [q, setQ] = useState('')

  async function anular(r: Pedido) {
    try { await api('anularPedido', { id: r.id }); toast(`Pedido N° ${n4(r.numero)} anulado`); recargar() }
    catch (e) { toast((e as Error).message) }
  }
  async function borrarRecepcion(id: string) {
    try { await api('borrarRecepcion', { id }); toast('Recepción borrada'); recargar() }
    catch (e) { toast((e as Error).message) }
  }

  if (peds === null) return <p className="vacio">Cargando pedidos…</p>
  const qn = normalizar(q)
  const lista = peds.filter((r) => (filtro === 'todos' || r.estado === 'pendiente' || r.estado === 'parcial') && (!qn
    || n4(r.numero).includes(qn) || normalizar(r.nota).includes(qn) || normalizar(r.creado_por_nombre).includes(qn)
    || r.items.some((i) => normalizar(mById[i.material_id]?.nombre).includes(qn) || normalizar(mById[i.material_id]?.codigo).includes(qn) || normalizar(i.nota).includes(qn))))
  return (
    <>
      <div className="fila entre">
        <h2>Pedidos de material</h2>
        <select aria-label="Mostrar" value={filtro} onChange={(e) => setFiltro(e.target.value as 'activos' | 'todos')} style={{ width: 'auto' }}>
          <option value="activos">Por llegar</option><option value="todos">Todos</option>
        </select>
      </div>
      <input type="search" autoComplete="off" aria-label="Buscar material o N° de pedido" placeholder="Buscar material o N° de pedido…"
        value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      {lista.length === 0 && <p className="vacio">{peds.length ? (qn ? 'No encontré ese material en los pedidos.' : 'No hay material por llegar.') : 'Todavía no hay pedidos.'}</p>}
      {lista.map((r) => {
        const [txt, cls] = ESTADOS[r.estado]
        const ver = abierto === r.id
        const cambiable = r.estado === 'pendiente' && r.recepciones.length === 0 && (r.creado_por === perfil?.id || puede('compras'))
        return (
          <div key={r.id} className={'card ' + (r.estado === 'recibido' ? 'verde' : r.estado === 'anulado' ? '' : 'ambar')}>
            <button className="cabecera" onClick={() => setAbierto(ver ? null : r.id)} aria-expanded={ver}>
              <span style={{ flex: 1 }}>
                <b>N° {n4(r.numero)}</b> {r.casa_id && <span className="chip">{todasCasas.find((c) => c.id === r.casa_id)?.nombre}</span>} <span className={'chip ' + cls}>{txt}</span> {r.urgente && r.estado !== 'anulado' && <span className="chip rojo">Urgente</span>}
                <span className="mute" style={{ display: 'block' }}>Llega: {fechaCorta(r.fecha_llegada)} · {r.items.length} material{r.items.length === 1 ? '' : 'es'} · pedido el {fechaCorta(r.fecha)} por {r.creado_por_nombre}</span>
              </span>
              <span className="mute">{ver ? '▲' : '▼'}</span>
            </button>
            {ver && (
              <>
                {r.nota && <p style={{ margin: '8px 0' }}>{r.nota}</p>}
                <div className="scroll"><table>
                  <thead><tr><th>Material</th><th className="n">Pedido</th><th className="n">Llegó</th></tr></thead>
                  <tbody>{r.items.map((i) => {
                    const m = mById[i.material_id]
                    const falta = i.cantidad - (i.recibido ?? 0)
                    return <tr key={i.id}>
                      <td>{m?.nombre ?? '(producto)'}<div className="mute">{m?.codigo}{i.nota && ` · ${i.nota}`}</div></td>
                      <td className="n">{num(i.cantidad)} {m?.unidad}</td>
                      <td className="n">{num(i.recibido)}{falta > 0 && (i.recibido ?? 0) > 0 && <div className="mute">faltan {num(falta)}</div>}</td>
                    </tr>
                  })}</tbody>
                </table></div>
                {r.recepciones.length > 0 && (
                  <details style={{ marginTop: 8 }}>
                    <summary className="mute">Llegadas registradas ({r.recepciones.length})</summary>
                    {r.recepciones.map((x) => (
                      <div key={x.id} className="fila entre" style={{ padding: '4px 0', borderTop: '1px solid var(--linea)' }}>
                        <span className="mute">{fechaCorta(x.fecha)} · {num(x.cantidad)} {mById[x.material_id]?.unidad} {mById[x.material_id]?.nombre} · {x.por}</span>
                        {(x.creado_por === perfil?.id || puede('compras')) && <BotonConfirmar className="sm peligro" onConfirmar={() => borrarRecepcion(x.id)}>Borrar</BotonConfirmar>}
                      </div>
                    ))}
                  </details>
                )}
                <div className="fila envolver" style={{ marginTop: 10 }}>
                  {puede('recibir') && (r.estado === 'pendiente' || r.estado === 'parcial') && <button className="sm pri" onClick={() => setRecibiendo(r)}>Registrar lo que llegó</button>}
                  {cambiable && <button className="sm" onClick={() => onEditar(r)}>Cambiar</button>}
                  {cambiable && <BotonConfirmar className="sm peligro" onConfirmar={() => anular(r)}>Anular</BotonConfirmar>}
                </div>
              </>
            )}
          </div>
        )
      })}
      {recibiendo && <Recibir r={recibiendo} mById={mById} onCerrar={() => setRecibiendo(null)} onListo={() => { setRecibiendo(null); recargar() }} />}
    </>
  )
}

function Recibir({ r, mById, onCerrar, onListo }: { r: Pedido; mById: Record<string, Material>; onCerrar: () => void; onListo: () => void }) {
  const { hoy } = useSesion()
  const toast = useToast()
  const [fecha, setFecha] = useState(hoy)
  const [cant, setCant] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const falta = (i: Pedido['items'][number]) => Math.max(0, i.cantidad - (i.recibido ?? 0))

  async function guardar() {
    const items = Object.entries(cant).map(([item_id, v]) => ({ item_id, cantidad: Number(v.replace(',', '.')) })).filter((i) => i.cantidad > 0)
    if (!items.length) return toast('Escribe cuánto llegó de al menos un material')
    setGuardando(true)
    try { await api('recibir', { pedido_id: r.id, fecha, items }); toast('Llegada registrada'); onListo() }
    catch (e) { toast((e as Error).message) }
    setGuardando(false)
  }
  return (
    <Modal titulo={`Llegada del pedido N° ${n4(r.numero)}`} onCerrar={onCerrar}>
      <label htmlFor="rf">Fecha de llegada</label>
      <input id="rf" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
      <div className="fila entre" style={{ marginTop: 12 }}>
        <b>¿Cuánto llegó?</b>
        <button className="sm" onClick={() => setCant(Object.fromEntries(r.items.filter((i) => falta(i) > 0).map((i) => [i.id, String(falta(i))])))}>Llegó todo</button>
      </div>
      {r.items.filter((i) => falta(i) > 0).map((i) => {
        const m = mById[i.material_id]
        return (
          <div key={i.id} className="linea">
            <div><b>{m?.nombre}</b><div className="mute">Pedido {num(i.cantidad)} {m?.unidad}{(i.recibido ?? 0) > 0 && ` · ya llegó ${num(i.recibido)}`}</div></div>
            <div className="fila">
              <input type="number" inputMode="decimal" step="any" min="0" aria-label={'Cantidad recibida de ' + m?.nombre} placeholder="0"
                value={cant[i.id] ?? ''} onChange={(e) => setCant({ ...cant, [i.id]: e.target.value })} style={{ width: 130 }} />
              <span className="mute">{m?.unidad}</span>
            </div>
          </div>
        )
      })}
      <button className="pri ancho" style={{ marginTop: 14 }} onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar llegada'}</button>
    </Modal>
  )
}

// ------------------------------------------------------------------ nuevo pedido

type Linea = { material_id: string; cantidad: string; nota: string }

function FormPedido({ mats, inicial, obraId, onProductoNuevo, onListo }: {
  mats: Material[]; inicial: Pedido | null; obraId: string; onProductoNuevo: (m: Material) => void; onListo: () => void
}) {
  const { hoy } = useSesion()
  const toast = useToast()
  const [lineas, setLineas] = useState<Linea[]>(inicial?.items.map((i) => ({ material_id: i.material_id, cantidad: String(i.cantidad), nota: i.nota ?? '' })) ?? [])
  const [llegada, setLlegada] = useState(inicial?.fecha_llegada ?? siguienteLaborable(hoy))
  const [urgente, setUrgente] = useState(inicial?.urgente ?? false)
  const [nota, setNota] = useState(inicial?.nota ?? '')
  const [guardando, setGuardando] = useState(false)
  const [crear, setCrear] = useState<string | null>(null)
  const [casaId, setCasaId] = useState(inicial?.casa_id ?? '')
  const { casas } = useSesion()
  const activos = useMemo(() => mats.filter((m) => m.activo), [mats])
  const idx = useMemo(() => indexar(activos), [activos])
  const mById = useMemo(() => Object.fromEntries(mats.map((m) => [m.id, m])), [mats])

  function agregar(m: Material) {
    if (!lineas.some((l) => l.material_id === m.id)) setLineas([...lineas, { material_id: m.id, cantidad: '', nota: '' }])
    setTimeout(() => (document.getElementById('cant_' + m.id) as HTMLInputElement | null)?.focus(), 50)
  }
  const cambiar = (i: number, c: Partial<Linea>) => setLineas(lineas.map((l, k) => (k === i ? { ...l, ...c } : l)))

  async function guardar() {
    const items = lineas.map((l) => ({ material_id: l.material_id, cantidad: Number(l.cantidad.replace(',', '.')), nota: l.nota.trim() }))
    if (!items.length) return toast('Agrega al menos un material')
    if (items.some((i) => !(i.cantidad > 0))) return toast('Falta la cantidad de algún material')
    if (!llegada) return toast('Elige la fecha en que debe llegar')
    setGuardando(true)
    try {
      const r = await api<{ numero: number }>('guardarPedido', { id: inicial?.id, obra_id: obraId, casa_id: casaId, fecha_llegada: llegada, urgente, nota, items })
      toast(inicial ? 'Pedido actualizado' : `Pedido N° ${n4(r.numero)} enviado`)
      onListo()
    } catch (e) { toast((e as Error).message) }
    setGuardando(false)
  }

  return (
    <>
      <h2>{inicial ? `Cambiar pedido N° ${n4(inicial.numero)}` : 'Nuevo pedido de material'}</h2>
      <BuscarMaterial idx={idx} onElegir={agregar} onCrear={(q) => setCrear(q)} />

      <div className="card verde">
        <h3>Materiales del pedido ({lineas.length})</h3>
        {lineas.length === 0 && <p className="mute">Busca arriba y toca cada material para agregarlo.</p>}
        {lineas.map((l, i) => {
          const m = mById[l.material_id]
          return (
            <div key={l.material_id} className="linea">
              <div className="fila entre">
                <b>{m?.nombre}</b>
                <button type="button" className="sm peligro" aria-label={'Quitar ' + m?.nombre} onClick={() => setLineas(lineas.filter((_, k) => k !== i))}>Quitar</button>
              </div>
              <div className="fila">
                <input id={'cant_' + l.material_id} aria-label={'Cantidad de ' + m?.nombre} type="number" inputMode="decimal" step="any" min="0" placeholder="Cantidad"
                  value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} style={{ width: 120 }} />
                <span className="mute" style={{ minWidth: 48 }}>{m?.unidad}</span>
                <input aria-label="Observación" placeholder="Observación (opcional)" value={l.nota} onChange={(e) => cambiar(i, { nota: e.target.value })} />
              </div>
            </div>
          )
        })}
        {casas.length > 1 && (<><label>Para qué casa (opcional)</label><ElegirCasa casas={casas} valor={casaId} onCambiar={setCasaId} opcional etiquetaVacia="General" /></>)}
        <div className="grid2" style={{ marginTop: 8 }}>
          <div>
            <label htmlFor="fl">Debe llegar el</label>
            <input id="fl" type="date" min={hoy} value={llegada} onChange={(e) => setLlegada(e.target.value)} />
          </div>
          <div>
            <label>Prioridad</label>
            <div className="fila">
              <button type="button" className={'sm' + (!urgente ? ' pri' : '')} style={{ flex: 1, minHeight: 46 }} onClick={() => setUrgente(false)}>Normal</button>
              <button type="button" className={'sm' + (urgente ? ' urgente' : '')} style={{ flex: 1, minHeight: 46 }} onClick={() => setUrgente(true)}>Urgente</button>
            </div>
          </div>
        </div>
        <label htmlFor="nota">Nota para compras (opcional)</label>
        <input id="nota" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Para la losa del jueves…" />
        <button className="pri ancho" style={{ marginTop: 14 }} onClick={guardar} disabled={guardando}>{guardando ? 'Enviando…' : inicial ? 'Guardar cambios' : 'Enviar pedido'}</button>
      </div>

      {crear !== null && <ProductoNuevo nombre={crear} idx={idx} onCerrar={() => setCrear(null)}
        onElegir={(m) => { setCrear(null); agregar(m) }}
        onCreado={(m) => { onProductoNuevo(m); setCrear(null); agregar(m) }} />}
    </>
  )
}

/** Buscador del catálogo con tolerancia a errores; si no está, permite crear el producto. */
export function BuscarMaterial({ idx, onElegir, onCrear, etiqueta = 'Buscar material' }: {
  idx: ReturnType<typeof indexar>; onElegir: (m: Material) => void; onCrear?: (texto: string) => void; etiqueta?: string
}) {
  const [q, setQ] = useState('')
  const resultados = useMemo(() => (q.trim().length >= 2 ? buscar(idx, q, 20) : []), [idx, q])
  return (
    <div className="card">
      <label htmlFor="buscar">{etiqueta}</label>
      <input id="buscar" type="search" autoComplete="off" placeholder="Ej.: cemento, varilla 12, codo 110…" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length >= 2 && (
        <div style={{ marginTop: 6 }}>
          {resultados.map((m) => (
            <button key={m.id} type="button" className="resultado" onClick={() => { onElegir(m); setQ('') }}>
              {m.foto_id && <img src={urlFoto(m.foto_id, 120)!} alt="" />}
              <span><b>{m.nombre}</b><span className="mute" style={{ display: 'block' }}>{m.unidad} · {m.categoria}</span></span>
              <span className="mas">+</span>
            </button>
          ))}
          {resultados.length === 0 && <p className="mute">No encontré “{q}”.</p>}
          {onCrear && <button type="button" className="sm" style={{ marginTop: 6 }} onClick={() => { onCrear(q); setQ('') }}>No está en la lista: crear producto nuevo</button>}
        </div>
      )}
    </div>
  )
}

export function ProductoNuevo({ nombre: inicial, idx, onCerrar, onElegir, onCreado }: {
  nombre: string; idx: ReturnType<typeof indexar>; onCerrar: () => void; onElegir: (m: Material) => void; onCreado: (m: Material) => void
}) {
  const toast = useToast()
  const [nombre, setNombre] = useState(inicial)
  const [unidad, setUnidad] = useState('u')
  const [foto, setFoto] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  // Busca parecidos palabra por palabra (basta que coincida una) para evitar duplicados.
  const parecidos = useMemo(() => {
    const vistos = new Map<string, Material>()
    nombre.split(/\s+/).filter((w) => w.length >= 3).forEach((w) => buscar(idx, w, 4).forEach((m) => vistos.set(m.id, m)))
    return [...vistos.values()].slice(0, 6)
  }, [nombre, idx])

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (nombre.trim().length < 3) return toast('Escribe el nombre del producto')
    setGuardando(true)
    try {
      const foto_id = foto ? await subirFoto(foto) : ''
      onCreado(await api<Material>('crearMaterial', { nombre, unidad, foto_id }))
      toast('Producto creado')
    } catch (err) { toast((err as Error).message) }
    setGuardando(false)
  }
  return (
    <Modal titulo="Producto nuevo" onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        <label htmlFor="pn">Nombre del producto</label>
        <input id="pn" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Tubo PVC desagüe 110 mm x 3 m" required />
        {parecidos.length > 0 && (
          <div className="card ambar" style={{ marginTop: 10 }}>
            <b>¿Es alguno de estos?</b>
            {parecidos.map((m) => (
              <button key={m.id} type="button" className="resultado" onClick={() => onElegir(m)}>
                <span><b>{m.nombre}</b><span className="mute" style={{ display: 'block' }}>{m.unidad}</span></span><span className="mas">usar</span>
              </button>
            ))}
          </div>
        )}
        <label htmlFor="pu">Unidad</label>
        <select id="pu" value={unidad} onChange={(e) => setUnidad(e.target.value)}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</select>
        <label htmlFor="pf">Foto de referencia (opcional)</label>
        <input id="pf" type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        <button className="pri ancho" style={{ marginTop: 14 }} disabled={guardando}>{guardando ? 'Creando…' : 'Crear y agregar al pedido'}</button>
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ PDF consolidado

function PdfPedidos({ obraNombre, peds, mById, proveedores, onAsignarProveedor }: {
  obraNombre: string; peds: Pedido[] | null; mById: Record<string, Material>
  proveedores: Proveedor[]; onAsignarProveedor: (materialId: string, proveedorId: string | null) => void
}) {
  const { hoy, perfil, todasCasas, casas } = useSesion()
  const nCasa = (id: string | null) => (id ? todasCasas.find((c) => c.id === id)?.nombre : '') || 'General'
  const toast = useToast()
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [soloFalta, setSoloFalta] = useState(true)
  const [filtroProv, setFiltroProv] = useState('todos') // 'todos' | 'sin' | id de proveedor
  const [q, setQ] = useState('')

  const provOrden = useMemo(() => [...proveedores].sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre)), [proveedores])
  const provById = useMemo(() => Object.fromEntries(proveedores.map((pr) => [pr.id, pr])), [proveedores])

  const filas = useMemo(() => {
    const g = new Map<string, { m?: Material; cantidad: number; llegada: string; urgente: boolean; casa: string; pedidos: Set<number>; notas: Set<string> }>()
    for (const r of peds ?? []) {
      if (r.estado === 'anulado' || r.fecha < desde || r.fecha > hasta) continue
      for (const i of r.items) {
        const c = soloFalta ? i.cantidad - (i.recibido ?? 0) : i.cantidad
        if (c <= 0) continue
        const k = `${i.material_id}|${r.fecha_llegada}|${r.urgente}|${r.casa_id ?? ''}`
        const o = g.get(k) ?? { m: mById[i.material_id], cantidad: 0, llegada: r.fecha_llegada, urgente: r.urgente, casa: nCasa(r.casa_id), pedidos: new Set(), notas: new Set() }
        o.cantidad += c; o.pedidos.add(r.numero); if (i.nota) o.notas.add(i.nota)
        g.set(k, o)
      }
    }
    return [...g.values()].sort((a, b) => Number(b.urgente) - Number(a.urgente) || a.llegada.localeCompare(b.llegada)
      || (a.m?.categoria ?? '').localeCompare(b.m?.categoria ?? '') || (a.m?.nombre ?? '').localeCompare(b.m?.nombre ?? ''))
  }, [peds, mById, desde, hasta, soloFalta, todasCasas])
  const filasFiltradas = useMemo(() => filas.filter((f) => {
    if (filtroProv === 'todos') return true
    if (filtroProv === 'sin') return !f.m?.proveedor_id
    return f.m?.proveedor_id === filtroProv
  }), [filas, filtroProv])
  const qn = normalizar(q)
  const filasMostradas = useMemo(() => (!qn ? filasFiltradas : filasFiltradas.filter((f) =>
    normalizar(f.m?.nombre).includes(qn) || normalizar(f.m?.codigo).includes(qn))), [filasFiltradas, qn])
  const conCasa = casas.length > 1
  const conProveedor = filtroProv === 'todos' || filtroProv === 'sin'
  const nombreProv = (id: string | null | undefined) => (id ? provById[id]?.nombre ?? 'Proveedor eliminado' : 'Sin asignar')
  const notas = (peds ?? []).filter((r) => r.estado !== 'anulado' && r.fecha >= desde && r.fecha <= hasta && r.nota).map((r) => `N° ${n4(r.numero)}: ${r.nota}`)
  const tabla = filasMostradas.map((f, k) => [k + 1, f.m?.codigo ?? '', f.m?.nombre ?? '', f.m?.unidad ?? '', num(f.cantidad), fechaCorta(f.llegada), f.urgente ? 'URGENTE' : 'Normal',
    ...(conCasa ? [f.casa] : []), ...(conProveedor ? [nombreProv(f.m?.proveedor_id)] : []), [...f.pedidos].sort((a, b) => a - b).map(n4).join(', '), [...f.notas].join(' · ')])
  const periodo = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`
  const sufijoProv = filtroProv === 'todos' ? '' : filtroProv === 'sin' ? '_sin-proveedor' : `_${nombreProv(filtroProv).replace(/[^a-zA-Z0-9]+/g, '-')}`
  const tituloProv = filtroProv === 'todos' ? '' : filtroProv === 'sin' ? ' · Sin proveedor asignado' : ` · Cotizar a ${nombreProv(filtroProv)}`

  async function pdf() {
    try {
      const { pdfTabla } = await import('../lib/pdf')
      await pdfTabla({
        titulo: 'Material solicitado' + tituloProv, horizontal: true, archivo: `Material-solicitado${sufijoProv}_${desde}_${hasta}.pdf`,
        lineas: [`Obra: ${obraNombre}`, `Pedidos del ${periodo}`, soloFalta ? 'Solo lo que falta llegar' : 'Todo lo pedido', `Generado por ${perfil?.nombre ?? ''}`],
        cabecera: ['#', 'Código', 'Material', 'Unidad', 'Cantidad', 'Debe llegar', 'Prioridad', ...(conCasa ? ['Casa'] : []), ...(conProveedor ? ['Proveedor'] : []), 'Pedido N°', 'Observación'],
        filas: tabla, derecha: [4], resaltar: (f) => f[6] === 'URGENTE',
        pie: notas.length ? 'Notas de los pedidos:\n' + notas.join('\n') : undefined,
      })
    } catch { toast('No se pudo generar el PDF') }
  }
  function excel() {
    descargarTexto(`Material-solicitado${sufijoProv}_${desde}_${hasta}.csv`, csv([
      ['Código', 'Material', 'Unidad', 'Cantidad', 'Debe llegar', 'Prioridad', 'Casa', ...(conProveedor ? ['Proveedor'] : []), 'Pedido N°', 'Observación'],
      ...filasMostradas.map((f) => [f.m?.codigo, f.m?.nombre, f.m?.unidad, f.cantidad, f.llegada, f.urgente ? 'Urgente' : 'Normal', f.casa,
        ...(conProveedor ? [nombreProv(f.m?.proveedor_id)] : []), [...f.pedidos].map(n4).join(', '), [...f.notas].join(' · ')]),
    ]))
  }

  if (peds === null) return <p className="vacio">Cargando pedidos…</p>
  return (
    <>
      <h2>Material solicitado</h2>
      <div className="card">
        <p className="mute" style={{ marginTop: 0 }}>Une todos los pedidos de las fechas elegidas en una sola tabla. Si el mismo material se pidió varias veces para la misma fecha, se suma.</p>
        <div className="grid2">
          <div><label htmlFor="pd">Pedidos desde</label><input id="pd" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div><label htmlFor="ph">Hasta</label><input id="ph" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
        </div>
        <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={soloFalta} onChange={(e) => setSoloFalta(e.target.checked)} /> Solo lo que falta llegar</label>
        <label htmlFor="pprov">Proveedor</label>
        <select id="pprov" value={filtroProv} onChange={(e) => setFiltroProv(e.target.value)}>
          <option value="todos">Todos (lo que se pidió)</option>
          <option value="sin">Sin asignar</option>
          {provOrden.map((pr) => <option key={pr.id} value={pr.id}>{pr.nombre}{!pr.activo ? ' (oculto)' : ''}</option>)}
        </select>
        <label htmlFor="pq">Buscar material</label>
        <input id="pq" type="search" autoComplete="off" placeholder="Ej.: cemento, varilla 12…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="fila" style={{ marginTop: 10 }}>
          <button className="pri" style={{ flex: 1 }} onClick={pdf} disabled={!filasMostradas.length}>Descargar PDF</button>
          <button style={{ flex: 1 }} onClick={excel} disabled={!filasMostradas.length}>Excel</button>
        </div>
      </div>
      {filasMostradas.length === 0 ? (
        <p className="vacio">{qn ? 'No encontré ese material en lo pedido.' : `No hay material pedido en esas fechas${filtroProv !== 'todos' ? ' para ese proveedor' : ''}.`}</p>
      ) : (
        <div className="card scroll">
          <table>
            <thead><tr><th>Material</th><th className="n">Cantidad</th><th>Llega</th><th>Proveedor</th></tr></thead>
            <tbody>{filasMostradas.map((f, k) => (
              <tr key={k} className={f.urgente ? 'urgente' : ''}>
                <td>{f.m?.nombre}<div className="mute">{conCasa && `${f.casa} · `}Pedido {[...f.pedidos].map(n4).join(', ')}{f.notas.size > 0 && ' · ' + [...f.notas].join(' · ')}</div></td>
                <td className="n">{num(f.cantidad)} {f.m?.unidad}</td>
                <td>{fechaCorta(f.llegada)}{f.urgente && <div><span className="chip rojo">Urgente</span></div>}</td>
                <td>
                  <select aria-label={`Proveedor de ${f.m?.nombre ?? ''}`} style={{ width: 'auto' }}
                    value={f.m?.proveedor_id ?? ''} onChange={(e) => f.m && onAsignarProveedor(f.m.id, e.target.value || null)}>
                    <option value="">Sin asignar</option>
                    {provOrden.map((pr) => <option key={pr.id} value={pr.id}>{pr.nombre}</option>)}
                  </select>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  )
}
