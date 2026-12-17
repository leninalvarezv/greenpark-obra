const assert = require('assert/strict')
const { crearEntorno } = require('./mock.cjs')

const e = crearEntorno({ hoy: '2026-12-15' })
const { ctx, llamar, cargar, hojas, props } = e

// --- estado actual de la hoja (versión 1): admin con rol, Casa 7, 51 rubros, 16 trabajadores, materiales con estado
props.INSTALADO = '1'
const sal = 'S1'
cargar('Usuarios', ['id', 'usuario', 'nombre', 'rol', 'hash', 'sal', 'activo', 'obras', 'creado_en'],
  [{ id: 'U1', usuario: 'lenin', nombre: 'Lenin', rol: 'admin', hash: ctx.hashClave('clave123', sal), sal, activo: 'true', obras: '', creado_en: 'x' }])
cargar('Sesiones', ['token', 'usuario_id', 'expira'], [])
cargar('Obras', ['id', 'nombre', 'ubicacion', 'cliente', 'activa', 'creado_en'], [{ id: 'O7', nombre: 'Casa 7', ubicacion: 'Racar', cliente: 'GP', activa: 'true' }])
cargar('Trabajadores', ['id', 'nombre', 'cedula', 'cargo', 'telefono', 'activo', 'creado_en'],
  Array.from({ length: 16 }, (_, i) => ({ id: 'T' + i, nombre: 'Trabajador ' + i, activo: 'true' })))
cargar('Rubros', ['id', 'obra_id', 'codigo', 'nombre', 'unidad', 'cantidad_presupuestada', 'precio_unitario', 'rendimiento_referencia', 'activo'],
  Array.from({ length: 51 }, (_, i) => ({ id: 'R' + i, obra_id: 'O7', nombre: 'Rubro ' + i, unidad: 'm2', activo: 'true' })))
for (const t of ['Jornadas', 'Cuadrillas', 'Miembros', 'Movimientos', 'Requerimientos', 'RequerimientoItems']) cargar(t, ['id', 'x'], [])
cargar('Materiales', ['id', 'codigo', 'nombre', 'categoria', 'unidad', 'sinonimos', 'foto_id', 'estado', 'ultimo_precio', 'ultimo_proveedor', 'fecha_ultima_compra', 'creado_por', 'creado_en'],
  Array.from({ length: 20 }, (_, i) => ({ id: 'M' + i, codigo: 'MAT-' + String(i + 1).padStart(4, '0'), nombre: 'Producto ' + i, unidad: 'u', estado: i === 3 ? 'inactivo' : i % 2 ? 'revision' : 'aprobado', ultimo_precio: '1.5' })))

// --- migración
const tok = llamar('login', { usuario: 'lenin', clave: 'clave123' }).token
assert.equal(props.INSTALADO, '5')
assert.ok(!hojas.has('Rubros'), 'Rubros borrada')
for (const t of ['Jornadas', 'Cuadrillas', 'Miembros', 'Movimientos', 'Requerimientos', 'RequerimientoItems']) assert.ok(!hojas.has(t), t + ' borrada')
const ini = llamar('inicio', {}, tok)
assert.deepEqual(ini.perfil.permisos.includes('admin'), true)
assert.equal(ini.obras[0].nombre, 'Casa 7')
assert.equal(ini.casas.length, 1, 'casa por defecto')
const c7 = ini.casas[0].id
assert.equal(ini.horas_jornada, 9)
const cat = llamar('catalogos', {}, tok)
assert.equal(cat.trabajadores.length, 16)
assert.equal(cat.actividades.length, 18)
assert.equal(hojas.get('Materiales').celdas[0].join(','), 'id,codigo,nombre,categoria,unidad,sinonimos,foto_id,proveedor_id,activo,creado_por,creado_en')
assert.equal(cat.proveedores.length, 47, 'proveedores base cargados en la instalación')
const mats = llamar('materiales', {}, tok)
assert.equal(mats.length, 20)
assert.equal(mats.find((m) => m.codigo === 'MAT-0004').activo, false)
assert.equal(mats.find((m) => m.codigo === 'MAT-0002').activo, true)
assert.equal(mats[0].ultimo_precio, undefined, 'sin precios')
// una segunda petición no vuelve a migrar
llamar('inicio', {}, tok)

