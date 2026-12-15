import { useState, type FormEvent } from 'react'
import { entrar as login } from '../lib/api'

export default function Login() {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true); setError('')
    try { await login(usuario, clave) } catch (err) { setError((err as Error).message) }
    setEnviando(false)
  }

  return (
    <div className="login">
      <form className="card" onSubmit={entrar}>
        <img src="./logo.png" alt="Greenpark" />
        <h1 style={{ textAlign: 'center', fontSize: 22 }}>Control de obra</h1>
        <label htmlFor="u">Usuario</label>
        <input id="u" autoComplete="username" autoCapitalize="none" value={usuario} onChange={(e) => setUsuario(e.target.value)} required />
        <label htmlFor="c">Contraseña</label>
        <input id="c" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        {error && <p style={{ color: 'var(--rojo)' }}>{error}</p>}
        <p className="mute">La primera vez que se entra con la hoja vacía, ese usuario queda como administrador.</p>
        <button className="pri ancho" style={{ marginTop: 16 }} disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
