import './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');

test('no queda texto de relleno (lorem ipsum)', async () => {
    for (const ruta of ['/', '/nosotros']) {
        const res = await request(app).get(ruta);
        assert.ok(!/lorem ipsum/i.test(res.text), `${ruta} sin lorem ipsum`);
    }
});

test('los tres iconos de Nosotros tienen títulos distintos', async () => {
    const res = await request(app).get('/nosotros');
    const titulos = [...res.text.matchAll(/<div class="tarjeta-valor"><img src="[^"]+" alt=""><h3>([^<]+)<\/h3>/g)].map(m => m[1].trim());
    assert.deepEqual(titulos, ['Seguridad', 'Destinos', 'Precios']);
});

test('la oferta de inicio usa el próximo viaje con un 5 % de descuento', async () => {
    const res = await request(app).get('/');
    assert.match(res.text, /<p class="titulo">Viaje a Canadá<\/p>/);
    // 38.000 € - 5 % = 36.100 €
    assert.ok(texto(res.text).includes('<p class="precio">36.100 €</p>'));
    assert.ok(!res.text.includes('2022'));
});
