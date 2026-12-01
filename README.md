# 🌎 Agencia de Viajes

[![Tests](https://github.com/IanMercadal/agenciaViajesNode/actions/workflows/tests.yml/badge.svg)](https://github.com/IanMercadal/agenciaViajesNode/actions/workflows/tests.yml)
[![Versión](https://img.shields.io/badge/versión-1.0.0-0E7F93)](https://github.com/IanMercadal/agenciaViajesNode/releases/tag/v1.0.0)

Aplicación web full stack de una agencia de viajes: catálogo de destinos con fechas de salida, reservas con plazas limitadas, reseñas verificadas y panel de administración. Construida con **Node.js**, **Express** y **MySQL** siguiendo la arquitectura **MVC**.

> 📌 Proyecto iniciado en 2022 como pieza de portafolio para acceder a las prácticas del Grado Superior en Desarrollo de Aplicaciones Web (DAW), y ampliado en 2026 con cuentas de usuario, reservas, reseñas, panel de administración, galería de imágenes, tests automáticos y Docker.

![Página de inicio](docs/capturas/inicio.jpg)

## 📸 Capturas

| Ficha del viaje con su galería | Visor de fotos |
|---|---|
| ![Ficha del viaje a Roma con fechas de salida y galería](docs/capturas/ficha.jpg) | ![Visor de la galería abierto](docs/capturas/visor.jpg) |
| **Mis pedidos (cliente)** | **Panel: gestión de viajes** |
| ![Mis pedidos con fecha límite de cancelación](docs/capturas/mis-pedidos.jpg) | ![Tabla de viajes del panel de administración](docs/capturas/panel-viajes.jpg) |
| **Panel: galería de un viaje** | |
| ![Gestión de la galería del viaje a Canadá](docs/capturas/panel-galeria.jpg) | |

## ✨ Funcionalidades

- Listado de destinos de viaje y página de detalle de cada viaje.
- **Galería de imágenes**: cada viaje tiene una foto principal y hasta 4 secundarias. En la ficha se ven como miniaturas y se abren en un visor a pantalla completa (con flechas, teclado y su texto descriptivo).
- **Salidas programadas**: cada viaje tiene varias fechas (salidas), cada una con su precio y sus plazas. El catálogo muestra los viajes con alguna salida futura, con su próxima fecha y el precio "desde"; en la ficha el cliente elige la fecha que le interesa. Los viajes sin fechas futuras desaparecen solos del catálogo.
- Cuentas de usuario: registro, inicio y cierre de sesión, con roles `cliente` y `admin`.
- **Reservas**: los clientes reservan plazas de la salida elegida (pago simulado) y las consultan en **Mis pedidos**. Cada cliente puede tener como máximo 5 plazas por salida, sumando todos sus pedidos. No se pueden reservar salidas que ya han empezado.
- **Cancelación de reservas**: hasta 7 días antes de la salida, el cliente puede cancelar un pedido desde *Mis pedidos*, que indica la fecha límite de cada reserva (la ficha la avisa antes de reservar). Sus plazas vuelven a estar libres y el pedido se conserva como historial, marcado como cancelado con su fecha.
- **Reseñas verificadas**: sólo quien ha hecho el viaje puede opinar (cuando su salida ya ha terminado), una vez por viaje aunque tenga varios pedidos o salidas, con una puntuación de 1 a 5 estrellas y un texto. Se escriben desde *Mis pedidos*, salen en la página de testimoniales con la etiqueta "Cliente verificado" y la ficha de cada viaje muestra su valoración media y todas sus opiniones, de 3 en 3.
- Panel de administración (`/admin`, sólo administradores) con **gestión de viajes** (alta, edición y borrado del producto) y de **sus salidas** (fechas, precio y capacidad, con plazas libres y vendidas), **galería** de cada viaje (subir, reordenar y borrar fotos), **listado de pedidos** con su estado y **moderación de reseñas**. El slug de la ficha se genera a partir del título y la imagen principal se elige entre las de `public/img/destinos/`. Una salida con reservas no puede cambiar de fechas ni borrarse.
- **Paginación** del catálogo, los testimoniales, las opiniones de cada ficha, *Mis pedidos* y los listados del panel, con enlaces normales (sin JavaScript); tras cancelar o borrar se vuelve a la misma página.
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
| Subida de imágenes | Multer (en memoria, con validación del tipo real del archivo) |
| Contenedores | Docker, Docker Compose |
| Tests | node:test, Supertest, GitHub Actions |
| Desarrollo | Nodemon |

## 🏗️ Arquitectura

El proyecto sigue el patrón **MVC**:

- **Modelos:** definición de tablas con Sequelize y reglas de validación de los datos.
- **Vistas:** plantillas PUG.
- **Controladores:** lógica de cada ruta.

### Reglas de negocio

**Reservas**
- Cada viaje tiene varias fechas de salida, cada una con sus plazas.
- Un cliente puede reservar como máximo **5 plazas** por salida, sumando todos sus pedidos.
- Nunca se venden más plazas de las que hay, aunque dos personas reserven la última a la vez.
- El pedido guarda el precio del día de la compra: si luego cambia, no le afecta.

**Cancelaciones**
- Un cliente puede cancelar su reserva gratis **hasta 7 días antes** de la salida.
- Al cancelar, las plazas vuelven a estar disponibles.

**Reseñas**
- Sólo puede opinar quien ha hecho el viaje, y cuando ya ha vuelto.
- **Una reseña por cliente y viaje**, para que nadie pueda inflar ni hundir la nota media.

**Panel de administración**
- El administrador cambia la capacidad de cada salida; las plazas libres se recalculan solas a partir de lo ya vendido.
- No se puede borrar una salida ni un usuario que tenga pedidos.
- Cada viaje tiene una foto principal y hasta **4 fotos** más en su galería.

### Cómo se garantizan

- **Datos válidos en tres niveles:** el formulario muestra los errores, el modelo (`models/`) define las reglas en un único sitio y la base de datos (`db/init.sql`) bloquea cualquier dato incorrecto que llegue igualmente.
- **Sin plazas de más:** reservas, cancelaciones y cambios de capacidad se hacen en una **transacción** que bloquea la salida mientras se modifica (`servicios/reservas.js`). Si dos operaciones coinciden, la segunda espera a la primera. Un test lo comprueba lanzando dos reservas a la vez.
- **Cuentas seguras:** contraseñas cifradas con **scrypt**, sesión en una cookie firmada y un **token CSRF** en todos los formularios. El inicio de sesión no revela si un correo está registrado.
- **Subidas seguras:** las fotos de la galería se aceptan sólo si su contenido es de verdad JPG, PNG o WebP (no basta con la extensión), con un máximo de 2 MB y 4 por viaje. Se guardan con un nombre aleatorio y el formulario con archivo también comprueba el token CSRF.
- **Errores claros:** si los datos enviados no son válidos se responde con 400 (413 si son demasiado grandes) y si falla el servidor, con 500; siempre con una página propia y sin detalles internos.
- **Listados paginados** en un orden fijo, para que nada salga repetido ni se pierda entre páginas.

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
>
> ℹ️ Las fotos subidas desde el panel se guardan en el volumen `subidas`, así que sobreviven a los reinicios. `docker compose down -v` también las borra.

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
├── servicios/            # Lógica de negocio (catálogo, reservas con transacción, reseñas y galería)
├── test/                 # Tests de integración y unitarios
├── utils/                # Formato, contraseñas, paginación y clasificación de errores
├── views/                # Plantillas PUG
├── public/               # CSS, JS del visor y archivos estáticos
│   └── img/
│       ├── destinos/     # Imagen principal de cada viaje
│       ├── galeria/      # Fotos secundarias de ejemplo
│       └── subidas/      # Fotos subidas desde el panel (fuera del repositorio)
├── docs/capturas/        # Capturas de este README
├── Dockerfile            # Imagen de la aplicación
├── compose.yaml          # Aplicación + MySQL para ejecución local
├── variables.env.example # Plantilla de configuración
├── app.js                # Configuración de Express
└── index.js              # Punto de entrada (arranque del servidor)
```

## 🔮 Posibles mejoras

- Generar salidas automáticamente (por ejemplo, una cada mes durante una temporada).
- Limitar los intentos fallidos de inicio de sesión.
- Añadir ESLint al CI.
- Reducir el tamaño de las fotos al subirlas y generar miniaturas.
- Adaptar al móvil las tablas del panel (los botones de acción quedan en un desplazamiento horizontal).

## 👤 Autor

**Ian** · [GitHub](https://github.com/IanMercadal)