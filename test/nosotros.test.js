import { limpiarDatosDeTest, crearSalidaDePrueba, dentroDe, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Testimonial } from '../models/Testimoniales.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const cifrasDe = html => [...html.matchAll(/<strong class="cifras__numero">(\d+)<\/strong><span class="cifras__etiqueta">([^<]+)<\/span>/g)]
    .map(m => [Number(m[1]), m[2]]);

test('Nosotros tiene el título principal con su antetítulo y la cita destacada', async () => {
    const html = (await request(app).get('/nosotros')).text;
    assert.match(html, /<span class="seccion__antetitulo">nuestra historia<\/span><h1 class="seccion__titulo">Nosotros<\/h1>/);
    assert.match(html, /<blockquote class="cita-destacada"><p>Creemos que viajar es la mejor forma/);
    assert.equal((html.match(/<h1/g) ?? []).length, 1, 'un único h1');
});

test('las cifras coinciden con la base de datos (sólo salidas futuras)', async () => {
    const [[{ destinos, plazas }]] = await db.query(`SELECT COUNT(DISTINCT viaje_id) AS destinos, SUM(disponibles) AS plazas
        FROM salidas WHERE fecha_ida > NOW()`);
    const opiniones = await Testimonial.count();
    const html = (await request(app).get('/nosotros')).text;
    assert.deepEqual(cifrasDe(html), [
        [Number(destinos), 'destinos'],
        [Number(plazas), 'plazas disponibles'],
        [opiniones, 'opiniones de viajeros']
    ]);
});

test('las cifras se actualizan al programar un viaje; uno ya pasado no cuenta', async () => {
    const antes = cifrasDe((await request(app).get('/nosotros')).text);
    await crearSalidaDePrueba({
        titulo: 'Test Cifras', disponibles: 7, fecha_ida: new Date('2031-01-01T10:00:00Z'),
        slug: `${PREFIJO_SLUG_TEST}cifras`
    });
    await crearSalidaDePrueba({
        titulo: 'Test Cifras Pasado', disponibles: 9, fecha_ida: dentroDe(-30),
        slug: `${PREFIJO_SLUG_TEST}cifras-pasado`
    });
    const despues = cifrasDe((await request(app).get('/nosotros')).text);
    assert.equal(despues[0][0], antes[0][0] + 1);
    assert.equal(despues[1][0], antes[1][0] + 7);
});

test('los valores usan iconos decorativos y rutas absolutas; hay llamada a la acción', async () => {
    const html = (await request(app).get('/nosotros')).text;
    for (const icono of ['seguridad', 'destinos', 'precios']) {
        assert.match(html, new RegExp(`<img src="/img/icono_${icono}.svg" alt="">`), icono);
    }
    assert.match(html, /<img class="nosotros-foto" src="\/img\/nosotros.jpg" alt="Torre Eiffel al atardecer, en París">/);
    assert.match(html, /<a class="btn btn-success llamada-accion__boton" href="\/viajes">Ver próximos viajes<\/a>/);
    assert.ok(!html.includes('alt="Nuestro equipo"'), 'el alt describe la foto real');
    assert.ok(!html.includes('listado-iconos'));
    assert.ok(!/src="img\//.test(html), 'sin rutas relativas');
});
