# Validador de documentos · aspirantes MCD

Herramienta en Google Apps Script que revisa las carpetas de Drive de los aspirantes y ofrece un dashboard para la revisión manual y la decisión del comité.

## Cómo funciona

1. **Validación automática (nivel 1).** Por cada respuesta del formulario, el script abre la carpeta del aspirante y revisa:
   - que la carpeta exista y esté compartida con la cuenta que ejecuta el script;
   - que cada archivo sea un PDF real (no un JPG o un documento de Google renombrado);
   - que pese 512 KB o menos;
   - que su nombre empiece con el código del documento (`1a`, `1b`, `1c`, `2` … `11`, `12a`, `12b`);
   - documentos faltantes, duplicados y archivos con un nombre que no se reconoce;
   - PDFs protegidos con contraseña o posiblemente dañados (como observación).
2. **Revisión manual.** En el dashboard, cada documento se marca como *Válido*, *Inválido* o *Por validar* (casos especiales), con una nota. Junto a cada documento aparece qué verificar (fechas, vigencia, nivel B1, legalización, etc.).
3. **Decisión del comité.** Por aspirante: *Documentación completa* o *Requiere correcciones*, más comentarios.
4. **Aviso al aspirante.** Solo se habilita cuando hay una decisión. El correo se arma con los documentos faltantes o inválidos y sus notas. Se puede editar antes de enviarlo, y pide confirmación.

Si un aspirante reemplaza un archivo, la siguiente validación lo detecta y su revisión manual vuelve a *Pendiente* (la nota guarda la revisión anterior). Las revisiones de los archivos que no cambiaron se conservan.

Todo queda guardado en dos hojas del mismo archivo: **Aspirantes** y **Documentos**. No muevas ni renombres sus columnas.

## Cómo se agregan carpetas (aspirantes)

- **Por el formulario (lo normal).** Cada respuesta nueva entra sola la próxima vez que se pulsa *Validar carpetas*, o en la validación de cada hora si está activada. Si un aspirante responde dos veces, se toma su última respuesta.
- **A mano, desde el dashboard.** Botón **Agregar aspirante**: nombre, correo y vínculo de la carpeta. Sirve para quien mandó su carpeta por correo o no llenó el formulario. Se valida al momento. Si después llena el formulario, se une al mismo registro por su correo.
- **Corregir un vínculo.** En el detalle del aspirante, **Cambiar carpeta**. El vínculo corregido tiene prioridad sobre el del formulario. Si lo dejas vacío, se vuelve a usar el del formulario.

La columna `origen` de la hoja *Aspirantes* indica cómo entró cada uno (*Formulario*, *Manual* o *Manual + formulario*).

## Instalación (con tu cuenta de Gmail, para pruebas)

1. **Formulario de prueba.** Crea un formulario de Google con al menos estas preguntas:
   - Nombre completo
   - Correo electrónico (o activa «Recopilar correos electrónicos»)
   - Vínculo de la carpeta de Google Drive

   En la pestaña *Respuestas*, pulsa *Vincular a Hojas de cálculo*. El script reconoce las columnas por su encabezado (palabras como *correo*, *nombre*, *apellido*, *carpeta*, *drive*, *vínculo*).
2. **Carpetas de prueba.** Crea dos o tres carpetas con PDFs de ejemplo (algunos bien nombrados, otros con errores a propósito). Si son de otra cuenta, compártelas con tu Gmail. Responde el formulario con sus vínculos.
3. **Script.** En la hoja de respuestas: *Extensiones → Apps Script*.
   - Pega el contenido de `Code.gs` en el archivo `Código.gs`.
   - Crea un archivo HTML llamado exactamente `Dashboard` (*+ → HTML*) y pega `Dashboard.html`.
   - En *Configuración del proyecto* (engrane), activa *Mostrar el archivo de manifiesto "appsscript.json"* y reemplaza su contenido con `appsscript.json`.
   - Guarda.
4. **Primera ejecución.** Recarga la hoja. Aparece el menú **MCD**. Elige *MCD → Preparar hojas y revisar columnas*.
   - Google pedirá permisos. Como el script es tuyo y no está publicado, verás «Google no verificó esta app»: entra a *Configuración avanzada → Ir a (nombre del proyecto)*.
   - El mensaje que aparece te confirma qué columnas detectó. Si algo sale «(no encontrada)», ajusta el encabezado de la pregunta.
5. **Usarlo.** *MCD → Abrir dashboard* y pulsa **Validar carpetas**.

### Opcional

- **Validación periódica:** *MCD → Validar automáticamente cada hora*.
- **Abrirlo como página aparte** (más cómodo que la ventana emergente): en Apps Script, *Implementar → Nueva implementación → Aplicación web*. Con la configuración incluida se ejecuta con tu cuenta y solo tú puedes abrirlo.

## Configuración

Al inicio de `Code.gs`, en `CONFIG`:

| Opción | Para qué |
|---|---|
| `HOJA_RESPUESTAS` | Nombre de la hoja de respuestas, si no se detecta sola. |
| `TAMANO_MAX_KB` | Peso máximo por archivo (512). |
| `CORREO_COORDINACION` | Correo con el que comparten las carpetas. Vacío = la cuenta que ejecuta el script. Al pasar a producción: `mcd@cucea.udg.mx`. |
| `NOMBRE_REMITENTE` | Nombre que ven los aspirantes en el correo. |

La lista de documentos y lo que hay que verificar de cada uno está en `DOCUMENTOS`. Ahí se ajustan las fechas límite y vigencias de cada semestre.

## Límites a tener en cuenta

- **Correos:** una cuenta de Gmail personal puede enviar unos 100 correos al día desde Apps Script. Una cuenta institucional de Google Workspace, alrededor de 1,500.
- **Tiempo:** cada ejecución dura máximo 6 minutos. Si hay muchas carpetas, la validación se detiene antes y avisa cuántas faltan. Vuelve a pulsar *Validar carpetas* y continúa con las que faltan.
- La validación es de **forma**, no de contenido: un PDF bien nombrado y del peso correcto puede ser el documento equivocado. Para eso está la revisión manual.

## Pasar a la cuenta mcd@cucea.udg.mx

1. Desde esa cuenta, haz una copia de la hoja (el script se copia con ella) o vincula el formulario real a una hoja nueva y repite el paso 3.
2. Pon `CORREO_COORDINACION: 'mcd@cucea.udg.mx'`.
3. Para que otros miembros del comité usen el dashboard: compárteles la hoja (como editores) y lo abren desde el menú **MCD**. Su correo queda registrado en cada revisión.
   - Ojo: las carpetas están compartidas solo con `mcd@cucea.udg.mx`. Un miembro del comité con su propia cuenta puede marcar revisiones, pero **no podrá abrir los PDFs ni validar carpetas**, porque no tiene acceso a ellas. Lo más sencillo es que la validación y la revisión se hagan con la cuenta mcd@. Si no, pide a los aspirantes que compartan también con los correos del comité.

## Archivos

- `Code.gs` — lógica: lectura del formulario, validación, hojas y correo.
- `Dashboard.html` — interfaz. Si lo abres directamente en el navegador, muestra una demostración con datos ficticios.
- `appsscript.json` — permisos y zona horaria.
