import './helpers.js';
import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';

after(async () => {
    await db.close();
});

test('un slug inexistente devuelve 404 con el layout del sitio', async () => {
    const res = await request(app).get('/viajes/no-existe');
    assert.equal(res.status, 404);
    assert.match(res.text, /Página no encontrada/);
    assert.match(res.text, /<footer/);
});

test('una ruta inexistente devuelve 404 sin repetir la URL', async () => {
    const res = await request(app).get('/ruta-inexistente-xyz');
    assert.equal(res.status, 404);
    assert.ok(!res.text.includes('ruta-inexistente-xyz'));
});

test('un error en un controlador devuelve 500 en vez de dejar la petición colgada', async (t) => {
    t.mock.method(Viaje, 'findAll', async () => {
        throw new Error('fallo forzado de BD');
    });
    mock.method(console, 'error', () => {}); // silencia el log del error esperado

    const res = await request(app).get('/viajes').timeout(3000);

    console.error.mock.restore();
    assert.equal(res.status, 500);
    assert.match(res.text, /Error del servidor/);
    assert.ok(!res.text.includes('fallo forzado'), 'no expone el mensaje interno');
});
