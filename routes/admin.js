import express from 'express';
import { requiereAdmin } from '../middlewares/auth.js';
import { verificarCsrf } from '../middlewares/sesion.js';
import {
    listado, formularioNuevo, crear, formularioEditar, actualizar, eliminar
} from '../controllers/adminViajesController.js';
import {
    listadoSalidas, formularioNuevaSalida, crearSalida, formularioEditarSalida, actualizarSalida, eliminarSalida
} from '../controllers/adminSalidasController.js';
import {
    paginaGaleria, recibirImagen, guardarImagen, subirPosicion, bajarPosicion, borrarImagen
} from '../controllers/adminGaleriaController.js';
import { listadoPedidos } from '../controllers/adminPedidosController.js';
import { listadoResenas, eliminarResena } from '../controllers/adminResenasController.js';

// Panel de administración: todas las rutas exigen rol admin
const router = express.Router();

router.use(requiereAdmin);

router.get('/', (req, res) => {
    res.render('admin/index', { pagina: 'Panel de administración' });
});

// Viajes
router.get('/viajes', listado);
router.get('/viajes/nuevo', formularioNuevo);
router.post('/viajes/nuevo', crear);
router.get('/viajes/:id/editar', formularioEditar);
router.post('/viajes/:id/editar', actualizar);
router.post('/viajes/:id/eliminar', eliminar);

// Salidas (fechas) de cada viaje
router.get('/viajes/:id/salidas', listadoSalidas);
router.get('/viajes/:id/salidas/nueva', formularioNuevaSalida);
router.post('/viajes/:id/salidas/nueva', crearSalida);
router.get('/salidas/:id/editar', formularioEditarSalida);
router.post('/salidas/:id/editar', actualizarSalida);
router.post('/salidas/:id/eliminar', eliminarSalida);

// Galería (imágenes secundarias) de cada viaje. La subida es multipart: primero se
// recibe el archivo en memoria y después se comprueba el token CSRF (ver middlewares/sesion.js)
router.get('/viajes/:id/galeria', paginaGaleria);
router.post('/viajes/:id/galeria', recibirImagen, verificarCsrf, guardarImagen);
router.post('/imagenes/:id/subir', subirPosicion);
router.post('/imagenes/:id/bajar', bajarPosicion);
router.post('/imagenes/:id/eliminar', borrarImagen);

// Pedidos
router.get('/pedidos', listadoPedidos);

// Reseñas
router.get('/resenas', listadoResenas);
router.post('/resenas/:id/eliminar', eliminarResena);

export default router;
