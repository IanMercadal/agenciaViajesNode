import { limpiarDatosDeTest } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, UniqueConstraintError, DatabaseError, ForeignKeyConstraintError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Salida, Testimonial } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

// Devuelve los mensajes de validación (vacío si es válido)
const errores = async instancia => {
    try {
        await instancia.validate();
        return [];
    } catch (error) {
        assert.ok(error instanceof ValidationError);
        return error.errors.map(e => e.message);
    }
};

const viajeValido = () => ({
    titulo: 'Viaje de prueba',
    imagen: 'destinos_canada.jpg',
    descripcion: 'Una descripción suficientemente larga',
    slug: 'test-viaje-valido'
});

const salidaValida = () => ({
    viaje_id: 1,
    precio: 1200.5,
    fecha_ida: new Date('2030-01-10T08:00:00Z'),
    fecha_vuelta: new Date('2030-01-20T18:00:00Z'),
    disponibles: 10
});

const testimonialValido = () => ({
    viaje_id: 1,
    nombre: 'Ana',
    puntuacion: 5,
    mensaje: 'Un mensaje de prueba válido'
});

test('un viaje válido no tiene errores', async () => {
    assert.deepEqual(await errores(Viaje.build(viajeValido())), []);
});

const casosViaje = [
    ['título vacío', { titulo: '  ' }, /El título está vacío/],
    ['título demasiado largo', { titulo: 'x'.repeat(121) }, /El título debe tener entre 3 y 120/],
    ['imagen con ruta', { imagen: '../secreto.jpg' }, /El nombre de la imagen no es válido/],
    ['imagen sin extensión de imagen', { imagen: 'foto.exe' }, /El nombre de la imagen no es válido/],
    ['descripción corta', { descripcion: 'corta' }, /La descripción debe tener entre 10 y 2000/],
    ['descripción vacía', { descripcion: '' }, /La descripción está vacía/],
    ['slug con mayúsculas y espacios', { slug: 'Viaje A Roma' }, /El slug no es válido/],
    ['slug demasiado largo', { slug: 'a'.repeat(121) }, /El slug no es válido/],
    ['campo obligatorio ausente', { titulo: null }, /Campo obligatorio: el título/]
];

for (const [caso, cambio, mensaje] of casosViaje) {
    test(`viaje: ${caso} se rechaza`, async () => {
        const mensajes = await errores(Viaje.build({ ...viajeValido(), ...cambio }));
        assert.ok(mensajes.some(m => mensaje.test(m)), `mensajes: ${mensajes.join(' | ')}`);
    });
}

test('una salida válida no tiene errores', async () => {
    assert.deepEqual(await errores(Salida.build(salidaValida())), []);
});

const casosSalida = [
    ['precio negativo', { precio: -1 }, /El precio debe ser un importe/],
    ['precio con tres decimales', { precio: 10.123 }, /El precio debe ser un importe/],
    ['precio no numérico', { precio: 'gratis' }, /El precio debe ser un importe/],
    ['fecha inválida', { fecha_ida: 'no-es-fecha' }, /La fecha de inicio no es una fecha válida/],
    ['vuelta anterior a la ida', { fecha_vuelta: new Date('2030-01-01T00:00:00Z') }, /posterior a la de inicio/],
    ['plazas negativas', { disponibles: -3 }, /Las plazas disponibles: debe ser un número entero/],
    ['plazas decimales', { disponibles: 2.5 }, /Las plazas disponibles: debe ser un número entero/],
    ['sin viaje', { viaje_id: null }, /Campo obligatorio: el viaje/],
    ['sin precio', { precio: null }, /Campo obligatorio: el precio/]
];

for (const [caso, cambio, mensaje] of casosSalida) {
    test(`salida: ${caso} se rechaza`, async () => {
        const mensajes = await errores(Salida.build({ ...salidaValida(), ...cambio }));
        assert.ok(mensajes.some(m => mensaje.test(m)), `mensajes: ${mensajes.join(' | ')}`);
    });
}

test('un testimonio válido no tiene errores', async () => {
    assert.deepEqual(await errores(Testimonial.build(testimonialValido())), []);
});

