// BLUE · Descarga local de las zonas editables, excepto Casa.
(async () => {
  const hass = document.querySelector("home-assistant").hass;
  const zonas = (await hass.callWS({ type: "zone/list" }))
    .filter(z => !["home", "zone.home"].includes(z.id))
    .map(({ name, latitude, longitude, radius, icon, passive }) => ({
      name: name.trim(), latitude, longitude, radius: Math.round(radius ?? 100),
      icon, passive: passive ?? false
    }));
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(new Blob([JSON.stringify(zonas, null, 2)], {
    type: "application/json"
  }));
  enlace.download = "zonas-blue.json";
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
  console.info("Zonas exportadas", zonas.length);
})().catch(console.error);
