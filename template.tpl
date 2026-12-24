___TERMS_OF_SERVICE___

By creating or modifying this file you agree to Google Tag Manager's Community
Template Gallery Developer Terms of Service available at
https://developers.google.com/tag-manager/gallery-tos (or such other URL as
Google may provide), as modified from time to time.


___INFO___

{
  "type": "TAG",
  "id": "cvt_temp_public_id",
  "version": 1,
  "securityGroups": [],
  "displayName": "Geo Consent: Consent Mode v2 by region",
  "categories": [
    "UTILITY",
    "ANALYTICS",
    "ADVERTISING"
  ],
  "brand": {
    "id": "github.com_AnvionixLabs",
    "displayName": "Anvionix Labs"
  },
  "description": "Google Consent Mode v2 defaults by region: ask first in the EEA, UK, Switzerland and Quebec, granted elsewhere, ads off with Global Privacy Control. Applies the stored geo-consent choice.",
  "containerContexts": [
    "WEB"
  ]
}


___TEMPLATE_PARAMETERS___

[
  {
    "type": "CHECKBOX",
    "name": "useDefaultRegions",
    "checkboxText": "Ask first in the EEA, the UK, Switzerland and Quebec (CA-QC)",
    "simpleValueType": true,
    "defaultValue": true,
    "help": "The same list as @anvionixlabs/geo-consent's CONSENT_REQUIRED_REGIONS: the 30 EEA countries, GB, CH and CA-QC. Untick to use only the regions below."
  },
  {
    "type": "SIMPLE_TABLE",
    "name": "extraRegions",
    "displayName": "More regions that ask first",
    "simpleTableColumns": [
      {
        "defaultValue": "",
        "displayName": "Region (ISO 3166-1 or 3166-2, e.g. IN or US-CA)",
        "name": "region",
        "type": "TEXT",
        "valueValidators": [
          {
            "type": "REGEX",
            "args": [
              "^\\s*[A-Za-z]{2}(-[A-Za-z0-9]{1,3})?\\s*$"
            ]
          }
        ]
      }
    ],
    "newRowButtonText": "Add region",
    "help": "Analytics and advertising are denied here until the visitor chooses. Add India (IN) when the DPDP Act's consent duties apply to you."
  },
  {
    "type": "CHECKBOX",
    "name": "askWhenUnknown",
    "checkboxText": "Ask first when Google cannot tell the region",
    "simpleValueType": true,
    "defaultValue": true,
    "help": "Google applies the default without a region when it cannot place the visitor. Ticked, that default denies analytics and advertising, and every known country outside the consent regions gets the granted default instead (the package's requireConsentWhenUnknown)."
  },
  {
    "type": "CHECKBOX",
    "name": "honourGpc",
    "checkboxText": "Deny the ad signals by default when the browser sends Global Privacy Control",
    "simpleValueType": true,
    "defaultValue": true,
    "help": "ad_storage, ad_user_data and ad_personalization default to denied everywhere when the signal below is true; analytics is unaffected. A stored choice still wins."
  },
  {
    "type": "TEXT",
    "name": "gpcSignal",
    "displayName": "Global Privacy Control signal",
    "simpleValueType": true,
    "valueHint": "{{GPC}}",
    "enablingConditions": [
      {
        "paramName": "honourGpc",
        "paramValue": true,
        "type": "EQUALS"
      }
    ],
    "help": "Select a JavaScript Variable reading navigator.globalPrivacyControl (Variables > New > JavaScript Variable, Global Variable Name: navigator.globalPrivacyControl). Templates cannot read it themselves."
  },
  {
    "type": "TEXT",
    "name": "cookieName",
    "displayName": "Consent cookie name",
    "simpleValueType": true,
    "defaultValue": "",
    "help": "The cookie holding the visitor's choice, as geo-consent writes it: cookieNames(\"xy\") gives xy_consent. Its value is URI-encoded JSON {\"v\":1,\"analytics\":true,\"ads\":false,\"gpc\":false,\"ts\":...}. Leave empty to skip it.",
    "valueValidators": [
      {
        "type": "REGEX",
        "args": [
          "^[A-Za-z0-9_.-]*$"
        ]
      }
    ]
  },
  {
    "type": "TEXT",
    "name": "policyVersion",
    "displayName": "Consent policy version",
    "simpleValueType": true,
    "defaultValue": "",
    "help": "The same value as geo-consent's policyVersion (e.g. 2026-12). A stored choice made under another version keeps only its refusals, so the banner asks again where consent comes first. Leave empty if you don't set one.",
    "valueValidators": [
      {
        "type": "REGEX",
        "args": [
          "^[A-Za-z0-9._-]{0,32}$"
        ]
      }
    ]
  },
  {
    "type": "TEXT",
    "name": "geoCookieName",
    "displayName": "Location cookie name",
    "simpleValueType": true,
    "defaultValue": "",
    "help": "geo-consent's location cookie, set by your server (cookieNames(\"xy\") gives xy_geo; value IN or CA-QC). When it places the visitor where consent comes first, everything is denied by default whatever Google's own reading of the location is. Without the cookie, Google's reading decides. Leave empty to skip it.",
    "valueValidators": [
      {
        "type": "REGEX",
        "args": [
          "^[A-Za-z0-9_-]*$"
        ]
      }
    ]
  },
  {
    "type": "TEXT",
    "name": "waitForUpdate",
    "displayName": "Wait for update",
    "simpleValueType": true,
    "valueUnit": "milliseconds",
    "defaultValue": 500,
    "help": "How long Google tags wait for the banner's update before firing. 0 leaves wait_for_update out.",
    "valueValidators": [
      {
        "type": "NON_NEGATIVE_NUMBER"
      }
    ]
  },
  {
    "type": "GROUP",
    "name": "advanced",
    "displayName": "Advanced",
    "groupStyle": "ZIPPY_CLOSED",
    "subParams": [
      {
        "type": "CHECKBOX",
        "name": "adsDataRedaction",
        "checkboxText": "Redact ads data while ad_storage is denied (ads_data_redaction)",
        "simpleValueType": true,
        "defaultValue": false
      },
      {
        "type": "CHECKBOX",
        "name": "urlPassthrough",
        "checkboxText": "Pass ad click information through URLs (url_passthrough)",
        "simpleValueType": true,
        "defaultValue": false
      }
    ]
  }
]


