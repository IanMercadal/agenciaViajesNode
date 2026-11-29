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
