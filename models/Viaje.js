import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import {
    reglas, texto, formato, recortar, FORMATO_SLUG, FORMATO_IMAGEN
} from './validaciones.js';

// Viaje: el producto (destino, descripción e imagen). Sus fechas, precios y
// plazas están en sus salidas (models/Salida.js).
// Las mismas normas existen como restricciones en db/init.sql (última barrera)
export const Viaje = db.define('viajes', {
    titulo: {
        type: DataTypes.STRING(120),
        allowNull: false,
        set: recortar('titulo'),
        validate: reglas('El título', texto('El título', 3, 120))
    },
    imagen: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: reglas('El nombre de la imagen', formato('El nombre de la imagen', FORMATO_IMAGEN))
    },
    descripcion: {
        type: DataTypes.TEXT,
        allowNull: false,
        set: recortar('descripcion'),
        validate: reglas('La descripción', texto('La descripción', 10, 2000))
    },
    slug: {
        type: DataTypes.STRING(120),
        allowNull: false,
        unique: true,
        validate: reglas('El slug', formato('El slug', FORMATO_SLUG, 120))
    }
});
