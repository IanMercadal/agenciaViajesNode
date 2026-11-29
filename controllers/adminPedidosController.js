import { Viaje, Salida, Usuario, Pedido } from '../models/asociaciones.js';
import { leerPagina, consultaPaginada } from '../utils/paginacion.js';

export const POR_PAGINA_ADMIN = 10;

// GET /admin/pedidos: todos los pedidos, más recientes primero, con su salida y su viaje (de 10 en 10)
export const listadoPedidos = async (req, res) => {
    const { filas: pedidos, paginacion } = await consultaPaginada(Pedido, {
        include: [
            { model: Usuario, as: 'usuario', attributes: ['nombre', 'email'] },
            {
                model: Salida, as: 'salida', attributes: ['fecha_ida', 'fecha_vuelta'],
                include: [{ model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] }]
            }
        ],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    }, { pagina: leerPagina(req.query.pagina), porPagina: POR_PAGINA_ADMIN });

    res.render('admin/pedidos', {
        pagina: 'Pedidos',
        pedidos,
        paginacion
    });
};
