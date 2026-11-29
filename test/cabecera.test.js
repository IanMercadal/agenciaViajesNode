import { agenteConSesion } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

// Sólo el HTML de la zona de cuenta de la cabecera
const zonaCuenta = html => html.match(/<div class="nav-cuenta">([\s\S]*?)<\/nav>/)?.[1] ?? '';

test('sin sesión, la zona de cuenta sólo muestra el botón de iniciar sesión', async () => {
    const zona = zonaCuenta((await request(app).get('/')).text);
    assert.match(zona, /<a class="btn-cuenta" href="\/login">/);
    assert.match(zona, /Iniciar sesión/);
    assert.ok(!zona.includes('Salir') && !zona.includes('Panel'));
});

test('un cliente ve su nombre y el botón Salir, pero no el Panel', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const zona = zonaCuenta((await agente.get('/')).text);
    assert.match(zona, /class="nav-cuenta__nombre">Cliente Demo</);
    assert.match(zona, /btn-cuenta btn-cuenta--contorno/);
    assert.ok(!zona.includes('/admin'));
    assert.ok(!zona.includes('Iniciar sesión'));
});

test('un administrador ve además el botón Panel', async () => {
    const { agente } = await agenteConSesion(app, 'admin@agencia.test');
    const zona = zonaCuenta((await agente.get('/')).text);
    assert.match(zona, /<a class="btn-cuenta" href="\/admin">/);
    assert.match(zona, /class="nav-cuenta__nombre">Administración</);
});

test('el formulario de salida lleva token CSRF, etiqueta accesible y no usa btn-link', async () => {
    const { agente } = await agenteConSesion(app, 'cliente@agencia.test');
    const zona = zonaCuenta((await agente.get('/')).text);
    assert.match(zona, /<form class="form-salir" action="\/logout" method="POST"><input type="hidden" name="_csrf" value="[0-9a-f]{64}"/);
    assert.match(zona, /aria-label="Cerrar sesión"/);
    assert.ok(!zona.includes('btn-link'));
});

test('se marca como activo el enlace de la sección actual (también en sus subpáginas)', async () => {
    const viajes = (await request(app).get('/viajes')).text;
    assert.match(viajes, /<a class="nav-link active" href="\/viajes">/);
    assert.match(viajes, /<a class="nav-link" href="\/nosotros">/);

    const ficha = (await request(app).get('/viajes/viaje-a-roma')).text;
    assert.match(ficha, /<a class="nav-link active" href="\/viajes">/);

    const inicio = (await request(app).get('/')).text;
    assert.ok(!inicio.includes('nav-link active'));
});
