import { limpiarDatosDeTest, crearSalidaDePrueba, dentroDe, agenteConSesion, PREFIJO_SLUG_TEST, DOMINIO_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Testimonial, Usuario, Pedido } from '../models/asociaciones.js';
import { reservar } from '../servicios/reservas.js';
import { cifrarPassword } from '../utils/password.js';
import { conPagina } from '../utils/paginacion.js';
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

test('conPagina añade la página a la redirección salvo en la primera', () => {
    assert.equal(conPagina('/mis-pedidos?ok=cancelado', '3'), '/mis-pedidos?ok=cancelado&pagina=3');
    assert.equal(conPagina('/admin/resenas', '2'), '/admin/resenas?pagina=2');
    assert.equal(conPagina('/admin/resenas', '1'), '/admin/resenas');
    assert.equal(conPagina('/admin/resenas', 'x'), '/admin/resenas');
});

// ── Mis pedidos ──

test('Mis pedidos pagina de 5 en 5 y cancelar desde la página 2 vuelve a la página 2', async () => {
    const viajera = await Usuario.create({
        nombre: 'Viajera Paginada', email: `paginada${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
    const pedidos = [];
    for (let i = 0; i < 7; i++) {
        const salida = await crearSalidaDePrueba({
            titulo: `Test Mis Pedidos Paginados ${i}`, precio: 300, disponibles: 5,
            fecha_ida: dentroDe(60 + i), fecha_vuelta: dentroDe(65 + i),
            slug: `${PREFIJO_SLUG_TEST}mis-pedidos-paginados-${i}`
        });
        pedidos.push(await reservar({ usuario: viajera, salidaId: salida.id, plazas: 1 }));
    }
    const { agente, token } = await agenteConSesion(app, viajera.email);
    const tarjetas = html => (html.match(/<li class="tarjeta-pedido/g) ?? []).length;
    assert.equal(tarjetas((await agente.get('/mis-pedidos')).text), 5);
    const segunda = (await agente.get('/mis-pedidos?pagina=2')).text;
    assert.equal(tarjetas(segunda), 2);
    assert.ok(segunda.includes('<input type="hidden" name="pagina" value="2">'));

    // El más antiguo está en la página 2
    const res = await agente.post(`/mis-pedidos/${pedidos[0].id}/cancelar`).type('form').send({ _csrf: token, pagina: '2' });
    assert.equal(res.headers.location, '/mis-pedidos?ok=cancelado&plazas=1&pagina=2');
    assert.match((await agente.get(res.headers.location)).text, /Reserva cancelada/);
});

// ── Panel ──

test('el panel pagina los pedidos de 10 en 10 y muestra el total', async () => {
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const total = await Pedido.count();
    const html = (await agente.get('/admin/pedidos')).text;
    assert.ok(html.includes(`<h1 class="mb-4">Pedidos (${total})</h1>`));
    assert.equal((html.match(/<tr( class="fila-cancelada")?><td class="text-nowrap">/g) ?? []).length, Math.min(total, 10));
    assert.equal(html.includes('class="paginacion"'), total > 10);
});

test('borrar una reseña desde la página 2 del panel vuelve a la página 2', async () => {
    const { agente, token } = await agenteConSesion(app, 'admin@agencia.test');
    const salida = await crearSalidaDePrueba({
        titulo: 'Test Reseña Paginada', precio: 300, disponibles: 5,
        fecha_ida: dentroDe(-20), fecha_vuelta: dentroDe(-15), slug: `${PREFIJO_SLUG_TEST}resena-paginada`
    });
    const resena = await Testimonial.create({
        viaje_id: salida.viaje.id, nombre: 'Autora Paginada', puntuacion: 4,
        mensaje: 'Reseña de prueba para la paginación.', creado_en: new Date('2001-01-01T00:00:00Z')
    });
    // Es la más antigua: está en la última página
    const ultima = Math.ceil((await Testimonial.count()) / 10);
    const html = (await agente.get(`/admin/resenas?pagina=${ultima}`)).text;
    assert.ok(html.includes(`action="/admin/resenas/${resena.id}/eliminar"`));
    assert.ok(html.includes(`<input type="hidden" name="pagina" value="${ultima}">`));

    const res = await agente.post(`/admin/resenas/${resena.id}/eliminar`).type('form').send({ _csrf: token, pagina: String(ultima) });
    assert.equal(res.headers.location, `/admin/resenas?ok=eliminada&pagina=${ultima}`);
    assert.equal(await Testimonial.findByPk(resena.id), null);
});

test('enlacePagina compone la URL con el parámetro, lo que se conserva y el ancla', async () => {
    const { enlacePagina } = await import('../utils/paginacion.js');
    assert.equal(enlacePagina('/testimoniales', 1), '/testimoniales');
    assert.equal(enlacePagina('/testimoniales', 3), '/testimoniales?pagina=3', 'sin opciones, como siempre');
    const opciones = { parametro: 'opiniones', ancla: '#opiniones' };
    assert.equal(enlacePagina('/viajes/roma', 1, opciones), '/viajes/roma#opiniones');
    assert.equal(enlacePagina('/viajes/roma', 2, opciones), '/viajes/roma?opiniones=2#opiniones');
    assert.equal(enlacePagina('/viajes/roma', 2, { ...opciones, conservar: { salida: 12, vacio: '', nulo: null } }),
        '/viajes/roma?salida=12&opiniones=2#opiniones');
    assert.equal(enlacePagina('/x', 2, { conservar: { q: 'a&b=c' } }), '/x?q=a%26b%3Dc&pagina=2', 'escapa los valores');
});
