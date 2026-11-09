"""Local, synthetic Playwright regression for the business-album handoff.

Prerequisite: an existing Studio .next-smoke production build made with
ALBUMO_TEST_MODE=1, NEXT_PUBLIC_API_URL=https://studio-api-fixture.invalid and
NEXT_PUBLIC_STOREFRONT_URL=https://storefront-fixture.invalid. A separate clean
copy's build can be supplied with --build-dir; the input is never overwritten.
--customer-regression also runs the unchanged customer browser script under the
same owned server, with a generated local preview rather than copied originals.

This script never builds, reads .env files, attaches to an existing server, or
calls a real business service. It starts direct Node/Next in a disposable clean
runtime containing a copy of that build (not its cache), then stops only its
owned Popen PID. Port 3112 must be unoccupied. All browser API/image traffic is
synthetic; unexpected requests fail the regression. Only external font GETs
are permitted. Screenshots contain generated fixtures, not customer imagery.

Use the already-installed Python Playwright environment, for example:
  frontend_album/.artifacts/boardui-python/Scripts/python.exe -I -B \
    studio_album/scripts/business-albums-browser.py --port 3112
"""

import argparse
from contextlib import contextmanager
import copy
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlencode, urlparse
import uuid
import zlib

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".artifacts" / "business-albums"
_PREPARED_RUNTIMES = set()
API = "https://studio-api-fixture.invalid"
STOREFRONT = "https://storefront-fixture.invalid"
NOW = "2026-11-04T09:00:00.000Z"
BUSINESS_ID = "11111111-1111-4111-8111-111111111111"
SECOND_BUSINESS_ID = "22222222-2222-4222-8222-222222222222"
GALLERY_ID = "33333333-3333-4333-8333-333333333333"
SHARE_ID = "44444444-4444-4444-8444-444444444444"
ALBUM_ID = "55555555-5555-4555-8555-555555555555"
PERSONAL_ID = "66666666-6666-4666-8666-666666666666"
OWNER_ID = "77777777-7777-4777-8777-777777777777"
OTHER_OWNER_ID = "88888888-8888-4888-8888-888888888888"
UUID_RE = re.compile(r"^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$", re.I)
PHOTO_IDS = [str(uuid.UUID(int=(0x12345678123440008000000000000000 + n))) for n in range(1, 151)]
# Non-contiguous, deliberately reverse-ordered source IDs catch full-gallery
# reuse and accidental sorting. Only these 120 IDs belong in the designer.
SELECTED_IDS = list(reversed(PHOTO_IDS[15:135]))
ALBUM_TITLE = "A synthetic client story"
COVER_TEXT = "Their chosen cover words"
EDITED_COVER_TEXT = "A separate private cover edit"
GOOD_PRODUCT = "clalbumoproduct000000000001"
LARGE_PRODUCT = "clalbumoproduct000000000002"
FIXED_CHOICES = {"size": "square", "cover": "hard", "paper": "matte", "pages": "twenty", "binding": "fixed-binding"}
SELECTION = {"productId": GOOD_PRODUCT, "choices": {**FIXED_CHOICES, "optional": ""}, "quantity": 1, "personalText": COVER_TEXT}
SOURCE = {"galleryId": GALLERY_ID, "galleryTitle": "Synthetic celebration gallery", "clientName": "Fixture client", "shareId": SHARE_ID, "selectionVersion": 7, "photoCount": 120}
BASE_CONFIGURATION = {
    "productName": "Everyday album", "pageCount": 20, "minimumPhotos": 24,
    "recommendedPhotos": 26, "quantity": 1, "personalText": COVER_TEXT,
    "options": [
        {"kind": "dimension", "label": "Size", "value": "8 × 8 inches", "width": 8, "height": 8, "unit": "in"},
        {"kind": "cover", "label": "Cover", "value": "Hardcover"},
        {"kind": "paper", "label": "Paper", "value": "Matte"},
        {"kind": "pages", "label": "Pages", "value": "20 pages"},
        {"kind": "binding", "label": "Binding", "value": "Fixed binding"},
    ],
}
GROUPS = [
    {"id": "size", "label": "Size", "required": True, "defaultOptionId": "square", "options": [{"id": "square", "label": "8 × 8 inches"}]},
    {"id": "cover", "label": "Cover", "required": True, "defaultOptionId": "hard", "options": [{"id": "hard", "label": "Hardcover"}]},
    {"id": "paper", "label": "Paper", "required": True, "defaultOptionId": "matte", "options": [{"id": "matte", "label": "Matte"}]},
    {"id": "pages", "label": "Pages", "required": True, "defaultOptionId": "twenty", "options": [{"id": "twenty", "label": "20 pages"}]},
    {"id": "binding", "label": "Binding", "required": True, "defaultOptionId": "fixed-binding", "options": [{"id": "fixed-binding", "label": "Fixed binding"}]},
    {"id": "optional", "label": "Gift wrap", "required": False, "options": [{"id": "wrap", "label": "Gift wrap"}]},
]
FORMATS = [
    {"id": GOOD_PRODUCT, "name": "Everyday album", "groups": copy.deepcopy(GROUPS)},
    {"id": LARGE_PRODUCT, "name": "Large story — 140-photo minimum", "groups": copy.deepcopy(GROUPS)},
]


def configuration(selection):
    assert set(selection) == {"productId", "choices", "quantity", "personalText"}, "Configuration must receive the complete, exact Selection"
    assert selection["productId"] in {GOOD_PRODUCT, LARGE_PRODUCT}
    assert selection["quantity"] == 1 and isinstance(selection["personalText"], str)
    assert len(selection["personalText"]) <= 120
    choices = selection["choices"]
    assert set(choices) <= set(FIXED_CHOICES) | {"optional"}, "Unknown format choice"
    assert {key: choices.get(key) for key in FIXED_CHOICES} == FIXED_CHOICES, "Fixed/required choices must retain exact option IDs"
    assert choices.get("optional", "") in {"", "wrap"}, "Optional choice must use its exact option ID, or None/empty"
    result = copy.deepcopy(BASE_CONFIGURATION)
    result["personalText"] = selection["personalText"]
    if selection["productId"] == LARGE_PRODUCT:
        result.update(productName="Large story", minimumPhotos=140, recommendedPhotos=145)
    return result


