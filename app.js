import express from 'express';
import router from './routes/index.js';
import { formatearFecha, formatearPrecio } from './utils/formato.js';
import { estadoHttpDelError } from './utils/errores.js';

// Configuración de la aplicación Express (sin arrancar el servidor)
const app = express();
app.disable('x-powered-by');

app.set('view engine', 'pug');
app.set('views', './views');

// Middleware: año actual, nombre del sitio y helpers de formato para las vistas
app.use((req, res, next) => {
    const year = new Date();
    res.locals.actualYear = year.getFullYear();
    res.locals.nombresitio = "Agencia de Viajes";
    res.locals.formatearFecha = formatearFecha;
    res.locals.formatearPrecio = formatearPrecio;
    next();
});

// Body parser para leer formularios. Límite de 10 kB: el formulario más grande
// (testimonio) ocupa unos pocos kB; un cuerpo mayor se responde con 413.
// No hay API JSON, así que no se registra express.json().
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Carpeta pública
app.use(express.static('./public'));

// Routers
app.use('/', router);

// Ruta 404 (ninguna ruta ha respondido)
app.use((req, res) => {
    res.status(404).render('404', { pagina: 'Página no encontrada' });
});

// Middleware de errores (SIEMPRE al final). Express 5 trae aquí también
// los errores de los controladores async.
app.use((err, req, res, next) => {
    const estado = estadoHttpDelError(err);

    if (estado < 500) {
        // Datos de la petición no válidos: aviso breve, sin stack
        console.warn(`⚠️  Petición rechazada (${estado}) en ${req.originalUrl}: ${err.message}`);
    } else {
        console.error('❌ Error en una ruta:');
        console.error('   URL    :', req.originalUrl);
        console.error('   Mensaje:', err.message);
        console.error('   Stack  :', err.stack);
    }

    if (res.headersSent) {
        return next(err);
    }

    const [vista, pagina] = estado < 500
        ? ['400', 'Solicitud no válida']
        : ['500', 'Error del servidor'];

    res.status(estado).render(vista, { pagina }, (errorVista, html) => {
        // Si la propia vista falla, respuesta mínima en texto
        res.send(errorVista ? 'Error en la solicitud' : html);
    });
});

export default app;
