# Trazal-mockup

Demostración web de **Trazal**, el control de obra para constructoras. Reúne en el navegador las funciones de [Trazal Desktop 0.10](https://github.com/JosephAntonyDev/Trazal-app), con un diseño propio para la web y la identidad amarilla Linde.

Sirve para enseñar el producto y validar la experiencia. No es la aplicación: no tiene servidor, no inicia sesión de verdad y todos los datos de ejemplo son inventados.

Para trabajar con el equipo: [guía de contribución](CONTRIBUTING.md).

## Abrirlo

Con Node 22.12+ o 24+:

```powershell
npm ci
npm run dev
```

Abre `http://127.0.0.1:5175`. Para comprobar y generar la entrega:

```powershell
npm test
npm run build
```

`dist/Trazal-demo.html` es la demostración completa en un solo archivo: se copia a otra computadora y se abre con doble clic, sin servidor ni internet.

## Qué incluye

| Sección | Qué se puede hacer |
|---|---|
| **Mis obras** | Tarjetas parejas con avance y estado, búsqueda sin acentos, filtros, orden y páginas de 12, 24 o 48. Descargar todas en un `.zip` e importarlo en otra computadora. |
| **Resumen de la obra** | Cómo va, siguiente paso, conceptos que requieren atención, últimos movimientos, notas y recordatorio de plazo. |
| **Presupuesto** | Conceptos con clave única, precio, período, peso en la obra e IVA. Vista de una obra o de todas. |
| **Programa** | Cronograma por días, semanas o meses; reparto diario de cantidad e importe; programa fijo con confirmación e historial de cambios. |
| **Avance real** | Estado de cada concepto contra el programa, calendario, historial y captura acumulada con vista previa. |
| **Flujo de efectivo** | Cobros, gastos clasificados en costo directo, oficina central y oficina de campo, fianzas, y pérdidas y ganancias. |
| **Curva S** | Programado, ejecutado y gastado; diferencias, SPI, CPI, costo final y término estimados. |
| **Importar desde Excel** | Reconoce catálogo, programa, avance, gastos y cobros en varios archivos `.xlsx`. Importa todo o solo lo elegido, a una obra nueva o existente. Incluye archivos de ejemplo. |
| **Descargar** | Presupuesto, Curva S y obra completa en Excel; reporte en PDF desde la impresión del navegador. |
| **Sincronización, cuenta y perfil** | Recorrido simulado, tema claro u oscuro y modo ligero. |

**La cinta métrica** es la fecha de corte de cada obra. Al moverla, se recalculan el resumen, el programa, el avance, el flujo y la Curva S.

`Ctrl K` busca obras, conceptos y secciones.

## Diferencias con Trazal Desktop

- **Solo está aquí:** Insumos (lista visual de materiales, trabajos y equipo, sin control de existencias), notas y recordatorio de plazo. Son propuestas acordadas con el cliente que Windows todavía no tiene.
- **Es simulado:** Google, correo, sincronización y la revisión de una obra cambiada en dos computadoras. No se envía nada a internet ni se piden datos reales.
- **Excel:** lee `.xlsx`. Los `.xls` antiguos solo se leen en Windows.
- **Gráfica en Excel:** la hoja Curva S lleva una imagen de la gráfica y sus datos; en Windows es una gráfica editable.

## Reglas de cálculo

- Los importes se redondean a centavos por concepto; el IVA se calcula una sola vez sobre el subtotal. IVA vacío es «por definir», distinto de 0 %.
- El término no puede ser antes que el inicio, ni en la obra ni en sus conceptos.
- Para capturar avance, el programa debe estar fijo. Cambiarlo después pide confirmación y registra usuario, fecha, hora, detalle y motivo.
- El avance es acumulado: sin fechas futuras, sin bajar y sin pasar del 100 %.
- Lo gastado en la Curva S es sin IVA. El flujo de efectivo incluye IVA.

Un Excel «Obra completa» de Trazal Desktop se importa aquí con las mismas cifras.

## Datos guardados

Todo se queda en el navegador: `trazal-projects-v2` (obras), `trazal-profile-v1`, `trazal-nube-v1`, `trazal-theme-v1` y `trazal-ligero-v1`. Las obras y respaldos de versiones anteriores se siguen abriendo; los «pagos» antiguos se conservan, pero no se suman para no contar dos veces un gasto. Si los datos guardados están dañados, se apartan y no se sobrescriben.

**Guardar respaldo** descarga un JSON con obras y perfil. **Restaurar respaldo** reemplaza todo, con confirmación. Para agregar obras sin borrar, usa el `.zip`.

## Organización

- `src/core/`: reglas y cálculos sin interfaz, con sus pruebas. Excel, `.zip` y obras de ejemplo.
- `src/store.tsx`: datos, rutas, fecha de corte y confirmación de cambios.
- `src/ui/`: piezas compartidas, como la cinta, la gráfica y el cronograma.
- `src/views/`: una pantalla por archivo.
- `src/app.css`: colores, temas y estilos.
- `src/caso-anterior/`: la demostración de la primera reunión, fuera de la aplicación pública.
- `scripts/portable.mjs`: genera el HTML de un solo archivo.

La demostración de la primera reunión se abre con `npm run dev -- --mode reunion` y necesita `.analysis/source-data.reunion.json`, que no está en Git. Las decisiones de entonces están en [docs/reunion-2026-11-10.md](docs/reunion-2026-11-10.md) y [docs/plan-app-escritorio.md](docs/plan-app-escritorio.md).

Las fotos tienen sus [créditos y licencias](public/materials/CREDITS.md); las fuentes Manrope y DM Sans usan licencia OFL.
