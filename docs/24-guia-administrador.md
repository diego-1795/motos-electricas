# Guía del administrador de la web RAIDEN

Esta guía explica, paso a paso, cómo usar el **panel de administración** de la web para cambiar precios, ocultar o mostrar productos, agregar productos nuevos, enlazar el manual y la ficha técnica en PDF, poner el video de YouTube, escribir o editar los artículos del blog y cambiar las redes sociales y los mensajes de WhatsApp. Está pensada para el equipo de la tienda (EG Motors): no hace falta saber de programación.

Una regla importante desde el principio: **las fotos no se suben desde el panel**. Se envían a Diego, que las prepara y las coloca en la web; en el panel solo se escribe el nombre (ruta) de cada foto. La sección 6 lo explica con detalle.

> **Sobre las capturas de pantalla.** El panel solo existe cuando la web está publicada en Cloudflare; por eso esta versión de la guía no lleva capturas. Donde pone *[Captura: …]* irá la imagen correspondiente cuando el panel esté en línea. Los nombres de botones y campos que aparecen entre comillas o en **negrita** son exactamente los que verás en pantalla.

## 1. Entrar al panel

El panel se llama **Administración de la web** (productos, repuestos y blog).

1. Abre en el navegador `https://<dominio de la web>/admin` (guárdalo en favoritos: el enlace no aparece en la web pública).
2. Escribe tu **usuario** (`admin` o `william`, en minúsculas) y tu **contraseña** y pulsa **Entrar**.
3. **La primera vez** entrarás con la contraseña temporal que te dio Diego. El panel te pedirá elegir una nueva antes de seguir: escribe la temporal en "Contraseña actual", y tu contraseña nueva dos veces. Debe tener al menos 10 caracteres (una frase con espacios vale) y no puede ser tu usuario ni una secuencia tipo `1234567890`. Solo tú la conocerás.
4. Ya dentro, arriba verás "Conectado como <tu usuario> · Administrador" (o "· Editor"), los botones **Cambiar contraseña** y **Cerrar sesión**, y las pestañas del panel. La sesión dura 12 horas; después vuelve a pedirte la contraseña.

*[Captura: pantalla de inicio de sesión]* · *[Captura: panel abierto con las pestañas Productos, Promociones, Repuestos, Blog y Redes y WhatsApp]*

- **Cambiar la contraseña cuando quieras:** botón **Cambiar contraseña** (arriba). Al cambiarla se cierran las demás sesiones que tuvieras abiertas en otros dispositivos.
- **Si la olvidas (editor):** pide al administrador una contraseña temporal nueva. Él la genera en la sección **Accesos** del panel con **Restablecer contraseña** junto a tu usuario; la temporal se ve una sola vez y al entrar con ella tendrás que elegir otra. Tus sesiones abiertas se cierran.
- **Si la olvida el administrador:** no hay correo de recuperación (el panel no guarda emails). Diego genera una temporal nueva con `npm run admin:password -- admin`, sustituye la entrada `admin:…` en la variable `ADMIN_INITIAL_PASSWORDS` de Cloudflare Pages y vuelve a desplegar; desde ese momento solo vale la temporal nueva.
- Si te equivocas 5 veces seguidas, el acceso de tu cuenta queda bloqueado 15 minutos.
- Si ves **"Sin acceso"**: tu usuario y contraseña son correctos pero ese usuario no está autorizado en el panel. Pide al administrador que lo añada.

En la esquina superior derecha del panel hay un enlace **Ayuda** que abre esta guía.

## 2. Qué puede hacer cada persona

