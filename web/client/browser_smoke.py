"""Use the phone-width web client against a controlled IRC protocol peer."""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

connections=[]
sent=[]
def send(peer,line): peer.send(json.dumps({"line":line}))
def websocket(peer):
    connections.append(peer)
    nick=["test"]; registered_with_cap=[False]
    peer.send('{"ready":true}')
    def on_message(message):
        sent.append(message)
        if message.startswith("NICK "): nick[0]=message.split()[1]
        elif message=="CAP LS 302": registered_with_cap[0]=True;send(peer,":irc CAP * LS :sasl=PLAIN")
        elif message=="CAP REQ :sasl": send(peer,":irc CAP * ACK :sasl")
        elif message=="AUTHENTICATE PLAIN": send(peer,"AUTHENTICATE +")
        elif message.startswith("AUTHENTICATE "):
            import base64
            fields=base64.b64decode(message.split()[1]).split(b"\0")
            send(peer,f":irc {'903' if fields[-1]==b'good-fixture' else '904'} {nick[0]} :Fixture auth result")
        elif message.startswith("USER ") and not registered_with_cap[0]: send(peer,f":irc 001 {nick[0]} :Welcome")
        elif message=="CAP END": send(peer,f":irc 001 {nick[0]} :Welcome")
        elif message=="JOIN #invite": send(peer,f":irc 473 {nick[0]} #invite :Invite only")
        elif message.startswith("PART "): send(peer,f":{nick[0]}!user@host PART {message.split()[1]} :Bye")
    peer.on_message(on_message)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("BX_CHROMIUM") or None,args=["--no-sandbox"])
    device=dict(pw.devices["iPhone 13"])
    if os.environ.get("BX_NARROW_PHONE"):
        device["viewport"]={"width":320,"height":568}
        device["screen"]=device["viewport"]
    context=browser.new_context(base_url="http://127.0.0.1:4177",**device)
    page=context.new_page()
    page.set_default_timeout(8000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route_web_socket("**/api/ws",websocket)
    external=[]
    def image_fixture(route):
        external.append((route.request.url,route.request.headers.get("referer")))
        if route.request.url.endswith("broken.png"):
            route.fulfill(status=404,body="not found")
        else:
            data=Path(__file__).with_name("public").joinpath("icon-512.png").read_bytes()
            route.fulfill(content_type="image/png",body=data)
    page.route("https://img.example.invalid/**",image_fixture)

    page.goto("/")
    state=page.locator("#state")
    expect(state).to_have_text("OFFLINE")
    expect(page.locator(".ansi-compact")).to_be_visible()
    assert page.locator(".ansi-compact").evaluate("(e) => e.scrollWidth <= e.clientWidth")
    assert page.locator("link[rel=apple-touch-icon]").get_attribute("href")=="/apple-touch-icon.png"
    assert page.request.get("/manifest.webmanifest").json()["display"]=="standalone"
    page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    message=page.locator("#message")
    expect(message).to_have_attribute("enterkeyhint","send")
    expect(page.get_by_role("button",name="Send message")).to_be_visible()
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
    sentence="The quick brown fox jumps over the lazy dog. " * 6
    url="https://example.invalid/"+"x"*235
    unicode="A long Unicode message: "+"é漢🙂🎉"*55
    for sample in [sentence.strip(),url,unicode]:
        send(peer,":Friend!u@host PRIVMSG #twisted :"+sample)
        row=page.locator("#messages li").last
        expect(row).to_contain_text(sample)
        metrics=row.evaluate("""row => {
            const r=document.createRange();
            r.selectNodeContents(row.lastChild);
            return {lines:new Set([...r.getClientRects()].map(b=>b.top)).size,fits:row.scrollWidth<=row.clientWidth,viewport:document.documentElement.scrollWidth<=innerWidth};
        }""")
        assert metrics["lines"]>=2 and metrics["fits"] and metrics["viewport"],metrics
    off=page.get_by_role("button",name="Auto-render images")
    expect(off).to_have_attribute("aria-pressed","false")
    assert page.evaluate('localStorage.getItem("bx-inline-images")') is None
    send(peer,":Friend!u@host PRIVMSG #twisted :https://img.example.invalid/default.png")
    default_image=page.locator('#messages img[src$="/default.png"]')
    expect(page.locator("#messages li").filter(has_text="default.png").get_by_role("button",name="[view image]",exact=True)).to_be_visible()
    expect(default_image).to_have_count(0)
    assert not external
    send(peer,":Friend!u@host PRIVMSG BXTester :https://img.example.invalid/private.png")
    page.locator('[data-room="status"]').click()
    expect(page.get_by_role("button",name="[view image]",exact=True)).to_be_visible()
    assert page.locator('#messages img[src$="/private.png"]').count()==0
    assert all(not u.endswith("/private.png") for u,_ in external)
    page.locator('[data-room="#twisted"]').click()
    expect(off).to_have_attribute("aria-pressed","false")
    expect(default_image).to_have_count(0)
    external.clear()
    send(peer,":Friend!u@host PRIVMSG #twisted :Photo: (https://img.example.invalid/manual.png).")
    manual_line=page.locator("#messages li").filter(has_text="manual.png")
    expect(manual_line.get_by_role("button",name="[view image]",exact=True)).to_have_count(1)
    assert page.locator("#messages img").count()==0 and not external
    manual_line.get_by_role("button",name="[view image]",exact=True).click()
    image=page.locator('#messages img[src$="/manual.png"]')
    expect(image).to_be_visible()
    image.evaluate("e=>e.decode()")
    assert external==[("https://img.example.invalid/manual.png",None)]
    page.get_by_role("button",name="[hide image]",exact=True).click()
    expect(image).to_have_count(0)
    off.click()
    expect(off).to_have_attribute("aria-pressed","true")
    assert page.evaluate('localStorage.getItem("bx-inline-images")')=="on"
    send(peer,":Friend!u@host PRIVMSG #twisted :https://img.example.invalid/automatic.webp")
    auto=page.locator('#messages img[src$="/automatic.webp"]')
    expect(auto).to_be_visible()
    auto.evaluate("e=>e.decode()")
    assert auto.evaluate("e=>e.naturalWidth===512 && e.getBoundingClientRect().width<=e.closest('li').clientWidth && e.getBoundingClientRect().height<=240")
    send(peer,":Friend!u@host PRIVMSG #twisted :https://img.example.invalid/broken.png")
    expect(page.get_by_role("button",name="[retry image]",exact=True)).to_be_visible()
    off.click()
    expect(off).to_have_attribute("aria-pressed","false")
    expect(auto).to_have_count(0)
    assert all(referrer is None for _,referrer in external)
    word_check=page.locator("#messages li").filter(has_text=sentence.strip()).last.evaluate("""row=>{
        const t=row.lastChild,s=t.textContent;
        return [...s.matchAll(/\\S+/g)].every(m=>{
            const r=document.createRange();r.setStart(t,m.index);r.setEnd(t,m.index+m[0].length);
            return new Set([...r.getClientRects()].map(b=>b.top)).size===1;
        });
    }""")
    assert word_check,"Ordinary words should not break across lines."
    row_height=message.bounding_box()["height"]
    message.fill(sentence.strip())
    assert message.bounding_box()["height"]>row_height+15,"Long drafts should expand the composer."
    message.fill(url)
    assert message.evaluate("e=>e.scrollWidth<=e.clientWidth"),"The draft should not scroll sideways."
    assert page.locator("#send").bounding_box()["y"]+page.locator("#send").bounding_box()["height"]<=page.viewport_size["height"]
    message.fill("first line\nsecond line")
    assert message.input_value()=="first line second line"
    message.fill("x"*400)
    assert message.bounding_box()["height"]<=120,"The composer shouldn't consume the chat view."
    def phone_send():
        return message.evaluate('''e=>e.dispatchEvent(new InputEvent("beforeinput",{inputType:"insertLineBreak",cancelable:true,bubbles:true}))''')
    message.fill("keyboard send fixture")
    assert not phone_send(), "Send keyboard action must prevent a newline."
    expect(message).to_have_value("")
    expect(page.get_by_text("keyboard send fixture",exact=False)).to_be_visible()
    message.fill("button send fixture")
    page.get_by_role("button",name="Send message").click()
    expect(message).to_have_value("")
    expect(page.get_by_text("button send fixture",exact=False)).to_be_visible()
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
    expect(page.get_by_role("button",name="Auto-render images")).to_have_attribute("aria-pressed","false")
    context.set_offline(False)
    page.locator("#irc-login summary").click()
    page.locator("#irc-account").fill("TestAccount")
    page.locator("#irc-password").fill("wrong-fixture")
    page.locator("#irc-password").press("Enter")
    expect(page.get_by_text("IRC account sign-in failed.",exact=False).first).to_be_visible()
    expect(tab("#twisted")).to_have_count(0)
    page.locator("#irc-password").fill("good-fixture")
    page.locator("#irc-password").press("Enter")
    expect(state).to_have_text("ONLINE · BXTester")
    assert page.locator("#irc-password").input_value()==""
    assert page.evaluate("JSON.stringify(localStorage)").find("good-fixture")==-1
    assert not errors,errors
    assert not any(x.startswith("PRIVMSG status ") for x in sent)
    assert "JOIN #offline" not in sent
    assert sent.count("PRIVMSG #twisted :keyboard send fixture")==1
    assert sent.count("PRIVMSG #twisted :button send fixture")==1
    assert sent.count("PRIVMSG #twisted :fixture only")==1
    assert "PRIVMSG Friend :thanks" in sent
    print("Phone-width IRC flow, word wrap, draft growth, JOIN gating, SASL and offline relaunch passed.")
    browser.close()
