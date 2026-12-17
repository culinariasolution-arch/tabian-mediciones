// =====================================================
//  TABIAN · API única de la app (app de Tabian: Trabajo, Obras y Administración)
//  Proyecto de Apps Script independiente (script.google.com) de la cuenta
//  administracion@tabian.es. Sustituye a los dos de antes (el de la hoja
//  "Mediciones Tabian" y el de "Administración Tabian").
//  Implementar como Aplicación web, CON LA CUENTA administracion@tabian.es:
//    Ejecutar como: Yo   ·   Quién tiene acceso: Cualquier usuario
//  Seguridad:
//   · Se entra con Google (solo cuentas @tabian.es) y la app recibe una
//     sesión propia de 60 días firmada con la clave CLAVE_SESION.
//   · Trabajo y Obras: cualquier cuenta @tabian.es. Administración: solo ADMINS.
//   · Para cerrar TODAS las sesiones abiertas (p. ej. si pierdes el móvil):
//     ejecuta cambiarClave() desde el editor.
// =====================================================

const CLIENT_ID = '237381041487-4k9g42ec2f9n9bh6p4ndgk4mnoo0v3hp.apps.googleusercontent.com';
const DOMINIO = 'tabian.es';
const ADMINS = ['administracion@tabian.es'];
const DIAS_SESION = 60;

const HOJA_MED_ID = '1qnBT7xk27WOBhPE8hlJLP5-cQ6NpAvzNu_JmsYvkpzY'; // hoja Mediciones Tabian
const HOJA_ADM_ID = '1u2QnBVLlrEG9eDlA32elI27O48ypPm19TPwRa3_30Qw'; // hoja Administración Tabian

// Carpetas donde la parte de Trabajo puede guardar PDF
const CARPETAS_PERMITIDAS = [
  '1k9M5WWDNolywj923m2QU6OkhhMgbh0TQ', // 02 OBRAS / 2026
  '124TQ25CQDb12VxurtRrNOK2qG_P1k_Sb', // 02 OBRAS / 2027
  '1E8ogOkPsPH-1rMHvW18ymjjWBauFSBWe', // 02 OBRAS
  '1v6cy2sFHstUbnc5kTY9bTHMuZIolK7rL'  // 01 COMERCIAL
];
// Administración
const CARPETA_COMPROBANTES = '10GoMnCXiR1saBKTja_oE3PpYEWaV3Bql';   // 03 ADMINISTRACIÓN / Comprobantes de cobro
const CARPETA_DOCUMENTACION = '1oIWlavJoASGM8sZq_-cV362hPFB2A8H0';  // TABIAN - Documentación (Claude)
const CARPETA_POR_CLASIFICAR = '18TU1eX2tUDLGawsG7TZ3lTSSzr8VYs56'; // 03 ADMINISTRACIÓN / Facturas por clasificar
const CUENTA = 'administracion@tabian.es';
const PESTANAS = { checklist: 'Documentación', temas: 'Temas', facturas: 'Facturas', prospectos: 'Captación', revisiones: 'Historial', mensajes: 'Mensajes', compras: 'Compras' };
const ESTADOS_PROSPECTO = ['borrador', 'enviado', 'respondido', 'descartado'];
const MAX_COMPROBANTE = 10 * 1024 * 1024; // 10 MB
const NUMEROS = { base: 1, iva: 1, total: 1 }; // columnas numéricas de Compras (vacías si aún no se han leído)
const TIPOS_ARCHIVO = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };

const ACCIONES_TRABAJO = ['yo', 'sesion', 'get_values', 'update_values', 'borrar_fila', 'guardar_pdf'];

function doGet() {
  return json_({ ok: true, app: 'Tabian' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const accion = String(req.accion || '');
    // La sesión de 60 días se pide SOLO con el token de Google recién obtenido
    if (accion === 'sesion') return json_({ ok: true, datos: crearSesion_(comprobarGoogle_(req.token)) });
    const usuario = comprobarToken_(req.token);
    let datos;
    if (ACCIONES_TRABAJO.indexOf(accion) >= 0) datos = trabajo_(accion, req.datos || {}, usuario);
    else {
      if (ADMINS.indexOf(usuario) < 0) throw new Error('Esta cuenta no tiene acceso a Administración');
      datos = administracion_(accion, req.datos || {}, usuario);
    }
    return json_({ ok: true, datos: datos });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err), auth: !!(err && err.auth) });
  }
}

