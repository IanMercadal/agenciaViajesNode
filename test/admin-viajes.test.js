import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

// Los títulos empiezan por "Test" para que su slug empiece por "test-" y se limpien al terminar
// El viaje es sólo el producto; sus fechas, precios y plazas van en las salidas
const viajeValido = (titulo = 'Test Viaje a Japón') => ({
    titulo,
    imagen: 'destinos_roma.jpg',
    descripcion: 'Un recorrido de prueba por ciudades y templos.'
});

const errores = html => [...html.matchAll(/alert-danger text-center">([^<]+)</g)].map(m => m[1]);

const comoAdmin = () => agenteConSesion(app, 'admin@agencia.test');

const crear = async (datos, sesion) => {
    const { agente, token } = sesion ?? await comoAdmin();
    return agente.post('/admin/viajes/nuevo').type('form').send({ ...datos, _csrf: token });
};

test('las rutas de viajes del panel exigen sesión de administrador', async (t) => {
    t.mock.method(console, 'warn', () => {});
    for (const ruta of ['/admin/viajes', '/admin/viajes/nuevo']) {
        const anonimo = await request(app).get(ruta);
        assert.equal(anonimo.status, 302);
        assert.equal(anonimo.headers.location, '/login');
    }
    const { agente, token } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await agente.get('/admin/viajes')).status, 403);
    const post = await agente.post('/admin/viajes/nuevo').type('form').send({ ...viajeValido(), _csrf: token });
    assert.equal(post.status, 403);
    assert.equal(await Viaje.count({ where: { titulo: viajeValido().titulo } }), 0);
});

test('el panel enlaza a la gestión de viajes', async () => {
    const { agente } = await comoAdmin();
    assert.match((await agente.get('/admin')).text, /href="\/admin\/viajes"/);
});

test('el listado muestra los 6 viajes de ejemplo', async () => {
    const { agente } = await comoAdmin();
    const res = await agente.get('/admin/viajes');
    assert.equal(res.status, 200);
    for (const titulo of ['Viaje a Canadá', 'Viaje a Grecia', 'Viaje a Londres', 'Viaje a París', 'Viaje a Río de Janeiro', 'Viaje a Roma']) {
        assert.ok(res.text.includes(titulo), titulo);
    }
});

test('el formulario de alta ofrece sólo imágenes con versión grande', async () => {
    const { agente } = await comoAdmin();
    const res = await agente.get('/admin/viajes/nuevo');
    assert.match(res.text, /<option value="destinos_canada.jpg">/);
    assert.ok(!res.text.includes('_ln.jpg'));
});

test('un alta válida crea el viaje con su slug y lleva a programar sus salidas', async () => {
    const res = await crear(viajeValido());
    assert.equal(res.status, 302);

    const viaje = await Viaje.findOne({ where: { slug: `${PREFIJO_SLUG_TEST}viaje-a-japon` } });
    assert.ok(viaje, 'el viaje existe con el slug generado');
    assert.equal(res.headers.location, `/admin/viajes/${viaje.id}/salidas?ok=viaje-creado`);

    // Sin salidas todavía: no está en el catálogo, pero su ficha se puede abrir
    const publico = await request(app).get('/viajes');
    assert.ok(!publico.text.includes('Test Viaje a Japón'));
    const ficha = await request(app).get(`/viajes/${viaje.slug}`);
    assert.equal(ficha.status, 200);
    assert.match(ficha.text, /Sin fechas programadas por ahora/);
});

test('tras el alta, el listado muestra el aviso', async () => {
    const { agente } = await comoAdmin();
    const res = await agente.get('/admin/viajes?ok=creado');
    assert.match(res.text, /alert-success aviso-admin">Viaje creado/);
});

test('un alta con todos los campos vacíos muestra un error por campo y no guarda nada', async () => {
    const antes = await Viaje.count();
    const res = await crear({});
    assert.equal(res.status, 200);
    const mensajes = errores(res.text);
    for (const campo of ['el título', 'el nombre de la imagen', 'la descripción']) {
        assert.ok(mensajes.includes(`Campo obligatorio: ${campo}`), `${campo}: ${mensajes.join(' | ')}`);
    }
    assert.equal(await Viaje.count(), antes);
});

test('un alta con datos no válidos muestra los errores y conserva lo escrito', async () => {
    const res = await crear({
        ...viajeValido('Test Datos malos'),
        descripcion: 'corta',
        imagen: 'destinos_atlantida.jpg'
    });
    assert.equal(res.status, 200);
    const mensajes = errores(res.text);
    assert.ok(mensajes.some(m => /La descripción debe tener entre 10 y 2000/.test(m)), mensajes.join(' | '));
    assert.ok(mensajes.includes('La imagen elegida no está disponible'), mensajes.join(' | '));
    assert.match(res.text, /value="Test Datos malos"/);
    assert.equal(await Viaje.count({ where: { titulo: 'Test Datos malos' } }), 0);
});

test('un título sin letras ni números se rechaza', async () => {
    const res = await crear({ ...viajeValido('¡¡¡ ???') });
    assert.ok(errores(res.text).includes('El título debe contener letras o números'));
});

test('un título que genera un slug ya existente se rechaza', async () => {
    const sesion = await comoAdmin();
    assert.equal((await crear(viajeValido('Test Duplicado'), sesion)).status, 302);
    const res = await crear(viajeValido('test  duplicado!'), sesion);
    assert.equal(res.status, 200);
    assert.ok(errores(res.text).includes('Ya existe un viaje con ese título'));
});

test('un alta sin token CSRF se rechaza', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { agente } = await comoAdmin();
    const res = await agente.post('/admin/viajes/nuevo').type('form').send(viajeValido('Test Sin token'));
    assert.equal(res.status, 403);
    assert.equal(await Viaje.count({ where: { titulo: 'Test Sin token' } }), 0);
});

