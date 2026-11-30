import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST, crearSalidaDePrueba } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Salida, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar } from '../servicios/reservas.js';

// Salidas de un viaje en el panel. Editar una salida nunca puede pisar plazas ya vendidas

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
    return crearSalidaDePrueba({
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

const vendidas = async viaje => (await Pedido.sum('plazas', { where: { salida_id: viaje.id } })) ?? 0;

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
    const formulario = await agente.get(`/admin/salidas/${viaje.id}/editar`);
    const valores = decodificar(valoresDelFormulario(formulario.text));

    // 2. Mientras tanto, un cliente reserva 2 plazas (quedan 8)
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });

    // 3. El admin guarda sin tocar nada
    const res = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form').send(valores);
    assert.equal(res.status, 302);

    await viaje.reload();
    assert.equal(await vendidas(viaje), 2);
    assert.equal(viaje.disponibles, 8, 'las 2 plazas vendidas no vuelven a estar libres');
});

test('edición del admin y reservas a la vez: libres + vendidas = totales siempre', async () => {
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    for (let ronda = 0; ronda < 3; ronda++) {
        const viaje = await crearViaje(20);
        const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/salidas/${viaje.id}/editar`)).text));
        assert.equal(valores.plazas_totales, '20');

        await Promise.all([
            reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 }),
            agente.post(`/admin/salidas/${viaje.id}/editar`).type('form').send({ ...valores, plazas_totales: '20', _csrf: token }),
            reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 }),
            reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 })
        ]);

        await viaje.reload();
        assert.equal(await vendidas(viaje), 5, `ronda ${ronda}`);
        assert.equal(viaje.disponibles + 5, 20, `ronda ${ronda}: ${viaje.disponibles} libres`);
    }
});

test('el formulario de edición muestra la capacidad (libres + vendidas)', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 3 });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = valoresDelFormulario((await agente.get(`/admin/salidas/${viaje.id}/editar`)).text);
    assert.equal(valores.plazas_totales, '10');
});

test('ampliar o reducir la capacidad recalcula las libres respetando lo vendido', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 4 });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/salidas/${viaje.id}/editar`)).text));

    for (const [totales, libres] of [['15', 11], ['4', 0]]) {
        const res = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form').send({ ...valores, plazas_totales: totales, _csrf: token });
        assert.equal(res.status, 302, totales);
        await viaje.reload();
        assert.equal(viaje.disponibles, libres, totales);
    }
});

