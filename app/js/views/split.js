// Side by side: two days next to each other (the previous working day and today by default).
// Each side can open a meeting or note, and edit it, while the other side stays where it was.
// Route: #/split/<left>/<right>, each side "YYYY-MM-DD", "YYYY-MM-DD|doc|path" or "YYYY-MM-DD|edit|path".

import { h, today, isISODate, prevWorkday, nextWorkday } from "../util.js";
import { icon } from "../icons.js";
import { t, fmtDate, relDay, cap } from "../i18n.js";
import { dayItems, isTask } from "../model.js";
import { taskList } from "../tasks.js";
import { wantEvents } from "../events.js";
import { unplaced } from "./today.js";
import * as docView from "./doc.js";
import * as editor from "./editor.js";
import { go, route, parseRoute, setRewrite, parseSide as parseSpec, sideKey as specKey } from "../nav.js";
import { state } from "../state.js";

export const live = false; // the app does not rebuild us: refresh() repaints the sides that can be repainted
export const title = () => t("split.title");

const SIDES = ["L", "R"];
const panes = {}; // side -> { key, spec, el, head, body }
let active = "R";

/** The usual way in: the previous working day next to today. */
export const defaultRoute = () => route.split(prevWorkday(today()), today());

function specsOf(r) {
  const right = parseSpec(r.rest[1], today());
  return { L: parseSpec(r.rest[0], prevWorkday(right.date)), R: right };
}

function setSide(side, spec) {
  const s = specsOf(parseRoute());
  s[side] = spec;
  go(route.split(specKey(s.L), specKey(s.R)));
}

/** Documents opened from a side (links, meeting pills, Edit, Done...) stay in that side. */
function rewrite(hash) {
  const m = /^#\/(doc|edit|meet)\/(.+)$/.exec(hash);
  if (!m || parseRoute().name !== "split") return null;
  const path = m[2].split("/").map(decodeURIComponent).join("/");
  const s = specsOf(parseRoute());
  s[active] = { date: s[active].date, mode: m[1] === "doc" ? "doc" : "edit", path };
  return route.split(specKey(s.L), specKey(s.R));
}

const slot = (side) => "split-" + side;

function dispose(side) {
  const p = panes[side];
  if (!p) return;
  if (p.spec.mode === "edit") editor.leave(slot(side));
  delete panes[side];
}

export function leave() {
  if (parseRoute().name === "split") return; // another split route: render() keeps the sides that did not change
  SIDES.forEach(dispose);
  setRewrite(null);
}

/* ------------------------------------------------------------ one side */

function dayHead(side, spec) {
  const d = spec.date;
  const tasks = dayItems(d).filter(isTask);
  const done = tasks.filter((x) => (x.action || x).done).length;
  const picker = h("input", { class: "split-date-input", type: "date", value: d, "aria-label": t("split.pick"),
    onchange: () => isISODate(picker.value) && setSide(side, { date: picker.value, mode: "day", path: "" }) });
  return [
    h("button", { class: "icon-btn", type: "button", title: t("split.prev"), "aria-label": t("split.prev"), onclick: () => setSide(side, { ...spec, date: prevWorkday(d) }) }, icon("chevron-left", 16)),
    h("label", { class: "split-date" + (d === today() ? " is-today" : ""), title: t("split.pick") },
      h("span", { class: "split-rel" }, relDay(d)),
      h("span", { class: "split-full" }, cap(fmtDate(d, "full"))),
      picker),
    h("button", { class: "icon-btn", type: "button", title: t("split.next"), "aria-label": t("split.next"), onclick: () => setSide(side, { ...spec, date: nextWorkday(d) }) }, icon("chevron-right", 16)),
    h("span", { class: "split-spacer" }),
    d !== today() ? h("button", { class: "btn btn-sm btn-ghost", type: "button", onclick: () => setSide(side, { date: today(), mode: "day", path: "" }) }, t("date.today")) : null,
    tasks.length ? h("span", { class: "col-count" + (done === tasks.length ? " complete" : "") }, `${done}/${tasks.length}`) : null,
  ];
}

function docHead(side, spec) {
  return [
    h("button", { class: "btn btn-sm btn-ghost", type: "button", title: t("split.backToDay"), onclick: () => setSide(side, { date: spec.date, mode: "day", path: "" }) },
      icon("arrow-left", 15), h("span", {}, cap(relDay(spec.date)))),
  ];
}

function bodyOf(side, spec) {
  const page = h("div", { class: "page split-page page-" + spec.mode });
  if (spec.mode === "day") {
    const d = spec.date;
    page.append(unplaced(d) || "",
      taskList(dayItems(d), { target: { kind: "day", date: d }, groups: true, placeholder: t("today.addPh") }));
  } else if (spec.mode === "doc") docView.render(page, { name: "doc", arg: spec.path, rest: [] });
  else editor.render(page, { name: "edit", arg: spec.path, rest: [] }, slot(side));
  return page;
}

function build(side, spec) {
  const head = h("div", { class: "split-head" });
  const body = h("div", { class: "split-body", "data-side": side });
  const el = h("section", { class: "split-pane", "data-side": side }, head, body);
  // what you click in a side opens in that side
  const mark = () => { active = side; };
  el.addEventListener("pointerdown", mark, true);
  el.addEventListener("focusin", mark, true);
  el.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href^='#/doc/'], a[href^='#/edit/'], a[href^='#/meet/']");
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    active = side;
    go(a.getAttribute("href"));
  });
  const p = panes[side] = { key: specKey(spec), spec, el, head, body };
  paint(p, side);
  return p;
}

function paint(p, side) {
  const scroll = p.body.scrollTop;
  p.head.replaceChildren(...(p.spec.mode === "day" ? dayHead(side, p.spec) : docHead(side, p.spec)).filter(Boolean));
  p.body.replaceChildren(bodyOf(side, p.spec));
  p.body.scrollTop = scroll;
}

/* ------------------------------------------------------------ screen */

export function render(root, r) {
  setRewrite(rewrite);
  const s = specsOf(r);
  wantEvents(s.L.date < s.R.date ? s.L.date : s.R.date, s.L.date < s.R.date ? s.R.date : s.L.date);
  const grid = h("div", { class: "split" });
  for (const side of SIDES) {
    let p = panes[side];
    if (p && p.key === specKey(s[side])) {
      if (p.spec.mode !== "edit") paint(p, side);
    } else {
      dispose(side);
      p = build(side, s[side]);
    }
    grid.append(p.el);
  }
  root.append(grid);
}

/** Data changed: repaint the days and documents, never an open editor. */
export function refresh() {
  const focus = state.focusKey || document.activeElement?.dataset?.focusKey || null;
  state.focusKey = null;
  for (const side of SIDES) {
    const p = panes[side];
    if (p && p.spec.mode !== "edit") paint(p, side);
  }
  if (focus) document.querySelector(`.split [data-focus-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
