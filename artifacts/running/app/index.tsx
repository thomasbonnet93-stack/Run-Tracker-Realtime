import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MapViewWrapper, PolylineWrapper } from "@/components/MapViewWrapper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import Colors from "@/constants/colors";
import { useRun } from "@/context/RunContext";
import { GPXCoord, gpxBounds, parseGPX } from "@/utils/parseGPX";

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function formatPace(distanceKm: number, elapsedSeconds: number): string {
  if (distanceKm < 0.01 || elapsedSeconds < 1) return "--:--";
  const secsPerKm = elapsedSeconds / distanceKm;
  const m = Math.floor(secsPerKm / 60);
  const s = Math.floor(secsPerKm % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatSteps(steps: number): string {
  if (steps >= 1000) return `${(steps / 1000).toFixed(1)}k`;
  return `${steps}`;
}

const GPX_TRACE_COLOR = "#E53935";

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const {
    isRunning,
    isPaused,
    elapsedSeconds,
    distanceKm,
    currentSpeedKmh,
    steps,
    pedometerAvailable,
    coordinates,
    startRun,
    pauseRun,
    resumeRun,
    stopRun,
    addCoordinate,
  } = useRun();

  const [locationPermission, setLocationPermission] = useState<"granted" | "denied" | "undetermined">("undetermined");
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);

  const [gpxCoords, setGpxCoords] = useState<GPXCoord[]>([]);
  const [gpxName, setGpxName] = useState<string | null>(null);
  const [gpxLoading, setGpxLoading] = useState(false);

  const mapRef = useRef<any>(null);
  const locationSubscription = useRef<Location.LocationSubscription | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(1)).current;

  const SHEET_HEIGHT = 560;
  const sheetTranslateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  const openMenu = useCallback(() => {
    setMenuVisible(true);
    sheetTranslateY.setValue(SHEET_HEIGHT);
    overlayOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(sheetTranslateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 320,
        mass: 0.9,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const closeMenu = useCallback(() => {
    Animated.parallel([
      Animated.timing(sheetTranslateY, {
        toValue: SHEET_HEIGHT,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => setMenuVisible(false));
  }, []);

  const menuPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 4,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          sheetTranslateY.setValue(gs.dy);
          overlayOpacity.setValue(Math.max(0, 1 - gs.dy / SHEET_HEIGHT));
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 100 || gs.vy > 0.5) {
          Animated.parallel([
            Animated.timing(sheetTranslateY, {
              toValue: SHEET_HEIGHT,
              duration: 240,
              useNativeDriver: true,
            }),
            Animated.timing(overlayOpacity, {
              toValue: 0,
              duration: 180,
              useNativeDriver: true,
            }),
          ]).start(() => setMenuVisible(false));
        } else {
          Animated.parallel([
            Animated.spring(sheetTranslateY, {
              toValue: 0,
              useNativeDriver: true,
              damping: 24,
              stiffness: 280,
            }),
            Animated.timing(overlayOpacity, {
              toValue: 1,
              duration: 150,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
    })
  ).current;

  const handleImportGPX = useCallback(async () => {
    closeMenu();
    await new Promise((r) => setTimeout(r, 320));

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["*/*"],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];

      if (
        asset.name &&
        !asset.name.toLowerCase().endsWith(".gpx") &&
        !asset.mimeType?.includes("gpx")
      ) {
        Alert.alert("Format invalide", "Veuillez sélectionner un fichier .gpx");
        return;
      }

      setGpxLoading(true);

      let content: string;
      if (Platform.OS === "web") {
        const response = await fetch(asset.uri);
        content = await response.text();
      } else {
        content = await FileSystem.readAsStringAsync(asset.uri);
      }

      const track = parseGPX(content);

      if (track.coords.length === 0) {
        Alert.alert("Fichier invalide", "Aucune coordonnée GPS trouvée dans ce fichier GPX.");
        setGpxLoading(false);
        return;
      }

      setGpxCoords(track.coords);
      setGpxName(track.name || asset.name || "Trace GPX");

      const bounds = gpxBounds(track.coords);
      if (bounds && mapRef.current) {
        setTimeout(() => {
          mapRef.current?.animateToRegion(bounds, 600);
        }, 200);
      }
    } catch (err: any) {
      console.error("GPX Import Error:", err);
      const message = err instanceof Error ? err.message : String(err);
      Alert.alert("Erreur", `Impossible de lire le fichier GPX.\n\nDétails : ${message}`);
    } finally {
      setGpxLoading(false);
    }
  }, [closeMenu]);

  useEffect(() => {
    Location.requestForegroundPermissionsAsync().then(({ status }) => {
      setLocationPermission(status === "granted" ? "granted" : "denied");
      if (status === "granted") {
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then((loc) => {
          setUserLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
        });
      }
    });
  }, []);

  useEffect(() => {
    if (isRunning && !isPaused && locationPermission === "granted") {
      Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3, timeInterval: 2000 },
        (loc) => {
          const coord = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            altitude: loc.coords.altitude ?? undefined,
            timestamp: loc.timestamp,
          };
          addCoordinate(coord);
          setUserLocation({ latitude: coord.latitude, longitude: coord.longitude });
          mapRef.current?.animateToRegion(
            {
              latitude: coord.latitude,
              longitude: coord.longitude,
              latitudeDelta: 0.005,
              longitudeDelta: 0.005,
            },
            300
          );
        }
      ).then((sub) => {
        locationSubscription.current = sub;
      });
    } else {
      locationSubscription.current?.remove();
      locationSubscription.current = null;
    }
    return () => {
      locationSubscription.current?.remove();
      locationSubscription.current = null;
    };
  }, [isRunning, isPaused, locationPermission]);

  useEffect(() => {
    if (isRunning && !isPaused) {
      Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
            Animated.timing(pulseOpacity, { toValue: 0, duration: 800, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(pulseAnim, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(pulseOpacity, { toValue: 1, duration: 0, useNativeDriver: true }),
          ]),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
      pulseOpacity.setValue(1);
    }
  }, [isRunning, isPaused]);

  const handleStartStop = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (!isRunning) {
      startRun();
    } else if (isPaused) {
      const session = await stopRun();
      if (session) {
        router.push({ pathname: "/run-detail", params: { id: session.id } });
      }
    } else {
      pauseRun();
    }
  }, [isRunning, isPaused, startRun, pauseRun, stopRun]);

  const handleResume = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    resumeRun();
  }, [resumeRun]);

  const polylineCoords = coordinates.map((c) => ({
    latitude: c.latitude,
    longitude: c.longitude,
  }));

  const gpxPolylineCoords = gpxCoords.map((c) => ({
    latitude: c.latitude,
    longitude: c.longitude,
  }));

  const initialRegion = userLocation
    ? {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }
    : {
        latitude: 48.8566,
        longitude: 2.3522,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };

  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? 67 : insets.top;
  const bottomPad = isWeb ? 34 : insets.bottom;

  return (
    <View style={styles.container}>
      <MapViewWrapper
        mapRef={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        showsUserLocation={locationPermission === "granted"}
        customMapStyle={mapStyle}
        onMapReady={() => {}}
      >
        {gpxPolylineCoords.length > 1 && (
          <PolylineWrapper
            coordinates={gpxPolylineCoords}
            strokeColor={GPX_TRACE_COLOR}
            strokeWidth={4}
            lineCap="round"
            lineJoin="round"
          />
        )}
        {polylineCoords.length > 1 && (
          <PolylineWrapper
            coordinates={polylineCoords}
            strokeColor={Colors.primary}
            strokeWidth={5}
            lineCap="round"
            lineJoin="round"
          />
        )}
      </MapViewWrapper>

      <View style={[styles.topBar, { paddingTop: topPad + 12 }]}>
        <Text style={styles.appTitle}>RUN</Text>
        <Pressable
          style={styles.menuBtn}
          onPress={() => {
            Haptics.selectionAsync();
            openMenu();
          }}
        >
          <Ionicons name="menu-outline" size={26} color={Colors.textPrimary} />
        </Pressable>
      </View>

      {gpxName && (
        <View style={[styles.gpxBanner, { top: topPad + 70 }]}>
          <View style={styles.gpxBannerDot} />
          <Ionicons name="navigate-outline" size={14} color={GPX_TRACE_COLOR} />
          <Text style={styles.gpxBannerText} numberOfLines={1}>
            {gpxName}
          </Text>
          <Pressable
            style={styles.gpxBannerClose}
            onPress={() => {
              setGpxCoords([]);
              setGpxName(null);
            }}
          >
            <Ionicons name="close" size={14} color={Colors.textSecondary} />
          </Pressable>
        </View>
      )}

      <Modal
        transparent
        animationType="none"
        visible={menuVisible}
        onRequestClose={closeMenu}
        statusBarTranslucent
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Animated.View
            style={[styles.menuOverlay, { opacity: overlayOpacity }]}
            pointerEvents="auto"
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={closeMenu} />
          </Animated.View>

          <Animated.View
            style={[
              styles.menuSheet,
              { transform: [{ translateY: sheetTranslateY }] },
            ]}
            {...menuPanResponder.panHandlers}
          >
            <View style={styles.menuHandle} />

            <View style={styles.menuTitleRow}>
              <Text style={styles.menuTitle}>Menu</Text>
              <Pressable onPress={closeMenu} style={styles.menuCloseBtn}>
                <Ionicons name="close" size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.menuDivider} />

            <Pressable
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              onPress={() => {
                Haptics.selectionAsync();
                closeMenu();
                setTimeout(() => router.push("/history"), 300);
              }}
            >
              <View style={styles.menuItemIconWrap}>
                <Ionicons name="time-outline" size={22} color={Colors.primary} />
              </View>
              <View style={styles.menuItemContent}>
                <Text style={styles.menuItemLabel}>Historique</Text>
                <Text style={styles.menuItemSub}>Vos courses passées</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
            </Pressable>

            <View style={[styles.menuDivider, { opacity: 0.5 }]} />

            <Pressable
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              onPress={() => {
                Haptics.selectionAsync();
                closeMenu();
                setTimeout(() => router.push("/stats"), 300);
              }}
            >
              <View style={styles.menuItemIconWrap}>
                <Ionicons name="stats-chart-outline" size={22} color={Colors.primary} />
              </View>
              <View style={styles.menuItemContent}>
                <Text style={styles.menuItemLabel}>Statistiques</Text>
                <Text style={styles.menuItemSub}>Analyses de vos performances</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
            </Pressable>

            <View style={[styles.menuDivider, { opacity: 0.5 }]} />

            <Pressable
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              onPress={() => {
                Haptics.selectionAsync();
                handleImportGPX();
              }}
            >
              <View style={[styles.menuItemIconWrap, styles.menuItemIconGpx]}>
                {gpxLoading ? (
                  <Ionicons name="hourglass-outline" size={22} color={GPX_TRACE_COLOR} />
                ) : (
                  <Ionicons name="map-outline" size={22} color={GPX_TRACE_COLOR} />
                )}
              </View>
              <View style={styles.menuItemContent}>
                <Text style={styles.menuItemLabel}>
                  {gpxLoading ? "Chargement…" : "Importer une trace"}
                </Text>
                <Text style={styles.menuItemSub}>
                  {gpxName ? `Trace active : ${gpxName}` : "Ouvrir un fichier .gpx"}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
            </Pressable>

            <View style={[styles.menuDivider, { opacity: 0.5 }]} />

            <Pressable
              style={[styles.menuItem, styles.menuItemDisabled]}
              disabled
            >
              <View style={[styles.menuItemIconWrap, styles.menuItemIconDisabled]}>
                <Ionicons name="settings-outline" size={22} color={Colors.textTertiary} />
              </View>
              <View style={styles.menuItemContent}>
                <Text style={[styles.menuItemLabel, styles.menuItemLabelDisabled]}>Paramètres</Text>
                <Text style={styles.menuItemSub}>Bientôt disponible</Text>
              </View>
              <View style={styles.comingSoonBadge}>
                <Text style={styles.comingSoonText}>À venir</Text>
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>

      {locationPermission === "denied" && (
        <View style={[styles.permissionBanner, { top: topPad + 70 }]}>
          <Ionicons name="location-outline" size={16} color={Colors.warning} />
          <Text style={styles.permissionText}>Autorisation de localisation requise</Text>
        </View>
      )}

      <View style={[styles.statsPanel, { paddingBottom: bottomPad + 24 }]}>
        <View style={styles.statsRow}>
          <StatCard
            value={distanceKm.toFixed(2)}
            unit="km"
            label="Distance GPS"
          />
          <StatCard
            value={currentSpeedKmh.toFixed(1)}
            unit="km/h"
            label="Vitesse"
            highlight={isRunning && !isPaused}
          />
          <StatCard
            value={formatTime(elapsedSeconds)}
            unit=""
            label="Durée"
          />
        </View>

        <View style={styles.secondaryRow}>
          <View style={styles.paceBlock}>
            <Ionicons name="footsteps-outline" size={13} color={Colors.textSecondary} />
            <Text style={styles.paceLabel}>
              Allure{" "}
              <Text style={styles.paceValue}>{formatPace(distanceKm, elapsedSeconds)} min/km</Text>
            </Text>
          </View>

          {(pedometerAvailable || Platform.OS === "web") && (
            <View style={styles.stepsBlock}>
              <Ionicons name="walk-outline" size={13} color={Colors.primary} />
              <Text style={styles.stepsLabel}>
                <Text style={styles.stepsValue}>{formatSteps(steps)}</Text>
                {" "}pas
              </Text>
              {!pedometerAvailable && Platform.OS !== "web" && (
                <Text style={styles.stepsUnavailable}>(indisponible)</Text>
              )}
            </View>
          )}
        </View>

        <View style={styles.actionsRow}>
          {isPaused && (
            <Pressable style={styles.resumeBtn} onPress={handleResume}>
              <Ionicons name="play" size={26} color={Colors.dark} />
            </Pressable>
          )}

          <Pressable
            style={[
              styles.mainBtn,
              isRunning && !isPaused && styles.mainBtnRunning,
              isPaused && styles.mainBtnStop,
            ]}
            onPress={handleStartStop}
          >
            {isRunning && !isPaused ? (
              <View style={styles.pauseIcon}>
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
            ) : isPaused ? (
              <Ionicons name="stop" size={32} color={Colors.dark} />
            ) : (
              <View style={styles.playIcon} />
            )}
          </Pressable>
        </View>

        {isRunning && !isPaused && (
          <View style={styles.liveDot}>
            <Animated.View
              style={[
                styles.liveDotPulse,
                { transform: [{ scale: pulseAnim }], opacity: pulseOpacity },
              ]}
            />
            <View style={styles.liveDotCore} />
            <Text style={styles.liveText}>EN COURS</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function StatCard({
  value,
  unit,
  label,
  highlight = false,
}: {
  value: string;
  unit: string;
  label: string;
  highlight?: boolean;
}) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statValueRow}>
        <Text style={[styles.statValue, highlight && styles.statValueHighlight]}>
          {value}
        </Text>
        {unit ? <Text style={styles.statUnit}>{unit}</Text> : null}
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    zIndex: 10,
  },
  appTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    letterSpacing: 8,
    color: Colors.primary,
  },
  menuBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  gpxBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(14,14,14,0.92)",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: GPX_TRACE_COLOR + "55",
    zIndex: 10,
  },
  gpxBannerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GPX_TRACE_COLOR,
  },
  gpxBannerText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.textPrimary,
  },
  gpxBannerClose: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
  },
  menuOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  menuSheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#141414",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 48,
    paddingTop: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderColor: Colors.darkBorder,
  },
  menuHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.darkBorder,
    alignSelf: "center",
    marginBottom: 16,
  },
  menuTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    marginBottom: 16,
  },
  menuTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: Colors.textPrimary,
  },
  menuCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
  },
  menuDivider: {
    height: 1,
    backgroundColor: Colors.darkBorder,
    marginVertical: 4,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  menuItemPressed: {
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  menuItemDisabled: {
    opacity: 0.45,
  },
  menuItemIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,230,118,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemIconDisabled: {
    backgroundColor: Colors.darkCard,
  },
  menuItemIconGpx: {
    backgroundColor: GPX_TRACE_COLOR + "22",
  },
  menuItemContent: {
    flex: 1,
    gap: 2,
  },
  menuItemLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
  menuItemLabelDisabled: {
    color: Colors.textSecondary,
  },
  menuItemSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: Colors.textTertiary,
  },
  comingSoonBadge: {
    backgroundColor: Colors.darkCard,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  comingSoonText: {
    fontFamily: "Inter_500Medium",
    fontSize: 10,
    color: Colors.textTertiary,
    letterSpacing: 0.3,
  },
  permissionBanner: {
    position: "absolute",
    left: 20,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,0,0,0.8)",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.warning,
    zIndex: 10,
  },
  permissionText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.warning,
  },
  statsPanel: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(10,10,10,0.92)",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 20,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: Colors.darkBorder,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  statCard: {
    flex: 1,
    alignItems: "center",
  },
  statValueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 2,
  },
  statValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  statValueHighlight: { color: Colors.primary },
  statUnit: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  statLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  secondaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
    backgroundColor: Colors.darkCard,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  paceBlock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flex: 1,
  },
  paceLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
  },
  paceValue: {
    fontFamily: "Inter_600SemiBold",
    color: Colors.textPrimary,
  },
  stepsBlock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  stepsLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
  },
  stepsValue: {
    fontFamily: "Inter_600SemiBold",
    color: Colors.primary,
  },
  stepsUnavailable: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textTertiary,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    marginBottom: 12,
  },
  mainBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
  mainBtnRunning: {
    backgroundColor: Colors.warning ?? "#FFC107",
  },
  mainBtnStop: {
    backgroundColor: Colors.accent,
  },
  pauseIcon: {
    flexDirection: "row",
    gap: 6,
  },
  pauseBar: {
    width: 5,
    height: 22,
    borderRadius: 3,
    backgroundColor: Colors.dark,
  },
  playIcon: {
    width: 0,
    height: 0,
    borderTopWidth: 14,
    borderBottomWidth: 14,
    borderLeftWidth: 22,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: Colors.dark,
    marginLeft: 4,
  },
  resumeBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.85,
  },
  liveDot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 4,
  },
  liveDotPulse: {
    position: "absolute",
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.primary,
    left: -16,
  },
  liveDotCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    marginRight: 4,
  },
  liveText: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: Colors.primary,
    letterSpacing: 2,
  },
});

const mapStyle = [
  { elementType: "geometry", stylers: [{ color: "#0a0a0a" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#757575" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a0a" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1a1a1a" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#212121" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#252525" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#1a1a1a" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#000000" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#3d3d3d" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#1a1a1a" }] },
];