| Acción | Administrador (`admin`) | Editor (p. ej. `william`) |
|---|---|---|
| Ver todos los productos y repuestos, incluidos los ocultos | Sí | Sí |
| Cambiar precios | Sí | Sí |
| Ocultar o mostrar un producto o repuesto | Sí | Sí |
| Cambiar las especificaciones de motos y repuestos (sección 4b) | Sí | Sí |
| Poner el stock (unidades) de cada versión y repuesto (sección 4c) | Sí | Sí |
| Cambiar los textos de cada moto: descripción, destacados, tecnología, preguntas y Google (sección 4d) | Sí | Sí |
| Cambiar las redes sociales y los mensajes de WhatsApp (sección 4e) | Sí | Sí |
| Cambiar el número de WhatsApp (sección 4e) | Sí | No |
| Editar la ficha completa (nombre, versiones, colores, manual, ficha técnica, video…) | Sí | No |
| Agregar o borrar productos y repuestos | Sí | No |
| Escribir, editar o borrar artículos del blog | Sí | Sí, salvo la foto del artículo (la pone el administrador) |
| Subir el PDF del manual o de la ficha técnica | Sí | No |
| Subir fotos | Nadie desde el panel: se envían a Diego, que las coloca por git (sección 6) | — |
| Cambiar su propia contraseña | Sí | Sí |

El editor no ve los botones de las acciones que no puede hacer, ni los datos técnicos del panel (sección Accesos, direcciones internas); y aunque intentara una acción no permitida, el servidor la rechaza.

## 3. Cambiar un precio (administrador y editor)

1. En la pestaña **Productos**, **Promociones** o **Repuestos** busca la fila. Las promociones tienen su propia pestaña, separada de los demás productos. Puedes escribir en el cuadro "Buscar por nombre".
2. Cada producto tiene un campo de precio por versión: **Estándar** y **Premium** (la Titan Rhino solo una). Escribe el nuevo importe **en soles**, por ejemplo `1250`, `1,250` o `1250.50`.
3. Al cambiar el número aparecen **Guardar** y **Cancelar**. El historial de cambios ya guarda quién cambió el precio y de cuánto a cuánto.
4. Pulsa **Guardar**. Aparece el aviso "Publicando… los cambios tardan unos 3 minutos en verse en la web". No hay que hacer nada más.

Reglas que el panel aplica solo:

- El importe debe ser mayor que 0.
- La versión **Premium nunca puede ser más barata que la Estándar**. Si quieres bajar la Premium por debajo de la Estándar actual, baja primero la Estándar.
- Si escribes el mismo precio que ya había, el panel dice "Sin cambios" y no publica nada.

*[Captura: fila de un producto con los campos de precio Estándar y Premium y el botón Guardar]*

## 4. Ocultar o mostrar un producto o repuesto (administrador y editor)

En cada fila hay un interruptor **Oculto**. Al activarlo, el producto desaparece de toda la web (catálogo, comparador, buscador, portada) pero **no se borra**: sus datos y fotos siguen guardados y puedes volver a mostrarlo cuando quieras con el mismo interruptor. Las filas ocultas llevan la insignia "Oculto".

Úsalo para modelos sin stock por mucho tiempo o descatalogados temporalmente. Si solo es falta de stock por unos días, es mejor cambiar la disponibilidad a **Agotado** desde "Editar ficha" (lo hace el administrador): el producto se sigue viendo, pero no se puede pedir.

## 4b. Especificaciones de motos y repuestos (administrador y editor)

En cada fila hay un botón **Especificaciones**.

- **Motos:** se abre un formulario por bloques: *Rendimiento* (autonomía, velocidad, potencia), *Batería* (voltaje, Ah, tipo, horas de carga…; los kWh se calculan solos), *Medidas y capacidad*, *Equipamiento* (motor, frenos, luces, modos de conducción…), *Licencia y garantía* y *Características* (una por línea). Los campos con * son obligatorios. Si la moto tiene versión Estándar y Premium, al final hay un bloque por versión con **lo que cambia**: deja vacío lo que sea igual que en la ficha.
- **Repuestos:** una lista libre de **nombre / valor** (por ejemplo *Voltaje → 48 V*, *Capacidad → 12 Ah*). **Añadir especificación** agrega una fila; las flechas las ordenan y **Quitar** las borra. En la web salen como tabla en la página del repuesto.

Pulsa **Guardar especificaciones**. Si falta algo o un número está mal escrito, el panel lo dice en rojo y no guarda.

## 4c. Stock y "¡Últimas unidades!" (administrador y editor)

