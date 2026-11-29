import { ValidationError, UniqueConstraintError } from 'sequelize';
import { Viaje, Pedido, Testimonial } from '../models/asociaciones.js';

// Error de negocio con uno o varios mensajes que se muestran tal cual al usuario
export class ErrorResena extends Error {
    constructor(mensajes) {
        const lista = [].concat(mensajes);
        super(lista.join('. '));
        this.name = 'ErrorResena';
        this.mensajes = lista;
    }
}

const YA_RESENADO = 'Ya has reseñado este pedido';

/**
 * Pedido de un cliente con su viaje y su reseña (si la tiene).
 * Devuelve null si el id no es válido o el pedido es de otra persona: así no se
 * distingue un pedido ajeno de uno inexistente (ambos dan 404).
 */
export const pedidoDelCliente = async (usuario, id) => {
    if (!usuario || usuario.rol !== 'cliente' || !/^\d+$/.test(String(id ?? ''))) return null;
    return Pedido.findOne({
        where: { id: Number(id), usuario_id: usuario.id },
        include: [{ model: Viaje, as: 'viaje' }, { model: Testimonial, as: 'resena' }]
    });
};

/**
 * Publica la reseña de un pedido: una por pedido, del viaje de ese pedido y
 * firmada con el nombre del cliente. El UNIQUE de pedido_id en la BD cubre
 * dos envíos simultáneos del mismo formulario.
 */
export const publicarResena = async ({ usuario, pedido, puntuacion, mensaje }) => {
    if (!usuario || usuario.rol !== 'cliente' || !pedido || pedido.usuario_id !== usuario.id) {
        throw new ErrorResena('Solo puedes reseñar tus propios pedidos');
    }
    if (pedido.resena) {
        throw new ErrorResena(YA_RESENADO);
    }

    // "4" -> 4; vacío -> null ("Campo obligatorio"); cualquier otro texto se deja
    // tal cual para que el modelo responda con su mensaje
    const estrellas = String(puntuacion ?? '').trim();

    const resena = Testimonial.build({
        viaje_id: pedido.viaje_id,
        pedido_id: pedido.id,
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
