import './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { formatearFecha, formatearPrecio } from '../utils/formato.js';

after(async () => {
    await db.close();
});

// Intl usa espacios no separables: se normalizan para comparar
const texto = s => s.replace(/\s/g, ' ');

test('formatearFecha muestra la fecha en español y en UTC', () => {
    assert.equal(formatearFecha(new Date('2027-01-08T23:30:00Z')), '8 ene 2027');
    assert.equal(formatearFecha(null), '');
});

test('formatearPrecio muestra euros con separador de miles', () => {
    assert.equal(texto(formatearPrecio('38000')), '38.000 €');
    assert.equal(texto(formatearPrecio(1250.5)), '1250,5 €');
});

test('las vistas de viajes ya no muestran fechas en crudo', async () => {
    for (const ruta of ['/viajes', '/viajes/viaje-a-canada']) {
        const res = await request(app).get(ruta);
        assert.ok(!res.text.includes('GMT'), `${ruta} sin fechas crudas`);
    }
});

test('la ficha muestra el precio en euros', async () => {
    const res = await request(app).get('/viajes/viaje-a-canada');
    assert.ok(texto(res.text).includes('2400 €'));
    assert.ok(!res.text.includes('Dolares'));
});

test('resumir corta por palabra completa y añade puntos suspensivos sólo si recorta', async () => {
    const { resumir } = await import('../utils/formato.js');
    assert.equal(resumir('Texto corto.'), 'Texto corto.');
    const largo = 'Descubre la magia de Canadá, un destino donde la naturaleza y las grandes ciudades se unen para ofrecer experiencias inolvidables.';
    const resumen = resumir(largo, 100);
    assert.ok(resumen.endsWith('…'));
    assert.ok(resumen.length <= 101);
    assert.ok(largo.startsWith(resumen.slice(0, -1)), 'no parte palabras');
    assert.equal(resumir('una, dos, tres', 9), 'una, dos…');
});

test('las tarjetas de viajes no cortan palabras a la mitad', async () => {
    const res = await request(app).get('/viajes');
    const parrafos = [...res.text.matchAll(/fechas? disponibles?<\/p><p>([^<]+)<\/p><a class="btn btn-success/g)].map(m => m[1]);
    assert.equal(parrafos.length, 6);
    for (const p of parrafos) {
        assert.ok(!/\.\.$/.test(p) && (p.endsWith('…') || p.endsWith('.')), p);
    }
});

test('duracionEnDias cuenta los días naturales incluidos el inicio y el fin', async () => {
    const { duracionEnDias, textoDias } = await import('../utils/formato.js');
    assert.equal(duracionEnDias(new Date('2026-12-29T08:00:00Z'), new Date('2027-01-08T18:00:00Z')), 11);
    assert.equal(duracionEnDias('2027-05-18T09:00:00Z', '2027-05-18T22:00:00Z'), 1);
    assert.equal(duracionEnDias('no-es-fecha', '2027-01-01T00:00:00Z'), null);
    assert.equal(textoDias(1), '1 día');
    assert.equal(textoDias(11), '11 días');
});

test('textoPlazas e iniciales', async () => {
    const { textoPlazas, iniciales } = await import('../utils/formato.js');
    assert.equal(textoPlazas(1), '1 plaza');
    assert.equal(textoPlazas(12), '12 plazas');
    assert.equal(textoPlazas(0), '0 plazas');
    assert.equal(iniciales('Laura Gómez'), 'LG');
    assert.equal(iniciales('  ana  silva ramos '), 'AS');
    assert.equal(iniciales('Cristóbal'), 'C');
    assert.equal(iniciales(''), '');
});
