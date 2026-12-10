# mdc_aspirantes_validacion

Herramienta para la validación de documentos de aspirantes a la Maestría en Ciencia de Datos (CUCEA, UdeG).

Es un Google Apps Script vinculado a la hoja de respuestas del formulario de aspirantes:

1. **Valida automáticamente** cada carpeta de Drive: acceso, PDF real, peso máximo de 512 KB, nombre que empieza con el código del documento (`1a`, `1b`, … `12b`), faltantes y duplicados.
2. **Dashboard** para la revisión manual de cada documento (fechas, vigencia, legibilidad) y la decisión del comité.
3. **Avisa por correo** al aspirante solo cuando el comité ya decidió.

Instalación y uso: ver [LEEME.md](LEEME.md).

![Tablero](docs/vista-tablero.png)
![Detalle de un aspirante](docs/vista-detalle.png)
