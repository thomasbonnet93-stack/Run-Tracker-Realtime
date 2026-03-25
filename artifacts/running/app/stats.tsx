import { router } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Calendar, DateData } from "react-native-calendars";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import Colors from "@/constants/colors";
import { Coordinate, RunSession, useRun } from "@/context/RunContext";

type DateRange = { start: string | null; end: string | null };

const PRESETS = [
  { label: "Tout", key: "all" },
  { label: "7 jours", key: "7d" },
  { label: "30 jours", key: "30d" },
  { label: "Cette année", key: "year" },
  { label: "Personnalisé", key: "custom" },
] as const;

type PresetKey = (typeof PRESETS)[number]["key"];

function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatDisplayDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function formatDateFull(ts: number): string {
  return new Date(ts).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getPresetRange(key: PresetKey): DateRange {
  const today = new Date();
  const end = toISO(today);
  if (key === "all") return { start: null, end: null };
  if (key === "7d") {
    const s = new Date(today);
    s.setDate(s.getDate() - 6);
    return { start: toISO(s), end };
  }
  if (key === "30d") {
    const s = new Date(today);
    s.setDate(s.getDate() - 29);
    return { start: toISO(s), end };
  }
  if (key === "year") {
    return { start: `${today.getFullYear()}-01-01`, end };
  }
  return { start: null, end: null };
}

function buildMarkedDates(start: string | null, end: string | null): Record<string, any> {
  if (!start && !end) return {};
  if (start && !end) {
    return { [start]: { startingDay: true, endingDay: true, color: Colors.primary, textColor: Colors.dark } };
  }
  const marks: Record<string, any> = {};
  const s = new Date(start!);
  const e = new Date(end!);
  const cur = new Date(s);
  while (cur <= e) {
    const key = toISO(cur);
    const isStart = key === start;
    const isEnd = key === end;
    if (isStart || isEnd) {
      marks[key] = { startingDay: isStart, endingDay: isEnd, color: Colors.primary, textColor: Colors.dark };
    } else {
      marks[key] = { color: "rgba(0,230,118,0.18)", textColor: Colors.textPrimary };
    }
    cur.setDate(cur.getDate() + 1);
  }
  return marks;
}

function sessionInRange(session: RunSession, range: DateRange): boolean {
  if (!range.start && !range.end) return true;
  const sessionDate = toISO(new Date(session.startTime));
  if (range.start && sessionDate < range.start) return false;
  if (range.end && sessionDate > range.end) return false;
  return true;
}

function computeElevationGain(coords: Coordinate[]): number | null {
  let gain = 0;
  let hasData = false;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1].altitude;
    const curr = coords[i].altitude;
    if (prev !== undefined && prev !== null && curr !== undefined && curr !== null) {
      hasData = true;
      const diff = curr - prev;
      if (diff > 0) gain += diff;
    }
  }
  return hasData ? Math.round(gain) : null;
}

