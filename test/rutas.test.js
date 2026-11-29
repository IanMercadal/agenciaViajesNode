import { DOMINIO_TEST, limpiarDatosDeTest, agenteConCsrf } from './helpers.js';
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

test('POST /testimoniales válido guarda el testimonio y redirige', async () => {
    const mensaje = `Testimonio de prueba ${Date.now()}`;
    const { agente, token } = await agenteConCsrf(app);
    const res = await agente
        .post('/testimoniales')
        .type('form')
        .send({ nombre: 'Test', correo: `alguien${DOMINIO_TEST}`, mensaje, _csrf: token });

    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/testimoniales');

    const listado = await request(app).get('/testimoniales');
    assert.ok(listado.text.includes(mensaje), 'el testimonio aparece en el listado');
});
