import express from 'express';
import { requiereAdmin } from '../middlewares/auth.js';
import {
    listado, formularioNuevo, crear, formularioEditar, actualizar, eliminar
} from '../controllers/adminViajesController.js';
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

// Pedidos
router.get('/pedidos', listadoPedidos);

// Reseñas
router.get('/resenas', listadoResenas);
router.post('/resenas/:id/eliminar', eliminarResena);

export default router;
