// Ejecutar en F12 después del git pull. Solo dashboards YAML registrados.
(async () => {
  const hass = document.querySelector("home-assistant")?.hass;
  if (!hass) throw new Error("Abre Home Assistant antes de ejecutar el script.");
  const lista = await hass.callWS({ type: "lovelace/dashboards/list" });
  const rutas = new Set(lista.filter(d => d.mode === "yaml").map(d => d.url_path));
  const filas = [];
  if (!rutas.size) return console.warn("No se encontraron dashboards YAML.");
  for (const ruta of rutas) {
    const panel = ruta || "lovelace";
    try {
      const config = await hass.callWS({
        type: "lovelace/config",
        url_path: ruta || null,
        force: true
      });
      filas.push({ panel, resultado: "Recargado", vistas: config.views?.length ?? "—" });
    } catch (error) {
      filas.push({ panel, resultado: error.message ?? String(error) });
    }
  }
  console.table(filas);
  console.info("Si la vista abierta sigue igual, pulsa F5 para mostrar la configuración recargada.");
})().catch(console.error);
