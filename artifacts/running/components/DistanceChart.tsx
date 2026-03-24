import React, { useMemo, useRef, useState } from "react";
import {
  Dimensions,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Line as SvgLine,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import Colors from "@/constants/colors";
import { Coordinate } from "@/context/RunContext";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CHART_W = SCREEN_WIDTH - 40 - 32; // screen - margin - card padding
const CHART_H = 190;
const P = { top: 14, right: 12, bottom: 36, left: 44 };
const INNER_W = CHART_W - P.left - P.right;
const INNER_H = CHART_H - P.top - P.bottom;

function haversine(a: Coordinate, b: Coordinate): number {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function formatTime(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) return `${h}h${m.toString().padStart(2, "0")}`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type DataPoint = {
  timeS: number;
  distKm: number;
  speedKmh: number;
};

function buildPoints(coords: Coordinate[]): DataPoint[] {
  if (coords.length < 2) return [];
  const t0 = coords[0].timestamp;
  const pts: DataPoint[] = [{ timeS: 0, distKm: 0, speedKmh: 0 }];
  let cum = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversine(coords[i - 1], coords[i]);
    cum += d;
    const timeS = (coords[i].timestamp - t0) / 1000;
    const dtH = (coords[i].timestamp - coords[i - 1].timestamp) / 3_600_000;
    const spd = dtH > 0 ? Math.min(d / dtH, 50) : 0;
    pts.push({ timeS, distKm: cum, speedKmh: spd });
  }
  return pts;
}

function downsample(pts: DataPoint[], max: number): DataPoint[] {
  if (pts.length <= max) return pts;
  const step = pts.length / max;
  const out: DataPoint[] = [];
  for (let i = 0; i < max - 1; i++) out.push(pts[Math.round(i * step)]);
  out.push(pts[pts.length - 1]);
  return out;
}

function niceTicks(max: number, count: number): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const nice = [1, 2, 2.5, 5, 10].find((f) => f * magnitude >= raw) ?? 10;
  const interval = nice * magnitude;
  const ticks: number[] = [];
  for (let v = 0; v <= max + interval * 0.5; v += interval) {
    ticks.push(parseFloat(v.toFixed(6)));
    if (v >= max * 1.05) break;
  }
  return ticks;
}

