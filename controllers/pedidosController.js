import { reservar, ErrorReserva } from '../servicios/reservas.js';
import { pedidoDelCliente, publicarResena, ErrorResena } from '../servicios/resenas.js';
import { datosDeFicha } from './paginasController.js';
import { Viaje, Pedido, Testimonial } from '../models/asociaciones.js';

const AVISOS = {
    reservado: 'Reserva confirmada',
    resena: '¡Gracias por tu reseña!'
};

// POST /viajes/:slug/reservar (sólo clientes: requiereCliente en la ruta)
export const reservarViaje = async (req, res, next) => {
    const { slug } = req.params;
    const plazas = req.body?.plazas;

    try {
        await reservar({ usuario: req.usuario, slug, plazas });
    } catch (error) {
        if (!(error instanceof ErrorReserva)) throw error;

        // Volver a la ficha con el motivo; si el viaje no existe -> 404
        const datos = await datosDeFicha(slug);
        if (!datos) return next();
        return res.render('viaje', { ...datos, errorReserva: error.message, plazasElegidas: plazas });
    }

    res.redirect('/mis-pedidos?ok=reservado');
};

// GET /mis-pedidos (sólo clientes): sus pedidos, más recientes primero
export const misPedidos = async (req, res) => {
    const pedidos = await Pedido.findAll({
        where: { usuario_id: req.usuario.id },
        include: [{ model: Viaje, as: 'viaje' }, { model: Testimonial, as: 'resena' }],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    });

    res.render('mis-pedidos', {
        pagina: 'Mis pedidos',
        pedidos,
        aviso: AVISOS[req.query.ok] ?? null
    });
};

// ── Reseña de un pedido (sólo clientes) ──

const formularioResena = (res, { pedido, errores, puntuacion, mensaje }) => {
    res.render('resena-form', { pagina: 'Escribir reseña', pedido, errores, puntuacion, mensaje });
};

// GET /mis-pedidos/:id/resena. Pedido ajeno o inexistente -> 404; ya reseñado -> a Mis pedidos
export const paginaResena = async (req, res, next) => {
    const pedido = await pedidoDelCliente(req.usuario, req.params.id);
    if (!pedido) return next();
    if (pedido.resena) return res.redirect('/mis-pedidos');
    formularioResena(res, { pedido });
};

// POST /mis-pedidos/:id/resena
export const guardarResena = async (req, res, next) => {
    const pedido = await pedidoDelCliente(req.usuario, req.params.id);
    if (!pedido) return next();

    const puntuacion = String(req.body?.puntuacion ?? '');
    const mensaje = String(req.body?.mensaje ?? '');
    try {
        await publicarResena({ usuario: req.usuario, pedido, puntuacion, mensaje });
    } catch (error) {
        if (!(error instanceof ErrorResena)) throw error;
        return formularioResena(res, {
            pedido, puntuacion, mensaje, errores: error.mensajes.map(m => ({ mensaje: m }))
        });
    }
    res.redirect('/mis-pedidos?ok=resena');
};
