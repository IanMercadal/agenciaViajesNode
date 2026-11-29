import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST, DOMINIO_TEST, dentroDe, crearSalidaDePrueba } from './helpers.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';
import { cifrarPassword } from '../utils/password.js';

let cliente;
let otroCliente;

before(async () => {
    cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    otroCliente = await Usuario.create({
        nombre: 'Otro Cliente', email: `otro-resena${DOMINIO_TEST}`,
        password_hash: await cifrarPassword('demo1234'), rol: 'cliente'
    });
});

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

let contador = 0;
const crearPedido = async (usuario = cliente) => {
    contador += 1;
    const viaje = await crearSalidaDePrueba({
        titulo: `Test Reseña Cliente ${contador}`,
        precio: 900,
        fecha_ida: dentroDe(-10),
        fecha_vuelta: dentroDe(-3),
        imagen: 'destinos_londres.jpg',
        descripcion: 'Viaje de prueba para reseñar desde Mis pedidos.',
        disponibles: 5,
        slug: `${PREFIJO_SLUG_TEST}resena-cliente-${contador}`
    });
    const pedido = await Pedido.create({ usuario_id: usuario.id, salida_id: viaje.id, plazas: 2, precio_unitario: 900, total: 1800 });
    pedido.viajeId = viaje.viaje_id;
    return pedido;
};

const comoCliente = () => agenteConSesion(app, 'cliente@agencia.test');
const ruta = pedido => `/mis-pedidos/${pedido.id}/resena`;

test('"Mis pedidos" sólo ofrece reseñar los viajes ya terminados (Grecia en el seed)', async () => {
    const { agente } = await comoCliente();
    const html = (await agente.get('/mis-pedidos')).text;
    const [[grecia], futuros] = await Promise.all([
        db.query(`SELECT p.id FROM pedidos p JOIN salidas s ON s.id = p.salida_id
            WHERE p.usuario_id = ${cliente.id} AND s.fecha_vuelta < NOW()`),
        db.query(`SELECT p.id FROM pedidos p JOIN salidas s ON s.id = p.salida_id JOIN viajes v ON v.id = s.viaje_id
            WHERE p.usuario_id = ${cliente.id} AND s.fecha_ida > NOW() AND v.slug NOT LIKE 'test-%'`).then(r => r[0])
    ]);
    assert.equal(grecia.length, 1, 'el seed trae un pedido terminado');
    assert.ok(html.includes(`href="/mis-pedidos/${grecia[0].id}/resena">Escribir reseña</a>`));
    assert.equal(futuros.length, 2);
    for (const { id } of futuros) {
        assert.ok(!html.includes(`href="/mis-pedidos/${id}/resena"`), `pedido futuro ${id}`);
    }
    assert.match(html, /Podrás opinar cuando vuelvas del viaje/);
});

test('antes de volver no se puede reseñar: el formulario redirige y el envío da el motivo', async () => {
    const futura = await crearSalidaDePrueba({
        titulo: 'Test Reseña Futura', slug: `${PREFIJO_SLUG_TEST}resena-futura`,
        fecha_ida: dentroDe(30), fecha_vuelta: dentroDe(35)
    });
    const enCurso = await crearSalidaDePrueba({
        titulo: 'Test Reseña En Curso', slug: `${PREFIJO_SLUG_TEST}resena-en-curso`,
        fecha_ida: dentroDe(-2), fecha_vuelta: dentroDe(3)
    });
    const { agente, token } = await comoCliente();
    for (const salida of [futura, enCurso]) {
        const pedido = await Pedido.create({ usuario_id: cliente.id, salida_id: salida.id, plazas: 1, precio_unitario: 1000, total: 1000 });
        const formulario = await agente.get(ruta(pedido));
        assert.equal(formulario.status, 302, salida.slug);
        assert.equal(formulario.headers.location, '/mis-pedidos');
        const envio = await agente.post(ruta(pedido)).type('form').send({ puntuacion: '5', mensaje: 'Aún no he hecho el viaje.', _csrf: token });
        assert.match(envio.text, /Podrás opinar cuando vuelvas del viaje/, salida.slug);
        assert.equal(await Testimonial.count({ where: { viaje_id: salida.viaje_id } }), 0);
    }
});

test('el formulario muestra el viaje, 5 estrellas y el nombre con el que se publicará', async () => {
    const pedido = await crearPedido();
    const { agente } = await comoCliente();
    const res = await agente.get(ruta(pedido));
    assert.equal(res.status, 200);
    assert.match(res.text, /Test Reseña Cliente \d+/);
    assert.equal((res.text.match(/type="radio" id="puntuacion-\d"/g) ?? []).length, 5);
    assert.match(res.text, /Se publicará con tu nombre: Cliente Demo/);
    assert.match(res.text, new RegExp(`action="${ruta(pedido)}"`));
});

