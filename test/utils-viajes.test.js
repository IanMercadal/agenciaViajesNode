import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    generarSlug, imagenesDisponibles, fechaDesdeFormulario, fechaParaFormulario
} from '../utils/viajes.js';

test('generarSlug quita tildes, pasa a minúsculas y separa con guiones', () => {
    assert.equal(generarSlug('Viaje a Río de Janeiro'), 'viaje-a-rio-de-janeiro');
    assert.equal(generarSlug('  Ruta   por  Japón & Corea!! '), 'ruta-por-japon-corea');
    assert.equal(generarSlug('Año nuevo en Cañón'), 'ano-nuevo-en-canon');
});

test('generarSlug devuelve vacío si no hay letras ni números', () => {
    assert.equal(generarSlug('¡¿!?'), '');
    assert.equal(generarSlug(undefined), '');
});

test('generarSlug no supera 120 caracteres ni termina en guion', () => {
    const slug = generarSlug(`${'palabra '.repeat(30)}`);
    assert.ok(slug.length <= 120);
    assert.ok(!slug.endsWith('-'));
});

test('imagenesDisponibles lista las imágenes con versión grande y sin las _ln', () => {
    const imagenes = imagenesDisponibles();
    for (const destino of ['canada', 'grecia', 'londres', 'paris', 'rio', 'roma']) {
        assert.ok(imagenes.includes(`destinos_${destino}.jpg`), destino);
    }
    assert.ok(imagenes.every(nombre => !nombre.includes('_ln')));
});

test('las fechas del formulario se interpretan en UTC y vuelven igual', () => {
    const fecha = fechaDesdeFormulario('2027-01-10T08:30');
    assert.equal(fecha.toISOString(), '2027-01-10T08:30:00.000Z');
    assert.equal(fechaParaFormulario(fecha), '2027-01-10T08:30');
});

test('una fecha vacía o mal formada se convierte en null', () => {
    for (const valor of ['', 'mañana', '2027-13-45T99:99', undefined, '2027-01-10', '2027-02-30T10:00']) {
        assert.equal(fechaDesdeFormulario(valor), null, String(valor));
    }
    assert.equal(fechaParaFormulario('no-es-fecha'), '');
});
