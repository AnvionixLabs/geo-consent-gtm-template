# Geo Consent: Consent Mode v2 by region (GTM template)

A Google Tag Manager tag template that sets Google Consent Mode v2 defaults by region, the GTM side of
[@anvionixlabs/geo-consent](https://github.com/AnvionixLabs/geo-consent)
([live demo](https://anvionixlabs.github.io/geo-consent/)).

- **Consent first** in the 30 EEA countries, the United Kingdom, Switzerland and Quebec (`CA-QC`): the same list as
  the package's `CONSENT_REQUIRED_REGIONS`. Add your own regions (for example `IN` or `US-CA`) in a table.
- **Granted elsewhere**, with the four v2 signals (`ad_storage`, `ad_user_data`, `ad_personalization`,
  `analytics_storage`).
- **Unknown region**: optionally ask first when Google cannot place the visitor.
- **Global Privacy Control**: the ad signals default to denied when the browser sends GPC.
- **Stored choice**: reads geo-consent's consent cookie (name configurable) and calls `updateConsentState`.
- **Policy version**: with geo-consent's `policyVersion`, a choice made under another version keeps only its
  refusals, so the banner asks again where consent comes first.
- **Your own reading of the location**: optionally reads geo-consent's location cookie, so a visitor your server
  places in a consent region is denied by default even when Google places them elsewhere (a VPN, a carrier).
- Optional `ads_data_redaction` and `url_passthrough`.

> **Not legal advice.** Which regions ask first and what your banner says are your decisions, with your own counsel.

## Install

From the Community Template Gallery (once listed): in GTM, **Templates → Tag Templates → Search Gallery**, search for
"Geo Consent", then **Add to workspace**.

Manually: download [`template.tpl`](template.tpl), then **Templates → Tag Templates → New → ⋮ → Import**, pick the file
and **Save**.

## Usage

1. **Tags → New → Tag Configuration →** "Geo Consent: Consent Mode v2 by region".
2. Settings:

   | Field | Default | Meaning |
   | --- | --- | --- |
   | Ask first in the EEA, the UK, Switzerland and Quebec | on | The package's default region list. |
   | More regions that ask first | empty | ISO 3166-1 or 3166-2 codes, one per row (`IN`, `US-CA`). |
   | Ask first when Google cannot tell the region | on | The default without a region denies; known countries outside the consent regions are granted. |
   | Deny the ad signals with Global Privacy Control | on | With the next field. |
   | Global Privacy Control signal | empty | A JavaScript Variable reading `navigator.globalPrivacyControl` (templates cannot read it themselves). |
   | Consent cookie name | empty | geo-consent's cookie, e.g. `xy_consent` for `cookieNames("xy")`. Empty = not read. |
   | Consent policy version | empty | geo-consent's `policyVersion`. A choice under another version (or none) keeps only its refusals. |
   | Location cookie name | empty | geo-consent's location cookie, e.g. `xy_geo`. In a consent region (or unreadable, with "ask first when unknown"): denied everywhere by default. Missing: Google's reading decides. |
   | Wait for update | 500 ms | `wait_for_update` for the defaults. |
   | Advanced | off | `ads_data_redaction`, `url_passthrough`. |

3. **Triggering:** **Consent Initialization - All Pages**.
4. Your banner (geo-consent, or your own) sends `gtag('consent', 'update', …)` when the visitor chooses. geo-consent
   does that for you; with it on the page you can skip its `ConsentDefaults` head script and use this tag instead.

The cookie format it reads is geo-consent's: URI-encoded JSON `{"v":1,"analytics":bool,"ads":bool,"gpc":bool,"pv":"…","ts":<ms>}`
(`pv` only with a policy version).
`analytics` maps to `analytics_storage`, `ads` to the three `ad_*` signals. A cookie in another format is ignored.
With Global Privacy Control on, `ads` counts only when the choice was made with GPC on (`gpc: true`); an earlier grant
(`gpc` false or missing, geo-consent before 0.3.0) stays denied until the visitor confirms on geo-consent's banner, as
geo-consent's own precedence rules do.

## What it sends

For a visitor in Germany with no stored choice and no GPC:

```js
gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted',
  ad_personalization: 'granted', functionality_storage: 'granted', security_storage: 'granted', wait_for_update: 500 })
gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied',
  ad_personalization: 'denied', functionality_storage: 'granted', security_storage: 'granted', wait_for_update: 500,
  region: ['AT', 'BE', /* … */ 'GB', 'CH', 'CA-QC'] })
```

Google applies the most specific matching region. With "ask first when unknown" on, the first default denies and a
second one grants every other known country.

With the location cookie set to `DE` (your server's reading), only one default is sent, denied, with no region: a
granted default for the country Google sees would otherwise win over it.

## Permissions

- Accesses consent state: writes `ad_storage`, `ad_user_data`, `ad_personalization`, `analytics_storage`,
  `functionality_storage`, `security_storage`.
- Reads cookie values: any (the consent and location cookie names are yours to set).
- Writes to the data layer: `ads_data_redaction`, `url_passthrough` (via `gtagSet`).

## Development

`template.tpl` is built from `src/` (`code.js`, `tests.yaml`, the fields and permissions in `build.py`): change those,
never the built file. With Node 24, pnpm and Python 3:

```sh
pnpm install
pnpm build     # src/ → template.tpl
pnpm check     # everything a pull request is checked for
```

A pull request is checked for:

- `template.tpl` is what `src/` builds, and `metadata.yaml` is what the gallery needs.
- The scenarios in `src/tests.yaml` pass in a small stand-in for Tag Manager's sandbox (`scripts/sandbox.mjs`), which
  knows only the APIs the template uses and its permissions, and the code uses only JavaScript the sandbox has. To use
  another API, add it there.
- The template and the latest `@anvionixlabs/geo-consent` treat some 58,000 combinations of location, stored choice,
  policy version and Global Privacy Control alike (`scripts/compare.mjs`).

After a merge the template is also published in a real Tag Manager test container and checked in a browser, once
[docs/setup.md](docs/setup.md) is done. To run the scenarios in Tag Manager by hand: import the template, open the
**Tests** tab, **Run tests**.

**Releasing.** Merged pull requests collect in a draft release. Publishing it runs all of the above on that commit and
then puts it on top of `metadata.yaml`, with the release's notes as the change notes; the gallery follows in two to
three days. Don't edit `metadata.yaml` by hand.

## Licence

Apache 2.0, as the Community Template Gallery requires. The geo-consent package itself is MIT.