___SANDBOXED_JS_FOR_WEB_TEMPLATE___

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

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALNUM = UPPER + '0123456789';
const only = (text, chars) => {
  for (let i = 0; i < text.length; i++) if (chars.indexOf(text.charAt(i)) < 0) return false;
  return true;
};

// The app's own reading of the location: geo-consent's location cookie (`IN`, `CA-QC`), set by the app's server.
// true = consent comes first there, false = it doesn't, undefined = no cookie (Google's reading alone decides).
// The same rule as the package's consentRequired: a listed country or subdivision; a country with listed
// subdivisions but none known, or anything unreadable, counts as unknown.
const geoCookieName = makeString(data.geoCookieName || '');
const appSaysAskFirst = () => {
  const found = geoCookieName ? getCookieValues(geoCookieName, false) : [];
  if (!found || !found.length) return undefined;
  const parts = makeString(found[0]).split('-');
  const country = parts[0];
  const sub = parts.length === 2 ? parts[1] : '';
  const known = parts.length <= 2 && country.length === 2 && only(country, UPPER) && country !== 'XX' &&
    (parts.length === 1 || (sub.length >= 1 && sub.length <= 3 && only(sub, ALNUM)));
  if (!known) return data.askWhenUnknown === true;
  if (askFirst.indexOf(country) >= 0) return true;
  if (sub) return askFirst.indexOf(country + '-' + sub) >= 0;
  for (let i = 0; i < askFirst.length; i++) if (askFirst[i].indexOf(country + '-') === 0) return data.askWhenUnknown === true;
  return false;
};

