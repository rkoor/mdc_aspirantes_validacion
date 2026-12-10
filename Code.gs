/**
 * Validador de documentos de aspirantes · Maestría en Ciencia de Datos (CUCEA, UdeG)
 *
 * Script vinculado a la hoja de cálculo donde caen las respuestas del formulario.
 * Flujo:
 *   1. Validación automática (nivel 1): acceso a la carpeta, que cada archivo sea un PDF real,
 *      peso máximo, nombre que empieza con el código del documento, faltantes y duplicados.
 *   2. Revisión manual de cada documento (fechas, vigencia, legibilidad, etc.).
 *   3. Decisión del comité y aviso por correo al aspirante, solo cuando el comité lo decide.
 */

// ───────────────────────────── Configuración ─────────────────────────────

const CONFIG = {
  // Nombre de la hoja con las respuestas del formulario. Vacío = la hoja vinculada al formulario
  // (o, si no hay, la primera hoja que no sea de este sistema).
  HOJA_RESPUESTAS: '',
  HOJA_ASPIRANTES: 'Aspirantes',
  HOJA_DOCUMENTOS: 'Documentos',
  TAMANO_MAX_KB: 512,
  // Correo con el que los aspirantes comparten su carpeta (p. ej. mcd@cucea.udg.mx).
  // Vacío = la cuenta que ejecuta el script.
  CORREO_COORDINACION: '',
  NOMBRE_REMITENTE: 'Maestría en Ciencia de Datos · CUCEA',
  // Apps Script corta cada ejecución a los 6 minutos; paramos antes y se continúa en la siguiente.
  SEGUNDOS_MAX: 270,
};

const DOCUMENTOS = [
  { codigo: '1a', nombre: 'Solicitud de ingreso', revisar: 'Generada en RegistroPI; los datos coinciden con el aspirante.' },
  { codigo: '1b', nombre: 'Formato único de pago', revisar: 'Corresponde al aspirante y al ciclo vigente.' },
  { codigo: '1c', nombre: 'Comprobante de pago', revisar: 'Pago liquidado; referencia y monto coinciden con el formato (1b); fecha dentro del plazo.' },
  { codigo: '2', nombre: 'Acta de nacimiento', revisar: 'Completa y legible; el nombre coincide con la solicitud.' },
  { codigo: '3', nombre: 'CURP / Forma migratoria', revisar: 'CURP correcta; en extranjeros, forma migratoria vigente.' },
  { codigo: '4', nombre: 'Certificado total de estudios', revisar: 'Certificado total (no parcial); legalizado si es de otro estado. Prórroga: kárdex + comprobante de trámite en un PDF.' },
  { codigo: '5', nombre: 'Copia del título', revisar: 'Ambas caras; legalizado si es de otro estado. Prórroga: acta de titulación + comprobante de trámite en un PDF.' },
  { codigo: '6', nombre: 'Acreditación de inglés (B1 MCERL)', revisar: 'Nivel B1 o superior del MCERL; fecha de emisión no mayor a un año.' },
  { codigo: '7', nombre: 'Carta de exposición de motivos', revisar: 'Firmada y con fecha.' },
  { codigo: '8', nombre: 'CV personal', revisar: 'Actualizado.' },
  { codigo: '9', nombre: 'CVU Ciencia y Tecnología', revisar: 'PDF generado en la plataforma de SECIHTI, con número de CVU.' },
  { codigo: '10', nombre: 'EXANI III', revisar: 'Constancia de resultados; fecha dentro de la vigencia aceptada.' },
  { codigo: '11', nombre: 'Protocolo de investigación', revisar: 'Completo, con el formato solicitado.' },
  { codigo: '12a', nombre: 'Formato único de pago · Curso propedéutico', revisar: 'Corresponde al aspirante y al ciclo vigente.' },
  { codigo: '12b', nombre: 'Comprobante de pago · Curso propedéutico', revisar: 'Pago liquidado dentro del plazo.' },
];

const CODIGOS = new Set(DOCUMENTOS.map(d => d.codigo));

const MANUAL = { PENDIENTE: 'Pendiente', VALIDO: 'Válido', INVALIDO: 'Inválido', POR_VALIDAR: 'Por validar' };
const DECISION = { PENDIENTE: 'Pendiente', COMPLETA: 'Documentación completa', CORRECCIONES: 'Requiere correcciones' };
const CASOS_ESPECIALES = ['Extranjero', 'Otro estado (legalización)', 'Prórroga certificado', 'Prórroga título'];

