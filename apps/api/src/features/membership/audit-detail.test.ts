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

  it("names only values shaped like an account id", () => {
    expect(accountsNamedIn('subject="a b" requester=usr_ok target=bad;id')).toEqual(["usr_ok"]);
  });
});
