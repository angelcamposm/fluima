# Fase 1 — Diseño de la Solución: **FluiMa** (Fluidez Cívica e Inteligente en Mallorca)

## 1. Diagnóstico y tesis central

Los datos compilados en `datasets/` demuestran tres realidades clave sobre la movilidad en Mallorca:

1. **El problema es estructural y residente (no solo turístico):** el **81%** de los desplazamientos intermunicipales son de residentes, con una tasa de **900–980 vehículos por cada 1.000 habitantes** y **63 horas perdidas al año** en hora punta en Palma (TomTom 2025).
2. **No cabe más asfalto, pero hoy desperdiciamos un 10%–20% del que ya existe:** cuando la Vía de Cintura (`Ma-20`, hasta 180.000 veh/día) se acerca a densidad crítica, las maniobras incívicas (colarse en incorporaciones, cambios bruscos de carril) provocan frenazos asimétricos que disparan ondas *stop-and-go* hacia atrás a **22–24 km/h** y causan un ***capacity drop* del 10%–20%**.
3. **No hace falta reeducar al 100% para ver resultados inmediatos:** el experimento de **Stern et al. (2018)** demostró que basta con un **5%–10% de vehículos amortiguadores** circulando a ritmo constante para disipar las ondas de atasco y reducir consumos/emisiones hasta en un **40%**.

> **Propuesta de valor de FluiMa:** Recuperar el caudal perdido de las autovías de Mallorca combinando **pedagogía visual en tiempo real** (demostrar físicamente por qué colarse empeora el atasco para todos), **activación cívica del "5% amortiguador"** y **soporte a decisiones ITS** para el Consell de Mallorca (VSL dinámico, *Zipper Merge* y *Ramp Metering*).

---

## 2. Arquitectura funcional de la solución (3 módulos)

### Módulo 1 — Simulador Vivo de la Ma-20 ("El Tráfico como Ente Vivo")
- **Objetivo:** Hacer visible lo invisible. Que cualquier ciudadano o responsable público compruebe en 30 segundos cómo un pequeño porcentaje de conductores que se cuelan destruye el flujo de toda una autovía, y cómo el *Efecto Cremallera* + un **5%–10% de conductores amortiguadores** lo estabilizan.
- **Motor físico:** Simulación microscópica multi-carril (modelo *car-following* tipo IDM con tiempo de reacción humano, asimetría frenado/aceleración y zona de fusión/incorporación) calibrada con `datasets/estudios_trafico_intervenciones.json`.
- **Controles interactivos:**
  - Selector de escenario real de Mallorca (`PN-01 Ma-19 Aeropuerto → Ma-20`, `PN-02 Ma-13 Inca → Ma-20`, `PN-04 Son Castelló Ma-11`).
  - Slider de **% de conductores que se cuelan** (comportamiento agresivo en incorporación).
  - Slider de **% de conductores amortiguadores FluiMa** (0% a 20%, destacando el umbral crítico del **5%–10%**).
  - Toggles de intervención: **Efecto Cremallera (*Zipper Merge*)**, **Velocidad Variable (VSL)** y **Dosificación de acceso (*Ramp Metering*)**.
- **KPIs en vivo:** Caudal efectivo (veh/h), *Capacity Drop* (%), velocidad media, número de paradas en seco (*stop-and-go*), longitud de cola y consumo/CO₂ relativo.

### Módulo 2 — Copiloto Cívico "Red del 5%" (Educación Vial y Gamificación)
- **Objetivo:** Convertir al conductor residente (81% del tráfico) de "víctima/competidor" en "amortiguador activo".
- **Mecánica:**
  - **Guía *Jam-Absorption* (sin distracciones):** recomendación de velocidad suave y colchón de seguridad antes de los 7 puntos negros de la Ma-20.
  - **Puntuación de Fluidez Cívica:** mide suavidad de conducción, respeto del 1-a-1 en cremallera y olas absorbidas.
  - **Impacto colectivo visible:** *"Hoy has evitado 14 frenazos en seco detrás de ti en el enlace de Son Castelló"*.
  - **Incentivos locales integrables:** puntos canjeables en aparcamientos disuasorios (SMAP/MobiPalma), bonificaciones TIB/EMT y retos intermunicipales (Raiguer vs. Calvià vs. Llucmajor).

### Módulo 3 — Panel de Diagnóstico y Simulación de Políticas (Consell de Mallorca)
- **Objetivo:** Superar debates binarios (ej. límite fijo 80 vs 100 km/h) con decisiones basadas en datos.
- **Funciones:**
  - **Radiografía insular** cargada desde `datasets/mallorca_macro_movilidad.json` y `datasets/mallorca_autovias_imd.csv`.
  - **Mapa/radar de los 7 puntos negros** de la `Ma-20` desde `datasets/ma20_puntos_negros.csv` con patrón de conflicto e intervención específica.
  - **Calculadora de impacto anual:** estima horas ahorradas sobre las **63 h/año** de TomTom 2025, reducción de colas y ahorro de emisiones al combinar medidas cívicas + ITS.
  - **Hoja de ruta de integración real:** conexión prevista con **DGT NAP (DATEX II)**, **VISICAR** e **IDELMA (WMS/WFS)** según `datasets/fuentes_datos_abiertos.json`.

---

## 3. Arquitectura técnica para el prototipo (Paso 2)

```text
c:\code\prompaton-gdg\
├── datasets/                          # Fuente única de verdad (JSON y CSV validados)
│   ├── mallorca_macro_movilidad.json
│   ├── mallorca_autovias_imd.csv
│   ├── ma20_puntos_negros.csv
│   ├── estudios_trafico_intervenciones.json
│   └── fuentes_datos_abiertos.json
├── docs/
│   └── 01-diseno-solucion.md          # Este documento de arquitectura
└── app/                               # Prototipo web interactivo (HTML5 Canvas + ES Modules)
    ├── index.html
    ├── styles.css
    └── js/
        ├── dataLoader.js              # Carga directa de JSON/CSV desde ../datasets/
        ├── trafficSim.js              # Motor físico de tráfico (IDM, ondas, cremallera, 5%)
        ├── copilotDemo.js             # Simulador interactivo del Copiloto Cívico "Red del 5%"
        └── dashboard.js               # KPIs de Mallorca, puntos negros y calculadora de impacto
```

### Decisiones técnicas para los 75 minutos
- **Cero fricción de build:** HTML5 + CSS moderno + ES Modules nativos (servido localmente desde la raíz del proyecto para cargar directamente `/datasets/*.json` y `/datasets/*.csv` sin duplicar datos).
- **Motor Canvas a 60 FPS:** Visualización clara de 2 carriles troncales + carril de incorporación en la Ma-20, coloreando cada vehículo por velocidad (verde = fluido, ámbar = frenando, rojo = *stop-and-go*) y resaltando en azul cian a los conductores amortiguadores del 5%, para que las **ondas de choque viajando hacia atrás** sean inmediatamente visibles.
