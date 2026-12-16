import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { configurado, salir } from './lib/api'
import { useSesion } from './lib/sesion'
import { IndicadorCola } from './components/ui'
import Login from './pages/Login'
import Jornada from './pages/Jornada'
import Informes from './pages/Informes'
import Ajustes from './pages/Ajustes'
import Bodega from './pages/Bodega'

const I = {
  jornada: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M8 2v4M16 2v4M4 10h16M9 15l2 2 4-4" /></svg>,
  bodega: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-5 9 5v11H3z" /><path d="M8 20v-7h8v7M8 16h8" /></svg>,
  informes: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 21h18M6 17v-6M11 17V6M16 17v-8M21 17V3" /></svg>,
  ajustes: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
}

export default function App() {
  const { conectado, perfil, obras, obra, casas, elegirObra, cargando, error, recargar, puede, sinConexion } = useSesion()

  if (!configurado) return (
    <main><div className="card"><h2>Falta conectar la hoja de Google</h2><p>Falta la dirección del Apps Script en <code>src/config.ts</code>. Los pasos están en el README.</p></div></main>
  )
  if (!conectado) return <Login />
  if (!perfil && error) return <main><div className="card"><p>{error}</p><div className="fila"><button className="pri" onClick={recargar}>Reintentar</button><button onClick={salir}>Salir</button></div></div></main>
  if (!perfil) return <main><p className="vacio">{cargando ? 'Cargando…' : ''}</p></main>

  const tabs = [
    ...(puede('jornada') ? [['/jornada', 'Jornada', I.jornada] as const] : []),
    ...(puede('pedir', 'recibir', 'salidas', 'compras') ? [['/bodega', 'Bodega', I.bodega] as const] : []),
    ...(puede('informes') ? [['/informes', 'Informes', I.informes] as const] : []),
    ['/ajustes', 'Ajustes', I.ajustes] as const,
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
            <div className="sub">{casas.length > 1 ? `${casas.length} casas · ` : ''}{perfil.nombre}</div>
          </div>
        </div>
        <div className="fila envolver">
          {sinConexion && <span className="chip ambar" style={{ marginTop: 8 }}>Sin señal: viendo datos guardados</span>}
          <IndicadorCola />
        </div>
      </header>
      <main>
        <Routes>
          {puede('jornada') && <Route path="/jornada" element={obra ? <Jornada /> : <SinObra />} />}
          {puede('pedir', 'recibir', 'salidas', 'compras') && <Route path="/bodega" element={obra ? <Bodega /> : <SinObra />} />}
          {puede('informes') && <Route path="/informes" element={obra ? <Informes /> : <SinObra />} />}
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="*" element={<Navigate to={tabs[0][0]} replace />} />
        </Routes>
      </main>
      <nav className="abajo">
        {tabs.map(([to, txt, ic]) => <NavLink key={to} to={to}>{ic}{txt}</NavLink>)}
      </nav>
    </>
  )
}

function SinObra() {
  const { puede } = useSesion()
  return <div className="card">{puede('admin') ? 'Crea una obra en Ajustes para empezar.' : 'Todavía no tienes una obra asignada. Pide al administrador que te agregue.'}</div>
}
