"use client";

import type { ComponentProps, ReactNode } from "react";
import { useContext } from "react";

import { ButtonContext, Button as StackButton, Menu as StackMenu } from "@roonga/qcms-ui/kit";

import { useIsHydrated } from "@/lib/hydrated";

const PRE_HYDRATION = { "aria-disabled": true } as const;

/**
 * Until this component hydrates, a press on a React-only trigger reaches nothing, so the
 * stack buttons beneath say so (issue #1091). Each trigger hydrates on its own, so no
 * shell-wide context changes under a streamed boundary.
 */
function UntilHydrated({ children }: { readonly children: ReactNode }) {
  const hydrated = useIsHydrated();
  const outer = useContext(ButtonContext);
  const slotted = typeof outer === "object" && outer !== null && "slots" in outer;
  const value = hydrated || slotted ? outer : { ...outer, ...PRE_HYDRATION };
  return <ButtonContext.Provider value={value}>{children}</ButtonContext.Provider>;
}

/** A submit or reset button acts natively, so only a React-only trigger is held. */
export function Button(props: ComponentProps<typeof StackButton>) {
  if (props.type === "submit" || props.type === "reset") return <StackButton {...props} />;
  return (
    <UntilHydrated>
      <StackButton {...props} />
    </UntilHydrated>
  );
}

export function Menu(props: ComponentProps<typeof StackMenu>) {
  return (
    <UntilHydrated>
      <StackMenu {...props} />
    </UntilHydrated>
  );
}

export {
  Alert,
  Breadcrumb,
  Card,
  Checkbox,
  ComboBox,
  ComboBoxButton,
  ComboBoxInput,
  ComboBoxLabel,
  ComboBoxListBox,
  ComboBoxOption,
  ComboBoxPopover,
  DatePicker,
  Dialog,
  Form,
  I18nProvider,
  MenuItemText,
  NumberField,
  RadioButton,
  RadioField,
  RadioGroup,
  Select,
  SheetDialog,
  SheetHeading,
  SheetModal,
  SheetOverlay,
  SwitchButton,
  SwitchField,
  Tab,
  Table,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  TextField,
} from "@roonga/qcms-ui/kit";
export type {
  BreadcrumbItem,
  MenuActionEntry,
  MenuClassNames,
  MenuItemEntry,
  SelectItem,
  TableColumn,
  TableRow,
} from "@roonga/qcms-ui/kit";
