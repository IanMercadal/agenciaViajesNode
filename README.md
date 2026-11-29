# 🌎 Agencia de Viajes

Aplicación web full stack para explorar destinos de viaje y consultar opiniones de otros viajeros. Construida con **Node.js**, **Express** y **MySQL** siguiendo la arquitectura **MVC**.

> 📌 Proyecto de 2022, desarrollado como pieza de portafolio para acceder a las prácticas del Grado Superior en Desarrollo de Aplicaciones Web (DAW).

## ✨ Funcionalidades

- Listado de destinos de viaje y página de detalle de cada viaje.
- Sección de testimoniales: los usuarios pueden dejar su opinión.
- Renderizado en servidor con plantillas **PUG**.
- Persistencia en **MySQL** mediante **Sequelize** (ORM).

## 🛠️ Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| Backend | Node.js, Express |
| Base de datos | MySQL, Sequelize (ORM) |
| Frontend | PUG, CSS |
| Configuración | Dotenv |
| Contenedores | Docker, Docker Compose |
| Desarrollo | Nodemon |

## 🏗️ Arquitectura

El proyecto sigue el patrón **MVC**:

- **Modelos:** definición de tablas y relaciones con Sequelize.
- **Vistas:** plantillas PUG.
- **Controladores:** lógica de cada ruta.

## 🐳 Ejecución con Docker (recomendado)

Sólo necesitas [Docker Desktop](https://www.docker.com/products/docker-desktop/). No hace falta instalar Node.js ni MySQL ni crear archivos de configuración.

```bash
git clone https://github.com/IanMercadal/agenciaViajesNode.git
cd agenciaViajesNode
docker compose up --build
```

La aplicación estará disponible en `http://localhost:4000`. La base de datos se crea automáticamente con viajes (con fechas siempre futuras) y testimoniales de ejemplo.

| Acción | Comando |
|--------|---------|
| Arrancar en segundo plano | `docker compose up -d` |
| Ver los logs de la aplicación | `docker compose logs -f app` |
| Parar | `docker compose down` |
| Reiniciar los datos de ejemplo | `docker compose down -v` y volver a arrancar |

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

El script `db/init.sql` crea la base de datos `agencia_viajes`, las tablas de **viajes** y **testimoniales** y los datos de ejemplo:

```bash
mysql -u <usuario> -p < db/init.sql
```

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

## 📁 Estructura del proyecto

```text
agenciaViajesNode/
├── config/               # Conexión a la base de datos
├── controllers/          # Lógica de las rutas
├── db/init.sql           # Esquema y datos de ejemplo
├── models/               # Modelos de Sequelize
├── routes/               # Definición de rutas
├── views/                # Plantillas PUG
├── public/               # CSS, imágenes y archivos estáticos
├── Dockerfile            # Imagen de la aplicación
├── compose.yaml          # Aplicación + MySQL para ejecución local
├── variables.env.example # Plantilla de configuración
└── index.js              # Punto de entrada
```

## 🔮 Posibles mejoras

- Validación de formularios en servidor.
- Panel de administración para gestionar viajes.
- Tests automatizados.

## 👤 Autor

**Ian** · [GitHub](https://github.com/<tu-usuario>)