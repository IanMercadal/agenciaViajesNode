import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, texto, formato, recortar } from './validaciones.js';

// Imágenes secundarias que admite la galería de un viaje (la principal es viajes.imagen)
export const MAX_SECUNDARIAS = 4;

// Ruta relativa a /img: 'galeria/…' (de ejemplo, en el repo) o 'subidas/…'
// (subidas desde el panel, con nombre generado por el servidor)
export const FORMATO_RUTA_GALERIA = /^(galeria|subidas)\/[a-z0-9_-]+\.(jpe?g|png|webp)$/;

const ordenValido = function (valor) {
    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < 0 || numero >= MAX_SECUNDARIAS) {
        throw new Error(`El orden debe estar entre 0 y ${MAX_SECUNDARIAS - 1}`);
    }
};

// Imagen de la galería de un viaje. Las mismas normas existen en db/init.sql.
export const ViajeImagen = db.define('viaje_imagenes', {
    viaje_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false
    },
    ruta: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: reglas('El archivo de la imagen', formato('El archivo de la imagen', FORMATO_RUTA_GALERIA))
    },
    alt: {
        type: DataTypes.STRING(160),
        allowNull: false,
        set: recortar('alt'),
        validate: reglas('El texto alternativo', texto('El texto alternativo', 5, 160))
    },
    orden: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: false,
        validate: reglas('El orden', ordenValido)
    }
}, {
    timestamps: true,
    createdAt: 'creado_en',
    updatedAt: false
});
