/* eslint-disable no-undef -- this module's one export is serialized into the browser by
   page.evaluate, so it reads DOM globals that Node never provides. */
// @ts-check
/** @param {string} attribute */
export function isHydrated(attribute) {
  return document.documentElement.hasAttribute(attribute);
}

/** @param {number} index */
export function cardHasSettled(index) {
  const card = document.querySelectorAll(".qcms-acard")[index];
  if (card === undefined) return true;
  const state = card.querySelector(".qcms-acard__head .qcms-acard__state")?.getAttribute("data-s");
  return state !== "running" && state !== "proposed";
}

/**
 * @typedef {{ role: string; text: string | null; thinking: (string | null)[];
 *   steps: { label: string | null; state: string | null }[] }} PanelTurn
 */

/**
 * One read of everything the assistant panel shows, so the transcript and the error roll-up
 * describe the same moment on the page.
 */
export function readPanel() {
  /** @param {Element | null | undefined} node */
  const text = (node) =>
    node === null || node === undefined ? null : /** @type {HTMLElement} */ (node).innerText.trim();

  /**
   * @param {Element} turn
   * @returns {PanelTurn[]}
   */
  const assistantTurn = (turn) => {
    const segments = turn.querySelector(".qcms-assistant__segments");
    if (segments === null) return [];
    const prose = [...segments.children]
      .filter(
        (child) =>
          !child.matches(
            "p.qcms-assistant__speaker, details.qcms-assist-think, ol.qcms-assist-steps",
          ),
      )
      .map((child) => text(child))
      .filter((line) => line !== null && line !== "")
      .join("\n\n");
    return [
      {
        role: "assistant",
        text: prose,
        thinking: [...segments.querySelectorAll(".qcms-assist-think__body")].map((node) =>
          text(node),
        ),
        steps: [...segments.querySelectorAll(".qcms-assist-steps > li")].map((step) => ({
          label: text([...step.querySelectorAll("span")][1]),
          state: step.getAttribute("data-state"),
        })),
      },
    ];
  };

  /** @param {Element} step */
  const planStep = (step) => ({
    state: step.getAttribute("data-s"),
    title: text(step.querySelector(".qcms-acard__what")),
    details: text(step.querySelector(".qcms-acard__args")),
    notes: [...step.querySelectorAll(".qcms-acard__note")].map((note) => text(note)),
    issues: [...step.querySelectorAll(".qcms-acard__advisory li")].map((issue) => ({
      code: issue.getAttribute("data-issue-code"),
      message: text(issue),
    })),
    revealed: text(step.querySelector(".qcms-acard__reveal code")),
  });

  /**
   * `index` is the card's position among the cards on the page, which is what every later
   * step addresses it by.
   *
   * @param {Element} card
   * @param {number} index
   */
  const planCard = (card, index) => {
    const head = card.querySelector(".qcms-acard__head .qcms-acard__state");
    const title = text(card.querySelector(".qcms-acard__title"));
    const steps = [...card.querySelectorAll(".qcms-acard__step")].map((step) => planStep(step));
    return {
      index,
      title,
      state: head?.getAttribute("data-s") ?? null,
      stateLabel: text(head),
      irreversible: text(card.querySelector('.qcms-acard__band[data-kind="irreversible"]')),
      reason: text(card.querySelector(".qcms-acard__reason q")),
      typedHint: text(card.querySelector(".qcms-acard__typed .qcms-field__hint")),
      result: text(card.querySelector(".qcms-acard__result")),
      // A card with one step is headed by that step, which does not repeat the heading in its
      // own row; read the heading as the step's title rather than reporting it as untitled.
      steps: steps.map((step) =>
        steps.length === 1 && step.title === null ? { ...step, title } : step,
      ),
    };
  };

  return {
    context: text(document.querySelector('[data-testid="qcms-assistant-context"]')),
    panelError: text(document.querySelector('[data-testid="qcms-assistant-error"]')),
    // The streaming turn is a placeholder, not a reply: reading it records "the assistant is
    // working" as what the assistant said. A caller waits for the stream before reading.
    streaming: document.querySelector('[data-testid="qcms-assistant-streaming"]') !== null,
    turns: [...document.querySelectorAll('[data-testid="qcms-assistant-turns"] > li')]
      .filter((turn) => turn.getAttribute("data-testid") !== "qcms-assistant-streaming")
      .flatMap((turn) =>
        turn.getAttribute("data-role") === "user"
          ? [{ role: "user", text: text(turn), thinking: [], steps: [] }]
          : assistantTurn(turn),
      ),
    cards: [...document.querySelectorAll(".qcms-acard")].map((card, index) =>
      planCard(card, index),
    ),
  };
}
