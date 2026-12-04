"""Stress rendered IRC input and a keyboard-sized visual viewport without live traffic."""
import json, os
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("BX_CHROMIUM") or None,args=["--no-sandbox"])
    for width, height in [(280,500),(320,568),(390,664),(568,320)]:
        device=dict(pw.devices["iPhone 13"])
        device["viewport"]={"width":width,"height":height};device["screen"]=device["viewport"]
        context=browser.new_context(base_url="http://127.0.0.1:4177",**device)
        page=context.new_page();page.set_default_timeout(8000)
        frames=[];out=[];errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        def socket(peer):
            frames.append(peer)
            peer.send('{"ready":true}')
            def on(message):
                out.append(message)
                if message.startswith("USER "): emit(":irc 001 BufferTest :Welcome")
                elif message.startswith("JOIN "): emit(":BufferTest!u@h JOIN :"+message.split()[1])
            peer.on_message(on)
        def emit(line): frames[-1].send(json.dumps({"line":line}))
        page.route_web_socket("**/api/ws",socket)
        page.goto("/")
        page.locator("#nick").fill("BufferTest")
        page.locator("#connect").click()
        expect(page.locator('[data-room="#twisted"]')).to_be_visible()
        entry=page.locator("#message")
        def enter(text): entry.fill(text);entry.press("Enter")
        over="😀"*124
        entry.fill(over)
        expect(entry).to_have_attribute("aria-invalid","true")
        expect(page.locator("#draft-meter")).to_have_text("514/510 B")
        entry.press("Enter")
        assert entry.input_value()==over
        assert not any(s.startswith("PRIVMSG ") for s in out)
        enter("😀"*123)
        expect(entry).to_have_value("")
        assert any(s.startswith("PRIVMSG #twisted :") and len(s.encode())==510 for s in out)
        for i in range(1,8): enter("/join #channel"+"x"*37+str(i))
        expect(page.locator("nav button")).to_have_count(9)
        page.locator('[data-room="#twisted"]').click()
        emit(":irc 332 BufferTest #twisted :"+"LONG-TOPIC-"*350)
        expected="message tail 0499"
        for i in range(500):
            emit(":Friend!u@h PRIVMSG #twisted :message tail "+str(i).zfill(4)+" "+("漢"*700))
        expect(page.get_by_text(expected,exact=False)).to_be_visible()
        rows=page.locator("#messages li")
        assert rows.count()<300
        expect(page.get_by_text("message tail 0000",exact=False)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert rows.last.evaluate("e=>e.scrollWidth<=e.clientWidth")
        entry.fill("word draft "*170)
        page.evaluate("""() => {
          Object.defineProperty(visualViewport,"height",{configurable:true,value:214});
          Object.defineProperty(visualViewport,"offsetTop",{configurable:true,value:25});
          visualViewport.dispatchEvent(new Event("resize"));
        }""")
        expect(page.locator("html")).to_have_attribute("data-compact","short")
        page.wait_for_function("document.documentElement.style.getPropertyValue('--viewport') === '214px'")
        layout=page.evaluate("""() => {
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const win=rect(".terminal"), composer=rect("#message"), send=rect("#send"), screen=rect("#screen");
          return {uiInside:composer.y>=win.top&&send.bottom<=win.bottom+.9&&send.right<=win.right+.9,
           screenFits:screen.height>0&&screen.right<=win.right+.9&&screen.bottom<=win.bottom,
           pageFits:document.documentElement.scrollWidth<=innerWidth,
           height:win.height,top:win.top};
        }""")
        assert layout=={"uiInside":True,"screenFits":True,"pageFits":True,"height":214,"top":25},layout
        page.evaluate("""() => {
          Object.defineProperty(visualViewport,"height",{configurable:true,value:160});
          visualViewport.dispatchEvent(new Event("resize"));
        }""")
        page.wait_for_function("document.documentElement.style.getPropertyValue('--viewport')==='160px'")
        assert page.evaluate("""() => {
          const t=document.querySelector('.terminal').getBoundingClientRect(), d=document.querySelector('#send').getBoundingClientRect();
          return d.top>=t.top && d.bottom<=t.bottom+.9 && document.documentElement.scrollWidth<=innerWidth;
        }""")
        assert not errors,errors
        print(f"{width}×{height}: 510-byte send, 500-message burst and 214px/160px keyboard viewports passed.")
        context.close()
    browser.close()
