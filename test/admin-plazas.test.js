import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar } from '../servicios/reservas.js';

// Editar un viaje desde el panel nunca puede pisar plazas ya vendidas

let cliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearViaje = async (disponibles = 10) => {
    contador += 1;
    return Viaje.create({
        titulo: `Test Plazas ${contador}`,
        precio: 1000,
        fecha_ida: new Date('2035-02-01T09:00:00Z'),
        fecha_vuelta: new Date('2035-02-08T09:00:00Z'),
        imagen: 'destinos_londres.jpg',
        descripcion: 'Viaje de prueba para la capacidad.',
        disponibles,
        slug: `${PREFIJO_SLUG_TEST}plazas-${contador}`
    });
};

const vendidas = async viaje => (await Pedido.sum('plazas', { where: { viaje_id: viaje.id } })) ?? 0;

// Valores de un formulario tal como los envía el navegador (inputs, textareas y selects)
const valoresDelFormulario = html => {
    const valores = {};
    for (const [, nombre, valor] of html.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) valores[nombre] = valor;
    for (const [, nombre, valor] of html.matchAll(/<textarea[^>]*name="([^"]+)"[^>]*>([^<]*)<\/textarea>/g)) valores[nombre] = valor;
    for (const [, nombre, opciones] of html.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
        valores[nombre] = opciones.match(/<option value="([^"]*)" selected/)?.[1] ?? '';
    }
    return valores;
};

const decodificar = valores => Object.fromEntries(Object.entries(valores).map(([k, v]) => [k,
    v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')]));

test('guardar un formulario abierto antes de una reserva no devuelve las plazas vendidas', async () => {
    const viaje = await crearViaje(10);
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');

    // 1. El admin abre la edición (10 libres)
    const formulario = await agente.get(`/admin/viajes/${viaje.id}/editar`);
    const valores = decodificar(valoresDelFormulario(formulario.text));

    // 2. Mientras tanto, un cliente reserva 2 plazas (quedan 8)
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 2 });

    // 3. El admin guarda sin tocar nada
    const res = await agente.post(`/admin/viajes/${viaje.id}/editar`).type('form').send(valores);
    assert.equal(res.status, 302);

    await viaje.reload();
    assert.equal(await vendidas(viaje), 2);
    assert.equal(viaje.disponibles, 8, 'las 2 plazas vendidas no vuelven a estar libres');
});

test('edición del admin y reservas a la vez: libres + vendidas = totales siempre', async () => {
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    for (let ronda = 0; ronda < 3; ronda++) {
        const viaje = await crearViaje(20);
        const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/viajes/${viaje.id}/editar`)).text));
        assert.equal(valores.plazas_totales, '20');

        await Promise.all([
            reservar({ usuario: cliente, slug: viaje.slug, plazas: 2 }),
            agente.post(`/admin/viajes/${viaje.id}/editar`).type('form').send({ ...valores, plazas_totales: '20', _csrf: token }),
            reservar({ usuario: cliente, slug: viaje.slug, plazas: 3 }),
            reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 })
        ]);

        await viaje.reload();
        assert.equal(await vendidas(viaje), 6, `ronda ${ronda}`);
        assert.equal(viaje.disponibles + 6, 20, `ronda ${ronda}: ${viaje.disponibles} libres`);
    }
});

test('el formulario de edición muestra la capacidad (libres + vendidas)', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 3 });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = valoresDelFormulario((await agente.get(`/admin/viajes/${viaje.id}/editar`)).text);
    assert.equal(valores.plazas_totales, '10');
});

test('ampliar o reducir la capacidad recalcula las libres respetando lo vendido', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 4 });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/viajes/${viaje.id}/editar`)).text));

    for (const [totales, libres] of [['15', 11], ['4', 0]]) {
        const res = await agente.post(`/admin/viajes/${viaje.id}/editar`).type('form').send({ ...valores, plazas_totales: totales, _csrf: token });
        assert.equal(res.status, 302, totales);
        await viaje.reload();
        assert.equal(viaje.disponibles, libres, totales);
    }
});

test('una capacidad menor que lo vendido se rechaza sin cambiar nada', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 4 });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/viajes/${viaje.id}/editar`)).text));

    const res = await agente.post(`/admin/viajes/${viaje.id}/editar`).type('form')
        .send({ ...valores, titulo: 'Test Plazas renombrado', plazas_totales: '3', _csrf: token });
    assert.equal(res.status, 200);
    assert.match(res.text, /Ya hay 4 plazas vendidas: la capacidad no puede ser menor/);
    assert.match(res.text, /value="Test Plazas renombrado"/);

    await viaje.reload();
    assert.equal(viaje.disponibles, 6);
    assert.match(viaje.titulo, /^Test Plazas \d+$/);
});

test('el formulario avisa de las plazas vendidas y no deja bajar de ellas', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 3 });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get(`/admin/viajes/${viaje.id}/editar`)).text;
    assert.match(html, /name="plazas_totales" value="10" min="3"/);
    assert.match(html, /Ya hay 3 plazas vendidas: las libres serán las totales menos las vendidas\./);

    const nuevo = (await agente.get('/admin/viajes/nuevo')).text;
    assert.match(nuevo, /name="plazas_totales" value="0" min="0"/);
    assert.match(nuevo, /Capacidad del viaje\./);
});

test('el listado muestra las plazas libres y vendidas de cada viaje', async () => {
    const canada = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get('/admin/viajes')).text;
    assert.match(html, /<th class="text-right">Libres<\/th><th class="text-right">Vendidas<\/th>/);
    const fila = html.slice(html.indexOf('href="/viajes/viaje-a-canada"'));
    assert.ok(fila.includes(`<td class="text-right">${canada.disponibles}</td><td class="text-right">2</td>`), 'Canadá: 2 vendidas en el seed');
    const grecia = html.slice(html.indexOf('href="/viajes/viaje-a-grecia"'));
    assert.match(grecia, /<td class="text-right">\d+<\/td><td class="text-right">0<\/td>/);
});
