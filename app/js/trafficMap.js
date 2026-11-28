/**
 * Visualización geográfica fiel 1:1 sobre Palma de Mallorca:
 * - Geometría real de la Ma-20 (464 geo-points, 11,27 km) dividida en 72 segmentos (~155 m)
 * - Geometría real de las 5 autovías radiales (Ma-19, Ma-13, Ma-1, Ma-15, Ma-11)
 * - Geometrías reales de los 11 enlaces con sus ramales curvos de SALIDA (off-ramps)
 *   y ENTRADA (on-ramps) desde datasets/ma20_enlaces_salidas_reales.json
 *   (Ma-19 Aeropuerto, Manacor, C/ Aragó, Ma-13 Inca, Ctra. Sóller, Ocimax,
 *    Son Espases, Puigpunyent, Son Moix, Gènova y Ma-1 Andratx)
 * - Vehículos circulando 1:1 por los 3 carriles (con desplazamiento perpendicular real
 *   a la curva de la vía) + entrando y saliendo físicamente por cada ramal.
 * - Soporte opcional para Google Maps JS API + google.maps.TrafficLayer en vivo.
 */

function googleTrafficColor(speedKmh) {
  if (speedKmh < 22) return '#991b1b';
  if (speedKmh < 42) return '#ef4444';
  if (speedKmh < 65) return '#f59e0b';
  return '#16a34a';
}

function vehicleColor(v) {
  if (v.role === 'pacemaker') return '#22d3ee';
  if (v.role === 'cutter_active') return '#e879f9';
  if (v.isHeavy && v.speedKmh >= 42) return '#60a5fa';
  if (v.speedKmh < 22) return '#ef4444';
  if (v.speedKmh < 52) return '#f59e0b';
  return '#4ade80';
}

function buildPolylineIndex(coordsLonLat) {
  if (!coordsLonLat || coordsLonLat.length < 2) return null;
  const latLngs = coordsLonLat.map(([lon, lat]) => [lat, lon]);
  const cumDist = [0];
  let total = 0;
  for (let i = 1; i < latLngs.length; i++) {
    const dLat = latLngs[i][0] - latLngs[i - 1][0];
    const dLng = (latLngs[i][1] - latLngs[i - 1][1]) * Math.cos((latLngs[i][0] * Math.PI) / 180);
    total += Math.hypot(dLat, dLng);
    cumDist.push(total);
  }
  return { latLngs, cumDist, total: Math.max(total, 1e-9) };
}

/**
 * Interpola posición exacta y vector normal unitario perpendicular al trazado
 * para dibujar los 3 carriles paralelos siguiendo con precisión cada curva de la Ma-20.
 */
function interpolateWithNormal(lineIdx, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const target = clamped * lineIdx.total;
  const { latLngs, cumDist } = lineIdx;

  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] <= target) lo = mid;
    else hi = mid;
  }
  const segLen = Math.max(cumDist[hi] - cumDist[lo], 1e-9);
  const f = (target - cumDist[lo]) / segLen;
  const lat = latLngs[lo][0] + (latLngs[hi][0] - latLngs[lo][0]) * f;
  const lng = latLngs[lo][1] + (latLngs[hi][1] - latLngs[lo][1]) * f;

  // Tangente local y normal perpendicular
  const dLat = latLngs[hi][0] - latLngs[lo][0];
  const dLng = latLngs[hi][1] - latLngs[lo][1];
  const norm = Math.hypot(dLat, dLng) || 1;
  // Normal apuntando hacia la derecha del sentido de marcha
  const nLat = -dLng / norm;
  const nLng = dLat / norm;

  return { lat, lng, nLat, nLng };
}

function slicePolyline(lineIdx, numSegments) {
  const segments = [];
  for (let s = 0; s < numSegments; s++) {
    const t0 = s / numSegments;
    const t1 = (s + 1) / numSegments;
    const pts = [];
    const subSteps = 3;
    for (let k = 0; k <= subSteps; k++) {
      const p = interpolateWithNormal(lineIdx, t0 + ((t1 - t0) * k) / subSteps);
      pts.push([p.lat, p.lng]);
    }
    segments.push(pts);
  }
  return segments;
}

const TILE_LAYERS = {
  voyager: {
    label: 'Mapa Vial',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap contributors',
  },
  satellite: {
    label: 'Satélite Palma',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery',
  },
  dark: {
    label: 'Modo Control Noche',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri Dark Gray Canvas',
  },
};

