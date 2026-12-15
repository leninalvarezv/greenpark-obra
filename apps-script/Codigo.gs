/**
 * Greenpark · Control de obra — backend en Google Apps Script.
 *
 * La hoja de cálculo es la base de datos: cada pestaña es una tabla.
 * La app (GitHub Pages) llama a este script con POST y un JSON { accion, token, ...datos }.
 *
 * Instalación: ver README del repositorio (sección "Google Sheets").
 */

const VERSION = 1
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
const DURACION_SESION_HORAS = 24 * 14

const TABLAS = {
  Usuarios: ['id', 'usuario', 'nombre', 'rol', 'hash', 'sal', 'activo', 'obras', 'creado_en'],
  Sesiones: ['token', 'usuario_id', 'expira'],
  Obras: ['id', 'nombre', 'ubicacion', 'cliente', 'activa', 'creado_en'],
  Trabajadores: ['id', 'nombre', 'cedula', 'cargo', 'telefono', 'activo', 'creado_en'],
  Rubros: ['id', 'obra_id', 'codigo', 'nombre', 'unidad', 'cantidad_presupuestada', 'precio_unitario', 'rendimiento_referencia', 'activo'],
  Jornadas: ['id', 'obra_id', 'fecha', 'estado', 'clima', 'observaciones', 'abierta_por', 'abierta_en', 'cerrada_por', 'cerrada_en'],
  Cuadrillas: ['id', 'jornada_id', 'obra_id', 'fecha', 'rubro_id', 'frente', 'actividad', 'avance', 'foto_id', 'nota_cierre', 'creado_en'],
  Miembros: ['cuadrilla_id', 'trabajador_id', 'horas', 'avance_manual', 'obra_id', 'fecha'],
  // Bodega (siguiente entrega) e inventario futuro
  Materiales: ['id', 'codigo', 'nombre', 'categoria', 'unidad', 'sinonimos', 'foto_id', 'estado', 'ultimo_precio', 'ultimo_proveedor', 'fecha_ultima_compra', 'creado_por', 'creado_en'],
  Requerimientos: ['id', 'numero', 'obra_id', 'fecha', 'fecha_necesaria', 'estado', 'nota', 'creado_por', 'creado_en', 'enviado_en'],
  RequerimientoItems: ['id', 'requerimiento_id', 'material_id', 'cantidad', 'nota'],
  Movimientos: ['id', 'obra_id', 'material_id', 'tipo', 'cantidad', 'costo_unitario', 'referencia', 'fecha', 'creado_por', 'creado_en'],
}
const NUMERICOS = ['cantidad_presupuestada', 'precio_unitario', 'rendimiento_referencia', 'avance', 'horas', 'avance_manual', 'ultimo_precio', 'cantidad', 'costo_unitario', 'numero']
const BOOLEANOS = ['activo', 'activa']

// ------------------------------------------------------------------ entrada

function doGet() {
  asegurarInstalacion()
  return json({ ok: true, app: 'greenpark-obra', version: VERSION })
}

/** Instala las pestañas la primera vez que llega una petición (por si no se ejecutó instalar() desde el editor). */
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

/** Ejecutar una vez desde el editor: crea las pestañas y la carpeta de fotos. */
function instalar() {
  const ss = libro()
  if (ss.getName() !== 'Greenpark obra - datos') ss.rename('Greenpark obra - datos')
  Object.keys(TABLAS).forEach(function (nombre) {
    let h = ss.getSheetByName(nombre)
    if (!h) h = ss.insertSheet(nombre)
    const cab = TABLAS[nombre]
    h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#3c6b47').setFontColor('#ffffff')
    h.setFrozenRows(1)
    h.getRange('A:Z').setNumberFormat('@') // todo como texto: evita que Sheets cambie fechas o códigos
  })
  const hoja1 = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1')
  if (hoja1 && ss.getSheets().length > 1) ss.deleteSheet(hoja1)
  carpetaFotos()
  return 'Listo'
}

