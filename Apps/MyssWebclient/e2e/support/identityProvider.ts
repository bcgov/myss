import { expect, type Page, type Route } from "@playwright/test";

import { APP_RELOAD_TIMEOUT_MS } from "../pages/timeouts";
import type { Identity, SignInProvider } from "./identities";
import { isLiveApi } from "./runMode";

// A stand-in for the Keycloak realm the app signs in with. The app's own
// OpenID Connect client runs unchanged: it reads the discovery document,
// follows the authorize redirect, and exchanges the code for tokens. The
// client reads the ID token's claims without checking its signature, so the
// tokens are unsigned. In a live run the real realm serves the discovery
// document, and the stand-in only records what the app sends to the authorize
// address, then cancels that navigation, so no sign-in page opens.

const REALM_PATH = "/auth/realms/standard";
const DISCOVERY = `**${REALM_PATH}/.well-known/openid-configuration`;
const AUTHORIZE = `**${REALM_PATH}/protocol/openid-connect/auth*`;
const TOKEN = `**${REALM_PATH}/protocol/openid-connect/token`;
/** SiteMinder's log-off, which signing out passes through first. */
const SITEMINDER_LOGOFF = "**/clp-cgi/logoff.cgi*";

const TOKEN_LIFETIME_SECONDS = 3600;

/** What the app sent to the authorize address. */
export interface AuthorizeRequest {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly idpHint: string | null;
  readonly prompt: string | null;
}

