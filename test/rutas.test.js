import { limpiarDatosDeTest, agenteConCsrf } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

for (const ruta of ['/', '/nosotros', '/viajes', '/viajes/viaje-a-canada', '/testimoniales']) {
    test(`GET ${ruta} responde 200`, async () => {
        const res = await request(app).get(ruta);
        assert.equal(res.status, 200);
        assert.match(res.headers['content-type'], /text\/html/);
    });
}

test('GET /viajes muestra los 6 viajes de ejemplo', async () => {
    const res = await request(app).get('/viajes');
    const tarjetas = res.text.match(/card-img-top/g) ?? [];
    assert.equal(tarjetas.length, 6);
});

test('GET /viajes/:slug muestra el viaje pedido', async () => {
    const res = await request(app).get('/viajes/viaje-a-roma');
    assert.match(res.text, /Viaje a Roma/);
});

test('el formulario público de testimoniales ya no existe: POST /testimoniales da 404', async () => {
    const { agente, token } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form')
        .send({ nombre: 'Test', mensaje: 'Mensaje de prueba', _csrf: token });
    assert.equal(res.status, 404);
});
