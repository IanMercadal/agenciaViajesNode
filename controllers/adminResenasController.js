import { Viaje, Usuario, Testimonial } from '../models/asociaciones.js';
import { leerPagina, consultaPaginada, conPagina } from '../utils/paginacion.js';
import { POR_PAGINA_ADMIN } from './adminPedidosController.js';

// Moderación de reseñas desde el panel de administración

// GET /admin/resenas: todas las reseñas, más recientes primero (de 10 en 10)
export const listadoResenas = async (req, res) => {
    const { filas: resenas, paginacion } = await consultaPaginada(Testimonial, {
        include: [
            { model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] },
            { model: Usuario, as: 'usuario', attributes: ['email'] }
        ],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    }, { pagina: leerPagina(req.query.pagina), porPagina: POR_PAGINA_ADMIN });

    res.render('admin/resenas', {
        pagina: 'Reseñas',
        resenas,
        paginacion,
        aviso: req.query.ok === 'eliminada' ? 'Reseña eliminada' : null
    });
};

// POST /admin/resenas/:id/eliminar. Si era de un cliente, podrá volver a reseñar ese viaje.
export const eliminarResena = async (req, res, next) => {
    const id = String(req.params.id);
    const resena = /^\d+$/.test(id) ? await Testimonial.findByPk(Number(id)) : null;
    if (!resena) return next();

    await resena.destroy();
    // Vuelve a la página desde la que se borró (si se queda vacía, se muestra la última)
    res.redirect(conPagina('/admin/resenas?ok=eliminada', req.body?.pagina));
};
