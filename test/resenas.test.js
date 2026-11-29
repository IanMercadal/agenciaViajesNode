import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST } from './helpers.js';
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
    const viaje = await Viaje.create({
        titulo: `Test Reseñas ${contador}`,
        precio: 800,
        fecha_ida: new Date('2034-05-01T09:00:00Z'),
        fecha_vuelta: new Date('2034-05-06T09:00:00Z'),
        imagen: 'destinos_paris.jpg',
        descripcion: 'Viaje de prueba para el servicio de reseñas.',
        disponibles: 5,
        slug: `${PREFIJO_SLUG_TEST}resenas-${contador}`
    });
    return Pedido.create({ usuario_id: usuario.id, viaje_id: viaje.id, plazas: 1, precio_unitario: 800, total: 800 });
};

const valida = { puntuacion: '5', mensaje: 'Todo salió perfecto, muy recomendable.' };

test('un cliente publica la reseña de su pedido: viaje del pedido y su nombre', async () => {
    const creado = await crearPedido();
    const pedido = await pedidoDelCliente(cliente, String(creado.id));
    const resena = await publicarResena({ usuario: cliente, pedido, ...valida });

    assert.equal(resena.pedido_id, creado.id);
    assert.equal(resena.viaje_id, creado.viaje_id);
    assert.equal(resena.nombre, 'Cliente Demo');
    assert.equal(resena.puntuacion, 5);
});

test('un pedido solo se reseña una vez', async () => {
    const creado = await crearPedido();
    await publicarResena({ usuario: cliente, pedido: await pedidoDelCliente(cliente, creado.id), ...valida });

    const conResena = await pedidoDelCliente(cliente, creado.id);
    await assert.rejects(
        publicarResena({ usuario: cliente, pedido: conResena, ...valida }),
        { name: 'ErrorResena', message: 'Ya has reseñado este pedido' }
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
    assert.equal(resultados.find(r => r.status === 'rejected').reason.message, 'Ya has reseñado este pedido');
    assert.equal(await Testimonial.count({ where: { pedido_id: creado.id } }), 1);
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
    assert.equal(await Testimonial.count({ where: { pedido_id: creado.id } }), 0);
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
