// Fixed public v0.4.0 links only. No lesson payloads or creator implementation.
// Once a replacement HTTPS origin exists, send readers to the same activity.
// Never accept a destination from a request or forward arbitrary query strings.
const former = new Set("linux paths files redirect append copy move search pipes permissions challenge project vim python git".split(" "));

export function legacyTarget(url, destination, local = false) {
  const match = /^\/(learn|embed\/learn|play)\/([a-z-]+)(?:\.html|\/)?$/.exec(url.pathname);
  const editor = /^\/create-lesson(?:\.html|\/)?$/.test(url.pathname);
  if (!editor && (!match || !former.has(match[2]))) return null;
  const privacy = url.searchParams.getAll("track").includes("0") ? "?track=0" : "";
  if (destination) {
    const target = new URL(destination);
    const loopback = local && target.protocol === "http:" && ["localhost","127.0.0.1"].includes(target.hostname);
    if ((!loopback && target.protocol !== "https:") || target.origin !== destination ||
        ["unomarchy.com","www.unomarchy.com","learn.unomarchy.com"].includes(target.hostname) ||
        target.origin === url.origin) throw Error("Set a distinct, bare HTTPS course origin.");
    // Clear fragments as well as query parameters on the cross-site handoff.
    return destination + (editor ? "/create-lesson" : "/"+match[1]+"/"+match[2]) + privacy + "#";
  }
  if (editor) return "/learn"+privacy;
  const [,kind,id]=match;
  const app = ["python","vim"].includes(id) ? id : "terminal";
  return (kind==="embed/learn" ? "/embed/app/" : "/app/")+app+privacy;
}
