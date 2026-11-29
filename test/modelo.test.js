import { DOMINIO_TEST, limpiarDatosDeTest } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, UniqueConstraintError } from 'sequelize';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';
import { Testimonial } from '../models/Testimoniales.js';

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
    precio: 1200.5,
    fecha_ida: new Date('2030-01-10T08:00:00Z'),
    fecha_vuelta: new Date('2030-01-20T18:00:00Z'),
    imagen: 'destinos_canada.jpg',
    descripcion: 'Una descripción suficientemente larga',
    disponibles: 10,
    slug: 'test-viaje-valido'
});

const testimonialValido = () => ({
    nombre: 'Ana',
    correo: `ana${DOMINIO_TEST}`,
    mensaje: 'Un mensaje de prueba válido'
});

test('un viaje válido no tiene errores', async () => {
    assert.deepEqual(await errores(Viaje.build(viajeValido())), []);
});

const casosViaje = [
    ['título vacío', { titulo: '  ' }, /El título está vacío/],
    ['título demasiado largo', { titulo: 'x'.repeat(121) }, /El título debe tener entre 3 y 120/],
    ['precio negativo', { precio: -1 }, /El precio debe ser un importe/],
    ['precio con tres decimales', { precio: 10.123 }, /El precio debe ser un importe/],
    ['precio no numérico', { precio: 'gratis' }, /El precio debe ser un importe/],
    ['fecha inválida', { fecha_ida: 'no-es-fecha' }, /La fecha de inicio no es una fecha válida/],
    ['vuelta anterior a la ida', { fecha_vuelta: new Date('2030-01-01T00:00:00Z') }, /posterior a la de inicio/],
    ['imagen con ruta', { imagen: '../secreto.jpg' }, /El nombre de la imagen no es válido/],
    ['imagen sin extensión de imagen', { imagen: 'foto.exe' }, /El nombre de la imagen no es válido/],
    ['descripción corta', { descripcion: 'corta' }, /La descripción debe tener entre 10 y 2000/],
    ['descripción vacía', { descripcion: '' }, /La descripción está vacía/],
    ['plazas negativas', { disponibles: -3 }, /Las plazas disponibles: debe ser un número entero/],
    ['plazas decimales', { disponibles: 2.5 }, /Las plazas disponibles: debe ser un número entero/],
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

test('un testimonio válido no tiene errores', async () => {
    assert.deepEqual(await errores(Testimonial.build(testimonialValido())), []);
});

const casosTestimonio = [
    ['nombre vacío', { nombre: '   ' }, /El nombre está vacío/],
    ['nombre de 61 caracteres', { nombre: 'x'.repeat(61) }, /El nombre debe tener entre 2 y 60/],
    ['correo sin dominio', { correo: 'ana@' }, /El correo no es válido/],
    ['correo de 255 caracteres', { correo: `${'a'.repeat(244)}${DOMINIO_TEST}` }, /El correo no es válido/],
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
    const mensajes = await errores(Testimonial.build({ nombre: 'Ana', mensaje: 'Mensaje de prueba' }));
    assert.deepEqual(mensajes, ['Campo obligatorio: el correo']);
});

test('cada campo inválido genera un único mensaje', async () => {
    const mensajes = await errores(Testimonial.build({ nombre: '', correo: '', mensaje: '' }));
    assert.equal(mensajes.length, 3);
});

test('los setters recortan espacios y el correo pasa a minúsculas', () => {
    const t = Testimonial.build({ nombre: '  Ana  ', correo: '  ANA@Test.Local ', mensaje: '  Mensaje de prueba  ' });
    assert.equal(t.nombre, 'Ana');
    assert.equal(t.correo, 'ana@test.local');
    assert.equal(t.mensaje, 'Mensaje de prueba');
});

test('el precio llega de la BD como número', async () => {
    const viaje = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    assert.equal(typeof viaje.precio, 'number');
    assert.equal(viaje.precio, 38000);
    assert.equal(typeof viaje.disponibles, 'number');
});

test('creado_en se rellena al crear un testimonio', async () => {
    const t = await Testimonial.create({ ...testimonialValido(), correo: `fecha${DOMINIO_TEST}` });
    assert.ok(t.creado_en instanceof Date);
});

test('un slug repetido lo rechaza la base de datos', async () => {
    await assert.rejects(
        Viaje.create({ ...viajeValido(), slug: 'viaje-a-roma' }),
        UniqueConstraintError
    );
});
