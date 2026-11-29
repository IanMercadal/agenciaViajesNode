import { reservar, cancelarPedido, ErrorReserva } from '../servicios/reservas.js';
import { pedidoDelCliente, resenaDelCliente, publicarResena, ErrorResena } from '../servicios/resenas.js';
import { datosDeFicha } from './paginasController.js';
import { Viaje, Pedido, Testimonial } from '../models/asociaciones.js';
import { ESTADOS } from '../models/Pedido.js';
import { haEmpezado } from '../utils/formato.js';

const AVISOS = {
    reservado: 'Reserva confirmada',
    resena: '¡Gracias por tu reseña!'
};

// Motivos por los que una cancelación se rechaza (código en la URL -> mensaje)
const ERRORES_CANCELACION = {
    'ya-cancelado': 'Este pedido ya está cancelado',
    'ya-salido': 'No se puede cancelar un viaje que ya ha salido'
};

// Aviso tras cancelar: plazas liberadas y, si procede, reseña borrada
const avisoCancelacion = query => {
    const plazas = /^\d+$/.test(String(query.plazas ?? '')) ? Number(query.plazas) : null;
    let aviso = plazas
        ? `Reserva cancelada: se han liberado ${plazas === 1 ? '1 plaza' : `${plazas} plazas`}`
        : 'Reserva cancelada';
    if (query.resena === 'borrada') aviso += '. También se ha borrado tu reseña de este viaje';
    return aviso;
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
        const datos = await datosDeFicha(slug, req.usuario);
        if (!datos) return next();
        return res.render('viaje', { ...datos, errorReserva: error.message, plazasElegidas: plazas });
    }

    res.redirect('/mis-pedidos?ok=reservado');
};

// GET /mis-pedidos (sólo clientes): sus pedidos, más recientes primero
export const misPedidos = async (req, res) => {
    const [pedidos, resenas] = await Promise.all([
        Pedido.findAll({
            where: { usuario_id: req.usuario.id },
            include: [{ model: Viaje, as: 'viaje' }],
            order: [['creado_en', 'DESC'], ['id', 'DESC']]
        }),
        Testimonial.findAll({ where: { usuario_id: req.usuario.id } })
    ]);
    // Una reseña por viaje: todos los pedidos de un viaje reseñado la muestran
    const resenaPorViaje = new Map(resenas.map(r => [r.viaje_id, r]));

    // Pedidos confirmados por viaje: si se cancela el último, se borra la reseña
    const confirmadosPorViaje = new Map();
    for (const p of pedidos) {
        if (p.estado === ESTADOS.confirmado) {
            confirmadosPorViaje.set(p.viaje_id, (confirmadosPorViaje.get(p.viaje_id) ?? 0) + 1);
        }
    }

    const confirmacionCancelar = pedido => {
        let texto = `¿Cancelar la reserva de ${pedido.plazas === 1 ? '1 plaza' : `${pedido.plazas} plazas`} en ${pedido.viaje.titulo}? Las plazas quedarán libres.`;
        if (resenaPorViaje.has(pedido.viaje_id) && confirmadosPorViaje.get(pedido.viaje_id) === 1) {
            texto += ' También se borrará tu reseña de este viaje.';
        }
        return texto;
    };

    res.render('mis-pedidos', {
        pagina: 'Mis pedidos',
        pedidos,
        resenaDe: pedido => resenaPorViaje.get(pedido.viaje_id) ?? null,
        cancelado: pedido => pedido.estado === ESTADOS.cancelado,
        cancelable: pedido => pedido.estado === ESTADOS.confirmado && !haEmpezado(pedido.viaje),
        confirmacionCancelar,
        aviso: req.query.ok === 'cancelado' ? avisoCancelacion(req.query) : AVISOS[req.query.ok] ?? null,
        error: ERRORES_CANCELACION[req.query.error] ?? null
    });
};

// POST /mis-pedidos/:id/cancelar (sólo clientes). Pedido ajeno o inexistente -> 404
export const cancelarReserva = async (req, res, next) => {
    let resultado;
    try {
        resultado = await cancelarPedido({ usuario: req.usuario, pedidoId: req.params.id });
    } catch (error) {
        if (!(error instanceof ErrorReserva)) throw error;
        const codigo = Object.keys(ERRORES_CANCELACION).find(c => ERRORES_CANCELACION[c] === error.message);
        if (!codigo) throw error;
        return res.redirect(`/mis-pedidos?error=${codigo}`);
    }
    if (!resultado) return next();

    const { pedido, resenaBorrada } = resultado;
    res.redirect(`/mis-pedidos?ok=cancelado&plazas=${pedido.plazas}${resenaBorrada ? '&resena=borrada' : ''}`);
};

// ── Reseña de un pedido (sólo clientes) ──

const formularioResena = (res, { pedido, errores, puntuacion, mensaje }) => {
    res.render('resena-form', { pagina: 'Escribir reseña', pedido, errores, puntuacion, mensaje });
};

// GET /mis-pedidos/:id/resena. Pedido ajeno o inexistente -> 404; viaje ya reseñado -> a Mis pedidos
export const paginaResena = async (req, res, next) => {
    const pedido = await pedidoDelCliente(req.usuario, req.params.id);
    if (!pedido) return next();
    if (await resenaDelCliente(req.usuario, pedido.viaje_id)) return res.redirect('/mis-pedidos');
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