def summary(album_id, title, *, business=False):
    value = {
        "id": album_id, "title": title, "occasion": "TRAVEL", "revision": 1,
        "createdAt": NOW, "updatedAt": NOW, "archivedAt": None,
        "trashedAt": None, "deleteAfter": None,
        "configuration": copy.deepcopy(BASE_CONFIGURATION), "designState": "DESIGN" if business else "PHOTOS",
        "readyPhotos": 120 if business else 0, "inCart": False, "cartNeedsUpdate": False,
        "order": None, "coverPreviewUrl": None,
    }
    if business:
        value.update(businessId=BUSINESS_ID, source=copy.deepcopy(SOURCE))
    return value


def business_summary(business_id, name, status="ACTIVE", version=1):
    return {"businessId": business_id, "displayName": name, "type": "PHOTOGRAPHER", "role": "OWNER", "status": status, "version": version, "createdAt": NOW, "updatedAt": NOW}


class Fixture:
    def __init__(self, origin):
        self.origin = origin
        self.page = None
        self.phase = "gallery"
        self.owner = OWNER_ID
        self.status = "ACTIVE"
        self.business_version = 1
        self.album = None
        self.document = None
        self.personal = summary(PERSONAL_ID, "Synthetic personal album")
        self.selection = {"shareId": SHARE_ID, "version": 7, "status": "SUBMITTED", "photoIds": SELECTED_IDS[:], "submittedAt": NOW}
        self.gallery = {"id": GALLERY_ID, "businessId": BUSINESS_ID, "title": SOURCE["galleryTitle"], "clientName": SOURCE["clientName"], "status": "LIVE", "version": 9, "photoCount": 150, "readyPhotoCount": 150, "createdAt": NOW, "updatedAt": NOW}
        self.photos = [
            {"id": photo_id, "filename": f"selected-photo-{index:03d}.jpg", "width": 3600, "height": 2700, "previewUrl": API + f"/fixture-preview/{photo_id}.svg"}
            for index, photo_id in enumerate(SELECTED_IDS, 1)
        ]
        self.photo_by_id = {photo["id"]: photo for photo in self.photos}
        self.requests = []
        self.creates = []
        self.idempotency = {}
        self.design_writes = []
        self.archive_writes = []
        self.configuration_requests = []
        self.personal_reads = []
        self.context_calls = 0
        self.auth_calls = 0
        self.design_reads = []
        self.unexpected = []
        self.assertion_errors = []
        self.held = []
        self.hold_create = True
        self.hold_save = False
        self.hold_archive = False
        self.lose_success = True

    def respond(self, route, data, status=200):
        envelope = {"success": status < 400, "data" if status < 400 else "error": data}
        route.fulfill(status=status, content_type="application/json", body=json.dumps(envelope), headers={
            "Access-Control-Allow-Origin": self.origin,
            "Access-Control-Allow-Credentials": "true",
            "Cache-Control": "private, no-store",
        })

    def respond_or_hold(self, route, data, kind, hold, status=200):
        if hold:
            self.held.append((kind, route, copy.deepcopy(data), status))
        else:
            self.respond(route, data, status)

    def release(self, kind):
        matching = [entry for entry in self.held if entry[0] == kind]
        self.held = [entry for entry in self.held if entry[0] != kind]
        assert matching, f"No pending {kind} request to release"
        for _, route, data, status in matching:
            self.respond(route, data, status)

    def fail(self, route, message):
        self.unexpected.append(message)
        route.abort("blockedbyclient")

    def handle(self, route):
        # Do not let exceptions in a route callback disappear into Playwright's
        # event pump; retain the original assertion and abort the request.
        try:
            self._handle(route)
        except Exception as failure:
            self.assertion_errors.append(f"{route.request.method} {route.request.url}: {failure}")
            route.abort("failed")

    def _handle(self, route):
        request = route.request
        url = urlparse(request.url)
        method = request.method
        local = url.netloc == urlparse(self.origin).netloc and url.scheme == "http"
        api_host = url.netloc == urlparse(API).netloc and url.scheme == "https"
        screen = urlparse(self.page.url).path if self.page else ""
        self.requests.append({"method": method, "path": url.path, "query": url.query, "host": url.netloc, "phase": self.phase, "screen": screen, "type": request.resource_type})
        if url.netloc in {"fonts.googleapis.com", "fonts.gstatic.com"} and url.scheme == "https" and method == "GET":
            return route.continue_()
        if not local and not api_host:
            return self.fail(route, f"Unexpected external request: {method} {request.url}")
        if re.search(r"/(originals?|download|checkout|orders?|payments?|oauth|proof)(/|$)", url.path, re.I):
            return self.fail(route, f"Forbidden original/download/transaction request: {method} {request.url}")
        if local and not url.path.startswith("/api/"):
            if method not in {"GET", "HEAD"}:
                return self.fail(route, f"Unexpected local write: {method} {request.url}")
            if url.path.startswith("/_next/image"):
                return self.fail(route, f"Private previews must bypass server image optimization/proxying: {request.url}")
            # Only local production documents/assets, never a live proxy API.
            return route.continue_()
        if not api_host:
            return self.fail(route, f"Build must use the .invalid fixture API, not a local/live proxy: {request.url}")
        if method == "OPTIONS":
            return route.fulfill(status=204, headers={
                "Access-Control-Allow-Origin": self.origin,
                "Access-Control-Allow-Credentials": "true",
                "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, OPTIONS",
                "Access-Control-Allow-Headers": "content-type,x-csrf-token,authorization,x-requested-with",
            })
        path = url.path
        query = parse_qs(url.query, keep_blank_values=True)
        body = request.post_data_json if method in {"POST", "PATCH", "PUT"} else None
        if method in {"POST", "PATCH", "PUT"}:
            assert request.headers.get("x-csrf-token") == "fixture-csrf", "Every synthetic authenticated write must carry CSRF"
        if path == "/api/auth/me" and method == "GET":
            self.auth_calls += 1
            return self.respond(route, {"id": self.owner, "name": "Synthetic Studio owner"})
        if path == "/api/auth/csrf-token" and method == "GET":
            return self.respond(route, {"csrfToken": "fixture-csrf"})
        if path == "/api/v1/business/me" and method == "GET":
            self.context_calls += 1
            businesses = [business_summary(SECOND_BUSINESS_ID, "Synthetic studio two")]
            if self.owner == OWNER_ID:
                businesses.insert(0, business_summary(BUSINESS_ID, "Synthetic studio one", self.status, self.business_version))
            return self.respond(route, {"businesses": businesses, "application": None})
        gallery_root = f"/api/v1/business/{BUSINESS_ID}/galleries/{GALLERY_ID}"
        if path == gallery_root and method == "GET":
            assert self.phase == "gallery", "Setup/editor must not fetch the full gallery"
            # Gallery metadata deliberately has no image URLs. The editor's
            # synthetic signed-preview list is fetched only by /design.
            photos = [{"id": photo_id, "filename": self.photo_by_id.get(photo_id, {}).get("filename", f"unselected-{index:03d}.jpg"), "status": "READY", "width": 3600, "height": 2700, "previewUrl": None, "errorCode": None, "createdAt": NOW} for index, photo_id in enumerate(PHOTO_IDS, 1)]
            return self.respond(route, {"gallery": copy.deepcopy(self.gallery), "photos": photos, "share": None, "selections": [copy.deepcopy(self.selection)]})
        if path == "/api/studio/projects/formats" and method == "GET":
            return self.respond(route, FORMATS)
        if path == "/api/studio/projects/configuration" and method == "POST":
            assert self.phase == "setup", "Photo/canvas gestures must not refetch product configuration"
            self.configuration_requests.append(copy.deepcopy(body))
            return self.respond(route, configuration(body))
        if path == "/api/studio/projects" and method == "GET":
            # This shelf has no businessId/source data, regardless of which
            # business is currently selected in a separate workspace.
            items = [] if query.get("archived") == ["true"] or query.get("trash") == ["true"] else [copy.deepcopy(self.personal)]
            assert all("businessId" not in item and "source" not in item for item in items)
            self.personal_reads.append(copy.deepcopy(items))
            return self.respond(route, {"items": items, "nextCursor": None})
        if path.startswith("/fixture-preview/") and method == "GET":
            assert self.phase not in {"setup", "gallery"}, "Selection setup must not fetch previews"
            photo_id = path.rsplit("/", 1)[-1].removesuffix(".svg")
            assert photo_id in self.photo_by_id, "Only selected private previews may be loaded"
            assert "referer" not in request.headers, "Private thumbnails must use no-referrer"
            index = SELECTED_IDS.index(photo_id) + 1
            svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="720" height="540" viewBox="0 0 720 540"><rect width="720" height="540" fill="hsl({index * 31 % 360} 35% 40%)"/><circle cx="520" cy="140" r="65" fill="#ffffff" opacity=".5"/><path d="M0 470 230 190 410 410 590 260 720 470V540H0Z" fill="#ffffff" opacity=".22"/><text x="40" y="70" fill="#ffffff" font-family="sans-serif" font-size="30">SYNTHETIC PHOTO {index:03d}</text></svg>'
            return route.fulfill(status=200, content_type="image/svg+xml", body=svg, headers={"Access-Control-Allow-Origin": self.origin, "Cache-Control": "private, no-store"})
        root = f"/api/v1/business/{BUSINESS_ID}/albums"
        second_root = f"/api/v1/business/{SECOND_BUSINESS_ID}/albums"
        if path == second_root and method == "GET":
            return self.respond(route, {"items": [], "nextCursor": None})
        if path.startswith(root) and (self.owner != OWNER_ID or self.status != "ACTIVE"):
            return self.respond(route, "Private business access is no longer available.", 403)
        if path == root + "/selection-context" and method == "GET":
            assert query.get("galleryId") == [GALLERY_ID] and query.get("shareId") == [SHARE_ID]
            assert set(query) == {"galleryId", "shareId"}
            return self.respond(route, {"gallery": {key: self.gallery[key] for key in ("id", "businessId", "title", "clientName")}, "selection": copy.deepcopy(self.selection)})
        if path == root and method == "GET":
            assert query.get("archived") in (["false"], ["true"]), "Active/Archived must be explicit"
            assert query.get("limit") == ["12"]
            assert set(query) <= {"archived", "limit", "galleryId", "shareId", "after"}
            if "galleryId" in query or "shareId" in query:
                assert query.get("galleryId") == [GALLERY_ID] and query.get("shareId") == [SHARE_ID], "Both source filters must survive the handoff"
            archived = query["archived"] == ["true"]
            items = [copy.deepcopy(self.album)] if self.album and bool(self.album["archivedAt"]) == archived else []
            return self.respond(route, {"items": items, "nextCursor": None})
        if path == root and method == "POST":
            assert set(body) == {"requestId", "title", "occasion", "selection", "source"}
            assert UUID_RE.fullmatch(body["requestId"]), "Creation requestId must be a legal UUID"
            assert body["title"] == ALBUM_TITLE and body["occasion"] == "TRAVEL"
            assert body["selection"] == SELECTION, "Creation must retain fixed and optional choice values, quantity and separate cover text"
            assert body["source"] == {"galleryId": GALLERY_ID, "shareId": SHARE_ID, "selectionVersion": 7}
            self.creates.append(copy.deepcopy(body))
            if body["requestId"] not in self.idempotency:
                assert self.album is None, "One selected source must never create a second album"
                self.album = summary(ALBUM_ID, body["title"], business=True)
                self.album["configuration"] = configuration(body["selection"])
                self.idempotency[body["requestId"]] = copy.deepcopy(body)
            else:
                assert self.idempotency[body["requestId"]] == body, "Lost-success retry must reuse the SAME FULL payload"
            if self.lose_success:
                self.lose_success = False
                return self.respond_or_hold(route, "The successful response was interrupted. Retry the original request.", "create", self.hold_create, 503)
            return self.respond_or_hold(route, self.album, "create", self.hold_create)
        album_root = root + "/" + ALBUM_ID
        if path == album_root + "/design":
            assert self.album is not None
            assert self.album["source"] == SOURCE and self.selection["photoIds"] == SELECTED_IDS
            if method == "GET":
                self.design_reads.append({"photoIds": [photo["id"] for photo in self.photos], "revision": self.album["revision"]})
                return self.respond(route, {"businessId": BUSINESS_ID, "source": copy.deepcopy(SOURCE), "revision": self.album["revision"], "title": self.album["title"], "archived": bool(self.album["archivedAt"]), "configuration": copy.deepcopy(self.album["configuration"]), "pageCount": 20, "document": copy.deepcopy(self.document), "photos": copy.deepcopy(self.photos)})
            if method == "PUT":
                assert not self.album["archivedAt"], "An archived album is read only"
                assert set(body) == {"baseRevision", "document"}, "Design saves must not overwrite source or product configuration"
                assert body["baseRevision"] == self.album["revision"], "Every save must use the exact acknowledged revision"
                doc = body["document"]
                assert doc["version"] == 1 and len(doc["pages"]) == 20
                assert all(UUID_RE.fullmatch(page["id"]) for page in doc["pages"])
                placed = ([doc["cover"]["photo"]] if doc["cover"]["photo"] else []) + [photo for page in doc["pages"] for photo in page["photos"]]
                assert placed and all(photo["assetId"] in SELECTED_IDS for photo in placed), "Never place an unselected gallery photo"
                assert doc["cover"]["title"] in {COVER_TEXT, EDITED_COVER_TEXT}, "Album name must not replace independent cover text"
                self.design_writes.append(copy.deepcopy(body))
                self.document = copy.deepcopy(doc)
                self.album["revision"] += 1
                self.album["designState"] = "DESIGN"
                return self.respond_or_hold(route, {"revision": self.album["revision"]}, "save", self.hold_save)
        if path == album_root and method == "PATCH":
            assert set(body) == {"baseRevision", "archived"} and isinstance(body["archived"], bool)
            assert body["baseRevision"] == self.album["revision"], "Archive/restore must use the exact current revision"
            self.archive_writes.append(copy.deepcopy(body))
            self.album["archivedAt"] = NOW if body["archived"] else None
            self.album["revision"] += 1
            assert self.album["source"] == SOURCE and self.document["cover"]["title"] == EDITED_COVER_TEXT
            return self.respond_or_hold(route, self.album, "archive", self.hold_archive)
        if path == album_root + "/quality" and method == "GET":
            return self.respond(route, {"revision": self.album["revision"], "accepted": False, "canApprove": False, "reportHash": "a" * 64, "specificationsPending": False, "widthMm": 203.2, "heightMm": 203.2, "bleedWidthMm": 209.2, "bleedHeightMm": 209.2, "profile": {"supplier": "Synthetic printer", "targetDpi": 300, "minimumDpi": 150, "bleedMm": 3, "safeMm": 5}, "issues": [], "slots": [], "lowCount": 0, "warningCount": 0, "repeatedCount": 0})
        return self.fail(route, f"Unexpected fixture operation: {method} {request.url}")

    def assert_clean(self):
        assert not self.assertion_errors, "Fixture assertions: " + repr(self.assertion_errors)
        assert not self.unexpected, "Unexpected requests: " + repr(self.unexpected)


