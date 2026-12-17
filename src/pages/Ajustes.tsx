import { useEffect, useMemo, useState } from 'react'
import { api, salir, subirFoto, urlFoto } from '../lib/api'
import { useSesion } from '../lib/sesion'
import { PERMISOS, PLANTILLAS, type Actividad, type Casa, type Contratista, type Material, type Obra, type Permiso, type Proveedor, type Trabajador, type Usuario } from '../lib/tipos'
import { buscar, indexar } from '../lib/buscar'
import { BotonConfirmar, Modal, useToast } from '../components/ui'
import { UNIDADES } from './Bodega'
import { ESPECIALIDADES } from './Salidas'

type Seccion = 'cuenta' | 'trabajadores' | 'contratistas' | 'actividades' | 'proveedores' | 'usuarios' | 'obras' | 'materiales'

export default function Ajustes() {
  const { puede } = useSesion()
  const secciones: [Seccion, string][] = [
    ...(puede('personal') ? [['trabajadores', 'Trabajadores']] as [Seccion, string][] : []),
    ...(puede('personal', 'salidas') ? [['contratistas', 'Contratistas']] as [Seccion, string][] : []),
    ...(puede('personal') ? [['actividades', 'Actividades']] as [Seccion, string][] : []),
    ...(puede('compras') ? [['proveedores', 'Proveedores']] as [Seccion, string][] : []),
    ...(puede('admin') ? [['usuarios', 'Usuarios y accesos'], ['obras', 'Obras'], ['materiales', 'Materiales']] as [Seccion, string][] : []),
    ['cuenta', 'Mi cuenta'],
  ]
  const [sec, setSec] = useState<Seccion>(secciones[0][0])
  return (
    <>
      <div className="pestanas envolver">
        {secciones.map(([k, t]) => <button key={k} className={sec === k ? 'activa' : ''} onClick={() => setSec(k)}>{t}</button>)}
      </div>
      {sec === 'cuenta' && <Cuenta />}
      {sec === 'trabajadores' && <Trabajadores />}
      {sec === 'contratistas' && <Contratistas />}
      {sec === 'actividades' && <Actividades />}
      {sec === 'proveedores' && <Proveedores />}
      {sec === 'usuarios' && <Usuarios />}
      {sec === 'obras' && <Obras />}
      {sec === 'materiales' && <Materiales />}
    </>
  )
}

// ------------------------------------------------------------------ cuenta

function Cuenta() {
  const { perfil } = useSesion()
  const toast = useToast()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  async function cambiar(e: React.FormEvent) {
    e.preventDefault()
    try { await api('cambiarClave', { actual, nueva }); toast('Contraseña cambiada'); setActual(''); setNueva('') }
    catch (err) { toast((err as Error).message) }
  }
  return (
    <>
      <div className="card">
        <b>{perfil?.nombre}</b> <span className="mute">({perfil?.usuario})</span>
        <div style={{ marginTop: 6 }}>{perfil?.permisos.map((p) => <span key={p} className="chip" style={{ margin: 2 }}>{PERMISOS.find((x) => x.k === p)?.t}</span>)}</div>
      </div>
      <form className="card" onSubmit={cambiar}>
        <h3>Cambiar contraseña</h3>
        <label htmlFor="ca">Contraseña actual</label>
        <input id="ca" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} required />
        <label htmlFor="cn">Contraseña nueva (mínimo 6)</label>
        <input id="cn" type="password" autoComplete="new-password" minLength={6} value={nueva} onChange={(e) => setNueva(e.target.value)} required />
        <button className="pri ancho" style={{ marginTop: 12 }}>Cambiar</button>
      </form>
      <button className="ancho" onClick={salir}>Cerrar sesión</button>
    </>
  )
}

// ------------------------------------------------------------------ trabajadores y actividades

