// "Today": the daily dashboard.

import { h, today, addDays } from "../util.js";
import { icon } from "../icons.js";
import { t, fmtDate, cap } from "../i18n.js";
import { vault, projectBySlug, dayItems, overdueTasks, meetingsOn, unplacedMeetings, pendingActions, isTask, seriesDue, waitingTasks } from "../model.js";
import { taskList, run, quickAdd, meetingPill, eventPill, seriesPill, isScattered } from "../tasks.js";
import { wantEvents, eventsOn } from "../events.js";
import * as A from "../actions.js";
import { pageHeader, section, btn, iconBtn, progress } from "./common.js";
import { go } from "../nav.js";
import { defaultRoute as splitRoute } from "./split.js";
import { newMeetingDialog } from "./dialogs.js";
import { state } from "../state.js";
import { emptyState } from "../ui.js";

export const title = () => t("nav.today");

function greeting() {
  const hr = new Date().getHours();
  return hr < 6 ? t("greet.night") : hr < 13 ? t("greet.morning") : hr < 20 ? t("greet.afternoon") : t("greet.evening");
}

/** Meetings of a day not yet placed in its plan, as draggable pills. */
export function unplaced(date) {
  const ms = unplacedMeetings(date);
  const evs = eventsOn(date);
  const due = seriesDue(date);
  if (!ms.length && !evs.length && !due.length) return null;
  const v = vault();
  return h("div", { class: "unplaced" },
    due.length ? h("div", { class: "unplaced-hint" }, icon("clock", 12), t("series.dueHint")) : null,
    due.length ? h("div", { class: "col-meetings" }, due.map((sd) => seriesPill(sd, date, sd.project ? v.projects.get(sd.project)?.color : null))) : null,
    ms.length ? h("div", { class: "unplaced-hint" }, icon("grip", 12), t("meeting.dragHint")) : null,
    ms.length ? h("div", { class: "col-meetings" }, ms.map((m) => meetingPill(m, m.project ? v.projects.get(m.project)?.color : null))) : null,
    evs.length ? h("div", { class: "unplaced-hint" }, icon("calendar", 12), t("event.hint")) : null,
    evs.length ? h("div", { class: "col-meetings" }, evs.map(eventPill)) : null);
}

