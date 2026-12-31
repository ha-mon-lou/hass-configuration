# Meross MSS305 · Protección térmica y propuesta de MQTT local

**31 de diciembre de 2026 · Aplazado hasta completar la migración BLUE → GREEN.**

La migración puede continuar con HTTP local. Mantener el broker actual, la vinculación de los enchufes y sus ajustes. El objetivo posterior es averiguar si GREEN puede recibir una alarma térmica real y comunicarla por Telegram. Este documento registra una investigación y un ensayo pendiente.

## Estado observado en GREEN

| MSS305 | Uso | Alias de switch | Alerta habilitada | Acción configurada |
|---|---|---|---|---|
| 01 | Lavandería | `alias_lavanderia` | Sí | `turn_off` |
| 02 | Aire acondicionado | `alias_aire_acondicionado` | Sí | `alert` |
| 03 | Enchufe Despacho 01 | `alias_enchufe_despacho_01` | Sí | `alert` |

Para cada prefijo `wifi_meross_mss305_NN` se han confirmado las siguientes entidades.

- `switch.<prefijo>` indica el estado de la toma.
- `switch.<prefijo>_overheat_alert` habilita los avisos. Un estado `on` indica que la función está habilitada. Por sí solo no acredita una incidencia.
- `select.<prefijo>_overheat_alert_action` elige entre aviso solo (`alert`) y aviso con desconexión (`turn_off`). El destino y la entrega del aviso en esta instalación siguen pendientes de verificación.
- Los sensores de potencia, corriente y tensión permiten contextualizar un apagado. Ninguno mide la temperatura interna. En el inventario de los tres enchufes falta un sensor de alarma activa.

Se propuso valorar aviso con corte en las tres tomas, previa revisión de las cargas y consecuencias de un corte. No se aplicó ningún cambio durante la investigación. La condición de permanente del 03 limita el control manual en Casa y Floorplan. No debe provocar un rearme automático tras una incidencia.

