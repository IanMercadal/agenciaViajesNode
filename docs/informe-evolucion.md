# Informe técnico y propuesta de evolución — Agencia de Viajes (Node)

> Fecha del análisis: 29/11/2026 · Rama `main` (commit `a361473`) · Fase de investigación: **no se ha modificado código**.
> Todo lo que aparece aquí está verificado leyendo el código del repositorio; cuando algo no se ha podido comprobar se indica expresamente.

---

## 1. Resumen ejecutivo

Aplicación web **SSR (server-side rendering)** pequeña (~500 líneas propias) que muestra un catálogo de viajes y permite a los visitantes publicar testimonios. Stack: **Node.js (ESM) + Express 4 + Sequelize 7.0.0-alpha.4 + MySQL (mysql2 2.3.3) + Pug 3 + Bootstrap 4.2.1**.

Estado general: es una base limpia y fácil de entender (MVC sencillo), pero con **varios fallos funcionales visibles**, **dependencias con vulnerabilidades críticas**, **ausencia total de tests** y **un modelo de datos sin tipos ni relaciones**. Lo más importante:

| # | Hallazgo | Impacto |
|---|----------|---------|
| 1 | La imagen del detalle de viaje está rota (`destinos_canada.jpg_ln`) | Visible en todas las fichas |
| 2 | Un slug inexistente o un error de BD deja la petición **colgada** o devuelve 500 en vez de 404 | Robustez |
| 3 | Todos los viajes del seed son de 2025: la sección "Próximos viajes" sólo muestra viajes **ya pasados** | Lógica de negocio |
| 4 | `mysql2 2.3.3` tiene avisos **críticos (RCE)**; 10 vulnerabilidades en producción según `npm audit` | Seguridad |
| 5 | El formulario de testimonios publica sin moderación, sin CSRF ni límite de envíos, y peta si falta un campo | Seguridad / spam |
| 6 | README desalineado con el código (`.env` vs `variables.env`, `DB_*` vs `BD_*`, puerto 3000 vs 4000, scripts SQL inexistentes) | Onboarding |

**Contexto del proyecto**: es una **pieza de portafolio** (README, línea 5), no un producto para clientes reales. Por tanto el "valor" de cada mejora se mide por **lo que demuestra a quien lo evalúa** (reclutador, tutor de prácticas, entrevistador técnico) y por **lo fácil que es probarlo**, no por ingresos o conversión. Esto cambia la priorización: pesan más la corrección visible, los tests, el arranque local en un comando y la legibilidad del código que funcionalidades de negocio. El reclutador **descarga el proyecto y lo ejecuta en local** para inspeccionarlo; no habrá despliegue público, así que quedan fuera de alcance RGPD, despliegue y protección frente a abuso externo.

La evolución recomendada es: **(1) que funcione impecable al primer vistazo** (fallos visibles + dependencias + README fiel), **(2) que sea fácil de probar** (Docker Compose con datos de ejemplo, `npm test`, CI con badge), **(3) demostrar competencias backend** con funcionalidades acotadas: relaciones entre modelos (testimonios por viaje), autenticación y autorización (panel admin con moderación), transacciones y concurrencia (reservas con control de plazas).

---

## 2. Arquitectura actual

### 2.1 Estructura

```text
index.js                      # Arranque: dotenv, validación env, Express, middlewares, errores, listen
config/db.js                  # Instancia Sequelize (MySQL, pool 5, timestamps: false)
routes/index.js               # 6 rutas (5 GET + 1 POST)
controllers/
  paginasController.js        # inicio, nosotros, viajes, detalle, testimoniales (GET)
  testimonialController.js    # guardarTestimonial (POST)
models/
  Viaje.js                    # tabla viajes
  Testimoniales.js            # tabla testimoniales
views/                        # Pug: layout/index + header/footer + bloques reutilizables
  layout/bloque_viajes.pug    # tarjetas de viajes (usado en inicio y /viajes)
  layout/bloque_testimoniales.pug
public/                       # bootstrap.css 4.2.1, style.css, imágenes
db/sql.db                     # Script SQL (es texto SQL, no SQLite) con esquema + seed
variables.env                 # Credenciales (ignorado por git ✔)
```

### 2.2 Flujo de una petición

