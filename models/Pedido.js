import { DataTypes } from 'sequelize';
import db from '../config/db.js';
import { reglas, precio } from './validaciones.js';

export const PLAZAS_POR_PEDIDO = { min: 1, max: 5 };

// Máximo de plazas que un cliente puede acumular en un mismo viaje (sumando sus pedidos)
export const PLAZAS_POR_CLIENTE = 5;

// Un pedido cancelado se conserva; sus plazas dejan de contar como vendidas
export const ESTADOS = { confirmado: 'confirmado', cancelado: 'cancelado' };

// Filtro para sumar o comprobar sólo los pedidos que cuentan (los confirmados)
export const SOLO_CONFIRMADOS = { estado: ESTADOS.confirmado };

// Pedido (reserva) de un cliente. Las mismas normas existen en db/init.sql.
export const Pedido = db.define('pedidos', {
    usuario_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        validate: reglas('El cliente', function (valor) {
            if (!Number.isInteger(Number(valor)) || Number(valor) < 1) {
                throw new Error('El cliente no es válido');
            }
        })
    },
    salida_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        validate: reglas('La salida', function (valor) {
            if (!Number.isInteger(Number(valor)) || Number(valor) < 1) {
                throw new Error('La salida no es válida');
            }
        })
    },
    plazas: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: false,
        validate: reglas('El número de plazas', function (valor) {
            const n = Number(valor);
            if (!Number.isInteger(n) || n < PLAZAS_POR_PEDIDO.min || n > PLAZAS_POR_PEDIDO.max) {
                throw new Error(`El número de plazas debe estar entre ${PLAZAS_POR_PEDIDO.min} y ${PLAZAS_POR_PEDIDO.max}`);
            }
        })
    },
    precio_unitario: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        validate: reglas('El precio', precio('El precio'))
    },
    total: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        validate: reglas('El total', precio('El total'))
    },
    estado: {
        type: DataTypes.ENUM(ESTADOS.confirmado, ESTADOS.cancelado),
        allowNull: false,
        defaultValue: ESTADOS.confirmado,
        validate: {
            isIn: { args: [Object.values(ESTADOS)], msg: 'El estado del pedido no es válido' }
        }
    },
    cancelado_en: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    timestamps: true,
    createdAt: 'creado_en',
    updatedAt: false,
    validate: {
        // Se compara en céntimos para evitar errores de coma flotante
        totalCoherente() {
            const centimos = valor => Math.round(Number(valor) * 100);
            if (centimos(this.total) !== centimos(this.precio_unitario) * Number(this.plazas)) {
                throw new Error('El total no coincide con el precio por las plazas');
            }
        },
        // Cancelado <=> tiene fecha de cancelación (también es una CHECK en la BD)
        cancelacionCoherente() {
            if ((this.estado === ESTADOS.cancelado) !== (this.cancelado_en != null)) {
                throw new Error('Un pedido cancelado debe tener fecha de cancelación y uno confirmado no');
            }
        }
    }
});
