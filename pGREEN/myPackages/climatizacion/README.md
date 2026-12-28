# Climatización — Broadlink

Migrado desde pBLUE. El mando GREEN es `remote.wifi_broadlink_rm4_pro_01`.
El Panasonic usa `switch.alias_aire_acondicionado` (Meross MSS305 02).
Las claves de los comandos IR se conservan: deben existir en el almacenamiento
local de Broadlink de GREEN. No se versiona `.storage` ni los secretos.

- `broadlink.yaml`: scripts comunes, apagado de ventiladores y botón.
- `ventilador_despacho.yaml`, `ventilador_habitacion.yaml`, `ventilador_equation.yaml`: controles y temporizadores.
- `ventilador_umbrales.yaml`: modo verano, umbrales, margen y sensación ideal.
- `aire_acondicionado.yaml`: termostato virtual y demanda Panasonic.
- `broadlink_presencia.yaml.disabled`: automatizaciones pendientes de migrar las entidades
  de presencia, el radar y secretos NFC. No se carga automáticamente.

Antes de activar modo auto, revisar helpers: sensación ideal y umbrales
(1.5 / 2.5 / 3.0 °C como referencia, según configuración previa).
El modo verano debe estar activado para control térmico automático.
Los estados de ventiladores y Panasonic son estimados: el IR no confirma
la recepción física; el comando POWER del Panasonic es un toggle.
No enviar POWER automáticamente desde estados desconocidos ni con Meross apagado.
El script `script.apagar_ventiladores_broadlink` queda disponible para
integrarse en el shutdown de GREEN.

Validar con `ha core check`, reiniciar, verificar entidades y probar IR manualmente.
Si GREEN ya contiene helpers UI con estos IDs, evitar duplicados antes de activar.
