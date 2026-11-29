import db from '../config/db.js';
import { Salida, Pedido } from '../models/asociaciones.js';
import { PLAZAS_POR_PEDIDO, PLAZAS_POR_CLIENTE, SOLO_CONFIRMADOS, ESTADOS } from '../models/Pedido.js';
import { haEmpezado, dentroDePlazo, PLAZO_CANCELACION_DIAS } from '../utils/formato.js';

// Error de negocio: su mensaje se muestra tal cual al usuario
export class ErrorReserva extends Error {
    constructor(mensaje) {
        super(mensaje);
        this.name = 'ErrorReserva';
    }
}

const esId = valor => /^\d+$/.test(String(valor ?? ''));

// "3" -> 3; cualquier cosa que no sea un entero positivo escrito tal cual -> null
const leerPlazas = valor => {
    const texto = String(valor ?? '').trim();
    return /^\d+$/.test(texto) ? Number(texto) : null;
};

// Plazas que un cliente tiene en una salida: sólo pedidos confirmados (dentro de la transacción si se indica)
export const plazasDelCliente = async (usuarioId, salidaId, transaction) =>
    (await Pedido.sum('plazas', { where: { usuario_id: usuarioId, salida_id: salidaId, ...SOLO_CONFIRMADOS }, transaction })) ?? 0;

const textoPlazas = n => n === 1 ? '1 plaza' : `${n} plazas`;

const mensajeLimiteCliente = yaReservadas => yaReservadas >= PLAZAS_POR_CLIENTE
    ? `Ya tienes las ${PLAZAS_POR_CLIENTE} plazas máximas en esta salida`
    : `Ya tienes ${textoPlazas(yaReservadas)} en esta salida: puedes reservar ${PLAZAS_POR_CLIENTE - yaReservadas} más como máximo`;

const mensajeSinPlazas = disponibles => {
    if (disponibles === 0) return 'No quedan plazas en esta salida';
    if (disponibles === 1) return 'Solo queda 1 plaza';
    return `Solo quedan ${disponibles} plazas`;
};

/**
 * Reserva plazas de una salida para un cliente.
 *
 * Todo ocurre en una transacción: la salida se lee con bloqueo de fila
 * (SELECT ... FOR UPDATE), así dos reservas simultáneas de la misma salida se
 * ejecutan una detrás de otra y nunca se venden más plazas de las que hay.
 * Si algo falla, no se descuentan plazas ni se crea el pedido.
 *
 * Un cliente no puede acumular más de PLAZAS_POR_CLIENTE plazas en una salida.
 * Como la salida está bloqueada, sus reservas simultáneas también van en fila.
 *
 * Devuelve null si la salida no existe (-> 404).
 */
export const reservar = async ({ usuario, salidaId, plazas }) => {
    if (!usuario || usuario.rol !== 'cliente') {
        throw new ErrorReserva('Solo los clientes pueden reservar');
    }

    const numero = leerPlazas(plazas);
    if (numero === null || numero < PLAZAS_POR_PEDIDO.min || numero > PLAZAS_POR_PEDIDO.max) {
        throw new ErrorReserva(`Elige entre ${PLAZAS_POR_PEDIDO.min} y ${PLAZAS_POR_PEDIDO.max} plazas`);
    }
    if (!esId(salidaId)) return null;

    return db.transaction(async transaction => {
        const salida = await Salida.findByPk(Number(salidaId), { lock: transaction.LOCK.UPDATE, transaction });

        if (!salida) return null;
        if (haEmpezado(salida)) {
            throw new ErrorReserva('Esta salida ya ha empezado');
        }
        const yaReservadas = await plazasDelCliente(usuario.id, salida.id, transaction);
        if (yaReservadas + numero > PLAZAS_POR_CLIENTE) {
            throw new ErrorReserva(mensajeLimiteCliente(yaReservadas));
        }
        if (salida.disponibles < numero) {
            throw new ErrorReserva(mensajeSinPlazas(salida.disponibles));
        }

        await salida.decrement('disponibles', { by: numero, transaction });

        // Total en céntimos para evitar errores de coma flotante
        const total = Math.round(Number(salida.precio) * 100) * numero / 100;

        return Pedido.create({
            usuario_id: usuario.id,
            salida_id: salida.id,
            plazas: numero,
            precio_unitario: salida.precio,
            total
        }, { transaction });
    });
};

/**
 * Cancela un pedido del cliente: queda guardado como cancelado (con su fecha)
 * y sus plazas vuelven a estar libres en su salida.
 *
 * Igual que la reserva y la edición del admin, primero se bloquea la salida
 * (SELECT ... FOR UPDATE) y después se relee el pedido, también bloqueado: así
 * dos cancelaciones simultáneas del mismo pedido sólo devuelven las plazas una
 * vez, y bloquear siempre en el mismo orden evita esperas cruzadas (deadlocks).
 *
 * Sólo se cancela hasta 7 días antes de salir (PLAZO_CANCELACION_DIAS), y sólo se
 * reseña después de volver: el pedido que da derecho a una reseña ya no se puede
 * cancelar. El plazo se comprueba con la salida bloqueada.
 *
 * Devuelve null si el pedido no existe o es de otro cliente (-> 404).
 */
export const MENSAJE_FUERA_DE_PLAZO = `Solo se puede cancelar hasta ${PLAZO_CANCELACION_DIAS} días antes de la salida`;

export const cancelarPedido = async ({ usuario, pedidoId }) => {
    if (!usuario || usuario.rol !== 'cliente' || !esId(pedidoId)) return null;

    // Sólo para saber de qué salida es; el estado se comprueba ya con la salida bloqueada
    const previo = await Pedido.findOne({
        where: { id: Number(pedidoId), usuario_id: usuario.id },
        attributes: ['id', 'salida_id']
    });
    if (!previo) return null;

    return db.transaction(async transaction => {
        const salida = await Salida.findByPk(previo.salida_id, { lock: transaction.LOCK.UPDATE, transaction });
        const pedido = await Pedido.findByPk(previo.id, { lock: transaction.LOCK.UPDATE, transaction });

        if (pedido.estado === ESTADOS.cancelado) {
            throw new ErrorReserva('Este pedido ya está cancelado');
        }
        if (!dentroDePlazo(salida)) {
            throw new ErrorReserva(MENSAJE_FUERA_DE_PLAZO);
        }

        await pedido.update({ estado: ESTADOS.cancelado, cancelado_en: new Date() }, { transaction });
        await salida.increment('disponibles', { by: pedido.plazas, transaction });
        return { pedido, salida };
    });
};
