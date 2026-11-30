import { Viaje, Salida, Testimonial, ViajeImagen } from '../models/asociaciones.js';
import { fn, col } from 'sequelize';
import { UMBRAL_POCAS_PLAZAS } from '../utils/formato.js';
import { PLAZAS_POR_PEDIDO, PLAZAS_POR_CLIENTE } from '../models/Pedido.js';
import { plazasDelCliente } from '../servicios/reservas.js';
import { viajesEnVenta, salidasFuturas, SALIDA_FUTURA } from '../servicios/catalogo.js';
import { leerPagina, paginar, consultaPaginada } from '../utils/paginacion.js';

// Elementos por página de los listados públicos
export const POR_PAGINA = { viajes: 9, testimoniales: 9, opiniones: 3 };

// Los errores de las funciones async los recoge Express 5 y llegan al
// middleware de errores de app.js

// Reseñas con su viaje, las más recientes primero (el id desempata: orden estable)
const CONSULTA_RESENAS = {
    include: [{ model: Viaje, as: 'viaje', attributes: ['titulo', 'slug'] }],
    order: [['creado_en', 'DESC'], ['id', 'DESC']]
};
const resenasRecientes = limit => Testimonial.findAll({ ...CONSULTA_RESENAS, limit });

const paginaInicio = async (req, res) => {
    // Los 3 viajes con la salida más próxima y las 3 últimas reseñas, en paralelo
    const [viajes, testimoniales] = await Promise.all([
        viajesEnVenta({ limite: 3 }),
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
    // Cifras reales de la agencia: destinos en venta y plazas libres de las salidas futuras
    const [destinos, plazas, opiniones] = await Promise.all([
        viajesEnVenta().then(viajes => viajes.length),
        Salida.sum('disponibles', { where: SALIDA_FUTURA() }),
        Testimonial.count()
    ]);

    res.render('nosotros', {
        pagina: 'Nosotros',
        cifras: {
            destinos,
            plazas: plazas ?? 0, // sum() devuelve null si no hay salidas
            opiniones
        }
    });
};

// El catálogo se ordena en memoria por la próxima salida (servicios/catalogo.js),
// así que se pagina con slice: correcto con decenas de viajes; con miles habría
// que ordenar y paginar en SQL.
const paginaViajes = async (req, res) => {
    const todos = await viajesEnVenta();
    const paginacion = paginar({ total: todos.length, pagina: leerPagina(req.query.pagina), porPagina: POR_PAGINA.viajes });

    res.render('viajes', {
        pagina: 'Próximos Viajes',
        viajes: todos.slice(paginacion.offset, paginacion.offset + paginacion.limit),
        paginacion
    });
};

const paginaTestimoniales = async (req, res) => {
    const { filas: testimoniales, paginacion } = await consultaPaginada(Testimonial, CONSULTA_RESENAS, {
        pagina: leerPagina(req.query.pagina), porPagina: POR_PAGINA.testimoniales
    });

    res.render('testimoniales', {
        pagina: 'Testimoniales',
        testimoniales,
        paginacion
    });
};

// Valoración media de un viaje y una página de sus reseñas, de 3 en 3 y las más
// recientes primero (sin el viaje: en su propia ficha el enlace sobra)
const resenasDelViaje = async (viajeId, pagina = 1) => {
    const [resumen, { filas, paginacion }] = await Promise.all([
        Testimonial.findOne({
            attributes: [[fn('AVG', col('puntuacion')), 'media'], [fn('COUNT', col('id')), 'total']],
            where: { viaje_id: viajeId },
            raw: true
        }),
        consultaPaginada(Testimonial, {
            where: { viaje_id: viajeId },
            order: [['creado_en', 'DESC'], ['id', 'DESC']]
        }, { pagina, porPagina: POR_PAGINA.opiniones })
    ]);
    const total = Number(resumen?.total ?? 0);
    const media = total > 0 ? Math.round(Number(resumen.media) * 10) / 10 : null; // un decimal
    return { valoracion: { total, media }, resenas: filas, paginacionOpiniones: paginacion };
};

// La versión grande de cada imagen lleva el sufijo _ln antes de la extensión:
// destinos_canada.jpg -> destinos_canada_ln.jpg
export const nombreImagenGrande = imagen => imagen.replace(/(\.\w+)$/, '_ln$1');

// Salida que se muestra en la ficha: la pedida en la URL (?salida=ID) si es una
// salida futura de este viaje; si no, la primera con plazas; si no, la primera.
const elegirSalida = (salidas, salidaId) =>
    salidas.find(s => String(s.id) === String(salidaId ?? ''))
    ?? salidas.find(s => s.disponibles > 0)
    ?? salidas[0]
    ?? null;

// Datos de la ficha de un viaje (también los usa la reserva para volver a
// mostrar la ficha con un error). null si el slug no existe. Si la ve un
// cliente, el máximo a reservar descuenta las plazas que ya tiene en la salida.
export const datosDeFicha = async (slug, usuario = null, salidaId = null, paginaOpiniones = 1) => {
    // El viaje y hasta 3 destinos más en venta para "Otros destinos", en paralelo
    const [viaje, otrosViajes] = await Promise.all([
        Viaje.findOne({ where: { slug } }),
        viajesEnVenta({ excluirSlug: slug, limite: 3 })
    ]);

    if (!viaje) return null;

    const salidas = await salidasFuturas(viaje.id);
    const salida = elegirSalida(salidas, salidaId);

    const esCliente = usuario?.rol === 'cliente';
    const [{ valoracion, resenas, paginacionOpiniones }, yaReservadas, imagenes] = await Promise.all([
        resenasDelViaje(viaje.id, paginaOpiniones),
        esCliente && salida ? plazasDelCliente(usuario.id, salida.id) : 0,
        // Galería: las imágenes secundarias, en su orden
        ViajeImagen.findAll({ where: { viaje_id: viaje.id }, order: [['orden', 'ASC'], ['id', 'ASC']] })
    ]);
    const puedeReservar = Math.max(PLAZAS_POR_CLIENTE - yaReservadas, 0);

    return {
        pagina: viaje.titulo, // título de la pestaña
        viaje,
        salidas,
        salida,
        imagenGrande: nombreImagenGrande(viaje.imagen),
        imagenes,
        pocasPlazas: salida ? salida.disponibles <= UMBRAL_POCAS_PLAZAS : false,
        umbralPocasPlazas: UMBRAL_POCAS_PLAZAS,
        maxPlazas: salida ? Math.min(PLAZAS_POR_PEDIDO.max, puedeReservar, salida.disponibles) : 0,
        plazasDelCliente: yaReservadas,
        limiteAlcanzado: esCliente && puedeReservar === 0,
        valoracion,
        resenas,
        paginacionOpiniones,
        // La fecha elegida en la URL (sólo si es válida), para conservarla al pasar de página
        salidaEnUrl: salida && String(salida.id) === String(salidaId ?? '') ? salida.id : null,
        otrosViajes
    };
};

// Muestra viaje por su slug (y la salida elegida con ?salida=ID)
const paginaDetalleViaje = async (req, res, next) => {
    const datos = await datosDeFicha(req.params.slug, req.usuario, req.query.salida, leerPagina(req.query.opiniones));

    // Slug inexistente -> 404
    if (!datos) {
        return next();
    }

    res.render('viaje', datos);
};

export {
    paginaInicio,
    paginaNosotros,
    paginaViajes,
    paginaTestimoniales,
    paginaDetalleViaje
};
