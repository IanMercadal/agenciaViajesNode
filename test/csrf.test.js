import { DOMINIO_TEST, limpiarDatosDeTest, agenteConCsrf } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const datos = { nombre: 'Test', correo: `csrf${DOMINIO_TEST}`, mensaje: 'Mensaje de prueba CSRF' };

const silenciarLogs = t => t.mock.method(console, 'warn', () => {});

test('el formulario incluye un token CSRF y se envía una cookie de sesión firmada', async () => {
    const res = await request(app).get('/testimoniales');
    assert.match(res.text, /name="_csrf" value="[0-9a-f]{64}"/);
    const cookies = res.headers['set-cookie'].join(';');
    assert.match(cookies, /sesion=/);
    assert.match(cookies, /sesion\.sig=/);
    assert.match(cookies, /httponly/i);
    assert.match(cookies, /samesite=lax/i);
});

test('un POST sin token CSRF se rechaza con 403', async (t) => {
    silenciarLogs(t);
    const { agente } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form').send(datos);
    assert.equal(res.status, 403);
    assert.match(res.text, /Acceso denegado/);
});

test('un POST con un token CSRF incorrecto se rechaza con 403', async (t) => {
    silenciarLogs(t);
    const { agente, token } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form').send({ ...datos, _csrf: token.replace(/.$/, c => c === 'a' ? 'b' : 'a') });
    assert.equal(res.status, 403);
});

test('un token válido de otra sesión no sirve', async (t) => {
    silenciarLogs(t);
    const { token: tokenAjeno } = await agenteConCsrf(app);
    const { agente } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form').send({ ...datos, _csrf: tokenAjeno });
    assert.equal(res.status, 403);
});

test('un POST con el token de su sesión se acepta', async () => {
    const { agente, token } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form').send({ ...datos, _csrf: token });
    assert.equal(res.status, 302);
});
