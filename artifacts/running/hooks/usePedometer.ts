import { useRef, useState } from "react";

export function usePedometer(_active: boolean) {
  const [steps] = useState(0);
  const stepsRef = useRef(0);
  return { steps, available: false, stepsRef };
}
