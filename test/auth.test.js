import { DOMINIO_TEST, limpiarDatosDeTest, agenteConCsrf, agenteConSesion } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Usuario } from '../models/Usuario.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const registrar = async datos => {
    const { agente, token } = await agenteConCsrf(app, '/registro');
    const res = await agente.post('/registro').type('form').send({ ...datos, _csrf: token });
    return { agente, res };
};

const nuevoUsuario = sufijo => ({
    nombre: 'Usuario Test',
    email: `nuevo-${sufijo}${DOMINIO_TEST}`,
    password: 'clave-segura-123'
});

const errores = html => [...html.matchAll(/alert-danger text-center">([^<]+)</g)].map(m => m[1]);

test('las páginas de login y registro se muestran sin sesión', async () => {
    for (const ruta of ['/login', '/registro']) {
        const res = await request(app).get(ruta);
        assert.equal(res.status, 200);
        assert.match(res.text, /name="_csrf"/);
    }
});

test('el registro válido crea un cliente e inicia sesión', async () => {
    const datos = nuevoUsuario('valido');
    const { agente, res } = await registrar(datos);
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/');

    const usuario = await Usuario.findOne({ where: { email: datos.email } });
    assert.equal(usuario.rol, 'cliente');
    assert.notEqual(usuario.password_hash, datos.password);

    const inicio = await agente.get('/');
    assert.match(inicio.text, /Usuario Test/);
    assert.match(inicio.text, /Cerrar sesión/);
});

test('el registro ignora un intento de crear una cuenta de administrador', async () => {
    const datos = { ...nuevoUsuario('rol'), rol: 'admin' };
    await registrar(datos);
    const usuario = await Usuario.findOne({ where: { email: datos.email } });
    assert.equal(usuario.rol, 'cliente');
});

test('el registro rechaza datos no válidos y conserva lo escrito', async () => {
    const { res } = await registrar({ nombre: 'A', email: 'no-es-correo', password: 'corta' });
    assert.equal(res.status, 200);
    const mensajes = errores(res.text);
    assert.ok(mensajes.some(m => /contraseña debe tener entre 8 y 72/.test(m)), mensajes.join(' | '));
    assert.ok(mensajes.some(m => /nombre debe tener entre 2 y 60/.test(m)), mensajes.join(' | '));
    assert.ok(mensajes.some(m => /correo no es válido/.test(m)), mensajes.join(' | '));
    assert.match(res.text, /value="no-es-correo"/);
    assert.ok(!res.text.includes('value="corta"'), 'la contraseña no se devuelve en el formulario');
});

test('el registro con un correo ya usado muestra un error', async () => {
    const { res } = await registrar({ ...nuevoUsuario('x'), email: 'cliente@agencia.test' });
    assert.equal(res.status, 200);
    assert.ok(errores(res.text).includes('Ya existe una cuenta con ese correo'));
});

test('el login correcto inicia sesión (admin va al panel, cliente a inicio)', async () => {
    for (const [email, destino] of [['admin@agencia.test', '/admin'], ['cliente@agencia.test', '/']]) {
        const { agente, token } = await agenteConCsrf(app, '/login');
        const res = await agente.post('/login').type('form').send({ email, password: 'demo1234', _csrf: token });
        assert.equal(res.status, 302);
        assert.equal(res.headers.location, destino);
    }
});

test('el login acepta el correo con mayúsculas y espacios', async () => {
    const { agente, token } = await agenteConCsrf(app, '/login');
    const res = await agente.post('/login').type('form')
        .send({ email: '  Cliente@Agencia.TEST ', password: 'demo1234', _csrf: token });
    assert.equal(res.status, 302);
});

test('el login incorrecto da el mismo mensaje para contraseña errónea y correo inexistente', async () => {
    for (const [email, password] of [['cliente@agencia.test', 'incorrecta'], [`nadie${DOMINIO_TEST}`, 'demo1234']]) {
        const { agente, token } = await agenteConCsrf(app, '/login');
        const res = await agente.post('/login').type('form').send({ email, password, _csrf: token });
        assert.equal(res.status, 401);
        assert.deepEqual(errores(res.text), ['Correo o contraseña incorrectos']);
    }
});

test('la cookie de sesión sólo contiene el id del usuario y el token CSRF', async () => {
    const { agente, token } = await agenteConCsrf(app, '/login');
    const res = await agente.post('/login').type('form')
        .send({ email: 'cliente@agencia.test', password: 'demo1234', _csrf: token });
    const valor = res.headers['set-cookie'].find(c => c.startsWith('sesion='));
    const contenido = Buffer.from(decodeURIComponent(valor.split(';')[0].split('=')[1]), 'base64').toString();
    assert.deepEqual(Object.keys(JSON.parse(contenido)).sort(), ['csrfToken', 'usuarioId']);
    assert.ok(!contenido.includes('demo1234') && !contenido.includes('scrypt'));
});

test('con sesión iniciada, login y registro redirigen a inicio', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    for (const ruta of ['/login', '/registro']) {
        const res = await agente.get(ruta);
        assert.equal(res.status, 302);
        assert.equal(res.headers.location, '/');
    }
});

test('el logout cierra la sesión', async () => {
    const { agente, token } = await agenteConSesion(app, 'cliente@agencia.test');
    const res = await agente.post('/logout').type('form').send({ _csrf: token });
    assert.equal(res.status, 302);
    const inicio = await agente.get('/');
    assert.match(inicio.text, /Iniciar sesión/);
    assert.ok(!inicio.text.includes('Cerrar sesión'));
});

test('el logout sin token CSRF se rechaza', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const res = await agente.post('/logout').type('form').send({});
    assert.equal(res.status, 403);
});

test('si el usuario de la sesión se borra, la sesión deja de valer', async () => {
    const datos = nuevoUsuario('borrado');
    const { agente } = await registrar(datos);
    await Usuario.destroy({ where: { email: datos.email } });
    const inicio = await agente.get('/');
    assert.equal(inicio.status, 200);
    assert.match(inicio.text, /Iniciar sesión/);
});
