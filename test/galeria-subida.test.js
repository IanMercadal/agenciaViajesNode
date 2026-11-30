import { limpiarDatosDeTest, agenteConSesion, PREFIJO_SLUG_TEST, crearSalidaDePrueba } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { Viaje, ViajeImagen } from '../models/asociaciones.js';
import { detectarTipo, carpetaSubidas } from '../servicios/galeria.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await rm(carpetaSubidas(), { recursive: true, force: true });
    await db.close();
});

// Imágenes mínimas: sólo importan sus primeros bytes
const relleno = bytes => Buffer.concat([Buffer.from(bytes), Buffer.alloc(64, 7)]);
const JPG = relleno([0xFF, 0xD8, 0xFF, 0xE0]);
const PNG = relleno([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(64)]);
const TEXTO = Buffer.from('esto no es una imagen, aunque se llame foto.jpg');

const archivosSubidos = () => (existsSync(carpetaSubidas()) ? readdirSync(carpetaSubidas()) : []);

let contador = 0;
const crearViaje = () => {
    contador += 1;
    return Viaje.create({
        titulo: `Test Galería Subida ${contador}`, imagen: 'destinos_paris.jpg',
        descripcion: 'Viaje de prueba para subir imágenes.', slug: `${PREFIJO_SLUG_TEST}galeria-subida-${contador}`
    });
};
const conImagenes = async (viaje, n) => {
    for (let orden = 0; orden < n; orden++) {
        await ViajeImagen.create({ viaje_id: viaje.id, ruta: `galeria/roma-${orden + 1}.jpg`, alt: `Foto previa ${orden + 1}`, orden });
    }
};
const comoAdmin = () => agenteConSesion(app, 'admin@agencia.test');
const rutaGaleria = viaje => `/admin/viajes/${viaje.id}/galeria`;
const subir = (agente, viaje, { archivo = JPG, nombre = 'foto.jpg', alt = 'Vista de prueba', token }) => {
    const peticion = agente.post(rutaGaleria(viaje));
    if (token !== undefined) peticion.field('_csrf', token);
    if (alt !== undefined) peticion.field('alt', alt);
    return archivo ? peticion.attach('imagen', archivo, { filename: nombre, contentType: 'image/jpeg' }) : peticion;
};
const errores = html => [...html.matchAll(/alert-danger aviso-admin">([^<]+)</g)].map(m => m[1]);

test('detectarTipo reconoce JPG, PNG y WebP por sus bytes, no por el nombre', () => {
    assert.equal(detectarTipo(JPG), 'jpg');
    assert.equal(detectarTipo(PNG), 'png');
    assert.equal(detectarTipo(WEBP), 'webp');
    assert.equal(detectarTipo(TEXTO), null);
    assert.equal(detectarTipo(Buffer.from([0xFF, 0xD8])), null, 'demasiado corto');
    assert.equal(detectarTipo(undefined), null);
});

test('la galería de un viaje de ejemplo muestra sus 4 secundarias y ningún formulario de subida', async () => {
    const { agente } = await comoAdmin();
    const canada = await Viaje.findOne({ where: { slug: 'viaje-a-canada' } });
    const html = (await agente.get(rutaGaleria(canada))).text;
    assert.match(html, /Viaje a Canadá · 4 de 4 imágenes secundarias/);
    assert.equal((html.match(/class="galeria-admin__miniatura"/g) ?? []).length, 4);
    assert.match(html, /Galería completa: elimina una imagen para subir otra\./);
    assert.ok(!html.includes('enctype="multipart/form-data"'));
    assert.match((await agente.get('/admin/viajes')).text, new RegExp(`href="${rutaGaleria(canada)}">Galería</a>`));
});

test('una subida válida guarda el archivo con nombre aleatorio y la extensión de su tipo real', async () => {
    const viaje = await crearViaje();
    const { agente, token } = await comoAdmin();

    // Un PNG llamado .jpg se guarda como .png
    const res = await subir(agente, viaje, { archivo: PNG, nombre: '../../trampa.jpg', alt: '  Vista del río  ', token });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, `${rutaGaleria(viaje)}?ok=subida`);

    const [imagen] = await ViajeImagen.findAll({ where: { viaje_id: viaje.id } });
    assert.match(imagen.ruta, /^subidas\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/);
    assert.equal(imagen.alt, 'Vista del río');
    assert.equal(imagen.orden, 0);
    const enDisco = path.join(carpetaSubidas(), path.basename(imagen.ruta));
    assert.deepEqual(readFileSync(enDisco), PNG);

    // Se sirve como estático y aparece en la galería
    const estatico = await request(app).get(`/img/${imagen.ruta}`);
    assert.equal(estatico.status, 200);
    const html = (await agente.get(res.headers.location)).text;
    assert.match(html, /alert-success aviso-admin">Imagen subida/);
    assert.ok(html.includes(`src="/img/${imagen.ruta}" alt="Vista del río"`));

    // La siguiente va detrás
    await subir(agente, viaje, { archivo: WEBP, nombre: 'otra.webp', token });
    const segunda = await ViajeImagen.findOne({ where: { viaje_id: viaje.id, orden: 1 } });
    assert.match(segunda.ruta, /\.webp$/);
});

test('un archivo que no es imagen, sin archivo o sin texto alternativo: 400 y nada en disco', async () => {
    const viaje = await crearViaje();
    const { agente, token } = await comoAdmin();
    const antes = archivosSubidos().length;

    const falsa = await subir(agente, viaje, { archivo: TEXTO, token });
    assert.equal(falsa.status, 400);
    assert.deepEqual(errores(falsa.text), ['El archivo no es una imagen JPG, PNG o WebP válida']);
    assert.match(falsa.text, /value="Vista de prueba"/, 'conserva el texto alternativo escrito');

    const sinArchivo = await subir(agente, viaje, { archivo: null, token });
    assert.equal(sinArchivo.status, 400);
    assert.deepEqual(errores(sinArchivo.text), ['Elige una imagen']);

    const sinAlt = await subir(agente, viaje, { alt: '   ', token });
    assert.equal(sinAlt.status, 400);
    assert.deepEqual(errores(sinAlt.text), ['Campo obligatorio: el texto alternativo']);

    assert.equal(archivosSubidos().length, antes);
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 0);
});

test('una imagen de más de 2 MB se rechaza con 413', async () => {
    const viaje = await crearViaje();
    const { agente, token } = await comoAdmin();
    const antes = archivosSubidos().length;
    const grande = Buffer.concat([JPG, Buffer.alloc(2 * 1024 * 1024)]);
    const res = await subir(agente, viaje, { archivo: grande, token });
    assert.equal(res.status, 413);
    assert.deepEqual(errores(res.text), ['La imagen supera el tamaño máximo de 2 MB']);
    assert.equal(archivosSubidos().length, antes);
});

test('un campo de archivo inesperado se rechaza con 400', async () => {
    const viaje = await crearViaje();
    const { agente, token } = await comoAdmin();
    const res = await agente.post(rutaGaleria(viaje)).field('_csrf', token).field('alt', 'Vista de prueba')
        .attach('otro', JPG, 'foto.jpg');
    assert.equal(res.status, 400);
    assert.deepEqual(errores(res.text), ['El formulario no es válido: sube una sola imagen']);
});

test('con 4 secundarias no se admite una quinta', async () => {
    const viaje = await crearViaje();
    await conImagenes(viaje, 4);
    const { agente, token } = await comoAdmin();
    const antes = archivosSubidos().length;
    const res = await subir(agente, viaje, { token });
    assert.equal(res.status, 400);
    assert.deepEqual(errores(res.text), ['La galería ya tiene sus 4 imágenes secundarias: elimina una para subir otra']);
    assert.equal(archivosSubidos().length, antes, 'el archivo no se queda en disco');
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 4);
});

