/** No stubs: the scenarios use the API, content and Canada Post the page is configured with. */
export function isLiveApi(): boolean {
  return process.env.MYSS_E2E_LIVE_API === "1";
}

/** A live run may submit; every accepted bus pass request files a service request in ICM. */
export function isLiveSubmitAllowed(): boolean {
  return process.env.MYSS_E2E_LIVE_SUBMIT === "1";
}