```
Navegador → Express
  → middleware locals (actualYear, nombresitio)
  → urlencoded / json
  → static ./public
  → router → controlador → Modelo Sequelize → MySQL
           → res.render(vista Pug, datos)
  → (si next(err)) handler 500 texto plano
  → 404 texto plano
```

### 2.3 Patrones y convenciones observadas

- **MVC clásico** sin capa de servicios: los controladores llaman directamente a los modelos.
- **ESM** (`"type": "module"`), exports nombrados en controladores/modelos, `export default` para router y db.
- Nombres en **español** (`paginaInicio`, `guardarTestimonial`, `BD_NOMBRE`), camelCase en JS, snake_case en columnas (`fecha_ida`).
- Las vistas reciben siempre `pagina` (título) y opcionalmente `clase` (clase del `<body>`).
- Reutilización de vistas mediante `include` de bloques (`bloque_viajes`, `bloque_testimoniales`).
- Validación de formularios **manual** en el controlador, devolviendo `errores[]` y los valores para repintar el formulario.

Cualquier evolución debería respetar estas convenciones (nombres en español, bloques Pug reutilizables, controladores por área).

### 2.4 Modelo de datos

```sql
viajes        (id, titulo, precio VARCHAR, fecha_ida DATETIME, fecha_vuelta DATETIME,
               imagen, descripcion VARCHAR(255), disponibles VARCHAR, slug)
testimoniales (id, nombre, correo, mensaje VARCHAR(255))
```

- Sin relaciones, sin índices (ni siquiera `UNIQUE` en `slug`), todas las columnas `NULL`.
- `precio` y `disponibles` son texto; `descripcion` y `mensaje` limitados a 255 caracteres.
- Sin `timestamps` (desactivados globalmente en `config/db.js`) → no se sabe cuándo se escribió un testimonio.
- El seed agrupa los testimonios **por destino** (comentarios `-- Testimoniales de Canadá`…) pero el esquema no lo refleja: es una relación implícita que falta.

### 2.5 Integraciones externas

Sólo Google Fonts (CSS). No hay API REST, ni pasarela de pago, ni correo, ni autenticación.

---

## 3. Inventario de funcionalidades existentes

| Ruta | Controlador | Qué hace | Vista |
|------|-------------|----------|-------|
| `GET /` | `paginaInicio` | 3 viajes + 3 testimonios (en paralelo con `Promise.all`), bloque de descuento **fijo** en la plantilla | `inicio.pug` |
| `GET /nosotros` | `paginaNosotros` | Página estática (lorem ipsum) | `nosotros.pug` |
| `GET /viajes` | `paginaViajes` | Todos los viajes | `viajes.pug` |
| `GET /viajes/:slug` | `paginaDetalleViaje` | Ficha de un viaje por slug | `viaje.pug` |
| `GET /testimoniales` | `paginaTestimoniales` | Todos los testimonios + formulario | `testimoniales.pug` |
| `POST /testimoniales` | `guardarTestimonial` | Valida campos no vacíos, guarda y redirige (PRG) | `testimoniales.pug` |

Infraestructura transversal en `index.js`: validación de variables de entorno al arrancar, logging de conexión a BD, handler de errores 500, 404, captura de `unhandledRejection` / `uncaughtException`.

**No existe**: autenticación, panel de administración, reservas, búsqueda, paginación, API, tests, migraciones, Docker, CI.

---

## 4. Evaluación técnica y problemas detectados

### 4.1 Errores funcionales (verificados en el código)