// Outside the consent regions: on by default, advertising off when the browser sends GPC.
// Inside: everything waits for a choice. Google picks the most specific matching region.
if (appSaysAskFirst() === true) {
  // The app places the visitor where consent comes first: denied everywhere, whatever Google's reading is. No
  // region defaults, since a granted one for the country Google sees would win over this one.
  setDefaultConsentState(withDefaults(signals(false, false)));
} else {
  if (data.askWhenUnknown) {
    // Google uses the default without a region when it cannot place the visitor: make that one ask first.
    const others = COUNTRIES.filter((code) => askFirst.indexOf(code) < 0);
    setDefaultConsentState(withDefaults(signals(false, false)));
    setDefaultConsentState(withDefaults(signals(true, !gpc), others));
  } else {
    setDefaultConsentState(withDefaults(signals(true, !gpc)));
  }
  if (askFirst.length) setDefaultConsentState(withDefaults(signals(false, false), askFirst));
}

if (data.adsDataRedaction) gtagSet('ads_data_redaction', true);
if (data.urlPassthrough) gtagSet('url_passthrough', true);

// A stored choice wins over the defaults: geo-consent's cookie, URI-encoded JSON
// {"v":1,"analytics":bool,"ads":bool,"gpc":bool,"pv":"…","ts":ms}. GPC wins over a choice made without it
// (gpc false or missing): advertising stays denied until the visitor confirms on the banner.
// With a policy version set, a choice made under another version (or none) keeps only its refusals: the banner
// asks again where consent comes first, and a visitor who refused is never switched on by the defaults elsewhere
// (the package's policyVersion).
const cookieName = makeString(data.cookieName || '');
const policyVersion = makeString(data.policyVersion || '');
const values = cookieName ? getCookieValues(cookieName, true) : [];
if (values && values.length) {
  const stored = JSON.parse(values[0]);
  if (stored && stored.v === 1) {
    const analytics = stored.analytics === true;
    const ads = stored.ads === true && (!gpc || stored.gpc === true);
    if (!policyVersion || stored.pv === policyVersion) {
      updateConsentState(signals(analytics, ads));
    } else {
      const refusals = {};
      if (!analytics) refusals.analytics_storage = 'denied';
      if (!ads) {
        refusals.ad_storage = 'denied';
        refusals.ad_user_data = 'denied';
        refusals.ad_personalization = 'denied';
      }
      if (!analytics || !ads) updateConsentState(refusals);
    }
  }
}

data.gtmOnSuccess();


___WEB_PERMISSIONS___

[
  {
    "instance": {
      "key": {
        "publicId": "access_consent",
        "versionId": "1"
      },
      "param": [
        {
          "key": "consentTypes",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "ad_storage"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              },
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "ad_user_data"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              },
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "ad_personalization"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              },
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "analytics_storage"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              },
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "functionality_storage"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              },
              {
                "type": 3,
                "mapKey": [
                  {
                    "type": 1,
                    "string": "consentType"
                  },
                  {
                    "type": 1,
                    "string": "read"
                  },
                  {
                    "type": 1,
                    "string": "write"
                  }
                ],
                "mapValue": [
                  {
                    "type": 1,
                    "string": "security_storage"
                  },
                  {
                    "type": 8,
                    "boolean": false
                  },
                  {
                    "type": 8,
                    "boolean": true
                  }
                ]
              }
            ]
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "get_cookies",
        "versionId": "1"
      },
      "param": [
        {
          "key": "cookieAccess",
          "value": {
            "type": 1,
            "string": "any"
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "write_data_layer",
        "versionId": "1"
      },
      "param": [
        {
          "key": "keyPatterns",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 1,
                "string": "ads_data_redaction"
              },
              {
                "type": 1,
                "string": "url_passthrough"
              }
            ]
          }
        }
      ]
    },
    "clientAnnotations": {
      "isEditedByUser": true
    },
    "isRequired": true
  }
]


___TESTS___

scenarios:
- name: Consent regions ask first, everywhere else is granted
  code: |-
    runCode(mockData);
    assertThat(calls.length).isEqualTo(2);
    assertThat(calls[0]).isEqualTo({
      analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted',
      functionality_storage: 'granted', security_storage: 'granted', wait_for_update: 500
    });
    assertThat(calls[1].analytics_storage).isEqualTo('denied');
    assertThat(calls[1].ad_user_data).isEqualTo('denied');
    assertThat(calls[1].region.length).isEqualTo(33);
    assertThat(calls[1].region.indexOf('DE') >= 0).isTrue();
    assertThat(calls[1].region.indexOf('CA-QC') >= 0).isTrue();
    assertApi('updateConsentState').wasNotCalled();
    assertApi('gtmOnSuccess').wasCalled();
