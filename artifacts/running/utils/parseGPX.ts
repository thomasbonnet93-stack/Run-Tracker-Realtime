export type GPXCoord = {
  latitude: number;
  longitude: number;
  altitude?: number;
  timestamp?: number;
};

export type GPXTrack = {
  name: string;
  coords: GPXCoord[];
};

function extractAttr(tag: string, attr: string): string | null {
  const re = new RegExp(`${attr}="([^"]*)"`, "i");
  const m = re.exec(tag);
  return m ? m[1] : null;
}

function extractTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(xml);
  return m ? m[1].trim() : null;
}

export function parseGPX(content: string): GPXTrack {
  const name =
    extractTag(content, "name") ??
    extractTag(content, "trk") ?.match(/<name[^>]*>([\s\S]*?)<\/name>/i)?.[1]?.trim() ??
    "Trace importée";

  const coords: GPXCoord[] = [];

  const trkptRe = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  let m: RegExpExecArray | null;

  while ((m = trkptRe.exec(content)) !== null) {
    const attrs = m[1];
    const body = m[2];

    const latStr = extractAttr(attrs, "lat");
    const lonStr = extractAttr(attrs, "lon");
    if (!latStr || !lonStr) continue;

    const lat = parseFloat(latStr);
    const lon = parseFloat(lonStr);
    if (isNaN(lat) || isNaN(lon)) continue;

    const eleStr = extractTag(body, "ele");
    const timeStr = extractTag(body, "time");

    const altitude = eleStr ? parseFloat(eleStr) : undefined;
    const timestamp = timeStr ? new Date(timeStr).getTime() : undefined;

    coords.push({ latitude: lat, longitude: lon, altitude, timestamp });
  }

  if (coords.length === 0) {
    const wptRe = /<wpt\b([^>]*)>/gi;
    while ((m = wptRe.exec(content)) !== null) {
      const latStr = extractAttr(m[1], "lat");
      const lonStr = extractAttr(m[1], "lon");
      if (!latStr || !lonStr) continue;
      const lat = parseFloat(latStr);
      const lon = parseFloat(lonStr);
      if (!isNaN(lat) && !isNaN(lon)) coords.push({ latitude: lat, longitude: lon });
    }
  }

  return { name: cleanText(name), coords };
}

function cleanText(s: string): string {
  return s.replace(/<[^>]*>/g, "").trim();
}

export function gpxBounds(coords: GPXCoord[]) {
  if (coords.length === 0) return null;
  let minLat = coords[0].latitude;
  let maxLat = coords[0].latitude;
  let minLon = coords[0].longitude;
  let maxLon = coords[0].longitude;

  for (let i = 1; i < coords.length; i++) {
    const { latitude, longitude } = coords[i];
    if (latitude < minLat) minLat = latitude;
    if (latitude > maxLat) maxLat = latitude;
    if (longitude < minLon) minLon = longitude;
    if (longitude > maxLon) maxLon = longitude;
  }

  const padFactor = 0.15;
  const latDelta = (maxLat - minLat) * (1 + padFactor) + 0.002;
  const lonDelta = (maxLon - minLon) * (1 + padFactor) + 0.002;
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: latDelta,
    longitudeDelta: lonDelta,
  };
}