| ID | Ubicación | Problema | Consecuencia |
|----|-----------|----------|--------------|
| B1 | `views/viaje.pug:7` | `src=/img/destinos/${viaje.imagen}_ln` con `imagen = 'destinos_canada.jpg'` genera `destinos_canada.jpg_ln`; el fichero real es `destinos_canada_ln.jpg` (introducido en el commit `ad70c41`) | Imagen rota en todas las fichas |
| B2 | `paginasController.js:60-73` | Si el slug no existe, `viaje` es `null` y Pug lanza `TypeError` | 500 en lugar de 404 |
| B3 | `paginasController.js` (`catch` en inicio, testimoniales, detalle) y `testimonialController.js:46` | Los `catch` sólo hacen `console.log` y **no responden** | La petición queda colgada hasta timeout |
| B4 | `paginasController.js:34-43` | `paginaViajes` no tiene `try/catch`; Express 4 no captura promesas rechazadas | `unhandledRejection` + petición colgada |
| B5 | `testimonialController.js:11-19` | `nombre.trim()` sin comprobar que exista | Un POST sin ese campo provoca excepción (y B3) |
| B6 | `testimonialController.js` / `sql.db` | No se limita la longitud de `mensaje`; la columna es `VARCHAR(255)` | Mensajes largos → error de BD (o truncado si MySQL no está en modo estricto; **no verificado**) |
| B7 | `views/layout/index.pug:1` | `<doctype html` (con `<`) se emite como texto literal en vez de `<!DOCTYPE html>` | Navegador en *quirks mode*; HTML inválido |
| B8 | `index.pug:2` | `lang="en"` con contenido en español | Accesibilidad / SEO |
| B9 | `bloque_testimoniales.pug:5-8` | `.card.body` (debería ser `.card-body`) y `blockquote` vacío con el `p` fuera | Maquetación incorrecta de las tarjetas |
| B10 | `viaje.pug`, `bloque_viajes.pug` | Fechas impresas con `Date.toString()` crudo | "Sun Jun 15 2025 08:00:00 GMT+0200…" |
| B11 | `inicio.pug:20-28` | Oferta "5% Canadá, marzo 2022, $2,500 USD" **hardcodeada**, incoherente con los datos (precio 38000) | Contenido falso/caducado |
| B12 | Datos + `paginaViajes` | Se listan todos los viajes sin filtrar por fecha ni ordenar; con fecha actual (11/2026) todos son pasados | "Próximos viajes" engañoso |
| B13 | `paginaInicio` | `findAll({limit: 3})` sin `order` | Selección arbitraria/no determinista |
| B14 | `viaje.pug:26` vs `inicio.pug:28` | Moneda incoherente ("Dolares", "$ USD") y sin formato | Presentación |
| B15 | `nosotros.pug` | Tres bloques titulados "Seguridad" y todo lorem ipsum | Contenido incompleto |

### 4.2 Seguridad

- **Dependencias**: `npm audit --omit=dev` → 10 vulnerabilidades (2 críticas, 5 altas). Las críticas: `mysql2 2.3.3` (RCE / inyección de código, se corrige en 3.x, cambio *major*) y `proxy-addr` (transitiva de Express, se corrige con `npm audit fix`). Altas en `lodash`, `moment`, `dottie`, `validator`, `semver` (transitivas de Sequelize).
- **Sequelize 7.0.0-alpha.4** en producción: versión *alpha* abandonada (la línea 7 se publicó después como `@sequelize/core`). Se recomienda **Sequelize 6 estable**: el código usa sólo `define`, `findAll`, `findOne`, `create`, `authenticate`, compatibles con v6 (a verificar con tests tras el cambio).
- **Formulario público**: sin token CSRF, sin *rate limiting*, sin moderación. Al ejecutarse sólo en local no hay riesgo real de spam, pero un revisor técnico sí lo detectará como ausencia de buenas prácticas.
- **Validación**: sólo "no vacío"; el correo no se valida, no hay límites de longitud. La salida está escapada por Pug (`#{}` / `=`), así que **no se ha detectado XSS**.
- **Cabeceras**: no hay `helmet`; Express expone `X-Powered-By`.
- **Configuración**: `operatorAliases` (`config/db.js:19`) está mal escrito (sería `operatorsAliases`) y es una opción obsoleta; se ignora silenciosamente.
- Positivo: `variables.env` está en `.gitignore`; las consultas usan el ORM con parámetros (sin SQL concatenado).

### 4.3 Mantenibilidad, rendimiento y deuda técnica

