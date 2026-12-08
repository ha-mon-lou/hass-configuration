# Histórico de cambios

## 2026-12-08 — Sustitución de `toggle` por acciones explícitas en switches Tuya

### Objetivo

Reducir el riesgo de fallos aleatorios al operar enchufes y tomas Tuya mediante `switch.toggle`.

### Diagnóstico

- Los toggles fallaban de forma aleatoria.
- Los servicios explícitos `switch.turn_on` y `switch.turn_off` funcionaban.
- Los cambios se realizaron sobre una rama aislada para permitir volver fácilmente al estado previo.

### Punto de seguridad

- Commit previo: `db830c2`.
- Etiqueta: `rollback-before-tuya-toggle-explicit-actions`.
- Rama de la corrección: `fix/tuya-explicit-switch-actions`.
- El punto previo también fue publicado en el repositorio remoto.

### Cambios realizados

- Creado el script `tuya_switch_toggle_explicit`.
- El script calcula si el switch está encendido:
  - Si está encendido, ejecuta `switch.turn_off`.
  - Si está apagado, ejecuta `switch.turn_on`.
- Sustituidos los toggles directos Tuya en automatizaciones NFC, pulsadores Shelly, webhooks y scripts de escenas.
- Las secuencias genéricas por área y nombre amistoso delegan ahora los toggles al script explícito.
- El enchufe Meross no se modificó y conserva `switch.toggle`.

### Archivos principales modificados

- `myScripts/tuya_switch_toggle_explicit.yaml`
- `myAutomation/NFC/etiqueta-piano.yaml`
- `myAutomation/NFC/etiqueta-habitacion_2_puerta.yaml`
- `myAutomation/pulsadores/shelly_button1/encender_luz_piano.yaml`
- `myAutomation/pulsadores/shelly_ht_button/press-toggle-studioBricks-luz.yaml`
- `myPackages/webhooks/luz_habitacion_2.yaml`
- `myScripts/scene_switches/moes_zt_b_eu2_01.yaml`
- `myScripts/secuencia_of_switches.yaml`
- `myScripts/secuencia_by_area.yaml`
- `myScripts/secuencia_by_friendly_name.yaml`

### Commit actual

- Commit: `fc026be` — `Use explicit actions for Tuya switches`.
- La rama fue subida a `origin/fix/tuya-explicit-switch-actions`.

### Validación inicial

- Los YAML modificados fueron validados sintácticamente.
- Tras reiniciar Home Assistant, todas las pruebas realizadas funcionaron.
- Se mantiene una prueba de observación durante 24 horas.

### Pendiente

- Confirmar el 2026-12-09 si durante las 24 horas reaparece algún fallo aleatorio.
- Si no reaparece, preparar la integración definitiva de la rama en `production`.
- Registrar entidad, hora y estado físico/HA de cualquier fallo observado.
