import { useEffect, useState } from "react";

export function useMediaQuery(width: number) {
  const [targetReached, setTargetReached] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${width}px)`);

    const updateTarget = (e: MediaQueryListEvent | MediaQueryList) => {
      setTargetReached(e.matches);
    };

    updateTarget(media);

    media.addEventListener("change", updateTarget);
    return () => media.removeEventListener("change", updateTarget);
  }, [width]);

  return targetReached;
}
