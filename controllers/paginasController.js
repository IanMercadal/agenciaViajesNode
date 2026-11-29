import {Viaje} from '../models/Viaje.js';
import { Testimonial } from '../models/Testimoniales.js';
import { Op } from 'sequelize';
import { UMBRAL_POCAS_PLAZAS } from '../utils/formato.js';

// Los errores de las funciones async los recoge Express 5 y llegan al
// middleware de errores de app.js

const paginaInicio = async (req, res) => { // req -> Lo que enviamos : res -> lo que nos responde

    // Consultar 3 viajes y 3 testimoniales en paralelo
    const [viajes, testimoniales] = await Promise.all([
        Viaje.findAll({ limit: 3, order: [['fecha_ida', 'ASC']] }),
        Testimonial.findAll({limit: 3})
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
    const testimoniales = await Testimonial.findAll();

    res.render('testimoniales', {
        pagina: 'Testimoniales',
        testimoniales
    });
};

// La versión grande de cada imagen lleva el sufijo _ln antes de la extensión:
// destinos_canada.jpg -> destinos_canada_ln.jpg
export const nombreImagenGrande = imagen => imagen.replace(/(\.\w+)$/, '_ln$1');

// Muestra viaje por su slug
const paginaDetalleViaje = async (req, res, next) => {

    const {slug} = req.params;

    // El viaje y hasta 3 destinos más para "Otros destinos", en paralelo
    const [viaje, otrosViajes] = await Promise.all([
        Viaje.findOne({ where: { slug } }),
        Viaje.findAll({
            where: { slug: { [Op.ne]: slug } },
            order: [['fecha_ida', 'ASC']],
            limit: 3
        })
    ]);

    // Slug inexistente -> 404
    if (!viaje) {
        return next();
    }

    res.render('viaje', {
        pagina: viaje.titulo, // título de la pestaña
        viaje,
        imagenGrande: nombreImagenGrande(viaje.imagen),
        pocasPlazas: viaje.disponibles <= UMBRAL_POCAS_PLAZAS,
        otrosViajes
    })
}

export {
    paginaInicio,
    paginaNosotros,
    paginaViajes,
    paginaTestimoniales,
    paginaDetalleViaje
}
