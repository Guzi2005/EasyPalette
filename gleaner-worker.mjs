// Both custom domains share this Worker. Only the canonical host serves assets.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'palettemaker.fluorescentmice.fun') {
      url.protocol = 'https:';
      url.host = 'gleaner.art.fluorescentmice.fun';
      return Response.redirect(url.href, 308);
    }
    return env.ASSETS.fetch(request);
  },
};
