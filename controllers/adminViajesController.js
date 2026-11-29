import { ValidationError, UniqueConstraintError, ForeignKeyConstraintError, fn, col } from 'sequelize';
import db from '../config/db.js';
import { SOLO_CONFIRMADOS } from '../models/Pedido.js';
import { Viaje, Pedido } from '../models/asociaciones.js';
import {
    generarSlug, imagenesDisponibles, fechaDesdeFormulario, fechaParaFormulario
} from '../utils/viajes.js';

// Gestión de viajes desde el panel de administración

const AVISOS = {
    creado: 'Viaje creado',
    editado: 'Viaje actualizado',
    eliminado: 'Viaje eliminado'
};

// El admin edita la capacidad (plazas totales); las libres (columna disponibles)
// se calculan al guardar restando las ya vendidas, así nunca se pisa una venta.
const CAMPOS = ['titulo', 'precio', 'fecha_ida', 'fecha_vuelta', 'imagen', 'descripcion', 'plazas_totales'];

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
        descripcion: nulo(valores.descripcion)
    };
};

// Plazas ya vendidas de un viaje: sólo pedidos confirmados (dentro de la transacción si se indica)
const plazasVendidas = async (viajeId, transaction) =>
    (await Pedido.sum('plazas', { where: { viaje_id: viajeId, ...SOLO_CONFIRMADOS }, transaction })) ?? 0;

export const textoVendidas = n => n === 1 ? '1 plaza vendida' : `${n} plazas vendidas`;

// Plazas totales escritas -> { totales } o { error }. No pueden ser menos que las vendidas.
const leerTotales = (valor, vendidas) => {
    if (valor === '') return { error: 'Campo obligatorio: las plazas totales' };
    if (!/^\d+$/.test(valor)) return { error: 'Las plazas totales: debe ser un número entero mayor o igual que 0' };
    const totales = Number(valor);
    if (totales < vendidas) {
        return { error: `Ya hay ${textoVendidas(vendidas)}: la capacidad no puede ser menor` };
    }
    return { totales };
};

// Errores del modelo más las comprobaciones propias del formulario
const erroresDe = async (viaje, { comprobarSlug, errorTotales }) => {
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
    if (errorTotales) {
        errores.push({ mensaje: errorTotales });
    }
    return errores;
};

const mostrarFormulario = (res, { pagina, accion, valores, errores, vendidas = 0 }) => {
    res.render('admin/viaje-form', {
        pagina,
        accion,
        valores,
        errores,
        vendidas,
        imagenes: imagenesDisponibles()
    });
};

export const listado = async (req, res) => {
    const [viajes, ventas] = await Promise.all([
        Viaje.findAll({ order: [['fecha_ida', 'ASC']] }),
        // Plazas vendidas por viaje (pedidos confirmados) en una sola consulta
        Pedido.findAll({
            where: SOLO_CONFIRMADOS,
            attributes: ['viaje_id', [fn('SUM', col('plazas')), 'vendidas']],
            group: ['viaje_id'],
            raw: true
        })
    ]);
    const vendidasPorViaje = new Map(ventas.map(v => [v.viaje_id, Number(v.vendidas)]));

    res.render('admin/viajes', {
        pagina: 'Gestionar viajes',
        viajes,
        vendidas: viaje => vendidasPorViaje.get(viaje.id) ?? 0,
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
        valores: { plazas_totales: '0' }
    });
};

export const crear = async (req, res) => {
    const valores = valoresDelFormulario(req.body);
    const datos = datosParaElModelo(valores);
    // Un viaje nuevo no tiene pedidos: todas sus plazas están libres
    const { totales, error: errorTotales } = leerTotales(valores.plazas_totales, 0);
    const viaje = Viaje.build({ ...datos, disponibles: totales ?? 0, slug: generarSlug(datos.titulo) });

    const errores = await erroresDe(viaje, { comprobarSlug: true, errorTotales });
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
const idValido = id => /^\d+$/.test(String(id));
const buscarViaje = id => idValido(id) ? Viaje.findByPk(Number(id)) : null;

const valoresDeViaje = (viaje, vendidas) => ({
    titulo: viaje.titulo,
    precio: String(viaje.precio),
    fecha_ida: fechaParaFormulario(viaje.fecha_ida),
    fecha_vuelta: fechaParaFormulario(viaje.fecha_vuelta),
    imagen: viaje.imagen,
    descripcion: viaje.descripcion,
    plazas_totales: String(viaje.disponibles + vendidas)
});

export const formularioEditar = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    const vendidas = await plazasVendidas(viaje.id);
    mostrarFormulario(res, {
        pagina: 'Editar viaje',
        accion: `/admin/viajes/${viaje.id}/editar`,
        valores: valoresDeViaje(viaje, vendidas),
        vendidas
    });
};

// Guardar la edición. Todo ocurre en una transacción con el viaje bloqueado
// (SELECT ... FOR UPDATE), igual que en las reservas: las plazas vendidas se
// cuentan en ese momento y las libres quedan como totales - vendidas. Así un
// formulario abierto antes de una reserva no devuelve las plazas ya vendidas.
export const actualizar = async (req, res, next) => {
    if (!idValido(req.params.id)) return next();
    const valores = valoresDelFormulario(req.body);

    const resultado = await db.transaction(async transaction => {
        const viaje = await Viaje.findByPk(Number(req.params.id), { lock: transaction.LOCK.UPDATE, transaction });
        if (!viaje) return null;

        const vendidas = await plazasVendidas(viaje.id, transaction);
        const { totales, error: errorTotales } = leerTotales(valores.plazas_totales, vendidas);

        // El slug no cambia al editar, para no romper los enlaces a la ficha
        viaje.set(datosParaElModelo(valores));
        if (totales !== undefined) viaje.disponibles = totales - vendidas;

        const errores = await erroresDe(viaje, { comprobarSlug: false, errorTotales });
        if (errores.length === 0) await viaje.save({ transaction });
        return { viaje, vendidas, errores };
    });

    if (!resultado) return next();
    const { viaje, vendidas, errores } = resultado;
    if (errores.length > 0) {
        return mostrarFormulario(res, {
            pagina: 'Editar viaje',
            accion: `/admin/viajes/${viaje.id}/editar`,
            valores,
            errores,
            vendidas
        });
    }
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
