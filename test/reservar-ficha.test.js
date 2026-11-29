import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Pedido } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');

let contador = 0;
const crearViaje = async ({ disponibles = 6, empezado = false } = {}) => {
    contador += 1;
    const inicio = empezado ? new Date(Date.now() - 86_400_000) : new Date('2034-02-01T09:00:00Z');
    return Viaje.create({
        titulo: `Test Ficha Reserva ${contador}`,
        precio: 1500,
        fecha_ida: inicio,
        fecha_vuelta: new Date(inicio.getTime() + 4 * 86_400_000),
        imagen: 'destinos_londres.jpg',
        descripcion: 'Viaje de prueba para reservar desde la ficha.',
        disponibles,
        slug: `${PREFIJO_SLUG_TEST}ficha-reserva-${contador}`
    });
};

const comoCliente = () => agenteConSesion(app, 'cliente@agencia.test');

test('la ficha muestra el bloque de reserva adecuado en cada caso', async () => {
    const normal = await crearViaje({ disponibles: 3 });
    const completo = await crearViaje({ disponibles: 0 });
    const empezado = await crearViaje({ empezado: true });

    // Sin sesión
    assert.match((await request(app).get(`/viajes/${normal.slug}`)).text, /Inicia sesión para reservar/);

    // Admin
    const { agente: admin } = await agenteConSesion(app, 'admin@agencia.test');
    const htmlAdmin = (await admin.get(`/viajes/${normal.slug}`)).text;
    assert.match(htmlAdmin, /Las reservas las hacen los clientes desde su cuenta/);
    assert.ok(!htmlAdmin.includes('class="ficha-reserva"'));

    // Cliente: formulario con tantas opciones como plazas libres (máximo 5)
    const { agente } = await comoCliente();
    const html = texto((await agente.get(`/viajes/${normal.slug}`)).text);
    assert.match(html, new RegExp(`<form class="ficha-reserva" action="/viajes/${normal.slug}/reservar" method="POST"><input type="hidden" name="_csrf"`));
    assert.equal((html.match(/<option value="\d+"/g) ?? []).length, 3);
    assert.match(html, /<strong id="total-reserva" data-precio="1500">1500 €<\/strong>/);

    // Sin plazas y ya empezado (para cualquiera)
    assert.match((await agente.get(`/viajes/${completo.slug}`)).text, /No quedan plazas/);
    assert.match((await agente.get(`/viajes/${empezado.slug}`)).text, /Este viaje ya ha salido/);
    assert.ok(!(await agente.get(`/viajes/${empezado.slug}`)).text.includes('class="ficha-reserva"'));
});

test('un cliente reserva desde la ficha y se descuentan las plazas', async () => {
    const viaje = await crearViaje({ disponibles: 6 });
    const { agente, token } = await comoCliente();
    const res = await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '2', _csrf: token });

    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/mis-pedidos?ok=reservado');
    await viaje.reload();
    assert.equal(viaje.disponibles, 4);
    assert.equal(await Pedido.count({ where: { viaje_id: viaje.id } }), 1);
});

test('una reserva rechazada vuelve a la ficha con el motivo y sin crear el pedido', async () => {
    const viaje = await crearViaje({ disponibles: 2 });
    const { agente, token } = await comoCliente();
    const res = await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '5', _csrf: token });

    assert.equal(res.status, 200);
    assert.match(res.text, /<div class="alert alert-danger text-center">Solo quedan 2 plazas<\/div>/);
    assert.equal(await Pedido.count({ where: { viaje_id: viaje.id } }), 0);
});

test('reservar exige sesión de cliente y token CSRF', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const viaje = await crearViaje();

    const anonimo = await request(app).post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '1' });
    assert.ok([302, 403].includes(anonimo.status), 'sin sesión no reserva');

    const { agente: admin, token: tokenAdmin } = await agenteConSesion(app, 'admin@agencia.test');
    assert.equal((await admin.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '1', _csrf: tokenAdmin })).status, 403);

    const { agente } = await comoCliente();
    assert.equal((await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '1' })).status, 403);

    assert.equal(await Pedido.count({ where: { viaje_id: viaje.id } }), 0);
});

test('reservar un viaje inexistente da 404', async () => {
    const { agente, token } = await comoCliente();
    const res = await agente.post(`/viajes/${PREFIJO_SLUG_TEST}no-existe/reservar`).type('form').send({ plazas: '1', _csrf: token });
    assert.equal(res.status, 404);
});

// ── Límite de 5 plazas por cliente y viaje en la ficha ──

const opciones = html => (html.match(/<option value="\d+"/g) ?? []).length;

test('el selector ofrece como mucho 5 plazas aunque haya más libres', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const { agente } = await comoCliente();
    const html = (await agente.get(`/viajes/${viaje.slug}`)).text;
    assert.equal(opciones(html), 5);
    assert.ok(!html.includes('ficha-reserva__nota--previa'), 'sin plazas previas no hay nota');
});

test('el cliente de demostración ve lo que le queda en Canadá (tiene 2 plazas)', async () => {
    const { agente } = await comoCliente();
    const html = texto((await agente.get('/viajes/viaje-a-canada')).text);
    assert.equal(opciones(html), 3);
    assert.match(html, /Ya tienes 2 plazas en este viaje: puedes reservar 3 plazas más\./);
});

test('con el máximo reservado la ficha avisa y no muestra el formulario', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const { agente, token } = await comoCliente();
    await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '3', _csrf: token });
    await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '2', _csrf: token });

    const html = texto((await agente.get(`/viajes/${viaje.slug}`)).text);
    assert.match(html, /Ya has reservado el máximo de 5 plazas en este viaje\./);
    assert.match(html, /<a href="\/mis-pedidos">Ver mis pedidos<\/a>/);
    assert.ok(!html.includes('class="ficha-reserva"'));
});

test('pasarse del límite vuelve a la ficha con el motivo y el selector ajustado', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const { agente, token } = await comoCliente();
    await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '4', _csrf: token });
    const res = await agente.post(`/viajes/${viaje.slug}/reservar`).type('form').send({ plazas: '3', _csrf: token });
    assert.equal(res.status, 200);
    assert.match(res.text, /Ya tienes 4 plazas en este viaje: puedes reservar 1 más como máximo/);
    assert.equal(opciones(res.text), 1);
    assert.equal(await Pedido.sum('plazas', { where: { viaje_id: viaje.id } }), 4);
});
