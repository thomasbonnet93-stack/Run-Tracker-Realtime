import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";

export type MapCoordinate = {
  latitude: number;
  longitude: number;
};

export type MapRegion = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

type Props = {
  style?: object;
  initialRegion?: MapRegion;
  showsUserLocation?: boolean;
  customMapStyle?: object[];
  onMapReady?: () => void;
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  pitchEnabled?: boolean;
  rotateEnabled?: boolean;
  mapRef?: React.RefObject<any>;
  children?: React.ReactNode;
};

type PolylineProps = {
  coordinates: MapCoordinate[];
  strokeColor?: string;
  strokeWidth?: number;
  lineCap?: string;
  lineJoin?: string;
};

export function MapViewWrapper({ style, onMapReady }: Props) {
  React.useEffect(() => {
    onMapReady?.();
  }, []);
  return (
    <View style={[style, styles.webMap]}>
      <Ionicons name="map-outline" size={32} color={Colors.textTertiary} />
      <Text style={styles.webMapText}>Carte disponible sur iOS / Android</Text>
    </View>
  );
}

export function PolylineWrapper(_props: PolylineProps) {
  return null;
}

const styles = StyleSheet.create({
  webMap: {
    backgroundColor: Colors.darkCard,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  webMapText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: Colors.textSecondary,
  },
});
