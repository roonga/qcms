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


patch(
    "apps/admin/components/agent/resize-edge.tsx",
    [
        (
            """  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);""",
            """  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // A second pointer, a pen beside a finger, would otherwise take the drag's origin from the first.
    if (event.button !== 0 || drag.current !== undefined) return;
    event.currentTarget.setPointerCapture(event.pointerId);""",
        )
    ],
)

patch(
    "apps/admin/components/agent/resize-edge.test.tsx",
    [
        (
            """  it("ignores a move from another pointer and a press that is not the primary button", () => {""",
            """  it("holds the first pointer's drag when a second one presses", async () => {
    const onResize = vi.fn();
    const handle = edge("start", onResize);

    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER, clientX: 800 });
    fireEvent.pointerDown(handle, { button: 0, pointerId: POINTER + 1, clientX: 500 });

    fireEvent.pointerMove(handle, { pointerId: POINTER, clientX: 760 });
    await waitFor(() => {
      expect(onResize).toHaveBeenCalledWith(PANEL_DEFAULT_WIDTH + 40);
    });

    fireEvent.pointerUp(handle, { pointerId: POINTER, clientX: 760 });
    expect(document.documentElement.dataset.panelResize).toBeUndefined();
  });

  it("ignores a move from another pointer and a press that is not the primary button", () => {""",
        )
    ],
)
