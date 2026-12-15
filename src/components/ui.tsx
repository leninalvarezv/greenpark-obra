import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { urlFoto } from '../lib/supabase'

const ToastCtx = createContext<(t: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState('')
  const show = useCallback((s: string) => { setT(s); setTimeout(() => setT(''), 2800) }, [])
  return <ToastCtx.Provider value={show}>{children}{t && <div className="toast" role="status">{t}</div>}</ToastCtx.Provider>
}

export function Modal({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCerrar])
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-label={titulo}>
        <div className="fila entre"><h2 style={{ margin: 0 }}>{titulo}</h2><button className="sm" onClick={onCerrar}>Cerrar</button></div>
        {children}
      </div>
    </div>
  )
}

export function Foto({ path }: { path: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => { urlFoto(path).then(setUrl) }, [path])
  return url ? <a href={url} target="_blank" rel="noreferrer"><img className="foto" src={url} alt="Foto de avance" /></a> : null
}

/** Botón que pide confirmación con un segundo toque (sin diálogos del navegador). */
export function BotonConfirmar({ children, onConfirmar, className = 'peligro' }: { children: ReactNode; onConfirmar: () => void; className?: string }) {
  const [armado, setArmado] = useState(false)
  useEffect(() => { if (armado) { const t = setTimeout(() => setArmado(false), 4000); return () => clearTimeout(t) } }, [armado])
  return <button type="button" className={className} onClick={() => (armado ? onConfirmar() : setArmado(true))}>{armado ? '¿Seguro? Toca otra vez' : children}</button>
}
