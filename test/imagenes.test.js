import './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';
import { nombreImagenGrande } from '../controllers/paginasController.js';

after(async () => {
    await db.close();
});

test('nombreImagenGrande añade _ln antes de la extensión', () => {
    assert.equal(nombreImagenGrande('destinos_canada.jpg'), 'destinos_canada_ln.jpg');
    assert.equal(nombreImagenGrande('foto.webp'), 'foto_ln.webp');
});

const slugs = ['viaje-a-canada', 'viaje-a-grecia', 'viaje-a-londres', 'viaje-a-paris', 'viaje-a-rio', 'viaje-a-roma'];

for (const slug of slugs) {
    test(`la ficha ${slug} enlaza una imagen grande que existe`, async () => {
        const ficha = await request(app).get(`/viajes/${slug}`);
        const src = ficha.text.match(/src="(\/img\/destinos\/[^"]+_ln\.jpg)"/)?.[1];
        assert.ok(src, 'la ficha contiene la imagen _ln.jpg');

        const imagen = await request(app).get(src);
        assert.equal(imagen.status, 200);
        assert.match(imagen.headers['content-type'], /image\/jpeg/);
    });
}