// --- usuarios con permisos
llamar('guardarUsuario', { fila: { usuario: 'bodega', nombre: 'Bodeguero', clave: 'bodega1', permisos: ['pedir', 'recibir', 'salidas'], obras: ['O7'] } }, tok)
llamar('guardarUsuario', { fila: { usuario: 'residente', nombre: 'Residente', clave: 'reside1', permisos: ['jornada', 'informes', 'personal'], obras: ['O7'] } }, tok)
const tb = llamar('login', { usuario: 'bodega', clave: 'bodega1' }).token
const tr = llamar('login', { usuario: 'residente', clave: 'reside1' }).token
assert.deepEqual(llamar('inicio', {}, tb).perfil.permisos, ['pedir', 'recibir', 'salidas'])
assert.equal(llamar('catalogos', {}, tb).contratistas.length, 0)
assert.throws(() => llamar('usuarios', {}, tr), /permiso/)
assert.throws(() => llamar('guardarUsuario', { fila: { id: 'U1', usuario: 'lenin', permisos: ['jornada'] } }, tok), /administrador/)

// --- jornada
const act = cat.actividades.find((a) => a.nombre === 'Mampostería de bloque')
const g1 = llamar('guardarGrupo', { obra_id: 'O7', fecha: '2026-12-15', actividad_id: act.id, lugar: 'Planta baja', trabajadores: ['T1', 'T2', 'T3'] }, tr).id
let dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-15' }, tr)
assert.equal(dia.grupos.length, 1)
assert.deepEqual(dia.grupos[0].personas.map((p) => p.horas), [9, 9, 9])
// cambiar integrantes
llamar('guardarGrupo', { id: g1, actividad_id: act.id, lugar: 'Planta baja', trabajadores: ['T1', 'T2', 'T4'] }, tr)
dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-15' }, tr)
assert.deepEqual(dia.grupos[0].personas.map((p) => p.trabajador_id).sort(), ['T1', 'T2', 'T4'])
// avance de la tarde
assert.throws(() => llamar('avanceGrupo', { id: g1, cantidad: '' }, tr), /cantidad/)
llamar('avanceGrupo', { id: g1, cantidad: 27, nota: 'ok', personas: [{ trabajador_id: 'T1', horas: 9 }, { trabajador_id: 'T2', horas: 9 }, { trabajador_id: 'T4', horas: 4.5 }] }, tr)
dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-15' }, tr)
assert.equal(dia.grupos[0].cantidad, 27)
assert.equal(dia.grupos[0].personas.find((p) => p.trabajador_id === 'T4').horas, 4.5)

// --- idempotencia (para reintentos de la cola sin señal): un id puesto por quien llama no duplica
const idOffline = 'g-offline-1'
llamar('guardarGrupo', { id: idOffline, obra_id: 'O7', fecha: '2026-12-15', actividad_id: act.id, lugar: 'Fachada', trabajadores: ['T6'] }, tr)
llamar('guardarGrupo', { id: idOffline, obra_id: 'O7', fecha: '2026-12-15', actividad_id: act.id, lugar: 'Fachada', trabajadores: ['T6'] }, tr) // reintento: mismo id
dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-15' }, tr)
assert.equal(dia.grupos.filter((g) => g.id === idOffline).length, 1, 'el reintento no duplica el grupo')
assert.equal(dia.grupos.length, 2)
// borrar dos veces (reintento) no es un error
llamar('borrarGrupo', { id: idOffline }, tr)
llamar('borrarGrupo', { id: idOffline }, tr)
dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-15' }, tr)
assert.equal(dia.grupos.length, 1)

