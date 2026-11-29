import { ValidationError, UniqueConstraintError, ForeignKeyConstraintError } from 'sequelize';
import { Viaje } from '../models/Viaje.js';
import {
    generarSlug, imagenesDisponibles, fechaDesdeFormulario, fechaParaFormulario
} from '../utils/viajes.js';

// Gestión de viajes desde el panel de administración

const AVISOS = {
    creado: 'Viaje creado',
    editado: 'Viaje actualizado',
    eliminado: 'Viaje eliminado'
};

const CAMPOS = ['titulo', 'precio', 'fecha_ida', 'fecha_vuelta', 'imagen', 'descripcion', 'disponibles'];

const texto = valor => String(valor ?? '').trim();

// Valores tal como se escribieron, para repintar el formulario si hay errores
const valoresDelFormulario = body => Object.fromEntries(CAMPOS.map(campo => [campo, texto(body?.[campo])]));

// Datos para el modelo: '' -> null (así sale "Campo obligatorio" en vez de pasar
// como 0) y fechas del formulario interpretadas en UTC. Una fecha escrita pero
// no válida se deja como texto para que el modelo diga "no es una fecha válida".
const datosParaElModelo = valores => {
    const nulo = valor => valor === '' ? null : valor;
    return {
        titulo: nulo(valores.titulo),
        precio: nulo(valores.precio),
        fecha_ida: fechaDesdeFormulario(valores.fecha_ida) ?? nulo(valores.fecha_ida),
        fecha_vuelta: fechaDesdeFormulario(valores.fecha_vuelta) ?? nulo(valores.fecha_vuelta),
        imagen: nulo(valores.imagen),
        descripcion: nulo(valores.descripcion),
        disponibles: nulo(valores.disponibles)
    };
};

// Errores del modelo más las comprobaciones propias del formulario
const erroresDe = async (viaje, { comprobarSlug }) => {
    const errores = [];
    const camposConError = new Set();

    try {
        await viaje.validate();
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        for (const e of error.errors) {
            if (e.path === 'slug') continue; // el slug se deriva del título
            camposConError.add(e.path);
            errores.push({ mensaje: e.message });
        }
    }

    if (comprobarSlug && viaje.titulo && !viaje.slug) {
        errores.push({ mensaje: 'El título debe contener letras o números' });
    }
    if (viaje.imagen && !camposConError.has('imagen') && !imagenesDisponibles().includes(viaje.imagen)) {
        errores.push({ mensaje: 'La imagen elegida no está disponible' });
    }
    return errores;
};

const mostrarFormulario = (res, { pagina, accion, valores, errores }) => {
    res.render('admin/viaje-form', {
        pagina,
        accion,
        valores,
        errores,
        imagenes: imagenesDisponibles()
    });
};

export const listado = async (req, res) => {
    const viajes = await Viaje.findAll({ order: [['fecha_ida', 'ASC']] });
    res.render('admin/viajes', {
        pagina: 'Gestionar viajes',
        viajes,
        aviso: AVISOS[req.query.ok],
        error: req.query.error === 'con-pedidos'
            ? 'No se puede eliminar un viaje que tiene pedidos'
            : null
    });
};

export const formularioNuevo = (req, res) => {
    mostrarFormulario(res, {
        pagina: 'Nuevo viaje',
        accion: '/admin/viajes/nuevo',
        valores: { disponibles: '0' }
    });
};

export const crear = async (req, res) => {
    const valores = valoresDelFormulario(req.body);
    const datos = datosParaElModelo(valores);
    const viaje = Viaje.build({ ...datos, slug: generarSlug(datos.titulo) });

    const errores = await erroresDe(viaje, { comprobarSlug: true });
    const repintar = listaErrores => mostrarFormulario(res, {
        pagina: 'Nuevo viaje', accion: '/admin/viajes/nuevo', valores, errores: listaErrores
    });

    if (errores.length > 0) {
        return repintar(errores);
    }

    try {
        await viaje.save();
    } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error;
        return repintar([{ mensaje: 'Ya existe un viaje con ese título' }]);
    }

    res.redirect('/admin/viajes?ok=creado');
};

// ── Edición y borrado ──

// Sólo ids numéricos; cualquier otro valor o un id inexistente -> null (404)
const buscarViaje = id => /^\d+$/.test(String(id)) ? Viaje.findByPk(Number(id)) : null;

const valoresDeViaje = viaje => ({
    titulo: viaje.titulo,
    precio: String(viaje.precio),
    fecha_ida: fechaParaFormulario(viaje.fecha_ida),
    fecha_vuelta: fechaParaFormulario(viaje.fecha_vuelta),
    imagen: viaje.imagen,
    descripcion: viaje.descripcion,
    disponibles: String(viaje.disponibles)
});

export const formularioEditar = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    mostrarFormulario(res, {
        pagina: 'Editar viaje',
        accion: `/admin/viajes/${viaje.id}/editar`,
        valores: valoresDeViaje(viaje)
    });
};

export const actualizar = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    // El slug no cambia al editar, para no romper los enlaces a la ficha
    const valores = valoresDelFormulario(req.body);
    viaje.set(datosParaElModelo(valores));

    const errores = await erroresDe(viaje, { comprobarSlug: false });
    if (errores.length > 0) {
        return mostrarFormulario(res, {
            pagina: 'Editar viaje',
            accion: `/admin/viajes/${viaje.id}/editar`,
            valores,
            errores
        });
    }

    await viaje.save();
    res.redirect('/admin/viajes?ok=editado');
};

export const eliminar = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    try {
        await viaje.destroy();
    } catch (error) {
        // La BD impide borrar un viaje con pedidos (ON DELETE RESTRICT)
        if (!(error instanceof ForeignKeyConstraintError)) throw error;
        return res.redirect('/admin/viajes?error=con-pedidos');
    }
    res.redirect('/admin/viajes?ok=eliminado');
};
