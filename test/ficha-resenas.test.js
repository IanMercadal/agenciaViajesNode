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
    assert.ok(!html.includes('href="/testimoniales"'), 'ya no remite a todas las opiniones');
    assert.match(html, /<h2 class="seccion__titulo">Opiniones del viaje \(5\)<\/h2>/);
});

const autores = html => [...seccionOpiniones(html).matchAll(/<cite>([^<]+)<\/cite>/g)].map(m => m[1]);
const ficha = async ruta => (await request(app).get(ruta)).text;

test('las opiniones del viaje se recorren de 3 en 3 en la ficha, sin repetir ni mezclar viajes', async () => {
    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM testimoniales t
        JOIN viajes v ON v.id = t.viaje_id WHERE v.slug = 'viaje-a-roma'`);
    const vistas = [];
    for (let n = 1; n <= Math.ceil(total / 3); n++) {
        vistas.push(...autores(await ficha(n === 1 ? '/viajes/viaje-a-roma' : `/viajes/viaje-a-roma?opiniones=${n}`)));
    }
    assert.equal(vistas.length, Number(total));
    assert.equal(new Set(vistas).size, Number(total));
    assert.deepEqual(autores(await ficha('/viajes/viaje-a-roma?opiniones=2')), ['Antonella Silva', 'Ignacio Prieto']);
});

test('el paginador de opiniones vuelve a la sección y conserva la fecha elegida', async () => {
    const html = seccionOpiniones(await ficha('/viajes/viaje-a-roma'));
    assert.match(html, /<nav class="paginacion" aria-label="Páginas de opiniones">/);
    assert.match(html, /<a class="paginacion__enlace" href="\/viajes\/viaje-a-roma\?opiniones=2#opiniones" rel="next">Siguiente ›<\/a>/);

    const [[{ id }]] = await db.query(`SELECT s.id FROM salidas s JOIN viajes v ON v.id = s.viaje_id
        WHERE v.slug = 'viaje-a-roma' AND s.fecha_ida > NOW() ORDER BY s.fecha_ida DESC LIMIT 1`);
    const conFecha = await ficha(`/viajes/viaje-a-roma?salida=${id}&opiniones=2`);
    assert.ok(seccionOpiniones(conFecha).includes(`href="/viajes/viaje-a-roma?salida=${id}#opiniones" rel="prev"`), 'la página 1 conserva la salida');
    assert.match(conFecha, /ficha-salidas__opcion--elegida/);

    // Una salida que no es de este viaje no se arrastra a los enlaces
    const rara = seccionOpiniones(await ficha('/viajes/viaje-a-roma?salida=abc'));
    assert.ok(!rara.includes('salida='));
});

test('una página de opiniones no válida es la primera y una que no existe es la última', async () => {
    assert.deepEqual(autores(await ficha('/viajes/viaje-a-roma?opiniones=abc')), autores(await ficha('/viajes/viaje-a-roma')));
    assert.deepEqual(autores(await ficha('/viajes/viaje-a-roma?opiniones=999')), autores(await ficha('/viajes/viaje-a-roma?opiniones=2')));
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
