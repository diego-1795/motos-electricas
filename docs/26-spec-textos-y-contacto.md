# Spec — Textos de cada moto y "Redes sociales y WhatsApp" en el panel

**Fecha:** 2026-11-29 · **Estado:** aprobado el diseño, pendiente de plan · ADR previstos: 040 (textos y aviso de alineación) y 041 (redes y WhatsApp)

## 1. Contexto

- Desde `/admin`, el editor (William) puede cambiar precio, stock y especificaciones (ADR-032, ADR-035), pero no los textos de la moto. El 2026-11-28 cambió la Titan Rhino a S/ 2,800 y 1,000 W, y quedaron unos 15 textos con los valores antiguos (ADR-038).
- Regla de Diego: todo lo que se cambie por `/admin` tiene que quedar alineado con el resto de la web.
- Los enlaces de redes, el número de WhatsApp y los mensajes predefinidos están en el código (`src/config/site.ts` y `src/services/whatsapp/WhatsAppMessageBuilder.ts`). Además, las redes todavía apuntan a las cuentas de EG Motors.

## 2. Parte A: textos de cada moto

### A.1 Diálogo "Textos" (admin y editor)

- Botón **Textos** en cada fila de Productos y de Promociones, junto a "Especificaciones". Usa el mismo `Modal` y el mismo estilo que `SpecsDialog`.
- Campos:

  | Campo | Clave en la ficha | Notas |
  |---|---|---|
  | Subtítulo | `subtitle` | una línea |
  | Claim | `claim` | una línea |
  | Descripción | `description` | área de texto |
  | Descripción corta de cada versión | `variants[].description` | una línea por versión, con el nombre de la versión como etiqueta |
  | Puntos destacados | `highlights` | uno por línea |
  | Tecnología | `technology[]` (`title`, `text`) | bloques con Añadir, Quitar y Subir/Bajar |
  | Preguntas frecuentes de la moto | `faqs[]` (`question`, `answer`) | bloques con Añadir, Quitar y Subir/Bajar |
  | Título para Google | `seo.title` | contador: aviso por encima de 60 caracteres |
  | Descripción para Google | `seo.description` | contador con los mismos umbrales que el blog (`DESCRIPTION_MIN`/`DESCRIPTION_MAX`, ADR-037) |

- Las "características" (`specs.features`) se quedan en Especificaciones.
- **Lógica pura** en `src/domain/textsEdit.ts`:
  - `textsForm(product)` y `applyTexts(product, form)`: de la ficha al formulario y del formulario a la ficha.
  - `textsErrors(form)`: errores en lenguaje llano, con los mismos límites que `productSchema`.
  - `textsChanges(before, after)`: lista para el commit, por ejemplo "textos: descripción, destacados, SEO".
- **Sin pérdidas:** abrir y guardar sin tocar nada devuelve exactamente la misma ficha. Esto se comprueba con un test por cada moto real.

### A.2 Aviso "Revisa los textos" al cambiar un dato

- **Lógica pura** en `src/domain/textAlign.ts`:
  - `valueChanges(before, after)` compara la ficha antes y después de un cambio de precio o de especificaciones. Devuelve pares `{ label, from: string[], to: string }` para:
    - precio por versión (`S/ 2,700`);
    - potencia (`800 W`);
    - autonomía (`35-40 km` o `40 km`);
    - velocidad máxima (`25 km/h`);
    - batería (`60V 20Ah`, `1,2 kWh`);
    - carga máxima (`250 kg`);
    - horas de carga (`6-8 horas`);
    - garantía (`6 meses`).
  - `from` lleva las variantes de escritura habituales: con y sin separador de miles, con y sin espacio antes de la unidad (`800 W`, `800W`, `S/ 2700`, `S/2,700`).
  - `to` usa el formato de la web: `powerLabel`, `formatMoney`, `rangeLabel` y similares.
  - `findMentions(product, changes)` recorre los textos de A.1, y también `specs.features`. Devuelve `{ field, index?, before, after }` frase a frase.
  - Solo coincide con números completos: "800 W" no coincide dentro de "1800 W" ni de "800 Wh".
