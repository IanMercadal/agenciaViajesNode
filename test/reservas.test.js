import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST, crearSalidaDePrueba } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import db from '../config/db.js';
import { Salida, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar, ErrorReserva } from '../servicios/reservas.js';
import { cifrarPassword } from '../utils/password.js';

let cliente;
let admin;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    admin = await Usuario.findOne({ where: { email: 'admin@agencia.test' } });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearViaje = async ({ disponibles = 10, precio = 1234.55, empezado = false } = {}) => {
    contador += 1;
    const inicio = empezado ? new Date(Date.now() - 86_400_000) : new Date('2033-06-01T09:00:00Z');
    return crearSalidaDePrueba({
        titulo: `Test Reserva ${contador}`,
        precio,
        fecha_ida: inicio,
        fecha_vuelta: new Date(inicio.getTime() + 5 * 86_400_000),
        imagen: 'destinos_grecia.jpg',
        descripcion: 'Viaje de prueba para las reservas.',
        disponibles,
        slug: `${PREFIJO_SLUG_TEST}reserva-${contador}`
    });
};

const pedidosDe = viaje => Pedido.count({ where: { salida_id: viaje.id } });

test('una reserva válida descuenta las plazas y guarda precio y total', async () => {
    const viaje = await crearViaje({ disponibles: 10, precio: 1234.55 });
    const pedido = await reservar({ usuario: cliente, salidaId: viaje.id, plazas: '3' });

    assert.equal(pedido.plazas, 3);
    assert.equal(Number(pedido.precio_unitario), 1234.55);
    assert.equal(Number(pedido.total), 3703.65);
    assert.equal(pedido.usuario_id, cliente.id);

    await viaje.reload();
    assert.equal(viaje.disponibles, 7);
});

test('las reservas no válidas se rechazan sin cambiar la base de datos', async () => {
    const viaje = await crearViaje({ disponibles: 2 });
    const casos = [
        [{ plazas: '3' }, 'Solo quedan 2 plazas'],
        [{ plazas: '0' }, 'Elige entre 1 y 5 plazas'],
        [{ plazas: '6' }, 'Elige entre 1 y 5 plazas'],
        [{ plazas: 'dos' }, 'Elige entre 1 y 5 plazas'],
        [{ plazas: '1.5' }, 'Elige entre 1 y 5 plazas'],
        [{ plazas: undefined }, 'Elige entre 1 y 5 plazas'],
        [{ usuario: admin }, 'Solo los clientes pueden reservar'],
        [{ usuario: null }, 'Solo los clientes pueden reservar']
    ];
    for (const [cambio, mensaje] of casos) {
        await assert.rejects(
            reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1', ...cambio }),
            error => error instanceof ErrorReserva && error.message === mensaje,
            JSON.stringify(cambio)
        );
    }
    await viaje.reload();
    assert.equal(viaje.disponibles, 2);
    assert.equal(await pedidosDe(viaje), 0);
});

test('una salida inexistente o con id raro no se reserva (null -> 404) y no cambia nada', async () => {
    for (const salidaId of ['999999999', 'abc', undefined]) {
        assert.equal(await reservar({ usuario: cliente, salidaId, plazas: '1' }), null, String(salidaId));
    }
});

test('dos salidas del mismo viaje tienen plazas y límite por cliente independientes', async () => {
    const primera = await crearViaje({ disponibles: 10 });
    const segunda = await Salida.create({
        viaje_id: primera.viaje_id, fecha_ida: new Date('2033-09-01T09:00:00Z'),
        fecha_vuelta: new Date('2033-09-06T09:00:00Z'), precio: 1500, disponibles: 10
    });
    await reservar({ usuario: cliente, salidaId: primera.id, plazas: '5' });
    const pedido = await reservar({ usuario: cliente, salidaId: segunda.id, plazas: '5' });
    assert.equal(Number(pedido.precio_unitario), 1500, 'cada salida tiene su precio');
    await primera.reload();
    await segunda.reload();
    assert.equal(primera.disponibles, 5);
    assert.equal(segunda.disponibles, 5);
});

