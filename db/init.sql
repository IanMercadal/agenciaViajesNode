-- 0. Codificación de la conexión (tildes y eñes de los datos de ejemplo)
SET NAMES utf8mb4;

-- 1. Crear Base de Datos
CREATE DATABASE IF NOT EXISTS agencia_viajes 
CHARACTER SET utf8mb4 
COLLATE utf8mb4_unicode_ci;

-- 2. Seleccionar la Base de Datos
USE agencia_viajes;

-- 3. Borrar las tablas si existen: el script deja la BD en su estado inicial
--    (pedidos primero: tiene claves ajenas hacia viajes y usuarios)
DROP TABLE IF EXISTS pedidos;
DROP TABLE IF EXISTS testimoniales;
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

-- 5. Crear tabla testimoniales
CREATE TABLE testimoniales (
    id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre     VARCHAR(60)  NOT NULL,
    correo     VARCHAR(254) NOT NULL,
    mensaje    VARCHAR(500) NOT NULL,
    creado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_testimoniales_creado_en (creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Crear tabla usuarios (password_hash: scrypt$<sal>$<hash>, ver utils/password.js)
CREATE TABLE usuarios (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    nombre         VARCHAR(60)  NOT NULL,
    email          VARCHAR(254) NOT NULL,
    password_hash  VARCHAR(255) NOT NULL,
    rol            ENUM('cliente', 'admin') NOT NULL DEFAULT 'cliente',
    creado_en      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY ux_usuarios_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Crear tabla pedidos (reservas). Precio y total se guardan en el momento de
--    la compra; un viaje o usuario con pedidos no se puede borrar (RESTRICT).
CREATE TABLE pedidos (
    id               INT UNSIGNED     AUTO_INCREMENT PRIMARY KEY,
    usuario_id       INT UNSIGNED     NOT NULL,
    viaje_id         INT UNSIGNED     NOT NULL,
    plazas           TINYINT UNSIGNED NOT NULL,
    precio_unitario  DECIMAL(10,2)    NOT NULL,
    total            DECIMAL(10,2)    NOT NULL,
    creado_en        DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_pedidos_usuario (usuario_id, creado_en),
    KEY ix_pedidos_viaje (viaje_id),
    CONSTRAINT fk_pedidos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_pedidos_viaje   FOREIGN KEY (viaje_id)   REFERENCES viajes(id)   ON DELETE RESTRICT,
    CONSTRAINT ck_pedidos_plazas  CHECK (plazas BETWEEN 1 AND 10),
    CONSTRAINT ck_pedidos_precio  CHECK (precio_unitario >= 0),
    CONSTRAINT ck_pedidos_total   CHECK (total = precio_unitario * plazas)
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

-- creado_en escalonado hacia atrás para tener un orden estable
INSERT INTO testimoniales (nombre, correo, mensaje, creado_en) VALUES
-- ── Testimoniales de Canadá ──────────────────────────
('Laura Gómez', 'laura.gomez@example.com', 'Canadá es pura naturaleza, los lagos son impresionantes. ¡Excelente viaje!', NOW() - INTERVAL 90 DAY),
('Carlos Ruiz', 'carlos.ruiz@example.com', 'El tour por las Montañas Rocosas superó mis expectativas. Muy organizado.', NOW() - INTERVAL 87 DAY),
('Ana Silva', 'ana.silva@example.com', 'Un destino perfecto para desconectar. Canadá me enamoró.', NOW() - INTERVAL 84 DAY),
('Pedro Castro', 'pedro.castro@example.com', 'La atención fue de primera y los paisajes de Canadá son de otro mundo.', NOW() - INTERVAL 81 DAY),
('Marta Díaz', 'marta.diaz@example.com', 'Increíble experiencia en Canadá, sin duda volveré a repetir con ustedes.', NOW() - INTERVAL 78 DAY),

-- ── Testimoniales de Grecia ──────────────────────────
('Javier López', 'javier.lopez@example.com', 'Grecia es magia pura. La Acrópolis y las islas son un sueño hecho realidad.', NOW() - INTERVAL 75 DAY),
('Elena Torres', 'elena.torres@example.com', 'El crucero por las islas griegas fue espectacular. Comida deliciosa.', NOW() - INTERVAL 72 DAY),
('Diego Fernández', 'diego.fernandez@example.com', 'Viaje a Grecia muy bien organizado. Los atardeceres en Santorini son únicos.', NOW() - INTERVAL 69 DAY),
('Sofía Ramírez', 'sofia.ramirez@example.com', 'Me encantó la historia de Atenas y la hospitalidad griega. 10/10.', NOW() - INTERVAL 66 DAY),
('Luis Herrera', 'luis.herrera@example.com', 'Un viaje inolvidable. Grecia superó todas mis expectativas.', NOW() - INTERVAL 63 DAY),

-- ── Testimoniales de Londres ─────────────────────────
('Carmen Vargas', 'carmen.vargas@example.com', 'Londres es fascinante. Ver el cambio de guardia fue lo mejor del viaje.', NOW() - INTERVAL 60 DAY),
('Raúl Mendoza', 'raul.mendoza@example.com', 'Excelente organización. El paseo por el Támesis y el London Eye son imperdibles.', NOW() - INTERVAL 57 DAY),
('Lucía Ortiz', 'lucia.ortiz@example.com', 'La ciudad tiene un encanto único. A pesar de la lluvia, Londres enamora.', NOW() - INTERVAL 54 DAY),
('Andrés Peña', 'andres.pena@example.com', 'Muy buen viaje. Los museos de Londres son gratuitos y espectaculares.', NOW() - INTERVAL 51 DAY),
('Isabel Navarro', 'isabel.navarro@example.com', 'Un viaje perfecto. La guía turística sabía muchísimo de la historia de Londres.', NOW() - INTERVAL 48 DAY),

-- ── Testimoniales de París ───────────────────────────
('Jorge Salinas', 'jorge.salinas@example.com', 'París es hermosa. Subir a la Torre Eiffel de noche es algo que nunca olvidaré.', NOW() - INTERVAL 45 DAY),
('Valeria Ríos', 'valeria.rios@example.com', 'La ciudad del amor cumplió todas mis expectativas. Excelente servicio.', NOW() - INTERVAL 42 DAY),
('Fernando Aguirre', 'fernando.aguirre@example.com', 'El museo del Louvre es enorme, necesitas días. París es increíble.', NOW() - INTERVAL 39 DAY),
('Daniela Vega', 'daniela.vega@example.com', 'La gastronomía francesa es de otro nivel. Un viaje de lujo a buen precio.', NOW() - INTERVAL 36 DAY),
('Manuel Solís', 'manuel.solis@example.com', 'Viaje a París impecable, desde el hotel hasta los tours guiados.', NOW() - INTERVAL 33 DAY),

-- ── Testimoniales de Río de Janeiro ──────────────────
('Gabriela Castro', 'gabriela.castro@example.com', 'Río es energía pura. El Cristo Redentor y Copacabana son impresionantes.', NOW() - INTERVAL 30 DAY),
('Emilio Delgado', 'emilio.delgado@example.com', 'La fiesta y la alegría de Río son contagiosas. Un viaje muy divertido.', NOW() - INTERVAL 27 DAY),
('Mariana Espinoza', 'mariana.espinoza@example.com', 'Las playas de Río son hermosas. El tour por la favela fue muy cultural.', NOW() - INTERVAL 24 DAY),
('Rodrigo Cuevas', 'rodrigo.cuevas@example.com', 'Excelente viaje a Río. La vista desde el Pan de Azúcar es inolvidable.', NOW() - INTERVAL 21 DAY),
('Fernanda Rojas', 'fernanda.rojas@example.com', 'Brasil me robó el corazón. Río de Janeiro es un destino que hay que visitar.', NOW() - INTERVAL 18 DAY),

-- ── Testimoniales de Roma ────────────────────────────
('Ignacio Prieto', 'ignacio.prieto@example.com', 'Roma es un museo al aire libre. El Coliseo me dejó sin palabras.', NOW() - INTERVAL 15 DAY),
('Antonella Silva', 'antonella.silva@example.com', 'La gastronomía italiana en Roma fue espectacular. Repetiré sin duda.', NOW() - INTERVAL 12 DAY),
('Bruno Morales', 'bruno.morales@example.com', 'El Vaticano y la Capilla Sixtina son imperdibles. Excelente viaje.', NOW() - INTERVAL 9 DAY),
('Renata Luna', 'renata.luna@example.com', 'Roma enamora. Caminar por sus calles es retroceder en el tiempo.', NOW() - INTERVAL 6 DAY),
('Cristóbal Ramos', 'cristobal.ramos@example.com', 'Viaje a Roma perfecto: historia, arte y buena comida. 100% recomendado.', NOW() - INTERVAL 3 DAY);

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
