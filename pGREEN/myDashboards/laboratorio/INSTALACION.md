# Laboratorio · Diagnóstico de calefacción en GREEN

GREEN (VM 110) controla la caldera real a través de `switch.alias_caldera`. El controlador se carga automáticamente desde `pGREEN/myPackages/calefaccion/control_trvs.yaml`, mediante `!include_dir_named pGREEN/myPackages` en `configuration.green.yaml`.

## Configuración
- `pGREEN/myPackages/myAliases/alias_calefaccion.yaml`: alias del actuador físico.
- `pGREEN/myPackages/calefaccion/configuracion.yaml`: permisos, inventario de TRV y horario general.
- `pGREEN/myPackages/calefaccion/control_trvs.yaml`: demanda, permiso, espera ante datos inciertos y orden de caldera.
- `pGREEN/myDashboards/laboratorio/dashboard.yaml`: diagnóstico; el control habitual de radiadores está en Casa.
- `pGREEN/dashboards_enabled.yaml`: registro de dashboards.

No actives simultáneamente un controlador de caldera en BLUE. No hay que añadir inclusiones manuales de packages.

## Comprobaciones tras actualizar GREEN

1. Ejecuta `ha core check`. Si valida, reinicia GREEN y revisa `ha core logs`.
2. Verifica que existen `binary_sensor.orden_caldera`, `binary_sensor.demanda_calefaccion`, `binary_sensor.calefaccion_permitida`, `binary_sensor.calefaccion_espera_agotada` y `switch.alias_caldera`.
3. Confirma que el alias apunta al actuador físico previsto, que la automatización «GREEN · Control de caldera por alias» está habilitada y que no existe otro controlador activo.
4. Comprueba los estados en Casa → Radiadores y Laboratorio → Calefacción. Durante la gracia por falta de datos, la orden puede estar no disponible. El controlador mantiene su lógica de protección original.
5. Comprueba que al deshabilitar la calefacción la caldera se apaga, sin modificar los programas propios de las TRV. Realiza las comprobaciones de encendido únicamente si existe una demanda natural y es seguro hacerlo.

Si quedan entidades antiguas no disponibles en el registro, elimínalas desde la interfaz de Home Assistant después de comprobar que las nuevas funcionan. No edites directamente `.storage`.
