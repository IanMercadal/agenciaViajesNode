import db from '../config/db.js';
import { Viaje, Pedido, Testimonial } from '../models/asociaciones.js';
import { PLAZAS_POR_PEDIDO, PLAZAS_POR_CLIENTE, SOLO_CONFIRMADOS, ESTADOS } from '../models/Pedido.js';
import { haEmpezado } from '../utils/formato.js';

// Error de negocio: su mensaje se muestra tal cual al usuario
export class ErrorReserva extends Error {
    constructor(mensaje) {
        super(mensaje);
        this.name = 'ErrorReserva';
    }
}

// "3" -> 3; cualquier cosa que no sea un entero positivo escrito tal cual -> null
const leerPlazas = valor => {
    const texto = String(valor ?? '').trim();
    return /^\d+$/.test(texto) ? Number(texto) : null;
};

// Plazas que un cliente tiene en un viaje: sólo pedidos confirmados (dentro de la transacción si se indica)
export const plazasDelCliente = async (usuarioId, viajeId, transaction) =>
    (await Pedido.sum('plazas', { where: { usuario_id: usuarioId, viaje_id: viajeId, ...SOLO_CONFIRMADOS }, transaction })) ?? 0;

const textoPlazas = n => n === 1 ? '1 plaza' : `${n} plazas`;

const mensajeLimiteCliente = yaReservadas => yaReservadas >= PLAZAS_POR_CLIENTE
    ? `Ya tienes las ${PLAZAS_POR_CLIENTE} plazas máximas en este viaje`
    : `Ya tienes ${textoPlazas(yaReservadas)} en este viaje: puedes reservar ${PLAZAS_POR_CLIENTE - yaReservadas} más como máximo`;

const mensajeSinPlazas = disponibles => {
    if (disponibles === 0) return 'No quedan plazas en este viaje';
    if (disponibles === 1) return 'Solo queda 1 plaza';
    return `Solo quedan ${disponibles} plazas`;
};

/**
 * Reserva plazas de un viaje para un cliente.
 *
 * Todo ocurre en una transacción: el viaje se lee con bloqueo de fila
 * (SELECT ... FOR UPDATE), así dos reservas simultáneas del mismo viaje se
 * ejecutan una detrás de otra y nunca se venden más plazas de las que hay.
 * Si algo falla, no se descuentan plazas ni se crea el pedido.
 *
 * Un cliente no puede acumular más de PLAZAS_POR_CLIENTE plazas en un viaje.
 * Como el viaje está bloqueado, sus reservas simultáneas también van en fila.
 */
export const reservar = async ({ usuario, slug, plazas }) => {
    if (!usuario || usuario.rol !== 'cliente') {
        throw new ErrorReserva('Solo los clientes pueden reservar');
    }

    const numero = leerPlazas(plazas);
    if (numero === null || numero < PLAZAS_POR_PEDIDO.min || numero > PLAZAS_POR_PEDIDO.max) {
        throw new ErrorReserva(`Elige entre ${PLAZAS_POR_PEDIDO.min} y ${PLAZAS_POR_PEDIDO.max} plazas`);
    }

    return db.transaction(async transaction => {
        const viaje = await Viaje.findOne({
            where: { slug },
            lock: transaction.LOCK.UPDATE,
            transaction
        });

        if (!viaje) {
            throw new ErrorReserva('El viaje no existe');
        }
        if (haEmpezado(viaje)) {
            throw new ErrorReserva('Este viaje ya ha salido');
        }
        const yaReservadas = await plazasDelCliente(usuario.id, viaje.id, transaction);
        if (yaReservadas + numero > PLAZAS_POR_CLIENTE) {
            throw new ErrorReserva(mensajeLimiteCliente(yaReservadas));
        }
        if (viaje.disponibles < numero) {
            throw new ErrorReserva(mensajeSinPlazas(viaje.disponibles));
        }

        await viaje.decrement('disponibles', { by: numero, transaction });

        // Total en céntimos para evitar errores de coma flotante
        const total = Math.round(Number(viaje.precio) * 100) * numero / 100;

        return Pedido.create({
            usuario_id: usuario.id,
            viaje_id: viaje.id,
            plazas: numero,
            precio_unitario: viaje.precio,
            total
        }, { transaction });
    });
};

/**
 * Cancela un pedido del cliente: queda guardado como cancelado (con su fecha)
 * y sus plazas vuelven a estar libres.
 *
 * Igual que la reserva y la edición del admin, primero se bloquea el viaje
 * (SELECT ... FOR UPDATE) y después se relee el pedido, también bloqueado: así
 * dos cancelaciones simultáneas del mismo pedido sólo devuelven las plazas una
 * vez, y bloquear siempre en el mismo orden evita esperas cruzadas (deadlocks).
 * Si el cliente se queda sin pedidos confirmados del viaje, su reseña se borra:
 * para reseñar hay que haber reservado.
 *
 * Devuelve null si el pedido no existe o es de otro cliente (-> 404).
 */
export const cancelarPedido = async ({ usuario, pedidoId }) => {
    if (!usuario || usuario.rol !== 'cliente' || !/^\d+$/.test(String(pedidoId ?? ''))) return null;

    // Sólo para saber de qué viaje es; el estado se comprueba ya con el viaje bloqueado
    const previo = await Pedido.findOne({
        where: { id: Number(pedidoId), usuario_id: usuario.id },
        attributes: ['id', 'viaje_id']
    });
    if (!previo) return null;

    return db.transaction(async transaction => {
        const viaje = await Viaje.findByPk(previo.viaje_id, { lock: transaction.LOCK.UPDATE, transaction });
        const pedido = await Pedido.findByPk(previo.id, { lock: transaction.LOCK.UPDATE, transaction });

        if (pedido.estado === ESTADOS.cancelado) {
            throw new ErrorReserva('Este pedido ya está cancelado');
        }
        if (haEmpezado(viaje)) {
            throw new ErrorReserva('No se puede cancelar un viaje que ya ha salido');
        }

        await pedido.update({ estado: ESTADOS.cancelado, cancelado_en: new Date() }, { transaction });
        await viaje.increment('disponibles', { by: pedido.plazas, transaction });

        let resenaBorrada = false;
        if (await plazasDelCliente(usuario.id, viaje.id, transaction) === 0) {
            const borradas = await Testimonial.destroy({ where: { usuario_id: usuario.id, viaje_id: viaje.id }, transaction });
            resenaBorrada = borradas > 0;
        }
        return { pedido, viaje, resenaBorrada };
    });
};
