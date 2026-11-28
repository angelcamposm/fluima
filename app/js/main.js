import { loadAllDatasets } from './dataLoader.js';
import { Ma20TrafficSimulator } from './trafficSim.js';
import { PalmaTrafficMap } from './trafficMap.js';
import { initCopilotDemo } from './copilotDemo.js';
import { initConsellDashboard } from './dashboard.js';

let activeMapRef = null;

function switchTab(tabName) {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
  if (tabName === 'simulador' && activeMapRef?.lMap) {
    setTimeout(() => activeMapRef.lMap.invalidateSize(), 60);
  }
}

// Mapa de equivalencia entre los 7 puntos negros macro (CSV) y los 11 enlaces reales OSM
const BLACKSPOT_TO_ENLACE = {
  'PN-01': 'EX-00',
  'PN-02': 'EX-03',
  'PN-03': 'EX-10',
  'PN-04': 'EX-04',
  'PN-05': 'EX-06',
  'PN-06': 'EX-07',
  'PN-07': 'EX-01',
};

async function bootstrap() {
  const statusEl = document.getElementById('dataStatus');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  let datasets;
  try {
    datasets = await loadAllDatasets();
    const enlaces = datasets.enlacesReales?.enlaces || [];
    statusEl.classList.add('ok');
    statusEl.innerHTML = `<span class="dot"></span> 8/8 datasets activos (11,27 km Ma-20 · ${enlaces.length} salidas/entradas reales)`;
  } catch (err) {
    statusEl.innerHTML = `<span class="dot"></span> Error cargando datasets (usa server.mjs)`;
    console.error(err);
    return;
  }

  const enlaces = datasets.enlacesReales.enlaces;

  // Renderizar tarjetas educativas de física del tráfico
  const conceptsGrid = document.getElementById('learningConceptsGrid');
  conceptsGrid.innerHTML = datasets.variablesExtra.conceptos_pedagogicos
    .map(
      (c, idx) => `
      <article class="concept-card">
        <span class="concept-num">Principio 0${idx + 1}</span>
        <h4>${c.titulo}</h4>
        <p>${c.resumen}</p>
      </article>
    `
    )
    .join('');

  // Poblar selector con TODAS las 11 salidas y entradas reales de la Ma-20 (incl. Ocimax, Ctra. Sóller, Son Espases, etc.)
  const scenarioSelect = document.getElementById('scenarioSelect');
  const scenarioConflictHint = document.getElementById('scenarioConflictHint');
  const activeScenarioLabel = document.getElementById('activeScenarioLabel');
  const linkOpenGmaps = document.getElementById('linkOpenGmaps');

  scenarioSelect.innerHTML = enlaces
    .map(
      (e) =>
        `<option value="${e.id}">${e.salida} · ${e.nombre} (PK ${(e.salida_pk_m / 1000).toFixed(2)} km)</option>`
    )
    .join('');

  // Referencias controles
  const seasonSelect = document.getElementById('seasonSelect');
  const weatherSelect = document.getElementById('weatherSelect');
  const demandSlider = document.getElementById('demandSlider');
  const heavySlider = document.getElementById('heavySlider');
  const cutterSlider = document.getElementById('cutterSlider');
  const reactionSlider = document.getElementById('reactionSlider');
  const occupancySlider = document.getElementById('occupancySlider');
  const pacemakerSlider = document.getElementById('pacemakerSlider');

  const demandValue = document.getElementById('demandValue');
  const heavyValue = document.getElementById('heavyValue');
  const cutterValue = document.getElementById('cutterValue');
  const reactionValue = document.getElementById('reactionValue');
  const occupancyValue = document.getElementById('occupancyValue');
  const pacemakerValue = document.getElementById('pacemakerValue');

  const toggleZipper = document.getElementById('toggleZipper');
  const toggleVsl = document.getElementById('toggleVsl');
  const toggleRamp = document.getElementById('toggleRamp');
  const simNarrative = document.getElementById('simNarrative');
  const scienceQuoteText = document.getElementById('scienceQuoteText');
  const learningLiveTitle = document.getElementById('learningLiveTitle');
  const learningLiveBody = document.getElementById('learningLiveBody');

  // Referencias KPIs
  const kpiThroughput = document.getElementById('kpiThroughput');
  const kpiCapacityDrop = document.getElementById('kpiCapacityDrop');
  const kpiPeople = document.getElementById('kpiPeople');
  const kpiOccupancyNote = document.getElementById('kpiOccupancyNote');
  const kpiAvgSpeed = document.getElementById('kpiAvgSpeed');
  const kpiVslStatus = document.getElementById('kpiVslStatus');
  const kpiStops = document.getElementById('kpiStops');
  const kpiCutInsSub = document.getElementById('kpiCutInsSub');
  const kpiQueue = document.getElementById('kpiQueue');
  const kpiFuel = document.getElementById('kpiFuel');

  // Inicializar Mapa Real de Palma con 72 segmentos Ma-20 + 11 salidas/entradas reales
  const trafficMap = new PalmaTrafficMap('palmaMap', datasets, (clickedEnlace) => {
    selectEnlace(clickedEnlace.id, false);
  });
  activeMapRef = trafficMap;

  function updateLiveLearningPanel(m) {
    const focusName = trafficMap.activeEnlace?.corto || 'Ma-20';
    if (m.incidentActive) {
      learningLiveTitle.textContent = `🚨 Alcance leve activo junto a ${focusName} (${m.incidentRemainingSec}s)`;
      learningLiveBody.textContent =
        'Al quedar bloqueado el carril derecho, los vehículos que quieren salir o continuar trenzan hacia el carril central, generando un tapón que retrocede a ~23 km/h.';
      return;
    }

    if (weatherSelect.value === 'lluvia_palma' && m.avgSpeedKmh < 55) {
      learningLiveTitle.textContent = '🌧️ Efecto "Lluvia en Palma" en los 11,27 km de la Ma-20';
      learningLiveBody.textContent =
        'Con firme mojado, la distancia de seguridad crece un +28% y la velocidad libre cae un 15%. Las colas en las salidas de Ocimax, Ctra. de Sóller y Son Espases desbordan mucho antes sobre la troncal.';
      return;
    }

    if (Number(pacemakerSlider.value) >= 5 && toggleZipper.checked && m.stopsPerMin <= 12) {
      learningLiveTitle.textContent = `🟢 Regla del 5% activa (${pacemakerSlider.value}% amortiguadores + Cremallera 1-a-1)`;
      learningLiveBody.textContent =
        `Sin construir asfalto nuevo, los vehículos cian suavizan la velocidad y facilitan las entradas/salidas en ${focusName}, reduciendo las paradas en seco y bajando el consumo a ${m.fuelRelativePct}%.`;
      return;
    }

    if (Number(occupancySlider.value) >= 1.45) {
      learningLiveTitle.textContent = `🤝 Impacto del Carpooling (${Number(occupancySlider.value).toFixed(2)} personas/vehículo)`;
      learningLiveBody.textContent =
        `Mover ${m.peopleMovedH.toLocaleString('es-ES')} personas/hora con mayor ocupación alivia simultáneamente los 11 enlaces de la Vía de Cintura.`;
      return;
    }

    if (m.stopsPerMin > 14 || m.capacityDropPct >= 16) {
      learningLiveTitle.textContent = `🔴 Colarse en las salidas (${focusName}): -${m.capacityDropPct}% de capacidad perdida`;
      learningLiveBody.textContent =
        `En el modelo de 3 carriles, los conductores impacientes apuran el carril central hasta 150 m antes de ${focusName} para colarse en la cola del carril derecho, bloqueando ambos carriles y disparando ondas stop-and-go.`;
      return;
    }

    learningLiveTitle.textContent = `🟡 Simulación 1:1 de los 11,27 km de la Ma-20 (${m.vehicleCount} vehículos en red)`;
    learningLiveBody.textContent =
      'Haz clic en cualquier salida del mapa (como S-5B Ocimax, S-5A Ctra. Sóller o S-3B Ma-13 Inca) para hacer zoom sobre sus ramales reales de entrada/salida y ver su micro-vista de 3 carriles debajo.';
  }

  const sim = new Ma20TrafficSimulator(
    document.getElementById('highwayCanvas'),
    document.getElementById('spaceTimeCanvas'),
    datasets.enlacesReales,
    (m) => {
      kpiThroughput.textContent = `${m.throughputVehH.toLocaleString('es-ES')} veh/h`;
      kpiCapacityDrop.textContent = `Capacity drop: -${m.capacityDropPct}%`;
      kpiCapacityDrop.className = `kpi-sub ${m.capacityDropPct > 18 ? 'text-danger' : m.capacityDropPct > 9 ? 'text-amber' : 'text-green'}`;

      kpiPeople.textContent = `${m.peopleMovedH.toLocaleString('es-ES')} /h`;
      kpiOccupancyNote.textContent = `${Number(occupancySlider.value).toFixed(2).replace('.', ',')} pers/coche`;

      kpiAvgSpeed.textContent = `${m.avgSpeedKmh} km/h`;
      kpiAvgSpeed.className = `kpi-value ${m.avgSpeedKmh < 40 ? 'text-danger' : m.avgSpeedKmh < 65 ? 'text-amber' : 'text-green'}`;
      kpiVslStatus.textContent = toggleVsl.checked
        ? `VSL dinámico: ${m.vslKmh} km/h`
        : `Límite vía: ${m.vslKmh} km/h`;

      kpiStops.textContent = `${m.stopsPerMin}`;
      kpiStops.className = `kpi-value ${m.stopsPerMin > 16 ? 'text-danger' : m.stopsPerMin > 7 ? 'text-amber' : 'text-green'}`;
      kpiCutInsSub.textContent = `${m.cutInsPerMin} cortes bruscos / min`;

      kpiQueue.textContent = `${m.queueMeters} m`;
      kpiFuel.textContent = `${m.fuelRelativePct}%`;
      kpiFuel.className = `kpi-value ${m.fuelRelativePct > 125 ? 'text-danger' : m.fuelRelativePct > 110 ? 'text-amber' : 'text-green'}`;

      const focusShort = trafficMap.activeEnlace?.corto || 'Ma-20';
      if (m.incidentActive) {
        simNarrative.textContent = `🚨 Alcance leve en carril derecho junto a ${focusShort} (${m.incidentRemainingSec}s restantes): retención propagándose hacia atrás.`;
      } else if (m.stopsPerMin > 15) {
        simNarrative.textContent = `🔴 Ondas stop-and-go activas en los 3 carriles (${m.vehicleCount} vehículos simulados): colarse en salidas como Ocimax/Sóller bloquea el carril central.`;
      } else if (m.avgSpeedKmh >= 60 && m.stopsPerMin <= 8) {
        simNarrative.textContent = `🟢 Circunvalación fluida (${m.vehicleCount} vehículos en 11,27 km): amortiguadores cian + preparación temprana de salidas estabilizan el flujo.`;
      } else {
        simNarrative.textContent = `🟡 Tráfico denso en transición (${m.vehicleCount} vehículos en 11,27 km): enfocado en ${focusShort}.`;
      }

      updateLiveLearningPanel(m);
    }
  );

  // Sincronización fluida de segmentos, ramales y vehículos sobre el mapa real
  setInterval(() => {
    if (!sim.paused && trafficMap) {
      trafficMap.updateFromSimulation(sim);
    }
  }, 85);

  function updateScienceQuote() {
    const estudios = datasets.estudios.fenomenos_fisica_trafico;
    if (Number(pacemakerSlider.value) >= 5) {
      const stern = estudios.find((e) => e.id === 'stern_2018');
      scienceQuoteText.textContent = `${stern.autores} (${stern.anio}): ${stern.hallazgo_clave}`;
    } else if (toggleZipper.checked) {
      const zm = datasets.estudios.intervenciones_recomendadas.find((i) => i.id === 'zipper_merge');
      scienceQuoteText.textContent = `${zm.nombre}: reduce la longitud física de las colas entre un ${zm.impacto_medido.reduccion_longitud_cola_pct.min}% y ${zm.impacto_medido.reduccion_longitud_cola_pct.max}% y elimina el conflicto de colarse.`;
    } else {
      const cd = estudios.find((e) => e.id === 'capacity_drop_waves');
      scienceQuoteText.textContent = `${cd.titulo}: ${cd.mecanismo}`;
    }
  }

  function syncSimFromControls() {
    demandValue.textContent = `${demandSlider.value}%`;
    heavyValue.textContent = `${heavySlider.value}%`;
    cutterValue.textContent = `${cutterSlider.value}%`;
    reactionValue.textContent = `${Number(reactionSlider.value).toFixed(2).replace('.', ',')} s`;
    occupancyValue.textContent = `${Number(occupancySlider.value).toFixed(2).replace('.', ',')} pers/coche`;
    pacemakerValue.textContent = `${pacemakerSlider.value}%`;

    sim.setConfig({
      season: seasonSelect.value,
      weather: weatherSelect.value,
      demandPct: Number(demandSlider.value),
      heavyPct: Number(heavySlider.value),
      cutterPct: Number(cutterSlider.value),
      reactionSec: Number(reactionSlider.value),
      occupancy: Number(occupancySlider.value),
      pacemakerPct: Number(pacemakerSlider.value),
      zipperMerge: toggleZipper.checked,
      vslEnabled: toggleVsl.checked,
      rampMetering: toggleRamp.checked,
    });
    updateScienceQuote();
  }

  function selectEnlace(enlaceId, flyMap = true) {
    const enl = enlaces.find((e) => e.id === enlaceId) || enlaces[0];
    scenarioSelect.value = enl.id;
    activeScenarioLabel.textContent = `${enl.salida} · ${enl.nombre} (PK ${(enl.salida_pk_m / 1000).toFixed(2)} km)`;
    scenarioConflictHint.textContent = enl.conflicto;
    linkOpenGmaps.href = `https://www.google.com/maps/@${enl.salida_lat},${enl.salida_lon},16z/data=!5m1!1e1`;

    if (enl.severidad === 'Critica') demandSlider.value = 90;
    else if (enl.severidad === 'Muy alta') demandSlider.value = 84;
    else demandSlider.value = 78;

    heavySlider.value = enl.heavy_share_pct ?? 14;

    sim.setFocusEnlace(enl.id);
    syncSimFromControls();
    if (trafficMap) trafficMap.focusEnlace(enl, flyMap);
  }

  // Conector Google Maps Nativo + TrafficLayer
  const gmapsKeyBar = document.getElementById('gmapsKeyBar');
  const gmapsApiKeyInput = document.getElementById('gmapsApiKeyInput');
  const gmapsLiveToggles = document.getElementById('gmapsLiveToggles');
  const gmapsFeedback = document.getElementById('gmapsFeedback');
  let activeLeafletStyle = 'voyager';

  function showGmapsFeedback(msg, type = '') {
    if (!msg) {
      gmapsFeedback.classList.add('hidden');
      gmapsFeedback.textContent = '';
      return;
    }
    gmapsFeedback.textContent = msg;
    gmapsFeedback.className = `gmaps-feedback ${type}`.trim();
  }

  document.querySelectorAll('[data-map-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeLeafletStyle = btn.dataset.mapStyle;
      document.querySelectorAll('[data-map-style]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (trafficMap.mode !== 'leaflet') {
        gmapsLiveToggles.classList.add('hidden');
        trafficMap.initLeaflet(activeLeafletStyle);
        trafficMap.updateFromSimulation(sim);
      } else {
        trafficMap.setBaseStyle(activeLeafletStyle);
      }
    });
  });

  document.getElementById('btnMapOverview').addEventListener('click', () => {
    trafficMap.resetOverview();
  });

  document.getElementById('chkShowOverlay').addEventListener('change', (e) => {
    trafficMap.setSimulatedOverlayVisible(e.target.checked);
  });

  document.getElementById('chkShowRamps').addEventListener('change', (e) => {
    trafficMap.setRampsVisible(e.target.checked);
  });

  document.getElementById('chkShowVehicles').addEventListener('change', (e) => {
    trafficMap.setVehiclesVisible(e.target.checked);
  });

  const savedKey = localStorage.getItem('fluima_gmaps_key');
  if (savedKey) gmapsApiKeyInput.value = savedKey;

  document.getElementById('btnToggleGmapsBar').addEventListener('click', () => {
    gmapsKeyBar.classList.toggle('hidden');
    showGmapsFeedback('');
  });

  document.getElementById('btnConnectGmaps').addEventListener('click', async () => {
    const key = gmapsApiKeyInput.value.trim();
    if (!key) {
      showGmapsFeedback('⚠️ Introduce una Google Maps JS API Key válida o pulsa "Volver a Mapa Abierto".', 'error');
      return;
    }
    showGmapsFeedback('Conectando con Google Maps JavaScript API...', '');
    try {
      localStorage.setItem('fluima_gmaps_key', key);
      window.gm_authFailure = () => {
        showGmapsFeedback('❌ API Key rechazada por Google Maps. Restaurando mapa abierto...', 'error');
        gmapsLiveToggles.classList.add('hidden');
        trafficMap.initLeaflet(activeLeafletStyle);
        trafficMap.updateFromSimulation(sim);
      };
      await trafficMap.enableGoogleMaps(key);
      gmapsLiveToggles.classList.remove('hidden');
      showGmapsFeedback('✅ Google Maps + TrafficLayer conectado correctamente.', 'ok');
      trafficMap.updateFromSimulation(sim);
    } catch (err) {
      showGmapsFeedback('❌ No se pudo cargar Google Maps JS API. El mapa abierto sigue operativo.', 'error');
      console.error(err);
    }
  });

  document.getElementById('btnBackLeaflet').addEventListener('click', () => {
    gmapsLiveToggles.classList.add('hidden');
    gmapsKeyBar.classList.add('hidden');
    showGmapsFeedback('');
    if (trafficMap.mode !== 'leaflet' || !trafficMap.lMap) {
      trafficMap.initLeaflet(activeLeafletStyle);
    } else {
      trafficMap.setBaseStyle(activeLeafletStyle);
      trafficMap.lMap.invalidateSize();
    }
    trafficMap.updateFromSimulation(sim);
  });

  document.getElementById('chkGoogleRealTraffic').addEventListener('change', (e) => {
    trafficMap.setGoogleRealTrafficVisible(e.target.checked);
  });

  document.getElementById('chkSimOverlayGmaps').addEventListener('change', (e) => {
    trafficMap.setSimulatedOverlayVisible(e.target.checked);
  });

  // Listeners variables
  scenarioSelect.addEventListener('change', () => selectEnlace(scenarioSelect.value, true));
  [
    seasonSelect,
    weatherSelect,
    demandSlider,
    heavySlider,
    cutterSlider,
    reactionSlider,
    occupancySlider,
    pacemakerSlider,
  ].forEach((el) => el.addEventListener('input', syncSimFromControls));
  [toggleZipper, toggleVsl, toggleRamp].forEach((el) =>
    el.addEventListener('change', syncSimFromControls)
  );

  // Presets comparativos
  document.getElementById('presetChaos').addEventListener('click', () => {
    seasonSelect.value = 'invierno_residente';
    weatherSelect.value = 'seco';
    demandSlider.value = 90;
    heavySlider.value = 15;
    cutterSlider.value = 55;
    reactionSlider.value = 1.35;
    occupancySlider.value = 1.18;
    pacemakerSlider.value = 0;
    toggleZipper.checked = false;
    toggleVsl.checked = false;
    toggleRamp.checked = false;
    syncSimFromControls();
    sim.reset();
  });

  document.getElementById('presetSummerRain').addEventListener('click', () => {
    seasonSelect.value = 'verano_agosto';
    weatherSelect.value = 'lluvia_palma';
    demandSlider.value = 95;
    heavySlider.value = 18;
    cutterSlider.value = 55;
    reactionSlider.value = 1.45;
    occupancySlider.value = 1.18;
    pacemakerSlider.value = 0;
    toggleZipper.checked = false;
    toggleVsl.checked = false;
    toggleRamp.checked = false;
    syncSimFromControls();
    sim.reset();
  });

  document.getElementById('presetCivic').addEventListener('click', () => {
    seasonSelect.value = 'invierno_residente';
    weatherSelect.value = 'seco';
    demandSlider.value = 90;
    heavySlider.value = 15;
    cutterSlider.value = 5;
    reactionSlider.value = 1.0;
    occupancySlider.value = 1.30;
    pacemakerSlider.value = 8;
    toggleZipper.checked = true;
    toggleVsl.checked = false;
    toggleRamp.checked = false;
    syncSimFromControls();
    sim.reset();
  });

  document.getElementById('presetFull').addEventListener('click', () => {
    seasonSelect.value = 'invierno_residente';
    weatherSelect.value = 'seco';
    demandSlider.value = 90;
    heavySlider.value = 15;
    cutterSlider.value = 5;
    reactionSlider.value = 0.95;
    occupancySlider.value = 1.55;
    pacemakerSlider.value = 10;
    toggleZipper.checked = true;
    toggleVsl.checked = true;
    toggleRamp.checked = true;
    syncSimFromControls();
    sim.reset();
  });

  document.getElementById('btnInjectCutIn').addEventListener('click', () => {
    sim.injectAggressiveCutIn();
  });

  document.getElementById('btnTriggerIncident').addEventListener('click', () => {
    sim.triggerMinorIncident(18);
  });

  const btnPause = document.getElementById('btnTogglePause');
  btnPause.addEventListener('click', () => {
    const paused = sim.togglePause();
    btnPause.textContent = paused ? '▶ Reanudar' : '⏸ Pausar';
  });

  document.getElementById('btnResetSim').addEventListener('click', () => {
    sim.reset();
  });

  // Inicializar enfocado en Salida 5B Ocimax (sin hacer zoom brusco inicial para ver toda la Ma-20)
  selectEnlace('EX-05', false);
  sim.start();
  initCopilotDemo();
  initConsellDashboard(datasets, (blackspot) => {
    switchTab('simulador');
    setTimeout(() => {
      if (trafficMap.lMap) trafficMap.lMap.invalidateSize();
      const targetId = BLACKSPOT_TO_ENLACE[blackspot.id] || 'EX-00';
      selectEnlace(targetId, true);
    }, 80);
  });
}

bootstrap();
