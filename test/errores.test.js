import { agenteConSesion } from './helpers.js';
import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';
import { Testimonial } from '../models/Testimoniales.js';
import { Pedido } from '../models/Pedido.js';
import { ConnectionError, DatabaseError, UniqueConstraintError } from 'sequelize';
import { estadoHttpDelError } from '../utils/errores.js';

// Silencia los logs esperados de los errores provocados en estos tests
const silenciarLogs = t => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(console, 'warn', () => {});
};

// Reserva válida con sesión de cliente y token CSRF (los tests simulan el fallo
// al guardar el pedido, así que la transacción se deshace y la BD no cambia)
const enviarFormulario = async () => {
    const { agente, token } = await agenteConSesion(app, 'cliente@agencia.test');
    const [[{ id }]] = await db.query(`SELECT s.id FROM salidas s JOIN viajes v ON v.id = s.viaje_id
        WHERE v.slug = 'viaje-a-londres' AND s.fecha_ida > NOW() ORDER BY s.fecha_ida LIMIT 1`);
    return agente.post('/viajes/viaje-a-londres/reservar').type('form')
        .send({ plazas: '1', salida_id: String(id), _csrf: token }).timeout(3000);
};

after(async () => {
    await db.close();
});

test('un slug inexistente devuelve 404 con el layout del sitio', async () => {
    const res = await request(app).get('/viajes/no-existe');
    assert.equal(res.status, 404);
    assert.match(res.text, /Página no encontrada/);
    assert.match(res.text, /<footer/);
});

test('una ruta inexistente devuelve 404 sin repetir la URL', async () => {
    const res = await request(app).get('/ruta-inexistente-xyz');
    assert.equal(res.status, 404);
    assert.ok(!res.text.includes('ruta-inexistente-xyz'));
});

test('un error en un controlador devuelve 500 en vez de dejar la petición colgada', async (t) => {
    t.mock.method(Viaje, 'findAll', async () => {
        throw new Error('fallo forzado de BD');
    });
    mock.method(console, 'error', () => {}); // silencia el log del error esperado

    const res = await request(app).get('/viajes').timeout(3000);

    console.error.mock.restore();
    assert.equal(res.status, 500);
    assert.match(res.text, /Error del servidor/);
    assert.ok(!res.text.includes('fallo forzado'), 'no expone el mensaje interno');
});

test('un formulario de más de 10 kB se responde con 413', async (t) => {
    silenciarLogs(t);
    const res = await request(app).post('/login').type('form')
        .send({ email: 'a'.repeat(20_000), password: 'x' }).timeout(3000);
    assert.equal(res.status, 413);
    assert.match(res.text, /Solicitud no válida/);
});

test('un cuerpo JSON no provoca un error 500 (no hay API JSON): sin token CSRF -> 403', async (t) => {
    silenciarLogs(t);
    const res = await request(app).post('/login')
        .set('Content-Type', 'application/json').send('{malformado').timeout(3000);
    assert.equal(res.status, 403);
});

test('un error de restricción única al guardar se responde con 400', async (t) => {
    silenciarLogs(t);
    t.mock.method(Pedido, 'create', async () => {
        throw new UniqueConstraintError({ message: 'duplicado' });
    });
    const res = await enviarFormulario();
    assert.equal(res.status, 400);
    assert.match(res.text, /Solicitud no válida/);
});

test('una restricción CHECK violada en MySQL se responde con 400', async (t) => {
    silenciarLogs(t);
    t.mock.method(Pedido, 'create', async () => {
        const original = Object.assign(new Error('Check constraint violated'), { code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
        throw new DatabaseError(original);
    });
    const res = await enviarFormulario();
    assert.equal(res.status, 400);
});

test('estadoHttpDelError distingue errores de datos de fallos del servidor', () => {
    assert.equal(estadoHttpDelError(new UniqueConstraintError({})), 400);
    assert.equal(estadoHttpDelError(Object.assign(new Error('x'), { status: 413 })), 413);
    assert.equal(estadoHttpDelError(new DatabaseError(Object.assign(new Error('x'), { code: 'ER_LOCK_DEADLOCK' }))), 500);
    assert.equal(estadoHttpDelError(new Error('inesperado')), 500);
});

for (const ruta of ['/', '/viajes', '/viajes/viaje-a-canada', '/testimoniales']) {
    test(`con la base de datos caída, ${ruta} responde 500 sin quedarse colgada`, async (t) => {
        silenciarLogs(t);
        const caida = async () => { throw new ConnectionError(new Error('BD caída')); };
        for (const modelo of [Viaje, Testimonial]) {
            t.mock.method(modelo, 'findAll', caida);
            t.mock.method(modelo, 'findOne', caida);
        }
        const res = await request(app).get(ruta).timeout(3000);
        assert.equal(res.status, 500);
        assert.match(res.text, /Error del servidor/);
    });
}

test('con la base de datos caída, enviar un formulario responde 500', async (t) => {
    silenciarLogs(t);
    t.mock.method(Pedido, 'create', async () => { throw new ConnectionError(new Error('BD caída')); });
    const res = await enviarFormulario();
    assert.equal(res.status, 500);
});
