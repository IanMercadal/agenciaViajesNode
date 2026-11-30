import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Usuario } from '../models/Usuario.js';

// Carga el usuario de la sesión desde la BD en cada petición (así un cambio de rol
// o un usuario borrado se aplica al momento). En la cookie sólo se guarda su id.
export const cargarUsuario = async (req, res, next) => {
    req.usuario = null;
    res.locals.usuario = null;

    const id = req.session?.usuarioId;
    if (id) {
        const usuario = await Usuario.findByPk(id);
        if (usuario) {
            req.usuario = usuario;
            res.locals.usuario = usuario;
        } else {
            delete req.session.usuarioId;
        }
    }
    next();
};

export const nuevoTokenCsrf = req => {
    req.session.csrfToken = randomBytes(32).toString('hex');
    return req.session.csrfToken;
};

// Se comparan los bytes: con caracteres no ASCII, dos textos de igual longitud
// pueden ocupar distinto número de bytes (y timingSafeEqual lanzaría un error)
const tokensIguales = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const [bytesA, bytesB] = [Buffer.from(a), Buffer.from(b)];
    return bytesA.length === bytesB.length && timingSafeEqual(bytesA, bytesB);
};

const csrfNoValido = () => Object.assign(new Error('Token CSRF ausente o no válido'), { status: 403 });

// Rutas que reciben archivos (formularios multipart/form-data). Su cuerpo aún no se
// ha leído en este punto, así que el token se comprueba en la propia ruta, con
// verificarCsrf, después de recibir el archivo en memoria (sin escribirlo en disco).
export const RUTAS_CON_ARCHIVO = [/^\/admin\/viajes\/\d+\/galeria$/];

// Protección CSRF: un token por sesión que todos los formularios POST deben reenviar
// en el campo oculto _csrf. Sin él (o distinto) -> 403.
export const csrf = (req, res, next) => {
    res.locals.csrfToken = req.session.csrfToken ?? nuevoTokenCsrf(req);

    if (req.method !== 'POST') return next();

    // Salvaguarda: un formulario con archivo sólo pasa hacia las rutas que comprueban
    // el token por su cuenta; en cualquier otra ruta se rechaza
    if (req.is('multipart/form-data')) {
        return RUTAS_CON_ARCHIVO.some(ruta => ruta.test(req.path)) ? next() : next(csrfNoValido());
    }

    if (!tokensIguales(req.body?._csrf, req.session.csrfToken)) return next(csrfNoValido());
    next();
};

// Comprobación del token en las rutas de RUTAS_CON_ARCHIVO, después de multer
export const verificarCsrf = (req, res, next) => (
    tokensIguales(req.body?._csrf, req.session.csrfToken) ? next() : next(csrfNoValido())
);
