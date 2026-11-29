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

// Días naturales del viaje, contando el de inicio y el de fin (fechas en UTC):
// del 29 dic al 8 ene -> 11 días
export const duracionEnDias = (inicio, fin) => {
    const dia = fecha => {
        const f = new Date(fecha);
        return Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate());
    };
    const dias = Math.round((dia(fin) - dia(inicio)) / 86_400_000) + 1;
    return Number.isFinite(dias) && dias > 0 ? dias : null;
};

export const textoDias = dias => dias === 1 ? '1 día' : `${dias} días`;

export const textoPlazas = plazas => Number(plazas) === 1 ? '1 plaza' : `${plazas} plazas`;

// "Laura Gómez" -> "LG"; un solo nombre -> su inicial
export const iniciales = nombre => String(nombre ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(parte => parte[0].toUpperCase())
    .join('');

// A partir de cuántas plazas (o menos) se avisa en la ficha de que quedan pocas
export const UMBRAL_POCAS_PLAZAS = 5;

// Una salida ha empezado cuando su fecha de inicio ya ha llegado: ya no se reserva ni se cancela
export const haEmpezado = (salida, ahora = new Date()) => new Date(salida.fecha_ida) <= ahora;

// Plazo de cancelación: hasta N días antes de la fecha de ida (inclusive)
export const PLAZO_CANCELACION_DIAS = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

// Último momento en que se puede cancelar una reserva de esta salida
export const limiteCancelacion = salida =>
    new Date(new Date(salida.fecha_ida).getTime() - PLAZO_CANCELACION_DIAS * DIA_MS);

// ¿Se puede cancelar todavía? A 7 días justos, sí; un instante después, no
export const dentroDePlazo = (salida, ahora = new Date()) => ahora <= limiteCancelacion(salida);

// Una salida ha terminado cuando su fecha de vuelta ya ha pasado: entonces se puede reseñar
export const haTerminado = (salida, ahora = new Date()) => new Date(salida.fecha_vuelta) <= ahora;
