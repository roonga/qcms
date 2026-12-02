"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { PANEL_DEFAULT_WIDTH, PANEL_MIN_WIDTH, PANEL_WIDTH_STEP } from "@/lib/agent/panel";
import { t } from "@/lib/i18n/en";

/** Which side of the panel the edge sits on, so a pointer moving away from the content widens it. */
export type EdgeSide = "start" | "end";

/**
 * The panel's resize handle: a focusable `role="separator"` the pointer drags and the keyboard
 * steps, shared by the assistant dock and the builder's assistant pane.
 */
export function ResizeEdge({
  side,
  width,
  limit,
  className,
  testId,
  onResize,
}: {
  readonly side: EdgeSide;
  readonly width: number;
  /** The widest the panel may be here, which `End` reaches and the caller also clamps to. */
  readonly limit: number;
  /** The caller's positioning class, which places the edge inside its panel. */
  readonly className: string;
  readonly testId: string;
  readonly onResize: (next: number) => void;
}): ReactNode {
  const toward = side === "start" ? -1 : 1;
  const drag = useRef<
    { readonly pointer: number; readonly from: number; readonly at: number } | undefined
  >(undefined);
  const frame = useRef(0);
  const pending = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    if (frame.current !== 0) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    }
    drag.current = undefined;
    pending.current = undefined;
    delete document.documentElement.dataset.panelResize;
  }, []);

  useEffect(() => stop, [stop]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // A second pointer, a pen beside a finger, would otherwise take the drag's origin from the first.
    if (event.button !== 0 || drag.current !== undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    drag.current = { pointer: event.pointerId, from: event.clientX, at: width };
    // Set before the browser's own mousedown, so the selection this drag would start is off by then.
    document.documentElement.dataset.panelResize = "true";
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const held = drag.current;
    if (held === undefined || held.pointer !== event.pointerId) return;
    pending.current = held.at + toward * (event.clientX - held.from);
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const asked = pending.current;
      pending.current = undefined;
      if (asked !== undefined) onResize(asked);
    });
  };

  const onPointerEnd = (): void => {
    if (drag.current === undefined) return;
    const asked = pending.current;
    stop();
    if (asked !== undefined) onResize(asked);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const asked: Readonly<Record<string, number>> = {
      ArrowLeft: width - toward * PANEL_WIDTH_STEP,
      ArrowRight: width + toward * PANEL_WIDTH_STEP,
      ArrowUp: width + PANEL_WIDTH_STEP,
      ArrowDown: width - PANEL_WIDTH_STEP,
      Home: PANEL_MIN_WIDTH,
      End: limit,
      Enter: PANEL_DEFAULT_WIDTH,
    };
    const next = asked[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onResize(next);
  };

  return (
    <div
      className={`qcms-resize-edge ${className}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t("agent.width.separator")}
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN_WIDTH}
      aria-valuemax={limit}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onDoubleClick={() => {
        onResize(PANEL_DEFAULT_WIDTH);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
    >
      <span aria-hidden="true" className="qcms-resize-edge__grip" />
    </div>
  );
}