const COLS_ASP = ['correo', 'nombre', 'carpeta_url', 'folder_id', 'acceso', 'estado_auto', 'resumen_auto',
  'validado_en', 'casos_especiales', 'decision', 'comentario_comite', 'notificado_en', 'notificado_por',
  'carpeta_manual', 'origen'];
const COLS_DOC = ['correo', 'codigo', 'documento', 'archivo', 'file_id', 'url', 'tamano_kb', 'modificado',
  'auto_estado', 'auto_detalle', 'manual_estado', 'manual_nota', 'revisado_por', 'revisado_en'];

// ───────────────────────────── Menú y dashboard ─────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('MCD')
    .addItem('Abrir dashboard', 'abrirDashboard')
    .addItem('Validar carpetas', 'validarDesdeMenu')
    .addSeparator()
    .addItem('Preparar hojas y revisar columnas', 'prepararHojas')
    .addItem('Validar automáticamente cada hora', 'instalarValidacionPeriodica')
    .addItem('Quitar validación automática', 'quitarValidacionPeriodica')
    .addToUi();
}

function abrirDashboard() {
  const html = HtmlService.createHtmlOutputFromFile('Dashboard').setWidth(1400).setHeight(860);
  SpreadsheetApp.getUi().showModalDialog(html, 'Revisión de documentos · MCD');
}

/** Para publicarlo como aplicación web (Implementar → Nueva implementación → Aplicación web). */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('Revisión de documentos · MCD')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function prepararHojas() {
  hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
  hoja_(CONFIG.HOJA_DOCUMENTOS, COLS_DOC);
  const h = hojaRespuestas_();
  const ui = SpreadsheetApp.getUi();
  if (!h) { ui.alert('No encontré la hoja de respuestas del formulario.'); return; }
  const enc = h.getLastColumn() ? h.getRange(1, 1, 1, h.getLastColumn()).getDisplayValues()[0] : [];
  const c = detectarColumnas_(enc);
  const nom = i => (i >= 0 ? '"' + enc[i] + '"' : '(no encontrada)');
  ui.alert('Hojas listas.\n\n' +
    'Hoja de respuestas: "' + h.getName() + '"\n' +
    'Columna de correo: ' + nom(c.correo) + '\n' +
    'Columna de carpeta: ' + nom(c.carpeta) + (c.carpeta < 0 ? ' — se buscará cualquier celda con un enlace de Drive' : '') + '\n' +
    'Columnas de nombre: ' + (c.nombres.length ? c.nombres.map(nom).join(', ') : '(no encontradas)') + '\n\n' +
    'Los aspirantes deben compartir su carpeta con: ' + correoCoordinacion_());
}

function validarDesdeMenu() {
  const r = validarCarpetas();
  SpreadsheetApp.getUi().alert(mensajeValidacion_(r));
}

function instalarValidacionPeriodica() {
  quitarDisparadores_();
  ScriptApp.newTrigger('validarCarpetasPeriodico').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('Listo: las carpetas se validarán automáticamente cada hora.');
}

function quitarValidacionPeriodica() {
  quitarDisparadores_();
  SpreadsheetApp.getUi().alert('Se quitó la validación automática.');
}

function validarCarpetasPeriodico() { validarCarpetas(); }

function quitarDisparadores_() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'validarCarpetasPeriodico')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function mensajeValidacion_(r) {
  return 'Se validaron ' + r.procesados + ' de ' + r.total + ' aspirantes.' +
    (r.restantes ? ' Faltan ' + r.restantes + ' por límite de tiempo: vuelve a validar para continuar.' : '');
}

// ───────────────────────────── API del dashboard ─────────────────────────────

function obtenerDatos() {
  const docs = agrupar_(leerTabla_(hoja_(CONFIG.HOJA_DOCUMENTOS, COLS_DOC), COLS_DOC), 'correo');
  const aspirantes = leerTabla_(hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP), COLS_ASP).map(a => {
    delete a._fila;
    a.docs = (docs[a.correo] || []).map(d => { delete d._fila; return d; });
    return a;
  });
  return {
    aspirantes,
    documentos: DOCUMENTOS,
    casosEspeciales: CASOS_ESPECIALES,
    decisiones: Object.values(DECISION),
    estadosManuales: Object.values(MANUAL),
    usuario: usuario_(),
    correoCoordinacion: correoCoordinacion_(),
    tamanoMaxKb: CONFIG.TAMANO_MAX_KB,
  };
}