- `dotenv` está en `devDependencies` pero se usa en tiempo de ejecución → `npm ci --omit=dev` rompería el arranque. Además se carga dos veces (`index.js` y `config/db.js`).
- `console.log(viajes)` en `paginaViajes` vuelca objetos Sequelize completos en cada petición.
- Validación de entorno en `index.js` ocurre **después** de importar `config/db.js` (los `import` se evalúan antes), por lo que la instancia de Sequelize se crea antes de validar. Funciona, pero el orden comentado ("ANTES de todo") no es real.
- SVG de iconos duplicados en `viaje.pug` y `bloque_viajes.pug` → candidatos a *mixin* Pug.
- Sin migraciones: el esquema vive en un script manual (`db/sql.db`, extensión confusa).
- Rendimiento: `findAll()` sin límite en `/viajes` y `/testimoniales` (crece sin cota). Volumen actual irrelevante; el riesgo aparece con testimonios abiertos al público. `bootstrap.css` completo sin minificar es aceptable aquí.
- Errores mostrados en texto plano, sin vistas 404/500 coherentes con el diseño.
- Node: el README pide Node 16 (EOL); el entorno local usa Node 24.19.0.

### 4.4 Tests

**Cobertura: 0 %.** No hay framework de tests, ni script `test`, ni linter. Node 24 incluye `node:test`, lo que permite empezar sin dependencias de runner.

### 4.5 Cambios locales sin commitear

`package.json` y `package-lock.json` están modificados: reordenación de claves (típica de npm reciente) y subida de `express` 4.17.2→4.22.3, `pug` 3.0.2→3.0.4, `nodemon` 2.0.15→2.0.22. Parecen el resultado de un `npm audit fix`/`npm install`; conviene revisarlos y commitearlos por separado.

---

## 5. Oportunidades de mejora detectadas

1. **Corregir B1–B15** — son baratos y muy visibles.
2. **Tipar el modelo** (`precio DECIMAL`, `disponibles INT`, `descripcion TEXT`, `slug UNIQUE`) — habilita ordenar, filtrar y descontar plazas.
3. **Hacer explícita la relación testimonio ↔ viaje** que ya existe en los datos de ejemplo.
4. **Sustituir contenido hardcodeado** (oferta, slider "Rio de Janeiro") por datos de la BD.
5. **Gestión de errores centralizada** (wrapper async o Express 5) y vistas 404/500.
6. **Base de calidad**: tests de integración, migraciones, Docker Compose con MySQL, CI.
7. **Panel de gestión**: el propio README lo lista en "Posibles mejoras" y hoy cualquier cambio de catálogo exige SQL manual.

---

## 6. Catálogo de nuevas funcionalidades

### F1 · Próximos viajes reales (filtrado, orden y formato)
- **Objetivo**: que `/viajes` e inicio muestren sólo viajes futuros ordenados por fecha, con fechas y precios formateados.
- **Problema**: B10, B12, B13, B14. Hoy todo lo listado ya ha ocurrido.
- **Valor**: información veraz; base para ofertas y reservas.
- **Integración**: `paginaInicio`, `paginaViajes` (where `fecha_ida >= hoy`, `order`), helpers en `res.locals` para Pug.
- **Archivos**: `controllers/paginasController.js`, `index.js` (helpers), `views/layout/bloque_viajes.pug`, `views/viaje.pug`, nueva migración de tipos, `db/sql.db` (fechas del seed relativas o en 2027).
- **Dependencias**: ninguna (`Intl.DateTimeFormat` / `Intl.NumberFormat` nativos, `Op` de Sequelize).
- **Complejidad**: baja. **Riesgos**: cambiar tipos de columna exige migrar datos existentes (`precio` texto → número).

### F2 · Testimonios vinculados a un viaje
- **Objetivo**: cada testimonio pertenece a un viaje; la ficha del viaje muestra sus opiniones.
- **Problema**: la relación existe en el seed pero no en el esquema; la ficha de viaje no tiene prueba social.
- **Valor**: el usuario ve opiniones del destino que está mirando.
- **Integración**: `Viaje.hasMany(Testimonial)` / `Testimonial.belongsTo(Viaje)`; `<select>` de viaje en el formulario; `bloque_testimoniales` reutilizado en `viaje.pug`.
- **Archivos**: `models/` (nuevo `models/index.js` para asociaciones), ambos controladores, `testimoniales.pug`, `viaje.pug`, migración `viaje_id` FK + `creado_en`.
- **Dependencias**: ninguna. **Complejidad**: baja-media. **Riesgos**: testimonios ya existentes sin viaje → `viaje_id NULL` permitido o asignación por migración.

