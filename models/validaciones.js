// Validadores reutilizables para los modelos de Sequelize.
// Cada uno lanza un único mensaje en español por campo, para mostrarlo tal cual al usuario.

// Concordancia de género a partir del artículo de la etiqueta ("La descripción" -> "vacía")
const vacio = etiqueta => /^La\s/.test(etiqueta) ? 'vacía' : 'vacío';

export const texto = (etiqueta, min, max) => function (valor) {
    if (typeof valor !== 'string' || valor.trim() === '') {
        throw new Error(`${etiqueta} está ${vacio(etiqueta)}`);
    }
    if (valor.length < min || valor.length > max) {
        throw new Error(`${etiqueta} debe tener entre ${min} y ${max} caracteres`);
    }
};

export const formato = (etiqueta, expresion, max = 255) => function (valor) {
    if (typeof valor !== 'string' || valor.length > max || !expresion.test(valor)) {
        throw new Error(`${etiqueta} no es válido`);
    }
};

export const enteroNoNegativo = etiqueta => function (valor) {
    if (!Number.isInteger(Number(valor)) || Number(valor) < 0) {
        throw new Error(`${etiqueta}: debe ser un número entero mayor o igual que 0`);
    }
};

export const precio = etiqueta => function (valor) {
    const numero = Number(valor);
    if (!Number.isFinite(numero) || numero < 0 || Math.round(numero * 100) !== numero * 100) {
        throw new Error(`${etiqueta} debe ser un importe mayor o igual que 0 con dos decimales como máximo`);
    }
};

export const fecha = etiqueta => function (valor) {
    if (Number.isNaN(new Date(valor).getTime())) {
        throw new Error(`${etiqueta} no es una fecha válida`);
    }
};

// Setter que guarda el texto sin espacios al principio ni al final
export const recortar = campo => function (valor) {
    this.setDataValue(campo, typeof valor === 'string' ? valor.trim() : valor);
};

export const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const FORMATO_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const FORMATO_IMAGEN = /^[a-z0-9_-]+\.(jpe?g|png|webp)$/;

// Reglas de un campo obligatorio: mensaje en español si falta y la regla propia del campo
export const reglas = (etiqueta, regla) => ({
    notNull: { msg: `Campo obligatorio: ${etiqueta.charAt(0).toLowerCase()}${etiqueta.slice(1)}` },
    regla
});