/** Valida todas las carpetas (o solo la de un aspirante) y devuelve los datos actualizados. */
function validarYObtener(correo) {
  const resumen = validarCarpetas(correo || null);
  return { resumen: mensajeValidacion_(resumen), datos: obtenerDatos() };
}

function guardarRevisionManual(correo, codigo, fileId, estado, nota) {
  if (Object.values(MANUAL).indexOf(estado) < 0) throw new Error('Estado no válido: ' + estado);
  return conCandado_(() => {
    const h = hoja_(CONFIG.HOJA_DOCUMENTOS, COLS_DOC);
    const d = leerTabla_(h, COLS_DOC).find(x => x.correo === correo && x.codigo === codigo && x.file_id === fileId);
    if (!d) throw new Error('No encontré ese documento; vuelve a cargar el dashboard (puede que se haya revalidado).');
    const cambios = { manual_estado: estado, manual_nota: String(nota || '').trim(), revisado_por: usuario_(), revisado_en: ahora_() };
    escribirCeldas_(h, COLS_DOC, d._fila, cambios);
    return cambios;
  });
}

function guardarAspirante(correo, cambios) {
  return conCandado_(() => {
    const h = hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
    const a = leerTabla_(h, COLS_ASP).find(x => x.correo === correo);
    if (!a) throw new Error('No encontré al aspirante ' + correo + '.');
    const permitidos = {};
    if ('casos_especiales' in cambios) {
      permitidos.casos_especiales = (cambios.casos_especiales || []).filter(c => CASOS_ESPECIALES.indexOf(c) >= 0).join(', ');
    }
    if ('decision' in cambios) {
      if (Object.values(DECISION).indexOf(cambios.decision) < 0) throw new Error('Decisión no válida.');
      permitidos.decision = cambios.decision;
    }
    if ('comentario_comite' in cambios) permitidos.comentario_comite = String(cambios.comentario_comite || '').trim();
    escribirCeldas_(h, COLS_ASP, a._fila, permitidos);
    return permitidos;
  });
}

/**
 * Da de alta a un aspirante que no llenó el formulario (p. ej. mandó su carpeta por correo)
 * y valida su carpeta de inmediato.
 */