function useCatalogos() {
  const toast = useToast()
  const [d, setD] = useState<{ trabajadores: Trabajador[]; actividades: Actividad[]; contratistas: Contratista[]; proveedores: Proveedor[] } | null>(null)
  const cargar = () => api<{ trabajadores: Trabajador[]; actividades: Actividad[]; contratistas: Contratista[]; proveedores: Proveedor[] }>('catalogos').then(setD).catch((e) => toast((e as Error).message))
  useEffect(() => { cargar() }, [])
  return [d, cargar] as const
}

function Trabajadores() {
  const toast = useToast()
  const [d, cargar] = useCatalogos()
  const [edit, setEdit] = useState<Partial<Trabajador> | null>(null)
  const [verInactivos, setVer] = useState(false)
  async function guardar(f: Partial<Trabajador>) {
    try { await api('guardarTrabajador', { fila: f }); toast('Guardado'); setEdit(null); cargar() } catch (e) { toast((e as Error).message) }
  }
  if (!d) return <p className="vacio">Cargando…</p>
  const lista = d.trabajadores.filter((t) => t.activo || verInactivos).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? ''))
  return (
    <>
      <div className="fila entre"><h2>Trabajadores ({d.trabajadores.filter((t) => t.activo).length})</h2><button className="sm pri" onClick={() => setEdit({ activo: true })}>+ Agregar</button></div>
      <div className="card">
        {lista.map((t) => (
          <button key={t.id} className="resultado" onClick={() => setEdit(t)}>
            <span><b>{t.nombre}</b> {!t.activo && <span className="chip rojo">ya no trabaja</span>}<span className="mute" style={{ display: 'block' }}>{t.cargo || 'Sin cargo'}</span></span><span className="mas">›</span>
          </button>
        ))}
        <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={verInactivos} onChange={(e) => setVer(e.target.checked)} /> Mostrar los que ya no trabajan</label>
      </div>
      {edit && (
        <Modal titulo={edit.id ? 'Trabajador' : 'Nuevo trabajador'} onCerrar={() => setEdit(null)}>
          <form onSubmit={(e) => { e.preventDefault(); guardar(edit) }}>
            <label htmlFor="tn">Nombre</label>
            <input id="tn" value={edit.nombre ?? ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required />
            <label htmlFor="tc">Cargo (opcional)</label>
            <input id="tc" value={edit.cargo ?? ''} onChange={(e) => setEdit({ ...edit, cargo: e.target.value })} placeholder="Albañil, ayudante, maestro…" />
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activo !== false} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Trabaja actualmente</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
        </Modal>
      )}
    </>
  )
}

function Contratistas() {
  const toast = useToast()
  const [d, cargar] = useCatalogos()
  const [edit, setEdit] = useState<Partial<Contratista> | null>(null)
  async function guardar(f: Partial<Contratista>) {
    try { await api('guardarContratista', { fila: f }); toast('Guardado'); setEdit(null); cargar() } catch (e) { toast((e as Error).message) }
  }
  if (!d) return <p className="vacio">Cargando…</p>
  return (
    <>
      <div className="fila entre"><h2>Contratistas</h2><button className="sm pri" onClick={() => setEdit({ activo: true, especialidad: '' })}>+ Agregar</button></div>
      <p className="mute">Eléctricos, ceramiqueros y otros que retiran material de bodega. También se pueden crear al registrar una salida.</p>
      <div className="card">
        {d.contratistas.length === 0 && <p className="mute">Todavía no hay contratistas.</p>}
        {[...d.contratistas].sort((a, b) => Number(b.activo) - Number(a.activo) || (a.nombre ?? '').localeCompare(b.nombre ?? '')).map((c) => (
          <button key={c.id} className="resultado" onClick={() => setEdit(c)}>
            <span><b>{c.nombre}</b> {!c.activo && <span className="chip rojo">ya no trabaja</span>}<span className="mute" style={{ display: 'block' }}>{c.especialidad || 'Sin especialidad'}</span></span><span className="mas">›</span>
          </button>
        ))}
      </div>
      {edit && (
        <Modal titulo={edit.id ? 'Contratista' : 'Nuevo contratista'} onCerrar={() => setEdit(null)}>
          <form onSubmit={(e) => { e.preventDefault(); guardar(edit) }}>
            <label htmlFor="cn2">Nombre</label>
            <input id="cn2" value={edit.nombre ?? ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required />
            <label>Especialidad</label>
            <div className="fila envolver">
              {ESPECIALIDADES.map((x) => <button key={x} type="button" className={'sm' + (edit.especialidad === x ? ' pri' : '')} onClick={() => setEdit({ ...edit, especialidad: x })}>{x}</button>)}
            </div>
            <input aria-label="Otra especialidad" style={{ marginTop: 6 }} value={edit.especialidad ?? ''} onChange={(e) => setEdit({ ...edit, especialidad: e.target.value })} placeholder="Otra" />
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activo !== false} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Trabaja actualmente</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
        </Modal>
      )}
    </>
  )
}

