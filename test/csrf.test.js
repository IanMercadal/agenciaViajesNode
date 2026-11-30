import { limpiarDatosDeTest, agenteConCsrf } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

// Formulario de inicio de sesión, abierto a cualquiera y protegido con CSRF
const RUTA = '/login';
const datos = { email: 'cliente@agencia.test', password: 'demo1234' };
const conCsrf = () => agenteConCsrf(app, RUTA);

const silenciarLogs = t => t.mock.method(console, 'warn', () => {});

test('el formulario incluye un token CSRF y se envía una cookie de sesión firmada', async () => {
    const res = await request(app).get(RUTA);
    assert.match(res.text, /name="_csrf" value="[0-9a-f]{64}"/);
    const cookies = res.headers['set-cookie'].join(';');
    assert.match(cookies, /sesion=/);
    assert.match(cookies, /sesion\.sig=/);
    assert.match(cookies, /httponly/i);
    assert.match(cookies, /samesite=lax/i);
});

test('un POST sin token CSRF se rechaza con 403', async (t) => {
    silenciarLogs(t);
    const { agente } = await conCsrf();
    const res = await agente.post(RUTA).type('form').send(datos);
    assert.equal(res.status, 403);
    assert.match(res.text, /Acceso denegado/);
});

test('un POST con un token CSRF incorrecto se rechaza con 403', async (t) => {
    silenciarLogs(t);
    const { agente, token } = await conCsrf();
    const res = await agente.post(RUTA).type('form').send({ ...datos, _csrf: token.replace(/.$/, c => c === 'a' ? 'b' : 'a') });
    assert.equal(res.status, 403);
});

test('un token válido de otra sesión no sirve', async (t) => {
    silenciarLogs(t);
    const { token: tokenAjeno } = await conCsrf();
    const { agente } = await conCsrf();
    const res = await agente.post(RUTA).type('form').send({ ...datos, _csrf: tokenAjeno });
    assert.equal(res.status, 403);
});

test('un POST con el token de su sesión se acepta', async () => {
    const { agente, token } = await conCsrf();
    const res = await agente.post(RUTA).type('form').send({ ...datos, _csrf: token });
    assert.equal(res.status, 302);
});

test('un token con caracteres no ASCII de la misma longitud da 403, no 500', async (t) => {
    silenciarLogs(t);
    const { agente } = await conCsrf();
    // 64 caracteres, pero más de 64 bytes
    const res = await agente.post(RUTA).type('form').send({ ...datos, _csrf: 'ñ'.repeat(64) });
    assert.equal(res.status, 403);
});
