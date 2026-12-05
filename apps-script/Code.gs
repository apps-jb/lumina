/* Lumina: rentas de apartamentos y gastos de construcción. La base de datos es la hoja de Google Sheets.
   Las columnas de cada pestaña se leen por su encabezado, así que la hoja (y AppSheet, si lo sigues usando) no cambia. */
var HOJA_ID = '1_ebHo6wgrzuxBZDhuSmkn3MXeS0yCpl7O9KzzPgkvuo';
var TABLAS = ['Apartamentos', 'Inquilinos', 'PagosArriendos', 'Gastos', 'GastosConstruccion', 'Cuenta',
              'Entidades', 'Socios', 'DistribucionesSocios', 'FondoEmergencias'];
var ENTIDAD_FONDO = 'CTA05';   // Bolsillo Nu: a donde entra el fondo de emergencias
var CARPETA_FACTURAS = 'GastosConstruccion_Images';

/* ---------- entrada ---------- */
function doGet(e) {
  if (!claveOk_(e && e.parameter.k)) return HtmlService.createHtmlOutput('<p style="font:18px system-ui;padding:24px">🔒 Falta la clave en el link.</p>');
  var t = HtmlService.createTemplateFromFile('Index');
  t.k = e.parameter.k;
  return t.evaluate().setTitle('Lumina').addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* Córrelo UNA vez en el editor (▶ Ejecutar): pide los permisos y escribe en el registro tu clave y tu link. */
function crearClave() {
  SpreadsheetApp.openById(HOJA_ID).getName(); DriveApp.getRootFolder();   // fuerza a Google a pedir permisos de hoja y Drive
  var k = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('CLAVE', k);
  Logger.log('Tu clave: ' + k + '\nLink: ' + ScriptApp.getService().getUrl() + '?k=' + k);
}

function claveOk_(k) {
  var c = PropertiesService.getScriptProperties().getProperty('CLAVE');
  return !!c && k === c;
}
function guard_(k) { if (!claveOk_(k)) throw new Error('Clave inválida'); }

/* ---------- lectura ---------- */
function getData(k) {
  guard_(k);
  var ss = SpreadsheetApp.openById(HOJA_ID), tz = ss.getSpreadsheetTimeZone(), out = {};
  TABLAS.forEach(function (n) { out[n] = leer_(ss.getSheetByName(n), tz).rows; });
  return out;
}

function leer_(sh, tz) {
  var v = sh.getDataRange().getValues(), heads = v[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < v.length; i++) {
    if (v[i][0] === '' || v[i][0] == null) continue;   // filas vacías
    var o = {};
    heads.forEach(function (h, j) { if (h) o[h] = celda_(v[i][j], tz); });
    rows.push(o);
  }
  return { heads: heads, values: v, rows: rows };
}

function celda_(x, tz) {
  if (x instanceof Date) return Utilities.formatDate(x, tz, 'yyyy-MM-dd');
  return fechaTexto_(x);
}

/* "10/1/2026" (formato de la hoja, mes/día) -> "2026-10-01"; lo demás queda igual */
function fechaTexto_(x) {
  var m = typeof x === 'string' && x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2) : x;
}

/* ---------- escritura ---------- */
function guardar(k, tabla, obj) {
  guard_(k);
  if (TABLAS.indexOf(tabla) < 0) throw new Error('Tabla desconocida');
  return conLock_(function (ss) {
    if (obj._foto) obj.factura = subirFoto_(obj._foto, obj.id || (obj.id = nuevoId_()));   // solo GastosConstruccion tiene factura (columna id)
    delete obj._foto;
    var id = upsert_(ss, tabla, obj);
    if (tabla === 'PagosArriendos' || tabla === 'Gastos') sincronizarCuenta_(ss, tabla, id);
    return id;
  });
}

function borrar(k, tabla, id) {
  guard_(k);
  if (TABLAS.indexOf(tabla) < 0) throw new Error('Tabla desconocida');
  return conLock_(function (ss) {
    borrarFilas_(ss, tabla, function (o) { return o[idCol_(o)] === id; });
    var link = LINKS[tabla];   // borra también los movimientos de Cuenta que creó ese registro
    if (link) borrarFilas_(ss, 'Cuenta', function (o) { return o[link] === id; });
    return true;
  });
}

