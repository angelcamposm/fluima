# Datasets de Movilidad y Tráfico — Mallorca (Illes Balears)

Este directorio contiene los conjuntos de datos estructurados (JSON y CSV) que alimentan el proyecto de gestión del tráfico y educación cívica en las autovías de Mallorca.

## Inventario de datasets

| Archivo | Formato | Descripción | Fuentes principales |
|---|---|---|---|
| `mallorca_macro_movilidad.json` | JSON | Indicadores macro de motorización, parque móvil, capacidad de carga insular, peso del tráfico residente e índice de congestión de Palma (2024–2025). | Consell de Mallorca, DGT, IBESTAT, ANFAC, TomTom Traffic Index |
| `mallorca_autovias_imd.csv` | CSV | Intensidad Media Diaria (IMD), tramos críticos, límites de velocidad y perfil de congestión de las principales autovías (`Ma-20`, `Ma-1`, `Ma-13`, `Ma-19`, `Ma-15`, `Ma-11`). | Consell de Mallorca (Carreteras / Aforos IMD) |
| `ma20_puntos_negros.csv` | CSV | Catálogo georreferenciado de enlaces y tramos críticos de la Vía de Cintura (`Ma-20`) donde el trenzado y las maniobras de "colarse" generan ondas *stop-and-go*. | Consell de Mallorca, VISICAR, prensa técnica y red viaria insular |
| `ma20_geometria_real.geojson` | GeoJSON | Trazados geográficos reales (LineString WGS84) de la `Ma-20` (11,28 km) y los accesos radiales `Ma-19`, `Ma-13`, `Ma-1`, `Ma-15` y `Ma-11` en Palma para proyectar el tráfico simulado sobre mapa real. | OpenStreetMap (geometría vial filtrada vía OSRM) |
| `ma20_enlaces_salidas_reales.json` | JSON | Catálogo exacto de los 11 enlaces, salidas y entradas reales de la `Ma-20` (Ma-19, Manacor, C/ Aragó, Inca Ma-13, Ctra. de Sóller, Ocimax/Gral. Riera, Son Espases, Puigpunyent, Son Moix, Gènova y Ma-1) con puntos kilométricos exactos y geometrías curvas de cada ramal de salida (`offramp`) y entrada (`onramp`). | OpenStreetMap (`motorway_junction` + ramales OSRM) |
| `estudios_trafico_intervenciones.json` | JSON | Parámetros físicos y resultados empíricos de estudios científicos de tráfico (atascos fantasma, *capacity drop*, regla del 5% pacificador, *zipper merge*, VSL y *ramp metering*). | Sugiyama (2008), Stern et al. (2018), Nishi/Nishinari, Cassidy/Knoop, UPC (B-23), MnDOT/NCDOT, FHWA |
| `mallorca_variables_adicionales.json` | JSON | Variables operativas adicionales de Mallorca (estacionalidad verano/turistas, lluvia en Palma, vehículos pesados, ocupación media por vehículo, tiempo de reacción/distracción) y conceptos pedagógicos. | Consell de Mallorca, DGT, literatura de ingeniería de tráfico |
| `fuentes_datos_abiertos.json` | JSON | Directorio de portales, visores, geoservicios (WMS/WFS) y pasarelas de datos en tiempo real disponibles para futuras integraciones en producción. | Consell de Mallorca, IDELMA, DGT / NAP, MobiPalma, TomTom |

## Notas metodológicas y de calidad

- **Rangos oficiales:** Cuando los informes públicos reportan intervalos (p. ej. IMD de `140.000–180.000 veh/día` en la Ma-20 o capacidad de carga óptima de `834.000–863.000` vehículos), se conservan explícitamente los valores mínimo, máximo y de referencia para mantener trazabilidad.
- **Coordenadas geográficas:** Las coordenadas de `ma20_puntos_negros.csv` son aproximaciones a nivel de enlace/entorno viario en Palma (WGS84 / EPSG:4326) orientadas a visualización cartográfica y prototipado.
- **Uso en simulación:** Los parámetros de `estudios_trafico_intervenciones.json` están normalizados (unidades SI y porcentajes) para alimentar directamente un modelo microscópico de tráfico o un dashboard interactivo.
