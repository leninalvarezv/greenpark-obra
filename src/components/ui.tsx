import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { urlFoto } from '../lib/api'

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

export function Foto({ id }: { id: string | null }) {
  const url = urlFoto(id)
  return url ? <a href={urlFoto(id, 1600)!} target="_blank" rel="noreferrer"><img className="foto" src={url} alt="Foto de avance" /></a> : null
}

/** Botón que pide confirmación con un segundo toque (sin diálogos del navegador). */
export function BotonConfirmar({ children, onConfirmar, className = 'peligro' }: { children: ReactNode; onConfirmar: () => void; className?: string }) {
  const [armado, setArmado] = useState(false)
  useEffect(() => { if (armado) { const t = setTimeout(() => setArmado(false), 4000); return () => clearTimeout(t) } }, [armado])
  return <button type="button" className={className} onClick={() => (armado ? onConfirmar() : setArmado(true))}>{armado ? '¿Seguro? Toca otra vez' : children}</button>
}

/** Botones para elegir la casa. Con `opcional` aparece primero la opción sin casa (General / Todas). */
export function ElegirCasa({ casas, valor, onCambiar, opcional, etiquetaVacia = 'General' }: {
  casas: { id: string; nombre: string }[]; valor: string; onCambiar: (id: string) => void; opcional?: boolean; etiquetaVacia?: string
}) {
  return (
    <div className="fila envolver casas" role="radiogroup">
      {opcional && <button type="button" role="radio" aria-checked={valor === ''} className={'sm' + (valor === '' ? ' pri' : '')} onClick={() => onCambiar('')}>{etiquetaVacia}</button>}
      {casas.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={valor === c.id} className={'sm' + (valor === c.id ? ' pri' : '')} onClick={() => onCambiar(c.id)}>{c.nombre}</button>
      ))}
    </div>
  )
}
