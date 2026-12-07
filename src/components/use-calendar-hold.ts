import { useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

type Hold = { id: number; x: number; y: number; since: number; action: () => void };
const holdDuration = 550;
const movementLimit = 12;

export function useCalendarHold() {
  const pending = useRef<Hold | null>(null);
  const consumed = useRef(false);

  useEffect(() => {
    function reset() {
      pending.current = null;
      consumed.current = false;
    }

    function cancel() {
      pending.current = null;
    }

    function move(event: globalThis.PointerEvent) {
      const hold = pending.current;
      if (hold?.id === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > movementLimit) cancel();
    }

    function release(event: globalThis.PointerEvent) {
      const hold = pending.current;
      if (hold?.id !== event.pointerId) return;
      cancel();
      if (performance.now() - hold.since < holdDuration ||
          Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > movementLimit) return;
      consumed.current = true;
      hold.action();
    }

    function suppressClick(event: globalThis.MouseEvent) {
      // Some mobile browsers synthesize a click after releasing a long press.
      // In particular, it can land on the newly opened menu or its backdrop.
      if (!consumed.current || event.detail === 0) return;
      consumed.current = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    window.addEventListener("pointerdown", reset, true);
    window.addEventListener("pointermove", move, { capture: true, passive: true });
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("scroll", cancel, { capture: true, passive: true });
    window.addEventListener("dragstart", cancel, true);
    window.addEventListener("blur", reset);
    window.addEventListener("click", suppressClick, true);
    return () => {
      window.removeEventListener("pointerdown", reset, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("scroll", cancel, true);
      window.removeEventListener("dragstart", cancel, true);
      window.removeEventListener("blur", reset);
      window.removeEventListener("click", suppressClick, true);
    };
  }, []);

  function start(event: PointerEvent, action: () => void, allowMouse = false) {
    if ((!allowMouse && event.pointerType === "mouse") || !event.isPrimary || event.button !== 0) return;
    pending.current = { id: event.pointerId, x: event.clientX, y: event.clientY, since: performance.now(), action };
  }

  function suppressNativeMenu(event: MouseEvent) {
    const pointer = event.nativeEvent as globalThis.PointerEvent;
    if (!pending.current && !consumed.current && pointer.pointerType !== "touch" && pointer.pointerType !== "pen") return false;
    event.preventDefault();
    return true;
  }

  return { start, suppressNativeMenu };
}
