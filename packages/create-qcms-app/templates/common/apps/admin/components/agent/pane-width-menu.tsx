"use client";

import type { ReactNode } from "react";

import { Menu } from "@/components/kit";
import { menuClasses } from "@/components/menu-slots";
import { PANEL_WIDTH_CHOICES } from "@/lib/agent/panel";
import { t, type MessageKey } from "@/lib/i18n/en";

const WIDTH_MENU = menuClasses("qcms-assist-iconbtn__button");

function widthLabel(choice: number): string {
  return t(`agent.width.${String(choice)}` as MessageKey);
}

/**
 * The assistant's Help control, the same menu in the dock and in the builder pane: a popover of
 * width rows, so opening it moves nothing the reader is looking at.
 */
export function PaneWidthMenu({
  menuLabel,
  width,
  testId,
  header,
  onResize,
}: {
  readonly menuLabel: string;
  readonly width: number;
  readonly testId: string;
  /** A sentence above the rows, for a panel with a keyboard shortcut to name. */
  readonly header?: string;
  readonly onResize: (next: number) => void;
}): ReactNode {
  return (
    <span className="qcms-assist-iconbtn" data-testid={testId}>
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
        {...(header === undefined ? {} : { header: <p>{header}</p> })}
        onAction={(key) => {
          const next = PANEL_WIDTH_CHOICES.find((choice) => String(choice) === key);
          if (next !== undefined) onResize(next);
        }}
        items={PANEL_WIDTH_CHOICES.map((choice) => ({
          id: String(choice),
          label: widthLabel(choice),
        }))}
      />
    </span>
  );
}
