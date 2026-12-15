// Geo Consent (Consent Mode v2 by region), by Anvionix Labs (Apache-2.0). The GTM side of
// @anvionixlabs/geo-consent: https://github.com/AnvionixLabs/geo-consent
// Fire on "Consent Initialization - All Pages". Not legal advice.
const setDefaultConsentState = require('setDefaultConsentState');
const updateConsentState = require('updateConsentState');
const getCookieValues = require('getCookieValues');
const gtagSet = require('gtagSet');
const JSON = require('JSON');
const makeNumber = require('makeNumber');
const makeString = require('makeString');

// The package's CONSENT_REQUIRED_REGIONS: the 30 EEA countries, the UK, Switzerland and Quebec.
const EEA = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO'];
const DEFAULT_REGIONS = EEA.concat(['GB', 'CH', 'CA-QC']);

// Every ISO 3166-1 country, for "ask first when the region is unknown".
const COUNTRIES = ['AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW',
  'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX',
  'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM',
  'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU',
  'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE',
  'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK',
  'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP',
  'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP',
  'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA',
  'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO',
  'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR',
  'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS',
  'XK', 'YE', 'YT', 'ZA', 'ZM', 'ZW'];

const extraRegions = (data.extraRegions || [])
  .map((row) => makeString(row.region || '').trim().toUpperCase())
  .filter((code) => code.length > 0);
const askFirst = (data.useDefaultRegions === false ? [] : DEFAULT_REGIONS).concat(extraRegions);
// GTM templates may not read navigator.*: the GPC signal comes from a JavaScript Variable the user selects.
const gpc = data.honourGpc !== false && (data.gpcSignal === true || data.gpcSignal === 'true');
const wait = makeNumber(data.waitForUpdate);

/** The four Consent Mode v2 signals plus functionality and security storage, always granted. */
const signals = (analytics, ads) => {
  const adState = ads ? 'granted' : 'denied';
  return {
    analytics_storage: analytics ? 'granted' : 'denied',
    ad_storage: adState,
    ad_user_data: adState,
    ad_personalization: adState,
    functionality_storage: 'granted',
    security_storage: 'granted',
  };
};

const withDefaults = (state, region) => {
  if (wait > 0) state.wait_for_update = wait;
  if (region) state.region = region;
  return state;
};

// Outside the consent regions: on by default, advertising off when the browser sends GPC.
// Inside: everything waits for a choice. Google picks the most specific matching region.
if (data.askWhenUnknown) {
  // Google uses the default without a region when it cannot place the visitor: make that one ask first.
  const others = COUNTRIES.filter((code) => askFirst.indexOf(code) < 0);
  setDefaultConsentState(withDefaults(signals(false, false)));
  setDefaultConsentState(withDefaults(signals(true, !gpc), others));
} else {
  setDefaultConsentState(withDefaults(signals(true, !gpc)));
}
if (askFirst.length) setDefaultConsentState(withDefaults(signals(false, false), askFirst));

if (data.adsDataRedaction) gtagSet('ads_data_redaction', true);
if (data.urlPassthrough) gtagSet('url_passthrough', true);

// A stored choice wins over the defaults: geo-consent's cookie, URI-encoded JSON
// {"v":1,"analytics":bool,"ads":bool,"gpc":bool,"ts":ms}. GPC wins over a choice made without it
// (gpc false or missing): advertising stays denied until the visitor confirms on the banner.
const cookieName = makeString(data.cookieName || '');
const values = cookieName ? getCookieValues(cookieName, true) : [];
if (values && values.length) {
  const stored = JSON.parse(values[0]);
  if (stored && stored.v === 1) updateConsentState(signals(stored.analytics === true, stored.ads === true && (!gpc || stored.gpc === true)));
}

data.gtmOnSuccess();
