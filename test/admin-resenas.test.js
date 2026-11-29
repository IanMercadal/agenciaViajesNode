import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST, dentroDe, crearSalidaDePrueba } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
import { pedidoDelCliente, resenaDelCliente } from '../servicios/resenas.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const comoAdmin = () => agenteConSesion(app, 'admin@agencia.test');

// Reseña verificada en un viaje de prueba (se limpia con los datos de test)
const crearResena = async () => {
    const cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    const viaje = await crearSalidaDePrueba({
        titulo: `Test Moderación ${Date.now()}`, precio: 600,
        fecha_ida: dentroDe(-10), fecha_vuelta: dentroDe(-5),
        imagen: 'destinos_canada.jpg', descripcion: 'Viaje de prueba para moderar reseñas.',
        disponibles: 4, slug: `${PREFIJO_SLUG_TEST}moderacion-${Date.now()}`
    });
    const pedido = await Pedido.create({ usuario_id: cliente.id, salida_id: viaje.id, plazas: 1, precio_unitario: 600, total: 600 });
    const resena = await Testimonial.create({
        viaje_id: viaje.viaje_id, usuario_id: cliente.id, nombre: cliente.nombre, puntuacion: 1, mensaje: `Reseña de prueba para moderar ${Date.now()}.`
    });
    return { cliente, pedido, resena };
};

test('el admin ve las reseñas de 10 en 10 con autor, viaje, estrellas y si están verificadas', async () => {
    const { resena } = await crearResena();
    const { agente } = await comoAdmin();
    const res = await agente.get('/admin/resenas');
    assert.equal(res.status, 200);
    const total = await Testimonial.count();
    assert.equal((res.text.match(/action="\/admin\/resenas\/\d+\/eliminar"/g) ?? []).length, Math.min(total, 10));
    assert.ok(res.text.includes(`<h1 class="mb-4">Reseñas (${total})</h1>`));
    // La más antigua de demostración está en la última página
    assert.match((await agente.get('/admin/resenas?pagina=999')).text, /Laura Gómez<br><small class="text-muted">Demostración<\/small>/);
    assert.ok(res.text.includes(`Verificada · cliente@agencia.test`));
    assert.match(res.text, /aria-label="1 de 5 estrellas"/);
    assert.ok(res.text.includes(`action="/admin/resenas/${resena.id}/eliminar"`));
});

test('el panel enlaza a las reseñas', async () => {
    const { agente } = await comoAdmin();
    assert.match((await agente.get('/admin')).text, /<a class="btn-admin" href="\/admin\/resenas">Moderar reseñas<\/a>/);
});

test('borrar una reseña: aviso, desaparece de la web y el pedido se puede volver a reseñar', async () => {
    const { cliente, pedido, resena } = await crearResena();
    const { agente, token } = await comoAdmin();
    const res = await agente.post(`/admin/resenas/${resena.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/admin/resenas?ok=eliminada');
    assert.equal(await Testimonial.findByPk(resena.id), null);
    assert.match((await agente.get(res.headers.location)).text, /alert-success aviso-admin">Reseña eliminada/);
    assert.ok(!(await request(app).get('/testimoniales')).text.includes(resena.mensaje));

    const deNuevo = await pedidoDelCliente(cliente, pedido.id);
    assert.equal(await resenaDelCliente(cliente, deNuevo.salida.viaje_id), null);
});

test('una reseña inexistente o un id raro dan 404', async () => {
    const { agente, token } = await comoAdmin();
    assert.equal((await agente.post('/admin/resenas/999999999/eliminar').type('form').send({ _csrf: token })).status, 404);
    assert.equal((await agente.post('/admin/resenas/abc/eliminar').type('form').send({ _csrf: token })).status, 404);
});

test('moderar reseñas exige rol de administrador y token CSRF', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { resena } = await crearResena();

    assert.equal((await request(app).get('/admin/resenas')).headers.location, '/login');

    const { agente: cliente, token: tokenCliente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await cliente.get('/admin/resenas')).status, 403);
    assert.equal((await cliente.post(`/admin/resenas/${resena.id}/eliminar`).type('form').send({ _csrf: tokenCliente })).status, 403);

    const { agente } = await comoAdmin();
    assert.equal((await agente.post(`/admin/resenas/${resena.id}/eliminar`).type('form').send({})).status, 403);
    assert.ok(await Testimonial.findByPk(resena.id), 'la reseña sigue');
});
