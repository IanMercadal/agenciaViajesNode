import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, ViajeImagen } from '../models/asociaciones.js';
import { MAX_SECUNDARIAS } from '../models/ViajeImagen.js';

// Galería de un viaje: subir, reordenar y borrar sus imágenes secundarias.
// Todas las operaciones bloquean primero el viaje (SELECT ... FOR UPDATE): así dos
// subidas a la vez no pasan del máximo y el orden queda siempre 0, 1, 2... sin huecos.

export const TAMANO_MAXIMO = 2 * 1024 * 1024; // 2 MB por imagen

const CARPETA_POR_DEFECTO = fileURLToPath(new URL('../public/img/subidas/', import.meta.url));

// Carpeta de las imágenes subidas. Configurable para que los tests usen una temporal.
export const carpetaSubidas = () => process.env.CARPETA_SUBIDAS || CARPETA_POR_DEFECTO;

export class ErrorGaleria extends Error {
    constructor(mensajes) {
        super(mensajes.join(' · '));
        this.mensajes = mensajes;
    }
}

// Tipo real del archivo según sus primeros bytes ("bytes mágicos"), no según la
// extensión ni el tipo que declara el navegador, que se pueden falsear.
export const detectarTipo = buffer => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
    if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png';
    if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    return null;
};

// Archivo en disco de una imagen subida. Las de ejemplo ('galeria/…') son del repo:
// devuelve null y nunca se borran.
const archivoSubido = ruta => (
    typeof ruta === 'string' && ruta.startsWith('subidas/')
        ? path.join(carpetaSubidas(), path.basename(ruta))
        : null
);

// Borra archivos subidos; si alguno ya no existe no es un error para el usuario
export const borrarArchivos = async rutas => {
    for (const archivo of rutas.map(archivoSubido).filter(Boolean)) {
        await unlink(archivo).catch(error => {
            if (error.code !== 'ENOENT') console.warn(`⚠️  No se pudo borrar ${archivo}: ${error.message}`);
        });
    }
};

// Rutas de las imágenes subidas de un viaje (para borrar sus archivos al borrar el viaje)
export const rutasSubidasDe = async viajeId => (
    await ViajeImagen.findAll({ where: { viaje_id: viajeId }, attributes: ['ruta'] })
).map(imagen => imagen.ruta).filter(ruta => archivoSubido(ruta));

const textoAlternativo = alt => {
    const valor = typeof alt === 'string' ? alt.trim() : '';
    return valor === '' ? null : valor;
};

// Errores del texto alternativo según el modelo (mismos mensajes que en la BD)
const erroresDelAlt = async alt => {
    try {
        await ViajeImagen.build({ alt }).validate({ fields: ['alt'] });
        return [];
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        return error.errors.map(e => e.message);
    }
};

/**
 * Sube una imagen a la galería del viaje. Nada se escribe en disco hasta que todo
 * está validado; el nombre lo genera el servidor (UUID + extensión del tipo real).
 * Si falla la BD después de escribir, se borra el archivo: ni filas sin archivo
 * ni archivos sueltos. Devuelve null si el viaje no existe.
 */
export const subirImagen = async ({ viajeId, archivo, alt }) => {
    const errores = [];
    const tipo = archivo ? detectarTipo(archivo.buffer) : null;
    if (!archivo) errores.push('Elige una imagen');
    else if (!tipo) errores.push('El archivo no es una imagen JPG, PNG o WebP válida');
    errores.push(...await erroresDelAlt(textoAlternativo(alt)));
    if (errores.length) throw new ErrorGaleria(errores);

    const ruta = `subidas/${randomUUID()}.${tipo}`;
    let escrito = null;
    try {
        return await db.transaction(async transaction => {
            const viaje = await Viaje.findByPk(viajeId, { lock: transaction.LOCK.UPDATE, transaction });
            if (!viaje) return null;

            const total = await ViajeImagen.count({ where: { viaje_id: viaje.id }, transaction });
            if (total >= MAX_SECUNDARIAS) {
                throw new ErrorGaleria([`La galería ya tiene sus ${MAX_SECUNDARIAS} imágenes secundarias: elimina una para subir otra`]);
            }

            await mkdir(carpetaSubidas(), { recursive: true });
            // 'wx': nunca sobrescribe un archivo existente
            await writeFile(archivoSubido(ruta), archivo.buffer, { flag: 'wx' });
            escrito = ruta;

            return ViajeImagen.create(
                { viaje_id: viaje.id, ruta, alt: textoAlternativo(alt), orden: total },
                { transaction }
            );
        });
    } catch (error) {
        // También si falla el COMMIT: el archivo escrito no debe quedarse suelto
        if (escrito) await borrarArchivos([escrito]);
        throw error;
    }
};

// Deja el orden como 0, 1, 2... siguiendo el orden de la lista
const renumerar = async (imagenes, transaction) => {
    for (const [orden, imagen] of imagenes.entries()) {
        if (imagen.orden !== orden) await imagen.update({ orden }, { transaction });
    }
};

// Imágenes del viaje en su orden, con el viaje ya bloqueado
const galeriaBloqueada = async (viajeId, transaction) => {
    await Viaje.findByPk(viajeId, { lock: transaction.LOCK.UPDATE, transaction });
    return ViajeImagen.findAll({
        where: { viaje_id: viajeId },
        order: [['orden', 'ASC'], ['id', 'ASC']],
        transaction
    });
};

const buscarImagen = id => (/^\d+$/.test(String(id ?? '')) ? ViajeImagen.findByPk(Number(id)) : null);

/**
 * Sube o baja una posición una imagen (intercambia su orden con la vecina).
 * En los extremos no hace nada. Devuelve el id del viaje, o null si no existe.
 */
export const moverImagen = async ({ imagenId, direccion }) => {
    const previa = await buscarImagen(imagenId);
    if (!previa) return null;

    await db.transaction(async transaction => {
        const imagenes = await galeriaBloqueada(previa.viaje_id, transaction);
        const i = imagenes.findIndex(imagen => imagen.id === previa.id);
        const j = direccion === 'subir' ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < imagenes.length) {
            [imagenes[i], imagenes[j]] = [imagenes[j], imagenes[i]];
        }
        await renumerar(imagenes, transaction);
    });
    return previa.viaje_id;
};

/**
 * Borra una imagen de la galería y reordena el resto. El archivo se borra después
 * del COMMIT, y sólo si es una subida (las de ejemplo son archivos del repo).
 * Devuelve el id del viaje, o null si la imagen no existe.
 */
export const eliminarImagen = async imagenId => {
    const previa = await buscarImagen(imagenId);
    if (!previa) return null;

    const ruta = await db.transaction(async transaction => {
        const imagenes = await galeriaBloqueada(previa.viaje_id, transaction);
        const imagen = imagenes.find(i => i.id === previa.id);
        if (!imagen) return null; // ya la borró otra petición
        await imagen.destroy({ transaction });
        await renumerar(imagenes.filter(i => i !== imagen), transaction);
        return imagen.ruta;
    });
    if (ruta) await borrarArchivos([ruta]);
    return previa.viaje_id;
};
