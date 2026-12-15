// @ts-nocheck — depuración única del catálogo sacado de las facturas (se puede borrar después de aplicarla).
// Depuración del catálogo de materiales (sacado de las facturas). Entrada: [{codigo,nombre,categoria,unidad,sinonimos,foto_id,activo}]
export function depurar(mats) {
  const c = (n) => 'MAT-' + String(n).padStart(4, '0')
  const ELIMINAR = [
    // comida, bebidas y restaurante
    585, 594, 599, 600, 601, 602, 603, 612, 613, 632, 634, 643, 645, 647, 650, 671, 672, 673, 674, 676, 680, 681, 682, 686, 706, 707, 709, 716,
    727, 728, 729, 731, 749, 750, 763, 775, 779, 781, 814, 818, 819, 820, 828, 829, 843, 844, 854, 855, 860, 861, 862, 864, 871, 878, 879,
    896, 897, 898, 899, 927, 929, 935, 936, 942, 953, 954, 968, 983, 996, 997, 998, 999, 1000, 1001, 1002, 1003, 1028, 1029, 1030, 611,
    // vehículos
    62, 583, 584, 586, 587, 588, 590, 591, 607, 626, 627, 646, 648, 649, 651, 757, 758, 778, 788, 808, 822, 823, 885, 886, 911, 959,
    // servicios, sueldos y nombres genéricos
    84, 278, 589, 662, 687, 693, 703, 732, 780, 793, 809, 817, 836, 837, 909, 919, 934, 946, 967, 980, 1018, 1019, 1054, 1125, 1342,
    // equipos, informática y cocina
    159, 232, 431, 445, 608, 696, 773, 811, 812, 813, 932, 947, 948, 960, 961, 962, 1020, 1022, 1031, 1033, 1336, 1341,
  ].map(c)
  // [duplicado, se queda]
  const UNIR = [[64, 63], [83, 63], [69, 67], [73, 72], [55, 49], [56, 50], [57, 51], [58, 52], [7, 3], [24, 23], [26, 25], [28, 27], [165, 164], [170, 164],
    [120, 119], [126, 125], [128, 127], [123, 122], [139, 122], [146, 122], [142, 124], [130, 135], [157, 156], [163, 162], [217, 216], [226, 227], [941, 209],
    [287, 285], [284, 289], [969, 970], [536, 349], [537, 350], [348, 347], [477, 475], [494, 484], [495, 485], [496, 491], [493, 490], [503, 498], [721, 482],
    [720, 482], [542, 541], [1023, 559], [891, 890], [777, 443], [1087, 1093], [1088, 1094], [1089, 1095], [1090, 1096], [1091, 1097], [1092, 1098],
    [1217, 1221], [1218, 1222], [1219, 1223], [1309, 1312], [1310, 1313], [1311, 1314], [1100, 1072], [1185, 1072], [1102, 1073], [1186, 1073], [1104, 1074],
    [1101, 1075], [1099, 1075], [1103, 1076], [1240, 1076], [1105, 1077], [1227, 1209], [1228, 1210], [1224, 1211], [1329, 1328], [1330, 1325], [1331, 1326],
    [1334, 1327], [1242, 1327], [1188, 1332], [1169, 1172], [1165, 1172], [1168, 1173], [1166, 1173], [1187, 1173], [1167, 1174], [1161, 1174], [1193, 1189],
    [1194, 1190], [1285, 1255], [1288, 1255], [1286, 1256], [1289, 1256], [1287, 1257], [1290, 1268], [1106, 1079], [1107, 1081], [1108, 1082], [1109, 1083],
    [1110, 1085], [1111, 1086], [1230, 1214], [1231, 1215], [1232, 1225], [1315, 1306], [1316, 1307], [1237, 1307], [1170, 1175], [1163, 1162], [1291, 1244],
    [1292, 1245], [1070, 1069], [1253, 1250], [1036, 1035], [1149, 1135], [1319, 1318], [423, 421], [424, 417], [849, 882], [39, 882], [90, 97], [91, 101],
    [99, 101], [104, 103]].map(([a, b]) => [c(a), c(b)])
  // código: [nombre, unidad?]
  const NOMBRE = {
    3: ['Alambre galvanizado #18 (rollo 20 kg)', 'rollo'], 48: ['Varilla corrugada 10 mm x 12 m', 'u'], 49: ['Varilla corrugada 12 mm x 12 m', 'u'],
    50: ['Varilla corrugada 14 mm x 12 m', 'u'], 51: ['Varilla corrugada 16 mm x 12 m', 'u'], 52: ['Varilla corrugada 18 mm x 12 m', 'u'],
    53: ['Varilla corrugada 8 mm x 12 m', 'u'], 54: ['Varilla corrugada 5.5 mm x 6 m', 'u'], 61: ['Varilla lisa 4.2 mm x 6 m', 'u'],
    23: ['Clavo de acero japonés 1"'], 25: ['Clavo de acero japonés 1 1/2"'], 27: ['Clavo de acero japonés 2"'], 29: ['Clavo de acero japonés 3"'],
    63: ['Arena', 'm3'], 65: ['Bloque de concreto 10'], 66: ['Bloque pómez 10'], 67: ['Bloque pómez 12'], 68: ['Bloque de concreto 15'],
    70: ['Cemento gris tipo GU 50 kg', 'saco'], 71: ['Cemento Guapán 50 kg', 'saco'], 72: ['Cemento Holcim Fuerte tipo GU 50 kg', 'saco'],
    75: ['Grava 3/4', 'm3'], 76: ["Hormigón premezclado f'c 210 kg/cm2 con bomba", 'm3'], 77: ["Hormigón premezclado f'c 240 kg/cm2 con bomba", 'm3'], 82: ['Ripio 3/8', 'm3'],
    164: ['Cinta aislante negra 20 yardas'], 122: ['Cable #8 (7 hilos) negro', 'm'], 124: ['Cable flexible #10', 'm'], 125: ['Cable flexible #12', 'm'],
    127: ['Cable flexible #14', 'm'], 135: ['Cable concéntrico 3x12', 'm'], 119: ['Breaker enchufable 2P 32A Schneider QO'],
    156: ['Cajetín octogonal metálico jumbo'], 162: ['Carcasa redonda grande GU10 Darlux'], 216: ['Taco conmutador 4 vías premium negro Veto Italy'],
    227: ['Tomacorriente doble polarizado blanco Veto'], 209: ['Sensor de movimiento de techo 360°'], 285: ['Taco fisher #6'], 289: ['Taco fisher #8 (funda 100)'],
    970: ['Tarugo 10 x 40 mm'], 349: ['Sika Monotop empaste exterior 20 kg', 'saco'], 350: ['Sika Monotop empaste interior 20 kg', 'saco'],
    347: ['Romeral masilla de juntas 5 kg'], 475: ['Cinta masking azul 3/4'], 484: ['Lija de agua #180'], 485: ['Lija de agua #220'], 491: ['Lija de agua #360'],
    490: ['Lija de agua #100'], 483: ['Lija de agua #1000'], 486: ['Lija de agua #400'], 498: ['Lija con velcro #100'], 482: ['Disolvente para laca (tíner)', 'galón'],
    541: ['Sika Separol ecológico 10 kg', 'u'], 559: ['Tinte al tíner nogal 1 litro'], 890: ['Polilimpia 1000 cc'], 443: ['Guaipe blanco', 'funda'],
    1093: ['Codo PVC presión pegable 1" x 45°'], 1094: ['Codo PVC presión pegable 1" x 90°'], 1095: ['Codo PVC presión pegable 1/2" x 45°'],
    1096: ['Codo PVC presión pegable 1/2" x 90°'], 1097: ['Codo PVC presión pegable 3/4" x 45°'], 1098: ['Codo PVC presión pegable 3/4" x 90°'],
    1221: ['Tee PVC presión pegable 1"'], 1222: ['Tee PVC presión pegable 1/2"'], 1223: ['Tee PVC presión pegable 3/4"'],
    1312: ['Unión PVC presión pegable 1"'], 1313: ['Unión PVC presión pegable 1/2"'], 1314: ['Unión PVC presión pegable 3/4"'],
    1072: ['Codo PVC desagüe 110 mm x 45°'], 1073: ['Codo PVC desagüe 50 mm x 45°'], 1074: ['Codo PVC desagüe 75 mm x 45°'],
    1075: ['Codo PVC desagüe 110 mm x 90°'], 1076: ['Codo PVC desagüe 50 mm x 90°'], 1077: ['Codo PVC desagüe 75 mm x 90°'],
    1209: ['Tee PVC desagüe 110 mm'], 1210: ['Tee PVC desagüe 50 mm'], 1211: ['Tee PVC desagüe 75 mm'], 1212: ['Tee PVC desagüe reducida 110 x 75 mm'],
    1226: ['Tee PVC desagüe reducida 110 x 50 mm'], 1229: ['Tee PVC desagüe reducida 75 x 50 mm'], 1328: ['Yee PVC desagüe 110 mm'],
    1325: ['Yee PVC desagüe reducida 110 x 50 mm'], 1326: ['Yee PVC desagüe reducida 110 x 75 mm'], 1327: ['Yee PVC desagüe reducida 75 x 50 mm'],
    1332: ['Yee PVC desagüe 50 mm'], 1333: ['Yee PVC desagüe 75 mm'], 1172: ['Reducción PVC desagüe 110 a 50 mm'], 1173: ['Reducción PVC desagüe 110 a 75 mm'],
    1174: ['Reducción PVC desagüe 75 a 50 mm'], 1189: ['Sifón PVC desagüe 50 mm'], 1190: ['Sifón PVC desagüe 75 mm'],
    1255: ['Tubo PVC desagüe 110 mm x 3 m', 'u'], 1256: ['Tubo PVC desagüe 50 mm x 3 m', 'u'], 1257: ['Tubo PVC desagüe 75 mm x 3 m', 'u'],
    1268: ['Tubo PVC roscable 1" x 6 m', 'u'], 1269: ['Tubo PVC roscable 1/2" x 6 m', 'u'], 1270: ['Tubo PVC roscable 3/4" x 6 m', 'u'],
    1271: ['Tubo PVC presión pegable 1/2" x 6 m', 'u'], 1272: ['Tubo PVC presión pegable 1" x 6 m', 'u'], 1273: ['Tubo PVC presión pegable 3/4" x 6 m', 'u'],
    1274: ['Tubo PVC ventilación 110 mm x 3 m', 'u'], 1275: ['Tubo PVC ventilación 50 mm x 3 m', 'u'],
    1079: ['Codo termofusión 20 mm x 45° Vesbo'], 1081: ['Codo termofusión 20 mm x 90° Vesbo'], 1082: ['Codo termofusión 25 mm x 45° Vesbo'],
    1083: ['Codo termofusión 25 mm x 90° Vesbo'], 1085: ['Codo termofusión rosca hembra 20 mm x 1/2" Vesbo'], 1086: ['Codo termofusión rosca hembra 25 mm x 3/4" Vesbo'],
    1214: ['Tee termofusión 20 mm Vesbo'], 1215: ['Tee termofusión 25 mm Vesbo'], 1225: ['Tee termofusión reducida 25 x 20 mm Vesbo'],
    1306: ['Unión termofusión 20 mm Vesbo'], 1307: ['Unión termofusión 25 mm Vesbo'], 1175: ['Reducción termofusión 25 a 20 mm Vesbo'],
    1162: ['Puente termofusión 20 mm Vesbo'], 1244: ['Tubo termofusión agua caliente 20 mm x 4 m Vesbo', 'u'], 1245: ['Tubo termofusión agua caliente 25 mm x 4 m Vesbo', 'u'],
    1069: ['Codo de cobre 1/2" x 90°'], 1250: ['Tubo de cobre tipo L 1/2" x 6 m', 'u'], 1035: ['Abrazadera EMT 1/2"'], 1135: ['Llave angular FV 269.03 cromada'],
    1318: ['Válvula de bola 3/4" FV 0655'], 421: ['Sierra Sanflex #18'], 417: ['Punta estrella larga para taladro'], 882: ['Plancha nervometal 2.20 x 0.60 m', 'plancha'],
    97: ['Porcelana Groutex crema 2 kg', 'u'], 101: ['Porcelana Groutex negro 2 kg', 'u'], 103: ['Maxilevel 210 40 kg', 'saco'],
  }
  const UNIDAD = { 47: 'u', 98: 'u', 264: 'u', 152: 'u', 714: 'u', 754: 'u', 800: 'u', 874: 'u', 830: 'u', 160: 'u', 161: 'u', 393: 'u', 394: 'u', 856: 'u',
    747: 'u', 851: 'u', 852: 'u', 332: 'u', 920: 'u', 921: 'u', 922: 'u', 255: 'u', 326: 'u', 80: 'caneca', 81: 'caneca', 527: 'u', 528: 'u', 538: 'u',
    539: 'u', 540: 'u', 543: 'u', 534: 'u', 212: 'lb', 1243: 'u', 1266: 'u' }
  // productos mal clasificados en el borrador
  const CAT = {
    'Herramientas y consumibles': [12, 14, 15, 16, 17, 18, 19, 20, 21, 36, 45, 46, 89, 95, 111, 115, 449, 450, 451, 487, 563, 1045, 1055, 1119, 1120, 1133, 1337],
    'Fijaciones y ferretería': [22, 23, 25, 27, 29, 30, 31, 38, 74, 79, 174, 175, 176, 458, 459, 460, 461, 462, 1062],
    'Electricidad': [233, 463, 1049, 1053, 1060, 1112, 1113, 1114, 1116, 1117, 1118, 1234, 1235, 1301, 1302, 1303, 1304, 1258, 1259, 1078, 1034, 1035, 1037, 1038],
    'Gypsum y tumbado': [1158, 1159, 1160],
    'Acero y metales': [1252, 1260, 1261, 1262, 1263, 1264, 1265, 1276, 1277, 1278, 1279, 1280, 1281, 1282, 1283, 1284, 210, 211, 212],
    'Limpieza y campamento': [452, 1340],
    'Pintura': [336, 337],
  }
  const REGLAS = [
    ['Sanitarios y grifería', /inod|\blav\.|lavamanos|lavarropa|ducha|fregadero|monomand|mezcladora|pico d.cocina|regadera|desague push|kit para lavadora|valv termost|desague 1-1\/4/],
    ['Cerámica y acabados', /ceram|porcelan|60x120|30x60|29x59|45x45|19\.5|thin|piso flotante|barredera|desnivel|filo de grada|final piso|junta gl|azupega|groutex|empore|^canto |modular|^mela$|pelikano|imporquivi|elipse|blanco estelar|v\.t\. claro|cielo fibra|eterboard/],
    ['Vidrio y aluminio', /vidrio|aluminio|cedal|junquillo|proyect|ducasse|corredera|riel aerea|puerta t45|kit t45|^hoja |^marco |entrecierre|^seguro |felpa|vinil|hx-518|eslabon|gancho de zamac/],
    ['Tubería y accesorios', /tubo|codo|\btee\b|\byee\b|union|neplo|bushin|reduc|sifon|desag|valvul|llave|abasto|pega|rejilla|tapon|termofus|vesbo|plastigama|rival|manguera|medidor|politubo|polit\./],
    ['Electricidad', /cable|breaker|centro de carga|tomacorr|\btoma |interruptor|conmutador|enchufe|foco|luminaria|\bled\b|luces|terminal|cajet|switch|\brj45|patch|pacth|fuente de poder|sensor|extractor|aislador|tirafusible|gel para tierra|varilla cu|exotermic|suelda plus|chispero para molde|ojo de buey|estructura suj|rack pozo/],
    ['Cemento, áridos y hormigón', /arena|ripio|grava|cemento|hormig|bloque|tochana|yeso|carbonato|polvo caoba|armex|^viga v|^piedra$/],
    ['Acero y metales', /varilla|alambre|platina|plancha (inox|tool)|corte liso|^dobles|perfil g|malla|suelda|kubimil|zinc|nervometal|cilindro co2|regulador co2|eternit|polyexpanded/],
    ['Pintura', /pintura|tinte|colorante|laca|disolv|diluy|thinner|tiner|primer|catalizador|sellador|silicon|sika|masilla|maxitex|supremo|resina|trafico|removedor|brocha|rodillo|lija|espuma|wash|adheplast|africano|ant\.cromato|sint|polibrea|gastop|limpiador/],
    ['Madera y encofrado', /plywood|tabla|eucalipto|pingo|^tira |madera|tiradera|bisagra|piston|riel telesc|riel plastica|soporte|tope|escuadra|plancha 4x8/],
    ['Fijaciones y ferretería', /tornillo|tripapato|perno|tuerca|clavo|clavillo|taco|tarugo|remache|arandela|candado|cerradura|cinta|amarra|abrazadera|grapa|templon|flejadora|hebilla|capuchones|anclas|boton cili|tapa (adhesiva|final|dx)/],
    ['Herramientas y consumibles', /broca|disco|sierra|cegueta|copa|cincel|carbon|punta|tobera|difusor|antorcha|porta electrodo|pinza|prensa|llana|espatula|martillo|corta tubo|tijera|dado|lima|cautin|flexometro|guante|gafa|casco|mascar|chaleco|rodillera|\bpila|bateria|filtro|bujia|banda|aceite|embudo|bomba manual|manometro|gas propano|chispero|mica|rompe llamas|termofusora|remachadora|avellanador|centralina|resorte|prefiltro|piola|hilo nylon|acople|grata|cepillo|fundente|pasta para soldar|alisadora|cauchos|par de carbones|reajuste|acompa/],
    ['Limpieza y campamento', /limpi|escoba|detergente|desinfect|clorox|toalla|papel|guaipe|guaype|esponja|pano|lustra|kalipto|ph elite|cuaderno|archivador|sobres|notas adhe|etiquetas|borradores|marcador|saquillo|media nylon|cernidor|cesped|tela sarar|vaso|lapiz|tiza|envase/],
  ]
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const limpiarNombre = (s) => {
    let t = String(s || '')
      .replace(/\((?:[^()]*\$[^()]*)\)/g, ' ')          // precios entre paréntesis
      .replace(/\$\s*=?\s*[\d.,]+/g, ' ')                 // precios sueltos
      .replace(/\((?:prov|bajo pedido|pre|camb[^)]*|cajax?\s*\d+[^)]*|caja\s*=?[^)]*)\)/gi, ' ')
      .replace(/\s+n[12]\b/gi, ' ').replace(/\bpromocion\b/gi, ' ')
      .replace(/\s+/g, ' ').replace(/\s+([,.)])/g, '$1').replace(/\(\s*\)/g, '').trim()
    return t.charAt(0).toUpperCase() + t.slice(1)
  }
  const uni = (u) => ({ 'm³': 'm3', 'm²': 'm2', 'galón': 'galón', 'litro': 'litro' }[u] || u || 'u')
  const unirSin = (...xs) => { const v = new Map(); xs.flatMap((x) => String(x || '').split(' | ')).forEach((s) => { s = s.trim(); if (s && !v.has(norm(s))) v.set(norm(s), s) }); return [...v.values()].join(' | ') }

  const porCodigo = new Map(mats.map((m) => [m.codigo, { ...m }]))
  const fuera = new Set(ELIMINAR)
  const res = { eliminados: 0, unidos: 0, sinEncontrar: [], quitados: [], uniones: [] }
  for (const k of ELIMINAR) if (!porCodigo.has(k)) res.sinEncontrar.push(k)
  for (const [de, a] of UNIR) {
    const d = porCodigo.get(de), t = porCodigo.get(a)
    if (!d || !t) { res.sinEncontrar.push(de + '→' + a); continue }
    t.sinonimos = unirSin(t.sinonimos, d.nombre, d.sinonimos)
    t.foto_id = t.foto_id || d.foto_id
    fuera.add(de); res.unidos++; res.uniones.push(d.nombre + '  →  ' + (NOMBRE[Number(a.slice(4))]?.[0] || t.nombre))
  }
  const catDe = {}
  Object.entries(CAT).forEach(([cat, ns]) => ns.forEach((n) => { catDe[c(n)] = cat }))
  const filas = []
  for (const m of porCodigo.values()) {
    if (fuera.has(m.codigo)) { if (ELIMINAR.includes(m.codigo)) { res.eliminados++; res.quitados.push(m.nombre) } continue }
    if (m.activo === false) continue
    const n = Number(m.codigo.replace(/\D/g, ''))
    const original = m.nombre
    let nombre = NOMBRE[n] ? NOMBRE[n][0] : limpiarNombre(m.nombre)
    const unidad = uni((NOMBRE[n] && NOMBRE[n][1]) || UNIDAD[n] || m.unidad)
    let categoria = catDe[m.codigo] || m.categoria
    if (!categoria || categoria === 'Sin categoría') {
      const t = norm(original)
      categoria = (REGLAS.find(([, re]) => re.test(t)) || ['Varios'])[0]
    }
    const sinonimos = unirSin(unirSin(m.sinonimos, original).split(' | ').map(limpiarNombre).filter((x) => x && norm(x) !== norm(nombre)).join(' | '))
    filas.push({ codigo: m.codigo, nombre, categoria, unidad, sinonimos, foto_id: m.foto_id || '' })
  }
  filas.sort((a, b) => a.codigo.localeCompare(b.codigo))
  return { filas, res }
}
