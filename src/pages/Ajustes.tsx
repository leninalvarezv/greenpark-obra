import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import type { Obra, Perfil, Rol, Rubro, Trabajador } from '../lib/tipos'
import { num } from '../lib/util'
import { BotonConfirmar, Modal, useToast } from '../components/ui'

type Campo = { k: string; l: string; tipo?: 'number' | 'select'; ops?: [string, string][]; req?: boolean; ph?: string }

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
                  {...(c.tipo === 'number' ? { type: 'number', inputMode: 'decimal' as const, step: 'any', min: 0 } : {})} />}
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
  const { obra, obras, perfil, recargarObras } = useSesion()
  const toast = useToast()
  const esAdmin = perfil?.rol === 'admin'
  const [trab, setTrab] = useState<Trabajador[]>([])
  const [rubros, setRubros] = useState<Rubro[]>([])
  const [usuarios, setUsuarios] = useState<Perfil[]>([])
  const [asig, setAsig] = useState<{ obra_id: string; usuario_id: string }[]>([])
  const [modal, setModal] = useState<React.ReactNode>(null)
  const cerrar = () => setModal(null)

  const cargar = async () => {
    const [t, r] = await Promise.all([
      supabase.from('trabajadores').select('*').order('nombre'),
      obra ? supabase.from('rubros').select('*').eq('obra_id', obra.id).order('codigo') : Promise.resolve({ data: [] as Rubro[] }),
    ])
    setTrab(t.data ?? []); setRubros(r.data ?? [])
    if (esAdmin) {
      const [u, a] = await Promise.all([supabase.from('perfiles').select('*').order('nombre'), supabase.from('obra_usuarios').select('*')])
      setUsuarios(u.data ?? []); setAsig(a.data ?? [])
    }
  }
  useEffect(() => { cargar() }, [obra?.id, esAdmin])

  const guardar = (tabla: string, id: string | undefined, extra: Record<string, unknown> = {}) => async (v: Record<string, unknown>) => {
    const q = id ? supabase.from(tabla).update({ ...v, ...extra }).eq('id', id) : supabase.from(tabla).insert({ ...v, ...extra })
    const { error } = await q
    if (error) { toast('No se pudo guardar'); return false }
    toast('Guardado'); cargar(); if (tabla === 'obras') recargarObras(); return true
  }

  const editObra = (o?: Obra) => setModal(<FormModal titulo={o ? 'Editar obra' : 'Nueva obra'} onCerrar={cerrar} inicial={{ activa: 'si', ...o, ...(o ? { activa: o.activa ? 'si' : 'no' } : {}) }}
    campos={[{ k: 'nombre', l: 'Nombre de la obra', req: true }, { k: 'ubicacion', l: 'Ubicación' }, { k: 'cliente', l: 'Cliente' }, { k: 'activa', l: 'Estado', tipo: 'select', ops: [['si', 'En ejecución'], ['no', 'Terminada / pausada']] }]}
    onGuardar={(v) => guardar('obras', o?.id)({ ...v, activa: v.activa !== 'no' })} />)

  const editTrab = (t?: Trabajador) => setModal(<FormModal titulo={t ? 'Editar trabajador' : 'Nuevo trabajador'} onCerrar={cerrar} inicial={{ ...t, activo: t?.activo === false ? 'no' : 'si' }}
    campos={[{ k: 'nombre', l: 'Nombre completo', req: true }, { k: 'cargo', l: 'Cargo', ph: 'Albañil, peón, fierrero, maestro…' }, { k: 'cedula', l: 'Cédula' }, { k: 'telefono', l: 'Teléfono' }, { k: 'activo', l: 'Estado', tipo: 'select', ops: [['si', 'Activo'], ['no', 'Inactivo']] }]}
    onGuardar={(v) => guardar('trabajadores', t?.id)({ ...v, activo: v.activo !== 'no' })} />)

  const editRubro = (r?: Rubro) => setModal(<FormModal titulo={r ? 'Editar rubro' : 'Nuevo rubro'} onCerrar={cerrar} inicial={{ ...r }}
    campos={[{ k: 'codigo', l: 'Código', ph: '3.2' }, { k: 'nombre', l: 'Descripción', req: true, ph: 'Mampostería de bloque e=15 cm' }, { k: 'unidad', l: 'Unidad', req: true, ph: 'm², m³, ml, kg, u' },
      { k: 'cantidad_presupuestada', l: 'Cantidad presupuestada', tipo: 'number' }, { k: 'precio_unitario', l: 'Precio unitario (USD)', tipo: 'number' },
      { k: 'rendimiento_referencia', l: 'Rendimiento de referencia por persona y jornada de 8 h', tipo: 'number' }]}
    onGuardar={guardar('rubros', r?.id, { obra_id: obra?.id })}
    onBorrar={r ? async () => { const { error } = await supabase.from('rubros').update({ activo: false }).eq('id', r.id); toast(error ? 'No se pudo' : 'Rubro desactivado'); cargar() } : undefined} />)

  async function cambiarUsuario(u: Perfil, cambios: Partial<Perfil>) {
    const { error } = await supabase.from('perfiles').update(cambios).eq('id', u.id)
    toast(error ? 'No se pudo cambiar' : 'Usuario actualizado'); cargar()
  }
  async function asignar(u: Perfil, obraId: string, si: boolean) {
    const { error } = si ? await supabase.from('obra_usuarios').insert({ obra_id: obraId, usuario_id: u.id })
      : await supabase.from('obra_usuarios').delete().eq('obra_id', obraId).eq('usuario_id', u.id)
    if (error) toast('No se pudo cambiar la obra'); cargar()
  }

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
            <p className="mute">Los usuarios se crean en Supabase (Authentication &gt; Add user) con el correo <b>usuario@greenpark.app</b>. Aquí defines su rol y sus obras.</p>
            {usuarios.map((u) => (
              <div key={u.id} style={{ padding: '10px 0', borderTop: '1px solid var(--linea)' }}>
                <div className="fila entre envolver">
                  <b>{u.nombre} <span className="mute">({u.usuario})</span></b>
                  <div className="fila">
                    <select aria-label="Rol" value={u.rol} disabled={u.id === perfil?.id} onChange={(e) => cambiarUsuario(u, { rol: e.target.value as Rol })} style={{ width: 'auto' }}>
                      <option value="admin">Administrador</option><option value="residente">Residente</option><option value="bodeguero">Bodeguero</option>
                    </select>
                    {u.id !== perfil?.id && <button className="sm" onClick={() => cambiarUsuario(u, { activo: !u.activo })}>{u.activo ? 'Desactivar' : 'Activar'}</button>}
                  </div>
                </div>
                {u.rol !== 'admin' && (
                  <div className="fila envolver" style={{ marginTop: 6 }}>
                    {obras.map((o) => {
                      const si = asig.some((a) => a.obra_id === o.id && a.usuario_id === u.id)
                      return <label key={o.id} className="fila" style={{ margin: 0, fontWeight: 500 }}><input type="checkbox" checked={si} onChange={() => asignar(u, o.id, !si)} /> {o.nombre}</label>
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <button style={{ marginTop: 18 }} onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      {modal}
    </>
  )
}
