import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, enteroNoNegativo, precio, fecha } from './validaciones.js';

// Salida: una fecha concreta de un viaje, con su precio y sus plazas libres.
// Las mismas normas existen como restricciones en db/init.sql (última barrera)
export const Salida = db.define('salidas', {
    viaje_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        validate: reglas('El viaje', function (valor) {
            if (!Number.isInteger(Number(valor)) || Number(valor) < 1) {
                throw new Error('El viaje no es válido');
            }
        })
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
    precio: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        validate: reglas('El precio', precio('El precio'))
    },
    disponibles: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
        validate: reglas('Las plazas disponibles', enteroNoNegativo('Las plazas disponibles'))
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
