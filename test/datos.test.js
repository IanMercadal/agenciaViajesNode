import { DOMINIO_TEST, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Op } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Salida } from '../models/asociaciones.js';
import { Testimonial } from '../models/Testimoniales.js';
import { Usuario } from '../models/Usuario.js';
import { Pedido } from '../models/Pedido.js';
import { nombreImagenGrande } from '../controllers/paginasController.js';

// Auditoría: los datos de ejemplo de db/init.sql cumplen las reglas de los modelos.
// Se excluyen los registros temporales que crean otros tests.

after(async () => {
    await db.close();
});

const fallosDeValidacion = async registros => {
    const fallos = [];
    for (const registro of registros) {
        try {
            await registro.validate();
        } catch (error) {
            fallos.push(`id ${registro.id}: ${error.errors.map(e => e.message).join(', ')}`);
        }
    }
    return fallos;
};

test('todas las salidas cumplen las reglas del modelo', async () => {
    const salidas = await Salida.findAll();
    assert.ok(salidas.length > 0, 'hay salidas que auditar');
    assert.deepEqual(await fallosDeValidacion(salidas), []);
});

test('el seed trae 3 salidas futuras por viaje y una de Grecia ya terminada; el "desde" medio es 2000 €', async () => {
    const [filas] = await db.query(`SELECT v.slug, SUM(s.fecha_ida > NOW()) AS futuras, SUM(s.fecha_vuelta < NOW()) AS terminadas,
            MIN(IF(s.fecha_ida > NOW(), s.precio, NULL)) AS desde
        FROM viajes v JOIN salidas s ON s.viaje_id = v.id
        WHERE v.slug NOT LIKE '${PREFIJO_SLUG_TEST}%' GROUP BY v.slug`);
    assert.equal(filas.length, 6);
    for (const f of filas) {
        assert.equal(Number(f.futuras), 3, f.slug);
        assert.equal(Number(f.terminadas), f.slug === 'viaje-a-grecia' ? 1 : 0, f.slug);
    }
    const media = filas.reduce((total, f) => total + Number(f.desde), 0) / filas.length;
    assert.equal(media, 2000);
});

test('todos los viajes cumplen las reglas del modelo', async () => {
    const viajes = await Viaje.findAll({ where: { slug: { [Op.notLike]: `${PREFIJO_SLUG_TEST}%` } } });
    assert.ok(viajes.length > 0, 'hay viajes que auditar');
    assert.deepEqual(await fallosDeValidacion(viajes), []);
});

test('todas las reseñas cumplen las reglas del modelo', async () => {
    const resenas = await Testimonial.findAll();
    assert.ok(resenas.length > 0, 'hay reseñas que auditar');
    assert.deepEqual(await fallosDeValidacion(resenas), []);
});

test('el seed trae 30 reseñas de demostración, 5 por viaje y sin usuario', async () => {
    const [filas] = await db.query(`SELECT v.slug, COUNT(*) AS total, MIN(t.puntuacion) AS minima, MAX(t.puntuacion) AS maxima
        FROM testimoniales t JOIN viajes v ON v.id = t.viaje_id
        WHERE t.usuario_id IS NULL AND v.slug NOT LIKE '${PREFIJO_SLUG_TEST}%'
        GROUP BY v.slug`);
    assert.equal(filas.length, 6);
    for (const fila of filas) {
        assert.equal(Number(fila.total), 5, fila.slug);
        assert.ok(fila.minima >= 3 && fila.maxima <= 5, `${fila.slug}: ${fila.minima}-${fila.maxima}`);
    }
});

test('todos los usuarios cumplen las reglas del modelo', async () => {
    const usuarios = await Usuario.findAll({ where: { email: { [Op.notLike]: `%${DOMINIO_TEST}` } } });
    assert.ok(usuarios.length > 0, 'hay usuarios que auditar');
    assert.deepEqual(await fallosDeValidacion(usuarios), []);
});

test('todos los pedidos cumplen las reglas del modelo', async () => {
    const pedidos = await Pedido.findAll();
    assert.ok(pedidos.length > 0, 'hay pedidos que auditar');
    assert.deepEqual(await fallosDeValidacion(pedidos), []);
});

test('cada viaje tiene su imagen y su versión grande en public/img/destinos', async () => {
    const viajes = await Viaje.findAll({ where: { slug: { [Op.notLike]: `${PREFIJO_SLUG_TEST}%` } } });
    const faltan = viajes
        .flatMap(v => [v.imagen, nombreImagenGrande(v.imagen)])
        .filter(archivo => !existsSync(new URL(`../public/img/destinos/${archivo}`, import.meta.url)));
    assert.deepEqual(faltan, []);
});
