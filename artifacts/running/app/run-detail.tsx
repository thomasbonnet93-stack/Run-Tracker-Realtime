import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo } from "react";
import {
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MapViewWrapper, PolylineWrapper } from "@/components/MapViewWrapper";
import DistanceChart from "@/components/DistanceChart";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import Colors from "@/constants/colors";
import { useRun } from "@/context/RunContext";

const { width } = Dimensions.get("window");

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}min ${s.toString().padStart(2, "0")}s`;
  return `${m}min ${s.toString().padStart(2, "0")}s`;
}

function formatPace(distanceKm: number, durationSec: number): string {
  if (distanceKm < 0.01 || durationSec < 1) return "--:--";
  const secsPerKm = durationSec / distanceKm;
  const m = Math.floor(secsPerKm / 60);
  const s = Math.floor(secsPerKm % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function RunDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { history } = useRun();

  const session = useMemo(() => history.find((r) => r.id === id), [history, id]);

  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? 67 : insets.top;
  const bottomPad = isWeb ? 34 : insets.bottom;

  if (!session) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Course</Text>
        </View>
        <View style={styles.notFound}>
          <Ionicons name="alert-circle-outline" size={48} color={Colors.textTertiary} />
          <Text style={styles.notFoundText}>Course introuvable</Text>
        </View>
      </View>
    );
  }

  const polylineCoords = session.coordinates.map((c) => ({
    latitude: c.latitude,
    longitude: c.longitude,
  }));

  const center = session.coordinates.length > 0
    ? {
        latitude: session.coordinates.reduce((a, c) => a + c.latitude, 0) / session.coordinates.length,
        longitude: session.coordinates.reduce((a, c) => a + c.longitude, 0) / session.coordinates.length,
      }
    : { latitude: 48.8566, longitude: 2.3522 };

  const latDelta = session.coordinates.length > 1
    ? (Math.max(...session.coordinates.map((c) => c.latitude)) -
        Math.min(...session.coordinates.map((c) => c.latitude))) *
        1.5 + 0.002
    : 0.008;

  const lngDelta = session.coordinates.length > 1
    ? (Math.max(...session.coordinates.map((c) => c.longitude)) -
        Math.min(...session.coordinates.map((c) => c.longitude))) *
        1.5 + 0.002
    : 0.008;

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Détails de course</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad + 24 }}
      >
        <Text style={styles.dateText}>{formatDateTime(session.startTime)}</Text>

        {session.coordinates.length > 1 ? (
          <View style={styles.mapContainer}>
            <MapViewWrapper
              style={styles.map}
              initialRegion={{
                latitude: center.latitude,
                longitude: center.longitude,
                latitudeDelta: latDelta,
                longitudeDelta: lngDelta,
              }}
              customMapStyle={mapStyle}
              scrollEnabled={false}
              zoomEnabled={false}
              pitchEnabled={false}
              rotateEnabled={false}
            >
              <PolylineWrapper
                coordinates={polylineCoords}
                strokeColor={Colors.primary}
                strokeWidth={5}
                lineCap="round"
                lineJoin="round"
              />
            </MapViewWrapper>
          </View>
        ) : (
          <View style={styles.noMapContainer}>
            <Ionicons name="map-outline" size={32} color={Colors.textTertiary} />
            <Text style={styles.noMapText}>Tracé GPS non disponible</Text>
          </View>
        )}

        <DistanceChart coordinates={session.coordinates} />

        <View style={styles.statsGrid}>
          <DetailStat
            icon="map-outline"
            value={`${session.distanceKm.toFixed(2)} km`}
            label="Distance GPS"
          />
          <DetailStat
            icon="time-outline"
            value={formatDuration(session.duration)}
            label="Durée"
          />
          <DetailStat
            icon="speedometer-outline"
            value={`${session.avgSpeedKmh.toFixed(1)} km/h`}
            label="Vitesse moyenne"
          />
          <DetailStat
            icon="flash-outline"
            value={`${session.maxSpeedKmh.toFixed(1)} km/h`}
            label="Vitesse max"
          />
          <DetailStat
            icon="footsteps-outline"
            value={`${formatPace(session.distanceKm, session.duration)} min/km`}
            label="Allure moyenne"
          />
          {session.steps > 0 ? (
            <DetailStat
              icon="walk-outline"
              value={
                session.steps >= 1000
                  ? `${(session.steps / 1000).toFixed(1)}k`
                  : `${session.steps}`
              }
              label="Pas (podomètre)"
              accent
            />
          ) : (
            <DetailStat
              icon="location-outline"
              value={`${session.coordinates.length}`}
              label="Points GPS"
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function DetailStat({
  icon,
  value,
  label,
  accent = false,
}: {
  icon: string;
  value: string;
  label: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.detailStat}>
      <View style={[styles.detailStatIcon, accent && styles.detailStatIconAccent]}>
        <Ionicons name={icon as any} size={20} color={Colors.primary} />
      </View>
      <Text style={[styles.detailStatValue, accent && styles.detailStatValueAccent]}>
        {value}
      </Text>
      <Text style={styles.detailStatLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark,
  },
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
  dateText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
    textTransform: "capitalize",
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  mapContainer: {
    marginHorizontal: 20,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    marginBottom: 20,
  },
  map: {
    width: width - 40,
    height: 220,
  },
  noMapContainer: {
    marginHorizontal: 20,
    height: 140,
    borderRadius: 20,
    backgroundColor: Colors.darkCard,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 20,
  },
  noMapText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textTertiary,
  },
  statsGrid: {
    paddingHorizontal: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  detailStat: {
    width: (width - 40 - 12) / 2,
    backgroundColor: Colors.darkCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    padding: 16,
    gap: 6,
  },
  detailStatIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,230,118,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  detailStatIconAccent: {
    backgroundColor: "rgba(0,230,118,0.2)",
  },
  detailStatValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: Colors.textPrimary,
  },
  detailStatValueAccent: {
    color: Colors.primary,
  },
  detailStatLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  notFound: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  notFoundText: {
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    color: Colors.textSecondary,
  },
});

const mapStyle = [
  { elementType: "geometry", stylers: [{ color: "#1a1a1a" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#555555" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a0a" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#242424" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1a1a1a" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#2d2d2d" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0d1a26" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
];
