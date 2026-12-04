// IRCv3 SASL PLAIN over the existing verified TLS bridge. Credentials are memory-only.
export function plainFrames(account,password) {
  if(!account || !password || /[\r\n\0]/.test(account+password))return null;
  const bytes=new TextEncoder().encode("\0"+account+"\0"+password);
  if(bytes.length>600)return null;
  const encoded=btoa(String.fromCharCode(...bytes));
  const frames=encoded.match(/.{1,400}/g)||[];
  if(encoded.length%400===0)frames.push("+");
  return frames.map(frame=>"AUTHENTICATE "+frame);
}
export function saslAgent(account,password,tx,fail) {
  const frames=plainFrames(account,password);
  let phase="listing", offered=false;
  function send(line) {
    if(!tx(line)){phase="failed";fail("The connection closed before sign-in finished.");return false;}
    return true;
  }
  function bad(message){phase="failed";fail(message);}
  return {
    start(){if(!frames)bad("Check the IRC account and password.");else send("CAP LS 302");},
    acceptsWelcome(){return phase==="done";},
    on(m){
      const [a,b,c,d]=m.params;
      if(phase==="done"||phase==="failed")return false;
      if(m.command==="CAP") {
        if(phase==="listing"&&b==="LS"){
          const capabilities=(d??c??"").split(" ");
          offered ||= capabilities.some(x=>x==="sasl" || (x.startsWith("sasl=") && x.slice(5).toUpperCase().split(",").includes("PLAIN")));
          if(c!=="*"){
            if(!offered)bad("This server did not offer SASL PLAIN.");
            else {phase="requested";send("CAP REQ :sasl");}
          }
          return true;
        }
        if(phase==="requested"&&b==="ACK"&&c?.split(" ").includes("sasl")){
          phase="challenge";send("AUTHENTICATE PLAIN");return true;
        }
        if(phase==="requested"&&b==="NAK"){bad("The server rejected SASL sign-in.");return true;}
      }
      if(phase==="challenge"&&m.command==="AUTHENTICATE"){
        if(a!=="+")bad("The server sent an unexpected SASL challenge.");
        else {phase="confirming";for(const line of frames)if(!send(line))break;}
        return true;
      }
      if(phase==="confirming"&&["903","907"].includes(m.command)){phase="done";send("CAP END");return true;}
      if(["902","904","905","906","908"].includes(m.command)){
        bad("IRC account sign-in failed. Check your account and password.");return true;
      }
      if(m.command==="421" && (b==="CAP"||b==="AUTHENTICATE")){
        bad("This IRC server does not support that sign-in method.");return true;
      }
      return false;
    }
  };
}
