/**
 * Greenpark · Control de obra — backend en Google Apps Script.
 *
 * La hoja de cálculo es la base de datos: cada pestaña es una tabla.
 * La app (GitHub Pages) llama a este script con POST y un JSON { accion, token, ...datos }.
 *
 * Al publicar una versión nueva no hace falta ejecutar nada: con la primera petición
 * el script ordena las pestañas (migración) según VERSION.
 */

const VERSION = 5
// Hoja de cálculo que sirve de base de datos. La primera vez el script la crea en la cuenta
// que lo publica y guarda su id en las propiedades del script (ID_HOJA).
let LIBRO_CACHE = null
const libro = function () {
  if (LIBRO_CACHE) return LIBRO_CACHE
  const props = PropertiesService.getScriptProperties()
  const id = props.getProperty('ID_HOJA')
  if (id) LIBRO_CACHE = SpreadsheetApp.openById(id)
  else {
    LIBRO_CACHE = SpreadsheetApp.create('Greenpark obra - datos')
    props.setProperty('ID_HOJA', LIBRO_CACHE.getId())
  }
  return LIBRO_CACHE
}
const DURACION_SESION_HORAS = 24 * 30
/** Jornada de 7:00 a 12:00 y de 13:00 a 17:00. */
const HORAS_JORNADA = 9

const TABLAS = {
  Usuarios: ['id', 'usuario', 'nombre', 'permisos', 'obras', 'activo', 'hash', 'sal', 'creado_en'],
  Sesiones: ['token', 'usuario_id', 'expira'],
  Obras: ['id', 'nombre', 'ubicacion', 'activa', 'creado_en'],
  // Una obra (ej.: Racar Garden) tiene varias casas; cada grupo y cada salida dicen a qué casa van.
  Casas: ['id', 'obra_id', 'nombre', 'activa', 'creado_en'],
  Trabajadores: ['id', 'nombre', 'cargo', 'activo', 'creado_en'],
  Contratistas: ['id', 'nombre', 'especialidad', 'activo', 'creado_en'],
  Actividades: ['id', 'nombre', 'unidad', 'activo', 'creado_en'],
  // Jornada: en la mañana se arma cada grupo (actividad + personas); en la tarde se anota la cantidad hecha.
  Grupos: ['id', 'obra_id', 'casa_id', 'fecha', 'actividad_id', 'lugar', 'cantidad', 'nota', 'foto_id', 'creado_por', 'creado_en', 'avance_por', 'avance_en'],
  GrupoPersonas: ['grupo_id', 'trabajador_id', 'horas', 'obra_id', 'fecha'],
  // Bodega
  // Proveedor a quien se le cotiza/compra cada material (ferreterías, distribuidores, etc.).
  Proveedores: ['id', 'nombre', 'activo', 'creado_en'],
  Materiales: ['id', 'codigo', 'nombre', 'categoria', 'unidad', 'sinonimos', 'foto_id', 'proveedor_id', 'activo', 'creado_por', 'creado_en'],
  Pedidos: ['id', 'numero', 'obra_id', 'casa_id', 'fecha', 'fecha_llegada', 'urgente', 'estado', 'nota', 'creado_por', 'creado_en'],
  PedidoItems: ['id', 'pedido_id', 'material_id', 'cantidad', 'recibido', 'nota'],
  Recepciones: ['id', 'pedido_id', 'item_id', 'material_id', 'cantidad', 'fecha', 'creado_por', 'creado_en'],
  // Salida de bodega: para qué casa y quién retira (un trabajador o un contratista).
  Salidas: ['id', 'numero', 'obra_id', 'casa_id', 'fecha', 'retira_tipo', 'retira_id', 'retira_nombre', 'nota', 'creado_por', 'creado_en'],
  SalidaItems: ['id', 'salida_id', 'material_id', 'cantidad', 'nota'],
}
const NUMERICOS = ['cantidad', 'horas', 'recibido', 'numero']
const BOOLEANOS = ['activo', 'activa', 'urgente']
/** Pestañas de la versión anterior. Se borran si están vacías; si tienen datos se renombran "Antiguo - …". */
const OBSOLETAS = ['Jornadas', 'Cuadrillas', 'Miembros', 'Movimientos', 'Requerimientos', 'RequerimientoItems']

const PERMISOS = ['jornada', 'corregir', 'personal', 'informes', 'pedir', 'recibir', 'salidas', 'compras', 'admin']

const ACTIVIDADES_BASE = [
  ['Replanteo y nivelación', 'm2'], ['Excavación manual', 'm3'], ['Relleno compactado', 'm3'],
  ['Replantillo de hormigón', 'm2'], ['Armado de acero de refuerzo', 'kg'], ['Encofrado', 'm2'],
  ['Fundición de hormigón', 'm3'], ['Mampostería de bloque', 'm2'], ['Enlucido', 'm2'],
  ['Contrapiso', 'm2'], ['Masillado de piso', 'm2'], ['Cerámica y porcelanato', 'm2'],
  ['Empaste y pintura', 'm2'], ['Gypsum y tumbado', 'm2'], ['Instalaciones sanitarias', 'pto'],
  ['Instalaciones eléctricas', 'pto'], ['Desalojo de material', 'm3'], ['Tareas varias', 'h'],
]

/** Proveedores reales de GreenPark (base de datos de proveedores), para no partir de cero. */
const PROVEEDORES_BASE = [
  'POLIPRO - ALUCOBOND', 'Ivan Loja', 'Graiman', 'Transporte', 'Lislop S.A', 'Pintulac', 'Providrio',
  'Juan Carlos Dominguez', 'Miguel Huricocha', 'Mega Hierro', 'Doopler', 'Kywi', 'Mc Balzay',
  'La Roca - Pega Plus', 'Comercial Pinaure', 'Kubiec', 'Fabrica Orellana', 'Providrio Sucursal Totoracocha',
  'HOLCIM', 'Sicon', 'Galo Zumba', 'Vitroroca C.L', 'El Artesano', 'Electroing', 'RioFerre',
  'KOVA Mina La Milagrosa', 'Christian Cedillo', 'Vita Vidrio', 'Edímca', 'Imporquivi', 'Incoa',
  'Edesa - Briggs', 'MOLMA', 'SIKA', 'Dekorhouse', 'Estuco', 'Maquinaria (Armando Toledo)', 'Juan Montero',
  'ElectroAzuay', 'NOVUM', 'Edmundo Vega - áridos', 'Maquinaria (Ivan Contreras)', 'MADEPLAC', 'CobreHome',
  'Laura Tenesaca', 'Manuel Merino', 'Rivera Gas',
]

// ------------------------------------------------------------------ entrada