Referencias de configuración en [PR 105](https://github.com/ha-mon-lou/hass-configuration/pull/105) y [PR 106](https://github.com/ha-mon-lou/hass-configuration/pull/106).

## Qué sabemos del protocolo

El sensor de diagnóstico Protocol del dispositivo consultado indicaba HTTP. La pantalla de vinculación mostraba `mqtt-eu-4.meross.com:443`. GREEN consulta el dispositivo por la red local y este mantiene su propia conexión MQTT con Meross. Mosquitto del LXC 102 queda fuera de ese recorrido. Comprobar cada unidad antes del ensayo.

| Mensaje | Evidencia y límites |
|---|---|
| `Appliance.Config.OverTemp` | Meross LAN interpreta los campos de configuración `enable` y `type` y expone el interruptor y el selector. |
| `Appliance.Control.OverTemp` | Figura en una traza pública de MSS305. La integración lo documenta como PUSH y deja pendiente implementar un sensor binario. La presencia de la capacidad en una traza no demuestra que nuestros firmwares emitan el evento al broker local. |

Ejemplo de estructura descrita en el código de Meross LAN, útil como entrada simulada. No procede de una alarma capturada en casa.

```json
{"payload":{"overTemp":{"value":1,"timestamp":1622547802,"type":1}}}
```

La interpretación de `value` como activación o fin de alarma es provisional. No trasladar automáticamente al mensaje PUSH los códigos de `type` de la configuración. Quedan sin confirmar el umbral, la histéresis, el rearme, las protecciones independientes y la entrega de avisos sin Internet. No provocar sobrecalentamiento para ensayar.

## Propuesta de ensayo tras la migración

El LXC 102 escucha en 1883 sobre IPv4 e IPv6, con persistencia, `allow_anonymous false` y `password_file /etc/mosquitto/passwd`. No se observó un listener TLS. Zigbee2MQTT y los clientes actuales deben conservar su configuración.

```mermaid
flowchart TD
  Z[Zigbee2MQTT] --> A[1883 actual]
  G[GREEN] --> A
  G <-->|HTTP local| M[MSS305 02]
  M -.->|MQTT con TLS propuesto| T[8883 propuesto]
  A --> B[Mosquitto LXC 102]
  T --> B
  B -.->|Evento pendiente de validar| H[Automatización GREEN]
  H -.-> N[Telegram]
```

### Primer paso pendiente · inventario de solo lectura

Desde Proxmox, una vez terminada la migración, comprobar versiones, dirección y certificados disponibles.

```bash
pct exec 102 -- bash -c '
head -3 /etc/os-release
dpkg-query -W mosquitto mosquitto-clients openssl
hostname -I
ls -la /etc/mosquitto/conf.d/ /etc/mosquitto/certs/ /etc/mosquitto/ca_certificates/
openssl version
ss -lntp | grep mosquitto
'
```

### Secuencia y criterios de decisión

1. Revisar la versión instalada de Meross LAN y el firmware del 02. Comprobar si ya existe un sensor nativo de alarma. Si cubre la necesidad, evitar la revinculación.
2. Guardar la configuración previa de Mosquitto y documentar cómo restaurar la vinculación a Meross. Confirmar que se acepta la posible pérdida de la aplicación y sus avisos durante el ensayo. Conservar claves, identificadores privados y diagnósticos sin depurar fuera de Git.
3. Preparar un segundo listener TLS en 8883, con certificado compatible, autenticación del dispositivo y permisos limitados a los temas necesarios. Verificar el alcance de las directivas de autenticación en la versión instalada. Mantener el acceso anónimo deshabilitado y preservar los clientes de 1883. Cambiar solo el puerto no activa TLS.
4. Validar primero en un entorno aislado con un cliente de pruebas. Comprobar certificado, rechazo de accesos no autorizados y permisos de publicación y suscripción. Programar cualquier reinicio del broker compartido por la interrupción de los clientes. Confirmar reconexión de Zigbee2MQTT y Home Assistant.
5. Con el aire acondicionado fuera de uso, probar exclusivamente el 02. Usar la comprobación de compatibilidad antes de confirmar la vinculación. Verificar HTTP local, telemetría y recepción de PUSH ordinarios. Mantener 01 y 03 sin cambios.
6. Simular mensajes en un tema de prueba aislado, incluidos duplicados, mensajes antiguos y valores desconocidos. Validar el procesamiento y la notificación de prueba por separado. Una simulación no acredita la entrega de alarmas físicas.
7. Solo con evidencia del evento real y su semántica, valorar un sensor binario y avisos mediante `script.notifica_telegram`. Si únicamente consta un apagado, informar de apagado inesperado con hora y últimas lecturas disponibles. Evitar atribuir causa térmica o reactivar la toma automáticamente.

**Reversión.** Si falla el control, la autenticación o la comunicación con los clientes existentes, detener el ensayo. Restaurar la vinculación original del 02 mediante el procedimiento verificado, recuperar la configuración previa del broker y comprobar HTTP, aplicación oficial, MQTT y Zigbee2MQTT. Dejar constancia de las limitaciones antes de extender la prueba.

## Fuentes técnicas

- [Meross LAN · protocolos y sensor de diagnóstico](https://github.com/krahabb/meross_lan/wiki/Meross-LAN-details)
- [Configuración OverTemp](https://github.com/krahabb/meross_lan/blob/master/custom_components/meross_lan/devices/misc.py) y [textos de las acciones](https://github.com/krahabb/meross_lan/blob/master/custom_components/meross_lan/strings.json)
- [Definición provisional del PUSH](https://github.com/krahabb/meross_lan/blob/master/custom_components/meross_lan/merossclient/protocol/types/control.py#L140) y [traza pública del MSS305](https://github.com/krahabb/meross_lan/blob/master/emulator_traces/U01234567890123456789012345678924-Kpippo-mss305.json.txt)
- [Meross LAN · requisitos TLS para vinculación local](https://github.com/krahabb/meross_lan/discussions/525)
- [Mosquitto · configuración de listeners, autenticación y TLS](https://mosquitto.org/man/mosquitto-conf-5.html)
