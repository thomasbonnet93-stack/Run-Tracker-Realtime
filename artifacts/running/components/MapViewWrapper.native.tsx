import React from "react";
import MapView, { Polyline } from "react-native-maps";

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
  mapRef?: React.RefObject<MapView>;
  children?: React.ReactNode;
};

type PolylineProps = {
  coordinates: MapCoordinate[];
  strokeColor?: string;
  strokeWidth?: number;
  lineCap?: string;
  lineJoin?: string;
};

export function MapViewWrapper({ mapRef, ...props }: Props) {
  return <MapView ref={mapRef} {...props} />;
}

export function PolylineWrapper(props: PolylineProps) {
  return <Polyline {...(props as any)} />;
}
