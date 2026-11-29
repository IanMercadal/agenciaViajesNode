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

// Dominio de los correos creados por los tests, para poder limpiarlos
export const DOMINIO_TEST = '@test.local';

export async function limpiarDatosDeTest(db) {
    await db.query(`DELETE FROM testimoniales WHERE correo LIKE '%${DOMINIO_TEST}'`);
}