function agregarAspirante(datos) {
  const correo = String(datos && datos.correo || '').trim().toLowerCase();
  const nombre = String(datos && datos.nombre || '').trim();
  const carpeta = String(datos && datos.carpeta || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new Error('Escribe un correo válido.');
  if (!extraerFolderId_(carpeta)) throw new Error('El vínculo no es de una carpeta de Google Drive (debe contener /folders/...).');
  conCandado_(() => {
    const h = hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
    if (leerTabla_(h, COLS_ASP).some(x => x.correo === correo)) {
      throw new Error('Ya existe un aspirante con el correo ' + correo + '. Ábrelo y usa «Cambiar carpeta».');
    }
    const a = nuevoAspirante_(correo, 'Manual');
    Object.assign(a, { nombre, carpeta_url: carpeta, carpeta_manual: carpeta });
    h.appendRow(COLS_ASP.map(c => celda_(a[c])));
    h.getRange(h.getLastRow(), 1, 1, COLS_ASP.length).setNumberFormat('@');
  });
  return validarYObtener(correo);
}

/**
 * Cambia el vínculo de la carpeta de un aspirante y la vuelve a validar.
 * Vacío = volver a usar el vínculo del formulario.
 */
function cambiarCarpeta(correo, url) {
  const nueva = String(url || '').trim();
  if (nueva && !extraerFolderId_(nueva)) throw new Error('El vínculo no es de una carpeta de Google Drive (debe contener /folders/...).');
  conCandado_(() => {
    const h = hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
    const a = leerTabla_(h, COLS_ASP).find(x => x.correo === correo);
    if (!a) throw new Error('No encontré al aspirante ' + correo + '.');
    const delForm = nueva ? null : (leerRespuestas_().find(r => r.correo === correo) || {}).carpeta || '';
    escribirCeldas_(h, COLS_ASP, a._fila, { carpeta_manual: nueva, carpeta_url: nueva || delForm, validado_en: '' });
  });
  return validarYObtener(correo);
}

function vistaPreviaCorreo(correo) {
  const { aspirante, docs } = buscarAspirante_(correo);
  return construirCorreo_(aspirante, docs);
}

function enviarCorreo(correo, asunto, cuerpo) {
  const { aspirante } = buscarAspirante_(correo);
  if (!aspirante.decision || aspirante.decision === DECISION.PENDIENTE) {
    throw new Error('El comité aún no ha registrado una decisión para este aspirante.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new Error('El correo del aspirante no es válido: ' + correo);
  if (!String(asunto || '').trim() || !String(cuerpo || '').trim()) throw new Error('El asunto y el mensaje no pueden ir vacíos.');
  MailApp.sendEmail({ to: correo, subject: asunto, body: cuerpo, name: CONFIG.NOMBRE_REMITENTE, replyTo: correoCoordinacion_() });
  return conCandado_(() => {
    const h = hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
    const a = leerTabla_(h, COLS_ASP).find(x => x.correo === correo);
    const cambios = { notificado_en: ahora_(), notificado_por: usuario_() };
    escribirCeldas_(h, COLS_ASP, a._fila, cambios);
    cambios.cuotaRestante = MailApp.getRemainingDailyQuota();
    return cambios;
  });
}

// ───────────────────────────── Validación automática ─────────────────────────────

function validarCarpetas(correoUnico) {
  return conCandado_(() => {
    const inicio = Date.now();
    const hA = hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP);
    const hD = hoja_(CONFIG.HOJA_DOCUMENTOS, COLS_DOC);

    // Los aspirantes ya registrados conservan su revisión; las respuestas nuevas se agregan al final.
    const aspirantes = {};
    leerTabla_(hA, COLS_ASP).forEach(a => { delete a._fila; aspirantes[a.correo] = a; });
    const docsPorCorreo = agrupar_(leerTabla_(hD, COLS_DOC).map(d => { delete d._fila; return d; }), 'correo');

    leerRespuestas_().forEach(r => {
      const a = aspirantes[r.correo] || nuevoAspirante_(r.correo, 'Formulario');
      if (a.origen !== 'Formulario') a.origen = a.origen ? 'Manual + formulario' : 'Formulario';
      // Un vínculo corregido a mano en el dashboard tiene prioridad sobre el del formulario.
      const carpeta = a.carpeta_manual || r.carpeta;
      if (a.carpeta_url !== carpeta) { a.carpeta_url = carpeta; a.validado_en = ''; }
      if (r.nombre) a.nombre = r.nombre;
      aspirantes[r.correo] = a;
    });

    let cola = Object.values(aspirantes);
    if (correoUnico) cola = cola.filter(a => a.correo === correoUnico);
    cola.sort((x, y) => (x.validado_en || '').localeCompare(y.validado_en || '')); // nunca validados primero

    let procesados = 0;
    for (const a of cola) {
      if (Date.now() - inicio > CONFIG.SEGUNDOS_MAX * 1000) break;
      const r = validarAspirante_(a);
      Object.assign(a, r.aspirante);
      if (r.docs) docsPorCorreo[a.correo] = fusionarDocs_(docsPorCorreo[a.correo] || [], r.docs, a.correo);
      procesados++;
    }

    const lista = Object.values(aspirantes);
    escribirTabla_(hA, COLS_ASP, lista);
    escribirTabla_(hD, COLS_DOC, lista.reduce((acc, a) => acc.concat(docsPorCorreo[a.correo] || []), []));
    return { procesados, restantes: cola.length - procesados, total: lista.length };
  });
}

function nuevoAspirante_(correo, origen) {
  const a = {};
  COLS_ASP.forEach(c => { a[c] = ''; });
  a.correo = correo;
  a.decision = DECISION.PENDIENTE;
  a.origen = origen || '';
  return a;
}

/** Revisa la carpeta de un aspirante. docs = null significa "no se pudo leer; conservar lo anterior". */
function validarAspirante_(a) {
  const base = { validado_en: ahora_(), folder_id: '', resumen_auto: '' };
  if (!a.carpeta_url) return { aspirante: Object.assign(base, { acceso: 'Sin carpeta', estado_auto: 'Con errores', resumen_auto: 'No compartió el vínculo de su carpeta' }), docs: null };
  const id = extraerFolderId_(a.carpeta_url);
  if (!id) return { aspirante: Object.assign(base, { acceso: 'Enlace no válido', estado_auto: 'Con errores', resumen_auto: 'El vínculo no es de una carpeta de Google Drive' }), docs: null };
  base.folder_id = id;

  let carpeta;
  try {
    carpeta = DriveApp.getFolderById(id);
    if (carpeta.isTrashed()) throw new Error('en papelera');
  } catch (e) {
    return { aspirante: Object.assign(base, { acceso: 'Sin acceso', estado_auto: 'Con errores', resumen_auto: 'No se puede abrir la carpeta: no está compartida con ' + correoCoordinacion_() + ' o fue eliminada' }), docs: null };
  }

  const porCodigo = {};
  const extras = [];
  const it = carpeta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    const p = parsearCodigo_(f.getName());
    const reg = Object.assign({ archivo: f.getName(), file_id: f.getId(), url: f.getUrl(), modificado: f.getLastUpdated().toISOString() }, revisarArchivo_(f));
    if (p.codigo) (porCodigo[p.codigo] = porCodigo[p.codigo] || []).push(reg);
    else extras.push(Object.assign(reg, { pista: p.crudo }));
  }
  const docs = armarDocs_(porCodigo, extras);
  const tieneSubcarpetas = carpeta.getFolders().hasNext();
  return { aspirante: Object.assign(base, { acceso: 'OK' }, resumir_(docs, tieneSubcarpetas)), docs };
}

function armarDocs_(porCodigo, extras) {
  const docs = [];
  DOCUMENTOS.forEach(def => {
    const lista = porCodigo[def.codigo] || [];
    if (!lista.length) {
      docs.push({ codigo: def.codigo, documento: def.nombre, archivo: '', file_id: '', url: '', tamano_kb: '', modificado: '',
        auto_estado: 'Falta', auto_detalle: 'No hay ningún archivo cuyo nombre empiece con "' + def.codigo + '"' });
      return;
    }
    lista.forEach(reg => {
      const avisos = reg.avisos.slice();
      if (lista.length > 1) avisos.push('Hay ' + lista.length + ' archivos con el código ' + def.codigo);
      docs.push({ codigo: def.codigo, documento: def.nombre, archivo: reg.archivo, file_id: reg.file_id, url: reg.url,
        tamano_kb: reg.kb, modificado: reg.modificado,
        auto_estado: reg.problemas.length ? 'Error' : (avisos.length ? 'Observación' : 'OK'),
        auto_detalle: reg.problemas.concat(avisos).join('; ') });
    });
  });
  extras.forEach(reg => {
    const pista = reg.pista ? ' ("' + reg.pista + '" no es un código de la lista' +
      (/^(1|12)$/.test(reg.pista) ? '; ¿quiso decir ' + reg.pista + 'a o ' + reg.pista + 'b?' : '') + ')' : '';
    docs.push({ codigo: '?', documento: 'Archivo no reconocido', archivo: reg.archivo, file_id: reg.file_id, url: reg.url,
      tamano_kb: reg.kb, modificado: reg.modificado, auto_estado: 'Observación',
      auto_detalle: 'El nombre no empieza con un código de documento' + pista });
  });
  return docs;
}

function resumir_(docs, tieneSubcarpetas) {
  const n = estado => docs.filter(d => d.auto_estado === estado).length;
  const faltan = n('Falta'), errores = n('Error'), obs = n('Observación');
  const partes = [];
  if (faltan) partes.push(faltan + (faltan === 1 ? ' faltante' : ' faltantes'));
  if (errores) partes.push(errores + (errores === 1 ? ' con error' : ' con errores'));
  if (obs) partes.push(obs + (obs === 1 ? ' observación' : ' observaciones'));
  if (tieneSubcarpetas) partes.push('tiene subcarpetas (no se revisan)');
  return {
    estado_auto: faltan || errores ? 'Con errores' : (obs || tieneSubcarpetas ? 'Con observaciones' : 'OK'),
    resumen_auto: partes.length ? partes.join(', ') : 'Todos los documentos cumplen el formato',
  };
}

/** Revisión de forma de un archivo: tipo, peso y contenido PDF. */
function revisarArchivo_(f) {
  const problemas = [];
  const avisos = [];
  const mime = f.getMimeType();
  const bytes = f.getSize();
  const kb = Math.round(bytes / 102.4) / 10;

  if (mime.indexOf('application/vnd.google-apps') === 0) {
    problemas.push('Es un archivo de Google (Documento, Hoja o acceso directo), no un PDF');
    return { problemas, avisos, kb };
  }
  if (mime !== 'application/pdf') problemas.push('No es PDF (tipo: ' + mime + ')');
  if (bytes === 0) problemas.push('El archivo está vacío');
  if (bytes > CONFIG.TAMANO_MAX_KB * 1024) problemas.push('Pesa ' + kb + ' KB; el máximo es ' + CONFIG.TAMANO_MAX_KB + ' KB');
  if (!/\.pdf$/i.test(f.getName())) avisos.push('El nombre no termina en .pdf');

  if (bytes > 0 && bytes <= 15 * 1024 * 1024) {
    const r = inspeccionarPdfCache_(f);
    if (!r.esPdf) { if (mime === 'application/pdf') problemas.push('El contenido no es un PDF válido'); }
    else {
      if (r.cifrado) avisos.push('PDF protegido o cifrado: verificar que se pueda abrir e imprimir');
      if (!r.completo) avisos.push('El PDF podría estar incompleto o dañado');
    }
  }
  return { problemas, avisos, kb };
}

function inspeccionarPdfCache_(f) {
  const cache = CacheService.getScriptCache();
  const clave = 'pdf:' + f.getId() + ':' + f.getLastUpdated().getTime();
  const guardado = cache.get(clave);
  if (guardado) return JSON.parse(guardado);
  const r = inspeccionarPdf_(f.getBlob().getDataAsString('ISO-8859-1'));
  cache.put(clave, JSON.stringify(r), 21600);
  return r;
}

function inspeccionarPdf_(contenido) {
  return {
    esPdf: contenido.slice(0, 1024).indexOf('%PDF-') >= 0,
    cifrado: /\/Encrypt\b/.test(contenido),
    completo: contenido.slice(-2048).indexOf('%%EOF') >= 0,
  };
}

/** Conserva la revisión manual si el archivo es el mismo; si cambió, vuelve a "Pendiente". */
function fusionarDocs_(previos, nuevos, correo) {
  const porArchivo = {};
  const porCodigo = {};
  previos.forEach(p => {
    if (p.file_id) porArchivo[p.codigo + '|' + p.file_id] = p;
    (porCodigo[p.codigo] = porCodigo[p.codigo] || []).push(p);
  });
  return nuevos.map(n => {
    const d = Object.assign({ correo, manual_estado: '', manual_nota: '', revisado_por: '', revisado_en: '' }, n);
    if (!n.file_id || n.codigo === '?') return d; // faltantes y archivos sin código no se revisan a mano
    const igual = porArchivo[n.codigo + '|' + n.file_id];
    if (igual && igual.modificado === n.modificado && igual.manual_estado) {
      ['manual_estado', 'manual_nota', 'revisado_por', 'revisado_en'].forEach(k => { d[k] = igual[k]; });
      return d;
    }
    d.manual_estado = MANUAL.PENDIENTE;
    const antes = igual || (porCodigo[n.codigo] || []).find(p => p.manual_estado && p.manual_estado !== MANUAL.PENDIENTE);
    if (antes && antes.manual_estado && antes.manual_estado !== MANUAL.PENDIENTE) {
      d.manual_nota = 'Archivo nuevo o modificado. Revisión anterior: ' + antes.manual_estado + (antes.manual_nota ? ' – ' + antes.manual_nota : '');
    }
    return d;
  });
}

// ───────────────────────────── Correo al aspirante ─────────────────────────────

function construirCorreo_(a, docs) {
  const sinPunto = s => String(s || '').replace(/[.\s]+$/, '');
  const lineas = [];
  if (a.acceso && a.acceso !== 'OK') {
    lineas.push('- No pudimos abrir tu carpeta de Google Drive. Verifica que el vínculo sea correcto y que la carpeta esté compartida con ' + correoCoordinacion_() + '.');
  } else {
    DOCUMENTOS.forEach(def => {
      const propios = docs.filter(d => d.codigo === def.codigo);
      const etiqueta = def.codigo + '. ' + def.nombre;
      if (!propios.some(d => d.file_id)) {
        lineas.push('- ' + etiqueta + ': no lo encontramos en tu carpeta (el nombre del archivo debe empezar con "' + def.codigo + '").');
        return;
      }
      propios.forEach(d => {
        if (d.manual_estado === MANUAL.INVALIDO) lineas.push('- ' + etiqueta + ': ' + (sinPunto(d.manual_nota) || 'el documento no es válido') + '.');
        else if (d.auto_estado === 'Error' && d.manual_estado !== MANUAL.VALIDO) lineas.push('- ' + etiqueta + ': ' + sinPunto(d.auto_detalle) + '.');
      });
    });
    docs.filter(d => d.codigo === '?').forEach(d => {
      lineas.push('- Archivo "' + d.archivo + '": el nombre no empieza con el número de un documento de la lista.');
    });
  }

  const nombre = (a.nombre || '').trim() || 'aspirante';
  let cuerpo = 'Hola, ' + nombre + ':\n\n';
  let asunto;
  if (a.decision === DECISION.COMPLETA) {
    asunto = 'MCD · Tu documentación está completa';
    cuerpo += 'El comité revisó los documentos de tu carpeta y tu documentación está completa. No necesitas hacer cambios.\n';
  } else {
    asunto = 'MCD · Correcciones en tu documentación';
    cuerpo += 'El comité revisó los documentos de tu carpeta. Para continuar con tu proceso, necesitas atender lo siguiente:\n\n' +
      (lineas.length ? lineas.join('\n') : '- (Ver comentarios del comité)') + '\n\n' +
      'Recuerda: cada documento debe estar en PDF, pesar como máximo ' + CONFIG.TAMANO_MAX_KB + ' KB y su nombre debe empezar con su número (por ejemplo, "1a Solicitud de ingreso.pdf"). ' +
      'Sube las correcciones a la misma carpeta.\n';
  }
  if ((a.comentario_comite || '').trim()) cuerpo += '\nComentarios del comité:\n' + a.comentario_comite.trim() + '\n';
  cuerpo += '\nSaludos,\n' + CONFIG.NOMBRE_REMITENTE;
  return { para: a.correo, asunto, cuerpo };
}

// ───────────────────────────── Lectura del formulario ─────────────────────────────

function hojaRespuestas_() {
  const ss = libro_();
  if (CONFIG.HOJA_RESPUESTAS) return ss.getSheetByName(CONFIG.HOJA_RESPUESTAS);
  const propias = [CONFIG.HOJA_ASPIRANTES, CONFIG.HOJA_DOCUMENTOS];
  const candidatas = ss.getSheets().filter(h => propias.indexOf(h.getName()) < 0);
  return candidatas.find(h => { try { return !!h.getFormUrl(); } catch (e) { return false; } }) || candidatas[0] || null;
}

function normalizar_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function detectarColumnas_(encabezados) {
  const enc = encabezados.map(normalizar_);
  const carpeta = enc.findIndex(h => /carpeta|drive|vinculo|enlace|link/.test(h));
  const correo = enc.findIndex((h, i) => i !== carpeta && /correo|e-?mail/.test(h));
  const nombres = enc.map((h, i) => (i !== carpeta && i !== correo && /nombre|apellido/.test(h) ? i : -1)).filter(i => i >= 0);
  return { correo, carpeta, nombres };
}

function leerRespuestas_() {
  const h = hojaRespuestas_();
  if (!h) throw new Error('No encontré la hoja de respuestas del formulario.');
  const datos = h.getDataRange().getDisplayValues();
  if (datos.length < 2) return [];
  const c = detectarColumnas_(datos[0]);
  const porCorreo = {};
  for (let r = 1; r < datos.length; r++) {
    const fila = datos[r];
    if (fila.every(v => !String(v).trim())) continue;
    const correo = (c.correo >= 0 ? fila[c.correo] : '').trim().toLowerCase() || ('sin-correo-fila-' + (r + 1));
    let carpeta = c.carpeta >= 0 ? fila[c.carpeta].trim() : '';
    if (!/drive\.google\.com/.test(carpeta)) {
      const otra = fila.find(v => /drive\.google\.com/.test(v));
      if (otra) carpeta = otra.trim();
    }
    const nombre = c.nombres.map(i => fila[i]).join(' ').replace(/\s+/g, ' ').trim();
    porCorreo[correo] = { correo, nombre, carpeta }; // si respondió dos veces, gana la última respuesta
  }
  return Object.values(porCorreo);
}

function extraerFolderId_(url) {
  const s = String(url || '').trim();
  const m = s.match(/\/folders\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/) || s.match(/^([\w-]{25,})$/);
  return m ? m[1] : null;
}

/** "1a Solicitud.pdf" → 1a, "10_EXANI.pdf" → 10, "2acta.pdf" → 2, "1 Solicitud.pdf" → no reconocido. */
function parsearCodigo_(nombre) {
  const m = String(nombre || '').trim().match(/^0*(\d{1,2})([a-z])?/i);
  if (!m) return { codigo: null, crudo: '' };
  const num = m[1];
  const letra = (m[2] || '').toLowerCase();
  if (letra && CODIGOS.has(num + letra)) return { codigo: num + letra, crudo: num + letra };
  if (CODIGOS.has(num)) return { codigo: num, crudo: num };
  return { codigo: null, crudo: num + (letra === 'a' || letra === 'b' ? letra : '') };
}

// ───────────────────────────── Utilidades de hojas ─────────────────────────────

function libro_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Este script debe estar vinculado a la hoja de respuestas (Extensiones → Apps Script).');
  return ss;
}