### F3 · Moderación de testimonios + panel de administración (CRUD de viajes)
- **Objetivo**: zona `/admin` con login para aprobar/rechazar testimonios y crear/editar/borrar viajes.
- **Problema**: publicación sin control y catálogo sólo editable por SQL; el proyecto no muestra ninguna competencia de autenticación/autorización.
- **Valor**: la agencia gestiona su contenido sin tocar la BD.
- **Integración**: nuevo router `routes/admin.js`, `controllers/adminController.js`, middleware de autenticación; los listados públicos filtran `estado = 'aprobado'`.
- **Dependencias nuevas**: `express-session` (+ almacén de sesión; `connect-session-sequelize` reutilizaría la BD), `bcrypt` (o `node:crypto.scrypt` para evitar dependencia nativa), protección CSRF (p. ej. `csrf-csrf`).
- **Complejidad**: media-alta. **Riesgos**: superficie de ataque nueva (login), subida de imágenes si se añade (empezar con selección de imágenes existentes).

### F4 · Solicitud de reserva con control de plazas
- **Objetivo**: formulario en la ficha del viaje para solicitar N plazas; descuenta `disponibles` de forma atómica.
- **Problema**: `disponibles` es un número decorativo que nunca cambia; no hay ningún canal de conversión.
- **Valor**: convierte el catálogo en un producto; el admin (F3) ve las solicitudes.
- **Integración**: nueva tabla `reservas`, `POST /viajes/:slug/reservas`, transacción Sequelize con bloqueo de fila.
- **Dependencias**: ninguna obligatoria; correo de confirmación opcional (`nodemailer`) en fase posterior. **Sin pagos** en esta fase.
- **Complejidad**: media. **Riesgos**: concurrencia (resuelto con transacción + `SELECT … FOR UPDATE`).

### F5 · Oferta destacada dinámica
- **Objetivo**: el bloque "descuento" de inicio sale de la BD (`descuento`, `destacado` en `viajes`).
- **Problema**: B11.
- **Integración**: `paginaInicio` consulta el viaje destacado; `inicio.pug` lo pinta (y el slider puede usar el mismo viaje). Editable desde F3.
- **Complejidad**: baja. **Riesgos**: definir qué pasa si no hay ninguno destacado (ocultar bloque).

### F6 · Búsqueda, filtros y paginación
- **Objetivo**: `/viajes?q=&precioMax=&mes=` y `/testimoniales?pagina=N`.
- **Problema**: listados sin límite y sin forma de encontrar un destino.
- **Integración**: query params en controladores, `findAndCountAll` con `limit/offset`, nuevo bloque Pug de paginación.
- **Dependencias**: ninguna. **Complejidad**: baja-media (depende de F1 por los tipos numéricos/fecha). **Riesgos**: validar y acotar parámetros.

### F7 · SEO y accesibilidad básicos
- `lang="es"`, `meta description` por página (descripción del viaje), `alt` con el título del viaje, títulos de "Nosotros" reales, `sitemap.xml` generado desde `viajes`.
- **Complejidad**: baja. Sin dependencias.

---

## 7. Priorización (criterio de portafolio)

"Impacto" = lo que aporta a la impresión de quien descarga, ejecuta en local e inspecciona el proyecto. Escala 1–5.

| Prioridad | Elemento | Impacto | Esfuerzo | Justificación (portafolio) |
|-----------|----------|:------:|:-------:|---------------|
| P0 | Correcciones B1–B9, B11, B15 + gestión de errores | 5 | 1 | Una imagen rota, un lorem ipsum o una página colgada es lo primero que ve el evaluador |
| P0 | README fiel + `variables.env.example` + Docker Compose con seed | 5 | 2 | Quien evalúa debe poder arrancarlo en un comando; hoy el README no coincide con el código |
| P0 | Dependencias sin vulnerabilidades críticas | 4 | 2 | GitHub muestra alertas de Dependabot en el propio repo |
| P1 | Tests de integración + GitHub Actions (badge) | 5 | 2 | Señal muy valorada en perfiles junior; hoy 0 % |
| P1 | F1 Próximos viajes reales (con datos de ejemplo siempre futuros) | 4 | 2 | Evita que el reclutador vea viajes caducados al ejecutarlo |
| P2 | F2 Testimonios por viaje | 4 | 2 | Demuestra relaciones/asociaciones en Sequelize |
| P2 | F3 Admin + moderación | 5 | 4 | Demuestra autenticación, sesiones, CSRF, CRUD |
| P2 | F5 Oferta dinámica | 2 | 1 | Elimina contenido incoherente |
| P3 | F4 Reservas (simuladas) | 4 | 3 | Demuestra transacciones y concurrencia; sin pagos ni datos reales |
| P3 | F6 Búsqueda/paginación, F7 SEO/accesibilidad | 2–3 | 1–2 | Pulido; intercalables |