const casosTestimonio = [
    ['nombre vacío', { nombre: '   ' }, /El nombre está vacío/],
    ['nombre de 61 caracteres', { nombre: 'x'.repeat(61) }, /El nombre debe tener entre 2 y 60/],
    ['puntuación 0', { puntuacion: 0 }, /La puntuación debe estar entre 1 y 5 estrellas/],
    ['puntuación 6', { puntuacion: 6 }, /La puntuación debe estar entre 1 y 5 estrellas/],
    ['puntuación decimal', { puntuacion: 4.5 }, /La puntuación debe estar entre 1 y 5 estrellas/],
    ['puntuación no numérica', { puntuacion: 'cinco' }, /La puntuación debe estar entre 1 y 5 estrellas/],
    ['sin viaje', { viaje_id: null }, /Campo obligatorio: el viaje/],
    ['mensaje corto', { mensaje: 'hola' }, /El mensaje debe tener entre 10 y 500/],
    ['mensaje de 501 caracteres', { mensaje: 'x'.repeat(501) }, /El mensaje debe tener entre 10 y 500/]
];

for (const [caso, cambio, mensaje] of casosTestimonio) {
    test(`testimonio: ${caso} se rechaza`, async () => {
        const mensajes = await errores(Testimonial.build({ ...testimonialValido(), ...cambio }));
        assert.ok(mensajes.some(m => mensaje.test(m)), `mensajes: ${mensajes.join(' | ')}`);
    });
}

test('testimonio: un campo ausente da un mensaje en español', async () => {
    const mensajes = await errores(Testimonial.build({ viaje_id: 1, nombre: 'Ana', mensaje: 'Mensaje de prueba' }));
    assert.deepEqual(mensajes, ['Campo obligatorio: la puntuación']);
});

test('cada campo inválido genera un único mensaje', async () => {
    const mensajes = await errores(Testimonial.build({ viaje_id: 1, nombre: '', puntuacion: '', mensaje: '' }));
    assert.equal(mensajes.length, 3);
});

test('los setters recortan espacios', () => {
    const t = Testimonial.build({ nombre: '  Ana  ', mensaje: '  Mensaje de prueba  ' });
    assert.equal(t.nombre, 'Ana');
    assert.equal(t.mensaje, 'Mensaje de prueba');
});

test('el precio de una salida llega de la BD como número', async () => {
    const salida = await Salida.findOne({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-canada' } }],
        order: [['fecha_ida', 'ASC']]
    });
    assert.equal(typeof salida.precio, 'number');
    assert.equal(salida.precio, 2400);
    assert.equal(typeof salida.disponibles, 'number');
});

test('la BD rechaza una salida con la vuelta antes de la ida o precio negativo', async () => {
    const viaje = await Viaje.create({ ...viajeValido(), slug: 'test-viaje-check-salida' });
    const insertar = (ida, vuelta, precio) => db.query(`INSERT INTO salidas (viaje_id, fecha_ida, fecha_vuelta, precio, disponibles)
        VALUES (${viaje.id}, '${ida}', '${vuelta}', ${precio}, 5)`);
    await assert.rejects(insertar('2031-02-10', '2031-02-01', 100), DatabaseError);
    await assert.rejects(insertar('2031-02-01', '2031-02-10', -5), DatabaseError);
});

test('un viaje con salidas no se puede borrar (RESTRICT)', async () => {
    const viaje = await Viaje.create({ ...viajeValido(), slug: 'test-viaje-con-salida' });
    await Salida.create({ ...salidaValida(), viaje_id: viaje.id });
    await assert.rejects(viaje.destroy(), ForeignKeyConstraintError);
});

test('creado_en se rellena al crear un testimonio', async () => {
    const viaje = await Viaje.create({ ...viajeValido(), slug: 'test-viaje-con-resena' });
    const t = await Testimonial.create({ ...testimonialValido(), viaje_id: viaje.id });
    assert.ok(t.creado_en instanceof Date);
    assert.equal((await t.reload()).usuario_id, null);
});

test('un slug repetido lo rechaza la base de datos', async () => {
    await assert.rejects(
        Viaje.create({ ...viajeValido(), slug: 'viaje-a-roma' }),
        UniqueConstraintError
    );
});
