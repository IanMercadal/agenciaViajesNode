import multer from 'multer';
import { ViajeImagen } from '../models/asociaciones.js';
import { MAX_SECUNDARIAS } from '../models/ViajeImagen.js';
import {
    subirImagen, moverImagen, eliminarImagen, ErrorGaleria, TAMANO_MAXIMO
} from '../servicios/galeria.js';
import { buscarViaje } from './adminViajesController.js';

// Galería de un viaje desde el panel: sus imágenes secundarias (la principal se
// elige al editar el viaje).

const AVISOS = {
    subida: 'Imagen subida',
    ordenada: 'Orden actualizado',
    eliminada: 'Imagen eliminada'
};

// El archivo se recibe en memoria (máximo 2 MB y uno por petición) y sólo se
// escribe en disco cuando el servicio lo ha validado todo
const recibirArchivo = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TAMANO_MAXIMO, files: 1, fields: 5, fieldSize: 10 * 1024 }
}).single('imagen');

const imagenesDe = viajeId => ViajeImagen.findAll({
    where: { viaje_id: viajeId },
    order: [['orden', 'ASC'], ['id', 'ASC']]
});

const pintarGaleria = async (res, viaje, extra = {}) => {
    res.render('admin/galeria', {
        pagina: 'Galería',
        viaje,
        imagenes: await imagenesDe(viaje.id),
        max: MAX_SECUNDARIAS,
        ...extra
    });
};

// GET /admin/viajes/:id/galeria
export const paginaGaleria = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();
    await pintarGaleria(res, viaje, { aviso: AVISOS[req.query.ok] ?? null });
};

// POST /admin/viajes/:id/galeria (1/2): recibe el archivo. Si supera el tamaño o
// llega mal formado se responde aquí (413/400) sin haber hecho nada más.
export const recibirImagen = (req, res, next) => {
    const errorDeSubida = async error => {
        if (!error) return next();
        if (!(error instanceof multer.MulterError)) return next(error);

        const viaje = await buscarViaje(req.params.id);
        if (!viaje) return next();
        const demasiadoGrande = error.code === 'LIMIT_FILE_SIZE';
        res.status(demasiadoGrande ? 413 : 400);
        await pintarGaleria(res, viaje, {
            errores: [demasiadoGrande ? 'La imagen supera el tamaño máximo de 2 MB' : 'El formulario no es válido: sube una sola imagen'],
            alt: req.body?.alt
        });
    };
    // multer usa un callback: los fallos de la parte async van al middleware de errores
    recibirArchivo(req, res, error => errorDeSubida(error).catch(next));
};

// POST /admin/viajes/:id/galeria (2/2): con el token CSRF ya comprobado (verificarCsrf)
export const guardarImagen = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    try {
        const imagen = await subirImagen({ viajeId: viaje.id, archivo: req.file, alt: req.body?.alt });
        if (!imagen) return next();
    } catch (error) {
        if (!(error instanceof ErrorGaleria)) throw error;
        res.status(400);
        return pintarGaleria(res, viaje, { errores: error.mensajes, alt: req.body?.alt });
    }
    res.redirect(`/admin/viajes/${viaje.id}/galeria?ok=subida`);
};

// POST /admin/imagenes/:id/subir y /bajar
const mover = direccion => async (req, res, next) => {
    const viajeId = await moverImagen({ imagenId: req.params.id, direccion });
    if (!viajeId) return next();
    res.redirect(`/admin/viajes/${viajeId}/galeria?ok=ordenada`);
};
export const subirPosicion = mover('subir');
export const bajarPosicion = mover('bajar');

// POST /admin/imagenes/:id/eliminar
export const borrarImagen = async (req, res, next) => {
    const viajeId = await eliminarImagen(req.params.id);
    if (!viajeId) return next();
    res.redirect(`/admin/viajes/${viajeId}/galeria?ok=eliminada`);
};