function doGet() {
  asegurarInstalacion()
  return json({ ok: true, app: 'greenpark-obra', version: VERSION })
}

/** Instala o migra las pestañas con la primera petición de cada versión. */
function asegurarInstalacion() {
  const props = PropertiesService.getScriptProperties()
  if (props.getProperty('INSTALADO') === String(VERSION)) return
  conBloqueo(function () {
    if (props.getProperty('INSTALADO') === String(VERSION)) return
    instalar()
    props.setProperty('INSTALADO', String(VERSION))
  })
}

function doPost(e) {
  try {
    asegurarInstalacion()
    const p = JSON.parse(e.postData.contents)
    const fn = ACCIONES[p.accion]
    if (!fn) throw new Error('Acción desconocida')
    if (p.accion === 'login') return json({ ok: true, datos: fn(p) })
    const yo = sesion(p.token)
    return json({ ok: true, datos: fn(p, yo) })
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) })
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON)
}

/** Crea las pestañas que falten y pasa las existentes a las columnas de esta versión. */
function instalar() {
  const ss = libro()
  if (ss.getName() !== 'Greenpark obra - datos') ss.rename('Greenpark obra - datos')
  Object.keys(TABLAS).forEach(function (nombre) {
    let h = ss.getSheetByName(nombre)
    const cab = TABLAS[nombre]
    if (!h) h = ss.insertSheet(nombre)
    else migrarPestana(h, nombre)
    h.getRange('A:Z').setNumberFormat('@') // todo como texto: evita que Sheets cambie fechas o códigos
    h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#3c6b47').setFontColor('#ffffff')
    h.setFrozenRows(1)
  })
  // Los rubros con presupuesto y rendimiento ya no se usan: se reemplazan por actividades simples.
  const rubros = ss.getSheetByName('Rubros')
  if (rubros) ss.deleteSheet(rubros)
  OBSOLETAS.forEach(function (nombre) {
    const h = ss.getSheetByName(nombre)
    if (!h) return
    if (h.getLastRow() <= 1) ss.deleteSheet(h)
    else h.setName('Antiguo - ' + nombre)
  })
  ;['Hoja 1', 'Sheet1'].forEach(function (n) { const h = ss.getSheetByName(n); if (h && ss.getSheets().length > 1) ss.deleteSheet(h) })
  // cada obra necesita al menos una casa: se crea una con el nombre de la obra y se asigna a lo que no tenga casa
  const casas = leer('Casas')
  leer('Obras').forEach(function (o) {
    let c = casas.filter(function (x) { return x.obra_id === o.id })[0]
    if (!c) { c = insertar('Casas', { id: uuid(), obra_id: o.id, nombre: o.nombre, activa: true, creado_en: ahora() }); casas.push(c) }
    leer('Grupos').filter(function (g) { return g.obra_id === o.id && !g.casa_id }).forEach(function (g) { actualizar('Grupos', g, { casa_id: c.id }) })
  })
  if (leer('Actividades').length === 0) {
    insertarVarios('Actividades', ACTIVIDADES_BASE.map(function (a) { return { id: uuid(), nombre: a[0], unidad: a[1], activo: true, creado_en: ahora() } }))
  }
  if (leer('Proveedores').length === 0) {
    insertarVarios('Proveedores', PROVEEDORES_BASE.map(function (n) { return { id: uuid(), nombre: n, activo: true, creado_en: ahora() } }))
  }
  carpetaFotos()
  return 'Listo'
}

/** Reescribe una pestaña con las columnas nuevas, tomando cada dato por el nombre de su columna. */
function migrarPestana(h, nombre) {
  const cab = TABLAS[nombre]
  const ancho = Math.max(1, h.getLastColumn())
  const viejas = h.getRange(1, 1, 1, ancho).getValues()[0].map(String)
  while (viejas.length && !viejas[viejas.length - 1]) viejas.pop()
  if (viejas.join('|') === cab.join('|')) return
  const n = h.getLastRow()
  const filas = n > 1 ? h.getRange(2, 1, n - 1, viejas.length).getValues() : []
  const nuevas = filas.map(function (f) {
    const o = {}
    viejas.forEach(function (c, j) { o[c] = f[j] })
    if (nombre === 'Usuarios' && !o.permisos) {
      o.permisos = o.rol === 'admin' ? 'admin' : o.rol === 'bodeguero' ? 'pedir,recibir' : o.rol === 'residente' ? 'jornada,personal,informes,pedir' : ''
    }
    if (nombre === 'Materiales' && (o.activo === undefined || o.activo === '')) o.activo = o.estado === 'inactivo' ? 'false' : 'true'
    return cab.map(function (c) { return o[c] === undefined ? '' : aCelda(o[c] instanceof Date ? o[c].toISOString() : o[c]) })
  })
  h.clear()
  h.getRange(1, 1, 1, cab.length).setValues([cab])
  if (nuevas.length) h.getRange(2, 1, nuevas.length, cab.length).setNumberFormat('@').setValues(nuevas)
}

// ------------------------------------------------------------------ tablas

function hoja(nombre) {
  const h = libro().getSheetByName(nombre)
  if (!h) throw new Error('Falta la pestaña ' + nombre)
  return h
}

function leer(nombre) {
  const h = hoja(nombre)
  const n = h.getLastRow()
  if (n < 2) return []
  const cab = TABLAS[nombre]
  const out = []
  h.getRange(2, 1, n - 1, cab.length).getValues().forEach(function (fila, i) {
    if (fila[0] === '' || fila[0] === null) return // fila vacía o sin id: se ignora
    const o = { _fila: i + 2 }
    cab.forEach(function (c, j) { o[c] = desdeCelda(c, fila[j]) })
    out.push(o)
  })
  return out
}

function desdeCelda(c, v) {
  if (v === '' || v === null || v === undefined) return null
  if (NUMERICOS.indexOf(c) >= 0) return Number(v)
  if (BOOLEANOS.indexOf(c) >= 0) return v === true || v === 'TRUE' || v === 'true' || v === 'si'
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Guayaquil', 'yyyy-MM-dd')
  return String(v)
}
function aCelda(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v)
}

function insertar(nombre, obj) {
  insertarVarios(nombre, [obj])
  return obj
}

function insertarVarios(nombre, objs) {
  if (!objs.length) return
  const cab = TABLAS[nombre]
  const h = hoja(nombre)
  h.getRange(h.getLastRow() + 1, 1, objs.length, cab.length)
    .setValues(objs.map(function (o) { return cab.map(function (c) { return aCelda(o[c]) }) }))
}