- **Interfaz.** El aviso aparece al guardar en `SpecsDialog` y en `PriceCell`:
  - Si `findMentions` encuentra algo, antes de enviar se abre un paso "Revisa los textos". Cada frase muestra el antes y el después (con la diferencia resaltada) y una casilla marcada por defecto.
  - Botones: **Guardar con los textos marcados** y **Guardar solo el dato**.
  - Si no encuentra nada, se guarda como ahora.
- **Un solo guardado.** Dato y textos van en el mismo PATCH: un commit y un despliegue.
- **Fuera del alcance:** la categoría, las FAQs generales (`src/content/faqs`) y el blog. Esos textos los alinea el desarrollador al traer cambios del panel (ADR-038).

### A.3 Servidor

- `PRODUCT_PATCH_KEYS` añade `texts` (operación `patch`: admin y editor).
- `applyProductPatch` aplica `texts`. La ficha resultante pasa por `productSchema` y por las reglas del catálogo, igual que cuando el PATCH lleva `specs` (ADR-032).
- El mensaje del commit añade `textsChanges`, por ejemplo: `chore(catalog): actualizar titan-rhino por william` + "especificaciones: potencia nominal; textos: descripción, destacados, SEO".

## 3. Parte B: "Redes sociales y WhatsApp"

### B.1 Fuente única: `src/content/settings/contact.json`

```json
{
  "social": {
    "tiktok": "https://www.tiktok.com/@raiden.peru",
    "instagram": "https://www.instagram.com/raiden.peru/",
    "facebook": "https://www.facebook.com/RaidenPeruOficial/",
    "youtube": ""
  },
  "whatsappNumber": "51989853431",
  "messages": {
    "general": "Hola, me gustaría recibir asesoría para elegir mi bicimoto eléctrica RAIDEN.",
    "inquiry": "Hola, me interesa el modelo {modelo}. ¿Pueden darme más información sobre disponibilidad, precio y condiciones de compra?",
    "orderGreeting": "Hola, estoy interesado en realizar el siguiente pedido:",
    "orderClosing": "¿Pueden confirmarme disponibilidad y condiciones de compra?",
    "support": "Hola, necesito soporte técnico para mi bicimoto RAIDEN. Modelo: ___ . Problema: ___"
  }
}
```

- **Esquema puro** en `src/domain/contactSettings.ts` (`contactSettingsSchema`):
  - Cada red es vacía o una URL `https://` de su dominio: `tiktok.com`, `instagram.com`, `facebook.com`, `youtube.com` o `youtu.be`.
  - El número es `51` seguido de un móvil de 9 cifras que empieza por 9.
  - Cada mensaje tiene entre 1 y 500 caracteres. Se admiten saltos de línea, pero no caracteres de control ni emojis: un emoji bloquea el guardado con un error que nombra los caracteres, por ejemplo "quita «👋», en WhatsApp Web los emojis y algunos símbolos se ven como «�»" (ADR-039; decidido al planificar, ver docs/28). Cuentan también símbolos como ®, ™ o © y cualquier carácter fuera del plano básico.
  - `inquiry` debe contener `{modelo}` exactamente una vez.
- `src/config/site.ts` importa el JSON y lo valida al cargar, así que un dato mal formado rompe el build. De ahí salen:
  - `site.social` y `site.whatsappNumber`;
  - `site.phoneDisplay`, que ahora se **calcula** desde el número (`+51 989 853 431`) en vez de escribirse aparte;
  - `site.messages`.
- Se elimina la variable `PUBLIC_WHATSAPP_NUMBER`, que dejaría dos fuentes de verdad. También sale de `.env.example` y de la documentación. **Antes de desplegar**, Diego comprueba en Cloudflare Pages que esa variable no esté definida o la borra.
- `validate:content` (prebuild) valida también este archivo.

### B.2 Mensajes

