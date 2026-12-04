const raster = /\.(?:png|apng|jpe?g|gif|webp|avif)$/i;
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const localSuffix = /(?:^|\.)(?:localhost|local|internal|lan|home|test|onion|arpa)$/i;
export function imageLinks(text) {
  if(typeof text!=="string")return [];
  const output=[], seen=new Set();
  for(const token of text.matchAll(/(?:^|[\s(<\["'])((?:https:\/\/)[^\s<>"']+)/ig)){
    let candidate=token[1].replace(/[.,!?;:\])}]+$/,"");
    if(candidate.length>2048 || candidate.includes("\\"))continue;
    let u;
    try {u=new URL(candidate);} catch {continue;}
    if(u.protocol!=="https:" || u.username || u.password || u.port ||
       !hostPattern.test(u.hostname) || localSuffix.test(u.hostname) || !raster.test(u.pathname))continue;
    u.hash="";
    if(seen.has(u.href))continue;
    output.push({url:u.href,host:u.hostname});seen.add(u.href);
    if(output.length===2)break;
  }
  return output;
}
