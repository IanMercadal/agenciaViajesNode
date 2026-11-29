import { reservar, ErrorReserva } from '../servicios/reservas.js';
import { datosDeFicha } from './paginasController.js';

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
