import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, texto, formato, recortar, FORMATO_CORREO } from './validaciones.js';
import { FORMATO_HASH } from '../utils/password.js';

export const ROLES = ['cliente', 'admin'];

// Las mismas normas existen como restricciones en db/init.sql (última barrera).
// La contraseña en claro nunca llega al modelo: sólo su hash (utils/password.js).
export const Usuario = db.define('usuarios', {
    nombre: {
        type: DataTypes.STRING(60),
        allowNull: false,
        set: recortar('nombre'),
        validate: reglas('El nombre', texto('El nombre', 2, 60))
    },
    email: {
        type: DataTypes.STRING(254),
        allowNull: false,
        unique: true,
        set(valor) {
            this.setDataValue('email', typeof valor === 'string' ? valor.trim().toLowerCase() : valor);
        },
        validate: reglas('El correo', formato('El correo', FORMATO_CORREO, 254))
    },
    password_hash: {
        type: DataTypes.STRING(255),
        allowNull: false,
        validate: reglas('La contraseña', formato('El formato de la contraseña cifrada', FORMATO_HASH))
    },
    rol: {
        type: DataTypes.ENUM(...ROLES),
        allowNull: false,
        defaultValue: 'cliente',
        validate: reglas('El rol', function (valor) {
            if (!ROLES.includes(valor)) {
                throw new Error('El rol no es válido');
            }
        })
    }
}, {
    timestamps: true,
    createdAt: 'creado_en',
    updatedAt: false
});

// Nunca exponer el hash al serializar
Usuario.prototype.toJSON = function () {
    const { password_hash, ...datos } = this.get();
    return datos;
};
