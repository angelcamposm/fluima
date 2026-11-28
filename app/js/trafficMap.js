/**
 * Visualización geográfica en tiempo real sobre mapa real de Palma de Mallorca
 * - Modo por defecto (sin API Key): Leaflet con vistas Mapa Vial / Satélite / Noche
 *   + trazado GPS exacto de la Ma-20 y accesos (datasets/ma20_geometria_real.geojson)
 *   + coloreado por segmentos estilo Google Maps Traffic View
 *   + vehículos simulados circulando sobre las curvas reales de la autovía.
 * - Modo opcional Google Maps Nativo: si el usuario introduce su Google Maps API Key,
 *   carga google.maps.Map + google.maps.TrafficLayer en directo y proyecta encima
 *   los segmentos y vehículos simulados de FluiMa.
 */

function googleTrafficColor(speedKmh) {
  if (speedKmh < 22) return '#991b1b'; // Burdeos Google Maps (atasco severo / stop-and-go)
  if (speedKmh < 42) return '#ef4444'; // Rojo tráfico lento
  if (speedKmh < 65) return '#f59e0b'; // Ámbar tráfico denso
  return '#16a34a'; // Verde fluido
}

function vehicleColor(v) {
  if (v.role === 'pacemaker') return '#22d3ee';
  if (v.role === 'cutter_active') return '#e879f9';
  if (v.isHeavy && v.speedKmh >= 42) return '#60a5fa';
  if (v.speedKmh < 22) return '#ef4444';
  if (v.speedKmh < 52) return '#f59e0b';
  return '#4ade80';
}

/**
 * Precalcula distancias acumuladas de una polilínea [lat, lng][] para interpolar
 * cualquier posición normalizada t ∈ [0, 1] y dividirla en N segmentos exactos.
 */
