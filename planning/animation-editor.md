# Animation Editor

Este es el plan para la creación de esta herramienta. Está construida sobre otra herramienta 'editor' que debe servir como guía básica de estilo y funcionamiento.

La data persiste en localStorage y se exporta como un JSON estructurado.

## Concepto

Es un editor de animaciones.
Funciona mediante un canvas con frames. 
Voy creando elementos y estos elementos tienen tamaño y rotación y esta data se guarda en frame tras frame. Los frames no tienen extensión de tiempo, solo son una secuencia básica. 
Las instancias tienen los mismos valores que actualmente tienen, además de rotación y notas.

## Flujo
El usuario entra, ve sus proyectos, los cuales puede abrir o borrar o duplicar.

## JSON
El usuario puede descargar el JSON y también copiarlo al clipboard.
El usuario puede importar el JSON como archivo o copiarlo en un campo que será leído por la aplicación. Esto se maneja desde paneles y menús.

## Frames y secuencias
Al crear un nuevo FRAME, este FRAME aparece luego del último frame de la SECUENCIA actual. Luego, estos frames se pueden reordenar, pero siempre se crea al final el nuevo frame, duplicando instancias y posiciones del último frame de la secuencia actual.

## Desarrollo
Construye sobre este proyecto. Pushéalo a mi repositorio git [animation-editor](https://github.com/mauriciolaser/animation-editor.git). Todo se crea en esta carpeta.

## Documentación
Todos los documentos de planning se deben crear en /planning/Plan.md. Ese documento maestro irá cambiando con estas espeficaciones. También crea Design.md que es el que tiene las directrices maestras del proyecto.