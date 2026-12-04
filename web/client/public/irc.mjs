export const IRC_SEND_BYTES=510;
export const IRC_RECEIVE_BYTES=8192;
const encoder=new TextEncoder();
export const utf8Size=text=>encoder.encode(text).byteLength;
export const validNick = n => typeof n === "string" && /^[A-Za-z_\[\]{}\\`^|][A-Za-z0-9_\[\]{}\\`^|-]{0,29}$/.test(n);
export const validChannel = n => typeof n === "string" && /^[#&][^\s,():\x00-\x1f\x7f]{1,49}$/.test(n);
export const fold = n => n.toLowerCase().replace(/[\[\]\\^]/g, ch => ({"[":"{","]":"}","\\":"|","^":"~"}[ch]));
export const clean = t => t.replace(/\x03(?:\d{1,2}(?:,\d{1,2})?)?|[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"");
export function parse(line) {
  if (typeof line !== "string" || !line || line.length > 8192 || /[\r\n\0]/.test(line)) return null;
  if (line.startsWith("@")) { const i=line.indexOf(" "); if (i<0) return null; line=line.slice(i+1); }
  let prefix="";
  if (line.startsWith(":")) { const i=line.indexOf(" "); if(i<0)return null; prefix=line.slice(1,i);line=line.slice(i+1); }
  const boundary=line.indexOf(" :");
  const params=(boundary<0?line:line.slice(0,boundary)).trim().split(/ +/);
  const command=params.shift()?.toUpperCase();
  if (!/^[A-Z]+$|^[0-9]{3}$/.test(command)) return null;
  if(boundary>=0)params.push(line.slice(boundary+2));
  return {nick:prefix.split("!")[0],command,params};
}
export function outbound(line) {
  if (typeof line !== "string" || utf8Size(line)>IRC_SEND_BYTES || /[\r\n\0]/.test(line)) return false;
  const cmd = parse(line);
  if (!cmd || cmd.nick || !/^[A-Z]+(?: |$)/.test(line)) return false;
  const [a,b,c,d]=cmd.params;
  switch(cmd.command) {
    case "CAP": return ["CAP LS 302","CAP REQ :sasl","CAP END"].includes(line);
    case "AUTHENTICATE": return /^AUTHENTICATE (?:PLAIN|[+*]|[A-Za-z0-9+/=]{1,400})$/.test(line);
    case "NICK": return cmd.params.length===1 && validNick(a);
    case "USER": return a==="bitchx" && b==="0" && c==="*" && d==="BitchX Next" && cmd.params.length===4;
    case "PONG": return cmd.params.length===1 && !!a;
    case "JOIN": return validChannel(a) && (cmd.params.length===1 || (cmd.params.length===2 && /^[^ :,\x00-\x1f]{1,80}$/.test(b)));
    case "PART": case "NAMES": return cmd.params.length===1 && validChannel(a);
    case "LIST": return cmd.params.length===0;
    case "WHOIS": return cmd.params.length===1 && validNick(a);
    case "AWAY": return cmd.params.length<=1 && (!cmd.params.length || line.startsWith("AWAY :"));
    case "TOPIC": return validChannel(a) && (cmd.params.length===1 || (cmd.params.length===2 && line.startsWith("TOPIC "+a+" :")));
    case "MODE": return validChannel(a) && (cmd.params.length===1 || (/^[+-][A-Za-z+-]{1,32}$/.test(b) && cmd.params.length<=8));
    case "INVITE": return cmd.params.length===2 && validNick(a) && validChannel(b);
    case "KICK": return validChannel(a) && validNick(b) && (cmd.params.length===2 || (cmd.params.length===3 && line.startsWith("KICK "+a+" "+b+" :")));
    case "PRIVMSG": case "NOTICE": return cmd.params.length===2 && (validChannel(a)||validNick(a)) && !!b;
    case "QUIT": return line==="QUIT :BitchX Next closed";
    default: return false;
  }
}