test('dos subidas a la vez con 3 secundarias: sólo entra una', async () => {
    const viaje = await crearViaje();
    await conImagenes(viaje, 3);
    const { agente, token } = await comoAdmin();
    const antes = archivosSubidos().length;
    const estados = (await Promise.all([subir(agente, viaje, { token }), subir(agente, viaje, { token })]))
        .map(r => r.status).sort();
    assert.deepEqual(estados, [302, 400]);
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 4);
    assert.equal(archivosSubidos().length, antes + 1);
});

test('sin token CSRF, como cliente o sin sesión no se sube nada', async () => {
    const viaje = await crearViaje();
    const antes = archivosSubidos().length;

    const { agente } = await comoAdmin();
    assert.equal((await subir(agente, viaje, { token: undefined })).status, 403);
    assert.equal((await subir(agente, viaje, { token: 'token-falso' })).status, 403);

    const { agente: cliente, token } = await agenteConSesion(app, 'cliente@agencia.test');
    assert.equal((await subir(cliente, viaje, { token })).status, 403);

    const anonimo = await subir(request(app), viaje, { token: 'x' });
    assert.equal(anonimo.status, 302);
    assert.equal(anonimo.headers.location, '/login');

    assert.equal(archivosSubidos().length, antes);
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 0);
});

