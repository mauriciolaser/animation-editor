# Animation Editor Plan

## Objetivo
Transformar el `Layout Editor` actual en un `Animation Editor` web estatico que permita crear proyectos locales, editar secuencias de frames sobre un canvas fijo, y exportar/importar un JSON estructurado apto para reconstruir la animacion.

## Punto De Partida
La base existente ya resuelve varias piezas que conviene conservar:

- App estatica con `index.html`, `main.js`, `styles.css` y `editor/main.js`.
- Persistencia en `localStorage`.
- Home con listado de proyectos.
- Canvas interactivo con seleccion, drag, resize, capas e inspector.
- Import/export JSON y copiado al portapapeles.
- Internacionalizacion `es/en`.

La implementacion debe construirse sobre esta base, evitando rehacer lo que ya funciona.

## Objetivos Funcionales
- Gestionar proyectos locales: crear, abrir, borrar y duplicar.
- Editar animaciones basadas en `sequences` y `frames`.
- Mantener instancias persistentes entre frames, con cambios por frame en posicion, tamano, rotacion y notas.
- Crear nuevos frames siempre al final de la secuencia actual duplicando el ultimo estado.
- Reordenar frames dentro de la secuencia.
- Importar/exportar/copiar/pegar JSON del proyecto.
- Mantener una UX similar al editor actual, pero adaptada a timeline y secuencias.

## Cambios De Alcance Respecto Al Editor Base
- El documento deja de ser una unica lista de `instances` y pasa a ser un proyecto de animacion con `sequences` y `frames`.
- La edicion principal ya no es solo espacial; ahora tambien es temporal.
- Las instancias deben soportar `rotation` y `notes`.
- Home gana accion de duplicar proyecto.
- Import JSON debe funcionar tanto desde archivo como desde texto pegado por el usuario.

## Modelo De Datos Propuesto
Version inicial propuesta para el contrato exportado:

```json
{
  "version": 2,
  "canvas": {
    "width": 1920,
    "height": 1080,
    "aspect": "16:9"
  },
  "sequences": [
    {
      "id": "sequence_001",
      "name": "Sequence 001",
      "frames": [
        {
          "id": "frame_001",
          "instances": [
            {
              "id": "instance_001",
              "label": "Instance 001",
              "x": 120,
              "y": 120,
              "width": 260,
              "height": 160,
              "rotation": 0,
              "z": 0,
              "color": "#e8bf52",
              "notes": ""
            }
          ]
        }
      ]
    }
  ]
}
```

## Decisiones De Modelado
- `sequences` es el nivel contenedor principal.
- Cada `frame` guarda snapshot completo de sus instancias.
- `instance.id` se preserva entre frames para representar la misma entidad a lo largo del tiempo.
- La creacion de frame duplica el snapshot del ultimo frame de la secuencia activa.
- No se introduce duracion por frame en esta primera version.
- `rotation` se almacena en grados.

## Fases De Implementacion
### Fase 1. Reestructuracion Del Dominio
- Extraer y aislar helpers de documento, normalizacion y persistencia.
- Reemplazar `createBlankDocument()` por una version orientada a secuencias y frames.
- Crear utilidades puras para:
  - crear proyecto vacio
  - crear secuencia vacia
  - crear frame vacio
  - duplicar frame
  - normalizar documentos importados
  - clonar snapshots sin compartir referencias
- Actualizar semantica de versionado del JSON.

Entregable:
- Modelo de datos nuevo estable y serializable.

### Fase 2. Persistencia Y Home
- Mantener `localStorage` pero migrar la key o version de almacenamiento.
- Agregar duplicado de proyecto en Home.
- Verificar apertura segura de proyectos viejos:
  - opcion A: ignorar documentos del layout editor
  - opcion B: migrarlos a una secuencia y frame inicial

Recomendacion:
- Implementar migracion automatica simple desde el formato viejo a:
  - `1 sequence`
  - `1 frame`
  - `instances` heredadas

Entregable:
- Home lista proyectos de animacion y permite duplicarlos sin perder datos.

### Fase 3. Shell De Editor De Animacion
- Reorganizar el layout del editor para introducir:
  - panel de secuencias
  - timeline/lista de frames
  - canvas central
  - inspector lateral
- Mantener navbar, idioma y status bar.
- Definir seleccion activa de:
  - secuencia
  - frame
  - instancia

Entregable:
- Navegacion interna completa entre secuencias, frames e instancias.

### Fase 4. Canvas E Interaccion
- Reusar el sistema actual de canvas, hit testing y drag/resize.
- Extender render y edicion para soportar `rotation`.
- Dibujar instancias rotadas en canvas.
- Ajustar handles y seleccion para objetos con rotacion.

Nota:
- Para reducir riesgo, la primera implementacion puede editar `rotation` desde inspector aunque los handles de resize sigan siendo axis-aligned.

Entregable:
- Edicion visual funcional por frame con move, resize y rotacion.

