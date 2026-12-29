// Ejecutar en la consola de GREEN. Solo modifica etiquetas del registro.
(async () => {
  const hass = document.querySelector("home-assistant")?.hass;
  if (!hass) throw new Error("Abre Home Assistant antes de ejecutar el script.");
  const ws = (type, data = {}) => hass.callWS({ type, ...data });
  const nombre = "alerta_apagar";
  const opuesta = "alerta";
  const entidades = [
    "switch.alias_lavavajillas",
    "media_player.my_box",
  ];

  const etiquetas = await ws("config/label_registry/list");
  function buscar(nombre) {
    const matches = etiquetas.filter(e => e.label_id === nombre || e.name === nombre);
    if (matches.length > 1) throw new Error("Etiqueta ambigua: " + nombre);
    return matches[0]?.label_id;
  }
  const conflicto = buscar(opuesta) ?? opuesta;
  const id = buscar(nombre) ?? (await ws("config/label_registry/create", {
    name: nombre,
    icon: "mdi:power-off",
    color: "red",
    description: "Dispositivos que deben apagarse en caso de alerta"
  })).label_id;
  if (!id || id === conflicto) throw new Error("Revisa los identificadores de las etiquetas.");

  const filas = [];
  for (const entity_id of entidades) {
    try {
      const leer = () => ws("config/entity_registry/get", { entity_id });
      const { labels } = await leer();
      if (!Array.isArray(labels)) throw new Error("No se pudieron leer las etiquetas");
      if (labels.includes(conflicto)) {
        filas.push({ entity_id, resultado: "Conflicto con " + opuesta });
        continue;
      }
      const existe = labels.includes(id);
      if (!existe) {
        await ws("config/entity_registry/update", { entity_id, labels: [...labels, id] });
      }
      const actual = (await leer()).labels;
      const ok = [...labels, id].every(l => actual.includes(l)) && !actual.includes(conflicto);
      filas.push({
        entity_id,
        resultado: ok ? (existe ? "Ya asignada" : "Asignada") : "Revisar etiquetas",
        etiquetas: actual.join(", ")
      });
    } catch (error) {
      filas.push({ entity_id, resultado: error.message ?? String(error) });
    }
  }
  console.table(filas);
})().catch(console.error);