- name: Global Privacy Control denies the ad signals by default
  code: |-
    mockData.gpcSignal = true;
    runCode(mockData);
    assertThat(calls[0].analytics_storage).isEqualTo('granted');
    assertThat(calls[0].ad_storage).isEqualTo('denied');
    assertThat(calls[0].ad_user_data).isEqualTo('denied');
    assertThat(calls[0].ad_personalization).isEqualTo('denied');
- name: Extra regions are added to the consent regions
  code: |-
    mockData.extraRegions = [{ region: ' in ' }, { region: 'US-CA' }, { region: '' }];
    runCode(mockData);
    const region = calls[1].region;
    assertThat(region.length).isEqualTo(35);
    assertThat(region[33]).isEqualTo('IN');
    assertThat(region[34]).isEqualTo('US-CA');
- name: Only the extra regions when the default list is off
  code: |-
    mockData.useDefaultRegions = false;
    mockData.extraRegions = [{ region: 'IN' }];
    runCode(mockData);
    assertThat(calls[1].region).isEqualTo(['IN']);
- name: Unknown region asks first
  code: |-
    mockData.askWhenUnknown = true;
    runCode(mockData);
    assertThat(calls.length).isEqualTo(3);
    assertThat(calls[0].region).isUndefined();
    assertThat(calls[0].analytics_storage).isEqualTo('denied');
    assertThat(calls[1].analytics_storage).isEqualTo('granted');
    assertThat(calls[1].region.indexOf('US') >= 0).isTrue();
    assertThat(calls[1].region.indexOf('DE') >= 0).isFalse();
    assertThat(calls[2].region.indexOf('DE') >= 0).isTrue();
- name: A stored choice updates the consent state
  code: |-
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":false,"ts":1}'] : []);
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
      functionality_storage: 'granted', security_storage: 'granted'
    });
    assertApi('gtmOnSuccess').wasCalled();
- name: GPC denies advertising a stored choice granted without GPC
  code: |-
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":true,"ts":1}'] : []);
    mockData.gpcSignal = true;
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
      functionality_storage: 'granted', security_storage: 'granted'
    });
- name: A grant made with GPC on is kept
  code: |-
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":true,"gpc":true,"ts":1}'] : []);
    mockData.gpcSignal = true;
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({
      analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted',
      functionality_storage: 'granted', security_storage: 'granted'
    });
- name: A cookie in another format is ignored
  code: |-
    mock('getCookieValues', () => ['not json']);
    runCode(mockData);
    assertApi('updateConsentState').wasNotCalled();
    assertApi('gtmOnSuccess').wasCalled();
- name: No wait_for_update when set to 0
  code: |-
    mockData.waitForUpdate = 0;
    runCode(mockData);
    assertThat(calls[0].wait_for_update).isUndefined();
- name: Ads data redaction and URL passthrough
  code: |-
    mockData.adsDataRedaction = true;
    mockData.urlPassthrough = true;
    runCode(mockData);
    assertApi('gtagSet').wasCalledWith('ads_data_redaction', true);
    assertApi('gtagSet').wasCalledWith('url_passthrough', true);
- name: The location cookie in a consent region denies everywhere, whatever Google reads
  code: |-
    mockData.geoCookieName = 'xy_geo';
    mock('getCookieValues', (name) => name === 'xy_geo' ? ['DE'] : []);
    runCode(mockData);
    assertThat(calls.length).isEqualTo(1);
    assertThat(calls[0].region).isUndefined();
    assertThat(calls[0].analytics_storage).isEqualTo('denied');
    assertThat(calls[0].ad_storage).isEqualTo('denied');
    assertThat(calls[0].functionality_storage).isEqualTo('granted');
