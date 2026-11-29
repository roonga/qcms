import { describe, expect, it } from "vitest";

import { accountsNamedIn, readAuditDetail, textField } from "./audit-detail.js";

describe("an audit row's detail", () => {
  it("names only the account its own field holds, whatever a group name spells out", () => {
    expect(
      accountsNamedIn(
        "roles=forms.editor environments= subject=usr_real group=Readers subject=usr_victim",
      ),
    ).toEqual(["usr_real"]);
    expect(
      accountsNamedIn(
        `roles=forms.editor environments= subject=usr_real ${textField("group", "Readers subject=usr_victim")}`,
      ),
    ).toEqual(["usr_real"]);
  });

  it("lets the first of a repeated key win", () => {
    expect(readAuditDetail("subject=usr_real subject=usr_victim").get("subject")).toBe("usr_real");
  });

  it("stops reading a legacy row at its unquoted typed value", () => {
    const read = readAuditDetail(
      "roles=forms.editor environments= subject=usr_real group=Readers subject=usr_victim suspended=1",
    );
    expect(read.get("subject")).toBe("usr_real");
    expect(read.get("group")).toBe("Readers");
    expect(read.has("suspended")).toBe(false);
    expect(
      readAuditDetail("group=created name=Response viewers roles=forms.viewer").get("name"),
    ).toBe("Response viewers");
  });

  it("reads a quoted value whole, spaces, equals signs and quotes included", () => {
    const name = 'Readers subject=usr_victim "x" end';
    const read = readAuditDetail(`subject=usr_real ${textField("group", name)} suspended=1`);
    expect(read.get("group")).toBe(name);
    expect(read.get("suspended")).toBe("1");
    expect(
      accountsNamedIn(`setting=name from="old" to=${JSON.stringify("new subject=usr_x end")}`),
    ).toEqual([]);
  });

  it("takes group= as the act only when it opens the row", () => {
    const legacy =
      "roles=forms.editor environments= subject=usr_real group=created suspended=1 approver=usr_other";
    const read = readAuditDetail(legacy);
    expect(read.get("group")).toBe("created");
    expect(read.has("suspended")).toBe(false);
    expect(read.has("approver")).toBe(false);
    expect(accountsNamedIn(legacy)).toEqual(["usr_real"]);
    expect(
      accountsNamedIn("subject=usr_real group=deleted requester=usr_x target=usr_y approver=usr_z"),
    ).toEqual(["usr_real"]);
    expect(readAuditDetail('group=created name="Readers" roles=forms.viewer').get("roles")).toBe(
      "forms.viewer",
    );
  });

  it("names only values shaped like an account id", () => {
    expect(accountsNamedIn('subject="a b" requester=usr_ok target=bad;id')).toEqual(["usr_ok"]);
  });
});
