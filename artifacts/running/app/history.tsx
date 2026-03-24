import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import Colors from "@/constants/colors";
import { RunSession, useRun } from "@/context/RunContext";

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}min`;
  return `${m}min ${s.toString().padStart(2, "0")}s`;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPace(distanceKm: number, durationSec: number): string {
  if (distanceKm < 0.01 || durationSec < 1) return "--:--";
  const secsPerKm = durationSec / distanceKm;
  const m = Math.floor(secsPerKm / 60);
  const s = Math.floor(secsPerKm % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function RunCard({
  session,
  onLongPress,
}: {
  session: RunSession;
  onLongPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => {
        Haptics.selectionAsync();
        router.push({ pathname: "/run-detail", params: { id: session.id } });
      }}
      onLongPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onLongPress();
      }}
      delayLongPress={350}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardIcon}>
          <Ionicons name="walk-outline" size={20} color={Colors.primary} />
        </View>
        <View style={styles.cardTitleBlock}>
          <Text style={styles.cardDate}>{formatDate(session.startTime)}</Text>
          <Text style={styles.cardHint}>Appui long pour les options</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
      </View>

      <View style={styles.cardStats}>
        <CardStat value={session.distanceKm.toFixed(2)} unit="km" label="Distance" />
        <View style={styles.divider} />
        <CardStat value={formatDuration(session.duration)} unit="" label="Durée" />
        <View style={styles.divider} />
        <CardStat
          value={`${formatPace(session.distanceKm, session.duration)}`}
          unit="min/km"
          label="Allure"
        />
        {session.steps > 0 && (
          <>
            <View style={styles.divider} />
            <CardStat
              value={
                session.steps >= 1000
                  ? `${(session.steps / 1000).toFixed(1)}k`
                  : `${session.steps}`
              }
              unit="pas"
              label="Podomètre"
              accent
            />
          </>
        )}
      </View>
    </Pressable>
  );
}

function CardStat({
  value,
  unit,
  label,
  accent = false,
}: {
  value: string;
  unit: string;
  label: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.cardStatItem}>
      <Text style={[styles.cardStatValue, accent && styles.cardStatValueAccent]}>
        {value}
        {unit ? <Text style={styles.cardStatUnit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.cardStatLabel}>{label}</Text>
    </View>
  );
}

function ContextMenu({
  session,
  onClose,
  onDelete,
  onView,
}: {
  session: RunSession | null;
  onClose: () => void;
  onDelete: () => void;
  onView: () => void;
}) {
  if (!session) return null;

  return (
    <Modal
      transparent
      animationType="fade"
      visible={!!session}
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.menuSheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.menuHandle} />

          <View style={styles.menuHeader}>
            <View style={styles.menuIconCircle}>
              <Ionicons name="walk-outline" size={22} color={Colors.primary} />
            </View>
            <View>
              <Text style={styles.menuTitle}>Course</Text>
              <Text style={styles.menuSubtitle}>{formatDate(session.startTime)}</Text>
            </View>
          </View>

          <View style={styles.menuDivider} />

          <Pressable
            style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
            onPress={onView}
          >
            <View style={styles.menuItemIcon}>
              <Ionicons name="eye-outline" size={20} color={Colors.textPrimary} />
            </View>
            <Text style={styles.menuItemLabel}>Voir le détail</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={({ pressed }) => [
              styles.menuItem,
              styles.menuItemDestructive,
              pressed && styles.menuItemPressed,
            ]}
            onPress={onDelete}
          >
            <View style={[styles.menuItemIcon, styles.menuItemIconDestructive]}>
              <Ionicons name="trash-outline" size={20} color={Colors.accent} />
            </View>
            <Text style={[styles.menuItemLabel, styles.menuItemLabelDestructive]}>
              Supprimer cette course
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.cancelBtn, pressed && styles.menuItemPressed]}
            onPress={onClose}
          >
            <Text style={styles.cancelLabel}>Annuler</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const { history, clearHistory, deleteRun } = useRun();
  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? 67 : insets.top;
  const bottomPad = isWeb ? 34 : insets.bottom;

  const [selectedSession, setSelectedSession] = useState<RunSession | null>(null);

  const totalKm = history.reduce((acc, r) => acc + r.distanceKm, 0);
  const totalTime = history.reduce((acc, r) => acc + r.duration, 0);

  const handleClear = useCallback(() => {
    Alert.alert("Effacer tout l'historique ?", "Cette action est irréversible.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Effacer",
        style: "destructive",
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          clearHistory();
        },
      },
    ]);
  }, [clearHistory]);

  const handleDelete = useCallback(() => {
    if (!selectedSession) return;
    const id = selectedSession.id;
    setSelectedSession(null);
    setTimeout(() => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      deleteRun(id);
    }, 200);
  }, [selectedSession, deleteRun]);

  const handleView = useCallback(() => {
    if (!selectedSession) return;
    const id = selectedSession.id;
    setSelectedSession(null);
    setTimeout(() => {
      router.push({ pathname: "/run-detail", params: { id } });
    }, 200);
  }, [selectedSession]);

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Historique</Text>
        {history.length > 0 && (
          <Pressable onPress={handleClear} style={styles.clearBtn}>
            <Ionicons name="trash-outline" size={18} color={Colors.accent} />
          </Pressable>
        )}
      </View>

      {history.length > 0 && (
        <View style={styles.summary}>
          <SummaryItem icon="map-outline" value={`${totalKm.toFixed(2)} km`} label="Total parcouru" />
          <SummaryItem icon="time-outline" value={formatDuration(totalTime)} label="Temps total" />
          <SummaryItem icon="trending-up-outline" value={`${history.length}`} label="Courses" />
        </View>
      )}

      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <RunCard
            session={item}
            onLongPress={() => setSelectedSession(item)}
          />
        )}
        contentContainerStyle={[styles.list, { paddingBottom: bottomPad + 24 }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="walk-outline" size={48} color={Colors.textTertiary} />
            <Text style={styles.emptyTitle}>Aucune course</Text>
            <Text style={styles.emptySubtitle}>
              Lance ta première course pour voir ton historique ici
            </Text>
          </View>
        }
      />

      <ContextMenu
        session={selectedSession}
        onClose={() => setSelectedSession(null)}
        onDelete={handleDelete}
        onView={handleView}
      />
    </View>
  );
}

function SummaryItem({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <View style={styles.summaryItem}>
      <Ionicons name={icon as any} size={18} color={Colors.primary} />
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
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
    flex: 1,
  },
  clearBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
  },
  summary: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: Colors.darkCard,
    marginHorizontal: 20,
    borderRadius: 16,
    paddingVertical: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  summaryItem: {
    alignItems: "center",
    gap: 4,
  },
  summaryValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
  summaryLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  list: {
    paddingHorizontal: 20,
    gap: 12,
  },
  card: {
    backgroundColor: Colors.darkCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.darkBorder,
    overflow: "hidden",
  },
  cardPressed: {
    opacity: 0.75,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.darkBorder,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,230,118,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitleBlock: {
    flex: 1,
  },
  cardDate: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: Colors.textPrimary,
    textTransform: "capitalize",
  },
  cardHint: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textTertiary,
    marginTop: 1,
  },
  cardStats: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  cardStatItem: {
    flex: 1,
    alignItems: "center",
  },
  cardStatValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: Colors.textPrimary,
  },
  cardStatValueAccent: {
    color: Colors.primary,
  },
  cardStatUnit: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: Colors.textSecondary,
  },
  cardStatLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    color: Colors.textSecondary,
    marginTop: 2,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: Colors.darkBorder,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  emptyTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 20,
    color: Colors.textPrimary,
  },
  emptySubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    paddingHorizontal: 40,
    lineHeight: 20,
  },

  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  menuSheet: {
    backgroundColor: "#141414",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 32,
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
    marginBottom: 20,
  },
  menuHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 4,
    marginBottom: 16,
  },
  menuIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,230,118,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  menuTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
  menuSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
    textTransform: "capitalize",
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
  menuItemDestructive: {},
  menuItemPressed: {
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  menuItemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemIconDestructive: {
    backgroundColor: "rgba(255,87,34,0.12)",
  },
  menuItemLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 16,
    color: Colors.textPrimary,
    flex: 1,
  },
  menuItemLabelDestructive: {
    color: Colors.accent,
  },
  cancelBtn: {
    marginTop: 8,
    paddingVertical: 16,
    borderRadius: 14,
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.darkBorder,
  },
  cancelLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: Colors.textPrimary,
  },
});
