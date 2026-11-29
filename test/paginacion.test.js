import { limpiarDatosDeTest, crearSalidaDePrueba, dentroDe, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Testimonial } from '../models/asociaciones.js';
import { leerPagina, paginar, numerosDePagina } from '../utils/paginacion.js';
import { viajesEnVenta } from '../servicios/catalogo.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

// ── Funciones puras ──

test('leerPagina acepta enteros desde 1 y trata lo demás como la página 1', () => {
    assert.equal(leerPagina('3'), 3);
    assert.equal(leerPagina('1'), 1);
    for (const raro of [undefined, '', '0', '-2', '2.5', 'abc', '1e3', ' 2', ['2', '3'], '9999999']) {
        assert.equal(leerPagina(raro), 1, `"${raro}"`);
    }
});

test('paginar calcula desplazamiento, límites y ajusta la página fuera de rango', () => {
    assert.deepEqual(paginar({ total: 30, pagina: 2, porPagina: 9 }), {
        pagina: 2, totalPaginas: 4, total: 30, offset: 9, limit: 9,
        hayAnterior: true, haySiguiente: true, numeros: [1, 2, 3, 4]
    });
    const ultima = paginar({ total: 30, pagina: 99, porPagina: 9 });
    assert.equal(ultima.pagina, 4);
    assert.equal(ultima.offset, 27);
    assert.equal(ultima.haySiguiente, false);

    const vacia = paginar({ total: 0, pagina: 3, porPagina: 10 });
    assert.equal(vacia.pagina, 1);
    assert.equal(vacia.totalPaginas, 1);
    assert.equal(vacia.offset, 0);
    assert.equal(vacia.hayAnterior, false);
});

test('numerosDePagina muestra primera, última y vecinas, con huecos', () => {
    assert.deepEqual(numerosDePagina(1, 1), [1]);
    assert.deepEqual(numerosDePagina(1, 3), [1, 2, 3]);
    assert.deepEqual(numerosDePagina(5, 12), [1, null, 4, 5, 6, null, 12]);
    assert.deepEqual(numerosDePagina(1, 12), [1, 2, null, 12]);
    assert.deepEqual(numerosDePagina(12, 12), [1, null, 11, 12]);
    assert.deepEqual(numerosDePagina(3, 12), [1, 2, 3, 4, null, 12], 'sin hueco entre 1 y 2');
});

// ── Testimoniales ──

const mensajes = html => [...html.matchAll(/<blockquote class="blockquote"><p>(.*?)<\/p>/g)].map(m => m[1]);

test('recorriendo todas las páginas de testimoniales salen todas las reseñas, sin repetir', async () => {
    const total = await Testimonial.count();
    const paginas = Math.ceil(total / 9);
    const vistos = [];
    for (let n = 1; n <= paginas; n++) {
        const res = await request(app).get(n === 1 ? '/testimoniales' : `/testimoniales?pagina=${n}`);
        assert.equal(res.status, 200);
        vistos.push(...mensajes(res.text));
    }
    assert.equal(vistos.length, total);
    assert.equal(new Set(vistos).size, total, 'ninguna reseña sale en dos páginas');
});

test('el paginador marca la página actual y enlaza anterior y siguiente', async () => {
    const html = (await request(app).get('/testimoniales?pagina=2')).text;
    assert.match(html, /<a class="paginacion__enlace" href="\/testimoniales" rel="prev">‹ Anterior<\/a>/);
    assert.match(html, /<a class="paginacion__enlace paginacion__enlace--actual" href="\/testimoniales\?pagina=2" aria-current="page" aria-label="Página 2">2<\/a>/);
    assert.match(html, /<a class="paginacion__enlace" href="\/testimoniales\?pagina=3" rel="next">Siguiente ›<\/a>/);
});

test('una página no válida es la primera y una que no existe es la última', async () => {
    const primera = (await request(app).get('/testimoniales')).text;
    const rara = await request(app).get('/testimoniales?pagina=abc');
    assert.equal(rara.status, 200);
    assert.deepEqual(mensajes(rara.text), mensajes(primera));

    const total = await Testimonial.count();
    const ultima = Math.ceil(total / 9);
    const lejana = (await request(app).get('/testimoniales?pagina=999')).text;
    assert.deepEqual(mensajes(lejana), mensajes((await request(app).get(`/testimoniales?pagina=${ultima}`)).text));
    assert.match(lejana, /paginacion__enlace--inactivo">Siguiente ›/);
});

// ── Catálogo ──

test('el catálogo pagina de 9 en 9 y sin paginador cuando cabe en una página', async () => {
    const enVenta = (await viajesEnVenta()).length;
    if (enVenta <= 9) {
        assert.ok(!(await request(app).get('/viajes')).text.includes('class="paginacion"'));
    }
    // Viajes de prueba hasta pasar de 9
    for (let i = enVenta; i <= 9; i++) {
        await crearSalidaDePrueba({
            titulo: `Test Catálogo ${i}`, precio: 800, disponibles: 4,
            fecha_ida: dentroDe(400 + i), fecha_vuelta: dentroDe(405 + i),
            slug: `${PREFIJO_SLUG_TEST}catalogo-${i}`
        });
    }
    const total = (await viajesEnVenta()).length;
    const tarjetas = html => (html.match(/class="card tarjeta-viaje/g) ?? []).length;
    const primera = (await request(app).get('/viajes')).text;
    const segunda = (await request(app).get('/viajes?pagina=2')).text;
    assert.equal(tarjetas(primera), 9);
    assert.equal(tarjetas(segunda), total - 9);
    assert.match(primera, /<nav class="paginacion" aria-label="Paginación">/);
    // Ordenados por próxima salida: los de prueba (más lejanos) van al final
    assert.ok(segunda.includes('Test Catálogo'));
});
