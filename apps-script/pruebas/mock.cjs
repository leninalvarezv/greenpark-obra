// Simulación mínima de los servicios de Apps Script para probar Codigo.gs en Node.
const crypto = require('crypto')
const fs = require('fs')
const vm = require('vm')

function crearEntorno({ hoy = '2026-12-15' } = {}) {
  const hojas = new Map()
  const props = {}
  class Rango {
    constructor(h, r, c, nr, nc) { Object.assign(this, { h, r, c, nr, nc }) }
    getValues() {
      const out = []
      for (let i = 0; i < this.nr; i++) {
        const fila = []
        for (let j = 0; j < this.nc; j++) fila.push(this.h.celdas[this.r - 1 + i]?.[this.c - 1 + j] ?? '')
        out.push(fila)
      }
      return out
    }
    setValues(v) {
      if (v.length !== this.nr || v[0].length !== this.nc) throw new Error(`setValues: tamaño ${v.length}x${v[0].length} vs ${this.nr}x${this.nc}`)
      v.forEach((f, i) => f.forEach((x, j) => {
        if (typeof x !== 'string') throw new Error('setValues: se esperaba texto, llegó ' + typeof x + ' ' + x)
        ;(this.h.celdas[this.r - 1 + i] ??= [])[this.c - 1 + j] = x
      }))
      return this
    }
    clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) if (this.h.celdas[this.r - 1 + i]) this.h.celdas[this.r - 1 + i][this.c - 1 + j] = ''; return this }
    setNumberFormat() { return this } setFontWeight() { return this } setBackground() { return this } setFontColor() { return this }
  }
  class Hoja {
    constructor(nombre) { this.nombre = nombre; this.celdas = [] }
    getName() { return this.nombre }
    setName(n) { hojas.delete(this.nombre); this.nombre = n; hojas.set(n, this) }
    getLastRow() { let n = 0; this.celdas.forEach((f, i) => { if (f && f.some((x) => x !== '' && x != null)) n = i + 1 }); return n }
    getLastColumn() { let n = 0; this.celdas.forEach((f) => f && f.forEach((x, j) => { if (x !== '' && x != null) n = Math.max(n, j + 1) })); return n }
    getRange(r, c, nr = 1, nc = 1) { if (typeof r === 'string') return new Rango(this, 1, 1, 1000, 26); return new Rango(this, r, c, nr, nc) }
    deleteRow(r) { this.celdas.splice(r - 1, 1) }
    clear() { this.celdas = [] }
    setFrozenRows() {}
  }
  const libro = {
    getId: () => 'LIBRO', getName: () => 'Greenpark obra - datos', rename() {},
    getSheetByName: (n) => hojas.get(n) || null,
    insertSheet: (n) => { const h = new Hoja(n); hojas.set(n, h); return h },
    deleteSheet: (h) => hojas.delete(h.nombre),
    getSheets: () => [...hojas.values()],
  }
  props.ID_HOJA = 'LIBRO'
  props.CARPETA_FOTOS = 'CARPETA'
  const ctx = {
    console,
    SpreadsheetApp: { openById: () => libro, create: () => libro },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this } }) },
    DriveApp: { getFolderById: () => ({ createFile: () => ({ getId: () => 'FOTO1', setSharing() {}, setDescription() {} }) }), Access: {}, Permission: {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => [...crypto.createHash('sha256').update(s).digest()],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      formatDate: () => hoy,
      newBlob: (b) => ({ getBytes: () => b }),
    },
  }
  vm.createContext(ctx)
  vm.runInContext(fs.readFileSync(__dirname + '/../Codigo.gs', 'utf8') + '\nthis.ACCIONES = ACCIONES; this.doPost = doPost; this.leer = leer; this.instalar = instalar;', ctx)
  /** Llama como lo hace la app. */
  function llamar(accion, datos = {}, token) {
    const r = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ accion, token, ...datos }) } }).t)
    if (!r.ok) throw new Error(r.error)
    return r.datos
  }
  /** Carga una pestaña con encabezado y filas (como texto). */
  function cargar(nombre, cab, filas) {
    const h = libro.insertSheet(nombre)
    h.celdas = [cab, ...filas.map((f) => cab.map((c) => String(f[c] ?? '')))]
  }
  return { ctx, hojas, props, llamar, cargar, fijarHoy: (h) => { hoy = h } }
}
module.exports = { crearEntorno }
