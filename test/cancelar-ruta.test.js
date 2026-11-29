import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST, DOMINIO_TEST, crearSalidaDePrueba, dentroDe } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
import { reservar } from '../servicios/reservas.js';
import { cifrarPassword } from '../utils/password.js';

let cliente;
let otroCliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    otroCliente = await Usuario.create({
        nombre: 'Otro Cancelador', email: `otro-cancelar${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearViaje = async ({ empezado = false, enDias } = {}) => {
    contador += 1;
    const inicio = enDias !== undefined ? dentroDe(enDias)
        : empezado ? new Date(Date.now() - 86_400_000) : new Date('2035-07-01T09:00:00Z');
    return crearSalidaDePrueba({
        titulo: `Test Cancelar Ruta ${contador}`,
        precio: 250,
        fecha_ida: inicio,
        fecha_vuelta: new Date(inicio.getTime() + 2 * 86_400_000),
        imagen: 'destinos_rio.jpg',
        descripcion: 'Viaje de prueba para cancelar desde Mis pedidos.',
        disponibles: 10,
        slug: `${PREFIJO_SLUG_TEST}cancelar-ruta-${contador}`
    });
};

const texto = s => s.replace(/\s/g, ' ');
const comoCliente = () => agenteConSesion(app, 'cliente@agencia.test');
const ruta = pedido => `/mis-pedidos/${pedido.id}/cancelar`;
// HTML de la tarjeta de un pedido en Mis pedidos
const tarjetaDe = (html, viaje) => {
    const inicio = html.lastIndexOf('<li class="tarjeta-pedido', html.indexOf(`href="/viajes/${viaje.slug}"`));
    return html.slice(inicio, html.indexOf('</li>', html.indexOf('tarjeta-pedido__total', inicio)));
};

test('cada pedido confirmado de un viaje futuro ofrece cancelarlo con confirmación', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    const { agente } = await comoCliente();
    const tarjeta = tarjetaDe((await agente.get('/mis-pedidos')).text, viaje);
    assert.ok(tarjeta.includes(`action="${ruta(pedido)}"`));
    assert.match(tarjeta, /data-confirmacion="¿Cancelar la reserva de 2 plazas en Test Cancelar Ruta \d+\? Las plazas quedarán libres\."/);
    assert.match(tarjeta, />Cancelar reserva<\/button>/);
    // 1 jul 2035 a las 9:00 menos 7 días
    assert.match(tarjeta, /Gratis hasta el 24 jun 2035/);
});

test('a menos de 7 días de la salida no se ofrece cancelar y el POST se rechaza', async () => {
    const viaje = await crearViaje({ enDias: 5 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 });
    const { agente, token } = await comoCliente();
    const tarjeta = tarjetaDe((await agente.get('/mis-pedidos')).text, viaje);
    assert.ok(!tarjeta.includes('Cancelar reserva'), 'sin botón de cancelar');
    assert.match(tarjeta, /Ya no se puede cancelar/);

    const res = await agente.post(ruta(pedido)).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, '/mis-pedidos?error=fuera-de-plazo');
    assert.match(texto((await agente.get(res.headers.location)).text), /Solo se puede cancelar hasta 7 días antes de la salida/);
    await pedido.reload();
    assert.equal(pedido.estado, 'confirmado');
});

test('cancelar desde Mis pedidos: aviso, tarjeta cancelada y plazas libres', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 3 });
    const { agente, token } = await comoCliente();

    const res = await agente.post(ruta(pedido)).type('form').send({ _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/mis-pedidos?ok=cancelado&plazas=3');

    const html = texto((await agente.get(res.headers.location)).text);
    assert.match(html, /alert-success aviso-admin text-center">Reserva cancelada: se han liberado 3 plazas</);
    const tarjeta = tarjetaDe(html, viaje);
    assert.match(tarjeta, /class="tarjeta-pedido tarjeta-pedido--cancelada"/);
    assert.match(tarjeta, /<p class="tarjeta-pedido__estado">Cancelado el \d+ \w+ \d{4}<\/p>/);
    assert.ok(!tarjeta.includes('Cancelar reserva'), 'sin botón de cancelar');
    assert.ok(!tarjeta.includes('Escribir reseña'), 'sin reseña');

    await viaje.reload();
    assert.equal(viaje.disponibles, 10);
});

test('antes de salir se puede cancelar pero aún no reseñar: se avisa de que podrá opinar al volver', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 });
    const { agente } = await comoCliente();
    const tarjeta = tarjetaDe((await agente.get('/mis-pedidos')).text, viaje);
    assert.match(tarjeta, /<span class="tarjeta-pedido__pendiente">Podrás opinar cuando vuelvas del viaje<\/span>/);
    assert.ok(!tarjeta.includes('Escribir reseña'));
    assert.ok(tarjeta.includes(`action="${ruta(pedido)}"`));
    assert.ok(!tarjeta.includes('reseña de este viaje'), 'la confirmación ya no habla de borrar reseñas');
});

test('un pedido ya cancelado o de un viaje ya salido vuelve con el motivo', async () => {
    const { agente, token } = await comoCliente();

    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 });
    await agente.post(ruta(pedido)).type('form').send({ _csrf: token });
    const otraVez = await agente.post(ruta(pedido)).type('form').send({ _csrf: token });
    assert.equal(otraVez.headers.location, '/mis-pedidos?error=ya-cancelado');
    assert.match((await agente.get(otraVez.headers.location)).text, /alert-danger aviso-admin text-center">Este pedido ya está cancelado/);

    const salido = await crearViaje({ empezado: true });
    const viejo = await Pedido.create({ usuario_id: cliente.id, salida_id: salido.id, plazas: 1, precio_unitario: 250, total: 250 });
    const tarjeta = tarjetaDe((await agente.get('/mis-pedidos')).text, salido);
    assert.ok(!tarjeta.includes('Cancelar reserva'), 'un viaje salido no ofrece cancelar');
    const res = await agente.post(ruta(viejo)).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, '/mis-pedidos?error=fuera-de-plazo');
    assert.ok(!tarjeta.includes('Ya no se puede cancelar'), 'una salida empezada no repite el aviso de plazo');
});

test('el pedido de otro cliente, uno inexistente o un id raro dan 404', async () => {
    const viaje = await crearViaje();
    const ajeno = await reservar({ usuario: otroCliente, salidaId: viaje.id, plazas: 2 });
    const { agente, token } = await comoCliente();
    assert.equal((await agente.post(ruta(ajeno)).type('form').send({ _csrf: token })).status, 404);
    assert.equal((await agente.post('/mis-pedidos/999999999/cancelar').type('form').send({ _csrf: token })).status, 404);
    assert.equal((await agente.post('/mis-pedidos/abc/cancelar').type('form').send({ _csrf: token })).status, 404);
    await ajeno.reload();
    assert.equal(ajeno.estado, 'confirmado');
});

test('cancelar exige sesión de cliente y token CSRF', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 });

    assert.equal((await request(app).post(ruta(pedido))).status, 403, 'sin sesión ni token');

    const { agente: admin, token: tokenAdmin } = await agenteConSesion(app, 'admin@agencia.test');
    assert.equal((await admin.post(ruta(pedido)).type('form').send({ _csrf: tokenAdmin })).status, 403);

    const { agente } = await comoCliente();
    assert.equal((await agente.post(ruta(pedido)).type('form').send({})).status, 403);

    await pedido.reload();
    assert.equal(pedido.estado, 'confirmado');
});

test('el panel de pedidos muestra el estado de cada pedido', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    const { agente: clienteAgente, token } = await comoCliente();
    await clienteAgente.post(ruta(pedido)).type('form').send({ _csrf: token });

    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const html = texto((await agente.get('/admin/pedidos')).text);
    assert.match(html, /<th>Estado<\/th>/);
    const fila = html.slice(html.lastIndexOf('<tr', html.indexOf(`href="/viajes/${viaje.slug}"`)));
    assert.match(fila, /^<tr class="fila-cancelada">/);
    assert.match(fila, /<span class="tarjeta-pedido__estado">Cancelado el /);
    assert.match(html, /<a href="\/viajes\/viaje-a-roma">Viaje a Roma<\/a><\/td><td class="text-nowrap">[^<]+<\/td><td class="text-right">1<\/td><td class="text-right text-nowrap">2150 €<\/td><td class="text-nowrap">Confirmado<\/td>/);
});
