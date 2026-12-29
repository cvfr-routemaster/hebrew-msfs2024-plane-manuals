#!/usr/bin/env python3
"""Build standalone aircraft pages from the published kits using Python 3.10+."""

import argparse
from html import escape, unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import quote, urlsplit


REPO = Path(__file__).resolve().parents[1]
FLIGHT_MODE = Path(__file__).with_name("flight_mode")
GITHUB = "https://github.com/cvfr-routemaster/hebrew-msfs2024-plane-manuals"
SITE = "https://cvfr-routemaster.github.io/hebrew-msfs2024-plane-manuals"
HEADING = re.compile(r"(#{1,6}) (.+)")
IMAGE = re.compile(r"!\[([^\]]+)\]\((assets/[a-zA-Z0-9][a-zA-Z0-9_.-]*\.(?:png|jpe?g|webp))\)")
TAGS = set("div span p strong em ul ol li table thead tbody tr th td br a".split())
ATTRIBUTES = set("lang dir type align width".split())

PAGE = """<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <link rel="canonical" href="{site}/manuals/{aircraft}/">
  <script>
    (() => {{
      const key = "flight-aid-manual-theme";
      const root = document.documentElement;
      try {{
        if (localStorage.getItem(key) === "light") root.dataset.theme = "light";
      }} catch {{}}

      document.addEventListener("DOMContentLoaded", () => {{
        const toggle = document.getElementById("theme-toggle");
        const hebrew = toggle.querySelector('[lang="he"]');
        const english = toggle.querySelector('[lang="en"]');
        const updateLabel = () => {{
          const light = root.dataset.theme === "light";
          hebrew.textContent = light ? "מצב כהה" : "מצב בהיר";
          english.textContent = light ? "Dark mode" : "Light mode";
        }};

        toggle.addEventListener("click", () => {{
          const theme = root.dataset.theme === "light" ? "dark" : "light";
          root.dataset.theme = theme;
          try {{ localStorage.setItem(key, theme); }} catch {{}}
          updateLabel();
        }});
        updateLabel();
        toggle.hidden = false;
      }});
    }})();
  </script>
  <style>
    :root {{
      color-scheme: dark;
      --bg: #0f1419; --panel: #172029; --text: #e6edf3; --link: #58a6ff; --border: #2a3644;
      background: var(--bg); color: var(--text);
    }}
    :root[data-theme="light"] {{
      color-scheme: light;
      --bg: #fff; --panel: #f1f4f8; --text: #202832; --link: #0759aa; --border: #a9b4bf;
    }}
    body {{ margin: 0 auto; max-width: 68rem; padding: 1rem; font: 1rem/1.65 system-ui, sans-serif; }}
    a {{ color: var(--link); }}
    nav, footer {{ padding-block: .75rem; border-block-end: 1px solid var(--border); }}
    nav {{ display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; }}
    .nav-button {{
      padding: .3rem .6rem; border: 1px solid var(--border); border-radius: .375rem;
      background: var(--panel); color: inherit; font: inherit; text-decoration: none; cursor: pointer;
    }}
    .nav-button:hover {{ border-color: var(--link); }}
    .nav-button:focus-visible {{ outline: 2px solid var(--link); outline-offset: 2px; }}
    img {{ max-inline-size: 100%; block-size: auto; }}
    h1 a, h2 a, h3 a, h4 a, h5 a, h6 a {{ color: inherit; text-decoration: none; }}
    h1 a:hover, h2 a:hover, h3 a:hover, h4 a:hover, h5 a:hover, h6 a:hover {{ text-decoration: underline; }}
    .table-scroll {{ max-inline-size: 100%; overflow-x: auto; margin-block: 1rem; }}
    table {{ width: 100%; min-width: 38rem; table-layout: fixed; border-collapse: collapse; }}
    th, td {{ border: 1px solid var(--border); padding: .45rem; vertical-align: top; overflow-wrap: anywhere; }}
    th {{ background: var(--panel); }}
    footer {{ margin-block-start: 2rem; border-block-start: 1px solid var(--border); font-size: .85rem; }}
    @media print {{
      :root, :root[data-theme] {{
        color-scheme: light;
        --bg: #fff; --panel: #fff; --text: #000; --link: #000; --border: #767676;
      }}
      nav {{ display: none; }}
      table {{ min-width: 0; }}
    }}
  </style>
{flight_head}</head>
<body>
  <nav{nav_id} aria-label="ניווט במדריך">
{controls_start}    <a class="nav-button" href="{site}/#aircraft">לכל המדריכים</a>
    <a class="nav-button" href="{source}">קובץ המקור ב־<span dir="ltr">GitHub</span></a>
    <button class="nav-button" type="button" id="theme-toggle" hidden><span lang="he">מצב בהיר</span> · <span lang="en" dir="ltr">Light mode</span></button>
{flight_navigation}  </nav>
  <main>
{content}
  </main>
{flight_screen}  <footer lang="en" dir="ltr">
    <p>Guide text is licensed under <a href="{github}/blob/main/LICENSE">CC BY-NC-SA 4.0</a>.
    Simulator screenshots are excluded from that license.</p>
    <p>Microsoft Flight Simulator 2024 © Microsoft Corporation. Hebrew Aircraft Starter Kits for Simulated Flight was created under Microsoft's
    "<a href="https://www.xbox.com/en-US/developers/rules">Game Content Usage Rules</a>" using assets from Microsoft Flight Simulator 2024, and it is not endorsed by or affiliated with Microsoft.</p>
  </footer>
</body>
</html>
"""