test('un cliente publica su reseña: aviso, estrellas en Mis pedidos y sin volver a ofrecerla', async () => {
    const pedido = await crearPedido();
    const { agente, token } = await comoCliente();
    const res = await agente.post(ruta(pedido)).type('form')
        .send({ puntuacion: '4', mensaje: '  Un viaje estupendo, repetiremos.  ', _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/mis-pedidos?ok=resena');

    const resena = await Testimonial.findOne({ where: { viaje_id: pedido.viajeId } });
    assert.equal(resena.puntuacion, 4);
    assert.equal(resena.mensaje, 'Un viaje estupendo, repetiremos.');
    assert.equal(resena.nombre, 'Cliente Demo');

    const html = (await agente.get(res.headers.location)).text;
    assert.match(html, /¡Gracias por tu reseña!/);
    assert.match(html, /aria-label="4 de 5 estrellas"/);
    assert.ok(!html.includes(`href="${ruta(pedido)}"`), 'ya no ofrece escribirla');

    // El formulario de un pedido ya reseñado vuelve a Mis pedidos
    const otra = await agente.get(ruta(pedido));
    assert.equal(otra.status, 302);
    assert.equal(otra.headers.location, '/mis-pedidos');
});

test('un segundo envío del mismo pedido se rechaza con el motivo', async () => {
    const pedido = await crearPedido();
    const { agente, token } = await comoCliente();
    const datos = { puntuacion: '5', mensaje: 'Primera reseña del pedido.', _csrf: token };
    await agente.post(ruta(pedido)).type('form').send(datos);
    const res = await agente.post(ruta(pedido)).type('form').send({ ...datos, mensaje: 'Segunda reseña del pedido.' });
    assert.equal(res.status, 200);
    assert.match(res.text, /Ya has reseñado este viaje/);
    assert.equal(await Testimonial.count({ where: { viaje_id: pedido.viajeId } }), 1);
});

test('con datos no válidos repinta el formulario con los errores y lo escrito', async () => {
    const pedido = await crearPedido();
    const { agente, token } = await comoCliente();
    const res = await agente.post(ruta(pedido)).type('form').send({ puntuacion: '9', mensaje: 'corto', _csrf: token });
    assert.equal(res.status, 200);
    assert.match(res.text, /La puntuación debe estar entre 1 y 5 estrellas/);
    assert.match(res.text, /El mensaje debe tener entre 10 y 500 caracteres/);
    assert.match(res.text, />corto<\/textarea>/);

    const sinEstrellas = await agente.post(ruta(pedido)).type('form').send({ mensaje: 'Mensaje suficientemente largo', _csrf: token });
    assert.match(sinEstrellas.text, /Campo obligatorio: la puntuación/);

    const conArrays = await agente.post(ruta(pedido)).type('form')
        .send(`puntuacion[]=4&puntuacion[]=5&mensaje=Mensaje%20largo%20de%20prueba&_csrf=${token}`);
    assert.equal(conArrays.status, 200);
    assert.equal(await Testimonial.count({ where: { viaje_id: pedido.viajeId } }), 0);
});

test('la puntuación elegida se conserva al repintar el formulario', async () => {
    const pedido = await crearPedido();
    const { agente, token } = await comoCliente();
    const res = await agente.post(ruta(pedido)).type('form').send({ puntuacion: '3', mensaje: 'x', _csrf: token });
    assert.match(res.text, /id="puntuacion-3" name="puntuacion" value="3" checked/);
});

test('el pedido de otro cliente, uno inexistente o un id raro dan 404', async () => {
    const ajeno = await crearPedido(otroCliente);
    const { agente, token } = await comoCliente();
    assert.equal((await agente.get(ruta(ajeno))).status, 404);
    const post = await agente.post(ruta(ajeno)).type('form').send({ puntuacion: '1', mensaje: 'Intento de reseña ajena.', _csrf: token });
    assert.equal(post.status, 404);
    assert.equal(await Testimonial.count({ where: { viaje_id: ajeno.viajeId } }), 0);
    assert.equal((await agente.get('/mis-pedidos/999999999/resena')).status, 404);
    assert.equal((await agente.get('/mis-pedidos/abc/resena')).status, 404);
});

test('reseñar exige sesión de cliente y token CSRF', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const pedido = await crearPedido();

    const anonimo = await request(app).get(ruta(pedido));
    assert.equal(anonimo.headers.location, '/login');

    const { agente: admin } = await agenteConSesion(app, 'admin@agencia.test');
    assert.equal((await admin.get(ruta(pedido))).status, 403);

    const { agente } = await comoCliente();
    const sinToken = await agente.post(ruta(pedido)).type('form').send({ puntuacion: '5', mensaje: 'Sin token CSRF válido.' });
    assert.equal(sinToken.status, 403);
    assert.equal(await Testimonial.count({ where: { viaje_id: pedido.viajeId } }), 0);
});

test('con dos pedidos del mismo viaje, al reseñar desde uno los dos muestran la reseña', async () => {
    const primero = await crearPedido();
    const segundo = await Pedido.create({ usuario_id: cliente.id, salida_id: primero.salida_id, plazas: 1, precio_unitario: 900, total: 900 });
    const { agente, token } = await comoCliente();

    await agente.post(ruta(primero)).type('form').send({ puntuacion: '5', mensaje: 'Reseña única del viaje.', _csrf: token });

    const html = (await agente.get('/mis-pedidos')).text;
    assert.ok(!html.includes(`href="${ruta(primero)}"`));
    assert.ok(!html.includes(`href="${ruta(segundo)}"`), 'el otro pedido tampoco ofrece reseñar');

    // El formulario desde el otro pedido vuelve a Mis pedidos
    const desdeOtro = await agente.get(ruta(segundo));
    assert.equal(desdeOtro.status, 302);
    assert.equal(desdeOtro.headers.location, '/mis-pedidos');

    const reenvio = await agente.post(ruta(segundo)).type('form').send({ puntuacion: '1', mensaje: 'Segunda reseña del mismo viaje.', _csrf: token });
    assert.match(reenvio.text, /Ya has reseñado este viaje/);
    assert.equal(await Testimonial.count({ where: { viaje_id: primero.viajeId } }), 1);
});
