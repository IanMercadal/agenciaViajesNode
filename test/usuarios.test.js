import { DOMINIO_TEST, limpiarDatosDeTest } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, UniqueConstraintError } from 'sequelize';
import db from '../config/db.js';
import { Usuario } from '../models/Usuario.js';
import { cifrarPassword, comprobarPassword, FORMATO_HASH } from '../utils/password.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const mensajes = async instancia => {
    try {
        await instancia.validate();
        return [];
    } catch (error) {
        assert.ok(error instanceof ValidationError);
        return error.errors.map(e => e.message);
    }
};

test('cifrarPassword genera el formato esperado y una sal distinta cada vez', async () => {
    const a = await cifrarPassword('secreto123');
    const b = await cifrarPassword('secreto123');
    assert.match(a, FORMATO_HASH);
    assert.notEqual(a, b);
});

test('comprobarPassword acepta la correcta y rechaza la incorrecta o un hash inválido', async () => {
    const hash = await cifrarPassword('secreto123');
    assert.equal(await comprobarPassword('secreto123', hash), true);
    assert.equal(await comprobarPassword('otra', hash), false);
    assert.equal(await comprobarPassword('secreto123', 'texto-plano'), false);
    assert.equal(await comprobarPassword(undefined, hash), false);
});

test('las contraseñas de los usuarios de demostración son demo1234', async () => {
    for (const email of ['admin@agencia.test', 'cliente@agencia.test']) {
        const usuario = await Usuario.findOne({ where: { email } });
        assert.ok(usuario, `existe ${email}`);
        assert.equal(await comprobarPassword('demo1234', usuario.password_hash), true);
    }
});

test('los roles de los usuarios de demostración son correctos', async () => {
    const admin = await Usuario.findOne({ where: { email: 'admin@agencia.test' } });
    const cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    assert.equal(admin.rol, 'admin');
    assert.equal(cliente.rol, 'cliente');
});

const usuarioValido = async () => ({
    nombre: 'Ana',
    email: `ana${DOMINIO_TEST}`,
    password_hash: await cifrarPassword('secreto123')
});

test('un usuario válido no tiene errores y es cliente por defecto', async () => {
    const usuario = Usuario.build(await usuarioValido());
    assert.deepEqual(await mensajes(usuario), []);
    assert.equal(usuario.rol, 'cliente');
});

test('el modelo rechaza datos de usuario no válidos', async () => {
    const base = await usuarioValido();
    const casos = [
        [{ nombre: '' }, /El nombre está vacío/],
        [{ email: 'no-es-correo' }, /El correo no es válido/],
        [{ password_hash: 'demo1234' }, /contraseña cifrada no es válido/],
        [{ rol: 'superusuario' }, /El rol no es válido/],
        [{ email: null }, /Campo obligatorio: el correo/]
    ];
    for (const [cambio, esperado] of casos) {
        const errores = await mensajes(Usuario.build({ ...base, ...cambio }));
        assert.ok(errores.some(m => esperado.test(m)), `${JSON.stringify(cambio)} -> ${errores.join(' | ')}`);
    }
});

test('el correo se guarda en minúsculas y el JSON no incluye el hash', async () => {
    const usuario = Usuario.build({ ...(await usuarioValido()), email: `  ANA${DOMINIO_TEST.toUpperCase()} ` });
    assert.equal(usuario.email, `ana${DOMINIO_TEST}`);
    assert.equal('password_hash' in usuario.toJSON(), false);
});

test('un correo repetido lo rechaza la base de datos', async () => {
    const datos = { ...(await usuarioValido()), email: `repetido${DOMINIO_TEST}` };
    await Usuario.create(datos);
    await assert.rejects(Usuario.create(datos), UniqueConstraintError);
});