function hoja_(nombre, cols) {
  const ss = libro_();
  let h = ss.getSheetByName(nombre);
  if (!h) {
    h = ss.insertSheet(nombre);
    h.getRange(1, 1, h.getMaxRows(), cols.length).setNumberFormat('@'); // todo como texto
    h.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    h.setFrozenRows(1);
    return h;
  }
  const enc = h.getRange(1, 1, 1, cols.length).getDisplayValues()[0];
  // Versiones nuevas agregan columnas al final: se completan sin tocar los datos.
  const faltantes = enc.map((e, i) => (e ? null : i)).filter(i => i !== null);
  if (faltantes.length && faltantes[0] > 0 && enc.slice(0, faltantes[0]).join('|') === cols.slice(0, faltantes[0]).join('|')) {
    h.getRange(1, faltantes[0] + 1, 1, cols.length - faltantes[0]).setValues([cols.slice(faltantes[0])]).setFontWeight('bold');
    h.getRange(1, faltantes[0] + 1, h.getMaxRows(), cols.length - faltantes[0]).setNumberFormat('@');
    return h;
  }
  if (enc.join('|') !== cols.join('|')) {
    throw new Error('Los encabezados de la hoja "' + nombre + '" no coinciden con los esperados. No muevas ni renombres sus columnas.');
  }
  return h;
}

