import express from 'express';
import { requiereAdmin } from '../middlewares/auth.js';

// Panel de administración: todas las rutas exigen rol admin
const router = express.Router();

router.use(requiereAdmin);

router.get('/', (req, res) => {
    res.render('admin/index', { pagina: 'Panel de administración' });
});

export default router;