function Actividades() {
  const toast = useToast()
  const [d, cargar] = useCatalogos()
  const [edit, setEdit] = useState<Partial<Actividad> | null>(null)
  async function guardar(f: Partial<Actividad>) {
    try { await api('guardarActividad', { fila: f }); toast('Guardado'); setEdit(null); cargar() } catch (e) { toast((e as Error).message) }
  }
  if (!d) return <p className="vacio">Cargando…</p>
  return (
    <>
      <div className="fila entre"><h2>Actividades</h2><button className="sm pri" onClick={() => setEdit({ activo: true, unidad: 'm2' })}>+ Agregar</button></div>
      <p className="mute">Lo que se asigna cada mañana. La unidad es en la que se mide el avance de la tarde.</p>
      <div className="card">
        {[...d.actividades].sort((a, b) => Number(b.activo) - Number(a.activo) || (a.nombre ?? '').localeCompare(b.nombre ?? '')).map((a) => (
          <button key={a.id} className="resultado" onClick={() => setEdit(a)}>
            <span><b>{a.nombre}</b> {!a.activo && <span className="chip rojo">oculta</span>}<span className="mute" style={{ display: 'block' }}>se mide en {a.unidad}</span></span><span className="mas">›</span>
          </button>
        ))}
      </div>
      {edit && (
        <Modal titulo={edit.id ? 'Actividad' : 'Nueva actividad'} onCerrar={() => setEdit(null)}>
          <form onSubmit={(e) => { e.preventDefault(); guardar(edit) }}>
            <label htmlFor="an">Nombre</label>
            <input id="an" value={edit.nombre ?? ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required placeholder="Ej.: Picado de paredes" />
            <label htmlFor="au">Se mide en</label>
            <input id="au" list="unidades-act" value={edit.unidad ?? ''} onChange={(e) => setEdit({ ...edit, unidad: e.target.value })} required />
            <datalist id="unidades-act">{['m2', 'm3', 'm', 'kg', 'pto', 'u', 'h'].map((u) => <option key={u} value={u} />)}</datalist>
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activo !== false} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Mostrar al asignar</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
        </Modal>
      )}
    </>
  )
}

function Proveedores() {
  const toast = useToast()
  const [d, cargar] = useCatalogos()
  const [edit, setEdit] = useState<Partial<Proveedor> | null>(null)
  async function guardar(f: Partial<Proveedor>) {
    try { await api('guardarProveedor', { fila: f }); toast('Guardado'); setEdit(null); cargar() } catch (e) { toast((e as Error).message) }
  }
  if (!d) return <p className="vacio">Cargando…</p>
  return (
    <>
      <div className="fila entre"><h2>Proveedores</h2><button className="sm pri" onClick={() => setEdit({ activo: true })}>+ Agregar</button></div>
      <p className="mute">A quién se le cotiza o compra cada material. Se asignan al material en "PDF de pedidos", para exportar el pedido separado por proveedor.</p>
      <div className="card">
        {d.proveedores.length === 0 && <p className="mute">Todavía no hay proveedores.</p>}
        {[...d.proveedores].sort((a, b) => Number(b.activo) - Number(a.activo) || (a.nombre ?? '').localeCompare(b.nombre ?? '')).map((pr) => (
          <button key={pr.id} className="resultado" onClick={() => setEdit(pr)}>
            <span><b>{pr.nombre}</b> {!pr.activo && <span className="chip rojo">oculto</span>}</span><span className="mas">›</span>
          </button>
        ))}
      </div>
      {edit && (
        <Modal titulo={edit.id ? 'Proveedor' : 'Nuevo proveedor'} onCerrar={() => setEdit(null)}>
          <form onSubmit={(e) => { e.preventDefault(); guardar(edit) }}>
            <label htmlFor="pn2">Nombre</label>
            <input id="pn2" value={edit.nombre ?? ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required placeholder="Ej.: Kywi, Mc Balzay…" />
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activo !== false} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Mostrar al asignar</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
        </Modal>
      )}
    </>
  )
}