function leerTabla_(h, cols) {
  const n = h.getLastRow();
  if (n < 2) return [];
  return h.getRange(2, 1, n - 1, cols.length).getDisplayValues()
    .map((f, i) => { const o = { _fila: i + 2 }; cols.forEach((c, j) => { o[c] = f[j]; }); return o; })
    .filter(o => o.correo);
}

function escribirTabla_(h, cols, filas) {
  const n = h.getLastRow();
  if (n > 1) h.getRange(2, 1, n - 1, cols.length).clearContent();
  if (!filas.length) return;
  const rango = h.getRange(2, 1, filas.length, cols.length);
  rango.setNumberFormat('@');
  rango.setValues(filas.map(o => cols.map(c => celda_(o[c]))));
}

function escribirCeldas_(h, cols, fila, cambios) {
  Object.keys(cambios).forEach(k => {
    const j = cols.indexOf(k);
    if (j >= 0) h.getRange(fila, j + 1).setValue(celda_(cambios[k]));
  });
}

/** Evita que un nombre de archivo o una nota se interprete como fórmula. */
function celda_(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function agrupar_(filas, clave) {
  const g = {};
  filas.forEach(f => { (g[f[clave]] = g[f[clave]] || []).push(f); });
  return g;
}

function buscarAspirante_(correo) {
  const a = leerTabla_(hoja_(CONFIG.HOJA_ASPIRANTES, COLS_ASP), COLS_ASP).find(x => x.correo === correo);
  if (!a) throw new Error('No encontré al aspirante ' + correo + '.');
  const docs = leerTabla_(hoja_(CONFIG.HOJA_DOCUMENTOS, COLS_DOC), COLS_DOC).filter(d => d.correo === correo);
  return { aspirante: a, docs };
}

function conCandado_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Hay otra operación en curso. Intenta de nuevo en un momento.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function ahora_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
}

function usuario_() {
  return Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || '';
}

function correoCoordinacion_() {
  return CONFIG.CORREO_COORDINACION || Session.getEffectiveUser().getEmail();
}
