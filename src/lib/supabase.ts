import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'sin-clave')

// El bodeguero entra con "usuario"; en Supabase se guarda como usuario@DOMINIO
export const DOMINIO_USUARIOS = 'greenpark.app'
export const aCorreo = (usuario: string) =>
  usuario.includes('@') ? usuario.trim() : `${usuario.trim().toLowerCase()}@${DOMINIO_USUARIOS}`

export async function urlFoto(path: string | null | undefined) {
  if (!path) return null
  const { data } = await supabase.storage.from('fotos').createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

/** Reduce la foto a 1280 px y la sube al bucket "fotos". Devuelve la ruta guardada. */
export async function subirFoto(file: File, carpeta: string) {
  let blob: Blob = file
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.8))
  } catch {
    /* si no se puede reducir, se sube tal cual */
  }
  const path = `${carpeta}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from('fotos').upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}
