import { ValidationError } from 'sequelize';
import {Testimonial} from '../models/Testimoniales.js';

// Convierte cualquier valor recibido (ausente, número, array...) en texto.
// Las normas (longitudes, formato, recorte de espacios) viven en el modelo.
const normalizar = valor => String(valor ?? '');

const guardarTestimonial = async (req,res) => {

    const datos = {
        nombre: normalizar(req.body?.nombre),
        correo: normalizar(req.body?.correo),
        mensaje: normalizar(req.body?.mensaje)
    };

    const testimonial = Testimonial.build(datos);

    try {
        await testimonial.validate();
    } catch (error) {
        if (!(error instanceof ValidationError)) {
            throw error;
        }

        const errores = error.errors.map(e => ({ mensaje: e.message }));

        // Consultar Testimoniales Existentes
        const testimoniales = await Testimonial.findAll();

        // Mostrar la vista con errores y los valores enviados
        return res.render('testimoniales', {
            pagina: 'Testimoniales',
            errores,
            ...datos,
            testimoniales
        });
    }

    // Almacenar en bd (un error llega al middleware de errores de app.js)
    await testimonial.save();
    res.redirect('/testimoniales');
}

export {
    guardarTestimonial
}