// ------------------------------------------------------------------ usuarios y accesos

function Usuarios() {
  const { perfil, obras, recargar } = useSesion()
  const toast = useToast()
  const [us, setUs] = useState<Usuario[] | null>(null)
  const [edit, setEdit] = useState<{ id?: string; usuario: string; nombre: string; clave: string; permisos: Permiso[]; obras: string[]; activo: boolean } | null>(null)
  const cargar = () => api<Usuario[]>('usuarios').then((u) => setUs(u.sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '')))).catch((e) => toast((e as Error).message))
  useEffect(() => { cargar() }, [])
  const lista = (s: string | null) => (s ?? '').split(',').filter(Boolean)

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (!edit) return
    if (!edit.permisos.length) return toast('Marca al menos un acceso')
    try {
      await api('guardarUsuario', { fila: { ...edit, clave: edit.clave || undefined } })
      toast('Usuario guardado'); setEdit(null); cargar()
      if (edit.id === perfil?.id) recargar()
    } catch (err) { toast((err as Error).message) }
  }
  const marcar = (p: Permiso) => edit && setEdit({ ...edit, permisos: edit.permisos.includes(p) ? edit.permisos.filter((x) => x !== p) : [...edit.permisos, p] })
  const marcarObra = (id: string) => edit && setEdit({ ...edit, obras: edit.obras.includes(id) ? edit.obras.filter((x) => x !== id) : [...edit.obras, id] })

  if (!us) return <p className="vacio">Cargando…</p>
  return (
    <>
      <div className="fila entre"><h2>Usuarios y accesos</h2>
        <button className="sm pri" onClick={() => setEdit({ usuario: '', nombre: '', clave: '', permisos: [], obras: obras.filter((o) => o.activa).map((o) => o.id), activo: true })}>+ Agregar</button></div>
      {us.map((u) => (
        <button key={u.id} className="card tarjeta-boton" onClick={() => setEdit({ id: u.id, usuario: u.usuario, nombre: u.nombre, clave: '', permisos: lista(u.permisos) as Permiso[], obras: lista(u.obras), activo: u.activo })}>
          <div className="fila entre"><b>{u.nombre}</b>{!u.activo && <span className="chip rojo">sin acceso</span>}</div>
          <div className="mute">{u.usuario} · {lista(u.permisos).includes('admin') ? 'todas las obras' : lista(u.obras).map((id) => obras.find((o) => o.id === id)?.nombre).filter(Boolean).join(', ') || 'sin obras'}</div>
          <div style={{ marginTop: 4 }}>{lista(u.permisos).map((p) => <span key={p} className="chip" style={{ margin: 2 }}>{PERMISOS.find((x) => x.k === p)?.t ?? p}</span>)}</div>
        </button>
      ))}
      {edit && (
        <Modal titulo={edit.id ? 'Editar usuario' : 'Nuevo usuario'} onCerrar={() => setEdit(null)}>
          <form onSubmit={guardar}>
            <label htmlFor="un">Nombre</label>
            <input id="un" value={edit.nombre} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required />
            <label htmlFor="uu">Usuario para entrar</label>
            <input id="uu" autoCapitalize="none" value={edit.usuario} onChange={(e) => setEdit({ ...edit, usuario: e.target.value.toLowerCase() })} required placeholder="ej.: bodega.casa7" />
            <label htmlFor="uc">{edit.id ? 'Contraseña nueva (vacío = no cambia)' : 'Contraseña'}</label>
            <input id="uc" type="text" autoComplete="off" value={edit.clave} onChange={(e) => setEdit({ ...edit, clave: e.target.value })} required={!edit.id} minLength={6} />

            <label>Accesos</label>
            <div className="fila envolver" style={{ marginBottom: 6 }}>
              <span className="mute">Rápido:</span>
              {Object.entries(PLANTILLAS).map(([n, ps]) => <button key={n} type="button" className="sm" onClick={() => setEdit({ ...edit, permisos: ps })}>{n}</button>)}
            </div>
            <div className="lista-check">
              {PERMISOS.map((p) => (
                <label key={p.k}>
                  <input type="checkbox" checked={edit.permisos.includes(p.k)} onChange={() => marcar(p.k)} disabled={p.k !== 'admin' && edit.permisos.includes('admin')} />
                  <span style={{ flex: 1 }}><b>{p.t}</b><span className="mute" style={{ display: 'block' }}>{p.d}</span></span>
                </label>
              ))}
            </div>

            {!edit.permisos.includes('admin') && (
              <>
                <label>Obras a las que entra</label>
                <div className="lista-check">
                  {obras.map((o) => <label key={o.id}><input type="checkbox" checked={edit.obras.includes(o.id)} onChange={() => marcarObra(o.id)} /><span>{o.nombre}</span></label>)}
                </div>
              </>
            )}
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activo} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Puede entrar a la app</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
        </Modal>
      )}
    </>
  )
}