// ---------- seguridad ----------
function clave_() {
  const k = PropertiesService.getScriptProperties().getProperty('CLAVE_SESION');
  if (!k) throw new Error('Falta la clave de sesión: ejecuta crearClave() en el editor de Apps Script');
  return k;
}
function b64_(s) { return Utilities.base64EncodeWebSafe(s).replace(/=+$/, ''); }
function firma_(txt) { return b64_(Utilities.computeHmacSha256Signature(txt, clave_())); }

// Sesión propia: "tb1.<datos>.<firma>"
function crearSesion_(email) {
  const exp = Date.now() + DIAS_SESION * 864e5;
  const datos = b64_(JSON.stringify({ e: email, x: exp }));
  return { t: 'tb1.' + datos + '.' + firma_(datos), exp: exp, email: email };
}
function comprobarToken_(token) {
  if (!token) throw errAuth_('Falta iniciar sesión');
  if (String(token).indexOf('tb1.') !== 0) return comprobarGoogle_(token);
  const p = String(token).split('.');
  if (p.length !== 3 || firma_(p[1]) !== p[2]) throw errAuth_('Sesión no válida, vuelve a entrar');
  let d;
  try { d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p[1] + '==='.slice((p[1].length + 3) % 4))).getDataAsString()); }
  catch (e) { throw errAuth_('Sesión no válida, vuelve a entrar'); }
  if (!d || !d.e || !(d.x > Date.now())) throw errAuth_('Sesión caducada');
  const email = String(d.e).toLowerCase();
  if (!email.endsWith('@' + DOMINIO)) throw errAuth_('Solo cuentas @' + DOMINIO);
  return email;
}
function comprobarGoogle_(token) {
  if (!token) throw errAuth_('Falta iniciar sesión');
  const cache = CacheService.getScriptCache();
  const clave = 'tk_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const guardado = cache.get(clave);
  if (guardado) return guardado;
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw errAuth_('Sesión caducada');
  const info = JSON.parse(r.getContentText());
  const email = String(info.email || '').toLowerCase();
  if (info.aud !== CLIENT_ID) throw errAuth_('Aplicación no autorizada');
  if (String(info.email_verified) !== 'true') throw errAuth_('Correo no verificado');
  if (!email.endsWith('@' + DOMINIO)) throw errAuth_('Solo cuentas @' + DOMINIO);
  const resto = Number(info.exp) - Math.floor(Date.now() / 1000);
  if (resto <= 0) throw errAuth_('Sesión caducada');
  cache.put(clave, email, Math.min(resto, 600));
  return email;
}
function errAuth_(m) { const e = new Error(m); e.auth = true; return e; }

// ======================= TRABAJO Y OBRAS (hoja Mediciones Tabian) =======================
function hojaMed_() { return SpreadsheetApp.openById(HOJA_MED_ID); }
function hojaDeRango_(ss, rango) {
  const m = String(rango).match(/^(\w+)!/);
  if (!m || !ss.getSheetByName(m[1])) throw new Error('Rango no permitido: ' + rango);
  return m[1];
}
function trabajo_(accion, d, usuario) {
  switch (accion) {
    case 'yo':
      return { email: usuario, admin: ADMINS.indexOf(usuario) >= 0 };

    case 'get_values': {
      const ss = hojaMed_();
      hojaDeRango_(ss, d.range);
      const vals = ss.getRange(d.range).getDisplayValues();
      // quitar filas vacías del final, como hace la API de Sheets
      while (vals.length && vals[vals.length - 1].every(v => v === '')) vals.pop();
      return { values: vals.map(fila => { const f = fila.slice(); while (f.length && f[f.length - 1] === '') f.pop(); return f; }) };
    }

    case 'update_values': {
      const ss = hojaMed_();
      hojaDeRango_(ss, d.range);
      return conBloqueo_(() => {
        const rango = ss.getRange(d.range);
        const vals = d.values.map(f => f.map(v => (v === null || v === undefined) ? '' : v));
        rango.offset(0, 0, vals.length, vals[0].length).setValues(vals);
        SpreadsheetApp.flush();
        return { status: 'success' };
      });
    }

    case 'borrar_fila': {
      const ss = hojaMed_();
      if (!ss.getSheetByName(d.hoja)) throw new Error('Hoja no permitida');
      return conBloqueo_(() => {
        const sh = ss.getSheetByName(d.hoja);
        const ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === String(d.id)) { sh.deleteRow(i + 2); return { borrada: true }; }
        }
        return { borrada: false };
      });
    }

    case 'guardar_pdf': {
      if (CARPETAS_PERMITIDAS.indexOf(d.carpeta) < 0) throw new Error('Carpeta no permitida');
      const blob = Utilities.newBlob(Utilities.base64Decode(d.base64), 'application/pdf', d.nombre);
      const f = DriveApp.getFolderById(d.carpeta).createFile(blob);
      return { id: f.getId(), url: f.getUrl() };
    }
  }
  throw new Error('Acción desconocida: ' + accion);
}

