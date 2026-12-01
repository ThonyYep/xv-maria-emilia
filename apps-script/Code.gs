/**
 * Galería XV María Emilia — backend en Google Apps Script.
 * Guarda las fotos en una carpeta de Google Drive y las sirve a la web.
 *
 * 1. Ejecuta la función `setup` una vez (crea la carpeta y pide permisos).
 * 2. Implementar → Nueva implementación → Aplicación web
 *    Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario
 * 3. Copia la URL que termina en /exec y pásala a la web (galeria/config.js).
 */

const FOLDER_NAME = 'XV María Emilia · Fotos de invitados';
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB por foto

function setup() {
  const folder = getFolder_();
  Logger.log('Carpeta lista: ' + folder.getUrl());
}

function getFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* se recrea abajo */ }
  }
  const folder = DriveApp.createFolder(FOLDER_NAME);
  folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

/** GET → lista de fotos (más recientes primero) */
function doGet() {
  const files = getFolder_().getFiles();
  const photos = [];
  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed() || f.getMimeType().indexOf('image/') !== 0) continue;
    photos.push({
      id: f.getId(),
      created: f.getDateCreated().getTime(),
      author: f.getDescription() || '',
    });
  }
  photos.sort((a, b) => b.created - a.created);
  return json_({ ok: true, photos: photos });
}

/** POST {data: base64, mime, name, author} → guarda la foto */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const mime = String(body.mime || 'image/jpeg');
    if (mime.indexOf('image/') !== 0) throw new Error('Solo se permiten imágenes');

    const bytes = Utilities.base64Decode(body.data);
    if (bytes.length > MAX_BYTES) throw new Error('La foto es demasiado grande');

    const author = String(body.author || '').replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 40).trim();
    const stamp = Utilities.formatDate(new Date(), 'America/Guayaquil', 'yyyy-MM-dd HH.mm.ss');
    const ext = mime.split('/')[1].replace('jpeg', 'jpg').slice(0, 5);
    const name = stamp + (author ? ' · ' + author : '') + '.' + ext;

    const file = getFolder_().createFile(Utilities.newBlob(bytes, mime, name));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    if (author) file.setDescription(author);

    return json_({ ok: true, id: file.getId() });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
