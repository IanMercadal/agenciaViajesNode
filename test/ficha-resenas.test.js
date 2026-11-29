import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const seccionOpiniones = html => html.slice(html.indexOf('id="opiniones"'), html.indexOf('</section>', html.indexOf('id="opiniones"')));

test('la ficha muestra la valoración media y el número de reseñas de la BD', async () => {
    const [[{ media, total }]] = await db.query(`SELECT ROUND(AVG(t.puntuacion), 1) AS media, COUNT(*) AS total
        FROM testimoniales t JOIN viajes v ON v.id = t.viaje_id WHERE v.slug = 'viaje-a-canada'`);
    const html = (await request(app).get('/viajes/viaje-a-canada')).text;
    const mediaTexto = Number(media).toLocaleString('es-ES', { minimumFractionDigits: 1 });
    assert.ok(html.includes(`<strong>${mediaTexto}</strong><span>· ${total} reseñas</span>`), `media ${mediaTexto}`);
    assert.match(html, new RegExp(`<a class="ficha-valoracion" href="#opiniones"><span class="estrellas" role="img" aria-label="${Math.round(Number(media))} de 5 estrellas">`));
});

test('la sección de opiniones muestra las 3 reseñas más recientes de ese viaje, sin repetir el enlace al viaje', async () => {
    const html = seccionOpiniones((await request(app).get('/viajes/viaje-a-roma')).text);
    assert.equal((html.match(/tarjeta-testimonio"/g) ?? []).length, 3);
    const autores = [...html.matchAll(/<cite>([^<]+)<\/cite>/g)].map(m => m[1]);
    assert.deepEqual(autores, ['Cristóbal Ramos', 'Renata Luna', 'Bruno Morales']);
    assert.ok(!html.includes('tarjeta-testimonio__viaje'));
    assert.match(html, /href="\/testimoniales">Leer todas las opiniones/);
});

test('un viaje sin reseñas lo indica y no muestra valoración', async () => {
    await Viaje.create({
        titulo: 'Test Sin Reseñas', precio: 400,
        fecha_ida: new Date('2034-10-01T09:00:00Z'), fecha_vuelta: new Date('2034-10-03T09:00:00Z'),
        imagen: 'destinos_grecia.jpg', descripcion: 'Viaje de prueba sin reseñas.',
        disponibles: 4, slug: `${PREFIJO_SLUG_TEST}sin-resenas`
    });
    const html = (await request(app).get(`/viajes/${PREFIJO_SLUG_TEST}sin-resenas`)).text;
    assert.match(seccionOpiniones(html), /Aún no hay reseñas de este viaje/);
    assert.ok(!html.includes('ficha-valoracion'));
});
