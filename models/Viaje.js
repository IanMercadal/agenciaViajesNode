import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import {
    reglas, texto, formato, enteroNoNegativo, precio, fecha, recortar,
    FORMATO_SLUG, FORMATO_IMAGEN
} from './validaciones.js';

// Las mismas normas existen como restricciones en db/init.sql (última barrera)
export const Viaje = db.define('viajes', {
    titulo: {
        type: DataTypes.STRING(120),
        allowNull: false,
        set: recortar('titulo'),
        validate: reglas('El título', texto('El título', 3, 120))
    },
    precio: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        validate: reglas('El precio', precio('El precio'))
    },
    fecha_ida: {
        type: DataTypes.DATE,
        allowNull: false,
        validate: reglas('La fecha de inicio', fecha('La fecha de inicio'))
    },
    fecha_vuelta: {
        type: DataTypes.DATE,
        allowNull: false,
        validate: reglas('La fecha de fin', fecha('La fecha de fin'))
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
    disponibles: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
        validate: reglas('Las plazas disponibles', enteroNoNegativo('Las plazas disponibles'))
    },
    slug: {
        type: DataTypes.STRING(120),
        allowNull: false,
        unique: true,
        validate: reglas('El slug', formato('El slug', FORMATO_SLUG, 120))
    }
}, {
    validate: {
        fechasCoherentes() {
            if (this.fecha_ida && this.fecha_vuelta &&
                new Date(this.fecha_vuelta) <= new Date(this.fecha_ida)) {
                throw new Error('La fecha de fin del viaje debe ser posterior a la de inicio');
            }
        }
    }
});
