// Inbox: tasks without a date. Done ones go to the day they were done; old ones stay hidden.

import { h } from "../util.js";
import { t } from "../i18n.js";
import { vault, P, isTask } from "../model.js";
import { taskList } from "../tasks.js";
import { pageHeader, btn } from "./common.js";
import { go, route } from "../nav.js";
import { state } from "../state.js";

export const title = () => t("nav.inbox");

let showDone = false;

export function render(root) {
  const v = vault();
  const items = v.inbox.items;
  const open = items.filter((x) => isTask(x) && !x.done).length;
  const doneN = items.filter((x) => isTask(x) && x.done).length;
  const actions = [];
  if (doneN) actions.push(btn(showDone ? t("inbox.hideDone") : t("inbox.showDone", { n: doneN }), "check", () => { showDone = !showDone; state.render(); }, "btn-ghost"));
  if (v.docs.has(P.inbox)) actions.push(btn(t("common.openFile"), "file", () => go(route.doc(P.inbox)), "btn-ghost"));
  root.append(pageHeader({ title: t("nav.inbox"), subtitle: t("inbox.subtitle"), actions }));
  root.append(h("div", { class: "narrow" },
    taskList(items, { target: { kind: "inbox" }, hideDone: !showDone, placeholder: t("inbox.addPh") }),
    open === 0 ? h("p", { class: "muted small center pad" }, t("inbox.empty")) : h("p", { class: "muted small pad" }, t("inbox.tip"))));
}
