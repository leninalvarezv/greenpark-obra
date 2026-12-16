/**
 * Caché local (para abrir con datos guardados cuando no hay señal) y cola de guardados
 * pendientes (para que un guardado hecho sin señal se envíe solo en cuanto vuelva la red).
 *
 * Pensado para acciones que ya son seguras de reintentar (ver Codigo.gs: guardarGrupo con
 * id puesto por el cliente, avanceGrupo y borrarGrupo son idempotentes). No se usa para todo,
 * solo donde el llamador decide encolar.
 */
import { useEffect, useState } from 'react'
import { api, ErrorConexion } from './api'

const PREFIJO_CACHE = 'cache_'
const CLAVE_COLA = 'cola_pendientes'

export function cacheGet<T>(clave: string): T | null {
  try {
    const s = localStorage.getItem(PREFIJO_CACHE + clave)
    return s ? (JSON.parse(s) as T) : null
  } catch { return null }
}
export function cacheSet(clave: string, valor: unknown) {
  try { localStorage.setItem(PREFIJO_CACHE + clave, JSON.stringify(valor)) } catch { /* lleno o no disponible: no pasa nada grave */ }
}

export interface Pendiente {
  /** Identifica la operación (para no mandarla dos veces si ya se aplicó localmente). */
  clave: string
  accion: string
  datos: Record<string, unknown>
  /** Texto para mostrar en la lista de pendientes, ej.: "Enlucido · Casa 8". */
  resumen: string
  creado_en: string
  intentos: number
  error?: string
}

function leerCola(): Pendiente[] {
  try { return JSON.parse(localStorage.getItem(CLAVE_COLA) || '[]') } catch { return [] }
}
function escribirCola(cola: Pendiente[]) {
  localStorage.setItem(CLAVE_COLA, JSON.stringify(cola))
  oyentes.forEach((f) => f())
}

const oyentes = new Set<() => void>()
export const alCambiarCola = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }

export const listaCola = () => leerCola()

/** Agrega un pendiente. Si ya existe uno con la misma clave, lo reemplaza (es el guardado más nuevo de lo mismo). */
export function agregarCola(p: { clave: string; accion: string; datos: Record<string, unknown>; resumen: string }) {
  const cola = leerCola().filter((x) => x.clave !== p.clave)
  cola.push({ ...p, creado_en: new Date().toISOString(), intentos: 0 })
  escribirCola(cola)
}

/** Quita un pendiente sin enviarlo (ej.: se canceló porque todavía no se había enviado al servidor). */
export function quitarCola(clave: string) {
  escribirCola(leerCola().filter((x) => x.clave !== clave))
}

/** true si había un pendiente con esa clave y se quitó (aún no se había mandado nada al servidor). */
export function cancelarPendiente(clave: string): boolean {
  const cola = leerCola()
  if (!cola.some((x) => x.clave === clave)) return false
  escribirCola(cola.filter((x) => x.clave !== clave))
  return true
}

let enviando = false
/**
 * Procesa la cola en orden (una por una, sin saltarse ninguna) hasta que se vacíe, se quede sin
 * señal, o una operación falle por un motivo real (no de conexión) — ahí se detiene y se marca
 * el error, para no seguir enviando cosas que podrían depender de la que falló.
 */
export async function procesarCola() {
  if (enviando) return
  enviando = true
  try {
    for (;;) {
      const cola = leerCola()
      const item = cola[0]
      if (!item) break
      try {
        await api(item.accion, item.datos)
        quitarCola(item.clave)
      } catch (e) {
        if (e instanceof ErrorConexion) break // se reintenta más tarde, en orden
        const msg = (e as Error).message
        escribirCola(leerCola().map((x) => (x.clave === item.clave ? { ...x, intentos: x.intentos + 1, error: msg } : x)))
        break
      }
    }
  } finally {
    enviando = false
  }
}

let conectada = false
/** Engancha los disparadores automáticos (llamar una sola vez, al iniciar la app). */
export function iniciarSincronia() {
  if (conectada) return
  conectada = true
  window.addEventListener('online', () => void procesarCola())
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void procesarCola() })
  setInterval(() => void procesarCola(), 20000)
  void procesarCola()
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2))

/** Lista de pendientes, reactiva: se actualiza sola cuando la cola cambia. */
export function useCola() {
  const [cola, setCola] = useState<Pendiente[]>(() => listaCola())
  useEffect(() => alCambiarCola(() => setCola(listaCola())), [])
  return cola
}
