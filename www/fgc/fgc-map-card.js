import { stationOffsets } from "./offsets.js?v=126";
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
      select{color:inherit;background:var(--card-background-color,#fff);border:1px solid currentColor;border-radius:12px;padding:4px 8px}
      button{margin-left:auto;border:1px solid currentColor;border-radius:20px;padding:5px 12px;background:none;color:var(--primary-color);cursor:pointer}
      #map{flex:1;min-height:220px;isolation:isolate;background:#eef3f6}
      .stop{font:bold 12px sans-serif;padding:2px 5px}
      .train{filter:drop-shadow(0 1px 2px #0006);border-radius:50%;box-shadow:0 0 0 1px white}
      #map.close img.train{width:26px!important;height:26px!important;margin:-13px 0 0 -13px!important}
    </style>
    <div class="wrap"><header><b>Barcelona–Vallès · v127</b><select aria-label="Consultas a FGC" hidden><option>Activo</option><option>Apagado</option></select><output></output><small hidden>Sin fondo cartográfico</small><button>Ver red</button></header>
    <div id="map"></div></div>`;
    const style = document.createElement("style");
    style.textContent = css;
    el.prepend(style);
    this.status = el.querySelector("output");
    this.control = el.querySelector("select");
    this.control.onchange = async () => {
      const option = this.control.value;
      this.control.disabled = true;
      try {
        await this.ha.callService("input_select", "select_option", {
          entity_id: "input_select.fgc_consultas",
          option,
        });
      } catch (error) {
        this.control.value =
          this.ha.states["input_select.fgc_consultas"]?.state;
        console.error("FGC", error);
        this.dispatchEvent(
          new CustomEvent("hass-notification", {
            bubbles: true,
            composed: true,
            detail: { message: "No se pudo cambiar el control de FGC" },
          }),
        );
      } finally {
        this.control.disabled = false;
      }
    };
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
    // Train buttons must remain clickable above permanent station labels.
    map.createPane("fgcTrains").style.zIndex = "660";
    map.on("zoomend", () => {
      labelStops();
      this.layoutTrains();
    });
    labelStops();
    this.resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
  }
  sync() {
    if (!this.ha) return;
    const mode = this.ha.states["input_select.fgc_consultas"]?.state;
    this.control.hidden = !mode;
    if (mode && !this.control.disabled) this.control.value = mode;
    const seen = new Set();
    for (const [id, state] of Object.entries(this.ha.states)) {
      if (mode === "Apagado") break;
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
          pane: "fgcTrains",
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
      this.trains.set(id, { state, marker, move, leader: old?.leader });
    }
    for (const [id, obj] of this.trains) {
      if (!seen.has(id)) {
        obj.leader?.remove();
        obj.marker.remove();
        this.trains.delete(id);
      }
    }
  }
  layoutTrains() {
    const offsets = stationOffsets(
      [...this.trains].map(([id, { marker }]) => {
        const { lat, lng } = marker.getLatLng();
        return { id, lat, lng };
      }),
      this.map.getZoom() >= 14 ? 26 : 22,
    );
    for (const [id, train] of this.trains) {
      const marker = train.marker,
        pos = marker.getLatLng();
      const p = this.map.project(pos);
      const [x, y] = offsets.get(id) ?? [0, 0];
      // Only shift the icon. Leaflet keeps the actual anchor on the track.
      marker.getElement().style.translate = `${x + p.x - Math.round(p.x)}px ${y + p.y - Math.round(p.y)}px`;
      if (!offsets.has(id)) {
        train.leader?.remove();
        train.leader = null;
        continue;
      }
      const end = this.map.unproject(p.add([x, y]));
      const points = [pos, end];
      if (!train.leader) {
        train.leader = this.L.polyline(points, {
          interactive: false,
          weight: 2,
          color: "#304455",
          opacity: 0.9,
        }).addTo(this.map);
      } else {
        const [start, finish] = train.leader.getLatLngs();
        if (!start.equals(pos) || !finish.equals(end))
          train.leader.setLatLngs(points);
      }
    }
  }
  frame() {
    this.timer = null;
    const now = Date.now() / 1000;
    const api = this.ha?.states["sensor.fgc_estado_api"]?.attributes ?? {};
    const poll = Date.parse(api.ultima_consulta_ok) / 1000 || 0;
    const failures = api.fallos_consecutivos || 0;
    const period = api.intervalo_s || 30;
    let latest = Date.parse(api.ultima_actualizacion) / 1000 || 0,
      interval = 0;
    for (const { marker, move, state } of this.trains.values()) {
      const a = state.attributes;
      if (!api.ultima_actualizacion)
        latest = Math.max(latest, a.sample_time || 0);
      interval = a.motion_samples?.length
        ? this.motion.DELAY
        : a.sample_interval || 0;
      const next = move(now);
      if (!marker.getLatLng().equals(next)) marker.setLatLng(next);
    }
    this.layoutTrains();
    const age = (stamp) => Math.max(0, Math.floor(now - stamp)) + " s";
    const paused =
      this.ha?.states["input_select.fgc_consultas"]?.state === "Apagado" ||
      api.estado === "apagado";
    const status = paused
      ? "Consultas desactivadas"
      : failures
        ? api.http_status === 429
          ? "Cuota FGC agotada"
          : "Error de consulta FGC"
        : !this.trains.size
          ? "Sin trenes visibles"
          : poll && now - poll > period + 20
            ? "Sin respuesta reciente"
            : now - latest > interval
              ? "Esperando nuevas posiciones"
              : "Diferido · " + interval + " s";
    const text = [
      status,
      !paused &&
        api.peticiones_restantes != null &&
        `Cuota restante ${api.peticiones_restantes}`,
      this.trains.size === 1 ? "1 tren" : this.trains.size + " trenes",
      !paused && poll && "Consulta OK hace " + age(poll),
      !paused && latest && "Cambio hace " + age(latest),
    ]
      .filter(Boolean)
      .join(" · ");
    if (this.status.textContent !== text) this.status.textContent = text;
    if (this.trains.size && latest && now < latest + interval)
      this.raf = requestAnimationFrame(this.frame);
    else this.timer = setTimeout(this.frame, 1000);
  }
}
if (!customElements.get("fgc-map-card"))
  customElements.define("fgc-map-card", FgcMapCard);
