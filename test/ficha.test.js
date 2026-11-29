import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');
const ficha = async slug => texto((await request(app).get(`/viajes/${slug}`)).text);

const crearViaje = (sufijo, disponibles) => Viaje.create({
    titulo: `Test Plazas ${sufijo}`,
    precio: 900,
    fecha_ida: new Date('2032-03-01T10:00:00Z'),
    fecha_vuelta: new Date('2032-03-04T10:00:00Z'),
    imagen: 'destinos_paris.jpg',
    descripcion: 'Viaje de prueba para el aviso de plazas.',
    disponibles,
    slug: `${PREFIJO_SLUG_TEST}plazas-${sufijo}`
});

test('la pestaña muestra el título del viaje', async () => {
    assert.match(await ficha('viaje-a-canada'), /<title>Agencia de Viajes \| Viaje a Canadá<\/title>/);
});

test('la ficha tiene ruta de navegación con la página actual marcada', async () => {
    assert.match(await ficha('viaje-a-roma'),
        /<nav class="ruta-navegacion" aria-label="Ruta de navegación"><ol><li><a href="\/">Inicio<\/a><\/li><li><a href="\/viajes">Viajes<\/a><\/li><li aria-current="page">Viaje a Roma<\/li><\/ol><\/nav>/);
});

test('el resumen muestra precio, inicio, fin, duración y plazas', async () => {
    const html = await ficha('viaje-a-canada');
    assert.match(html, /<span class="seccion__antetitulo">tu próximo destino<\/span><h1 class="seccion__titulo">Viaje a Canadá<\/h1>/);
    assert.match(html, /<div class="ficha-resumen__precio"><strong>38\.000 €<\/strong><span>por persona · todo incluido<\/span><\/div>/);
    for (const [etiqueta, valor] of [['Duración', '11 días'], ['Plazas', '12 plazas']]) {
        assert.match(html, new RegExp(`<small>${etiqueta}</small>${valor}</span>`), etiqueta);
    }
    assert.match(html, /<small>Inicio<\/small>\d{1,2} \w{3} \d{4}/);
    assert.match(html, /<small>Fin<\/small>\d{1,2} \w{3} \d{4}/);
    assert.match(html, /<a class="btn btn-success btn-block" href="\/login">Inicia sesión para reservar<\/a>/);
    assert.ok(!html.includes('Disponibles'));
});

test('el aviso de plazas sólo aparece con 5 o menos, y "Completo" con 0', async () => {
    assert.ok(!(await ficha('viaje-a-canada')).includes('ficha-foto__aviso'), '12 plazas: sin aviso');

    await crearViaje('pocas', 3);
    assert.match(await ficha(`${PREFIJO_SLUG_TEST}plazas-pocas`), /<span class="ficha-foto__aviso">Quedan pocas plazas<\/span>/);

    await crearViaje('completo', 0);
    assert.match(await ficha(`${PREFIJO_SLUG_TEST}plazas-completo`), /<span class="ficha-foto__aviso">Completo<\/span>/);
});

test('"Otros destinos" muestra 3 viajes distintos al actual', async () => {
    const html = await ficha('viaje-a-canada');
    const seccion = html.split('sigue explorando')[1];
    assert.ok(seccion, 'existe la sección');
    const titulos = [...seccion.matchAll(/<h2 class="tarjeta-viaje__titulo">([^<]+)<\/h2>/g)].map(m => m[1]);
    assert.equal(titulos.length, 3);
    assert.ok(!titulos.includes('Viaje a Canadá'));
    assert.match(seccion, /<a class="enlace-seccion" href="\/viajes">Ver todos los viajes →<\/a>/);
});

test('una ficha inexistente sigue dando 404', async () => {
    assert.equal((await request(app).get('/viajes/no-existe')).status, 404);
});