FLIGHT_NAVIGATION = """    <button class="nav-button" type="button" id="flight-toggle" aria-pressed="false" hidden>
      <span lang="he">מצב טיסה</span> · <span lang="en" dir="ltr">Flight Mode</span>
    </button>
    </div>
    <div id="flight-nav" aria-label="תצוגות במצב טיסה" role="group" hidden>
      <div class="flight-sequence" role="group" aria-label="ניווט בין בד״חים רגילים">
        <button class="nav-button" type="button" id="checklist-prev" hidden>הבד״ח הקודם</button>
        <button class="nav-button" type="button" data-flight-view="index" aria-pressed="false">בד״חים רגילים</button>
        <button class="nav-button" type="button" id="checklist-next" hidden>הבד״ח הבא</button>
      </div>
      <div class="flight-sequence" role="group" aria-label="ניווט בין בד״חי חירום">
        <button class="nav-button" type="button" data-flight-view="emergencies" aria-pressed="false">בד״חי חירום</button>
      </div>
      <button class="nav-button" type="button" data-flight-view="speeds" aria-pressed="false">מהירויות <bdi>V</bdi></button>
      <button class="nav-button" type="button" data-flight-view="cruise" aria-pressed="false">ביצועי שיוט</button>
    </div>
"""

FLIGHT_SCREEN = """  <section id="flight-screen" aria-label="מצב טיסה" hidden>
    <div id="flight-content"></div>
  </section>
"""


def flight_markup(profile):
    if profile is None:
        return dict(flight_head="", nav_id="", controls_start="", flight_navigation="", flight_screen="")

    style = (FLIGHT_MODE / "flight-mode.css").read_text(encoding="utf-8")
    script = (FLIGHT_MODE / "flight-mode.js").read_text(encoding="utf-8")
    config = json.dumps(profile, ensure_ascii=False).replace("<", "\\u003c")
    head = (f"<style>\n{style}</style>\n"
            f'<script type="application/json" id="flight-config">{config}</script>\n'
            f"<script>\n{script}</script>\n")
    return dict(flight_head=head, nav_id=' id="manual-nav"', controls_start='    <div class="manual-controls">\n',
                flight_navigation=FLIGHT_NAVIGATION, flight_screen=FLIGHT_SCREEN)


class KitHTML(HTMLParser):
    """Accept the small set of HTML used by our GitHub manuals."""

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            links = [value for name, value in attrs if name == "href"]
            if len(links) != 1 or not links[0]:
                raise ValueError("Expected one HTTPS link target")
            url = urlsplit(links[0])
            if url.scheme != "https" or not url.hostname or url.username is not None:
                raise ValueError("Only HTTPS links are supported")
            attrs = [(name, value) for name, value in attrs if name != "href"]
        if tag not in TAGS or any(name not in ATTRIBUTES for name, _ in attrs):
            raise ValueError(f"Unsupported HTML: {self.get_starttag_text()}")

    def handle_endtag(self, tag):
        if tag not in TAGS:
            raise ValueError(f"Unsupported HTML: </{tag}>")