function StatCard({
  icon,
  value,
  unit,
  label,
  sub,
  accent = false,
}: {
  icon: string;
  value: string;
  unit?: string;
  label: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIconWrap, accent && styles.statIconWrapAccent]}>
        <Ionicons name={icon as any} size={22} color={Colors.primary} />
      </View>
      <Text style={[styles.statValue, accent && styles.statValueAccent]}>
        {value}
        {unit ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

export default function StatsScreen() {
  const insets = useSafeAreaInsets();
  const { history } = useRun();
  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? 67 : insets.top;
  const bottomPad = isWeb ? 34 : insets.bottom;

  const [preset, setPreset] = useState<PresetKey>("all");
  const [range, setRange] = useState<DateRange>({ start: null, end: null });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tempRange, setTempRange] = useState<DateRange>({ start: null, end: null });

  const applyPreset = useCallback((key: PresetKey) => {
    setPreset(key);
    if (key !== "custom") {
      setRange(getPresetRange(key));
    } else {
      setTempRange({ start: null, end: null });
      setCalendarOpen(true);
    }
  }, []);

  const handleDayPress = useCallback((day: DateData) => {
    setTempRange((prev) => {
      if (!prev.start || (prev.start && prev.end)) {
        return { start: day.dateString, end: null };
      }
      if (day.dateString < prev.start) {
        return { start: day.dateString, end: null };
      }
      return { start: prev.start, end: day.dateString };
    });
  }, []);

  const confirmRange = useCallback(() => {
    setRange({
      start: tempRange.start,
      end: tempRange.end ?? tempRange.start,
    });
    setCalendarOpen(false);
  }, [tempRange]);

  const filtered = useMemo(
    () => history.filter((s) => sessionInRange(s, range)),
    [history, range]
  );

  const stats = useMemo(() => {
    const totalKm = filtered.reduce((a, s) => a + s.distanceKm, 0);
    const totalSteps = filtered.reduce((a, s) => a + (s.steps ?? 0), 0);
    const totalRuns = filtered.length;
    const elevations = filtered.map((s) => computeElevationGain(s.coordinates));
    const hasElevation = elevations.some((e) => e !== null);
    const totalElevation = hasElevation
      ? elevations.reduce((a, e) => a + (e ?? 0), 0)
      : null;
    return { totalKm, totalSteps, totalRuns, totalElevation, hasElevation };
  }, [filtered]);

  const markedDates = useMemo(
    () => buildMarkedDates(tempRange.start, tempRange.end),
    [tempRange]
  );

  const rangeLabel = useMemo(() => {
    if (!range.start && !range.end) return "Toutes les courses";
    if (range.start && range.end && range.start === range.end)
      return `Le ${formatDisplayDate(range.start)}`;
    if (range.start && range.end)
      return `Du ${formatDisplayDate(range.start)} au ${formatDisplayDate(range.end)}`;
    if (range.start) return `Depuis le ${formatDisplayDate(range.start)}`;
    return "Toutes les courses";
  }, [range]);

  const firstRunDate = filtered.length > 0
    ? formatDateFull(filtered[filtered.length - 1].startTime)
    : null;
  const lastRunDate = filtered.length > 0
    ? formatDateFull(filtered[0].startTime)
    : null;

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Statistiques</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad + 32 }}
      >
        {/* Period chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {PRESETS.map((p) => (
            <Pressable
              key={p.key}
              style={[styles.chip, preset === p.key && styles.chipActive]}
              onPress={() => applyPreset(p.key)}
            >
              <Text style={[styles.chipText, preset === p.key && styles.chipTextActive]}>
                {p.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Period display / custom selector */}
        <Pressable
          style={styles.periodCard}
          onPress={() => {
            setTempRange(range);
            setPreset("custom");
            setCalendarOpen(true);
          }}
        >
          <Ionicons name="calendar-outline" size={18} color={Colors.primary} />
          <View style={styles.periodCardText}>
            <Text style={styles.periodLabel}>{rangeLabel}</Text>
            {filtered.length > 0 && firstRunDate && lastRunDate && firstRunDate !== lastRunDate && (
              <Text style={styles.periodSub}>
                Du {formatDateFull(filtered[filtered.length - 1].startTime)} au {formatDateFull(filtered[0].startTime)}
              </Text>
            )}
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
        </Pressable>

        {/* Stats grid */}
        {filtered.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="stats-chart-outline" size={48} color={Colors.textTertiary} />
            <Text style={styles.emptyTitle}>Aucune course</Text>
            <Text style={styles.emptySubtitle}>
              Aucune course trouvée pour cette période
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.statsGrid}>
              <StatCard
                icon="map-outline"
                value={stats.totalKm.toFixed(2)}
                unit="km"
                label="Distance totale"
                accent
              />
              <StatCard
                icon="walk-outline"
                value={`${stats.totalRuns}`}
                label="Sorties réalisées"
              />
              <StatCard
                icon="footsteps-outline"
                value={
                  stats.totalSteps >= 1000
                    ? `${(stats.totalSteps / 1000).toFixed(1)}k`
                    : `${stats.totalSteps}`
                }
                label="Nombre de pas"
                sub={stats.totalSteps === 0 ? "Podomètre non disponible" : undefined}
              />
              <StatCard
                icon="trending-up-outline"
                value={
                  stats.totalElevation !== null
                    ? `${stats.totalElevation}`
                    : "N/D"
                }
                unit={stats.totalElevation !== null ? "m" : undefined}
                label="Dénivelé total"
                sub={stats.totalElevation === null ? "Données altitude N/D" : undefined}
              />
            </View>

            {/* Summary band */}
            <View style={styles.summaryBand}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryValue}>
                  {stats.totalKm > 0 && stats.totalRuns > 0
                    ? (stats.totalKm / stats.totalRuns).toFixed(2)
                    : "0.00"}{" "}
                  <Text style={styles.summaryUnit}>km/sortie</Text>
                </Text>
                <Text style={styles.summaryLabel}>Moyenne</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <Text style={styles.summaryValue}>
                  {stats.totalSteps > 0 && stats.totalRuns > 0
                    ? Math.round(stats.totalSteps / stats.totalRuns).toLocaleString("fr-FR")
                    : "—"}{" "}
                  <Text style={styles.summaryUnit}>pas/sortie</Text>
                </Text>
                <Text style={styles.summaryLabel}>Moyenne</Text>
              </View>
            </View>

            {/* Run list mini */}
            <Text style={styles.sectionTitle}>Détail des {filtered.length} sorties</Text>
            {filtered.map((s) => (
              <View key={s.id} style={styles.runRow}>
                <View style={styles.runRowDot} />
                <View style={styles.runRowContent}>
                  <Text style={styles.runRowDate}>
                    {new Date(s.startTime).toLocaleDateString("fr-FR", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </Text>
                  <Text style={styles.runRowStats}>
                    {s.distanceKm.toFixed(2)} km
                    {s.steps > 0 ? ` · ${s.steps >= 1000 ? `${(s.steps / 1000).toFixed(1)}k` : s.steps} pas` : ""}
                  </Text>
                </View>
                <Text style={styles.runRowKm}>{s.distanceKm.toFixed(2)} km</Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {/* Calendar Modal */}
      <Modal
        visible={calendarOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCalendarOpen(false)}
        statusBarTranslucent
      >
        <View style={styles.calOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCalendarOpen(false)} />
          <View style={styles.calSheet}>
            <View style={styles.calHandle} />
            <View style={styles.calHeader}>
              <Text style={styles.calTitle}>Sélectionner une période</Text>
              <Pressable onPress={() => setCalendarOpen(false)} style={styles.calCloseBtn}>
                <Ionicons name="close" size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>

            {tempRange.start && !tempRange.end && (
              <Text style={styles.calHint}>Sélectionner la date de fin</Text>
            )}
            {!tempRange.start && (
              <Text style={styles.calHint}>Sélectionner la date de début</Text>
            )}
            {tempRange.start && tempRange.end && (
              <Text style={styles.calHint}>
                Du {formatDisplayDate(tempRange.start)} au {formatDisplayDate(tempRange.end)}
              </Text>
            )}

            <Calendar
              onDayPress={handleDayPress}
              markedDates={markedDates}
              markingType="period"
              maxDate={toISO(new Date())}
              theme={{
                backgroundColor: "#1A1A1A",
                calendarBackground: "#1A1A1A",
                textSectionTitleColor: Colors.textSecondary,
                selectedDayBackgroundColor: Colors.primary,
                selectedDayTextColor: Colors.dark,
                todayTextColor: Colors.primary,
                dayTextColor: Colors.textPrimary,
                textDisabledColor: Colors.textTertiary,
                dotColor: Colors.primary,
                monthTextColor: Colors.textPrimary,
                indicatorColor: Colors.primary,
                arrowColor: Colors.primary,
                textMonthFontFamily: "Inter_600SemiBold",
                textDayFontFamily: "Inter_400Regular",
                textDayHeaderFontFamily: "Inter_500Medium",
              }}
              style={styles.calendar}
            />

            <View style={styles.calActions}>
              <Pressable
                style={styles.calResetBtn}
                onPress={() => {
                  setTempRange({ start: null, end: null });
                  setRange({ start: null, end: null });
                  setPreset("all");
                  setCalendarOpen(false);
                }}
              >
                <Text style={styles.calResetText}>Tout afficher</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.calConfirmBtn,
                  !tempRange.start && styles.calConfirmBtnDisabled,
                ]}
                onPress={confirmRange}
                disabled={!tempRange.start}
              >
                <Text style={styles.calConfirmText}>Valider</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  headerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    color: Colors.textPrimary,
  },
  chipsRow: {
    paddingHorizontal: 20,
    gap: 8,
    paddingBottom: 16,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.darkCard,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.textSecondary,
  },
  chipTextActive: {
    color: Colors.dark,
    fontFamily: "Inter_600SemiBold",
  },
  periodCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    backgroundColor: Colors.darkCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 20,
  },
  periodCardText: { flex: 1 },
  periodLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.textPrimary,
  },
  periodSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  statsGrid: {
    paddingHorizontal: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    width: "47%",
    backgroundColor: Colors.darkCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    padding: 16,
    gap: 6,
  },
  statIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,230,118,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  statIconWrapAccent: {
    backgroundColor: "rgba(0,230,118,0.18)",
  },
  statValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    color: Colors.textPrimary,
  },
  statValueAccent: {
    color: Colors.primary,
  },
  statUnit: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
  },
  statLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  statSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  summaryBand: {
    flexDirection: "row",
    marginHorizontal: 20,
    backgroundColor: Colors.darkCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    paddingVertical: 14,
    marginBottom: 24,
  },
  summaryItem: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: Colors.darkBorder,
    marginVertical: 4,
  },
  summaryValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
  summaryUnit: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
  },
  summaryLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  sectionTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginHorizontal: 20,
    marginBottom: 12,
  },
  runRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.darkBorder,
    gap: 12,
  },
  runRowDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  runRowContent: { flex: 1 },
  runRowDate: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.textPrimary,
    textTransform: "capitalize",
  },
  runRowStats: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  runRowKm: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.primary,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 60,
    gap: 12,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 18,
    color: Colors.textPrimary,
  },
  emptySubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },

  calOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  calSheet: {
    backgroundColor: "#141414",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 32,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: Colors.darkBorder,
  },
  calHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.darkBorder,
    alignSelf: "center",
    marginBottom: 16,
  },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  calTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: Colors.textPrimary,
  },
  calCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
  },
  calHint: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.primary,
    textAlign: "center",
    marginBottom: 8,
    paddingHorizontal: 20,
  },
  calendar: {
    marginHorizontal: 8,
    borderRadius: 12,
  },
  calActions: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  calResetBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  calResetText: {
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    color: Colors.textSecondary,
  },
  calConfirmBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    alignItems: "center",
  },
  calConfirmBtnDisabled: {
    opacity: 0.4,
  },
  calConfirmText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: Colors.dark,
  },
});