function Obras() {
  const { obras, todasCasas, recargar } = useSesion()
  const toast = useToast()
  const [edit, setEdit] = useState<Partial<Obra> | null>(null)
  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    try { await api('guardarObra', { fila: edit }); toast('Obra guardada'); setEdit(null); recargar() } catch (err) { toast((err as Error).message) }
  }
  return (
    <>
      <div className="fila entre"><h2>Obras</h2><button className="sm pri" onClick={() => setEdit({ activa: true })}>+ Agregar</button></div>
      <div className="card">
        {obras.map((o) => (
          <button key={o.id} className="resultado" onClick={() => setEdit(o)}>
            <span><b>{o.nombre}</b> {!o.activa && <span className="chip rojo">terminada</span>}<span className="mute" style={{ display: 'block' }}>{todasCasas.filter((c) => c.obra_id === o.id && c.activa).map((c) => c.nombre).join(', ') || o.ubicacion || '—'}</span></span><span className="mas">›</span>
          </button>
        ))}
      </div>
      {edit && (
        <Modal titulo={edit.id ? 'Obra' : 'Nueva obra'} onCerrar={() => setEdit(null)}>
          <form onSubmit={guardar}>
            <label htmlFor="on">Nombre</label>
            <input id="on" value={edit.nombre ?? ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} required />
            <label htmlFor="ou">Ubicación (opcional)</label>
            <input id="ou" value={edit.ubicacion ?? ''} onChange={(e) => setEdit({ ...edit, ubicacion: e.target.value })} />
            <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={edit.activa !== false} onChange={(e) => setEdit({ ...edit, activa: e.target.checked })} /> En ejecución</label>
            <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
          </form>
          {edit.id && <CasasDeObra obraId={edit.id} casas={todasCasas.filter((c) => c.obra_id === edit.id)} onCambio={recargar} />}
          {edit.id && edit.activa !== false && obras.filter((o) => o.activa && o.id !== edit.id).length > 0 && (
            <UnirObra obra={edit as Obra} otras={obras.filter((o) => o.activa && o.id !== edit.id)} onListo={async () => { setEdit(null); await recargar() }} />
          )}
        </Modal>
      )}
    </>
  )
}