def private_controls_absent(page):
    expect(page.locator('input[type="file"], .library-upload')).to_have_count(0)
    forbidden = re.compile(r"cart|checkout|place order|buy now|approve|accept.*proof|confirm.*proof", re.I)
    for role in ("button", "link"):
        expect(page.get_by_role(role, name=forbidden)).to_have_count(0)
    expect(page.get_by_role("checkbox", name=re.compile(r"approve|accept.*proof|confirm.*proof", re.I))).to_have_count(0)
    expect(page.locator('a[download], a[href*="/original"], a[href*="/download"]')).to_have_count(0)
    assert not page.evaluate("Array.from(document.images).some(img => /\\/(originals?|download)(\\/|$)/i.test(img.src))")


def reduced_motion(page):
    assert page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    running = page.evaluate("""() => document.getAnimations().filter(animation => {
        const effect = animation.effect;
        const target = effect && effect.target;
        if (!target || !target.closest('.business-main')) return false;
        const timing = effect.getComputedTiming();
        return animation.playState === 'running' && (timing.duration === Infinity || Number(timing.duration) > 10);
    }).map(animation => ({name: animation.animationName || 'transition', target: animation.effect.target.className}))""")
    assert not running, f"Reduced-motion view still animates: {running}"


def capture_layouts(page, label, *, canvas=False):
    for width, height in ((1440, 1000), (390, 844), (320, 740)):
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate("scrollTo(0, 0)")
        # Allow React/CSS layout and lazy thumbnail decoding to settle, without
        # relying on an idle network that includes a deliberately held write.
        page.wait_for_function("document.documentElement.clientWidth === innerWidth")
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{label}: horizontal overflow at {width}px"
        bounded = page.evaluate("""() => Array.from(document.querySelectorAll(
            '.business-header,.business-toolbar,.business-nav,.business-main,.business-form,.business-album-context,.business-album-card,.designer-top,.book-desk,.library-photos'
        )).filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').map(el => {
            const b = el.getBoundingClientRect(); return {name: el.className, x: b.x, right: b.right, width: b.width};
        }).filter(b => b.width > 0 && (b.x < -1 || b.right > innerWidth + 1))""")
        assert not bounded, f"{label}: off-screen layout bounds at {width}px: {bounded}"
        if canvas:
            stage = page.locator(".album-canvas:visible").first
            expect(stage).to_be_visible()
            box = stage.bounding_box()
            assert box and box["width"] >= 100 and box["height"] >= 120, f"{label}: actual canvas is too small at {width}px: {box}"
            assert box["x"] >= -1 and box["x"] + box["width"] <= width + 1, f"{label}: actual canvas does not fit mobile width: {box}"
            visible_height = min(height, box["y"] + box["height"]) - max(0, box["y"])
            assert visible_height >= 100, f"{label}: headers/panels consume the viewport; canvas is not actually visible at {width}px: {box}"
        reduced_motion(page)
        page.screenshot(path=str(OUT / f"{label}-{width}.png"), full_page=not canvas, animations="disabled")
    page.set_viewport_size({"width": 1440, "height": 1000})
    page.evaluate("scrollTo(0, 0)")


