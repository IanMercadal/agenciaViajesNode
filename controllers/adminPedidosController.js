import { Viaje, Salida, Usuario, Pedido } from '../models/asociaciones.js';

// GET /admin/pedidos: todos los pedidos, más recientes primero, con su salida y su viaje
export const listadoPedidos = async (req, res) => {
    const pedidos = await Pedido.findAll({
        include: [
            { model: Usuario, as: 'usuario', attributes: ['nombre', 'email'] },
            {
                model: Salida, as: 'salida', attributes: ['fecha_ida', 'fecha_vuelta'],
                include: [{ model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] }]
            }
        ],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    });

    res.render('admin/pedidos', {
        pagina: 'Pedidos',
        pedidos
    });
};
