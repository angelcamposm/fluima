/**
 * Módulo 2 — Demo interactiva del Copiloto Cívico "Red del 5%"
 */

const HUD_MODES = {
  absorber: {
    className: 'mode-absorber',
    badge: 'MODO AMORTIGUADOR',
    speed: '68',
    buffer: '45 m',
    waveAlert: 'Onda de frenado a 420 m (Enlace Ma-19 → Ma-20)',
    voice:
      '🔊 "Suelta suavemente el acelerador. Mantén 68 km/h para absorber la cola sin llegar a parar."',
    savedCars: '14',
    co2: '1.8 kg',
    points: '+120',
  },
  zipper: {
    className: 'mode-zipper',
    badge: 'CREMALLERA 1-A-1',
    speed: '55',
    buffer: '22 m',
    waveAlert: 'Fusión en 180 m (Enlace Ma-13 Inca → Ma-20)',
    voice:
      '🔊 "Cede paso al vehículo de la derecha al llegar al punto de fusión. Mantén ritmo constante."',
    savedCars: '9',
    co2: '1.1 kg',
    points: '+85',
  },
  aggressive: {
    className: 'mode-aggressive',
    badge: 'CONDUCCIÓN IMPACIENTE',
    speed: '94',
    buffer: '7 m',
    waveAlert: '⚠️ Frenazo inminente: estás generando una onda stop-and-go',
    voice:
      '⚠️ "Cambiar de carril y colarse ahora obligará a frenar a 12 coches detrás y reducirá el caudal un 15%."',
    savedCars: '0 (-12)',
    co2: '+0.9 kg',
    points: '0',
  },
};

const COMARCAS_PILOTO = [
  { nombre: 'Raiguer (Ma-13 Inca)', score: 86, badge: '86 pts' },
  { nombre: 'Ponent (Ma-1 Calvià)', score: 79, badge: '79 pts' },
  { nombre: 'Migjorn (Ma-19 Llucmajor)', score: 74, badge: '74 pts' },
  { nombre: 'Palma Centro / Ma-20', score: 71, badge: '71 pts' },
  { nombre: 'Llevant (Ma-15 Manacor)', score: 68, badge: '68 pts' },
];

export function initCopilotDemo() {
  const hudScreen = document.getElementById('hudScreen');
  const hudModeBadge = document.getElementById('hudModeBadge');
  const hudTargetSpeed = document.getElementById('hudTargetSpeed');
  const hudBufferMeters = document.getElementById('hudBufferMeters');
  const hudWaveAlert = document.getElementById('hudWaveAlert');
  const hudVoiceCard = document.getElementById('hudVoiceCard');
  const hudSavedCars = document.getElementById('hudSavedCars');
  const hudCo2Saved = document.getElementById('hudCo2Saved');
  const hudPoints = document.getElementById('hudPoints');

  function applyHudMode(modeKey) {
    const m = HUD_MODES[modeKey] || HUD_MODES.absorber;
    hudScreen.className = `hud-screen ${m.className}`;
    hudModeBadge.textContent = m.badge;
    hudTargetSpeed.textContent = m.speed;
    hudBufferMeters.textContent = m.buffer;
    hudWaveAlert.textContent = m.waveAlert;
    hudVoiceCard.innerHTML = `<em>${m.voice}</em>`;
    hudSavedCars.textContent = m.savedCars;
    hudCo2Saved.textContent = m.co2;
    hudPoints.textContent = m.points;
  }

  document.querySelectorAll('[data-hud-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyHudMode(btn.dataset.hudMode);
    });
  });

  // Calculadora de efecto multiplicador (Stern et al. 2018)
  const slider = document.getElementById('volunteersSlider');
  const pctEl = document.getElementById('volunteersPct');
  const waveEl = document.getElementById('multWaveStatus');
  const fuelEl = document.getElementById('multFuelSave');
  const timeEl = document.getElementById('multTimeSave');

  function updateMultiplier() {
    const pct = Number(slider.value);
    // ~16.000 veh/h en hora punta agregada en Ma-20 (sobre IMD 160.000 veh/día)
    const vehHora = Math.round((16000 * pct) / 100);
    pctEl.textContent = `${pct}% (≈ ${vehHora.toLocaleString('es-ES')} vehículos/hora)`;

    if (pct < 3) {
      waveEl.textContent = 'Inestable';
      waveEl.className = 'kpi-value text-danger';
      fuelEl.textContent = '-5%';
      timeEl.textContent = '~1 min';
    } else if (pct < 5) {
      waveEl.textContent = 'Amortiguando';
      waveEl.className = 'kpi-value text-amber';
      fuelEl.textContent = '-16%';
      timeEl.textContent = '~4 min';
    } else if (pct <= 10) {
      waveEl.textContent = 'Disipada (Óptimo)';
      waveEl.className = 'kpi-value text-green';
      const fuelSave = Math.min(38, Math.round(18 + (pct - 4) * 3.5));
      fuelEl.textContent = `-${fuelSave}%`;
      timeEl.textContent = `~${Math.round(5 + (pct - 4) * 0.8)} min`;
    } else {
      waveEl.textContent = 'Flujo Laminar';
      waveEl.className = 'kpi-value text-cyan';
      fuelEl.textContent = '-40%';
      timeEl.textContent = '~11 min';
    }
  }

  slider.addEventListener('input', updateMultiplier);
  updateMultiplier();

  // Liga de civismo por comarca
  const lb = document.getElementById('comarcaLeaderboard');
  lb.innerHTML = COMARCAS_PILOTO.map(
    (c) => `
      <div class="lb-row">
        <span>${c.nombre}</span>
        <div class="lb-track"><div class="lb-fill" style="width:${c.score}%"></div></div>
        <strong>${c.badge}</strong>
      </div>
    `
  ).join('');

  applyHudMode('absorber');
}