En la columna **Stock** de la tabla escribe cuántas unidades hay de cada versión (o del repuesto) y pulsa **Guardar**. Vacío = sin control de stock: manda la disponibilidad que tenga la ficha.

Con un número, la web decide sola:

| Unidades | Motos | Repuestos |
|---|---|---|
| 0 | Agotado (no se puede añadir al carrito) | Agotado |
| Pocas | 1 o 2 → **¡Últimas unidades!** | de 1 a 5 → **¡Últimas unidades!** |
| Más | En stock | En stock |

Si la ficha está en "Bajo pedido" o "Próximamente", con 0 unidades se mantiene eso (se puede seguir pidiendo). La web **nunca muestra el número**, solo el aviso. Como las ventas cierran por WhatsApp, el stock **no baja solo**: actualízalo cuando vendas o recibas mercadería (cada cambio se publica en unos minutos, como un precio).

## 4d. Textos de cada moto (administrador y editor)

Cada moto tiene un botón **Textos**, también las de la pestaña Promociones. Desde ahí cambias lo que se lee en su página y en Google:

- subtítulo, claim y descripción;
- la descripción corta de cada versión;
- los **puntos destacados**, uno por línea;
- los bloques de **Tecnología** y las **preguntas frecuentes** de esa moto. **Añadir** crea uno nuevo, las flechas los ordenan y **Quitar** los borra;
- el **título y la descripción para Google**, con contador. Conviene que el título no pase de 60 caracteres y la descripción, de 160.

Pulsa **Guardar textos**. Si falta algo obligatorio o un texto es demasiado largo, el panel dice en rojo qué campo es ("Texto del bloque 2: es obligatorio") y no guarda.

### Si cambias un precio o una especificación

Al guardar, el panel busca el valor antiguo en los textos y en las características de esa moto, por ejemplo "800 W" o "S/ 2,700". Si lo encuentra, antes de guardar te enseña **Revisa los textos**: una lista de frases con el cambio resaltado, cada una con su casilla marcada. Tienes tres opciones:

- **Guardar con los textos marcados**: guarda el dato y las frases marcadas. Desmarca antes las que no quieras cambiar.
- **Guardar solo el dato**: si prefieres repasar los textos tú en **Textos**.
- **Volver**: regresa sin guardar, con lo que habías escrito.

El dato y los textos se publican de una vez.

El panel solo reconoce las formas habituales de escribir cada valor ("1,000 W", "48V 20Ah", "S/ 2,800", "35 km/h"…). Si una frase lo dice con otras palabras ("mil vatios", "casi un kilovatio"), no la encuentra: revísala en **Textos**. Si otra versión de la moto mantiene el valor antiguo, tampoco propone cambiarlo, porque no sabría a qué versión se refiere la frase.

## 4e. Redes sociales y WhatsApp (administrador y editor)

En la pestaña **Redes y WhatsApp**:

- **Redes sociales:** el enlace completo de TikTok, Instagram, Facebook y YouTube (empieza por `https://`). **Abrir** te lleva al perfil para comprobarlo. Si dejas una vacía, desaparece de la web.
- **Mensajes de WhatsApp:** el texto con el que se abre WhatsApp en cada caso: **Asesoría general**, **Consulta de un modelo**, **Pedido: saludo**, **Pedido: cierre** y **Soporte técnico**. Debajo de cada uno ves dónde se usa, cuántos caracteres lleva (máximo 500) y, en **Así llega**, cómo lo recibirá la tienda. El cliente puede cambiar el texto antes de enviarlo.
  - En **Consulta de un modelo** deja `{modelo}` tal cual, una sola vez: se cambia solo por el nombre y la versión de la moto. En los demás mensajes no se usa.
  - **Sin emojis** (ni símbolos como ® o ™): en WhatsApp Web se ven como «�» y el panel no deja guardarlos. El aviso te dice cuál quitar.
