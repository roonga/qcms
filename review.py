import pathlib
import sys

ROOT = pathlib.Path("/home/ravi/src/qcms-wt/panel-resize2")


def patch(rel, pairs):
    path = ROOT / rel
    text = path.read_text(encoding="utf-8")
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f"{rel}: expected exactly one match for:\n{old!r}\ngot {text.count(old)}")
        text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")
    print("patched", rel)


# Review item 2: show and close remember the operator's stored width, not the clamped one.
patch(
    "apps/admin/components/agent/assistant-dock.tsx",
    [
        (
            """      sheet,
      shown,
      working,
    ],""",
            """      sheet,
      shown,
      width,
      working,
    ],""",
        )
    ],
)

# Review item 1: a resize commits on the next animation frame, so every read of a width that an
# action has just changed polls instead of taking one shot.
patch(
    "apps/admin/e2e/agent-launcher.pw.ts",
    [
        (
            """  await dragEdge(page, edge, -64);
  const dragged = Number(await edge.getAttribute("aria-valuenow"));
  expect(dragged, "a drag away from the content widens the dock by what the pointer moved").toBe(
    384,
  );
  expect((await tracks(page)).panel, "the track follows the drag").toBe(dragged);
  expect(await sideways(page), "the drag leaves no sideways scroll").toBeLessThanOrEqual(0);""",
            """  await dragEdge(page, edge, -64);
  await expect(
    edge,
    "a drag away from the content widens the dock by what the pointer moved",
  ).toHaveAttribute("aria-valuenow", "384");
  await expect
    .poll(async () => (await tracks(page)).panel, { message: "the track follows the drag" })
    .toBe(384);
  await expect
    .poll(() => sideways(page), { message: "the drag leaves no sideways scroll" })
    .toBeLessThanOrEqual(0);""",
        ),
        (
            """  expect(await now(), "the remembered width is clamped on load").toBeLessThanOrEqual(CEILING);
  expect(await sideways(page), "and the page does not scroll sideways").toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1547, height: 900 });
  await expect(edge, "a window with room again shows the remembered width").toHaveAttribute(
    "aria-valuenow",
    "560",
  );
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1025, height: 900 });
  expect(await now(), "narrowing the window clamps it again").toBeLessThanOrEqual(CEILING);
  await edge.focus();
  await edge.press("End");
  expect(await now(), "End reaches the clamp, not the panel's maximum").toBeLessThanOrEqual(
    CEILING,
  );
  expect(await sideways(page)).toBeLessThanOrEqual(0);""",
            """  await expect
    .poll(now, { message: "the remembered width is clamped on load" })
    .toBeLessThanOrEqual(CEILING);
  await expect
    .poll(() => sideways(page), { message: "and the page does not scroll sideways" })
    .toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1547, height: 900 });
  await expect(edge, "a window with room again shows the remembered width").toHaveAttribute(
    "aria-valuenow",
    "560",
  );
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1025, height: 900 });
  await expect
    .poll(now, { message: "narrowing the window clamps it again" })
    .toBeLessThanOrEqual(CEILING);
  await edge.focus();
  await edge.press("End");
  await expect
    .poll(async () => (await now()) === Number(await edge.getAttribute("aria-valuemax")), {
      message: "End reaches this window's ceiling, not the panel's maximum",
    })
    .toBe(true);
  await expect.poll(now).toBeLessThanOrEqual(CEILING);
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);""",
        ),
    ],
)

patch(
    "apps/admin/e2e/agent-panel-resize.pw.ts",
    [
        (
            """    const panel = await widthOf(page, "#qcms-assistant-panel");
    const content = await widthOf(page, "main#main-content");
    const at = `at ${String(width)}px`;
    expect(
      Math.abs(Number(await edge.getAttribute("aria-valuenow")) - panel),
      `the value is the width it paints ${at}`,
    ).toBeLessThanOrEqual(1);
    expect(content, `the content column keeps its minimum ${at}`).toBeGreaterThanOrEqual(
      PANEL_CONTENT_MIN_WIDTH,
    );
    expect(await sideways(page), `the page does not scroll sideways ${at}`).toBeLessThanOrEqual(0);""",
            """    const at = `at ${String(width)}px`;
    await expect
      .poll(async () => Math.abs(Number(await edge.getAttribute("aria-valuenow")) - (await widthOf(page, "#qcms-assistant-panel"))), {
        message: `the value is the width it paints ${at}`,
      })
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() => widthOf(page, "main#main-content"), {
        message: `the content column keeps its minimum ${at}`,
      })
      .toBeGreaterThanOrEqual(PANEL_CONTENT_MIN_WIDTH);
    await expect
      .poll(() => sideways(page), { message: `the page does not scroll sideways ${at}` })
      .toBeLessThanOrEqual(0);""",
        ),
        (
            """    const pane = await widthOf(page, ".qcms-builder__pane--assistant");
    const preview = await widthOf(page, ".qcms-builder__pane--preview");
    expect(
      Math.abs(Number(await edge.getAttribute("aria-valuenow")) - pane),
      `the value is the width it paints ${at}`,
    ).toBeLessThanOrEqual(1);
    expect(
      preview,
      `the preview keeps its minimum at the pane's widest ${at}`,
    ).toBeGreaterThanOrEqual(BUILDER_PREVIEW_MIN_WIDTH);
    expect(await sideways(page), `the page does not scroll sideways ${at}`).toBeLessThanOrEqual(0);""",
            """    await expect
      .poll(async () => Math.abs(Number(await edge.getAttribute("aria-valuenow")) - (await widthOf(page, ".qcms-builder__pane--assistant"))), {
        message: `the value is the width it paints ${at}`,
      })
      .toBeLessThanOrEqual(1);
    await expect
      .poll(() => widthOf(page, ".qcms-builder__pane--preview"), {
        message: `the preview keeps its minimum at the pane's widest ${at}`,
      })
      .toBeGreaterThanOrEqual(BUILDER_PREVIEW_MIN_WIDTH);
    await expect
      .poll(() => sideways(page), { message: `the page does not scroll sideways ${at}` })
      .toBeLessThanOrEqual(0);""",
        ),
    ],
)
