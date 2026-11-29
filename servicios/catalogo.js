import { Op } from 'sequelize';
import { Viaje, Salida } from '../models/asociaciones.js';

// Salidas que aún se pueden reservar: las que no han empezado
export const SALIDA_FUTURA = () => ({ fecha_ida: { [Op.gt]: new Date() } });

// Añade al viaje el resumen de sus salidas futuras (ya ordenadas por fecha):
// la próxima, el precio "desde", cuántas hay y las plazas libres en total
const conResumen = viaje => {
    const salidas = viaje.salidas;
    viaje.proxima = salidas[0];
    viaje.desde = Math.min(...salidas.map(s => Number(s.precio)));
    viaje.numSalidas = salidas.length;
    viaje.plazasLibres = salidas.reduce((total, s) => total + s.disponibles, 0);
    return viaje;
};

/**
 * Viajes en venta: los que tienen alguna salida futura, ordenados por su próxima
 * salida. Un viaje sin salidas futuras no aparece en el catálogo.
 */
export const viajesEnVenta = async ({ excluirSlug, limite } = {}) => {
    const viajes = await Viaje.findAll({
        where: excluirSlug ? { slug: { [Op.ne]: excluirSlug } } : {},
        include: [{ model: Salida, as: 'salidas', where: SALIDA_FUTURA(), required: true }],
        order: [[{ model: Salida, as: 'salidas' }, 'fecha_ida', 'ASC'], [{ model: Salida, as: 'salidas' }, 'id', 'ASC']]
    });
    const ordenados = viajes.map(conResumen)
        .sort((a, b) => new Date(a.proxima.fecha_ida) - new Date(b.proxima.fecha_ida));
    return limite ? ordenados.slice(0, limite) : ordenados;
};

// Salidas futuras de un viaje, de la más próxima a la más lejana
export const salidasFuturas = viajeId => Salida.findAll({
    where: { viaje_id: viajeId, ...SALIDA_FUTURA() },
    order: [['fecha_ida', 'ASC'], ['id', 'ASC']]
});