// días pasados y futuros
assert.throws(() => llamar('guardarGrupo', { obra_id: 'O7', fecha: '2026-12-14', actividad_id: act.id, trabajadores: ['T5'] }, tr), /Corregir/)
assert.throws(() => llamar('guardarGrupo', { obra_id: 'O7', fecha: '2026-12-16', actividad_id: act.id, trabajadores: ['T5'] }, tok), /todavía/)
llamar('guardarGrupo', { obra_id: 'O7', fecha: '2026-12-14', actividad_id: act.id, trabajadores: ['T5'] }, tok) // admin sí puede
// repetir día anterior
e.fijarHoy('2026-12-16')
const rep = llamar('repetirDia', { obra_id: 'O7', fecha: '2026-12-16' }, tr)
assert.equal(rep.desde, '2026-12-15')
dia = llamar('dia', { obra_id: 'O7', fecha: '2026-12-16' }, tr)
assert.equal(dia.grupos.length, 1)
assert.equal(dia.grupos[0].cantidad, null)
assert.equal(dia.grupos[0].personas.length, 3)
assert.throws(() => llamar('repetirDia', { obra_id: 'O7', fecha: '2026-12-16' }, tr), /ya tiene/)
// informe
const inf = llamar('informe', { obra_id: 'O7', desde: '2026-12-15', hasta: '2026-12-16' }, tr)
assert.equal(inf.grupos.length, 2)
assert.equal(inf.acumulado[act.id][c7], 27)
assert.equal(dia.grupos[0].casa_id, c7, 'repetir copia la casa')
// trabajadores y actividades
llamar('guardarTrabajador', { fila: { nombre: 'Pedro Pérez', cargo: 'Albañil' } }, tr)
assert.throws(() => llamar('guardarTrabajador', { fila: { nombre: 'pedro perez' } }, tr), /Ya existe/)
const pic = llamar('guardarActividad', { fila: { nombre: 'picado de paredes', unidad: 'm2' } }, tr)
assert.equal(pic.nombre, 'Picado de paredes')
assert.equal(llamar('guardarActividad', { fila: { nombre: 'Picado de  paredes', unidad: 'm2' } }, tr).id, pic.id, 'no duplica')
// desde la jornada (solo permiso jornada) se puede crear, pero no cambiar
llamar('guardarUsuario', { fila: { usuario: 'jefe', nombre: 'Jefe de grupo', clave: 'jefe123', permisos: ['jornada'], obras: ['O7'] } }, tok)
const tj = llamar('login', { usuario: 'jefe', clave: 'jefe123' }).token
const sell = llamar('guardarActividad', { fila: { nombre: 'Sellado de juntas', unidad: 'm' } }, tj)
assert.throws(() => llamar('guardarActividad', { fila: { id: sell.id, nombre: 'Otro', unidad: 'm' } }, tj), /permiso/)
llamar('guardarActividad', { fila: { id: sell.id, nombre: 'Sellado de juntas', unidad: 'm', activo: false } }, tr)
assert.equal(llamar('guardarActividad', { fila: { nombre: 'sellado de juntas', unidad: 'm' } }, tj).activo, true, 'reactiva la oculta')