- **Número de WhatsApp (solo administrador):** a ese número llegan todos los pedidos y consultas de la web. Para cambiarlo, escríbelo (51 y las 9 cifras del móvil, sin espacios) y repítelo en **Repite el número nuevo**. Debajo ves cómo quedará en la web ("En la web se ve como +51 …"). Pulsa **Probar enlace** antes de guardar: abre WhatsApp con ese número para comprobar que es el correcto. El editor ve el número, pero no puede cambiarlo; también puede usar **Probar enlace**.

Pulsa **Guardar redes y WhatsApp**. Solo se guarda lo que cambiaste, y la web se actualiza en unos minutos. Si otra persona guardó esta pestaña mientras editabas, el panel carga lo actual y te pide repetir tus cambios.

## 5. Agregar un producto nuevo (solo administrador)

Un producto nuevo se crea **copiando uno parecido** y cambiando lo que haga falta.

1. En la pestaña **Productos** pulsa **Nuevo producto** (en Promociones, **Nueva promoción**, que copia una promoción y la deja en esa categoría; en Repuestos, **Nuevo repuesto**).
2. En el diálogo, elige la "Plantilla (ficha parecida)", escribe el "Slug nuevo" y el "Nombre", y pulsa **Continuar al editor**.
   - El *slug* es el nombre que irá en la dirección web: `/bicimotos/storm-x2`. Solo minúsculas, números y guiones, sin espacios ni tildes (ejemplo: `storm-x2`). Después de guardar no se puede cambiar.
3. Se abre "Nuevo producto: <nombre>" con todos los datos copiados. Revisa:
   - **Subtítulo**, **Claim**, **Descripción**, **Categoría** (bicimotos, trimotos o promociones), **Orden en Recomendados**, **Fecha de publicación**.
   - **Versiones (variantes)**: nombre, versión (Estándar/Premium), **Precio (soles)**, **Disponibilidad**, SKU. Marca una como "Versión por defecto" (normalmente la Estándar).
   - **Colores**: id, nombre y color hex; debajo de cada color, "Añadir foto del color … (por ruta)" si ese color tiene su propia foto (ver sección 6).
   - **Fotos del producto**: las rutas de las fotos de la galería, heredadas del modelo copiado. **Cámbialas** por las del producto nuevo (sección 6): si dejas las del modelo copiado, la ficha nueva mostrará las fotos del otro modelo.
   - **Manual, ficha técnica y video**: ver las secciones 7 y 8.
   - **JSON avanzado**: características técnicas (specs), repuestos compatibles, productos relacionados, preguntas frecuentes. Es texto en formato técnico; cambia solo valores (números y textos entre comillas) y no borres comas ni llaves.
4. Marca **Oculto (no aparece en la web)** si las fotos todavía no están en la web (sección 6): así el producto queda guardado sin verse y sin romper nada; cuando Diego confirme que las fotos están, desmarca "Oculto" (o usa el interruptor **Oculto** de la lista).
5. Escribe un "Motivo (opcional)" y pulsa **Guardar**. Si algo falta o está mal, el panel lo lista bajo "No se ha guardado:" y no publica nada hasta corregirlo.

*[Captura: diálogo "Nuevo producto" con plantilla, slug y nombre]* · *[Captura: editor de ficha completo]*

Para **editar** un producto existente: botón **Editar ficha** en su fila; es el mismo formulario. Para **borrar**: botón **Borrar**, escribe el slug para confirmar y pulsa **Borrar**. Si otro producto o repuesto lo referencia, el panel se niega y te dice cuál: ocúltalo o quita antes la referencia.

## 6. Fotos: cómo se envían y quién las sube

El panel **no sube fotos** (ni de productos, ni de repuestos, ni del blog). El motivo: todas las imágenes de la web se guardan en un formato comprimido (webp) y con un nombre fijo, y eso lo hace Diego con sus herramientas antes de colocarlas en la web por git.

El flujo es siempre el mismo:

1. **Envía las fotos a Diego** por el canal habitual (WhatsApp, correo o carpeta compartida), con la mejor calidad que tengas (JPG o PNG, fondo limpio, al menos 1600 px de ancho). Indica para qué son: qué modelo y qué color, o qué artículo del blog.
2. Diego las convierte a webp y las coloca en la web con un nombre fijo:
   - Producto: `~/assets/products/<slug>-<color>.webp` (por ejemplo `~/assets/products/storm-x2-negro.webp`).
   - Artículo del blog: `~/assets/blog/<slug-del-artículo>.webp`.
   Te confirmará el nombre exacto y el **ancho y alto en píxeles** de cada una.
