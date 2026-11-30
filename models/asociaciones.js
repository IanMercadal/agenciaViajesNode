// Relaciones entre modelos. Se importa una sola vez desde app.js para que
// existan antes de cualquier consulta con `include`.
import { Viaje } from './Viaje.js';
import { Salida } from './Salida.js';
import { Usuario } from './Usuario.js';
import { Pedido } from './Pedido.js';
import { Testimonial } from './Testimoniales.js';
import { ViajeImagen } from './ViajeImagen.js';

// Un viaje (el producto) tiene varias salidas (fechas); cada pedido es de una salida
Viaje.hasMany(Salida, { foreignKey: 'viaje_id', as: 'salidas' });
Salida.belongsTo(Viaje, { foreignKey: 'viaje_id', as: 'viaje' });
Salida.hasMany(Pedido, { foreignKey: 'salida_id', as: 'pedidos' });
Pedido.belongsTo(Salida, { foreignKey: 'salida_id', as: 'salida' });
Pedido.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'usuario' });
Usuario.hasMany(Pedido, { foreignKey: 'usuario_id', as: 'pedidos' });

// Reseñas: del viaje (no de una salida) y, si las escribió un cliente, de ese cliente
Testimonial.belongsTo(Viaje, { foreignKey: 'viaje_id', as: 'viaje' });
Testimonial.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'usuario' });
Viaje.hasMany(Testimonial, { foreignKey: 'viaje_id', as: 'resenas' });
Usuario.hasMany(Testimonial, { foreignKey: 'usuario_id', as: 'resenas' });

// Galería: imágenes secundarias del viaje, en su orden (la principal es viajes.imagen)
Viaje.hasMany(ViajeImagen, { foreignKey: 'viaje_id', as: 'imagenes' });
ViajeImagen.belongsTo(Viaje, { foreignKey: 'viaje_id', as: 'viaje' });

export { Viaje, Salida, Usuario, Pedido, Testimonial, ViajeImagen };
