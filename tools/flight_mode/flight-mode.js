"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const guide = document.querySelector("main");
  const footer = document.querySelector("footer");
  const blocks = [...guide.querySelector(':scope > [dir="rtl"]').children];
  const toggle = document.getElementById("flight-toggle");
  const nav = document.getElementById("flight-nav");
  const screen = document.getElementById("flight-screen");
  const content = document.getElementById("flight-content");
  const previous = document.getElementById("checklist-prev");
  const next = document.getElementById("checklist-next");
  const navButtons = [...nav.querySelectorAll("[data-flight-view]")];
  const checklistGroups = {
    normal: nav.querySelector('[data-flight-view="index"]').parentElement,
    emergency: nav.querySelector('[data-flight-view="emergencies"]').parentElement,
  };
  const setup = JSON.parse(document.getElementById("flight-config").textContent);
  const cruiseButton = nav.querySelector('[data-flight-view="cruise"]');
  const textOf = node => node.textContent.trim().replace(/\s+/g, " ");

  function sectionAt(start) {
    const level = Number(blocks[start].tagName[1]);
    const end = blocks.findIndex((block, index) =>
      index > start && /^H[1-6]$/.test(block.tagName) && Number(block.tagName[1]) <= level
    );
    return blocks.slice(start, end < 0 ? blocks.length : end);
  }

  function section(label) {
    const start = blocks.findIndex(block => block.matches("h2, h3") && textOf(block) === label);
    if (start < 0) throw new Error("Missing DA-42 heading: " + label);
    return sectionAt(start);
  }

  function reference(label) {
    const index = blocks.findIndex(block => block.matches(".table-scroll") &&
      textOf(block.querySelector("th")).startsWith(label));
    if (index < 0) throw new Error("Missing flight reference table: " + label);
    return index;
  }

  function copy(block) {
    const clone = block.cloneNode(true);
    if (clone.matches("h1, h2, h3, h4, h5, h6")) {
      clone.removeAttribute("id");
      const link = clone.querySelector(":scope > a");
      if (link) link.replaceWith(...link.childNodes);
    }
    return clone;
  }

  function textBlock(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function appendValue(cell, value) {
    const pair = value.match(/^([\d−].*?) (\[[^\]]+\])$/);
    if (pair) {
      const group = document.createElement("span");
      group.dir = "rtl";
      group.className = "flight-unit-pair";
      for (const [index, part] of pair.slice(1).entries()) {
        const span = textBlock("bdi", part);
        span.dir = "ltr";
        if (index) group.append(" ");
        group.append(span);
      }
      cell.append(group);
    } else {
      const span = textBlock("bdi", value);
      if (/^[\d−+A-Za-z]/.test(value)) span.dir = "ltr";
      cell.append(span);
    }
  }

  function matrix(title, headers, rows, className = "") {
    const wrapper = document.createElement("div");
    wrapper.className = "table-scroll";
    const table = document.createElement("table");
    table.className = "flight-matrix " + className;
    table.setAttribute("aria-label", title);
    const headRow = table.createTHead().insertRow();
    for (const header of headers) {
      const cell = document.createElement("th");
      appendValue(cell, header);
      cell.scope = "col";
      headRow.append(cell);
    }
    const body = table.createTBody();
    for (const [label, ...values] of rows) {
      const row = body.insertRow();
      const heading = document.createElement("th");
      appendValue(heading, label);
      heading.scope = "row";
      row.append(heading);
      for (const value of values) appendValue(row.insertCell(), value);
    }
    wrapper.append(table);
    return wrapper;
  }

  function compactLoad(table) {
    const temperatures = [-35, -20, -10, 0, 10, 20, 30, 40, 50];
    const byAltitude = new Map();
    for (const row of table.querySelectorAll("tbody tr")) {
      const [altitude, oat, minimum] = [...row.cells].map(textOf);
      const limits = oat.match(/[−-]?\d+/g).map(value => Number(value.replace("−", "-")));
      if (!byAltitude.has(altitude)) byAltitude.set(altitude, new Map());
      const values = byAltitude.get(altitude);
      for (const temperature of temperatures) {
        if (temperature < limits[0] || temperature > limits.at(-1)) continue;
        if (values.has(temperature)) throw new Error("Overlapping LOAD temperatures");
        values.set(temperature, minimum);
      }
    }
    return matrix("LOAD מזערי לפי גובה לחץ ו־OAT",
      ["גובה לחץ / OAT", ...temperatures.map(value => String(value).replace("-", "−") + "°C")],
      [...byAltitude].map(([altitude, values]) => [
        altitude, ...temperatures.map(value => values.get(value) ?? "—"),
      ]), "flight-load-matrix");
  }

  function compactCruise(table) {
    const powerLevels = ["60%", "75%", "92%"];
    const speeds = new Map();
    const fuel = new Map();
    for (const row of table.querySelectorAll("tbody tr")) {
      const [altitude, powerLabel, performance] = [...row.cells].map(textOf);
      const power = powerLabel.match(/^\d+%/)[0];
      const values = performance.match(/([\d.]+) KTAS\s*\[([\d.]+) kph\]\s*([\d.]+) US gal\/h\s*\[([\d.]+) L\/h\]/);
      if (!values) throw new Error("Unrecognized DA-42 cruise performance: " + performance);
      const [, knots, kph, gph, lph] = values;
      if (!speeds.has(altitude)) speeds.set(altitude, new Map());
      speeds.get(altitude).set(power, knots + " [" + kph + "]");
      const flow = gph + " [" + lph + "]";
      if (fuel.has(power) && fuel.get(power) !== flow) throw new Error("Fuel flow varies by altitude");
      fuel.set(power, flow);
    }
    return matrix("מהירות אמת וצריכת דלק לפי גובה וכוח", ["גובה לחץ", ...powerLevels], [
      ...[...speeds].map(([altitude, values]) => [altitude, ...powerLevels.map(power => values.get(power))]),
      ["US gal/h [L/h]", ...powerLevels.map(power => fuel.get(power))],
    ]);
  }

  function withoutCessna(block) {
    const table = copy(block);
    if (!textOf(table.querySelectorAll("th")[1]).startsWith("Cessna 172")) {
      throw new Error("Expected a Cessna comparison column");
    }
    for (const row of table.querySelectorAll("tr")) row.deleteCell(1);
    const headers = table.querySelectorAll("th");
    headers[0].width = "38%";
    headers[1].width = "62%";
    return table;
  }

  function splitList(list, count) {
    const items = [...list.children];
    let start = 0;
    return Array.from({ length: count }, (_, index) => {
      const part = list.cloneNode(false);
      part.start = list.start + start;
      const end = start + Math.ceil((items.length - start) / (count - index));
      part.append(...items.slice(start, end).map(copy));
      start = end;
      return [part];
    });
  }

  function compactProcedure(items) {
    return items.map(block => {
      if (!block.matches("ol") || block.children.length < 16) return block;
      const steps = document.createElement("div");
      steps.className = "flight-checklist-steps";
      steps.append(...splitList(block, 2).flat());
      return steps;
    });
  }

  function da42Views(views, entries) {
    const emergencyNotes = section("בד״חי חירום — אובדן מנוע");
    const planning = section("תכנון והכנה לטיסה");
    const powerCheck = section("בדיקת כוח זמינה — LOAD מזערי");
    const taxi = section("בד״ח הסעה").filter(block => !powerCheck.includes(block));
    const approach = section("מהירויות גישה בשני מנועים");
    const cruise = section("בד״ח שיוט");
    const descent = section("בד״ח הנמכה");
    const cruisePlanning = section("תכנון ביצועים ושיוט");
    const speedLimits = section("מגבלות מהירות");
    const speeds = withoutCessna(blocks[reference("מהירויות יעד והזדקרות")]);
    const limits = withoutCessna(speedLimits.find(block => block.matches(".table-scroll")));
    const cruiseTable = compactCruise(cruisePlanning.find(block => block.matches(".table-scroll")));
    const [fastCruise, climb] = [...blocks[reference("ביצועים ושיוט")].querySelectorAll("tbody tr")]
      .slice(0, 2)
      .map(row => [...row.cells[2].querySelectorAll('span[dir="rtl"]')].map(textOf));
    const cruiseSummary = matrix("ביצועים נוספים", ["ביצועים נוספים", "נתון", "תנאים"], [
      ["שיוט מרבי טיפוסי", fastCruise[0], fastCruise[1] + " · 92%"],
      ["טיפוס בשני מנועים", climb[0], "פני הים · 92% · מדפים וכן נסע UP"],
    ]);
    const cruiseConditions = textBlock("p", "יום תקני, משקל ");
    appendValue(cruiseConditions, "4,407 lb [1,999 kg]");
    cruiseConditions.append(", מדפים וכני נסע ", textBlock("bdi", "UP"), ". מהירות אמת ב־",
      textBlock("bdi", "KTAS [kph]"), " וצריכת דלק לשני מנועים. בדוק ביצועים בפועל.");
    const cruiseRange = textBlock("p", "באוויר שקט, 60% נותן את הטווח הגדול ביותר מבין הערכים בכל גובה. הערך הטוב בטבלה מתקבל ב־");
    appendValue(cruiseRange, "12,000 ft [3,658 m]");
    cruiseRange.append(". ההשוואה אינה כוללת רוח, טיפוס ורזרבות.");
    const cruiseReference = [
      cruisePlanning[0], cruiseConditions, cruiseTable, cruiseRange, cruiseSummary,
      textBlock("p", "נתוני הביצועים הנוספים הם ביום תקני ובאותו משקל. קצב הטיפוס במנוע יחיד תלוי במשקל ובגובה הצפיפות."),
    ];
    const preflight = document.createElement("section");
    preflight.className = "flight-preflight";
    preflight.append(...[planning[0], cruisePlanning[1], ...planning.slice(1)].map(copy));

    const beforeStart = section("בד״ח לפני התנעה");
    const start = section("בד״ח התנעה");

    views.set("speeds", {
        label: "מהירויות V",
        columns: [[speeds, ...section("שימוש במהירויות").slice(0, 2)], [speedLimits[0], limits]],
        fixed: true,
      });
    views.set("cruise", {
        label: "שיוט והנמכה",
        columns: [[...cruise, ...descent], cruiseReference],
        extraColumns: [cruise, descent, cruiseReference],
        columnClass: "flight-cruise",
        fixed: true,
      });

    // Group consecutive work or decisions made in the same phase. Each source
    // heading and checklist remains distinct inside the shared sheet.
    const combined = new Map([
      [textOf(planning[0]), {
        label: "תכנון, לפני התנעה והתנעה",
        first: "בד״ח לפני התנעה", second: "בד״ח התנעה",
        above: [preflight], extraColumns: [beforeStart, start].map(compactProcedure), fixed: true,
      }],
      ["בד״ח לפני הסעה", { label: "לפני הסעה והסעה", second: "בד״ח הסעה" }],
      ["בד״ח המראה", { label: "המראה וטיפוס", second: "בד״ח טיפוס" }],
      ["בד״ח לפני נחיתה", { label: "לפני נחיתה ונחיתה", second: "בד״ח נחיתה", above: approach }],
      ["בד״ח אחרי נחיתה ופינוי מסלול", { label: "פינוי מסלול וכיבוי", second: "בד״ח כיבוי ואבטחה" }],
      ["אובדן מנוע בריצת ההמראה", {
        label: "אובדן מנוע בריצה ובהמראה", second: "אובדן מנוע לאחר ניתוק והמשך המראה",
        columnClass: "flight-engine-takeoff", fixed: true,
      }],
      ["גישה ונחיתה עם מנוע אחד", {
        label: "גישה, נחיתה והליכה סביב עם מנוע אחד", second: "הליכה סביב עם מנוע אחד",
        columnClass: "flight-engine-approach", fixed: true,
      }],
    ]);
    const joinedHeadings = new Set([
      textOf(descent[0]),
      ...[...combined.values()].flatMap(pair => pair.first ? [pair.first, pair.second] : [pair.second]),
    ]);
    const startOfChecklists = blocks.indexOf(planning[0]);
    const startOfEmergency = blocks.indexOf(emergencyNotes[0]);
    for (const [index, heading] of blocks.entries()) {
      if (index < startOfChecklists || index === startOfEmergency || !heading.matches("h2")) continue;
      const title = textOf(heading);
      if (joinedHeadings.has(title)) continue;
      const emergency = index > startOfEmergency;
      const pair = combined.get(title);
      const name = heading === cruise[0] ? "cruise" : heading.id;
      const items = pair?.first ? section(pair.first) : sectionAt(index);
      if (pair) {
        const other = pair.second === "בד״ח הסעה" ? taxi : section(pair.second);
        views.set(name, {
          label: pair.label,
          columns: [items, other],
          above: emergency ? emergencyNotes : pair.above,
          extraColumns: emergency ? [items, other].map(compactProcedure) : pair.extraColumns,
          columnClass: pair.columnClass,
          fixed: pair.fixed,
        });
      } else if (title === "בד״ח לפני המראה ובדיקת מנועים") {
        const list = items.find(block => block.matches("ol"));
        views.set(name, {
          label: title.replace(/^בד״ח /, ""),
          above: items.filter(block => block !== list),
          columns: splitList(list, 2),
          extraColumns: splitList(list, 3),
          below: [...powerCheck.slice(0, 2), compactLoad(powerCheck.find(block => block.matches(".table-scroll")))],
          columnClass: "flight-power-check",
          fixed: true,
        });
      } else if (heading !== cruise[0]) {
        views.set(name, {
          label: title.replace(/^בד״ח /, ""),
          blocks: items,
          above: emergency ? emergencyNotes : undefined,
        });
      }
      entries.push({ name, label: views.get(name).label, emergency });
    }
  }

  function referenceBlocks(spec) {
    const startSection = spec.heading ? headingIndex(spec.heading) : null;
    const tableIndex = startSection === null ? reference(spec.table) :
      startSection + sectionAt(startSection).findIndex(block => block.matches(".table-scroll"));
    if (!blocks[tableIndex]?.matches(".table-scroll")) throw new Error("Missing table in " + spec.heading);
    const start = startSection ?? tableIndex;
    const end = tableIndex + 1 + (spec.after ?? 0);
    const selected = blocks.slice(start, end);
    return selected.map(block => block === blocks[tableIndex] && spec.compare ? withoutCessna(block) : block);
  }

  function headingIndex(id) {
    const index = blocks.findIndex(block => block.id === id && block.matches("h2, h3"));
    if (index < 0) throw new Error("Missing flight heading: " + id);
    return index;
  }

  function publishedViews(views, entries) {
    const start = headingIndex(setup.first);
    const emergencyStart = setup.emergency ? headingIndex(setup.emergency) : blocks.length;
    const headings = blocks.slice(start).filter(block => block.matches("h2"));
    const groups = new Map(setup.groups.map(group => [group.ids[0], group]));

    const speedColumns = setup.speeds.map(referenceBlocks);
    views.set("speeds", {
      label: "מהירויות V",
      blocks: speedColumns.length === 1 ? speedColumns[0] : undefined,
      columns: speedColumns.length > 1 ? speedColumns : undefined,
      fixed: true,
    });

    for (let i = 0; i < headings.length;) {
      const heading = headings[i];
      const group = groups.get(heading.id);
      const source = headings.slice(i, i + (group?.ids.length ?? 1));
      const emergency = blocks.indexOf(heading) >= emergencyStart;
      if (group && group.ids.some((id, index) => source[index]?.id !== id)) {
        throw new Error("Flight Mode group must follow the published checklist order: " + group.label);
      }
      const procedures = source.map(item => sectionAt(blocks.indexOf(item)));
      const cruise = heading.id === setup.cruise.id;
      const name = cruise ? "cruise" : heading.id;
      const label = group?.label ?? textOf(heading).replace(/^בד[״"]ח /, "");
      const references = cruise ? setup.cruise.references.flatMap(referenceBlocks) : [];
      const below = group?.lastBelow ? procedures.at(-1) : undefined;
      let columns = below ? procedures.slice(0, -1) : procedures;
      if (group?.columnBreak) {
        const split = group.columnBreak;
        columns = [columns.slice(0, split).flat(), columns.slice(split).flat()];
      }
      if (cruise && setup.cruise.tableBeforeSteps) {
        const [title, ...cruiseBlocks] = procedures[0];
        const steps = cruiseBlocks.findIndex(block => block.matches("ol"));
        if (steps < 0) throw new Error("Missing cruise checklist steps");
        columns = [[title, ...cruiseBlocks.slice(steps), ...procedures.slice(1).flat()],
          [...cruiseBlocks.slice(0, steps), ...references]];
      } else if (references.length) {
        const summary = setup.cruise.summary ? referenceBlocks(setup.cruise.summary) : [];
        columns = [[...procedures.flat(), ...summary], references];
      }
      views.set(name, {
        label,
        source: source.map(item => item.id),
        blocks: columns.length === 1 ? columns[0] : undefined,
        columns: columns.length > 1 ? columns : undefined,
        below,
        extraColumns: columns.length > 1 ? columns.map(compactProcedure) : undefined,
        columnClass: cruise && setup.cruise.tableBeforeSteps ? "flight-cruise-reference" : undefined,
        fixed: columns.length > 1,
      });
      entries.push({ name, label, emergency });
      i += source.length;
    }
  }

  const views = new Map([
    ["index", { label: "בד״חים רגילים", list: "normal" }],
    ["emergencies", { label: "בד״חי חירום", list: "emergency" }],
  ]);
  const entries = [];
  if (setup.da42) da42Views(views, entries);
  else publishedViews(views, entries);
  const checklists = {
    normal: entries.filter(entry => !entry.emergency),
    emergency: entries.filter(entry => entry.emergency),
  };
  checklistGroups.emergency.hidden = !checklists.emergency.length;
  cruiseButton.hidden = !views.has("cruise");

  let active = false;
  let selected = "index";
  let guidePosition = 0;
  let resizeFrame;

  function sheet() {
    const article = document.createElement("article");
    article.className = "flight-sheet";
    return article;
  }

  function renderIndex(list) {
    const node = sheet();
    node.classList.add("flight-index");
    const title = views.get(selected).label;
    const items = document.createElement("ul");
    node.append(textBlock("h2", title), items);
    for (const entry of checklists[list]) {
      const item = document.createElement("li");
      const button = textBlock("button", entry.label);
      button.type = "button";
      button.className = "nav-button";
      button.dataset.selection = entry.name;
      button.addEventListener("click", () => choose(entry.name));
      item.append(button);
      items.append(item);
    }
    return node;
  }

  function render(view, format, fontSize) {
    if (view.list) return renderIndex(view.list);
    const node = sheet();
    node.dataset.layout = format;
    if (view.source) node.dataset.procedures = view.source.join(" ");
    if (fontSize) {
      node.classList.add("flight-compact");
      node.style.setProperty("--flight-font-size", fontSize + "rem");
    }
    node.append(...(view.above ?? []).map(copy));
    const items = view.blocks ?? view.columns.flat();
    if (view.columns && ["columns", "extra-columns"].includes(format)) {
      const groups = format === "extra-columns" ? view.extraColumns : view.columns;
      const columns = document.createElement("div");
      columns.className = "flight-columns";
      if (groups.length === 3) columns.classList.add("flight-columns-three");
      columns.style.setProperty("--flight-grid-count", String(groups.length));
      if (view.columnClass) columns.classList.add(view.columnClass);
      for (const group of groups) {
        const column = document.createElement("section");
        column.append(...group.map(copy));
        columns.append(column);
      }
      node.append(columns);
    } else if (format === "flow") {
      const columns = document.createElement("div");
      columns.className = "flight-flow";
      columns.append(...items.map(copy));
      node.append(columns);
    } else {
      node.append(...items.map(copy));
    }
    node.append(...(view.below ?? []).map(copy));
    return node;
  }

  function fits(node) {
    content.replaceChildren(node);
    return node.scrollWidth <= content.clientWidth + 1 &&
      node.getBoundingClientRect().height <= content.clientHeight;
  }

  function layout() {
    if (!active) return;
    const view = views.get(selected);
    const preferred = view.columns ? "columns" : "plain";
    for (const size of [null, .875, .83, .8]) {
      if (fits(render(view, preferred, size))) return;
      if (view.list) break;
      if (!view.fixed && fits(render(view, "flow", size))) return;
    }
    if (view.extraColumns) {
      for (const size of [.875, .83, .8]) {
        if (fits(render(view, "extra-columns", size))) return;
      }
    }
    const fallback = sheet();
    fallback.dataset.tooSmall = "";
    fallback.append(textBlock("h2", view.label),
      textBlock("p", "אין די מקום להצגת הדף במצב טיסה. הגדל את חלון התצוגה או שנה את כיוון המסך."));
    content.replaceChildren(fallback);
  }

  function choose(view) {
    if (view === "emergencies" && checklists.emergency.length === 1) {
      view = checklists.emergency[0].name;
    }
    selected = view;
    const entry = entries.find(item => item.name === view);
    for (const button of navButtons) {
      const tab = button.dataset.flightView;
      const activeTab = tab === view || (tab === "index" && entry && !entry.emergency && view !== "cruise") ||
        (tab === "emergencies" && entry?.emergency);
      button.setAttribute("aria-pressed", String(Boolean(activeTab)));
    }
    const category = entry?.emergency ? "emergency" : "normal";
    const sequence = checklists[category];
    const hasSequence = Boolean(entry) && sequence.length > 1;
    const position = sequence.indexOf(entry);
    const group = checklistGroups[category];
    if (hasSequence && previous.parentElement !== group) {
      group.prepend(previous);
      group.append(next);
    }
    for (const [button, offset] of [[previous, -1], [next, 1]]) {
      const destination = hasSequence ? sequence[position + offset] : undefined;
      button.hidden = !hasSequence;
      button.disabled = !destination;
      button.dataset.selection = destination?.name ?? "";
      button.title = destination?.label ?? "";
    }
    layout();
  }

  for (const button of navButtons) {
    button.addEventListener("click", () => choose(button.dataset.flightView));
  }
  for (const button of [previous, next]) {
    button.addEventListener("click", () => choose(button.dataset.selection));
  }
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(layout);
  });

  toggle.addEventListener("click", () => {
    active = !active;
    if (active) guidePosition = window.scrollY;
    document.documentElement.classList.toggle("flight-active", active);
    toggle.setAttribute("aria-pressed", String(active));
    guide.hidden = active;
    footer.hidden = active;
    nav.hidden = !active;
    screen.hidden = !active;
    if (active) {
      window.scrollTo(0, 0);
      choose(selected);
    } else {
      window.scrollTo(0, guidePosition);
    }
  });

  toggle.hidden = false;
});
