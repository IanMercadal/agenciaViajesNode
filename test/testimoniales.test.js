import { agenteConSesion } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

// La página de testimoniales es de solo lectura: las reseñas se escriben desde "Mis pedidos"

after(async () => {
    await db.close();
});

const tarjetas = html => (html.match(/tarjeta-testimonio"/g) ?? []).length;

test('la página muestra las 30 reseñas de demostración y ningún formulario', async () => {
    const res = await request(app).get('/testimoniales');
    assert.equal(res.status, 200);
    assert.equal(tarjetas(res.text), 30);
    assert.ok(!res.text.includes('action="/testimoniales"'), 'no queda el formulario público');
    assert.ok(!/name="correo"/.test(res.text));
});

test('sin sesión invita a iniciar sesión para escribir una reseña', async () => {
    const res = await request(app).get('/testimoniales');
    assert.match(res.text, /¿Has viajado con nosotros\?/);
    assert.match(res.text, /<a class="btn-cuenta" href="\/login">Iniciar sesión<\/a>/);
});

test('un cliente ve el enlace a Mis pedidos', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const res = await agente.get('/testimoniales');
    assert.match(res.text, /<a class="btn-cuenta" href="\/mis-pedidos">Ir a Mis pedidos<\/a>/);
});

test('el admin no ve la invitación a reseñar', async () => {
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const res = await agente.get('/testimoniales');
    assert.ok(!res.text.includes('¿Has viajado con nosotros?'));
});
