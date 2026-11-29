import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');
const comoAdmin = () => agenteConSesion(app, 'admin@agencia.test');

test('el admin ve todos los pedidos con cliente, viaje, plazas y total', async () => {
    const { agente } = await comoAdmin();
    const res = await agente.get('/admin/pedidos');
    assert.equal(res.status, 200);
    const html = texto(res.text);
    assert.match(html, /Cliente Demo<br><small class="text-muted">cliente@agencia\.test<\/small>/);
    assert.match(html, /<th>Salida<\/th>/);
    assert.match(html, /<a href="\/viajes\/viaje-a-canada">Viaje a Canadá<\/a><\/td><td class="text-nowrap">\d+ \w+ \d{4}<\/td><td class="text-right">2<\/td><td class="text-right text-nowrap">4800 €<\/td>/);
    assert.match(html, /<a href="\/viajes\/viaje-a-roma">Viaje a Roma<\/a>/);
});

test('el panel enlaza a los pedidos', async () => {
    const { agente } = await comoAdmin();
    assert.match((await agente.get('/admin')).text, /<a class="btn-admin" href="\/admin\/pedidos">Ver pedidos<\/a>/);
});

test('los pedidos del panel exigen rol de administrador', async (t) => {
    t.mock.method(console, 'warn', () => {});
    assert.equal((await request(app).get('/admin/pedidos')).headers.location, '/login');
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await agente.get('/admin/pedidos')).status, 403);
});

test('no se puede borrar un viaje con salidas: aviso y el viaje sigue', async () => {
    const canada = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    const { agente, token } = await comoAdmin();
    const res = await agente.post(`/admin/viajes/${canada.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/admin/viajes?error=con-salidas');
    assert.ok(await Viaje.findByPk(canada.id));

    const listado = await agente.get(res.headers.location);
    assert.match(listado.text, /alert-danger aviso-admin">No se puede eliminar un viaje que tiene salidas/);
});

test('un viaje sin salidas se puede borrar', async () => {
    const viaje = await Viaje.create({
        titulo: 'Test Sin salidas',
        imagen: 'destinos_rio.jpg',
        descripcion: 'Viaje de prueba sin salidas.',
        slug: `${PREFIJO_SLUG_TEST}sin-salidas`
    });
    const { agente, token } = await comoAdmin();
    const res = await agente.post(`/admin/viajes/${viaje.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, '/admin/viajes?ok=eliminado');
    assert.equal(await Viaje.findByPk(viaje.id), null);
});