3. **En el panel escribes esa ruta** en el campo correspondiente:
   - Producto → bloque **Fotos del producto**: cada foto tiene "Ruta de la foto (webp en src/assets)", "Texto alternativo" (qué se ve: "Storm X2 en color negro"), "Ancho (px)" y "Alto (px)". **Añadir foto (por ruta)** agrega otra; **Quitar foto** la retira (siempre debe quedar al menos una).
   - Producto, por color → en el bloque **Colores**, "Añadir foto del color … (por ruta)": la foto que se muestra al elegir ese color en la ficha. Los mismos cuatro campos.
   - Artículo → bloque **Foto del artículo (opcional)**: "Añadir foto (por ruta)" y los mismos campos.
4. Pulsa **Guardar**.

Reglas que el panel comprueba: la ruta debe empezar por `~/assets/` (o por `/` o `https://` si es un enlace externo); el texto alternativo es obligatorio; ancho y alto deben ser números mayores que 0. Lo que el panel **no puede** comprobar es que la foto exista ya en la web: si guardas una ruta de una foto que Diego aún no ha colocado, la publicación falla y la web se queda con la versión anterior (el aviso dirá "No se ha podido publicar"). Por eso, **mientras no existan las fotos, guarda el producto como Oculto** y muéstralo cuando Diego confirme que están; en el blog, deja el artículo sin foto hasta entonces (es opcional).

*[Captura: bloque "Fotos del producto" con una foto y sus cuatro campos]*

## 7. Enlazar o subir el manual de uso y la ficha técnica (PDF) (solo administrador)

Dentro de "Editar ficha" (o "Nuevo producto") hay un bloque **"Manual, ficha técnica y video"** con tres campos:

- **Manual de uso (PDF)**
- **Ficha técnica (PDF)**
- **Video de YouTube**

Tienes dos formas de poner el PDF:

**A) Subir el PDF desde tu computadora (recomendado).**
1. Pulsa el botón **Subir PDF** que hay junto al campo (hay uno para el manual y otro para la ficha técnica).
2. Elige el archivo PDF (máximo 10 MB; si pesa más, comprímelo antes).
3. Espera el mensaje "<archivo> subido (<tamaño>)". El campo se rellena solo con la dirección, por ejemplo `/docs/golden-eagle-manual.pdf` o `/docs/golden-eagle-ficha.pdf`.
4. Pulsa **Guardar** en la ficha para que el enlace quede guardado en el producto. (La subida del PDF y el guardado de la ficha son dos publicaciones distintas; ambas tardan unos minutos.)

**B) Pegar un enlace.** Si el PDF ya está en internet (por ejemplo en la web del fabricante), pega la dirección completa, que debe empezar por `https://`. También sirve una dirección de la propia web que empiece por `/`.

Cuando el manual tiene enlace, la pestaña **Manual de uso** de la ficha pública muestra el botón "Descargar manual (PDF)". Si el campo está vacío, muestra "Disponible próximamente" y un botón para pedirlo por WhatsApp.

Si subes otra vez un PDF con el mismo nombre (mismo producto y mismo tipo), sustituye al anterior.

*[Captura: bloque "Manual, ficha técnica y video" con el botón Subir PDF]*

## 8. Poner el video de YouTube (solo administrador)

1. En YouTube, abre el video y copia el enlace del navegador o del botón "Compartir". Valen enlaces como `https://www.youtube.com/watch?v=XXXX`, `https://youtu.be/XXXX` o `https://www.youtube.com/shorts/XXXX`.
2. Pégalo en el campo **Video de YouTube** del bloque "Manual, ficha técnica y video".
3. Pulsa **Guardar**. El panel guarda el enlace en su forma estándar y, en la web, la pestaña **Video** de la ficha muestra la portada del producto con un botón de reproducir; el video se carga desde YouTube solo cuando el visitante lo pulsa.