**Se rebaja o descarta** por ser propio de un producto real: pasarela de pagos, notificaciones por correo, RGPD/privacidad, despliegue público, escalado y caché. *Rate limiting* queda como pulido opcional.

---

## 8. Hoja de ruta

### Inmediato (1–2 días) — "que no falle nada visible"
- Commitear/revisar los cambios pendientes de `package.json`.
- B1 (imagen detalle), B2 (404 por slug), B3–B5 (todas las rutas responden ante error), B7–B9 (doctype, lang, tarjetas).
- Sustituir lorem ipsum y la oferta hardcodeada (B11, B15) por textos coherentes de la agencia ficticia.
- `dotenv` a `dependencies`; eliminar `console.log(viajes)` y `operatorAliases`.
- Actualizar `mysql2` a 3.x y Sequelize a 6.x estable; `npm audit fix`.
- README fiel al código (`variables.env`, prefijo `BD_`, puerto 4000, `db/sql.db`) + `variables.env.example`.

### Corto plazo (1–2 semanas) — "fácil de probar y con calidad demostrable"
- Docker Compose (app + MySQL con el seed): `docker compose up` y listo.
- Tests de integración (`node:test` + `supertest`) para las 6 rutas + GitHub Actions con badge en el README.
- F1 con seed de fechas relativas a hoy (los datos nunca caducan, ejecute quien lo ejecute); vistas 404/500; validación completa del formulario.
- Sección "Cómo probarlo" en el README: credenciales de admin de ejemplo, rutas a visitar y `npm test`.

### Medio plazo (1–2 meses) — "demostrar competencias backend"
- Migraciones (Sequelize CLI o `umzug`) con tipos correctos y `slug UNIQUE`.
- F2 (asociaciones) y F3 (auth, sesiones, CSRF, moderación) con usuario admin creado por el seed.
- `helmet` como buena práctica; *rate limiting* opcional.
- Sección en el README "Decisiones técnicas" que explique el porqué de cada mejora (es lo que se comenta en una entrevista).

### Largo plazo (opcional)
- F4 reservas **simuladas** (transacción + bloqueo de fila) como muestra de concurrencia.
- Migrar a **Express 5** (captura nativa de promesas rechazadas; las rutas actuales son compatibles).
- Mixins Pug para iconos/tarjetas; F6 y F7.

---

## 9. Plan técnico de implementación (funcionalidades clave)

### 9.0 Base común: gestión de errores (requisito de todo lo demás)

```js
// utils/asyncHandler.js
export const asyncHandler = fn => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
```

- Envolver cada controlador en `routes/index.js` y eliminar los `try/catch` que sólo hacen `console.log`.
- Handler 404 renderiza `views/404.pug`; handler 500 renderiza `views/500.pug` (sin stack en producción).
- `paginaDetalleViaje`: `if (!viaje) return next();` → cae en el 404.

**Criterios de aceptación**: `GET /viajes/no-existe` → 404 con layout; con la BD caída, todas las rutas devuelven 500 en < 1 s; ninguna petición queda colgada.

### 9.1 F1 · Próximos viajes reales

**Base de datos (migración)**
```sql
ALTER TABLE viajes
  MODIFY precio DECIMAL(10,2) NOT NULL,
  MODIFY disponibles INT UNSIGNED NOT NULL DEFAULT 0,
  MODIFY descripcion TEXT,
  MODIFY slug VARCHAR(255) NOT NULL,
  ADD UNIQUE INDEX ux_viajes_slug (slug),
  ADD INDEX ix_viajes_fecha_ida (fecha_ida);
```
Actualizar `models/Viaje.js` con `DECIMAL`, `INTEGER`, `TEXT`, `allowNull: false`, `unique: true`. Ajustar el seed a fechas futuras.

