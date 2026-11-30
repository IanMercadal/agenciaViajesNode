import { ValidationError, UniqueConstraintError, ForeignKeyConstraintError } from 'sequelize';
import { Viaje, Salida } from '../models/asociaciones.js';
import { SALIDA_FUTURA } from '../servicios/catalogo.js';
import { generarSlug, imagenesDisponibles } from '../utils/viajes.js';
import { rutasSubidasDe, borrarArchivos } from '../servicios/galeria.js';

// Gestión de viajes (el producto) desde el panel de administración.
// Sus fechas, precios y plazas se gestionan en sus salidas (adminSalidasController).

const AVISOS = {
    creado: 'Viaje creado',
    editado: 'Viaje actualizado',
    eliminado: 'Viaje eliminado'
};

const CAMPOS = ['titulo', 'imagen', 'descripcion'];

const texto = valor => String(valor ?? '').trim();

// Valores tal como se escribieron, para repintar el formulario si hay errores
const valoresDelFormulario = body => Object.fromEntries(CAMPOS.map(campo => [campo, texto(body?.[campo])]));

// Datos para el modelo: '' -> null (así sale "Campo obligatorio")
const datosParaElModelo = valores => Object.fromEntries(
    CAMPOS.map(campo => [campo, valores[campo] === '' ? null : valores[campo]])
);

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

const ERRORES_LISTADO = {
    'con-salidas': 'No se puede eliminar un viaje que tiene salidas: borra antes sus salidas sin pedidos'
};

export const listado = async (req, res) => {
    const viajes = await Viaje.findAll({
        include: [{ model: Salida, as: 'salidas', where: SALIDA_FUTURA(), required: false }],
        order: [['titulo', 'ASC'], [{ model: Salida, as: 'salidas' }, 'fecha_ida', 'ASC']]
    });
    res.render('admin/viajes', {
        pagina: 'Gestionar viajes',
        viajes,
        aviso: AVISOS[req.query.ok],
        error: ERRORES_LISTADO[req.query.error] ?? null
    });
};

export const formularioNuevo = (req, res) => {
    mostrarFormulario(res, {
        pagina: 'Nuevo viaje',
        accion: '/admin/viajes/nuevo',
        valores: {}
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

    // Un viaje recién creado no tiene fechas: se va directo a programar sus salidas
    res.redirect(`/admin/viajes/${viaje.id}/salidas?ok=viaje-creado`);
};

// ── Edición y borrado ──

// Sólo ids numéricos; cualquier otro valor o un id inexistente -> null (404)
export const buscarViaje = id => /^\d+$/.test(String(id)) ? Viaje.findByPk(Number(id)) : null;

const valoresDeViaje = viaje => ({
    titulo: viaje.titulo,
    imagen: viaje.imagen,
    descripcion: viaje.descripcion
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

    // Su galería se borra en cascada en la BD; los archivos subidos, después
    const subidas = await rutasSubidasDe(viaje.id);
    try {
        await viaje.destroy();
    } catch (error) {
        // La BD impide borrar un viaje con salidas (ON DELETE RESTRICT)
        if (!(error instanceof ForeignKeyConstraintError)) throw error;
        return res.redirect('/admin/viajes?error=con-salidas');
    }
    await borrarArchivos(subidas);
    res.redirect('/admin/viajes?ok=eliminado');
};
