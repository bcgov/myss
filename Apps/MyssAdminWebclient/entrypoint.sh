#!/bin/sh
# Runtime config writer.
#
# Generates /usr/share/nginx/html/config.js from environment variables before
# nginx starts serving. The file is loaded by index.html as a regular <script> tag
# values land on window.APP_CONFIG and are visible to the SPA at runtime.
# Also writes the Content-Security-Policy header that nginx.conf includes,
# allowing the API and sign-in addresses from the same variables.
#
# This script lives in /docker-entrypoint.d/ in the image; the nginx
# base image runs every executable script in that directory before starting the
# server in alphabetical order.
#
# New variables need to be added here, mirror it in public/config.js,
# and reference it from src/constants.ts.

set -eu

cat > /usr/share/nginx/html/config.js <<EOF
window.APP_CONFIG = {
  MYSS_API_URL: "${MYSS_API_URL:-}",
  OIDC_AUTHORITY: "${OIDC_AUTHORITY:-}",
  OIDC_CLIENT_ID: "${OIDC_CLIENT_ID:-}",
  CANADA_POST_API_KEY: "${CANADA_POST_API_KEY:-}"
};
EOF

# Prints the scheme, host and port of an http(s) URL, or nothing for any other value.
origin() {
  case "$1" in
    http://* | https://*) ;;
    *) return 0 ;;
  esac
  scheme=${1%%://*}
  rest=${1#*://}
  host=${rest%%[/?#]*}
  name=${host%%:*}
  port=${host#"$name"}
  case "$name" in
    "" | [!A-Za-z0-9]* | *[!A-Za-z0-9.-]*) return 0 ;;
  esac
  case "$port" in
    : | :*[!0-9]*) return 0 ;;
  esac
  printf '%s://%s' "$scheme" "$host"
}

# Adds the origin of an address setting to connect-src, or logs that it cannot.
allow_connect() {
  allowed=$(origin "$2")
  if [ -n "$allowed" ]; then
    connect_src="$connect_src $allowed"
  else
    echo "$1 is empty or not an http(s) address, so it is left out of the Content-Security-Policy's connect-src" >&2
  fi
}

connect_src="'self'"
allow_connect MYSS_API_URL "${MYSS_API_URL:-}"
allow_connect OIDC_AUTHORITY "${OIDC_AUTHORITY:-}"

# Form.io compiles templates with new Function and loads its editors, date picker and
# time zone data from these CDN folders; pdf.js's image decoders are WebAssembly.
form_io=https://cdn.form.io
font_awesome=https://cdnjs.cloudflare.com/ajax/libs/font-awesome/
policy="default-src 'self'"
policy="$policy; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' $form_io/ace/ $form_io/ckeditor/ $form_io/quill/ $form_io/flatpickr-formio/"
policy="$policy; style-src 'self' 'unsafe-inline' $font_awesome $form_io/quill/ $form_io/flatpickr-formio/"
policy="$policy; font-src 'self' data: $font_awesome"
policy="$policy; img-src 'self' data: blob:"
policy="$policy; connect-src $connect_src https://ws1.postescanada-canadapost.ca $form_io/moment-timezone/"
policy="$policy; worker-src 'self' blob:"
policy="$policy; frame-src 'none'"
policy="$policy; object-src 'none'"
policy="$policy; base-uri 'self'"
policy="$policy; form-action 'self'"
policy="$policy; frame-ancestors 'none'"

header=Content-Security-Policy
if [ "${CSP_REPORT_ONLY:-}" = "true" ]; then
  header=Content-Security-Policy-Report-Only
fi

printf 'add_header %s "%s" always;\n' "$header" "$policy" > /tmp/content-security-policy.conf
