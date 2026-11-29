import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, DatabaseError } from 'sequelize';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar, plazasDelCliente } from '../servicios/reservas.js';
import { pedidoDelCliente } from '../servicios/resenas.js';

// Estado de los pedidos: los cancelados se conservan, pero sus plazas no cuentan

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
        titulo: `Test Estado ${contador}`,
        precio: 300,
        fecha_ida: new Date('2035-05-01T09:00:00Z'),
        fecha_vuelta: new Date('2035-05-04T09:00:00Z'),
        imagen: 'destinos_paris.jpg',
        descripcion: 'Viaje de prueba para el estado de los pedidos.',
        disponibles,
        slug: `${PREFIJO_SLUG_TEST}estado-${contador}`
    });
};

// Pedido cancelado creado directamente (sus plazas ya se devolvieron al viaje)
const pedidoCancelado = (viaje, plazas = 3) => Pedido.create({
    usuario_id: cliente.id, viaje_id: viaje.id, plazas, precio_unitario: 300, total: 300 * plazas,
    estado: 'cancelado', cancelado_en: new Date()
});

test('un pedido nuevo nace confirmado y sin fecha de cancelación', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 });
    await pedido.reload();
    assert.equal(pedido.estado, 'confirmado');
    assert.equal(pedido.cancelado_en, null);
});

test('el modelo exige fecha de cancelación sólo en los cancelados', async () => {
    const base = { usuario_id: 1, viaje_id: 1, plazas: 1, precio_unitario: 10, total: 10 };
    for (const datos of [{ estado: 'cancelado' }, { estado: 'confirmado', cancelado_en: new Date() }]) {
        await assert.rejects(Pedido.build({ ...base, ...datos }).validate(), error => {
            assert.ok(error instanceof ValidationError);
            assert.match(error.errors[0].message, /Un pedido cancelado debe tener fecha de cancelación/);
            return true;
        });
    }
    await assert.rejects(Pedido.build({ ...base, estado: 'perdido' }).validate(), /El estado del pedido no es válido/);
});

test('la BD rechaza un estado incoherente aunque se salte el modelo', async () => {
    const viaje = await crearViaje();
    const insertar = (estado, fecha) => db.query(`INSERT INTO pedidos
        (usuario_id, viaje_id, plazas, precio_unitario, total, estado, cancelado_en)
        VALUES (${cliente.id}, ${viaje.id}, 1, 300, 300, '${estado}', ${fecha})`);
    await assert.rejects(insertar('cancelado', 'NULL'), DatabaseError);
    await assert.rejects(insertar('confirmado', 'NOW()'), DatabaseError);
});

test('el límite de 5 plazas por cliente no cuenta los pedidos cancelados', async () => {
    const viaje = await crearViaje();
    await pedidoCancelado(viaje, 5);
    assert.equal(await plazasDelCliente(cliente.id, viaje.id), 0);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 5 });
    assert.equal(await plazasDelCliente(cliente.id, viaje.id), 5);
});

test('las vendidas del panel y la capacidad al editar no cuentan los cancelados', async () => {
    const viaje = await crearViaje(10);
    await pedidoCancelado(viaje, 3);
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 2 });
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');

    const listado = (await agente.get('/admin/viajes')).text;
    const fila = listado.slice(listado.indexOf(`href="/viajes/${viaje.slug}"`));
    assert.ok(fila.includes('<td class="text-right">8</td><td class="text-right">2</td>'), 'libres 8, vendidas 2');

    const formulario = (await agente.get(`/admin/viajes/${viaje.id}/editar`)).text;
    assert.match(formulario, /name="plazas_totales" value="10" min="2"/);
    assert.match(formulario, /Ya hay 2 plazas vendidas/);
});

test('un pedido cancelado no permite escribir una reseña', async () => {
    const viaje = await crearViaje();
    const cancelado = await pedidoCancelado(viaje, 1);
    assert.equal(await pedidoDelCliente(cliente, cancelado.id), null);

    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await agente.get(`/mis-pedidos/${cancelado.id}/resena`)).status, 404);
});
