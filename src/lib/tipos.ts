export type Rol = 'admin' | 'residente' | 'bodeguero'

export interface Perfil { id: string; nombre: string; usuario: string | null; rol: Rol; activo: boolean }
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
export interface Miembro { cuadrilla_id: string; trabajador_id: string; horas: number; avance_manual: number | null }
export interface Cuadrilla {
  id: string; jornada_id: string; rubro_id: string; frente: string | null; actividad: string | null
  avance: number | null; foto_path: string | null; nota_cierre: string | null
  cuadrilla_miembros: Miembro[]
}
export interface AvanceIndividual {
  obra_id: string; fecha: string; estado: string; cuadrilla_id: string; rubro_id: string
  trabajador_id: string; horas: number; avance: number | null
}
