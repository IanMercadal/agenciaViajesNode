import { ValidationError, UniqueConstraintError } from 'sequelize';
import { Viaje, Salida, Pedido, Testimonial } from '../models/asociaciones.js';
import { SOLO_CONFIRMADOS } from '../models/Pedido.js';
import { haTerminado } from '../utils/formato.js';

// Error de negocio con uno o varios mensajes que se muestran tal cual al usuario
export class ErrorResena extends Error {
    constructor(mensajes) {
        const lista = [].concat(mensajes);
        super(lista.join('. '));
        this.name = 'ErrorResena';
        this.mensajes = lista;
    }
}

const YA_RESENADO = 'Ya has reseñado este viaje';
export const AUN_NO = 'Podrás opinar cuando vuelvas del viaje';

/**
 * Pedido confirmado de un cliente con su salida y su viaje (uno cancelado no da
 * derecho a reseñar). Devuelve null si el id no es válido o el pedido es de otra
 * persona: así no se distingue un pedido ajeno de uno inexistente (ambos 404).
 */
export const pedidoDelCliente = async (usuario, id) => {
    if (!usuario || usuario.rol !== 'cliente' || !/^\d+$/.test(String(id ?? ''))) return null;
    return Pedido.findOne({
        where: { id: Number(id), usuario_id: usuario.id, ...SOLO_CONFIRMADOS },
        include: [{ model: Salida, as: 'salida', include: [{ model: Viaje, as: 'viaje' }] }]
    });
};

// Reseña que un cliente ha escrito de un viaje (o null)
export const resenaDelCliente = (usuario, viajeId) =>
    Testimonial.findOne({ where: { usuario_id: usuario.id, viaje_id: viajeId } });

// Se reseña después de volver: la salida del pedido tiene que haber terminado
export const puedeResenar = pedido => haTerminado(pedido.salida);

/**
 * Publica la reseña de un viaje desde uno de los pedidos del cliente: una por
 * cliente y viaje (aunque tenga varios pedidos o salidas de ese viaje), sólo
 * cuando ya ha vuelto, y firmada con su nombre. La clave única
 * (usuario_id, viaje_id) de la BD cubre dos envíos simultáneos.
 */
export const publicarResena = async ({ usuario, pedido, puntuacion, mensaje }) => {
    if (!usuario || usuario.rol !== 'cliente' || !pedido || pedido.usuario_id !== usuario.id) {
        throw new ErrorResena('Solo puedes reseñar tus propios pedidos');
    }
    if (!puedeResenar(pedido)) {
        throw new ErrorResena(AUN_NO);
    }
    const viajeId = pedido.salida.viaje_id;
    if (await resenaDelCliente(usuario, viajeId)) {
        throw new ErrorResena(YA_RESENADO);
    }

    // "4" -> 4; vacío -> null ("Campo obligatorio"); cualquier otro texto se deja
    // tal cual para que el modelo responda con su mensaje
    const estrellas = String(puntuacion ?? '').trim();

    const resena = Testimonial.build({
        viaje_id: viajeId,
        usuario_id: usuario.id,
        nombre: usuario.nombre,
        puntuacion: estrellas === '' ? null : /^\d+$/.test(estrellas) ? Number(estrellas) : estrellas,
        mensaje: String(mensaje ?? '')
    });

    try {
        return await resena.save();
    } catch (error) {
        // UniqueConstraintError hereda de ValidationError: va primero
        if (error instanceof UniqueConstraintError) throw new ErrorResena(YA_RESENADO);
        if (error instanceof ValidationError) throw new ErrorResena(error.errors.map(e => e.message));
        throw error;
    }
};
