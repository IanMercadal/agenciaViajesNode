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
DROP TABLE IF EXISTS testimoniales;
DROP TABLE IF EXISTS pedidos;
DROP TABLE IF EXISTS viajes;
DROP TABLE IF EXISTS usuarios;

-- 4. Crear tabla viajes
CREATE TABLE viajes (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    titulo        VARCHAR(120)  NOT NULL,
    precio        DECIMAL(10,2) NOT NULL,
    fecha_ida     DATETIME      NOT NULL,
    fecha_vuelta  DATETIME      NOT NULL,
    imagen        VARCHAR(255)  NOT NULL,
    descripcion   TEXT          NOT NULL,
    disponibles   INT UNSIGNED  NOT NULL DEFAULT 0,
    slug          VARCHAR(120)  NOT NULL,
    UNIQUE KEY ux_viajes_slug (slug),
    KEY ix_viajes_fecha_ida (fecha_ida),
    CONSTRAINT ck_viajes_fechas CHECK (fecha_vuelta > fecha_ida),
    CONSTRAINT ck_viajes_precio CHECK (precio >= 0)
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
--    la compra; un viaje o usuario con pedidos no se puede borrar (RESTRICT).
--    Un pedido cancelado se conserva (estado + fecha); sus plazas ya no cuentan.
CREATE TABLE pedidos (
    id               INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
    usuario_id       INT UNSIGNED     NOT NULL,
    viaje_id         INT UNSIGNED     NOT NULL,
    plazas           TINYINT UNSIGNED NOT NULL,
    precio_unitario  DECIMAL(10,2)    NOT NULL,
    total            DECIMAL(10,2)    NOT NULL,
    creado_en        DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estado           ENUM('confirmado', 'cancelado') NOT NULL DEFAULT 'confirmado',
    cancelado_en     DATETIME         NULL,
    KEY ix_pedidos_usuario (usuario_id, creado_en),
    KEY ix_pedidos_viaje (viaje_id, estado),
    CONSTRAINT fk_pedidos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_pedidos_viaje   FOREIGN KEY (viaje_id)   REFERENCES viajes(id)   ON DELETE RESTRICT,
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

-- Fechas relativas al día en que se ejecuta el script: los viajes siempre son futuros
INSERT INTO viajes
    (titulo, precio, fecha_ida, fecha_vuelta, imagen, descripcion, disponibles, slug)
VALUES
('Viaje a Canadá', 38000, TIMESTAMP(CURDATE() + INTERVAL 30 DAY, '08:00:00'), TIMESTAMP(CURDATE() + INTERVAL 40 DAY, '18:00:00'), 'destinos_canada.jpg', 'Descubre la magia de Canadá, un destino donde la naturaleza y las grandes ciudades se unen para ofrecer experiencias inolvidables. Desde sus impresionantes montañas y lagos cristalinos hasta ciudades llenas de vida como Toronto, Vancouver y Montreal, cada rincón te sorprenderá. Un lugar perfecto para los amantes de la aventura, los paisajes y la cultura.', 12, 'viaje-a-canada'),
('Viaje a Grecia', 29000, TIMESTAMP(CURDATE() + INTERVAL 55 DAY, '10:00:00'), TIMESTAMP(CURDATE() + INTERVAL 65 DAY, '20:00:00'), 'destinos_grecia.jpg', 'Sumérgete en la belleza de Grecia, un destino lleno de historia, tradición y paisajes mediterráneos. Descubre sus islas de aguas turquesas, sus pueblos blancos, sus playas paradisíacas y sus monumentos milenarios. Disfruta de su gastronomía, sus atardeceres y el encanto de un país donde cada rincón parece sacado de una postal.', 15, 'viaje-a-grecia'),
('Viaje a Londres', 35000, TIMESTAMP(CURDATE() + INTERVAL 80 DAY, '09:00:00'), TIMESTAMP(CURDATE() + INTERVAL 87 DAY, '22:00:00'), 'destinos_londres.jpg', 'Vive la esencia de Londres, una ciudad vibrante donde la historia y la modernidad conviven en perfecta armonía. Pasea por sus emblemáticas calles, descubre el Big Ben, el Tower Bridge y el Palacio de Buckingham, y disfruta de sus museos, mercados y barrios llenos de personalidad. Una ciudad cosmopolita que siempre tiene algo nuevo que ofrecer.', 10, 'viaje-a-londres'),
('Viaje a París', 42000, TIMESTAMP(CURDATE() + INTERVAL 110 DAY, '07:30:00'), TIMESTAMP(CURDATE() + INTERVAL 118 DAY, '19:00:00'), 'destinos_paris.jpg', 'Déjate conquistar por París, la ciudad del amor, el arte y la elegancia. Recorre sus encantadoras calles, contempla la Torre Eiffel, descubre el Museo del Louvre y disfruta de sus cafeterías y terrazas. Entre paseos junto al Sena, arquitectura espectacular y una gastronomía exquisita, París te invita a vivir una experiencia única.', 8, 'viaje-a-paris'),
('Viaje a Río de Janeiro', 31000, TIMESTAMP(CURDATE() + INTERVAL 140 DAY, '06:00:00'), TIMESTAMP(CURDATE() + INTERVAL 148 DAY, '21:00:00'), 'destinos_rio.jpg', 'Descubre la energía y el encanto de Río de Janeiro, una ciudad donde las playas, la música y la naturaleza crean una combinación espectacular. Disfruta de Copacabana e Ipanema, contempla las vistas desde el Cristo Redentor y déjate llevar por el ritmo de la samba. Un destino lleno de color, alegría y paisajes inolvidables.', 20, 'viaje-a-rio'),
('Viaje a Roma', 37000, TIMESTAMP(CURDATE() + INTERVAL 170 DAY, '12:00:00'), TIMESTAMP(CURDATE() + INTERVAL 177 DAY, '15:00:00'), 'destinos_roma.jpg', 'Viaja al corazón de la historia con Roma, una ciudad que enamora por su arte, arquitectura y tradición. Explora el Coliseo, la Fontana di Trevi, el Vaticano y sus encantadoras plazas. Pasea por sus calles llenas de historia, disfruta de una auténtica pizza italiana y déjate sorprender por la belleza de una ciudad donde cada rincón cuenta una historia.', 14, 'viaje-a-roma');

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

-- Usuarios de demostración (sólo para uso local). Contraseña de ambos: demo1234
INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES
('Administración', 'admin@agencia.test', 'scrypt$868758e273a30dff63bd286dfe58be42$af17df9cae8e9577c68a8bb99d5936a3bd3474d174e284f8c7706b889bd05df47eb24f427d9b3a43d63a30f9788a357cd157d0ee2465a34a5f56bdea1c9004aa', 'admin'),
('Cliente Demo', 'cliente@agencia.test', 'scrypt$2eded910ec36cb6e1c165c8536bd5c9b$8a7f98e4cefc9000750ce38f7c510604ec7578fbba26df915cded52a2f5adb2903801a00549e2110f1f4333a3c1870709896c9a171ad90d3b3dc693b3b9930a8', 'cliente');

-- Pedidos de ejemplo del cliente de demostración. Las plazas "disponibles" de los
-- viajes ya son las que quedan tras estos pedidos.
INSERT INTO pedidos (usuario_id, viaje_id, plazas, precio_unitario, total, creado_en)
SELECT u.id, v.id, 2, v.precio, v.precio * 2, NOW() - INTERVAL 6 DAY
FROM usuarios u JOIN viajes v ON v.slug = 'viaje-a-canada'
WHERE u.email = 'cliente@agencia.test';

INSERT INTO pedidos (usuario_id, viaje_id, plazas, precio_unitario, total, creado_en)
SELECT u.id, v.id, 1, v.precio, v.precio, NOW() - INTERVAL 2 DAY
FROM usuarios u JOIN viajes v ON v.slug = 'viaje-a-roma'
WHERE u.email = 'cliente@agencia.test';
