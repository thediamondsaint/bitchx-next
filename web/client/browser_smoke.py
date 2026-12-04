"""Use the phone-width web client against a controlled IRC protocol peer."""
import json
import os
import re
from playwright.sync_api import sync_playwright, expect

connections=[]
sent=[]
def send(peer,line): peer.send(json.dumps({"line":line}))
def websocket(peer):
    connections.append(peer)
    nick=["test"]
    peer.send('{"ready":true}')
    def on_message(message):
        sent.append(message)
        if message.startswith("NICK "): nick[0]=message.split()[1]
        elif message.startswith("USER "): send(peer,f":irc 001 {nick[0]} :Welcome")
        elif message=="JOIN #invite": send(peer,f":irc 473 {nick[0]} #invite :Invite only")
        elif message.startswith("PART "): send(peer,f":{nick[0]}!user@host PART {message.split()[1]} :Bye")
    peer.on_message(on_message)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("BX_CHROMIUM") or None,args=["--no-sandbox"])
    context=browser.new_context(base_url="http://127.0.0.1:4177",**pw.devices["iPhone 13"])
    page=context.new_page()
    page.set_default_timeout(8000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route_web_socket("**/api/ws",websocket)
    page.goto("/")
    state=page.locator("#state")
    expect(state).to_have_text("OFFLINE")
    expect(page.locator(".ansi-compact")).to_be_visible()
    assert page.locator(".ansi-compact").evaluate("(e) => e.scrollWidth <= e.clientWidth")
    assert page.locator("link[rel=apple-touch-icon]").get_attribute("href")=="/apple-touch-icon.png"
    assert page.request.get("/manifest.webmanifest").json()["display"]=="standalone"
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    message=page.locator("#message")
    def command(text): message.fill(text);message.press("Enter")
    def tab(channel): return page.locator('[data-room="'+channel+'"]')
    command("/join #offline")
    expect(page.get_by_text("Connect first.",exact=False)).to_be_visible()
    expect(tab("#offline")).to_have_count(0)
    command("unsent draft")
    assert message.input_value()=="unsent draft"
    page.locator("#nick").fill("BXTester")
    page.locator("#connect").click()
    expect(state).to_have_text("ONLINE · BXTester")
    expect(tab("#twisted")).to_have_count(0)
    command("do not DM status")
    assert message.input_value()=="do not DM status"
    peer=connections[-1]
    send(peer,":Other!u@host JOIN :#twisted")
    expect(tab("#twisted")).to_have_count(0)
    send(peer,":BXTester!u@host JOIN :#twisted")
    expect(tab("#twisted")).to_have_attribute("aria-pressed","true")
    send(peer,":Friend!user@host PRIVMSG #twisted :Hello <b>literal</b>.")
    expect(page.get_by_text("Hello <b>literal</b>.",exact=False)).to_be_visible()
    assert page.locator("#messages b").count()==0
    send(peer,":irc 332 BXTester #twisted :The old topic")
    expect(page.locator("#topic")).to_have_text("The old topic")
    send(peer,":Friend!u@host TOPIC #twisted :A new topic")
    expect(page.locator("#topic")).to_have_text("A new topic")
    send(peer,":irc 353 BXTester = #twisted :@Friend BXTester")
    send(peer,":irc 353 BXTester = #twisted :+Guest")
    send(peer,":irc 366 BXTester #twisted :End")
    expect(page.locator("#members")).to_contain_text("users 3")
    page.locator("#members").click()
    expect(page.locator("#roster-list")).to_contain_text("@Friend")
    send(peer,":Guest!u@host NICK :NewGuest")
    expect(page.locator("#roster-list")).to_contain_text("+NewGuest")
    command("fixture only")
    expect(page.get_by_text("fixture only",exact=False)).to_be_visible()
    command("/me waves")
    expect(page.get_by_text("* BXTester",exact=False)).to_be_visible()
    command("/join #invite")
    expect(page.get_by_text("Invite only",exact=False)).to_be_visible()
    expect(tab("#invite")).to_have_count(0)
    page.locator("#join-control").click()
    page.locator("#join-dev").click()
    expect(page.get_by_text("Joining #dev",exact=False)).to_be_visible()
    expect(tab("#dev")).to_have_count(0)
    send(peer,":BXTester!u@host JOIN :#dev")
    expect(tab("#dev")).to_have_attribute("aria-pressed","true")
    send(peer,":Friend!u@host PRIVMSG #twisted :Unread")
    expect(tab("#twisted")).to_have_text("[#twisted +1]")
    send(peer,":Friend!u@host PRIVMSG BXTester :Private text")
    expect(tab("Friend")).to_have_count(0)
    expect(tab("status")).to_have_text("[status +1]")
    assert len(context.pages)==1
    command("/part")
    expect(tab("#dev")).to_have_count(0)
    expect(tab("status")).to_have_attribute("aria-pressed","true")
    expect(page.get_by_text("Private text",exact=False)).to_be_visible()
    command("/msg Friend thanks")
    assert len(context.pages)==1
    command("/join #fresh")
    expect(tab("#fresh")).to_have_count(0)
    send(peer,":BXTester!u@host JOIN :#fresh")
    expect(tab("#fresh")).to_be_visible()
    send(peer,":Oper!u@host KICK #fresh BXTester :fixture kick")
    expect(tab("#fresh")).to_have_count(0)
    page.locator("#session").click()
    expect(state).to_have_text("OFFLINE")
    expect(tab("#twisted")).to_have_count(0)
    page.locator("#session").click()
    expect(state).to_have_text("ONLINE · BXTester")
    expect(tab("#twisted")).to_have_count(0)
    peer=connections[-1]
    send(peer,":BXTester!u@host JOIN :#twisted")
    expect(tab("#twisted")).to_have_count(1)
    page.keyboard.press("Alt+2")
    expect(tab("#twisted")).to_have_attribute("aria-pressed","true")
    page.locator("#session").click()
    expect(tab("#twisted")).to_have_count(0)
    context.set_offline(True)
    page.reload()
    expect(page.get_by_role("heading",name="BitchX Next",exact=True)).to_be_visible()
    assert page.locator("#nick").input_value()=="BXTester"
    assert not errors,errors
    assert not any(x.startswith("PRIVMSG status ") for x in sent)
    assert "JOIN #offline" not in sent
    assert "PRIVMSG #twisted :fixture only" in sent
    assert "PRIVMSG Friend :thanks" in sent
    print("iPhone-sized app, own JOIN gating, rejected joins, DM without tabs, topic, roster, unread, part, kick and offline relaunch passed.")
    browser.close()
