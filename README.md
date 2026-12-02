# Mediciones Tabian

App web (PWA) de mediciones, actas de conformidad y ofertas de precios de TABIAN.
Publicada en https://mediciones.tabian.es

- `index.html` · la app
- `config.js` · ID de cliente de Google y URL del Apps Script
- `apps-script/Codigo.gs` · API que va pegada en la hoja "Mediciones Tabian" (Extensiones > Apps Script)
- `apps-script/Administracion.gs` · API del apartado ADMIN.: proyecto de Apps Script independiente (script.google.com) de administracion@tabian.es que lee la hoja "Administración Tabian" por su ID. Solo la ven las cuentas de `ADMIN_EMAILS` en `config.js`.

Los datos están en la hoja de Google y los PDF en Drive; aquí solo está el código.