def convert(source, flight_profile=None):
    aircraft = source.parent.name
    title = None
    anchors = set()
    content = []
    files = {}
    validator = KitHTML()

    # The published files use Markdown headings and images, with HTML for RTL
    # paragraphs, lists and tables. Keep that HTML and its directional spans.
    for number, line in enumerate(source.read_text(encoding="utf-8-sig").splitlines(), 1):
        try:
            heading = HEADING.fullmatch(line)
            picture = IMAGE.fullmatch(line)
            if heading:
                marks, label = heading.groups()
                if re.search(r"[*`\[\]]", label):
                    raise ValueError("Inline Markdown in headings is unsupported")
                validator.feed(label)
                plain = unescape(re.sub(r"<[^>]+>", "", label)).replace("\u2060", "")
                if len(marks) == 1:
                    if title is not None:
                        raise ValueError("Multiple title headings")
                    title = plain
                stem = re.sub(r"[^\w]+", "-", plain.casefold()).strip("-") or "section"
                anchor = stem
                suffix = 2
                while anchor in anchors:
                    anchor = f"{stem}-{suffix}"
                    suffix += 1
                anchors.add(anchor)
                tag = f"h{len(marks)}"
                content.append(f'<{tag} id="{anchor}"><a href="#{anchor}">{label}</a></{tag}>')
            elif picture:
                alt, asset = picture.groups()
                image = source.parent / asset
                if not image.resolve().is_relative_to(source.parent):
                    raise ValueError(f"Image must stay within the manual folder: {asset}")
                files[f"{aircraft}/{asset}"] = image.read_bytes()
                content.append(f'<img src="{asset}" alt="{escape(alt)}">')
            elif not line.strip() or line.lstrip().startswith("<"):
                validator.feed(line + "\n")
                if line.startswith("<table "):
                    content.append('<div class="table-scroll" tabindex="0" role="region" aria-label="טבלת נתונים">')
                # GitHub's numeric cell widths are HTML display hints. The
                # standalone page uses percentage widths and scrolls the table.
                if line.startswith("<td "):
                    line = re.sub(r' width="[0-9]+"', "", line, count=1)
                content.append(line)
                if line == "</table>":
                    content.append("</div>")
            else:
                raise ValueError("Expected a Markdown heading, a local image, or kit HTML")
        except (OSError, ValueError) as error:
            raise ValueError(f"{source.name}:{number}: {error}") from error

    validator.close()
    if not title:
        raise ValueError(f"Missing title in {source.name}")
    files[f"{aircraft}/index.html"] = PAGE.format(
        title=escape(title), aircraft=quote(aircraft), site=SITE, github=GITHUB,
        source=f"{GITHUB}/blob/main/{quote(aircraft)}/{quote(source.name)}",
        content="\n".join(content),
        **flight_markup(flight_profile),
    ).encode("utf-8")
    return files


def main():
    parser = argparse.ArgumentParser(
        description=__doc__,
        epilog="From the repository root: python tools/build_manuals.py docs/manuals",
    )
    parser.add_argument("output", type=Path, help="Dedicated folder for the generated manuals")
    parser.add_argument("--check", action="store_true", help="Check the existing output without writing")
    args = parser.parse_args()
    output = args.output.resolve()
    sources = sorted(REPO.glob("*/*-starter-kit.md"))

    try:
        if not sources:
            raise ValueError("No published manuals found")
        if REPO.is_relative_to(output) or any(output.is_relative_to(p.parent) for p in sources):
            raise ValueError("Choose an output folder outside the source manuals")
        files = {}
        profiles = json.loads((FLIGHT_MODE / "aircraft.json").read_text(encoding="utf-8"))
        for source in sources:
            files.update(convert(source, profiles.get(source.parent.name)))
        existing = {
            p.relative_to(output).as_posix()
            for p in output.rglob("*") if p.is_file()
        }
        unexpected = sorted(existing - files.keys())
        if unexpected:
            raise ValueError(f"Unexpected files in output folder: {', '.join(unexpected)}")
        for name, data in sorted(files.items()):
            target = output / name
            if not target.resolve().is_relative_to(output):
                raise ValueError(f"Output path escapes the target folder: {name}")
            if args.check:
                if not target.is_file() or target.read_bytes() != data:
                    raise ValueError(f"Missing or out of date: {name}")
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")

    action = "Checked" if args.check else "Built"
    print(f"{action} {len(sources)} manuals in {output}")


if __name__ == "__main__":
    main()
