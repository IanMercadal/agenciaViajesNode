// Formato de fechas y precios para las vistas (expuestos en res.locals desde app.js)

// Sequelize lee los DATETIME de MySQL como UTC: se formatean en UTC para mostrar
// exactamente el valor guardado, sea cual sea la zona horaria del equipo.
const formatoFecha = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeZone: 'UTC'
});

const formatoPrecio = new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
});

export const formatearFecha = fecha => {
    if (!fecha) return '';
    return formatoFecha.format(new Date(fecha));
};

export const formatearPrecio = precio => formatoPrecio.format(Number(precio));

// Resumen para las tarjetas: corta por palabra completa y añade "…" sólo si se recorta
export const resumir = (texto, maximo = 120) => {
    const limpio = String(texto ?? '').trim();
    if (limpio.length <= maximo) return limpio;
    const corte = limpio.slice(0, maximo + 1);
    const ultimoEspacio = corte.lastIndexOf(' ');
    const recortado = (ultimoEspacio > 0 ? corte.slice(0, ultimoEspacio) : limpio.slice(0, maximo))
        .replace(/[\s,.;:]+$/, '');
    return `${recortado}…`;
};