**Backend**
- `paginaViajes`: `Viaje.findAll({ where: { fecha_ida: { [Op.gte]: new Date() } }, order: [['fecha_ida','ASC']] })`.
- `paginaInicio`: mismo filtro con `limit: 3`.
- La ficha (`/viajes/:slug`) sigue accesible para viajes pasados pero muestra "Viaje finalizado".
- Helpers en el middleware de `res.locals` de `index.js`: `formatearFecha` (`Intl.DateTimeFormat('es-ES')`) y `formatearPrecio` (`Intl.NumberFormat('es-ES', {style:'currency', currency: <moneda>})`). **Falta información**: la moneda real del negocio (el código mezcla "Dolares" y "USD").

**Frontend**: `bloque_viajes.pug` y `viaje.pug` usan los helpers; corregir la ruta de imagen (B1) derivando `_ln` antes de la extensión o guardando ambas rutas.

**Tests**: un viaje pasado no aparece en `/viajes`; orden ascendente; formato de fecha en el HTML.

**Aceptación**: `/viajes` sólo lista viajes con `fecha_ida >= hoy`, ordenados; fechas tipo "15 jun 2027"; precios con separador de miles y moneda.

### 9.2 F2 · Testimonios vinculados a viaje

**Base de datos**
```sql
ALTER TABLE testimoniales
  ADD viaje_id INT UNSIGNED NULL,
  ADD creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  MODIFY mensaje VARCHAR(500) NOT NULL,
  ADD CONSTRAINT fk_testimoniales_viaje FOREIGN KEY (viaje_id)
      REFERENCES viajes(id) ON DELETE SET NULL;
```
Migración de datos: asignar `viaje_id` a los 30 testimonios del seed según su bloque de destino.

**Modelos**: nuevo `models/index.js` que importe ambos modelos y declare `Viaje.hasMany(Testimonial, { foreignKey: 'viaje_id' })` / `Testimonial.belongsTo(Viaje, { foreignKey: 'viaje_id' })`; los controladores importan desde ahí.

**Backend**
- `paginaDetalleViaje`: `Viaje.findOne({ where: { slug }, include: { model: Testimonial, limit: 6 } })` (o dos consultas en paralelo con `Promise.all`, coherente con `paginaInicio`).
- `paginaTestimoniales` y `guardarTestimonial`: cargar la lista de viajes para el `<select>`; validar que `viaje_id` existe.
- Listados ordenados por `creado_en DESC`.

**Frontend**: `<select name="viaje_id">` en `testimoniales.pug`; `include ./layout/bloque_testimoniales` en `viaje.pug`; mostrar el destino en cada tarjeta.

**Validaciones**: `nombre` 2–60, `correo` con formato válido y ≤ 254, `mensaje` 10–500, `viaje_id` entero existente. Comprobar `typeof === 'string'` antes de `trim()` (B5).

**Tests**: POST válido crea registro asociado; POST sin campos → 200 con errores (no 500); `viaje_id` inexistente rechazado; la ficha muestra sólo sus testimonios.

**Aceptación**: la ficha de cada viaje lista sus opiniones; el formulario exige elegir viaje; mensajes > 500 caracteres se rechazan con aviso.

### 9.3 F3 · Admin + moderación

**Arquitectura**
```
routes/admin.js  (montado en /admin)
  GET  /admin/login           POST /admin/login        POST /admin/logout
  GET  /admin                 (resumen: pendientes, viajes)
  GET  /admin/testimoniales   POST /admin/testimoniales/:id/aprobar | /rechazar
  GET  /admin/viajes          GET|POST /admin/viajes/nuevo
  GET|POST /admin/viajes/:id/editar   POST /admin/viajes/:id/eliminar
middleware/auth.js  → requiereAdmin (redirige a /admin/login)
controllers/adminController.js
views/admin/*.pug   (layout propio que extiende layout/index o uno simplificado)
```

**Base de datos**
```sql
CREATE TABLE usuarios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE testimoniales
  ADD estado ENUM('pendiente','aprobado','rechazado') NOT NULL DEFAULT 'pendiente';
-- los testimonios existentes del seed → 'aprobado'
```
Alta del primer admin mediante script CLI (`scripts/crear-admin.js`), nunca desde la web.

**Flujo**: visitante envía testimonio → `pendiente` → mensaje "Gracias, se publicará tras revisión" → admin aprueba → aparece en inicio, `/testimoniales` y ficha.