function buildPolylineIndex(coordsLonLat) {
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

function interpolateOnLine(lineIdx, t) {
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
  return [lat, lng];
}

function slicePolyline(lineIdx, numSegments) {
  const segments = [];
  for (let s = 0; s < numSegments; s++) {
    const t0 = s / numSegments;
    const t1 = (s + 1) / numSegments;
    const pts = [];
    const subSteps = 4;
    for (let k = 0; k <= subSteps; k++) {
      pts.push(interpolateOnLine(lineIdx, t0 + ((t1 - t0) * k) / subSteps));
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

// Posición aproximada normalizada (t ∈ [0..1]) de cada punto negro a lo largo de la Ma-20
const BLACKSPOT_T_ON_MA20 = {
  'PN-01': 0.05, // Enlace Ma-19 Aeropuerto
  'PN-07': 0.16, // Enlace Ma-15 Manacor
  'PN-02': 0.37, // Enlace Ma-13 Inca
  'PN-04': 0.49, // Enlace Ma-11 Sóller / Son Castelló
  'PN-05': 0.59, // Enlace Ma-1110 Valldemossa / Son Espases
  'PN-06': 0.78, // Can Blau / Son Rapinya
  'PN-03': 0.96, // Enlace Ma-1 Génova / Andratx
};

export class PalmaTrafficMap {
  constructor(containerId, datasets, onSelectBlackspot) {
    this.containerId = containerId;
    this.datasets = datasets;
    this.onSelectBlackspot = onSelectBlackspot;

    this.mode = 'leaflet'; // 'leaflet' | 'google'
    this.activeBlackspot = datasets.puntosNegros[0];
    this.showSimulatedOverlay = true;
    this.showVehicles = true;
    this.showGoogleRealTraffic = true;

    // Índices geométricos desde datasets/ma20_geometria_real.geojson
    this.roadIndex = {};
    for (const feat of datasets.geometria.features) {
      const ref = feat.properties.ref;
      this.roadIndex[ref] = buildPolylineIndex(feat.geometry.coordinates);
    }

    // Estructuras Leaflet
    this.lMap = null;
    this.lTileLayer = null;
    this.lCanvasRenderer = null;
    this.lMa20Segments = [];
    this.lAccessSegments = {};
    this.lVehicleMarkers = [];
    this.lBlackspotMarkers = {};

    // Estructuras Google Maps (si se conecta API Key)
    this.gMap = null;
    this.gTrafficLayer = null;
    this.gMa20Segments = [];
    this.gAccessSegments = {};
    this.gVehicleMarkers = [];
    this.gBlackspotMarkers = [];

    this.initLeaflet('voyager');
  }

  initLeaflet(styleKey = 'voyager') {
    const L = window.L;
    if (!L) {
      console.error('Leaflet no está disponible');
      return;
    }

    if (this.lMap) {
      this.lMap.remove();
      this.lMap = null;
    }
    this.gMap = null;
    this.gTrafficLayer = null;
    this.lTileLayer = null;

    const container = document.getElementById(this.containerId);
    container.innerHTML = '';
    if (container._leaflet_id) {
      delete container._leaflet_id;
    }
    this.mode = 'leaflet';

    this.lMap = L.map(this.containerId, {
      center: [39.584, 2.658],
      zoom: 13,
      zoomControl: true,
      preferCanvas: true,
    });

    this.lCanvasRenderer = L.canvas({ padding: 0.5 });
    this.setBaseStyle(styleKey);

    // 1. Dibujar carreteras de acceso (Ma-19, Ma-13, Ma-1, Ma-15, Ma-11) en 10 segmentos cada una
    this.lAccessSegments = {};
    for (const ref of ['Ma-19', 'Ma-13', 'Ma-1', 'Ma-15', 'Ma-11']) {
      const idx = this.roadIndex[ref];
      if (!idx) continue;
      // Casing oscuro debajo para contraste estilo Google Maps
      L.polyline(idx.latLngs, {
        color: '#020617',
        weight: 8,
        opacity: 0.72,
        renderer: this.lCanvasRenderer,
      }).addTo(this.lMap);

      const segs = slicePolyline(idx, 10).map((pts) =>
        L.polyline(pts, {
          color: '#16a34a',
          weight: 4.5,
          opacity: 0.9,
          lineCap: 'round',
          renderer: this.lCanvasRenderer,
        }).addTo(this.lMap)
      );
      this.lAccessSegments[ref] = segs;
    }

    // 2. Dibujar Ma-20 (Vía de Cintura, 11.28 km) en 36 segmentos estilo Google Maps Traffic
    const ma20 = this.roadIndex['Ma-20'];
    this.lMa20Segments = [];
    if (ma20) {
      L.polyline(ma20.latLngs, {
        color: '#020617',
        weight: 11,
        opacity: 0.85,
        renderer: this.lCanvasRenderer,
      }).addTo(this.lMap);

      this.lMa20Segments = slicePolyline(ma20, 36).map((pts) =>
        L.polyline(pts, {
          color: '#16a34a',
          weight: 6.5,
          opacity: 0.96,
          lineCap: 'round',
          renderer: this.lCanvasRenderer,
        }).addTo(this.lMap)
      );
    }

    // 3. Pool de marcadores de vehículos simulados (renderizado Canvas a 60fps sin lag)
    this.lVehicleMarkers = [];
    for (let i = 0; i < 65; i++) {
      const m = L.circleMarker([0, 0], {
        radius: 4.5,
        color: '#020617',
        weight: 1.2,
        fillColor: '#4ade80',
        fillOpacity: 0.95,
        renderer: this.lCanvasRenderer,
        interactive: false,
      });
      this.lVehicleMarkers.push(m);
    }

    // 4. Marcadores interactivos de los 7 puntos negros (ma20_puntos_negros.csv)
    this.lBlackspotMarkers = {};
    for (const p of this.datasets.puntosNegros) {
      const icon = L.divIcon({
        className: 'blackspot-pin',
        html: `<div class="pin-badge ${p.severidad === 'Critica' ? 'pin-crit' : 'pin-high'}">${p.id}</div>`,
        iconSize: [44, 22],
        iconAnchor: [22, 11],
      });
      const marker = L.marker([p.lat_aprox, p.lon_aprox], { icon }).addTo(this.lMap);
      const gmapsUrl = `https://www.google.com/maps/@${p.lat_aprox},${p.lon_aprox},15z/data=!5m1!1e1`;
      marker.bindPopup(`
        <div class="map-popup">
          <strong>${p.id} · ${p.nombre_enlace}</strong><br/>
          <span class="popup-via">${p.via_conectada} · ${p.franja_critica}</span>
          <p>${p.patron_conflicto_civico}</p>
          <p class="popup-rec"><strong>Intervención:</strong> ${p.intervencion_recomendada}</p>
          <a href="${gmapsUrl}" target="_blank" rel="noopener">Abrir tráfico real en Google Maps ↗</a>
        </div>
      `);
      marker.on('click', () => {
        if (this.onSelectBlackspot) this.onSelectBlackspot(p);
      });
      this.lBlackspotMarkers[p.id] = marker;
    }
  }

  setBaseStyle(styleKey) {
    if (this.mode !== 'leaflet' || !this.lMap) return;
    const L = window.L;
    const cfg = TILE_LAYERS[styleKey] || TILE_LAYERS.dark;
    if (this.lTileLayer) this.lMap.removeLayer(this.lTileLayer);
    this.lTileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(this.lMap);
  }

  /**
   * Activa Google Maps JavaScript API nativo + google.maps.TrafficLayer real
   * y proyecta las capas simuladas de FluiMa directamente sobre Google Maps.
   */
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
    this.mode = 'google';

    const g = window.google.maps;
    this.gMap = new g.Map(container, {
      center: { lat: 39.584, lng: 2.658 },
      zoom: 13,
      mapTypeId: 'roadmap',
      streetViewControl: false,
      fullscreenControl: true,
    });

    // Capa de tráfico REAL en directo de Google Maps
    this.gTrafficLayer = new g.TrafficLayer();
    if (this.showGoogleRealTraffic) {
      this.gTrafficLayer.setMap(this.gMap);
    }

    // Proyectar polilíneas simuladas sobre Google Maps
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
            strokeWeight: 5,
            map: this.gMap,
          })
      );
    }

    const ma20 = this.roadIndex['Ma-20'];
    this.gMa20Segments = ma20
      ? slicePolyline(ma20, 36).map(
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
    for (let i = 0; i < 45; i++) {
      this.gVehicleMarkers.push(
        new g.Marker({
          position: { lat: 39.584, lng: 2.658 },
          map: null,
          clickable: false,
          icon: {
            path: g.SymbolPath.CIRCLE,
            scale: 4.5,
            fillColor: '#4ade80',
            fillOpacity: 1,
            strokeColor: '#020617',
            strokeWeight: 1,
          },
        })
      );
    }

    this.gBlackspotMarkers = this.datasets.puntosNegros.map((p) => {
      const marker = new g.Marker({
        position: { lat: p.lat_aprox, lng: p.lon_aprox },
        map: this.gMap,
        label: { text: p.id, color: '#ffffff', fontSize: '10px', fontWeight: 'bold' },
        title: `${p.id} · ${p.nombre_enlace}`,
      });
      marker.addListener('click', () => {
        if (this.onSelectBlackspot) this.onSelectBlackspot(p);
      });
      return marker;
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
      const opacity = visible ? 0.95 : 0;
      this.lMa20Segments.forEach((s) => s.setStyle({ opacity }));
      Object.values(this.lAccessSegments)
        .flat()
        .forEach((s) => s.setStyle({ opacity: visible ? 0.88 : 0 }));
    } else if (this.mode === 'google') {
      this.gMa20Segments.forEach((s) => s.setOptions({ strokeOpacity: visible ? 0.92 : 0 }));
      Object.values(this.gAccessSegments)
        .flat()
        .forEach((s) => s.setOptions({ strokeOpacity: visible ? 0.85 : 0 }));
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

  focusBlackspot(point, zoomToJunction = true) {
    this.activeBlackspot = point;
    if (!zoomToJunction) return;
    if (this.mode === 'leaflet' && this.lMap) {
      this.lMap.flyTo([point.lat_aprox, point.lon_aprox], 14, { duration: 0.7 });
    } else if (this.mode === 'google' && this.gMap) {
      this.gMap.panTo({ lat: point.lat_aprox, lng: point.lon_aprox });
      this.gMap.setZoom(14);
    }
  }

  resetOverview() {
    if (this.mode === 'leaflet' && this.lMap) {
      this.lMap.flyTo([39.584, 2.658], 13, { duration: 0.65 });
    } else if (this.mode === 'google' && this.gMap) {
      this.gMap.panTo({ lat: 39.584, lng: 2.658 });
      this.gMap.setZoom(13);
    }
  }

  /**
   * Actualiza los colores de tráfico estilo Google Maps y la posición de los vehículos
   * simulados sobre el trazado GPS real de la Ma-20 y sus accesos.
   */
  updateFromSimulation(sim) {
    const profile36 = sim.getSpatialSpeedProfile(36);
    const activeId = this.activeBlackspot?.id || 'PN-01';
    const focusT = BLACKSPOT_T_ON_MA20[activeId] ?? 0.37;
    const focusIdx = Math.round(focusT * 35);

    // Proyectar el perfil de ondas (centrado en la fusión en el simulador en índice 14/36)
    // alrededor del punto negro activo en la Ma-20 real, manteniendo efecto realista en toda la ronda
    const mappedSpeeds = new Array(36);
    for (let i = 0; i < 36; i++) {
      const simIndex = (i - focusIdx + 14 + 36) % 36;
      // Atenuación suave al alejarse mucho del enlace principal, pero reflejando la densidad global
      const dist = Math.abs(i - focusIdx);
      const localBlend = Math.exp(-dist / 16);
      const simSpeed = profile36[simIndex];
      const baseRingSpeed = Math.min(95, sim.currentVslKmh * 0.92);
      mappedSpeeds[i] = simSpeed * (0.55 + 0.45 * localBlend) + baseRingSpeed * (0.45 * (1 - localBlend));
    }

    // Colorear los 36 segmentos de la Ma-20
    if (this.showSimulatedOverlay) {
      for (let i = 0; i < 36; i++) {
        const col = googleTrafficColor(mappedSpeeds[i]);
        if (this.mode === 'leaflet' && this.lMa20Segments[i]) {
          this.lMa20Segments[i].setStyle({ color: col, opacity: 0.95 });
        } else if (this.mode === 'google' && this.gMa20Segments[i]) {
          this.gMa20Segments[i].setOptions({ strokeColor: col, strokeOpacity: 0.92 });
        }
      }

      // Colorear accesos radiales según saturación en su enlace con la Ma-20
      const rampMap = {
        'Ma-19': 2,
        'Ma-15': 6,
        'Ma-13': 13,
        'Ma-11': 18,
        'Ma-1': 34,
      };
      for (const [ref, junctionSeg] of Object.entries(rampMap)) {
        const junctionSpeed = mappedSpeeds[junctionSeg] ?? 65;
        const isFocusedAccess = this.activeBlackspot?.via_conectada === ref;
        const segs =
          this.mode === 'leaflet'
            ? this.lAccessSegments[ref]
            : this.gAccessSegments[ref];
        if (!segs) continue;

        for (let k = 0; k < segs.length; k++) {
          // Más cerca del enlace (k alto) → más retención hacia atrás
          const proximity = (k + 1) / segs.length;
          const rampSpeed =
            junctionSpeed * (0.45 + 0.55 * proximity) +
            (isFocusedAccess ? -6 : 14) * (1 - proximity * 0.4);
          const col = googleTrafficColor(rampSpeed);
          if (this.mode === 'leaflet') {
            segs[k].setStyle({ color: col, opacity: 0.88 });
          } else {
            segs[k].setOptions({ strokeColor: col, strokeOpacity: 0.85 });
          }
        }
      }
    }

    // Actualizar vehículos animados circulando sobre la polilínea real
    if (!this.showVehicles) return;

    const ma20 = this.roadIndex['Ma-20'];
    if (!ma20) return;
    const activeAccessRef = this.activeBlackspot?.via_conectada;
    const accessLine = this.roadIndex[activeAccessRef] || this.roadIndex['Ma-19'];
    const vehicles = sim.getNormalizedVehicles();

    // Ventana de 3.2 km alrededor del enlace activo en la Ma-20 (o toda la ronda si vista global)
    const spanT = 0.42;
    const startT = Math.max(0, Math.min(1 - spanT, focusT - spanT * 0.4));

    if (this.mode === 'leaflet' && this.lMap) {
      for (let i = 0; i < this.lVehicleMarkers.length; i++) {
        const marker = this.lVehicleMarkers[i];
        const v = vehicles[i];
        if (!v) {
          if (this.lMap.hasLayer(marker)) this.lMap.removeLayer(marker);
          continue;
        }
        let pos;
        if (v.lane === 2 && accessLine && v.rampT !== null) {
          // Tramo final de la vía de acceso entrando a la Ma-20
          pos = interpolateOnLine(accessLine, 0.55 + v.rampT * 0.45);
        } else {
          // Desplazamiento ligero lateral para distinguir carril izq/der
          const tOnRing = startT + v.t * spanT;
          const base = interpolateOnLine(ma20, tOnRing);
          const offset = v.lane === 0 ? 0.00018 : -0.00014;
          pos = [base[0] + offset, base[1] - offset * 0.5];
        }
        const radius =
          v.role === 'pacemaker'
            ? 6.4
            : v.role === 'cutter_active'
            ? 6.8
            : v.isHeavy
            ? 5.8
            : 4.2;
        marker.setLatLng(pos);
        marker.setStyle({
          radius,
          fillColor: vehicleColor(v),
          color: v.role === 'pacemaker' ? '#ffffff' : v.braking ? '#ff0000' : '#020617',
          weight: v.role === 'pacemaker' ? 2 : 1,
        });
        if (!this.lMap.hasLayer(marker)) marker.addTo(this.lMap);
      }
    } else if (this.mode === 'google' && this.gMap) {
      const g = window.google.maps;
      for (let i = 0; i < this.gVehicleMarkers.length; i++) {
        const marker = this.gVehicleMarkers[i];
        const v = vehicles[i];
        if (!v) {
          marker.setMap(null);
          continue;
        }
        let pos;
        if (v.lane === 2 && accessLine && v.rampT !== null) {
          pos = interpolateOnLine(accessLine, 0.55 + v.rampT * 0.45);
        } else {
          pos = interpolateOnLine(ma20, startT + v.t * spanT);
        }
        marker.setPosition({ lat: pos[0], lng: pos[1] });
        marker.setIcon({
          path: g.SymbolPath.CIRCLE,
          scale: v.role === 'pacemaker' ? 6.2 : v.role === 'cutter_active' ? 6.5 : 4.2,
          fillColor: vehicleColor(v),
          fillOpacity: 1,
          strokeColor: v.role === 'pacemaker' ? '#ffffff' : '#020617',
          strokeWeight: 1.4,
        });
        if (!marker.getMap()) marker.setMap(this.gMap);
      }
    }
  }
}
