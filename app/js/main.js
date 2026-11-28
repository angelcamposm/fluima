import { loadAllDatasets } from './dataLoader.js';
import { Ma20TrafficSimulator } from './trafficSim.js';
import { PalmaTrafficMap } from './trafficMap.js';
import { initCopilotDemo } from './copilotDemo.js';
import { initConsellDashboard } from './dashboard.js';

function switchTab(tabName) {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
}

async function bootstrap() {
  const statusEl = document.getElementById('dataStatus');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  let datasets;
  try {
    datasets = await loadAllDatasets();
    statusEl.classList.add('ok');
    statusEl.innerHTML = `<span class="dot"></span> 7/7 datasets activos (${datasets.autovias.length} vías · ${datasets.puntosNegros.length} enlaces · GeoJSON real)`;
  } catch (err) {
    statusEl.innerHTML = `<span class="dot"></span> Error cargando datasets (usa server.mjs)`;
    console.error(err);
    return;
  }

  // Renderizar tarjetas educativas de física del tráfico desde mallorca_variables_adicionales.json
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

  // Poblar selector de escenarios desde ma20_puntos_negros.csv
  const scenarioSelect = document.getElementById('scenarioSelect');
  const scenarioConflictHint = document.getElementById('scenarioConflictHint');
  const activeScenarioLabel = document.getElementById('activeScenarioLabel');
  const linkOpenGmaps = document.getElementById('linkOpenGmaps');

  scenarioSelect.innerHTML = datasets.puntosNegros
    .map((p) => `<option value="${p.id}">${p.id} · ${p.nombre_enlace} (${p.via_conectada})</option>`)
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

  // Inicializar Mapa Real de Palma
  const trafficMap = new PalmaTrafficMap('palmaMap', datasets, (clickedPoint) => {
    selectScenario(clickedPoint.id, false);
  });

  function updateLiveLearningPanel(m) {
    if (m.incidentActive) {
      learningLiveTitle.textContent = `🚨 Alcance leve activo (${m.incidentRemainingSec}s): un despiste bloquea toda la Vía de Cintura`;
      learningLiveBody.textContent =
        'En la Ma-20, la distancia de seguridad insuficiente y el uso del móvil provocan golpes por alcance a diario. Al cerrarse un carril, el flujo cae en picado y la onda roja retrocede a ~23 km/h.';
      return;
    }

    if (weatherSelect.value === 'lluvia_palma' && m.avgSpeedKmh < 55) {
      learningLiveTitle.textContent = '🌧️ Efecto "Lluvia en Palma" sobre el asfalto de la Ma-20';
      learningLiveBody.textContent =
        'Con firme mojado, la distancia de seguridad crece un +28% y la velocidad libre cae un 15%. Sin VSL ni conducción amortiguadora, el umbral de colapso se alcanza mucho antes que en un día seco.';
      return;
    }

    if (Number(pacemakerSlider.value) >= 5 && toggleZipper.checked && m.stopsPerMin <= 10) {
      learningLiveTitle.textContent = `🟢 Regla del 5% en acción (${pacemakerSlider.value}% amortiguadores + Cremallera 1-a-1)`;
      learningLiveBody.textContent =
        `Sin construir un solo metro de asfalto nuevo, los vehículos cian suavizan la velocidad antes de llegar a la cola y absorben la compresión (Stern et al., 2018), recuperando caudal y reduciendo el consumo a ${m.fuelRelativePct}%.`;
      return;
    }

    if (Number(occupancySlider.value) >= 1.45) {
      learningLiveTitle.textContent = `🤝 Impacto del Carpooling (${Number(occupancySlider.value).toFixed(2)} personas/vehículo)`;
      learningLiveBody.textContent =
        `Mover ${m.peopleMovedH.toLocaleString('es-ES')} personas/hora con mayor ocupación reduce directamente los vehículos necesarios en la Ma-20, aliviando el techo de carga insular (~850.000 vehículos).`;
      return;
    }

    if (m.stopsPerMin > 14 || m.capacityDropPct >= 16) {
      learningLiveTitle.textContent = `🔴 Paradoja de colarse: estás perdiendo un -${m.capacityDropPct}% de capacidad real`;
      learningLiveBody.textContent =
        'Cada vehículo que fuerza un hueco estrecho obliga a frenar en seco al de atrás (asimetría frenado rápido vs. aceleración lenta). Si además hay vehículos pesados (' +
        heavySlider.value +
        '%), tardan el doble en recuperar velocidad y el tapón se cronifica.';
      return;
    }

    learningLiveTitle.textContent = '🟡 Flujo denso cerca del umbral crítico de Sugiyama (2008)';
    learningLiveBody.textContent =
      'La autovía circula al límite de estabilidad. Prueba a pulsar "⚡ Provocar colarse" o activar "🌧️ Lluvia en Palma" para ver lo rápido que se rompe el equilibrio, y luego sube los amortiguadores al 8% para estabilizarlo.';
  }

  const sim = new Ma20TrafficSimulator(
    document.getElementById('highwayCanvas'),
    document.getElementById('spaceTimeCanvas'),
    (m) => {
      kpiThroughput.textContent = `${m.throughputVehH.toLocaleString('es-ES')} veh/h`;
      kpiCapacityDrop.textContent = `Capacity drop: -${m.capacityDropPct}%`;
      kpiCapacityDrop.className = `kpi-sub ${m.capacityDropPct > 15 ? 'text-danger' : m.capacityDropPct > 8 ? 'text-amber' : 'text-green'}`;

      kpiPeople.textContent = `${m.peopleMovedH.toLocaleString('es-ES')} /h`;
      kpiOccupancyNote.textContent = `${Number(occupancySlider.value).toFixed(2).replace('.', ',')} pers/coche`;

      kpiAvgSpeed.textContent = `${m.avgSpeedKmh} km/h`;
      kpiAvgSpeed.className = `kpi-value ${m.avgSpeedKmh < 40 ? 'text-danger' : m.avgSpeedKmh < 65 ? 'text-amber' : 'text-green'}`;
      kpiVslStatus.textContent = toggleVsl.checked
        ? `VSL dinámico: ${m.vslKmh} km/h`
        : `Límite vía: ${m.vslKmh} km/h`;

      kpiStops.textContent = `${m.stopsPerMin}`;
      kpiStops.className = `kpi-value ${m.stopsPerMin > 18 ? 'text-danger' : m.stopsPerMin > 6 ? 'text-amber' : 'text-green'}`;
      kpiCutInsSub.textContent = `${m.cutInsPerMin} cortes bruscos / min`;

      kpiQueue.textContent = `${m.queueMeters} m`;
      kpiFuel.textContent = `${m.fuelRelativePct}%`;
      kpiFuel.className = `kpi-value ${m.fuelRelativePct > 125 ? 'text-danger' : m.fuelRelativePct > 110 ? 'text-amber' : 'text-green'}`;

      if (m.incidentActive) {
        simNarrative.textContent = `🚨 Alcance leve en carril derecho (${m.incidentRemainingSec}s restantes): retención propagándose hacia atrás sobre la Ma-20.`;
      } else if (m.stopsPerMin > 15) {
        simNarrative.textContent =
          '🔴 Ondas stop-and-go activas: colarse y frenazos encadenados tiñen la Ma-20 de rojo/burdeos y empujan la cola hacia los accesos.';
      } else if (m.avgSpeedKmh >= 60 && m.stopsPerMin <= 7) {
        simNarrative.textContent =
          '🟢 Circunvalación fluida: amortiguadores cian + fusión ordenada absorben las perturbaciones sin paradas en seco.';
      } else {
        simNarrative.textContent =
          '🟡 Tráfico denso en transición sobre Palma: activa el 5%–10% de amortiguadores o Efecto Cremallera para evitar el colapso.';
      }

      updateLiveLearningPanel(m);
    }
  );

  // Sincronizar mapa real con el motor físico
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

  function selectScenario(pointId, flyMap = true) {
    const point =
      datasets.puntosNegros.find((p) => p.id === pointId) ||
      datasets.puntosNegros[0];
    scenarioSelect.value = point.id;
    activeScenarioLabel.textContent = `${point.id} · ${point.nombre_enlace} (${point.via_conectada})`;
    scenarioConflictHint.textContent = `Conflicto típico: ${point.patron_conflicto_civico}`;
    linkOpenGmaps.href = `https://www.google.com/maps/@${point.lat_aprox},${point.lon_aprox},15z/data=!5m1!1e1`;

    if (point.severidad === 'Critica') demandSlider.value = 90;
    else if (point.severidad === 'Muy alta') demandSlider.value = 82;
    else demandSlider.value = 75;

    // Son Castelló (PN-04) tiene más tráfico industrial pesado
    if (point.id === 'PN-04') heavySlider.value = 22;
    else if (point.id === 'PN-01') heavySlider.value = 14;
    else heavySlider.value = 10;

    syncSimFromControls();
    if (trafficMap) trafficMap.focusBlackspot(point, flyMap);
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

  // Controles de estilo del mapa (si está en modo Google Maps, vuelve limpiamente a Leaflet)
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
  scenarioSelect.addEventListener('change', () => selectScenario(scenarioSelect.value, true));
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
    demandSlider.value = 88;
    heavySlider.value = 14;
    cutterSlider.value = 50;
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
    demandSlider.value = 88;
    heavySlider.value = 14;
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
    demandSlider.value = 88;
    heavySlider.value = 14;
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
    sim.triggerMinorIncident(16);
  });

  const btnPause = document.getElementById('btnTogglePause');
  btnPause.addEventListener('click', () => {
    const paused = sim.togglePause();
    btnPause.textContent = paused ? '▶ Reanudar' : '⏸ Pausar';
  });

  document.getElementById('btnResetSim').addEventListener('click', () => {
    sim.reset();
  });

  // Inicializar todo
  selectScenario('PN-01', false);
  sim.start();
  initCopilotDemo();
  initConsellDashboard(datasets, (blackspot) => {
    switchTab('simulador');
    setTimeout(() => {
      if (trafficMap.lMap) trafficMap.lMap.invalidateSize();
      selectScenario(blackspot.id, true);
      sim.reset();
    }, 80);
  });
}

bootstrap();
