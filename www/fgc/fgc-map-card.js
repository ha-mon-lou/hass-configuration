const root = "/local/fgc/";
let assets;
function load() {
  return (assets ??= Promise.all([
    import("./vendor/leaflet.js"),
    import("./motion.js?v=125"),
    fetch(root + "network.json?v=120").then((r) => r.json()),
    fetch(root + "vendor/leaflet.css").then((r) => {
      if (!r.ok) throw Error("Leaflet CSS");
      return r.text();
    }),
  ]).catch((error) => {
    assets = null;
    throw error;
  }));
}

class FgcMapCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.trains = new Map();
    this.frame = this.frame.bind(this);
  }
  setConfig() {}
  set hass(value) {
    this.ha = value;
    if (this.isConnected && this.map) {
      this.sync();
      if (this.timer && this.trains.size) {
        clearTimeout(this.timer);
        this.frame();
      }
    }
  }
  async connectedCallback() {
    const generation = (this.generation = Symbol());
    if (!this.map) {
      this.shadowRoot.textContent = "Cargando Barcelona–Vallès…";
      try {
        const [L, motion, network, css] = await load();
        if (!this.isConnected || generation !== this.generation) return;
        this.setup(L, motion, network, css);
      } catch (error) {
        console.error("FGC", error);
        this.shadowRoot.textContent =
          "No se pudo cargar el mapa. Consulta la pestaña FGC.";
        return;
      }
    }
    this.resize.observe(this);
    this.sync();
    this.frame();
  }
  disconnectedCallback() {
    this.generation = null;
    this.resize?.disconnect();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
  }
  setup(L, motion, network, css) {
    this.L = L;
    this.motion = motion;
    network = motion.stationNetwork(network);
    this.network = network;
    this.tracks = motion.displayTracks(network.paths);
    const el = this.shadowRoot;
    el.innerHTML = `<style>
      :host{display:block;height:calc(100dvh - var(--header-height,56px) - 62px);min-height:320px}
      .wrap{height:100%;display:flex;flex-direction:column;background:var(--card-background-color,#fff)}
      header{display:flex;align-items:center;gap:12px;padding:8px 14px;flex-wrap:wrap;font-size:14px}
      output{font-size:13px;color:var(--secondary-text-color)}
      button{margin-left:auto;border:1px solid currentColor;border-radius:20px;padding:5px 12px;background:none;color:var(--primary-color);cursor:pointer}
      #map{flex:1;min-height:220px;isolation:isolate;background:#eef3f6}
      .stop{font:bold 12px sans-serif;padding:2px 5px}
      .train{filter:drop-shadow(0 1px 2px #0006);border-radius:50%;box-shadow:0 0 0 1px white}
      #map.close img.train{width:26px!important;height:26px!important;margin:-13px 0 0 -13px!important}
    </style>
    <div class="wrap"><header><b>Barcelona–Vallès · v125</b><output></output><small hidden>Sin fondo cartográfico</small><button>Ver red</button></header>
    <div id="map"></div></div>`;
    const style = document.createElement("style");
    style.textContent = css;
    el.prepend(style);
    this.status = el.querySelector("output");
    const map = (this.map = L.map(el.querySelector("#map"), { maxZoom: 19 }));
    map.attributionControl.addAttribution(
      '<a href="https://dadesobertes.fgc.cat/">FGC Geotren / GTFS</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
    );
    const base = L.tileLayer(
      "https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/estandard-gris/MON3857NW/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        maxNativeZoom: 18,
        attribution:
          '<a href="https://www.icgc.cat/">© ICGC</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
      },
    );
    // Keep the local railway layers visible even if the basemap is unavailable.
    let errors = 0;
    base.on("loading", () => {
      errors = 0;
    });
    base.on("tileerror", ({ tile }) => {
      tile.style.visibility = "hidden";
      if (++errors >= 3 && map.hasLayer(base)) {
        el.querySelector("small").hidden = false;
        base.remove();
      }
    });
    base.addTo(map);
    const stops = Object.values(network.stations).map((s) => ({
      ...s,
      point: motion.snap(this.tracks[s.lines[0] + "A"], s.point),
    }));
    const fit = () =>
      map.fitBounds(
        stops.map((s) => s.point),
        { padding: [26, 26], animate: false },
      );
    el.querySelector("button").onclick = fit;
    fit();
    const colors = {
      S1: "#c24c10",
      S2: "#007545",
      L6: "#753da5",
      L7: "#9a2055",
      L12: "#006b7a",
    };
    for (const [line, color] of Object.entries(colors)) {
      L.polyline(network.paths[line + "A"], {
        smoothFactor: 0,
        color,
        weight: 4,
        opacity: 0.76,
        interactive: false,
      }).addTo(map);
    }
    const labels = stops.map((s) => {
      const dot = L.circleMarker(s.point, {
        radius: 5,
        color: "#1a3444",
        weight: 2,
        fillColor: "#fff",
        fillOpacity: 1,
      }).addTo(map);
      const info = document.createElement("strong");
      info.textContent = s.name + " · " + s.lines.join(" / ");
      dot.bindPopup(info);
      const name = document.createElement("span");
      name.textContent = s.name;
      return { dot, name };
    });
    const labelStops = () => {
      map.getContainer().classList.toggle("close", map.getZoom() >= 14);
      for (const { dot, name } of labels) {
        dot.unbindTooltip();
        dot.bindTooltip(name, {
          permanent: map.getZoom() >= 15,
          direction: "right",
          offset: [6, 0],
          className: "stop",
        });
      }
    };
    map.on("zoomend", labelStops);
    labelStops();
    this.resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
  }
  sync() {
    if (!this.ha) return;
    const seen = new Set();
    for (const [id, state] of Object.entries(this.ha.states)) {
      if (!id.startsWith("geo_location.fgc_") || state.state === "unavailable")
        continue;
      const a = state.attributes;
      if (!Number.isFinite(a.latitude) || !Number.isFinite(a.longitude))
        continue;
      seen.add(id);
      const old = this.trains.get(id);
      if (old?.state === state) continue;
      const route = this.tracks[a.lin + "A"];
      if (!route) {
        seen.delete(id);
        continue;
      }
      const replay = this.motion.buffered(a, this.network, this.tracks);
      // The visible polyline is the final authority, even for an unknown direction.
      const move = (now) => this.motion.snap(route, replay(now));
      const label = a.friendly_name || id;
      const icon = this.L.icon({
        iconUrl: a.entity_picture || root + "train.svg",
        iconSize: [22, 22],
        className: "train",
      });
      const marker =
        old?.marker ??
        this.L.marker(move(Date.now() / 1000), {
          icon,
          alt: label,
          riseOnHover: true,
        })
          .addTo(this.map)
          .on("click", () =>
            this.dispatchEvent(
              new CustomEvent("hass-more-info", {
                bubbles: true,
                composed: true,
                detail: { entityId: id },
              }),
            ),
          );
      if (old && old.state.attributes.entity_picture !== a.entity_picture)
        marker.setIcon(icon);
      marker.getElement().alt = label;
      marker.getElement().title = label;
      this.trains.set(id, { state, marker, move });
    }
    for (const [id, obj] of this.trains) {
      if (!seen.has(id)) {
        obj.marker.remove();
        this.trains.delete(id);
      }
    }
  }
  frame() {
    this.timer = null;
    const now = Date.now() / 1000;
    let poll = 0,
      failures = 0,
      period = 30;
    let latest = 0,
      interval = 0;
    for (const { marker, move, state } of this.trains.values()) {
      const a = state.attributes;
      latest = Math.max(latest, a.sample_time || 0);
      poll = Math.max(poll, a.last_poll_ok || 0);
      failures = Math.max(failures, a.poll_failures || 0);
      period = a.sample_interval || period;
      interval = a.motion_samples?.length
        ? this.motion.DELAY
        : a.sample_interval || 0;
      const next = move(now);
      if (!marker.getLatLng().equals(next)) {
        marker.setLatLng(next);
        // Leaflet rounds layer points to whole pixels. Preserve fractional
        // motion at network zoom without replacing Leaflet's own transform.
        const point = this.map.project(next);
        marker.getElement().style.translate = `${point.x - Math.round(point.x)}px ${point.y - Math.round(point.y)}px`;
      }
    }
    const age = (stamp) => Math.max(0, Math.floor(now - stamp)) + " s";
    const status = !latest
      ? "Sin trenes visibles"
      : failures
        ? "Error de consulta FGC"
        : poll && now - poll > period + 20
          ? "Sin respuesta reciente"
          : now - latest > interval
            ? "Esperando nuevas posiciones"
            : "Diferido · " + interval + " s";
    const text = [
      status,
      this.trains.size + " trenes",
      poll && "Consulta OK hace " + age(poll),
      latest && "Cambio hace " + age(latest),
    ]
      .filter(Boolean)
      .join(" · ");
    if (this.status.textContent !== text) this.status.textContent = text;
    if (latest && now < latest + interval)
      this.raf = requestAnimationFrame(this.frame);
    else this.timer = setTimeout(this.frame, 1000);
  }
}
if (!customElements.get("fgc-map-card"))
  customElements.define("fgc-map-card", FgcMapCard);
