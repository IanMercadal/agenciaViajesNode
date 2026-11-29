import { DOMINIO_TEST, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Op } from 'sequelize';
import db from '../config/db.js';
import { Viaje } from '../models/Viaje.js';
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

test('todos los viajes cumplen las reglas del modelo', async () => {
    const viajes = await Viaje.findAll({ where: { slug: { [Op.notLike]: `${PREFIJO_SLUG_TEST}%` } } });
    assert.ok(viajes.length > 0, 'hay viajes que auditar');
    assert.deepEqual(await fallosDeValidacion(viajes), []);
});

test('todos los testimonios cumplen las reglas del modelo', async () => {
    const testimonios = await Testimonial.findAll({ where: { correo: { [Op.notLike]: `%${DOMINIO_TEST}` } } });
    assert.ok(testimonios.length > 0, 'hay testimonios que auditar');
    assert.deepEqual(await fallosDeValidacion(testimonios), []);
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
