// Solo lectura. Incluye entidades del registro aunque no tengan estado.
(async () => {
  const hass = document.querySelector("home-assistant").hass;
  const entidades = await hass.callWS({ type: "config/entity_registry/list" });
  const etiquetas = await hass.callWS({ type: "config/label_registry/list" });
  const nombres = ["alerta", "alerta_apagar"];
  const ids = etiquetas.filter(e => nombres.includes(e.name) || nombres.includes(e.label_id))
    .map(e => e.label_id);
  const filas = [];
  for (const { entity_id, labels } of entidades) {
    const asignadas = (labels ?? []).filter(l => ids.includes(l));
    if (asignadas.length) filas.push({
      entity_id, etiquetas: asignadas.join(", "),
      estado: hass.states[entity_id]?.state ?? "Sin estado",
      conflicto: asignadas.length > 1
    });
  }
  console.table(filas);
})().catch(console.error);
