// GREEN · Selecciona el JSON local. Solo crea zonas tras confirmar.
(() => {
  const selector = document.createElement("input");
  selector.type = "file";
  selector.accept = ".json";
  selector.onchange = () => importar(selector.files[0]).catch(console.error);
  selector.click();

  async function importar(archivo) {
    if (!archivo) return;
    const datos = JSON.parse(await archivo.text());
    if (!Array.isArray(datos)) throw new Error("Se esperaba una lista de zonas");
    const hass = document.querySelector("home-assistant").hass;
    const existentes = [
      ...await hass.callWS({ type: "zone/list" }),
      ...Object.values(hass.states).filter(e => e.entity_id.startsWith("zone."))
        .map(e => ({ ...e.attributes, name: e.attributes.friendly_name }))
    ];
    const clave = s => String(s ?? "").trim().normalize().toLowerCase();
    const plan = datos.map((dato, i) => {
      const { name, latitude, longitude, radius, icon, passive = false, id } = dato ?? {};
      if (typeof name !== "string" || !name.trim() ||
          !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
          !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
          !Number.isFinite(radius) || Math.round(radius) < 1 ||
          typeof passive !== "boolean" || (icon != null && typeof icon !== "string")) {
        throw new Error("Zona inválida en la posición " + (i + 1));
      }
      const zona = { name: name.trim(), latitude, longitude, radius: Math.round(radius), passive };
      if (icon) zona.icon = icon;
      let accion = "Crear";
      if (["home", "zone.home"].includes(id)) accion = "Casa";
      else if (existentes.some(e => clave(e.name) === clave(name))) accion = "Nombre repetido";
      else if (existentes.some(e => Math.abs(e.latitude - latitude) < 1e-6 &&
          Math.abs(e.longitude - longitude) < 1e-6)) accion = "Mismo centro";
      else existentes.push(zona);
      return { zona, accion };
    });
    console.table(plan.map(({ zona, accion }) => ({ nombre: zona.name, metros: zona.radius, accion })));
    const nuevas = plan.filter(p => p.accion === "Crear");
    if (!nuevas.length) return console.info("No hay zonas nuevas");
    if (!confirm("¿Crear " + nuevas.length + " zonas en " + location.host + "?")) return;
    let creadas = 0;
    for (const { zona } of nuevas) {
      try {
        await hass.callWS({ type: "zone/create", ...zona });
        creadas++;
      } catch (error) {
        console.error(zona.name, error);
      }
    }
    console.info("Zonas creadas", creadas, "de", nuevas.length);
  }
})();
