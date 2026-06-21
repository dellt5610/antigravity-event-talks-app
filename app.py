import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from flask import Flask, jsonify, render_template
import urllib.request
import urllib.error
import html
import re

app = Flask(__name__)

FEED_URL = "https://cloud.google.com/feeds/bigquery-release-notes.xml"

ATOM_NS = "http://www.w3.org/2005/Atom"


def strip_html_tags(text: str) -> str:
    """Remove HTML tags and decode HTML entities from a string."""
    clean = re.sub(r"<[^>]+>", " ", text)
    clean = html.unescape(clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    return clean


def fetch_feed() -> list[dict]:
    """Fetch and parse the BigQuery release notes Atom feed."""
    req = urllib.request.Request(
        FEED_URL,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; BQReleaseNotesApp/1.0)"
        },
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        raw_xml = response.read()

    root = ET.fromstring(raw_xml)

    entries = []
    for entry in root.findall(f"{{{ATOM_NS}}}entry"):
        title_el = entry.find(f"{{{ATOM_NS}}}title")
        summary_el = entry.find(f"{{{ATOM_NS}}}summary")
        content_el = entry.find(f"{{{ATOM_NS}}}content")
        published_el = entry.find(f"{{{ATOM_NS}}}published")
        updated_el = entry.find(f"{{{ATOM_NS}}}updated")
        link_el = entry.find(f"{{{ATOM_NS}}}link")
        id_el = entry.find(f"{{{ATOM_NS}}}id")

        title = title_el.text if title_el is not None else "No Title"
        raw_content = ""
        if content_el is not None and content_el.text:
            raw_content = content_el.text
        elif summary_el is not None and summary_el.text:
            raw_content = summary_el.text

        plain_text = strip_html_tags(raw_content)

        date_str = ""
        if published_el is not None and published_el.text:
            date_str = published_el.text
        elif updated_el is not None and updated_el.text:
            date_str = updated_el.text

        formatted_date = ""
        iso_date = ""
        if date_str:
            try:
                dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
                formatted_date = dt.strftime("%B %d, %Y")
                iso_date = dt.isoformat()
            except ValueError:
                formatted_date = date_str
                iso_date = date_str

        link = ""
        if link_el is not None:
            link = link_el.get("href", "")

        entry_id = id_el.text if id_el is not None else ""

        # Detect update type from title
        update_type = "UPDATE"
        title_lower = (title or "").lower()
        if "deprecat" in title_lower:
            update_type = "DEPRECATED"
        elif "announc" in title_lower or "launch" in title_lower or "new" in title_lower:
            update_type = "NEW"
        elif "fix" in title_lower or "bug" in title_lower:
            update_type = "FIX"
        elif "feature" in title_lower or "preview" in title_lower or "ga" in title_lower:
            update_type = "FEATURE"
        elif "change" in title_lower or "updat" in title_lower:
            update_type = "UPDATE"
        elif "break" in title_lower:
            update_type = "BREAKING"

        entries.append(
            {
                "id": entry_id,
                "title": title,
                "content_html": raw_content,
                "content_plain": plain_text,
                "date": formatted_date,
                "iso_date": iso_date,
                "link": link,
                "type": update_type,
            }
        )

    return entries


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/release-notes")
def release_notes():
    try:
        entries = fetch_feed()
        return jsonify(
            {
                "success": True,
                "entries": entries,
                "fetched_at": datetime.now(timezone.utc).strftime(
                    "%B %d, %Y at %H:%M UTC"
                ),
                "count": len(entries),
            }
        )
    except urllib.error.URLError as e:
        return jsonify({"success": False, "error": f"Network error: {str(e)}"}), 502
    except ET.ParseError as e:
        return jsonify({"success": False, "error": f"XML parse error: {str(e)}"}), 502
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
