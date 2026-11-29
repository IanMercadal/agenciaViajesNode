// Paginación de listados: lectura de ?pagina= y cálculo de la página (sin BD)

// ?pagina= válida: entero de 1 en adelante. Cualquier otra cosa es la página 1
// (no merece un 400: es un enlace mal copiado, no un dato que guardar)
export const leerPagina = valor => {
    const texto = String(valor ?? '');
    return /^[1-9]\d{0,5}$/.test(texto) ? Number(texto) : 1;
};

// Números que enseña el paginador: la primera, la última, la actual y sus dos
// vecinas; null marca un hueco ("…"). Ej.: 1 … 4 5 6 … 12
export const numerosDePagina = (pagina, totalPaginas) => {
    const visibles = [...new Set([1, pagina - 1, pagina, pagina + 1, totalPaginas])]
        .filter(n => n >= 1 && n <= totalPaginas)
        .sort((a, b) => a - b);
    return visibles.flatMap((n, i) => (i > 0 && n - visibles[i - 1] > 1 ? [null, n] : [n]));
};

/**
 * Datos de una página. Si la página pedida pasa de la última se usa la última,
 * así un enlace viejo (o borrar el último elemento de una página) no deja una
 * lista vacía. Con 0 elementos hay una sola página, vacía.
 */
export const paginar = ({ total, pagina = 1, porPagina }) => {
    const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
    const actual = Math.min(Math.max(1, pagina), totalPaginas);
    return {
        pagina: actual,
        totalPaginas,
        total,
        offset: (actual - 1) * porPagina,
        limit: porPagina,
        hayAnterior: actual > 1,
        haySiguiente: actual < totalPaginas,
        numeros: numerosDePagina(actual, totalPaginas)
    };
};

/**
 * Consulta paginada de un modelo de Sequelize: cuenta con el mismo where y trae
 * sólo las filas de la página. El orden debe ser estable (terminar en id) para
 * que ningún elemento salga en dos páginas ni se quede sin salir.
 *
 * Se cuenta aparte en lugar de usar findAndCountAll: con include, éste cuenta
 * filas del JOIN si no se le pasa distinct.
 */
export const consultaPaginada = async (Modelo, { where = {}, ...opciones }, { pagina, porPagina }) => {
    const total = await Modelo.count({ where });
    const paginacion = paginar({ total, pagina, porPagina });
    const filas = await Modelo.findAll({ where, ...opciones, limit: paginacion.limit, offset: paginacion.offset });
    return { filas, paginacion };
};

// Añade ?pagina=N (o &pagina=N) a una URL de redirección, salvo en la página 1.
// Así, tras cancelar o borrar desde la página 3, se vuelve a la página 3.
export const conPagina = (url, valor) => {
    const pagina = leerPagina(valor);
    if (pagina === 1) return url;
    return `${url}${url.includes('?') ? '&' : '?'}pagina=${pagina}`;
};
