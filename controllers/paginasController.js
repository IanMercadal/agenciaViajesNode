import {Viaje} from '../models/Viaje.js';
import { Testimonial } from '../models/Testimoniales.js';
import '../models/asociaciones.js';
import { Op, fn, col } from 'sequelize';
import { UMBRAL_POCAS_PLAZAS, haEmpezado } from '../utils/formato.js';
import { PLAZAS_POR_PEDIDO } from '../models/Pedido.js';

// Los errores de las funciones async los recoge Express 5 y llegan al
// middleware de errores de app.js

// Reseñas con su viaje, las más recientes primero
const resenasRecientes = limit => Testimonial.findAll({
    include: [{ model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] }],
    order: [['creado_en', 'DESC'], ['id', 'DESC']],
    limit
});

const paginaInicio = async (req, res) => { // req -> Lo que enviamos : res -> lo que nos responde

    // Consultar 3 viajes y las 3 últimas reseñas en paralelo
    const [viajes, testimoniales] = await Promise.all([
        Viaje.findAll({ limit: 3, order: [['fecha_ida', 'ASC']] }),
        resenasRecientes(3)
    ]);

    res.render('inicio', {
        pagina: 'Inicio',
        clase: 'home',
        viajes,
        testimoniales
    });
};

const paginaNosotros = async (req, res) => {
    // Cifras reales de la agencia, calculadas desde la base de datos
    const [destinos, plazas, opiniones] = await Promise.all([
        Viaje.count(),
        Viaje.sum('disponibles'),
        Testimonial.count()
    ]);

    res.render('nosotros', {
        pagina: 'Nosotros',
        cifras: {
            destinos,
            plazas: plazas ?? 0, // sum() devuelve null si no hay viajes
            opiniones
        }
    });
};

const paginaViajes = async (req, res) => {
    // Consultar BD
    const viajes = await Viaje.findAll({ order: [['fecha_ida', 'ASC']] });

    res.render('viajes', {
        pagina: 'Próximos Viajes',
        viajes,
    });
};

const paginaTestimoniales = async (req, res) => {
    const testimoniales = await resenasRecientes();

    res.render('testimoniales', {
        pagina: 'Testimoniales',
        testimoniales
    });
};

// Valoración media de un viaje y sus 3 reseñas más recientes (sin el viaje:
// en su propia ficha el enlace sobra)
const resenasDelViaje = async viajeId => {
    const [resumen, recientes] = await Promise.all([
        Testimonial.findOne({
            attributes: [[fn('AVG', col('puntuacion')), 'media'], [fn('COUNT', col('id')), 'total']],
            where: { viaje_id: viajeId },
            raw: true
        }),
        Testimonial.findAll({
            where: { viaje_id: viajeId },
            order: [['creado_en', 'DESC'], ['id', 'DESC']],
            limit: 3
        })
    ]);
    const total = Number(resumen?.total ?? 0);
    const media = total > 0 ? Math.round(Number(resumen.media) * 10) / 10 : null; // un decimal
    return { valoracion: { total, media }, resenas: recientes };
};

// La versión grande de cada imagen lleva el sufijo _ln antes de la extensión:
// destinos_canada.jpg -> destinos_canada_ln.jpg
export const nombreImagenGrande = imagen => imagen.replace(/(\.\w+)$/, '_ln$1');

// Datos de la ficha de un viaje (también los usa la reserva para volver a
// mostrar la ficha con un error). null si el slug no existe.
export const datosDeFicha = async slug => {
    // El viaje y hasta 3 destinos más para "Otros destinos", en paralelo
    const [viaje, otrosViajes] = await Promise.all([
        Viaje.findOne({ where: { slug } }),
        Viaje.findAll({
            where: { slug: { [Op.ne]: slug } },
            order: [['fecha_ida', 'ASC']],
            limit: 3
        })
    ]);

    if (!viaje) return null;

    const { valoracion, resenas } = await resenasDelViaje(viaje.id);

    return {
        pagina: viaje.titulo, // título de la pestaña
        viaje,
        imagenGrande: nombreImagenGrande(viaje.imagen),
        pocasPlazas: viaje.disponibles <= UMBRAL_POCAS_PLAZAS,
        empezado: haEmpezado(viaje),
        maxPlazas: Math.min(PLAZAS_POR_PEDIDO.max, viaje.disponibles),
        valoracion,
        resenas,
        otrosViajes
    };
};

// Muestra viaje por su slug
const paginaDetalleViaje = async (req, res, next) => {
    const datos = await datosDeFicha(req.params.slug);

    // Slug inexistente -> 404
    if (!datos) {
        return next();
    }

    res.render('viaje', datos);
}

export {
    paginaInicio,
    paginaNosotros,
    paginaViajes,
    paginaTestimoniales,
    paginaDetalleViaje
}
