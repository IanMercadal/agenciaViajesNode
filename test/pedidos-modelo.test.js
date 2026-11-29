import { limpiarDatosDeTest, PREFIJO_SLUG_TEST } from './helpers.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, ForeignKeyConstraintError, DatabaseError } from 'sequelize';
import db from '../config/db.js';
import { Viaje, Salida, Usuario, Pedido } from '../models/asociaciones.js';
import { haEmpezado, haTerminado, dentroDePlazo, limiteCancelacion } from '../utils/formato.js';

after(async () => {
    await limpiarDatosDeTest(db);
    await db.close();
});

const errores = async instancia => {
    try {
        await instancia.validate();
        return [];
    } catch (error) {
        assert.ok(error instanceof ValidationError);
        return error.errors.map(e => e.message);
    }
};

const pedidoValido = () => ({ usuario_id: 1, salida_id: 1, plazas: 2, precio_unitario: 1000.5, total: 2001 });

test('un pedido válido no tiene errores', async () => {
    assert.deepEqual(await errores(Pedido.build(pedidoValido())), []);
});

test('el modelo rechaza plazas fuera de 1 a 10 y totales incoherentes', async () => {
    const casos = [
        [{ plazas: 0, total: 0 }, /plazas debe estar entre 1 y 5/],
        [{ plazas: 6, total: 6003 }, /plazas debe estar entre 1 y 5/],
        [{ plazas: 1.5, total: 1500.75 }, /plazas debe estar entre 1 y 5/],
        [{ total: 2000 }, /El total no coincide/],
        [{ precio_unitario: -1, total: -2 }, /El precio debe ser un importe/],
        [{ salida_id: null }, /Campo obligatorio: la salida/]
    ];
    for (const [cambio, esperado] of casos) {
        const mensajes = await errores(Pedido.build({ ...pedidoValido(), ...cambio }));
        assert.ok(mensajes.some(m => esperado.test(m)), `${JSON.stringify(cambio)} -> ${mensajes.join(' | ')}`);
    }
});

test('los pedidos de ejemplo pertenecen al cliente de demostración', async () => {
    const pedidos = await Pedido.findAll({
        include: [
            { model: Salida, as: 'salida', include: [{ model: Viaje, as: 'viaje' }] },
            { model: Usuario, as: 'usuario' }
        ],
        order: [['creado_en', 'ASC']]
    });
    const deEjemplo = pedidos.filter(p => !p.salida.viaje.slug.startsWith(PREFIJO_SLUG_TEST));
    assert.deepEqual(deEjemplo.map(p => [p.usuario.email, p.salida.viaje.slug, p.plazas, p.total]), [
        ['cliente@agencia.test', 'viaje-a-grecia', 1, 1850],
        ['cliente@agencia.test', 'viaje-a-canada', 2, 4800],
        ['cliente@agencia.test', 'viaje-a-roma', 1, 2150]
    ]);
    // El de Grecia es de una salida ya terminada (para poder reseñar); los otros, de salidas futuras
    const [grecia, canada, roma] = deEjemplo;
    assert.equal(haTerminado(grecia.salida), true);
    assert.equal(haEmpezado(canada.salida), false);
    assert.equal(haEmpezado(roma.salida), false);
});

test('la base de datos rechaza pedidos incoherentes aunque se salten el modelo', async () => {
    const insertar = (plazas, precio, total) => db.query(
        `INSERT INTO pedidos (usuario_id, salida_id, plazas, precio_unitario, total)
         SELECT u.id, s.id, ${plazas}, ${precio}, ${total} FROM usuarios u, salidas s
         WHERE u.email = 'cliente@agencia.test' ORDER BY s.id LIMIT 1`
    );
    await assert.rejects(insertar(11, 10, 110), DatabaseError, 'plazas > 10');
    await assert.rejects(insertar(2, 10, 25), DatabaseError, 'total incoherente');
});

test('no se puede borrar una salida que tiene pedidos', async () => {
    const salida = await Salida.findOne({
        include: [{ model: Viaje, as: 'viaje', where: { slug: 'viaje-a-canada' } }],
        order: [['fecha_ida', 'ASC']]
    });
    await assert.rejects(salida.destroy(), ForeignKeyConstraintError);
    assert.ok(await Salida.findByPk(salida.id));
});

test('haEmpezado compara la fecha de inicio con el momento actual', () => {
    const ahora = new Date('2027-01-10T12:00:00Z');
    assert.equal(haEmpezado({ fecha_ida: '2027-01-10T11:59:00Z' }, ahora), true);
    assert.equal(haEmpezado({ fecha_ida: '2027-01-10T12:00:00Z' }, ahora), true);
    assert.equal(haEmpezado({ fecha_ida: '2027-01-11T00:00:00Z' }, ahora), false);
});

test('dentroDePlazo permite cancelar hasta 7 días antes de la ida, inclusive', () => {
    const salida = { fecha_ida: '2027-01-20T09:00:00Z' };
    assert.equal(limiteCancelacion(salida).toISOString(), '2027-01-13T09:00:00.000Z');
    assert.equal(dentroDePlazo(salida, new Date('2027-01-12T09:00:00Z')), true, '8 días antes');
    assert.equal(dentroDePlazo(salida, new Date('2027-01-13T09:00:00Z')), true, '7 días justos');
    assert.equal(dentroDePlazo(salida, new Date('2027-01-13T09:00:01Z')), false, 'un instante después');
    assert.equal(dentroDePlazo(salida, new Date('2027-01-21T09:00:00Z')), false, 'ya ha empezado');
});

test('haTerminado compara la fecha de vuelta con el momento actual', () => {
    const ahora = new Date('2027-01-10T12:00:00Z');
    assert.equal(haTerminado({ fecha_vuelta: '2027-01-10T11:59:00Z' }, ahora), true);
    assert.equal(haTerminado({ fecha_vuelta: '2027-01-10T12:00:00Z' }, ahora), true);
    assert.equal(haTerminado({ fecha_vuelta: '2027-01-12T00:00:00Z' }, ahora), false);
});
