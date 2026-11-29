// Relaciones entre modelos. Se importa una sola vez desde app.js para que
// existan antes de cualquier consulta con `include`.
import { Viaje } from './Viaje.js';
import { Usuario } from './Usuario.js';
import { Pedido } from './Pedido.js';
import { Testimonial } from './Testimoniales.js';

Pedido.belongsTo(Viaje, { foreignKey: 'viaje_id', as: 'viaje' });
Pedido.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'usuario' });
Viaje.hasMany(Pedido, { foreignKey: 'viaje_id', as: 'pedidos' });
Usuario.hasMany(Pedido, { foreignKey: 'usuario_id', as: 'pedidos' });

// Reseñas: de un viaje y, si las escribió un cliente, de uno de sus pedidos
Testimonial.belongsTo(Viaje, { foreignKey: 'viaje_id', as: 'viaje' });
Testimonial.belongsTo(Pedido, { foreignKey: 'pedido_id', as: 'pedido' });
Viaje.hasMany(Testimonial, { foreignKey: 'viaje_id', as: 'resenas' });
Pedido.hasOne(Testimonial, { foreignKey: 'pedido_id', as: 'resena' });

export { Viaje, Usuario, Pedido, Testimonial };
