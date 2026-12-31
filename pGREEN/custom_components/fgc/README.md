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
