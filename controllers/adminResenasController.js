import { Viaje, Usuario, Testimonial } from '../models/asociaciones.js';

// Moderación de reseñas desde el panel de administración

// GET /admin/resenas: todas las reseñas, más recientes primero
export const listadoResenas = async (req, res) => {
    const resenas = await Testimonial.findAll({
        include: [
            { model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] },
            { model: Usuario, as: 'usuario', attributes: ['email'] }
        ],
        order: [['creado_en', 'DESC'], ['id', 'DESC']]
    });

    res.render('admin/resenas', {
        pagina: 'Reseñas',
        resenas,
        aviso: req.query.ok === 'eliminada' ? 'Reseña eliminada' : null
    });
};

// POST /admin/resenas/:id/eliminar. Si era de un cliente, podrá volver a reseñar ese viaje.
export const eliminarResena = async (req, res, next) => {
    const id = String(req.params.id);
    const resena = /^\d+$/.test(id) ? await Testimonial.findByPk(Number(id)) : null;
    if (!resena) return next();

    await resena.destroy();
    res.redirect('/admin/resenas?ok=eliminada');
};