function actualizar(nombre, fila, cambios) {
  const cab = TABLAS[nombre]
  const nuevo = { _fila: fila._fila }
  cab.forEach(function (c) { nuevo[c] = c in cambios ? cambios[c] : fila[c] })
  hoja(nombre).getRange(fila._fila, 1, 1, cab.length).setValues([cab.map(function (c) { return aCelda(nuevo[c]) })])
  return nuevo
}

/** Borra filas que cumplan la condición (de abajo hacia arriba para no mover índices). */
function borrar(nombre, cond) {
  const h = hoja(nombre)
  leer(nombre).filter(cond).map(function (f) { return f._fila }).sort(function (a, b) { return b - a })
    .forEach(function (r) { h.deleteRow(r) })
}

/** Reemplaza todo el contenido de una pestaña de una vez. */
function reescribir(nombre, objs) {
  const cab = TABLAS[nombre]
  const h = hoja(nombre)
  const n = h.getLastRow()
  if (n > 1) h.getRange(2, 1, n - 1, cab.length).clearContent()
  if (objs.length) h.getRange(2, 1, objs.length, cab.length).setValues(objs.map(function (o) { return cab.map(function (c) { return aCelda(o[c]) }) }))
}

function porId(nombre, id) {
  const f = leer(nombre).filter(function (x) { return x.id === id })[0]
  if (!f) throw new Error('No existe el registro')
  return f
}

const uuid = function () { return Utilities.getUuid() }
const ahora = function () { return new Date().toISOString() }
const limpiar = function (o) { const c = Object.assign({}, o); delete c._fila; delete c.hash; delete c.sal; return c }
function hoyEc() { return Utilities.formatDate(new Date(), 'America/Guayaquil', 'yyyy-MM-dd') }
const esFecha = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) }

function conBloqueo(fn) {
  const l = LockService.getScriptLock()
  l.waitLock(25000)
  try { return fn() } finally { l.releaseLock() }
}

// ------------------------------------------------------------------ usuarios, sesión y permisos

function hashClave(clave, sal) {
  let h = sal + clave
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sal))
  }
  return h
}

const lista = function (s) { return String(s || '').split(',').map(function (x) { return x.trim() }).filter(String) }

function sesion(token) {
  if (!token) throw new Error('Sesión vencida')
  const s = leer('Sesiones').filter(function (x) { return x.token === token })[0]
  if (!s || new Date(s.expira) < new Date()) throw new Error('Sesión vencida')
  const u = leer('Usuarios').filter(function (x) { return x.id === s.usuario_id })[0]
  if (!u || !u.activo) throw new Error('Usuario desactivado')
  u.permisosLista = lista(u.permisos)
  u.obrasLista = lista(u.obras)
  return u
}

function puede(yo, permiso) { return yo.permisosLista.indexOf('admin') >= 0 || yo.permisosLista.indexOf(permiso) >= 0 }
function exigir(yo) {
  const ps = Array.prototype.slice.call(arguments, 1)
  if (!ps.some(function (p) { return puede(yo, p) })) throw new Error('No tienes permiso para esto')
}
function enObra(yo, obraId) {
  if (!obraId) throw new Error('Falta la obra')
  if (!puede(yo, 'admin') && yo.obrasLista.indexOf(obraId) < 0) throw new Error('No tienes acceso a esta obra')
}
/** Con "jornada" se registra el día de hoy; los días anteriores necesitan "corregir". */
function fechaEditable(yo, fecha) {
  if (!esFecha(fecha)) throw new Error('Fecha no válida')
  const hoy = hoyEc()
  if (fecha > hoy) throw new Error('No se puede registrar un día que todavía no llega')
  if (fecha < hoy && !puede(yo, 'corregir')) throw new Error('Solo puedes registrar el día de hoy. Pide el permiso "Corregir días pasados".')
}

// ------------------------------------------------------------------ fotos en Drive

function carpetaFotos() {
  const props = PropertiesService.getScriptProperties()
  const id = props.getProperty('CARPETA_FOTOS')
  if (id) { try { return DriveApp.getFolderById(id) } catch (e) { /* se recrea */ } }
  const ss = DriveApp.getFileById(libro().getId())
  const padre = ss.getParents().hasNext() ? ss.getParents().next() : DriveApp.getRootFolder()
  const c = padre.createFolder('Greenpark obra - fotos')
  props.setProperty('CARPETA_FOTOS', c.getId())
  return c
}

// ------------------------------------------------------------------ acciones

