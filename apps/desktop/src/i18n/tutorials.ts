import { useEffect } from "react";
import { useTranslation, type MessageKey } from "./index";

/** Teaching text stays on existing controls; transcripts and form values are untouched. */
export function useTutorialHints(): void {
  const { t } = useTranslation();
  useEffect(() => {
    const rules: readonly (readonly [string, MessageKey])[] = [
      ['[data-local-tutorial="model"]', "tutorial.model"],
      ['[data-local-tutorial="thinking"]', "tutorial.thinking"],
      [
        'textarea[data-testid="composer"], textarea[data-testid="new-thread-prompt"]',
        "tutorial.composer",
      ],
      [".composer__attach", "tutorial.attach"],
      ['[data-testid="send"]', "tutorial.send"],
      [".context-meter__ring", "tutorial.context"],
      [".file-explorer", "tutorial.files"],
    ];
    const labels: readonly (readonly [MessageKey, MessageKey])[] = [
      ["local.copy009", "tutorial.newThread"],
      ["local.copy024", "tutorial.attach"],
      ["local.copy026", "tutorial.stop"],
      ["local.copy091", "tutorial.review"],
      ["local.copy160", "tutorial.local"],
      ["local.copy161", "tutorial.worktree"],
      ["local.copy108", "tutorial.openFolder"],
      ["local.copy097", "tutorial.skills"],
      ["local.copy223", "tutorial.terminal"],
    ];
    const descriptions = new Map(labels.map(([label, help]) => [t(label), t(help)]));
    const touched = new Map<
      HTMLElement,
      { title: string; full: string; description: string | null }
    >();
    const show = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const element = event.target.closest<HTMLElement>(
        'button,textarea,input,select,a,[role="button"]',
      );
      if (!element) return;
      const rule = rules.find(([selector]) => element.matches(selector));
      const label = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();
      const help = rule ? t(rule[1]) : descriptions.get(label);
      if (!help) return;
      const previous = touched.get(element);
      if (previous && element.title === previous.full) return;
      const title = element.title;
      const full = title ? `${title}\n${help}` : help;
      touched.set(element, { title, full, description: element.getAttribute("aria-description") });
      element.title = full;
      element.setAttribute("aria-description", help);
    };
    document.addEventListener("pointerover", show, { passive: true });
    document.addEventListener("focusin", show);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      for (const [element, before] of touched) {
        if (element.title !== before.full) continue;
        element.title = before.title;
        if (before.description === null) element.removeAttribute("aria-description");
        else element.setAttribute("aria-description", before.description);
      }
    };
  }, [t]);
}
