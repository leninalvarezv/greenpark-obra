import { useEffect, useState } from 'react'
import { api, salir } from '../lib/api'
import { useSesion } from '../lib/sesion'
import type { Obra, Perfil, Rubro, Trabajador } from '../lib/tipos'
import { num } from '../lib/util'
import { BotonConfirmar, Modal, useToast } from '../components/ui'

type Campo = { k: string; l: string; tipo?: 'number' | 'select' | 'password'; ops?: [string, string][]; req?: boolean; ph?: string }

/** Formulario genérico en un modal: devuelve los valores tal cual (números como number o null). */
function FormModal({ titulo, campos, inicial, onGuardar, onBorrar, onCerrar }: {
  titulo: string; campos: Campo[]; inicial: Record<string, unknown>
  onGuardar: (v: Record<string, unknown>) => Promise<boolean>; onBorrar?: () => Promise<void>; onCerrar: () => void
}) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(campos.map((c) => [c.k, inicial[c.k] == null ? '' : String(inicial[c.k])])))
  const [guardando, setGuardando] = useState(false)
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setGuardando(true)
    const out = Object.fromEntries(campos.map((c) => [c.k, c.tipo === 'number' ? (v[c.k] === '' ? null : Number(v[c.k])) : v[c.k].trim() || null]))
    if (await onGuardar(out)) onCerrar()
    setGuardando(false)
  }
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <form onSubmit={enviar}>
        {campos.map((c) => (
          <div key={c.k}>
            <label htmlFor={'f_' + c.k}>{c.l}</label>
            {c.tipo === 'select'
              ? <select id={'f_' + c.k} value={v[c.k]} onChange={(e) => setV({ ...v, [c.k]: e.target.value })}>{c.ops!.map(([val, txt]) => <option key={val} value={val}>{txt}</option>)}</select>
              : <input id={'f_' + c.k} required={c.req} placeholder={c.ph} value={v[c.k]} onChange={(e) => setV({ ...v, [c.k]: e.target.value })}
                  {...(c.tipo === 'number' ? { type: 'number', inputMode: 'decimal' as const, step: 'any', min: 0 } : c.tipo === 'password' ? { type: 'password', autoComplete: 'new-password' } : {})} />}
          </div>
        ))}
        <div className="fila" style={{ marginTop: 14 }}>
          {onBorrar && <BotonConfirmar onConfirmar={async () => { await onBorrar(); onCerrar() }}>Eliminar</BotonConfirmar>}
          <button className="pri" style={{ flex: 1 }} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Ajustes() {
  const { obra, obras, perfil, recargar } = useSesion()
  const toast = useToast()
  const esAdmin = perfil?.rol === 'admin'
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [rubros, setRubros] = useState<Rubro[]>([])
  const [usuarios, setUsuarios] = useState<Perfil[]>([])
  const [modal, setModal] = useState<React.ReactNode>(null)
  const cerrar = () => setModal(null)

  const cargar = async () => {
    try {
      const cat = await api<{ trabajadores: Trabajador[]; rubros: Rubro[] }>('catalogos', { obra_id: obra?.id })
      setTrab(cat.trabajadores.sort((a, b) => a.nombre.localeCompare(b.nombre)))
      setRubros(cat.rubros.sort((a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? '', undefined, { numeric: true })))
      if (esAdmin) setUsuarios((await api<Perfil[]>('usuarios')).sort((a, b) => a.nombre.localeCompare(b.nombre)))
    } catch (e) { toast((e as Error).message) }
  }
  useEffect(() => { cargar() }, [obra?.id, esAdmin])

  const guardar = (accion: string, id: string | undefined, extra: Record<string, unknown> = {}) => async (v: Record<string, unknown>) => {
    try { await api(accion, { fila: { ...v, ...extra, id } }) } catch (e) { toast((e as Error).message); return false }
    toast('Guardado'); cargar(); if (accion === 'guardarObra' || accion === 'guardarUsuario') recargar(); return true
  }

  const editObra = (o?: Obra) => setModal(<FormModal titulo={o ? 'Editar obra' : 'Nueva obra'} onCerrar={cerrar} inicial={{ activa: 'si', ...o, ...(o ? { activa: o.activa ? 'si' : 'no' } : {}) }}
    campos={[{ k: 'nombre', l: 'Nombre de la obra', req: true }, { k: 'ubicacion', l: 'Ubicación' }, { k: 'cliente', l: 'Cliente' }, { k: 'activa', l: 'Estado', tipo: 'select', ops: [['si', 'En ejecución'], ['no', 'Terminada / pausada']] }]}
    onGuardar={(v) => guardar('guardarObra', o?.id)({ ...v, activa: v.activa !== 'no' })} />)

  const editTrab = (t?: Trabajador) => setModal(<FormModal titulo={t ? 'Editar trabajador' : 'Nuevo trabajador'} onCerrar={cerrar} inicial={{ ...t, activo: t?.activo === false ? 'no' : 'si' }}
    campos={[{ k: 'nombre', l: 'Nombre completo', req: true }, { k: 'cargo', l: 'Cargo', ph: 'Albañil, peón, fierrero, maestro…' }, { k: 'cedula', l: 'Cédula' }, { k: 'telefono', l: 'Teléfono' }, { k: 'activo', l: 'Estado', tipo: 'select', ops: [['si', 'Activo'], ['no', 'Inactivo']] }]}
    onGuardar={(v) => guardar('guardarTrabajador', t?.id)({ ...v, activo: v.activo !== 'no' })} />)

  const editRubro = (r?: Rubro) => setModal(<FormModal titulo={r ? 'Editar rubro' : 'Nuevo rubro'} onCerrar={cerrar} inicial={{ ...r }}
    campos={[{ k: 'codigo', l: 'Código', ph: '3.2' }, { k: 'nombre', l: 'Descripción', req: true, ph: 'Mampostería de bloque e=15 cm' }, { k: 'unidad', l: 'Unidad', req: true, ph: 'm², m³, ml, kg, u' },
      { k: 'cantidad_presupuestada', l: 'Cantidad presupuestada', tipo: 'number' }, { k: 'precio_unitario', l: 'Precio unitario (USD)', tipo: 'number' },
      { k: 'rendimiento_referencia', l: 'Rendimiento de referencia por persona y jornada de 8 h', tipo: 'number' }]}
    onGuardar={guardar('guardarRubro', r?.id, { obra_id: obra?.id })}
    onBorrar={r ? async () => { await guardar('guardarRubro', r.id, { obra_id: obra?.id, activo: false })({ ...r }); } : undefined} />)

  const obrasDe = (u: Perfil) => (u.obras ?? '').split(',').filter(Boolean)
  async function cambiarUsuario(u: Perfil, cambios: Partial<Omit<Perfil, 'obras'>> & { obras?: string[]; clave?: string }) {
    try { await api('guardarUsuario', { fila: { ...u, obras: obrasDe(u), ...cambios } }); toast('Usuario actualizado'); cargar() }
    catch (e) { toast((e as Error).message) }
  }
  const asignar = (u: Perfil, obraId: string, si: boolean) =>
    cambiarUsuario(u, { obras: si ? [...obrasDe(u), obraId] : obrasDe(u).filter((x) => x !== obraId) })
  const editUsuario = (u?: Perfil) => setModal(<FormModal titulo={u ? 'Editar usuario' : 'Nuevo usuario'} onCerrar={cerrar} inicial={{ rol: 'residente', ...u }}
    campos={[{ k: 'nombre', l: 'Nombre', req: true }, { k: 'usuario', l: 'Usuario para entrar', req: true, ph: 'bodega, residente1…' },
      { k: 'rol', l: 'Rol', tipo: 'select', ops: [['residente', 'Residente'], ['bodeguero', 'Bodeguero'], ['admin', 'Administrador']] },
      { k: 'clave', l: u ? 'Nueva contraseña (déjala vacía para no cambiarla)' : 'Contraseña', tipo: 'password', req: !u }]}
    onGuardar={async (v) => {
      try { await api('guardarUsuario', { fila: { ...u, ...v, obras: u ? obrasDe(u) : obra ? [obra.id] : [], activo: u?.activo ?? true } }) }
      catch (e) { toast((e as Error).message); return false }
      toast('Usuario guardado'); cargar(); return true
    }} />)

  return (
    <>
      {esAdmin && (
        <>
          <div className="fila entre"><h2>Obras</h2><button className="sm" onClick={() => editObra()}>+ Agregar</button></div>
          <div className="card">
            {obras.map((o) => <div key={o.id} className="fila entre" style={{ padding: '6px 0' }}><span><b>{o.nombre}</b> <span className="mute">{o.ubicacion}{!o.activa && ' · terminada'}</span></span><button className="sm" onClick={() => editObra(o)}>Editar</button></div>)}
            {obras.length === 0 && <p className="vacio">Crea la primera obra.</p>}
          </div>
        </>
      )}

      {obra && (
        <>
          <div className="fila entre"><h2>Rubros de {obra.nombre}</h2><button className="sm" onClick={() => editRubro()}>+ Agregar</button></div>
          <div className="card">
            {rubros.filter((r) => r.activo).map((r) => (
              <div key={r.id} className="fila entre" style={{ padding: '6px 0', borderTop: '1px solid var(--linea)' }}>
                <div><b>{r.codigo ? r.codigo + ' · ' : ''}{r.nombre}</b><div className="mute">{r.unidad} · presup. {r.cantidad_presupuestada ? num(r.cantidad_presupuestada) : '—'} · ref. {r.rendimiento_referencia ? `${num(r.rendimiento_referencia)} ${r.unidad}/jornada` : '—'}</div></div>
                <button className="sm" onClick={() => editRubro(r)}>Editar</button>
              </div>
            ))}
            {rubros.length === 0 && <p className="vacio">Agrega los rubros del presupuesto que se están ejecutando.</p>}
          </div>
        </>
      )}

      <div className="fila entre"><h2>Trabajadores</h2><button className="sm" onClick={() => editTrab()}>+ Agregar</button></div>
      <div className="card">
        {trab.map((t) => (
          <div key={t.id} className="fila entre" style={{ padding: '6px 0', borderTop: '1px solid var(--linea)' }}>
            <span><b>{t.nombre}</b> <span className="mute">{t.cargo}{!t.activo && ' · inactivo'}</span></span>
            <button className="sm" onClick={() => editTrab(t)}>Editar</button>
          </div>
        ))}
        {trab.length === 0 && <p className="vacio">Agrega al personal de obra.</p>}
      </div>

      {esAdmin && (
        <>
          <h2>Usuarios</h2>
          <div className="card">
            <div className="fila entre"><p className="mute" style={{ margin: 0 }}>Cada persona entra con su usuario y contraseña. Marca las obras que puede ver.</p><button className="sm" onClick={() => editUsuario()}>+ Agregar</button></div>
            {usuarios.map((u) => (
              <div key={u.id} style={{ padding: '10px 0', borderTop: '1px solid var(--linea)' }}>
                <div className="fila entre envolver">
                  <b>{u.nombre} <span className="mute">({u.usuario})</span></b>
                  <div className="fila">
                    <span className="chip">{u.rol}</span>
                    <button className="sm" onClick={() => editUsuario(u)}>Editar</button>
                    {u.id !== perfil?.id && <button className="sm" onClick={() => cambiarUsuario(u, { activo: !u.activo })}>{u.activo ? 'Desactivar' : 'Activar'}</button>}
                  </div>
                </div>
                {u.rol !== 'admin' && (
                  <div className="fila envolver" style={{ marginTop: 6 }}>
                    {obras.map((o) => {
                      const si = obrasDe(u).includes(o.id)
                      return <label key={o.id} className="fila" style={{ margin: 0, fontWeight: 500 }}><input type="checkbox" checked={si} onChange={() => asignar(u, o.id, !si)} /> {o.nombre}</label>
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <button style={{ marginTop: 18 }} onClick={salir}>Cerrar sesión</button>
      {modal}
    </>
  )
}
