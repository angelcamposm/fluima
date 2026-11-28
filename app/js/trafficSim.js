/**
 * Motor microscópico de corredor completo (11,27 km · 3 carriles · 11 enlaces reales)
 * para la Vía de Cintura de Palma (Ma-20).
 *
 * Fidelidad geográfica 1:1 con datasets/ma20_geometria_real.geojson y
 * datasets/ma20_enlaces_salidas_reales.json:
 * - Cada metro x ∈ [0, 11271] corresponde al punto kilométrico exacto de la Ma-20.
 * - 3 carriles reales: 0 (Izquierdo), 1 (Central), 2 (Derecho / Incorporaciones y Salidas).
 * - Asignación Origen-Destino (OD): cada vehículo entra por un ramal real (on-ramp)
 *   o por Ma-19 y planifica salir por una salida real (Ocimax, Ctra. de Sóller,
 *   Son Espases, Ma-13 Inca, C/ Aragó, Manacor, Puigpunyent, Son Moix, Gènova, Ma-1).
 * - Modelo IDM + cambio de carril MOBIL + "colarse en la salida en el último metro" +
 *   estacionalidad (turistas/alquiler), lluvia en Palma, vehículos pesados,
 *   tiempo de reacción/móvil, ocupación (carpooling), alcance leve,
 *   amortiguadores 5%–10% (Stern et al. 2018), Zipper Merge, VSL dinámico y Ramp Metering.
 */

const MICRO_WINDOW_M = 960; // Ventana del zoom microscópico centrado en el enlace activo

const SEASON_PARAMS = {
  invierno_residente: { demandMult: 1.0, touristPct: 5 },
  primavera_otono: { demandMult: 1.12, touristPct: 18 },
  verano_agosto: { demandMult: 1.24, touristPct: 32 },
};

