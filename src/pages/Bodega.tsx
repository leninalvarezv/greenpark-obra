import { supabase } from '../lib/supabase'

export default function Bodega() {
  return (
    <>
      <h2>Bodega</h2>
      <div className="card ambar">
        <h3>Requerimientos de materiales</h3>
        <p className="mute">Este módulo llega en la siguiente entrega: búsqueda en el catálogo único de materiales, productos nuevos con foto y PDF para cotizar.</p>
      </div>
      <button onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
    </>
  )
}
