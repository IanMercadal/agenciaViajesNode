# 🌎 Agencia de Viajes

[![Tests](https://github.com/IanMercadal/agenciaViajesNode/actions/workflows/tests.yml/badge.svg)](https://github.com/IanMercadal/agenciaViajesNode/actions/workflows/tests.yml)

Aplicación web full stack para explorar destinos de viaje y consultar opiniones de otros viajeros. Construida con **Node.js**, **Express** y **MySQL** siguiendo la arquitectura **MVC**.

> 📌 Proyecto de 2022, desarrollado como pieza de portafolio para acceder a las prácticas del Grado Superior en Desarrollo de Aplicaciones Web (DAW).

## ✨ Funcionalidades

- Listado de destinos de viaje y página de detalle de cada viaje.
- **Salidas programadas**: cada viaje tiene varias fechas (salidas), cada una con su precio y sus plazas. El catálogo muestra los viajes con alguna salida futura, con su próxima fecha y el precio "desde"; en la ficha el cliente elige la fecha que le interesa. Los viajes sin fechas futuras desaparecen solos del catálogo.
- Cuentas de usuario: registro, inicio y cierre de sesión, con roles `cliente` y `admin`.
- **Reservas**: los clientes reservan plazas de la salida elegida (pago simulado) y las consultan en **Mis pedidos**. Cada cliente puede tener como máximo 5 plazas por salida, sumando todos sus pedidos. No se pueden reservar salidas que ya han empezado.
- **Cancelación de reservas**: mientras la salida no haya empezado, el cliente puede cancelar un pedido desde *Mis pedidos*. Sus plazas vuelven a estar libres y el pedido se conserva como historial, marcado como cancelado con su fecha.
- **Reseñas verificadas**: sólo quien ha hecho el viaje puede opinar (cuando su salida ya ha terminado), una vez por viaje aunque tenga varios pedidos o salidas, con una puntuación de 1 a 5 estrellas y un texto. Se escriben desde *Mis pedidos*, salen en la página de testimoniales con la etiqueta "Cliente verificado" y la ficha de cada viaje muestra su valoración media y sus últimas opiniones.
- Panel de administración (`/admin`, sólo administradores) con **gestión de viajes** (alta, edición y borrado del producto) y de **sus salidas** (fechas, precio y capacidad, con plazas libres y vendidas), **listado de pedidos** con su estado y **moderación de reseñas**. El slug de la ficha se genera a partir del título y la imagen se elige entre las de `public/img/destinos/`. Una salida con reservas no puede cambiar de fechas ni borrarse.
- Fechas y precios en formato español; páginas 404 y 500 propias.
- Renderizado en servidor con plantillas **PUG**.
- Persistencia en **MySQL** mediante **Sequelize** (ORM).

## 🛠️ Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| Backend | Node.js, Express 5 |
| Base de datos | MySQL, Sequelize 6 (ORM) |
| Frontend | PUG, CSS |
| Configuración | Dotenv |
| Sesión y seguridad | cookie-session (cookie firmada), scrypt de `node:crypto`, token CSRF propio |
| Contenedores | Docker, Docker Compose |
| Tests | node:test, Supertest, GitHub Actions |
| Desarrollo | Nodemon |

## 🏗️ Arquitectura

El proyecto sigue el patrón **MVC**:

- **Modelos:** definición de tablas con Sequelize y reglas de validación de los datos.
- **Vistas:** plantillas PUG.
- **Controladores:** lógica de cada ruta.

### Reglas de datos

Las normas de los datos se aplican en tres capas:

1. **Base de datos** (`db/init.sql`): tipos, campos obligatorios, `slug` único, una reseña por cliente y viaje y restricciones `CHECK` (la vuelta es posterior a la ida, el precio no es negativo y la puntuación va de 1 a 5). Es la última barrera.
2. **Modelos** (`models/`): fuente única de las reglas (longitudes, formatos de correo, slug e imagen, importes, plazas y puntuación) con mensajes en español. Cualquier vía de escritura las cumple.
3. **Controladores**: convierten la entrada en texto y muestran los errores del modelo en el formulario.

### Seguridad de las cuentas

- Las contraseñas se guardan cifradas con **scrypt** (sal aleatoria, comparación en tiempo constante); nunca en claro.
- La sesión es una **cookie firmada** (`httpOnly`, `sameSite=lax`) que sólo contiene el id del usuario y el token CSRF. El usuario y su rol se leen de la base de datos en cada petición.
- Todos los formularios `POST` llevan un **token CSRF**; sin él la petición se rechaza con 403.
- El registro siempre crea cuentas de `cliente`; el inicio de sesión no revela si un correo está registrado.

### Reservas sin vender plazas de más

La reserva (`servicios/reservas.js`) se hace dentro de una **transacción**: la salida se lee con **bloqueo de fila** (`SELECT … FOR UPDATE`), se comprueban las plazas, se descuentan y se crea el pedido. Si dos clientes reservan a la vez la última plaza, la segunda reserva espera a la primera y recibe "No quedan plazas"; si algo falla, no se descuenta nada. Con la salida bloqueada también se suman las plazas que el cliente ya tiene en ella, así que ni con varios pedidos ni con dos pestañas a la vez puede pasar del máximo de 5. Un test lanza dos reservas simultáneas para comprobarlo. El pedido guarda el precio del momento de la compra, y la base de datos impide totales incoherentes y borrar salidas o usuarios con pedidos. Desde el panel, el administrador edita la **capacidad** de cada salida y no las plazas libres: al guardar, con la salida también bloqueada, las libres se recalculan como capacidad menos plazas vendidas en ese momento, así un formulario abierto antes de una reserva no puede devolver plazas ya vendidas.

La cancelación sigue el mismo patrón: bloquea primero la salida y después el pedido (el mismo orden que la reserva y la edición, para evitar esperas cruzadas), marca el pedido como `cancelado` y devuelve sus plazas en la misma transacción. Si llegan dos cancelaciones del mismo pedido a la vez, sólo la primera devuelve las plazas. Las plazas vendidas, la capacidad y el límite por cliente sólo cuentan los pedidos confirmados, y una restricción `CHECK` exige que todo pedido cancelado tenga su fecha de cancelación.

Con las reseñas ocurre algo parecido: el servicio (`servicios/resenas.js`) sólo acepta pedidos del propio cliente (uno ajeno responde 404, igual que uno inexistente) exige que la salida del pedido ya haya terminado, y la clave única `(usuario_id, viaje_id)` garantiza una reseña por cliente y viaje, aunque tenga varios pedidos o salidas del mismo viaje o envíe el formulario dos veces a la vez. Así nadie puede inflar o hundir la media de un viaje. Como sólo se cancela antes de salir y sólo se reseña después de volver, cancelar nunca afecta a una reseña.

Los errores causados por los datos de la petición se responden con 400 (o 413 si el formulario supera los 10 kB) y los fallos del servidor con 500, siempre con una página propia y sin detalles internos.

## 🐳 Ejecución con Docker (recomendado)

Sólo necesitas [Docker Desktop](https://www.docker.com/products/docker-desktop/). No hace falta instalar Node.js ni MySQL ni crear archivos de configuración.

```bash
git clone https://github.com/IanMercadal/agenciaViajesNode.git
cd agenciaViajesNode
docker compose up --build
```

La aplicación estará disponible en `http://localhost:4000`. La base de datos se crea automáticamente con viajes y sus salidas (fechas relativas al día en que se crea, así que siempre hay fechas futuras), reseñas, usuarios y pedidos de ejemplo.

### 👥 Usuarios de demostración

| Rol | Correo | Contraseña |
|-----|--------|------------|
| Administrador | `admin@agencia.test` | `demo1234` |
| Cliente | `cliente@agencia.test` | `demo1234` |

> ℹ️ Son cuentas de ejemplo creadas por `db/init.sql`, sólo para uso local. También puedes registrar una cuenta nueva (siempre de cliente). El cliente de demostración tiene dos reservas futuras (que puede cancelar) y una de un viaje a Grecia ya terminado, sin reseñar, para probar a escribir una reseña desde *Mis pedidos*.

| Acción | Comando |
|--------|---------|
| Arrancar en segundo plano | `docker compose up -d` |
| Ver los logs de la aplicación | `docker compose logs -f app` |
| Parar | `docker compose down` |
| Reiniciar los datos de ejemplo | `docker compose down -v` y volver a arrancar |

> ℹ️ Si actualizas el proyecto y cambia `db/init.sql`, ejecuta `docker compose down -v` para recrear la base de datos con el esquema nuevo.

Puertos por defecto: aplicación en `4000` y MySQL en `3307` (para no chocar con un MySQL local en el 3306). Se pueden cambiar con variables de entorno:

```bash
APP_PORT=8080 DB_PORT_HOST=3308 docker compose up --build
```

> ℹ️ Las credenciales de `compose.yaml` son de ejemplo y sólo se usan en local.

## 🚀 Instalación manual (sin Docker)

### Requisitos previos

- [Node.js](https://nodejs.org/) (probado con la versión 24) y npm
- [MySQL](https://www.mysql.com/) 8 o superior

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/IanMercadal/agenciaViajesNode.git
cd agenciaViajesNode
npm install
```

### 2. Preparar la base de datos

El script `db/init.sql` crea la base de datos `agencia_viajes`, las tablas de **viajes**, **salidas**, **usuarios**, **pedidos** y **testimoniales** (reseñas) y los datos de ejemplo. Puede ejecutarse de nuevo para volver al estado inicial:

```bash
mysql -u <usuario> -p < db/init.sql
```

> ⚠️ El script **borra y vuelve a crear** las tablas: se pierden los datos que hubiera en `agencia_viajes`.

### 3. Configurar las variables de entorno

Copia el archivo de ejemplo y ajusta tus credenciales:

```bash
cp variables.env.example variables.env
```

```env
BD_NOMBRE=agencia_viajes
BD_USER=root
BD_PASS=
BD_HOST=localhost
BD_PORT=3306

# Clave para firmar la cookie de sesión (cualquier texto largo y aleatorio)
SESSION_SECRET=cambia-esta-clave
```

> ⚠️ `variables.env` está en el `.gitignore`: no lo subas al repositorio. Si el archivo no existe, la aplicación usa las variables de entorno del sistema.

### 4. Arrancar la aplicación

```bash
# Desarrollo (con recarga automática)
npm run dev

# Producción
npm start
```

La aplicación estará disponible en `http://localhost:4000` (configurable con la variable `PORT`).

## 🧪 Tests

Tests de integración con el runner nativo de Node (`node:test`) y [Supertest](https://github.com/ladjs/supertest), contra la base de datos MySQL de Docker:

```bash
docker compose up -d db
npm install
npm test
```

Se ejecutan también en cada push mediante GitHub Actions. Los datos que crean los tests (viajes con slug `test-`, usuarios con correo `@test.local` y sus pedidos y reseñas) se borran al terminar.

## 📁 Estructura del proyecto

```text
agenciaViajesNode/
├── .github/workflows/    # CI: tests en GitHub Actions
├── config/               # Conexión a la base de datos
├── controllers/          # Lógica de las rutas
├── db/init.sql           # Esquema y datos de ejemplo
├── middlewares/          # Sesión, CSRF y control de acceso por rol
├── models/               # Modelos de Sequelize
├── routes/               # Definición de rutas
├── servicios/            # Lógica de negocio (catálogo, reservas con transacción y reseñas)
├── test/                 # Tests de integración y unitarios
├── utils/                # Formato, contraseñas y clasificación de errores
├── views/                # Plantillas PUG
├── public/               # CSS, imágenes y archivos estáticos
├── Dockerfile            # Imagen de la aplicación
├── compose.yaml          # Aplicación + MySQL para ejecución local
├── variables.env.example # Plantilla de configuración
├── app.js                # Configuración de Express
└── index.js              # Punto de entrada (arranque del servidor)
```

## 🔮 Posibles mejoras

- Generar salidas automáticamente (por ejemplo, una cada mes durante una temporada).
- Plazo de cancelación (por ejemplo, hasta 7 días antes de la salida).

## 👤 Autor

**Ian** · [GitHub](https://github.com/IanMercadal)