// ── Edición y borrado ──

const crearViajeDePrueba = async titulo => {
    await crear(viajeValido(titulo));
    return Viaje.findOne({ where: { titulo } });
};

test('el formulario de edición viene relleno con los datos del viaje', async () => {
    const viaje = await crearViajeDePrueba('Test Para editar');
    const { agente } = await comoAdmin();
    const res = await agente.get(`/admin/viajes/${viaje.id}/editar`);
    assert.equal(res.status, 200);
    assert.match(res.text, /value="Test Para editar"/);
    assert.ok(!res.text.includes('name="fecha_ida"'), 'las fechas se editan en las salidas');
    assert.match(res.text, /<option value="destinos_roma.jpg" selected>/);
});

test('editar cambia los datos en la web pública y mantiene el slug', async () => {
    const viaje = await crearViajeDePrueba('Test Editable');
    const { agente, token } = await comoAdmin();
    const res = await agente.post(`/admin/viajes/${viaje.id}/editar`).type('form')
        .send({ ...viajeValido('Test Editable renombrado'), descripcion: 'Descripción nueva del viaje editado.', _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/admin/viajes?ok=editado');

    await viaje.reload();
    assert.equal(viaje.titulo, 'Test Editable renombrado');
    assert.equal(viaje.descripcion, 'Descripción nueva del viaje editado.');
    assert.equal(viaje.slug, `${PREFIJO_SLUG_TEST}editable`);

    const ficha = await request(app).get(`/viajes/${viaje.slug}`);
    assert.match(ficha.text, /Test Editable renombrado/);
    assert.match(ficha.text, /Descripción nueva del viaje editado./);
});

test('una edición no válida muestra los errores y no cambia la base de datos', async () => {
    const viaje = await crearViajeDePrueba('Test Sin cambios');
    const { agente, token } = await comoAdmin();
    const res = await agente.post(`/admin/viajes/${viaje.id}/editar`).type('form')
        .send({ ...viajeValido('Test Sin cambios'), descripcion: 'corta', titulo: '', _csrf: token });
    assert.equal(res.status, 200);
    const mensajes = errores(res.text);
    assert.ok(mensajes.includes('Campo obligatorio: el título'), mensajes.join(' | '));
    assert.ok(mensajes.some(m => /La descripción debe tener entre 10 y 2000/.test(m)), mensajes.join(' | '));

    await viaje.reload();
    assert.equal(viaje.titulo, 'Test Sin cambios');
    assert.equal(viaje.descripcion, viajeValido().descripcion);
});

test('borrar quita el viaje del listado y su ficha pasa a dar 404', async () => {
    const viaje = await crearViajeDePrueba('Test Para borrar');
    const { agente, token } = await comoAdmin();

    const listado = await agente.get('/admin/viajes');
    assert.match(listado.text, new RegExp(`action="/admin/viajes/${viaje.id}/eliminar"`));
    assert.match(listado.text, /data-confirmacion="¿Eliminar «Test Para borrar»\?/);

    const res = await agente.post(`/admin/viajes/${viaje.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/admin/viajes?ok=eliminado');
    assert.equal(await Viaje.findByPk(viaje.id), null);
    assert.equal((await request(app).get(`/viajes/${viaje.slug}`)).status, 404);
});

test('editar o borrar un viaje inexistente o con id no numérico da 404', async () => {
    const { agente, token } = await comoAdmin();
    for (const id of ['999999', 'abc', '1.5', '-3']) {
        assert.equal((await agente.get(`/admin/viajes/${id}/editar`)).status, 404, `GET ${id}`);
        const editar = await agente.post(`/admin/viajes/${id}/editar`).type('form').send({ ...viajeValido(), _csrf: token });
        assert.equal(editar.status, 404, `POST editar ${id}`);
        const borrar = await agente.post(`/admin/viajes/${id}/eliminar`).type('form').send({ _csrf: token });
        assert.equal(borrar.status, 404, `POST eliminar ${id}`);
    }
});

test('borrar sin token CSRF se rechaza y el viaje sigue existiendo', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const viaje = await crearViajeDePrueba('Test No borrar');
    const { agente } = await comoAdmin();
    const res = await agente.post(`/admin/viajes/${viaje.id}/eliminar`).type('form').send({});
    assert.equal(res.status, 403);
    assert.ok(await Viaje.findByPk(viaje.id));
});

test('un cliente no puede editar ni borrar viajes', async (t) => {
    t.mock.method(console, 'warn', () => {});
    const { agente, token } = await agenteConSesion(app, 'cliente@agencia.test');
    const roma = await Viaje.findOne({ where: { slug: 'viaje-a-roma' } });
    assert.equal((await agente.post(`/admin/viajes/${roma.id}/eliminar`).type('form').send({ _csrf: token })).status, 403);
    assert.ok(await Viaje.findByPk(roma.id));
});
