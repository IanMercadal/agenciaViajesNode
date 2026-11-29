import {Testimonial} from '../models/Testimoniales.js';

// Límites alineados con las columnas de la tabla testimoniales (VARCHAR 255)
export const LIMITES = {
    nombre: { min: 2, max: 60 },
    correo: { max: 254 },
    mensaje: { min: 10, max: 255 }
};

const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Convierte cualquier valor recibido (ausente, número, array...) en texto limpio
const normalizar = valor => String(valor ?? '').trim();

const validarTestimonial = ({ nombre, correo, mensaje }) => {
    const errores = [];

    if (nombre === '') {
        errores.push({mensaje: 'El nombre está vacío'});
    } else if (nombre.length < LIMITES.nombre.min || nombre.length > LIMITES.nombre.max) {
        errores.push({mensaje: `El nombre debe tener entre ${LIMITES.nombre.min} y ${LIMITES.nombre.max} caracteres`});
    }

    if (correo === '') {
        errores.push({mensaje: 'El correo está vacío'});
    } else if (correo.length > LIMITES.correo.max || !FORMATO_CORREO.test(correo)) {
        errores.push({mensaje: 'El correo no es válido'});
    }

    if (mensaje === '') {
        errores.push({mensaje: 'El mensaje está vacío'});
    } else if (mensaje.length < LIMITES.mensaje.min || mensaje.length > LIMITES.mensaje.max) {
        errores.push({mensaje: `El mensaje debe tener entre ${LIMITES.mensaje.min} y ${LIMITES.mensaje.max} caracteres`});
    }

    return errores;
};

const guardarTestimonial = async (req,res) => {

    const datos = {
        nombre: normalizar(req.body?.nombre),
        correo: normalizar(req.body?.correo),
        mensaje: normalizar(req.body?.mensaje)
    };

    const errores = validarTestimonial(datos);

    if(errores.length > 0) {

        // Consultar Testimoniales Existentes
        const testimoniales = await Testimonial.findAll();

        // Mostrar la vista con errores y los valores enviados
        res.render('testimoniales', {
            pagina: 'Testimoniales',
            errores,
            ...datos,
            testimoniales
        })
    } else{
        // Almacenar en bd (un error llega al middleware de errores de app.js)
        await Testimonial.create(datos);
        res.redirect('/testimoniales');
    }
}

export {
    guardarTestimonial
}
