import { DOMINIO_TEST, limpiarDatosDeTest, agenteConCsrf } from './helpers.js';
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

// Envía el formulario con una sesión válida y su token CSRF
const enviar = async datos => {
    const { agente, token } = await agenteConCsrf(app);
    return agente.post('/testimoniales').type('form').send({ ...datos, _csrf: token }).timeout(3000);
};

const valido = {
    nombre: 'Test',
    correo: `valido${DOMINIO_TEST}`,
    mensaje: 'Un mensaje suficientemente largo'
};

const contarErrores = html => (html.match(/alert-danger/g) ?? []).length;

test('POST sin campos muestra los 3 errores en lugar de fallar', async () => {
    const res = await enviar({});
    assert.equal(res.status, 200);
    assert.equal(contarErrores(res.text), 3);
});

test('POST con correo inválido muestra el error y conserva lo escrito', async () => {
    const res = await enviar({ ...valido, correo: 'no-es-un-correo' });
    assert.equal(res.status, 200);
    assert.match(res.text, /El correo no es válido/);
    assert.match(res.text, /value="no-es-un-correo"/);
});

test('POST con mensaje de 501 caracteres se rechaza sin llegar a la BD', async () => {
    const correo = `largo${DOMINIO_TEST}`;
    const res = await enviar({ ...valido, correo, mensaje: 'a'.repeat(501) });
    assert.equal(res.status, 200);
    assert.match(res.text, /El mensaje debe tener entre 10 y 500 caracteres/);
    assert.equal(await Testimonial.count({ where: { correo } }), 0);
});

test('POST con mensaje de 500 caracteres se acepta', async () => {
    const res = await enviar({ ...valido, correo: `max${DOMINIO_TEST}`, mensaje: 'a'.repeat(500) });
    assert.equal(res.status, 302);
});

test('POST con campos enviados como array no provoca una excepción', async () => {
    const { agente, token } = await agenteConCsrf(app);
    const res = await agente.post('/testimoniales').type('form')
        .send(`nombre[]=a&nombre[]=b&correo=x&mensaje=y&_csrf=${token}`).timeout(3000);
    assert.equal(res.status, 200);
    assert.ok(contarErrores(res.text) >= 1);
});

test('el correo se guarda en minúsculas', async () => {
    const res = await enviar({ ...valido, correo: `MAYUS${DOMINIO_TEST.toUpperCase()}` });
    assert.equal(res.status, 302);
    assert.equal(await Testimonial.count({ where: { correo: `mayus${DOMINIO_TEST}` } }), 1);
});

test('POST con nombre demasiado corto se rechaza', async () => {
    const res = await enviar({ ...valido, nombre: 'A' });
    assert.match(res.text, /El nombre debe tener entre 2 y 60 caracteres/);
});

test('POST válido guarda el testimonio sin espacios sobrantes', async () => {
    const res = await enviar({ ...valido, nombre: '  Ana  ' });
    assert.equal(res.status, 302);
    const guardado = await Testimonial.findOne({ where: { correo: valido.correo } });
    assert.equal(guardado.nombre, 'Ana');
});