const ACCIONES = {
  /** El primer usuario que entra cuando la hoja Usuarios está vacía queda como administrador. */
  login: function (p) {
    return conBloqueo(function () {
      const usuario = String(p.usuario || '').trim().toLowerCase()
      if (!usuario || !p.clave) throw new Error('Usuario o contraseña incorrectos')
      const usuarios = leer('Usuarios')
      let u = usuarios.filter(function (x) { return x.usuario === usuario })[0]
      if (!u && usuarios.length === 0) {
        const sal = uuid()
        u = insertar('Usuarios', { id: uuid(), usuario: usuario, nombre: usuario, permisos: 'admin', obras: '', activo: true, hash: hashClave(p.clave, sal), sal: sal, creado_en: ahora() })
      }
      if (!u || !u.activo || hashClave(p.clave, u.sal) !== u.hash) throw new Error('Usuario o contraseña incorrectos')
      borrar('Sesiones', function (s) { return new Date(s.expira) < new Date() })
      const token = uuid() + uuid()
      insertar('Sesiones', { token: token, usuario_id: u.id, expira: new Date(Date.now() + DURACION_SESION_HORAS * 3600e3).toISOString() })
      return { token: token }
    })
  },

  salir: function (p) { borrar('Sesiones', function (s) { return s.token === p.token }); return true },

  inicio: function (p, yo) {
    const obras = leer('Obras').filter(function (o) { return puede(yo, 'admin') || yo.obrasLista.indexOf(o.id) >= 0 })
    const perfil = limpiar(yo)
    perfil.permisos = puede(yo, 'admin') ? PERMISOS.slice() : yo.permisosLista
    delete perfil.permisosLista; delete perfil.obrasLista
    const ids = {}
    obras.forEach(function (o) { ids[o.id] = true })
    const casas = leer('Casas').filter(function (c) { return ids[c.obra_id] }).map(limpiar)
    return { perfil: perfil, obras: obras.map(limpiar), casas: casas, hoy: hoyEc(), horas_jornada: HORAS_JORNADA }
  },

  cambiarClave: function (p, yo) {
    if (hashClave(p.actual, yo.sal) !== yo.hash) throw new Error('La contraseña actual no es correcta')
    if (String(p.nueva || '').length < 6) throw new Error('La nueva contraseña debe tener al menos 6 caracteres')
    const sal = uuid()
    return conBloqueo(function () { actualizar('Usuarios', yo, { hash: hashClave(p.nueva, sal), sal: sal }); return true })
  },

  // --- personal y actividades
  catalogos: function (p, yo) {
    exigir(yo, 'jornada', 'informes', 'personal', 'salidas', 'compras')
    return {
      trabajadores: leer('Trabajadores').map(limpiar), actividades: leer('Actividades').map(limpiar),
      contratistas: leer('Contratistas').map(limpiar), proveedores: leer('Proveedores').map(limpiar),
    }
  },

  guardarTrabajador: function (p, yo) {
    exigir(yo, 'personal')
    const f = p.fila || {}
    const nombre = String(f.nombre || '').trim()
    if (nombre.length < 3) throw new Error('Escribe el nombre del trabajador')
    return conBloqueo(function () {
      const o = { nombre: nombre, cargo: String(f.cargo || '').trim(), activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Trabajadores', porId('Trabajadores', f.id), o))
      if (leer('Trabajadores').some(function (t) { return normalizar(t.nombre) === normalizar(nombre) })) throw new Error('Ya existe un trabajador con ese nombre')
      return insertar('Trabajadores', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  /** Crear una actividad: con "personal" o desde la jornada. Cambiar una existente: solo con "personal". */
  guardarActividad: function (p, yo) {
    const f = p.fila || {}
    exigir.apply(null, [yo].concat(f.id ? ['personal'] : ['personal', 'jornada']))
    const nombre = limpiarNombre(f.nombre)
    const unidad = String(f.unidad || '').trim()
    if (nombre.length < 3) throw new Error('Escribe el nombre de la actividad')
    if (!unidad) throw new Error('Escribe la unidad (m2, m3, kg, pto…)')
    return conBloqueo(function () {
      const o = { nombre: nombre, unidad: unidad, activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Actividades', porId('Actividades', f.id), o))
      const igual = leer('Actividades').filter(function (a) { return normalizar(a.nombre) === normalizar(nombre) })[0]
      // si ya existe (aunque esté oculta) se usa esa y se vuelve a mostrar
      if (igual) return limpiar(igual.activo ? igual : actualizar('Actividades', igual, { activo: true }))
      return insertar('Actividades', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  /** Contratistas que retiran material (eléctricos, ceramiqueros…). Se crean desde Ajustes o desde una salida. */
  guardarContratista: function (p, yo) {
    exigir(yo, 'personal', 'salidas')
    const f = p.fila || {}
    const nombre = limpiarNombre(f.nombre)
    if (nombre.length < 3) throw new Error('Escribe el nombre del contratista')
    return conBloqueo(function () {
      const o = { nombre: nombre, especialidad: String(f.especialidad || '').trim(), activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Contratistas', porId('Contratistas', f.id), o))
      const igual = leer('Contratistas').filter(function (c) { return normalizar(c.nombre) === normalizar(nombre) })[0]
      if (igual) return limpiar(igual.activo ? igual : actualizar('Contratistas', igual, { activo: true }))
      return insertar('Contratistas', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  /** Proveedor a quien se cotiza o compra material (ferreterías, distribuidores…). */
  guardarProveedor: function (p, yo) {
    exigir(yo, 'compras')
    const f = p.fila || {}
    const nombre = limpiarNombre(f.nombre)
    if (nombre.length < 2) throw new Error('Escribe el nombre del proveedor')
    return conBloqueo(function () {
      const o = { nombre: nombre, activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Proveedores', porId('Proveedores', f.id), o))
      const igual = leer('Proveedores').filter(function (x) { return normalizar(x.nombre) === normalizar(nombre) })[0]
      if (igual) return limpiar(igual.activo ? igual : actualizar('Proveedores', igual, { activo: true }))
      return insertar('Proveedores', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  guardarCasa: function (p, yo) {
    exigir(yo, 'admin')
    const f = p.fila || {}
    const nombre = limpiarNombre(f.nombre)
    if (nombre.length < 2) throw new Error('Escribe el nombre de la casa')
    return conBloqueo(function () {
      if (f.id) return limpiar(actualizar('Casas', porId('Casas', f.id), { nombre: nombre, activa: f.activa !== false }))
      porId('Obras', f.obra_id)
      if (leer('Casas').some(function (c) { return c.obra_id === f.obra_id && normalizar(c.nombre) === normalizar(nombre) })) throw new Error('Esa casa ya existe en la obra')
      return insertar('Casas', { id: uuid(), obra_id: f.obra_id, nombre: nombre, activa: true, creado_en: ahora() })
    })
  },

  /** Une la obra "de" dentro de "a": sus casas, grupos, pedidos y salidas pasan a "a" y "de" queda desactivada. */
  unirObra: function (p, yo) {
    exigir(yo, 'admin')
    if (!p.de || !p.a || p.de === p.a) throw new Error('Elige dos obras distintas')
    return conBloqueo(function () {
      const de = porId('Obras', p.de), a = porId('Obras', p.a)
      ;['Casas', 'Grupos', 'GrupoPersonas', 'Pedidos', 'Salidas'].forEach(function (t) {
        leer(t).filter(function (x) { return x.obra_id === de.id }).forEach(function (x) { actualizar(t, x, { obra_id: a.id }) })
      })
      actualizar('Obras', de, { activa: false, nombre: de.nombre + ' (unida a ' + a.nombre + ')' })
      leer('Usuarios').forEach(function (u) {
        const os = lista(u.obras)
        if (os.indexOf(de.id) < 0) return
        const nuevas = os.filter(function (x) { return x !== de.id })
        if (nuevas.indexOf(a.id) < 0) nuevas.push(a.id)
        actualizar('Usuarios', u, { obras: nuevas.join(',') })
      })
      return true
    })
  },

  // --- obras y usuarios (administrador)
  guardarObra: function (p, yo) {
    exigir(yo, 'admin')
    const f = p.fila || {}
    if (String(f.nombre || '').trim().length < 2) throw new Error('Escribe el nombre de la obra')
    return conBloqueo(function () {
      const o = { nombre: String(f.nombre).trim(), ubicacion: f.ubicacion || '', activa: f.activa !== false }
      if (f.id) return limpiar(actualizar('Obras', porId('Obras', f.id), o))
      const nueva = insertar('Obras', Object.assign({ id: uuid(), creado_en: ahora() }, o))
      insertar('Casas', { id: uuid(), obra_id: nueva.id, nombre: nueva.nombre, activa: true, creado_en: ahora() })
      return nueva
    })
  },

  usuarios: function (p, yo) {
    exigir(yo, 'admin')
    return leer('Usuarios').map(limpiar)
  },

  guardarUsuario: function (p, yo) {
    exigir(yo, 'admin')
    return conBloqueo(function () {
      const f = p.fila || {}
      const usuario = String(f.usuario || '').trim().toLowerCase()
      if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('El usuario debe tener de 3 a 30 letras o números, sin espacios')
      const todos = leer('Usuarios')
      if (todos.some(function (x) { return x.usuario === usuario && x.id !== f.id })) throw new Error('Ese usuario ya existe')
      const permisos = (f.permisos || []).filter(function (x) { return PERMISOS.indexOf(x) >= 0 })
      if (f.id === yo.id && (permisos.indexOf('admin') < 0 || f.activo === false)) throw new Error('No puedes quitarte el acceso de administrador')
      const o = { usuario: usuario, nombre: String(f.nombre || usuario).trim(), permisos: permisos.join(','), activo: f.activo !== false, obras: (f.obras || []).join(',') }
      if (f.clave) {
        if (String(f.clave).length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres')
        o.sal = uuid(); o.hash = hashClave(f.clave, o.sal)
      }
      if (f.id) {
        const u = actualizar('Usuarios', porId('Usuarios', f.id), o)
        if (o.activo === false || f.clave) borrar('Sesiones', function (s) { return s.usuario_id === f.id })
        return limpiar(u)
      }
      if (!f.clave) throw new Error('Escribe una contraseña para el usuario nuevo')
      return limpiar(insertar('Usuarios', Object.assign({ id: uuid(), creado_en: ahora() }, o)))
    })
  },

  // --- jornada diaria
  /** Grupos de un día con sus personas. */
  dia: function (p, yo) {
    exigir(yo, 'jornada', 'informes')
    enObra(yo, p.obra_id)
    return { grupos: gruposDe(function (g) { return g.obra_id === p.obra_id && g.fecha === p.fecha }) }
  },

  /**
   * En la mañana: crea o cambia un grupo (actividad, lugar y personas).
   * Admite un id puesto por quien llama (para guardados hechos sin señal, que se reintentan
   * solos): si ese id ya existe se actualiza ese grupo en vez de crear uno repetido.
   */
  guardarGrupo: function (p, yo) {
    exigir(yo, 'jornada')
    const ps = (p.trabajadores || []).filter(String)
    if (!p.actividad_id) throw new Error('Elige la actividad')
    if (!ps.length) throw new Error('Elige al menos un trabajador')
    return conBloqueo(function () {
      const g0 = p.id ? (leer('Grupos').filter(function (x) { return x.id === p.id })[0] || null) : null
      const obra = g0 ? g0.obra_id : p.obra_id
      const fecha = g0 ? g0.fecha : p.fecha
      if (!obra) throw new Error('Falta la obra')
      if (!esFecha(fecha)) throw new Error('Falta la fecha')
      enObra(yo, obra)
      fechaEditable(yo, fecha)
      porId('Actividades', p.actividad_id)
      const casa = casaDe(obra, p.casa_id || (g0 && g0.casa_id))
      const datos = { obra_id: obra, casa_id: casa, fecha: fecha, actividad_id: p.actividad_id, lugar: String(p.lugar || '').trim() }
      const g = g0 ? actualizar('Grupos', g0, datos) : insertar('Grupos', Object.assign({ id: p.id || uuid(), creado_por: yo.id, creado_en: ahora() }, datos))
      const id = g0 ? g0.id : g.id
      const actuales = leer('GrupoPersonas').filter(function (m) { return m.grupo_id === id })
      borrar('GrupoPersonas', function (m) { return m.grupo_id === id && ps.indexOf(m.trabajador_id) < 0 })
      insertarVarios('GrupoPersonas', ps.filter(function (t) { return !actuales.some(function (m) { return m.trabajador_id === t }) })
        .map(function (t) { return { grupo_id: id, trabajador_id: t, horas: HORAS_JORNADA, obra_id: obra, fecha: fecha } }))
      return { id: id }
    })
  },

  /** Si ya se había borrado (por ejemplo, un reintento sin señal) no es un error: queda igual. */
  borrarGrupo: function (p, yo) {
    exigir(yo, 'jornada')
    return conBloqueo(function () {
      const g = leer('Grupos').filter(function (x) { return x.id === p.id })[0]
      if (!g) return true
      enObra(yo, g.obra_id)
      fechaEditable(yo, g.fecha)
      borrar('GrupoPersonas', function (m) { return m.grupo_id === g.id })
      borrar('Grupos', function (x) { return x.id === g.id })
      return true
    })
  },

  /** En la tarde: cantidad hecha por el grupo y horas de cada persona. */
  avanceGrupo: function (p, yo) {
    exigir(yo, 'jornada')
    if (p.cantidad === null || p.cantidad === undefined || p.cantidad === '' || isNaN(Number(p.cantidad)) || Number(p.cantidad) < 0) throw new Error('Escribe la cantidad hecha (puede ser 0)')
    return conBloqueo(function () {
      const g = porId('Grupos', p.id)
      enObra(yo, g.obra_id)
      fechaEditable(yo, g.fecha)
      actualizar('Grupos', g, { cantidad: Number(p.cantidad), nota: String(p.nota || '').trim(), foto_id: p.foto_id || g.foto_id, avance_por: yo.id, avance_en: ahora() })
      const ms = leer('GrupoPersonas').filter(function (m) { return m.grupo_id === g.id })
      ;(p.personas || []).forEach(function (n) {
        const m = ms.filter(function (x) { return x.trabajador_id === n.trabajador_id })[0]
        const horas = Number(n.horas)
        if (isNaN(horas) || horas < 0 || horas > 16) throw new Error('Las horas deben estar entre 0 y 16')
        if (m && m.horas !== horas) actualizar('GrupoPersonas', m, { horas: horas })
      })
      return true
    })
  },

  /** Copia los grupos del último día registrado (actividad, lugar y personas, sin cantidades). */
  repetirDia: function (p, yo) {
    exigir(yo, 'jornada')
    enObra(yo, p.obra_id)
    return conBloqueo(function () {
      fechaEditable(yo, p.fecha)
      const grupos = leer('Grupos').filter(function (g) { return g.obra_id === p.obra_id })
      if (grupos.some(function (g) { return g.fecha === p.fecha })) throw new Error('Este día ya tiene grupos')
      const anterior = grupos.filter(function (g) { return g.fecha < p.fecha }).reduce(function (m, g) { return g.fecha > m ? g.fecha : m }, '')
      if (!anterior) throw new Error('No hay un día anterior para copiar')
      const activos = {}
      leer('Trabajadores').forEach(function (t) { if (t.activo) activos[t.id] = true })
      const personas = leer('GrupoPersonas')
      const nuevos = [], nuevasP = []
      grupos.filter(function (g) { return g.fecha === anterior }).forEach(function (g) {
        const id = uuid()
        const ps = personas.filter(function (m) { return m.grupo_id === g.id && activos[m.trabajador_id] })
        if (!ps.length) return
        nuevos.push({ id: id, obra_id: g.obra_id, casa_id: g.casa_id, fecha: p.fecha, actividad_id: g.actividad_id, lugar: g.lugar, creado_por: yo.id, creado_en: ahora() })
        ps.forEach(function (m) { nuevasP.push({ grupo_id: id, trabajador_id: m.trabajador_id, horas: HORAS_JORNADA, obra_id: g.obra_id, fecha: p.fecha }) })
      })
      insertarVarios('Grupos', nuevos)
      insertarVarios('GrupoPersonas', nuevasP)
      return { desde: anterior, grupos: nuevos.length }
    })
  },

  subirFoto: function (p, yo) {
    if (!p.base64) throw new Error('Falta la foto')
    const blob = Utilities.newBlob(Utilities.base64Decode(p.base64), p.tipo || 'image/jpeg', (p.nombre || uuid()) + '.jpg')
    if (blob.getBytes().length > 4 * 1024 * 1024) throw new Error('La foto es muy grande')
    const f = carpetaFotos().createFile(blob)
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
    f.setDescription('Subida por ' + yo.usuario + ' el ' + ahora())
    return { id: f.getId() }
  },

  /** Datos para informes: grupos del periodo y lo acumulado por actividad desde el inicio. */
  informe: function (p, yo) {
    exigir(yo, 'informes')
    enObra(yo, p.obra_id)
    const desde = esFecha(p.desde) ? p.desde : '0000-01-01'
    const hasta = esFecha(p.hasta) ? p.hasta : '9999-12-31'
    const acumulado = {}
    leer('Grupos').forEach(function (g) {
      if (g.obra_id !== p.obra_id || g.fecha > hasta || g.cantidad === null) return
      const a = (acumulado[g.actividad_id] = acumulado[g.actividad_id] || {})
      a[g.casa_id || ''] = (a[g.casa_id || ''] || 0) + g.cantidad
    })
    return { grupos: gruposDe(function (g) { return g.obra_id === p.obra_id && g.fecha >= desde && g.fecha <= hasta }), acumulado: acumulado }
  },

  // --- bodega: catálogo único de materiales
  materiales: function (p, yo) {
    exigir(yo, 'pedir', 'recibir', 'salidas', 'compras', 'informes')
    return leer('Materiales').filter(function (m) { return m.activo || puede(yo, 'admin') }).map(limpiar)
  },

  /** Producto nuevo creado desde la obra (con foto de referencia opcional). */
  crearMaterial: function (p, yo) {
    exigir(yo, 'pedir', 'compras')
    const nombre = limpiarNombre(p.nombre)
    if (nombre.length < 3) throw new Error('Escribe el nombre del producto')
    return conBloqueo(function () {
      const todos = leer('Materiales')
      const igual = todos.filter(function (m) { return m.activo && normalizar(m.nombre) === normalizar(nombre) })[0]
      if (igual) return limpiar(igual)
      return limpiar(insertar('Materiales', {
        id: uuid(), codigo: siguienteCodigo(todos), nombre: nombre, categoria: p.categoria || 'Varios', unidad: String(p.unidad || 'u').trim(),
        sinonimos: '', foto_id: p.foto_id || '', activo: true, creado_por: yo.id, creado_en: ahora(),
      }))
    })
  },

  editarMaterial: function (p, yo) {
    exigir(yo, 'admin')
    const f = p.fila || {}
    return conBloqueo(function () {
      const m = porId('Materiales', f.id)
      const c = {}
      if ('nombre' in f) { c.nombre = limpiarNombre(f.nombre); if (c.nombre.length < 3) throw new Error('Escribe el nombre del producto') }
      ;['categoria', 'unidad', 'sinonimos', 'foto_id'].forEach(function (k) { if (k in f) c[k] = String(f[k] || '').trim() })
      if ('activo' in f) c.activo = f.activo !== false
      return limpiar(actualizar('Materiales', m, c))
    })
  },

  /** A qué proveedor se le cotiza/compra este material (para exportar el pedido separado por proveedor). */
  asignarProveedor: function (p, yo) {
    exigir(yo, 'compras')
    return conBloqueo(function () {
      const m = porId('Materiales', p.material_id)
      if (p.proveedor_id) porId('Proveedores', p.proveedor_id)
      return limpiar(actualizar('Materiales', m, { proveedor_id: p.proveedor_id || '' }))
    })
  },

  /** "de" es el mismo producto que "a": sus nombres pasan como sinónimos, sus pedidos se mueven y "de" se desactiva. */
  unirMaterial: function (p, yo) {
    exigir(yo, 'admin')
    if (!p.de || !p.a || p.de === p.a) throw new Error('Elige dos productos distintos')
    return conBloqueo(function () {
      const de = porId('Materiales', p.de), a = porId('Materiales', p.a)
      actualizar('Materiales', a, { sinonimos: unirSinonimos(a.sinonimos, [de.nombre].concat(String(de.sinonimos || '').split(' | '))), foto_id: a.foto_id || de.foto_id })
      actualizar('Materiales', de, { activo: false, sinonimos: unirSinonimos(de.sinonimos, ['unido a ' + a.codigo]) })
      leer('PedidoItems').filter(function (i) { return i.material_id === de.id }).forEach(function (i) { actualizar('PedidoItems', i, { material_id: a.id }) })
      leer('Recepciones').filter(function (i) { return i.material_id === de.id }).forEach(function (i) { actualizar('Recepciones', i, { material_id: a.id }) })
      leer('SalidaItems').filter(function (i) { return i.material_id === de.id }).forEach(function (i) { actualizar('SalidaItems', i, { material_id: a.id }) })
      return true
    })
  },

  /**
   * Carga el catálogo depurado completo (reemplaza la pestaña). Cada fila se busca por código y conserva su id.
   * No deja borrar productos que ya estén en algún pedido.
   */
  cargarCatalogo: function (p, yo) {
    exigir(yo, 'admin')
    const filas = p.filas || []
    if (filas.length < 10) throw new Error('El catálogo viene vacío')
    return conBloqueo(function () {
      const actuales = leer('Materiales')
      const porCodigo = {}
      actuales.forEach(function (m) { porCodigo[m.codigo] = m })
      const vistos = {}
      const nuevos = filas.map(function (f) {
        const codigo = String(f.codigo || '').trim()
        const nombre = limpiarNombre(f.nombre)
        if (!codigo || !nombre) throw new Error('Hay una fila sin código o sin nombre')
        if (vistos[codigo]) throw new Error('Código repetido: ' + codigo)
        vistos[codigo] = true
        const m = porCodigo[codigo]
        return {
          id: m ? m.id : uuid(), codigo: codigo, nombre: nombre, categoria: f.categoria || 'Varios', unidad: f.unidad || 'u',
          sinonimos: f.sinonimos || '', foto_id: f.foto_id || (m ? m.foto_id : ''), activo: f.activo !== false,
          creado_por: m ? m.creado_por : yo.id, creado_en: m ? m.creado_en : ahora(),
        }
      })
      const ids = {}
      nuevos.forEach(function (m) { ids[m.id] = true })
      const usados = leer('PedidoItems').concat(leer('SalidaItems')).filter(function (i) { return !ids[i.material_id] })
      if (usados.length) throw new Error('Hay ' + usados.length + ' productos que están en pedidos y faltan en el catálogo nuevo')
      reescribir('Materiales', nuevos)
      return { productos: nuevos.length, antes: actuales.length }
    })
  },

  // --- bodega: pedidos de material
  /** Pedidos de la obra, con sus materiales y recepciones. Filtro opcional por fecha del pedido. */
  pedidos: function (p, yo) {
    exigir(yo, 'pedir', 'recibir', 'compras', 'informes')
    enObra(yo, p.obra_id)
    const desde = esFecha(p.desde) ? p.desde : '0000-01-01'
    const hasta = esFecha(p.hasta) ? p.hasta : '9999-12-31'
    const peds = leer('Pedidos').filter(function (r) { return r.obra_id === p.obra_id && r.fecha >= desde && r.fecha <= hasta })
    const ids = {}
    peds.forEach(function (r) { ids[r.id] = true })
    const items = leer('PedidoItems').filter(function (i) { return ids[i.pedido_id] })
    const recs = leer('Recepciones').filter(function (i) { return ids[i.pedido_id] })
    const nombres = {}
    leer('Usuarios').forEach(function (u) { nombres[u.id] = u.nombre })
    return peds.sort(function (a, b) { return b.numero - a.numero }).map(function (r) {
      const o = limpiar(r)
      o.creado_por_nombre = nombres[r.creado_por] || ''
      o.items = items.filter(function (i) { return i.pedido_id === r.id }).map(limpiar)
      o.recepciones = recs.filter(function (i) { return i.pedido_id === r.id }).map(function (x) { const c = limpiar(x); c.por = nombres[x.creado_por] || ''; return c })
      return o
    })
  },

  guardarPedido: function (p, yo) {
    exigir(yo, 'pedir', 'compras')
    enObra(yo, p.obra_id)
    if (!esFecha(p.fecha_llegada)) throw new Error('Elige la fecha en que debe llegar el material')
    const items = (p.items || []).filter(function (i) { return i.material_id && Number(i.cantidad) > 0 })
    if (!items.length) throw new Error('Agrega al menos un material con su cantidad')
    return conBloqueo(function () {
      const mats = {}
      leer('Materiales').forEach(function (m) { mats[m.id] = m })
      items.forEach(function (i) { if (!mats[i.material_id] || !mats[i.material_id].activo) throw new Error('Hay un material que ya no está en el catálogo') })
      const datos = { casa_id: p.casa_id ? casaDe(p.obra_id, p.casa_id) : '', fecha_llegada: p.fecha_llegada, urgente: p.urgente === true, nota: String(p.nota || '').trim() }
      let r
      if (p.id) {
        r = porId('Pedidos', p.id)
        enObra(yo, r.obra_id)
        puedeCambiarPedido(yo, r)
        r = actualizar('Pedidos', r, datos)
        borrar('PedidoItems', function (i) { return i.pedido_id === r.id })
      } else {
        const numero = leer('Pedidos').reduce(function (mx, x) { return Math.max(mx, Number(x.numero) || 0) }, 0) + 1
        r = insertar('Pedidos', Object.assign({ id: uuid(), numero: numero, obra_id: p.obra_id, fecha: hoyEc(), estado: 'pendiente', creado_por: yo.id, creado_en: ahora() }, datos))
      }
      insertarVarios('PedidoItems', items.map(function (i) {
        return { id: uuid(), pedido_id: r.id, material_id: i.material_id, cantidad: Number(i.cantidad), recibido: 0, nota: String(i.nota || '').trim() }
      }))
      return { id: r.id, numero: r.numero }
    })
  },

  anularPedido: function (p, yo) {
    exigir(yo, 'pedir', 'compras')
    return conBloqueo(function () {
      const r = porId('Pedidos', p.id)
      enObra(yo, r.obra_id)
      puedeCambiarPedido(yo, r)
      return limpiar(actualizar('Pedidos', r, { estado: 'anulado' }))
    })
  },

  /** Registra lo que llegó a obra de cada material del pedido. */
  recibir: function (p, yo) {
    exigir(yo, 'recibir')
    if (!esFecha(p.fecha) || p.fecha > hoyEc()) throw new Error('Fecha de llegada no válida')
    const cant = (p.items || []).filter(function (i) { return Number(i.cantidad) > 0 })
    if (!cant.length) throw new Error('Escribe la cantidad recibida de al menos un material')
    return conBloqueo(function () {
      const r = porId('Pedidos', p.pedido_id)
      enObra(yo, r.obra_id)
      if (r.estado === 'anulado') throw new Error('El pedido está anulado')
      const items = leer('PedidoItems').filter(function (i) { return i.pedido_id === r.id })
      const recs = []
      cant.forEach(function (n) {
        const it = items.filter(function (i) { return i.id === n.item_id })[0]
        if (!it) throw new Error('Material no encontrado en el pedido')
        recs.push({ id: uuid(), pedido_id: r.id, item_id: it.id, material_id: it.material_id, cantidad: Number(n.cantidad), fecha: p.fecha, creado_por: yo.id, creado_en: ahora() })
      })
      insertarVarios('Recepciones', recs)
      recalcularPedido(r)
      return true
    })
  },

  /** Borra una recepción mal registrada (quien la registró, o compras). */
  borrarRecepcion: function (p, yo) {
    exigir(yo, 'recibir', 'compras')
    return conBloqueo(function () {
      const x = porId('Recepciones', p.id)
      const r = porId('Pedidos', x.pedido_id)
      enObra(yo, r.obra_id)
      if (x.creado_por !== yo.id && !puede(yo, 'compras')) throw new Error('Solo quien la registró puede borrarla')
      borrar('Recepciones', function (y) { return y.id === x.id })
      recalcularPedido(r)
      return true
    })
  },

  // --- bodega: salidas de material
  salidas: function (p, yo) {
    exigir(yo, 'salidas', 'compras', 'informes')
    enObra(yo, p.obra_id)
    const desde = esFecha(p.desde) ? p.desde : '0000-01-01'
    const hasta = esFecha(p.hasta) ? p.hasta : '9999-12-31'
    const sals = leer('Salidas').filter(function (s) { return s.obra_id === p.obra_id && s.fecha >= desde && s.fecha <= hasta })
    const ids = {}
    sals.forEach(function (s) { ids[s.id] = true })
    const items = leer('SalidaItems').filter(function (i) { return ids[i.salida_id] })
    const nombres = {}
    leer('Usuarios').forEach(function (u) { nombres[u.id] = u.nombre })
    return sals.sort(function (a, b) { return b.numero - a.numero }).map(function (s) {
      const o = limpiar(s)
      o.registrado_por = nombres[s.creado_por] || ''
      o.items = items.filter(function (i) { return i.salida_id === s.id }).map(limpiar)
      return o
    })
  },

  /** Material que sale de bodega: casa, quién lo retira (trabajador o contratista) y cantidades. */
  guardarSalida: function (p, yo) {
    exigir(yo, 'salidas')
    enObra(yo, p.obra_id)
    if (!esFecha(p.fecha) || p.fecha > hoyEc()) throw new Error('Fecha no válida')
    if (!p.casa_id) throw new Error('Elige para qué casa sale el material')
    if (p.retira_tipo !== 'trabajador' && p.retira_tipo !== 'contratista') throw new Error('Elige quién retira el material')
    const items = (p.items || []).filter(function (i) { return i.material_id && Number(i.cantidad) > 0 })
    if (!items.length) throw new Error('Agrega al menos un material con su cantidad')
    return conBloqueo(function () {
      const casa = casaDe(p.obra_id, p.casa_id)
      const quien = porId(p.retira_tipo === 'trabajador' ? 'Trabajadores' : 'Contratistas', p.retira_id)
      const mats = {}
      leer('Materiales').forEach(function (m) { mats[m.id] = m })
      items.forEach(function (i) { if (!mats[i.material_id] || !mats[i.material_id].activo) throw new Error('Hay un material que ya no está en el catálogo') })
      const numero = leer('Salidas').reduce(function (mx, x) { return Math.max(mx, Number(x.numero) || 0) }, 0) + 1
      const s = insertar('Salidas', {
        id: uuid(), numero: numero, obra_id: p.obra_id, casa_id: casa, fecha: p.fecha, retira_tipo: p.retira_tipo, retira_id: quien.id,
        retira_nombre: quien.nombre, nota: String(p.nota || '').trim(), creado_por: yo.id, creado_en: ahora(),
      })
      insertarVarios('SalidaItems', items.map(function (i) { return { id: uuid(), salida_id: s.id, material_id: i.material_id, cantidad: Number(i.cantidad), nota: String(i.nota || '').trim() } }))
      return { id: s.id, numero: numero }
    })
  },

  /** Borra una salida mal registrada: quien la registró (dentro de 24 h), o compras. */
  borrarSalida: function (p, yo) {
    exigir(yo, 'salidas', 'compras')
    return conBloqueo(function () {
      const s = porId('Salidas', p.id)
      enObra(yo, s.obra_id)
      const reciente = Date.now() - new Date(s.creado_en).getTime() < 24 * 3600e3
      if (!puede(yo, 'compras') && !(s.creado_por === yo.id && reciente)) throw new Error('Solo quien la registró puede borrarla, dentro de las 24 horas')
      borrar('SalidaItems', function (i) { return i.salida_id === s.id })
      borrar('Salidas', function (x) { return x.id === s.id })
      return true
    })
  },
}

// ------------------------------------------------------------------ ayudas

/** Comprueba que la casa sea de la obra (si no se indica y la obra tiene una sola casa, usa esa). */
function casaDe(obraId, casaId) {
  const casas = leer('Casas').filter(function (c) { return c.obra_id === obraId })
  if (!casaId) {
    if (casas.length === 1) return casas[0].id
    throw new Error('Elige la casa')
  }
  if (!casas.some(function (c) { return c.id === casaId })) throw new Error('Esa casa no es de esta obra')
  return casaId
}

function gruposDe(cond) {
  const personas = leer('GrupoPersonas')
  return leer('Grupos').filter(cond).map(function (g) {
    const o = limpiar(g)
    o.personas = personas.filter(function (m) { return m.grupo_id === g.id }).map(limpiar)
    return o
  })
}

/** Un pedido se cambia o anula mientras no haya llegado nada; el bodeguero solo los suyos. */
function puedeCambiarPedido(yo, r) {
  if (r.estado === 'anulado') throw new Error('El pedido está anulado')
  if (leer('Recepciones').some(function (x) { return x.pedido_id === r.id })) throw new Error('Ya llegó material de este pedido: no se puede cambiar')
  if (r.creado_por !== yo.id && !puede(yo, 'compras')) throw new Error('Solo quien hizo el pedido puede cambiarlo')
}

/** Suma lo recibido de cada material y pone el estado: pendiente, parcial o recibido. */
function recalcularPedido(r) {
  const recs = leer('Recepciones').filter(function (x) { return x.pedido_id === r.id })
  const items = leer('PedidoItems').filter(function (i) { return i.pedido_id === r.id })
  let completo = items.length > 0, alguno = false
  items.forEach(function (i) {
    const rec = recs.filter(function (x) { return x.item_id === i.id }).reduce(function (s, x) { return s + x.cantidad }, 0)
    if (rec !== i.recibido) actualizar('PedidoItems', i, { recibido: rec })
    if (rec > 0) alguno = true
    if (rec < i.cantidad) completo = false
  })
  const estado = completo ? 'recibido' : alguno ? 'parcial' : 'pendiente'
  if (r.estado !== 'anulado' && r.estado !== estado) actualizar('Pedidos', porId('Pedidos', r.id), { estado: estado })
}

/** minúsculas, sin tildes ni signos, espacios simples: para comparar nombres. */
function normalizar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Espacios simples y primera letra en mayúscula. */
function limpiarNombre(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function unirSinonimos(actual, nuevos) {
  const vistos = {}, out = []
  String(actual || '').split(' | ').concat(nuevos || []).forEach(function (s) {
    s = String(s || '').trim()
    if (s && !vistos[normalizar(s)]) { vistos[normalizar(s)] = true; out.push(s) }
  })
  return out.join(' | ')
}

function siguienteCodigo(todos) {
  const mx = todos.reduce(function (m, x) { const n = Number(String(x.codigo || '').replace(/\D/g, '')); return n > m ? n : m }, 0)
  // los productos creados en obra empiezan en MAT-2001 para distinguirlos del catálogo depurado
  return 'MAT-' + String(Math.max(mx, 2000) + 1).padStart(4, '0')
}
