import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Obra, Perfil } from './tipos'

interface Ctx {
  session: Session | null
  perfil: Perfil | null
  obras: Obra[]
  obra: Obra | null
  elegirObra: (id: string) => void
  recargarObras: () => Promise<void>
  cargando: boolean
}
const SesionCtx = createContext<Ctx>(null as unknown as Ctx)
export const useSesion = () => useContext(SesionCtx)

export function SesionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [obras, setObras] = useState<Obra[]>([])
  const [obraId, setObraId] = useState<string | null>(() => localStorage.getItem('obra'))
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setCargando(false) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const recargarObras = async () => {
    const { data } = await supabase.from('obras').select('*').order('nombre')
    setObras(data ?? [])
  }

  useEffect(() => {
    if (!session) { setPerfil(null); setObras([]); return }
    setCargando(true)
    Promise.all([
      supabase.from('perfiles').select('*').eq('id', session.user.id).single().then(({ data }) => setPerfil(data)),
      recargarObras(),
    ]).finally(() => setCargando(false))
  }, [session?.user.id])

  const activas = obras.filter((o) => o.activa)
  const obra = activas.find((o) => o.id === obraId) ?? activas[0] ?? null
  const elegirObra = (id: string) => { localStorage.setItem('obra', id); setObraId(id) }

  return (
    <SesionCtx.Provider value={{ session, perfil, obras, obra, elegirObra, recargarObras, cargando }}>
      {children}
    </SesionCtx.Provider>
  )
}
