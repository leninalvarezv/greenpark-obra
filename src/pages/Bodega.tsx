import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, salir, subirFoto, urlFoto } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { EstadoMaterial, EstadoReq, Material, ReqItem, Requerimiento } from '../lib/tipos'
import { buscar, indexar, normalizar } from '../lib/buscar'
import { hoy, num } from '../lib/util'
import { BotonConfirmar, Modal, useToast } from '../components/ui'

const ESTADOS_REQ: Record<EstadoReq, [string, string]> = {
  pendiente: ['Pendiente', 'ambar'], cotizando: ['En cotización', ''], comprado: ['Comprado', ''], anulado: ['Anulado', 'rojo'],
}
const ESTADOS_MAT: Record<EstadoMaterial, [string, string]> = {
  aprobado: ['Aprobado', ''], revision: ['Por revisar', 'ambar'], nuevo: ['Nuevo', 'ambar'], inactivo: ['Inactivo', 'rojo'],
}
const UNIDADES = ['u', 'saco', 'kg', 'lb', 'qq', 'm', 'm2', 'm3', 'gl', 'lt', 'caneca', 'rollo', 'caja', 'par', 'juego', 'plancha', 'tira', 'varilla']
const n4 = (n: number) => String(n).padStart(4, '0')

export default function Bodega() {
  const { obra, perfil } = useSesion()
  const toast = useToast()
  const esAdmin = perfil?.rol === 'admin'
  const [vista, setVista] = useState<'pedidos' | 'nuevo' | 'catalogo'>('pedidos')
  const [mats, setMats] = useState<Material[] | null>(null)
  const [reqs, setReqs] = useState<Requerimiento[] | null>(null)
  const [editando, setEditando] = useState<Requerimiento | null>(null)

  const cargarMats = useCallback(async () => {
    try { setMats(await api<Material[]>('materiales')) } catch (e) { toast((e as Error).message) }
  }, [])
  const cargarReqs = useCallback(async () => {
    if (!obra) return
    try { setReqs(await api<Requerimiento[]>('requerimientos', { obra_id: obra.id })) } catch (e) { toast((e as Error).message) }
  }, [obra?.id])
  useEffect(() => { cargarMats() }, [cargarMats])
  useEffect(() => { setReqs(null); cargarReqs() }, [cargarReqs])

  const mById = useMemo(() => Object.fromEntries((mats ?? []).map((m) => [m.id, m])), [mats])
  const pendientesRev = (mats ?? []).filter((m) => m.estado === 'nuevo' || m.estado === 'revision').length

  if (!obra) return <div className="card">No tienes una obra asignada. Pide al administrador que te agregue.</div>

  return (
    <>
      <div className="fila envolver" style={{ marginTop: 4 }}>
        <button className={vista === 'pedidos' ? 'pri sm' : 'sm'} onClick={() => setVista('pedidos')}>Pedidos</button>
        <button className={vista === 'nuevo' ? 'pri sm' : 'sm'} onClick={() => { setEditando(null); setVista('nuevo') }}>+ Nuevo pedido</button>
        {esAdmin && <button className={vista === 'catalogo' ? 'pri sm' : 'sm'} onClick={() => setVista('catalogo')}>Catálogo {pendientesRev > 0 && <span className="chip ambar">{pendientesRev}</span>}</button>}
      </div>

      {vista === 'pedidos' && <Pedidos reqs={reqs} mById={mById} obraNombre={obra.nombre} recargar={cargarReqs}
        onEditar={(r) => { setEditando(r); setVista('nuevo') }} />}
      {vista === 'nuevo' && (mats === null ? <p className="vacio">Cargando catálogo…</p> :
        <FormPedido key={editando?.id ?? 'nuevo'} mats={mats} inicial={editando} obraId={obra.id}
          onProductoNuevo={(m) => setMats([...(mats ?? []), m])}
          onListo={() => { setEditando(null); setVista('pedidos'); cargarReqs() }} />)}
      {vista === 'catalogo' && esAdmin && <Catalogo mats={mats} recargar={cargarMats} />}

      {perfil?.rol === 'bodeguero' && <button style={{ marginTop: 18 }} onClick={salir}>Cerrar sesión</button>}
    </>
  )
}

