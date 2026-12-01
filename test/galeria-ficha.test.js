import { limpiarDatosDeTest, crearSalidaDePrueba, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { ViajeImagen } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const ficha = async slug => (await request(app).get(`/viajes/${slug}`)).text;

test('la ficha muestra la principal y las 4 secundarias en orden, todas enlazadas al visor', async () => {
    const html = await ficha('viaje-a-canada');
    assert.match(html, /<a class="ficha-foto__enlace" href="\/img\/destinos\/destinos_canada_ln\.jpg" data-galeria>/);
    assert.match(html, /<ul class="ficha-galeria" aria-label="Más fotos de Viaje a Canadá">/);
    const miniaturas = [...html.matchAll(/<a class="ficha-galeria__enlace" href="\/img\/(galeria\/canada-\d\.jpg)" data-galeria><img src="\/img\/\1" alt="([^"]+)" loading="lazy">/g)];
    const [guardadas] = await db.query(`SELECT i.ruta, i.alt FROM viaje_imagenes i JOIN viajes v ON v.id = i.viaje_id
        WHERE v.slug = 'viaje-a-canada' ORDER BY i.orden`);
    assert.equal(guardadas.length, 4);
    assert.deepEqual(miniaturas.map(m => [m[1], m[2]]), guardadas.map(g => [g.ruta, g.alt]));
    assert.match(html, /<dialog class="visor" id="visor" aria-label="Fotos de Viaje a Canadá">/);
    assert.match(html, /<script src="\/js\/galeria\.js" defer>/);
});

test('la galería sigue el orden guardado, no el de creación', async () => {
    const salida = await crearSalidaDePrueba({ titulo: 'Test Ficha Galería', slug: `${PREFIJO_SLUG_TEST}ficha-galeria` });
    await ViajeImagen.create({ viaje_id: salida.viaje.id, ruta: 'galeria/roma-2.jpg', alt: 'Segunda foto', orden: 1 });
    await ViajeImagen.create({ viaje_id: salida.viaje.id, ruta: 'galeria/roma-1.jpg', alt: 'Primera foto', orden: 0 });
    const html = await ficha(salida.slug);
    assert.ok(html.indexOf('alt="Primera foto"') < html.indexOf('alt="Segunda foto"'));
});

test('sin imágenes secundarias la ficha queda como antes: sin galería, visor ni script', async () => {
    const salida = await crearSalidaDePrueba({ titulo: 'Test Ficha Sin Galería', slug: `${PREFIJO_SLUG_TEST}ficha-sin-galeria` });
    const html = await ficha(salida.slug);
    assert.ok(!html.includes('class="ficha-galeria"'));
    assert.ok(!html.includes('<dialog'));
    assert.ok(!html.includes('/js/galeria.js'));
    assert.ok(!html.includes('ficha-foto__enlace'));
    assert.match(html, /<div class="ficha-foto"><img src="\/img\/destinos\/[a-z_]+_ln\.jpg" alt="Test Ficha Sin Galería">/);
});

test('el script del visor se sirve', async () => {
    const res = await request(app).get('/js/galeria.js');
    assert.equal(res.status, 200);
    assert.match(res.text, /showModal/);
});
