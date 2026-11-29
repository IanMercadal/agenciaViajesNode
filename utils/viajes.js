import { readdirSync } from 'node:fs';
import { FORMATO_IMAGEN } from '../models/validaciones.js';

const CARPETA_DESTINOS = new URL('../public/img/destinos/', import.meta.url);

// "Viaje a Río de Janeiro" -> "viaje-a-rio-de-janeiro"
export const generarSlug = titulo => String(titulo ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')   // quita tildes y diacríticos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');

const versionGrande = imagen => imagen.replace(/(\.\w+)$/, '_ln$1');

// Imágenes de destinos que se pueden asignar a un viaje: formato válido, no son la
// versión grande (_ln) y tienen su versión grande, que usa la ficha del viaje.
export const imagenesDisponibles = () => {
    const archivos = new Set(readdirSync(CARPETA_DESTINOS));
    return [...archivos]
        .filter(nombre => FORMATO_IMAGEN.test(nombre))
        .filter(nombre => !/_ln\.\w+$/.test(nombre))
        .filter(nombre => archivos.has(versionGrande(nombre)))
        .sort();
};

// Las fechas se tratan en UTC, igual que formatearFecha, para que no dependan
// de la zona horaria del equipo donde se ejecuta la aplicación.
const FORMATO_FECHA_FORMULARIO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const fechaDesdeFormulario = valor => {
    if (typeof valor !== 'string' || !FORMATO_FECHA_FORMULARIO.test(valor)) {
        return null;
    }
    const fecha = new Date(`${valor}:00Z`);
    // Rechaza fechas inexistentes que JS "corregiría" (p. ej. 30 de febrero -> 2 de marzo)
    if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 16) !== valor) {
        return null;
    }
    return fecha;
};

export const fechaParaFormulario = fecha => {
    const valor = fecha instanceof Date ? fecha : new Date(fecha);
    return Number.isNaN(valor.getTime()) ? '' : valor.toISOString().slice(0, 16);
};