// --- bodega
assert.ok(llamar('materiales', {}, tr).length > 0, 'informes ve el catálogo')
const nuevo = llamar('crearMaterial', { nombre: 'tornillo   autoperforante 1"', unidad: 'u', foto_id: 'F9' }, tb)
assert.equal(nuevo.codigo, 'MAT-2001')
assert.equal(nuevo.nombre, 'Tornillo autoperforante 1"')
assert.equal(llamar('crearMaterial', { nombre: 'Tornillo autoperforante 1"' }, tb).id, nuevo.id, 'no duplica')
// --- proveedores
assert.throws(() => llamar('guardarProveedor', { fila: { nombre: 'Nuevo proveedor' } }, tb), /permiso/, 'bodeguero sin compras no puede')
const prov1 = llamar('guardarProveedor', { fila: { nombre: 'Ferretería Acme' } }, tok)
assert.ok(prov1.id)
assert.equal(llamar('guardarProveedor', { fila: { nombre: 'ferretería acme' } }, tok).id, prov1.id, 'no duplica por nombre')
assert.equal(llamar('asignarProveedor', { material_id: 'M0', proveedor_id: prov1.id }, tok).proveedor_id, prov1.id)
assert.equal(llamar('materiales', {}, tok).find((m) => m.id === 'M0').proveedor_id, prov1.id)
assert.equal(llamar('asignarProveedor', { material_id: 'M0', proveedor_id: '' }, tok).proveedor_id, '', 'se puede quitar la asignación')
assert.equal(llamar('materiales', {}, tok).find((m) => m.id === 'M0').proveedor_id, null, 'al releer la hoja queda vacío/null')
assert.throws(() => llamar('asignarProveedor', { material_id: 'M0', proveedor_id: 'NOEXISTE' }, tok), /registro/)
assert.throws(() => llamar('guardarPedido', { obra_id: 'O7', items: [{ material_id: 'M0', cantidad: 2 }] }, tb), /fecha/)
const p1 = llamar('guardarPedido', { obra_id: 'O7', fecha_llegada: '2026-12-18', urgente: true, nota: 'para losa', items: [{ material_id: 'M0', cantidad: 10 }, { material_id: nuevo.id, cantidad: 100, nota: 'galvanizado' }] }, tb)
assert.equal(p1.numero, 1)
assert.throws(() => llamar('guardarPedido', { obra_id: 'O7', fecha_llegada: '2026-12-18', items: [{ material_id: 'M3', cantidad: 1 }] }, tb), /catálogo/)
let peds = llamar('pedidos', { obra_id: 'O7' }, tb)
assert.equal(peds[0].estado, 'pendiente')
assert.equal(peds[0].urgente, true)
assert.equal(peds[0].creado_por_nombre, 'Bodeguero')
const [i1, i2] = peds[0].items
llamar('recibir', { pedido_id: p1.id, fecha: '2026-12-16', items: [{ item_id: i1.id, cantidad: 10 }, { item_id: i2.id, cantidad: 40 }] }, tb)
peds = llamar('pedidos', { obra_id: 'O7' }, tb)
assert.equal(peds[0].estado, 'parcial')
assert.equal(peds[0].items.find((i) => i.id === i2.id).recibido, 40)
assert.throws(() => llamar('guardarPedido', { id: p1.id, obra_id: 'O7', fecha_llegada: '2026-12-18', items: [{ material_id: 'M0', cantidad: 1 }] }, tb), /llegó/)
assert.throws(() => llamar('anularPedido', { id: p1.id }, tb), /llegó/)
llamar('recibir', { pedido_id: p1.id, fecha: '2026-12-16', items: [{ item_id: i2.id, cantidad: 60 }] }, tb)
peds = llamar('pedidos', { obra_id: 'O7' }, tb)
assert.equal(peds[0].estado, 'recibido')
assert.equal(peds[0].recepciones.length, 3)
llamar('borrarRecepcion', { id: peds[0].recepciones[2].id }, tb)
assert.equal(llamar('pedidos', { obra_id: 'O7' }, tb)[0].estado, 'parcial')
// segundo pedido: editar y anular
const p2 = llamar('guardarPedido', { obra_id: 'O7', fecha_llegada: '2026-12-20', items: [{ material_id: 'M2', cantidad: 5 }] }, tb)
llamar('guardarPedido', { id: p2.id, obra_id: 'O7', fecha_llegada: '2026-12-21', items: [{ material_id: 'M2', cantidad: 6 }, { material_id: 'M4', cantidad: 1 }] }, tb)
peds = llamar('pedidos', { obra_id: 'O7' }, tb)
assert.equal(peds[0].items.length, 2)
assert.equal(peds[0].fecha_llegada, '2026-12-21')
llamar('anularPedido', { id: p2.id }, tb)
assert.equal(llamar('pedidos', { obra_id: 'O7' }, tb)[0].estado, 'anulado')
// unir duplicados mueve los pedidos
llamar('unirMaterial', { de: nuevo.id, a: 'M6' }, tok)
const m6 = llamar('materiales', {}, tok).find((m) => m.id === 'M6')
assert.match(m6.sinonimos, /autoperforante/)
assert.ok(llamar('pedidos', { obra_id: 'O7' }, tb).find((r) => r.numero === 1).items.some((i) => i.material_id === 'M6'))
// cargar catálogo depurado: conserva ids, no deja borrar productos con pedidos
const filas = llamar('materiales', {}, tok).filter((m) => m.activo && m.id !== 'M0').map((m) => ({ codigo: m.codigo, nombre: m.nombre, unidad: m.unidad, categoria: 'X' }))
assert.throws(() => llamar('cargarCatalogo', { filas }, tok), /pedidos/)
filas.push({ codigo: 'MAT-0001', nombre: 'Producto 0 depurado', unidad: 'saco', categoria: 'Cemento', sinonimos: 'p0' })
const res = llamar('cargarCatalogo', { filas }, tok)
assert.equal(res.productos, filas.length)
assert.equal(llamar('materiales', {}, tb).find((m) => m.id === 'M0').nombre, 'Producto 0 depurado')
assert.throws(() => llamar('cargarCatalogo', { filas }, tb), /permiso/)
// sin acceso a otra obra
llamar('guardarObra', { fila: { nombre: 'Casa 8' } }, tok)
const o8 = llamar('inicio', {}, tok).obras.find((o) => o.nombre === 'Casa 8')
assert.throws(() => llamar('pedidos', { obra_id: o8.id }, tb), /acceso/)
assert.equal(llamar('inicio', {}, tb).obras.length, 1)