**Seguridad**
- Contraseñas con `bcrypt` (coste ≥ 12) o `crypto.scrypt`.
- Sesión: cookie `httpOnly`, `sameSite=lax`, `secure` en producción, `SESSION_SECRET` en `variables.env`, regenerar ID al iniciar sesión.
- CSRF en **todos** los formularios POST (incluido el público).
- Límite de intentos de login (`express-rate-limit`).
- Todas las acciones de cambio por POST, nunca GET.
- Validar slug único y generarlo a partir del título.

**Tests**: rutas `/admin/*` sin sesión → redirección a login; login incorrecto → error genérico; un testimonio pendiente no aparece en público; aprobar lo hace aparecer; POST sin token CSRF → 403.

**Aceptación**: el admin gestiona viajes y testimonios sin SQL; ningún testimonio nuevo se publica sin aprobación.

### 9.4 F4 · Reservas (resumen)

- Tabla `reservas (id, viaje_id FK, nombre, correo, telefono, plazas INT, estado ENUM('solicitada','confirmada','cancelada'), creado_en)`.
- `POST /viajes/:slug/reservas`: dentro de `db.transaction()`, `Viaje.findOne({ where:{slug}, lock: t.LOCK.UPDATE, transaction: t })`, comprobar `disponibles >= plazas`, `decrement('disponibles', { by: plazas, transaction: t })`, crear la reserva.
- Validaciones: `plazas` 1–10 (configurable), viaje futuro, CSRF.
- Vista de reservas en el admin (F3); cancelar devuelve plazas en la misma transacción.
- **Tests**: dos reservas concurrentes que superan el cupo → sólo una tiene éxito; viaje pasado → rechazo.
- **Fuera de alcance**: cobros online y correos de confirmación (no aportan a un proyecto de portafolio).
### 9.5 Estrategia de tests

- Runner: `node:test` (incluido en Node 24) + `supertest` (nueva devDependency).
- Separar `app` de `listen`: exportar la app desde un `app.js` y dejar `index.js` sólo para arrancar → permite testear sin abrir puerto.
- BD de test: MySQL en Docker con migraciones + seed (recomendado, mismo motor que producción). SQLite en memoria es más rápido pero diverge en tipos/`FOR UPDATE`.
- Script: `"test": "node --test"`.

---

## 10. Recomendaciones estratégicas

0. **Optimizar para quien evalúa**: el repositorio es la carta de presentación. Primer vistazo sin errores, arranque en un comando, tests visibles en CI y un README que explique decisiones valen más que añadir muchas funcionalidades.
1. **Estabilizar antes de crecer**: P0 completo (errores, dependencias, README) antes de cualquier funcionalidad; hoy un fallo de BD deja la página colgada y GitHub muestra dependencias con RCE conocido.
2. **Modelar el dominio de verdad**: tipos numéricos/fecha, relaciones y migraciones son el cimiento de F1–F6; sin ellos cada funcionalidad nueva añade parches.
3. **Reutilizar lo que ya hay**: bloques Pug (`bloque_viajes`, `bloque_testimoniales`), patrón de validación con `errores[]` + repintado, `Promise.all` para consultas paralelas, el middleware de `res.locals` para helpers. No hace falta introducir un framework de frontend ni una API REST: el SSR actual es adecuado para el alcance.
4. **Seguridad proporcional**: en cuanto exista F3 (login), CSRF, sesiones seguras y rate limiting dejan de ser opcionales.
5. **Mantener la simplicidad**: evitar capas (servicios, repositorios) hasta que F4 lo justifique; incorporar dependencias sólo cuando una funcionalidad concreta las requiera (todas las listadas arriba están asociadas a una funcionalidad).
6. **Documentación viva**: README, `variables.env.example` y script de seed deben reflejar exactamente cómo arranca el proyecto; es lo primero que ve quien evalúa el portafolio.

### Información que falta (a confirmar)

- Moneda a mostrar (decisión estética al ser una agencia ficticia: el seed usa 29 000–42 000 sin unidad y la plantilla dice "Dolares"/"USD"; sugerencia: EUR con precios realistas).
- Comportamiento de MySQL ante textos > 255 caracteres (depende del `sql_mode` del servidor; no se ha ejecutado la aplicación contra una BD durante el análisis).
