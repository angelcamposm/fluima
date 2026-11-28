# FluiMa — Fluidez Cívica e Inteligente para las Autovías de Mallorca

> **Entrega oficial · Promptatón Antigravity (Mallorca)**  
> 🚀 **Demo interactiva en vivo:** [https://angelcamposm.github.io/fluima/](https://angelcamposm.github.io/fluima/)

![FluiMa — Mapa Vivo y Simulador 1:1 de la Ma-20 en Palma de Mallorca](./docs/screenshot-ma20.png)

---

## 1. Qué es, en una línea

**FluiMa** es un laboratorio interactivo de física del tráfico sobre el mapa real de Palma, combinado con un copiloto cívico («Red del 5%») y un panel de decisión para el Consell, que demuestra cómo eliminar los atascos fantasma de la Vía de Cintura (`Ma-20`) recuperando la capacidad que destruimos al colarnos.

---

## 2. A quién ayudas

A **Marta, residente de 34 años en Marratxí/Inca que entra cada mañana laborable a Palma por la `Ma-13` y la Vía de Cintura (`Ma-20`) hacia el Polígono de Son Castelló o el entorno de Ocimax / Son Espases** —y, con ella, a los cientos de miles de residentes que generan el **81% de los desplazamientos intermunicipales diarios** en Mallorca.

---

## 3. Qué problema tiene, en una frase

Pierde más de **63 horas al año** atrapada en retenciones crónicas de arranque y parada en la `Ma-20` (140.000–180.000 veh/día) que no se deben solo al volumen de coches, sino a maniobras incívicas en incorporaciones y salidas (colarse en el último metro en `Ma-19`, `Ma-13`, `Ctra. de Sóller` u `Ocimax`) que disparan ondas *stop-and-go* hacia atrás a ~23 km/h y destruyen entre un **10% y un 20% de la capacidad real de la autovía**.

---

## 4. Qué has construido y cómo se usa

Un **prototipo web interactivo 100% funcional** (HTML5 + ES Modules + Leaflet/Esri + soporte opcional para Google Maps `TrafficLayer`) alimentado en vivo por **8 datasets locales auditables** en [`/datasets/`](./datasets/README.md), estructurado en **3 módulos**:

1. **Mapa Vivo & Simulador de Corredor Real (`Ma-20`, 11,27 km · 3 carriles · 11 salidas/entradas reales):**
   - Simula en escala 1:1 más de 200 vehículos simultáneos sobre la geometría GPS real de la `Ma-20` (72 segmentos coloreados estilo *Google Maps Traffic*) y los ramales curvos reales de sus **11 enlaces** (`Enlace Ma-19 Aeropuerto`, `Salida 1 Manacor`, `Salida 3A C/ Aragó`, `Salida 3B Ma-13 Inca`, `Salida 5A Ctra. de Sóller / Son Castelló`, `Salida 5B Ocimax / General Riera`, `Salida 6 Hospital Son Espases`, `Salida 7 Puigpunyent / Son Rapinya`, `Salida 8 Son Moix / La Vileta`, `Salida 9 Gènova` y `Salida 11 Cala Major / Ma-1 Andratx`).
   - **Cómo se usa:** pulsa los presets comparativos de un clic —**`🔴 Caos Actual (08:00)`**, **`🌧️ Verano + Lluvia`**, **`🟡 Solo Civismo (0 €)`** y **`🟢 Integral FluiMa`**—, haz clic en cualquier salida del mapa (p. ej. `S-5B Ocimax` o `S-5A Ctra. Sóller`), inyecta eventos en directo (**`⚡ Provocar "colarse"`** o **`🚨 Alcance leve`**), ajusta variables reales de Mallorca (estacionalidad/coches de alquiler, lluvia en Palma, vehículos pesados, tiempo de reacción/móvil, *carpooling*, % de amortiguadores, *Efecto Cremallera*, VSL y *Ramp Metering*) y despliega la **Micro-Vista Técnica** para observar los 3 carriles y el **Diagrama Espacio-Tiempo** de ondas de choque.
2. **Copiloto Cívico «Red del 5%» (Innovación social sin multas):**
   - Basado en el hallazgo experimental de **Stern et al. (2018)**: basta con que entre un **5% y un 10%** de los vehículos (arrancando con flotas tractoras **TIB / EMT / Taxi / reparto** + voluntarios residentes) practiquen conducción amortiguadora (*Jam-Absorption*) para disipar las ondas de todo el corredor.
   - **Cómo se usa:** alterna en el HUD interactivo entre **`🛡 Modo Amortiguador`**, **`🔀 Cremallera 1-a-1`** y **`⚡ Conducción Impaciente`** para ver el efecto multiplicador detrás de tu coche y mueve el slider de adopción (1%–15%) para estimar el impacto en la `Ma-20`.
3. **Diagnóstico Consell de Mallorca & Calculadora de Políticas:**
   - Visualiza en tiempo real los datos de motorización (900–980 veh/1.000 hab.), capacidad de carga insular (techo 834k–863k vs >950k en agosto), IMD de las 6 autovías y los 7 puntos negros críticos con botón directo **`Simular enlace`**, además de una calculadora de impacto anual sobre las **63 h/año** de TomTom 2025.

---

## 5. Qué mejora (con cifras y ejemplos respaldados por estudios)

Sin construir un solo metro de asfalto adicional en una isla con límites territoriales estrictos:

- **Tiempo recuperado:** pasar de conducción caótica a combinar **Efecto Cremallera (1-a-1)** + **VSL dinámico** + **5%–10% de amortiguadores** + **dosificación de accesos** reduce los retrasos en hora punta entre un **30% y un 45%** → entre **20 y 28 horas ganadas al año** por residente (sobre las 63 h/año de TomTom 2025), es decir, **~5 a 10 minutos menos por trayecto** diario en la `Ma-20`.
- **Capacidad viaria y longitud de colas:** recupera entre un **10% y un 20% de caudal efectivo** perdido por *capacity drop* (equivalente a un carril virtual en hora punta) y acorta entre un **40% y un 50%** la longitud física de las colas en incorporaciones (estudios MnDOT/NCDOT), evitando que la cola de `Ocimax` o `Ctra. de Sóller` bloquee salidas previas.
- **Dinero y emisiones (CO₂):** disipar las ondas *stop-and-go* reduce los picos de consumo de combustible y emisiones hasta en un **25%–40%** en tramos congestionados (Stern et al., 2018), ahorrando combustible diario y desgaste mecánico a los residentes (parque móvil balear de **14,3 años** de antigüedad media).
- **Ocupación y comodidad:** elevar la ocupación media de **1,18 a 1,55 personas/coche** (*carpooling* laboral incentivado) retira en torno a un **24% de vehículos** moviendo a las mismas personas/hora, reduciendo además el estrés y los alcances leves por frenazos bruscos.

#### Ejemplo concreto — El trayecto diario de Marta (`Marratxí → Ma-13 → Ma-20 → Son Castelló / Ocimax`)
| Dimensión | Situación actual (Caos 08:00) | Con FluiMa (Civismo 5%–10% + Cremallera + VSL) | Mejora estimada |
|---|---|---|---|
| **Tiempo perdido en hora punta** | ~63 h/año (TomTom 2025) | ~35–43 h/año | **-20 a -28 h/año** (~5–10 min/trayecto) |
| **Capacidad efectiva de la Ma-20** | Pérdida del 15%–20% (*capacity drop*) | Flujo estabilizado | **+10% a +20% caudal** (1 carril virtual sin asfalto) |
| **Cola en Salida 5A Sóller / 5B Ocimax** | Desborda sobre el carril central | Fusión ordenada 1-a-1 | **-40% a -50% longitud física de cola** |
| **Consumo / CO₂ en congestión** | Picos continuos arranque/parada | Velocidad armonizada | **-25% a -40% picos de consumo/CO₂** (Stern et al.) |

---

## 6. Qué es simulado o aún no funciona (transparencia)

### Qué SÍ es real y auditable hoy
- **Datos estructurales de Mallorca / Baleares** compilados en [`/datasets/`](./datasets/README.md): parque móvil y motorización (DGT / IBESTAT / ANFAC), estudio de capacidad de carga e IMD por autovía (Consell de Mallorca), estadísticas de congestión de Palma 2024–2025 (TomTom Traffic Index) y parámetros empíricos de estudios científicos (*Sugiyama 2008*, *Stern et al. 2018*, *Nishi/Nishinari*, *Cassidy/Knoop*, *MnDOT/NCDOT*, *FHWA*).
- **Geometría vial y enlaces reales:** trazado GPS exacto de los **11,27 km de la `Ma-20`**, las 5 radiales (`Ma-19`, `Ma-13`, `Ma-1`, `Ma-15`, `Ma-11`) y los **11 enlaces con sus ramales curvos** extraídos de OpenStreetMap (`motorway_junction` + geometrías OSRM).
- **Motor físico operativo en el navegador:** simulación microscópica real en tiempo real (modelo IDM + cambios de carril MOBIL + propagación de ondas) donde los KPIs (caudal, velocidad, paradas, cola y consumo relativo) se calculan dinámicamente a partir de los vehículos simulados.

### Qué es simulado o aún NO está integrado en producción
- **Sin telemetría de sensores en tiempo real (todavía):** el tráfico que se mueve por la `Ma-20` es una **simulación microscópica en cliente**, no un flujo conectado en vivo a espiras de aforo, cámaras de MobiPalma ni feeds DATEX II del **NAP de la DGT** o **VISICAR** (el catálogo de fuentes oficiales queda mapeado en [`datasets/fuentes_datos_abiertos.json`](./datasets/fuentes_datos_abiertos.json) para fase de producción).
- **Capa de tráfico real de Google Maps opcional:** por defecto la aplicación usa mapas abiertos de Esri ArcGIS (sin API Key). El conector integrado a `google.maps.TrafficLayer` funciona si el usuario introduce su propia **Google Maps JavaScript API Key** en el botón `🔑 Google Maps Traffic Real`, pero no incluye clave embebida en el repositorio.
- **Copiloto «Red del 5%» en modo demo interactiva:** el HUD móvil del módulo 2 es un prototipo demostrador de experiencia de usuario; no accede todavía al GPS/acelerómetro real del teléfono ni está conectado a pasarelas reales de recompensas de **SMAP / MobiPalma / TIB / EMT**.
- **Liga de Civismo por Comarca:** las puntuaciones mostradas en el ranking comarcal del módulo 2 son datos piloto ilustrativos.
- **Unidireccionalidad de la simulación:** el motor microscópico simula el sentido de mayor conflicto matinal (`Aeropuerto Ma-19 → Andratx Ma-1`); el sentido inverso simultáneo queda como siguiente iteración.

---

## 7. Cómo probarlo

### Opción A — Demo online (GitHub Pages)
Una vez activado GitHub Pages en la rama `master` (raíz `/`), la demo funciona directamente sin servidor backend en:
- **Demo en vivo:** `https://angelcamposm.github.io/fluima/` (o `https://angelcamposm.github.io/fluima/app/index.html`)

### Opción B — En local en 10 segundos (Node.js 18+, cero dependencias `npm`)
```bash
git clone https://github.com/angelcamposm/fluima.git
cd fluima
node server.mjs
```
Abre en tu navegador:
```text
http://127.0.0.1:4173/app/index.html
```

### Guion rápido de prueba (1 minuto)
1. En **1. Mapa Vivo & Simulador Ma-20**, pulsa **`🔴 Caos Actual (08:00)`** y observa cómo se congestionan los enlaces (`S-5B Ocimax`, `S-5A Ctra. Sóller`, `S-3B Ma-13 Inca`) y sube el *capacity drop*.
2. Pulsa **`🟡 Solo Civismo (0 €)`** y comprueba cómo un **8% de amortiguadores cian + Efecto Cremallera** disipa las manchas rojas/burdeos sin añadir asfalto.
3. Pulsa **`🌧️ Verano + Lluvia`** o **`🚨 Alcance leve (1 carril)`** y despliega la **🔬 Micro-Vista Técnica** para ver los 3 carriles, los ramales y el Diagrama Espacio-Tiempo.
4. Explora las pestañas **2. Copiloto «Red del 5%»** y **3. Diagnóstico Consell & Datos** (haz clic en **`Simular enlace`** en cualquier punto negro).

---

## Estructura del repositorio y datasets

```text
fluima/
├── index.html                                  # Redirección directa a ./app/index.html (compatible GitHub Pages)
├── server.mjs                                  # Servidor estático local Node.js (sin dependencias)
├── README.md                                   # Ficha oficial del proyecto
├── docs/
│   ├── 01-diseno-solucion.md                   # Arquitectura y propuesta de valor
│   └── 02-pitch-presentacion.md                # Guion de demo en vivo (3 minutos) y Q&A
├── datasets/
│   ├── README.md                               # Diccionario y trazabilidad de los 8 datasets
│   ├── mallorca_macro_movilidad.json           # Motorización, capacidad de carga y TomTom 2024–2025
│   ├── mallorca_autovias_imd.csv               # IMD de Ma-20, Ma-1, Ma-13, Ma-19, Ma-15 y Ma-11
│   ├── ma20_puntos_negros.csv                  # 7 enlaces críticos y patrón de conflicto cívico
│   ├── ma20_geometria_real.geojson             # Geometría vial real (OpenStreetMap) de Palma y radiales
│   ├── ma20_enlaces_salidas_reales.json        # 11 salidas/entradas reales (Ocimax, Sóller, Son Espases...) + ramales curvos
│   ├── estudios_trafico_intervenciones.json    # Parámetros de estudios científicos e ITS
│   ├── mallorca_variables_adicionales.json     # Estacionalidad, lluvia, pesados, ocupación, reacción y pedagogía
│   └── fuentes_datos_abiertos.json             # Catálogo de fuentes oficiales (Consell, VISICAR, IDELMA, DGT NAP)
└── app/
    ├── index.html                              # Interfaz fluid de 3 módulos
    ├── styles.css                              # Estilos del centro de control y capa de aprendizaje
    └── js/
        ├── dataLoader.js                       # Carga en vivo de los 8 datasets JSON/CSV/GeoJSON
        ├── trafficSim.js                       # Motor físico IDM+MOBIL (11,27 km, 3 carriles, 11 enlaces)
        ├── trafficMap.js                       # Mapa interactivo de Palma (Esri/Leaflet + conector Google Maps)
        ├── copilotDemo.js                      # Demo del Copiloto Cívico "Red del 5%"
        ├── dashboard.js                        # Panel del Consell y calculadora anual
        └── main.js                             # Orquestación, presets y análisis pedagógico dinámico
```
