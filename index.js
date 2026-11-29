import dotenv from 'dotenv';
import app from './app.js';
import db from './config/db.js';

// ─────────────────────────────────────────────
// 1. Cargar variables de entorno ANTES de todo
// ─────────────────────────────────────────────
console.log('🔧 Cargando variables de entorno...');
const envResult = dotenv.config({ path: "variables.env" });

if (envResult.error && envResult.error.code === 'ENOENT') {
    // Sin archivo (p. ej. en Docker): se usan las variables del entorno del proceso
    console.log('ℹ️  No existe variables.env, se usan las variables de entorno del sistema');
} else if (envResult.error) {
    console.error('❌ Error al cargar variables.env:', envResult.error.message);
    process.exit(1);
} else {
    console.log('✅ Variables de entorno cargadas desde variables.env');
}
console.log('   BD_NOMBRE:', process.env.BD_NOMBRE || '(no definida)');
console.log('   BD_HOST  :', process.env.BD_HOST   || '(no definida)');
console.log('   BD_PORT  :', process.env.BD_PORT   || '(no definida)');

// ─────────────────────────────────────────────
// 2. Validar variables de entorno requeridas
// ─────────────────────────────────────────────
const requiredEnvVars = ['BD_NOMBRE', 'BD_USER', 'BD_HOST', 'BD_PORT', 'SESSION_SECRET'];
// BD_PASS es opcional: puede estar vacía si MySQL no tiene contraseña
const optionalEnvVars = ['BD_PASS'];

const missingVars = requiredEnvVars.filter(v => process.env[v] === undefined);
const missingOptional = optionalEnvVars.filter(v => process.env[v] === undefined);

if (missingVars.length > 0 || missingOptional.length > 0) {
    console.error('❌ Faltan variables de entorno:', [...missingVars, ...missingOptional].join(', '));
    process.exit(1);
}

if (!process.env.BD_PASS) {
    console.log('⚠️  BD_PASS está vacía (MySQL sin contraseña). Continuando...');
}

// ─────────────────────────────────────────────
// 3. Conectar la base de datos con logging detallado
// ─────────────────────────────────────────────
console.log('🔌 Conectando a la base de datos...');
db.authenticate()
    .then(() => {
        console.log('✅ Base de datos conectada correctamente');
    })
    .catch((error) => {
        console.error('❌ Error al conectar la base de datos:');
        console.error('   Nombre :', error.name);
        console.error('   Mensaje:', error.message);
        if (error.original) {
            console.error('   Código :', error.original.code);
            console.error('   SQL    :', error.original.sqlMessage || error.original.sql);
        }
        console.error('   Stack  :', error.stack);
        // No cerramos el proceso para que la app siga arrancando
        // y puedas ver el resto de errores en la consola
    });

// ─────────────────────────────────────────────
// 4. Arrancar el servidor (configuración en app.js)
// ─────────────────────────────────────────────
const host = process.env.HOST || '0.0.0.0';
const port = process.env.PORT || 4000;

const server = app.listen(port, host, () => {
    console.log('═══════════════════════════════════════');
    console.log(`✅ Servidor funcionando en http://${host}:${port}`);
    console.log('═══════════════════════════════════════');
});

// ─────────────────────────────────────────────
// 5. Manejo de errores globales
// ─────────────────────────────────────────────
server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.error(`❌ El puerto ${port} ya está en uso`);
        console.error('   Cierra el proceso que lo usa o cambia el PORT en variables.env');
    } else {
        console.error('❌ Error del servidor:', error);
    }
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ Promesa rechazada sin manejar:');
    console.error('   Razón:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('❌ Excepción no capturada:');
    console.error('   Mensaje:', error.message);
    console.error('   Stack  :', error.stack);
    process.exit(1);
});