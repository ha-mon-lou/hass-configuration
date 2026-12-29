# myTools

Utilidades independientes para la consola del navegador en Home Assistant. No se cargan al arrancar HA.

Abre la instancia indicada (GREEN por defecto), comprueba la instancia y entra en **F12 → Console**. Copia el contenido completo del archivo elegido y pulsa Intro. Cada script funciona por separado.

## Etiquetas de entidades

| Archivo | Función |
| --- | --- |
| [alerta.js](alerta.js) | Crea o reutiliza alerta y la asigna a la columna LED, las lámparas de lectura y ambiente, luz/audio y la luz de habitación 2. |
| [alerta_apagar.js](alerta_apagar.js) | Crea o reutiliza alerta_apagar para el lavavajillas y My Box. |
| [listar_alertas.js](listar_alertas.js) | Consulta las asignaciones directas, el estado y los conflictos. |

Los dos primeros requieren permisos para modificar el registro. Revisa la lista de entidades al principio de cada archivo. Conservan las etiquetas existentes y omiten las entidades que ya tienen la etiqueta contraria. Si hay errores, revisa la tabla y vuelve a ejecutar el script tras corregirlos. Para deshacer una asignación, quita la etiqueta en la configuración de la entidad.

Estos scripts no accionan dispositivos ni modifican la escena. En GREEN, `script.escena_alerta` consulta las etiquetas en cada ejecución. Primero apaga luces, interruptores y reproductores con `alerta_apagar`. Después enciende luces e interruptores con `alerta`, con un segundo entre encendidos. Si una entidad tiene ambas etiquetas, prevalece el apagado. Sin entidades etiquetadas no se envían órdenes.

## Diagnóstico de Lovelace

- [comprobar_tarjetas.js](comprobar_tarjetas.js) muestra los componentes registrados en la página actual. Abre primero la vista afectada. Un componente puede estar instalado y aún sin cargar.
- [errores_lovelace.js](errores_lovelace.js) busca tarjetas de error en el DOM accesible. Puede mostrar detalles de configuración en la consola. Revísalos antes de compartirlos.

## Recargar dashboards YAML

Después de actualizar los archivos con `git pull`, ejecuta [reload_dashboards.js](reload_dashboards.js) en la consola. Solicita por WebSocket una lectura forzada de cada panel registrado en modo YAML. Revisa los resultados por panel y pulsa F5 si la vista abierta sigue mostrando el contenido anterior. No reinicia Core ni recarga recursos JavaScript o CSS.

## Migrar zonas geográficas de BLUE a GREEN

1. En BLUE, ejecuta [exportar_zonas.js](exportar_zonas.js). Guarda `zonas-blue.json` localmente. Contiene coordenadas privadas y debe quedar fuera del repositorio.
2. En GREEN, ejecuta [importar_zonas.js](importar_zonas.js) y selecciona el JSON. Comprueba el destino y confirma la creación. Si el navegador bloquea el selector, vuelve a ejecutar el script desde la consola con la página activa.

Se exportan las zonas editables salvo Casa. Se recortan espacios del nombre y se redondean los radios al metro más cercano. Se omiten nombres y centros repetidos, incluso dentro del mismo archivo. Las zonas existentes se conservan. Si falla alguna creación, revisa la consola y repite la importación. Los identificadores pueden cambiar.
