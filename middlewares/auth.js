// Control de acceso por rol (el usuario lo carga middlewares/sesion.js)

const prohibido = mensaje => Object.assign(new Error(mensaje), { status: 403 });

// Reservas y "Mis pedidos": sólo clientes (sin sesión -> login; otro rol -> 403)
export const requiereCliente = (req, res, next) => {
    if (!req.usuario) {
        return res.redirect('/login');
    }
    if (req.usuario.rol !== 'cliente') {
        return next(prohibido('Acceso restringido a clientes'));
    }
    next();
};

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
