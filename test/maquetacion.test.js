import './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

test('el HTML empieza por un doctype válido y está en español', async () => {
    const res = await request(app).get('/');
    assert.match(res.text, /^<!DOCTYPE html>/);
    assert.match(res.text, /<html lang="es">/);
});

test('no se expone la cabecera X-Powered-By', async () => {
    const res = await request(app).get('/');
    assert.equal(res.headers['x-powered-by'], undefined);
});

test('las tarjetas de testimonios tienen el texto dentro del blockquote', async () => {
    const res = await request(app).get('/testimoniales');
    assert.match(res.text, /<div class="card tarjeta-testimonio"><div class="card-body"><div class="tarjeta-testimonio__valoracion">/);
    assert.match(res.text, /<blockquote class="blockquote"><p>/);
    assert.ok(!res.text.includes('class="card body"'));
});

test('los viajes se listan ordenados por fecha de salida', async () => {
    const res = await request(app).get('/viajes');
    const titulos = [...res.text.matchAll(/<h2 class="tarjeta-viaje__titulo">(Viaje a [^<]+)<\/h2>/g)].map(m => m[1]);
    assert.deepEqual(titulos.slice(0, 2), ['Viaje a Canadá', 'Viaje a Grecia']);
});

test('se carga Nunito Sans y es la fuente del texto', async () => {
    const res = await request(app).get('/');
    assert.match(res.text, /fonts\.googleapis\.com\/css2\?[^"]*family=Nunito\+Sans:wght@400;700/);
    const css = await request(app).get('/css/style.css');
    assert.match(css.text, /body \{\s*font-family: 'Nunito Sans', sans-serif;/);
    assert.ok(!css.text.includes('Open Sans'), 'no quedan referencias a la fuente que nunca se cargaba');
});
