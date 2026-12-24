# Laboratorio · Calefacción Shadow en GREEN

Solo en la VM 110, rama migration/green. BLUE continúa controlando la casa. Este panel muestra qué haría GREEN con la demanda que recibe de las válvulas reales. Las franjas de GREEN solo afectan al simulador. Los dos interruptores cambian los helpers locales de GREEN.

## Instalación

1. Descomprime en una carpeta temporal. Desde allí copia las carpetas myDashboards y myPackages sobre /config, conservando las rutas. Copia dashboards_enabled.yaml a /config. No sobrescribas archivos existentes. Si ya hay un índice de dashboards, añade solo la entrada dashboard-laboratorio a ese índice.
2. Mantén en packages_enabled.yaml las entradas alias_caldera y cfg_calefaccion ya validadas. Añade una sola vez lo siguiente al mismo nivel.

```yaml
control_trvs_shadow: !include myPackages/calefaccion/control_trvs.yaml
```

3. En configuration.yaml integra este bloque. Si ya existe lovelace, añade únicamente dashboards bajo esa clave. Conserva los recursos existentes. Si ya existe dashboards, integra la nueva entrada en su mapa.

```yaml
lovelace:
  dashboards: !include dashboards_enabled.yaml
```

4. Comprueba en myPackages/calefaccion/configuracion.yaml que están invierno, calefaccion, lista_trvs y el horario. Si falta el horario añade el siguiente bloque raíz una sola vez. Si ya está definido en otro lugar, evita duplicarlo.

```yaml
schedule:
  calefaccion_schedule:
    name: Calefacción Schedule
    monday: &laborable
      - from: "07:30:00"
        to: "22:00:00"
    tuesday: *laborable
    wednesday: *laborable
    thursday: *laborable
    friday: *laborable
    saturday: &fin_semana
      - from: "08:30:00"
        to: "22:00:00"
    sunday: *fin_semana
```

5. El package Shadow previo debe definir input_boolean.shadow_caldera y switch.shadow_caldera. Deja fuera control.yaml, control_calefaccion.yaml y cualquier automatización que escriba en las TRV. Revisa los cambios con git status --short y git diff. Ejecuta ha core check y solo si valida, ha core restart en GREEN.
6. Abre Laboratorio como administrador. Comprueba que aparecen cuatro radiadores y que el horario tiene los valores anteriores con schedule.get_schedule. Si hay entidades con sufijo _2, revisa los identificadores antes de continuar.

## Prueba sin accionar equipos

- Con Invierno o Habilitación general apagados, la salida simulada debe permanecer apagada.
- Activa ambos dentro de horario. Sin demanda debe seguir apagada. Si todas las TRV están off, es normal. Espera una demanda natural para ver la prueba positiva.
- Cuando alguna TRV en heat o auto comunique heating, deben coincidir demanda, orden y simulación. Desactiva la habilitación general. La demanda puede continuar pero la orden y el simulador deben apagarse.
- Los sensores sin conexión no cuentan como demanda. El histórico necesita Recorder y tiempo para acumular datos.
- La vista usa cuatro posiciones fijas. El controlador se guía por group.lista_trvs. Si añades válvulas, amplía la cuadrícula y el mapa de nombres del componente.
- La automatización escribe exclusivamente en input_boolean.shadow_caldera. La promoción a control físico requerirá otro actuador y revisar las protecciones de la caldera. No basta con cambiar el alias.

## Retirada

Apaga la habilitación general. Quita solo la entrada control_trvs_shadow y la entrada del dashboard añadida. Si el índice era nuevo, retira también su inclusión. Valida y reinicia GREEN. Conserva la configuración anterior de ventilación y los demás paquetes.
