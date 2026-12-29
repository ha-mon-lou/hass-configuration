// Solo lectura. Ejecutar después de abrir la vista que se quiere revisar.
(() => {
  const tarjetas = [
    "tabbed-card", "decluttering-card", "mushroom-climate-card",
    "mushroom-template-card", "slider-entity-row", "mod-card", "floorplan-card"
  ];
  console.table(tarjetas.map(tarjeta => ({
    tarjeta, registrada: Boolean(customElements.get(tarjeta))
  })));
})();