// ------------------------------------------------------------------ pedidos

function Pedidos({ reqs, mById, obraNombre, recargar, onEditar }: {
  reqs: Requerimiento[] | null; mById: Record<string, Material>; obraNombre: string; recargar: () => void; onEditar: (r: Requerimiento) => void
}) {
  const { perfil } = useSesion()
  const toast = useToast()
  const [abierto, setAbierto] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<'activos' | 'todos'>('activos')
  const esBod = perfil?.rol === 'bodeguero'

  async function estado(r: Requerimiento, e: EstadoReq) {
    try { await api('estadoRequerimiento', { id: r.id, estado: e }); toast(`Pedido ${n4(r.numero)}: ${ESTADOS_REQ[e][0].toLowerCase()}`); recargar() }
    catch (err) { toast((err as Error).message) }
  }
  async function pdf(r: Requerimiento) {
    const { pdfRequerimiento } = await import('../lib/pdf')
    await pdfRequerimiento(r, obraNombre, r.items.map((i) => {
      const m = mById[i.material_id]
      return { codigo: m?.codigo ?? '', nombre: m?.nombre ?? '(producto eliminado)', unidad: m?.unidad ?? '', cantidad: i.cantidad, nota: i.nota ?? '',
        foto: m?.foto_id && m.estado !== 'aprobado' ? `https://drive.google.com/file/d/${m.foto_id}/view` : null }
    }))
  }

  if (reqs === null) return <p className="vacio">Cargando pedidos…</p>
  const lista = reqs.filter((r) => filtro === 'todos' || r.estado === 'pendiente' || r.estado === 'cotizando')
  return (
    <>
      <div className="fila entre">
        <h2>Pedidos de material</h2>
        <select aria-label="Filtro" value={filtro} onChange={(e) => setFiltro(e.target.value as 'activos' | 'todos')} style={{ width: 'auto' }}>
          <option value="activos">Pendientes y en cotización</option><option value="todos">Todos</option>
        </select>
      </div>
      {lista.length === 0 && <p className="vacio">{reqs.length ? 'No hay pedidos pendientes.' : 'Todavía no hay pedidos. Toca "+ Nuevo pedido".'}</p>}
      {lista.map((r) => {
        const [txt, cls] = ESTADOS_REQ[r.estado]
        const ver = abierto === r.id
        const puedeEditar = r.estado === 'pendiente' && (!esBod || r.creado_por === perfil?.id) || perfil?.rol === 'admin' && r.estado !== 'anulado'
        return (
          <div key={r.id} className={'card ' + (r.estado === 'pendiente' ? 'ambar' : r.estado === 'cotizando' ? 'verde' : '')}>
            <div className="fila entre envolver" onClick={() => setAbierto(ver ? null : r.id)} style={{ cursor: 'pointer' }}>
              <div>
                <h3>N° {n4(r.numero)} <span className={'chip ' + cls}>{txt}</span></h3>
                <div className="mute">{r.fecha} · {r.items.length} ítem{r.items.length === 1 ? '' : 's'} · {r.creado_por_nombre}{r.fecha_necesaria && ` · para el ${r.fecha_necesaria}`}</div>
              </div>
              <span className="mute">{ver ? '▲' : '▼'}</span>
            </div>
            {ver && (
              <>
                {r.nota && <p style={{ margin: '8px 0' }}>{r.nota}</p>}
                <div className="scroll"><table>
                  <thead><tr><th>Material</th><th className="n">Cant.</th><th>Und.</th></tr></thead>
                  <tbody>{r.items.map((i, k) => {
                    const m = mById[i.material_id]
                    return <tr key={k}><td>{m?.nombre ?? '(producto eliminado)'} {m && m.estado !== 'aprobado' && <span className={'chip ' + ESTADOS_MAT[m.estado][1]}>{ESTADOS_MAT[m.estado][0]}</span>}
                      <div className="mute">{m?.codigo}{i.nota && ` · ${i.nota}`}</div></td><td className="n">{num(i.cantidad)}</td><td>{m?.unidad}</td></tr>
                  })}</tbody>
                </table></div>
                <div className="fila envolver" style={{ marginTop: 10 }}>
                  <button className="sm pri" onClick={() => pdf(r)}>Descargar PDF</button>
                  {puedeEditar && <button className="sm" onClick={() => onEditar(r)}>Editar</button>}
                  {!esBod && r.estado === 'pendiente' && <button className="sm" onClick={() => estado(r, 'cotizando')}>Enviado a cotizar</button>}
                  {!esBod && r.estado === 'cotizando' && <button className="sm" onClick={() => estado(r, 'comprado')}>Marcar comprado</button>}
                  {!esBod && (r.estado === 'comprado' || r.estado === 'cotizando') && <button className="sm" onClick={() => estado(r, 'pendiente')}>Volver a pendiente</button>}
                  {(r.estado === 'pendiente' && (!esBod || r.creado_por === perfil?.id) || !esBod && r.estado === 'cotizando') &&
                    <BotonConfirmar onConfirmar={() => estado(r, 'anulado')}>Anular</BotonConfirmar>}
                </div>
              </>
            )}
          </div>
        )
      })}
    </>
  )
}

