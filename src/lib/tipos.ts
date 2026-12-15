export type Rol = 'admin' | 'residente' | 'bodeguero'

export interface Perfil { id: string; usuario: string; nombre: string; rol: Rol; activo: boolean; obras: string | null }
export interface Obra { id: string; nombre: string; ubicacion: string | null; cliente: string | null; activa: boolean }
export interface Trabajador { id: string; nombre: string; cedula: string | null; cargo: string | null; telefono: string | null; activo: boolean }
export interface Rubro {
  id: string; obra_id: string; codigo: string | null; nombre: string; unidad: string
  cantidad_presupuestada: number | null; precio_unitario: number | null; rendimiento_referencia: number | null; activo: boolean
}
export interface Jornada {
  id: string; obra_id: string; fecha: string; estado: 'abierta' | 'cerrada'
  clima: string | null; observaciones: string | null; cerrada_en: string | null
}
export interface Miembro { cuadrilla_id: string; trabajador_id: string; horas: number; avance_manual: number | null; obra_id?: string; fecha?: string }
export interface Cuadrilla {
  id: string; jornada_id: string; obra_id: string; fecha: string; rubro_id: string; frente: string | null; actividad: string | null
  avance: number | null; foto_id: string | null; nota_cierre: string | null
  miembros: Miembro[]
}
export interface Reporte { jornadas: Jornada[]; cuadrillas: Omit<Cuadrilla, 'miembros'>[]; miembros: Miembro[] }
