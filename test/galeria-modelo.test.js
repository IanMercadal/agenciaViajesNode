import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ValidationError, DatabaseError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, ViajeImagen } from '../models/asociaciones.js';
import { MAX_SECUNDARIAS } from '../models/ViajeImagen.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearViaje = () => {
    contador += 1;
    return Viaje.create({
        titulo: `Test Galería ${contador}`, imagen: 'destinos_roma.jpg',
        descripcion: 'Viaje de prueba para la galería.', slug: `${PREFIJO_SLUG_TEST}galeria-modelo-${contador}`
    });
};

const mensajes = async promesa => {
    const error = await promesa.then(() => null, e => e);
    assert.ok(error instanceof ValidationError, 'debe fallar la validación');
    return error.errors.map(e => e.message);
};

test('cada viaje de ejemplo tiene sus 4 imágenes secundarias, en orden y con su archivo', async () => {
    const viajes = await Viaje.findAll({
        where: { slug: ['viaje-a-canada', 'viaje-a-grecia', 'viaje-a-londres', 'viaje-a-paris', 'viaje-a-rio', 'viaje-a-roma'] },
        include: [{ model: ViajeImagen, as: 'imagenes' }],
        order: [[{ model: ViajeImagen, as: 'imagenes' }, 'orden', 'ASC']]
    });
    assert.equal(viajes.length, 6);
    for (const viaje of viajes) {
        assert.equal(viaje.imagenes.length, MAX_SECUNDARIAS, viaje.titulo);
        assert.deepEqual(viaje.imagenes.map(i => i.orden), [0, 1, 2, 3]);
        for (const imagen of viaje.imagenes) {
            assert.match(imagen.ruta, /^galeria\/[a-z]+-[1-4]\.jpg$/);
            assert.ok(existsSync(new URL(`../public/img/${imagen.ruta}`, import.meta.url)), imagen.ruta);
        }
        const textos = viaje.imagenes.map(i => i.alt);
        assert.equal(new Set(textos).size, MAX_SECUNDARIAS, `cada foto de ${viaje.titulo} tiene su propio texto alternativo`);
    }
});

test('el modelo exige ruta válida, texto alternativo y orden de 0 a 3', async () => {
    const viaje = await crearViaje();
    const errores = await mensajes(ViajeImagen.create({ viaje_id: viaje.id, ruta: '../../etc/passwd', alt: 'foto', orden: 4 }));
    assert.ok(errores.includes('El archivo de la imagen no es válido'), errores.join(' | '));
    assert.ok(errores.includes('El texto alternativo debe tener entre 5 y 160 caracteres'), errores.join(' | '));
    assert.ok(errores.includes('El orden debe estar entre 0 y 3'), errores.join(' | '));

    const sinAlt = await mensajes(ViajeImagen.create({ viaje_id: viaje.id, ruta: 'subidas/abc.png', orden: 0 }));
    assert.ok(sinAlt.includes('Campo obligatorio: el texto alternativo'), sinAlt.join(' | '));

    for (const ruta of ['subidas/3f9c2a1e-7b4d-4c8e-9a61-0d2f5e8b7c43.webp', 'galeria/canada-1.jpg']) {
        const imagen = await ViajeImagen.create({ viaje_id: viaje.id, ruta, alt: '  Vista del lago  ', orden: 0 });
        assert.equal(imagen.alt, 'Vista del lago', 'recorta los espacios');
    }
    for (const ruta of ['subidas/foto.gif', 'otra/foto.jpg', 'subidas/Foto.JPG', 'subidas/a b.jpg']) {
        assert.ok((await mensajes(ViajeImagen.create({ viaje_id: viaje.id, ruta, alt: 'Una foto', orden: 0 })))
            .includes('El archivo de la imagen no es válido'), ruta);
    }
});

test('la base de datos rechaza un orden fuera de 0-3 aunque se salte el modelo', async () => {
    const viaje = await crearViaje();
    await assert.rejects(
        db.query('INSERT INTO viaje_imagenes (viaje_id, ruta, alt, orden) VALUES (?, ?, ?, 4)',
            { replacements: [viaje.id, 'subidas/x.jpg', 'Una foto'] }),
        DatabaseError
    );
});

test('borrar un viaje borra su galería', async () => {
    const viaje = await crearViaje();
    await ViajeImagen.create({ viaje_id: viaje.id, ruta: 'subidas/borrar.jpg', alt: 'Una foto', orden: 0 });
    await viaje.destroy();
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 0);
});
