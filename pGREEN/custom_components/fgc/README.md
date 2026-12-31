# FGC en GREEN

Laboratorio muestra S1, S2, L6, L7 y L12. El marcador indica el destino. Pulsa para consultar la línea y la unidad completa.

| Código | Destino |
|---|---|
| BCN | Barcelona Plaça Catalunya |
| SAB | Sabadell Parc del Nord |
| TER | Terrassa Nacions Unides |
| SAR | Sarrià |
| TIB | Av. Tibidabo |
| REI | Reina Elisenda |

Los SVG se sirven desde www/fgc por /local/fgc. Mantén el mapa sin label_mode para mostrar las imágenes. Los destinos desconocidos conservan el código original. Si ya tienes el enlace de la versión anterior, basta con actualizar la rama, validar y reiniciar Core.

Desde /config, tras incorporar la rama y antes del primer reinicio, enlaza únicamente esta integración. Si ya existe el destino, revisa el enlace antes de continuar.

```sh
ln -sT ../pGREEN/custom_components/fgc custom_components/fgc
ha core check
```

Si la comprobación es correcta, reinicia Core. En Laboratorio → FGC comprueba que aparecen marcadores durante el servicio. En Estados busca geo_location.fgc_s2_ y comprueba que cambia la posición tras uno o dos ciclos. El estado mide la distancia en línea recta al hogar en km. Los atributos contienen el sentido, la estación y la puntualidad comunicados por FGC.

El package pGREEN/myPackages/transporte/fgc.yaml controla las líneas y el intervalo en segundos (mínimo 30). Añade la fuente correspondiente al mapa para cada línea adicional, por ejemplo fgc_s1. Recorder excluye los trenes. El mapa queda vacío sin servicio.

Cada par de línea y ut identifica un marcador temporal. Una respuesta completa sustituye la anterior. Tras tres fallos seguidos se retiran los marcadores hasta recuperar datos. El límite de 100 registros protege frente a respuestas parciales. Si se supera al añadir líneas, hará falta paginación.

Datos de [FGC Geotren](https://dadesobertes.fgc.cat/explore/assets/posicionament-dels-trens/) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Se filtran las líneas, se redondean las coordenadas y se calcula la distancia.

## Vista diferida (1.2.3)

Laboratorio → FGC · Diferido mantiene la ruta /dashboard-laboratorio/fgc. La pestaña FGC · Última lectura conserva la tarjeta nativa en fgc-actual. Tras actualizar, valida con `ha core check`, reinicia Core y recarga el navegador. El módulo se registra en frontend.extra_module_url de configuration.green.yaml. No requiere HACS ni otra entrada en Recursos.

Geotren se consulta una vez cada 30 segundos para las cinco líneas. Las respuestas con posiciones idénticas en toda la flota no desplazan el historial. Cada entidad conserva hasta seis muestras en memoria. La tarjeta reproduce los tramos según la hora de recepción con 90 s de retraso más la latencia de FGC. Al arrancar, espera hasta 90 s para llenar el búfer. La cabecera distingue la última consulta correcta del último cambio de la flota. Si se agotan los puntos, el tren espera. Cuando llega una muestra tardía se reproduce el tramo desde su inicio durante 90 s. La velocidad intermedia y las curvas de arranque y frenado son estimaciones. Se usa el reloj del navegador, que debe estar sincronizado con GREEN.

Al cambiar de destino, superar 185 s entre muestras o encontrar coordenadas incompatibles con la vía se muestra directamente la última posición. Nunca se prolonga la trayectoria más allá de la última lectura. La ventana de detalle de Home Assistant muestra la última lectura incluso durante la reproducción.

En la tarjeta v127 las líneas se ajustan a los puntos de estación GTFS para que los intercambios compartan un centro. La tarjeta estima pausas de hasta ocho segundos al atravesar estaciones de la línea, incluso si las lecturas no indican la hora de parada. Estas pausas son ilustrativas y pueden incluir paradas que un servicio concreto omita. Las entidades conservan los datos originales de FGC.

Al coincidir dos trenes se muestran encima y debajo de la posición compartida. Si hay más, se distribuyen en círculo. Las líneas cortas indican el punto común. Pulsa cada icono para consultar su unidad.

Pulsa una estación para ver su nombre y líneas. Los nombres quedan visibles desde zoom 15. Los marcadores de tren miden 22 px y pasan a 26 px desde zoom 14. Ver red recupera el encuadre. El navegador solicita el mapa base gris del ICGC (WMTS MON3857NW). Tras tres errores en una carga se retira el fondo y se conservan las vías, los trenes y las estaciones. Recarga la página para volver a intentar cargar el fondo.

### Datos y mantenimiento

Los 37 puntos y diez trazados por sentido se derivan de [GTFS de FGC](https://dadesobertes.fgc.cat/explore/assets/gtfs_zip/), diciembre de 2026. Se agrupan los andenes por estación y se ordenan los puntos por secuencia. Para regenerarlos desde la raíz del repositorio:

```sh
curl -fL https://www.fgc.cat/google/google_transit.zip -o /tmp/fgc.zip
python myTools/fgc/network.py /tmp/fgc.zip
node --test tests/fgc-motion.test.mjs
python -m unittest tests.test_fgc
```

La última prueba requiere Home Assistant. Al renovar datos o código, actualiza las versiones de las URL en la tarjeta y configuration.green.yaml. Leaflet 1.9.4 se sirve localmente con licencia BSD en www/fgc/vendor. El módulo procede de dist/leaflet-src.esm.js minificado con esbuild 0.28.2 (--minify --format=esm). La hoja de estilo es dist/leaflet.css.

## Control manual

En FGC · Diferido, el selector input_select.fgc_consultas controla globalmente las consultas de GREEN. Activo inicia una consulta inmediata y continúa cada 30 segundos. Apagado cancela el temporizador y retira los trenes. Una solicitud ya enviada puede terminar. Las vías y estaciones siguen disponibles y el navegador puede solicitar cartografía al navegar. La primera instalación empieza activa y después recupera la última selección. Al reactivar se vuelve a llenar el búfer.

## Diagnóstico compartido

`sensor.fgc_estado_api` publica el resultado de cada consulta sin peticiones adicionales. Estados posibles: iniciando, ok, apagado, error y limite (HTTP 429). Se excluye de Recorder. La vista diferida usa sus tiempos incluso cuando las posiciones no cambian.

- ultima_consulta y ultima_consulta_ok indican el último intento y el último éxito en hora local ISO.
- ultima_actualizacion es el último cambio de posición, estación, sentido o composición de la flota observado en GREEN. No es la fecha de publicación de FGC.
- latencia_ms incluye la descarga y el análisis. trenes_activos corresponde a la última respuesta válida.
- peticiones_limite, peticiones_restantes y reinicio_cuota proceden de las cabeceras de la API. Si falla la conexión se conserva la última cuota conocida.
- http_status, error y fallos_consecutivos ayudan a distinguir límites, fallos de red y datos inválidos.
