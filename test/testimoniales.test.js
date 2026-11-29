import { agenteConSesion, limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, Usuario, Pedido, Testimonial } from '../models/asociaciones.js';

// La página de testimoniales es de solo lectura: las reseñas se escriben desde "Mis pedidos"

after(async () => {
    await limpiarDatosDeTest(db);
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

test('cada reseña muestra sus estrellas y enlaza a su viaje', async () => {
    const html = (await request(app).get('/testimoniales')).text;
    assert.equal((html.match(/class="estrellas" role="img" aria-label="[1-5] de 5 estrellas"/g) ?? []).length, 30);
    assert.match(html, /<a class="tarjeta-testimonio__viaje" href="\/viajes\/viaje-a-canada">Viaje a Canadá<\/a>/);
    assert.ok(!html.includes('Cliente verificado'), 'las de demostración no van verificadas');
});

test('una reseña escrita desde un pedido sale la primera y como cliente verificado', async () => {
    const cliente = await Usuario.findOne({ where: { email: 'cliente@agencia.test' } });
    const viaje = await Viaje.create({
        titulo: 'Test Reseña Pública', precio: 700,
        fecha_ida: new Date('2034-09-01T09:00:00Z'), fecha_vuelta: new Date('2034-09-04T09:00:00Z'),
        imagen: 'destinos_rio.jpg', descripcion: 'Viaje de prueba para la página pública.',
        disponibles: 3, slug: `${PREFIJO_SLUG_TEST}resena-publica`
    });
    const pedido = await Pedido.create({ usuario_id: cliente.id, viaje_id: viaje.id, plazas: 1, precio_unitario: 700, total: 700 });
    await Testimonial.create({ viaje_id: viaje.id, usuario_id: cliente.id, nombre: cliente.nombre, puntuacion: 2, mensaje: 'Reseña verificada de prueba.' });

    for (const ruta of ['/', '/testimoniales']) {
        const html = (await request(app).get(ruta)).text;
        const inicio = html.indexOf('tarjeta-testimonio"');
        const primera = html.slice(inicio, html.indexOf('</blockquote>', inicio));
        assert.match(primera, /aria-label="2 de 5 estrellas"/, ruta);
        assert.match(primera, /Reseña verificada de prueba\./, ruta);
        assert.match(primera, /<span class="etiqueta-verificado"[^>]*>Cliente verificado<\/span>/, ruta);
    }
});
