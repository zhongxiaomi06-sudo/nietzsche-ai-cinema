import { useEffect, useRef } from "react";

const layers: HTMLElement[] = [];

// Keep keyboard focus in the active layer, including a card over the drawer.
export function useFocus<T extends HTMLElement>(active: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const onClose = useRef(close);
  onClose.current = close;
  useEffect(() => {
    if (!active || !ref.current) return;
    const root = ref.current;
    layers.push(root);
    const before = document.activeElement as HTMLElement;
    const elements = () => Array.from(root.querySelectorAll<HTMLElement>(
      "button:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex='0']"
    )).filter(el => el.getClientRects().length);
    (root.querySelector<HTMLElement>("[data-focus]") ?? elements()[0])?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (layers[layers.length - 1] !== root) return;
      if (e.key === "Escape") { e.preventDefault(); onClose.current(); return; }
      if (e.key !== "Tab") return;
      const items = elements();
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (index < 0 || (e.shiftKey ? index === 0 : index === items.length - 1)) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0]?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      layers.splice(layers.indexOf(root), 1);
      before?.focus?.({ preventScroll: true });
    };
  }, [active]);
  return ref;
}