def keyboard_press(locator, page):
    locator.focus()
    page.keyboard.press("Tab")
    page.keyboard.press("Shift+Tab")
    expect(locator).to_be_focused()
    assert locator.evaluate("el => el.matches(':focus-visible')"), "Keyboard action must retain visible focus"
    page.keyboard.press("Enter")


def wait_for_fixture(page, condition, message, timeout=10000):
    """Pump Playwright callbacks until the synthetic server observes a request."""
    deadline = time.monotonic() + timeout / 1000
    while not condition():
        if time.monotonic() >= deadline:
            raise AssertionError(message)
        page.wait_for_timeout(25)


def wait_for_save(page, fixture, expected_cover):
    expect(page.locator(".designer-save > [role=status]")).to_have_text("All changes saved", timeout=15000)
    fixture.assert_clean()
    assert fixture.document and fixture.document["cover"]["title"] == expected_cover
    assert fixture.album["source"] == SOURCE
    assert fixture.album["configuration"]["personalText"] == COVER_TEXT
    assert fixture.album["title"] == ALBUM_TITLE
    assert fixture.selection["photoIds"] == SELECTED_IDS and fixture.selection["version"] == 7


def gallery_to_setup(page, fixture):
    fixture.phase = "gallery"
    page.goto(fixture.origin + f"/business/galleries/{GALLERY_ID}?businessId={BUSINESS_ID}", wait_until="networkidle")
    handoff = page.get_by_role("link", name="Create or open album →", exact=True)
    expect(handoff).to_be_visible()
    href = handoff.get_attribute("href")
    parsed = urlparse(href)
    assert parsed.path == f"/business/galleries/{GALLERY_ID}/album"
    assert parse_qs(parsed.query) == {"businessId": [BUSINESS_ID], "shareId": [SHARE_ID]}
    handoff.click()
    expect(page).to_have_url(fixture.origin + href)
    expect(page.get_by_role("heading", name=re.compile(r"Give their photographs a home\.|Your client’s album is ready to open"))).to_be_visible(timeout=20000)
    fixture.phase = "setup"
    setup_media_requests = [request for request in fixture.requests if request["host"] == urlparse(API).netloc and request["screen"] == parsed.path and (request["path"].startswith("/api/v1/business/") and "/galleries/" in request["path"] or request["path"].startswith("/fixture-preview/"))]
    assert not setup_media_requests, f"Setup navigation fetched a full gallery or preview: {setup_media_requests}"
    expect(page.locator(".business-main img")).to_have_count(0)
    fixture.assert_clean()


