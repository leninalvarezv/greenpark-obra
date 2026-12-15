import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { alCambiarSesion, api, hayToken } from './api'
import type { Casa, Obra, Perfil, Permiso } from './tipos'
import { hoy as hoyLocal } from './util'

interface Ctx {
  conectado: boolean
  perfil: Perfil | null
  obras: Obra[]
  obra: Obra | null
  /** Casas activas de la obra elegida. */
  casas: Casa[]
  /** Todas las casas (también las terminadas) de las obras del usuario. */
  todasCasas: Casa[]
  elegirObra: (id: string) => void
  recargar: () => Promise<void>
  cargando: boolean
  error: string
  /** Fecha de hoy en Ecuador según el servidor. */
  hoy: string
  horasJornada: number
  puede: (...p: Permiso[]) => boolean
}
const SesionCtx = createContext<Ctx>(null as unknown as Ctx)
export const useSesion = () => useContext(SesionCtx)

export function SesionProvider({ children }: { children: ReactNode }) {
  const [conectado, setConectado] = useState(hayToken())
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [obras, setObras] = useState<Obra[]>([])
  const [todasCasas, setCasas] = useState<Casa[]>([])
  const [obraId, setObraId] = useState<string | null>(() => localStorage.getItem('obra'))
  const [hoy, setHoy] = useState(hoyLocal())
  const [horasJornada, setHoras] = useState(9)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => alCambiarSesion(() => setConectado(hayToken())), [])

  const recargar = async () => {
    setCargando(true); setError('')
    try {
      const d = await api<{ perfil: Perfil; obras: Obra[]; casas: Casa[]; hoy: string; horas_jornada: number }>('inicio')
      setPerfil(d.perfil); setObras(d.obras); setCasas((d.casas ?? []).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', undefined, { numeric: true }))); setHoy(d.hoy); setHoras(d.horas_jornada)
    } catch (e) { setError((e as Error).message) }
    setCargando(false)
  }
  useEffect(() => { if (conectado) recargar(); else { setPerfil(null); setObras([]) } }, [conectado])

  const activas = obras.filter((o) => o.activa)
  const obra = activas.find((o) => o.id === obraId) ?? activas[0] ?? null
  const casas = todasCasas.filter((c) => c.obra_id === obra?.id && c.activa)
  const elegirObra = (id: string) => { localStorage.setItem('obra', id); setObraId(id) }
  const puede = (...ps: Permiso[]) => !!perfil && (perfil.permisos.includes('admin') || ps.some((p) => perfil.permisos.includes(p)))

  return <SesionCtx.Provider value={{ conectado, perfil, obras, obra, casas, todasCasas, elegirObra, recargar, cargando, error, hoy, horasJornada, puede }}>{children}</SesionCtx.Provider>
}
