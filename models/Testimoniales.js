import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, texto, recortar, FORMATO_CORREO } from './validaciones.js';

// Las mismas normas existen como restricciones en db/init.sql (última barrera)
export const Testimonial = db.define('testimoniales', {
    nombre: {
        type: DataTypes.STRING(60),
        allowNull: false,
        set: recortar('nombre'),
        validate: reglas('El nombre', texto('El nombre', 2, 60))
    },
    correo: {
        type: DataTypes.STRING(254),
        allowNull: false,
        set(valor) {
            this.setDataValue('correo', typeof valor === 'string' ? valor.trim().toLowerCase() : valor);
        },
        validate: reglas('El correo', function (valor) {
            if (typeof valor !== 'string' || valor === '') {
                throw new Error('El correo está vacío');
            }
            if (valor.length > 254 || !FORMATO_CORREO.test(valor)) {
                throw new Error('El correo no es válido');
            }
        })
    },
    mensaje: {
        type: DataTypes.STRING(500),
        allowNull: false,
        set: recortar('mensaje'),
        validate: reglas('El mensaje', texto('El mensaje', 10, 500))
    }
}, {
    // Fecha de creación gestionada por Sequelize (columna creado_en, sin fecha de actualización)
    timestamps: true,
    createdAt: 'creado_en',
    updatedAt: false
});