def run(origin):
    fixture = Fixture(origin)
    errors = []
    consoles = []
    downloads = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True, args=["--disable-gpu"])
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce", service_workers="block", accept_downloads=False)
        context.route("**/*", fixture.handle)
        page = context.new_page()
        fixture.page = page
        page.on("pageerror", lambda failure: errors.append(str(failure)))
        page.on("console", lambda message: consoles.append(message.text) if message.type == "error" and not message.text.startswith("Failed to load resource:") else None)
        page.on("download", lambda download: downloads.append(download.suggested_filename))
        try:
            gallery_to_setup(page, fixture)
            create = page.get_by_role("button", name="Create album & start designing", exact=True)
            expect(create).to_be_disabled()
            expect(page.get_by_label("Album format", exact=True)).to_have_value("")
            assert not fixture.creates
            page.get_by_label("Album format", exact=True).select_option(LARGE_PRODUCT)
            expect(page.get_by_role("alert")).to_contain_text("This format needs 140 photos. The final selection has 120")
            expect(create).to_be_disabled()
            assert not fixture.creates, "Minimum-photo validation must block real creation"
            page.get_by_label("Album format", exact=True).select_option(GOOD_PRODUCT)
            page.get_by_label("Gift wrap", exact=True).select_option("wrap")
            page.get_by_label("Gift wrap", exact=True).select_option("")
            album_name = page.get_by_role("textbox", name="Album name", exact=True)
            album_name.fill("")
            expect(create).to_be_disabled()
            assert album_name.evaluate("el => el.required && el.validity.valueMissing"), "Use native required name semantics"
            album_name.fill(ALBUM_TITLE)
            page.get_by_label("Occasion", exact=True).select_option("TRAVEL")
            page.get_by_role("textbox", name="Cover text", exact=True).fill(COVER_TEXT)
            expect(create).to_be_enabled()
            expect(page.locator(".business-album-context")).to_contain_text("120")
            expect(page.locator(".business-main img")).to_have_count(0)
            capture_layouts(page, "setup")
            before_setup_images = sum(request["type"] == "image" and request["host"] == urlparse(API).netloc for request in fixture.requests)
            assert before_setup_images == 0, "Setup must only fetch lightweight context, format/configuration and filtered summaries"
            keyboard_press(create, page)
            pending = page.get_by_role("button", name="Creating your album…", exact=True)
            expect(pending).to_have_attribute("aria-busy", "true")
            expect(pending).to_be_disabled()
            assert pending.evaluate("el => el.tagName === 'BUTTON' && el.disabled"), "Busy must disable a native button, not just change its text"
            expect(album_name).to_be_disabled()
            expect(page.get_by_role("textbox", name="Cover text", exact=True)).to_be_disabled()
            expect(page.locator(".business-album-fields")).to_be_disabled()
            wait_for_fixture(page, lambda: any(entry[0] == "create" for entry in fixture.held), "The real create request never reached the fixture")
            fixture.assert_clean()
            assert len(fixture.creates) == 1 and len(fixture.idempotency) == 1
            expect(page).to_have_url(re.compile(r"/album\?"))
            reduced_motion(page)
            page.screenshot(path=str(OUT / "create-pending.png"), full_page=True, animations="disabled")
            fixture.release("create")
            expect(page.get_by_role("alert")).to_contain_text("successful response was interrupted")
            expect(album_name).to_be_disabled()
            retry = page.get_by_role("button", name="Retry original request", exact=True)
            expect(retry).to_be_enabled()
            keyboard_press(retry, page)
            expect(page.get_by_role("button", name="Creating your album…", exact=True)).to_have_attribute("aria-busy", "true")
            wait_for_fixture(page, lambda: any(entry[0] == "create" for entry in fixture.held), "The original retry never reached the fixture")
            fixture.assert_clean()
            assert len(fixture.creates) == 2 and fixture.creates[0] == fixture.creates[1]
            assert len(fixture.idempotency) == 1 and fixture.album["id"] == ALBUM_ID
            fixture.phase = "editor"
            fixture.hold_create = False
            fixture.release("create")
            edit_url = origin + f"/business/albums/{ALBUM_ID}/edit?businessId={BUSINESS_ID}"
            expect(page).to_have_url(edit_url)
            expect(page.locator(".book-designer")).to_be_visible(timeout=20000)
            expect(page.locator(".album-canvas:visible").first).to_be_visible()
            wait_for_save(page, fixture, COVER_TEXT)
            assert fixture.design_reads and fixture.design_reads[0]["photoIds"] == SELECTED_IDS
            expect(page.locator(".business-album-provenance")).to_contain_text("120 confirmed photos")
            expect(page.locator(".library-photos img")).to_have_count(24)
            private_controls_absent(page)
            configuration_count = len(fixture.configuration_requests)

            # Visit all five pages. Exactly the selected set is available; the
            # DOM never mounts 120 eager library thumbnails at once.
            seen = []
            for index in range(5):
                thumbnails = page.locator(".library-photos button")
                expect(thumbnails).to_have_count(24)
                seen.extend(thumbnails.evaluate_all("els => els.map(el => el.getAttribute('aria-label'))"))
                expect(page.get_by_role("navigation", name="Photo library pages")).to_contain_text(f"{index + 1} / 5 · 120 photos")
                if index < 4:
                    page.get_by_role("button", name="Next photos", exact=True).click()
            assert seen == ["Place " + photo["filename"] for photo in fixture.photos], "Library must preserve exactly the selected 120 photos, not the full 150-photo gallery"
            expect(page.get_by_role("button", name="Next photos", exact=True)).to_be_disabled()
            page.get_by_role("button", name="Previous photos", exact=True).click()
            expect(page.get_by_role("navigation", name="Photo library pages")).to_contain_text("4 / 5")
            search = page.get_by_role("textbox", name="Find a photo", exact=True)
            search.fill("selected-photo-120")
            expect(page.locator(".library-photos img")).to_have_count(1)
            keyboard_press(page.get_by_role("button", name="Place selected-photo-120.jpg", exact=True), page)
            page.get_by_role("button", name="Text", exact=True).click()
            cover_title = page.get_by_role("textbox", name="Cover title", exact=True)
            expect(cover_title).to_have_value(COVER_TEXT)
            cover_title.fill(EDITED_COVER_TEXT)
            fixture.hold_save = True
            save = page.get_by_role("button", name="Save design", exact=True)
            expect(save).to_be_enabled()
            keyboard_press(save, page)
            expect(save).to_have_attribute("aria-busy", "true")
            expect(save).to_be_disabled()
            wait_for_fixture(page, lambda: any(entry[0] == "save" for entry in fixture.held), "The real design save never reached the fixture")
            fixture.assert_clean()
            reduced_motion(page)
            fixture.hold_save = False
            fixture.release("save")
            wait_for_save(page, fixture, EDITED_COVER_TEXT)
            assert fixture.document["cover"]["photo"]["assetId"] == SELECTED_IDS[-1]
            page.get_by_role("button", name="Photos", exact=True).click()
            search.fill("not-a-selected-photo")
            expect(page.get_by_role("status").filter(has_text="No matching photos.")).to_be_visible()
            expect(page.locator(".library-photos img")).to_have_count(0)
            search.fill("")
            expect(page.locator(".library-photos img")).to_have_count(24)
            assert len(fixture.configuration_requests) == configuration_count
            capture_layouts(page, "editor", canvas=True)

            page.get_by_role("button", name="Preview book", exact=True).click()
            fixture.phase = "preview"
            expect(page.locator(".book-designer")).to_have_class(re.compile(r"is-preview-mode"))
            expect(page.locator(".business-album-provenance")).to_contain_text("Client design approval and business ordering are not available yet")
            page.wait_for_function("document.querySelector('.preview-inspector') !== null")
            expect(page.get_by_role("button", name="Back to editing", exact=True)).to_be_visible()
            private_controls_absent(page)
            capture_layouts(page, "preview", canvas=True)
            fixture.assert_clean()
            assert any(request["path"].endswith("/quality") for request in fixture.requests), "Preview must request advisory quality checks"
            page.get_by_role("button", name="Back to editing", exact=True).click()
            wait_for_save(page, fixture, EDITED_COVER_TEXT)

            # The source and independent cover survive reload/acknowledged save.
            fixture.phase = "editor"
            page.reload(wait_until="networkidle")
            expect(page.locator(".book-designer")).to_be_visible()
            wait_for_save(page, fixture, EDITED_COVER_TEXT)
            page.get_by_role("button", name="Text", exact=True).click()
            expect(page.get_by_role("textbox", name="Cover title", exact=True)).to_have_value(EDITED_COVER_TEXT)
            writes_before_shelf = len(fixture.design_writes)
            fixture.phase = "list"
            page.get_by_role("link", name="← Business albums", exact=True).click()
            expect(page.get_by_role("heading", name="Your business albums", exact=True)).to_be_visible()
            expect(page.get_by_role("heading", name=ALBUM_TITLE, exact=True)).to_be_visible()
            capture_layouts(page, "active")
            fixture.hold_archive = True
            archive = page.get_by_role("button", name="Archive", exact=True)
            archive.click()
            expect(archive).to_have_attribute("aria-busy", "true")
            expect(archive).to_be_disabled()
            expect(page.get_by_role("button", name="Active", exact=True)).to_be_disabled()
            expect(page.get_by_role("button", name="Archived", exact=True)).to_be_disabled()
            wait_for_fixture(page, lambda: any(entry[0] == "archive" for entry in fixture.held), "The real archive request never reached the fixture")
            fixture.assert_clean()
            fixture.hold_archive = False
            fixture.release("archive")
            expect(page.get_by_role("status").filter(has_text="Album archived.")).to_be_visible()
            expect(page.get_by_role("heading", name="Their next album starts with a selection.", exact=True)).to_be_visible()
            page.get_by_role("button", name="Archived", exact=True).click()
            expect(page.get_by_role("heading", name=ALBUM_TITLE, exact=True)).to_be_visible()
            capture_layouts(page, "archived")
            page.get_by_role("link", name="View album", exact=True).click()
            fixture.phase = "editor"
            expect(page.locator(".designer-save > [role=status]")).to_have_text("Archived · read only")
            expect(page.get_by_role("button", name="Save design", exact=True)).to_be_disabled()
            expect(page.locator(".library-photos button").first).to_be_disabled()
            private_controls_absent(page)
            assert len(fixture.design_writes) == writes_before_shelf, "Archived editor must not autosave"
            gallery_to_setup(page, fixture)
            expect(page.get_by_role("heading", name="Your client’s album is ready to open", exact=True)).to_be_visible()
            expect(page.get_by_text("This album is archived.", exact=False)).to_be_visible()
            expect(page.get_by_role("button", name="Create album & start designing", exact=True)).to_have_count(0)
            fixture.phase = "list"
            page.get_by_role("link", name="Open business albums", exact=True).click()
            expect(page.get_by_role("heading", name="Your business albums", exact=True)).to_be_visible()
            page.get_by_role("button", name="Archived", exact=True).click()
            restore = page.get_by_role("button", name="Restore", exact=True)
            expect(restore).to_be_visible()
            keyboard_press(restore, page)
            expect(page.get_by_role("status").filter(has_text="Album restored.")).to_be_visible()
            page.get_by_role("button", name="Active", exact=True).click()
            expect(page.get_by_role("heading", name=ALBUM_TITLE, exact=True)).to_be_visible()
            assert [body["archived"] for body in fixture.archive_writes] == [True, False]
            gallery_to_setup(page, fixture)
            expect(page.get_by_role("heading", name="Your client’s album is ready to open", exact=True)).to_be_visible()
            expect(page.get_by_role("button", name="Create album & start designing", exact=True)).to_have_count(0)
            fixture.phase = "editor"
            page.get_by_role("button", name="Open album", exact=True).click()
            expect(page).to_have_url(edit_url)
            expect(page.locator(".book-designer")).to_be_visible()
            wait_for_save(page, fixture, EDITED_COVER_TEXT)
            assert len(fixture.creates) == 2 and len(fixture.idempotency) == 1

            # Focus revalidation must revoke a suspended business, without
            # touching the account's independent personal albums.
            calls = fixture.context_calls
            fixture.status = "SUSPENDED"
            fixture.business_version += 1
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            expect(page.get_by_role("heading", name="Business access is suspended", exact=True)).to_be_visible()
            expect(page.locator(".book-designer, .business-main img")).to_have_count(0)
            assert fixture.context_calls > calls
            fixture.status = "ACTIVE"
            fixture.business_version += 1
            page.goto(edit_url, wait_until="networkidle")
            expect(page.locator(".book-designer")).to_be_visible()
            wait_for_save(page, fixture, EDITED_COVER_TEXT)
            calls = fixture.context_calls
            fixture.owner = OTHER_OWNER_ID
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(page.get_by_role("heading", name=re.compile(r"This business is not available to your account|Business access could not be confirmed"))).to_be_visible()
            expect(page.locator(".book-designer, .business-main img")).to_have_count(0)
            assert fixture.context_calls > calls, "Visibilitychange must revalidate business membership"
            expect(page.locator(".business-main")).not_to_contain_text(ALBUM_TITLE)
            fixture.owner = OWNER_ID
            page.goto(edit_url, wait_until="networkidle")
            expect(page.locator(".book-designer")).to_be_visible()
            wait_for_save(page, fixture, EDITED_COVER_TEXT)
            fixture.phase = "list"
            page.get_by_label("Switch business", exact=True).select_option(SECOND_BUSINESS_ID)
            expect(page).to_have_url(origin + f"/business/albums?businessId={SECOND_BUSINESS_ID}")
            expect(page.get_by_role("heading", name="Their next album starts with a selection.", exact=True)).to_be_visible()
            expect(page.locator(".book-designer, .business-main img")).to_have_count(0)
            expect(page.locator(".business-main")).not_to_contain_text(ALBUM_TITLE)
            page.get_by_label("Switch business", exact=True).select_option(BUSINESS_ID)
            expect(page.get_by_role("heading", name=ALBUM_TITLE, exact=True)).to_be_visible()
            fixture.phase = "personal"
            page.locator(".business-header").get_by_role("link", name="My albums", exact=True).click()
            expect(page.get_by_role("heading", name="Your albums", exact=True)).to_be_visible()
            expect(page.get_by_role("heading", name="Synthetic personal album", exact=True)).to_be_visible()
            expect(page.get_by_role("heading", name=ALBUM_TITLE, exact=True)).to_have_count(0)
            assert fixture.personal_reads and all(item["id"] == PERSONAL_ID for items in fixture.personal_reads for item in items)
            capture_layouts(page, "personal-shelf")
            fixture.assert_clean()
            assert not errors, "Runtime exceptions: " + repr(errors)
            assert not consoles, "Console errors: " + repr(consoles)
            assert not downloads, "No private original may be downloaded: " + repr(downloads)
            assert not fixture.held, "No fixture request may remain pending"
            assert fixture.album["source"] == SOURCE and fixture.selection["photoIds"] == SELECTED_IDS
            assert len(fixture.creates) == 2 and len(fixture.idempotency) == 1
            assert len(fixture.design_writes) == writes_before_shelf, "Reopen/revalidation/shelf/tenant navigation must not write a design"
            assert len(fixture.archive_writes) == 2 and fixture.album["archivedAt"] is None
            print("PASS final selection → lightweight setup → format/minimum-photo/native validation")
            print("PASS genuinely pending creation and exact full-payload/requestId lost-success retry; one album")
            print("PASS selected-only 120-photo editor, ≤24 library thumbnails, search/pagination, revision-safe saves and separate cover text")
            print("PASS private preview without cart/upload/proof approval, archive/read-only/restore, existing-source reopen")
            print("PASS focus/visibility membership revalidation, suspension/account/tenant isolation, personal-only shelf")
            print("PASS keyboard/native busy/reduced-motion semantics, actual mobile canvas geometry and no unexpected requests/runtime errors")
            print("Synthetic screenshots:", OUT)
        except Exception:
            try:
                page.screenshot(path=str(OUT / "failure.png"), full_page=True, animations="disabled", timeout=10000)
            except Exception as screenshot_failure:
                print("Failure screenshot could not be captured:", screenshot_failure)
            print("Browser location:", page.url)
            print("Fixture assertions:", fixture.assertion_errors)
            print("Unexpected requests:", fixture.unexpected)
            print("Runtime exceptions:", errors)
            print("Console errors:", consoles)
            raise
        finally:
            try:
                context.close()
            finally:
                browser.close()