// ------------------------------------------------------------------ nuevo pedido

type Linea = { material_id: string; cantidad: string; nota: string }

function FormPedido({ mats, inicial, obraId, onProductoNuevo, onListo }: {
  mats: Material[]; inicial: Requerimiento | null; obraId: string; onProductoNuevo: (m: Material) => void; onListo: () => void
}) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [lineas, setLineas] = useState<Linea[]>(inicial?.items.map((i) => ({ material_id: i.material_id, cantidad: String(i.cantidad), nota: i.nota ?? '' })) ?? [])
  const [fechaNec, setFechaNec] = useState(inicial?.fecha_necesaria ?? '')
  const [nota, setNota] = useState(inicial?.nota ?? '')
  const [guardando, setGuardando] = useState(false)
  const [crear, setCrear] = useState(false)
  const activos = useMemo(() => mats.filter((m) => m.estado !== 'inactivo'), [mats])
  const idx = useMemo(() => indexar(activos), [activos])
  const mById = useMemo(() => Object.fromEntries(mats.map((m) => [m.id, m])), [mats])
  const resultados = useMemo(() => (q.trim().length >= 2 ? buscar(idx, q, 25) : []), [idx, q])

  function agregar(m: Material) {
    if (!lineas.some((l) => l.material_id === m.id)) setLineas([...lineas, { material_id: m.id, cantidad: '', nota: '' }])
    setQ('')
    setTimeout(() => (document.getElementById('cant_' + m.id) as HTMLInputElement | null)?.focus(), 50)
  }
  const cambiar = (i: number, c: Partial<Linea>) => setLineas(lineas.map((l, k) => (k === i ? { ...l, ...c } : l)))

  async function guardar() {
    const items: ReqItem[] = lineas.map((l) => ({ material_id: l.material_id, cantidad: Number(l.cantidad.replace(',', '.')), nota: l.nota.trim() || null }))
    if (!items.length) return toast('Agrega al menos un material')
    if (items.some((i) => !(i.cantidad > 0))) return toast('Falta la cantidad de algún material')
    setGuardando(true)
    try {
      const r = await api<{ numero: number }>('guardarRequerimiento', { id: inicial?.id, obra_id: obraId, fecha_necesaria: fechaNec || null, nota: nota.trim() || null, items })
      toast(inicial ? 'Pedido actualizado' : `Pedido N° ${n4(r.numero)} enviado`)
      onListo()
    } catch (e) { toast((e as Error).message) }
    setGuardando(false)
  }

  return (
    <>
      <h2>{inicial ? `Editar pedido N° ${n4(inicial.numero)}` : 'Nuevo pedido de material'}</h2>
      <div className="card">
        <label htmlFor="buscar">Buscar material</label>
        <input id="buscar" type="search" autoComplete="off" placeholder="Ej.: cemento, varilla 12, tubo pvc 110…" value={q} onChange={(e) => setQ(e.target.value)} />
        {q.trim().length >= 2 && (
          <div style={{ marginTop: 6 }}>
            {resultados.map((m) => (
              <button key={m.id} type="button" className="resultado" onClick={() => agregar(m)}>
                {m.foto_id && <img src={urlFoto(m.foto_id, 120)!} alt="" />}
                <span><b>{m.nombre}</b> {m.estado !== 'aprobado' && <span className={'chip ' + ESTADOS_MAT[m.estado][1]}>{ESTADOS_MAT[m.estado][0]}</span>}
                  <span className="mute" style={{ display: 'block' }}>{m.codigo} · {m.unidad} · {m.categoria}</span></span>
                <span className="mas">+</span>
              </button>
            ))}
            {resultados.length === 0 && <p className="mute">No encontré "{q}" en el catálogo.</p>}
            <button type="button" className="sm" style={{ marginTop: 6 }} onClick={() => setCrear(true)}>No está en la lista: crear producto nuevo</button>
          </div>
        )}
      </div>

      <div className="card verde">
        <h3>Materiales del pedido ({lineas.length})</h3>
        {lineas.length === 0 && <p className="mute">Busca arriba y toca cada material para agregarlo.</p>}
        {lineas.map((l, i) => {
          const m = mById[l.material_id]
          return (
            <div key={l.material_id} className="linea">
              <div className="fila entre">
                <div><b>{m?.nombre}</b><div className="mute">{m?.codigo}</div></div>
                <button type="button" className="sm peligro" aria-label={'Quitar ' + m?.nombre} onClick={() => setLineas(lineas.filter((_, k) => k !== i))}>Quitar</button>
              </div>
              <div className="fila">
                <input id={'cant_' + l.material_id} aria-label="Cantidad" type="number" inputMode="decimal" step="any" min="0" placeholder="Cantidad"
                  value={l.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} style={{ width: 120 }} />
                <span className="mute" style={{ minWidth: 48 }}>{m?.unidad}</span>
                <input aria-label="Observación" placeholder="Observación (opcional)" value={l.nota} onChange={(e) => cambiar(i, { nota: e.target.value })} />
              </div>
            </div>
          )
        })}
        <div className="grid2">
          <div><label htmlFor="fnec">¿Para cuándo se necesita?</label><input id="fnec" type="date" min={hoy()} value={fechaNec} onChange={(e) => setFechaNec(e.target.value)} /></div>
          <div><label htmlFor="nota">Nota del pedido</label><input id="nota" placeholder="Opcional" value={nota} onChange={(e) => setNota(e.target.value)} /></div>
        </div>
        <button className="pri ancho" style={{ marginTop: 14 }} disabled={guardando || !lineas.length} onClick={guardar}>
          {guardando ? 'Enviando…' : inicial ? 'Guardar cambios' : 'Enviar pedido'}
        </button>
      </div>
      {crear && <ProductoNuevo nombre={q} mats={mats} onCerrar={() => setCrear(false)} onCreado={(m) => { onProductoNuevo(m); agregar(m); setCrear(false) }} />}
    </>
  )
}