- name: The location cookie also denies for Quebec, and for Canada without a province when unknown asks first
  code: |-
    mockData.geoCookieName = 'xy_geo';
    mockData.askWhenUnknown = true;
    let value = 'CA-QC';
    mock('getCookieValues', (name) => name === 'xy_geo' ? [value] : []);
    runCode(mockData);
    assertThat(calls.length).isEqualTo(1);
    value = 'CA';
    runCode(mockData);
    assertThat(calls.length).isEqualTo(2);
    assertThat(calls[1].analytics_storage).isEqualTo('denied');
- name: The location cookie outside the consent regions keeps Google's region defaults
  code: |-
    mockData.geoCookieName = 'xy_geo';
    mock('getCookieValues', (name) => name === 'xy_geo' ? ['US'] : []);
    runCode(mockData);
    assertThat(calls.length).isEqualTo(2);
    assertThat(calls[0].analytics_storage).isEqualTo('granted');
    assertThat(calls[1].region.indexOf('DE') >= 0).isTrue();
- name: An extra region counts for the location cookie
  code: |-
    mockData.geoCookieName = 'xy_geo';
    mockData.extraRegions = [{ region: 'IN' }];
    mock('getCookieValues', (name) => name === 'xy_geo' ? ['IN'] : []);
    runCode(mockData);
    assertThat(calls.length).isEqualTo(1);
    assertThat(calls[0].ad_storage).isEqualTo('denied');
- name: An unreadable location cookie counts as unknown
  code: |-
    mockData.geoCookieName = 'xy_geo';
    let value = 'XX';
    mock('getCookieValues', (name) => name === 'xy_geo' ? [value] : []);
    runCode(mockData);
    assertThat(calls[0].analytics_storage).isEqualTo('granted');
    mockData.askWhenUnknown = true;
    const bad = ['XX', 'de', 'T', 'CA%2DQC', 'DE-TOOLONG', 'A-B-C'];
    for (let i = 0; i < bad.length; i++) {
      value = bad[i];
      const before = calls.length;
      runCode(mockData);
      assertThat(calls.length - before).isEqualTo(1);
      assertThat(calls[calls.length - 1].analytics_storage).isEqualTo('denied');
    }
- name: No location cookie, or no name set, leaves Google's reading in charge
  code: |-
    mockData.geoCookieName = 'xy_geo';
    runCode(mockData);
    assertThat(calls.length).isEqualTo(2);
    mockData.geoCookieName = '';
    mock('getCookieValues', () => ['DE']);
    runCode(mockData);
    assertThat(calls.length).isEqualTo(4);
- name: A choice under the current policy version applies in full
  code: |-
    mockData.policyVersion = '2';
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":true,"pv":"2","ts":1}'] : []);
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({
      analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted',
      functionality_storage: 'granted', security_storage: 'granted'
    });
- name: A choice under another policy version keeps only its refusals
  code: |-
    mockData.policyVersion = '2';
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":false,"pv":"1","ts":1}'] : []);
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
- name: A grant under another policy version, or with none, is not applied
  code: |-
    mockData.policyVersion = '2';
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":true,"ads":true,"ts":1}'] : []);
    runCode(mockData);
    assertApi('updateConsentState').wasNotCalled();
- name: Without a policy version every stored choice applies, whatever its pv
  code: |-
    mock('getCookieValues', (name) => name === 'xy_consent' ? ['{"v":1,"analytics":false,"ads":true,"pv":"7","ts":1}'] : []);
    runCode(mockData);
    assertApi('updateConsentState').wasCalledWith({
      analytics_storage: 'denied', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted',
      functionality_storage: 'granted', security_storage: 'granted'
    });
setup: |-
  const mockData = {
    useDefaultRegions: true,
    extraRegions: [],
    askWhenUnknown: false,
    honourGpc: true,
    cookieName: 'xy_consent',
    policyVersion: '',
    geoCookieName: '',
    waitForUpdate: 500,
    adsDataRedaction: false,
    urlPassthrough: false
  };
  const calls = [];
  mock('setDefaultConsentState', (state) => { calls.push(state); });
  mock('getCookieValues', () => []);


___NOTES___

Generated from the geo-consent-gtm-template repository sources.