test('mensajes de plazas en singular y sin plazas', async () => {
    const una = await crearViaje({ disponibles: 1 });
    await assert.rejects(reservar({ usuario: cliente, salidaId: una.id, plazas: '2' }), { message: 'Solo queda 1 plaza' });
    const ninguna = await crearViaje({ disponibles: 0 });
    await assert.rejects(reservar({ usuario: cliente, salidaId: ninguna.id, plazas: '1' }), { message: 'No quedan plazas en esta salida' });
});

test('no se puede reservar un viaje que ya ha empezado', async () => {
    const viaje = await crearViaje({ empezado: true });
    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1' }), { message: 'Esta salida ya ha empezado' });
    assert.equal(await pedidosDe(viaje), 0);
});

test('dos reservas simultáneas de la última plaza: solo una se confirma', async () => {
    const viaje = await crearViaje({ disponibles: 1 });
    const resultados = await Promise.allSettled([
        reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1' }),
        reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1' })
    ]);

    const confirmadas = resultados.filter(r => r.status === 'fulfilled');
    const rechazadas = resultados.filter(r => r.status === 'rejected');
    assert.equal(confirmadas.length, 1);
    assert.equal(rechazadas.length, 1);
    assert.ok(rechazadas[0].reason instanceof ErrorReserva);
    assert.equal(rechazadas[0].reason.message, 'No quedan plazas en esta salida');

    await viaje.reload();
    assert.equal(viaje.disponibles, 0);
    assert.equal(await pedidosDe(viaje), 1);
});

test('si falla la creación del pedido, no se descuentan plazas', async (t) => {
    const viaje = await crearViaje({ disponibles: 5 });
    t.mock.method(Pedido, 'create', async () => { throw new Error('fallo simulado'); });
    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: '2' }), { message: 'fallo simulado' });
    await viaje.reload();
    assert.equal(viaje.disponibles, 5, 'la transacción se deshace');
});

// ── Límite de plazas por cliente y viaje (5, sumando todos sus pedidos) ──

test('un cliente no puede pasar de 5 plazas en un viaje sumando varios pedidos', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: '3' });

    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: '3' }), {
        message: 'Ya tienes 3 plazas en esta salida: puedes reservar 2 más como máximo'
    });
    await viaje.reload();
    assert.equal(viaje.disponibles, 17, 'la reserva rechazada no descuenta plazas');

    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: '2' });
    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1' }), {
        message: 'Ya tienes las 5 plazas máximas en esta salida'
    });
    assert.equal(await Pedido.sum('plazas', { where: { salida_id: viaje.id, usuario_id: cliente.id } }), 5);
});

test('con 1 plaza reservada el mensaje va en singular', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: '1' });
    await assert.rejects(reservar({ usuario: cliente, salidaId: viaje.id, plazas: '5' }), {
        message: 'Ya tienes 1 plaza en esta salida: puedes reservar 4 más como máximo'
    });
});

test('el límite es por cliente: otro cliente puede reservar sus propias 5 plazas', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    await reservar({ usuario: cliente, salidaId: viaje.id, plazas: '5' });
    const otro = await Usuario.create({
        nombre: 'Otro Viajero', email: `otro-viajero${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
    await reservar({ usuario: otro, salidaId: viaje.id, plazas: '5' });
    await viaje.reload();
    assert.equal(viaje.disponibles, 10);
});

test('dos reservas simultáneas del mismo cliente no superan su límite', async () => {
    const viaje = await crearViaje({ disponibles: 20 });
    const resultados = await Promise.allSettled([
        reservar({ usuario: cliente, salidaId: viaje.id, plazas: '3' }),
        reservar({ usuario: cliente, salidaId: viaje.id, plazas: '3' })
    ]);
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
    assert.match(resultados.find(r => r.status === 'rejected').reason.message, /Ya tienes 3 plazas en esta salida/);
    await viaje.reload();
    assert.equal(viaje.disponibles, 17);
});
