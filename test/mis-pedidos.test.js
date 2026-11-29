import { DOMINIO_TEST, limpiarDatosDeTest, agenteConSesion, agenteConCsrf } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');
const titulos = html => [...html.matchAll(/<h2 class="tarjeta-pedido__titulo"><a href="\/viajes\/([^"]+)">/g)].map(m => m[1]);

test('el cliente de demostración ve sus pedidos (con las fechas de su salida), el más reciente primero', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const res = await agente.get('/mis-pedidos');
    assert.equal(res.status, 200);
    const html = texto(res.text);
    const slugs = titulos(html).filter(s => !s.startsWith('test-'));
    assert.deepEqual(slugs, ['viaje-a-roma', 'viaje-a-canada', 'viaje-a-grecia']);
    assert.match(html, /<strong>4800 €<\/strong>/);
    assert.match(html, /<span class="sr-only">Plazas reservadas:<\/span>2 plazas/);
    assert.match(html, /2400 € \/ persona/);
});

test('tras reservar se muestra el aviso de confirmación', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.match((await agente.get('/mis-pedidos?ok=reservado')).text, /alert-success aviso-admin text-center">Reserva confirmada/);
});

test('un cliente nuevo no ve pedidos ajenos y tiene un estado vacío', async () => {
    const { agente, token } = await agenteConCsrf(app, '/registro');
    await agente.post('/registro').type('form')
        .send({ nombre: 'Sin Pedidos', email: `sinpedidos${DOMINIO_TEST}`, password: 'clave-segura-1', _csrf: token });
    const html = (await agente.get('/mis-pedidos')).text;
    assert.deepEqual(titulos(html), []);
    assert.match(html, /Todavía no has reservado ningún viaje/);
    assert.match(html, /href="\/viajes">Ver próximos viajes/);
});

test('"Mis pedidos" exige sesión de cliente', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const anonimo = await request(app).get('/mis-pedidos');
    assert.equal(anonimo.status, 302);
    assert.equal(anonimo.headers.location, '/login');
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    assert.equal((await agente.get('/mis-pedidos')).status, 403);
});

test('el enlace a "Mis pedidos" sólo aparece para clientes (cabecera y pie)', async () => {
    const { agente: cliente } = await agenteConSesion(app, 'cliente@agencia.test');
    const htmlCliente = (await cliente.get('/')).text;
    assert.equal((htmlCliente.match(/href="\/mis-pedidos"/g) ?? []).length, 2);

    const { agente: admin } = await agenteConSesion(app, 'admin@agencia.test');
    assert.ok(!(await admin.get('/')).text.includes('/mis-pedidos'));
    assert.ok(!(await request(app).get('/')).text.includes('/mis-pedidos'));
});
