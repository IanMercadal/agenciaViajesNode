import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, texto, recortar } from './validaciones.js';

export const PUNTUACION = { min: 1, max: 5 };

const idValido = etiqueta => function (valor) {
    if (!Number.isInteger(Number(valor)) || Number(valor) < 1) {
        throw new Error(`${etiqueta} no es válido`);
    }
};

// Reseña de un viaje. Las escritas por un cliente llevan su usuario (una por
// cliente y viaje); las de demostración no. Las mismas normas existen en db/init.sql.
export const Testimonial = db.define('testimoniales', {
    viaje_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        validate: reglas('El viaje', idValido('El viaje'))
    },
    usuario_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        // Sequelize ejecuta los validadores propios también con null: sin usuario es válido
        validate: {
            regla(valor) {
                if (valor !== null && valor !== undefined) idValido('El cliente')(valor);
            }
        }
    },
    nombre: {
        type: DataTypes.STRING(60),
        allowNull: false,
        set: recortar('nombre'),
        validate: reglas('El nombre', texto('El nombre', 2, 60))
    },
    puntuacion: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: false,
        validate: reglas('La puntuación', function (valor) {
            const numero = Number(valor);
            if (!Number.isInteger(numero) || numero < PUNTUACION.min || numero > PUNTUACION.max) {
                throw new Error(`La puntuación debe estar entre ${PUNTUACION.min} y ${PUNTUACION.max} estrellas`);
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