### Fase 5. Timeline Y Frames
- Crear UI para listar frames de la secuencia activa.
- Agregar acciones:
  - nuevo frame
  - duplicar frame
  - borrar frame
  - reordenar frame
- Regla obligatoria:
  - `Nuevo frame` siempre crea al final de la secuencia activa duplicando el ultimo frame.
- Al cambiar de frame, cargar snapshot correspondiente en canvas e inspector.

Entregable:
- Timeline funcional con persistencia correcta.

### Fase 6. Secuencias
- Crear UI para:
  - nueva secuencia
  - renombrar secuencia
  - duplicar secuencia
  - borrar secuencia
  - cambiar orden si se considera necesario
- Decidir si la secuencia nueva parte con un frame vacio o duplica la actual.

Recomendacion:
- Secuencia nueva crea `1 frame vacio` para evitar arrastrar estados no deseados.

Entregable:
- Multiples secuencias editables dentro del mismo proyecto.

### Fase 7. Import, Export Y Clipboard
- Exportar el documento completo como JSON.
- Mantener descarga a archivo.
- Mantener copia al portapapeles.
- Agregar importacion desde:
  - archivo `.json`
  - textarea/modal de pegado manual
- Validar formato y mostrar errores claros.

Entregable:
- Flujos completos de entrada/salida de JSON.

### Fase 8. UX, i18n Y Pulido
- Mover todos los textos nuevos a `data/ui.json`.
- Revisar estados vacios y mensajes.
- Ajustar responsive del editor.
- Confirmaciones para acciones destructivas.
- Revisar accesibilidad basica de listas y botones.

Entregable:
- Editor consistente con la experiencia actual.

### Fase 9. Documentacion Y Release
- Actualizar `README.md`.
- Mantener este archivo como plan maestro.
- Crear o actualizar notas tecnicas en `planning/Design.md`.
- Probar flujo completo antes de push al repositorio `animation-editor`.

Entregable:
- Proyecto documentado y listo para publicarse.

## Orden Tecnico Recomendado
1. Modelo de datos y normalizacion.
2. Persistencia y migracion.
3. Estado interno del editor.
4. UI de secuencias y frames.
5. Canvas con rotacion.
6. Import/export avanzados.
7. i18n, QA y documentacion.

## Riesgos Y Mitigaciones
### Riesgo: duplicacion excesiva de logica entre frame activo y documento completo
Mitigacion:
- Crear helpers puros para leer y escribir siempre sobre `sequenceId`, `frameId` e `instanceId`.

### Riesgo: rotacion complica hit testing y resize
Mitigacion:
- Separar la primera entrega en dos niveles:
  - rotacion editable y renderizada
  - handles avanzados rotados solo si realmente hacen falta

### Riesgo: importaciones invalidas rompen proyectos guardados
Mitigacion:
- Normalizacion defensiva y reemplazo del documento solo despues de validar.

### Riesgo: el estado del editor se vuelva dificil de mantener en un solo modulo
Mitigacion:
- Dividir `editor/main.js` en modulos pequeños aunque se siga en vanilla JS.

## Refactor Recomendado
Antes de meter toda la funcionalidad nueva, conviene partir `editor/main.js` en modulos:

- `editor/document.js`
- `editor/state.js`
- `editor/render.js`
- `editor/interactions.js`
- `editor/import-export.js`
- `editor/ui.js`

No es obligatorio hacerlo todo de una vez, pero si es recomendable desde el inicio de la Fase 1 o 3.

## Criterios De Aceptacion
- Se pueden crear, abrir, borrar y duplicar proyectos.
- Cada proyecto soporta multiples secuencias.
- Cada secuencia soporta multiples frames.
- Crear frame nuevo duplica el ultimo frame y lo agrega al final.
- Se pueden editar `x`, `y`, `width`, `height`, `rotation`, `z`, `color`, `label` y `notes`.
- El canvas refleja exactamente el frame activo.
- El JSON exportado se puede importar sin perdida funcional.
- El pegado manual de JSON funciona.
- Los textos nuevos respetan `es/en`.
- La app sigue funcionando sin backend ni build step.

## Testing Manual Minimo
- Crear proyecto nuevo y verificar guardado local.
- Duplicar proyecto y confirmar que genera nuevo `id`.
- Crear 2 secuencias y navegar entre ellas.
- Crear 3 frames, reordenarlos y confirmar persistencia.
- Editar una misma instancia en distintos frames y verificar snapshots independientes.
- Exportar, borrar proyecto, reimportar y validar equivalencia visual.
- Probar archivo JSON invalido y texto JSON invalido.
- Cambiar idioma y revisar labels nuevos.

## Supuestos Actuales
- El canvas sigue siendo `1920x1080`.
- No hay reproduccion en tiempo real en esta etapa.
- No hay interpolacion entre frames.
- No hay assets externos ni imagenes por instancia.
- El proyecto se mantiene en HTML/CSS/JS vanilla.

## Siguiente Paso Recomendado
Empezar por la Fase 1 con un refactor de modelo de datos y estado, porque casi todo lo demas depende de esa base.