test('un formulario con archivo hacia otra ruta se rechaza aunque lleve el token', async () => {
    const { agente, token } = await comoAdmin();
    const res = await agente.post('/admin/viajes/nuevo').field('_csrf', token).field('titulo', 'Test Multipart')
        .attach('imagen', JPG, 'foto.jpg');
    assert.equal(res.status, 403);
    assert.equal(await Viaje.count({ where: { titulo: 'Test Multipart' } }), 0);
});

test('subir y bajar intercambian el orden; en los extremos no cambia nada', async () => {
    const viaje = await crearViaje();
    await conImagenes(viaje, 3);
    const { agente, token } = await comoAdmin();
    const orden = async () => (await ViajeImagen.findAll({ where: { viaje_id: viaje.id }, order: [['orden', 'ASC']] }))
        .map(i => i.alt);
    const [primera, segunda, tercera] = await ViajeImagen.findAll({ where: { viaje_id: viaje.id }, order: [['orden', 'ASC']] });

    const res = await agente.post(`/admin/imagenes/${tercera.id}/subir`).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, `${rutaGaleria(viaje)}?ok=ordenada`);
    assert.deepEqual(await orden(), ['Foto previa 1', 'Foto previa 3', 'Foto previa 2']);

    await agente.post(`/admin/imagenes/${primera.id}/bajar`).type('form').send({ _csrf: token });
    assert.deepEqual(await orden(), ['Foto previa 3', 'Foto previa 1', 'Foto previa 2']);

    await agente.post(`/admin/imagenes/${segunda.id}/bajar`).type('form').send({ _csrf: token });
    await agente.post(`/admin/imagenes/${tercera.id}/subir`).type('form').send({ _csrf: token });
    assert.deepEqual(await orden(), ['Foto previa 3', 'Foto previa 1', 'Foto previa 2'], 'los extremos no se mueven');

    assert.equal((await agente.post('/admin/imagenes/999999999/subir').type('form').send({ _csrf: token })).status, 404);
});

test('eliminar borra la fila y su archivo subido y reordena; una de ejemplo conserva su archivo', async () => {
    const viaje = await crearViaje();
    await conImagenes(viaje, 1); // galeria/roma-1.jpg (archivo del repo)
    const { agente, token } = await comoAdmin();
    await subir(agente, viaje, { alt: 'Subida para borrar', token });
    await subir(agente, viaje, { alt: 'Subida que se queda', token });
    const [ejemplo, subida, queda] = await ViajeImagen.findAll({ where: { viaje_id: viaje.id }, order: [['orden', 'ASC']] });
    const archivo = path.join(carpetaSubidas(), path.basename(subida.ruta));
    assert.ok(existsSync(archivo));

    const res = await agente.post(`/admin/imagenes/${subida.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, `${rutaGaleria(viaje)}?ok=eliminada`);
    assert.ok(!existsSync(archivo), 'el archivo subido se borra');
    await queda.reload();
    assert.equal(queda.orden, 1, 'sin huecos en el orden');

    await agente.post(`/admin/imagenes/${ejemplo.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(await ViajeImagen.findByPk(ejemplo.id), null);
    assert.ok(existsSync(new URL('../public/img/galeria/roma-1.jpg', import.meta.url)), 'el archivo del repo sigue');
    await queda.reload();
    assert.equal(queda.orden, 0);
});

test('borrar un viaje desde el panel borra también los archivos de su galería', async () => {
    const viaje = await crearViaje();
    const { agente, token } = await comoAdmin();
    await subir(agente, viaje, { token });
    const [imagen] = await ViajeImagen.findAll({ where: { viaje_id: viaje.id } });
    const archivo = path.join(carpetaSubidas(), path.basename(imagen.ruta));
    assert.ok(existsSync(archivo));

    const res = await agente.post(`/admin/viajes/${viaje.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, '/admin/viajes?ok=eliminado');
    assert.equal(await ViajeImagen.count({ where: { viaje_id: viaje.id } }), 0);
    assert.ok(!existsSync(archivo));
});

test('un viaje con salidas no se borra y conserva los archivos de su galería', async () => {
    const salida = await crearSalidaDePrueba({ titulo: 'Test Galería Con Salidas', slug: `${PREFIJO_SLUG_TEST}galeria-con-salidas` });
    const { agente, token } = await comoAdmin();
    await subir(agente, salida.viaje, { token });
    const [imagen] = await ViajeImagen.findAll({ where: { viaje_id: salida.viaje.id } });

    const res = await agente.post(`/admin/viajes/${salida.viaje.id}/eliminar`).type('form').send({ _csrf: token });
    assert.equal(res.headers.location, '/admin/viajes?error=con-salidas');
    assert.ok(existsSync(path.join(carpetaSubidas(), path.basename(imagen.ruta))));
});
