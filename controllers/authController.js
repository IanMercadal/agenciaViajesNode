import { ValidationError, UniqueConstraintError } from 'sequelize';
import { Usuario } from '../models/Usuario.js';
import { cifrarPassword, comprobarPassword } from '../utils/password.js';
import { nuevoTokenCsrf } from '../middlewares/sesion.js';

export const LIMITES_PASSWORD = { min: 8, max: 72 };

// Hash con formato válido que nunca coincide: permite validar el resto del formulario
// sin cifrar una contraseña inválida y comparar en el login aunque el correo no exista
// (así el tiempo de respuesta no revela si la cuenta existe).
const HASH_FICTICIO = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

const texto = valor => String(valor ?? '');

const iniciarSesion = (req, usuario) => {
    req.session.usuarioId = usuario.id;
    nuevoTokenCsrf(req); // token nuevo al cambiar de identidad
};

const formularioRegistro = (res, datos = {}, errores, estado = 200) => {
    res.status(estado).render('registro', { pagina: 'Crear cuenta', errores, ...datos });
};

const formularioLogin = (res, datos = {}, errores, estado = 200) => {
    res.status(estado).render('login', { pagina: 'Iniciar sesión', errores, ...datos });
};

export const paginaRegistro = (req, res) => formularioRegistro(res);

export const registrar = async (req, res) => {
    const datos = { nombre: texto(req.body?.nombre), email: texto(req.body?.email) };
    const password = texto(req.body?.password);
    const errores = [];

    const passwordValida = password.length >= LIMITES_PASSWORD.min && password.length <= LIMITES_PASSWORD.max;
    if (!passwordValida) {
        errores.push({ mensaje: `La contraseña debe tener entre ${LIMITES_PASSWORD.min} y ${LIMITES_PASSWORD.max} caracteres` });
    }

    // El rol nunca se toma del formulario: toda cuenta nueva es de cliente
    const usuario = Usuario.build({ ...datos, password_hash: HASH_FICTICIO, rol: 'cliente' });
    try {
        await usuario.validate();
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        errores.push(...error.errors.map(e => ({ mensaje: e.message })));
    }

    if (errores.length > 0) {
        return formularioRegistro(res, datos, errores);
    }

    usuario.password_hash = await cifrarPassword(password);
    try {
        await usuario.save();
    } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error;
        return formularioRegistro(res, datos, [{ mensaje: 'Ya existe una cuenta con ese correo' }]);
    }

    iniciarSesion(req, usuario);
    res.redirect('/');
};

export const paginaLogin = (req, res) => formularioLogin(res);

export const login = async (req, res) => {
    const email = texto(req.body?.email).trim().toLowerCase();
    const password = texto(req.body?.password);

    const usuario = email ? await Usuario.findOne({ where: { email } }) : null;
    const correcta = await comprobarPassword(password, usuario?.password_hash ?? HASH_FICTICIO);

    if (!usuario || !correcta) {
        // Mismo mensaje tanto si el correo no existe como si la contraseña es incorrecta
        return formularioLogin(res, { email }, [{ mensaje: 'Correo o contraseña incorrectos' }], 401);
    }

    iniciarSesion(req, usuario);
    res.redirect(usuario.rol === 'admin' ? '/admin' : '/');
};

export const logout = (req, res) => {
    req.session = null;
    res.redirect('/');
};

// Un usuario con sesión no necesita ver el login ni el registro
export const soloSinSesion = (req, res, next) => {
    if (req.usuario) {
        return res.redirect('/');
    }
    next();
};
