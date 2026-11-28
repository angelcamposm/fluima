/**
 * Motor microscópico de física del tráfico para la Vía de Cintura (Ma-20)
 * Incluye:
 * - Modelo IDM con asimetría frenado/aceleración y tiempo de reacción humano (Sugiyama 2008)
 * - Capacity Drop por maniobras de "colarse" y cambios tardíos
 * - Estacionalidad Mallorca (invierno residente vs verano turístico / coches de alquiler)
 * - Meteorología (asfalto seco vs lluvia en Palma)
 * - Vehículos pesados / reparto (Son Castelló / Puerto — aceleración lenta y mayor longitud)
 * - Ocupación media por vehículo (carpooling / VAO → Personas/hora y demanda real)
 * - Incidente / alcance leve temporal en carril
 * - Intervenciones: Amortiguadores 5%–10% (Stern et al. 2018), Zipper Merge, VSL y Ramp Metering.
 */

const ROAD_LENGTH = 900; // metros
const RAMP_START = 90;
const RAMP_METER_X = 205;
const MERGE_ZONE_START = 285;
const MERGE_END = 385;
const INCIDENT_X = 545;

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
  if (isHeavy && speedKmh >= 48) return '#60a5fa';
  if (speedKmh < 22) return '#ef4444';
  if (speedKmh < 52) return '#f59e0b';
  return '#22c55e';
}

