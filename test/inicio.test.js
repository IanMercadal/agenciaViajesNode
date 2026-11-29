import './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import db from '../config/db.js';

after(async () => {
    await db.close();
});

const texto = s => s.replace(/\s/g, ' ');

test('inicio tiene las tres secciones con su antetítulo, título y enlace', async () => {
    const html = (await request(app).get('/')).text;
    const secciones = [
        ['quiénes somos', 'Sobre nosotros', '/nosotros', 'Conócenos'],
        ['tu próxima aventura', 'Próximos viajes', '/viajes', 'Ver todos los viajes'],
        ['lo que dicen', 'Testimoniales', '/testimoniales', 'Leer más opiniones']
    ];
    for (const [antetitulo, titulo, href, enlace] of secciones) {
        assert.ok(html.includes(`<span class="seccion__antetitulo">${antetitulo}</span><h2 class="seccion__titulo">${titulo}</h2>`), titulo);
        assert.ok(html.includes(`<a class="enlace-seccion" href="${href}">${enlace} →</a>`), enlace);
    }
    assert.match(html, /<ul class="etiquetas"><li>Grupos reducidos<\/li><li>Todo incluido<\/li><li>Guías locales<\/li><\/ul>/);
});

test('el slider y el bloque de descuento no cambian', async () => {
    const html = (await request(app).get('/')).text;
    assert.ok(html.includes('<div class="slider"><h1>Río de Janeiro</h1><em>aventura</em></div>'));
    assert.match(texto(html), /<div class="descuento"><div class="container"><div class="row"><div class="col-md-6"><div class="contenido"><h3>5% de Descuento<\/h3><p class="titulo">Viaje a Canadá<\/p><p class="fecha">[^<]+<\/p><p class="precio">2280 €<\/p><\/div><\/div><\/div><\/div><\/div>/);
});

test('cada tarjeta de viaje muestra precio, fechas, duración y plazas con su icono', async () => {
    const html = texto((await request(app).get('/viajes')).text);
    const tarjeta = html.match(/<article class="card tarjeta-viaje">([\s\S]*?)<\/article>/)[1];

    assert.match(tarjeta, /<span class="tarjeta-viaje__precio" title="Precio"><svg class="icono"[^>]*>[\s\S]*?<\/svg><span class="sr-only">Precio:<\/span>desde 2400 €<\/span>/);
    for (const [titulo, icono] of [['Inicio del viaje', 'icono'], ['Fin del viaje', 'icono'], ['Duración', 'icono'], ['Plazas disponibles', 'icono']]) {
        assert.match(tarjeta, new RegExp(`<li title="${titulo}"><svg class="${icono}"[^>]*aria-hidden="true">`), titulo);
        assert.match(tarjeta, new RegExp(`<span class="sr-only">${titulo}:</span>`), titulo);
    }
    assert.match(tarjeta, /<\/span>11 días<\/li>/, 'duración de Canadá');
    assert.match(tarjeta, /<\/span>12 plazas<\/li>/);
    assert.match(tarjeta, /<p class="tarjeta-viaje__fechas">3 fechas disponibles<\/p>/);
    assert.ok(!tarjeta.includes('Disponibles'));
});

test('las tarjetas usan rutas absolutas y texto alternativo', async () => {
    for (const ruta of ['/', '/viajes']) {
        const html = (await request(app).get(ruta)).text;
        assert.match(html, /<img class="card-img-top" src="\/img\/destinos\/destinos_canada\.jpg" alt="Viaje a Canadá" loading="lazy">/, ruta);
        assert.match(html, /href="\/viajes\/viaje-a-canada">Más información<\/a>/, ruta);
        assert.ok(!html.includes('src="img/destinos'), ruta);
    }
});

test('las tarjetas de testimonio muestran las iniciales y el nombre del autor', async () => {
    // La reseña más reciente del seed sale en el inicio; la más antigua, en la última página de /testimoniales
    for (const [ruta, siglas, nombre] of [['/', 'CR', 'Cristóbal Ramos'], ['/testimoniales?pagina=999', 'LG', 'Laura Gómez']]) {
        const html = (await request(app).get(ruta)).text;
        assert.ok(html.includes(`<footer class="tarjeta-testimonio__autor"><span class="tarjeta-testimonio__iniciales" aria-hidden="true">${siglas}</span><cite>${nombre}</cite></footer>`), ruta);
        assert.ok(!html.includes('blockquote-footer'), ruta);
    }
});

test('los estilos ya no usan la imagen de comillas', async () => {
    const css = (await request(app).get('/css/style.css')).text;
    assert.ok(!css.includes('quote.jpg'));
});
