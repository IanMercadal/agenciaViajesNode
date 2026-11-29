import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { UniqueConstraintError, ForeignKeyConstraintError, DatabaseError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';

// Restricciones de la tabla de reseñas en la propia BD (última barrera)

let cliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearPedido = async () => {
    contador += 1;
    const viaje = await Viaje.create({
        titulo: `Test Reseña ${contador}`,
        precio: 500,
        fecha_ida: new Date('2034-03-01T09:00:00Z'),
        fecha_vuelta: new Date('2034-03-05T09:00:00Z'),
        imagen: 'destinos_roma.jpg',
        descripcion: 'Viaje de prueba para las reseñas.',
        disponibles: 5,
        slug: `${PREFIJO_SLUG_TEST}resena-modelo-${contador}`
    });
    const pedido = await Pedido.create({
        usuario_id: cliente.id, viaje_id: viaje.id, plazas: 1, precio_unitario: 500, total: 500
    });
    return { viaje, pedido };
};

const resenaDe = ({ viaje, pedido }) => ({
    viaje_id: viaje.id,
    pedido_id: pedido?.id ?? null,
    nombre: 'Cliente Demo',
    puntuacion: 4,
    mensaje: 'Un viaje muy recomendable.'
});

test('un pedido solo admite una reseña (UNIQUE en la BD)', async () => {
    const datos = await crearPedido();
    await Testimonial.create(resenaDe(datos));
    await assert.rejects(Testimonial.create(resenaDe(datos)), UniqueConstraintError);
});

test('la BD rechaza una puntuación fuera de 1 a 5 aunque se salte el modelo', async () => {
    const { viaje } = await crearPedido();
    await assert.rejects(
        db.query(`INSERT INTO testimoniales (viaje_id, nombre, puntuacion, mensaje)
                  VALUES (${viaje.id}, 'Test', 6, 'Mensaje de prueba válido')`),
        DatabaseError
    );
});

test('un pedido con reseña no se puede borrar (RESTRICT)', async () => {
    const datos = await crearPedido();
    await Testimonial.create(resenaDe(datos));
    await assert.rejects(datos.pedido.destroy(), ForeignKeyConstraintError);
});

test('borrar un viaje borra sus reseñas de demostración (CASCADE)', async () => {
    const { viaje, pedido } = await crearPedido();
    await pedido.destroy();
    const resena = await Testimonial.create(resenaDe({ viaje }));
    await viaje.destroy();
    assert.equal(await Testimonial.findByPk(resena.id), null);
});

test('las asociaciones cargan viaje y pedido de una reseña', async () => {
    const datos = await crearPedido();
    const creada = await Testimonial.create(resenaDe(datos));
    const resena = await Testimonial.findByPk(creada.id, { include: ['viaje', 'pedido'] });
    assert.equal(resena.viaje.slug, datos.viaje.slug);
    assert.equal(resena.pedido.id, datos.pedido.id);
    const pedido = await Pedido.findByPk(datos.pedido.id, { include: 'resena' });
    assert.equal(pedido.resena.id, creada.id);
});