// ------------------------------------------------------------------ tablas

function hoja(nombre) {
  const h = libro().getSheetByName(nombre)
  if (!h) throw new Error('Falta la pestaña ' + nombre + '. Ejecuta instalar().')
  return h
}

function leer(nombre) {
  const h = hoja(nombre)
  const n = h.getLastRow()
  if (n < 2) return []
  const cab = TABLAS[nombre]
  return h.getRange(2, 1, n - 1, cab.length).getValues().map(function (fila, i) {
    const o = { _fila: i + 2 }
    cab.forEach(function (c, j) { o[c] = desdeCelda(c, fila[j]) })
    return o
  })
}

function desdeCelda(c, v) {
  if (v === '' || v === null) return null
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
  const cab = TABLAS[nombre]
  hoja(nombre).appendRow(cab.map(function (c) { return aCelda(obj[c]) }))
  return obj
}

function actualizar(nombre, fila, cambios) {
  const cab = TABLAS[nombre]
  const nuevo = {}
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

function porId(nombre, id) {
  const f = leer(nombre).filter(function (x) { return x.id === id })[0]
  if (!f) throw new Error('No existe el registro')
  return f
}

const uuid = function () { return Utilities.getUuid() }
const ahora = function () { return new Date().toISOString() }
const limpiar = function (o) { const c = Object.assign({}, o); delete c._fila; delete c.hash; delete c.sal; return c }

function conBloqueo(fn) {
  const l = LockService.getScriptLock()
  l.waitLock(20000)
  try { return fn() } finally { l.releaseLock() }
}

// ------------------------------------------------------------------ usuarios y sesión

function hashClave(clave, sal) {
  let h = sal + clave
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sal))
  }
  return h
}

function sesion(token) {
  if (!token) throw new Error('Sesión vencida')
  const s = leer('Sesiones').filter(function (x) { return x.token === token })[0]
  if (!s || new Date(s.expira) < new Date()) throw new Error('Sesión vencida')
  const u = leer('Usuarios').filter(function (x) { return x.id === s.usuario_id })[0]
  if (!u || !u.activo) throw new Error('Usuario desactivado')
  u.obrasLista = (u.obras || '').split(',').filter(String)
  return u
}

