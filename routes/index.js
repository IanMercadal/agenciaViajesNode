import express from 'express';
import {
    paginaInicio, paginaNosotros, 
    paginaViajes, paginaTestimoniales, 
    paginaDetalleViaje
} from '../controllers/paginasController.js'
import { 
    guardarTestimonial
} from '../controllers/testimonialController.js'
import {
    paginaRegistro, registrar, paginaLogin, login, logout, soloSinSesion
} from '../controllers/authController.js';
import { reservarViaje, misPedidos } from '../controllers/pedidosController.js';
import { requiereCliente } from '../middlewares/auth.js';

const router = express.Router();

router.get('/', paginaInicio);
router.get('/nosotros', paginaNosotros);
router.get('/viajes', paginaViajes);
router.get('/viajes/:slug', paginaDetalleViaje);
router.post('/viajes/:slug/reservar', requiereCliente, reservarViaje);
router.get('/mis-pedidos', requiereCliente, misPedidos);
router.get('/testimoniales', paginaTestimoniales);
router.post('/testimoniales', guardarTestimonial);

// Cuentas de usuario
router.get('/registro', soloSinSesion, paginaRegistro);
router.post('/registro', soloSinSesion, registrar);
router.get('/login', soloSinSesion, paginaLogin);
router.post('/login', soloSinSesion, login);
router.post('/logout', logout);

export default router;