const MA20_SEGMENTS = 72; // ~155m por segmento sobre los 11,27 km reales

export class PalmaTrafficMap {
  constructor(containerId, datasets, onSelectEnlace) {
    this.containerId = containerId;
    this.datasets = datasets;
    this.enlaces = datasets.enlacesReales?.enlaces || [];
    this.onSelectEnlace = onSelectEnlace;

    this.mode = 'leaflet';
    this.activeEnlace = this.enlaces.find((e) => e.id === 'EX-05') || this.enlaces[0];
    this.showSimulatedOverlay = true;
    this.showVehicles = true;
    this.showRampsAndLabels = true;
    this.showGoogleRealTraffic = true;

    // Índices geométricos exactos de autovías
    this.roadIndex = {};
    for (const feat of datasets.geometria.features) {
      this.roadIndex[feat.properties.ref] = buildPolylineIndex(feat.geometry.coordinates);
    }

    // Índices geométricos exactos de cada ramal de salida (offramp) y entrada (onramp)
    this.offRampIndex = {};
    this.onRampIndex = {};
    for (const e of this.enlaces) {
      if (e.offramp_coords?.length >= 2) {
        this.offRampIndex[e.id] = buildPolylineIndex(e.offramp_coords);
      }
      if (e.onramp_coords?.length >= 2) {
        this.onRampIndex[e.id] = buildPolylineIndex(e.onramp_coords);
      }
    }

    // Estructuras Leaflet
    this.lMap = null;
    this.lTileLayer = null;
    this.lCanvasRenderer = null;
    this.lMa20Segments = [];
    this.lAccessSegments = {};
    this.lOffRampLines = {};
    this.lOnRampLines = {};
    this.lVehicleMarkers = [];
    this.lEnlaceMarkers = [];

    // Estructuras Google Maps
    this.gMap = null;
    this.gTrafficLayer = null;
    this.gMa20Segments = [];
    this.gAccessSegments = {};
    this.gOffRampLines = {};
    this.gOnRampLines = {};
    this.gVehicleMarkers = [];
    this.gEnlaceMarkers = [];

    this.initLeaflet('voyager');
  }

