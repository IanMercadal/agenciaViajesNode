import express from 'express';
import router from './routes/index.js';

// Configuración de la aplicación Express (sin arrancar el servidor)
const app = express();

app.set('view engine', 'pug');
app.set('views', './views');

// Middleware: año actual y nombre del sitio
app.use((req, res, next) => {
    const year = new Date();
    res.locals.actualYear = year.getFullYear();
    res.locals.nombresitio = "Agencia de Viajes";
    next();
});

// Body parser para leer formularios
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Carpeta pública
app.use(express.static('./public'));

// Routers
app.use('/', router);

// Middleware de errores (SIEMPRE al final)
app.use((err, req, res, next) => {
    console.error('❌ Error en una ruta:');
    console.error('   URL    :', req.originalUrl);
    console.error('   Mensaje:', err.message);
    console.error('   Stack  :', err.stack);
    res.status(500).send('Error interno del servidor');
});

// Ruta 404
app.use((req, res) => {
    res.status(404).send(`Ruta no encontrada: ${req.originalUrl}`);
});

export default app;
