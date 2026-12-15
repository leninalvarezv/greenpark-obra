import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { configurado, supabase } from './lib/supabase'
import { useSesion } from './lib/sesion'
import Login from './pages/Login'
import Jornada from './pages/Jornada'
import Avance from './pages/Avance'
import Personal from './pages/Personal'
import Ajustes from './pages/Ajustes'
import Bodega from './pages/Bodega'

const I = {
  jornada: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 2v4M16 2v4M4 10h16M9 15l2 2 4-4" /></svg>,
  avance: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18M6 17v-6M11 17V6M16 17v-8M21 17V3" /></svg>,
  personal: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 2 6 5.5" /></svg>,
  bodega: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-5 9 5v11H3z" /><path d="M8 20v-7h8v7M8 16h8" /></svg>,
  ajustes: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
}

export default function App() {
  const { session, perfil, obras, obra, elegirObra, cargando } = useSesion()

  if (!configurado) return (
    <main><div className="card"><h2>Falta configurar Supabase</h2><p>Crea el archivo <code>.env.local</code> con <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>. Los pasos están en el README.</p></div></main>
  )
  if (!session) return <Login />
  if (cargando || !perfil) return <main><p className="vacio">Cargando…</p></main>
  if (!perfil.activo) return <main><div className="card">Tu usuario está desactivado. Habla con el administrador. <button onClick={() => supabase.auth.signOut()}>Salir</button></div></main>

  const obraEquipo = perfil.rol !== 'bodeguero'
  const tabs = [
    ...(obraEquipo ? [['/jornada', 'Jornada', I.jornada], ['/avance', 'Avance', I.avance], ['/personal', 'Personal', I.personal]] as const : []),
    ['/bodega', 'Bodega', I.bodega] as const,
    ...(obraEquipo ? [['/ajustes', 'Ajustes', I.ajustes]] as const : []),
  ]
  const activas = obras.filter((o) => o.activa)

  return (
    <>
      <header className="top">
        <div className="fila">
          <img src="./logo.png" alt="Greenpark" />
          <div style={{ flex: 1, textAlign: 'end' }}>
            {activas.length > 1 ? (
              <select aria-label="Obra" value={obra?.id ?? ''} onChange={(e) => elegirObra(e.target.value)}>
                {activas.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            ) : <div className="marca" style={{ fontWeight: 700 }}>{obra?.nombre ?? 'Sin obra asignada'}</div>}
            <div className="sub">{perfil.nombre} · {perfil.rol}</div>
          </div>
        </div>
      </header>
      <main>
        {!obra && perfil.rol !== 'admin' ? (
          <div className="card">Todavía no tienes una obra asignada. Pide al administrador que te agregue.</div>
        ) : (
          <Routes>
            <Route path="/jornada" element={<Jornada />} />
            <Route path="/avance" element={<Avance />} />
            <Route path="/personal" element={<Personal />} />
            <Route path="/bodega" element={<Bodega />} />
            <Route path="/ajustes" element={<Ajustes />} />
            <Route path="*" element={<Navigate to={obraEquipo ? (obra ? '/jornada' : '/ajustes') : '/bodega'} replace />} />
          </Routes>
        )}
      </main>
      <nav className="abajo">
        {tabs.map(([to, txt, ic]) => <NavLink key={to} to={to}>{ic}{txt}</NavLink>)}
      </nav>
    </>
  )
}