- `WhatsAppMessageBuilder` sigue siendo el único punto que monta los mensajes. Sus valores por defecto pasan a ser `site.messages`:
  - `buildInquiryMessage` sustituye `{modelo}` por "Nombre (Versión)";
  - el carrito usa `orderGreeting` y `orderClosing`;
  - `SUPPORT_MESSAGE` pasa a ser `site.messages.support`;
  - `WhatsAppLink` usa `general` cuando no se le pasa ningún mensaje.
- El mensaje del formulario de contacto (`buildContactMessage`) no cambia: lo forman los campos que rellena el cliente.
- Se mantienen `api.whatsapp.com/send` (ADR-028) y los mensajes sin emojis (ADR-039).

### B.3 Panel

- Nueva pestaña **Redes sociales y WhatsApp**, visible para los dos roles. Tiene tres bloques:
  1. **Redes sociales.** Un campo por red, con un botón "Abrir" que lleva al perfil en una pestaña nueva. Si se deja vacía, esa red no aparece en la web.
  2. **Mensajes de WhatsApp.** Un área por mensaje, con una explicación de dónde aparece y una vista previa del texto tal como llega. Para `inquiry`, la vista previa usa "Titan Rhino" e indica que `{modelo}` se rellena solo.
  3. **Número de WhatsApp.** Solo lo edita el admin: hay que escribirlo dos veces y hay un botón "Probar enlace" que abre `api.whatsapp.com/send` con ese número. El editor ve el número, pero no puede cambiarlo.
- **API.** `GET /api/admin/settings` y `PATCH /api/admin/settings` (`{ sha, social?, messages?, whatsappNumber? }`).
  - Nueva operación `settings` en `adminPolicy`, para los dos roles.
  - Si el PATCH lleva un `whatsappNumber` distinto del guardado y quien lo envía es editor, responde **403**, comprobado en el servidor (mismo patrón que `blogImage`).
  - Se valida con `contactSettingsSchema` y se aplica el control de concurrencia por `sha` que ya existe.
  - El commit es `chore(settings): actualizar redes y WhatsApp por <usuario>`, con la lista de cambios (por ejemplo "redes: tiktok; mensajes: pedido (saludo)").
- **Lenguaje de tienda** para el editor (ADR-026): sin rutas, claves ni "commit".

## 4. Tests

- **Unitarios:**
  - `textAlign`. El caso Titan Rhino 800 → 1,000 W encuentra las 6 frases de la ficha y no coincide con "1800", "800 Wh" ni "8000". El caso de precio S/ 2,700 → S/ 2,800 encuentra el SEO.
  - `textsEdit`. Abrir y guardar cada moto real sin tocar nada no cambia la ficha; los errores salen en llano.
  - `applyProductPatch` con `texts`, válido e inválido.
  - `contactSettingsSchema`: URLs de otro dominio, número no peruano, `{modelo}` ausente o repetido.
  - `phoneDisplay` calculado.
  - `adminPolicy`: el editor no puede cambiar el número.
  - `WhatsAppMessageBuilder` con mensajes personalizados.
- **e2e:**
  - El editor cambia la potencia, aparece "Revisa los textos", desmarca una frase y sale un único PATCH con los datos y los textos marcados.
  - El editor edita un mensaje y una red, y el campo del número está deshabilitado.
  - El admin cambia el número y le pide la repetición.
  - axe sin fallos en los dos diálogos.
- Se actualizan los tests que fijan las redes de EG Motors o el texto de los mensajes.

## 5. Documentación

- ADR-040 y ADR-041 en `docs/21-decisions.md`.
- Guía del panel (`docs/24-guia-administrador.md` y `/admin/ayuda`): cómo usar "Textos", "Revisa los textos" y "Redes sociales y WhatsApp".
- `docs/19-deployment.md`: se retira `PUBLIC_WHATSAPP_NUMBER`.

## 6. Fuera del alcance

- Textos de repuestos, de categorías, FAQs generales y blog dentro del aviso de alineación.
- Datos de la empresa (dirección, horario, RUC, email).
- Textos generados automáticamente desde los datos (opción descartada el 2026-11-29).
