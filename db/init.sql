-- 0. Codificación de la conexión (tildes y eñes de los datos de ejemplo)
SET NAMES utf8mb4;

-- 1. Crear Base de Datos
CREATE DATABASE IF NOT EXISTS agencia_viajes 
CHARACTER SET utf8mb4 
COLLATE utf8mb4_unicode_ci;

-- 2. Seleccionar la Base de Datos
USE agencia_viajes;

-- 3. Borrar las tablas si existen: el script deja la BD en su estado inicial
--    (en orden inverso a sus claves ajenas: testimoniales -> pedidos -> viajes/usuarios)
DROP TABLE IF EXISTS viaje_imagenes;
DROP TABLE IF EXISTS testimoniales;
DROP TABLE IF EXISTS pedidos;
DROP TABLE IF EXISTS salidas;
DROP TABLE IF EXISTS viajes;
DROP TABLE IF EXISTS usuarios;

-- 4. Crear tabla viajes (el producto: destino, descripción e imagen)
CREATE TABLE viajes (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    titulo        VARCHAR(120)  NOT NULL,
    imagen        VARCHAR(255)  NOT NULL,
    descripcion   TEXT          NOT NULL,
    slug          VARCHAR(120)  NOT NULL,
    UNIQUE KEY ux_viajes_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4b. Crear tabla salidas (cada fecha concreta de un viaje, con su precio y sus
--     plazas libres). Un viaje con salidas no se puede borrar (RESTRICT).
CREATE TABLE salidas (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    viaje_id      INT UNSIGNED  NOT NULL,
    fecha_ida     DATETIME      NOT NULL,
    fecha_vuelta  DATETIME      NOT NULL,
    precio        DECIMAL(10,2) NOT NULL,
    disponibles   INT UNSIGNED  NOT NULL DEFAULT 0,
    KEY ix_salidas_viaje_fecha (viaje_id, fecha_ida),
    KEY ix_salidas_fecha (fecha_ida),
    CONSTRAINT fk_salidas_viaje  FOREIGN KEY (viaje_id) REFERENCES viajes(id) ON DELETE RESTRICT,
    CONSTRAINT ck_salidas_fechas CHECK (fecha_vuelta > fecha_ida),
    CONSTRAINT ck_salidas_precio CHECK (precio >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Crear tabla usuarios (password_hash: scrypt$<sal>$<hash>, ver utils/password.js)
CREATE TABLE usuarios (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre         VARCHAR(60)  NOT NULL,
    email          VARCHAR(254) NOT NULL,
    password_hash  VARCHAR(255) NOT NULL,
    rol            ENUM('cliente', 'admin') NOT NULL DEFAULT 'cliente',
    creado_en      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY ux_usuarios_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Crear tabla pedidos (reservas). Precio y total se guardan en el momento de
--    la compra; una salida o usuario con pedidos no se puede borrar (RESTRICT).
--    Un pedido cancelado se conserva (estado + fecha); sus plazas ya no cuentan.
CREATE TABLE pedidos (
    id               INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
    usuario_id       INT UNSIGNED     NOT NULL,
    salida_id        INT UNSIGNED     NOT NULL,
    plazas           TINYINT UNSIGNED NOT NULL,
    precio_unitario  DECIMAL(10,2)    NOT NULL,
    total            DECIMAL(10,2)    NOT NULL,
    creado_en        DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado           ENUM('confirmado', 'cancelado') NOT NULL DEFAULT 'confirmado',
    cancelado_en     DATETIME         NULL,
    KEY ix_pedidos_usuario (usuario_id, creado_en),
    KEY ix_pedidos_salida (salida_id, estado),
    CONSTRAINT fk_pedidos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_pedidos_salida  FOREIGN KEY (salida_id)  REFERENCES salidas(id)  ON DELETE RESTRICT,
    CONSTRAINT ck_pedidos_plazas  CHECK (plazas BETWEEN 1 AND 5),
    CONSTRAINT ck_pedidos_precio  CHECK (precio_unitario >= 0),
    CONSTRAINT ck_pedidos_total   CHECK (total = precio_unitario * plazas),
    CONSTRAINT ck_pedidos_cancelacion CHECK ((estado = 'cancelado') = (cancelado_en IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Crear tabla testimoniales (reseñas). Las escritas por un cliente llevan su
--    usuario (una por cliente y viaje; para escribirla debe haber reservado ese
--    viaje); las de demostración no. Borrar un viaje borra sus reseñas.
CREATE TABLE testimoniales (
    id          INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
    viaje_id    INT UNSIGNED     NOT NULL,
    usuario_id  INT UNSIGNED     NULL,
    nombre      VARCHAR(60)      NOT NULL,
    puntuacion  TINYINT UNSIGNED NOT NULL,
    mensaje     VARCHAR(500)     NOT NULL,
    creado_en   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY ux_testimoniales_cliente_viaje (usuario_id, viaje_id),
    KEY ix_testimoniales_viaje (viaje_id, creado_en),
    KEY ix_testimoniales_creado_en (creado_en),
    CONSTRAINT fk_testimoniales_viaje  FOREIGN KEY (viaje_id)  REFERENCES viajes(id)  ON DELETE CASCADE,
    CONSTRAINT fk_testimoniales_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT ck_testimoniales_puntuacion CHECK (puntuacion BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Crear tabla viaje_imagenes (galería: las imágenes secundarias de cada viaje;
--    la principal es viajes.imagen). ruta: 'galeria/…' (de ejemplo, en el repo) o
--    'subidas/…' (subidas desde el panel, con nombre aleatorio). Hasta 4 por viaje
--    (orden 0-3); el límite y el orden sin huecos los mantiene el servidor con el
--    viaje bloqueado. Borrar un viaje borra su galería.
CREATE TABLE viaje_imagenes (
    id          INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
    viaje_id    INT UNSIGNED     NOT NULL,
    ruta        VARCHAR(255)     NOT NULL,
    alt         VARCHAR(160)     NOT NULL,
    orden       TINYINT UNSIGNED NOT NULL,
    creado_en   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_viaje_imagenes_viaje_orden (viaje_id, orden),
    CONSTRAINT fk_viaje_imagenes_viaje FOREIGN KEY (viaje_id) REFERENCES viajes(id) ON DELETE CASCADE,
    CONSTRAINT ck_viaje_imagenes_orden CHECK (orden BETWEEN 0 AND 3),
    CONSTRAINT ck_viaje_imagenes_alt   CHECK (CHAR_LENGTH(alt) >= 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Viajes (el producto). Sus fechas, precios y plazas van en salidas
INSERT INTO viajes (titulo, imagen, descripcion, slug) VALUES
('Viaje a Canadá', 'destinos_canada.jpg', 'Descubre la magia de Canadá, un destino donde la naturaleza y las grandes ciudades se unen para ofrecer experiencias inolvidables. Desde sus impresionantes montañas y lagos cristalinos hasta ciudades llenas de vida como Toronto, Vancouver y Montreal, cada rincón te sorprenderá. Un lugar perfecto para los amantes de la aventura, los paisajes y la cultura.', 'viaje-a-canada'),
('Viaje a Grecia', 'destinos_grecia.jpg', 'Sumérgete en la belleza de Grecia, un destino lleno de historia, tradición y paisajes mediterráneos. Descubre sus islas de aguas turquesas, sus pueblos blancos, sus playas paradisíacas y sus monumentos milenarios. Disfruta de su gastronomía, sus atardeceres y el encanto de un país donde cada rincón parece sacado de una postal.', 'viaje-a-grecia'),
('Viaje a Londres', 'destinos_londres.jpg', 'Vive la esencia de Londres, una ciudad vibrante donde la historia y la modernidad conviven en perfecta armonía. Pasea por sus emblemáticas calles, descubre el Big Ben, el Tower Bridge y el Palacio de Buckingham, y disfruta de sus museos, mercados y barrios llenos de personalidad. Una ciudad cosmopolita que siempre tiene algo nuevo que ofrecer.', 'viaje-a-londres'),
('Viaje a París', 'destinos_paris.jpg', 'Déjate conquistar por París, la ciudad del amor, el arte y la elegancia. Recorre sus encantadoras calles, contempla la Torre Eiffel, descubre el Museo del Louvre y disfruta de sus cafeterías y terrazas. Entre paseos junto al Sena, arquitectura espectacular y una gastronomía exquisita, París te invita a vivir una experiencia única.', 'viaje-a-paris'),
('Viaje a Río de Janeiro', 'destinos_rio.jpg', 'Descubre la energía y el encanto de Río de Janeiro, una ciudad donde las playas, la música y la naturaleza crean una combinación espectacular. Disfruta de Copacabana e Ipanema, contempla las vistas desde el Cristo Redentor y déjate llevar por el ritmo de la samba. Un destino lleno de color, alegría y paisajes inolvidables.', 'viaje-a-rio'),
('Viaje a Roma', 'destinos_roma.jpg', 'Viaja al corazón de la historia con Roma, una ciudad que enamora por su arte, arquitectura y tradición. Explora el Coliseo, la Fontana di Trevi, el Vaticano y sus encantadoras plazas. Pasea por sus calles llenas de historia, disfruta de una auténtica pizza italiana y déjate sorprender por la belleza de una ciudad donde cada rincón cuenta una historia.', 'viaje-a-roma');

-- Reseñas de demostración: sin usuario, cada una de su viaje y con una puntuación
-- aleatoria de 3 a 5 estrellas. creado_en escalonado para tener un orden estable.
SET @canada = (SELECT id FROM viajes WHERE slug = 'viaje-a-canada');
SET @grecia = (SELECT id FROM viajes WHERE slug = 'viaje-a-grecia');
SET @londres = (SELECT id FROM viajes WHERE slug = 'viaje-a-londres');
SET @paris = (SELECT id FROM viajes WHERE slug = 'viaje-a-paris');
SET @rio = (SELECT id FROM viajes WHERE slug = 'viaje-a-rio');
SET @roma = (SELECT id FROM viajes WHERE slug = 'viaje-a-roma');

INSERT INTO testimoniales (viaje_id, nombre, puntuacion, mensaje, creado_en) VALUES
-- ── Reseñas de Canadá ──────────────────────────
(@canada, 'Laura Gómez', FLOOR(3 + RAND() * 3), 'Canadá es pura naturaleza, los lagos son impresionantes. ¡Excelente viaje!', NOW() - INTERVAL 90 DAY),
(@canada, 'Carlos Ruiz', FLOOR(3 + RAND() * 3), 'El tour por las Montañas Rocosas superó mis expectativas. Muy organizado.', NOW() - INTERVAL 87 DAY),
(@canada, 'Ana Silva', FLOOR(3 + RAND() * 3), 'Un destino perfecto para desconectar. Canadá me enamoró.', NOW() - INTERVAL 84 DAY),
(@canada, 'Pedro Castro', FLOOR(3 + RAND() * 3), 'La atención fue de primera y los paisajes de Canadá son de otro mundo.', NOW() - INTERVAL 81 DAY),
(@canada, 'Marta Díaz', FLOOR(3 + RAND() * 3), 'Increíble experiencia en Canadá, sin duda volveré a repetir con ustedes.', NOW() - INTERVAL 78 DAY),

-- ── Reseñas de Grecia ──────────────────────────
(@grecia, 'Javier López', FLOOR(3 + RAND() * 3), 'Grecia es magia pura. La Acrópolis y las islas son un sueño hecho realidad.', NOW() - INTERVAL 75 DAY),
(@grecia, 'Elena Torres', FLOOR(3 + RAND() * 3), 'El crucero por las islas griegas fue espectacular. Comida deliciosa.', NOW() - INTERVAL 72 DAY),
(@grecia, 'Diego Fernández', FLOOR(3 + RAND() * 3), 'Viaje a Grecia muy bien organizado. Los atardeceres en Santorini son únicos.', NOW() - INTERVAL 69 DAY),
(@grecia, 'Sofía Ramírez', FLOOR(3 + RAND() * 3), 'Me encantó la historia de Atenas y la hospitalidad griega. 10/10.', NOW() - INTERVAL 66 DAY),
(@grecia, 'Luis Herrera', FLOOR(3 + RAND() * 3), 'Un viaje inolvidable. Grecia superó todas mis expectativas.', NOW() - INTERVAL 63 DAY),

-- ── Reseñas de Londres ─────────────────────────
(@londres, 'Carmen Vargas', FLOOR(3 + RAND() * 3), 'Londres es fascinante. Ver el cambio de guardia fue lo mejor del viaje.', NOW() - INTERVAL 60 DAY),
(@londres, 'Raúl Mendoza', FLOOR(3 + RAND() * 3), 'Excelente organización. El paseo por el Támesis y el London Eye son imperdibles.', NOW() - INTERVAL 57 DAY),
(@londres, 'Lucía Ortiz', FLOOR(3 + RAND() * 3), 'La ciudad tiene un encanto único. A pesar de la lluvia, Londres enamora.', NOW() - INTERVAL 54 DAY),
(@londres, 'Andrés Peña', FLOOR(3 + RAND() * 3), 'Muy buen viaje. Los museos de Londres son gratuitos y espectaculares.', NOW() - INTERVAL 51 DAY),
(@londres, 'Isabel Navarro', FLOOR(3 + RAND() * 3), 'Un viaje perfecto. La guía turística sabía muchísimo de la historia de Londres.', NOW() - INTERVAL 48 DAY),

-- ── Reseñas de París ───────────────────────────
(@paris, 'Jorge Salinas', FLOOR(3 + RAND() * 3), 'París es hermosa. Subir a la Torre Eiffel de noche es algo que nunca olvidaré.', NOW() - INTERVAL 45 DAY),
(@paris, 'Valeria Ríos', FLOOR(3 + RAND() * 3), 'La ciudad del amor cumplió todas mis expectativas. Excelente servicio.', NOW() - INTERVAL 42 DAY),
(@paris, 'Fernando Aguirre', FLOOR(3 + RAND() * 3), 'El museo del Louvre es enorme, necesitas días. París es increíble.', NOW() - INTERVAL 39 DAY),
(@paris, 'Daniela Vega', FLOOR(3 + RAND() * 3), 'La gastronomía francesa es de otro nivel. Un viaje de lujo a buen precio.', NOW() - INTERVAL 36 DAY),
(@paris, 'Manuel Solís', FLOOR(3 + RAND() * 3), 'Viaje a París impecable, desde el hotel hasta los tours guiados.', NOW() - INTERVAL 33 DAY),

-- ── Reseñas de Río de Janeiro ──────────────────
(@rio, 'Gabriela Castro', FLOOR(3 + RAND() * 3), 'Río es energía pura. El Cristo Redentor y Copacabana son impresionantes.', NOW() - INTERVAL 30 DAY),
(@rio, 'Emilio Delgado', FLOOR(3 + RAND() * 3), 'La fiesta y la alegría de Río son contagiosas. Un viaje muy divertido.', NOW() - INTERVAL 27 DAY),
(@rio, 'Mariana Espinoza', FLOOR(3 + RAND() * 3), 'Las playas de Río son hermosas. El tour por la favela fue muy cultural.', NOW() - INTERVAL 24 DAY),
(@rio, 'Rodrigo Cuevas', FLOOR(3 + RAND() * 3), 'Excelente viaje a Río. La vista desde el Pan de Azúcar es inolvidable.', NOW() - INTERVAL 21 DAY),
(@rio, 'Fernanda Rojas', FLOOR(3 + RAND() * 3), 'Brasil me robó el corazón. Río de Janeiro es un destino que hay que visitar.', NOW() - INTERVAL 18 DAY),

-- ── Reseñas de Roma ────────────────────────────
(@roma, 'Ignacio Prieto', FLOOR(3 + RAND() * 3), 'Roma es un museo al aire libre. El Coliseo me dejó sin palabras.', NOW() - INTERVAL 15 DAY),
(@roma, 'Antonella Silva', FLOOR(3 + RAND() * 3), 'La gastronomía italiana en Roma fue espectacular. Repetiré sin duda.', NOW() - INTERVAL 12 DAY),
(@roma, 'Bruno Morales', FLOOR(3 + RAND() * 3), 'El Vaticano y la Capilla Sixtina son imperdibles. Excelente viaje.', NOW() - INTERVAL 9 DAY),
(@roma, 'Renata Luna', FLOOR(3 + RAND() * 3), 'Roma enamora. Caminar por sus calles es retroceder en el tiempo.', NOW() - INTERVAL 6 DAY),
(@roma, 'Cristóbal Ramos', FLOOR(3 + RAND() * 3), 'Viaje a Roma perfecto: historia, arte y buena comida. 100% recomendado.', NOW() - INTERVAL 3 DAY);

-- Galería de ejemplo: 4 imágenes secundarias por viaje (public/img/galeria/).
-- Las de Canadá son PROVISIONALES (copias de la imagen principal): para cambiarlas
-- basta con sustituir los archivos (mismo nombre) y actualizar aquí sus textos.
INSERT INTO viaje_imagenes (viaje_id, ruta, alt, orden) VALUES
(@canada, 'galeria/canada-1.jpg', 'Viaje a Canadá, foto 1 de 4', 0),
(@canada, 'galeria/canada-2.jpg', 'Viaje a Canadá, foto 2 de 4', 1),
(@canada, 'galeria/canada-3.jpg', 'Viaje a Canadá, foto 3 de 4', 2),
(@canada, 'galeria/canada-4.jpg', 'Viaje a Canadá, foto 4 de 4', 3),
(@grecia, 'galeria/grecia-1.jpg', 'Calle encalada de un pueblo de las Cícladas con campanario y puertas azules', 0),
(@grecia, 'galeria/grecia-2.jpg', 'Odeón de Herodes Ático, al pie de la Acrópolis, con Atenas al fondo', 1),
(@grecia, 'galeria/grecia-3.jpg', 'Casas blancas de Fira sobre el acantilado de Santorini', 2),
(@grecia, 'galeria/grecia-4.jpg', 'Columnas de los Propileos de la Acrópolis al atardecer', 3),
(@londres, 'galeria/londres-1.jpg', 'Autobús rojo en una calle mojada con la cúpula de San Pablo al fondo', 0),
(@londres, 'galeria/londres-2.jpg', 'Vista aérea de Londres al anochecer con el Támesis y el London Eye', 1),
(@londres, 'galeria/londres-3.jpg', 'Vista aérea de Londres con las vías del tren hacia el London Eye', 2),
(@londres, 'galeria/londres-4.jpg', 'Puente de Westminster sobre el Támesis y el Big Ben', 3),
(@paris, 'galeria/paris-1.jpg', 'Torre Eiffel al atardecer sobre los edificios de París', 0),
(@paris, 'galeria/paris-2.jpg', 'Vista de París al anochecer con la Torre Eiffel y el Sena', 1),
(@paris, 'galeria/paris-3.jpg', 'Café en una esquina parisina con la Torre Eiffel detrás', 2),
(@paris, 'galeria/paris-4.jpg', 'Puente de piedra sobre el Sena al atardecer', 3),
(@rio, 'galeria/rio-1.jpg', 'Cristo Redentor con los brazos abiertos bajo el cielo azul', 0),
(@rio, 'galeria/rio-2.jpg', 'Playa de Ipanema con sombrillas de colores y el morro Dois Irmãos', 1),
(@rio, 'galeria/rio-3.jpg', 'Edificios frente al mar de Copacabana y el morro al atardecer', 2),
(@rio, 'galeria/rio-4.jpg', 'Laguna Rodrigo de Freitas al atardecer con el morro Dois Irmãos', 3),
(@roma, 'galeria/roma-1.jpg', 'Arcos del Coliseo bajo el cielo azul', 0),
(@roma, 'galeria/roma-2.jpg', 'Basílica de San Pedro al atardecer desde la Via della Conciliazione', 1),
(@roma, 'galeria/roma-3.jpg', 'Terraza de una trattoria en una calle empedrada de Roma al anochecer', 2),
(@roma, 'galeria/roma-4.jpg', 'Viajera con los brazos en alto frente a la Fontana di Trevi', 3);

-- Salidas: fechas relativas al día en que se ejecuta el script. Tres futuras por
-- viaje (la del medio, temporada alta, más cara) y una de Grecia ya terminada.
-- Las plazas "disponibles" ya descuentan los pedidos de ejemplo.
INSERT INTO salidas (viaje_id, fecha_ida, fecha_vuelta, precio, disponibles) VALUES
(@canada, TIMESTAMP(CURDATE() + INTERVAL 30 DAY, '08:00:00'), TIMESTAMP(CURDATE() + INTERVAL 40 DAY, '18:00:00'), 2400, 12),
(@canada, TIMESTAMP(CURDATE() + INTERVAL 90 DAY, '08:00:00'), TIMESTAMP(CURDATE() + INTERVAL 100 DAY, '18:00:00'), 2650, 16),
(@canada, TIMESTAMP(CURDATE() + INTERVAL 150 DAY, '08:00:00'), TIMESTAMP(CURDATE() + INTERVAL 160 DAY, '18:00:00'), 2400, 16),
(@grecia, TIMESTAMP(CURDATE() + INTERVAL 55 DAY, '10:00:00'), TIMESTAMP(CURDATE() + INTERVAL 65 DAY, '20:00:00'), 1850, 15),
(@grecia, TIMESTAMP(CURDATE() + INTERVAL 115 DAY, '10:00:00'), TIMESTAMP(CURDATE() + INTERVAL 125 DAY, '20:00:00'), 2050, 18),
(@grecia, TIMESTAMP(CURDATE() + INTERVAL 175 DAY, '10:00:00'), TIMESTAMP(CURDATE() + INTERVAL 185 DAY, '20:00:00'), 1850, 18),
(@londres, TIMESTAMP(CURDATE() + INTERVAL 80 DAY, '09:00:00'), TIMESTAMP(CURDATE() + INTERVAL 87 DAY, '22:00:00'), 1450, 10),
(@londres, TIMESTAMP(CURDATE() + INTERVAL 140 DAY, '09:00:00'), TIMESTAMP(CURDATE() + INTERVAL 147 DAY, '22:00:00'), 1600, 12),
(@londres, TIMESTAMP(CURDATE() + INTERVAL 200 DAY, '09:00:00'), TIMESTAMP(CURDATE() + INTERVAL 207 DAY, '22:00:00'), 1450, 12),
(@paris, TIMESTAMP(CURDATE() + INTERVAL 110 DAY, '07:30:00'), TIMESTAMP(CURDATE() + INTERVAL 118 DAY, '19:00:00'), 1750, 8),
(@paris, TIMESTAMP(CURDATE() + INTERVAL 170 DAY, '07:30:00'), TIMESTAMP(CURDATE() + INTERVAL 178 DAY, '19:00:00'), 1950, 12),
(@paris, TIMESTAMP(CURDATE() + INTERVAL 230 DAY, '07:30:00'), TIMESTAMP(CURDATE() + INTERVAL 238 DAY, '19:00:00'), 1750, 12),
(@rio, TIMESTAMP(CURDATE() + INTERVAL 140 DAY, '06:00:00'), TIMESTAMP(CURDATE() + INTERVAL 148 DAY, '21:00:00'), 2400, 20),
(@rio, TIMESTAMP(CURDATE() + INTERVAL 200 DAY, '06:00:00'), TIMESTAMP(CURDATE() + INTERVAL 208 DAY, '21:00:00'), 2650, 20),
(@rio, TIMESTAMP(CURDATE() + INTERVAL 260 DAY, '06:00:00'), TIMESTAMP(CURDATE() + INTERVAL 268 DAY, '21:00:00'), 2400, 20),
(@roma, TIMESTAMP(CURDATE() + INTERVAL 170 DAY, '12:00:00'), TIMESTAMP(CURDATE() + INTERVAL 177 DAY, '15:00:00'), 2150, 14),
(@roma, TIMESTAMP(CURDATE() + INTERVAL 230 DAY, '12:00:00'), TIMESTAMP(CURDATE() + INTERVAL 237 DAY, '15:00:00'), 2350, 15),
(@roma, TIMESTAMP(CURDATE() + INTERVAL 290 DAY, '12:00:00'), TIMESTAMP(CURDATE() + INTERVAL 297 DAY, '15:00:00'), 2150, 15),
(@grecia, TIMESTAMP(CURDATE() - INTERVAL 40 DAY, '10:00:00'), TIMESTAMP(CURDATE() - INTERVAL 30 DAY, '20:00:00'), 1850, 9);

-- Usuarios de demostración (sólo para uso local). Contraseña de ambos: demo1234
INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES
('Administración', 'admin@agencia.test', 'scrypt$868758e273a30dff63bd286dfe58be42$af17df9cae8e9577c68a8bb99d5936a3bd3474d174e284f8c7706b889bd05df47eb24f427d9b3a43d63a30f9788a357cd157d0ee2465a34a5f56bdea1c9004aa', 'admin'),
('Cliente Demo', 'cliente@agencia.test', 'scrypt$2eded910ec36cb6e1c165c8536bd5c9b$8a7f98e4cefc9000750ce38f7c510604ec7578fbba26df915cded52a2f5adb2903801a00549e2110f1f4333a3c1870709896c9a171ad90d3b3dc693b3b9930a8', 'cliente');

-- Pedidos de ejemplo del cliente de demostración: 2 plazas en la primera salida
-- de Canadá, 1 en la primera de Roma y 1 en la salida ya terminada de Grecia
-- (sin reseñar, para poder probar a escribir una reseña).
SET @cliente = (SELECT id FROM usuarios WHERE email = 'cliente@agencia.test');

INSERT INTO pedidos (usuario_id, salida_id, plazas, precio_unitario, total, creado_en)
SELECT @cliente, s.id, 2, s.precio, s.precio * 2, NOW() - INTERVAL 6 DAY
FROM salidas s WHERE s.viaje_id = @canada ORDER BY s.fecha_ida LIMIT 1;

INSERT INTO pedidos (usuario_id, salida_id, plazas, precio_unitario, total, creado_en)
SELECT @cliente, s.id, 1, s.precio, s.precio, NOW() - INTERVAL 2 DAY
FROM salidas s WHERE s.viaje_id = @roma ORDER BY s.fecha_ida LIMIT 1;

INSERT INTO pedidos (usuario_id, salida_id, plazas, precio_unitario, total, creado_en)
SELECT @cliente, s.id, 1, s.precio, s.precio, NOW() - INTERVAL 50 DAY
FROM salidas s WHERE s.viaje_id = @grecia AND s.fecha_vuelta < NOW() ORDER BY s.fecha_ida LIMIT 1;