function ProductoNuevo({ nombre: inicial, mats, onCerrar, onCreado }: { nombre: string; mats: Material[]; onCerrar: () => void; onCreado: (m: Material) => void }) {
  const toast = useToast()
  const [nombre, setNombre] = useState(inicial.trim().replace(/^./, (c) => c.toUpperCase()))
  const [unidad, setUnidad] = useState('u')
  const [categoria, setCategoria] = useState('Sin categoría')
  const [foto, setFoto] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const categorias = useMemo(() => [...new Set(mats.map((m) => m.categoria || 'Sin categoría'))].sort(), [mats])
  const parecidos = useMemo(() => (nombre.trim().length >= 3 ? buscar(indexar(mats.filter((m) => m.estado !== 'inactivo')), nombre, 5) : []), [nombre, mats])

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (!foto) return toast('Toma una foto de referencia del producto')
    setGuardando(true)
    try {
      const foto_id = await subirFoto(foto)
      const m = await api<Material>('guardarMaterial', { fila: { nombre: nombre.trim(), unidad, categoria, foto_id } })
      toast(`Producto ${m.codigo} creado. El administrador lo revisará.`)
      onCreado(m)
    } catch (err) { toast((err as Error).message) }
    setGuardando(false)
  }
  return (
    <Modal titulo="Producto nuevo" onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        <label htmlFor="pn_nombre">Nombre del producto</label>
        <input id="pn_nombre" required minLength={3} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Varilla corrugada 12 mm x 12 m" />
        <p className="mute">Escribe marca, medida y presentación si las sabes.</p>
        {parecidos.length > 0 && (
          <div className="card ambar" style={{ padding: 10 }}>
            <b>¿Es alguno de estos?</b>
            {parecidos.map((m) => <button key={m.id} type="button" className="resultado" onClick={() => onCreado(m)}><span>{m.nombre}<span className="mute" style={{ display: 'block' }}>{m.codigo} · {m.unidad}</span></span><span className="mas">Usar</span></button>)}
          </div>
        )}
        <div className="grid2">
          <div><label htmlFor="pn_u">Unidad</label>
            <select id="pn_u" value={unidad} onChange={(e) => setUnidad(e.target.value)}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</select></div>
          <div><label htmlFor="pn_c">Categoría</label>
            <select id="pn_c" value={categoria} onChange={(e) => setCategoria(e.target.value)}>{categorias.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        <label htmlFor="pn_f">Foto de referencia</label>
        <input id="pn_f" type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        {foto && <img src={URL.createObjectURL(foto)} alt="Vista previa" style={{ maxWidth: 160, borderRadius: 8, marginTop: 8 }} />}
        <button className="pri ancho" style={{ marginTop: 14 }} disabled={guardando}>{guardando ? 'Guardando…' : 'Crear y agregar al pedido'}</button>
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ catálogo (administrador)

function Catalogo({ mats, recargar }: { mats: Material[] | null; recargar: () => Promise<void> }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<EstadoMaterial | 'todos'>('nuevo')
  const [edit, setEdit] = useState<Material | null>(null)
  const [importando, setImportando] = useState('')
  const [limite, setLimite] = useState(60)
  const idx = useMemo(() => indexar(mats ?? []), [mats])
  const cuenta = (e: EstadoMaterial) => (mats ?? []).filter((m) => m.estado === e).length

  const lista = useMemo(() => {
    const base = q.trim().length >= 2 ? buscar(idx, q, 200) : [...(mats ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre))
    return base.filter((m) => filtro === 'todos' || m.estado === filtro)
  }, [idx, q, filtro, mats])

  async function aprobar(m: Material) {
    try { await api('guardarMaterial', { fila: { ...m, estado: 'aprobado' } }); toast(`${m.codigo} aprobado`); recargar() }
    catch (e) { toast((e as Error).message) }
  }

  async function importar(file: File) {
    setImportando('Leyendo el archivo…')
    try {
      const { leerHojas } = await import('../lib/hojas')
      const filas = filasCatalogo(await leerHojas(file))
      if (!filas.length) throw new Error('No encontré las columnas "Código" y "Nombre único" en el archivo')
      setImportando(`Subiendo ${filas.length} productos… (puede tardar un minuto)`)
      const r = await api<{ nuevos: number; actualizados: number; revision: number; excluidos: number; unidos: number }>('importarMateriales', { filas })
      toast(`Catálogo cargado: ${r.nuevos} nuevos, ${r.actualizados} actualizados, ${r.revision} por revisar, ${r.unidos} unidos, ${r.excluidos} excluidos`)
      await recargar()
      setFiltro('revision')
    } catch (e) { toast((e as Error).message) }
    setImportando('')
  }

  if (mats === null) return <p className="vacio">Cargando catálogo…</p>
  return (
    <>
      <h2>Catálogo de materiales</h2>
      <div className="card">
        <p className="mute" style={{ marginTop: 0 }}>
          {mats.length} productos · {cuenta('aprobado')} aprobados · {cuenta('revision')} por revisar · {cuenta('nuevo')} nuevos del bodeguero.
          Para cargar o actualizar el catálogo sube el Excel del borrador (o un CSV con las mismas columnas). Cada fila se busca por su código.
        </p>
        <label className="fila" style={{ margin: 0 }}>
          <input type="file" accept=".xlsx,.csv" disabled={!!importando} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importar(f) }} />
        </label>
        {importando && <p className="chip ambar">{importando}</p>}
      </div>

      <div className="fila envolver">
        <input type="search" aria-label="Buscar en el catálogo" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 180 }} />
        <select aria-label="Estado" value={filtro} onChange={(e) => setFiltro(e.target.value as EstadoMaterial | 'todos')} style={{ flex: 1, minWidth: 150 }}>
          <option value="nuevo">Nuevos ({cuenta('nuevo')})</option>
          <option value="revision">Por revisar ({cuenta('revision')})</option>
          <option value="aprobado">Aprobados ({cuenta('aprobado')})</option>
          <option value="inactivo">Inactivos ({cuenta('inactivo')})</option>
          <option value="todos">Todos</option>
        </select>
      </div>
      <div className="card" style={{ marginTop: 10 }}>
        {lista.slice(0, limite).map((m) => (
          <div key={m.id} className="fila entre" style={{ padding: '8px 0', borderTop: '1px solid var(--linea)' }}>
            {m.foto_id && <a href={urlFoto(m.foto_id, 1600)!} target="_blank" rel="noreferrer"><img className="foto" src={urlFoto(m.foto_id, 160)!} alt={'Foto de ' + m.nombre} /></a>}
            <div style={{ flex: 1 }}>
              <b>{m.nombre}</b> <span className={'chip ' + ESTADOS_MAT[m.estado][1]}>{ESTADOS_MAT[m.estado][0]}</span>
              <div className="mute">{m.codigo} · {m.unidad} · {m.categoria}{m.ultimo_precio ? ` · $${num(m.ultimo_precio, 4)}` : ''}{m.ultimo_proveedor ? ` · ${m.ultimo_proveedor}` : ''}</div>
              {m.sinonimos && <div className="mute" style={{ fontSize: 12 }}>También: {m.sinonimos}</div>}
            </div>
            <div className="fila">
              {(m.estado === 'nuevo' || m.estado === 'revision') && <button className="sm pri" onClick={() => aprobar(m)}>Aprobar</button>}
              <button className="sm" onClick={() => setEdit(m)}>Editar</button>
            </div>
          </div>
        ))}
        {lista.length === 0 && <p className="vacio">Nada en esta lista.</p>}
        {lista.length > limite && <button className="ancho" onClick={() => setLimite(limite + 100)}>Ver más ({lista.length - limite})</button>}
      </div>
      {edit && <EditarMaterial m={edit} mats={mats} onCerrar={() => setEdit(null)} onListo={() => { setEdit(null); recargar() }} />}
    </>
  )
}

