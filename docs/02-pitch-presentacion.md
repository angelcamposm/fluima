# Paso 4 — Guion de Pitch & Demo en Vivo (3 minutos) · **FluiMa**

> **Mensaje fuerza (1 frase):** En Mallorca no cabe más asfalto, pero hoy tiramos a la basura hasta un **20% de la capacidad de la Vía de Cintura** por falta de civismo; con **FluiMa** y solo un **5%–10% de conductores amortiguadores**, podemos disipar los atascos desde dentro.

---

## Estructura del Pitch (180 segundos)

### 0:00 – 0:35 · El gancho y los datos reales de Mallorca
- *"Quien conduce por la Vía de Cintura (`Ma-20`) a las 8 de la mañana sabe que el atasco no espera a agosto. En Baleares rozamos **1 vehículo por habitante** (900–980/1.000), el **81% de los desplazamientos diarios son de residentes** y en 2025 perdimos **63 horas al año** parados en Palma (TomTom) —14 horas más que en 2024."*
- *"El problema no es solo cuántos coches hay (140.000–180.000 al día en la Ma-20): es cómo nos comportamos. El tráfico es un **ente vivo**."*
- *"Cuando alguien se cuela en el enlace del Aeropuerto (`Ma-19`) o de Inca (`Ma-13`), obliga al de detrás a frenar en seco. Frenamos en 1 segundo, pero tardamos 8 en volver a acelerar. Ese gesto crea una **onda stop-and-go que viaja hacia atrás a 23 km/h** y destruye entre un **10% y un 20% de la capacidad real de la autovía** (Capacity Drop)."*

---

### 0:35 – 1:45 · Demo en vivo sobre el Mapa Real de Palma (Módulo 1)
*(Abrir `http://127.0.0.1:4173/app/index.html` en pantalla completa, vista **Mapa Vial** o **Satélite**)*

1. **Escenario 1 — Pulsa `🔴 Caos Actual (08:00)` (20 s):**
   - Señala el trazado real de la **Ma-20** (11,28 km cargados desde OpenStreetMap) y el enlace `PN-01 (Ma-19 Aeropuerto)`:
   - *"Esto es lo que ocurre cada mañana: un 50% intentando colarse tiñe la Ma-20 de rojo y burdeos. Mirad los KPIs: el **capacity drop** supera el 15%, las paradas en seco se disparan y el consumo de CO₂ sube por encima del 130%."*
   - *(Opcional de gran impacto:)* Pulsa **`⚡ Provocar "colarse"`** o **`🌧️ Verano + Lluvia`** para demostrar cómo la lluvia en Palma o los turistas desorientados en agosto multiplican el colapso.
2. **Escenario 2 — Pulsa `🟡 Solo Civismo (0 €)` (25 s):**
   - *"¿Hace falta gastarse millones en otro carril? No. El estudio de **Stern et al. (2018)** demostró que **un solo 5%–10% de vehículos amortiguadores** circulando a ritmo suave disipan la onda de toda la fila."*
   - *"Aquí hemos invertido **cero euros en asfalto**: solo **Efecto Cremallera (1-a-1)** —que acorta las colas un 40%–50%— y un **8% de coches cian amortiguadores**. Mirad cómo la Vía de Cintura recupera el verde, sube el caudal real y caen las emisiones."*
3. **Escenario 3 — Pulsa `🟢 Integral FluiMa` (25 s):**
   - *"Si además combinamos el civismo con **Carpooling** (subir de 1,18 a 1,55 personas/coche —mirad cómo sube el KPI de **Personas movidas/hora**—), **Velocidad Variable (VSL)** en lugar del debate político rígido de 80 vs 100 fijos, y **Ramp Metering** en los accesos, el flujo se estabiliza por completo."*
   - *(Despliega 5 segundos la **Micro-Vista Técnica** para enseñar el Diagrama Espacio-Tiempo donde desaparecen las diagonales rojas).*

---

### 1:45 – 2:25 · Cómo activar el factor humano sin multas (Módulo 2)
*(Cambiar a la pestaña **2. Copiloto "Red del 5%"**)*

- *"¿Cómo conseguimos ese 5%–10% en la vida real? Con dos palancas:"*
  1. **Flotas tractoras desde el día 1:** autobuses **TIB**, **EMT Palma**, taxis y reparto industrial de Son Castelló ya cubren una base del **3%–5%** sin esperar al ciudadano particular.
  2. **Copiloto Cívico sin distracciones:** *(pulsa `🛡 Modo Amortiguador` vs `⚡ Conducción Impaciente`)* guía por voz para dejar colchón (*Jam-Absorption*) y hace visible el **efecto multiplicador**: *"Hoy has evitado que 14 coches detrás de ti se paren a 0 km/h"*, premiándolo con ventajas locales en aparcamientos disuasorios **SMAP/MobiPalma** y ligas comarcales.

---

### 2:25 – 3:00 · Datos auditables y cierre institucional (Módulo 3)
*(Cambiar a la pestaña **3. Diagnóstico Consell & Datos**)*

- *"Todo lo que habéis visto no son números inventados: la aplicación consume en vivo **7 datasets estructurados** en `/datasets/` procedentes del **Consell de Mallorca**, **DGT**, **IBESTAT**, **TomTom** y **OpenStreetMap**."*
- *"Con la calculadora anual sobre las **63 horas perdidas**, activar el paquete integrado permite recuperar **más de 20–30 horas al año por conductor**, recuperar capacidad equivalente a un carril virtual sin tocar el territorio de Mallorca y está arquitecturado para conectarse directamente a **DGT NAP (DATEX II)**, **VISICAR** e **IDELMA**."*
- **Cierre:** *"No necesitamos destruir más territorio para movernos mejor en Mallorca. Necesitamos ver el tráfico como un ente vivo y activar al 5% que lo cura desde dentro. Muchas gracias."*

---

## Respuestas rápidas para preguntas del jurado (Q&A)

| Pregunta probable | Respuesta directa respaldada por datos |
|---|---|
| **¿Cómo conseguís que la gente use la app si todos tienen prisa?** | No necesitamos al 100%, solo al **5%–10%** (Stern et al., 2018). Arrancamos con flotas públicas/profesionales (**TIB, EMT, taxis, reparto**) para garantizar el suelo del 3%–5%, y sumamos residentes (81% del tráfico) con incentivos tangibles en **SMAP/MobiPalma** y pedagogía visual. |
| **¿El problema en Mallorca no son solo los turistas en verano?** | Según estudios de movilidad insular, el **81% de los desplazamientos intermunicipales son de residentes**. En verano el excedente de +90k–120k coches y conductores de alquiler agrava el pico (como muestra el preset *Verano + Lluvia*), pero la Ma-20 colapsa los 12 meses del año. |
| **¿Por qué no funciona fijar 80 km/h o 100 km/h para siempre?** | Porque el tráfico es dinámico: un límite fijo demasiado alto no frena la ruptura de flujo en hora punta y uno demasiado bajo genera rechazo fuera de punta. El **VSL dinámico** solo armoniza velocidad al acercarse a densidad crítica (-13% a -15% retrasos y +7% caudal). |
| **¿Se puede conectar con tráfico real en directo?** | Sí: el mapa ya incluye conector para **Google Maps `TrafficLayer`** con API Key y el catálogo `datasets/fuentes_datos_abiertos.json` deja mapeada la ingesta de **DGT NAP (DATEX II)**, **VISICAR** e **IDELMA (WMS/WFS)**. |
