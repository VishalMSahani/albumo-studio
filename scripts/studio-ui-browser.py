"""Native Playwright regression for the customer Studio redesign.

All API/upload traffic is fulfilled in-browser with synthetic data. No live
backend, customer photos, orders, OAuth, or payment operations are used.
Run with --start-server after an ALBUMO_TEST_MODE=1 production build using
NEXT_PUBLIC_API_URL=https://studio-api-fixture.invalid and
NEXT_PUBLIC_STOREFRONT_URL=https://storefront-fixture.invalid.
"""
import argparse
import base64
import copy
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlencode, urlparse
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
API = "https://studio-api-fixture.invalid"
SELECTION = {
    "productId": "clalbumoproduct000000000001",
    "choices": {"size": "square", "cover": "hard", "paper": "matte", "pages": "twenty", "binding": "fixed-binding", "optional": ""},
    "quantity": 2,
    "personalText": "Our chosen cover text",
}
CONFIG = {
    "productName": "Everyday album", "pageCount": 20, "minimumPhotos": 24,
    "recommendedPhotos": 26, "quantity": 2, "personalText": SELECTION["personalText"],
    "options": [
        {"kind": "dimension", "label": "Size", "value": "8 × 8 inches", "width": 8, "height": 8, "unit": "in"},
        {"kind": "cover", "label": "Cover", "value": "Hardcover"},
        {"kind": "paper", "label": "Paper", "value": "Matte"},
        {"kind": "pages", "label": "Pages", "value": "20 pages"},
    ],
}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=")


