import express from 'express';
import cookieSession from 'cookie-session';
import router from './routes/index.js';
import routerAdmin from './routes/admin.js';
import {
    formatearFecha, formatearPrecio, resumir, duracionEnDias, textoDias, textoPlazas, iniciales,
    limiteCancelacion, dentroDePlazo, PLAZO_CANCELACION_DIAS
} from './utils/formato.js';
import { estadoHttpDelError } from './utils/errores.js';
import { cargarUsuario, csrf } from './middlewares/sesion.js';
import { carpetaSubidas } from './servicios/galeria.js';
import { enlacePagina } from './utils/paginacion.js';
import './models/asociaciones.js'; // relaciones entre modelos

if (!process.env.SESSION_SECRET) {
    throw new Error('Falta la variable de entorno SESSION_SECRET (clave para firmar la cookie de sesión)');
}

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
    res.locals.resumir = resumir;
    res.locals.duracionEnDias = duracionEnDias;
    res.locals.textoDias = textoDias;
    res.locals.textoPlazas = textoPlazas;
    res.locals.iniciales = iniciales;
    res.locals.limiteCancelacion = limiteCancelacion;
    res.locals.enlacePagina = enlacePagina;
    res.locals.dentroDePlazo = dentroDePlazo;
    res.locals.PLAZO_CANCELACION_DIAS = PLAZO_CANCELACION_DIAS;
    res.locals.rutaActual = req.path; // para marcar el enlace activo de la cabecera
    next();
});

// Body parser para leer formularios. Límite de 10 kB: el formulario más grande
// (testimonio) ocupa unos pocos kB; un cuerpo mayor se responde con 413.
// No hay API JSON, así que no se registra express.json().
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Carpeta pública (antes de la sesión: los estáticos no la necesitan). Las imágenes
// subidas a la galería pueden vivir en otra carpeta (volumen de Docker, tests).
app.use('/img/subidas', express.static(carpetaSubidas()));
app.use(express.static('./public'));

// Sesión en una cookie firmada: sólo guarda el id del usuario y el token CSRF
app.use(cookieSession({
    name: 'sesion',
    keys: [process.env.SESSION_SECRET],
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 días
}));
app.use(cargarUsuario);
app.use(csrf);

// Routers
app.use('/admin', routerAdmin);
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

    const [vista, pagina] = estado === 403
        ? ['403', 'Acceso denegado']
        : estado < 500
            ? ['400', 'Solicitud no válida']
            : ['500', 'Error del servidor'];

    res.status(estado).render(vista, { pagina }, (errorVista, html) => {
        // Si la propia vista falla, respuesta mínima en texto
        res.send(errorVista ? 'Error en la solicitud' : html);
    });
});

export default app;
