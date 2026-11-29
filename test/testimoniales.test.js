import { DOMINIO_TEST, limpiarDatosDeTest } from './helpers.js';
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

const enviar = datos => request(app).post('/testimoniales').type('form').send(datos).timeout(3000);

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

test('POST con mensaje de 300 caracteres se rechaza sin llegar a la BD', async (t) => {
    const crear = t.mock.method(Testimonial, 'create');
    const res = await enviar({ ...valido, mensaje: 'a'.repeat(300) });
    assert.equal(res.status, 200);
    assert.match(res.text, /El mensaje debe tener entre 10 y 255 caracteres/);
    assert.equal(crear.mock.callCount(), 0);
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
