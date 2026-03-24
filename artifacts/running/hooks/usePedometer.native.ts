import { Pedometer } from "expo-sensors";
import { useEffect, useRef, useState } from "react";

export function usePedometer(active: boolean) {
  const [steps, setSteps] = useState(0);
  const [available, setAvailable] = useState(false);
  const subRef = useRef<{ remove: () => void } | null>(null);
  const stepsRef = useRef(0);

  useEffect(() => {
    Pedometer.isAvailableAsync()
      .then((ok) => setAvailable(ok))
      .catch(() => setAvailable(false));
  }, []);

  useEffect(() => {
    if (active && available) {
      stepsRef.current = 0;
      setSteps(0);
      subRef.current = Pedometer.watchStepCount((result) => {
        stepsRef.current = result.steps;
        setSteps(result.steps);
      });
    } else {
      subRef.current?.remove();
      subRef.current = null;
      if (!active) {
        stepsRef.current = 0;
        setSteps(0);
      }
    }
    return () => {
      subRef.current?.remove();
      subRef.current = null;
    };
  }, [active, available]);

  return { steps, available, stepsRef };
}