interface IssuedCode {
  readonly identity: Identity;
  readonly clientId: string;
}

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function unsignedToken(claims: Record<string, unknown>): string {
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(claims)}.`;
}

/** Where the realm's logout, wrapped in a SiteMinder log-off address, returns to; null if it names none. */
function returnAddress(siteMinderLogoff: string): string | null {
  const realmLogout = new URL(siteMinderLogoff).searchParams.get("returl");
  if (!realmLogout || !URL.canParse(realmLogout)) return null;
  return new URL(realmLogout).searchParams.get("post_logout_redirect_uri");
}

/** The hint the app sends for a provider: BC Services Card's alias is the client id. */
export function providerHint(provider: SignInProvider, clientId: string): string {
  return provider === "bceid" ? "bceidboth" : clientId;
}

/**
 * In a live run only `lastAuthorization()` reports anything: every sign-in is
 * cancelled, a silent one included, and choosing or refusing a sign-in throws.
 */
export class IdentityProviderStub {
  private readonly page: Page;
  private chosen: Identity | null = null;
  private signedInIdentity: Identity | null = null;
  private refusal: string | null = null;
  private readonly codes = new Map<string, IssuedCode>();
  private readonly tokenHolders = new Map<string, Identity>();
  private readonly authorizeRequests: AuthorizeRequest[] = [];
  private readonly siteMinderLogoffs: string[] = [];

  constructor(page: Page) {
    this.page = page;
  }

  /** The authorize request the app sent last, once it is sent. */
  async lastAuthorization(): Promise<AuthorizeRequest> {
    await expect
      .poll(() => this.authorizeRequests.length, {
        message: "The app sends the browser to sign in",
        timeout: APP_RELOAD_TIMEOUT_MS,
      })
      .toBeGreaterThan(0);
    return this.authorizeRequests[this.authorizeRequests.length - 1];
  }

  /** Who holds the tokens the app was last given. */
  get signedIn(): Identity | null {
    return this.signedInIdentity;
  }

  /** The person issued the tokens with this subject, if any. */
  holderOf(subject: string): Identity | undefined {
    return this.tokenHolders.get(subject);
  }

  /** Every SiteMinder log-off address the app sent the browser to, oldest first. */
  get signOuts(): readonly string[] {
    return this.siteMinderLogoffs;
  }

  /** Sign-ins from now on succeed as this person. */
  signInAs(identity: Identity): void {
    this.requireStandIn();
    this.chosen = identity;
  }

  /** The next sign-in is refused with an OAuth error code. */
  refuseNextSignIn(error = "access_denied"): void {
    this.requireStandIn();
    this.refusal = error;
  }

  private requireStandIn(): void {
    if (isLiveApi()) {
      throw new Error("A live run cannot sign in: tag the scenario @fakes-sign-in.");
    }
  }

  async install(): Promise<void> {
    if (isLiveApi()) {
      // Cancelled rather than failed, so the browser keeps the MySS page
      // instead of showing an error page.
      await this.page.route(AUTHORIZE, (route) => {
        this.record(route);
        return route.abort("aborted");
      });
      return;
    }
    await this.page.route(DISCOVERY, (route) => this.discovery(route));
    await this.page.route(AUTHORIZE, (route) => this.authorize(route));
    await this.page.route(TOKEN, (route) => this.token(route));
    await this.page.route(SITEMINDER_LOGOFF, (route) => this.siteMinderLogoff(route));
  }

  /**
   * SiteMinder's log-off goes on to the realm's logout, which returns to the
   * app. Playwright does not route the request a redirect leads to, so this
   * plays both and returns to the app's address at once.
   */
  private siteMinderLogoff(route: Route): Promise<void> {
    const address = route.request().url();
    this.siteMinderLogoffs.push(address);
    this.signedInIdentity = null;
    const back = returnAddress(address);
    if (!back) {
      return route.fulfill({
        status: 400,
        body: "The sign-out address names no address to return to.",
      });
    }
    return route.fulfill({ status: 302, headers: { location: back } });
  }

  private discovery(route: Route): Promise<void> {
    const issuer = `${new URL(route.request().url()).origin}${REALM_PATH}`;
    return route.fulfill({
      json: {
        issuer,
        authorization_endpoint: `${issuer}/protocol/openid-connect/auth`,
        token_endpoint: `${issuer}/protocol/openid-connect/token`,
      },
    });
  }

  /** Why this authorize request is refused, or null to sign in as `identity`. */
  private refusalFor(
    request: AuthorizeRequest,
    identity: Identity | null,
  ): string | null {
    if (this.refusal) return this.refusal;
    if (!identity) return "login_required";
    if (
      request.prompt !== "none" &&
      request.idpHint !== providerHint(identity.provider, request.clientId)
    ) {
      return "access_denied";
    }
    return null;
  }

  private record(route: Route): AuthorizeRequest {
    const params = new URL(route.request().url()).searchParams;
    const request: AuthorizeRequest = {
      clientId: params.get("client_id") ?? "",
      redirectUri: params.get("redirect_uri") ?? "",
      state: params.get("state") ?? "",
      idpHint: params.get("kc_idp_hint"),
      prompt: params.get("prompt"),
    };
    this.authorizeRequests.push(request);
    return request;
  }

  private authorize(route: Route): Promise<void> {
    const request = this.record(route);

    // A silent sign-in succeeds only for someone who signed in before.
    const identity =
      request.prompt === "none" ? this.signedInIdentity : this.chosen;
    const refusal = this.refusalFor(request, identity);
    this.refusal = null;

    const back = new URL(request.redirectUri);
    back.searchParams.set("state", request.state);
    if (refusal || !identity) {
      back.searchParams.set("error", refusal ?? "login_required");
    } else {
      const code = `e2e-code-${this.codes.size + 1}`;
      this.codes.set(code, { identity, clientId: request.clientId });
      back.searchParams.set("code", code);
    }
    return route.fulfill({
      status: 302,
      headers: { location: back.toString() },
    });
  }

  private token(route: Route): Promise<void> {
    const code = new URLSearchParams(route.request().postData() ?? "").get(
      "code",
    );
    const issued = code ? this.codes.get(code) : undefined;
    if (!issued) {
      return route.fulfill({ status: 400, json: { error: "invalid_grant" } });
    }
    this.signedInIdentity = issued.identity;
    this.tokenHolders.set(issued.identity.claims.sub, issued.identity);
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      ...issued.identity.claims,
      iss: `${new URL(route.request().url()).origin}${REALM_PATH}`,
      aud: issued.clientId,
      iat: now,
      exp: now + TOKEN_LIFETIME_SECONDS,
    };
    return route.fulfill({
      json: {
        access_token: unsignedToken(claims),
        id_token: unsignedToken(claims),
        token_type: "Bearer",
        expires_in: TOKEN_LIFETIME_SECONDS,
        scope: "openid profile email",
      },
    });
  }
}
