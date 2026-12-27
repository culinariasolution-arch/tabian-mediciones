# Tabian · app de la empresa

App web (PWA) de Tabian: Trabajo (día, medición, partes y oferta), Obras y Administración.
Publicada en https://mediciones.tabian.es

- `index.html` · la app
- `sw.js` · guarda la app en el móvil para que abra al instante
- `config.js` · ID de cliente de Google y URL del Apps Script
- `apps-script/Tabian.gs` · API única (proyecto de Apps Script independiente de administracion@tabian.es). Lee las hojas "Mediciones Tabian" y "Administración Tabian". Da sesiones propias de 60 días; `cambiarClave()` las cierra todas.
- `apps-script/Codigo.gs` y `apps-script/Administracion.gs` · los dos scripts antiguos, como copia.

Los datos están en las hojas de Google y los PDF en Drive; aquí solo está el código.
