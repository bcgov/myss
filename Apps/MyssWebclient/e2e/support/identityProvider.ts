import { expect, type Page, type Route } from "@playwright/test";

import type { Identity, SignInProvider } from "./identities";

// A stand-in for the Keycloak realm the app signs in with. The app's own
// OpenID Connect client runs unchanged: it reads the discovery document,
// follows the authorize redirect, and exchanges the code for tokens. The
// client reads the ID token's claims without checking its signature, so the
// tokens are unsigned.

const REALM_PATH = "/auth/realms/standard";
const DISCOVERY = `**${REALM_PATH}/.well-known/openid-configuration`;
const AUTHORIZE = `**${REALM_PATH}/protocol/openid-connect/auth*`;
const TOKEN = `**${REALM_PATH}/protocol/openid-connect/token`;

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

/** The hint the app sends for a provider: BC Services Card's alias is the client id. */
export function providerHint(provider: SignInProvider, clientId: string): string {
  return provider === "bceid" ? "bceidboth" : clientId;
}

export class IdentityProviderStub {
  private readonly page: Page;
  private chosen: Identity | null = null;
  private signedInIdentity: Identity | null = null;
  private refusal: string | null = null;
  private readonly codes = new Map<string, IssuedCode>();
  private readonly authorizeRequests: AuthorizeRequest[] = [];

  constructor(page: Page) {
    this.page = page;
  }

  /** Every authorize request the app has sent, oldest first. */
  get authorizations(): readonly AuthorizeRequest[] {
    return this.authorizeRequests;
  }

  /** The authorize request the app sent last, once it is sent. */
  async lastAuthorization(): Promise<AuthorizeRequest> {
    await expect
      .poll(() => this.authorizeRequests.length, {
        message: "The app did not send the browser to sign in",
      })
      .toBeGreaterThan(0);
    return this.authorizeRequests[this.authorizeRequests.length - 1];
  }

  /** Who holds the tokens the app was last given. */
  get signedIn(): Identity | null {
    return this.signedInIdentity;
  }

  /** Sign-ins from now on succeed as this person. */
  signInAs(identity: Identity): void {
    this.chosen = identity;
  }

  /** The next sign-in is refused with an OAuth error code. */
  refuseNextSignIn(error = "access_denied"): void {
    this.refusal = error;
  }

  async install(): Promise<void> {
    await this.page.route(DISCOVERY, (route) => this.discovery(route));
    await this.page.route(AUTHORIZE, (route) => this.authorize(route));
    await this.page.route(TOKEN, (route) => this.token(route));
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

  private authorize(route: Route): Promise<void> {
    const params = new URL(route.request().url()).searchParams;
    const request: AuthorizeRequest = {
      clientId: params.get("client_id") ?? "",
      redirectUri: params.get("redirect_uri") ?? "",
      state: params.get("state") ?? "",
      idpHint: params.get("kc_idp_hint"),
      prompt: params.get("prompt"),
    };
    this.authorizeRequests.push(request);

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