// --- obra con varias casas (Racar Garden)
llamar('guardarObra', { fila: { id: 'O7', nombre: 'Racar Garden', ubicacion: 'Racar' } }, tok)
llamar('guardarCasa', { fila: { id: c7, nombre: 'Casa 7' } }, tok)
const c8 = llamar('guardarCasa', { fila: { obra_id: 'O7', nombre: 'casa 8' } }, tok).id
assert.throws(() => llamar('guardarCasa', { fila: { obra_id: 'O7', nombre: 'Casa 8' } }, tok), /ya existe/)
assert.throws(() => llamar('guardarCasa', { fila: { obra_id: 'O7', nombre: 'Casa 9' } }, tr), /permiso/)
const ini2 = llamar('inicio', {}, tr)
assert.equal(ini2.obras.find((o) => o.id === 'O7').nombre, 'Racar Garden')
assert.deepEqual(ini2.casas.filter((c) => c.obra_id === 'O7').map((c) => c.nombre).sort(), ['Casa 7', 'Casa 8'])
assert.throws(() => llamar('guardarGrupo', { obra_id: 'O7', fecha: '2026-12-16', actividad_id: act.id, trabajadores: ['T9'] }, tr), /casa/)
assert.throws(() => llamar('guardarGrupo', { obra_id: 'O7', casa_id: 'otra', fecha: '2026-12-16', actividad_id: act.id, trabajadores: ['T9'] }, tr), /no es de esta obra/)
const g8 = llamar('guardarGrupo', { obra_id: 'O7', casa_id: c8, fecha: '2026-12-16', actividad_id: act.id, trabajadores: ['T1', 'T9'] }, tr).id
// el mismo maestro (T1) está en la casa 7 y en la 8 el mismo día
assert.deepEqual(llamar('dia', { obra_id: 'O7', fecha: '2026-12-16' }, tr).grupos.map((g) => g.casa_id).sort(), [c7, c8].sort())
llamar('avanceGrupo', { id: g8, cantidad: 10, personas: [{ trabajador_id: 'T1', horas: 4 }, { trabajador_id: 'T9', horas: 9 }] }, tr)
const inf2 = llamar('informe', { obra_id: 'O7', desde: '2026-12-16', hasta: '2026-12-16' }, tr)
assert.equal(inf2.acumulado[act.id][c8], 10)
// pedido con casa opcional
const p3 = llamar('guardarPedido', { obra_id: 'O7', casa_id: c8, fecha_llegada: '2026-12-20', items: [{ material_id: 'M2', cantidad: 3 }] }, tb)
assert.equal(llamar('pedidos', { obra_id: 'O7' }, tb).find((r) => r.id === p3.id).casa_id, c8)
llamar('guardarPedido', { obra_id: 'O7', fecha_llegada: '2026-12-20', items: [{ material_id: 'M2', cantidad: 3 }] }, tb) // sin casa = general

