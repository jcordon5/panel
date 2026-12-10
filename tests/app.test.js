// Unit + flow tests for the browser code. Run: node --test tests/
// No dependencies: a tiny in-memory fake of the server API replaces fetch.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// ---- minimal browser globals used by the modules
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
if (!globalThis.navigator) globalThis.navigator = { language: "es-ES" };

// ---- fake server
const disk = new Map();
const etag = (s) => "e" + [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : {};
  const ok = (o) => ({ ok: true, status: 200, statusText: "OK", json: async () => ({ ok: true, ...o }) });
  const err = (status, o) => ({ ok: false, status, statusText: "ERR", json: async () => ({ ok: false, ...o }) });
  switch (url) {
    case "/api/info": return ok({ app: "panel", vault: "/tmp/v", vaultName: "v", empty: disk.size === 0 });
    case "/api/files": {
      const dirs = new Set();
      for (const p of disk.keys()) { const parts = p.split("/"); for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/")); }
      return ok({ files: [...disk.entries()].map(([path, c]) => ({ path, mtime: c.length, size: c.length })), dirs: [...dirs] });
    }
    case "/api/read": return ok({ files: Object.fromEntries(body.paths.map((p) => [p, disk.has(p) ? { content: disk.get(p), etag: etag(disk.get(p)), mtime: 1, size: 1 } : null])) });
    case "/api/write": {
      const cur = disk.has(body.path) ? disk.get(body.path) : null;
      if (body.create && cur !== null) return err(409, { reason: "exists" });
      if ("etag" in body && body.etag !== (cur === null ? null : etag(cur))) return err(409, { reason: "conflict", etag: cur === null ? null : etag(cur), content: cur });
      disk.set(body.path, body.content);
      return ok({ path: body.path, etag: etag(body.content), mtime: 2, size: body.content.length });
    }
    case "/api/write-bytes": { disk.set(body.path, Buffer.from(body.data, "base64").toString("utf8")); return ok({ path: body.path }); }
    case "/api/delete": { for (const p of [...disk.keys()]) if (p === body.path || p.startsWith(body.path + "/")) disk.delete(p); return ok({}); }
    case "/api/move": {
      if (disk.has(body.to)) return err(409, { reason: "exists" });
      for (const [p, c] of [...disk.entries()]) if (p === body.from || p.startsWith(body.from + "/")) { disk.delete(p); disk.set(body.to + p.slice(body.from.length), c); }
      return ok({ path: body.to });
    }
    default: return err(404, {});
  }
};

const backends = await import("../app/js/backends.js");
backends.setBackend(new backends.ServerBackend());
const { parseDoc, setFm } = await import("../app/js/frontmatter.js");
const ops = await import("../app/js/ops.js");
const model = await import("../app/js/model.js");
const md = await import("../app/js/markdown.js");
const store = await import("../app/js/store.js");
const A = await import("../app/js/actions.js");
const { setLang } = await import("../app/js/i18n.js");
const util = await import("../app/js/util.js");
setLang("es");

async function reset(files) {
  disk.clear();
  store.store.files.clear();
  for (const [k, v] of Object.entries(files)) disk.set(k, v);
  await store.sync();
}

const WEEK = `---
type: week
week: 2026-W40
start: 2026-09-28
updated: 2026-09-28
---

# Semana 40

## Lunes · 2026-09-28

- [ ] a
  - detalle a
- [x] b

## Martes · 2026-09-29

## Miércoles · 2026-09-30

### Mañana
- [ ] c

### Tarde

## Jueves · 2026-10-01
`;

/* ------------------------------------------------------------ frontmatter */

test("frontmatter: parse, aliases and lists", () => {
  const d = parseDoc('---\ntitulo: "Reunión: kickoff"\nfecha: 2026-09-14\ntipo: reunion\nasistentes:\n  - Ana\n  - Luis\ntags: [a, "b, c"]\n---\n\n# Hola\n');
  assert.equal(d.fm.title, "Reunión: kickoff");
  assert.equal(d.fm.date, "2026-09-14");
  assert.equal(d.fm.type, "meeting");
  assert.deepEqual(d.fm.attendees, ["Ana", "Luis"]);
  assert.deepEqual(d.fm.tags, ["a", "b, c"]);
  assert.equal(d.bodyLine, 9);
});

test("frontmatter: setFm edits in place, quotes when needed, keeps unknown keys", () => {
  const src = "---\ntitle: A\ncustom: keep me\nlist:\n  - x\n---\nbody\n";
  const out = setFm(src, { title: "B: c", list: ["y", "z"], date: "2026-01-01" });
  assert.equal(out, '---\ntitle: "B: c"\ncustom: keep me\nlist: [y, z]\ndate: 2026-01-01\n---\nbody\n');
  assert.equal(setFm("no fm\n", { title: "T" }), "---\ntitle: T\n---\n\nno fm\n");
  assert.equal(parseDoc(setFm(src, { title: null })).fm.title, undefined);
});

/* ------------------------------------------------------------ model */

test("model: week sections from ISO and legacy weekday headings", () => {
  const lines = "## Lunes 14\n- [ ] x\n## Martes · 2026-09-15\n## Notas\n".split("\n");
  const secs = model.weekSections(lines, 0, "2026-09-14");
  assert.deepEqual(secs.map((s) => s.date), ["2026-09-14", "2026-09-15"]);
});

test("model: blocks include indented details and lazy continuation lines", () => {
  const lines = ["- [ ] a", "  - sub", "", "    more", "continuation", "- [ ] b"];
  assert.equal(model.blockEnd(lines, 0), 5);
  const items = model.containerItems(["### Mañana", ...lines], 0, 7);
  assert.deepEqual(items.map((i) => i.type), ["divider", "task", "task"]);
});

test("model: task text parsing (time + tags)", () => {
  const p = model.parseTaskText("10:30-11 Llamar a Ana #proyecto-x y #otro");
  assert.equal(p.time, "10:30");
  assert.deepEqual(p.tags, ["proyecto-x", "otro"]);
  assert.equal(model.parseTaskText("Issue #123").tags.length, 0);
});

/* ------------------------------------------------------------ ops */

test("ops: insert into empty, end and index positions", () => {
  let lines = WEEK.split("\n");
  const tue = ops.locate(lines, { kind: "day", date: "2026-09-29" }, "weeks/2026-W40.md");
  lines = ops.insertInto(lines, tue, ["- [ ] new"]);
  assert.match(lines.join("\n"), /## Martes · 2026-09-29\n\n- \[ \] new\n\n## Miércoles/);
  const mon = ops.locate(lines, { kind: "day", date: "2026-09-28" }, "weeks/2026-W40.md");
  lines = ops.insertInto(lines, mon, ["- [ ] first"], 0);
  lines = ops.insertInto(lines, ops.locate(lines, { kind: "day", date: "2026-09-28" }, "weeks/2026-W40.md"), ["- [ ] last"]);
  assert.match(lines.join("\n"), /## Lunes · 2026-09-28\n\n- \[ \] first\n- \[ \] a\n  - detalle a\n- \[x\] b\n- \[ \] last\n\n## Martes/);
});

test("ops: extract keeps the whole block and dedents it", () => {
  const lines = ["- [ ] parent", "  - [ ] child", "    - detail", "- [ ] next"];
  const r = ops.extractBlock(lines, 1);
  assert.deepEqual(r.block, ["- [ ] child", "  - detail"]);
  assert.deepEqual(r.lines, ["- [ ] parent", "- [ ] next"]);
});

test("ops: buildBlock / blockText round trip", () => {
  const block = ops.buildBlock("Título\n  - uno\n    - dos\ntexto");
  assert.deepEqual(block, ["- [ ] Título", "    - uno", "      - dos", "  texto"]);
  const lines = [...block];
  const task = model.containerItems(lines, 0, lines.length)[0];
  assert.equal(ops.blockText(task), "Título\n  - uno\n    - dos\ntexto");
});

test("ops: ensureDay inserts a missing day in order", () => {
  const lines = "---\nstart: 2026-09-28\n---\n\n## Lunes · 2026-09-28\n\n## Jueves · 2026-10-01\n".split("\n");
  const out = ops.ensureDay(lines, "2026-09-30", "weeks/2026-W40.md").join("\n");
  assert.match(out, /## Lunes · 2026-09-28\n\n## Miércoles · 2026-09-30\n\n## Jueves/);
});

test("ops: week template has 7 ISO-dated days", () => {
  const txt = ops.weekTemplate("2026-09-28");
  assert.equal((txt.match(/^## .* · \d{4}-\d{2}-\d{2}$/gm) || []).length, 7);
  assert.match(txt, /week: 2026-W40/);
});

test("util: ISO weeks across year boundaries", () => {
  assert.equal(util.weekId("2026-01-01"), "2026-W01");
  assert.equal(util.weekId("2027-01-01"), "2026-W53");
  assert.equal(util.weekStart("2026-W53"), "2026-12-28");
  assert.equal(util.weekStart("2026-W40"), "2026-09-28");
  assert.equal(util.relativePath("projects/a/meetings", "assets/2026-09/x.png"), "../../../assets/2026-09/x.png");
});

/* ------------------------------------------------------------ markdown */

test("markdown: checkboxes are mapped to file lines", () => {
  const src = "intro\n\n```\n- [ ] not a task\n```\n\n- [ ] one\n  - [x] two\n> - [ ] quoted\n";
  const html = md.renderMarkdown(src, { path: "notes/a.md", lineOffset: 10 });
  const lines = [...html.matchAll(/data-line="(\d+)"/g)].map((m) => +m[1]);
  assert.deepEqual(lines, [16, 17, 18]);
});

test("markdown: escapes raw html and unsafe links, supports callouts and highlights", () => {
  const html = md.renderMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n> [!warning] Ojo\n> texto\n\n==hi== <br>');
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes('href="#"'));
  assert.match(html, /callout callout-warning/);
  assert.match(html, /<mark>hi<\/mark> <br>/);
});

/* ------------------------------------------------------------ flows (fake server) */

beforeEach(async () => { await reset({ "weeks/2026-W40.md": WEEK }); });

test("flow: add, toggle, edit, delete and undo", async () => {
  await A.addTask({ kind: "day", date: "2026-09-29" }, "hola #x");
  let t = model.dayTasks("2026-09-29")[0];
  assert.equal(t.text, "hola #x");
  await A.toggleTask(t, true);
  t = model.dayTasks("2026-09-29")[0];
  assert.equal(t.done, true);
  await A.updateTask(t, "adiós\n  - con detalle");
  assert.match(disk.get("weeks/2026-W40.md"), /- \[x\] adiós\n  - con detalle\n/);
  await A.deleteTask(model.dayTasks("2026-09-29")[0]);
  assert.equal(model.dayTasks("2026-09-29").length, 0);
  await store.undo();
  assert.equal(model.dayTasks("2026-09-29").length, 1);
});

test("flow: move across weeks and into the inbox (file created on demand)", async () => {
  const a = model.dayTasks("2026-09-28")[0];
  await A.moveTask(a, { kind: "day", date: "2026-10-07" });
  assert.match(disk.get("weeks/2026-W41.md"), /## Miércoles · 2026-10-07\n\n- \[ \] a\n  - detalle a\n/);
  assert.ok(!/- \[ \] a/.test(disk.get("weeks/2026-W40.md")));
  const moved = model.dayTasks("2026-10-07")[0];
  await A.moveTask(moved, { kind: "inbox" });
  assert.match(disk.get("inbox.md"), /- \[ \] a\n  - detalle a\n/);
  await store.undo();
  assert.equal(model.dayTasks("2026-10-07").length, 1);
});

test("flow: an inbox task marked done goes to today, done, in one undo step", async () => {
  await A.addTask({ kind: "inbox" }, "llamar a Ana\n  - detalle");
  await A.addTask({ kind: "inbox" }, "otra");
  const task = model.vault().inbox.items.find((x) => x.text === "llamar a Ana");
  await A.toggleTask(task, true);
  assert.ok(!/llamar a Ana/.test(disk.get("inbox.md")));
  assert.match(disk.get("inbox.md"), /- \[ \] otra/);
  const done = model.dayTasks(util.today()).find((x) => x.text === "llamar a Ana");
  assert.equal(done.done, true);
  assert.deepEqual(done.details.map((l) => l.trim()), ["- detalle"]);
  await store.undo();
  assert.match(disk.get("inbox.md"), /- \[ \] llamar a Ana\n  - detalle/);
  assert.ok(!model.dayTasks(util.today()).some((x) => x.text === "llamar a Ana"));
});

test("split view: sides parse and round-trip, working days skip the weekend", async () => {
  const nav = await import("../app/js/nav.js");
  assert.equal(util.prevWorkday("2026-12-07"), "2026-12-04"); // Monday -> Friday
  assert.equal(util.nextWorkday("2026-12-04"), "2026-12-07");
  assert.equal(util.prevWorkday("2026-12-10"), "2026-12-09");
  const doc = nav.parseSide("2026-12-09|edit|meetings/a|b.md", "x");
  assert.deepEqual(doc, { date: "2026-12-09", mode: "edit", path: "meetings/a|b.md" });
  assert.equal(nav.sideKey(doc), "2026-12-09|edit|meetings/a|b.md");
  assert.deepEqual(nav.parseSide("", "2026-12-10"), { date: "2026-12-10", mode: "day", path: "" });
  assert.equal(nav.sideKey(nav.parseSide("2026-12-09|doc|", "x")), "2026-12-09");
  assert.match(nav.route.split("2026-12-09|doc|meetings/x y.md", "2026-12-10"), /^#\/split\/2026-12-09%7Cdoc%7Cmeetings%2Fx%20y\.md\/2026-12-10$/);
});

test("flow: reorder inside a day keeps sub-sections", async () => {
  const b = model.dayTasks("2026-09-28")[1];
  await A.moveTask(b, { kind: "day", date: "2026-09-28" }, 0);
  assert.match(disk.get("weeks/2026-W40.md"), /## Lunes · 2026-09-28\n\n- \[x\] b\n- \[ \] a\n  - detalle a\n/);
  await A.addTask({ kind: "day", date: "2026-09-30" }, "d");
  assert.match(disk.get("weeks/2026-W40.md"), /### Mañana\n- \[ \] c\n\n### Tarde\n- \[ \] d\n/);
});

test("flow: external edit between render and write is merged, not lost", async () => {
  const a = model.dayTasks("2026-09-28")[0];
  disk.set("weeks/2026-W40.md", disk.get("weeks/2026-W40.md").replace("# Semana 40\n", "# Semana 40\n\nNota externa\n"));
  await A.toggleTask(a, true);
  const txt = disk.get("weeks/2026-W40.md");
  assert.match(txt, /Nota externa/);
  assert.match(txt, /- \[x\] a/);
});

test("flow: overdue tasks move to today in order", async () => {
  const overdue = model.overdueTasks("2026-10-01");
  assert.deepEqual(overdue.map((t) => t.text), ["a", "c"]);
  await A.moveTasks(overdue, { kind: "day", date: "2026-10-01" });
  assert.deepEqual(model.dayTasks("2026-10-01").map((t) => t.text), ["a", "c"]);
});

test("flow: meetings are created from templates and moved when the project changes", async () => {
  await reset({ "projects/demo/README.md": "---\ntype: project\ntitle: Demo\n---\n", "templates/meeting.md": "---\ntype: meeting\ntitle: {{title}}\ndate: {{date}}\ntime: {{time}}\nproject: {{project}}\n---\n\n# {{title}}\n\nCustom\n" });
  const path = await A.createMeeting({ title: "Kickoff: fase 1", date: "2026-09-29", time: "", project: "demo" });
  assert.equal(path, "projects/demo/meetings/2026-09-29-kickoff-fase-1.md");
  const txt = disk.get(path);
  assert.match(txt, /title: "Kickoff: fase 1"/);
  assert.ok(!/^time:/m.test(txt));
  assert.match(txt, /Custom/);
  const np = await A.setProps(path, { project: null, date: "2026-10-02" });
  assert.equal(np, "meetings/2026-10-02-kickoff-fase-1.md");
  assert.match(disk.get(np), /date: 2026-10-02/);
  assert.ok(!/^project:/m.test(disk.get(np)));
});

/* ------------------------------------------------------------ meetings in the day plan */

test("flow: new meetings are placed in their day by time and can be reordered", async () => {
  await reset({ "weeks/2026-W40.md": WEEK.replace("- [ ] a\n", "- [ ] 09:00 a\n").replace("- [x] b", "- [x] 12:00 b") });
  const p = await A.createMeeting({ title: "Sync", date: "2026-09-28", time: "10:30" });
  assert.match(disk.get("weeks/2026-W40.md"), /- \[ \] 09:00 a\n  - detalle a\n- \[\[2026-09-28-sync\]\]\n- \[x\] 12:00 b/);
  const items = model.dayItems("2026-09-28");
  const ref = items.find((i) => i.type === "ref");
  assert.equal(ref.doc.path, p);
  assert.equal(model.unplacedMeetings("2026-09-28").length, 0);
  // drag the meeting to the top of the day
  await A.dropMeeting(p, ref, { kind: "day", date: "2026-09-28" }, 0);
  assert.match(disk.get("weeks/2026-W40.md"), /## Lunes · 2026-09-28\n\n- \[\[2026-09-28-sync\]\]\n- \[ \] 09:00 a/);
  // a task can be dropped above it
  const b = model.dayTasks("2026-09-28")[1];
  await A.moveTask(b, { kind: "day", date: "2026-09-28" }, 0);
  assert.match(disk.get("weeks/2026-W40.md"), /## Lunes · 2026-09-28\n\n- \[x\] 12:00 b\n- \[\[2026-09-28-sync\]\]/);
});

test("flow: dragging a meeting to another day reschedules it (file + frontmatter + plan)", async () => {
  const p = await A.createMeeting({ title: "Sync", date: "2026-09-28", time: "" });
  const ref = model.dayItems("2026-09-28").find((i) => i.type === "ref");
  await A.dropMeeting(p, ref, { kind: "day", date: "2026-09-30" }, 0);
  assert.ok(!disk.has(p));
  const np = "meetings/2026-09-30-sync.md";
  assert.match(disk.get(np), /date: 2026-09-30/);
  const w = disk.get("weeks/2026-W40.md");
  assert.ok(!/## Lunes · 2026-09-28\n\n- \[\[/.test(w));
  assert.match(w, /### Mañana\n- \[\[2026-09-30-sync\]\]\n- \[ \] c/);
  // changing the date from the properties dialog follows too; deleting removes the ref
  const np2 = await A.setProps(np, { date: "2026-10-01" });
  assert.match(disk.get("weeks/2026-W40.md"), /## Jueves · 2026-10-01\n\n- \[\[2026-10-01-sync\]\]\n/);
  await A.deleteDoc(np2);
  assert.ok(!/\[\[2026-10-01-sync\]\]/.test(disk.get("weeks/2026-W40.md")));
});

test("flow: unplaced meetings (created outside Panel) can be dropped into the plan", async () => {
  await reset({ "weeks/2026-W40.md": WEEK, "meetings/2026-09-28-x.md": "---\ntype: meeting\ntitle: X\ndate: 2026-09-28\n---\n" });
  assert.equal(model.unplacedMeetings("2026-09-28").length, 1);
  await A.dropMeeting("meetings/2026-09-28-x.md", null, { kind: "day", date: "2026-09-28" }, 1);
  assert.match(disk.get("weeks/2026-W40.md"), /- \[ \] a\n  - detalle a\n- \[\[2026-09-28-x\]\]\n- \[x\] b/);
  assert.equal(model.unplacedMeetings("2026-09-28").length, 0);
});

test("flow: several meeting templates", async () => {
  await reset({ "templates/meeting.md": "---\ntype: meeting\ntitle: {{title}}\n---\nDEFAULT\n", "templates/meeting-retro.md": "---\ntype: meeting\ntitle: {{title}}\n---\nRETRO {{weekday}}\n" });
  const list = A.listTemplates("meeting");
  assert.deepEqual(list.map((x) => x.label), ["Por defecto", "Retro"]);
  const p = await A.createMeeting({ title: "R", date: "2026-10-02", template: "templates/meeting-retro.md" });
  assert.match(disk.get(p), /RETRO viernes/);
  const p2 = await A.createTemplate("meeting", "1:1 semanal");
  assert.equal(p2, "templates/meeting-1-1-semanal.md");
  assert.match(disk.get(p2), /DEFAULT/);
});

test("flow: a meeting goes right after the last thing that happens before it", async () => {
  await reset({ "weeks/2026-W40.md": WEEK.replace("- [ ] a\n", "- [ ] 09:00 a\n") });
  await A.createMeeting({ title: "Tarde", date: "2026-09-28", time: "10:30" });
  assert.match(disk.get("weeks/2026-W40.md"), /- \[ \] 09:00 a\n  - detalle a\n- \[\[2026-09-28-tarde\]\]\n- \[x\] b/);
});

test("flow: a meeting's action item is planned on a day without leaving the meeting", async () => {
  const MEET = "---\ntype: meeting\ntitle: Sync\ndate: 2026-09-28\n---\n\n## Próximos pasos\n\n- [ ] Enviar acta\n  - a todos\n- [ ] Otra\n";
  await reset({ "weeks/2026-W40.md": WEEK, "meetings/2026-09-28-sync.md": MEET });
  const mp = "meetings/2026-09-28-sync.md";
  let action = model.vault().docTasks.find((x) => x.text === "Enviar acta");
  assert.equal(model.pendingActions("2026-09-01").length, 2);
  await A.planAction(action, { kind: "day", date: "2026-09-29" });
  const id = /- \[ \] Enviar acta \^([a-z0-9]+)\n  - a todos/.exec(disk.get(mp))[1];
  assert.match(disk.get("weeks/2026-W40.md"), new RegExp(`## Martes · 2026-09-29\\n\\n- \\[\\[2026-09-28-sync#\\^${id}\\]\\]\\n`));
  // the day shows it as a task (counted, overdue-able); the meeting is still unplaced on its own day
  let ref = model.dayTasks("2026-09-29")[0];
  assert.equal(ref.action.text, "Enviar acta");
  assert.equal(model.unplacedMeetings("2026-09-28").length, 1);
  assert.deepEqual(model.pendingActions("2026-09-01").map((x) => x.text), ["Otra"]);
  assert.equal(model.overdueTasks("2026-10-01").filter((x) => x.action).length, 1);
  // checking it from the day checks it in the meeting
  await A.toggleTask(ref.action, true);
  assert.match(disk.get(mp), new RegExp(`- \\[x\\] Enviar acta \\^${id}`));
  assert.equal(model.dayTasks("2026-09-29")[0].done, true);
  // planning again moves the link; editing keeps the block id
  action = model.vault().docTasks.find((x) => x.text === "Enviar acta");
  await A.planAction(action, { kind: "day", date: "2026-09-30" }, 0);
  assert.equal(model.dayTasks("2026-09-29").length, 0);
  ref = model.dayItems("2026-09-30").find((x) => x.anchor);
  assert.equal(ref.anchor, id);
  await A.updateTask(ref.action, ops.blockText(ref.action).replace("Enviar acta", "Enviar acta final"));
  assert.match(disk.get(mp), new RegExp(`- \\[x\\] Enviar acta final \\^${id}\\n  - a todos`));
  // renaming the meeting renames the link, which stays on its day
  const np = await A.setProps(mp, { title: "Revisión", date: "2026-09-28" });
  assert.equal(np, "meetings/2026-09-28-revision.md");
  assert.match(disk.get("weeks/2026-W40.md"), new RegExp(`### Mañana\\n- \\[\\[2026-09-28-revision#\\^${id}\\]\\]`));
  assert.ok(model.dayItems("2026-09-30").find((x) => x.anchor).action);
  // out of the plan: the task stays in the meeting; deleting the task removes its links
  await A.unplanAction(model.dayItems("2026-09-30").find((x) => x.anchor));
  assert.ok(!disk.get("weeks/2026-W40.md").includes("#^"));
  assert.match(disk.get(np), /Enviar acta final/);
  await A.planAction(model.vault().docTasks.find((x) => x.blockId === id), { kind: "day", date: "2026-10-01" });
  await A.deleteTask(model.vault().docTasks.find((x) => x.blockId === id));
  assert.ok(!disk.get("weeks/2026-W40.md").includes("#^"));
  assert.ok(!disk.get(np).includes("Enviar acta"));
  assert.ok(!md.renderMarkdown("- [ ] x ^ab12", { path: np }).includes("^ab12"));
});

test("flow: editing a task keeps its time", async () => {
  await reset({ "weeks/2026-W40.md": WEEK.replace("- [ ] a\n", "- [ ] 09:30 a\n") });
  const tk = model.dayTasks("2026-09-28")[0];
  assert.equal(ops.blockText(tk).split("\n")[0], "09:30 a");
  await A.updateTask(tk, "09:30 a cambiada");
  assert.match(disk.get("weeks/2026-W40.md"), /- \[ \] 09:30 a cambiada\n/);
});

test("backup: an encrypted backup restores into the vault (new + replaced files, unsafe paths skipped)", async () => {
  const B = await import("../app/js/backup.js");
  const zip = await import("../app/js/zip.js");
  const crypt = await import("../app/js/crypt.js");
  await reset({ "weeks/2026-W40.md": WEEK, "notes/a.md": "# A\nnuevo\n" });
  const files = (await B.vaultFiles()).map((f) => f.name);
  assert.deepEqual(files.sort(), ["vault/notes/a.md", "vault/weeks/2026-W40.md"]);
  // a backup made earlier: a.md had other content, b.md existed, plus paths that must never be written
  const e = new TextEncoder();
  const inner = new Uint8Array(await (await zip.makeZipCompressed([
    { name: "vault/notes/a.md", data: e.encode("# A\nviejo\n") },
    { name: "vault/notes/b.md", data: e.encode("# B\n") },
    { name: "vault/weeks/2026-W40.md", data: e.encode(WEEK) },
    { name: "vault/../evil.md", data: e.encode("x") },
    { name: "vault/.trash/x.md", data: e.encode("x") },
    { name: "vault/run.exe", data: e.encode("x") },
  ])).arrayBuffer());
  const file = await crypt.encryptBackup(inner, { password: "pw-12345678", iterations: 1000 });
  const { data } = await crypt.decryptBackup(file, "pw-12345678");
  const entries = await B.backupEntries(data);
  assert.deepEqual(entries.map((x) => x.path), ["notes/a.md", "notes/b.md", "weeks/2026-W40.md"]);
  const plan = B.planRestore(entries);
  assert.deepEqual([plan.add.map((x) => x.path), plan.replace.map((x) => x.path), plan.same], [["notes/b.md"], ["notes/a.md"], 1]);
  await B.applyRestore(plan);
  assert.equal(disk.get("notes/a.md"), "# A\nviejo\n");
  assert.equal(disk.get("notes/b.md"), "# B\n");
  assert.ok(![...disk.keys()].some((k) => k.includes("evil") || k.endsWith(".exe")));
});

/* ------------------------------------------------------------ memory: people, series, meetings */

test("meeting: sections by heading (any language, custom names) and quick notes", async () => {
  const M = await import("../app/js/meeting.js");
  assert.equal(M.sectionKind("Para comentar"), "agenda");
  assert.equal(M.sectionKind("**Tareas para mí**"), "tasks");
  assert.equal(M.sectionKind("Next steps"), "tasks");
  assert.equal(M.sectionKind("Acuerdos"), "decisions");
  assert.equal(M.sectionKind("Riesgos"), null);
  assert.deepEqual(M.quickNote("! revisar el contrato"), { section: "tasks", line: "- [ ] revisar el contrato" });
  assert.deepEqual(M.quickNote("@Ana enviar el informe"), { section: "tasks", line: "- [ ] @Ana enviar el informe" });
  assert.deepEqual(M.quickNote("> se aplaza a enero"), { section: "decisions", line: "- se aplaza a enero" });
  assert.deepEqual(M.quickNote("? quién lo aprueba"), { section: "notes", line: "- ? quién lo aprueba" });
  assert.deepEqual(M.quickNote("el piloto va bien"), { section: "notes", line: "- el piloto va bien" });
  assert.deepEqual(M.assigneeOf("@[[Ana García]]: revisar"), { name: "Ana García", rest: "revisar" });
  assert.equal(M.assigneeOf("revisar con @Ana"), null);
});

test("series: daily, weekdays, weekly every N weeks, monthly by date and by Nth weekday, skips", async () => {
  const S = await import("../app/js/series.js");
  const occ = (fm, from, to) => S.occurrences(S.seriesRule(fm, "2026-11-02"), from, to);
  assert.deepEqual(occ({ repeat: "weekdays" }, "2026-11-06", "2026-11-10"), ["2026-11-06", "2026-11-09", "2026-11-10"]);
  assert.deepEqual(occ({ repeat: "weekly", days: ["tue", "jueves"], interval: 2 }, "2026-11-02", "2026-11-20"), ["2026-11-03", "2026-11-05", "2026-11-17", "2026-11-19"]);
  assert.deepEqual(occ({ repeat: "daily", interval: 3, until: "2026-11-09" }, "2026-11-01", "2026-11-30"), ["2026-11-02", "2026-11-05", "2026-11-08"]);
  assert.deepEqual(occ({ repeat: "monthly", start: "2026-11-15" }, "2026-11-01", "2027-01-31"), ["2026-11-15", "2026-12-15", "2027-01-15"]);
  assert.deepEqual(occ({ repeat: "monthly", nth: 1, days: ["tue"] }, "2026-11-01", "2027-01-31"), ["2026-11-03", "2026-12-01", "2027-01-05"]);
  assert.deepEqual(occ({ repeat: "monthly", nth: -1, days: ["fri"] }, "2026-11-01", "2026-12-31"), ["2026-11-27", "2026-12-25"]);
  assert.deepEqual(occ({ repeat: "weekdays", skip: ["2026-11-03"] }, "2026-11-02", "2026-11-04"), ["2026-11-02", "2026-11-04"]);
});

test("people: found by file name, title, alias and unique first name; @tasks wait on them", async () => {
  await reset({
    "people/ana-garcia.md": "---\ntype: person\ntitle: Ana García\naliases: [AG]\n---\n",
    "people/luis-perez.md": "---\ntype: person\ntitle: Luis Pérez\n---\n",
    "people/luis-ruiz.md": "---\ntype: person\ntitle: Luis Ruiz\n---\n",
    "weeks/2026-W40.md": WEEK.replace("- [x] b", "- [ ] @ana enviar el informe\n- [ ] @[[Luis Ruiz]] revisar"),
  });
  const ana = model.findPerson("Ana");
  assert.equal(ana.path, "people/ana-garcia.md");
  assert.equal(model.findPerson("ag"), ana);
  assert.equal(model.findPerson("[[ana-garcia]]"), ana);
  assert.equal(model.findPerson("Luis"), null, "two people share the first name");
  assert.deepEqual(model.waitingTasks().map((x) => [x.who, x.assignee?.title]), [["ana", "Ana García"], ["Luis Ruiz", "Luis Ruiz"]]);
  assert.equal(model.waitingTasks(ana).length, 1);
  const p = await A.createPerson({ name: "Marta Gil", role: "Compras" });
  assert.equal(p, "people/marta-gil.md");
  assert.match(disk.get(p), /type: person[\s\S]*title: Marta Gil[\s\S]*role: Compras/);
  assert.equal(model.findPerson("marta").title, "Marta Gil");
});

test("meetings: agenda checkboxes are not action items; notes go into the right section of any template", async () => {
  const custom = "---\ntype: meeting\ntitle: Seguimiento\ndate: 2026-09-28\n---\n\n# Seguimiento\n\n## Comentar\n\n- [ ] presupuesto\n\n## Notas\n\n## Tareas para mí\n\n- [ ] revisar acceso\n";
  await reset({ "weeks/2026-W40.md": WEEK, "meetings/2026-09-28-seguimiento.md": custom });
  assert.deepEqual(model.vault().docTasks.map((x) => x.text), ["revisar acceso"]);
  const mp = "meetings/2026-09-28-seguimiento.md";
  await A.addToSection(mp, "notes", ["- el piloto va bien"]);
  await A.addToSection(mp, "tasks", ["- [ ] @Ana enviar el informe"]);
  await A.addToSection(mp, "decisions", ["- se aplaza a enero"]);
  assert.match(disk.get(mp), /## Notas\n\n- el piloto va bien\n\n## Tareas para mí\n\n- \[ \] revisar acceso\n- \[ \] @Ana enviar el informe\n\n## Decisiones\n\n- se aplaza a enero\n/);
  const note = model.vault().docs.get(mp);
  assert.equal(model.needsProcessing(note, "2026-10-01"), true);
});

test("series: sessions are created on demand with what was left to discuss", async () => {
  await reset({ "weeks/2026-W40.md": WEEK, "people/ana-garcia.md": "---\ntype: person\ntitle: Ana García\n---\n" });
  const sp = await A.createSeries({ title: "Daily", rule: { repeat: "weekdays", days: [], interval: 1, start: "2026-09-28" }, time: "09:30", attendees: ["Ana García"] });
  assert.equal(sp, "series/daily.md");
  assert.match(disk.get(sp), /repeat: weekdays[\s\S]*start: 2026-09-28[\s\S]*time: "?09:30"?[\s\S]*attendees: \[Ana García\]/);
  const sd = model.vault().series[0];
  assert.deepEqual(model.seriesDue("2026-09-28").map((x) => x.title), ["Daily"]);
  assert.deepEqual(model.seriesDue("2026-10-03"), []);
  const s1 = await A.createSession(sd, "2026-09-28");
  assert.match(disk.get(s1), /series: daily/);
  assert.match(disk.get(s1), /attendees: \[Ana García\]/);
  assert.match(disk.get("weeks/2026-W40.md"), /\[\[2026-09-28-daily\]\]/);
  assert.deepEqual(model.seriesDue("2026-09-28"), []);
  await A.addToSection(s1, "agenda", ["- [x] tema hecho", "- [ ] tema pendiente"]);
  const s2 = await A.createSession(model.vault().series[0], "2026-09-29");
  assert.match(disk.get(s2), /## Para comentar\n\n- \[ \] tema pendiente\n/);
  assert.ok(!/tema hecho/.test(disk.get(s2)));
  assert.deepEqual(model.sessionsOf(model.vault().series[0]).map((m) => m.date).sort(), ["2026-09-28", "2026-09-29"]);
});

test("time field: any way of typing a time", async () => {
  const { normTime } = await import("../app/js/picker.js");
  assert.deepEqual(["930", "9:30", "9.30", "9h30", "9", "09:5", "2145", "", "25:00", "abc"].map(normTime),
    ["09:30", "09:30", "09:30", "09:30", "09:00", "09:50", "21:45", "", null, null]);
});

test("task parts: time, person, project and tags out of the text and back", async () => {
  const { decompose, compose } = await import("../app/js/taskparts.js");
  const isProject = (tag) => tag === "proyecto-alfa";
  const p = decompose("09:30 @[[Ana García]] enviar el #urgente presupuesto #proyecto-alfa", isProject);
  assert.deepEqual(p, { time: "09:30", timeEnd: "", who: "Ana García", project: "proyecto-alfa", tags: ["urgente"], text: "enviar el presupuesto" });
  assert.equal(compose(p), "09:30 @[[Ana García]] enviar el presupuesto #proyecto-alfa #urgente");
  assert.equal(compose({ ...p, who: "Ana García", time: "" }, () => "@Ana"), "@Ana enviar el presupuesto #proyecto-alfa #urgente");
  assert.equal(compose({ text: "llamar", tags: ["Muy importante"] }), "llamar #Muy-importante");
  assert.deepEqual(decompose("revisar el informe"), { time: "", timeEnd: "", who: "", project: "", tags: [], text: "revisar el informe" });
});

test("blocks: a day's tasks are grouped by project and a block moves as one", async () => {
  await reset({
    "projects/alfa/README.md": "---\ntype: project\ntitle: Alfa\n---\n",
    "projects/beta/README.md": "---\ntype: project\ntitle: Beta\ncode: BT1\n---\n",
    "weeks/2026-W40.md": "---\ntype: week\nstart: 2026-09-28\n---\n\n# Semana 40\n\n## Lunes · 2026-09-28\n\n- [ ] a1 #alfa\n- [ ] b1 BT1\n- [ ] x\n- [ ] a2 #alfa\n  - detalle\n- [ ] b2 #beta\n\n## Martes · 2026-09-29\n\n- [ ] y\n",
  });
  const day = "2026-09-28";
  await A.groupDayByProject(day);
  assert.deepEqual(model.dayTasks(day).map((x) => x.text.split(" ")[0]), ["a1", "a2", "b1", "b2", "x"]);
  assert.match(disk.get("weeks/2026-W40.md"), /- \[ \] a2 #alfa\n  - detalle\n- \[ \] b1 BT1\n/);
  // drag Beta's block to the top of the same day
  const beta = model.dayTasks(day).filter((x) => A.itemProject(x) === "beta");
  await A.moveBlock(beta, { kind: "day", date: day }, 0);
  assert.deepEqual(model.dayTasks(day).map((x) => x.text.split(" ")[0]), ["b1", "b2", "a1", "a2", "x"]);
  // and Alfa's block to another day, between its tasks
  const alfa = model.dayTasks(day).filter((x) => A.itemProject(x) === "alfa");
  await A.moveBlock(alfa, { kind: "day", date: "2026-10-06" }, 0);
  assert.deepEqual(model.dayTasks("2026-10-06").map((x) => x.text.split(" ")[0]), ["a1", "a2"]);
  assert.match(disk.get("weeks/2026-W41.md"), /- \[ \] a1 #alfa\n- \[ \] a2 #alfa\n  - detalle\n/);
  assert.deepEqual(model.dayTasks(day).map((x) => x.text.split(" ")[0]), ["b1", "b2", "x"]);
  await store.undo();
  assert.equal(model.dayTasks(day).length, 5);
  // moving down within the day: the block's own rows don't count
  const b = model.dayTasks(day).filter((x) => A.itemProject(x) === "beta");
  await A.moveBlock(b, { kind: "day", date: day }, 5);
  assert.deepEqual(model.dayTasks(day).map((x) => x.text.split(" ")[0]), ["a1", "a2", "x", "b1", "b2"]);
  await A.toggleTasks(model.dayTasks(day).filter((x) => A.itemProject(x) === "beta"), true);
  assert.equal(model.dayTasks(day).filter((x) => x.done).length, 2);
});

test("stats: meetings and tasks per week, load and what they say", async () => {
  const S = await import("../app/js/stats.js");
  const files = {};
  // three weeks before the one of 2026-10-21 (W43): W40..W42, plus W43 itself
  const weekFile = (id, start, days) => `---\ntype: week\nstart: ${start}\n---\n\n# S\n\n` + days.map(([d, tasks]) => `## Día · ${d}\n\n${tasks.join("\n")}\n`).join("\n");
  files["weeks/2026-W40.md"] = weekFile("W40", "2026-09-28", [["2026-09-28", ["- [x] a", "- [ ] b"]], ["2026-09-29", ["- [x] c"]]]);
  files["weeks/2026-W41.md"] = weekFile("W41", "2026-10-05", [["2026-10-05", ["- [x] a", "- [x] b"]]]);
  files["weeks/2026-W42.md"] = weekFile("W42", "2026-10-12", [["2026-10-13", ["- [x] a", "- [x] b", "- [ ] c"]]]);
  files["weeks/2026-W43.md"] = weekFile("W43", "2026-10-19", [["2026-10-22", ["- [ ] x"]]]);
  files["meetings/2026-09-29-a.md"] = "---\ntype: meeting\ndate: 2026-09-29\ntime: \"09:00\"\nend: \"10:30\"\nattendees: [Ana, Luis]\n---\n";
  files["meetings/2026-09-29-b.md"] = "---\ntype: meeting\ndate: 2026-09-29\ntime: \"10:30\"\nattendees: [Ana]\n---\n";
  files["meetings/2026-10-13-a.md"] = "---\ntype: meeting\ndate: 2026-10-13\ntime: \"16:00\"\nduration: 30\n---\n";
  await reset(files);
  assert.equal(S.meetingMinutes(model.vault().meetings.find((m) => m.path.endsWith("09-29-a.md"))), 90);
  const s = S.computeStats("2026-10-21", 3);
  assert.equal(s.weekList.length, 4);
  assert.equal(s.totals.weeksUsed, 3);
  assert.equal(s.weekList[0].meetings, 2);
  assert.equal(s.weekList[0].meetingH, (90 + S.DEFAULT_MEETING_MIN) / 60);
  assert.equal(s.totals.completion, 6 / 8);
  assert.equal(s.days.find((d) => d.date === "2026-09-29").b2b, 1); // the second starts when the first ends
  assert.equal(s.hours[9], 1);
  assert.equal(s.people[0].name, "Ana");
  assert.ok(s.weekList[3].current && s.days.find((d) => d.date === "2026-10-22").future);
  assert.ok(s.insights.length > 0);
});
