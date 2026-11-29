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

// Dominio de los correos creados por los tests, para poder limpiarlos
export const DOMINIO_TEST = '@test.local';

// Prefijo de los slugs de viajes creados por los tests
export const PREFIJO_SLUG_TEST = 'test-';

export async function limpiarDatosDeTest(db) {
    // Orden inverso a las claves ajenas: reseñas -> pedidos -> viajes y usuarios
    await db.query(`DELETE t FROM testimoniales t
        JOIN viajes v ON v.id = t.viaje_id
        LEFT JOIN pedidos p ON p.id = t.pedido_id
        LEFT JOIN usuarios u ON u.id = p.usuario_id
        WHERE v.slug LIKE '${PREFIJO_SLUG_TEST}%' OR u.email LIKE '%${DOMINIO_TEST}'`);
    await db.query(`DELETE p FROM pedidos p
        JOIN viajes v ON v.id = p.viaje_id
        JOIN usuarios u ON u.id = p.usuario_id
        WHERE v.slug LIKE '${PREFIJO_SLUG_TEST}%' OR u.email LIKE '%${DOMINIO_TEST}'`);
    await db.query(`DELETE FROM viajes WHERE slug LIKE '${PREFIJO_SLUG_TEST}%'`);
    await db.query(`DELETE FROM usuarios WHERE email LIKE '%${DOMINIO_TEST}'`);
}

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