// ------------------------------------------------------------------ catálogo de materiales

function Materiales() {
  const toast = useToast()
  const [mats, setMats] = useState<Material[] | null>(null)
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<'todos' | 'obra' | 'inactivos'>('obra')
  const [edit, setEdit] = useState<Material | null>(null)
  const cargar = () => api<Material[]>('materiales').then(setMats).catch((e) => toast((e as Error).message))
  useEffect(() => { cargar() }, [])
  const activos = useMemo(() => (mats ?? []).filter((m) => m.activo), [mats])
  const idx = useMemo(() => indexar(activos), [activos])
  const enObra = (m: Material) => Number(m.codigo.replace(/\D/g, '')) > 2000

  if (!mats) return <p className="vacio">Cargando…</p>
  const lista = q.trim().length >= 2 ? buscar(idx, q, 60)
    : filtro === 'obra' ? activos.filter(enObra).sort((a, b) => (b.codigo ?? '').localeCompare(a.codigo ?? ''))
      : filtro === 'inactivos' ? mats.filter((m) => !m.activo).slice(0, 200)
        : [...activos].sort((a, b) => (a.categoria ?? '').localeCompare(b.categoria ?? '') || (a.nombre ?? '').localeCompare(b.nombre ?? '')).slice(0, 200)
  return (
    <>
      <h2>Materiales ({activos.length})</h2>
      <p className="mute">Lista única de productos. Si el bodeguero creó uno que ya existía, ábrelo y usa “Es el mismo que…”.</p>
      <DepuracionInicial mats={mats} onListo={cargar} />
      <div className="card">
        <input type="search" placeholder="Buscar material…" value={q} onChange={(e) => setQ(e.target.value)} />
        {q.trim().length < 2 && (
          <div className="fila envolver" style={{ marginTop: 8 }}>
            <button className={'sm' + (filtro === 'obra' ? ' pri' : '')} onClick={() => setFiltro('obra')}>Creados en obra ({activos.filter(enObra).length})</button>
            <button className={'sm' + (filtro === 'todos' ? ' pri' : '')} onClick={() => setFiltro('todos')}>Todos</button>
            <button className={'sm' + (filtro === 'inactivos' ? ' pri' : '')} onClick={() => setFiltro('inactivos')}>Desactivados</button>
          </div>
        )}
        {lista.map((m) => (
          <button key={m.id} className="resultado" onClick={() => setEdit(m)}>
            {m.foto_id && <img src={urlFoto(m.foto_id, 120)!} alt="" />}
            <span><b>{m.nombre}</b><span className="mute" style={{ display: 'block' }}>{m.codigo} · {m.unidad} · {m.categoria}</span></span><span className="mas">›</span>
          </button>
        ))}
        {lista.length === 0 && <p className="mute">Nada por aquí.</p>}
      </div>
      {edit && <EditarMaterial m={edit} idx={idx} onCerrar={() => setEdit(null)} onListo={() => { setEdit(null); cargar() }} />}
    </>
  )
}