// --- salidas de bodega
const elec = llamar('guardarContratista', { fila: { nombre: 'electricos Juan Loja', especialidad: 'Eléctrico' } }, tb)
assert.equal(elec.nombre, 'Electricos Juan Loja')
assert.equal(llamar('guardarContratista', { fila: { nombre: 'Electricos  Juan Loja' } }, tb).id, elec.id, 'no duplica')
assert.throws(() => llamar('guardarSalida', { obra_id: 'O7', fecha: '2026-12-16', retira_tipo: 'contratista', retira_id: elec.id, items: [{ material_id: 'M2', cantidad: 1 }] }, tb), /casa/)
assert.throws(() => llamar('guardarSalida', { obra_id: 'O7', casa_id: c8, fecha: '2026-12-16', items: [{ material_id: 'M2', cantidad: 1 }] }, tb), /quién/)
assert.throws(() => llamar('guardarSalida', { obra_id: 'O7', casa_id: c8, fecha: '2026-12-17', retira_tipo: 'contratista', retira_id: elec.id, items: [{ material_id: 'M2', cantidad: 1 }] }, tb), /Fecha/)
const s1 = llamar('guardarSalida', { obra_id: 'O7', casa_id: c8, fecha: '2026-12-16', retira_tipo: 'contratista', retira_id: elec.id, nota: 'tablero', items: [{ material_id: 'M2', cantidad: 2 }, { material_id: 'M4', cantidad: 5, nota: 'rollo' }] }, tb)
const s2 = llamar('guardarSalida', { obra_id: 'O7', casa_id: c7, fecha: '2026-12-15', retira_tipo: 'trabajador', retira_id: 'T1', items: [{ material_id: 'M0', cantidad: 4 }] }, tb)
assert.equal(s2.numero, 2)
let sals = llamar('salidas', { obra_id: 'O7' }, tb)
assert.equal(sals.length, 2)
assert.equal(sals.find((x) => x.id === s1.id).retira_nombre, 'Electricos Juan Loja')
assert.equal(sals.find((x) => x.id === s1.id).items.length, 2)
assert.equal(llamar('salidas', { obra_id: 'O7', desde: '2026-12-16', hasta: '2026-12-16' }, tr).length, 1, 'informes ve salidas')
assert.throws(() => llamar('guardarSalida', { obra_id: 'O7', casa_id: c8, fecha: '2026-12-16', retira_tipo: 'trabajador', retira_id: 'T1', items: [{ material_id: 'M2', cantidad: 1 }] }, tr), /permiso/)
llamar('borrarSalida', { id: s2.id }, tb)
assert.equal(llamar('salidas', { obra_id: 'O7' }, tb).length, 1)
// no se puede quitar del catálogo un material que salió
const filas2 = llamar('materiales', {}, tok).filter((m) => m.activo && m.id !== 'M4').map((m) => ({ codigo: m.codigo, nombre: m.nombre, unidad: m.unidad }))
assert.throws(() => llamar('cargarCatalogo', { filas: filas2 }, tok), /pedidos/)

// --- unir una obra creada aparte como casa de otra
const o9 = llamar('guardarObra', { fila: { nombre: 'Casa 9' } }, tok)
const c9 = llamar('inicio', {}, tok).casas.find((c) => c.obra_id === o9.id).id
llamar('guardarUsuario', { fila: { usuario: 'solo9', nombre: 'Solo 9', clave: 'solo999', permisos: ['jornada'], obras: [o9.id] } }, tok)
llamar('guardarGrupo', { obra_id: o9.id, casa_id: c9, fecha: '2026-12-16', actividad_id: act.id, trabajadores: ['T12'] }, tok)
assert.throws(() => llamar('unirObra', { de: o9.id, a: 'O7' }, tr), /permiso/)
llamar('unirObra', { de: o9.id, a: 'O7' }, tok)
const ini3 = llamar('inicio', {}, tok)
assert.ok(ini3.casas.some((c) => c.id === c9 && c.obra_id === 'O7'), 'la casa pasa a la obra')
assert.equal(ini3.obras.find((o) => o.id === o9.id).activa, false)
assert.ok(llamar('dia', { obra_id: 'O7', fecha: '2026-12-16' }, tok).grupos.some((g) => g.casa_id === c9), 'el grupo pasa a la obra')
assert.deepEqual(llamar('inicio', {}, llamar('login', { usuario: 'solo9', clave: 'solo999' }).token).obras.map((o) => o.id), ['O7'])

console.log('OK: todas las pruebas del backend pasaron')