def require_unoccupied_port(port):
    if not 1024 <= port <= 65535:
        raise ValueError("Choose an unprivileged local QA port between 1024 and 65535")
    # Bind the wildcard address, not only connect to localhost: refuse another
    # listener on any local interface. Never enumerate or stop other processes.
    for family, address in ((socket.AF_INET, "0.0.0.0"), (socket.AF_INET6, "::")):
        try:
            probe = socket.socket(family, socket.SOCK_STREAM)
        except OSError:
            if family == socket.AF_INET6:
                continue
            raise
        with probe:
            if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            if family == socket.AF_INET6:
                probe.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
            try:
                probe.bind((address, port))
            except OSError as failure:
                raise RuntimeError(f"QA port {port} is occupied/unavailable; no existing process will be stopped") from failure


def server_environment():
    # Do not inherit API/database/license/payment credentials or NODE_OPTIONS.
    safe_names = {"SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA"}
    env = {}
    for name in safe_names:
        value = os.environ.get(name)
        if value is not None:
            env[name] = value
    env.update(ALBUMO_TEST_MODE="1", NODE_ENV="production", NEXT_TELEMETRY_DISABLED="1", NEXT_PUBLIC_API_URL=API, NEXT_PUBLIC_STOREFRONT_URL=STOREFRONT)
    return env


