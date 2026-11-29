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

const tokensIguales = (a, b) =>
    typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Protección CSRF: un token por sesión que todos los formularios POST deben reenviar
// en el campo oculto _csrf. Sin él (o distinto) -> 403.
export const csrf = (req, res, next) => {
    res.locals.csrfToken = req.session.csrfToken ?? nuevoTokenCsrf(req);

    if (req.method === 'POST' && !tokensIguales(req.body?._csrf, req.session.csrfToken)) {
        const error = new Error('Token CSRF ausente o no válido');
        error.status = 403;
        return next(error);
    }
    next();
};