// ======================= ADMINISTRACIÓN (hoja Administración Tabian) =======================
// ---------- hoja ----------
function hoja_(clave) {
  const sh = SpreadsheetApp.openById(HOJA_ADM_ID).getSheetByName(PESTANAS[clave]);
  if (!sh) throw new Error('No existe la pestaña ' + PESTANAS[clave]);
  return sh;
}
function leerPestana_(clave) {
  const sh = hoja_(clave);
  const vals = sh.getDataRange().getDisplayValues();
  const raw = sh.getDataRange().getValues();
  if (vals.length < 2) return [];
  const cab = vals[0].map(String);
  const filas = [];
  for (let i = 1; i < vals.length; i++) {
    if (!String(vals[i][0]).trim()) continue;
    const o = {};
    cab.forEach((c, j) => { if (c) o[c] = (c === 'importe') ? Number(raw[i][j]) || 0
        : NUMEROS[c] ? (raw[i][j] === '' ? '' : Number(raw[i][j]) || 0) : vals[i][j]; });
    filas.push(o);
  }
  return filas;
}
// Cambia campos de la fila cuyo id coincida. Devuelve true si la encuentra.
function actualizarFila_(clave, id, cambios) {
  const sh = hoja_(clave);
  const vals = sh.getDataRange().getValues();
  const cab = vals[0].map(String);
  for (let i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) !== String(id)) continue;
    Object.keys(cambios).forEach(k => {
      const j = cab.indexOf(k);
      if (j < 0) throw new Error('Columna desconocida: ' + k);
      sh.getRange(i + 1, j + 1).setValue(cambios[k] == null ? '' : cambios[k]);
    });
    SpreadsheetApp.flush();
    return true;
  }
  return false;
}
function conBloqueo_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function hoyISO_() { return Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd'); }
function fechaValida_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }

function administracion_(accion, d, usuario) {
  switch (accion) {
    // Todo lo de la hoja de una vez
    case 'datos': {
      const out = {};
      Object.keys(PESTANAS).forEach(k => { out[k] = leerPestana_(k); });
      return out;
    }

    // ---- en directo con la cuenta administracion@tabian.es ----
    case 'borradores':
      return GmailApp.getDrafts().slice(0, 30).map(dr => {
        const m = dr.getMessage();
        const para = m.getTo() || '';
        const asunto = m.getSubject() || '';
        return { id: dr.getId(), para: para || '(sin destinatario)', asunto: asunto || '(sin asunto)',
          fecha: m.getDate().toISOString(), vacio: !asunto && !para,
          enlace: 'https://mail.google.com/mail/?authuser=' + CUENTA + '#drafts?compose=' + m.getId() };
      });

    case 'entrada':
      return GmailApp.search('in:inbox -category:promotions -category:social -from:payments-noreply@google.com newer_than:14d', 0, 25)
        .map(th => {
          const ms = th.getMessages(), m = ms[ms.length - 1];
          return { id: th.getId(), de: m.getFrom(), asunto: th.getFirstMessageSubject() || '(sin asunto)',
            fecha: th.getLastMessageDate().toISOString(), noLeido: th.isUnread(),
            enlace: 'https://mail.google.com/mail/?authuser=' + CUENTA + '#all/' + th.getId() };
        });

    case 'drive': {
      const res = [];
      const recorrer = (carpeta, ruta, nivel) => {
        const fs = carpeta.getFiles();
        while (fs.hasNext()) {
          const f = fs.next();
          res.push({ id: f.getId(), titulo: f.getName(), carpeta: ruta, subido: f.getDateCreated().toISOString(), enlace: f.getUrl() });
        }
        if (nivel >= 3) return;
        const cs = carpeta.getFolders();
        while (cs.hasNext()) { const c = cs.next(); recorrer(c, ruta ? ruta + ' / ' + c.getName() : c.getName(), nivel + 1); }
      };
      recorrer(DriveApp.getFolderById(CARPETA_DOCUMENTACION), '', 0);
      res.sort((a, b) => b.subido.localeCompare(a.subido));
      return res.slice(0, 30);
    }

    // ---- cambios que hace Antonio desde la app ----
    case 'cobrar': {
      if (!fechaValida_(d.fecha)) throw new Error('Pon la fecha en la que te han pagado');
      const cambios = { estado: 'cobrada', cobrada_el: d.fecha };
      if (d.archivo && d.archivo.base64) {
        if (!TIPOS_ARCHIVO[d.archivo.tipo]) throw new Error('Ese tipo de archivo no vale. Sube un PDF o una foto JPG o PNG.');
        const bytes = Utilities.base64Decode(d.archivo.base64);
        if (bytes.length > MAX_COMPROBANTE) throw new Error('El archivo pesa demasiado (máximo 10 MB).');
        const fac = leerPestana_('facturas').filter(f => String(f.id) === String(d.id))[0];
        if (!fac) throw new Error('No encuentro esa factura');
        const ext = (String(d.archivo.nombre || '').split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
        const nombre = 'Cobro factura ' + fac.numero + ' - ' + fac.cliente + ' - ' + d.fecha + '.' + ext;
        const f = DriveApp.getFolderById(CARPETA_COMPROBANTES).createFile(Utilities.newBlob(bytes, d.archivo.tipo, nombre));
        cambios.comprobante_url = f.getUrl();
        cambios.comprobante_nombre = nombre;
      }
      return conBloqueo_(() => {
        if (!actualizarFila_('facturas', d.id, cambios)) throw new Error('No encuentro esa factura');
        return { ok: true, comprobante_url: cambios.comprobante_url || '' };
      });
    }

    // ---- Factura de compra subida desde la app (ya pagada). Claude la lee y la clasifica en su revisión ----
    case 'subir_compra': {
      const a = d.archivo || {};
      if (!a.base64) throw new Error('Elige la foto o el PDF de la factura');
      const ext = TIPOS_ARCHIVO[a.tipo];
      if (!ext) throw new Error('Ese tipo de archivo no vale. Sube un PDF o una foto.');
      const bytes = Utilities.base64Decode(a.base64);
      if (bytes.length > MAX_COMPROBANTE) throw new Error('El archivo pesa demasiado (máximo 10 MB).');
      let nota = String(d.nota || '').trim().slice(0, 500);
      if (/^[=+\-@]/.test(nota)) nota = "'" + nota;
      const ahora = new Date();
      const id = 'c-' + Utilities.formatDate(ahora, 'Europe/Madrid', 'yyyyMMdd-HHmmss');
      const nombre = Utilities.formatDate(ahora, 'Europe/Madrid', 'yyyy-MM-dd HHmmss') + ' · subida app.' + ext;
      const f = DriveApp.getFolderById(CARPETA_POR_CLASIFICAR).createFile(Utilities.newBlob(bytes, a.tipo, nombre));
      const fila = { id: id, subida_el: ahora.toISOString(), origen: 'app', nota: nota,
        archivo_url: f.getUrl(), archivo_nombre: nombre, estado: 'por revisar' };
      conBloqueo_(() => {
        const sh = hoja_('compras');
        const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
        sh.appendRow(cab.map(c => fila[c] == null ? '' : fila[c]));
      });
      return fila;
    }

    case 'deshacer_cobro':
      // El comprobante se queda en Drive; solo se quita el enlace de la hoja
      return conBloqueo_(() => {
        if (!actualizarFila_('facturas', d.id, { estado: 'pendiente', cobrada_el: '', comprobante_url: '', comprobante_nombre: '' }))
          throw new Error('No encuentro esa factura');
        return { ok: true };
      });

    // ---- bandeja HOY ----
    case 'hecho':
      return conBloqueo_(() => {
        if (!actualizarFila_('temas', d.id, { turno: 'cerrado', aplazado: '' })) throw new Error('No encuentro ese tema');
        return { ok: true };
      });

    case 'aplazar':
      if (!fechaValida_(d.hasta)) throw new Error('Fecha no válida');
      return conBloqueo_(() => {
        if (!actualizarFila_('temas', d.id, { aplazado: d.hasta })) throw new Error('No encuentro ese tema');
        return { ok: true };
      });

    // ---- "Dile a Claude": se guarda y Claude lo atiende en su siguiente revisión ----
    case 'mensaje': {
      let texto = String(d.texto || '').trim();
      if (/^[=+\-@]/.test(texto)) texto = "'" + texto; // que la hoja no lo tome como fórmula
      if (!texto) throw new Error('Escribe algo');
      if (texto.length > 2000) throw new Error('Mensaje demasiado largo');
      const id = 'm-' + Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyyMMdd-HHmmss');
      const fecha = new Date().toISOString();
      conBloqueo_(() => hoja_('mensajes').appendRow([id, fecha, texto, 'recibido', '', '']));
      return { id: id, fecha: fecha, texto: String(d.texto || '').trim(), estado: 'recibido', respuesta: '' };
    }

    // Quitar una fila (temas, facturas, captación o documentación). Se guarda una copia en la pestaña "Papelera".
    case 'quitar': {
      const QUITABLES = ['temas', 'facturas', 'prospectos', 'checklist', 'compras'];
      if (QUITABLES.indexOf(d.pestana) < 0) throw new Error('No se puede quitar de ahí');
      const n = Math.max(0, parseInt(d.n, 10) || 0); // si hay repetidas con el mismo id, cuál de ellas (0 = la primera)
      return conBloqueo_(() => {
        const sh = hoja_(d.pestana);
        const vals = sh.getDataRange().getDisplayValues();
        const cab = vals[0].map(String);
        let vistas = 0;
        for (let i = 1; i < vals.length; i++) {
          if (String(vals[i][0]) !== String(d.id)) continue;
          if (vistas++ < n) continue;
          const fila = {}; cab.forEach((c, j) => { if (c) fila[c] = vals[i][j]; });
          const ss = SpreadsheetApp.openById(HOJA_ADM_ID);
          const pap = ss.getSheetByName('Papelera') || (function () {
            const p = ss.insertSheet('Papelera'); p.appendRow(['quitado_el', 'pestana', 'id', 'datos']); p.setFrozenRows(1); return p; })();
          pap.appendRow([new Date().toISOString(), PESTANAS[d.pestana], String(d.id), JSON.stringify(fila)]);
          sh.deleteRow(i + 1);
          SpreadsheetApp.flush();
          return { ok: true };
        }
        throw new Error('No lo encuentro (puede que ya estuviera quitado). Pulsa Actualizar.');
      });
    }

    case 'prospecto_estado': {
      if (ESTADOS_PROSPECTO.indexOf(d.estado) < 0) throw new Error('Estado no válido');
      const c = { estado: d.estado };
      if (d.estado === 'enviado') c.enviado_el = hoyISO_();
      if (d.estado === 'respondido') c.respondido_el = hoyISO_();
      return conBloqueo_(() => {
        if (!actualizarFila_('prospectos', d.id, c)) throw new Error('No encuentro esa empresa');
        return { ok: true };
      });
    }
  }
  throw new Error('Acción desconocida: ' + accion);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- se ejecutan a mano desde el editor ----------
// 1) Una vez, al instalar: crea la clave de las sesiones (no hace nada si ya existe)
function crearClave() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('CLAVE_SESION')) { Logger.log('La clave ya existe. No se ha cambiado.'); return; }
  props.setProperty('CLAVE_SESION', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Clave creada');
}
// Cierra TODAS las sesiones abiertas (todo el mundo tendrá que volver a entrar con Google)
function cambiarClave() {
  PropertiesService.getScriptProperties().setProperty('CLAVE_SESION', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Clave cambiada: todas las sesiones se han cerrado');
}
// 2) Una vez, al instalar: da los permisos (Gmail, Drive, hojas y conexiones externas)
function autorizar() {
  GmailApp.getDrafts();
  DriveApp.getFolderById(CARPETAS_PERMITIDAS[0]).getName();
  DriveApp.getFolderById(CARPETA_COMPROBANTES).getName();
  DriveApp.getFolderById(CARPETA_DOCUMENTACION).getName();
  DriveApp.getFolderById(CARPETA_POR_CLASIFICAR).getName();
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });
  Logger.log('Permisos OK · ' + hojaMed_().getName() + ' · ' + SpreadsheetApp.openById(HOJA_ADM_ID).getName());
}
