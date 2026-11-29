import { reservar, cancelarPedido, ErrorReserva, MENSAJE_FUERA_DE_PLAZO } from '../servicios/reservas.js';
import {
    pedidoDelCliente, resenaDelCliente, publicarResena, puedeResenar, ErrorResena
} from '../servicios/resenas.js';
import { datosDeFicha } from './paginasController.js';
import { Viaje, Salida, Pedido, Testimonial } from '../models/asociaciones.js';
import { ESTADOS } from '../models/Pedido.js';
import { haEmpezado, haTerminado, dentroDePlazo } from '../utils/formato.js';
import { leerPagina, consultaPaginada, conPagina } from '../utils/paginacion.js';

export const PEDIDOS_POR_PAGINA = 5;

const AVISOS = {
    reservado: 'Reserva confirmada',
    resena: '¡Gracias por tu reseña!'
};

// Motivos por los que una cancelación se rechaza (código en la URL -> mensaje)
const ERRORES_CANCELACION = {
    'ya-cancelado': 'Este pedido ya está cancelado',
    'fuera-de-plazo': MENSAJE_FUERA_DE_PLAZO
};

// Aviso tras cancelar: plazas liberadas
const avisoCancelacion = query => {
    const plazas = /^\d+$/.test(String(query.plazas ?? '')) ? Number(query.plazas) : null;
    return plazas
        ? `Reserva cancelada: se han liberado ${plazas === 1 ? '1 plaza' : `${plazas} plazas`}`
        : 'Reserva cancelada';
};

const esId = valor => /^\d+$/.test(String(valor ?? ''));

// POST /viajes/:slug/reservar (sólo clientes: requiereCliente en la ruta).
// La salida llega en el formulario (salida_id) y tiene que ser de este viaje.
export const reservarViaje = async (req, res, next) => {
    const { slug } = req.params;
    const plazas = req.body?.plazas;
    const salidaId = req.body?.salida_id;

    // Salida inexistente o de otro viaje -> 404
    const salida = esId(salidaId)
        ? await Salida.findOne({
            where: { id: Number(salidaId) },
            include: [{ model: Viaje, as: 'viaje', where: { slug }, attributes: ['id'] }]
        })
        : null;
    if (!salida) return next();

    try {
        const pedido = await reservar({ usuario: req.usuario, salidaId: salida.id, plazas });
        if (!pedido) return next();
    } catch (error) {
        if (!(error instanceof ErrorReserva)) throw error;

        // Volver a la ficha, con esa salida elegida y el motivo
        const datos = await datosDeFicha(slug, req.usuario, salida.id);
        if (!datos) return next();
        return res.render('viaje', { ...datos, errorReserva: error.message, plazasElegidas: plazas });
    }

    res.redirect('/mis-pedidos?ok=reservado');
};

// GET /mis-pedidos (sólo clientes): sus pedidos, más recientes primero, de 5 en 5
export const misPedidos = async (req, res) => {
    const [{ filas: pedidos, paginacion }, resenas] = await Promise.all([
        consultaPaginada(Pedido, {
            where: { usuario_id: req.usuario.id },
            include: [{ model: Salida, as: 'salida', include: [{ model: Viaje, as: 'viaje' }] }],
            order: [['creado_en', 'DESC'], ['id', 'DESC']]
        }, { pagina: leerPagina(req.query.pagina), porPagina: PEDIDOS_POR_PAGINA }),
        Testimonial.findAll({ where: { usuario_id: req.usuario.id } })
    ]);
    // Una reseña por viaje: todos los pedidos de un viaje reseñado la muestran
    const resenaPorViaje = new Map(resenas.map(r => [r.viaje_id, r]));
    const confirmado = pedido => pedido.estado === ESTADOS.confirmado;

    res.render('mis-pedidos', {
        pagina: 'Mis pedidos',
        pedidos,
        paginacion,
        resenaDe: pedido => resenaPorViaje.get(pedido.salida.viaje_id) ?? null,
        cancelado: pedido => !confirmado(pedido),
        // Se cancela hasta 7 días antes de salir y se reseña después de volver
        cancelable: pedido => confirmado(pedido) && dentroDePlazo(pedido.salida),
        // Fuera de plazo pero sin empezar: se avisa de que ya no se puede cancelar
        fueraDePlazo: pedido => confirmado(pedido) && !dentroDePlazo(pedido.salida) && !haEmpezado(pedido.salida),
        resenable: pedido => confirmado(pedido) && haTerminado(pedido.salida),
        confirmacionCancelar: pedido =>
            `¿Cancelar la reserva de ${pedido.plazas === 1 ? '1 plaza' : `${pedido.plazas} plazas`} en ${pedido.salida.viaje.titulo}? Las plazas quedarán libres.`,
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
        return res.redirect(conPagina(`/mis-pedidos?error=${codigo}`, req.body?.pagina));
    }
    if (!resultado) return next();

    // Vuelve a la página desde la que se canceló
    res.redirect(conPagina(`/mis-pedidos?ok=cancelado&plazas=${resultado.pedido.plazas}`, req.body?.pagina));
};

// ── Reseña de un pedido (sólo clientes) ──

const formularioResena = (res, { pedido, errores, puntuacion, mensaje }) => {
    res.render('resena-form', { pagina: 'Escribir reseña', pedido, errores, puntuacion, mensaje });
};

// GET /mis-pedidos/:id/resena. Pedido ajeno o inexistente -> 404; viaje aún no
// terminado o ya reseñado -> a Mis pedidos
export const paginaResena = async (req, res, next) => {
    const pedido = await pedidoDelCliente(req.usuario, req.params.id);
    if (!pedido) return next();
    if (!puedeResenar(pedido)) return res.redirect('/mis-pedidos');
    if (await resenaDelCliente(req.usuario, pedido.salida.viaje_id)) return res.redirect('/mis-pedidos');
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
