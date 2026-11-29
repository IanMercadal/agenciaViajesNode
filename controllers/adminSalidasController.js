import { ValidationError, ForeignKeyConstraintError, fn, col } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Salida, Pedido } from '../models/asociaciones.js';
import { SOLO_CONFIRMADOS } from '../models/Pedido.js';
import { fechaDesdeFormulario, fechaParaFormulario } from '../utils/viajes.js';
import { buscarViaje } from './adminViajesController.js';

// Salidas (fechas) de un viaje desde el panel de administración.
// El admin edita la capacidad (plazas totales); las libres (columna disponibles)
// se calculan al guardar restando las ya vendidas, así nunca se pisa una venta.

const AVISOS = {
    'viaje-creado': 'Viaje creado: programa ahora sus salidas',
    creada: 'Salida creada',
    editada: 'Salida actualizada',
    eliminada: 'Salida eliminada'
};

const ERRORES = {
    'con-pedidos': 'No se puede eliminar una salida que tiene pedidos'
};

const CAMPOS = ['fecha_ida', 'fecha_vuelta', 'precio', 'plazas_totales'];

const texto = valor => String(valor ?? '').trim();
const esId = valor => /^\d+$/.test(String(valor ?? ''));

const valoresDelFormulario = body => Object.fromEntries(CAMPOS.map(campo => [campo, texto(body?.[campo])]));

// Fechas del formulario interpretadas en UTC; '' -> null ("Campo obligatorio") y
// una fecha escrita pero no válida se deja como texto para que el modelo lo diga
const fechaParaElModelo = valor => fechaDesdeFormulario(valor) ?? (valor === '' ? null : valor);

// Plazas vendidas de una salida: sólo pedidos confirmados (dentro de la transacción si se indica)
const plazasVendidas = async (salidaId, transaction) =>
    (await Pedido.sum('plazas', { where: { salida_id: salidaId, ...SOLO_CONFIRMADOS }, transaction })) ?? 0;

const textoVendidas = n => n === 1 ? '1 plaza vendida' : `${n} plazas vendidas`;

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

// Errores del modelo más el de las plazas totales (y el de fechas bloqueadas)
const erroresDe = async (salida, extras) => {
    const errores = [];
    try {
        await salida.validate();
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        errores.push(...error.errors.map(e => ({ mensaje: e.message })));
    }
    for (const mensaje of extras) {
        if (mensaje) errores.push({ mensaje });
    }
    return errores;
};

const mostrarFormulario = (res, { pagina, accion, viaje, valores, errores, vendidas = 0 }) => {
    res.render('admin/salida-form', {
        pagina, accion, viaje, valores, errores, vendidas, fechasBloqueadas: vendidas > 0
    });
};

const valoresDeSalida = (salida, vendidas) => ({
    fecha_ida: fechaParaFormulario(salida.fecha_ida),
    fecha_vuelta: fechaParaFormulario(salida.fecha_vuelta),
    precio: String(salida.precio),
    plazas_totales: String(salida.disponibles + vendidas)
});

// GET /admin/viajes/:id/salidas: todas las salidas del viaje (también las pasadas)
export const listadoSalidas = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    const [salidas, ventas] = await Promise.all([
        Salida.findAll({ where: { viaje_id: viaje.id }, order: [['fecha_ida', 'ASC'], ['id', 'ASC']] }),
        Pedido.findAll({
            where: SOLO_CONFIRMADOS,
            attributes: ['salida_id', [fn('SUM', col('plazas')), 'vendidas']],
            include: [{ model: Salida, as: 'salida', attributes: [], where: { viaje_id: viaje.id } }],
            group: ['salida_id'],
            raw: true
        })
    ]);
    const vendidasPorSalida = new Map(ventas.map(v => [v.salida_id, Number(v.vendidas)]));

    res.render('admin/salidas', {
        pagina: `Salidas de ${viaje.titulo}`,
        viaje,
        salidas,
        vendidas: salida => vendidasPorSalida.get(salida.id) ?? 0,
        aviso: AVISOS[req.query.ok] ?? null,
        error: ERRORES[req.query.error] ?? null
    });
};

export const formularioNuevaSalida = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();
    mostrarFormulario(res, {
        pagina: 'Nueva salida',
        accion: `/admin/viajes/${viaje.id}/salidas/nueva`,
        viaje,
        valores: { plazas_totales: '0' }
    });
};