var LINKS = { PagosArriendos: 'PagoArriendo', Gastos: 'Gasto', DistribucionesSocios: 'DistribucionSocio', FondoEmergencias: 'MovimientoFondo' };

function conLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(SpreadsheetApp.openById(HOJA_ID)); } finally { lock.releaseLock(); }
}

function idCol_(o) { return 'ID' in o ? 'ID' : 'id'; }
function nuevoId_() { return Utilities.getUuid().slice(0, 8); }

/* Crea la fila o actualiza la que tenga el mismo id. Solo toca las columnas que vienen en obj. */
function upsert_(ss, tabla, obj) {
  var sh = ss.getSheetByName(tabla), t = leer_(sh, ss.getSpreadsheetTimeZone()), heads = t.heads;
  var ic = 0, id = obj[heads[0]] || nuevoId_();   // la primera columna siempre es el id
  var fila = -1;
  for (var i = 1; i < t.values.length; i++) if (String(t.values[i][ic]) === String(id)) { fila = i; break; }
  if (fila > 0) {   // al editar solo se escriben las celdas del formulario: el resto de la fila (y cualquier fórmula) no se toca
    heads.forEach(function (h, j) { if (j !== ic && h && h in obj) sh.getRange(fila + 1, j + 1).setValue(aCelda_(obj[h])); });
    return id;
  }
  var row = heads.map(function (h, j) { return j === ic ? id : (h && h in obj ? aCelda_(obj[h]) : ''); });
  sh.appendRow(row);   // los registros nuevos siempre van al final; nunca se sobreescribe una fila existente
  return id;
}

/* "2026-10-01" -> fecha real de la hoja; números como número */
function aCelda_(x) {
  if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) { var p = x.split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
  return x;
}

function borrarFilas_(ss, tabla, pred) {
  var sh = ss.getSheetByName(tabla), t = leer_(sh, ss.getSpreadsheetTimeZone());
  for (var i = t.values.length - 1; i >= 1; i--) {   // de abajo hacia arriba para no correr las filas
    var o = {}; t.heads.forEach(function (h, j) { if (h) o[h] = String(t.values[i][j]); });
    if (o[t.heads[0]] && pred(o)) sh.deleteRow(i + 1);
  }
}

/* Cada pago de arriendo y cada gasto tiene su movimiento en Cuenta (como lo hacía AppSheet). */
function sincronizarCuenta_(ss, tabla, id) {
  var tz = ss.getSpreadsheetTimeZone(), link = LINKS[tabla];
  var r = leer_(ss.getSheetByName(tabla), tz).rows.filter(function (o) { return String(o[idCol_(o)]) === String(id); })[0];
  borrarFilas_(ss, 'Cuenta', function (o) { return o[link] === String(id); });
  var mov = movimientoDe_(tabla, r, leer_(ss.getSheetByName('Apartamentos'), tz).rows);
  mov[link] = id;
  upsert_(ss, 'Cuenta', mov);
}

function movimientoDe_(tabla, r, apts) {
  if (tabla === 'PagosArriendos') {
    var apt = apts.filter(function (a) { return a.ID === r.Apartamento; })[0];
    return { Fecha: r.FechaPago, Tipo: 'Ingreso', Concepto: 'Arriendo' + (apt ? String(apt.Apartamento).trim() : r.Apartamento),
             Valor: +r.ValorPagado || 0, Entidad: r.MetodoPago, Observaciones: 'Pago Arriendo' };
  }
  return { Fecha: r.Fecha, Tipo: 'Egreso', Concepto: r.concepto, Valor: +r.valor || 0, Entidad: r.Entidad, Observaciones: r.Observaciones || '' };
}

