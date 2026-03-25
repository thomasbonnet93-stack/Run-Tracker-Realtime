import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePedometer } from "../hooks/usePedometer";

export type Coordinate = {
  latitude: number;
  longitude: number;
  altitude?: number;
  timestamp: number;
};

export type RunSession = {
  id: string;
  startTime: number;
  endTime: number;
  duration: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  steps: number;
  coordinates: Coordinate[];
};

type RunState = {
  isRunning: boolean;
  isPaused: boolean;
  startTime: number | null;
  elapsedSeconds: number;
  distanceKm: number;
  currentSpeedKmh: number;
  maxSpeedKmh: number;
  steps: number;
  pedometerAvailable: boolean;
  coordinates: Coordinate[];
  history: RunSession[];
};

type RunContextType = RunState & {
  startRun: () => void;
  pauseRun: () => void;
  resumeRun: () => void;
  stopRun: () => Promise<RunSession | null>;
  addCoordinate: (coord: Coordinate) => void;
  clearHistory: () => void;
  deleteRun: (id: string) => void;
};

const Ctx = createContext<RunContextType | null>(null);

const STORAGE_KEY = "@running_history";

function calcDistance(a: Coordinate, b: Coordinate): number {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  return R * c;
}

export function RunContext({ children }: { children: React.ReactNode }) {
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0);
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(0);
  const [coordinates, setCoordinates] = useState<Coordinate[]>([]);
  const [history, setHistory] = useState<RunSession[]>([]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const pedometerActive = isRunning && !isPaused;
  const { steps, available: pedometerAvailable, stepsRef } = usePedometer(pedometerActive);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          setHistory(JSON.parse(raw));
        } catch {}
      }
    });
  }, []);

  const saveHistory = useCallback(async (sessions: RunSession[]) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  }, []);

  const startRun = useCallback(() => {
    const now = Date.now();
    setIsRunning(true);
    setIsPaused(false);
    setStartTime(now);
    setElapsedSeconds(0);
    setDistanceKm(0);
    setCurrentSpeedKmh(0);
    setMaxSpeedKmh(0);
    setCoordinates([]);

    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const pauseRun = useCallback(() => {
    if (!isRunning || isPaused) return;
    setIsPaused(true);
    if (timerRef.current) clearInterval(timerRef.current);
    setCurrentSpeedKmh(0);
  }, [isRunning, isPaused]);

  const resumeRun = useCallback(() => {
    if (!isRunning || !isPaused) return;
    setIsPaused(false);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, [isRunning, isPaused]);

  const stopRun = useCallback(async (): Promise<RunSession | null> => {
    if (!isRunning || !startTime) return null;
    if (timerRef.current) clearInterval(timerRef.current);

    setIsRunning(false);
    setIsPaused(false);
    setCurrentSpeedKmh(0);

    const finalSteps = stepsRef.current;

    const session: RunSession = {
      id: `run_${Date.now()}`,
      startTime,
      endTime: Date.now(),
      duration: elapsedSeconds,
      distanceKm,
      avgSpeedKmh: elapsedSeconds > 0 ? (distanceKm / elapsedSeconds) * 3600 : 0,
      maxSpeedKmh,
      steps: finalSteps,
      coordinates,
    };

    const updated = [session, ...history];
    setHistory(updated);
    await saveHistory(updated);

    setStartTime(null);
    setElapsedSeconds(0);
    setDistanceKm(0);
    setMaxSpeedKmh(0);
    setCoordinates([]);

    return session;
  }, [isRunning, startTime, elapsedSeconds, distanceKm, maxSpeedKmh, coordinates, history, saveHistory, stepsRef]);

  const addCoordinate = useCallback((coord: Coordinate) => {
    setCoordinates((prev) => {
      if (prev.length === 0) return [coord];
      const last = prev[prev.length - 1];
      const dist = calcDistance(last, coord);
      const timeDeltaHours = (coord.timestamp - last.timestamp) / 3600000;
      const speed = timeDeltaHours > 0 ? dist / timeDeltaHours : 0;

      setDistanceKm((d) => d + dist);
      setCurrentSpeedKmh(Math.min(speed, 40));
      setMaxSpeedKmh((m) => Math.max(m, Math.min(speed, 40)));

      return [...prev, coord];
    });
  }, []);

  const clearHistory = useCallback(async () => {
    setHistory([]);
    await AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  const deleteRun = useCallback(
    async (id: string) => {
      const updated = history.filter((r) => r.id !== id);
      setHistory(updated);
      await saveHistory(updated);
    },
    [history, saveHistory]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  return (
    <Ctx.Provider
      value={{
        isRunning,
        isPaused,
        startTime,
        elapsedSeconds,
        distanceKm,
        currentSpeedKmh,
        maxSpeedKmh,
        steps,
        pedometerAvailable,
        coordinates,
        history,
        startRun,
        pauseRun,
        resumeRun,
        stopRun,
        addCoordinate,
        clearHistory,
        deleteRun,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useRun() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useRun must be used within RunContext");
  return ctx;
}
