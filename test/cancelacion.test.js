import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST, crearSalidaDePrueba, dentroDe } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import db from '../config/db.js';
import { Salida, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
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
const crearViaje = async ({ disponibles = 10, empezado = false, enDias } = {}) => {
    contador += 1;
    const inicio = enDias !== undefined ? dentroDe(enDias)
        : empezado ? new Date(Date.now() - 86_400_000) : new Date('2035-06-01T09:00:00Z');
    return crearSalidaDePrueba({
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
    viaje_id: viaje.viaje_id, usuario_id: cliente.id, nombre: cliente.nombre, puntuacion: 4, mensaje: 'Reseña de prueba del viaje.'
});

test('cancelar deja el pedido como cancelado con su fecha y libera las plazas', async () => {
    const viaje = await crearViaje({ disponibles: 10 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 3 });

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
    const ajeno = await reservar({ usuario: otroCliente, salidaId: viaje.id, plazas: 2 });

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
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    await assert.rejects(cancelarPedido({ usuario: cliente, pedidoId: pedido.id }), { message: 'Este pedido ya está cancelado' });
    await viaje.reload();
    assert.equal(viaje.disponibles, 10, 'las plazas sólo se devuelven una vez');
});

test('no se puede cancelar un viaje que ya ha salido', async () => {
    const viaje = await crearViaje({ empezado: true });
    const pedido = await Pedido.create({ usuario_id: cliente.id, salida_id: viaje.id, plazas: 2, precio_unitario: 400, total: 800 });
    await assert.rejects(cancelarPedido({ usuario: cliente, pedidoId: pedido.id }), { message: 'Solo se puede cancelar hasta 7 días antes de la salida' });
    await pedido.reload();
    assert.equal(pedido.estado, 'confirmado');
});

test('a menos de 7 días de la salida ya no se puede cancelar y las plazas no vuelven', async () => {
    const viaje = await crearViaje({ enDias: 6 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    await assert.rejects(cancelarPedido({ usuario: cliente, pedidoId: pedido.id }), { message: 'Solo se puede cancelar hasta 7 días antes de la salida' });
    await pedido.reload();
    await viaje.reload();
    assert.equal(pedido.estado, 'confirmado');
    assert.equal(viaje.disponibles, 8);
});

test('con más de 7 días de margen se cancela con normalidad', async () => {
    const viaje = await crearViaje({ enDias: 10 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 2 });
    const { pedido: cancelado } = await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    assert.equal(cancelado.estado, 'cancelado');
});

test('dos cancelaciones simultáneas del mismo pedido sólo devuelven las plazas una vez', async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
        const viaje = await crearViaje({ disponibles: 10 });
        const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 4 });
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
    const a = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 3 });
    const b = await reservar({ usuario: otroCliente, salidaId: viaje.id, plazas: 2 });

    await Promise.all([
        cancelarPedido({ usuario: cliente, pedidoId: a.id }),
        reservar({ usuario: otroCliente, salidaId: viaje.id, plazas: 3 }),
        cancelarPedido({ usuario: otroCliente, pedidoId: b.id }),
        reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 })
    ]);

    await viaje.reload();
    const confirmadas = await Pedido.sum('plazas', { where: { salida_id: viaje.id, estado: 'confirmado' } });
    assert.equal(confirmadas, 4);
    assert.equal(viaje.disponibles + confirmadas, 20);
});

test('tras cancelar, el cliente puede volver a reservar hasta su límite de 5', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 5 });
    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: 1 }), /máximas/);
    await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: 5 });
    assert.equal(await plazasDelCliente(cliente.id, viaje.id), 5);
});

test('cancelar una salida futura no toca la reseña que el cliente escribió tras otra salida ya terminada', async () => {
    // Salida terminada (con reseña) y salida futura del mismo viaje
    const futura = await crearViaje();
    const terminada = await Salida.create({
        viaje_id: futura.viaje_id, fecha_ida: new Date(Date.now() - 20 * 86_400_000),
        fecha_vuelta: new Date(Date.now() - 15 * 86_400_000), precio: 400, disponibles: 5
    });
    await Pedido.create({ usuario_id: cliente.id, salida_id: terminada.id, plazas: 1, precio_unitario: 400, total: 400 });
    await resenar(futura);
    const pedido = await reservar({ usuario: cliente, salidaId: futura.id, plazas: 1 });

    await cancelarPedido({ usuario: cliente, pedidoId: pedido.id });
    assert.equal(await Testimonial.count({ where: { viaje_id: futura.viaje_id } }), 1);
});