Si el campo queda vacío, la pestaña Video muestra el aviso de lanzamiento en el canal de YouTube. Un enlace que no sea de YouTube se rechaza con el mensaje "Video de YouTube: pega un enlace de youtube.com/watch?v=…".

## 9. El blog (administrador y editor)

El editor puede hacer todo lo de esta sección **salvo poner, cambiar o quitar la foto** de un artículo (9.2): en su lugar, el bloque de la foto le recuerda que la pone el administrador. Si quieres una foto en un artículo, envíasela con el título del artículo.

La pestaña **Blog** muestra la lista de artículos con su título, categoría, fecha y si tienen foto, y los botones **Editar**, **Ver** (abre el artículo en la web) y **Borrar**. Los artículos sin publicar llevan la insignia **Borrador** y no tienen botón **Ver**, porque todavía no están en la web.

### 9.1 Editar un artículo

1. Pulsa **Editar** en la fila del artículo. Se abre "Editar artículo: <título>".
2. Campos:
   - **Título** y **Descripción** (el resumen que sale en Google y en la lista del blog). Debajo de la descripción, un contador indica los caracteres: lo ideal son **entre 120 y 160**; con más, Google corta el final. Es solo un aviso, no impide guardar.
   - **Dirección del artículo** (solo la ve el administrador): la parte final de su dirección web (`/blog/…`); no se puede cambiar en un artículo existente. El editor no la ve: sale sola del título.
   - **Categoría**, **Autor**, **Fecha de publicación** y **Fecha de actualización (opcional)**: si retocas un artículo antiguo, pon la fecha de hoy en "actualización".
   - **Modelos relacionados**: marca los productos que se mostrarán al final del artículo.
   - **Foto del artículo (opcional)**: ver 9.2.
   - **Texto del artículo**: se escribe **como en Word**: lo que ves es lo que saldrá en la web, sin símbolos. Encima hay una barra con:
     - **Tipo de texto**: *Texto normal*, *Título* o *Subtítulo* para la línea donde está el cursor.
     - **N**, **K**, **S**, **T**: negrita, cursiva, subrayado y tachado (también Ctrl+B, Ctrl+I, Ctrl+U; en Mac, Cmd). Pulsar otra vez lo quita.
     - **Color**: azul (el de la marca), rojo, verde o gris para el texto seleccionado (solo colores de la marca, para que todo se lea bien). **Resaltar** lo marca en amarillo.
     - **• Lista** y **1. Lista**: al pulsar Enter, la lista sigue sola (2., 3.…). Dos Enter seguidos salen de la lista. Tab dentro de una lista crea una sublista.
     - **Centrar**: centra el párrafo o el título.
     - **Enlace** (Ctrl+K): selecciona el texto, pulsa **Enlace** y escribe la dirección: una página de la tienda (`/repuestos`, `/bicimotos/golden-eagle`) o una web (`https://…`). Con el cursor sobre un enlace puedes cambiarlo o quitarlo.
     - **Tabla**: inserta una tabla de 3×3 con la primera fila de títulos. Con el cursor dentro aparece una segunda barra: **+ Fila**, **+ Columna**, **− Fila**, **− Columna**, **Fila de títulos** y **Quitar tabla**. Tab pasa a la celda siguiente.
     - **Cita**: un texto destacado en cursiva con una línea a la izquierda.
     - **Aviso**: una caja de color con el título *Consejo* (azul) o *Importante* (ámbar) sobre el párrafo donde está el cursor. *Aviso: ninguno* la quita.
     - **Vídeo**: pega el enlace de YouTube (`https://www.youtube.com/watch?v=…` o `https://youtu.be/…`). En la web se ve un botón **Ver el vídeo** y el reproductor se carga al pulsarlo.
     - **Línea**: una línea separadora.
     - **Deshacer** y **Rehacer** (también Ctrl+Z y Ctrl+Shift+Z).
     - **Pegar desde Word o Google Docs**: escribe donde quieras, copia y pega. Se conservan títulos, listas (también las numeradas de Word), negritas, cursivas, tablas y enlaces. Los colores y tipos de letra de Word no se pegan (la web usa los suyos) y las imágenes tampoco: si el artículo necesita una foto, envíasela al administrador.
     - Debajo del editor se ven las palabras y los minutos de lectura (se calculan solos).
     - Los artículos antiguos se abren igual en el editor, ya con su formato; al guardarlos pasan al formato nuevo sin que cambie cómo se ven.