class Fixture:
    def __init__(self, origin):
        self.origin = origin
        self.owner = "owner-fixture"
        self.mode = "ready"
        self.project = None
        self.photos = []
        self.document = None
        self.configuration_requests = []
        self.creates = []
        self.keys = {}
        self.hold_config = False
        self.hold_put = False
        self.hold_editor = False
        self.held = []
        self.fail_put = False
        self.lose_create = True
        self.project_error = False
        self.closed = False
        self.auth_calls = 0
        self.unexpected = []

    def respond(self, route, data, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps({"success": status < 400, **({"data": data} if status < 400 else {"error": data})}), headers={"Access-Control-Allow-Origin": self.origin, "Access-Control-Allow-Credentials": "true"})

    def release(self, kind):
        held = self.held[:]
        self.held = []
        for route, data, pending_kind in held:
            if kind == pending_kind:
                if pending_kind == "editor":
                    route.continue_()
                else:
                    self.respond(route, data)
            else:
                self.held.append((route, data, pending_kind))

    def photo(self, name, status="READY", selected=True, contributor="You"):
        return {"id": f"photo-{len(self.photos) + 1}", "filename": name, "status": status, "selected": selected, "contributor": contributor, "previewUrl": self.origin + "/images/family.webp", "width": 2600, "height": 2600, "errorCode": None}

    def handle(self, route):
        request = route.request
        url = urlparse(request.url)
        if url.netloc == urlparse(self.origin).netloc:
            if self.hold_editor and url.path.endswith("/edit") and "_rsc=" in url.query:
                self.held.append((route, None, "editor"))
                return
            return route.continue_()
        if url.netloc in ("fonts.googleapis.com", "fonts.gstatic.com") and request.method == "GET":
            return route.continue_()
        if url.netloc != "studio-api-fixture.invalid":
            # Block real storefront, photo CDN and other external destinations.
            return route.abort()
        path = url.path
        method = request.method
        if method == "OPTIONS":
            return route.fulfill(status=204, headers={"Access-Control-Allow-Origin": self.origin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, OPTIONS", "Access-Control-Allow-Headers": "content-type,x-csrf-token,authorization"})
        body = request.post_data_json if method in ("POST", "PATCH", "PUT") and path.startswith("/api/") else None
        if method in ("POST", "PATCH", "PUT") and path.startswith("/api/studio/projects"):
            assert request.headers.get("x-csrf-token") == "fixture-csrf"
        if path == "/api/auth/me":
            self.auth_calls += 1
            return self.respond(route, {"id": self.owner, "name": "Studio tester", "email": "studio@example.invalid"}) if self.mode == "ready" else self.respond(route, "Sign in", 401)
        if path == "/api/auth/csrf-token":
            return self.respond(route, {"csrfToken": "fixture-csrf"})
        if path == "/api/auth/refresh":
            return self.respond(route, "Sign in", 401)
        if path == "/api/studio/projects/configuration":
            assert body == SELECTION, "The full storefront selection must survive configuration"
            self.configuration_requests.append(copy.deepcopy(body))
            if self.hold_config:
                self.held.append((route, CONFIG, "config"))
                return
            return self.respond(route, CONFIG)
        if path == "/api/studio/projects" and method == "POST":
            assert body["selection"] == SELECTION
            self.creates.append(copy.deepcopy(body))
            if body["requestId"] not in self.keys:
                now = "2026-11-04T09:00:00.000Z"
                self.project = {"id": "11111111-1111-4111-8111-111111111111", "title": body["title"], "occasion": body["occasion"], "revision": 1, "createdAt": now, "updatedAt": now, "archivedAt": None, "trashedAt": None, "deleteAfter": None, "configuration": copy.deepcopy(CONFIG), "designState": "PHOTOS", "readyPhotos": 0, "inCart": False, "cartNeedsUpdate": False, "order": None, "coverPreviewUrl": None, "owner": self.owner}
                self.keys[body["requestId"]] = self.project
            if self.lose_create:
                self.lose_create = False
                return self.respond(route, "The response was interrupted. Please retry.", 503)
            return self.respond(route, self.keys[body["requestId"]])
        if path == "/api/studio/projects" and method == "GET":
            shelf = url.query
            items = [self.project] if self.project and self.project["owner"] == self.owner and "trash=true" not in shelf and "archived=true" not in shelf else []
            return self.respond(route, {"items": items, "nextCursor": None})
        if path == "/api/studio/guest/exchange":
            assert body["token"] == "b" * 64
            return self.respond(route, {"token": "c" * 64, "projectId": "11111111-1111-4111-8111-111111111111", "title": self.project["title"], "expiresAt": "2026-11-05T09:00:00.000Z"})
        guest = path.startswith("/api/studio/guest")
        if guest:
            assert request.headers.get("authorization") == "StudioGuest " + "c" * 64
            assert "x-csrf-token" not in request.headers
            if self.closed:
                return self.respond(route, "Upload session unavailable.", 403)
        if path.startswith("/fixture-upload/"):
            assert method == "PUT" and request.post_data_buffer, "Private upload must PUT the original file bytes"
            if self.fail_put:
                return self.respond(route, "Connection interrupted", 503)
            if self.hold_put:
                self.held.append((route, {"uploaded": True}, "put"))
                return
            return self.respond(route, {"uploaded": True})
        base = "/api/studio/projects/11111111-1111-4111-8111-111111111111"
        if not guest and path.startswith(base) and (not self.project or self.project["owner"] != self.owner):
            return self.respond(route, "Album unavailable.", 404)
        if path == base:
            return self.respond(route, "Album details temporarily unavailable.", 503) if self.project_error else self.respond(route, self.project)
        if path == base + "/invites":
            self.closed = False
            return self.respond(route, {"id": "22222222-2222-4222-8222-222222222222", "token": "b" * 64, "expiresAt": "2026-11-05T09:00:00.000Z"})
        if path == base + "/invites/close":
            self.closed = True
            return self.respond(route, {"closed": True})
        if path.endswith("/complete"):
            photo = next(p for p in self.photos if p["id"] == path.split("/")[-2])
            photo["status"] = "PROCESSING"
            return self.respond(route, {"id": photo["id"], "status": photo["status"]})
        if method == "POST" and (path == base + "/photos" or path == "/api/studio/guest/uploads"):
            photo = next((p for p in self.photos if p.get("requestId") == body["requestId"]), None)
            if photo is None:
                photo = self.photo(body["filename"], "UPLOADING", contributor="Mira" if guest else "You")
                photo["requestId"] = body["requestId"]
                self.photos.append(photo)
            return self.respond(route, {"id": photo["id"], "status": photo["status"], "uploadUrl": API + "/fixture-upload/" + photo["id"], "headers": {"Content-Type": "application/octet-stream"}})
        if path == "/api/studio/guest/uploads":
            return self.respond(route, [{"id": p["id"], "filename": p["filename"], "status": p["status"]} for p in self.photos if p["contributor"] == "Mira"])
        if path == base + "/photos":
            ready = sum(p["status"] == "READY" and p["selected"] for p in self.photos)
            processing = sum(p["status"] in ("UPLOADING", "PROCESSING") for p in self.photos)
            return self.respond(route, {"ready": ready, "processing": processing, "minimumPhotos": 24, "recommendedPhotos": 26, "canDesign": ready >= 24 and not self.project["archivedAt"], "items": self.photos, "nextCursor": None})
        if path.startswith(base + "/photos/") and method == "PATCH":
            next(p for p in self.photos if p["id"] == path.split("/")[-1])["selected"] = body["selected"]
            return self.respond(route, {"selected": body["selected"]})
        if path == base + "/design":
            if method == "GET":
                return self.respond(route, {"revision": self.project["revision"], "title": self.project["title"], "archived": False, "configuration": CONFIG, "pageCount": 20, "document": self.document, "photos": [p for p in self.photos if p["status"] == "READY" and p["selected"]]})
            assert body["baseRevision"] == self.project["revision"]
            self.document = copy.deepcopy(body["document"])
            self.project["designState"] = "DESIGN"
            self.project["revision"] += 1
            return self.respond(route, {"revision": self.project["revision"]})
        if path == base + "/quality":
            return self.respond(route, {"revision": self.project["revision"], "accepted": False, "canApprove": True, "reportHash": "a" * 64, "specificationsPending": False, "widthMm": 203.2, "heightMm": 203.2, "bleedWidthMm": 209.2, "bleedHeightMm": 209.2, "profile": {"supplier": "Synthetic printer", "targetDpi": 300, "minimumDpi": 150, "bleedMm": 3, "safeMm": 5}, "issues": [], "slots": [], "lowCount": 0, "warningCount": 0, "repeatedCount": 0})
        self.unexpected.append((method, path))
        return self.respond(route, "Unexpected fixture operation", 500)


def check_account_header(page):
    header = page.locator(".studio-header")
    account = header.get_by_role("link", name="Studio tester", exact=True)
    expect(account).to_be_visible()
    expect(account).to_have_attribute("aria-label", "Studio tester")
    bounds, badge = header.bounding_box(), account.bounding_box()
    assert badge["y"] >= bounds["y"] - 1
    assert badge["y"] + badge["height"] <= bounds["y"] + bounds["height"] + 1, "Account badge must not overlap the next page"
    assert badge["x"] + badge["width"] <= bounds["x"] + bounds["width"] + 1


def run(origin):
    out = ROOT / ".artifacts" / "studio-ui"
    out.mkdir(parents=True, exist_ok=True)
    fixture = Fixture(origin)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, channel="chrome", args=["--disable-gpu"])
        context = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
        context.route("**/*", fixture.handle)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" and re.search(r"hydration|did not match|uncontrolled|controlled input", message.text, re.I) else None)
        try:
            page.goto(origin + "/", wait_until="networkidle")
            expect(page.get_by_role("heading", name="Your albums", exact=True)).to_be_visible()
            expect(page.get_by_role("heading", name="Your next album starts here")).to_be_visible()
            page.locator(".project-tabs").get_by_text("Trash", exact=True).click()
            expect(page.get_by_role("heading", name="Trash is empty")).to_be_visible()
            page.screenshot(path=str(out / "dashboard-empty.png"), full_page=True, animations="disabled")
            start = "/start?" + urlencode({"product": SELECTION["productId"], "choices": json.dumps(SELECTION["choices"]), "quantity": "2", "text": SELECTION["personalText"]})
            fixture.hold_config = True
            page.goto(origin + start, wait_until="domcontentloaded")
            expect(page.get_by_role("button", name="Checking your album…")).to_have_attribute("aria-busy", "true")
            expect(page.get_by_role("form", name="Album details")).to_have_attribute("aria-busy", "true")
            fixture.hold_config = False
            fixture.release("config")
            expect(page.get_by_role("button", name="Continue to photos")).to_be_enabled()
            expect(page.locator(".album-steps [aria-current=step]")).to_have_text("1Details")
            album_name = page.get_by_role("textbox", name="Album name")
            album_name.fill("")
            page.get_by_role("button", name="Continue to photos").click()
            assert len(fixture.creates) == 0, "Native required validation must block creation"
            assert album_name.evaluate("el => el.validity.valueMissing")
            album_name.fill("A separate Studio name")
            page.get_by_label("Occasion", exact=True).select_option("TRAVEL")
            page.keyboard.press("Tab")
            page.get_by_role("button", name="Continue to photos").focus()
            assert page.get_by_role("button", name="Continue to photos").evaluate("el => el.matches(':focus-visible')")
            for width in (1440, 390, 320):
                page.set_viewport_size({"width": width, "height": 1000})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Details overflow at {width}"
                check_account_header(page)
                assert page.locator(".studio-step-label").first.evaluate("el => getComputedStyle(el).backgroundColor == 'rgba(0, 0, 0, 0)'")
                page.screenshot(path=str(out / f"details-{width}.png"), full_page=True, animations="disabled")
            page.get_by_role("button", name="Continue to photos").click()
            expect(page.locator(".studio-notice[role=alert]")).to_contain_text("response was interrupted")
            expect(album_name).to_be_disabled()
            page.get_by_role("button", name="Retry opening my album").click()
            expect(page).to_have_url(re.compile(r"/projects/11111111-1111-4111-8111-111111111111/photos\?auto=1$"))
            assert len(fixture.creates) == 2 and fixture.creates[0] == fixture.creates[1], "Uncertain retry must reuse the exact operation"
            assert fixture.project["title"] == "A separate Studio name" and CONFIG["personalText"] == SELECTION["personalText"]
            expect(page.locator(".album-steps [aria-current=step]")).to_have_text("2Photos")
            picker = page.get_by_label("Choose photos", exact=True)
            expect(picker).to_be_enabled()
            fixture.hold_put = True
            picker.set_input_files({"name": "moment.png", "mimeType": "image/png", "buffer": PNG})
            expect(page.locator(".studio-dropzone")).to_have_attribute("aria-busy", "true")
            expect(page.get_by_role("progressbar", name="Files uploaded")).to_have_attribute("aria-valuenow", "0")
            expect(page.get_by_text("Your photos are on their way.", exact=True)).to_be_visible()
            expect(page.locator(".studio-upload-orbit svg")).to_have_css("animation-name", "none")
            page.emulate_media(reduced_motion="no-preference")
            expect(page.locator(".studio-upload-orbit svg")).to_have_css("animation-name", "spin")
            page.emulate_media(reduced_motion="reduce")
            fixture.hold_put = False
            fixture.release("put")
            expect(page.get_by_role("progressbar", name="Files uploaded")).to_have_attribute("aria-valuenow", "1")
            expect(page.get_by_role("progressbar", name="Ready photos")).to_have_attribute("aria-valuenow", "0")
            expect(page.get_by_role("button", name="Continue to design")).to_be_disabled()
            expect(page.get_by_text("Preparing 1 photo for your album…")).to_be_visible()
            fixture.photos[0]["status"] = "READY"
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(page.get_by_role("progressbar", name="Ready photos")).to_have_attribute("aria-valuenow", "1")
            fixture.fail_put = True
            picker.set_input_files({"name": "retry.png", "mimeType": "image/png", "buffer": PNG})
            expect(page.locator(".studio-upload-queue")).to_contain_text("did not finish uploading")
            failed_id = fixture.photos[-1]["id"]
            fixture.fail_put = False
            page.reload(wait_until="networkidle")
            expect(page.locator(".studio-upload-queue")).to_contain_text("Upload complete")
            assert len(fixture.photos) == 2 and fixture.photos[-1]["id"] == failed_id, "Reload recovery must reuse the same reservation"
            fixture.fail_put = True
            picker.set_input_files({"name": "discard.png", "mimeType": "image/png", "buffer": PNG})
            expect(page.locator(".studio-upload-queue")).to_contain_text("did not finish uploading")
            page.get_by_role("button", name="Discard pending uploads").click()
            expect(page.get_by_role("button", name="Discard pending uploads")).to_have_count(0)
            fixture.photos[-1]["status"] = "FAILED"
            fixture.fail_put = False
            picker.set_input_files({"name": "phone.heic", "mimeType": "image/heic", "buffer": PNG})
            expect(page.locator(".studio-notice[role=alert]")).to_contain_text("No supported photos selected")
            assert len(fixture.photos) == 3
            # Real drop interaction uses the same upload/recovery contract.
            page.locator(".studio-dropzone").evaluate("""el => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([1,2,3])], 'dropped.jpg', {type:'image/jpeg'})); el.dispatchEvent(new DragEvent('dragover', {bubbles:true, dataTransfer:dt})); }""")
            expect(page.locator(".studio-dropzone")).to_have_attribute("data-drag-over", "true")
            page.locator(".studio-dropzone").evaluate("""el => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([1,2,3])], 'dropped.jpg', {type:'image/jpeg'})); el.dispatchEvent(new DragEvent('drop', {bubbles:true, dataTransfer:dt})); }""")
            expect(page.locator(".studio-upload-queue")).to_contain_text("Upload complete")
            expect(page.locator(".studio-notice[role=alert]")).to_have_count(0)
            page.locator(".studio-invitation summary").click()
            page.get_by_role("button", name="Create a private QR").click()
            expect(page.locator(".invite-qr")).to_be_visible()
            invite = page.get_by_role("textbox", name="Private invitation link").input_value()
            assert invite.endswith("#" + "b" * 64)
            for width in (1440, 390, 320):
                page.set_viewport_size({"width": width, "height": 1000})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Photos overflow at {width}"
                check_account_header(page)
                page.screenshot(path=str(out / f"photos-{width}.png"), full_page=True, animations="disabled")
            # A healthy collection poll must not hide a failed project load.
            fixture.project_error = True
            page.reload(wait_until="networkidle")
            expect(page.locator(".studio-notice[role=alert]")).to_contain_text("Album details temporarily unavailable")
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(page.locator(".studio-notice[role=alert]")).to_contain_text("Album details temporarily unavailable")
            fixture.project_error = False
            page.get_by_role("button", name="Retry loading").click()
            expect(page.locator(".studio-notice[role=alert]")).to_have_count(0)
            # Sufficient READY photos + a separate processing asset: explicit
            # navigation is allowed but automatic advancement waits.
            for photo in fixture.photos:
                if photo["status"] != "FAILED":
                    photo["status"] = "READY"
            while sum(p["status"] == "READY" for p in fixture.photos) < 24:
                fixture.photos.append(fixture.photo("ready-moment.png"))
            fixture.photos.append(fixture.photo("friend-preparing.png", "PROCESSING", contributor="Mira"))
            fixture.photos.append(fixture.photo("not-selected.png", selected=False))
            fixture.photos.append(fixture.photo("cancelled.png", "CANCELLED", selected=False))
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(page.get_by_role("button", name="Continue to design")).to_be_enabled()
            expect(page.get_by_text("You can design with your ready photos now, or wait for the rest.")).to_be_visible()
            expect(page.locator(".studio-auto-advance")).to_have_count(0)
            cancelled = page.locator('[data-photo-status="CANCELLED"]')
            expect(cancelled).to_contain_text("Upload cancelled")
            expect(cancelled.locator(".studio-photo-processing")).to_have_count(0)
            fixture.hold_editor = True
            page.get_by_role("button", name="Continue to design").click()
            expect(page.get_by_role("button", name="Opening your designer…")).to_have_attribute("aria-busy", "true")
            fixture.hold_editor = False
            fixture.release("editor")
            # A cold editor route loads a separate client bundle. Wait for the
            # actual stage, not merely the URL changing before its UI commits.
            expect(page.locator(".album-steps [aria-current=step]")).to_have_text("3Design", timeout=20000)
            expect(page.locator(".album-canvas").first).to_be_visible()
            check_account_header(page)
            # The existing compact editor hides its save-status label on mobile;
            # verify the acknowledged save state and persisted document instead.
            expect(page.locator(".designer-save > [role=status]")).to_have_text("All changes saved", timeout=15000)
            assert fixture.document["cover"]["title"] == SELECTION["personalText"], "Studio name must not replace selected cover text"
            assert len(fixture.document["pages"]) == 20
            page.screenshot(path=str(out / "editor.png"), animations="disabled")
            # Automatic advance can be cancelled and does not override agency.
            for photo in fixture.photos:
                if photo["status"] == "PROCESSING":
                    photo["status"] = "READY"
            page.goto(origin + "/projects/11111111-1111-4111-8111-111111111111/photos?auto=1", wait_until="networkidle")
            expect(page.locator(".studio-auto-advance")).to_be_visible()
            page.get_by_role("button", name="Keep collecting first").click()
            expect(page).to_have_url(origin + "/projects/11111111-1111-4111-8111-111111111111/photos")
            expect(page.locator(".studio-auto-advance")).to_have_count(0)
            # Account-scoped recovery/private project boundaries remain intact.
            fixture.owner = "another-account"
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            expect(page.locator(".studio-notice[role=alert]")).to_contain_text("Album unavailable")
            expect(page.locator(".studio-upload-queue li")).to_have_count(0)
            fixture.owner = "owner-fixture"
            auth_calls = fixture.auth_calls
            page.goto(invite, wait_until="networkidle")
            expect(page.get_by_role("button", name="Add my moments")).to_be_visible()
            page.get_by_role("button", name="Add my moments").click()
            expect(page.get_by_label("Choose photos", exact=True)).to_be_enabled()
            assert fixture.auth_calls == auth_calls, "Guest contribution must not bootstrap cookie auth"
            assert page.locator(".session-pill,.studio-photo-grid,.studio-header").count() == 0
            assert "#" not in page.url
            page.set_viewport_size({"width": 320, "height": 1000})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Guest upload overflow"
            page.screenshot(path=str(out / "guest-320.png"), full_page=True, animations="disabled")
            page.goto(origin + "/", wait_until="networkidle")
            expect(page.get_by_role("heading", name="A separate Studio name", exact=True)).to_be_visible()
            expect(page.get_by_text("No cover preview yet", exact=True)).to_be_visible()
            for width in (1440, 390, 320):
                page.set_viewport_size({"width": width, "height": 1000})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"Dashboard overflow at {width}"
                check_account_header(page)
                page.screenshot(path=str(out / f"dashboard-{width}.png"), full_page=True, animations="disabled")
            assert not fixture.unexpected, fixture.unexpected
            assert not errors, errors
            print("PASS native form/busy semantics, exact configured handoff and idempotent retry")
            print("PASS honest upload/progress, failed PUT reload recovery, discard, validation and drag/drop")
            print("PASS project-error recovery, ready-vs-processing navigation, editor autosave and cover-text separation")
            print("PASS cancellable transition, account isolation, QR guest boundary, keyboard and 320/390/1440px layouts")
            print("PASS reduced motion and no runtime errors; synthetic screenshots:", out)
        except Exception:
            page.screenshot(path=str(out / "failure.png"), full_page=True, animations="disabled")
            print("Browser location:", page.url)
            print("Unexpected fixture requests:", fixture.unexpected)
            print("Runtime errors:", errors)
            raise
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="http://localhost:3111")
    parser.add_argument("--start-server", action="store_true")
    args = parser.parse_args()
    server = None
    log = tempfile.TemporaryFile(mode="w+")
    try:
        if args.start_server:
            port = urlparse(args.origin).port
            with socket.socket() as probe:
                if probe.connect_ex(("127.0.0.1", port)) == 0:
                    raise RuntimeError("QA port already occupied; no existing process will be stopped")
            env = {**os.environ, "ALBUMO_TEST_MODE": "1", "NEXT_PUBLIC_API_URL": API, "NEXT_PUBLIC_STOREFRONT_URL": "https://storefront-fixture.invalid"}
            server = subprocess.Popen([shutil.which("node"), str(ROOT / "node_modules/next/dist/bin/next"), "start", "--port", str(port)], cwd=ROOT, env=env, stdout=log, stderr=log)
            deadline = time.monotonic() + 30
            while True:
                if server.poll() is not None:
                    log.seek(0)
                    raise RuntimeError("QA server exited: " + log.read())
                with socket.socket() as probe:
                    if probe.connect_ex(("127.0.0.1", port)) == 0:
                        break
                if time.monotonic() > deadline:
                    raise RuntimeError("QA server did not become ready")
                time.sleep(0.2)
        run(args.origin)
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)
            print("Stopped owned Studio QA server", server.pid)
        log.close()
