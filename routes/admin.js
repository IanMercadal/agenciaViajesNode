import express from 'express';
import { requiereAdmin } from '../middlewares/auth.js';
import { listado, formularioNuevo, crear } from '../controllers/adminViajesController.js';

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

export default router;
