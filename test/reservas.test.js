import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar, ErrorReserva } from '../servicios/reservas.js';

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
    return Viaje.create({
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

const pedidosDe = viaje => Pedido.count({ where: { viaje_id: viaje.id } });

test('una reserva válida descuenta las plazas y guarda precio y total', async () => {
    const viaje = await crearViaje({ disponibles: 10, precio: 1234.55 });
    const pedido = await reservar({ usuario: cliente, slug: viaje.slug, plazas: '3' });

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
        [{ plazas: '0' }, 'Elige entre 1 y 10 plazas'],
        [{ plazas: '11' }, 'Elige entre 1 y 10 plazas'],
        [{ plazas: 'dos' }, 'Elige entre 1 y 10 plazas'],
        [{ plazas: '1.5' }, 'Elige entre 1 y 10 plazas'],
        [{ plazas: undefined }, 'Elige entre 1 y 10 plazas'],
        [{ slug: `${PREFIJO_SLUG_TEST}no-existe` }, 'El viaje no existe'],
        [{ usuario: admin }, 'Solo los clientes pueden reservar'],
        [{ usuario: null }, 'Solo los clientes pueden reservar']
    ];
    for (const [cambio, mensaje] of casos) {
        await assert.rejects(
            reservar({ usuario: cliente, slug: viaje.slug, plazas: '1', ...cambio }),
            error => error instanceof ErrorReserva && error.message === mensaje,
            JSON.stringify(cambio)
        );
    }
    await viaje.reload();
    assert.equal(viaje.disponibles, 2);
    assert.equal(await pedidosDe(viaje), 0);
});

test('mensajes de plazas en singular y sin plazas', async () => {
    const una = await crearViaje({ disponibles: 1 });
    await assert.rejects(reservar({ usuario: cliente, slug: una.slug, plazas: '2' }), { message: 'Solo queda 1 plaza' });
    const ninguna = await crearViaje({ disponibles: 0 });
    await assert.rejects(reservar({ usuario: cliente, slug: ninguna.slug, plazas: '1' }), { message: 'No quedan plazas en este viaje' });
});

test('no se puede reservar un viaje que ya ha empezado', async () => {
    const viaje = await crearViaje({ empezado: true });
    await assert.rejects(reservar({ usuario: cliente, slug: viaje.slug, plazas: '1' }), { message: 'Este viaje ya ha salido' });
    assert.equal(await pedidosDe(viaje), 0);
});

test('dos reservas simultáneas de la última plaza: solo una se confirma', async () => {
    const viaje = await crearViaje({ disponibles: 1 });
    const resultados = await Promise.allSettled([
        reservar({ usuario: cliente, slug: viaje.slug, plazas: '1' }),
        reservar({ usuario: cliente, slug: viaje.slug, plazas: '1' })
    ]);

    const confirmadas = resultados.filter(r => r.status === 'fulfilled');
    const rechazadas = resultados.filter(r => r.status === 'rejected');
    assert.equal(confirmadas.length, 1);
    assert.equal(rechazadas.length, 1);
    assert.ok(rechazadas[0].reason instanceof ErrorReserva);
    assert.equal(rechazadas[0].reason.message, 'No quedan plazas en este viaje');

    await viaje.reload();
    assert.equal(viaje.disponibles, 0);
    assert.equal(await pedidosDe(viaje), 1);
});

test('si falla la creación del pedido, no se descuentan plazas', async (t) => {
    const viaje = await crearViaje({ disponibles: 5 });
    t.mock.method(Pedido, 'create', async () => { throw new Error('fallo simulado'); });
    await assert.rejects(reservar({ usuario: cliente, slug: viaje.slug, plazas: '2' }), { message: 'fallo simulado' });
    await viaje.reload();
    assert.equal(viaje.disponibles, 5, 'la transacción se deshace');
});
