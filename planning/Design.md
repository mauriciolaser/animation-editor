# Animation Editor Design

## Vision
La herramienta debe sentirse como una evolucion natural del editor actual: simple, directa y local-first, pero con una dimension temporal clara mediante secuencias y frames.

## Principios
- Reutilizar la base existente antes de introducir nueva complejidad.
- Mantener el proyecto sin backend y sin build step.
- Priorizar claridad del estado sobre sofisticacion tecnica.
- Diseñar la UX para que el frame activo siempre sea obvio.
- Hacer que el JSON exportado sea estable, legible y facil de validar.

## Arquitectura Propuesta
### App Shell
- `main.js` sigue controlando Home, idioma, about y persistencia global.
- El modulo `editor/` pasa a manejar un `animation document` en vez de un layout plano.

### Modulos Recomendados
- `editor/main.js`: orquestacion general del editor.
- `editor/document.js`: factories, normalizacion, ids y migraciones.
- `editor/state.js`: lectura/escritura del frame activo.
- `editor/render.js`: render del canvas y overlays.
- `editor/interactions.js`: pointer events, drag, resize y seleccion.
- `editor/timeline.js`: secuencias y frames.
- `editor/import-export.js`: archivo, clipboard y validacion.

## Estado Del Editor
El estado en memoria deberia modelarse explicitamente asi:

```js
{
  grid: 10,
  document: { ... },
  selectedSequenceId: 'sequence_001',
  selectedFrameId: 'frame_001',
  selectedInstanceId: 'instance_001',
  drag: null,
  nextIds: {
    instance: 2,
    sequence: 2,
    frame: 2
  }
}
```

## Estrategia De Datos
### Documento Completo
- Fuente de verdad unica.
- Siempre serializable.
- Nunca depender de referencias compartidas entre frames.

### Frame Activo
- Toda edicion visual ocurre sobre el frame activo.
- Los cambios deben escribirse directamente en el snapshot del frame activo.

### Identidad De Instancias
- Una instancia representa el mismo objeto conceptual entre frames si comparte `id`.
- La duplicacion de frame conserva los mismos `instance.id`.
- Crear nueva instancia dentro de un frame debe decidir si:
  - solo existe en ese frame, o
  - se propaga a frames futuros

Decision inicial recomendada:
- Crear instancia solo afecta al frame activo.
- Las propagaciones mas avanzadas quedan fuera de esta primera version.

## UX Recomendada
### Home
- Lista de proyectos con acciones claras: abrir, duplicar, borrar.
- Mantener feedback de `updatedAt`.

### Editor
Distribucion sugerida:
- Columna izquierda: secuencias y frames.
- Centro: canvas.
- Columna derecha: propiedades e informacion de seleccion.

### Jerarquia Visual
El usuario debe poder identificar rapidamente:
- proyecto activo
- secuencia activa
- frame activo
- instancia activa

### Flujo De Frame
- `Nuevo frame` debe ser una accion visible y sin ambiguedad.
- El sistema debe comunicar que el nuevo frame duplica el ultimo de la secuencia.

## Canvas
### Render
- Mantener canvas escalado para entrar en pantalla, conservando coordenadas reales `1920x1080`.
- Dibujar grid, borde del canvas, instancias y seleccion.

### Rotacion
- `rotation` en grados.
- Render usando transformaciones del canvas (`translate`, `rotate`, `restore`).
- El punto de pivote inicial recomendado es el centro de la instancia.

### Seleccion E Interaccion
Primera iteracion recomendada:
- Seleccion por bounding box.
- Drag de posicion.
- Resize axis-aligned.
- Rotacion mediante input numerico en inspector.

Segunda iteracion opcional:
- Handle de rotacion.
- Hit testing sobre rectangulos rotados.

## Importacion Y Exportacion
### Export
- JSON bonito (`pretty`) para legibilidad.
- Versionado explicito.

### Import
- Validar estructura minima.
- Normalizar tipos numericos y strings.
- No reemplazar el documento hasta que la validacion sea satisfactoria.

### Clipboard
- Mantener `copy`.
- Agregar `paste/import from text` mediante modal o panel dedicado.

## Migracion Desde Layout Editor
Si se detecta el formato viejo:

```json
{
  "version": 1,
  "canvas": { ... },
  "instances": [ ... ]
}
```

Se migra a:
- `version: 2`
- `sequences: [ { id, name, frames: [ { id, instances } ] } ]`

Esto permite reutilizar proyectos existentes sin perder trabajo previo.

## Internacionalizacion
- Todo texto visible nuevo va a `data/ui.json`.
- Evitar strings inline en los modulos salvo fallbacks tecnicos.
- Revisar especialmente:
  - timeline
  - secuencias
  - confirmaciones
  - errores de importacion

## Persistencia
- Seguir con `localStorage`.
- Recomendado subir version de la key para separar claramente el editor nuevo del antiguo.

Ejemplo:
- `perulainen.animationEditor.projects.v1`
- `perulainen.animationEditor.lang.v1`

## Limitaciones Del Primer Release
- Sin playback.
- Sin onion skin.
- Sin duraciones.
- Sin interpolacion.
- Sin undo/redo.
- Sin assets externos.

## Criterios De Diseño Tecnico
- Funciones puras para transformaciones de documento.
- Estado UI separado de helpers de dominio.
- Normalizacion defensiva en import.
- Refactors pequeños y verificables por fase.

## Norte De Producto
La primera version debe resolver bien tres cosas:
- editar snapshots por frame
- navegar secuencias y frames sin confusion
- mover JSON de entrada/salida sin friccion

Si esas tres piezas quedan solidas, el editor estara listo para evolucionar luego hacia playback, interpolacion y herramientas mas avanzadas.