test('una capacidad menor que lo vendido se rechaza sin cambiar nada', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 4 });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/salidas/${viaje.id}/editar`)).text));

    const res = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form')
        .send({ ...valores, precio: '1234', plazas_totales: '3', _csrf: token });
    assert.equal(res.status, 200);
    assert.match(res.text, /Ya hay 4 plazas vendidas: la capacidad no puede ser menor/);
    assert.match(res.text, /name="precio" value="1234"/, 'conserva lo escrito');

    await viaje.reload();
    assert.equal(viaje.disponibles, 6);
    assert.equal(viaje.precio, 1000);
});

test('el formulario avisa de las plazas vendidas y no deja bajar de ellas', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 3 });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get(`/admin/salidas/${viaje.id}/editar`)).text;
    assert.match(html, /name="plazas_totales" value="10" min="3"/);
    assert.match(html, /Ya hay 3 plazas vendidas: las libres serán las totales menos las vendidas\./);

    const nueva = (await agente.get(`/admin/viajes/${viaje.viaje_id}/salidas/nueva`)).text;
    assert.match(nueva, /name="plazas_totales" value="0" min="0"/);
    assert.match(nueva, /Capacidad de la salida\./);
});

// ── Pantalla de salidas de un viaje ──

test('el listado de salidas muestra todas las del viaje con libres y vendidas', async () => {
    const canada = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    const salidas = await Salida.findAll({ where: { viaje_id: canada.id }, order: [['fecha_ida', 'ASC']] });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get(`/admin/viajes/${canada.id}/salidas`)).text;
    assert.match(html, /<h1 class="mb-0">Salidas de Viaje a Canadá<\/h1>/);
    assert.match(html, /<th class="text-right">Libres<\/th><th class="text-right">Vendidas<\/th>/);
    assert.equal((html.match(/action="\/admin\/salidas\/\d+\/eliminar"/g) ?? []).length, salidas.length);
    const fila = html.slice(html.indexOf(`/admin/salidas/${salidas[0].id}/editar`) - 600);
    assert.ok(fila.includes(`<td class="text-right">${salidas[0].disponibles}</td><td class="text-right">2</td>`), 'Canadá: 2 vendidas en su primera salida');
});

test('el listado de viajes muestra la próxima salida y cuántas hay, con enlace a sus salidas', async () => {
    const canada = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get('/admin/viajes')).text;
    assert.match(html, /<th>Próxima salida<\/th><th class="text-right">Salidas futuras<\/th>/);
    assert.ok(html.includes(`<a class="btn-admin btn-admin--destacado" href="/admin/viajes/${canada.id}/salidas">Salidas</a>`));
    const fila = html.slice(html.indexOf('href="/viajes/viaje-a-canada"'));
    assert.match(fila, /<td class="text-nowrap">\d+ \w+ \d{4}<\/td><td class="text-right">3<\/td>/);
});

test('crear una salida la publica en la ficha con su precio y sus plazas', async () => {
    const viaje = await crearViaje(5);
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const res = await agente.post(`/admin/viajes/${viaje.viaje_id}/salidas/nueva`).type('form').send({
        fecha_ida: '2035-09-01T08:00', fecha_vuelta: '2035-09-08T20:00', precio: '1777', plazas_totales: '12', _csrf: token
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, `/admin/viajes/${viaje.viaje_id}/salidas?ok=creada`);

    const nueva = await Salida.findOne({ where: { viaje_id: viaje.viaje_id, precio: 1777 } });
    assert.equal(nueva.disponibles, 12);
    assert.equal(nueva.fecha_ida.toISOString(), '2035-09-01T08:00:00.000Z');
    const ficha = (await agente.get(`/viajes/${viaje.slug}?salida=${nueva.id}`)).text;
    // Intl separa importe y símbolo con un espacio duro: \s lo admite
    assert.match(ficha, /<strong>1777\s€<\/strong>/);
});

test('una salida no válida muestra los errores y no se guarda', async () => {
    const viaje = await crearViaje(5);
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const res = await agente.post(`/admin/viajes/${viaje.viaje_id}/salidas/nueva`).type('form').send({
        fecha_ida: '2035-09-10T08:00', fecha_vuelta: '2035-09-01T08:00', precio: '-3', plazas_totales: 'muchas', _csrf: token
    });
    assert.equal(res.status, 200);
    assert.match(res.text, /posterior a la de inicio/);
    assert.match(res.text, /El precio debe ser un importe/);
    assert.match(res.text, /Las plazas totales: debe ser un número entero/);
    assert.equal(await Salida.count({ where: { viaje_id: viaje.viaje_id } }), 1);

    const vacia = await agente.post(`/admin/viajes/${viaje.viaje_id}/salidas/nueva`).type('form').send({ _csrf: token });
    for (const campo of ['la fecha de inicio', 'la fecha de fin', 'el precio', 'las plazas totales']) {
        assert.match(vacia.text, new RegExp(`Campo obligatorio: ${campo}`), campo);
    }
});

test('una salida con reservas no cambia de fechas, pero sí de precio', async () => {
    const viaje = await crearViaje(10);
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const html = (await agente.get(`/admin/salidas/${viaje.id}/editar`)).text;
    assert.match(html, /name="fecha_ida" value="2035-02-01T09:00" required readonly/);
    assert.match(html, /Esta salida tiene reservas: sus fechas no se pueden cambiar/);
    const valores = decodificar(valoresDelFormulario(html));

    const moverla = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form')
        .send({ ...valores, fecha_ida: '2035-03-01T09:00', fecha_vuelta: '2035-03-08T09:00', _csrf: token });
    assert.equal(moverla.status, 200);
    assert.match(moverla.text, /No se pueden cambiar las fechas de una salida con reservas/);
    await viaje.reload();
    assert.equal(viaje.fecha_ida.toISOString(), '2035-02-01T09:00:00.000Z');

    const precio = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form').send({ ...valores, precio: '1100', _csrf: token });
    assert.equal(precio.status, 302);
    await viaje.reload();
    assert.equal(viaje.precio, 1100);
    const [pedido] = await Pedido.findAll({ where: { salida_id: viaje.id } });
    assert.equal(Number(pedido.precio_unitario), 1000, 'el pedido conserva su precio');
});

test('sin reservas confirmadas las fechas de una salida sí se pueden cambiar', async () => {
    const viaje = await crearViaje(10);
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const valores = decodificar(valoresDelFormulario((await agente.get(`/admin/salidas/${viaje.id}/editar`)).text));
    const res = await agente.post(`/admin/salidas/${viaje.id}/editar`).type('form')
        .send({ ...valores, fecha_ida: '2035-04-01T09:00', fecha_vuelta: '2035-04-06T09:00', _csrf: token });
    assert.equal(res.status, 302);
    await viaje.reload();
    assert.equal(viaje.fecha_ida.toISOString(), '2035-04-01T09:00:00.000Z');
});

test('borrar una salida: sin pedidos se borra; con pedidos (aunque cancelados) no', async () => {
    const libre = await crearViaje(5);
    const conPedido = await crearViaje(5);
    await Pedido.create({
        usuario_id: cliente.id, salida_id: conPedido.id, plazas: 1, precio_unitario: 1000, total: 1000,
        estado: 'cancelado', cancelado_en: new Date()
    });
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');

    const ok = await agente.post(`/admin/salidas/${libre.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(ok.headers.location, `/admin/viajes/${libre.viaje_id}/salidas?ok=eliminada`);
    assert.equal(await Salida.findByPk(libre.id), null);

    const no = await agente.post(`/admin/salidas/${conPedido.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(no.headers.location, `/admin/viajes/${conPedido.viaje_id}/salidas?error=con-pedidos`);
    assert.ok(await Salida.findByPk(conPedido.id));
    assert.match((await agente.get(no.headers.location)).text, /No se puede eliminar una salida que tiene pedidos/);
});

test('las rutas de salidas exigen admin, CSRF y dan 404 con ids raros', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const viaje = await crearViaje(5);
    assert.equal((await request(app).get(`/admin/viajes/${viaje.viaje_id}/salidas`)).headers.location, '/login');

    const { agente: clienteAgente, token: tokenCliente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await clienteAgente.get(`/admin/salidas/${viaje.id}/editar`)).status, 403);
    assert.equal((await clienteAgente.post(`/admin/salidas/${viaje.id}/eliminar`).type('form').send({ _csrf: tokenCliente })).status, 403);

    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    assert.equal((await agente.post(`/admin/salidas/${viaje.id}/eliminar`).type('form').send({})).status, 403);
    for (const ruta of ['/admin/viajes/abc/salidas', '/admin/viajes/999999999/salidas', '/admin/salidas/abc/editar', '/admin/salidas/999999999/editar']) {
        assert.equal((await agente.get(ruta)).status, 404, ruta);
    }
    assert.equal((await agente.post('/admin/salidas/999999999/eliminar').type('form').send({ _csrf: token })).status, 404);
    assert.ok(await Salida.findByPk(viaje.id));
});