export function render(root) {
  const d = today();
  wantEvents(d, addDays(d, 6));
  const v = vault();
  const items = dayItems(d);
  const tasks = items.filter(isTask);
  const done = tasks.filter((x) => x.done).length;
  const overdue = overdueTasks(d);
  const meetings = meetingsOn(d);

  root.append(pageHeader({
    eyebrow: greeting(),
    title: cap(fmtDate(d, "full")),
    subtitle: tasks.length ? t("today.progress", { done, total: tasks.length }) : t("today.nothing"),
    actions: [iconBtn("split", t("split.open"), () => go(splitRoute())), btn(t("meeting.new"), "users", () => newMeetingDialog()), btn(t("quick.title"), "plus", () => quickAdd(), "btn-primary")],
  }));
  if (tasks.length) root.append(progress(done, tasks.length));

  const main = h("div", { class: "today-main" });
  const aside = h("aside", { class: "today-aside" });
  const grid = h("div", { class: "today-grid" }, main, aside);
  root.append(grid);

  // focus on one project: only its tasks, nothing else of the day
  const fp = focus && focus.date === d ? projectBySlug(focus.project) : null;
  if (fp) {
    const mine = items.filter((it) => it.type !== "divider" && A.itemProject(it) === fp.slug);
    const slots = items.filter((it) => it.type === "task" || it.type === "ref");
    const last = mine.length ? slots.indexOf(mine[mine.length - 1]) + 1 : Infinity;
    const hidden = slots.length - mine.length + unplacedMeetings(d).length;
    const open = mine.filter((x) => !(x.action || x).done).length;
    grid.classList.add("is-focus");
    main.append(focusBanner(fp));
    main.append(section(fp.title, [
      taskList(mine, { target: { kind: "day", date: d }, noDrop: true, hideProject: true, addTag: fp.slug, addIndex: last, placeholder: t("focus.addPh", { project: fp.title }) }),
      !open && mine.length ? h("p", { class: "focus-done" }, icon("check", 14), t("focus.allDone", { project: fp.title })) : null,
      hidden ? h("p", { class: "focus-hidden" }, t("focus.hidden", { n: hidden })) : null,
    ], { icon: "target", count: open }));
    return;
  }
  if (focus) setFocus(null);

  if (overdue.length) {
    main.append(section(t("today.overdue"), taskList(overdue, { showDate: true, draggable: true }), {
      cls: "section-alert", icon: "alert", count: overdue.length,
      actions: [btn(t("today.bringAll"), "arrow-right", () => run(A.moveTasks(overdue, { kind: "day", date: d }), t("today.broughtAll", { n: overdue.length })), "btn-sm")],
    }));
  }

  const gather = isScattered(items) ? btn(t("group.gatherShort"), "layers", () => run(A.groupDayByProject(d), t("group.gathered")), "btn-sm btn-ghost") : null;
  if (gather) gather.title = t("group.gatherHint");
  main.append(section(t("today.tasks"), [
    unplaced(d),
    taskList(items, { target: { kind: "day", date: d }, placeholder: t("today.addPh"), empty: null, groups: true, onFocus: (p) => setFocus({ date: d, project: p.slug, since: Date.now() }) }),
  ], { icon: "sun", count: tasks.length - done, actions: [gather, btn(t("meeting.new"), "users", () => newMeetingDialog({ date: d }), "btn-sm btn-ghost")] }));

  // --- aside: short lists (5 each, "see all" expands in place)
  const waiting = waitingTasks().sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
  if (waiting.length) aside.append(shortList("waiting", t("today.waiting"), "clock", waiting, { compact: true, showDate: true, showSource: true }));
  // not planned yet: drag them into the day, or use their menu
  const actions = pendingActions(addDays(d, -30));
  if (actions.length) aside.append(shortList("actions", t("today.meetingActions"), "list-checks", actions, { compact: true, showSource: true }));
  const inboxOpen = v.inbox.items.filter((x) => isTask(x) && !x.done);
  if (inboxOpen.length) aside.append(shortList("inbox", t("nav.inbox"), "inbox", inboxOpen, { compact: true }));

  if (!tasks.length && !overdue.length && !meetings.length && !v.docs.size) {
    main.append(emptyState("sparkles", t("today.emptyTitle"), t("today.emptyText")));
  }
}

/* ------------------------------------------------------------ focus */

const FOCUS_KEY = "panel.focus";
let focus = null;
try { focus = JSON.parse(sessionStorage.getItem(FOCUS_KEY) || "null"); } catch (e) { /* ignore */ }

function setFocus(f) {
  focus = f;
  try { f ? sessionStorage.setItem(FOCUS_KEY, JSON.stringify(f)) : sessionStorage.removeItem(FOCUS_KEY); } catch (e) { /* ignore */ }
  state.render();
}

const elapsed = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min";
};

function focusBanner(p) {
  const time = h("span", { class: "focus-time" }, t("focus.elapsed", { time: elapsed(Date.now() - focus.since) }));
  const timer = setInterval(() => {
    if (!time.isConnected) { clearInterval(timer); return; }
    time.textContent = t("focus.elapsed", { time: elapsed(Date.now() - focus.since) });
  }, 20000);
  return h("div", { class: "focus-banner", "data-color": p.color },
    icon("target", 16),
    h("div", { class: "focus-text" }, h("strong", {}, t("focus.on", { project: p.title })), time),
    btn(t("focus.exit"), "x", () => setFocus(null), "btn-sm"));
}

const expanded = new Set();
const SHORT = 5;

/** A section that shows the first few items and expands in place. */
function shortList(key, title, ic, items, opts) {
  const all = expanded.has(key);
  const more = items.length > SHORT ? h("button", { class: "btn btn-sm btn-ghost show-more", type: "button", onclick: () => { all ? expanded.delete(key) : expanded.add(key); state.render(); } },
    all ? t("common.showLess") : t("common.showAll", { n: items.length })) : null;
  return section(title, [taskList(all ? items : items.slice(0, SHORT), opts), more], { icon: ic, count: items.length });
}