3. Pulsa **Guardar cambios**. Aparece el aviso de publicación; en unos 3 minutos el artículo actualizado está en la web. Si quieres retirarlo de la web sin borrarlo, pulsa **Pasar a borrador**.

**No se pierde lo escrito:** mientras escribes, el panel guarda una copia en este navegador. Si cierras el editor sin guardar, recargas la página o se cierra la sesión, al volver a abrir ese artículo (o **Nuevo artículo**) aparece "Tienes un texto sin guardar…" con **Recuperar** y **Descartar**. La copia solo está en ese navegador y ese ordenador, y se borra al guardar.

Reglas que el panel comprueba antes de guardar: título, descripción y autor no pueden estar vacíos; la fecha debe ser válida; el texto no puede estar vacío; y el blog no debe mencionar euros (€, EUR), "carnet" ni "IVA" (en el Perú: S/, licencia, IGV).

*[Captura: editor de artículo con los campos y el cuadro de texto Markdown]*

**Vista previa:** el botón **Vista previa** (abajo, junto a los de guardar) muestra la página completa tal como se verá en la web: categoría, título, resumen, fecha, minutos de lectura, autor, el texto con su formato y los modelos relacionados. La foto no se puede mostrar antes de publicar: aparece un recuadro en su sitio con su texto alternativo (las fotos las pone el administrador). **Volver a editar** regresa al formulario sin perder nada; la vista previa no guarda nada.

### 9.2 La foto del artículo (solo administrador)

Como en los productos, la foto **no se sube desde el panel** (sección 6): se la envías a Diego, que la coloca como `~/assets/blog/<slug-del-artículo>.webp` y te confirma el ancho y alto.

1. En el bloque **Foto del artículo (opcional)**, pulsa **Añadir foto (por ruta)**. El panel propone la ruta `~/assets/blog/<slug>.webp`; confírmala o corrígela con la que te dio Diego.
2. Rellena **Texto alternativo** (una frase con lo que se ve en la foto; sirve para personas con lector de pantalla y para Google), **Ancho (px)** y **Alto (px)**.
3. Pulsa **Guardar**.

**Quitar foto** deja el artículo sin imagen de cabecera (el archivo sigue en la web por si se necesita). Si la foto aún no está colocada, deja el artículo sin foto y añádela cuando Diego confirme.

### 9.3 Crear un artículo nuevo

1. Pulsa **Nuevo artículo**.
2. Escribe el **Título**: la dirección del artículo sale sola (por ejemplo "¿Cómo elegir una bicimoto eléctrica?" → `como-elegir-una-bicimoto-electrica`; si ya existe, se le añade `-2`). El administrador puede cambiarla antes de guardar; después ya no.
3. Rellena descripción, categoría, fechas, modelos relacionados, la foto (opcional) y el texto.
4. Elige:
   - **Guardar borrador**: lo guarda **sin publicarlo**, aunque esté a medias (solo hace falta el título). Aparece en la lista del panel con la insignia **Borrador** y puedes seguir otro día, o pedir que lo revisen antes de publicar.
   - **Publicar artículo**: en unos minutos estará en `https://raiden.com.pe/blog/<dirección>` y en la lista del blog. Para publicar hacen falta título, descripción, autor y texto.

   Al publicar un borrador, si no cambiaste la fecha de publicación, pasa a ser la de hoy. Pulsar Enter en un campo no publica nada: solo los botones guardan.

### 9.4 Borrar un artículo

**Borrar** → **Borrar artículo** para confirmar. El artículo desaparece de la web en la siguiente publicación. El historial de cambios permite recuperarlo si fue un error (pídeselo a Diego).