const WEATHER_PARAMS = {
  seco: { speedMult: 1.0, headwayMult: 1.0, brakePenalty: 1.0 },
  lluvia_palma: { speedMult: 0.85, headwayMult: 1.28, brakePenalty: 1.32 },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function speedToColor(speedKmh, role, isHeavy) {
  if (role === 'pacemaker') return '#22d3ee';
  if (role === 'cutter_active') return '#e879f9';
  if (isHeavy && speedKmh >= 44) return '#60a5fa';
  if (speedKmh < 22) return '#ef4444';
  if (speedKmh < 52) return '#f59e0b';
  return '#22c55e';
}

export class Ma20TrafficSimulator {
  constructor(highwayCanvas, spaceTimeCanvas, enlacesData, onMetricsUpdate) {
    this.canvas = highwayCanvas;
    this.ctx = highwayCanvas.getContext('2d');
    this.stCanvas = spaceTimeCanvas;
    this.stCtx = spaceTimeCanvas.getContext('2d');
    this.onMetricsUpdate = onMetricsUpdate;

    this.roadLengthM = enlacesData?.metadata?.longitud_ma20_m || 11271;
    this.enlaces = (enlacesData?.enlaces || []).map((e) => ({
      ...e,
      spawnAcc: 0,
      rampTimer: Math.random() * 2,
      rampGreen: true,
    }));
    this.enlaceById = Object.fromEntries(this.enlaces.map((e) => [e.id, e]));
    this.focusEnlace = this.enlaces.find((e) => e.id === 'EX-05') || this.enlaces[0];

    this.config = {
      demandPct: 85,
      cutterPct: 45,
      pacemakerPct: 0,
      heavyPct: 14,
      season: 'invierno_residente',
      weather: 'seco',
      reactionSec: 1.2,
      occupancy: 1.18,
      zipperMerge: false,
      vslEnabled: false,
      rampMetering: false,
    };

    this.paused = false;
    this.nextId = 1;
    this.vehicles = [];
    this.simTime = 0;
    this.mainSpawnAcc = [0, 0, 0];
    this.currentVslKmh = 100;
    this.incidentRemainingSec = 0;
    this.incidentX = 4520; // Se coloca junto al enlace enfocado al activarse

    // Métricas en ventana deslizante
    this.sensorCrossings = [];
    this.stopEvents = [];
    this.cutInEvents = [];
    this.fuelAcc = 0;
    this.distAcc = 0;
    this.metricsTimer = 0;
    this.stTimer = 0;
    this.lastFrameTs = null;
    this.rafId = null;

    this.clearSpaceTime();
    this.seedCorridorTraffic();
  }

  setConfig(partial) {
    Object.assign(this.config, partial);
  }

  setFocusEnlace(enlaceId) {
    const found = this.enlaceById[enlaceId];
    if (found) {
      this.focusEnlace = found;
      this.clearSpaceTime();
    }
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  triggerMinorIncident(durationSec = 18) {
    this.incidentRemainingSec = durationSec;
    const basePk = this.focusEnlace ? this.focusEnlace.salida_pk_m : 4580;
    this.incidentX = clamp(basePk + 90, 400, this.roadLengthM - 300);
  }

  reset() {
    this.vehicles = [];
    this.simTime = 0;
    this.sensorCrossings = [];
    this.stopEvents = [];
    this.cutInEvents = [];
    this.incidentRemainingSec = 0;
    this.fuelAcc = 0;
    this.distAcc = 0;
    this.clearSpaceTime();
    this.seedCorridorTraffic();
  }

  clearSpaceTime() {
    const ctx = this.stCtx;
    ctx.fillStyle = '#0c1322';
    ctx.fillRect(0, 0, this.stCanvas.width, this.stCanvas.height);
  }

  pickTargetExit(startPkM) {
    // Escoge una salida real aguas abajo ponderada por su atracción real (Ocimax, Sóller, Son Espases, Inca, etc.)
    const candidates = this.enlaces.filter(
      (e) => e.peso_salida > 0 && e.salida_pk_m > startPkM + 550
    );
    if (candidates.length === 0) return null;
    // 28% continúa hasta el final de la Ma-20 hacia Ma-1 Andratx
    if (Math.random() < 0.28) return null;

    const totalW = candidates.reduce((s, e) => s + e.peso_salida, 0);
    let r = Math.random() * totalW;
    for (const c of candidates) {
      r -= c.peso_salida;
      if (r <= 0) return c.id;
    }
    return candidates[candidates.length - 1].id;
  }

  pickArchetype(lane, extraHeavyBias = 0) {
    const season = SEASON_PARAMS[this.config.season] || SEASON_PARAMS.invierno_residente;
    const heavyChance = clamp(this.config.heavyPct + extraHeavyBias, 0, 40);
    const isHeavy = lane >= 1 && Math.random() * 100 < heavyChance;

    const r = Math.random() * 100;
    let role = 'normal';
    if (r < this.config.pacemakerPct) {
      role = 'pacemaker';
    } else if (!isHeavy && r < this.config.pacemakerPct + this.config.cutterPct) {
      role = 'cutter';
    } else if (!isHeavy && Math.random() * 100 < season.touristPct) {
      role = 'tourist';
    }
    return { role, isHeavy };
  }

  createVehicle({ state, lane, x, initialV, rampEnlaceId = null, extraHeavyBias = 0 }) {
    const { role, isHeavy } = this.pickArchetype(lane, extraHeavyBias);
    const weather = WEATHER_PARAMS[this.config.weather] || WEATHER_PARAMS.seco;
    const reactionRatio = clamp(this.config.reactionSec / 1.2, 0.72, 1.45);

    const laneBaseV = isHeavy ? 21.5 : lane === 0 ? 28.0 : lane === 1 ? 25.5 : 22.8;
    const baseDesV = laneBaseV * weather.speedMult;
    const vDes =
      role === 'cutter'
        ? baseDesV * 1.1
        : role === 'pacemaker'
        ? baseDesV * 0.92
        : role === 'tourist'
        ? baseDesV * 0.88
        : baseDesV * (0.94 + Math.random() * 0.12);

    const baseT =
      role === 'pacemaker'
        ? 1.85
        : role === 'cutter'
        ? 0.82
        : role === 'tourist'
        ? 1.55
        : 1.18;

    return {
      id: this.nextId++,
      state, // 'mainline' | 'onramp' | 'offramp'
      lane, // 0=izq, 1=centro, 2=der
      visualLane: lane,
      x,
      v: initialV * weather.speedMult,
      a: 0,
      role,
      isHeavy,
      length: isHeavy ? 10.5 : 4.6,
      vDes,
      aMax: isHeavy
        ? 0.72
        : role === 'pacemaker'
        ? 1.55
        : role === 'cutter'
        ? 2.15
        : 1.38,
      bComf: isHeavy ? 1.5 : role === 'pacemaker' ? 1.45 : 2.3,
      T: baseT * weather.headwayMult * (role === 'pacemaker' ? 1.0 : reactionRatio),
      s0: isHeavy ? 4.2 : role === 'pacemaker' ? 4.5 : 2.3,
      targetExitId: this.pickTargetExit(x),
      rampEnlaceId,
      rampProgress: 0, // 0..1 sobre offramp_coords u onramp_coords
      cutFlash: 0,
      wasStopped: false,
      lcCooldown: Math.random() * 1.5,
      jitterPhase: Math.random() * Math.PI * 2,
    };
  }

  seedCorridorTraffic() {
    // Poblar los 11,27 km completos de la Ma-20 con ~210 vehículos realistas
    for (let lane = 0; lane < 3; lane++) {
      const step = lane === 2 ? 125 : lane === 1 ? 140 : 170;
      for (let x = 60; x < this.roadLengthM - 120; x += step + Math.random() * 65) {
        this.vehicles.push(
          this.createVehicle({
            state: 'mainline',
            lane,
            x,
            initialV: 20 + Math.random() * 5,
          })
        );
      }
    }
    // Sembrar algunos vehículos ya subiendo por ramales de entrada críticos
    for (const e of this.enlaces) {
      if (e.onramp_coords?.length >= 2 && e.peso_entrada >= 0.55) {
        const car = this.createVehicle({
          state: 'onramp',
          lane: 2,
          x: e.entrada_pk_m - 120,
          initialV: 13,
          rampEnlaceId: e.id,
          extraHeavyBias: e.id === 'EX-04' ? 10 : 0,
        });
        car.rampProgress = 0.35 + Math.random() * 0.35;
        this.vehicles.push(car);
      }
    }
  }

  injectAggressiveCutIn() {
    // Inyecta un "listillo" justo antes de la salida actualmente enfocada (p. ej. Ocimax o Ctra. de Sóller)
    const focusPk = this.focusEnlace ? this.focusEnlace.salida_pk_m : 4580;
    const minX = Math.max(200, focusPk - 260);
    const maxX = Math.min(this.roadLengthM - 200, focusPk + 120);

    const targetCars = this.vehicles
      .filter((c) => c.state === 'mainline' && c.lane === 2 && c.x >= minX && c.x <= maxX)
      .sort((a, b) => a.x - b.x);

    let insertX = focusPk - 95;
    let insertV = 10;
    if (targetCars.length > 0) {
      const victim = targetCars[Math.floor(targetCars.length / 2)];
      insertX = victim.x + 8.5;
      insertV = Math.max(4.5, victim.v * 0.5);
      victim.v = Math.max(1.5, victim.v * 0.42);
      victim.a = -5.8;
    }

    this.cutInEvents.push(this.simTime);
    const cutter = this.createVehicle({
      state: 'mainline',
      lane: 2,
      x: insertX,
      initialV: insertV,
    });
    cutter.role = 'cutter';
    cutter.visualLane = 1.05; // Viene cortando desde el carril central hacia la cola de salida
    cutter.targetExitId = this.focusEnlace?.id || null;
    cutter.cutFlash = 3.2;
    this.vehicles.push(cutter);
  }

  start() {
    const loop = (ts) => {
      if (this.lastFrameTs === null) this.lastFrameTs = ts;
      const dtReal = Math.min(0.05, (ts - this.lastFrameTs) / 1000);
      this.lastFrameTs = ts;

      if (!this.paused) {
        const steps = 2;
        const dt = dtReal / steps;
        for (let i = 0; i < steps; i++) {
          this.stepPhysics(dt);
        }
        this.stTimer += dtReal;
        if (this.stTimer >= 0.16) {
          this.stTimer = 0;
          this.drawSpaceTimeSlice();
        }
        this.metricsTimer += dtReal;
        if (this.metricsTimer >= 0.45) {
          this.metricsTimer = 0;
          this.emitMetrics();
        }
      }

      this.renderHighway();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  computeIdmAcc(car, gap, deltaV, vLimitMs) {
    const v0 = Math.min(car.vDes, vLimitMs);
    const freeTerm = Math.pow(car.v / Math.max(v0, 1), 4);
    let interaction = 0;
    if (gap !== null) {
      const sStar =
        car.s0 +
        Math.max(
          0,
          car.v * car.T +
            (car.v * deltaV) / (2 * Math.sqrt(car.aMax * car.bComf))
        );
      interaction = Math.pow(sStar / Math.max(gap, 0.5), 2);
    }
    return clamp(car.aMax * (1 - freeTerm - interaction), -6.5, car.aMax);
  }

  findNeighbors(sortedLane, x) {
    let back = null;
    let front = null;
    for (let i = 0; i < sortedLane.length; i++) {
      const c = sortedLane[i];
      if (c.x < x) back = c;
      else {
        front = c;
        break;
      }
    }
    return { back, front };
  }

  stepPhysics(dt) {
    this.simTime += dt;
    if (this.incidentRemainingSec > 0) {
      this.incidentRemainingSec = Math.max(0, this.incidentRemainingSec - dt);
    }

    const season = SEASON_PARAMS[this.config.season] || SEASON_PARAMS.invierno_residente;
    const weather = WEATHER_PARAMS[this.config.weather] || WEATHER_PARAMS.seco;
    const reactionRatio = clamp(this.config.reactionSec / 1.2, 0.72, 1.45);
    const occupancyRelief = clamp(1.18 / Math.max(this.config.occupancy, 1.0), 0.62, 1.08);
    const demandFactor = (this.config.demandPct / 100) * season.demandMult * occupancyRelief;

    // 1. VSL dinámico global y en zonas densas
    const focusPk = this.focusEnlace ? this.focusEnlace.salida_pk_m : 4580;
    const nearFocus = this.vehicles.filter(
      (v) => v.state === 'mainline' && Math.abs(v.x - focusPk) < 600
    );
    const localAvgKmh =
      nearFocus.length > 0
        ? (nearFocus.reduce((s, c) => s + c.v, 0) / nearFocus.length) * 3.6
        : 85;

    const maxRoadSpeed = Math.round(100 * weather.speedMult);
    if (this.config.vslEnabled) {
      if (this.incidentRemainingSec > 0 || nearFocus.length > 26 || localAvgKmh < 56) {
        this.currentVslKmh = Math.round(62 * weather.speedMult);
      } else if (nearFocus.length > 18 || localAvgKmh < 74) {
        this.currentVslKmh = Math.round(74 * weather.speedMult);
      } else {
        this.currentVslKmh = Math.round(85 * weather.speedMult);
      }
    } else {
      this.currentVslKmh = maxRoadSpeed;
    }

    // 2. Actualizar ciclos de Ramp Metering en cada enlace
    for (const e of this.enlaces) {
      if (this.config.rampMetering) {
        e.rampTimer += dt;
        const cycle = 2.45;
        if (e.rampTimer >= cycle) e.rampTimer = 0;
        e.rampGreen = e.rampTimer < 0.75;
      } else {
        e.rampGreen = true;
      }
    }

    // 3. Organizar coches de la troncal por carril (0, 1, 2)
    const byLane = [[], [], []];
    const onRampCars = [];
    const offRampCars = [];

    for (const car of this.vehicles) {
      if (car.state === 'mainline') byLane[car.lane].push(car);
      else if (car.state === 'onramp') onRampCars.push(car);
      else offRampCars.push(car);
    }
    for (let l = 0; l < 3; l++) byLane[l].sort((a, b) => a.x - b.x);

    // 4. Spawn de tráfico entrante por cabecera (Ma-19 Aeropuerto, x = 0)
    const maxTotalVehicles = 310;
    if (this.vehicles.length < maxTotalVehicles) {
      const headRates = [0.24 * demandFactor, 0.34 * demandFactor, 0.32 * demandFactor];
      for (let lane = 0; lane < 3; lane++) {
        this.mainSpawnAcc[lane] += headRates[lane] * dt;
        if (this.mainSpawnAcc[lane] >= 1) {
          const first = byLane[lane][0];
          if (!first || first.x > 22) {
            const c = this.createVehicle({
              state: 'mainline',
              lane,
              x: 4,
              initialV: Math.min(24, this.currentVslKmh / 3.6),
            });
            this.vehicles.push(c);
            byLane[lane].unshift(c);
            this.mainSpawnAcc[lane] -= 1;
          } else {
            this.mainSpawnAcc[lane] = Math.min(this.mainSpawnAcc[lane], 1.1);
          }
        }
      }

      // Spawn en los ramales de entrada reales (on-ramps de Manacor, Aragó, Inca, Sóller, Ocimax, Son Espases, Puigpunyent, Son Moix, Gènova)
      for (const e of this.enlaces) {
        if (!e.onramp_coords || e.onramp_coords.length < 2 || e.peso_entrada <= 0) continue;
        const rate = 0.14 * e.peso_entrada * demandFactor;
        e.spawnAcc += rate * dt;
        if (e.spawnAcc >= 1) {
          const onThisRamp = onRampCars.filter((c) => c.rampEnlaceId === e.id);
          if (onThisRamp.length < 6 && !onThisRamp.some((c) => c.rampProgress < 0.22)) {
            const c = this.createVehicle({
              state: 'onramp',
              lane: 2,
              x: e.entrada_pk_m - 260,
              initialV: 13.5,
              rampEnlaceId: e.id,
              extraHeavyBias: e.id === 'EX-04' ? 12 : 0,
            });
            this.vehicles.push(c);
            onRampCars.push(c);
            e.spawnAcc -= 1;
          } else {
            e.spawnAcc = Math.min(e.spawnAcc, 1.1);
          }
        }
      }
    }

    const vLimitMs = this.currentVslKmh / 3.6;

    // 5. Física longitudinal en los 3 carriles troncales
    for (let lane = 0; lane < 3; lane++) {
      const list = byLane[lane];
      for (let i = 0; i < list.length; i++) {
        const car = list[i];
        const leader = i < list.length - 1 ? list[i + 1] : null;
        let gap = leader ? leader.x - car.x - leader.length : null;
        let deltaV = leader ? car.v - leader.v : 0;

        // Incidente / alcance leve bloqueando el carril derecho (lane 2)
        if (
          this.incidentRemainingSec > 0 &&
          lane === 2 &&
          car.x < this.incidentX &&
          this.incidentX - car.x < 140
        ) {
          const incGap = Math.max(0.5, this.incidentX - car.x - 6);
          if (gap === null || incGap < gap) {
            gap = incGap;
            deltaV = car.v;
          }
        }

        // Si el vehículo se acerca a su salida objetivo y ya está en carril 2, desacelera ligeramente para tomar el ramal
        const targetExit = car.targetExitId ? this.enlaceById[car.targetExitId] : null;
        let localLimit = this.config.vslEnabled ? vLimitMs : maxRoadSpeed / 3.6;
        if (targetExit) {
          const distToExit = targetExit.salida_pk_m - car.x;
          if (distToExit > 0 && distToExit < 220 && lane === 2) {
            // Cola en salida urbana (Ocimax / Ctra. Sóller / Aragó / Son Espases)
            const exitSpeedCap = targetExit.peso_salida >= 0.8 ? 13.5 : 16.5;
            localLimit = Math.min(localLimit, exitSpeedCap);
          }
          // "Listillo" atrapado en carril 1 intentando colarse a la salida a última hora -> frena en carril central!
          if (distToExit > 0 && distToExit < 160 && lane < 2) {
            localLimit = Math.min(localLimit, 9.5);
          }
        }

        // Cooperación Zipper Merge 1-a-1 en carril 2 cerca de incorporaciones activas
        if (lane === 2 && this.config.zipperMerge) {
          for (const rc of onRampCars) {
            if (rc.rampProgress > 0.72) {
              const enl = this.enlaceById[rc.rampEnlaceId];
              if (enl && car.x < enl.entrada_pk_m && enl.entrada_pk_m - car.x < 35) {
                const coopGap = Math.max(4, enl.entrada_pk_m - car.x - 5);
                if (gap === null || coopGap < gap) {
                  gap = coopGap;
                  deltaV = car.v - rc.v;
                }
                break;
              }
            }
          }
        }

        let acc = this.computeIdmAcc(car, gap, deltaV, localLimit);

        // Amortiguadores FluiMa (Stern et al. 2018 — FollowerStopper / Jam-Absorption)
        if (car.role === 'pacemaker') {
          const aheadSlice = list.slice(i + 1, i + 6);
          if (aheadSlice.length > 0) {
            const downstreamV =
              aheadSlice.reduce((s, c) => s + c.v, 0) / aheadSlice.length;
            if (downstreamV < car.v - 2.0) {
              const targetSmoothV = Math.max(downstreamV * 1.06, 11.5);
              const smoothAcc = clamp((targetSmoothV - car.v) * 0.55, -1.5, 0.8);
              if (gap === null || gap > 14) {
                acc = Math.min(acc, smoothAcc);
              }
            }
          }
        }

        // Turistas / coches de alquiler que dudan ante salidas importantes
        if (car.role === 'tourist' && targetExit) {
          const dist = targetExit.salida_pk_m - car.x;
          if (dist > 80 && dist < 350 && car.v > 14 && Math.sin(this.simTime * 2.4 + car.jitterPhase) > 0.72) {
            acc -= 1.8;
          }
        }

        // Imperfección humana y sobrerreacción en frenada (Sugiyama 2008)
        if (car.role !== 'pacemaker' && gap !== null && gap < 34) {
          const waveNoise = Math.sin(this.simTime * 1.9 + car.jitterPhase) * 0.32 * reactionRatio;
          if (leader && leader.a < -1.5 && gap < 25) {
            acc -= (car.role === 'cutter' ? 1.55 : 1.15) * weather.brakePenalty * reactionRatio;
          } else {
            acc += waveNoise;
          }
        }

        car.a = clamp(acc, -6.5, car.aMax);
      }
    }

    // 6. Cambios de carril (MOBIL simplificado + preparación de salida + "colarse en la salida")
    for (let lane = 0; lane < 3; lane++) {
      for (const car of byLane[lane]) {
        car.lcCooldown = Math.max(0, car.lcCooldown - dt);
        if (car.lcCooldown > 0) continue;

        const targetExit = car.targetExitId ? this.enlaceById[car.targetExitId] : null;
        const distToExit = targetExit ? targetExit.salida_pk_m - car.x : 99999;

        // A) Deseo de ir hacia la derecha (lane + 1) para tomar la salida real
        const earlyPrepDist = car.role === 'cutter' && !this.config.zipperMerge ? 210 : 820;
        const wantsExitRight = targetExit && distToExit > 15 && distToExit < earlyPrepDist && lane < 2;

        // B) Esquivar alcance leve en carril 2 -> moverse a carril 1
        const avoidingIncident =
          this.incidentRemainingSec > 0 && lane === 2 && car.x > this.incidentX - 150 && car.x < this.incidentX - 10;

        // C) Adelantar / escapar de cola en carril 2 o 1 -> moverse a la izquierda (si no va a salir pronto)
        const wantsOvertakeLeft =
          !wantsExitRight &&
          lane > 0 &&
          distToExit > 650 &&
          car.v < (car.role === 'cutter' ? 18 : 13) &&
          Math.random() < (car.role === 'cutter' ? 0.08 : 0.025);

        let desiredLane = null;
        if (avoidingIncident) desiredLane = 1;
        else if (wantsExitRight) desiredLane = lane + 1;
        else if (wantsOvertakeLeft) desiredLane = lane - 1;

        if (desiredLane !== null && desiredLane >= 0 && desiredLane <= 2) {
          const targetList = byLane[desiredLane];
          const { back, front } = this.findNeighbors(targetList, car.x);
          const backGap = back ? car.x - back.x - car.length : 999;
          const frontGap = front ? front.x - car.x - front.length : 999;

          const isAggressiveCut =
            (car.role === 'cutter' || (wantsExitRight && distToExit < 170)) &&
            !this.config.zipperMerge;
          const minBack = isAggressiveCut ? 5.2 : 11.5;
          const minFront = isAggressiveCut ? 5.0 : 8.5;

          if (backGap > minBack && frontGap > minFront) {
            car.lane = desiredLane;
            car.lcCooldown = 2.4;
            if (isAggressiveCut && back && backGap < 13) {
              car.cutFlash = 2.2;
              this.cutInEvents.push(this.simTime);
              if (back.role !== 'pacemaker') {
                back.v = Math.max(1.5, back.v * (0.56 / weather.brakePenalty));
                back.a = -5.5;
              } else {
                back.v = Math.max(4.5, back.v * 0.84);
                back.a = -2.0;
              }
            }
          }
        }
      }
    }

    // 7. Ramales de entrada (on-ramp -> incorporación a carril 2 en entrada_pk_m)
    for (const car of onRampCars) {
      const enl = this.enlaceById[car.rampEnlaceId];
      if (!enl) continue;

      // Respetar semáforo Ramp Metering cerca de rampProgress = 0.55
      const heldByMeter =
        this.config.rampMetering &&
        !enl.rampGreen &&
        car.rampProgress > 0.42 &&
        car.rampProgress < 0.62;

      if (heldByMeter) {
        car.v = Math.max(0, car.v - 4.5 * dt);
      } else {
        car.v = clamp(car.v + 1.4 * dt, 6, 17.5 * weather.speedMult);
      }

      const rampLenM = 280;
      car.rampProgress = clamp(car.rampProgress + (car.v * dt) / rampLenM, 0, 1);
      car.x = enl.entrada_pk_m - (1 - car.rampProgress) * rampLenM;

      if (car.rampProgress >= 0.88) {
        const { back, front } = this.findNeighbors(byLane[2], enl.entrada_pk_m);
        const backGap = back ? enl.entrada_pk_m - back.x - car.length : 999;
        const frontGap = front ? front.x - enl.entrada_pk_m - front.length : 999;

        const isAggressive = car.role === 'cutter' && !this.config.zipperMerge;
        const needBack = isAggressive ? 4.8 : this.config.zipperMerge ? 7.2 : 10.5;
        const needFront = isAggressive ? 4.5 : 7.0;
        const forcedAtEnd = !this.config.zipperMerge && car.rampProgress >= 0.98 && backGap > 3.5 && frontGap > 3.5;

        if ((backGap > needBack && frontGap > needFront) || forcedAtEnd) {
          car.state = 'mainline';
          car.lane = 2;
          car.visualLane = 2.85;
          car.x = enl.entrada_pk_m;
          car.targetExitId = this.pickTargetExit(enl.entrada_pk_m);
          if (back && backGap < 12 && !this.config.zipperMerge) {
            car.cutFlash = 2.2;
            this.cutInEvents.push(this.simTime);
            if (back.role !== 'pacemaker') {
              back.v = Math.max(1.5, back.v * (0.58 / weather.brakePenalty));
              back.a = -5.4;
            } else {
              back.v = Math.max(4, back.v * 0.84);
              back.a = -2.0;
            }
          }
        } else {
          // Espera al final del carril de aceleración
          car.v = Math.max(2, car.v * 0.85);
        }
      }
    }

    // 8. Integración de posición, desvío por salidas reales (off-ramps) y aforo
    const sensorX = clamp(focusPk + 260, 500, this.roadLengthM - 120);
    const remaining = [];

    for (const car of this.vehicles) {
      if (car.state === 'mainline') {
        const prevX = car.x;
        car.v = clamp(car.v + car.a * dt, 0, 34);
        const dx = car.v * dt;
        car.x += dx;
        car.visualLane += (car.lane - car.visualLane) * Math.min(1, dt * 7.5);
        if (car.cutFlash > 0) car.cutFlash = Math.max(0, car.cutFlash - dt);

        // Consumo físico y eventos stop-and-go
        const heavyMult = car.isHeavy ? 2.1 : 1.0;
        this.fuelAcc += (Math.max(0, car.a) * car.v * 0.14 + (car.v < 6 ? 1.8 : 0.25)) * dt * heavyMult;
        this.distAcc += Math.max(0.05, dx);

        if (car.v < 4.5 && !car.wasStopped) {
          car.wasStopped = true;
          this.stopEvents.push(this.simTime);
        } else if (car.v > 8.5) {
          car.wasStopped = false;
        }

        // Aforo en el enlace activo
        if (prevX < sensorX && car.x >= sensorX) {
          this.sensorCrossings.push(this.simTime);
        }

        // Comprobar si toma su salida real (off-ramp)
        const targetExit = car.targetExitId ? this.enlaceById[car.targetExitId] : null;
        if (
          targetExit &&
          car.lane === 2 &&
          prevX <= targetExit.salida_pk_m &&
          car.x >= targetExit.salida_pk_m &&
          targetExit.offramp_coords?.length >= 2
        ) {
          car.state = 'offramp';
          car.rampEnlaceId = targetExit.id;
          car.rampProgress = 0;
          car.v = Math.min(car.v, 15.5);
        }

        if (car.x < this.roadLengthM) {
          remaining.push(car);
        }
      } else if (car.state === 'offramp') {
        const rampLenM = 280;
        car.v = clamp(car.v - 0.8 * dt, 7, 15);
        car.rampProgress += (car.v * dt) / rampLenM;
        if (car.rampProgress < 1) {
          remaining.push(car);
        }
      } else {
        remaining.push(car);
      }
    }

    this.vehicles = remaining;

    const cutoff = this.simTime - 18;
    while (this.sensorCrossings.length && this.sensorCrossings[0] < cutoff) {
      this.sensorCrossings.shift();
    }
    while (this.stopEvents.length && this.stopEvents[0] < cutoff) {
      this.stopEvents.shift();
    }
    while (this.cutInEvents.length && this.cutInEvents[0] < cutoff) {
      this.cutInEvents.shift();
    }
  }

  emitMetrics() {
    const windowSec = Math.max(4, Math.min(18, this.simTime));
    // 3 carriles en la Ma-20
    const throughputVehH = Math.round((this.sensorCrossings.length / windowSec) * 3600);
    const peopleMovedH = Math.round(throughputVehH * this.config.occupancy);

    const theoreticalMax = 5200; // Capacidad libre 3 carriles Ma-20
    const capacityDropPct = clamp(
      Math.round(((theoreticalMax - throughputVehH) / theoreticalMax) * 100),
      0,
      44
    );

    const mainline = this.vehicles.filter((v) => v.state === 'mainline');
    const avgSpeedKmh =
      mainline.length > 0
        ? Math.round((mainline.reduce((s, c) => s + c.v, 0) / mainline.length) * 3.6)
        : 0;

    // Normalizar stops a escala interpretable por tramo activo
    const stopsPerMin = Math.round(((this.stopEvents.length / windowSec) * 60) / 3.5);
    const cutInsPerMin = Math.round(((this.cutInEvents.length / windowSec) * 60) / 2.2);

    // Longitud de cola alrededor del enlace enfocado
    const focusPk = this.focusEnlace ? this.focusEnlace.salida_pk_m : 4580;
    const slowNearFocus = mainline.filter(
      (v) => v.v * 3.6 < 28 && v.x > focusPk - 1100 && v.x < focusPk + 350
    );
    let queueMeters = 0;
    if (slowNearFocus.length > 0) {
      const minX = Math.min(...slowNearFocus.map((c) => c.x));
      const maxX = Math.max(...slowNearFocus.map((c) => c.x));
      queueMeters = Math.round(Math.max(25, maxX - minX));
    }

    const fuelPerKm = this.distAcc > 10 ? (this.fuelAcc / this.distAcc) * 100 : 1.0;
    const fuelRelativePct = clamp(Math.round((fuelPerKm / 1.55) * 100), 90, 175);
    this.fuelAcc *= 0.72;
    this.distAcc *= 0.72;

    if (this.onMetricsUpdate) {
      this.onMetricsUpdate({
        throughputVehH,
        peopleMovedH,
        capacityDropPct,
        avgSpeedKmh,
        vslKmh: this.currentVslKmh,
        stopsPerMin,
        cutInsPerMin,
        queueMeters,
        fuelRelativePct,
        incidentActive: this.incidentRemainingSec > 0,
        incidentRemainingSec: Math.ceil(this.incidentRemainingSec),
        vehicleCount: this.vehicles.length,
      });
    }
  }

  /**
   * Perfil espacial 1:1 a lo largo de los 11.271 metros reales de la Ma-20
   */
  getSpatialSpeedProfile(bins = 72) {
    const sums = new Array(bins).fill(0);
    const counts = new Array(bins).fill(0);
    for (const car of this.vehicles) {
      if (car.state !== 'mainline') continue;
      const idx = clamp(Math.floor((car.x / this.roadLengthM) * bins), 0, bins - 1);
      sums[idx] += car.v * 3.6;
      counts[idx] += 1;
    }
    const profile = new Array(bins);
    let lastValid = this.currentVslKmh * 0.88;
    for (let i = 0; i < bins; i++) {
      if (counts[i] > 0) {
        profile[i] = sums[i] / counts[i];
        lastValid = profile[i];
      } else {
        profile[i] = lastValid;
      }
    }
    return profile;
  }

  /**
   * Estadísticas en tiempo real por cada uno de los 11 enlaces (para colorear cada ramal)
   */
  getJunctionLiveStates() {
    const states = {};
    for (const e of this.enlaces) {
      const nearExit = this.vehicles.filter(
        (c) =>
          (c.state === 'mainline' && c.lane === 2 && Math.abs(c.x - e.salida_pk_m) < 260) ||
          (c.state === 'offramp' && c.rampEnlaceId === e.id)
      );
      const nearEntry = this.vehicles.filter(
        (c) =>
          (c.state === 'onramp' && c.rampEnlaceId === e.id) ||
          (c.state === 'mainline' && c.lane === 2 && Math.abs(c.x - e.entrada_pk_m) < 220)
      );
      const exitSpeed =
        nearExit.length > 0
          ? (nearExit.reduce((s, c) => s + c.v, 0) / nearExit.length) * 3.6
          : 72;
      const entrySpeed =
        nearEntry.length > 0
          ? (nearEntry.reduce((s, c) => s + c.v, 0) / nearEntry.length) * 3.6
          : 70;
      states[e.id] = {
        exitSpeedKmh: Math.round(exitSpeed),
        entrySpeedKmh: Math.round(entrySpeed),
        onRampCount: this.vehicles.filter((c) => c.state === 'onramp' && c.rampEnlaceId === e.id).length,
        offRampCount: this.vehicles.filter((c) => c.state === 'offramp' && c.rampEnlaceId === e.id).length,
      };
    }
    return states;
  }

  /**
   * Instantánea exacta 1:1 de todos los vehículos (troncal + ramales de entrada + ramales de salida)
   */
  getNormalizedVehicles() {
    return this.vehicles.map((car) => ({
      state: car.state,
      t: clamp(car.x / this.roadLengthM, 0, 1),
      lane: car.lane,
      rampEnlaceId: car.rampEnlaceId,
      rampProgress: car.rampProgress,
      speedKmh: car.v * 3.6,
      role: car.cutFlash > 0 ? 'cutter_active' : car.role,
      isHeavy: car.isHeavy,
      braking: car.a < -2.2,
    }));
  }

  getMicroWindowBounds() {
    const center = this.focusEnlace ? this.focusEnlace.salida_pk_m : 4580;
    const startM = clamp(center - 460, 0, this.roadLengthM - MICRO_WINDOW_M);
    return { startM, endM: startM + MICRO_WINDOW_M };
  }

  drawSpaceTimeSlice() {
    const ctx = this.stCtx;
    const w = this.stCanvas.width;
    const h = this.stCanvas.height;
    ctx.drawImage(this.stCanvas, 0, 0, w, h - 2, 0, 2, w, h - 2);

    const { startM, endM } = this.getMicroWindowBounds();
    const bins = 96;
    const binW = w / bins;
    const sums = new Array(bins).fill(0);
    const counts = new Array(bins).fill(0);

    for (const car of this.vehicles) {
      if (car.state !== 'mainline' || car.x < startM || car.x > endM) continue;
      const b = clamp(Math.floor(((car.x - startM) / MICRO_WINDOW_M) * bins), 0, bins - 1);
      sums[b] += car.v * 3.6;
      counts[b] += 1;
    }

    for (let b = 0; b < bins; b++) {
      if (counts[b] === 0) {
        ctx.fillStyle = '#0f1c33';
      } else {
        const avg = sums[b] / counts[b];
        if (avg < 22) ctx.fillStyle = '#ef4444';
        else if (avg < 45) ctx.fillStyle = '#f97316';
        else if (avg < 65) ctx.fillStyle = '#eab308';
        else ctx.fillStyle = '#22c55e';
      }
      ctx.fillRect(b * binW, 0, Math.ceil(binW), 2);
    }

    // Marca vertical del punto de salida enfocado
    if (this.focusEnlace) {
      const exitPx = ((this.focusEnlace.salida_pk_m - startM) / MICRO_WINDOW_M) * w;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.fillRect(exitPx, 0, 1.5, 2);
    }
  }

  renderHighway() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const { startM, endM } = this.getMicroWindowBounds();
    const scaleX = w / MICRO_WINDOW_M;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = this.config.weather === 'lluvia_palma' ? '#0b1629' : '#0d1526';
    ctx.fillRect(0, 0, w, h);

    // 3 carriles reales de la Ma-20
    const laneY = [54, 92, 130];
    const laneH = 36;
    const rampY = 182;

    // Asfalto troncal (3 carriles)
    ctx.fillStyle = this.config.weather === 'lluvia_palma' ? '#17253a' : '#1e293b';
    ctx.fillRect(0, laneY[0] - laneH / 2, w, laneH * 3 + 4);

    // Dibujar salidas y entradas que caigan dentro de la ventana microscópica de 960m
    for (const e of this.enlaces) {
      if (e.salida_pk_m >= startM && e.salida_pk_m <= endM && e.offramp_coords?.length) {
        const sx = (e.salida_pk_m - startM) * scaleX;
        // Ramal de salida divergiendo hacia abajo
        ctx.beginPath();
        ctx.moveTo(sx - 55, laneY[2] + 16);
        ctx.lineTo(sx + 10, laneY[2] + 16);
        ctx.lineTo(sx + 115, rampY + 14);
        ctx.lineTo(sx + 75, rampY + 14);
        ctx.closePath();
        ctx.fillStyle = '#334155';
        ctx.fill();

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 10px system-ui';
        ctx.fillText(`↗ ${e.corto} (pk ${(e.salida_pk_m / 1000).toFixed(2)})`, sx - 25, rampY + 28);
      }

      if (e.entrada_pk_m >= startM && e.entrada_pk_m <= endM && e.onramp_coords?.length) {
        const ex = (e.entrada_pk_m - startM) * scaleX;
        // Ramal de entrada convergiendo hacia arriba
        ctx.beginPath();
        ctx.moveTo(ex - 130, rampY + 14);
        ctx.lineTo(ex - 95, rampY + 14);
        ctx.lineTo(ex + 20, laneY[2] + 16);
        ctx.lineTo(ex - 35, laneY[2] + 16);
        ctx.closePath();
        ctx.fillStyle = '#243247';
        ctx.fill();

        if (this.config.zipperMerge) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
          ctx.fillRect(ex - 60, laneY[2] - 18, 95, 42);
        }
        if (this.config.rampMetering) {
          ctx.beginPath();
          ctx.arc(ex - 78, rampY + 4, 5, 0, Math.PI * 2);
          ctx.fillStyle = e.rampGreen ? '#22c55e' : '#ef4444';
          ctx.fill();
        }
      }
    }

    // Marcas viales de los 3 carriles
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 12]);
    for (let k = 0; k < 2; k++) {
      const yMid = (laneY[k] + laneY[k + 1]) / 2;
      ctx.beginPath();
      ctx.moveTo(0, yMid);
      ctx.lineTo(w, yMid);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Pórtico VSL + cabecera del tramo
    ctx.fillStyle = this.config.vslEnabled ? '#082f49' : '#1e293b';
    ctx.fillRect(14, 8, 86, 20);
    ctx.strokeStyle = this.config.vslEnabled ? '#22d3ee' : '#475569';
    ctx.strokeRect(14, 8, 86, 20);
    ctx.fillStyle = this.config.vslEnabled ? '#22d3ee' : '#94a3b8';
    ctx.font = 'bold 10px system-ui';
    ctx.fillText(
      this.config.vslEnabled ? `VSL ${this.currentVslKmh} km/h` : `LÍMITE ${this.currentVslKmh}`,
      20,
      21
    );

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px system-ui';
    ctx.fillText(
      `Tramo Ma-20: pk ${(startM / 1000).toFixed(2)} km → ${(endM / 1000).toFixed(2)} km · Enfocado en ${this.focusEnlace?.nombre || ''}`,
      112,
      22
    );

    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '10px system-ui';
    ctx.fillText('Carril Izq.', 8, laneY[0] - 6);
    ctx.fillText('Carril Centro', 8, laneY[1] - 6);
    ctx.fillText('Carril Der. (Salidas)', 8, laneY[2] - 6);

    // Alcance leve si cae en ventana
    if (this.incidentRemainingSec > 0 && this.incidentX >= startM && this.incidentX <= endM) {
      const ix = (this.incidentX - startM) * scaleX;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.fillRect(ix - 20, laneY[2] - 14, 40, 28);
      ctx.strokeStyle = '#ef4444';
      ctx.strokeRect(ix - 20, laneY[2] - 14, 40, 28);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 10px system-ui';
      ctx.fillText(`🚨 ALCANCE (${Math.ceil(this.incidentRemainingSec)}s)`, ix - 36, laneY[2] - 18);
    }

    // Dibujar vehículos en la ventana microscópica
    for (const car of this.vehicles) {
      if (car.state !== 'mainline' || car.x < startM || car.x > endM) continue;
      const px = (car.x - startM) * scaleX;
      const clampedLane = clamp(car.visualLane, 0, 2.5);
      const py = laneY[0] + clampedLane * (laneY[1] - laneY[0]);

      const speedKmh = car.v * 3.6;
      const drawRole = car.cutFlash > 0 ? 'cutter_active' : car.role;
      const color = speedToColor(speedKmh, drawRole, car.isHeavy);
      const carW = car.isHeavy ? 20 : 12;
      const carH = car.isHeavy ? 9.5 : 7;

      if (car.role === 'pacemaker') {
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.fill();
      }
      if (car.cutFlash > 0) {
        ctx.beginPath();
        ctx.arc(px, py, 12, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.fillStyle = color;
      ctx.fillRect(px - carW / 2, py - carH / 2, carW, carH);

      if (car.a < -2.2) {
        ctx.fillStyle = '#ff2a2a';
        ctx.fillRect(px - carW / 2 - 2, py - carH / 2, 2.5, carH);
      }
    }
  }
}
