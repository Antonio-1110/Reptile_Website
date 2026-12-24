// Vercel Web Analytics: page views only, no cookies. Query strings are dropped before an event leaves
// the browser, because some links carry one-time tokens (password reset, email verification) or a
// visitor's search words, and visitor stats only need the page.
export function stripQuery(event) {
  try {
    const url = new URL(event.url)
    url.search = ''
    url.hash = ''
    return { ...event, url: url.toString() }
  } catch {
    return null
  }
}
