import { ValidationError, DatabaseError } from 'sequelize';

// Errores de MySQL causados por datos que no cumplen el esquema (no por un fallo del servidor)
const ERRORES_DE_DATOS_MYSQL = new Set([
    'ER_CHECK_CONSTRAINT_VIOLATED',
    'ER_DATA_TOO_LONG',
    'ER_BAD_NULL_ERROR',
    'ER_NO_DEFAULT_FOR_FIELD',
    'ER_TRUNCATED_WRONG_VALUE',
    'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
    'ER_WARN_DATA_OUT_OF_RANGE',
    'ER_DUP_ENTRY'
]);

// Código HTTP adecuado para un error: 4xx si la causa son los datos de la petición,
// 500 para todo lo demás (fallo de BD, error de programación...)
export const estadoHttpDelError = error => {
    // Incluye UniqueConstraintError
    if (error instanceof ValidationError) return 400;

    if (error instanceof DatabaseError && ERRORES_DE_DATOS_MYSQL.has(error.parent?.code)) return 400;

    // Errores de body-parser: 400 (malformado), 413 (demasiado grande), 415...
    if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) return error.status;

    return 500;
};
