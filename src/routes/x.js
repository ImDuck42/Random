export const schema = {
  patterns: [
    ":postId",
    ":username/status/:postId",
    ":username/statuses/:postId",
  ],
  params: {
    postId:   { type: "string", match: /^\d{2,20}$/ },
    username: { type: "string" },
  },
  query: {
    h264:  { type: "boolean", default: false },
    quote: { type: "boolean", default: true },
  },
};

const origImage = (raw) => {
  const url = new URL(raw);
  if (url.hostname === "pbs.twimg.com" && url.pathname.startsWith("/media/")) {
    url.searchParams.set("name", "orig");
  }
  return url.toString();
};

const bestVideo = (video, h264) => {
  const mp4s = (video.formats ?? []).filter((f)           => f.container === "mp4"         && f.url);
  const pool = h264            ? mp4s.filter((f)          => f.codec     === "h264")        : [];
  const best = (pool.length    ? pool : mp4s).sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];

  return {
    url:     best?.url     ?? video.url,
    bitrate: best?.bitrate ?? null,
    codec:   best?.codec   ?? null,
    width:   best?.width   ?? video.width  ?? null,
    height:  best?.height  ?? video.height ?? null,
  };
};

const extractMedia = (status, h264) => {
  if (!status || status.type === "tombstone" || !status.media) return [];

  const photos = (status.media.photos ?? []).map((p) => ({
    id:      p.id   ?? null,
    type:    p.type || "photo",
    url:     origImage(p.url),
    width:   p.width   ?? null,
    height:  p.height  ?? null,
    altText: p.altText ?? null,
  }));

  const videos = (status.media.videos ?? []).map((v) => ({
    id:   v.id   ?? null,
    type: v.type || "video",
    ...bestVideo(v, h264),
    thumbnailUrl: v.thumbnail_url ? origImage(v.thumbnail_url) : null,
    duration:     v.duration     ?? null,
  }));

  const ext      = status.media.external;
  const external = ext?.url
    ? [{
        id:           null,
        type:         ext.type || "external",
        url:          ext.url,
        thumbnailUrl: ext.thumbnail_url ?? null,
        width:        ext.width         ?? null,
        height:       ext.height        ?? null,
      }]
    : [];

  return [...photos, ...videos, ...external];
};

export async function handle({ params: { postId }, query: { h264, quote } }) {
  const res = await fetch(`https://api.fxtwitter.com/2/status/${postId}`, {
    signal: AbortSignal.timeout?.(15_000),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status} while fetching post ${postId}`);

  const data   = await res.json();
  const status = data?.status;

  if (data?.code !== 200 || !status) {
    throw new Error(`API error ${data?.code ?? "unknown"} for post ${postId}`);
  }
  if (status.type === "tombstone") {
    throw new Error(`Post unavailable: ${status.reason || "unknown"}`);
  }

  return {
    ok:     true,
    postId: status.id,
    url:    status.url,
    author: status.author
      ? { name: status.author.name, screenName: status.author.screen_name }
      : null,
    text:        status.text ?? "",
    media:       extractMedia(status, h264),
    quotedMedia: quote && status.quote ? extractMedia(status.quote, h264) : [],
  };
}