function EditarMaterial({ m, mats, onCerrar, onListo }: { m: Material; mats: Material[]; onCerrar: () => void; onListo: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ nombre: m.nombre, categoria: m.categoria ?? '', unidad: m.unidad ?? '', estado: m.estado, sinonimos: m.sinonimos ?? '' })
  const [unirCon, setUnirCon] = useState('')
  const categorias = useMemo(() => [...new Set(mats.map((x) => x.categoria || 'Sin categoría'))].sort(), [mats])
  const destino = useMemo(() => {
    const c = unirCon.trim().toUpperCase()
    return c ? mats.find((x) => x.codigo.toUpperCase() === c || x.codigo.toUpperCase() === 'MAT-' + c.padStart(4, '0')) ?? null : null
  }, [unirCon, mats])

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    try { await api('guardarMaterial', { fila: { id: m.id, ...v } }); toast('Guardado'); onListo() } catch (err) { toast((err as Error).message) }
  }
  async function unir() {
    if (!destino) return
    try { await api('unirMaterial', { de: m.id, a: destino.id }); toast(`${m.codigo} unido a ${destino.codigo}`); onListo() } catch (err) { toast((err as Error).message) }
  }
  return (
    <Modal titulo={`Editar ${m.codigo}`} onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        {m.foto_id && <img src={urlFoto(m.foto_id, 600)!} alt={'Foto de ' + m.nombre} style={{ maxWidth: '100%', borderRadius: 8 }} />}
        <label htmlFor="em_n">Nombre único</label>
        <input id="em_n" required value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} />
        <div className="grid2">
          <div><label htmlFor="em_u">Unidad</label><input id="em_u" list="unidades" value={v.unidad} onChange={(e) => setV({ ...v, unidad: e.target.value })} /></div>
          <div><label htmlFor="em_c">Categoría</label><input id="em_c" list="categorias" value={v.categoria} onChange={(e) => setV({ ...v, categoria: e.target.value })} /></div>
        </div>
        <datalist id="unidades">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
        <datalist id="categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
        <label htmlFor="em_e">Estado</label>
        <select id="em_e" value={v.estado} onChange={(e) => setV({ ...v, estado: e.target.value as EstadoMaterial })}>
          {(Object.keys(ESTADOS_MAT) as EstadoMaterial[]).map((k) => <option key={k} value={k}>{ESTADOS_MAT[k][0]}</option>)}
        </select>
        <label htmlFor="em_s">Otros nombres (separados por " | ")</label>
        <textarea id="em_s" rows={2} value={v.sinonimos} onChange={(e) => setV({ ...v, sinonimos: e.target.value })} />
        <button className="pri ancho" style={{ marginTop: 14 }}>Guardar</button>
      </form>
      <div className="card ambar" style={{ marginTop: 14 }}>
        <b>¿Es el mismo producto que otro?</b>
        <p className="mute">Escribe el código del que se queda. Este pasará a ser un nombre alternativo de ese y sus pedidos se moverán allá.</p>
        <div className="fila">
          <input aria-label="Código del producto que se queda" placeholder="MAT-0123" value={unirCon} onChange={(e) => setUnirCon(e.target.value)} />
          <BotonConfirmar className="" onConfirmar={unir}>Unir</BotonConfirmar>
        </div>
        {unirCon && <p className="mute">{destino ? `Se unirá con: ${destino.nombre}` : 'No encuentro ese código'}</p>}
      </div>
    </Modal>
  )
}

