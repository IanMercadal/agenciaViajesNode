import { limpiarDatosDeTest, PREFIJO_SLUG_TEST, DOMINIO_TEST, crearSalidaDePrueba } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { UniqueConstraintError, ForeignKeyConstraintError, DatabaseError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Usuario, Testimonial } from '../models/asociaciones.js';
import { cifrarPassword } from '../utils/password.js';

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
const crearViaje = async () => {
    contador += 1;
    // Las reseñas son del viaje: se devuelve el viaje (con una salida de prueba)
    return (await crearSalidaDePrueba({
        titulo: `Test Reseña ${contador}`,
        precio: 500,
        fecha_ida: new Date('2034-03-01T09:00:00Z'),
        fecha_vuelta: new Date('2034-03-05T09:00:00Z'),
        imagen: 'destinos_roma.jpg',
        descripcion: 'Viaje de prueba para las reseñas.',
        disponibles: 5,
        slug: `${PREFIJO_SLUG_TEST}resena-modelo-${contador}`
    })).viaje;
};

const resenaDe = (viaje, usuario = cliente) => ({
    viaje_id: viaje.id,
    usuario_id: usuario?.id ?? null,
    nombre: usuario?.nombre ?? 'Autor Demo',
    puntuacion: 4,
    mensaje: 'Un viaje muy recomendable.'
});

test('un cliente solo puede tener una reseña por viaje (UNIQUE en la BD)', async () => {
    const viaje = await crearViaje();
    await Testimonial.create(resenaDe(viaje));
    await assert.rejects(Testimonial.create(resenaDe(viaje)), UniqueConstraintError);
});

test('el mismo cliente puede reseñar viajes distintos', async () => {
    await Testimonial.create(resenaDe(await crearViaje()));
    await Testimonial.create(resenaDe(await crearViaje()));
});

test('varias reseñas de demostración (sin usuario) del mismo viaje no chocan', async () => {
    const viaje = await crearViaje();
    await Testimonial.create(resenaDe(viaje, null));
    await Testimonial.create(resenaDe(viaje, null));
    assert.equal(await Testimonial.count({ where: { viaje_id: viaje.id } }), 2);
});

test('la BD rechaza una puntuación fuera de 1 a 5 aunque se salte el modelo', async () => {
    const viaje = await crearViaje();
    await assert.rejects(
        db.query(`INSERT INTO testimoniales (viaje_id, nombre, puntuacion, mensaje)
                  VALUES (${viaje.id}, 'Test', 6, 'Mensaje de prueba válido')`),
        DatabaseError
    );
});

test('un usuario con reseñas no se puede borrar (RESTRICT)', async () => {
    const usuario = await Usuario.create({
        nombre: 'Con Reseña', email: `con-resena${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
    await Testimonial.create(resenaDe(await crearViaje(), usuario));
    await assert.rejects(usuario.destroy(), ForeignKeyConstraintError);
});

test('borrar un viaje (sin salidas) borra sus reseñas (CASCADE)', async () => {
    const viaje = await Viaje.create({
        titulo: 'Test Reseña sin salidas', imagen: 'destinos_roma.jpg',
        descripcion: 'Viaje de prueba sin salidas.', slug: `${PREFIJO_SLUG_TEST}resena-sin-salidas`
    });
    const resena = await Testimonial.create(resenaDe(viaje, null));
    await viaje.destroy();
    assert.equal(await Testimonial.findByPk(resena.id), null);
});

test('las asociaciones cargan el viaje y el cliente de una reseña', async () => {
    const viaje = await crearViaje();
    const creada = await Testimonial.create(resenaDe(viaje));
    const resena = await Testimonial.findByPk(creada.id, { include: ['viaje', 'usuario'] });
    assert.equal(resena.viaje.slug, viaje.slug);
    assert.equal(resena.usuario.email, 'cliente@agencia.test');
});