export class Ma20TrafficSimulator {
  constructor(highwayCanvas, spaceTimeCanvas, onMetricsUpdate) {
    this.canvas = highwayCanvas;
    this.ctx = highwayCanvas.getContext('2d');
    this.stCanvas = spaceTimeCanvas;
    this.stCtx = spaceTimeCanvas.getContext('2d');
    this.onMetricsUpdate = onMetricsUpdate;

    this.config = {
      scenarioName: 'PN-01 · Enlace Ma-19 Aeropuerto → Ma-20',
      demandPct: 85,
      cutterPct: 45,
      pacemakerPct: 0,
      heavyPct: 12,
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
    this.spawnAcc = [0, 0, 0];
    this.rampLightGreen = true;
    this.rampLightTimer = 0;
    this.currentVslKmh = 100;
    this.incidentRemainingSec = 0;

    // Métricas en ventana deslizante
    this.exitTimestamps = [];
    this.stopEvents = [];
    this.cutInEvents = [];
    this.fuelAcc = 0;
    this.distAcc = 0;
    this.metricsTimer = 0;
    this.stTimer = 0;
    this.lastFrameTs = null;
    this.rafId = null;

    this.clearSpaceTime();
    this.seedInitialTraffic();
  }

  setConfig(partial) {
    Object.assign(this.config, partial);
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  triggerMinorIncident(durationSec = 16) {
    this.incidentRemainingSec = durationSec;
  }

  reset() {
    this.vehicles = [];
    this.simTime = 0;
    this.exitTimestamps = [];
    this.stopEvents = [];
    this.cutInEvents = [];
    this.incidentRemainingSec = 0;
    this.fuelAcc = 0;
    this.distAcc = 0;
    this.clearSpaceTime();
    this.seedInitialTraffic();
  }

  clearSpaceTime() {
    const ctx = this.stCtx;
    ctx.fillStyle = '#0c1322';
    ctx.fillRect(0, 0, this.stCanvas.width, this.stCanvas.height);
  }

  seedInitialTraffic() {
    for (let lane = 0; lane < 2; lane++) {
      for (let x = 40; x < ROAD_LENGTH - 30; x += 48 + Math.random() * 24) {
        this.spawnVehicle(lane, x, 21 + Math.random() * 4);
      }
    }
    for (let x = RAMP_START + 15; x < MERGE_END - 40; x += 38) {
      this.spawnVehicle(2, x, 15);
    }
  }

  pickArchetype(lane) {
    const season = SEASON_PARAMS[this.config.season] || SEASON_PARAMS.invierno_residente;
    const isHeavy = lane !== 0 && Math.random() * 100 < this.config.heavyPct;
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

  spawnVehicle(lane, x, initialV) {
    const { role, isHeavy } = this.pickArchetype(lane);
    const weather = WEATHER_PARAMS[this.config.weather] || WEATHER_PARAMS.seco;
    const reactionRatio = clamp(this.config.reactionSec / 1.2, 0.72, 1.45);

    const baseDesV =
      (isHeavy ? 21.5 : lane === 0 ? 27.8 : lane === 1 ? 25.0 : 21.5) *
      weather.speedMult;

    const vDes =
      role === 'cutter'
        ? baseDesV * 1.12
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

    this.vehicles.push({
      id: this.nextId++,
      lane,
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
        ? 2.1
        : 1.35,
      bComf: isHeavy ? 1.5 : role === 'pacemaker' ? 1.45 : 2.3,
      T: baseT * weather.headwayMult * (role === 'pacemaker' ? 1.0 : reactionRatio),
      s0: isHeavy ? 4.2 : role === 'pacemaker' ? 4.5 : 2.2,
      cutFlash: 0,
      wasStopped: false,
      jitterPhase: Math.random() * Math.PI * 2,
    });
  }

  injectAggressiveCutIn() {
    const lane1Cars = this.vehicles
      .filter((c) => c.lane === 1 && c.x > 290 && c.x < 560)
      .sort((a, b) => a.x - b.x);

    let insertX = 370;
    let insertV = 11;
    if (lane1Cars.length >= 2) {
      const target = lane1Cars[Math.floor(lane1Cars.length / 2)];
      insertX = target.x + 8.5;
      insertV = Math.max(5.5, target.v * 0.52);
      target.v = Math.max(2, target.v * 0.42);
      target.a = -5.6;
    }

    this.cutInEvents.push(this.simTime);
    this.vehicles.push({
      id: this.nextId++,
      lane: 1,
      visualLane: 1.85,
      x: insertX,
      v: insertV,
      a: -1.5,
      role: 'cutter',
      isHeavy: false,
      length: 4.6,
      vDes: 29,
      aMax: 2.2,
      bComf: 2.5,
      T: 0.8,
      s0: 2.0,
      cutFlash: 3.0,
      wasStopped: false,
      jitterPhase: 0,
    });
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
        if (this.stTimer >= 0.14) {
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

  getLaneVehicles(lane) {
    return this.vehicles
      .filter((v) => v.lane === lane)
      .sort((a, b) => a.x - b.x);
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

  stepPhysics(dt) {
    this.simTime += dt;
    if (this.incidentRemainingSec > 0) {
      this.incidentRemainingSec = Math.max(0, this.incidentRemainingSec - dt);
    }

    const season = SEASON_PARAMS[this.config.season] || SEASON_PARAMS.invierno_residente;
    const weather = WEATHER_PARAMS[this.config.weather] || WEATHER_PARAMS.seco;
    const reactionRatio = clamp(this.config.reactionSec / 1.2, 0.72, 1.45);

    // 1. Densidad en la zona de conflicto (para VSL y Ramp Metering)
    const mergeCars = this.vehicles.filter(
      (v) => v.lane < 2 && v.x > 160 && v.x < 480
    );
    const mergeAvgSpeedKmh =
      mergeCars.length > 0
        ? (mergeCars.reduce((s, c) => s + c.v, 0) / mergeCars.length) * 3.6
        : 90;

    const maxRoadSpeed = Math.round(100 * weather.speedMult);
    if (this.config.vslEnabled) {
      if (this.incidentRemainingSec > 0 || mergeCars.length > 15 || mergeAvgSpeedKmh < 58) {
        this.currentVslKmh = Math.round(62 * weather.speedMult);
      } else if (mergeCars.length > 10 || mergeAvgSpeedKmh < 75) {
        this.currentVslKmh = Math.round(74 * weather.speedMult);
      } else {
        this.currentVslKmh = Math.round(85 * weather.speedMult);
      }
    } else {
      this.currentVslKmh = maxRoadSpeed;
    }

    // Ramp metering
    if (this.config.rampMetering) {
      this.rampLightTimer += dt;
      const cycle = mergeCars.length > 13 ? 2.55 : 1.9;
      const greenWindow = 0.72;
      if (this.rampLightTimer >= cycle) this.rampLightTimer = 0;
      this.rampLightGreen = this.rampLightTimer < greenWindow;
    } else {
      this.rampLightGreen = true;
    }

    // 2. Spawn de nuevos vehículos ajustado por demanda, estacionalidad y ocupación (carpooling!)
    // Mover las mismas personas con mayor ocupación reduce directamente los vehículos entrantes
    const occupancyRelief = clamp(1.18 / Math.max(this.config.occupancy, 1.0), 0.62, 1.08);
    const demandFactor =
      (this.config.demandPct / 100) * season.demandMult * occupancyRelief;

    const rates = [
      0.43 * demandFactor,
      0.45 * demandFactor,
      0.34 * demandFactor,
    ];

    for (let lane = 0; lane < 3; lane++) {
      this.spawnAcc[lane] += rates[lane] * dt;
      if (this.spawnAcc[lane] >= 1) {
        const spawnX = lane === 2 ? RAMP_START : 0;
        const laneCars = this.getLaneVehicles(lane);
        const first = laneCars[0];
        const minGap = lane === 2 ? 13 : 17;
        if (!first || first.x - spawnX > minGap) {
          const initV =
            lane === 2
              ? 14
              : Math.min(23, this.currentVslKmh / 3.6);
          this.spawnVehicle(lane, spawnX, initV);
          this.spawnAcc[lane] -= 1;
        } else {
          this.spawnAcc[lane] = Math.min(this.spawnAcc[lane], 1.2);
        }
      }
    }

    // 3. Organizar coches por carril
    const byLane = [
      this.getLaneVehicles(0),
      this.getLaneVehicles(1),
      this.getLaneVehicles(2),
    ];

    const vLimitMs = this.currentVslKmh / 3.6;

    // 4. Aceleraciones IDM + Pacemaker + Incidente + Turistas desorientados
    for (let lane = 0; lane < 3; lane++) {
      const list = byLane[lane];
      for (let i = 0; i < list.length; i++) {
        const car = list[i];
        const leader = i < list.length - 1 ? list[i + 1] : null;
        let gap = leader ? leader.x - car.x - leader.length : null;
        let deltaV = leader ? car.v - leader.v : 0;

        // Obstáculo por alcance leve en carril 1 (x = INCIDENT_X)
        if (
          this.incidentRemainingSec > 0 &&
          lane === 1 &&
          car.x < INCIDENT_X &&
          INCIDENT_X - car.x < 120
        ) {
          const incGap = Math.max(0.5, INCIDENT_X - car.x - 6);
          if (gap === null || incGap < gap) {
            gap = incGap;
            deltaV = car.v;
          }
        }

        // En rampa: semáforo Ramp Metering y final del carril
        if (lane === 2) {
          if (
            this.config.rampMetering &&
            !this.rampLightGreen &&
            car.x < RAMP_METER_X &&
            RAMP_METER_X - car.x < 45
          ) {
            const stopGap = Math.max(0.5, RAMP_METER_X - car.x - 2.5);
            if (gap === null || stopGap < gap) {
              gap = stopGap;
              deltaV = car.v;
            }
          }
          const endGap = Math.max(0.5, MERGE_END - car.x - 2);
          if (gap === null || endGap < gap) {
            gap = endGap;
            deltaV = car.v;
          }
        }

        // Zipper Merge cooperativo 1-a-1 en carril 1
        if (
          lane === 1 &&
          this.config.zipperMerge &&
          car.x > MERGE_ZONE_START - 20 &&
          car.x < MERGE_END - 10
        ) {
          const mergingPeer = byLane[2].find(
            (r) => r.x > car.x + 1 && r.x < car.x + 26
          );
          if (mergingPeer) {
            const coopGap = Math.max(2, mergingPeer.x - car.x - mergingPeer.length);
            if (gap === null || coopGap < gap) {
              gap = coopGap;
              deltaV = car.v - mergingPeer.v;
            }
          }
        }

        const localLimit =
          this.config.vslEnabled && car.x < 520 ? vLimitMs : maxRoadSpeed / 3.6;

        let acc = this.computeIdmAcc(car, gap, deltaV, localLimit);

        // Amortiguadores FluiMa (Stern et al. 2018 — FollowerStopper)
        if (car.role === 'pacemaker' && lane < 2) {
          const aheadSlice = list.slice(i + 1, i + 6);
          if (aheadSlice.length > 0) {
            const downstreamV =
              aheadSlice.reduce((s, c) => s + c.v, 0) / aheadSlice.length;
            if (downstreamV < car.v - 2.0) {
              const targetSmoothV = Math.max(downstreamV * 1.05, 11);
              const smoothAcc = clamp((targetSmoothV - car.v) * 0.55, -1.5, 0.8);
              if (gap === null || gap > 14) {
                acc = Math.min(acc, smoothAcc);
              }
            }
          }
        }

        // Turistas / coches de alquiler que dudan cerca del enlace (x ∈ [300..440])
        if (car.role === 'tourist' && lane < 2 && car.x > 300 && car.x < 440) {
          if (car.v > 14 && Math.sin(this.simTime * 2.5 + car.jitterPhase) > 0.72) {
            acc -= 1.85;
          }
        }

        // Imperfección humana y sobrerreacción amplificada por lluvia o distracción
        if (car.role !== 'pacemaker' && lane < 2 && gap !== null && gap < 32) {
          const waveNoise =
            Math.sin(this.simTime * 1.9 + car.jitterPhase) * 0.35 * reactionRatio;
          if (leader && leader.a < -1.5 && gap < 24) {
            const overbrake =
              (car.role === 'cutter' ? 1.5 : 1.12) *
              weather.brakePenalty *
              reactionRatio;
            acc -= overbrake;
          } else {
            acc += waveNoise;
          }
        }

        car.a = clamp(acc, -6.5, car.aMax);
      }
    }

    // 5. Incorporación (Lane 2 → Lane 1) y cambios de carril (Lane 1 → Lane 0)
    const lane1 = byLane[1];
    const lane0 = byLane[0];

    for (const car of byLane[2]) {
      const inMergeZone = this.config.zipperMerge
        ? car.x >= MERGE_ZONE_START + 24
        : car.x >= MERGE_ZONE_START - 15;

      if (!inMergeZone) continue;

      const { back, front } = this.findNeighbors(lane1, car.x);
      const backGap = back ? car.x - back.x - car.length : 999;
      const frontGap = front ? front.x - car.x - front.length : 999;

      const isAggressive =
        (car.role === 'cutter' || car.role === 'tourist') && !this.config.zipperMerge;
      const neededBack = isAggressive ? 4.8 : this.config.zipperMerge ? 7.5 : 10.5;
      const neededFront = isAggressive ? 4.5 : 7.0;

      const forcedLateCut =
        !this.config.zipperMerge && car.x > MERGE_END - 22 && backGap > 3.2 && frontGap > 3.2;

      if ((backGap > neededBack && frontGap > neededFront) || forcedLateCut) {
        car.lane = 1;
        if (back && backGap < 12 && !this.config.zipperMerge) {
          car.cutFlash = 2.0;
          this.cutInEvents.push(this.simTime);
          if (back.role !== 'pacemaker') {
            back.v = Math.max(1.5, back.v * (0.58 / weather.brakePenalty));
            back.a = -5.4;
          } else {
            back.v = Math.max(4, back.v * 0.84);
            back.a = -2.0;
          }
        }
      }
    }

    // Cambios de carril Lane 1 → Lane 0 (por incidente activo o por "listillos" que se cuelan)
    for (const car of lane1) {
      const avoidingIncident =
        this.incidentRemainingSec > 0 && car.x > INCIDENT_X - 110 && car.x < INCIDENT_X - 8;
      const aggressiveWeave =
        (car.role === 'cutter' || car.role === 'tourist') &&
        !this.config.zipperMerge &&
        car.x > 160 &&
        car.x < 680 &&
        car.v < 16 &&
        Math.random() < 0.045;

      if (avoidingIncident || aggressiveWeave) {
        const { back, front } = this.findNeighbors(lane0, car.x);
        const backGap = back ? car.x - back.x - car.length : 999;
        const frontGap = front ? front.x - car.x - front.length : 999;
        if (backGap > 6.5 && frontGap > 7.5) {
          car.lane = 0;
          if (!avoidingIncident) {
            car.cutFlash = 1.8;
            this.cutInEvents.push(this.simTime);
          }
          if (back && backGap < 15 && back.role !== 'pacemaker') {
            back.v = Math.max(2, back.v * 0.65);
            back.a = -4.6;
          }
        }
      }
    }

    // 6. Integración y métricas físicas
    const remaining = [];
    for (const car of this.vehicles) {
      car.v = clamp(car.v + car.a * dt, 0, 34);
      const dx = car.v * dt;
      car.x += dx;
      car.visualLane += (car.lane - car.visualLane) * Math.min(1, dt * 8);
      if (car.cutFlash > 0) car.cutFlash = Math.max(0, car.cutFlash - dt);

      const heavyMult = car.isHeavy ? 2.1 : 1.0;
      const tractiveWork = Math.max(0, car.a) * car.v * dt * heavyMult;
      const idlePenalty = (car.v < 6 ? 1.8 * dt : 0.25 * dt) * heavyMult;
      this.fuelAcc += tractiveWork * 0.14 + idlePenalty;
      this.distAcc += Math.max(0.05, dx);

      if (car.lane < 2) {
        if (car.v < 4.5 && !car.wasStopped) {
          car.wasStopped = true;
          this.stopEvents.push(this.simTime);
        } else if (car.v > 8.5) {
          car.wasStopped = false;
        }
      }

      if (car.x >= ROAD_LENGTH) {
        this.exitTimestamps.push(this.simTime);
      } else {
        remaining.push(car);
      }
    }
    this.vehicles = remaining;

    const cutoff = this.simTime - 18;
    while (this.exitTimestamps.length && this.exitTimestamps[0] < cutoff) {
      this.exitTimestamps.shift();
    }
    while (this.stopEvents.length && this.stopEvents[0] < cutoff) {
      this.stopEvents.shift();
    }
    while (this.cutInEvents.length && this.cutInEvents[0] < cutoff) {
      this.cutInEvents.shift();
    }
  }

  findNeighbors(sortedLane, x) {
    let back = null;
    let front = null;
    for (const c of sortedLane) {
      if (c.x < x) back = c;
      else {
        front = c;
        break;
      }
    }
    return { back, front };
  }

  emitMetrics() {
    const windowSec = Math.max(4, Math.min(18, this.simTime));
    const throughputVehH = Math.round(
      (this.exitTimestamps.length / windowSec) * 3600
    );
    const peopleMovedH = Math.round(throughputVehH * this.config.occupancy);

    const theoreticalMax = 3850;
    const capacityDropPct = clamp(
      Math.round(((theoreticalMax - throughputVehH) / theoreticalMax) * 100),
      0,
      42
    );

    const mainline = this.vehicles.filter((v) => v.lane < 2);
    const avgSpeedKmh =
      mainline.length > 0
        ? Math.round(
            (mainline.reduce((s, c) => s + c.v, 0) / mainline.length) * 3.6
          )
        : 0;

    const stopsPerMin = Math.round((this.stopEvents.length / windowSec) * 60);
    const cutInsPerMin = Math.round((this.cutInEvents.length / windowSec) * 60);

    const slowCars = this.vehicles.filter((v) => v.v * 3.6 < 25 && v.x < 540);
    let queueMeters = 0;
    if (slowCars.length > 0) {
      const minX = Math.min(...slowCars.map((c) => c.x));
      const maxX = Math.max(...slowCars.map((c) => c.x));
      queueMeters = Math.round(Math.max(15, maxX - minX));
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

  getSpatialSpeedProfile(bins = 32) {
    const sums = new Array(bins).fill(0);
    const counts = new Array(bins).fill(0);
    for (const car of this.vehicles) {
      if (car.lane >= 2) continue;
      const idx = clamp(Math.floor((car.x / ROAD_LENGTH) * bins), 0, bins - 1);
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

  getNormalizedVehicles() {
    return this.vehicles.map((car) => ({
      t: clamp(car.x / ROAD_LENGTH, 0, 1),
      rampT:
        car.lane === 2
          ? clamp((car.x - RAMP_START) / (MERGE_END - RAMP_START), 0, 1)
          : null,
      lane: car.lane,
      speedKmh: car.v * 3.6,
      role: car.cutFlash > 0 ? 'cutter_active' : car.role,
      isHeavy: car.isHeavy,
      braking: car.a < -2.2,
    }));
  }

  drawSpaceTimeSlice() {
    const ctx = this.stCtx;
    const w = this.stCanvas.width;
    const h = this.stCanvas.height;
    ctx.drawImage(this.stCanvas, 0, 0, w, h - 2, 0, 2, w, h - 2);

    const bins = 90;
    const binW = w / bins;
    const sums = new Array(bins).fill(0);
    const counts = new Array(bins).fill(0);

    for (const car of this.vehicles) {
      if (car.lane >= 2) continue;
      const b = clamp(Math.floor((car.x / ROAD_LENGTH) * bins), 0, bins - 1);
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

    const mergePx = (360 / ROAD_LENGTH) * w;
    ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
    ctx.fillRect(mergePx, 0, 1, 2);
  }

  renderHighway() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scaleX = w / ROAD_LENGTH;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = this.config.weather === 'lluvia_palma' ? '#0b1629' : '#0d1526';
    ctx.fillRect(0, 0, w, h);

    const lane0Y = 66;
    const lane1Y = 112;
    const rampY = 166;
    const laneH = 42;

    // Asfalto troncal
    ctx.fillStyle = this.config.weather === 'lluvia_palma' ? '#17253a' : '#1e293b';
    ctx.fillRect(0, lane0Y - laneH / 2, w, laneH * 2 + 6);

    // Rampa de incorporación
    ctx.beginPath();
    ctx.moveTo(RAMP_START * scaleX, rampY + 18);
    ctx.lineTo(MERGE_ZONE_START * scaleX, rampY + 18);
    ctx.lineTo(MERGE_END * scaleX, lane1Y + laneH / 2 + 2);
    ctx.lineTo(MERGE_END * scaleX, lane1Y + laneH / 2 - 4);
    ctx.lineTo(RAMP_START * scaleX, rampY - 18);
    ctx.closePath();
    ctx.fillStyle = '#243247';
    ctx.fill();

    // Zona Zipper Merge
    if (this.config.zipperMerge) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.fillRect(
        MERGE_ZONE_START * scaleX,
        lane1Y - laneH / 2,
        (MERGE_END - MERGE_ZONE_START) * scaleX,
        laneH + 34
      );
      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText('CREMALLERA 1-A-1 ACTIVA', MERGE_ZONE_START * scaleX + 6, lane0Y - 26);
    }

    // Marcas viales
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 14]);
    ctx.beginPath();
    ctx.moveTo(0, (lane0Y + lane1Y) / 2);
    ctx.lineTo(w, (lane0Y + lane1Y) / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pórtico VSL
    const vslX = 180 * scaleX;
    ctx.strokeStyle = this.config.vslEnabled ? '#22d3ee' : '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(vslX, 30);
    ctx.lineTo(vslX, lane1Y + 24);
    ctx.stroke();

    ctx.fillStyle = this.config.vslEnabled ? '#082f49' : '#1e293b';
    ctx.fillRect(vslX - 38, 8, 76, 22);
    ctx.strokeRect(vslX - 38, 8, 76, 22);
    ctx.fillStyle = this.config.vslEnabled ? '#22d3ee' : '#94a3b8';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.config.vslEnabled ? `VSL ${this.currentVslKmh}` : `FIJO ${this.currentVslKmh}`,
      vslX,
      23
    );
    ctx.textAlign = 'left';

    // Alcance leve activo
    if (this.incidentRemainingSec > 0) {
      const ix = INCIDENT_X * scaleX;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.fillRect(ix - 22, lane1Y - 16, 44, 32);
      ctx.strokeStyle = '#ef4444';
      ctx.strokeRect(ix - 22, lane1Y - 16, 44, 32);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 10px system-ui';
      ctx.fillText(`🚨 ALCANCE (${Math.ceil(this.incidentRemainingSec)}s)`, ix - 36, lane1Y - 22);
    }

    // Semáforo Ramp Metering
    if (this.config.rampMetering) {
      const rmX = RAMP_METER_X * scaleX;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(rmX - 9, rampY + 20, 18, 30);
      ctx.strokeStyle = '#64748b';
      ctx.strokeRect(rmX - 9, rampY + 20, 18, 30);
      ctx.beginPath();
      ctx.arc(rmX, rampY + 29, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = this.rampLightGreen ? '#334155' : '#ef4444';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rmX, rampY + 41, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = this.rampLightGreen ? '#22c55e' : '#334155';
      ctx.fill();
    }

    // Dibujar vehículos
    for (const car of this.vehicles) {
      const px = car.x * scaleX;
      let py;
      if (car.visualLane <= 1) {
        py = lane0Y + car.visualLane * (lane1Y - lane0Y);
      } else {
        const rampProgress = clamp(
          (car.x - MERGE_ZONE_START) / (MERGE_END - MERGE_ZONE_START),
          0,
          1
        );
        const targetRampY = rampY - rampProgress * (rampY - lane1Y);
        py = lane1Y + (car.visualLane - 1) * (targetRampY - lane1Y);
      }

      const speedKmh = car.v * 3.6;
      const drawRole = car.cutFlash > 0 ? 'cutter_active' : car.role;
      const color = speedToColor(speedKmh, drawRole, car.isHeavy);
      const carW = car.isHeavy ? 22 : 13;
      const carH = car.isHeavy ? 10 : 7.5;

      if (car.role === 'pacemaker') {
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.fill();
      }
      if (car.cutFlash > 0) {
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.fillStyle = color;
      ctx.fillRect(px - carW / 2, py - carH / 2, carW, carH);

      if (car.a < -2.2) {
        ctx.fillStyle = '#ff2a2a';
        ctx.fillRect(px - carW / 2 - 2, py - carH / 2, 3, carH);
      }
    }
  }
}
