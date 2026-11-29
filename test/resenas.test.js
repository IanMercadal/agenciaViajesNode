import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST, dentroDe, crearSalidaDePrueba } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
import { pedidoDelCliente, publicarResena, ErrorResena } from '../servicios/resenas.js';
import { cifrarPassword } from '../utils/password.js';

let cliente;
let admin;
let otroCliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    admin = await Usuario.findOne({ where: { email: 'admin@agencia.test' } });
    otroCliente = await Usuario.create({
        nombre: 'Otra Clienta', email: `otra-resenas${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearPedido = async (usuario = cliente) => {
    contador += 1;
    const viaje = await crearSalidaDePrueba({
        titulo: `Test Reseñas ${contador}`,
        precio: 800,
        fecha_ida: dentroDe(-10),
        fecha_vuelta: dentroDe(-5),
        imagen: 'destinos_paris.jpg',
        descripcion: 'Viaje de prueba para el servicio de reseñas.',
        disponibles: 5,
        slug: `${PREFIJO_SLUG_TEST}resenas-${contador}`
    });
    const pedido = await Pedido.create({ usuario_id: usuario.id, salida_id: viaje.id, plazas: 1, precio_unitario: 800, total: 800 });
    pedido.viajeId = viaje.viaje_id;
    return pedido;
};

const valida = { puntuacion: '5', mensaje: 'Todo salió perfecto, muy recomendable.' };

test('un cliente publica la reseña de su pedido: viaje del pedido y su nombre', async () => {
    const creado = await crearPedido();
    const pedido = await pedidoDelCliente(cliente, String(creado.id));
    const resena = await publicarResena({ usuario: cliente, pedido, ...valida });

    assert.equal(resena.usuario_id, cliente.id);
    assert.equal(resena.viaje_id, creado.viajeId);
    assert.equal(resena.nombre, 'Cliente Demo');
    assert.equal(resena.puntuacion, 5);
});

test('un pedido solo se reseña una vez', async () => {
    const creado = await crearPedido();
    await publicarResena({ usuario: cliente, pedido: await pedidoDelCliente(cliente, creado.id), ...valida });

    const conResena = await pedidoDelCliente(cliente, creado.id);
    await assert.rejects(
        publicarResena({ usuario: cliente, pedido: conResena, ...valida }),
        { name: 'ErrorResena', message: 'Ya has reseñado este viaje' }
    );
});

test('dos envíos simultáneos del mismo pedido: solo se guarda una reseña', async () => {
    const creado = await crearPedido();
    // Los dos leen el pedido antes de que exista la reseña
    const [a, b] = await Promise.all([pedidoDelCliente(cliente, creado.id), pedidoDelCliente(cliente, creado.id)]);
    const resultados = await Promise.allSettled([
        publicarResena({ usuario: cliente, pedido: a, ...valida }),
        publicarResena({ usuario: cliente, pedido: b, ...valida })
    ]);
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(resultados.find(r => r.status === 'rejected').reason.message, 'Ya has reseñado este viaje');
    assert.equal(await Testimonial.count({ where: { viaje_id: creado.viajeId } }), 1);
});

test('puntuación y texto no válidos devuelven los mensajes del modelo', async () => {
    const creado = await crearPedido();
    const pedido = await pedidoDelCliente(cliente, creado.id);
    const casos = [
        [{ puntuacion: '0', mensaje: valida.mensaje }, ['La puntuación debe estar entre 1 y 5 estrellas']],
        [{ puntuacion: '6', mensaje: valida.mensaje }, ['La puntuación debe estar entre 1 y 5 estrellas']],
        [{ puntuacion: 'cinco', mensaje: valida.mensaje }, ['La puntuación debe estar entre 1 y 5 estrellas']],
        [{ puntuacion: '', mensaje: valida.mensaje }, ['Campo obligatorio: la puntuación']],
        [{ puntuacion: '4', mensaje: 'corto' }, ['El mensaje debe tener entre 10 y 500 caracteres']],
        [{ puntuacion: undefined, mensaje: undefined }, ['Campo obligatorio: la puntuación', 'El mensaje está vacío']]
    ];
    for (const [datos, esperados] of casos) {
        await assert.rejects(publicarResena({ usuario: cliente, pedido, ...datos }), error => {
            assert.ok(error instanceof ErrorResena);
            assert.deepEqual(error.mensajes, esperados, JSON.stringify(datos));
            return true;
        });
    }
    assert.equal(await Testimonial.count({ where: { viaje_id: creado.viajeId } }), 0);
});

test('un pedido ajeno, inexistente o con id no numérico no se encuentra', async () => {
    const ajeno = await crearPedido(otroCliente);
    assert.equal(await pedidoDelCliente(cliente, ajeno.id), null);
    assert.equal(await pedidoDelCliente(cliente, '999999999'), null);
    assert.equal(await pedidoDelCliente(cliente, '1 OR 1=1'), null);
    assert.equal(await pedidoDelCliente(admin, ajeno.id), null);
});

test('no se puede publicar la reseña de un pedido ajeno ni siendo admin', async () => {
    const ajeno = await Pedido.findByPk((await crearPedido(otroCliente)).id);
    for (const usuario of [cliente, admin, null]) {
        await assert.rejects(publicarResena({ usuario, pedido: ajeno, ...valida }), {
            message: 'Solo puedes reseñar tus propios pedidos'
        });
    }
});

// Segundo pedido del mismo cliente para el mismo viaje
const otroPedidoDelViaje = pedido => Pedido.create({
    usuario_id: pedido.usuario_id, salida_id: pedido.salida_id, plazas: 2, precio_unitario: 800, total: 1600
});

test('con dos pedidos del mismo viaje solo se publica una reseña', async () => {
    const primero = await crearPedido();
    const segundo = await otroPedidoDelViaje(primero);
    await publicarResena({ usuario: cliente, pedido: await pedidoDelCliente(cliente, primero.id), ...valida });

    await assert.rejects(
        publicarResena({ usuario: cliente, pedido: await pedidoDelCliente(cliente, segundo.id), ...valida, mensaje: 'Intento de segunda reseña del viaje.' }),
        { message: 'Ya has reseñado este viaje' }
    );
    assert.equal(await Testimonial.count({ where: { viaje_id: primero.viajeId } }), 1);
});

test('dos envíos simultáneos desde pedidos distintos del mismo viaje: una sola reseña', async () => {
    const primero = await crearPedido();
    const segundo = await otroPedidoDelViaje(primero);
    const [a, b] = await Promise.all([pedidoDelCliente(cliente, primero.id), pedidoDelCliente(cliente, segundo.id)]);
    const resultados = await Promise.allSettled([
        publicarResena({ usuario: cliente, pedido: a, ...valida }),
        publicarResena({ usuario: cliente, pedido: b, ...valida })
    ]);
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(resultados.find(r => r.status === 'rejected').reason.message, 'Ya has reseñado este viaje');
    assert.equal(await Testimonial.count({ where: { viaje_id: primero.viajeId } }), 1);
});

test('el mismo viaje lo pueden reseñar clientes distintos', async () => {
    const mio = await crearPedido();
    const suyo = await Pedido.create({ usuario_id: otroCliente.id, salida_id: mio.salida_id, plazas: 1, precio_unitario: 800, total: 800 });
    await publicarResena({ usuario: cliente, pedido: await pedidoDelCliente(cliente, mio.id), ...valida });
    await publicarResena({ usuario: otroCliente, pedido: await pedidoDelCliente(otroCliente, suyo.id), ...valida });
    assert.equal(await Testimonial.count({ where: { viaje_id: mio.viajeId } }), 2);
});
