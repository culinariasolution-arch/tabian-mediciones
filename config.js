// Configuración de la app de mediciones de Tabian
window.CONFIG = {
  CLIENT_ID: '237381041487-4k9g42ec2f9n9bh6p4ndgk4mnoo0v3hp.apps.googleusercontent.com',  // ID de cliente OAuth de Google Cloud
  API_URL: 'https://script.google.com/macros/s/AKfycbzbSn8LZW33mCyQS0uzPaaRYVXQyu7RMpfKZ9fxaQTy7l-GChNcLWEB-BUheAZpWL0gow/exec',                                // URL de la implementación del Apps Script
  DOMINIO: 'tabian.es',
  // Apartado ADMINISTRACIÓN (Apps Script de la hoja "Administración Tabian", implementado con administracion@tabian.es)
  ADMIN_API_URL: 'https://script.google.com/macros/s/AKfycbyonNQ1AtLNLjqj7jI-qeMlZ1KICNe2fQ1qQEDlAz9GD9So6DtawW8p9lUxTbExettU/exec', // Apps Script "API Administración Tabian"
  ADMIN_EMAILS: ['administracion@tabian.es'] // únicas cuentas que ven el apartado
};
