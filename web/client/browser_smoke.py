"""Exercise the foreground app at iPhone dimensions against a protocol fixture."""
from playwright.sync_api import sync_playwright, expect
import os

def websocket(peer):
    nick = ["test"]
    peer.send('{"ready":true}')
    def on_message(message):
        import json
        def line(value): peer.send(json.dumps({"line":value}))
        if message.startswith("NICK "): nick[0] = message.split()[1]
        elif message.startswith("USER "): line(f":irc 001 {nick[0]} :Welcome")
        elif message.startswith("JOIN "):
            channel = message.split()[1]
            line(f":{nick[0]}!user@host JOIN :{channel}")
            line(f":Friend!user@host PRIVMSG {channel} :Hello <b>literal</b>.")
        elif message.startswith("PART "):
            line(f":{nick[0]}!user@host PART {message.split()[1]} :Bye")
    peer.on_message(on_message)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("BX_CHROMIUM") or None,args=["--no-sandbox"])
    context = browser.new_context(base_url="http://127.0.0.1:4177",**pw.devices["iPhone 13"])
    page = context.new_page()
    page.route_web_socket("**/api/ws",websocket)
    page.goto("http://127.0.0.1:4177/")
    expect(page.locator("#state")).to_have_text("OFFLINE")
    assert page.locator(".ansi-compact").is_visible()
    assert page.locator(".ansi-compact").evaluate("(e) => e.scrollWidth <= e.clientWidth")
    assert page.locator("link[rel=apple-touch-icon]").get_attribute("href")=="/apple-touch-icon.png"
    assert page.request.get("/manifest.webmanifest").json()["display"]=="standalone"
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    message = page.locator("#message")
    message.fill("unsent draft")
    message.press("Enter")
    assert message.input_value()=="unsent draft"
    page.locator("#nick").fill("BXTester")
    page.locator("#connect").click()
    page.get_by_text("ONLINE · BXTester").wait_for()
    page.get_by_text("Hello <b>literal</b>.").wait_for()
    assert page.locator("#messages b").count()==0
    message.fill("fixture only")
    message.press("Enter")
    page.get_by_text("fixture only").wait_for()
    page.locator('[data-room="#dev"]').click()
    page.get_by_text("Joined #dev").wait_for()
    message.fill("/part")
    message.press("Enter")
    page.get_by_text("Left #dev").wait_for()
    page.locator("#session").click()
    expect(page.locator("#state")).to_have_text("OFFLINE")
    context.set_offline(True)
    page.reload()
    page.get_by_role("heading",name="BitchX Next // TERMINAL").wait_for()
    assert page.locator("#nick").input_value()=="BXTester"
    print("iPhone viewport, real browser app shell, offline launch, and fixture-based IRC round trip passed.")
    browser.close()