  initLeaflet(styleKey = 'voyager') {
    const L = window.L;
    if (!L) return;

    if (this.lMap) {
      this.lMap.remove();
      this.lMap = null;
    }
    this.gMap = null;
    this.gTrafficLayer = null;
    this.lTileLayer = null;

    const container = document.getElementById(this.containerId);
    container.innerHTML = '';
    if (container._leaflet_id) delete container._leaflet_id;
    this.mode = 'leaflet';

    this.lMap = L.map(this.containerId, {
      center: [39.584, 2.652],
      zoom: 13,
      zoomControl: true,
      preferCanvas: true,
    });

    this.lCanvasRenderer = L.canvas({ padding: 0.5 });
    this.setBaseStyle(styleKey);

    // 1. Autovías radiales de conexión (Ma-19, Ma-13, Ma-1, Ma-15, Ma-11)
    this.lAccessSegments = {};
    for (const ref of ['Ma-19', 'Ma-13', 'Ma-1', 'Ma-15', 'Ma-11']) {
      const idx = this.roadIndex[ref];
      if (!idx) continue;
      L.polyline(idx.latLngs, {
        color: '#020617',
        weight: 7,
        opacity: 0.6,
        renderer: this.lCanvasRenderer,
      }).addTo(this.lMap);

      this.lAccessSegments[ref] = slicePolyline(idx, 10).map((pts) =>
        L.polyline(pts, {
          color: '#16a34a',
          weight: 4,
          opacity: 0.85,
          lineCap: 'round',
          renderer: this.lCanvasRenderer,
        }).addTo(this.lMap)
      );
    }

    // 2. Ramales reales de SALIDA (off-ramps) y ENTRADA (on-ramps) de cada uno de los 11 enlaces
    this.lOffRampLines = {};
    this.lOnRampLines = {};
    for (const e of this.enlaces) {
      const offIdx = this.offRampIndex[e.id];
      if (offIdx) {
        this.lOffRampLines[e.id] = L.polyline(offIdx.latLngs, {
          color: '#f59e0b',
          weight: 4,
          opacity: 0.9,
          dashArray: '6 4',
          renderer: this.lCanvasRenderer,
        })
          .bindTooltip(`↗ Salida: ${e.nombre}`, { sticky: true })
          .addTo(this.lMap);
      }
      const onIdx = this.onRampIndex[e.id];
      if (onIdx) {
        this.lOnRampLines[e.id] = L.polyline(onIdx.latLngs, {
          color: '#22d3ee',
          weight: 4,
          opacity: 0.88,
          renderer: this.lCanvasRenderer,
        })
          .bindTooltip(`↘ Entrada a Ma-20: ${e.nombre}`, { sticky: true })
          .addTo(this.lMap);
      }
    }

    // 3. Trazado principal exacto de la Ma-20 (72 segmentos de ~155 m)
    const ma20 = this.roadIndex['Ma-20'];
    this.lMa20Segments = [];
    if (ma20) {
      L.polyline(ma20.latLngs, {
        color: '#020617',
        weight: 10.5,
        opacity: 0.82,
        renderer: this.lCanvasRenderer,
      }).addTo(this.lMap);

      this.lMa20Segments = slicePolyline(ma20, MA20_SEGMENTS).map((pts) =>
        L.polyline(pts, {
          color: '#16a34a',
          weight: 6.5,
          opacity: 0.95,
          lineCap: 'round',
          renderer: this.lCanvasRenderer,
        }).addTo(this.lMap)
      );
    }

    // 4. Pool de hasta 210 vehículos animados sobre los 3 carriles y ramales
    this.lVehicleMarkers = [];
    for (let i = 0; i < 210; i++) {
      this.lVehicleMarkers.push(
        L.circleMarker([0, 0], {
          radius: 3.6,
          color: '#020617',
          weight: 1,
          fillColor: '#4ade80',
          fillOpacity: 0.96,
          renderer: this.lCanvasRenderer,
          interactive: false,
        })
      );
    }

    // 5. Etiquetas/pines reales de las 11 salidas y entradas de la Ma-20
    this.lEnlaceMarkers = [];
    for (const e of this.enlaces) {
      const cls =
        e.severidad === 'Critica'
          ? 'pin-crit'
          : e.severidad === 'Muy alta'
          ? 'pin-high'
          : 'pin-std';
      const icon = L.divIcon({
        className: 'blackspot-pin',
        html: `<div class="pin-badge ${cls}" title="${e.nombre}">${e.corto}</div>`,
        iconSize: [96, 20],
        iconAnchor: [48, 10],
      });
      const marker = L.marker([e.salida_lat, e.salida_lon], { icon }).addTo(this.lMap);
      const gmapsUrl = `https://www.google.com/maps/@${e.salida_lat},${e.salida_lon},16z/data=!5m1!1e1`;
      marker.bindPopup(`
        <div class="map-popup">
          <strong>${e.salida} · ${e.nombre}</strong><br/>
          <span class="popup-via">PK ${(e.salida_pk_m / 1000).toFixed(2)} km · Vía ${e.via}</span>
          <p>${e.conflicto}</p>
          <p class="popup-rec">
            <strong>Ramales reales:</strong>
            ${e.offramp_coords?.length ? '↗ Salida modelada' : ''}
            ${e.onramp_coords?.length ? ' · ↘ Entrada modelada' : ''}
          </p>
          <a href="${gmapsUrl}" target="_blank" rel="noopener">Contrastar en Google Maps Tráfico ↗</a>
        </div>
      `);
      marker.on('click', () => {
        if (this.onSelectEnlace) this.onSelectEnlace(e);
      });
      this.lEnlaceMarkers.push(marker);
    }
  }

  setBaseStyle(styleKey) {
    if (this.mode !== 'leaflet' || !this.lMap) return;
    const L = window.L;
    const cfg = TILE_LAYERS[styleKey] || TILE_LAYERS.voyager;
    if (this.lTileLayer) this.lMap.removeLayer(this.lTileLayer);
    this.lTileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(this.lMap);
  }

