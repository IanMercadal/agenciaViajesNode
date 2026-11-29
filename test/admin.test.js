import { agenteConSesion } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

test('/admin sin sesión redirige al login', async () => {
    const res = await request(app).get('/admin');
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/login');
});

test('/admin como cliente responde 403', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const res = await agente.get('/admin');
    assert.equal(res.status, 403);
    assert.match(res.text, /Acceso denegado/);
});

test('/admin como administrador muestra el panel', async () => {
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const res = await agente.get('/admin');
    assert.equal(res.status, 200);
    assert.match(res.text, /Panel de administración/);
    assert.match(res.text, /Hola, Administración/);
});

test('el enlace al panel sólo aparece para administradores', async () => {
    const { agente: admin } = await agenteConSesion(app, 'admin@agencia.test');
    const { agente: cliente } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.match((await admin.get('/')).text, /href="\/admin"/);
    assert.ok(!(await cliente.get('/')).text.includes('href="/admin"'));
    assert.ok(!(await request(app).get('/')).text.includes('href="/admin"'));
});