## 10. Qué pasa cuando guardas

Cada vez que pulsas **Guardar**, **Publicar artículo**, **Subir PDF** o **Borrar**:

1. El panel envía el cambio al servidor, que lo revisa (campos obligatorios, precios, enlaces seguros, etc.). Si algo está mal, lo verás en rojo y **no se publica nada**.
2. Si está bien, el cambio se guarda en el **historial de la web (GitHub)** con tu usuario, qué cambiaste y el motivo que escribiste. Nada se pierde: siempre se puede volver atrás.
3. Automáticamente se **reconstruye y publica la web**. Arriba del panel aparece el aviso **"Publicando… los cambios tardan unos 3 minutos en verse en la web"** con un contador (o "En cola" → "Preparando la web" → "Publicado" cuando el estado real está conectado).
4. Pasados esos minutos, recarga la página pública para ver el cambio. Si en 10 minutos no se ve, avisa a Diego.

No hace falta esperar a que termine para seguir editando otras cosas; cada guardado es una publicación.

## 11. Errores frecuentes

| Mensaje | Qué significa | Qué hacer |
|---|---|---|
| "Sin acceso" | Tu usuario no está autorizado en el panel | Pedir al administrador que lo añada |
| "La sesión ha caducado" | Pasó demasiado tiempo desde que entraste | Volver a entrar con tu usuario y contraseña |
| "Importe no válido" | El precio tiene letras o un formato raro | Escribir solo números: `1250` o `1250.50` |
| "La versión Premium no puede ser más barata que la Estándar" | Regla de la tienda | Cambiar primero la otra versión |
| "Alguien modificó esta ficha; se ha recargado" | Otra persona guardó la misma ficha antes que tú | Repetir tu cambio sobre los datos recargados |
| "Cierra el editor y vuelve a abrirlo…" | Lo mismo, dentro del editor | Cancelar, abrir de nuevo y repetir |
| "Alguien guardó las redes o los mensajes mientras editabas…" | Otra persona guardó la pestaña Redes y WhatsApp antes que tú | Repetir tu cambio sobre lo que se ha cargado (sección 4e) |
| "… quita «…», en WhatsApp Web los emojis y algunos símbolos se ven como «�»" | Un mensaje de WhatsApp lleva un emoji o un símbolo | Quitar el carácter que indica y volver a guardar |
| "Los dos números no coinciden…" | El número de WhatsApp y su repetición son distintos (administrador) | Escribir el mismo número en los dos campos |
| "No se ha guardado:" seguido de una lista | Faltan datos o hay un valor incorrecto | Corregir lo que indica cada línea |
| "Ruta de destino no permitida" / "el fichero no es un PDF" | El archivo no es un PDF | Elegir un PDF real |
| "El PDF pesa … el máximo es 10 MB" | Archivo demasiado grande | Comprimir el PDF (por ejemplo con "Guardar como tamaño reducido") |
| "foto 1: la ruta debe empezar por ~/assets/…" | La ruta de la foto está mal escrita | Copiar la ruta exacta que dio Diego (sección 6) |
| "La ruta de la foto debe ser ~/assets/blog/<nombre>.webp" | La foto del artículo apunta fuera de la carpeta del blog (administrador) | Usar `~/assets/blog/<dirección>.webp` |
| "Las fotos del blog las pone el administrador…" | Con el usuario de editor se intentó cambiar la foto de un artículo | Enviar la foto al administrador |
| "No se pudo guardar ahora mismo: reintenta en unos minutos" | Problema temporal del servicio | Esperar unos minutos y repetir |
| "Error de configuración del panel" / "El panel no está disponible" | Falta una configuración en el servidor | Avisar a Diego |
| "No se ha podido publicar" | La web no pudo reconstruirse; sigue la versión anterior | Avisar a Diego; normalmente es una foto referenciada que no existe |

## 12. Cosas que siguen haciéndose fuera del panel

Todas las fotos (productos, repuestos y blog: sección 6), las preguntas frecuentes, las reseñas, las categorías y los textos de la portada se cambian por git (los hace Diego). Pídeselos por el canal habitual.