function exigir(yo, roles) {
  if (roles.indexOf(yo.rol) < 0) throw new Error('No tienes permiso para esto')
}
function enObra(yo, obraId) {
  if (yo.rol !== 'admin' && yo.obrasLista.indexOf(obraId) < 0) throw new Error('No tienes acceso a esta obra')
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

const EDITORES = ['admin', 'residente']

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
        u = insertar('Usuarios', { id: uuid(), usuario: usuario, nombre: usuario, rol: 'admin', hash: hashClave(p.clave, sal), sal: sal, activo: true, obras: '', creado_en: ahora() })
      }
      if (!u || !u.activo || hashClave(p.clave, u.sal) !== u.hash) throw new Error('Usuario o contraseña incorrectos')
      // limpia sesiones vencidas y crea una nueva
      borrar('Sesiones', function (s) { return new Date(s.expira) < new Date() })
      const token = uuid() + uuid()
      insertar('Sesiones', { token: token, usuario_id: u.id, expira: new Date(Date.now() + DURACION_SESION_HORAS * 3600e3).toISOString() })
      return { token: token }
    })
  },

  salir: function (p) { borrar('Sesiones', function (s) { return s.token === p.token }); return true },

  inicio: function (p, yo) {
    const obras = leer('Obras').filter(function (o) { return yo.rol === 'admin' || yo.obrasLista.indexOf(o.id) >= 0 })
    return { perfil: limpiar(yo), obras: obras.map(limpiar) }
  },

  cambiarClave: function (p, yo) {
    if (hashClave(p.actual, yo.sal) !== yo.hash) throw new Error('La contraseña actual no es correcta')
    if (String(p.nueva || '').length < 6) throw new Error('La nueva contraseña debe tener al menos 6 caracteres')
    const sal = uuid()
    return conBloqueo(function () { actualizar('Usuarios', yo, { hash: hashClave(p.nueva, sal), sal: sal }); return true })
  },

  // --- catálogos de la obra
  catalogos: function (p, yo) {
    exigir(yo, EDITORES)
    if (p.obra_id) enObra(yo, p.obra_id)
    return {
      trabajadores: leer('Trabajadores').map(limpiar),
      rubros: p.obra_id ? leer('Rubros').filter(function (r) { return r.obra_id === p.obra_id }).map(limpiar) : [],
    }
  },

  guardarObra: function (p, yo) {
    exigir(yo, ['admin'])
    return conBloqueo(function () {
      const o = { nombre: p.fila.nombre, ubicacion: p.fila.ubicacion, cliente: p.fila.cliente, activa: p.fila.activa !== false }
      if (p.fila.id) return limpiar(actualizar('Obras', porId('Obras', p.fila.id), o))
      return insertar('Obras', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  guardarTrabajador: function (p, yo) {
    exigir(yo, EDITORES)
    return conBloqueo(function () {
      const f = p.fila
      const o = { nombre: f.nombre, cedula: f.cedula, cargo: f.cargo, telefono: f.telefono, activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Trabajadores', porId('Trabajadores', f.id), o))
      return insertar('Trabajadores', Object.assign({ id: uuid(), creado_en: ahora() }, o))
    })
  },

  guardarRubro: function (p, yo) {
    exigir(yo, EDITORES)
    enObra(yo, p.fila.obra_id)
    return conBloqueo(function () {
      const f = p.fila
      const o = { obra_id: f.obra_id, codigo: f.codigo, nombre: f.nombre, unidad: f.unidad, cantidad_presupuestada: f.cantidad_presupuestada,
        precio_unitario: f.precio_unitario, rendimiento_referencia: f.rendimiento_referencia, activo: f.activo !== false }
      if (f.id) return limpiar(actualizar('Rubros', porId('Rubros', f.id), o))
      return insertar('Rubros', Object.assign({ id: uuid() }, o))
    })
  },

  // --- usuarios (solo admin)
  usuarios: function (p, yo) {
    exigir(yo, ['admin'])
    return leer('Usuarios').map(limpiar)
  },

  guardarUsuario: function (p, yo) {
    exigir(yo, ['admin'])
    return conBloqueo(function () {
      const f = p.fila
      const usuario = String(f.usuario || '').trim().toLowerCase()
      if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('El usuario debe tener de 3 a 30 letras o números, sin espacios')
      const todos = leer('Usuarios')
      if (todos.some(function (x) { return x.usuario === usuario && x.id !== f.id })) throw new Error('Ese usuario ya existe')
      if (f.id === yo.id && (f.rol !== 'admin' || f.activo === false)) throw new Error('No puedes quitarte el rol de administrador')
      const o = { usuario: usuario, nombre: f.nombre || usuario, rol: f.rol, activo: f.activo !== false, obras: (f.obras || []).join(',') }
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
  jornadaDia: function (p, yo) {
    exigir(yo, EDITORES)
    enObra(yo, p.obra_id)
    const j = leer('Jornadas').filter(function (x) { return x.obra_id === p.obra_id && x.fecha === p.fecha })[0] || null
    if (!j) return { jornada: null, cuadrillas: [] }
    const miembros = leer('Miembros')
    const cuadrillas = leer('Cuadrillas').filter(function (c) { return c.jornada_id === j.id }).map(function (c) {
      const o = limpiar(c)
      o.miembros = miembros.filter(function (m) { return m.cuadrilla_id === c.id }).map(limpiar)
      return o
    })
    return { jornada: limpiar(j), cuadrillas: cuadrillas }
  },

  abrirJornada: function (p, yo) {
    exigir(yo, EDITORES)
    enObra(yo, p.obra_id)
    return conBloqueo(function () {
      const ya = leer('Jornadas').filter(function (x) { return x.obra_id === p.obra_id && x.fecha === p.fecha })[0]
      if (ya) return limpiar(ya)
      return insertar('Jornadas', { id: uuid(), obra_id: p.obra_id, fecha: p.fecha, estado: 'abierta', abierta_por: yo.id, abierta_en: ahora() })
    })
  },

  editarJornada: function (p, yo) {
    exigir(yo, EDITORES)
    return conBloqueo(function () {
      const j = porId('Jornadas', p.id)
      enObra(yo, j.obra_id)
      const c = {}
      if ('clima' in p) c.clima = p.clima
      if ('observaciones' in p) c.observaciones = p.observaciones
      if (p.estado === 'cerrada') { c.estado = 'cerrada'; c.cerrada_por = yo.id; c.cerrada_en = ahora() }
      if (p.estado === 'abierta') { exigir(yo, ['admin']); c.estado = 'abierta'; c.cerrada_por = ''; c.cerrada_en = '' }
      if (j.estado === 'cerrada' && yo.rol !== 'admin') throw new Error('La jornada está cerrada')
      if (c.estado === 'cerrada') {
        const pend = leer('Cuadrillas').filter(function (x) { return x.jornada_id === j.id && x.avance === null })
        if (pend.length) throw new Error('Faltan cuadrillas sin avance')
      }
      return limpiar(actualizar('Jornadas', j, c))
    })
  },

  /** Crea o edita una cuadrilla y sincroniza sus integrantes. */
  guardarCuadrilla: function (p, yo) {
    exigir(yo, EDITORES)
    return conBloqueo(function () {
      const j = jornadaEditable(yo, p.jornada_id)
      const c0 = p.id ? porId('Cuadrillas', p.id) : null
      const datos = { jornada_id: j.id, obra_id: j.obra_id, fecha: j.fecha, rubro_id: p.rubro_id, frente: p.frente, actividad: p.actividad }
      const c = c0 ? actualizar('Cuadrillas', c0, datos) : insertar('Cuadrillas', Object.assign({ id: uuid(), creado_en: ahora() }, datos))
      const id = c0 ? c0.id : c.id
      const actuales = leer('Miembros').filter(function (m) { return m.cuadrilla_id === id })
      const quedan = p.trabajadores || []
      borrar('Miembros', function (m) { return m.cuadrilla_id === id && quedan.indexOf(m.trabajador_id) < 0 })
      quedan.forEach(function (t) {
        if (!actuales.some(function (m) { return m.trabajador_id === t })) {
          insertar('Miembros', { cuadrilla_id: id, trabajador_id: t, horas: 8, avance_manual: null, obra_id: j.obra_id, fecha: j.fecha })
        }
      })
      return { id: id }
    })
  },

  borrarCuadrilla: function (p, yo) {
    exigir(yo, EDITORES)
    return conBloqueo(function () {
      const c = porId('Cuadrillas', p.id)
      jornadaEditable(yo, c.jornada_id)
      borrar('Miembros', function (m) { return m.cuadrilla_id === c.id })
      borrar('Cuadrillas', function (x) { return x.id === c.id })
      return true
    })
  },

  /** Cierre de la tarde: avance de la cuadrilla, horas y reparto manual de cada integrante. */
  cierreCuadrilla: function (p, yo) {
    exigir(yo, EDITORES)
    if (p.avance === null || p.avance === undefined || isNaN(Number(p.avance))) throw new Error('Falta el avance')
    return conBloqueo(function () {
      const c = porId('Cuadrillas', p.id)
      jornadaEditable(yo, c.jornada_id)
      actualizar('Cuadrillas', c, { avance: Number(p.avance), nota_cierre: p.nota_cierre, foto_id: p.foto_id || c.foto_id })
      const ms = leer('Miembros').filter(function (m) { return m.cuadrilla_id === c.id })
      ;(p.miembros || []).forEach(function (n) {
        const m = ms.filter(function (x) { return x.trabajador_id === n.trabajador_id })[0]
        if (m) actualizar('Miembros', m, { horas: Number(n.horas) || 0, avance_manual: n.avance_manual })
      })
      return true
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

  /** Datos para informes: cuadrillas e integrantes de la obra hasta una fecha. */
  reporte: function (p, yo) {
    exigir(yo, EDITORES)
    enObra(yo, p.obra_id)
    const hasta = p.hasta || '9999-12-31'
    const desde = p.desde || '0000-01-01'
    return {
      jornadas: leer('Jornadas').filter(function (j) { return j.obra_id === p.obra_id && j.fecha >= desde && j.fecha <= hasta }).map(limpiar),
      cuadrillas: leer('Cuadrillas').filter(function (c) { return c.obra_id === p.obra_id && c.fecha <= hasta }).map(limpiar),
      miembros: leer('Miembros').filter(function (m) { return m.obra_id === p.obra_id && m.fecha >= desde && m.fecha <= hasta }).map(limpiar),
    }
  },
  // --- bodega: catálogo de materiales
  /** Catálogo completo. El bodeguero no ve precios ni proveedores. */
  materiales: function (p, yo) {
    const todos = leer('Materiales')
    return todos.filter(function (m) { return yo.rol === 'admin' || m.estado !== 'inactivo' }).map(function (m) {
      const o = limpiar(m)
      if (yo.rol === 'bodeguero') { delete o.ultimo_precio; delete o.ultimo_proveedor }
      return o
    })
  },

  /** Producto nuevo (cualquier rol: queda "nuevo" hasta que el administrador lo revise) o edición (solo admin). */
  guardarMaterial: function (p, yo) {
    const f = p.fila || {}
    const nombre = String(f.nombre || '').trim()
    if (nombre.length < 3) throw new Error('Escribe el nombre del producto')
    return conBloqueo(function () {
      const todos = leer('Materiales')
      const repetido = todos.filter(function (m) { return m.id !== f.id && m.estado !== 'inactivo' && normalizar(m.nombre) === normalizar(nombre) })[0]
      if (repetido) throw new Error('Ya existe en el catálogo: ' + repetido.codigo + ' ' + repetido.nombre)
      if (f.id) {
        exigir(yo, ['admin'])
        const m = porId('Materiales', f.id)
        const c = { nombre: nombre, categoria: f.categoria, unidad: f.unidad, foto_id: f.foto_id || m.foto_id }
        if (f.estado) c.estado = f.estado
        if ('sinonimos' in f) c.sinonimos = f.sinonimos
        return limpiar(actualizar('Materiales', m, c))
      }
      return limpiar(insertar('Materiales', {
        id: uuid(), codigo: siguienteCodigo(todos), nombre: nombre, categoria: f.categoria || 'Sin categoría', unidad: f.unidad || 'u',
        sinonimos: '', foto_id: f.foto_id || '', estado: yo.rol === 'admin' ? 'aprobado' : 'nuevo', creado_por: yo.id, creado_en: ahora(),
      }))
    })
  },

  /** Une el producto "de" dentro de "a": pasa sus nombres como sinónimos y sus pedidos, y lo desactiva. */
  unirMaterial: function (p, yo) {
    exigir(yo, ['admin'])
    if (p.de === p.a) throw new Error('Elige dos productos distintos')
    return conBloqueo(function () {
      const de = porId('Materiales', p.de), a = porId('Materiales', p.a)
      actualizar('Materiales', a, { sinonimos: unirSinonimos(a.sinonimos, [de.nombre].concat(String(de.sinonimos || '').split(' | '))), foto_id: a.foto_id || de.foto_id })
      actualizar('Materiales', de, { estado: 'inactivo', sinonimos: unirSinonimos(de.sinonimos, ['unido a ' + a.codigo]) })
      moverItems(de.id, a.id)
      return true
    })
  },

  /** Carga o actualiza el catálogo desde el Excel/CSV del borrador (se busca cada fila por código). */
  importarMateriales: function (p, yo) {
    exigir(yo, ['admin'])
    const filas = p.filas || []
    if (!filas.length) throw new Error('El archivo no tiene filas')
    return conBloqueo(function () {
      const h = hoja('Materiales')
      const cab = TABLAS.Materiales
      const actuales = leer('Materiales')
      const porCodigo = {}
      actuales.forEach(function (m) { porCodigo[m.codigo] = m })
      const res = { nuevos: 0, actualizados: 0, revision: 0, excluidos: 0, unidos: 0 }
      const uniones = []
      filas.forEach(function (f) {
        const codigo = String(f.codigo || '').trim()
        const nombre = String(f.nombre || '').trim()
        if (!codigo || !nombre) return
        const incluir = normalizar(f.incluir || 'si') !== 'no'
        let m = porCodigo[codigo]
        if (!incluir) { res.excluidos++; if (m) m.estado = 'inactivo'; return }
        const datos = {
          codigo: codigo, nombre: nombre, categoria: f.categoria || 'Sin categoría', unidad: f.unidad || 'u',
          sinonimos: unirSinonimos(m && m.sinonimos, String(f.nombres || '').split(' | ').filter(function (s) { return normalizar(s) !== normalizar(nombre) })),
          estado: String(f.revisar || '').trim() ? 'revision' : 'aprobado',
          ultimo_precio: isNaN(parseFloat(String(f.precio).replace(',', '.'))) ? (m ? m.ultimo_precio : null) : parseFloat(String(f.precio).replace(',', '.')),
          ultimo_proveedor: f.proveedor || (m ? m.ultimo_proveedor : ''), fecha_ultima_compra: f.fecha || (m ? m.fecha_ultima_compra : ''),
        }
        if (datos.estado === 'revision') res.revision++
        if (m) { Object.keys(datos).forEach(function (k) { m[k] = datos[k] }); res.actualizados++ }
        else { m = Object.assign({ id: uuid(), foto_id: '', creado_por: yo.id, creado_en: ahora(), _nuevo: true }, datos); porCodigo[codigo] = m; actuales.push(m); res.nuevos++ }
        const unir = String(f.unir || '').trim()
        if (unir && unir !== codigo) uniones.push([codigo, unir])
      })
      uniones.forEach(function (u) {
        const de = porCodigo[u[0]], a = porCodigo[u[1]]
        if (!de || !a || a.estado === 'inactivo') return
        a.sinonimos = unirSinonimos(a.sinonimos, [de.nombre].concat(String(de.sinonimos || '').split(' | ')))
        de.estado = 'inactivo'
        de.sinonimos = unirSinonimos(de.sinonimos, ['unido a ' + a.codigo])
        moverItems(de.id, a.id)
        res.unidos++
      })
      // reescribe la pestaña completa de una vez (mucho más rápido que fila por fila)
      const n = h.getLastRow()
      if (n > 1) h.getRange(2, 1, n - 1, cab.length).clearContent()
      const valores = actuales.map(function (m) { return cab.map(function (c) { return aCelda(m[c]) }) })
      if (valores.length) h.getRange(2, 1, valores.length, cab.length).setValues(valores)
      return res
    })
  },

  // --- bodega: requerimientos de material
  requerimientos: function (p, yo) {
    enObra(yo, p.obra_id)
    const reqs = leer('Requerimientos').filter(function (r) { return r.obra_id === p.obra_id })
    const ids = {}
    reqs.forEach(function (r) { ids[r.id] = true })
    const items = leer('RequerimientoItems').filter(function (i) { return ids[i.requerimiento_id] })
    const usuarios = {}
    leer('Usuarios').forEach(function (u) { usuarios[u.id] = u.nombre })
    return reqs.sort(function (a, b) { return b.numero - a.numero }).map(function (r) {
      const o = limpiar(r)
      o.creado_por_nombre = usuarios[r.creado_por] || ''
      o.items = items.filter(function (i) { return i.requerimiento_id === r.id }).map(limpiar)
      return o
    })
  },

  guardarRequerimiento: function (p, yo) {
    enObra(yo, p.obra_id)
    const items = (p.items || []).filter(function (i) { return i.material_id && Number(i.cantidad) > 0 })
    if (!items.length) throw new Error('Agrega al menos un material con su cantidad')
    return conBloqueo(function () {
      const mats = {}
      leer('Materiales').forEach(function (m) { mats[m.id] = m })
      items.forEach(function (i) { if (!mats[i.material_id] || mats[i.material_id].estado === 'inactivo') throw new Error('Hay un material que ya no está en el catálogo') })
      let r
      if (p.id) {
        r = porId('Requerimientos', p.id)
        enObra(yo, r.obra_id)
        if (r.estado !== 'pendiente' && yo.rol !== 'admin') throw new Error('Este pedido ya está en cotización y no se puede cambiar')
        r = actualizar('Requerimientos', r, { fecha_necesaria: p.fecha_necesaria, nota: p.nota })
        borrar('RequerimientoItems', function (i) { return i.requerimiento_id === p.id })
        r.id = p.id
      } else {
        const numero = leer('Requerimientos').reduce(function (mx, x) { return Math.max(mx, Number(x.numero) || 0) }, 0) + 1
        r = insertar('Requerimientos', { id: uuid(), numero: numero, obra_id: p.obra_id, fecha: hoyEc(), fecha_necesaria: p.fecha_necesaria, estado: 'pendiente', nota: p.nota, creado_por: yo.id, creado_en: ahora() })
      }
      const h = hoja('RequerimientoItems')
      const cab = TABLAS.RequerimientoItems
      const filas = items.map(function (i) { return cab.map(function (c) { return aCelda({ id: uuid(), requerimiento_id: r.id, material_id: i.material_id, cantidad: Number(i.cantidad), nota: i.nota }[c]) }) })
      h.getRange(h.getLastRow() + 1, 1, filas.length, cab.length).setValues(filas)
      return { id: r.id, numero: r.numero }
    })
  },

  /** pendiente → cotizando → comprado, o anulado. El bodeguero solo puede anular sus pedidos pendientes. */
  estadoRequerimiento: function (p, yo) {
    const validos = ['pendiente', 'cotizando', 'comprado', 'anulado']
    if (validos.indexOf(p.estado) < 0) throw new Error('Estado no válido')
    return conBloqueo(function () {
      const r = porId('Requerimientos', p.id)
      enObra(yo, r.obra_id)
      if (yo.rol === 'bodeguero' && !(p.estado === 'anulado' && r.estado === 'pendiente' && r.creado_por === yo.id)) throw new Error('No tienes permiso para esto')
      const c = { estado: p.estado }
      if (p.estado === 'cotizando' && !r.enviado_en) c.enviado_en = ahora()
      return limpiar(actualizar('Requerimientos', r, c))
    })
  },

}

function jornadaEditable(yo, jornadaId) {
  const j = porId('Jornadas', jornadaId)
  enObra(yo, j.obra_id)
  if (j.estado === 'cerrada' && yo.rol !== 'admin') throw new Error('La jornada está cerrada')
  return j
}

// ------------------------------------------------------------------ ayudas de bodega

function hoyEc() { return Utilities.formatDate(new Date(), 'America/Guayaquil', 'yyyy-MM-dd') }

/** minúsculas, sin tildes ni signos, espacios simples: para comparar nombres. */
function normalizar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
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
  // los productos creados en la app empiezan en MAT-2001 para no chocar con los códigos del borrador (incluidos los excluidos)
  return 'MAT-' + String(Math.max(mx, 2000) + 1).padStart(4, '0')
}

function moverItems(deId, aId) {
  leer('RequerimientoItems').filter(function (i) { return i.material_id === deId }).forEach(function (i) { actualizar('RequerimientoItems', i, { material_id: aId }) })
}
