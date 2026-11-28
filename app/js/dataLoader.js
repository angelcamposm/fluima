/**
 * Carga y parsea todos los datasets oficiales del directorio ../datasets/
 */

function parseCsv(text) {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return [];

  const parseLine = (line) => {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = parseLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? '';
    });
    return row;
  });
}

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Error cargando ${path} (${res.status})`);
  return res.json();
}

async function fetchCsv(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Error cargando ${path} (${res.status})`);
  const text = await res.text();
  return parseCsv(text);
}

export async function loadAllDatasets() {
  const [macro, autovias, puntosNegros, estudios, fuentes, geometria, variablesExtra, enlacesReales] = await Promise.all([
    fetchJson('../datasets/mallorca_macro_movilidad.json'),
    fetchCsv('../datasets/mallorca_autovias_imd.csv'),
    fetchCsv('../datasets/ma20_puntos_negros.csv'),
    fetchJson('../datasets/estudios_trafico_intervenciones.json'),
    fetchJson('../datasets/fuentes_datos_abiertos.json'),
    fetchJson('../datasets/ma20_geometria_real.geojson'),
    fetchJson('../datasets/mallorca_variables_adicionales.json'),
    fetchJson('../datasets/ma20_enlaces_salidas_reales.json'),
  ]);

  return {
    macro,
    autovias: autovias.map((r) => ({
      ...r,
      imd_tramo_critico_min: Number(r.imd_tramo_critico_min),
      imd_tramo_critico_max: Number(r.imd_tramo_critico_max),
      imd_media_global_ref: Number(r.imd_media_global_ref),
    })),
    puntosNegros: puntosNegros.map((r) => ({
      ...r,
      lat_aprox: Number(r.lat_aprox),
      lon_aprox: Number(r.lon_aprox),
    })),
    estudios,
    fuentes,
    geometria,
    variablesExtra,
    enlacesReales,
  };
}
