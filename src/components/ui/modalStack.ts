import { useEffect, useId, useState } from "react";

const modalListeners = new Set<() => void>();
const openModals: string[] = [];

function syncBodyScrollLock() {
  document.body.style.overflow = openModals.length > 0 ? "hidden" : "";
}

export function useModalStack(isOpen: boolean) {
  const id = useId();
  const [index, setIndex] = useState(-1);

  useEffect(() => {
    if (isOpen) {
      if (!openModals.includes(id)) {
        openModals.push(id);
        syncBodyScrollLock();
        modalListeners.forEach((l) => l());
      }
      return () => {
        const idx = openModals.indexOf(id);
        if (idx !== -1) {
          openModals.splice(idx, 1);
          syncBodyScrollLock();
          modalListeners.forEach((l) => l());
        }
      };
    }
  }, [isOpen, id]);

  useEffect(() => {
    const update = () => {
      setIndex(openModals.indexOf(id));
    };
    update();
    modalListeners.add(update);
    return () => {
      modalListeners.delete(update);
    };
  }, [id]);

  return { index: index !== -1 ? index : 0 };
}
