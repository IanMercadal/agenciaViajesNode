import { agenteConSesion } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

// Sólo el HTML del pie de página
const pie = html => html.match(/<footer class="footer-sitio">([\s\S]*?)<\/footer>/)?.[1] ?? '';

test('el pie muestra la marca, la navegación y el aviso de proyecto de portafolio', async () => {
    const html = pie((await request(app).get('/')).text);
    assert.match(html, /<img src="\/img\/logo.svg" alt="Agencia de Viajes"/);
    for (const ruta of ['/viajes', '/nosotros', '/testimoniales']) {
        assert.match(html, new RegExp(`href="${ruta}"`), ruta);
    }
    assert.match(html, new RegExp(`© ${new Date().getFullYear()} Agencia de Viajes`));
    assert.match(html, /Proyecto de portafolio/);
});

test('sin sesión, el pie ofrece iniciar sesión y crear cuenta', async () => {
    const html = pie((await request(app).get('/')).text);
    assert.match(html, /href="\/login"/);
    assert.match(html, /href="\/registro"/);
    assert.ok(!html.includes('/admin'));
});

test('con sesión, el pie muestra el nombre y el panel sólo a administradores', async () => {
    const { agente: cliente } = await agenteConSesion(app, 'cliente@agencia.test');
    const htmlCliente = pie((await cliente.get('/')).text);
    assert.match(htmlCliente, /Cliente Demo/);
    assert.ok(!htmlCliente.includes('/admin') && !htmlCliente.includes('/login'));

    const { agente: admin } = await agenteConSesion(app, 'admin@agencia.test');
    assert.match(pie((await admin.get('/')).text), /href="\/admin">Panel de administración/);
});

test('el pie aparece también en las páginas de error', async () => {
    const res = await request(app).get('/ruta-que-no-existe');
    assert.equal(res.status, 404);
    assert.match(res.text, /<footer class="footer-sitio">/);
});
