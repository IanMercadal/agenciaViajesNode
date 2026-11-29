import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
import { reservar, cancelarPedido, plazasDelCliente } from '../servicios/reservas.js';
import { cifrarPassword } from '../utils/password.js';

let cliente;
let admin;
let otroCliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    admin = await Usuario.findOne({ where: { email: 'admin@agencia.test' } });
    otroCliente = await Usuario.create({
        nombre: 'Otra Viajera', email: `otra-cancelacion${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearViaje = async ({ disponibles = 10, empezado = false } = {}) => {
    contador += 1;
    const inicio = empezado ? new Date(Date.now() - 86_400_000) : new Date('2035-06-01T09:00:00Z');
    return Viaje.create({
        titulo: `Test Cancelación ${contador}`,
        precio: 400,
        fecha_ida: inicio,
        fecha_vuelta: new Date(inicio.getTime() + 3 * 86_400_000),
        imagen: 'destinos_grecia.jpg',
        descripcion: 'Viaje de prueba para cancelar pedidos.',
        disponibles,
        slug: `${PREFIJO_SLUG_TEST}cancelacion-${contador}`
    });
};

const resenar = viaje => Testimonial.create({
    viaje_id: viaje.id, usuario_id: cliente.id, nombre: cliente.nombre, puntuacion: 4, mensaje: 'Reseña de prueba del viaje.'
});

test('cancelar deja el pedido como cancelado con su fecha y libera las plazas', async () => {
    const viaje = await crearViaje({ disponibles: 10 });
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 3 });

    const resultado = await cancelarPedido({ usuario: cliente, pedidoId: String(pedido.id) });
    assert.equal(resultado.pedido.plazas, 3);

    await pedido.reload();
    assert.equal(pedido.estado, 'cancelado');
    assert.ok(pedido.cancelado_en instanceof Date);
    assert.equal(Number(pedido.total), 1200, 'el pedido conserva sus datos');

    await viaje.reload();
    assert.equal(viaje.disponibles, 10);
    assert.equal(await plazasDelCliente(cliente.id, viaje.id), 0);
});

test('un pedido ajeno, inexistente o con id raro no se encuentra y no cambia nada', async () => {
    const viaje = await crearViaje();
    const ajeno = await reservar({ usuario: otroCliente, slug: viaje.slug, plazas: 2 });

    assert.equal(await cancelarPedido({ usuario: cliente, pedidoId: ajeno.id }), null);
    assert.equal(await cancelarPedido({ usuario: admin, pedidoId: ajeno.id }), null);
    assert.equal(await cancelarPedido({ usuario: null, pedidoId: ajeno.id }), null);
    assert.equal(await cancelarPedido({ usuario: cliente, pedidoId: '999999999' }), null);
    assert.equal(await cancelarPedido({ usuario: cliente, pedidoId: '1 OR 1=1' }), null);

    await ajeno.reload();
    assert.equal(ajeno.estado, 'confirmado');
    await viaje.reload();
    assert.equal(viaje.disponibles, 8);
});

test('un pedido ya cancelado no se puede volver a cancelar', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 2 });
    await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    await assert.rejects(cancelarPedido({ usuario: cliente, pedidoId: pedido.id }), { message: 'Este pedido ya está cancelado' });
    await viaje.reload();
    assert.equal(viaje.disponibles, 10, 'las plazas sólo se devuelven una vez');
});

test('no se puede cancelar un viaje que ya ha salido', async () => {
    const viaje = await crearViaje({ empezado: true });
    const pedido = await Pedido.create({ usuario_id: cliente.id, viaje_id: viaje.id, plazas: 2, precio_unitario: 400, total: 800 });
    await assert.rejects(cancelarPedido({ usuario: cliente, pedidoId: pedido.id }), { message: 'No se puede cancelar un viaje que ya ha salido' });
    await pedido.reload();
    assert.equal(pedido.estado, 'confirmado');
});

test('dos cancelaciones simultáneas del mismo pedido sólo devuelven las plazas una vez', async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
        const viaje = await crearViaje({ disponibles: 10 });
        const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 4 });
        const resultados = await Promise.allSettled([
            cancelarPedido({ usuario: cliente, pedidoId: pedido.id }),
            cancelarPedido({ usuario: cliente, pedidoId: pedido.id })
        ]);
        assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1, `ronda ${ronda}`);
        assert.equal(resultados.find(r => r.status === 'rejected').reason.message, 'Este pedido ya está cancelado');
        await viaje.reload();
        assert.equal(viaje.disponibles, 10, `ronda ${ronda}`);
    }
});

test('cancelaciones y reservas a la vez: libres + confirmadas = capacidad', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const a = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 3 });
    const b = await reservar({ usuario: otroCliente, slug: viaje.slug, plazas: 2 });

    await Promise.all([
        cancelarPedido({ usuario: cliente, pedidoId: a.id }),
        reservar({ usuario: otroCliente, slug: viaje.slug, plazas: 3 }),
        cancelarPedido({ usuario: otroCliente, pedidoId: b.id }),
        reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 })
    ]);

    await viaje.reload();
    const confirmadas = await Pedido.sum('plazas', { where: { viaje_id: viaje.id, estado: 'confirmado' } });
    assert.equal(confirmadas, 4);
    assert.equal(viaje.disponibles + confirmadas, 20);
});

test('tras cancelar, el cliente puede volver a reservar hasta su límite de 5', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 5 });
    await assert.rejects(reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 }), /máximas/);
    await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 5 });
    assert.equal(await plazasDelCliente(cliente.id, viaje.id), 5);
});

test('cancelar el único pedido del viaje borra la reseña del cliente', async () => {
    const viaje = await crearViaje();
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 });
    await resenar(viaje);

    const { resenaBorrada } = await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    assert.equal(resenaBorrada, true);
    assert.equal(await Testimonial.count({ where: { viaje_id: viaje.id } }), 0);
});

test('con otro pedido confirmado del viaje la reseña se mantiene', async () => {
    const viaje = await crearViaje();
    const primero = await reservar({ usuario: cliente, slug: viaje.slug, plazas: 1 });
    await reservar({ usuario: cliente, slug: viaje.slug, plazas: 2 });
    await resenar(viaje);

    const { resenaBorrada } = await cancelarPedido({ usuario: cliente, pedidoId: primero.id });
    assert.equal(resenaBorrada, false);
    assert.equal(await Testimonial.count({ where: { viaje_id: viaje.id } }), 1);
});