  async enableGoogleMaps(apiKey) {
    if (!apiKey || !apiKey.trim()) return false;

    if (!window.google || !window.google.maps) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey.trim())}`;
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('No se pudo cargar Google Maps JS API'));
        document.head.appendChild(script);
      });
    }

    if (this.lMap) {
      this.lMap.remove();
      this.lMap = null;
    }

    const container = document.getElementById(this.containerId);
    container.innerHTML = '';
    if (container._leaflet_id) delete container._leaflet_id;
    this.mode = 'google';

    const g = window.google.maps;
    this.gMap = new g.Map(container, {
      center: { lat: 39.584, lng: 2.652 },
      zoom: 13,
      mapTypeId: 'roadmap',
      streetViewControl: false,
      fullscreenControl: true,
    });

    this.gTrafficLayer = new g.TrafficLayer();
    if (this.showGoogleRealTraffic) this.gTrafficLayer.setMap(this.gMap);

    // Proyectar accesos, ramales y los 72 segmentos de la Ma-20 sobre Google Maps
    this.gAccessSegments = {};
    for (const ref of ['Ma-19', 'Ma-13', 'Ma-1', 'Ma-15', 'Ma-11']) {
      const idx = this.roadIndex[ref];
      if (!idx) continue;
      this.gAccessSegments[ref] = slicePolyline(idx, 10).map(
        (pts) =>
          new g.Polyline({
            path: pts.map(([lat, lng]) => ({ lat, lng })),
            strokeColor: '#16a34a',
            strokeOpacity: this.showSimulatedOverlay ? 0.85 : 0,
            strokeWeight: 4.5,
            map: this.gMap,
          })
      );
    }

    this.gOffRampLines = {};
    this.gOnRampLines = {};
    for (const e of this.enlaces) {
      const offIdx = this.offRampIndex[e.id];
      if (offIdx) {
        this.gOffRampLines[e.id] = new g.Polyline({
          path: offIdx.latLngs.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: '#f59e0b',
          strokeOpacity: 0.9,
          strokeWeight: 4,
          map: this.gMap,
        });
      }
      const onIdx = this.onRampIndex[e.id];
      if (onIdx) {
        this.gOnRampLines[e.id] = new g.Polyline({
          path: onIdx.latLngs.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: '#22d3ee',
          strokeOpacity: 0.88,
          strokeWeight: 4,
          map: this.gMap,
        });
      }
    }

    const ma20 = this.roadIndex['Ma-20'];
    this.gMa20Segments = ma20
      ? slicePolyline(ma20, MA20_SEGMENTS).map(
          (pts) =>
            new g.Polyline({
              path: pts.map(([lat, lng]) => ({ lat, lng })),
              strokeColor: '#16a34a',
              strokeOpacity: this.showSimulatedOverlay ? 0.92 : 0,
              strokeWeight: 7,
              map: this.gMap,
            })
        )
      : [];

    this.gVehicleMarkers = [];
    for (let i = 0; i < 90; i++) {
      this.gVehicleMarkers.push(
        new g.Marker({
          position: { lat: 39.584, lng: 2.652 },
          map: null,
          clickable: false,
          icon: {
            path: g.SymbolPath.CIRCLE,
            scale: 4,
            fillColor: '#4ade80',
            fillOpacity: 1,
            strokeColor: '#020617',
            strokeWeight: 1,
          },
        })
      );
    }

    this.gEnlaceMarkers = this.enlaces.map((e) => {
      const m = new g.Marker({
        position: { lat: e.salida_lat, lng: e.salida_lon },
        map: this.gMap,
        label: { text: e.corto, color: '#ffffff', fontSize: '9px', fontWeight: 'bold' },
        title: `${e.salida} · ${e.nombre}`,
      });
      m.addListener('click', () => {
        if (this.onSelectEnlace) this.onSelectEnlace(e);
      });
      return m;
    });

    return true;
  }

  setGoogleRealTrafficVisible(visible) {
    this.showGoogleRealTraffic = visible;
    if (this.mode === 'google' && this.gTrafficLayer) {
      this.gTrafficLayer.setMap(visible ? this.gMap : null);
    }
  }

  setSimulatedOverlayVisible(visible) {
    this.showSimulatedOverlay = visible;
    if (this.mode === 'leaflet') {
      this.lMa20Segments.forEach((s) => s.setStyle({ opacity: visible ? 0.95 : 0 }));
      Object.values(this.lAccessSegments)
        .flat()
        .forEach((s) => s.setStyle({ opacity: visible ? 0.85 : 0 }));
    } else if (this.mode === 'google') {
      this.gMa20Segments.forEach((s) => s.setOptions({ strokeOpacity: visible ? 0.92 : 0 }));
      Object.values(this.gAccessSegments)
        .flat()
        .forEach((s) => s.setOptions({ strokeOpacity: visible ? 0.85 : 0 }));
    }
  }

  setRampsVisible(visible) {
    this.showRampsAndLabels = visible;
    if (this.mode === 'leaflet' && this.lMap) {
      Object.values(this.lOffRampLines).forEach((l) => l.setStyle({ opacity: visible ? 0.9 : 0 }));
      Object.values(this.lOnRampLines).forEach((l) => l.setStyle({ opacity: visible ? 0.88 : 0 }));
      this.lEnlaceMarkers.forEach((m) => {
        if (visible && !this.lMap.hasLayer(m)) m.addTo(this.lMap);
        if (!visible && this.lMap.hasLayer(m)) this.lMap.removeLayer(m);
      });
    } else if (this.mode === 'google') {
      Object.values(this.gOffRampLines).forEach((l) => l.setOptions({ strokeOpacity: visible ? 0.9 : 0 }));
      Object.values(this.gOnRampLines).forEach((l) => l.setOptions({ strokeOpacity: visible ? 0.88 : 0 }));
      this.gEnlaceMarkers.forEach((m) => m.setMap(visible ? this.gMap : null));
    }
  }

  setVehiclesVisible(visible) {
    this.showVehicles = visible;
    if (!visible) {
      if (this.mode === 'leaflet' && this.lMap) {
        this.lVehicleMarkers.forEach((m) => {
          if (this.lMap.hasLayer(m)) this.lMap.removeLayer(m);
        });
      } else if (this.mode === 'google') {
        this.gVehicleMarkers.forEach((m) => m.setMap(null));
      }
    }
  }

  focusEnlace(enlace, zoomToJunction = true) {
    this.activeEnlace = enlace;
    if (!zoomToJunction) return;
    if (this.mode === 'leaflet' && this.lMap) {
      this.lMap.flyTo([enlace.salida_lat, enlace.salida_lon], 15, { duration: 0.7 });
    } else if (this.mode === 'google' && this.gMap) {
      this.gMap.panTo({ lat: enlace.salida_lat, lng: enlace.salida_lon });
      this.gMap.setZoom(15);
    }
  }

  resetOverview() {
    if (this.mode === 'leaflet' && this.lMap) {
      this.lMap.flyTo([39.584, 2.652], 13, { duration: 0.65 });
    } else if (this.mode === 'google' && this.gMap) {
      this.gMap.panTo({ lat: 39.584, lng: 2.652 });
      this.gMap.setZoom(13);
    }
  }

  updateFromSimulation(sim) {
    // 1. Perfil espacial real 1:1 a lo largo de los 11.271 metros de la Ma-20
    const profile72 = sim.getSpatialSpeedProfile(MA20_SEGMENTS);
    const junctionStates = sim.getJunctionLiveStates();

    if (this.showSimulatedOverlay) {
      for (let i = 0; i < MA20_SEGMENTS; i++) {
        const col = googleTrafficColor(profile72[i]);
        if (this.mode === 'leaflet' && this.lMa20Segments[i]) {
          this.lMa20Segments[i].setStyle({ color: col, opacity: 0.95 });
        } else if (this.mode === 'google' && this.gMa20Segments[i]) {
          this.gMa20Segments[i].setOptions({ strokeColor: col, strokeOpacity: 0.92 });
        }
      }

      // Colorear autovías radiales según el estado real del enlace donde conectan
      const accessLinkMap = {
        'Ma-19': 'EX-00',
        'Ma-15': 'EX-01',
        'Ma-13': 'EX-03',
        'Ma-11': 'EX-04',
        'Ma-1': 'EX-10',
      };
      for (const [ref, enlId] of Object.entries(accessLinkMap)) {
        const st = junctionStates[enlId];
        const baseSpd = st ? Math.min(st.entrySpeedKmh, st.exitSpeedKmh) : 65;
        const segs =
          this.mode === 'leaflet' ? this.lAccessSegments[ref] : this.gAccessSegments[ref];
        if (!segs) continue;
        for (let k = 0; k < segs.length; k++) {
          const proximity = (k + 1) / segs.length;
          const spd = baseSpd * (0.45 + 0.55 * proximity) + 18 * (1 - proximity);
          const col = googleTrafficColor(spd);
          if (this.mode === 'leaflet') segs[k].setStyle({ color: col, opacity: 0.85 });
          else segs[k].setOptions({ strokeColor: col, strokeOpacity: 0.85 });
        }
      }
    }

    // Colorear cada ramal de salida y entrada en función de su saturación real
    if (this.showRampsAndLabels) {
      for (const e of this.enlaces) {
        const st = junctionStates[e.id];
        if (!st) continue;
        const offCol = googleTrafficColor(st.exitSpeedKmh);
        const onCol = st.onRampCount >= 4 ? '#ef4444' : googleTrafficColor(st.entrySpeedKmh);

        if (this.mode === 'leaflet') {
          if (this.lOffRampLines[e.id]) this.lOffRampLines[e.id].setStyle({ color: offCol });
          if (this.lOnRampLines[e.id]) this.lOnRampLines[e.id].setStyle({ color: onCol });
        } else if (this.mode === 'google') {
          if (this.gOffRampLines[e.id]) this.gOffRampLines[e.id].setOptions({ strokeColor: offCol });
          if (this.gOnRampLines[e.id]) this.gOnRampLines[e.id].setOptions({ strokeColor: onCol });
        }
      }
    }

    // 2. Renderizar vehículos 1:1 sobre el trazado exacto de los 3 carriles y los ramales
    if (!this.showVehicles) return;
    const ma20 = this.roadIndex['Ma-20'];
    if (!ma20) return;

    const vehicles = sim.getNormalizedVehicles();

    const computeGeoPos = (v) => {
      if (v.state === 'onramp' && this.onRampIndex[v.rampEnlaceId]) {
        const p = interpolateWithNormal(this.onRampIndex[v.rampEnlaceId], v.rampProgress);
        return [p.lat, p.lng];
      }
      if (v.state === 'offramp' && this.offRampIndex[v.rampEnlaceId]) {
        const p = interpolateWithNormal(this.offRampIndex[v.rampEnlaceId], v.rampProgress);
        return [p.lat, p.lng];
      }
      const p = interpolateWithNormal(ma20, v.t);
      // Desplazamiento lateral perpendicular al eje real de la curva (carril 0, 1, 2)
      const laneOffsetDeg = (v.lane - 1) * 0.000095;
      return [p.lat + p.nLat * laneOffsetDeg, p.lng + p.nLng * laneOffsetDeg];
    };

    if (this.mode === 'leaflet' && this.lMap) {
      for (let i = 0; i < this.lVehicleMarkers.length; i++) {
        const marker = this.lVehicleMarkers[i];
        const v = vehicles[i];
        if (!v) {
          if (this.lMap.hasLayer(marker)) this.lMap.removeLayer(marker);
          continue;
        }
        const pos = computeGeoPos(v);
        const radius =
          v.role === 'pacemaker'
            ? 5.6
            : v.role === 'cutter_active'
            ? 6.2
            : v.isHeavy
            ? 5.2
            : 3.6;
        marker.setLatLng(pos);
        marker.setStyle({
          radius,
          fillColor: vehicleColor(v),
          color: v.role === 'pacemaker' ? '#ffffff' : v.braking ? '#ff0000' : '#020617',
          weight: v.role === 'pacemaker' ? 1.8 : 0.9,
        });
        if (!this.lMap.hasLayer(marker)) marker.addTo(this.lMap);
      }
    } else if (this.mode === 'google' && this.gMap) {
      const g = window.google.maps;
      const stride = Math.max(1, Math.floor(vehicles.length / this.gVehicleMarkers.length));
      for (let i = 0; i < this.gVehicleMarkers.length; i++) {
        const marker = this.gVehicleMarkers[i];
        const v = vehicles[i * stride];
        if (!v) {
          marker.setMap(null);
          continue;
        }
        const [lat, lng] = computeGeoPos(v);
        marker.setPosition({ lat, lng });
        marker.setIcon({
          path: g.SymbolPath.CIRCLE,
          scale: v.role === 'pacemaker' ? 5.6 : v.role === 'cutter_active' ? 6 : 3.8,
          fillColor: vehicleColor(v),
          fillOpacity: 1,
          strokeColor: v.role === 'pacemaker' ? '#ffffff' : '#020617',
          strokeWeight: 1.2,
        });
        if (!marker.getMap()) marker.setMap(this.gMap);
      }
    }
  }
}
