# 21 — Registro de decisiones de arquitectura (ADR)

Decisiones tomadas por el Tech Lead para el MVP de Raiden. Cada ADR sigue el formato Contexto, Decisión, Alternativas consideradas, Consecuencias, Estado. Las migraciones asociadas se describen en [20-migration](./20-migration.md). Un ADR solo cambia de estado mediante otro ADR que lo sustituya.

## Índice

| ADR | Título | Estado | Fecha |
|---|---|---|---|
| [001](#adr-001--astro-frente-a-nextjs) | Astro frente a Next.js | Aceptada | 2026-08 |
| [002](#adr-002--estático-ssg-frente-a-ssr) | Estático (SSG) frente a SSR | Aceptada | 2026-08 |
| [003](#adr-003--islas-preact) | Islas Preact | Aceptada | 2026-08 |
| [004](#adr-004--sin-tailwind) | Sin Tailwind | Aceptada | 2026-08 |
| [005](#adr-005--repositorio-json-frente-a-supabase-en-el-mvp) | Repositorio JSON frente a Supabase en el MVP | Aceptada | 2026-08 |
| [006](#adr-006--nanostores-para-el-estado) | nanostores para el estado | Aceptada | 2026-08 |
| [007](#adr-007--enlace-whatsapp-frente-a-business-api) | Enlace WhatsApp frente a Business API | Aceptada | 2026-08 |
| [008](#adr-008--sin-pagos-online) | Sin pagos online | Aceptada | 2026-08 |
| [009](#adr-009--cloudflare-pages) | Cloudflare Pages | Aceptada | 2026-08 |
| [010](#adr-010--fuentes-de-sistema) | Fuentes de sistema | Aceptada | 2026-08 |
| [011](#adr-011--sin-cdn-de-imágenes) | Sin CDN de imágenes | Aceptada | 2026-08 |
| [012](#adr-012--nombre-provisional-raiden) | Nombre provisional "Raiden" | Provisional | 2026-08 |
| [015](#adr-015--catálogo-real-raiden-bicimotos-trimotos-y-repuestos) | Catálogo real RAIDEN | Aceptada | 2026-10 |
| [016](#adr-016--solo-contenido-real-reseñas-de-google-maps-tiempo-de-lectura-calculado-ficha-por-versión) | Solo contenido real | Aceptada | 2026-10 |
| [017](#adr-017--promociones-edición-eg-motors-separadas-del-catálogo-raiden-galería-de-clientes-1-a-1-logos-de-pago) | Promociones EG Motors | Aceptada | 2026-10 |
| [018](#adr-018--panel-de-administración-ligero-sobre-git-cloudflare-access--pages-functions--api-de-github) | Panel de administración ligero sobre git | Aceptada | 2026-10 |

Estados posibles: Propuesta, Aceptada, Provisional, Sustituida por ADR-nnn, Revertida.

---

## ADR-001 — Astro frente a Next.js

**Contexto.** Showroom de catálogo mobile-first con presupuesto de JS < 60 KB gz en ficha de producto, SEO como canal principal y coste cero de hosting. La interactividad se limita a carrito, configurador, comparador y finder.

**Decisión.** Astro 7 con TypeScript strict. Ver [01-architecture](./01-architecture.md).

**Alternativas consideradas.**
- Next.js (App Router): hidratación completa por defecto, runtime de React ~85 KB gz antes de código propio; mejor encaje en Vercel que en Cloudflare Pages.
- SvelteKit: buen rendimiento, pero obliga a un único framework de componentes y a SSR-first.
- Eleventy + JS manual: sin islas tipadas ni optimización de imágenes integrada.

**Consecuencias.** HTML sin JS por defecto; islas solo donde hay interacción. Content collections para el catálogo JSON. Menor ecosistema de componentes listos; el Design System es propio (ADR-004).

**Estado.** Aceptada.

## ADR-002 — Estático (SSG) frente a SSR

**Contexto.** El catálogo cambia pocas veces al día; no hay sesión de usuario ni stock en tiempo real en el MVP. SSR exige un adapter y acopla al runtime del proveedor.

**Decisión.** `output: 'static'` sin adapter. Cualquier hosting de ficheros estáticos sirve `dist/`.

**Alternativas consideradas.**
- SSR con `@astrojs/cloudflare` desde el inicio: TTFB dependiente de Workers, más superficie de fallo, sin beneficio para páginas que no cambian.
- Híbrido inmediato: innecesario sin rutas dinámicas.

**Consecuencias.** Máxima portabilidad y caché. Cambios de datos requieren rebuild (1–2 min). Cuando existan `/admin` o stock vivo se añade adapter y se marcan páginas concretas con `prerender = false` ([20-migration](./20-migration.md) ruta b).

**Estado.** Aceptada.

## ADR-003 — Islas Preact

**Contexto.** Cuatro componentes interactivos (drawer de carrito, añadir-al-carrito/configurador, comparador, finder) necesitan estado compartido y reactividad. El presupuesto de JS es estricto.

**Decisión.** `@astrojs/preact` con `compat: false`. Directivas: `client:load` solo para el botón de carrito en cabecera; `client:visible` para configurador y comparador; `client:idle` para el drawer y el finder.

**Alternativas consideradas.**
- React: ~40 KB gz más que Preact sin aportar nada al caso de uso.
- Solid/Svelte: válidos, pero Preact comparte modelo mental con React, que es el que conoce el equipo.
- Vanilla JS con Web Components: sin reactividad declarativa; más código propio que mantener.

**Consecuencias.** Runtime de ~4 KB gz. Sin `preact/compat`, no se pueden usar librerías React; se asume. Los componentes Preact viven en `src/islands/` y no se mezclan con `.astro`.

**Estado.** Aceptada.

## ADR-004 — Sin Tailwind

**Contexto.** Design System propio con tokens (colores, tipografía fluida, espaciado de 4 px, radios, sombras) definido en [02-design-system](./02-design-system.md). Estilo premium con control fino de cada componente.

**Decisión.** CSS custom properties en `src/styles/tokens.css`, `base.css`, `components.css`; estilos scoped en componentes Astro. Sin Tailwind ni librerías UI.

**Alternativas consideradas.**
- Tailwind: productividad inicial alta, pero los tokens se duplican en la config, las clases largas dificultan la revisión de diseño y añade paso de build.
- Open Props / UnoCSS: dependencias adicionales para lo que cubre un fichero de tokens.

**Consecuencias.** CSS total estimado < 25 KB gz. El Designer y el Frontend comparten un único origen de verdad. Obliga a disciplina de nomenclatura (BEM ligero) documentada en [04-frontend](./04-frontend.md).

**Estado.** Aceptada.

## ADR-005 — Repositorio JSON frente a Supabase en el MVP

**Contexto.** Decenas de productos, editados por el equipo técnico; no hay admin ni pedidos persistidos en el MVP. Supabase Free existe como destino futuro.

**Decisión.** Interfaz `ProductRepository` con implementación `JsonProductRepository` sobre content collections (`src/content/products/*.json`). Git actúa como CMS. `SupabaseProductRepository` queda como adaptador planificado.

**Alternativas consideradas.**
- Supabase desde el día uno: añade dependencia externa al build, claves y latencia sin beneficio hasta que exista admin.
- CMS headless (Sanity, Contentful): coste o límites de plan, lock-in de esquema.

**Consecuencias.** Cambios de catálogo pasan por PR con validación de esquema. Los componentes dependen solo de la interfaz, lo que hace la migración ([20-migration](./20-migration.md) ruta c) un cambio de adaptador.

**Estado.** Aceptada.

## ADR-006 — nanostores para el estado

**Contexto.** El carrito y el comparador deben compartirse entre islas independientes y persistir entre visitas.

**Decisión.** `nanostores` + `@nanostores/persistent` (clave `raiden:cart:v1`) + `@nanostores/preact`. Reducer puro en `src/domain/cart.ts`, testado con Vitest.

**Alternativas consideradas.**
- Context de Preact: no cruza islas sin un padre común.
- Zustand/Redux: más peso; pensados para árboles React completos.
- `localStorage` manual con eventos: reimplementa lo que nanostores ya resuelve en < 1 KB.

**Consecuencias.** Estado tipado y framework-agnóstico. Versionado de la clave (`v1`) permite migraciones de forma. El carrito nunca contiene datos personales.

**Estado.** Aceptada.

## ADR-007 — Enlace WhatsApp frente a Business API

**Contexto.** Ventas cierra por WhatsApp; el cliente quiere recibir la solicitud completa en un mensaje. La Business API exige verificación de empresa, plantillas aprobadas, backend y tokens.

**Decisión.** Enlace `https://wa.me/<número>?text=<mensaje URL-encoded>` generado por `WhatsAppMessageBuilder` ([16-whatsapp-commerce](./16-whatsapp-commerce.md)). Número desde `PUBLIC_WHATSAPP_NUMBER` (desde ADR-041 el número sale de `src/content/settings/contact.json`).

**Alternativas consideradas.**
- WhatsApp Business Cloud API: automatizable y persistente, pero requiere SSR/Edge Function y gestión de secretos; prematuro sin volumen.
- Formulario + email: pierde la inmediatez que pide el negocio.

**Consecuencias.** Cero backend; el usuario envía el mensaje desde su propio WhatsApp (consentimiento implícito y sin tratamiento de datos por nuestra parte). Sin registro automático de pedidos hasta la ruta d de migración.

**Estado.** Aceptada; el formato del enlace (`api.whatsapp.com/send` en vez de `wa.me`) lo cambia ADR-028.

## ADR-008 — Sin pagos online

**Contexto.** Vehículos de ticket alto (miles de soles), con financiación, inscripción en SUNARP/placa y entrega que se negocian persona a persona. Integrar pasarela implica PCI, devoluciones y legal de venta a distancia.

**Decisión.** El sitio produce solicitudes de pedido, no ventas. No hay pasarela, ni checkout, ni almacenamiento de datos de pago.

**Alternativas consideradas.**
- Stripe Checkout para señal/reserva: se pospone a post-MVP ("reservas" en [22-roadmap](./22-roadmap.md)) cuando exista backend y CRM.

**Consecuencias.** Superficie de seguridad mínima; `Permissions-Policy: payment=()` en cabeceras. La conversión medible es `whatsapp_click`, no la venta.

**Estado.** Aceptada.

## ADR-009 — Cloudflare Pages

**Contexto.** Coste cero obligatorio, previews por PR, HTTPS automático, CDN global y analítica sin cookies en el mismo proveedor.

**Decisión.** Cloudflare Pages conectado a GitHub ([19-deployment](./19-deployment.md)). Todo lo específico del proveedor se limita a `public/_headers`, `public/_redirects` y la configuración del panel.

**Alternativas consideradas.**
- Vercel Hobby: excelente DX, pero uso comercial fuera del plan gratuito.
- Netlify Starter: equivalente; menor red edge y límites de build más estrictos.
- GitHub Pages: sin cabeceras personalizadas ni previews.

**Consecuencias.** Dependencia nula en código; migración a otro hosting en medio día ([20-migration](./20-migration.md) ruta a). Cambios específicos de Cloudflare requieren revisión DevOps + Tech Lead.

**Estado.** Aceptada.

## ADR-010 — Fuentes de sistema

**Contexto.** LCP < 2,0 s en móvil 4G. Una webfont variable añade ~100 KB y riesgo de CLS.

**Decisión.** `font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` sin descarga. Inter se usa si está instalada; si no, la fuente del sistema.

**Alternativas consideradas.**
- Google Fonts: petición a terceros, CSP más amplia, consentimiento discutido en la UE.
- Inter self-hosted desde el inicio: aceptable, pero se pospone hasta validar LCP con datos reales ([20-migration](./20-migration.md) ruta f).

**Consecuencias.** Render tipográfico ligeramente distinto por plataforma; el Design System define métricas con clamp para que la jerarquía se mantenga. Cero peticiones de fuente.

**Estado.** Aceptada.

## ADR-011 — Sin CDN de imágenes

**Contexto.** Las imágenes de producto son el mayor peso de la ficha. Servicios como Cloudinary o Cloudflare Images tienen límites o coste y acoplan URLs.

**Decisión.** Imágenes en `src/assets/`, optimizadas en build con sharp mediante `<Image>`/`<Picture>` de Astro (AVIF/WebP, `width`/`height`, `sizes`, lazy).

**Alternativas consideradas.**
- Cloudflare Images: 5 USD/mes mínimo y URLs propietarias.
- Cloudinary free: límites de transformaciones y dependencia externa en cada render.

**Consecuencias.** Build más largo a medida que crece el catálogo (mitigado con caché de build de Pages). Las imágenes originales se versionan en git; se fija un máximo de 2.500 px de lado y 1 MB por original.

**Estado.** Aceptada.

## ADR-012 — Nombre provisional "Raiden"

**Contexto.** El cliente no ha confirmado la marca. El código, los dominios de ejemplo y los textos necesitan un nombre para avanzar.

**Decisión.** Usar "Raiden" como nombre provisional, centralizado en `src/config/site.ts` (`siteName`), en la clave `raiden:cart:v1` y en `PUBLIC_SITE_URL`. Ningún componente escribe el nombre literal.

**Alternativas consideradas.**
- Esperar al nombre definitivo: bloquea SEO, contenido y diseño.
- Usar un placeholder genérico ("Marca"): se cuela en capturas y demos.

**Consecuencias.** El cambio de nombre es una edición de `site.ts`, del dominio y de los assets de logotipo; la clave de `localStorage` se conserva para no vaciar carritos. Pendiente: registro de dominio y marca, responsabilidad del cliente.

**Estado.** Provisional, pendiente de decisión del cliente.

## ADR-013 — CSP por cabecera con hashes explícitos (no `security.csp` de Astro)

**Contexto.** Astro 7 incluye `security.csp`, que emite una `<meta http-equiv>` con hashes de `script-src` **y** `style-src`. Las islas usan atributos `style` dinámicos (swatches de color, barra de compatibilidad del finder) que un `style-src` con hashes bloquea (los navegadores ignoran `'unsafe-inline'` cuando hay hashes).

**Decisión.** CSP en `public/_headers` (y `vercel.json`): `script-src 'self'` + hashes sha256 de los 6 scripts inline que genera Astro (runtime de islas + `<script>` de `Header.astro` y `CatalogView.astro`), `style-src 'self' 'unsafe-inline'`. La CI (`build` job) recalcula los hashes de `dist/` y falla mostrando los nuevos si cambian. El CSS de las islas vive en `src/styles/islands.css` (no en JSX) para reducir la superficie inline.

**Alternativas.** `security.csp` nativo (descartado por lo anterior); nonces (requiere SSR); `'unsafe-inline'` en scripts (inaceptable).

**Consecuencias.** Mantenimiento manual de hashes al actualizar Astro o esos dos scripts; detectado automáticamente en CI. Revisar cuando se eliminen los atributos `style` (p. ej. swatches vía clases generadas en build).

**Estado.** Aceptada (2026-08-22).

## ADR-014 — Mercado Perú: moneda PEN y licencias MTC

**Contexto.** El brief inicial asumía España (EUR, formato `es-ES`, carnets AM/A1, prefijo +34, envío peninsular). El cliente opera en el Perú: precios en soles, IGV, licencias de conducir MTC clase B y ventas por WhatsApp con prefijo +51.

**Decisión.** Moneda `PEN` con formato manual `S/ 4,999` (coma de miles, punto decimal) en `src/domain/money.ts`, porque `Intl.NumberFormat('es-PE')` produce resultados inconsistentes entre runtimes (Node, Workers, navegadores). Locale `es-PE` en `site.ts`, JSON-LD y `og:locale`. `LicenseType` pasa a las clases MTC: `sin-licencia`, `B-I`, `B-IIa`, `B-IIb`, `B-IIc`. Número de WhatsApp por defecto `51987654321`; envío "a todo el Perú (Lima y provincias)". Pagos siguen fuera de la web; el asesor puede ofrecer transferencia, Yape o Plin.

**Alternativas.** Mantener EUR y adaptar solo el número (incoherente para el comprador); `Intl` con `es-PE` (descartado por inconsistencia entre runtimes); mantener licencias europeas (no aplican en el Perú).

**Consecuencias.** Contenido, documentación y tests migrados a PEN/es-PE/MTC. Los precios del catálogo son placeholders (×4 sobre los valores originales en euros) pendientes de validación del cliente. Un eventual multi-país queda en el roadmap como i18n de moneda y licencias ([22-roadmap](./22-roadmap.md)).

**Estado.** Aceptada (2026-08-22).

## ADR-015 — Catálogo real RAIDEN: bicimotos, trimotos y repuestos

**Contexto.** El cliente (EG Motors SAC, distribuidor oficial de RAIDEN, Callao) entregó el 2026-10-22 su brief: 4 modelos reales (Golden Eagle, Royal Tiger, Vortex Kobra — bicimotos de 25 km/h; Titan Rhino — trimoto de carga), 26 repuestos, paleta (Raiden Black #111111, Raiden Blue #0142A6, blanco), tipografías (Montserrat + Integral CF), logo, fotos y textos de Nosotros/Contacto/Servicio técnico/Blog. El catálogo anterior (9 modelos ficticios en 7 categorías) era un placeholder.

**Decisión.**
- `CategorySlug` = `bicimotos | trimotos | repuestos`. Rutas: `/bicimotos/[slug]`, `/trimotos/[slug]`, `/repuestos/[slug]`, `/productos` (todo). Se eliminan `/motos-electricas*`, `/accesorios*` y las categorías ficticias.
- Versiones comerciales como variantes con `tier`: Estándar (350 W · 48V 12Ah) y Premium (500 W · 48V 20Ah). Precios del Excel del cliente; se excluyen las filas marca "EG MOTORS". Diego confirmó (2026-10-22) que los precios vigentes son los del Excel tal cual, aunque en Royal Tiger (350 W S/ 1,800 > 500 W S/ 1,400) y Vortex Kobra (350 W S/ 1,500 > 500 W S/ 1,200) la versión Estándar resulta más cara que la Premium; Titan Rhino S/ 2,700. Si el cliente los corrige, basta editar `variants[].price` en los JSON.
- Entidad `Part` (repuestos, unidad UND/PAR) sustituye a `Accessory`; el valor interno de carrito `accessory` se conserva por compatibilidad del estado persistido.
- Pesos y dimensiones pasan a opcionales (el fabricante no los facilita). `features` guarda la lista completa de características.
- Diseño: se mantiene la arquitectura y el layout actual; el acento pasa de lima a Raiden Blue; fuentes autoalojadas Montserrat (OFL) e Integral CF (webfonts entregadas por el cliente; licencia a confirmar con él).
- Contacto: formulario sin backend que compone el mensaje y abre WhatsApp (+51 989 853 431) con alternativa mailto; buscador estático con Pagefind.
- Razón social, RUC, dirección, horario y redes (@egmotors.peru) centralizados en `src/config/site.ts` (desde ADR-041 las redes son las de RAIDEN y salen de `contact.json`).

**Consecuencias.** Reescritura de contenido, páginas y tests; los artículos del blog sobre motos de alta potencia se retiran o adaptan a bicimotos. Las fotos reales sustituyen a los SVG placeholder (Astro genera AVIF/WebP).

**Estado.** Aceptada (2026-10-22).

### Addendum ADR-015 (2026-10-23) — ajustes del cliente tras la primera revisión
- **Portada:** fondos alternos negro/blanco (hero y bandas "Raiders"/"Servicio técnico" en negro; catálogo, comunidad y blog en blanco). La marca es **azul**: el logo se muestra en su color sobre fondos claros (cabecera blanca) y, en el pie oscuro, sobre una placa blanca; no se invierte a blanco.
- **Repuestos aparte:** la ficha de un vehículo no ofrece añadir repuestos al pedido; se compran desde `/repuestos`. La sección "Repuestos compatibles" es solo informativa (enlaces).
- **WhatsApp flotante:** visible en móvil y escritorio, solo icono (nombre accesible oculto).
- **Rendimiento con fotografía real:** LCP objetivo 2,5 s (umbral "bueno" de CWV) como aviso en Lighthouse CI; performance ≥ 0,90 como error. Medido 2,5–2,7 s en móvil simulado con imágenes de 14–21 KB: el límite lo marca la cadena de red, no el peso. Fuentes: Montserrat sin corchetes en el nombre (evita doble descarga), un único fichero de Integral CF y fallbacks métricos (`size-adjust`) → CLS 0,002 y "Style & Layout" de 1058 ms a ~120 ms.

## ADR-016 — Solo contenido real: reseñas de Google Maps, tiempo de lectura calculado, ficha por versión

**Contexto.** Revisión de Diego del 2026-10-24. La portada mostraba testimonios de muestra y las fichas de producto traían reseñas inventadas (`reviews` en los JSON, con las que además se emitía `aggregateRating` en el JSON-LD). El tiempo de lectura del blog era un número escrito a mano en el frontmatter. La ficha técnica mezclaba en una misma celda los datos de las versiones Estándar y Premium ("30-35 km (Estándar) · 40-50 km (Premium)") aunque el configurador ya permite elegir versión. El botón flotante de WhatsApp era un círculo plano.

**Decisión.**
- **Testimonios = reseñas públicas reales.** Nueva colección `testimonials` (`src/content/testimonials/google-maps.json`): las 7 reseñas con texto de la ficha de Google Maps de RAIDEN (8 en total, todas 5★; una sin texto no se incluye), copiadas literalmente. Repositorio `repos.testimonials` y dominio `src/domain/testimonials.ts`: `pickTestimonials` destaca las 3 con valoración ≥ 4 y más palabras (criterio de Diego: "las mejores, que comentan más"). La portada enlaza a la ficha de Google (`site.mapsUrl`) y muestra la media y el total. Se eliminan las `reviews` inventadas de los 4 productos; `aggregateRating` solo volverá con reseñas reales por modelo. Nunca se redactan testimonios.
- **Tiempo de lectura real.** `src/domain/reading.ts` calcula `readingMinutes` del cuerpo Markdown (texto legible sin código, HTML, URLs ni marcas; 200 palabras/min; mínimo 1). El campo desaparece del frontmatter y del esquema; lo añade el repositorio (JSON y ejemplo Supabase). Valores actuales: 2–4 min.
- **Ficha técnica por versión.** `src/domain/specTable.ts` construye tiles y tabla con un valor único cuando todas las versiones coinciden y un valor por versión (`byVariant`) cuando difieren (autonomía, potencia, batería, batería extraíble…). El HTML renderiza todos los valores (sin JS se ven etiquetados Estándar/Premium); la isla `ProductConfigurator` marca la raíz con `is-js`, oculta los de la versión no elegida y actualiza el aviso "Datos de la versión X". Sin lógica en componentes: solo dominio + un efecto DOM, como ya hacían las miniaturas de color.
- **WhatsApp flotante.** Sigue siendo solo icono en reposo (addendum ADR-015): degradado verde oficial, halo pulsante (desactivado con `prefers-reduced-motion`), elevación al hover y etiqueta "¿Hablamos por WhatsApp?" que asoma al hover/foco y es el nombre accesible.

**Consecuencias.** Al actualizar reseñas basta copiar las nuevas en el JSON (nota en el propio archivo). Los artículos nuevos no necesitan `readingMinutes`. Las fichas con una sola versión (Titan Rhino) no cambian. Tests: unitarios de dominio (`testimonials`, `reading`, `specTable`) y e2e `product-specs.spec.ts`.

**Estado.** Aceptada (2026-10-24).

## ADR-017 — Promociones (edición EG Motors) separadas del catálogo RAIDEN; galería de clientes 1 a 1; logos de pago

**Contexto.** El Excel del cliente ("Lista de Productos - Pagina Web.xlsx", hoja MOTOS) tiene dos filas con marca **EG MOTORS** (Golden Eagle 500 W a S/ 1,100 y 350 W a S/ 1,400): la misma bicimoto con el logotipo del distribuidor en lugar del de RAIDEN, a precio promocional. ADR-015 las excluyó; Diego pidió el 2026-10-24 separarlas en un apartado propio, "Promociones". También pidió que la galería "Raiders satisfechos" muestre 6 fotos de una en una con flechas, y que el pie lleve los logotipos de Visa, Mastercard y American Express.

**Decisión.**
- Nueva categoría `promociones` (`CategorySlug`, `src/content/categories/promociones.json`, orden 4) con el producto `golden-eagle-eg-motors` (marca "EG Motors", categoría `promociones`, specs idénticas a Golden Eagle, color blanco con la foto del Excel, versiones Premium S/ 1,100 por defecto y Estándar S/ 1,400 tal cual el Excel). Rutas automáticas: `/promociones` y `/promociones/golden-eagle-eg-motors`; "Promociones" es una entrada propia de nivel superior en la cabecera (junto a Productos, Blog…; decisión de Diego: gancho comercial visible sin desplegar), más el tile en portada y el enlace del pie (categorías).
- **Separación:** el catálogo RAIDEN (`/productos`, comparador, buscador, portada: hero y recientes) solo incluye `TYPES = bicimotos | trimotos` (`isCatalogVehicle`); la promoción no compite con los modelos RAIDEN ni aparece en sus listados. Su ficha enlaza como relacionado a la Golden Eagle RAIDEN.
- Galería de clientes: componente `ClientGallery` (pista con scroll-snap, flechas "< foto >", contador, teclado, swipe; sin JS sigue siendo un scroll horizontal). 6 fotos elegidas de las 9 del cliente (`raider-1, 2, 3, 5, 6, 8`); la lista vive en `src/pages/index.astro`.
- Pie: `PaymentLogos` (SVG inline simplificados de Visa, Mastercard y American Express, con nombre accesible) bajo el título "Métodos de pago"; el pago sigue siendo en tienda, no en la web.

**Consecuencias.** Añadir otra promoción = un JSON más con `category: "promociones"`. Tests: `content.test` (5 productos, 4 categorías), e2e `promos-gallery.spec.ts`, cabecera y a11y actualizados.

### Addendum ADR-017 (2026-10-24) — la Premium siempre es la más cara; Estándar por defecto
En el Excel, Royal Tiger (350 W S/ 1,800 / 500 W S/ 1,400), Vortex Kobra (S/ 1,500 / S/ 1,200) y la Golden Eagle EG Motors (S/ 1,400 / S/ 1,100) traían la Premium más barata que la Estándar; el PPT del cliente muestra en todos los modelos la Premium como la cara (p. ej. Royal Tiger S/ 1,500 / S/ 1,900). Diego pidió corregirlo: se **intercambian los importes** de esas filas (Royal Tiger Estándar S/ 1,400 · Premium S/ 1,800; Vortex Kobra S/ 1,200 · S/ 1,500; EG Motors S/ 1,100 · S/ 1,400). Golden Eagle (S/ 1,200 / S/ 1,500) y Titan Rhino (S/ 2,700) no cambian. Además, en todos los modelos la versión por defecto pasa a ser la **Estándar** (coincide con el precio "Desde" de las tarjetas y con lo que añade el "quick add"). Sustituye a la nota de ADR-015 sobre precios "tal cual el Excel". Pendiente de confirmar los importes definitivos con el cliente. Los iconos de redes del pie adoptan el color de cada marca al pasar el ratón y el glifo de WhatsApp pasa al trazado oficial (auricular dentro de la burbuja).

**Estado.** Aceptada (2026-10-24).

## ADR-018 — Panel de administración "ligero sobre git": Cloudflare Access + Pages Functions + API de GitHub

**Contexto.** Diego pidió el 2026-10-24 un apartado de administración centrado exclusivamente en la tienda, con dos personas: él (admin, todo) y Wiliam (editor: solo cambiar precios y ocultar/mostrar productos y repuestos, nunca borrar ni crear). El catálogo son 5 productos y 26 repuestos en JSON (`src/content`), el sitio es 100 % estático y el despliegue será Cloudflare Pages (fase 16, pendiente de que Diego lo pida). [17-admin-panel](./17-admin-panel.md) describía un panel futuro sobre Supabase (base de datos, RLS, `apps/admin`), sobredimensionado para este volumen.

**Decisión.**
- **El repositorio sigue siendo la fuente de verdad.** No hay base de datos: el panel lee y escribe los JSON de `src/content/products` y `src/content/repuestos` en la rama `main` mediante la Contents API de GitHub (token de bot `GITHUB_TOKEN` con permiso *Contents* solo sobre el repo). Cada cambio es un commit `chore(catalog): <actualizar|crear|borrar> <slug> por <email>` (cuerpo: cambios y motivo) que dispara el build de Pages, igual que un push manual. Concurrencia por `sha` del fichero: 409 si alguien lo cambió entre medias.
- **Autenticación con Cloudflare Access** (Zero Trust, plan gratuito, login por código al email) delante de `/admin` y `/api/admin/*`. Las Pages Functions verifican el JWT (`Cf-Access-Jwt-Assertion`) contra el JWKS del equipo (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`) y resuelven el **rol en el servidor** a partir del email y de dos variables de entorno: `ADMIN_EMAILS` y `EDITOR_EMAILS`. Nunca en el cliente. Gestionar quién es editor = editar la política de Access y esas variables; el panel las muestra en solo lectura.
- **Política de roles pura** en `src/domain/adminPolicy.ts`, aplicada por las Functions: `editor` → `GET` y `PATCH` (solo `variants[].price.amount` / `price.amount` y `hidden`; cualquier otra clave se rechaza con 422); `admin` → además `PUT` (ficha completa, crear) y `DELETE`. Los payloads se validan con **los mismos esquemas zod del build** (`src/content/schemas.ts`, compartido con `content.config.ts`) más las reglas de negocio de `src/domain/catalogRules.ts` (una variante por defecto, Premium ≥ Estándar —ADR-017—, PEN en céntimos, batería coherente, referencias cruzadas).
- **Campo `hidden`** (opcional, por defecto `false`) en productos y repuestos. "Ocultar" no borra: el JSON sigue en el repo, pero `visibleOnly()` (dominio) lo filtra en `all()` de los repositorios, con lo que desaparece a la vez de rutas (`getStaticPaths`), listados, sitemap, JSON-LD y buscador. Nada de lógica en componentes.
- **Sitio público intacto:** `output: 'static'`; las Functions viven en `functions/` (fuera de Astro, sin adapter SSR) con su propio `tsconfig` y tipos de Workers (`npm run check:functions` en CI). `/admin` tiene layout mínimo, `noindex`, queda fuera del sitemap, de robots y del índice de Pagefind, y `public/_headers` le da una CSP propia (`connect-src 'self'`, sin terceros) y `Cache-Control: no-store`.
- **Desarrollo local:** `npm run admin:dev` (= `wrangler pages dev dist`) con `.dev.vars` (ignorado por git). El modo local sustituye al JWT **solo** si `ADMIN_LOCAL_USER` está definido, el host es `localhost` y `NODE_ENV !== 'production'`; escribe en la rama `GITHUB_BRANCH` (en local, una rama de pruebas).
- **Estado de publicación:** `GET /api/admin/deploy` consulta la API de Pages si hay `CF_API_TOKEN`/`CF_ACCOUNT_ID`/`CF_PAGES_PROJECT`; si no, el panel muestra "publicando… ~3 min".

**Alternativas consideradas.**
- *Supabase (diseño de 17-admin-panel §2):* base de datos, RLS, segundo despliegue y migración de datos para 31 fichas; rompe "el repo es la verdad" y añade un proveedor. Queda como diseño futuro si el catálogo crece (criterio de 17-admin-panel §3).
- *Decap CMS (git-based):* cubre el CRUD, pero sus roles por usuario requieren el backend de pago o un proxy propio; la restricción "solo precios y ocultar" habría que imponerla igualmente en un servidor, y la UI genérica no entiende céntimos ni Premium ≥ Estándar.
- *Adapter SSR de Astro para `/admin`:* arrastra `@astrojs/cloudflare` a todo el proyecto por una ruta. Las Functions aisladas en `functions/` mantienen el build portable (en otro hosting se sustituyen por un Worker/Edge Function equivalente con el mismo código de `src/domain` y `src/content/schemas.ts`).

**Consecuencias.** Cada guardado = un commit + un build (2–3 min); adecuado para el volumen previsto (< 20 cambios/semana). El panel solo funciona desplegado en Pages con Access configurado (fase 16, [19-deployment](./19-deployment.md) §12); en local funciona con el modo local. Diego hace el push de los cambios de código; los commits del bot (contenido) nacen ya en GitHub y hay que hacer `git pull` antes de seguir desarrollando. Nuevas variables: `ADMIN_EMAILS`, `EDITOR_EMAILS`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `GITHUB_TOKEN` (secreto), `GITHUB_REPO`, `GITHUB_BRANCH`, opcionales `CF_API_TOKEN`, `CF_ACCOUNT_ID`, `CF_PAGES_PROJECT`. Sustituye, para esta fase, la decisión "opción B, `apps/admin` + Supabase" de 17-admin-panel.

**Estado.** Aceptada (2026-10-24).

## ADR-019 — Dependencias al día para que `npm audit --audit-level=high` sea bloqueante de verdad; Vitest sincroniza las colecciones antes de los tests

**Contexto.** El paso `npm audit --audit-level=high` de la CI (docs/10-security.md §7) fallaba desde antes del panel de administración: `astro` ≤ 7.3.2 (crítico: RCE en la optimización AVIF, XSS en JSX/MDX, inyección CSS en View Transitions), `devalue`, `fast-uri`, `http-cache-semantics`, `js-yaml`, `source-map-js`, `svgo`, `vite`, `zod`, `@vitest/mocker` y `undici` (vía `miniflare` → `wrangler`, añadido en ADR-018). Al verificar en un worktree limpio apareció además un fallo previo e independiente: `tests/unit/content.test.ts` devolvía colecciones vacías.

**Decisión (2026-10-27).**
- Actualización a las últimas versiones compatibles: `astro` 7.2.4 → 7.4.2, `@astrojs/preact` 6.0.4 → 6.1.1, `@astrojs/sitemap` 3.7.3 → 3.7.4, `@astrojs/check` 0.9.10 → 0.9.12, `vitest` 4.1.11 → 5.0.5 (major; la config `getViteConfig` y los 306 tests pasan sin cambios), `wrangler` 4.152.0 → 4.154.0 (`miniflare` 5.20261023.0-beta, `undici` 7.30.1 parcheado), `@cloudflare/workers-types` al día; el resto con `npm audit fix` (`vite` 8.3.5, `devalue` 6.0.3, `zod` 4.6.7, `svgo` 4.1.0, `fast-uri` 3.1.9, `http-cache-semantics` 4.3.0, `source-map-js` 1.2.2, `smol-toml` 1.9.1). Resultado: `npm audit` sin vulnerabilidades (ni moderadas). No queda ningún aviso que exija una major incompatible.
- **CSP.** Astro 7.4 cambia el runtime inlinado de las islas y la compilación de los `<script>` de `Header` y `SearchModal`: seis hashes nuevos en `public/_headers` (bloque global y `/admin`) y `vercel.json`, comprobados con el mismo script del paso "CSP: hashes de scripts inline" de `ci.yml`. Siguen siendo 10 (4 del runtime + 6 de componentes).
- **Vitest y `astro:content`.** Vitest carga el config de Vite de Astro en modo *serve* (dev), así que el módulo virtual `astro:content` lee `.astro/data-store.json`, un fichero que solo escribe `astro dev`. En un checkout limpio (CI, worktree nuevo) no existe y `getCollection()` devuelve `[]`: los tests de integridad del catálogo pasaban en local solo porque el servidor de desarrollo había dejado ese fichero. Nuevo `globalSetup` (`tests/setup/astro-content.ts`, referenciado en `vitest.config.ts`) que ejecuta la API programática `sync()` de Astro con `cacheDir` apuntando a `.astro/` en un proceso hijo (dentro del proceso de Vitest el paquete `astro` se resuelve a través del config de Vite y `sync` no está disponible). Coste: ~0,5 s por ejecución. Sin cambios en `ci.yml`.

**Consecuencias.** `npm audit --audit-level=high` vuelve a ser un guardarraíl útil; mantenerlo verde pasa a ser parte de la rutina (`npm outdated` + `npm audit` al cerrar cada fase). `npm test` es reproducible en cualquier checkout sin arrancar `astro dev`. Al subir Astro habrá que recomputar los hashes de la CSP (la CI los imprime).

**Estado.** Aceptada (2026-10-27).

## ADR-020 — Todas las imágenes del repositorio en webp

**Fecha:** 2026-11-04 · **Estado:** aceptada

**Contexto.** Los assets llegaban del cliente en JPG/PNG (unos 5 MB en `src/assets`). Astro ya sirve avif/webp al construir, pero el repo guardaba los originales pesados y sin criterio único.

**Decisión.** Toda imagen bajo `src/assets` se guarda en webp (`cwebp -q 90` para PNG, JPG y RAW), se borra el original y se referencia como `~/assets/<carpeta>/<nombre>.webp`. Quedan fuera `public/favicon-32.png`, `apple-touch-icon.png` y `og-default.png`, que navegadores y redes sociales esperan en PNG. La receta está en docs/23 §3.

**Consecuencias.** `src/assets` queda en ~10 MB (calidad 90 en todo, sin pérdida visible); una sola extensión en JSON, MD y componentes. Quien añada fotos (panel o git) debe convertirlas antes.

## ADR-021 — Ficha sin licencia, "Asientos" en vez de "Plazas" y garantía de 6 meses en motor y batería

**Fecha:** 2026-11-04 · **Estado:** aceptada

**Contexto.** EG Motors revisó la ficha técnica y pidió tres cambios: "Asientos" (término habitual en Perú) en lugar de "Plazas"; retirar el apartado "Licencia", que genera consultas y compromisos que el distribuidor no quiere asumir en la ficha (la normativa se trata con matices en FAQ y blog); y fijar la garantía comercial en 6 meses para motor y batería (antes 12/12). La cifra estaba repetida como prosa en productos, categorías, FAQ, blog y las páginas `/garantia`, `/servicio-tecnico` y `/legal/aviso-legal` (que decía 24 meses).

**Decisión.** (1) `specTable.ts` y `CompareTable.tsx` rotulan `specs.seats` como "Asientos". (2) Se elimina la fila de licencia de la ficha y del comparador; `specs.license` sigue en el esquema, los JSON, `catalogRules` y `validate-content` (regla "sin-licencia" vs velocidad). (3) `warrantyMonths` y `batteryWarrantyMonths` pasan a 6 en los cinco productos; `warrantyLabel()` en `domain/product.ts` muestra "6 meses (motor y batería)" cuando coinciden y "N meses (batería: M meses)" si difieren, compartida por ficha y comparador. (4) Nueva constante `site.warrantyMonths = 6` para las páginas estáticas; un test de contenido exige que los JSON coincidan con ella y que ningún texto de producto cite "12 meses". Las menciones a licencia y plazas en prosa (FAQ, blog, highlights "sin licencia (en general)") no cambian.

**Consecuencias.** Dos fuentes de la cifra (constante + JSON) mantenidas coherentes por test; cambiar la garantía implica tocar la constante, los cinco JSON y los textos que la citan (docs/23 §3). El comparador pierde la fila de licencia. El esquema del panel no cambia.

**Adenda (2026-11-04, misma tarde).** Diego pidió que "licencia" y "plazas" desaparezcan también de la prosa. "Plazas" pasa a "asientos" en descripciones, FAQ y blog. Toda mención a licencia de conducir se retira de highlights ("25 km/h · velocidad limitada de fábrica"), descripciones SEO, categoría Bicimotos, menú de cabecera, metadatos de /blog y /faq, aviso legal (ahora "normativa de tránsito") y del artículo de reparto; se eliminan las FAQ "¿Necesito licencia…?" (una general y una por producto, que quedan con 5) y el artículo `necesito-licencia-para-una-bicimoto-electrica-en-peru` (redactado por el equipo, no por el cliente). El campo `specs.license` y su regla de validación siguen en los datos; la categoría de blog `legislacion` queda sin artículos pero se conserva en el esquema.

## ADR-022 — Portada según revisión del cliente: hero sin velo sobre el vehículo, clientes en cuadrícula, antetítulos legibles y logo blanco en el pie

**Fecha:** 2026-11-04 · **Estado:** aceptada

**Contexto.** Revisión de EG Motors: (1) "la imagen principal sale muy oscura, como si fuera fondo": el overlay del hero (lineal 0,92→0,15 + radial azul) cubría toda la foto, moto incluida; (2) los clientes debían verse "varios en fila", con fotos "más chicas" y "en 1 sola vista"; (3) los antetítulos DESCUBRE TU INSTINTO, PRODUCTOS RECIENTES, RAIDERS SATISFECHOS, COMUNIDAD RAIDEN (12 px) costaban de leer; (4) el cliente acepta el logo en blanco únicamente en el pie oscuro; (5) nuevo texto de "Productos recientes" (trimotos convertibles pasajeros/carga, garantía de 6 meses).

**Decisión.**
- **Hero.** En escritorio la foto va a sangre y el oscurecido es solo una franja izquierda bajo el texto (0,86 → 0 al 58 % del ancho) más una tira inferior para los controles; sin radial azul; el bloque de texto se limita al 46 % del contenedor con sombra suave. Por debajo de 1024 px la foto se apila encima del texto (4:3, zoom 1,15, solo un fundido inferior del 16 %) y el texto va sobre el negro de marca. Sustituye al overlay de ADR-015.
- **Galería "Raiders satisfechos".** `ClientGrid` reemplaza al carrusel 1 a 1 de ADR-017: cuadrícula estática de 6 fotos 3:4, 6 en fila en escritorio y 3+3 en tablet/móvil, ~180 px de ancho máximo, sin JS. La selección de fotos sigue en `src/pages/index.astro`.
- **Tipografía.** Token `--fs-eyebrow` (15→17 px) para `.eyebrow` en todo el sitio; `--fs-2xl` sube a 26→38 px para que el H2 siga por encima. Modificador `.eyebrow--sm` (12 px) para etiquetas dentro de tarjetas (categoría del blog).
- **Logo.** En el pie, `<Logo invert>` (`brightness(0) invert(1)` sobre `logo-trim.webp`, que conserva el alfa) directamente sobre el fondo oscuro, sin placa blanca. Sustituye a la regla de ADR-015 "en el pie oscuro, sobre una placa blanca". Cabecera y resto del sitio siguen con el logo azul.

**Consecuencias.** La portada móvil es algo más alta (foto + texto apilados) a cambio de un vehículo nítido; el LCP sigue siendo la misma imagen con prioridad. Toda sección con `.eyebrow` crece; donde deba seguir compacta se usa `.eyebrow--sm`. Tests: `home.spec.ts` y `promos-gallery.spec.ts`. Pendiente: Lighthouse móvil tras el cambio de layout del hero.

## ADR-023 — Blog editable desde el panel (solo admin), subida solo de PDF, imágenes siempre por git en webp, campos manual/ficha/video en el editor

**Fecha:** 2026-11-04 · **Estado:** aceptada; el "solo admin" del blog lo sustituye ADR-026 (el editor también gestiona el blog, sin fotos)

**Contexto.** EG Motors pidió poder editar los textos y fotos del blog y saber cómo enlazar el manual en PDF y el video de YouTube de cada producto. El panel de ADR-018 cubría solo precios, visibilidad y fichas; blog e imágenes seguían por git. ADR-020 fija que toda imagen del repo es webp. Diego decidió que las imágenes no se suban desde el panel en ningún caso: el cliente se las envía, él las convierte (`cwebp -q 90`) y las coloca por git.

**Decisión.**
- El blog entra en el panel con el mismo patrón git-como-CMS: `src/content/blog/<slug>.md` se lee y escribe por la Contents API (`GET/PUT/DELETE /api/admin/blog[/:slug]`), solo para el rol `admin` (operación `blog` en `adminPolicy`; el editor recibe 403 y no ve la pestaña). `blogSchema` se traslada de `content.config.ts` a `src/content/schemas.ts` y lo comparten build y Functions; `parsePost` añade `blogRules` (slug, obligatorios, fechas ISO, `relatedProducts` existentes, foto `~/assets/blog/<kebab>.webp` con alt, sin €/EUR/carnet/IVA). El frontmatter se escribe con un serializador propio y determinista (`src/domain/frontmatter.ts`, sin dependencias); el tiempo de lectura sigue calculándose (ADR-016).
- Única subida de ficheros del panel: `POST /api/admin/uploads`, solo PDF (cabecera `%PDF-`, 10 MB, cuerpo 14 MB) a `public/docs/<kebab>.pdf`, para manual y ficha técnica. Commit `chore(assets): subir …`.
- Las imágenes (productos, repuestos, blog) van siempre por git en webp; en el panel se referencian solo por ruta (`~/assets/…`) con alt, ancho y alto, en campos visibles validados con `safeUrl` (galería y foto por color del producto; foto del artículo). Un producto cuyas fotos aún no están se guarda `hidden`.
- El editor de producto expone `manualUrl`, `datasheetUrl` (`/docs/…` o https, con "Subir PDF") y `videoUrl` (normalizado a `https://www.youtube.com/watch?v=<id>`; `ProductTabs` ya lo embebe desde youtube-nocookie al pulsar).
- Guía para el cliente en `docs/24-guia-administrador.md`, servida en `/admin/ayuda` (enlace "Ayuda" en el panel, ambos roles).

**Consecuencias.** Un artículo o un PDF = un commit y un build, igual que una ficha. `GET /api/admin/blog` lee cada artículo (1+N subpeticiones; hasta ~45 artículos en el plan gratuito). Un `.md` escrito a mano fuera del subconjunto YAML admitido se señala con 502 y se corrige por git. Las fotos siguen dependiendo de Diego: la guía fija el flujo (enviar → convertir → colocar → escribir la ruta) y el uso de `hidden` mientras tanto. Sin dependencias nuevas; `public/_headers` y `ProductTabs.astro` no cambian.

## ADR-024 — Acceso al panel por email y contraseña (sesión propia en las Functions); Cloudflare Access pasa a ser opcional; auditoría 2026-11-08

**Contexto.** ADR-018 fiaba toda la identidad del panel `/admin` a Cloudflare Access (código al email), que solo existe tras dar de alta la aplicación en Zero Trust al desplegar (fase 16, pospuesta). Diego pidió el 2026-11-08 que el panel quede operativo "aunque no esté el despliegue", con **contraseñas** que el administrador y el editor puedan cambiar cuando quieran, partiendo de una temporal asignada por él. En la misma sesión se hizo una auditoría de frontend, backend, CI y seguridad (ver [25-auditoria-2026-11-08](./25-auditoria-2026-11-08.md)).

**Decisión.**
- **Login propio** en las Pages Functions, sin dependencias: `POST /api/admin/auth/login` (email + contraseña) emite una **cookie de sesión** `raiden_admin` (`HttpOnly`, `SameSite=Strict`, `Secure` en https, `Path=/api/admin`, 12 h) firmada con HMAC-SHA256 y `SESSION_SECRET`. `POST /auth/logout` la borra; `POST /auth/password` la cambia. Código en `functions/api/admin/_lib/auth.ts`; política pura en `src/domain/adminAuth.ts`.
- **Contraseñas** con PBKDF2-SHA256 (100 000 iteraciones, el máximo de Workers; sal de 16 bytes), formato `pbkdf2-sha256:<iter>:<sal>:<hash>`. Nunca en claro en ningún sitio del proyecto.
- **Usuarios en KV** (`ADMIN_KV`, clave `user:<email>` → hash, `version`, `mustChange`). La **contraseña temporal** se define ya en hash en `ADMIN_INITIAL_PASSWORDS` (`npm run admin:password -- <email>` la genera e imprime una sola vez); en la primera entrada se crea el registro con `mustChange: true` y el panel **obliga a cambiarla** antes de cualquier otra cosa (el servidor solo admite `/me`, `/auth/password` y `/auth/logout`). Cambiarla sube `version`: las demás sesiones abiertas dejan de valer. "Resetear" = nueva entrada en la variable + borrar `user:<email>` del KV.
- **El rol sigue decidiéndose en el servidor** con `ADMIN_EMAILS` / `EDITOR_EMAILS`; una contraseña válida de un email fuera de las listas no recibe cookie. El editor ya no recibe la lista de administradores en `/me`.
- **Fuerza bruta:** contadores en KV por cuenta (5) y por IP (20) con bloqueo de 15 min (HTTP 423); mismo mensaje para email desconocido y contraseña incorrecta y coste de verificación equivalente.
- **CSRF, tres barreras:** cookie `SameSite=Strict`; `Origin` debe ser el propio origen en toda petición con efectos; `Content-Type: application/json` obligatorio (415) para que un `<form enctype="text/plain">` ajeno no pueda fabricar un cuerpo válido.
- **Cloudflare Access queda como segunda barrera opcional:** si `CF_ACCESS_TEAM_DOMAIN`/`CF_ACCESS_AUD` existen, además de la sesión se exige el JWT y su email debe coincidir; vacíos, solo contraseña. El modo local (`ADMIN_LOCAL_USER`, solo `localhost`) se mantiene para desarrollar la interfaz, pero queda comentado por defecto para probar el login real.
- **Salida del build `format: 'file'`** (`ruta.html` en vez de `ruta/index.html`): con `trailingSlash: 'never'` Cloudflare Pages servía cada URL canónica con un 308 hacia `ruta/`. `check-budgets.mjs` y la CI comprueban la nueva forma.
- **Otros cambios de la auditoría** (detalle en 25): botón de pausa en el carrusel (WCAG 2.2.2), `aria-labelledby` reales en portada, foco a resultados del finder, `aria-label` fuera de elementos genéricos, sitemap sin `/legal/*`, `noindex` automático fuera del dominio de producción, logo del pie en `lazy`, `hex` de colores validado, HTML crudo prohibido en el cuerpo del blog, `/docs/*.pdf` con `Content-Disposition: attachment`, CI con actions fijadas por SHA y `npm ci --ignore-scripts` en todos los jobs, despliegue manual en dos jobs (build sin secretos / deploy sin `npm ci`), `.wrangler/` fuera de git.

**Alternativas consideradas.** *Seguir solo con Access*: no funciona hasta la fase 16 y no es "una contraseña que cambian cuando quieren". *Contraseñas en variables de entorno sin KV*: no permite cambiarlas desde el panel. *D1 o Supabase*: una tabla para dos usuarios; KV basta (dos lecturas por petición). *bcrypt/argon2 en JS*: fuera del límite de CPU del plan gratuito; PBKDF2 nativo de WebCrypto es lo que Workers admite.

**Consecuencias.** Nuevas variables: `SESSION_SECRET` (secreto), `ADMIN_INITIAL_PASSWORDS`, binding KV `ADMIN_KV` (en local `npm run admin:dev` ya pasa `--kv ADMIN_KV`). Alta en [19-deployment](./19-deployment.md) §12; guía de uso en [24-guia-administrador](./24-guia-administrador.md) §1. Las contraseñas temporales de Diego y Wiliam están generadas en `.dev.vars` (ignorado por git), listas para entregar en mano; en producción se generan otras. El límite de 10 ms de CPU del plan Free de Workers hace que el login (una derivación PBKDF2) sea la operación más cara del panel: ocurre una vez por sesión; si Cloudflare lo recortara, bajar `iterations` en el registro (el formato lo permite sin invalidar hashes).

**Estado.** Aceptada (2026-11-08). La identidad por email (`ADMIN_EMAILS`/`EDITOR_EMAILS`, `user:<email>`) y el restablecimiento borrando el KV quedan sustituidos por ADR-025.

## ADR-025 — Panel con usuario en vez de email (`admin`, `william`); restablecer sin correo: el admin desde el panel, el propio admin por entorno

**Contexto.** Con la web ya en producción (2026-11-23), Diego pidió entrar al panel con un **usuario** y no con su email, y no tener su email personal en el proyecto. Se valoró recuperar la contraseña por enlace al correo (Resend), pero Diego lo descartó: prefiere restablecer él como administrador y, si olvida la suya, cambiarla por variable de entorno. Lo imprescindible es que cada usuario pueda cambiar su contraseña al entrar (ya existía, ADR-024).

**Decisión.**
- **Identidad = nombre de usuario** (2–32 caracteres `a-z 0-9 . _ -`, sin distinguir mayúsculas; `isUsername`/`normalizeUsername` en `src/domain/adminAuth.ts`). Usuarios iniciales: `admin` (Diego, rol admin) y `william` (editor). `LoginBody` pasa a `{ username, password }`, `AdminUser.email` a `AdminUser.username` y la cookie firma `sub` (las cookies antiguas dejan de valer). Los commits del panel dicen `… por admin` / `… por william`.
- **Variables:** `ADMIN_USERS` / `EDITOR_USERS` sustituyen a `ADMIN_EMAILS` / `EDITOR_EMAILS`; `ADMIN_INITIAL_PASSWORDS` pasa a `usuario:pbkdf2-sha256:…`; KV `user:<usuario>`. `npm run admin:password -- <usuario>`.
- **Restablecer otro usuario desde el panel:** `POST /api/admin/users/reset { username }` (operación `users`, solo admin; 403 sobre sí mismo, en modo local o para el editor; 404 si el usuario no tiene rol). Genera en el servidor una temporal de 16 caracteres sin ambiguos (~93 bits), la guarda en hash con `mustChange: true`, sube `version` (cierra sus sesiones), limpia su contador de intentos y la devuelve **una sola vez** para entregarla en mano. Botón "Restablecer contraseña" en la sección Accesos.
- **Restablecer al propio admin por entorno, sin tocar el KV:** el registro guarda en `seed` la entrada de `ADMIN_INITIAL_PASSWORDS` con la que se creó o restableció. Si el entorno trae para ese usuario una entrada **distinta**, en el login solo vale esa temporal (la contraseña anterior queda anulada mientras tanto); al usarla se reescribe el registro con `mustChange: true` y la nueva `seed`. Una entrada ya aplicada nunca vuelve a valer. El reset desde el panel conserva (o adopta) `seed` para que la entrada vieja del entorno no reviva.
- **Cloudflare Access (opcional)** ya no cruza el email del JWT con el usuario (el panel no guarda emails): exige un JWT válido y quién pasa lo decide la política de la aplicación en Zero Trust.

**Alternativas consideradas.** *Enlace de recuperación por correo (Resend):* cuenta y DNS nuevos, y un email por usuario guardado en el proyecto; descartado por Diego. *Usuario + email de respaldo en KV:* sin envío de correo no aporta nada. *Seguir restableciendo con "nueva entrada + borrar `user:<email>` del KV":* dos sitios que tocar y fácil de olvidar el segundo; `seed` lo reduce a la variable.

**Consecuencias.** **Migración en producción** (una vez): crear `ADMIN_USERS=admin` y `EDITOR_USERS=william`, borrar `ADMIN_EMAILS`/`EDITOR_EMAILS`, sustituir `ADMIN_INITIAL_PASSWORDS` por entradas `admin:…` (y `william:…`) generadas con el script, y *Retry deployment*. Los registros `user:<email>` del KV quedan huérfanos (inofensivos; se pueden borrar). El email personal sale del código, de `.dev.vars.example` y de las docs vigentes, aunque sigue en el historial de git. Guía: [24-guia-administrador](./24-guia-administrador.md) §1; alta y operación: [19-deployment](./19-deployment.md) §12.

**Estado.** Aceptada (2026-11-23).

## ADR-026 — El editor gestiona el blog (sin fotos) y no ve textos técnicos en el panel

**Fecha:** 2026-11-24 · **Estado:** aceptada

**Contexto.** William (rol editor) lleva la tienda y no tiene que saber de código. Tras entrar por primera vez en producción, el panel le mostraba nombres de variables (`ADMIN_USERS`/`EDITOR_USERS`), la rama de GitHub, los slugs, "commit" o "build" y enlaces a Cloudflare. Además, Diego decidió que William también escriba en el blog: lo único que no puede hacer es poner fotos. ADR-023 dejaba el blog solo al administrador.

**Decisión.**
- `adminPolicy`: la operación `blog` (listar, leer, crear, editar y borrar artículos) pasa a ser de los dos roles. La nueva operación `blogImage` (poner, cambiar o quitar `image` del frontmatter) es solo del administrador. `putPost` compara la foto enviada con la guardada (o con ninguna, al crear) y responde 403 si el editor la cambia. `upload` (PDF), `put`/`delete` del catálogo y `users` siguen siendo solo del administrador.
- Interfaz del editor en lenguaje de tienda:
  - No ve la sección Accesos, la insignia de rama ni los slugs de las tablas.
  - El aviso de publicación queda sin "commit", "build" ni enlaces.
  - Los errores `upstream`/`config` le llegan en llano ("No se pudo guardar ahora mismo…", "avisa al administrador"). Al administrador se le añade el detalle técnico.
  - El bloque de la foto del artículo se muestra solo como información.
  - La pantalla "configuración incompleta" pliega el detalle técnico en un `<details>`.
- Los mensajes de `blogRules` pasan a lenguaje llano ("El título es obligatorio", "La dirección…", "Habla de España o del euro…"). El campo "Slug (URL)" pasa a llamarse "Dirección del artículo" y la búsqueda, "Buscar por nombre".
- En modo local (solo desarrollo) Accesos sigue visible al simular el editor, porque ahí está el selector para volver.

**Consecuencias.** Un artículo escrito por William es un commit `chore(blog): … por william`. El riesgo de que el editor escriba Markdown malicioso se cubre igual que con el admin: `blogRules` rechaza HTML crudo y enlaces `javascript:`/`data:` en el servidor, y la CSP sigue activa. La guía (`docs/24`, `/admin/ayuda`) explica el flujo de fotos para el editor: se envían al administrador con el título del artículo.

## ADR-027 — Editor del texto del blog con barra de formato y vista previa; sin dirección ni motivo para el editor

**Fecha:** 2026-11-24 · **Estado:** aceptada; la barra de formato sobre Markdown y la vista previa las sustituye el editor visual de ADR-031 (lo de la dirección y el motivo sigue)

**Contexto.** William escribe ya en el blog (ADR-026), pero el cuerpo del artículo era un cuadro de Markdown con una chuleta de símbolos (`## `, `**`, `[texto](/ruta)`): poco amigable para quien no sabe de código. Además veía el campo "Dirección del artículo" (el slug) y "Motivo (opcional)", que no le sirven.

**Decisión.**
- `src/domain/markdownLite.ts` (puro): `applyFormat` (Título, Negrita, Cursiva, Lista, Lista numerada; cada botón funciona como interruptor), `insertLink` con `isSafeHref`/`normalizeHref` (solo https, rutas del sitio, `mailto:` y `#`), y `parseBlocks`/`parseInline` para la vista previa.
- `MarkdownEditor.tsx`: barra de botones encima del `<textarea>`, con atajos Ctrl/Cmd+B, +I y +K, y un mini formulario para el enlace. El botón "Vista previa" pinta el texto con elementos de Preact, nunca con innerHTML, y un enlace no permitido se queda como texto. El repositorio sigue guardando Markdown: el formato no cambia para el build ni para quien edita por git.
- Se descartó un editor WYSIWYG (contenteditable o una librería): añade dependencia o mucho código frágil, y el HTML que genera habría que sanear. La barra con vista previa cubre el subconjunto que usa el blog.
- La dirección (slug) solo la ve el admin. Para el editor sale del título con `uniqueSlug` (`-2`, `-3`… si ya existe), y sus errores se explican por el título.
- Sin "Motivo" en el editor de artículos ni al borrar un artículo. El commit ya dice qué artículo y quién (`chore(blog): actualizar <slug> por william`), y el servidor sigue aceptando `reason` por compatibilidad. Borrar un artículo ya no exige escribir su dirección: basta con confirmar en el diálogo, porque se recupera del historial de git. Por petición de Diego (mismo día) tampoco hay motivo junto al precio en la tabla: el commit ya registra quién y el cambio (`precio: 35000 → 36000`). El borrado del catálogo y el editor de ficha completa (solo admin) mantienen el motivo opcional, y el slug escrito para borrar una ficha.

**Consecuencias.** La vista previa es una aproximación fiel al subconjunto del blog; casos raros (marcas `***` ambiguas, HTML) pueden verse distintos en la web, donde manda el Markdown de Astro y `blogRules` sigue rechazando HTML crudo. Tests: `tests/unit/markdown-lite.test.ts` y un e2e del editor que usa la barra, el enlace y la vista previa.

## ADR-028 — Enlaces de WhatsApp con `api.whatsapp.com/send` en vez de `wa.me`

**Fecha:** 2026-11-24 · **Estado:** aceptada; los emojis de los mensajes se retiran en ADR-039

**Contexto.** El mensaje del carrito, del contacto y de las fichas lleva emojis (👋 🏍️ 🔋 💰 📝). Diego vio que en WhatsApp llegaban como "�". Con `curl -D -` se comprobó que `https://wa.me/<n>?text=…` responde con una redirección a `api.whatsapp.com/send/?phone=…&text=…` en la que cada emoji fuera del plano básico de Unicode se ha cambiado por `%EF%BF%BD` (U+FFFD, "�"). El fallo está en el servidor de WhatsApp, no en nuestro `encodeURIComponent`. `https://api.whatsapp.com/send?phone=…&text=…` responde 200 y conserva los emojis.

**Decisión.** `WhatsAppMessageBuilder.buildUrl` genera `https://api.whatsapp.com/send?phone=<dígitos>&text=<encodeURIComponent(mensaje)>` (`WHATSAPP_SEND_URL`). Sigue siendo el único punto que construye el enlace, y el número sigue saliendo de `src/config/site.ts`. El mensaje y sus emojis no cambian.

**Alternativas consideradas.** *Quitar los emojis:* evita el síntoma, pero empobrece el mensaje que ventas quiere recibir. *Mantener `wa.me`:* es el dominio corto oficial, pero hoy rompe el texto.

**Consecuencias.** Abre la app, WhatsApp Desktop o WhatsApp Web igual que antes. ADR-007 sigue vigente; solo cambia el formato del enlace. Un test unitario impide volver a `wa.me` y comprueba que 🏍️ viaja intacto. Los e2e usan el nuevo prefijo (`tests/e2e/helpers.ts`). La CSP no cambia: los enlaces son `<a href>`, no formularios.

## ADR-029 — Borradores del blog, autoguardado local y deshacer en el editor

**Fecha:** 2026-11-24 · **Estado:** aceptada; el deshacer con execCommand lo sustituye el historial propio del editor visual (ADR-031); borradores y autoguardado siguen

**Contexto.** Revisando la experiencia de crear un artículo para quien no sabe de código salieron tres carencias:
- Un artículo solo podía publicarse; no se podía dejar a medias ni pasarlo a revisión.
- Cerrar el diálogo, recargar o que caducara la sesión (12 h) perdía el texto sin avisar.
- Tras usar un botón de la barra (ADR-027), Ctrl+Z no lo deshacía: el texto se cambiaba por estado y el navegador vaciaba su historial de deshacer.

**Decisión.**
- **Borrador.** `draft: true` opcional en el frontmatter (`blogSchema`, `BlogPost.draft`). La web lo ignora en sus dos únicas lecturas del blog (`getCollection('blog', …)` en `src/data/json.ts` y `getStaticPaths` de `/blog/[slug]`): sin página, ni listas, ni buscador (Pagefind indexa lo construido), ni sitemap. Comprobado con un build que incluía un borrador.
- El serializador solo escribe la clave cuando es `true`, al final del frontmatter.
- `blogRules` relaja las reglas de un borrador: solo exige título. Las de seguridad (HTML crudo, enlaces, foreign market) y formato siguen.
- **Panel.** Insignia "Borrador" y sin "Ver" en la lista. Un artículo nuevo o en borrador ofrece "Guardar borrador" y "Publicar artículo"; uno publicado, "Pasar a borrador" y "Guardar cambios".
- Guardar un borrador que nunca se publicó solo anuncia "Borrador guardado", sin aviso de publicación. "Pasar a borrador" sí muestra el aviso, porque retira la página.
- Al publicar un borrador con la fecha sin tocar, `publishedAt` pasa a hoy. Enter en un campo ya no envía el formulario: solo los botones guardan.
- **Autoguardado.** Copia del formulario en `localStorage` (`raiden:admin:blog-borrador:v1:<usuario>:<slug|nuevo>`) medio segundo después de cada cambio. Al abrir el artículo, si hay una copia distinta, aparece "Recuperar / Descartar", con aviso si el artículo cambió en el repositorio desde entonces. La copia se borra al guardar o descartar. Todo va en try/catch: sin almacenamiento, el editor funciona igual.
- **Deshacer.** `MarkdownEditor` aplica cada botón con `document.execCommand('insertText' | 'delete')` sobre el tramo mínimo que cambia (`diffRange`), así el navegador lo apunta en su historial y Ctrl+Z / Ctrl+Shift+Z funcionan. `execCommand` está marcado como obsoleto (aviso de `astro check`), pero es la única vía estándar para conservar el historial nativo de un `<textarea>` y lo soportan todos los navegadores actuales. Si fallara, se aplica por estado, como antes.

**Arreglo relacionado.** `scripts/validate-content.mjs` (prebuild) fallaba con `relatedProducts: []`, que es lo que escribe el panel en un artículo sin modelos relacionados: el build de Cloudflare habría fallado y el artículo no se habría publicado. Ahora una lista vacía es válida.

**Consecuencias.** Un borrador es un commit y un build como cualquier guardado, pero la web no cambia. Un borrador ocupa su dirección: otro artículo nuevo con el mismo título recibe `-2`. La copia local vive solo en ese navegador; en un ordenador compartido, "Descartar" o guardar la elimina.

## ADR-030 — Pegar desde Word / Google Docs en el editor del blog; el panel pasa a llamarse "Administración de la web"

**Fecha:** 2026-11-24 · **Estado:** aceptada; el conversor de lo pegado lo sustituye el editor visual (ADR-031), que entiende Word y Google Docs; el nombre del panel sigue

**Contexto.** Quien no sabe de código suele escribir en Word o Google Docs y pegar. Hasta ahora el `<textarea>` recibía solo el texto plano y se perdían los títulos, las listas, las negritas y los enlaces. Además, el panel se titulaba "Administración de la tienda", y desde ADR-023/026 también gestiona el blog: "tienda" suena a productos y pedidos y resultaba ambiguo.

**Decisión.**
- `src/domain/pasteHtml.ts` (puro): `htmlToMarkdown` recorre nodos con forma de DOM y devuelve el subconjunto del blog. Lo que convierte:
  - `h1`/`h2` → `##`, `h3`–`h6` → `###`.
  - Párrafos y `<br>` → párrafos.
  - Listas `ul`/`ol` y las de Word (`mso-list`, ignorando la viñeta `mso-list:Ignore`).
  - Negrita y cursiva por etiqueta o por estilo (`font-weight:700`, `font-style:italic`), reconociendo el envoltorio `<b style="font-weight:normal" id="docs-internal-guid…">` de Google Docs como no-negrita.
  - Enlaces solo absolutos (`https`, `mailto`): un enlace relativo de otra web no existe aquí.
  - Tablas → un párrafo por celda.
  - `script`, `style`, `iframe`, `<o:p>` y comentarios se descartan. Las imágenes no se pegan y se avisa.
- `MarkdownEditor` lo usa en `onPaste` cuando el portapapeles trae `text/html`. Si solo trae texto, pega el navegador como siempre. `DOMParser` crea un documento inerte: no ejecuta scripts ni carga imágenes, y de él solo sale texto. Lo pegado se inserta con el mismo mecanismo que los botones (ADR-029), así que Ctrl+Z lo deshace de una vez. Si se pegan varios bloques en mitad de una línea, se separan con una línea en blanco.
- El panel se titula **"Administración de la web"**, con el subtítulo "Productos, repuestos y blog". Se descartó "Panel de la tienda", ambiguo por lo mismo, y "CMS", demasiado técnico. La marca del `<title>` sale de `site.name`.

**Consecuencias.** El formato que no está en el subconjunto (colores, fuentes, tamaños) se pierde a propósito: la web tiene su propio estilo. Tests: `tests/unit/paste-html.test.ts` (Google Docs, Word, enlaces, imágenes, tablas, HTML peligroso) y un e2e que pega HTML real de Google Docs con un `<script>` que no llega a ejecutarse.

## ADR-031 — Editor visual del blog con Tiptap; cuerpo en HTML de lista blanca; tablas, colores de la marca, avisos y vídeo

**Fecha:** 2026-11-24 · **Estado:** aceptada

**Contexto.** Con la barra sobre Markdown (ADR-027), William seguía viendo símbolos (`**`, `##`, `|`) y le faltaba lo habitual de un editor de texto. Al pulsar Enter tras "1." no salía "2.", y no había tablas, colores, subrayado, avisos ni vídeos. Diego eligió el 2026-11-24:
- un editor visual "tipo Word";
- colores limitados a la paleta de la marca;
- subrayado y tachado, citas y cajas de aviso, centrado y vídeo de YouTube;
- adaptar el blog público para mostrarlo.

**Decisión.**
- **Editor.** Tiptap 3 (ProseMirror): `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit` y `@tiptap/extension-table`, versiones fijadas a 3.32.3 (publicada el 2026-11-05).
  - Es una excepción explícita a "sin librerías de UI". Un editor de texto enriquecido correcto (selección, deshacer, listas, tablas, pegado) no es razonable a mano.
  - Se carga solo al abrir un artículo en `/admin`, con `import()` dinámico en `BlogEditor`. La web pública no lo descarga.
  - Extensiones propias en `src/islands/admin/editor/extensions.ts`: color (`<span class="tc-azul|rojo|verde|gris">`), resaltado (`<mark>`), centrado (`class="al-centro"`), aviso (`<aside class="aviso aviso--consejo|importante">`) y vídeo (`<figure class="blog-video" data-youtube="ID"><a href="https://www.youtube.com/watch?v=ID">…</a></figure>`).
  - Nunca `style=`: todo va por clases definidas en `base.css` (`.prose`), así el panel y la web se ven igual.
- **Formato.** El fichero sigue siendo `src/content/blog/<slug>.md`, con `format: "html"` en el frontmatter y el cuerpo en HTML: un bloque de primer nivel por línea, separados por una línea en blanco. Astro publica cada línea como bloque HTML sin reinterpretarla (comprobado con un build).
  - `cleanEditorHtml` quita `style`, `colgroup`, `colspan/rowspan="1"` y el párrafo vacío final, y aplica esa forma antes de enviar.
- **Seguridad.** `validateBlogHtml` (`src/domain/blogHtml.ts`, puro) es una lista blanca de etiquetas, atributos y valores, con anidamiento y forma fija. Se rechazan:
  - `<script>`, `<img>` e `<iframe>`;
  - `style=`, `on*=` y `javascript:` (también con entidades);
  - clases fuera de la paleta;
  - un vídeo cuyo enlace no coincide con su id;
  - texto suelto y saltos de línea dentro de un bloque.

  `blogRules` lo aplica cuando `format === 'html'`, en el panel y en el servidor antes de escribir. Las reglas de contenido (vacío, España/EUR) se aplican al texto (`blogHtmlToText`). El límite del cuerpo HTML es de 150 000 caracteres.
- **Pegar.** Tiptap entiende el HTML de Google Docs y de las webs. `normalizePastedHtml` convierte antes las listas de Word (`mso-list`, con la viñeta como texto) en `<ul>/<ol>`. Lo que no está en el esquema (imágenes, colores en línea, fuentes) se descarta.
- **Artículos anteriores.** Al abrirlos, `markdownToHtml` (`markdownLite.ts`, ahora con tablas GFM, citas, separadores y tachado) los convierte a HTML válido. Un test comprueba que los 7 artículos actuales pasan el validador. Al guardar pasan a `format: "html"`, y los que no se tocan siguen en Markdown.
- **Blog público.** `.prose` gana estilos de tablas (con desplazamiento horizontal en móvil), colores, resaltado, citas, avisos, separador y vídeo. Las tablas Markdown actuales también salen con borde y cabecera.
  - El vídeo es un enlace a YouTube que funciona sin JS. Un script de `/blog/[slug]` lo cambia por un botón que crea el iframe de `youtube-nocookie.com` al pulsar, igual que las fichas. Su hash está en `public/_headers` y `vercel.json`.
  - El tiempo de lectura de un artículo HTML se calcula sobre el texto, no sobre las etiquetas.
- Se retiran `MarkdownEditor.tsx` y `pasteHtml.ts` (ADR-027 y ADR-030), y con ellos el deshacer por `execCommand` (ADR-029): el editor tiene su propio historial.

**Alternativas consideradas.**
- *Ampliar el editor de Markdown:* sin dependencias, pero William seguiría viendo símbolos.
- *Guardar Markdown desde Tiptap:* las tablas con formato, los colores, los avisos y el vídeo necesitan HTML igualmente.
- *Selector de color libre:* descartado por legibilidad y por coherencia con la marca.

**Consecuencias.**
- Los artículos editados en el panel son HTML en git: menos legibles en un diff, pero ya no se editan a mano. Si Diego edita uno por git, debe respetar la forma (un bloque por línea) y la lista blanca, que solo comprueba el servidor al escribir desde el panel.
- `blogSchema` gana `format`, y `BlogPost` `format?`.
- Tests:
  - `tests/unit/blog-html.test.ts`: lista blanca, ataques y conversión de los artículos reales.
  - e2e del editor: formato, listas que continúan, tabla, color, aviso, enlace, vídeo, pegado de Word y Docs, y deshacer.
  - axe con el editor, la tabla y el panel de enlace abiertos.

## ADR-032 — Especificaciones de motos y repuestos editables desde el panel (admin y editor)

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Contexto.** Las especificaciones de las motos solo se podían cambiar en el "JSON avanzado" del editor de ficha, que solo usa el admin y que no es para alguien sin conocimientos técnicos. Los repuestos no tenían especificaciones. Diego decidió que admin y editor puedan editarlas, y que los repuestos lleven una lista libre nombre/valor.

**Decisión.**
- Botón **Especificaciones** en cada fila de Productos, Promociones y Repuestos, para los dos roles.
- **Motos (`SpecsDialog`).** El formulario va por bloques: rendimiento, batería, medidas, equipamiento, licencia y garantía, y características (una por línea).
  - Los kWh se calculan de voltaje × Ah. Si voltaje y Ah no cambian, se conserva el kWh guardado.
  - Por cada versión hay un bloque "lo que cambia" (`specsOverride`): lo vacío usa la ficha.
  - La lógica pura está en `src/domain/specsEdit.ts`: parseo de números (admite `1,200` y `1,5`), errores en llano y `specsChanges`, que describe en el commit qué cambió.
  - Un test comprueba que abrir y guardar cada moto real sin tocar nada devuelve exactamente sus datos.
- **Repuestos.** `Part.specs?: { label, value }[]` (`partSchema`, máximo 30, nombre ≤ 60 y valor ≤ 120 caracteres, sin repetidos). Se muestran como tabla "Especificaciones" en la página pública del repuesto.
- **Servidor.** El PATCH acepta `specs` y `variantSpecs` (productos) y `specs` (repuestos). Cuando el PATCH lleva especificaciones, la ficha resultante pasa por el mismo esquema estricto y las mismas reglas que un PUT completo. Hasta ahora el PATCH no revalidaba porque solo tocaba precio y visibilidad.
- La regla de licencia sin carnet por encima de 32 km/h tiene ahora un mensaje en llano.

**Consecuencias.** El editor puede cambiar datos técnicos que se publican y afectan al comparador y al buscador guiado. El esquema y las reglas lo acotan, y cada cambio queda en el historial con su descripción. El "JSON avanzado" del admin sigue existiendo para lo demás.

## ADR-033 — Promociones en su propia pestaña del panel

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Contexto.** Las promociones son productos con `category: "promociones"` y salían mezcladas en la pestaña Productos. Diego eligió separarlas solo en el panel; la web ya tiene `/promociones`.

**Decisión.** El panel tiene las pestañas Productos · Promociones · Repuestos · Blog. Productos muestra lo que no es promoción y Promociones el resto, cada una con su contador. Es la misma colección, sin cambios de datos ni de API. En Promociones, el botón es "Nueva promoción": copia una promoción existente (o cualquier producto si aún no hay ninguna) y deja la categoría en promociones.

**Consecuencias.** Si el admin cambia la categoría de un producto, pasa a la otra pestaña. La web no cambia.

## ADR-034 — Roles del panel: admin y editor; los permisos van por rol, no por persona

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Contexto.** Diego aclaró que solo hay dos roles, **admin** y **editor**. William es *un* editor, no un rol propio, y en el futuro puede haber más usuarios de cada rol. Se valoró renombrar "editor" a "gestor", pero se descartó: obligaba a cambiar la variable en Cloudflare y "Editor" ya se entiende bien en el panel.

**Decisión.** Se mantienen `AdminRole = 'admin' | 'editor'` y las variables `ADMIN_USERS` / `EDITOR_USERS`, ambas con varios usuarios separados por comas. La documentación y los textos hablan del rol ("el editor"), no de la persona; "William" solo aparece como ejemplo de editor.

**Consecuencias.** Sin cambios en Cloudflare. Un editor nuevo se da de alta añadiéndolo a `EDITOR_USERS` con su contraseña temporal en `ADMIN_INITIAL_PASSWORDS` (19-deployment §12).

## ADR-035 — Stock por versión y por repuesto, con aviso de últimas unidades

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Contexto.** La disponibilidad se ponía a mano (en stock, bajo pedido, próximamente o agotado). Diego pidió llevar el stock y que yo propusiera el umbral.

**Decisión.**
- `stock?: number` (entero de 0 a 9999) en cada versión (`ProductVariant`) y en cada repuesto (`Part`). Es opcional: sin número, manda la disponibilidad puesta a mano, como antes.
- Funciones puras en `src/domain/stock.ts`:
  - 0 unidades → "Agotado", salvo que la ficha diga "Bajo pedido" o "Próximamente";
  - más de 0 → "En stock";
  - del 1 al umbral → aviso **"¡Últimas unidades!"**.
- Umbrales en `src/config/site.ts` (`site.stock`):
  - **motos 2**: son caras y rotan poco;
  - **repuestos 5**: son baratos y rotan más.
- Un producto muestra el aviso si todas sus versiones disponibles llevan número y entre todas no pasan del umbral.
- La capa de datos (`src/data/json.ts`) aplica la disponibilidad real al cargar el catálogo. Así la web entera la usa ya resuelta: tarjetas, ficha, configurador, carrito (agotado no se puede añadir), comparador, filtros y JSON-LD.
- La web nunca muestra el número de unidades, solo el aviso.
- **Panel.** Columna **Stock** editable por admin y editor (`StockCell`); vacío = sin control. La columna Disponibilidad muestra la que verá la web, con el aviso. El PATCH acepta `stock` (`{ variantId: n | null }` en productos, `n | null` en repuestos).

**Consecuencias.** Como las ventas cierran por WhatsApp, el stock no baja solo: el editor lo actualiza y cada cambio es un commit y un build (unos 3 minutos), igual que un precio. Si algún día hay pedidos con backend (Supabase), el stock podrá descontarse al confirmar.

## ADR-036 — Vista previa de la página completa del artículo en el panel

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Contexto.** El editor visual (ADR-031) enseña el formato del texto, pero no cómo queda la página entera (cabecera, foto y modelos relacionados). Diego pidió una vista previa completa.

**Decisión.**
- Botón **Vista previa / Volver a editar** junto a los de guardar. `ArticlePreview` pinta la cabecera como `/blog/[slug]`: categoría, título, entradilla, fecha, minutos de lectura y autor. Después vienen el texto con los mismos estilos `.prose` de la web y los modelos relacionados.
- El formulario se oculta (`hidden`) en vez de desmontarse, así el editor conserva el texto y el historial de deshacer.
- La vista previa no guarda nada.
- **Foto.** Las fotos solo las pone el administrador o se colocan por código (ADR-023/026). Además, Astro las procesa al publicar, así que no tienen dirección en el panel: la vista previa muestra un recuadro en su sitio con el texto alternativo.
- **Seguridad.** El cuerpo se pinta con `dangerouslySetInnerHTML` solo si pasa `validateBlogHtml`, la misma lista blanca que el servidor. Si no la pasa, se muestra un aviso.

**Consecuencias.** Es una aproximación fiel: no incluye la cabecera ni el pie de la web, ni el bloque de contacto final. El vídeo aparece como su enlace, igual que en la web antes de pulsar. Tests: e2e de la vista previa (sin guardar nada, volver sin perder texto ni deshacer, recuadro de la foto) y axe con la vista previa abierta.

## ADR-037 — Contador de caracteres en la descripción del artículo

**Fecha:** 2026-11-25 · **Estado:** aceptada

**Decisión.** Bajo la descripción del artículo, un contador "N/160 caracteres" con un aviso: vacía, un poco corta (menos de 120), buena longitud (120-160) o "Google cortará el final" (más de 160). Está en `descriptionLength` (`blogRules.ts`, puro, con test) y los umbrales son `DESCRIPTION_MIN` y `DESCRIPTION_MAX`. Solo orienta: no bloquea el guardado, porque la descripción también se usa en la lista del blog y a veces conviene otra longitud. No es `aria-live`, para no anunciar cada tecla; está enlazado al campo con `aria-describedby`.

## ADR-038 — Lo que cambia en el panel se alinea con el código

**Fecha:** 2026-11-29 · **Estado:** aceptada

**Contexto.** El 2026-11-28 William (editor) cambió desde `/admin` la Titan Rhino: precio S/ 2,700 → S/ 2,800 y motor 800 W → 1,000 W. El panel solo toca los campos que expone; quedaron con los datos antiguos la descripción, la versión, lo destacado, la tecnología y el SEO de la ficha, la categoría Trimotos, dos FAQ técnicas, el artículo de comparativa y los tests que fijaban esos valores. La ficha técnica, además, mostraba "1 kW" mientras los textos decían "1,000 W".

**Decisión.** Regla de Diego: todo cambio hecho por `/admin` se alinea con el código. Al traer commits del panel (`chore(catalog): … por <usuario>`) se buscan y corrigen los textos con los valores antiguos (ficha, categoría, FAQs, blog, SEO) y los tests que los fijan, en el mismo commit de alineación. `powerLabel` muestra la potencia siempre en W con separador es-PE ("1,000 W"), como se escribe en el panel y en los textos; `kw` queda disponible pero ya no se usa en la ficha.

**Consecuencias.** La SKU `RD-TITANRHINO-800` no se cambia: es un identificador, no un texto visible. Los cables de freno "500 W - 800 W" siguen igual hasta que el cliente confirme si valen para el motor de 1,000 W.

## ADR-039 — Mensajes de WhatsApp sin emojis

**Fecha:** 2026-11-29 · **Estado:** aceptada

**Contexto.** Después de ADR-028, Diego seguía viendo "Hola �" al pulsar los botones de WhatsApp desde Chrome en el ordenador. Comprobado el 2026-11-29: todos los enlaces de producción van a `api.whatsapp.com/send` con el 👋 bien codificado (`%F0%9F%91%8B`), y la página intermedia de WhatsApp lo pasa intacto tanto a `whatsapp://send` como a `web.whatsapp.com/send`. El emoji se pierde dentro de WhatsApp Web, así que desde la web no hay enlace que lo evite. `wa.me` sigue rompiéndolo en el servidor.

**Decisión.** Los mensajes predefinidos de WhatsApp no llevan emojis:
- saludo "Hola, …" en asesoría, consulta de modelo, pedido, contacto, soporte, manual, categoría, garantía y repuestos;
- en el pedido, cada línea empieza por "• " (U+2022, un carácter tipográfico, no un emoji), y quedan "Total estimado:" y "Notas:" sin icono.

Desaparecen los iconos por tipo de repuesto (`accessoryIcon`). `tests/unit/whatsapp-no-emoji.test.ts` comprueba los mensajes del constructor y cualquier "Hola …" escrito en `src`.

**Alternativas consideradas.** *Emojis antiguos (✋, ⚡):* podrían aguantar, pero no estaba comprobado en WhatsApp Web y no hay equivalentes para moto, batería o total. *Dejarlos:* en el ordenador el cliente envía "Hola �".

**Consecuencias.** El mensaje se ve igual en el móvil, en la app de escritorio y en WhatsApp Web. Cuando los mensajes sean editables desde el panel (spec `docs/26`), el panel avisará si se escribe un emoji.

## ADR-040 — Textos de cada moto en el panel y aviso "Revisa los textos"

**Fecha:** 2026-11-29 · **Estado:** aceptada

**Contexto.** El panel dejaba al editor cambiar precio y especificaciones, pero no los textos. El 2026-11-28 la Titan Rhino pasó a S/ 2,800 y 1,000 W, y unos 15 textos quedaron con los valores antiguos (ADR-038). Diego pidió dos cosas: que lo que se cambia por el panel quede alineado y que el texto de cada moto también pueda cambiarse.

**Decisión.**
- **Diálogo Textos.** Cada moto, también las promociones, tiene un diálogo Textos para admin y editor. Permite editar subtítulo, claim, descripción, la descripción de cada versión, destacados, tecnología, las preguntas frecuentes de la moto y el título y la descripción para Google, estos dos con contador (`SEO_TITLE_IDEAL` = 60 y `descriptionLength`, ADR-037).
  - La lógica vive en `src/domain/textsEdit.ts`, que es puro. Los límites se miden sobre el texto ya limpio. Se rechazan los caracteres de control y los invisibles de dirección.
  - Los errores usan la misma etiqueta y la misma posición que la pantalla ("Texto del bloque 2", "Puntos destacados, línea 3").
  - Abrir y guardar sin tocar nada deja la ficha idéntica: hay un test por cada moto real.
- **Revisa los textos.** Al guardar especificaciones o un precio de la tabla, `src/domain/textAlign.ts` compara los valores efectivos de cada versión antes y después del cambio. Después busca el valor antiguo en los textos y en las características, tanto las de la ficha como las de cada versión.
  - **Formas que reconoce:** las habituales de precio (con céntimos según `formatMoney`), potencia, velocidad, autonomía (también "entre X y Y km" y "X a Y km"), voltaje, Ah, kWh, carga máxima, horas de carga y garantía.
  - **Sustitución:** solo cambia números completos, conserva la coma decimal y escribe el valor nuevo con el formato de la web.
  - **Valores ambiguos:** no propone nada si un valor antiguo pasa a dos valores distintos o si otra versión mantiene el antiguo.
  - **Selección:** cada frase lleva su casilla, marcada por defecto.
  - **Guardado único:** el dato, los textos y las características marcadas van en un solo PATCH, es decir, en un solo commit. Las características vuelven a `specs.features` o a `variantSpecs[id].features`. `texts` solo viaja si se marcó algún texto.
- **Tabla de precios.**
  - Las revisiones se abren de una en una.
  - Antes de revisar se espera a que termine la cola de escrituras de la fila.
  - El PATCH revisado usa el sha de la versión que se revisó, así que si alguien la cambió entretanto, la respuesta es 409 en lugar de pisar sus textos.
  - `latestEntry` en el contexto del panel da la ficha más reciente, igual que `latestSha` da el sha.
- **PATCH de producto con `texts`.** El servidor comprueba la forma y los límites (`parseTexts`, `textsErrors`), aplica los textos (`applyTexts`) y revalida la ficha con el esquema. En el commit, el cuerpo dice qué cambió ("textos: descripción, SEO").
- **Modal.** `showModal()` pasa a `useLayoutEffect` para que el foco inicial que pone un hijo con `useEffect` no se pierda. Lo usan el paso "Revisa los textos" y "Contraseña actual" en "Cambiar contraseña".

**Fuera del alcance.** Las categorías, las FAQs generales y el blog no entran: los alinea el desarrollador al traer cambios del panel (ADR-038).

**Consecuencias.**
- El editor puede cambiar los textos públicos y el SEO de las motos, y cada cambio queda en el historial.
- Si una frase dice el valor con otras palabras ("mil vatios"), hay que repasarla a mano en "Textos".
- Si otra versión mantiene el valor antiguo, la frase tampoco se propone, porque no se sabe a qué versión se refiere.

## ADR-041 — Redes sociales, número y mensajes de WhatsApp desde el panel

**Fecha:** 2026-11-30 · **Estado:** aceptada

**Contexto.** Las redes, el número y los mensajes estaban en el código (`site.ts`, `WhatsAppMessageBuilder`). El número podía venir además de `PUBLIC_WHATSAPP_NUMBER`, y las redes aún apuntaban a EG Motors. Diego quiere poder editarlos desde el panel.

**Decisión.**
- **Fuente única:** `src/content/settings/contact.json`, validado por `parseContactSettings` (`src/domain/contactSettings.ts`, puro, sin zod). Guarda las cuatro redes (TikTok, Instagram, Facebook y YouTube), el número (`whatsappNumber`) y cinco mensajes: `general`, `inquiry`, `orderGreeting`, `orderClosing` y `support`.
- `site.ts` lo importa: un dato mal formado rompe el build. `phoneDisplay` ("+51 9XX XXX XXX") se calcula del número.
- Se retira `PUBLIC_WHATSAPP_NUMBER` del código, la CI, el deploy, `.env.example`, vitest y Playwright. Las previews de Cloudflare usan también el número real.
- `WhatsAppMessageBuilder` sigue siendo el único que monta mensajes: toma los textos de `site.messages` y cambia `{modelo}` con `fillModel`.
- **API:** `GET` y `PATCH /api/admin/settings` (`functions/api/admin/settings.ts` y `_lib/settings.ts`). La operación nueva `settings` es de admin y editor.
  - 403 si el editor intenta cambiar el número;
  - 409 si el sha está anticuado;
  - 422 si los datos no son válidos, con la lista de errores;
  - sin cambios no hay commit (`commit: null`).
- **Panel, pestaña "Redes y WhatsApp"** (`ContactPanel`):
  - redes y mensajes: admin y editor. Cada red con **Abrir**; cada mensaje con su "dónde se usa", contador y vista previa ("Así llega");
  - número: solo el admin, escrito dos veces, con la pista "En la web se ve como +51 …". El editor lo ve en solo lectura;
  - **Probar enlace** abre WhatsApp con el número y el mensaje de asesoría;
  - el PATCH lleva solo lo que cambió, y el botón es **Guardar redes y WhatsApp**.
- **Validación de los mensajes:** sin emojis (bloquea el guardado, ADR-039), con `{modelo}` en la consulta y máximo 500 caracteres. El número es 51 seguido de un móvil de 9 cifras que empieza por 9.
- **Commit:** `chore(settings): actualizar redes y WhatsApp por <usuario>`, con la lista de cambios en el cuerpo.
- **Guardarraíl de la CI:** el número solo puede vivir en `contact.json` (paso "No hay teléfonos ni secretos hardcodeados", sobre `src` y `public`).
- **Redes iniciales:** tiktok.com/@raiden.peru, instagram.com/raiden.peru y facebook.com/RaidenPeruOficial. YouTube, vacío.

**Desviaciones respecto al spec** (`docs/26-spec-textos-y-contacto.md`):
1. Los emojis **bloquean** el guardado, no solo avisan. También ®, ™ y ©, por coherencia con `tests/unit/whatsapp-no-emoji.test.ts`. El error nombra el carácter ("quita «👋»…").
2. `{modelo}` es obligatorio y estricto en **Consulta de un modelo**: tiene que aparecer una vez, y en los demás mensajes no puede aparecer.
3. Se rechazan los caracteres invisibles (control, dirección, ancho cero, guion blando), con la misma regla que `HIDDEN` en `textsEdit.ts`.
4. Las URLs de las redes: solo `https://`, sin usuario, contraseña ni puerto, y del dominio de esa red. Se guardan normalizadas.
5. YouTube aparece en el pie y en la ficha solo si tiene enlace; ahora está vacío.
6. `scripts/validate-content.mjs` no duplica la validación, porque ya la hace el build al importar `site.ts`.
7. El 409 se gestiona dentro de la pestaña: recarga lo actual y pide repetir el cambio, con un solo aviso.
8. **Probar enlace** también lo ve el editor (solo abre WhatsApp).
9. Se añaden un contador por mensaje y la pista del número.

**Cambio visible al desplegar.** Las redes del pie, de `/contacto` y de las fichas pasan de EG Motors (egmotors.peru / EGMOTORSPERU) a RAIDEN (raiden.peru / RaidenPeruOficial). Los datos legales de EG Motors SAC (razón social, RUC) no cambian.

**Consecuencias.**
- Diego y William cambian redes y mensajes sin tocar código; el número solo lo cambia el administrador. Cada guardado es un commit y un build (unos 3 minutos).
- Un `contact.json` inválido editado a mano rompe el build, así que nunca llega a producción.
- **Orden del despliegue (corrige el plan):** `PUBLIC_WHATSAPP_NUMBER` se borra de Cloudflare Pages (Production y Preview) **después** de desplegar esta rama, no antes. El código nuevo ya no la lee, así que dejarla no hace daño; si se borra antes y se lanza otro build del `main` antiguo, ese build usaría el número por defecto de `site.ts`, el mismo de hoy. Borrarla después es lo seguro.

## ADR-042 — Los fallos del almacén y de configuración salen en lenguaje de tienda; el detalle técnico, al log

**Fecha:** 2026-11-30 · **Estado:** aceptada; matiza ADR-026 en los fallos del almacén y de configuración

**Contexto.** La auditoría final de `feat/textos-y-contacto` vio que, cuando GitHub fallaba con algo que no era un conflicto, el panel recibía el mensaje técnico del almacén tal cual: la ruta del fichero, el repositorio, la rama o "GitHub rechazó el token (401): revisa GITHUB_TOKEN…". Varias pantallas (carga del catálogo y del blog, borrar, editores) muestran el mensaje del servidor sin filtrar, así que William podía verlo en productos, repuestos, blog y redes. Los `_lib` solo traducían el 409.

**Decisión.**
- `TechnicalError` (`functions/api/admin/_lib/http.ts`) separa el detalle técnico (`message`) del aviso para la tienda (`publicMessage`). `NotFoundError` y `UpstreamError` del almacén (`github.ts`) heredan de ella, y `configError` la usa.
- Avisos: al leer, "No se han podido cargar los datos ahora mismo; inténtalo en unos minutos y, si sigue, avisa al administrador"; al guardar o borrar, "No se han podido guardar los cambios ahora mismo; …"; si falta algo (404), "No se ha encontrado lo que buscas; recarga la página y, si sigue, avisa al administrador".
- `errorResponse` registra el detalle con `console.error` (log de Cloudflare Pages) y responde con el aviso. Se mantienen el código (`upstream`, `not_found`) y el estado HTTP (502, 404); el 409 sigue con el mensaje que le dan los `_lib`.
- `tests/unit/admin-store-errors.test.ts` comprueba que la respuesta no lleva `GITHUB_TOKEN`, "github", el repositorio, la rama ni la ruta, y que el log sí.
- Mismo criterio en los avisos propios de `handlers.ts` y `blog.ts`: sin rutas de fichero, "repositorio", git, frontmatter ni sha. Ficha o artículo que ya no existe → "No se ha encontrado esta ficha / este artículo: puede que la/lo hayan borrado. Recarga la página"; ficha guardada con JSON roto → "Hay una ficha del catálogo guardada con datos que el panel no entiende; avisa al administrador"; artículo guardado que el panel no entiende o no pasa el esquema → "El artículo /blog/<dirección> … avisa al administrador" (la dirección pública ayuda a decir cuál es; los motivos de `blogRules` ya son llanos). La ficha cambiada (409) y la dirección ya usada al crear tampoco llevan la ruta. La ruta y el motivo van con `console.error`; lo comprueba `tests/unit/admin-plain-messages.test.ts`.
- Configuración incompleta (falta `GITHUB_TOKEN`, `ADMIN_KV` o `SESSION_SECRET`): 500 `config` con "Falta parte de la configuración del panel; avisa al administrador". La variable que falta va al log. La pantalla "El panel no está disponible" ya no repite el mensaje del servidor en su bloque plegado: dice que la variable aparece en el registro de las funciones en Cloudflare Pages.
- Guardar o borrar sin el sha (la versión del fichero) o con uno mal formado, en fichas, artículos y redes: 400 `bad_request` con "Faltan datos para guardar: recarga la página e inténtalo de nuevo" (`badVersion`). El panel siempre envía el sha, así que solo pasa con una página desfasada o una llamada a mano; el detalle va al log.

**Consecuencias.** El administrador ya no ve el detalle de GitHub ni la variable que falta en el panel ("Detalle:" muestra el mismo aviso llano); para diagnosticar, mira el log de la función en Cloudflare Pages.

## ADR-043 — Textos del panel en llano para el editor

**Fecha:** 2026-12-01 · **Estado:** aceptada; completa ADR-042 en el cliente y en los textos de pantalla

**Contexto.** Diego pidió revisar todos los textos del panel pensando en William, que lleva la tienda y no necesita entender tecnicismos (el ejemplo fue «Sin emojis: en WhatsApp Web se ven como «�»»). La revisión encontró nombres técnicos, explicaciones del «por qué» que sobraban y errores que hablaban de la máquina. El más grave estaba en el cliente: `handleError` tapaba los avisos que el servidor ya da en llano (ADR-042) y ponía «No se pudo guardar ahora mismo…» incluso al **cargar**.

**Decisión.**
1. **Avisos del servidor, tal cual.** `handleError` (`AdminApp.tsx`) muestra `err.message` sin prefijos ni «Detalle:». Los motivos que lo acompañan (`details`) se ven si son de una validación o de un conflicto; los demás (por ejemplo un artículo guardado que no pasa el esquema), solo el administrador. Un error del navegador o de programación (TypeError…) va a la consola y la pantalla dice «Algo salió mal. Vuelve a intentarlo.», igual que los antiguos «Error inesperado» y «Estado desconocido».
2. **Conexión en llano** (`AdminApiClient`): sin conexión, «No hay conexión. Revisa tu internet y vuelve a intentarlo.» (el mensaje del navegador va a la consola); error del servidor sin aviso propio o respuesta que no es JSON, «El panel no respondió. Inténtalo en unos minutos y, si sigue, avisa al administrador»; un 401 sin cuerpo usa `SESSION_EXPIRED_MESSAGE`. El 500 no controlado del servidor dice «Algo falló en el panel; inténtalo de nuevo y, si sigue, avisa al administrador».
3. **Emojis** (matiza ADR-039 solo en el texto): la ayuda dice «Sin emojis: algunos clientes no los ven bien»; el error, «<etiqueta>: quita «👋» porque algunos clientes no lo verían bien» («los verían» con varios). Bajo el campo se muestra sin la etiqueta y con mayúscula inicial. Ya no se nombra «WhatsApp Web» ni «�». El prefijo «<etiqueta>: » se mantiene porque `contactFieldErrors` reparte los errores por campo con él.
4. **«Claim» pasa a «Eslogan»** en todo lo que se ve (Textos, Editar ficha, errores, «Revisa los textos», guía) y en el resumen del commit (`textsChanges`: «eslogan»). La clave del JSON sigue siendo `claim`.
5. **Vocabulario de Perú:** «celular», «computadora», «video» (sin tilde) y «archivo» en lo que ve el usuario. No cambian los textos de la web pública ni los valores guardados (por ejemplo `VIDEO_LINK_TEXT`, que va dentro del HTML de cada artículo).
6. **Licencia frente a velocidad.** La regla sale de `productRules` a `licenseErrors` (`catalogRules.ts`) y la usan el servidor y el diálogo de Especificaciones antes de enviar. Error: «Con más de 32 km/h hace falta licencia: cambia la licencia o la velocidad».
7. **Cabeceras con el nombre.** Un 422 de una ficha dice «No se pudo guardar <nombre>», «No se guardaron las especificaciones / los textos / los cambios de <nombre>»; un artículo, «No se pudo guardar el artículo». El aviso de borrado del catálogo usa el nombre.
8. **Motivos técnicos solo para el administrador.** Si la ficha o el artículo no pasan el esquema, el editor recibe un solo motivo, «Hay un dato que la web no acepta; avisa al administrador» (`plainDetails` en `handlers.ts`; el detalle, al log). El HTML pegado que la lista blanca no admite se resume para el editor en «Parte del texto tiene un formato que la web no acepta (quizá algo pegado de otra página). Bórralo y vuelve a pegarlo sin formato.» (`plainBlogErrors`), en el panel y en el servidor. No cambian `validateBlogHtml` ni los mensajes de `schemas.ts`.
9. **Conflictos.** Ficha: «Otra persona cambió esta ficha mientras tanto. La tabla ya muestra la versión actual: repite tu cambio.»; dentro de una ventana de edición se añade «Cierra esta ventana, ábrela de nuevo y repite tus cambios.». Artículo: «Otra persona cambió este artículo mientras lo editabas.», sin recargar el catálogo; el servidor tampoco nombra la dirección en ese 409.
10. **Otros textos:** «Guardar solo el dato» → «Guardar sin cambiar los textos»; la capacidad de la batería ya no explica la fórmula; la consulta explica `{modelo}` («Deja {modelo} tal cual: ahí sale el nombre de la moto y su versión»; el token no cambia); el enlace del blog ya no menciona `mailto:`; la Premium más barata se dice en soles; «Solo el administrador puede gestionar el blog» (falso) pasa a «No tienes permiso para el blog»; el borrado del catálogo y Accesos (solo administrador) separan lo práctico de lo técnico; «Nuevo producto» calcula bien la dirección para trimotos y promociones; los errores de Editar ficha usan las etiquetas, no las claves del JSON.
12. **Tras la revisión de la rama:**
    - El conflicto del almacén (`ConflictError`, `github.ts`) pasa a ser un `TechnicalError`: responde «Otra persona cambió estos datos mientras tanto: recarga la página e inténtalo de nuevo» y la ruta y el sha van al log. Además, `putPost` y `deletePost` capturan ese conflicto en la escritura (una carrera) y responden con el aviso del artículo, como `settings.ts`.
    - Al crear un artículo con una dirección ya usada, el editor lee «Ya hay un artículo con ese título: cámbialo un poco» (no tiene campo de dirección); el administrador sigue viendo la dirección.
    - `plainDetails` usa una **lista blanca** de motivos que se sabe que son llanos (`knownPlain`: Textos, especificaciones de repuesto, licencia y la Premium en soles, `premiumError`); el resto de motivos de `productRules` («V·Ah/1000», «kebab-case», «isDefault», «céntimos»…) llega al editor como el aviso genérico, también en el primer paso del PATCH.
    - El servidor no envía motivos técnicos a quien no es administrador: artículo guardado inválido (`readPost` recibe el rol), redes guardadas inválidas y errores de forma de un PATCH de redes (solo pasan los de un campo de la pestaña).
    - En el cliente, `errorLines(err, technical)` y `plainMessage(err)` (`context.ts`) aplican la misma regla en `handleError`, en las cajas «No se ha guardado:» (Especificaciones, Textos, Redes y WhatsApp, artículos, Editar ficha, «Revisa los textos» y Borrar) y en la carga del panel.
    - Un 500 sin `code` en el cuerpo es `upstream` («El panel no respondió…»), no `config`: «El panel no está disponible» solo sale si el servidor dice `config`.
    - `parsePost` devuelve en qué fase falló (`stage`: esquema o reglas) para no validar dos veces.
    - La Premium más barata dice lo mismo en el cliente y en el servidor: «… no puede ser más barata que la Estándar».
11. **Guía** (`docs/24`): sin la nota ni los marcadores de capturas; «raiden.com.pe/admin»; la recuperación de la contraseña del administrador remite a `docs/19` §12.2; la sección 6 se separa en «Tú: envía las fotos» y «Para el administrador»; sin GitHub, git, «reconstruye» ni Markdown; la tabla de errores frecuentes recoge los textos nuevos.

**Consecuencias.**
- El administrador sigue viendo el detalle cuando lo hay (motivos del esquema, del HTML o de un 502) y los textos técnicos de Accesos, Editar ficha y el aviso de publicación, que solo ve él.
- Los tests negativos de textos técnicos (sin «slug», «commit», «build» ni «Cloudflare» para el editor) siguen pasando; los que fijaban los textos antiguos se actualizan.
- Los planes y especificaciones antiguos (`docs/26`, `docs/27`, `docs/28`) citan los textos de entonces y no se reescriben.
