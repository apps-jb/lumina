/* Lumina: rentas de apartamentos y gastos de construcción. La base de datos es la hoja de Google Sheets.
   Las columnas de cada pestaña se leen por su encabezado, así que la hoja (y AppSheet, si lo sigues usando) no cambia. */
var HOJA_ID = '1_ebHo6wgrzuxBZDhuSmkn3MXeS0yCpl7O9KzzPgkvuo';
var TABLAS = ['Apartamentos', 'Inquilinos', 'PagosArriendos', 'Gastos', 'GastosConstruccion', 'Cuenta',
              'Entidades', 'Socios', 'DistribucionesSocios', 'FondoEmergencias'];
var ENTIDAD_FONDO = 'CTA05';   // Bolsillo Nu: a donde entra el fondo de emergencias
var CARPETA_FACTURAS = 'GastosConstruccion_Images';
var ALIAS = { JulCa: 'Juli y Caro' };   // cómo se muestra cada socio (la hoja no cambia)

/* ---------- entrada ---------- */
// el link personal trae ?u=correo&k=clave (igual que VMA); sin usuarios creados, cualquiera entra como admin
function doGet(e) {
  var p = (e && e.parameter) || {};
  var t = HtmlService.createTemplateFromFile('Index');
  t.cred = { u: String(p.u || ''), k: String(p.k || '') }; t.tema = p.t === 'dark' ? 'dark' : p.t === 'light' ? 'light' : '';
  return t.evaluate().setTitle('Lumina').addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- usuarios y permisos (pestaña "Usuarios" de la hoja; se crea sola al guardar el primero) ---------- */
var SECCIONES = ['inicio', 'arriendos', 'obra', 'cuentas', 'lote'];   // Arriendos (tablero), Registros, Obra, Cuentas, Lote (modelo 3D)
var ACCIONES = ['ve', 'crea', 'edita', 'borra'];
var COLS_US = ['correo', 'nombre', 'clave', 'admin', 've', 'crea', 'edita', 'borra'];
var esSi_ = function (x) { return /^(true|1|si|sí|x)$/i.test(String(x).trim()); };
var lista_ = function (x) { return String(x || '').split(',').map(function (y) { return y.trim(); }).filter(function (y) { return SECCIONES.indexOf(y) >= 0; }); };

function hojaUs_(crear) {
  var ss = SpreadsheetApp.openById(HOJA_ID), sh = ss.getSheetByName('Usuarios');
  if (!sh && crear) { sh = ss.insertSheet('Usuarios'); sh.getRange(1, 1, 1, COLS_US.length).setValues([COLS_US]); sh.getRange('A:H').setNumberFormat('@'); }
  return sh;
}
function usuarios_() { var sh = hojaUs_(false); return sh ? leer_(sh, 'America/Bogota').rows : []; }

function perfil_(u) {
  var adm = esSi_(u.admin), o = { correo: String(u.correo).trim().toLowerCase(), nombre: String(u.nombre || ''), admin: adm };
  ACCIONES.forEach(function (a) { o[a] = adm ? SECCIONES.slice() : lista_(u[a]); });
  return o;
}

// quién está usando la app; k = { u: correo, k: clave }
function yo_(k) {
  var us = usuarios_();
  if (!us.length) { var o = perfil_({ correo: '', admin: true }); o.abierto = true; return o; }
  var c = String(k && k.u || '').trim().toLowerCase(), cl = String(k && k.k || '');
  var u = us.filter(function (x) { return String(x.correo).trim().toLowerCase() === c && String(x.clave) === cl; })[0];
  if (!u || !cl) throw new Error('login');
  return perfil_(u);
}
function puede_(k, accion, sec) {
  var me = yo_(k);
  if (me[accion].indexOf(sec) < 0) throw new Error('No tienes permiso para esto');
  return me;
}
function soloAdmin_(k) { var me = yo_(k); if (!me.admin) throw new Error('Solo un administrador puede hacer esto'); return me; }
var SEC_TABLA = { PagosArriendos: 'arriendos', Gastos: 'arriendos', Apartamentos: 'arriendos', Inquilinos: 'arriendos', GastosConstruccion: 'obra', Cuenta: 'cuentas' };

function listarUsuarios(k) { soloAdmin_(k); return usuarios_().map(function (u) { var o = perfil_(u); o.clave = String(u.clave); return o; }); }

function guardarUsuario(k, u, correoViejo) {
  var me = soloAdmin_(k);
  var c = String(u.correo || '').trim().toLowerCase();
  if (!c || String(u.clave || '').length < 4) throw new Error('Escribe el correo y una clave de mínimo 4 letras');
  return conLock_(function () {
    var sh = hojaUs_(true), v = sh.getDataRange().getValues(), viejo = String(correoViejo || c).toLowerCase(), fila = -1;
    for (var i = 1; i < v.length; i++) {
      var ci = String(v[i][0]).trim().toLowerCase();
      if (ci === viejo) fila = i + 1; else if (ci === c) throw new Error('Ya hay un usuario con ese correo');
    }
    var adm = me.abierto ? true : !!u.admin;   // el primer usuario siempre es admin
    var row = [c, String(u.nombre || ''), String(u.clave), adm ? 'TRUE' : 'FALSE'].concat(['ve', 'crea', 'edita', 'borra'].map(function (a) { return lista_((u[a] || []).join(',')).join(','); }));
    var otrosAdmin = v.slice(1).some(function (r, i) { return i + 2 !== fila && r[0] !== '' && esSi_(r[3]); });
    if (!adm && !otrosAdmin) throw new Error('Debe quedar al menos un administrador');
    if (fila > 0) sh.getRange(fila, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
    return true;
  });
}

function borrarUsuario(k, correo) {
  soloAdmin_(k);
  return conLock_(function () {
    var sh = hojaUs_(false), v = sh ? sh.getDataRange().getValues() : [], c = String(correo).toLowerCase();
    var quedan = v.slice(1).filter(function (r) { return String(r[0]).trim().toLowerCase() !== c && r[0] !== '' && esSi_(r[3]); }).length;
    if (!quedan) throw new Error('No puedes borrar al último administrador');
    for (var i = v.length - 1; i >= 1; i--) if (String(v[i][0]).trim().toLowerCase() === c) sh.deleteRow(i + 1);
    return true;
  });
}

/* ---------- lectura ---------- */
function getData(k) {
  var me = yo_(k);
  var ss = SpreadsheetApp.openById(HOJA_ID), tz = ss.getSpreadsheetTimeZone(), out = {};
  var arr = ['inicio', 'arriendos', 'cuentas'].some(function (x) { return me.ve.indexOf(x) >= 0; });
  TABLAS.forEach(function (n) { out[n] = (n === 'GastosConstruccion' ? me.ve.indexOf('obra') >= 0 : arr) ? leer_(ss.getSheetByName(n), tz).rows : []; });
  var po = me.ve.indexOf('obra') >= 0 && ss.getSheetByName(OBRA_PRES);   // la pestaña se crea sola la primera vez que Julián guarda algo
  out[OBRA_PRES] = po ? leer_(po, tz).rows : [];
  var pl = me.ve.indexOf('lote') >= 0 && ss.getSheetByName(PRES_LOTE);   // presupuesto de la obra (pestaña Lote); se crea la primera vez que Julián guarda
  out[PRES_LOTE] = pl ? leer_(pl, tz).rows : [];
  out._yo = me;
  return out;
}

function leer_(sh, tz) {
  var v = sh.getDataRange().getValues(), heads = v[0].map(function (h) { h = String(h).trim(); return h === 'Id' ? 'ID' : h; });   // Entidades usa "Id"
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

/* ---------- dinero de la obra: con cuánto contábamos (total), el presupuesto y lo que falta por gastar ----------
   Pestaña "ObraPresupuesto": filas con Tipo Total / Presupuesto (una de cada, id fijo) y Falta (lo que falta, una por gasto).
   Solo un administrador (Julián) puede cambiarla; los demás solo la ven. */
var OBRA_PRES = 'ObraPresupuesto', COLS_OP = ['id', 'Tipo', 'concepto', 'Descripcion', 'valor'];
function hojaObra_(ss) {
  var sh = ss.getSheetByName(OBRA_PRES);
  if (!sh) { sh = ss.insertSheet(OBRA_PRES); sh.getRange(1, 1, 1, COLS_OP.length).setValues([COLS_OP]); sh.getRange('A:D').setNumberFormat('@'); }
  return sh;
}
function dineroObra(k, total, presupuesto) {
  soloAdmin_(k);
  var n = function (x) { if (x === '' || x == null) return ''; x = Math.round(+x); if (!(x >= 0)) throw new Error('Escribe un valor válido'); return x; };
  total = n(total); presupuesto = n(presupuesto);
  return conLock_(function (ss) {
    hojaObra_(ss);
    upsert_(ss, OBRA_PRES, { id: 'total', Tipo: 'Total', concepto: 'Dinero con el que contábamos', valor: total });
    upsert_(ss, OBRA_PRES, { id: 'presupuesto', Tipo: 'Presupuesto', concepto: 'Dinero presupuestado', valor: presupuesto });
    return true;
  });
}

/* ---------- presupuesto de la obra (pestaña Lote) ----------
   Pestaña "PresupuestoLote": una fila por material (Tipo Material) y una de mano de obra por concepto (Tipo ManoObra).
   Las cantidades salen de los planos; los precios los pone Julián. Se guarda la lista completa de una vez y solo un administrador la cambia. */
var PRES_LOTE = 'PresupuestoLote', COLS_PL = ['id', 'Grupo', 'Concepto', 'Tipo', 'Material', 'Unidad', 'Cantidad', 'Precio', 'Detalle', 'Orden', 'Seccion', 'PrecioRef'];   // Precio = el de Julián; PrecioRef = el de referencia (tiendas)
function guardarPresupuestoLote(k, filas) {
  soloAdmin_(k);
  if (!Array.isArray(filas) || filas.length > 3000) throw new Error('La lista del presupuesto no es válida');
  var txt = function (x, n) { return String(x == null ? '' : x).slice(0, n); };
  var num = function (x) { if (x === '' || x == null) return ''; x = +x; if (!isFinite(x) || x < 0) throw new Error('Hay una cantidad o un precio que no es válido'); return Math.round(x * 100) / 100; };
  var rows = filas.map(function (f, i) {
    f = f || {};
    return [txt(f.id, 40) || nuevoId_(), txt(f.Grupo, 40), txt(f.Concepto, 80), f.Tipo === 'ManoObra' || f.Tipo === 'Version' ? f.Tipo : 'Material', txt(f.Material, 160),
            txt(f.Unidad, 20), num(f.Cantidad), num(f.Precio), txt(f.Detalle, 240), i + 1, txt(f.Seccion, 60), num(f.PrecioRef)];
  });
  return conLock_(function (ss) {
    var sh = ss.getSheetByName(PRES_LOTE) || ss.insertSheet(PRES_LOTE);
    sh.clearContents();
    sh.getRange('A:F').setNumberFormat('@'); sh.getRange('I:I').setNumberFormat('@'); sh.getRange('K:K').setNumberFormat('@');   // textos como texto (unidades como "1/4 gal" no se vuelven fecha)
    sh.getRange(1, 1, 1, COLS_PL.length).setValues([COLS_PL]);
    if (rows.length) sh.getRange(2, 1, rows.length, COLS_PL.length).setValues(rows);
    return true;
  });
}

/* ---------- escritura ---------- */
var EDITABLES = ['Apartamentos', 'Inquilinos', 'PagosArriendos', 'Gastos', 'GastosConstruccion', 'Cuenta', OBRA_PRES];

function guardar(k, tabla, obj) {
  if (EDITABLES.indexOf(tabla) < 0) throw new Error('Esa tabla no se edita aquí');
  if (tabla === OBRA_PRES) { soloAdmin_(k); if (obj.id === 'total' || obj.id === 'presupuesto') throw new Error('Ese valor se cambia en Dinero de la obra'); obj.Tipo = 'Falta'; }
  else puede_(k, (obj[idDe_(tabla)] || obj.id || obj.ID) ? 'edita' : 'crea', SEC_TABLA[tabla]);
  return conLock_(function (ss) {
    if (tabla === OBRA_PRES) hojaObra_(ss);
    revisarMes_(ss, tabla, obj[idDe_(tabla)] || obj.id || obj.ID, obj);
    if (obj._foto) obj.factura = subirFoto_(obj._foto, obj.id || (obj.id = nuevoId_()));   // solo GastosConstruccion tiene factura (columna id)
    delete obj._foto;
    var id = upsert_(ss, tabla, obj);
    if (tabla === 'PagosArriendos' || tabla === 'Gastos') sincronizarCuenta_(ss, tabla, id);
    return id;
  });
}

function borrar(k, tabla, id) {
  if (EDITABLES.indexOf(tabla) < 0) throw new Error('Esa tabla no se borra aquí: reabre el mes');
  if (tabla === OBRA_PRES) { soloAdmin_(k); if (id === 'total' || id === 'presupuesto') throw new Error('Ese valor no se borra'); } else puede_(k, 'borra', SEC_TABLA[tabla]);
  return conLock_(function (ss) {
    revisarMes_(ss, tabla, id, null);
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
function idDe_(tabla) { return tabla === 'Gastos' || tabla === 'GastosConstruccion' || tabla === OBRA_PRES ? 'id' : 'ID'; }

/* ---------- meses cerrados: un mes está cerrado cuando ya tiene reparto a socios ----------
   El cierre es de los arriendos: solo bloquea pagos, gastos de arriendos y movimientos de cuenta. Los gastos de la obra nunca se bloquean. */
var CAMPO_MES = { PagosArriendos: 'Periodo', Gastos: 'Fecha', Cuenta: 'Fecha' };
function mesesCerrados_(ss) {
  var m = {};
  leer_(ss.getSheetByName('DistribucionesSocios'), ss.getSpreadsheetTimeZone()).rows.forEach(function (r) { m[String(r.Periodo).slice(0, 7)] = true; });
  return m;
}
/* no deja cambiar nada de un mes cerrado (ni el registro como estaba, ni como queda) */
function revisarMes_(ss, tabla, id, nuevo) {
  var campo = CAMPO_MES[tabla]; if (!campo) return;
  var cer = mesesCerrados_(ss), viejo = id && leer_(ss.getSheetByName(tabla), ss.getSpreadsheetTimeZone()).rows
    .filter(function (o) { return String(o[idCol_(o)]) === String(id); })[0];
  if (tabla === 'Cuenta' && viejo && (viejo.PagoArriendo || viejo.Gasto || viejo.DistribucionSocio || viejo.MovimientoFondo))
    throw new Error('Ese movimiento se cambia desde su pago, gasto o cierre');
  [viejo, nuevo].forEach(function (o) { if (o && cer[String(o[campo]).slice(0, 7)]) throw new Error('El mes ' + String(o[campo]).slice(0, 7) + ' está cerrado. Reábrelo para cambiarlo.'); });
}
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

/* reparte cada monto entre las cuentas de donde sale la plata, en orden: se gasta la primera y lo que falte lo completa la siguiente */
function repartirPartes_(partes, montos) {
  var p = partes.map(function (x) { return { entidad: x.entidad, valor: x.valor }; }), i = 0;
  return montos.map(function (monto) {
    var out = [];
    while (monto > 0 && i < p.length) {
      var v = Math.min(monto, p[i].valor);
      if (v > 0) { out.push({ entidad: p[i].entidad, valor: v }); p[i].valor -= v; monto -= v; }
      if (!p[i].valor) i++;
    }
    if (monto > 0 && out.length) out[out.length - 1].valor += monto;   // pesos que sobran del redondeo entre socios
    return out;
  });
}

/* Cierre de mes: primero el traslado al fondo (obligatorio) y después el reparto a socios.
   origen = [{ entidad, valor }]: de qué cuentas sale y cuánto de cada una; en total debe sumar la utilidad del mes. */
function distribuir(k, mes, fondo, origen) {
  puede_(k, 'edita', 'cuentas');
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mes inválido');
  return conLock_(function (ss) {
    var d = {}, tz = ss.getSpreadsheetTimeZone();
    ['PagosArriendos', 'Gastos', 'Socios', 'DistribucionesSocios'].forEach(function (n) { d[n] = leer_(ss.getSheetByName(n), tz).rows; });
    var c = calcDistribucion(d, mes, 0);
    if (c.yaHecho) throw new Error('Ese mes ya está distribuido');
    fondo = Math.round(+fondo || 0);
    if (fondo <= 0) throw new Error('El traslado al fondo de emergencias es obligatorio');
    var reparto = c.utilidad - fondo, hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), periodo = mes + '-01';
    if (reparto < 0) throw new Error('El fondo es mayor que la utilidad');
    var partes = (typeof origen === 'string' ? [{ entidad: origen, valor: c.utilidad }] : origen || [])   // texto = app guardada de antes (una sola cuenta)
      .map(function (p) { return { entidad: String(p.entidad), valor: Math.round(+p.valor || 0) }; }).filter(function (p) { return p.valor > 0; });
    if (partes.some(function (p) { return !/^CTA\d+$/.test(p.entidad) || p.entidad === 'CTA04' || p.entidad === ENTIDAD_FONDO; })) throw new Error('Esa cuenta no sirve para repartir');
    if (partes.reduce(function (t, p) { return t + p.valor; }, 0) !== c.utilidad) throw new Error('Lo que sale de las cuentas debe sumar ' + plata_(c.utilidad));
    var montos = [fondo].concat(c.socios.map(function (s) { return Math.round(reparto * s.pct); }));
    var sale = repartirPartes_(partes, montos);
    var f = upsert_(ss, 'FondoEmergencias', { Periodo: periodo, Porcentaje: c.utilidad ? fondo / c.utilidad : 0, ValorApartado: fondo, EntidadOrigen: sale[0][0].entidad });
    sale[0].forEach(function (p) {
      upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Egreso', Concepto: 'Traslado fondo de emergencias - salida', Valor: p.valor, Entidad: p.entidad, Observaciones: 'Traslado al fondo de emergencias', MovimientoFondo: f });
    });
    upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Ingreso', Concepto: 'Traslado fondo de emergencias - entrada', Valor: fondo, Entidad: ENTIDAD_FONDO, Observaciones: 'Entrada a Bolsillo Nu', MovimientoFondo: f });
    c.socios.forEach(function (s, i) {
      var de = sale[i + 1];
      if (!de.length) return;
      var ds = upsert_(ss, 'DistribucionesSocios', { Fecha: hoy, Periodo: periodo, Socio: s.ID, Valor: montos[i + 1], Entidad: de[0].entidad });
      de.forEach(function (p) { upsert_(ss, 'Cuenta', { Fecha: hoy, Tipo: 'Egreso', Concepto: 'Distribución utilidad - ' + s.Socio, Valor: p.valor, Entidad: p.entidad, DistribucionSocio: ds }); });
    });
    return true;
  });
}

/* Reabrir: borra el fondo y el reparto de ese mes (con sus movimientos en Cuenta) para corregir y volver a cerrar. */
function reabrirMes(k, mes) {
  puede_(k, 'edita', 'cuentas');
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Mes inválido');
  return conLock_(function (ss) {
    [['DistribucionesSocios', 'DistribucionSocio'], ['FondoEmergencias', 'MovimientoFondo']].forEach(function (x) {
      var ids = leer_(ss.getSheetByName(x[0]), ss.getSpreadsheetTimeZone()).rows
        .filter(function (o) { return String(o.Periodo).slice(0, 7) === mes; }).map(function (o) { return String(o.ID); });
      borrarFilas_(ss, x[0], function (o) { return ids.indexOf(o.ID) >= 0; });
      borrarFilas_(ss, 'Cuenta', function (o) { return ids.indexOf(o[x[1]]) >= 0; });
    });
    return true;
  });
}

/* ---------- traslados entre cuentas ----------
   Dos movimientos en Cuenta (sale de una, entra a la otra) unidos por la columna Referencia "TR-…". No son ingreso ni gasto
   ni cambian la utilidad, así que no los bloquea el cierre de mes. */
function movimientosTraslado_(de, a, valor, fecha, ref) {
  valor = Math.round(+valor || 0);
  if (!/^CTA\d+$/.test(de) || !/^CTA\d+$/.test(a) || de === a || de === 'CTA04' || a === 'CTA04') throw new Error('Elige dos cuentas distintas');
  if (!(valor > 0)) throw new Error('Escribe un valor válido');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^TR-[a-z0-9]+$/.test(ref)) throw new Error('El traslado no es válido');
  return [{ Fecha: fecha, Tipo: 'Egreso', Concepto: 'Traslado entre cuentas - salida', Valor: valor, Entidad: de, Referencia: ref },
          { Fecha: fecha, Tipo: 'Ingreso', Concepto: 'Traslado entre cuentas - entrada', Valor: valor, Entidad: a, Referencia: ref }];
}
function trasladar(k, de, a, valor, fecha, ref) {
  puede_(k, 'edita', 'cuentas');
  var movs = movimientosTraslado_(de, a, valor, fecha, ref);
  return conLock_(function (ss) { movs.forEach(function (m) { upsert_(ss, 'Cuenta', m); }); return true; });
}
function borrarTraslado(k, ref) {
  puede_(k, 'edita', 'cuentas');
  if (!/^TR-[a-z0-9]+$/.test(ref)) throw new Error('El traslado no es válido');
  return conLock_(function (ss) { borrarFilas_(ss, 'Cuenta', function (o) { return o.Referencia === ref; }); return true; });
}

/* ---------- PDF del cierre ---------- */
function pdfCierre(k, mes) {
  puede_(k, 've', 'cuentas');
  var d = getData(k), c = calcDistribucion(d, mes, 10);
  if (!c.yaHecho) throw new Error('Primero cierra el mes');
  var html = cierreHtml_(d, mes, HtmlService.createHtmlOutputFromFile('Logo').getContent());
  var nombre = 'Lumina-Cierre-' + nombreMes_(mes).replace(' ', '-') + '.pdf';   // sin espacios: WhatsApp en iPhone muestra "Unknown" con nombres raros
  // se manda el PDF mismo al celular (no a Drive) para abrirlo y compartirlo por WhatsApp
  return { nombre: nombre, html: html, b64: Utilities.base64Encode(Utilities.newBlob(html, 'text/html', 'c.html').getAs('application/pdf').getBytes()) };
}

var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function nombreMes_(mes) { return MESES[+mes.slice(5, 7) - 1] + ' ' + mes.slice(0, 4); }
function plata_(n) { return '$' + Math.round(+n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

function cierreHtml_(d, mes, logo) {
  var c = calcDistribucion(d, mes, 10), nom = function (t, id, f) { var r = d[t].filter(function (x) { return x.ID === id; })[0]; return r ? r[f] : id; };
  var fondo = d.FondoEmergencias.filter(function (f) { return String(f.Periodo).slice(0, 7) === mes; }).reduce(function (s, f) { return s + (+f.ValorApartado || 0); }, 0);
  var socios = d.DistribucionesSocios.filter(function (x) { return String(x.Periodo).slice(0, 7) === mes; });
  var pagos = d.PagosArriendos.filter(function (p) { return String(p.Periodo).slice(0, 7) === mes; });
  var gastos = d.Gastos.filter(function (g) { return String(g.Fecha).slice(0, 7) === mes; });
  var card = function (t, v, col) { return '<td style="padding:10px 12px;border:1px solid #e4e7ef;border-radius:8px"><div style="font-size:10px;color:#667085;text-transform:uppercase">' + t + '</div><div style="font-size:17px;font-weight:bold;color:' + (col || '#141827') + '">' + v + '</div></td>'; };
  var fila = function (a, b, v) { return '<tr><td style="padding:6px 0;border-bottom:1px solid #eee">' + esc_(a) + '</td><td style="color:#667085;border-bottom:1px solid #eee">' + esc_(b) + '</td><td style="text-align:right;font-weight:bold;border-bottom:1px solid #eee">' + plata_(v) + '</td></tr>'; };
  return '<html><body style="font-family:Arial,sans-serif;color:#141827;font-size:12px;margin:28px">' +
    '<table style="width:100%"><tr><td style="width:90px"><img src="' + logo + '" style="width:80px;height:80px"></td>' +
    '<td><div style="font-size:26px;font-weight:bold">Lumina</div><div style="font-size:14px;color:#0F766E;font-weight:bold">Cierre de mes · ' + nombreMes_(mes) + '</div></td></tr></table>' +
    '<table style="width:100%;border-spacing:8px;margin-top:14px"><tr>' + card('Ingresos', plata_(c.ingresos), '#059669') + card('Gastos', plata_(c.gastos), '#E11D48') +
    card('Fondo emergencias', plata_(fondo), '#0F766E') + card('Utilidad repartida', plata_(c.utilidad - fondo)) + '</tr></table>' +
    '<h3 style="margin:18px 0 6px">Reparto a socios</h3><table style="width:100%;border-collapse:collapse">' +
    socios.map(function (s) { var n = nom('Socios', s.Socio, 'Socio'); return fila((ALIAS[n] || n) + '  ✓ Pagado', 'pagado ' + s.Fecha, s.Valor); }).join('') + '</table>' +
    '<h3 style="margin:18px 0 6px">Arriendos del periodo</h3><table style="width:100%;border-collapse:collapse">' +
    pagos.map(function (p) { return fila('Apto ' + String(nom('Apartamentos', p.Apartamento, 'Apartamento')).trim(), nom('Inquilinos', p.Inquilino, 'Nombre') + ' · pagó ' + p.FechaPago, p.ValorPagado); }).join('') + '</table>' +
    (gastos.length ? '<h3 style="margin:18px 0 6px">Gastos</h3><table style="width:100%;border-collapse:collapse">' + gastos.map(function (g) { return fila(g.concepto, g.Fecha, g.valor); }).join('') + '</table>' : '') +
    '<p style="margin-top:24px;color:#98A0B5;font-size:10px">Generado por Lumina el ' + Utilities.formatDate(new Date(), 'America/Bogota', 'd/MM/yyyy') + '</p></body></html>';
}

/* Logos de los bancos: las fotos que AppSheet guardó en Drive (columna Logo de Entidades), en miniatura */
function logos(k) {
  yo_(k);
  var ss = SpreadsheetApp.openById(HOJA_ID), out = {};
  leer_(ss.getSheetByName('Entidades'), ss.getSpreadsheetTimeZone()).rows.forEach(function (e) {
    try {
      var p = String(e.Logo).split('/'), it = DriveApp.getFoldersByName(p[0]);
      while (it.hasNext()) { var f = it.next().getFilesByName(p[1]); if (f.hasNext()) { var b = f.next().getThumbnail(); if (b) out[e.ID] = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); break; } }
    } catch (x) {}   // sin logo: la app muestra la inicial
  });
  return out;
}

/* ---------- facturas (fotos en Drive, en la misma carpeta que usaba AppSheet) ---------- */
function archivoFactura_(ruta) {
  var p = String(ruta).split('/'), fs = DriveApp.getFoldersByName(p[0]);
  while (fs.hasNext()) { var f = fs.next().getFilesByName(p[1]); if (f.hasNext()) return f.next(); }
  return null;
}
function dataUrl_(b) { return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); }

// miniaturas de varias facturas a la vez: { ruta: dataUrl } ('' si no se encontró)
function miniaturas(k, rutas) {
  puede_(k, 've', 'obra');
  var out = {};
  (rutas || []).slice(0, 30).forEach(function (r) {
    try { var f = archivoFactura_(r), b = f && f.getThumbnail(); out[r] = b ? dataUrl_(b) : ''; } catch (x) { out[r] = ''; }
  });
  return out;
}

// la foto completa, para verla dentro de la app sin pasar por Drive
function fotoFactura(k, ruta) {
  puede_(k, 've', 'obra');
  var f = archivoFactura_(ruta);
  if (!f) throw new Error('No encontré la foto ' + ruta);
  return dataUrl_(f.getBlob());
}

function subirFoto_(dataUrl, id) {
  var m = String(dataUrl).match(/^data:(image\/(jpeg|png));base64,(.+)$/);
  if (!m) throw new Error('La factura debe ser una foto JPG o PNG');
  var it = DriveApp.getFoldersByName(CARPETA_FACTURAS), dir = it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_FACTURAS);
  var nombre = id + '.factura.' + Utilities.formatDate(new Date(), 'America/Bogota', 'HHmmss') + (m[2] === 'png' ? '.png' : '.jpg');
  dir.createFile(Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], nombre));
  return CARPETA_FACTURAS + '/' + nombre;
}
