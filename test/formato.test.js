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
    assert.ok(texto(res.text).includes('38.000 €'));
    assert.ok(!res.text.includes('Dolares'));
});