export default function DistanceChart({
  coordinates,
}: {
  coordinates: Coordinate[];
}) {
  const [cursorIdx, setCursorIdx] = useState<number | null>(null);

  const rawPts = useMemo(() => buildPoints(coordinates), [coordinates]);
  const pts = useMemo(() => downsample(rawPts, 200), [rawPts]);

  const maxTime = pts.length > 0 ? pts[pts.length - 1].timeS : 0;
  const maxDist = pts.length > 0 ? pts[pts.length - 1].distKm : 0;

  const toX = (t: number) =>
    P.left + (maxTime > 0 ? (t / maxTime) * INNER_W : 0);
  const toY = (d: number) =>
    P.top + INNER_H - (maxDist > 0 ? (d / maxDist) * INNER_H : 0);

  const pathD = useMemo(() => {
    if (pts.length < 2) return "";
    return pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.timeS).toFixed(1)},${toY(p.distKm).toFixed(1)}`)
      .join(" ");
  }, [pts, maxTime, maxDist]);

  const fillD = pathD
    ? `${pathD} L${toX(maxTime).toFixed(1)},${(P.top + INNER_H).toFixed(1)} L${toX(0).toFixed(1)},${(P.top + INNER_H).toFixed(1)} Z`
    : "";

  const timeTicks = useMemo(() => niceTicks(maxTime, 4), [maxTime]);
  const distTicks = useMemo(() => niceTicks(maxDist, 4), [maxDist]);

  const findIdx = (locationX: number) => {
    const t = ((locationX - P.left) / INNER_W) * maxTime;
    let best = 0;
    let bestDiff = Infinity;
    pts.forEach((p, i) => {
      const diff = Math.abs(p.timeS - t);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    });
    return best;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const x = e.nativeEvent.locationX;
          if (x >= P.left && x <= CHART_W - P.right) setCursorIdx(findIdx(x));
        },
        onPanResponderMove: (e) => {
          const x = e.nativeEvent.locationX;
          if (x >= P.left && x <= CHART_W - P.right) setCursorIdx(findIdx(x));
        },
        onPanResponderRelease: () => setCursorIdx(null),
        onPanResponderTerminate: () => setCursorIdx(null),
      }),
    [pts, maxTime]
  );

  if (pts.length < 2) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Distance / Temps</Text>
        <View style={styles.noData}>
          <Text style={styles.noDataText}>Données GPS insuffisantes pour afficher le graphe</Text>
        </View>
      </View>
    );
  }

  const curPt = cursorIdx !== null ? pts[cursorIdx] : null;
  const curX = curPt ? toX(curPt.timeS) : 0;
  const curY = curPt ? toY(curPt.distKm) : 0;
  const tooltipLeft = curX > CHART_W / 2;

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>Distance / Temps</Text>
        <Text style={styles.hint}>Glisser pour explorer</Text>
      </View>

      <View style={styles.chartWrap} {...panResponder.panHandlers}>
        <Svg width={CHART_W} height={CHART_H}>
          <Defs>
            <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={Colors.primary} stopOpacity="0.25" />
              <Stop offset="100%" stopColor={Colors.primary} stopOpacity="0.01" />
            </LinearGradient>
          </Defs>

          {/* Horizontal grid + Y ticks */}
          {distTicks.map((d) => {
            const y = toY(d);
            if (y < P.top - 2 || y > P.top + INNER_H + 2) return null;
            return (
              <React.Fragment key={`dg-${d}`}>
                <SvgLine
                  x1={P.left} y1={y}
                  x2={CHART_W - P.right} y2={y}
                  stroke={Colors.darkBorder} strokeWidth="1"
                />
                <SvgText
                  x={P.left - 5} y={y + 3.5}
                  fontSize="9" fill={Colors.textTertiary} textAnchor="end"
                >
                  {d < 1 ? d.toFixed(2) : d.toFixed(1)}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Area fill */}
          {fillD ? <Path d={fillD} fill="url(#areaGrad)" /> : null}

          {/* Line */}
          {pathD ? (
            <Path
              d={pathD}
              fill="none"
              stroke={Colors.primary}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* X axis ticks */}
          {timeTicks.map((t) => {
            const x = toX(t);
            if (x < P.left - 2 || x > CHART_W - P.right + 2) return null;
            return (
              <React.Fragment key={`tg-${t}`}>
                <SvgLine
                  x1={x} y1={P.top + INNER_H}
                  x2={x} y2={P.top + INNER_H + 4}
                  stroke={Colors.darkBorder} strokeWidth="1"
                />
                <SvgText
                  x={x} y={CHART_H - 8}
                  fontSize="9" fill={Colors.textTertiary} textAnchor="middle"
                >
                  {formatTime(t)}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* X axis line */}
          <SvgLine
            x1={P.left} y1={P.top + INNER_H}
            x2={CHART_W - P.right} y2={P.top + INNER_H}
            stroke={Colors.darkBorder} strokeWidth="1"
          />

          {/* Cursor */}
          {curPt && (
            <>
              <SvgLine
                x1={curX} y1={P.top}
                x2={curX} y2={P.top + INNER_H}
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="1.5"
                strokeDasharray="4,3"
              />
              <Circle
                cx={curX} cy={curY} r={5}
                fill={Colors.primary}
                stroke="#0A0A0A"
                strokeWidth="2.5"
              />
            </>
          )}
        </Svg>

        {/* Tooltip overlay */}
        {curPt && (
          <View
            style={[
              styles.tooltip,
              tooltipLeft
                ? { right: P.right + 4 }
                : { left: P.left + 4 },
              { top: P.top + 4 },
            ]}
          >
            <Text style={styles.ttTime}>{formatTime(curPt.timeS)}</Text>
            <Text style={styles.ttDist}>{curPt.distKm.toFixed(3)} km</Text>
            <View style={styles.ttSep} />
            <Text style={styles.ttSpeed}>{curPt.speedKmh.toFixed(1)} km/h</Text>
          </View>
        )}
      </View>

      {/* Axis labels */}
      <View style={styles.axisRow}>
        <Text style={styles.axisLabel}>↑ km</Text>
        <Text style={styles.axisLabel}>temps →</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: Colors.darkCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    padding: 16,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  hint: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textTertiary,
  },
  chartWrap: {
    position: "relative",
  },
  noData: {
    height: 120,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  noDataText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textTertiary,
    textAlign: "center",
  },
  tooltip: {
    position: "absolute",
    backgroundColor: "rgba(18,18,18,0.97)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.primary,
    minWidth: 88,
    gap: 2,
  },
  ttTime: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    color: Colors.textSecondary,
  },
  ttDist: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: Colors.textPrimary,
  },
  ttSep: {
    height: 1,
    backgroundColor: Colors.darkBorder,
    marginVertical: 2,
  },
  ttSpeed: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.primary,
  },
  axisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  axisLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    color: Colors.textTertiary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
});
