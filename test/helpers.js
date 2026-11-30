import os from 'node:os';
import path from 'node:path';

// Configuración común de los tests.
// Debe importarse ANTES que la app: fija las variables de la BD antes de que
// config/db.js cree la conexión (dotenv no sobrescribe variables ya definidas).
// Por defecto apunta al MySQL de Docker (docker compose up -d db).
process.env.NODE_ENV ??= 'test';
process.env.BD_NOMBRE ??= 'agencia_viajes';
process.env.BD_USER ??= 'agencia';
process.env.BD_PASS ??= 'agencia';
process.env.BD_HOST ??= '127.0.0.1';
process.env.BD_PORT ??= '3307';
process.env.SESSION_SECRET ??= 'clave-de-ejemplo-para-tests';
// Las imágenes subidas en los tests van a una carpeta temporal (se borra al terminar)
process.env.CARPETA_SUBIDAS ??= path.join(os.tmpdir(), 'agencia-viajes-subidas-test');

// Dominio de los correos creados por los tests, para poder limpiarlos
export const DOMINIO_TEST = '@test.local';

// Prefijo de los slugs de viajes creados por los tests
export const PREFIJO_SLUG_TEST = 'test-';

export async function limpiarDatosDeTest(db) {
    // Orden inverso a las claves ajenas: reseñas -> pedidos -> salidas -> viajes y usuarios
    await db.query(`DELETE t FROM testimoniales t
        JOIN viajes v ON v.id = t.viaje_id
        LEFT JOIN usuarios u ON u.id = t.usuario_id
        WHERE v.slug LIKE '${PREFIJO_SLUG_TEST}%' OR u.email LIKE '%${DOMINIO_TEST}'`);
    await db.query(`DELETE p FROM pedidos p
        JOIN salidas s ON s.id = p.salida_id
        JOIN viajes v ON v.id = s.viaje_id
        JOIN usuarios u ON u.id = p.usuario_id
        WHERE v.slug LIKE '${PREFIJO_SLUG_TEST}%' OR u.email LIKE '%${DOMINIO_TEST}'`);
    await db.query(`DELETE s FROM salidas s
        JOIN viajes v ON v.id = s.viaje_id
        WHERE v.slug LIKE '${PREFIJO_SLUG_TEST}%'`);
    await db.query(`DELETE FROM viajes WHERE slug LIKE '${PREFIJO_SLUG_TEST}%'`);
    await db.query(`DELETE FROM usuarios WHERE email LIKE '%${DOMINIO_TEST}'`);
}

// Viaje de prueba con una salida. Devuelve la salida, con su viaje en `.viaje`
// y el slug del viaje en `.slug` (para las URL de la ficha).
// El slug debe empezar por PREFIJO_SLUG_TEST para que se limpie al terminar.
export async function crearSalidaDePrueba({
    titulo, slug, precio = 1000, disponibles = 10,
    fecha_ida = new Date('2035-03-01T09:00:00Z'), fecha_vuelta,
    imagen = 'destinos_roma.jpg', descripcion = 'Viaje de prueba con una salida.'
}) {
    const { Viaje, Salida } = await import('../models/asociaciones.js');
    const viaje = await Viaje.create({ titulo, slug, imagen, descripcion });
    const salida = await Salida.create({
        viaje_id: viaje.id,
        fecha_ida,
        fecha_vuelta: fecha_vuelta ?? new Date(new Date(fecha_ida).getTime() + 5 * 86_400_000),
        precio,
        disponibles
    });
    salida.viaje = viaje;
    salida.slug = viaje.slug;
    return salida;
}

// Fechas relativas a hoy para salidas de prueba (días; negativo = en el pasado)
export const dentroDe = dias => new Date(Date.now() + dias * 86_400_000);

// Agente de supertest con la cookie de sesión y el token CSRF de un formulario.
// Uso: const { agente, token } = await agenteConCsrf(app);
//      await agente.post('/ruta').type('form').send({ ...datos, _csrf: token });
export async function agenteConCsrf(app, rutaFormulario = '/login') {
    const { default: request } = await import('supertest');
    const agente = request.agent(app);
    const res = await agente.get(rutaFormulario);
    const token = res.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
    if (!token) {
        throw new Error(`No se encontró el token CSRF en ${rutaFormulario}`);
    }
    return { agente, token };
}

// Agente con sesión iniciada como el usuario indicado (y el token CSRF ya renovado)
export async function agenteConSesion(app, email, password = 'demo1234') {
    const { agente, token } = await agenteConCsrf(app, '/login');
    const res = await agente.post('/login').type('form').send({ email, password, _csrf: token });
    if (res.status !== 302) {
        throw new Error(`No se pudo iniciar sesión como ${email} (estado ${res.status})`);
    }
    const pagina = await agente.get('/testimoniales');
    const tokenNuevo = pagina.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
    return { agente, token: tokenNuevo };
}
