import { useState, type FormEvent } from 'react'
import { aCorreo, supabase } from '../lib/supabase'

export default function Login() {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: aCorreo(usuario), password: clave })
    setEnviando(false)
    if (error) setError('Usuario o contraseña incorrectos.')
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
        <button className="pri ancho" style={{ marginTop: 16 }} disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