export const crearSalida = async (req, res, next) => {
    const viaje = await buscarViaje(req.params.id);
    if (!viaje) return next();

    const valores = valoresDelFormulario(req.body);
    // Una salida nueva no tiene pedidos: todas sus plazas están libres
    const { totales, error: errorTotales } = leerTotales(valores.plazas_totales, 0);
    const salida = Salida.build({
        viaje_id: viaje.id,
        fecha_ida: fechaParaElModelo(valores.fecha_ida),
        fecha_vuelta: fechaParaElModelo(valores.fecha_vuelta),
        precio: valores.precio === '' ? null : valores.precio,
        disponibles: totales ?? 0
    });

    const errores = await erroresDe(salida, [errorTotales]);
    if (errores.length > 0) {
        return mostrarFormulario(res, {
            pagina: 'Nueva salida', accion: `/admin/viajes/${viaje.id}/salidas/nueva`, viaje, valores, errores
        });
    }

    await salida.save();
    res.redirect(`/admin/viajes/${viaje.id}/salidas?ok=creada`);
};

// ── Edición y borrado (/admin/salidas/:id) ──

const buscarSalida = id => esId(id)
    ? Salida.findByPk(Number(id), { include: [{ model: Viaje, as: 'viaje' }] })
    : null;

export const formularioEditarSalida = async (req, res, next) => {
    const salida = await buscarSalida(req.params.id);
    if (!salida) return next();

    const vendidas = await plazasVendidas(salida.id);
    mostrarFormulario(res, {
        pagina: 'Editar salida',
        accion: `/admin/salidas/${salida.id}/editar`,
        viaje: salida.viaje,
        valores: valoresDeSalida(salida, vendidas),
        vendidas
    });
};

const mismaFecha = (a, b) => a instanceof Date && new Date(b).getTime() === a.getTime();

// Guardar la edición. Todo ocurre en una transacción con la salida bloqueada
// (SELECT ... FOR UPDATE), igual que en las reservas: las plazas vendidas se
// cuentan en ese momento y las libres quedan como totales - vendidas. Así un
// formulario abierto antes de una reserva no devuelve las plazas ya vendidas.
// Con reservas confirmadas, las fechas no cambian (el precio sí: cada pedido
// guarda el suyo).
export const actualizarSalida = async (req, res, next) => {
    if (!esId(req.params.id)) return next();
    const valores = valoresDelFormulario(req.body);

    const resultado = await db.transaction(async transaction => {
        const salida = await Salida.findByPk(Number(req.params.id), { lock: transaction.LOCK.UPDATE, transaction });
        if (!salida) return null;

        const vendidas = await plazasVendidas(salida.id, transaction);
        const { totales, error: errorTotales } = leerTotales(valores.plazas_totales, vendidas);

        const fechaIda = fechaParaElModelo(valores.fecha_ida);
        const fechaVuelta = fechaParaElModelo(valores.fecha_vuelta);
        const cambianFechas = !mismaFecha(fechaIda, salida.fecha_ida) || !mismaFecha(fechaVuelta, salida.fecha_vuelta);
        const errorFechas = vendidas > 0 && cambianFechas
            ? 'No se pueden cambiar las fechas de una salida con reservas: crea una salida nueva'
            : null;

        salida.set({
            precio: valores.precio === '' ? null : valores.precio,
            ...(errorFechas ? {} : { fecha_ida: fechaIda, fecha_vuelta: fechaVuelta })
        });
        if (totales !== undefined) salida.disponibles = totales - vendidas;

        const errores = await erroresDe(salida, [errorFechas, errorTotales]);
        if (errores.length === 0) await salida.save({ transaction });
        return { salida, vendidas, errores };
    });

    if (!resultado) return next();
    const { salida, vendidas, errores } = resultado;
    if (errores.length > 0) {
        return mostrarFormulario(res, {
            pagina: 'Editar salida',
            accion: `/admin/salidas/${salida.id}/editar`,
            viaje: await Viaje.findByPk(salida.viaje_id),
            valores,
            errores,
            vendidas
        });
    }
    res.redirect(`/admin/viajes/${salida.viaje_id}/salidas?ok=editada`);
};

export const eliminarSalida = async (req, res, next) => {
    const salida = await buscarSalida(req.params.id);
    if (!salida) return next();

    try {
        await salida.destroy();
    } catch (error) {
        // La BD impide borrar una salida con pedidos (ON DELETE RESTRICT), aunque estén cancelados
        if (!(error instanceof ForeignKeyConstraintError)) throw error;
        return res.redirect(`/admin/viajes/${salida.viaje_id}/salidas?error=con-pedidos`);
    }
    res.redirect(`/admin/viajes/${salida.viaje_id}/salidas?ok=eliminada`);
};
