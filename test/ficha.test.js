import { limpiarDatosDeTest, crearSalidaDePrueba, dentroDe, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Salida } from '../models/asociaciones.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');
const ficha = async slug => texto((await request(app).get(`/viajes/${slug}`)).text);

const crearViaje = (sufijo, disponibles) => crearSalidaDePrueba({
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
    assert.match(html, /<div class="ficha-resumen__precio"><strong>2400 €<\/strong><span>por persona · todo incluido<\/span><\/div>/);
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

// ── Varias salidas por viaje ──

const opcionesDeSalida = html => [...html.matchAll(/<a class="ficha-salidas__opcion[^"]*" href="\/viajes\/[^"?]+\?salida=(\d+)#reserva"/g)].map(m => Number(m[1]));
const salidaElegida = html => Number(html.match(/name="salida_id" value="(\d+)"/)?.[1] ?? html.match(/ficha-salidas__opcion--elegida" href="[^"]*\?salida=(\d+)/)?.[1]);

test('la ficha lista las salidas futuras del viaje con su precio y marca la elegida', async () => {
    const salidas = await Salida.findAll({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-canada' } }],
        order: [['fecha_ida', 'ASC']]
    });
    const html = await ficha('viaje-a-canada');
    assert.match(html, /<h2 class="ficha-salidas__titulo">Elige fecha<\/h2>/);
    assert.deepEqual(opcionesDeSalida(html), salidas.map(s => s.id));
    assert.match(html, /<span class="ficha-salidas__precio">2650 €<\/span>/, 'la de temporada alta, más cara');
    assert.match(html, new RegExp(`ficha-salidas__opcion--elegida" href="/viajes/viaje-a-canada[?]salida=${salidas[0].id}#reserva" aria-current="true"`));
});

test('?salida= elige otra salida y cambia precio, fechas y plazas del resumen', async () => {
    const [, segunda] = await Salida.findAll({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-canada' } }],
        order: [['fecha_ida', 'ASC']]
    });
    const html = texto((await request(app).get(`/viajes/viaje-a-canada?salida=${segunda.id}`)).text);
    assert.match(html, /<div class="ficha-resumen__precio"><strong>2650 €<\/strong>/);
    assert.match(html, /<small>Plazas<\/small>16 plazas<\/span>/);
    assert.match(html, new RegExp(`ficha-salidas__opcion--elegida" href="/viajes/viaje-a-canada[?]salida=${segunda.id}#reserva"`));
});

test('una salida de otro viaje, pasada o inexistente en ?salida= vuelve a la primera con plazas', async () => {
    const primeraCanada = await Salida.findOne({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-canada' } }],
        order: [['fecha_ida', 'ASC']]
    });
    const deRoma = await Salida.findOne({ include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-roma' } }] });
    const pasadaGrecia = await Salida.findOne({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-grecia' } }],
        order: [['fecha_ida', 'ASC']]
    });
    for (const valor of [deRoma.id, '999999999', 'abc']) {
        const html = await ficha(`viaje-a-canada?salida=${valor}`);
        assert.equal(salidaElegida(html), primeraCanada.id, String(valor));
    }
    const grecia = await ficha(`viaje-a-grecia?salida=${pasadaGrecia.id}`);
    assert.ok(!opcionesDeSalida(grecia).includes(pasadaGrecia.id), 'la salida pasada no se ofrece');
});

test('sin plazas en la primera salida se elige la siguiente con plazas', async () => {
    const llena = await crearViaje('llena-primera', 0);
    const libre = await Salida.create({
        viaje_id: llena.viaje_id, fecha_ida: new Date('2032-05-01T10:00:00Z'),
        fecha_vuelta: new Date('2032-05-04T10:00:00Z'), precio: 950, disponibles: 6
    });
    assert.equal(salidaElegida(await ficha(llena.slug)), libre.id);
});

test('un viaje sin salidas futuras se puede abrir pero avisa de que no hay fechas', async () => {
    const pasada = await crearSalidaDePrueba({
        titulo: 'Test Sin Fechas', slug: `${PREFIJO_SLUG_TEST}sin-fechas`,
        fecha_ida: dentroDe(-20), fecha_vuelta: dentroDe(-15)
    });
    const html = await ficha(pasada.slug);
    assert.match(html, /<p class="ficha-resumen__aviso">Sin fechas programadas por ahora<\/p>/);
    assert.ok(!html.includes('class="ficha-reserva"'));
    assert.ok(!html.includes('ficha-resumen__precio'));
    assert.ok(!(await request(app).get('/viajes')).text.includes('Test Sin Fechas'), 'no aparece en el catálogo');
});
