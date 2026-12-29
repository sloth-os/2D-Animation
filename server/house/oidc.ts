import { createHash, createHmac, createPublicKey, verify, type JsonWebKeyInput } from 'node:crypto';
import { Said } from '../http.ts';
import { same, secret } from './people.ts';

type JsonWebKey = JsonWebKeyInput['key'] & { kty?: string };
export interface OidcSettings { issuer: string; client: string; secret: string; name: string; /** Believe an address of the service that it does not call confirmed. Only for a service where nobody can choose their own address. */ trust: boolean }
export interface Claims { sub: string; email: string; name: string; /** The service says that the address is theirs. */ sure: boolean }
interface Way { state: string; verifier: string; nonce: string; back: string; at: number }
interface Doc { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string }
const part = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as Record<string, any>;
/** Signing in through the studio's own service, such as Okta, Entra or Google Workspace: OpenID Connect with a code and PKCE. */
export class Oidc {
  private s: OidcSettings; private http: typeof fetch; private doc: Promise<Doc> | null = null; private sign: () => string;
  constructor(s: OidcSettings, http: typeof fetch, sign: () => string) { this.s = s; this.http = http; this.sign = sign; }
  private mark(text: string) { return createHmac('sha256', this.sign()).update(`way ${text}`).digest('base64url'); }
  private async json(url: string, init?: RequestInit): Promise<any> { let r: Response; try { r = await this.http(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) }); } catch { throw new Said(502, 'The sign-in service did not answer.'); } if (!r.ok) throw new Said(502, 'The sign-in service refused.'); return r.json(); }
  private about(): Promise<Doc> { const url = `${this.s.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`; return (this.doc ??= this.json(url).then((d: Doc) => { if (d.issuer.replace(/\/$/, '') !== this.s.issuer.replace(/\/$/, '')) throw new Said(502, 'The sign-in service gives itself another name than the one that is set.'); return d; }).catch((e) => { this.doc = null; throw e; })); }
  /** Where the browser goes, and what it has to bring back. The browser itself keeps that, sealed, so that nobody can fill the studio up with sign-ins that never end. */
  async begin(back: string): Promise<{ to: string; way: string }> {
    const d = await this.about(), w: Way = { state: secret(), nonce: secret(), verifier: secret(48), back, at: Date.now() }, { state, nonce, verifier } = w, text = Buffer.from(JSON.stringify(w)).toString('base64url');
    const to = new URL(d.authorization_endpoint); for (const [k, v] of Object.entries({ response_type: 'code', client_id: this.s.client, redirect_uri: back, scope: 'openid email profile', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })) to.searchParams.set(k, v); return { to: to.href, way: `${text}.${this.mark(text)}` };
  }
  /** What this browser began, if it did. */
  began(way: string, state: string): Way { const [text, mark] = way.split('.'); if (!text || !mark || !same(mark, this.mark(text))) throw new Said(400, 'This sign-in did not begin in this browser. Begin again.'); const w = part(text) as Way; if (!same(w.state, state)) throw new Said(400, 'This sign-in did not begin in this browser. Begin again.'); if (Date.now() - w.at > 600_000) throw new Said(400, 'This sign-in took too long. Begin again.'); return w; }
  async finish(u: Way, code: string): Promise<Claims> {
    if (!code) throw new Said(400, 'The sign-in service sent no code. Begin again.'); const d = await this.about();
    const t = await this.json(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', authorization: `Basic ${Buffer.from(`${encodeURIComponent(this.s.client)}:${encodeURIComponent(this.s.secret)}`).toString('base64')}` }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: u.back, code_verifier: u.verifier }).toString() });
    return this.read(String(t.id_token ?? ''), u.nonce, d);
  }
  /** Believe a token only when its signature, its maker, its reader, its age and its nonce are right. */
  private async read(token: string, nonce: string, d: Doc): Promise<Claims> {
    const no = (why: string) => new Said(401, `The sign-in service sent something that cannot be trusted (${why}).`), [h, b, s] = token.split('.'); let head: Record<string, any>, c: Record<string, any>; try { head = part(h); c = part(b); } catch { throw no('not a token'); }
    const how = ({ RS256: ['RSA', 'sha256'], RS384: ['RSA', 'sha384'], RS512: ['RSA', 'sha512'], ES256: ['EC', 'sha256'] } as Record<string, [string, string]>)[head.alg]; if (!how) throw no('unknown signature'); const keys = ((await this.json(d.jwks_uri)).keys ?? []) as (JsonWebKey & { kid?: string; use?: string })[], fit = keys.filter((k) => k.kty === how[0] && (!head.kid || k.kid === head.kid) && (!k.use || k.use === 'sig'));
    const good = fit.some((k) => { try { return verify(how[1], Buffer.from(`${h}.${b}`), { key: createPublicKey({ key: k, format: 'jwk' }), ...(how[0] === 'EC' && { dsaEncoding: 'ieee-p1363' as const }) }, Buffer.from(s, 'base64url')); } catch { return false; } }); if (!good) throw no('wrong signature');
    const now = Date.now() / 1000, to = Array.isArray(c.aud) ? c.aud : [c.aud]; if (c.iss !== d.issuer) throw no('wrong maker'); if (!to.includes(this.s.client) || (to.length > 1 && c.azp !== this.s.client)) throw no('meant for somebody else'); if (!(c.exp > now - 60) || (c.nbf && c.nbf > now + 60)) throw no('too old'); if (c.nonce !== nonce) throw no('not this sign-in');
    const email = String(c.email ?? (this.s.trust && /@/.test(String(c.preferred_username)) ? c.preferred_username : '')).toLowerCase(); if (!c.sub || !email) throw new Said(403, 'The sign-in service did not say your e-mail address.'); if (c.email_verified === false) throw new Said(403, 'Your e-mail address is not confirmed at the sign-in service.'); return { sub: `${c.iss} ${c.sub}`, email, name: String(c.name ?? email.split('@')[0]).slice(0, 80), sure: c.email_verified === true || this.s.trust };
  }
}
