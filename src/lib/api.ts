import { API_URL } from '../config'

export const configurado = Boolean(API_URL)

let token: string | null = localStorage.getItem('token')
export const hayToken = () => Boolean(token)
const oyentes = new Set<() => void>()
export const alCambiarSesion = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
function ponerToken(t: string | null) {
  token = t
  if (t) localStorage.setItem('token', t); else localStorage.removeItem('token')
  oyentes.forEach((f) => f())
}

/** Error de conectividad (sin red, caída a mitad de camino o muy lenta). Se puede reintentar más tarde. */
export class ErrorConexion extends Error {}

const TIEMPO_ESPERA_MS = 15000

/** Llama al backend de Apps Script. El cuerpo va como texto para evitar el preflight CORS. */
export async function api<T = unknown>(accion: string, datos: Record<string, unknown> = {}): Promise<T> {
  let r: Response
  const control = new AbortController()
  const limite = setTimeout(() => control.abort(), TIEMPO_ESPERA_MS)
  try {
    r = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ accion, token, ...datos }), signal: control.signal })
  } catch {
    throw new ErrorConexion('Sin conexión. Revisa el internet e intenta de nuevo.')
  } finally {
    clearTimeout(limite)
  }
  const j = await r.json()
  if (!j.ok) {
    if (j.error === 'Sesión vencida' || j.error === 'Usuario desactivado') ponerToken(null)
    throw new Error(j.error || 'Error del servidor')
  }
  return j.datos as T
}

export async function entrar(usuario: string, clave: string) {
  const { token: t } = await api<{ token: string }>('login', { usuario, clave })
  ponerToken(t)
}
export async function salir() {
  try { await api('salir') } catch { /* da igual */ }
  ponerToken(null)
}

export const urlFoto = (id: string | null | undefined, ancho = 800) =>
  id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${ancho}` : null

/** Reduce la foto a 1280 px y la sube a la carpeta de Drive. Devuelve el id del archivo. */
export async function subirFoto(file: File) {
  let blob: Blob = file
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.8))
  } catch { /* se sube tal cual */ }
  const base64 = await new Promise<string>((res, rej) => {
    const f = new FileReader()
    f.onload = () => res(String(f.result).split(',')[1])
    f.onerror = rej
    f.readAsDataURL(blob)
  })
  const { id } = await api<{ id: string }>('subirFoto', { base64, tipo: 'image/jpeg' })
  return id
}
