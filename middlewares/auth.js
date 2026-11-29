// Control de acceso por rol (el usuario lo carga middlewares/sesion.js)

export const requiereAdmin = (req, res, next) => {
    if (!req.usuario) {
        return res.redirect('/login');
    }
    if (req.usuario.rol !== 'admin') {
        const error = new Error('Acceso restringido a administradores');
        error.status = 403;
        return next(error);
    }
    next();
};
