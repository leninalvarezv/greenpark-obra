export type Permiso = 'jornada' | 'corregir' | 'personal' | 'informes' | 'pedir' | 'recibir' | 'salidas' | 'compras' | 'admin'

export const PERMISOS: { k: Permiso; t: string; d: string }[] = [
  { k: 'jornada', t: 'Registrar jornada', d: 'Asignar al personal en la mañana y anotar el avance en la tarde (solo el día de hoy).' },
  { k: 'corregir', t: 'Corregir días pasados', d: 'Cambiar grupos y avances de días anteriores.' },
  { k: 'personal', t: 'Trabajadores y actividades', d: 'Agregar o cambiar trabajadores, contratistas y actividades.' },
  { k: 'informes', t: 'Ver informes', d: 'Rendimiento del personal, avance, asistencia y material.' },
  { k: 'pedir', t: 'Pedir material', d: 'Hacer pedidos y crear productos nuevos.' },
  { k: 'recibir', t: 'Registrar lo que llega', d: 'Anotar la cantidad recibida de cada pedido.' },
  { k: 'salidas', t: 'Registrar salidas de bodega', d: 'Anotar el material que sale, para qué casa y quién lo retira (trabajador o contratista).' },
  { k: 'compras', t: 'PDF de pedidos', d: 'Ver todos los pedidos, descargar el PDF y anular o cambiar pedidos.' },
  { k: 'admin', t: 'Administrador', d: 'Todo: usuarios, accesos, obras y catálogo.' },
]
export const PLANTILLAS: Record<string, Permiso[]> = {
  Residente: ['jornada', 'personal', 'informes', 'pedir'],
  Bodeguero: ['pedir', 'recibir', 'salidas'],
  Administrador: ['admin'],
}

export interface Perfil { id: string; usuario: string; nombre: string; permisos: Permiso[]; obras: string | null; activo: boolean }
export interface Usuario { id: string; usuario: string; nombre: string; permisos: string | null; obras: string | null; activo: boolean }
export interface Obra { id: string; nombre: string; ubicacion: string | null; activa: boolean }
export interface Casa { id: string; obra_id: string; nombre: string; activa: boolean }
export interface Contratista { id: string; nombre: string; especialidad: string | null; activo: boolean }
export interface Trabajador { id: string; nombre: string; cargo: string | null; activo: boolean }
export interface Actividad { id: string; nombre: string; unidad: string; activo: boolean }
export interface Proveedor { id: string; nombre: string; activo: boolean }

export interface Persona { grupo_id: string; trabajador_id: string; horas: number; fecha: string }
export interface Grupo {
  id: string; obra_id: string; casa_id: string | null; fecha: string; actividad_id: string; lugar: string | null
  cantidad: number | null; nota: string | null; foto_id: string | null; personas: Persona[]
}

export interface Material {
  id: string; codigo: string; nombre: string; categoria: string | null; unidad: string | null
  sinonimos: string | null; foto_id: string | null; proveedor_id: string | null; activo: boolean; creado_en?: string | null
}
export type EstadoPedido = 'pendiente' | 'parcial' | 'recibido' | 'anulado'
export interface PedidoItem { id: string; material_id: string; cantidad: number; recibido: number | null; nota: string | null }
export interface Recepcion { id: string; item_id: string; material_id: string; cantidad: number; fecha: string; creado_por: string; por: string }
export interface Pedido {
  id: string; numero: number; obra_id: string; casa_id: string | null; fecha: string; fecha_llegada: string; urgente: boolean; estado: EstadoPedido
  nota: string | null; creado_por: string; creado_por_nombre: string; items: PedidoItem[]; recepciones: Recepcion[]
}

export interface SalidaItem { id: string; material_id: string; cantidad: number; nota: string | null }
export interface Salida {
  id: string; numero: number; obra_id: string; casa_id: string; fecha: string; retira_tipo: 'trabajador' | 'contratista'; retira_id: string
  retira_nombre: string; nota: string | null; creado_por: string; creado_en: string; registrado_por: string; items: SalidaItem[]
}