def copy_runtime_build(build, destination):
    """Copy production runtime assets, not source, cache, traces or .env files."""
    destination.mkdir()
    for name in ("server", "static"):
        source = build / name
        if source.is_dir():
            shutil.copytree(source, destination / name, ignore=shutil.ignore_patterns("cache", "diagnostics", ".env", ".env.*"))
    for name in (
        "BUILD_ID", "build-manifest.json", "app-build-manifest.json",
        "app-path-routes-manifest.json", "react-loadable-manifest.json",
        "prerender-manifest.json", "routes-manifest.json",
        "required-server-files.json", "images-manifest.json",
        "export-marker.json", "export-detail.json",
        "fallback-build-manifest.json", "package.json",
    ):
        source = build / name
        if source.is_file():
            shutil.copy2(source, destination / name)


def synthetic_customer_preview():
    """The unchanged customer regression's local image URL gets generated pixels."""
    width, height = 720, 540
    rows = b"".join(b"\x00" + bytes((45 + y // 12, 95 + y // 9, 140 + y // 8)) * width for y in range(height))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


@contextmanager
def prepare_runtime(build_dir=None):
    """Yield a disposable .env-free runtime, usable by either browser regression.

    Usage: with prepare_runtime(clean_build / '.next-smoke') as runtime: ...
    The input build is read-only. Only this helper's new temp directory is removed.
    """
    build = Path(build_dir if build_dir is not None else ROOT / ".next-smoke").expanduser().resolve()
    if not (build / "BUILD_ID").is_file() or not (build / "server").is_dir():
        raise RuntimeError(f"Missing .next-smoke production build at {build}. Build separately before running; this script does not build.")
    OUT.mkdir(parents=True, exist_ok=True)
    # Next loads .env from its project directory even in production. A clean
    # runtime below Studio preserves local module resolution without root .env.
    with tempfile.TemporaryDirectory(prefix="owned-server-", dir=OUT) as temp_dir:
        runtime = Path(temp_dir)
        copy_runtime_build(build, runtime / ".next-smoke")
        (runtime / "next.config.mjs").write_text(
            'export default { distDir: ".next-smoke", images: { unoptimized: true }, poweredByHeader: false, '
            'async headers() { return [{ source: "/images/family.webp", headers: [{ key: "Content-Type", value: "image/png" }, { key: "Cache-Control", value: "no-store" }] }]; } };\n',
            encoding="utf-8",
        )
        (runtime / "package.json").write_text('{"name":"business-albums-local-fixture","private":true}\n', encoding="utf-8")
        # No public/customer/marketing originals are copied. This one synthetic
        # PNG preserves the existing customer test's URL without editing it.
        preview = runtime / "public" / "images" / "family.webp"
        preview.parent.mkdir(parents=True)
        preview.write_bytes(synthetic_customer_preview())
        _PREPARED_RUNTIMES.add(runtime.resolve())
        try:
            yield runtime
        finally:
            _PREPARED_RUNTIMES.discard(runtime.resolve())


@dataclass
class OwnedServer:
    process: subprocess.Popen
    origin: str
    log: object

    @property
    def pid(self):
        return self.process.pid


def stop_owned_server(server):
    """Stop exactly the Popen process returned by start_owned_server; no trees."""
    if server is None:
        return
    try:
        if server.process.poll() is None:
            server.process.terminate()
            try:
                server.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.process.kill()
                server.process.wait(timeout=5)
    finally:
        server.log.close()
    print("Stopped only owned Studio QA server PID", server.pid)


def start_owned_server(runtime, port=3112, timeout=45):
    """Start direct Node/Next and return ownership; stop it in the caller's finally."""
    require_unoccupied_port(port)
    runtime = Path(runtime).resolve()
    if runtime not in _PREPARED_RUNTIMES:
        raise RuntimeError("Refusing an unowned project directory: start the server inside with prepare_runtime(build_dir) as runtime")
    node = shutil.which("node")
    next_cli = ROOT / "node_modules" / "next" / "dist" / "bin" / "next"
    if not node or not next_cli.is_file():
        raise RuntimeError("Existing local Node/Studio Next installation is required; no dependency is installed by this script.")
    if not (runtime / ".next-smoke" / "BUILD_ID").is_file():
        raise RuntimeError("Use prepare_runtime(build_dir) before start_owned_server(runtime)")
    log = tempfile.TemporaryFile(mode="w+", encoding="utf-8")
    server = None
    try:
        # Direct Node, not npm/shell, makes this Popen PID the server PID.
        process = subprocess.Popen([node, str(next_cli), "start", "--hostname", "127.0.0.1", "--port", str(port)], cwd=runtime, env=server_environment(), stdout=log, stderr=log)
        server = OwnedServer(process=process, origin=f"http://127.0.0.1:{port}", log=log)
        deadline = time.monotonic() + timeout
        while True:
            if process.poll() is not None:
                log.seek(0)
                raise RuntimeError("Owned QA server exited: " + log.read())
            with socket.socket() as probe:
                if probe.connect_ex(("127.0.0.1", port)) == 0:
                    break
            if time.monotonic() >= deadline:
                log.seek(0)
                raise RuntimeError("Owned QA server did not become ready: " + log.read())
            time.sleep(0.15)
        print("Started owned Studio .next-smoke QA server", server.pid, "at", server.origin)
        return server
    except Exception:
        if server is not None:
            stop_owned_server(server)
        else:
            log.close()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=3112, help="Fresh, unoccupied owned-server port (default: 3112). Never attach to an existing server.")
    parser.add_argument("--build-dir", type=Path, default=ROOT / ".next-smoke", help="Existing .next-smoke input, including a separate clean-copy build (default: Studio/.next-smoke). Never overwritten.")
    parser.add_argument("--server-timeout", type=float, default=45, help="Seconds to wait for the owned production server (default: 45).")
    parser.add_argument("--customer-regression", action="store_true", help="After business checks, run the unchanged studio-ui-browser.py with --origin under the same owned, synthetic server.")
    args = parser.parse_args()
    require_unoccupied_port(args.port)
    with prepare_runtime(args.build_dir) as runtime:
        server = None
        try:
            server = start_owned_server(runtime, port=args.port, timeout=args.server_timeout)
            run(server.origin)
            if args.customer_regression:
                subprocess.run([sys.executable, "-I", "-B", str(ROOT / "scripts" / "studio-ui-browser.py"), "--origin", server.origin], cwd=ROOT, env=server_environment(), check=True)
        finally:
            stop_owned_server(server)


if __name__ == "__main__":
    main()