/* ---------- distribución mensual: fondo de emergencias + utilidad a socios ---------- */
/* mes = "2026-11". Ingresos = arriendos de ese periodo; gastos = Gastos con fecha en ese mes. */
function calcDistribucion(d, mes, pctFondo) {
  var ing = d.PagosArriendos.filter(function (p) { return String(p.Periodo).slice(0, 7) === mes; })
    .reduce(function (s, p) { return s + (+p.ValorPagado || 0); }, 0);
  var gas = d.Gastos.filter(function (g) { return String(g.Fecha).slice(0, 7) === mes; })
    .reduce(function (s, g) { return s + (+g.valor || 0); }, 0);
  var util = ing - gas, fondo = Math.round(Math.max(util, 0) * pctFondo / 100), reparto = Math.max(util - fondo, 0);
  var socios = d.Socios.filter(function (s) { return s.Activo === true || String(s.Activo).toUpperCase() === 'TRUE'; });
  var yaHecho = d.DistribucionesSocios.some(function (x) { return String(x.Periodo).slice(0, 7) === mes; });
  return { mes: mes, ingresos: ing, gastos: gas, utilidad: util, fondo: fondo, yaHecho: yaHecho,
           socios: socios.map(function (s) { return { ID: s.ID, Socio: s.Socio, pct: pct_(s.Porcentaje), valor: Math.round(reparto * pct_(s.Porcentaje)) }; }) };
}
function pct_(p) { var n = parseFloat(p); return String(p).indexOf('%') >= 0 || n > 1 ? n / 100 : n; }

function distribuir(k, mes, fondo, entidad) {
  guard_(k);
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mes inválido');
  return conLock_(function (ss) {
    var d = {}, tz = ss.getSpreadsheetTimeZone();
    ['PagosArriendos', 'Gastos', 'Socios', 'DistribucionesSocios'].forEach(function (n) { d[n] = leer_(ss.getSheetByName(n), tz).rows; });
    var c = calcDistribucion(d, mes, 0);
    if (c.yaHecho) throw new Error('Ese mes ya está distribuido');
    fondo = Math.max(0, Math.round(+fondo || 0));
    var reparto = c.utilidad - fondo, hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), periodo = mes + '-01';
    if (reparto < 0) throw new Error('El fondo es mayor que la utilidad');
    if (fondo > 0) {
      var f = upsert_(ss, 'FondoEmergencias', { Periodo: periodo, Porcentaje: c.utilidad ? fondo / c.utilidad : 0, ValorApartado: fondo, EntidadOrigen: entidad });
      upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Egreso', Concepto: 'Traslado fondo de emergencias - salida', Valor: fondo, Entidad: entidad, Observaciones: 'Traslado al fondo de emergencias', MovimientoFondo: f });
      upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Ingreso', Concepto: 'Traslado fondo de emergencias - entrada', Valor: fondo, Entidad: ENTIDAD_FONDO, Observaciones: 'Entrada a Bolsillo Nu', MovimientoFondo: f });
    }
    c.socios.forEach(function (s) {
      var v = Math.round(reparto * s.pct);
      var ds = upsert_(ss, 'DistribucionesSocios', { Fecha: hoy, Periodo: periodo, Socio: s.ID, Valor: v, Entidad: entidad });
      upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Egreso', Concepto: 'Distribución utilidad - ' + s.Socio, Valor: v, Entidad: entidad, DistribucionSocio: ds });
    });
    return true;
  });
}

/* ---------- facturas (fotos en Drive, en la misma carpeta que usaba AppSheet) ---------- */
function verFactura(k, ruta) {
  guard_(k);
  var p = String(ruta).split('/'), fs = DriveApp.getFoldersByName(p[0]);
  while (fs.hasNext()) { var f = fs.next().getFilesByName(p[1]); if (f.hasNext()) return f.next().getUrl(); }
  throw new Error('No encontré la foto ' + ruta);
}

function subirFoto_(dataUrl, id) {
  var m = String(dataUrl).match(/^data:(image\/(jpeg|png));base64,(.+)$/);
  if (!m) throw new Error('La factura debe ser una foto JPG o PNG');
  var it = DriveApp.getFoldersByName(CARPETA_FACTURAS), dir = it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_FACTURAS);
  var nombre = id + '.factura.' + Utilities.formatDate(new Date(), 'America/Bogota', 'HHmmss') + (m[2] === 'png' ? '.png' : '.jpg');
  dir.createFile(Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], nombre));
  return CARPETA_FACTURAS + '/' + nombre;
}