function EditarMaterial({ m, idx, onCerrar, onListo }: { m: Material; idx: ReturnType<typeof indexar>; onCerrar: () => void; onListo: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ nombre: m.nombre, unidad: m.unidad ?? 'u', categoria: m.categoria ?? '', sinonimos: m.sinonimos ?? '', activo: m.activo })
  const [foto, setFoto] = useState<File | null>(null)
  const [q, setQ] = useState('')
  const parecidos = q.trim().length >= 2 ? buscar(idx, q, 8).filter((x) => x.id !== m.id) : []
  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    try {
      const foto_id = foto ? await subirFoto(foto) : m.foto_id
      await api('editarMaterial', { fila: { id: m.id, ...f, foto_id } }); toast('Guardado'); onListo()
    } catch (err) { toast((err as Error).message) }
  }
  async function unir(a: Material) {
    try { await api('unirMaterial', { de: m.id, a: a.id }); toast(`Unido a ${a.nombre}`); onListo() } catch (err) { toast((err as Error).message) }
  }
  return (
    <Modal titulo={m.codigo} onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        {m.foto_id && <img className="foto" style={{ width: 120, height: 120 }} src={urlFoto(m.foto_id, 300)!} alt="Foto de referencia" />}
        <label htmlFor="mn">Nombre</label>
        <input id="mn" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required />
        <div className="grid2">
          <div><label htmlFor="mu">Unidad</label><input id="mu" list="unidades-mat" value={f.unidad} onChange={(e) => setF({ ...f, unidad: e.target.value })} /></div>
          <div><label htmlFor="mc">Categoría</label><input id="mc" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /></div>
        </div>
        <datalist id="unidades-mat">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
        <label htmlFor="ms">Otros nombres (separados por “ | ”)</label>
        <textarea id="ms" rows={2} value={f.sinonimos} onChange={(e) => setF({ ...f, sinonimos: e.target.value })} />
        <label htmlFor="mf">Cambiar foto</label>
        <input id="mf" type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        <label className="fila" style={{ fontWeight: 500 }}><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Se puede pedir</label>
        <button className="pri ancho" style={{ marginTop: 12 }}>Guardar</button>
      </form>
      {m.activo && (
        <div className="card ambar" style={{ marginTop: 14 }}>
          <b>Es el mismo que…</b>
          <p className="mute" style={{ margin: '2px 0 6px' }}>Este producto se desactiva, su nombre pasa como otro nombre del elegido y sus pedidos se mueven allá.</p>
          <input type="search" placeholder="Buscar el producto correcto" value={q} onChange={(e) => setQ(e.target.value)} />
          {parecidos.map((x) => (
            <div key={x.id} className="fila entre" style={{ padding: '6px 0', borderTop: '1px solid var(--linea)' }}>
              <span>{x.nombre}<span className="mute" style={{ display: 'block' }}>{x.codigo} · {x.unidad}</span></span>
              <BotonConfirmar className="sm" onConfirmar={() => unir(x)}>Unir</BotonConfirmar>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

/** Depuración única del catálogo cargado desde las facturas: quita lo que no es de obra, une duplicados y ordena por categoría. */
function DepuracionInicial({ mats, onListo }: { mats: Material[]; onListo: () => void }) {
  const toast = useToast()
  type Res = { filas: { codigo: string; nombre: string; categoria: string; unidad: string }[]; res: { eliminados: number; unidos: number; quitados: string[]; uniones: string[] } }
  const [r, setR] = useState<Res | null>(null)
  const [aplicando, setAplicando] = useState(false)
  if (!mats.some((m) => m.activo && m.categoria === 'Sin categoría')) return null
  const antes = mats.filter((m) => m.activo).length
  async function calcular() {
    const { depurar } = await import('../lib/depurar-catalogo')
    setR(depurar(mats) as Res)
  }
  async function aplicar() {
    if (!r) return
    setAplicando(true)
    try {
      const x = await api<{ productos: number }>('cargarCatalogo', { filas: r.filas })
      toast(`Catálogo depurado: ${x.productos} productos`); setR(null); onListo()
    } catch (e) { toast((e as Error).message) }
    setAplicando(false)
  }
  const cats: Record<string, number> = {}
  r?.filas.forEach((f) => { cats[f.categoria] = (cats[f.categoria] ?? 0) + 1 })
  return (
    <div className="card ambar">
      <h3>Depuración del catálogo</h3>
      <p className="mute">El catálogo viene de las facturas: tiene comida, servicios de vehículos y productos repetidos con nombres distintos. Revisa el resultado antes de aplicarlo.</p>
      {!r ? <button className="pri ancho" onClick={calcular}>Ver cómo queda</button> : (
        <>
          <div className="kpis">
            <div className="kpi"><b>{antes}</b><span>productos hoy</span></div>
            <div className="kpi"><b>{r.filas.length}</b><span>después</span></div>
            <div className="kpi"><b>{r.res.unidos}</b><span>repetidos unidos</span></div>
          </div>
          <details><summary>Por categoría</summary>
            {Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, n]) => <div key={c} className="fila entre"><span>{c}</span><span className="mute">{n}</span></div>)}
          </details>
          <details><summary>Se quitan {r.res.eliminados} que no son material de obra</summary>
            <p className="mute">{r.res.quitados.join(' · ')}</p>
          </details>
          <details><summary>Se unen {r.res.unidos} repetidos (el nombre viejo queda como otro nombre para buscar)</summary>
            {r.res.uniones.map((u, i) => <div key={i} className="mute" style={{ padding: '2px 0' }}>{u}</div>)}
          </details>
          <details><summary>Quedan en “Varios” ({cats['Varios'] ?? 0})</summary>
            <p className="mute">{r.filas.filter((f) => f.categoria === 'Varios').map((f) => f.nombre).join(' · ')}</p>
          </details>
          <div className="fila" style={{ marginTop: 12 }}>
            <button onClick={() => setR(null)}>Cancelar</button>
            <BotonConfirmar className="pri" onConfirmar={aplicar}>{aplicando ? 'Aplicando…' : 'Aplicar depuración'}</BotonConfirmar>
          </div>
        </>
      )}
    </div>
  )
}

/** Casas de una obra: se agregan y se marcan como terminadas. */
function CasasDeObra({ obraId, casas, onCambio }: { obraId: string; casas: Casa[]; onCambio: () => Promise<void> }) {
  const toast = useToast()
  const [nombre, setNombre] = useState('')
  const [guardando, setGuardando] = useState(false)
  async function guardar(fila: Partial<Casa>) {
    setGuardando(true)
    try { await api('guardarCasa', { fila }); await onCambio(); setNombre('') } catch (e) { toast((e as Error).message) }
    setGuardando(false)
  }
  return (
    <div className="card verde" style={{ marginTop: 14 }}>
      <h3>Casas de la obra</h3>
      <p className="mute" style={{ margin: '2px 0 6px' }}>En Jornada, Bodega e Informes se elige la casa con un toque.</p>
      <div className="lista-check">
        {casas.map((c) => (
          <label key={c.id}>
            <input type="checkbox" checked={c.activa} disabled={guardando} onChange={(e) => guardar({ id: c.id, nombre: c.nombre, activa: e.target.checked })} />
            <span style={{ flex: 1 }}>{c.nombre}</span>{!c.activa && <span className="chip">terminada</span>}
          </label>
        ))}
      </div>
      <div className="fila" style={{ marginTop: 8 }}>
        <input aria-label="Nombre de la casa nueva" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Casa 11" />
        <button type="button" className="pri" style={{ flex: "none" }} disabled={guardando || nombre.trim().length < 2} onClick={() => guardar({ obra_id: obraId, nombre })}>Agregar</button>
      </div>
    </div>
  )
}

/** Para una obra creada aparte que en realidad es una casa de otra obra. */
function UnirObra({ obra, otras, onListo }: { obra: Obra; otras: Obra[]; onListo: () => Promise<void> }) {
  const toast = useToast()
  const [a, setA] = useState('')
  async function unir() {
    try { await api('unirObra', { de: obra.id, a }); toast('Obras unidas'); await onListo() } catch (e) { toast((e as Error).message) }
  }
  return (
    <details style={{ marginTop: 14 }}>
      <summary className="mute">Esta obra es parte de otra obra…</summary>
      <p className="mute">Sus casas, grupos, pedidos y salidas pasan a la obra elegida y esta queda desactivada.</p>
      <select aria-label="Obra a la que se une" value={a} onChange={(e) => setA(e.target.value)}>
        <option value="">Elegir obra</option>
        {otras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
      {a && <BotonConfirmar className="pri ancho" onConfirmar={unir}>Unir a {otras.find((o) => o.id === a)?.nombre}</BotonConfirmar>}
    </details>
  )
}
