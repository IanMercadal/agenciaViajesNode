import { Viaje, Usuario, Pedido } from '../models/asociaciones.js';

// GET /admin/pedidos: todos los pedidos, más recientes primero
export const listadoPedidos = async (req, res) => {
    const pedidos = await Pedido.findAll({
        include: [
            { model: Usuario, as: 'usuario', attributes: ['nombre', 'email'] },
            { model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] }
        ],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    });

    res.render('admin/pedidos', {
        pagina: 'Pedidos',
        pedidos
    });
};
