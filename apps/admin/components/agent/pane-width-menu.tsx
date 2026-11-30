"use client";

import { useId, useState, type ReactNode } from "react";

import { Menu } from "@/components/kit";
import { AssistTip, useAssistTip } from "@/components/forms/assist-tip";
import { menuClasses } from "@/components/menu-slots";
import { PANEL_WIDTH_CHOICES } from "@/lib/agent/panel";
import { t, type MessageKey } from "@/lib/i18n/en";

const WIDTH_MENU = menuClasses("qcms-assist-iconbtn__button");

function widthLabel(choice: number): string {
  return t(`agent.width.${String(choice)}` as MessageKey);
}

/** The kit Menu renders its header outside `role="menu"`, so the menu is pointed at it here. */
function describeMenu(note: HTMLElement | null): void {
  if (note === null) return;
  for (let scope = note.parentElement; scope !== null; scope = scope.parentElement) {
    const menu = scope.querySelector('[role="menu"]');
    if (menu !== null) {
      menu.setAttribute("aria-describedby", note.id);
      return;
    }
  }
}

/** The popover is portalled, so its events bubble here through React but are not inside the span. */
function fromTrigger(event: { readonly currentTarget: Element; readonly target: EventTarget }) {
  return event.target instanceof Node && event.currentTarget.contains(event.target);
}

/**
 * The assistant's Help control, the same menu in the dock and in the builder pane: a popover of
 * width rows, so opening it moves nothing the reader is looking at.
 */
export function PaneWidthMenu({
  menuLabel,
  width,
  limit,
  testId,
  header,
  onResize,
}: {
  readonly menuLabel: string;
  readonly width: number;
  /** The widest the panel may be here; a wider row is offered as unavailable, not hidden. */
  readonly limit: number;
  readonly testId: string;
  /** A sentence above the rows, for a panel with a keyboard shortcut to name. */
  readonly header?: string;
  readonly onResize: (next: number) => void;
}): ReactNode {
  const tip = useAssistTip();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerId = useId();
  const tooWide = PANEL_WIDTH_CHOICES.filter((choice) => choice > limit);

  return (
    <span
      className="qcms-assist-iconbtn"
      data-testid={testId}
      {...tip.hover}
      onFocus={(event) => {
        if (fromTrigger(event)) tip.control.onFocus();
      }}
      onBlur={(event) => {
        if (fromTrigger(event)) tip.control.onBlur();
      }}
      onKeyDown={(event) => {
        if (fromTrigger(event)) tip.control.onKeyDown(event);
      }}
    >
      <Menu
        triggerLabel={t("agent.help")}
        trigger={
          <span aria-hidden="true" className="qcms-assist-iconbtn__icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3V13" strokeLinecap="round" />
              <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
            </svg>
          </span>
        }
        menuLabel={menuLabel}
        classNames={WIDTH_MENU}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[String(width)]}
        disabledKeys={tooWide.map(String)}
        {...(header === undefined
          ? {}
          : {
              header: (
                <p id={headerId} ref={describeMenu}>
                  {header}
                </p>
              ),
            })}
        onOpenChange={(open) => {
          setMenuOpen(open);
          if (open) tip.dismiss();
        }}
        onAction={(key) => {
          const next = PANEL_WIDTH_CHOICES.find((choice) => String(choice) === key);
          if (next !== undefined) onResize(next);
        }}
        items={PANEL_WIDTH_CHOICES.map((choice) => ({
          id: String(choice),
          label:
            choice > limit
              ? t("agent.width.tooWide", { label: widthLabel(choice) })
              : widthLabel(choice),
        }))}
      />
      {tip.open && !menuOpen && <AssistTip text={t("agent.help")} />}
    </span>
  );
}