/** Convierte las hojas del Excel del borrador en filas para importar (todas las hojas con "Código" y "Nombre único"). */
function filasCatalogo(hojas: Record<string, string[][]>) {
  const out: Record<string, string>[] = []
  const campos: [string, (h: string) => boolean][] = [
    ['codigo', (h) => h === 'codigo'], ['nombre', (h) => h.startsWith('nombre unico')], ['categoria', (h) => h === 'categoria'],
    ['unidad', (h) => h === 'unidad'], ['incluir', (h) => h === 'incluir'], ['unir', (h) => h.startsWith('unir con')],
    ['revisar', (h) => h === 'revisar'], ['precio', (h) => h.startsWith('ultimo precio')], ['proveedor', (h) => h === 'ultimo proveedor'],
    ['fecha', (h) => h.startsWith('fecha ultima')], ['nombres', (h) => h.startsWith('nombres en facturas')],
  ]
  for (const filas of Object.values(hojas)) {
    const iCab = filas.findIndex((f) => f && f.some((c) => normalizar(c) === 'codigo') && f.some((c) => normalizar(c).startsWith('nombre unico')))
    if (iCab < 0) continue
    const cab = filas[iCab].map(normalizar)
    const pos = Object.fromEntries(campos.map(([k, t]) => [k, cab.findIndex(t)]))
    for (const f of filas.slice(iCab + 1)) {
      if (!f || !f[pos.codigo]) continue
      out.push(Object.fromEntries(campos.map(([k]) => [k, pos[k] >= 0 ? String(f[pos[k]] ?? '').trim() : ''])))
    }
  }
  return out
}
