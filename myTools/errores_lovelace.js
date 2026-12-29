// Solo lectura. Recorre también las raíces Shadow DOM abiertas.
(() => {
  let total = 0;
  function buscarErrores(root) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "hui-error-card") {
        total++;
        console.log(el, el._config, el.error, el._error);
      }
      if (el.shadowRoot) buscarErrores(el.shadowRoot);
    }
  }
  buscarErrores(document);
  console.log("Tarjetas de error encontradas:", total);
})();
