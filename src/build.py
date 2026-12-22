"""Builds template.tpl for the geo-consent GTM template from code.js and tests.yaml."""
import json
import sys
from pathlib import Path

here = Path(__file__).parent
out = Path(sys.argv[1])


def s(v):
    return {"type": 1, "string": v}


def b(v):
    return {"type": 8, "boolean": v}


def m(pairs):
    return {"type": 3, "mapKey": [s(k) for k, _ in pairs], "mapValue": [v for _, v in pairs]}


def perm(public_id, params):
    return {
        "instance": {"key": {"publicId": public_id, "versionId": "1"}, "param": params},
        "clientAnnotations": {"isEditedByUser": True},
        "isRequired": True,
    }


CONSENT_TYPES = ["ad_storage", "ad_user_data", "ad_personalization", "analytics_storage", "functionality_storage", "security_storage"]

info = {
    "type": "TAG",
    "id": "cvt_temp_public_id",
    "version": 1,
    "securityGroups": [],
    "displayName": "Geo Consent: Consent Mode v2 by region",
    "categories": ["UTILITY", "ANALYTICS", "ADVERTISING"],
    "brand": {"id": "github.com_AnvionixLabs", "displayName": "Anvionix Labs"},
    "description": "Google Consent Mode v2 defaults by region: ask first in the EEA, UK, Switzerland and Quebec, granted elsewhere, ads off with Global Privacy Control. Applies the stored geo-consent choice.",
    "containerContexts": ["WEB"],
}

params = [
    {
        "type": "CHECKBOX",
        "name": "useDefaultRegions",
        "checkboxText": "Ask first in the EEA, the UK, Switzerland and Quebec (CA-QC)",
        "simpleValueType": True,
        "defaultValue": True,
        "help": "The same list as @anvionixlabs/geo-consent's CONSENT_REQUIRED_REGIONS: the 30 EEA countries, GB, CH and CA-QC. Untick to use only the regions below.",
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
                "valueValidators": [{"type": "REGEX", "args": ["^\\s*[A-Za-z]{2}(-[A-Za-z0-9]{1,3})?\\s*$"]}],
            }
        ],
        "newRowButtonText": "Add region",
        "help": "Analytics and advertising are denied here until the visitor chooses. Add India (IN) when the DPDP Act's consent duties apply to you.",
    },
    {
        "type": "CHECKBOX",
        "name": "askWhenUnknown",
        "checkboxText": "Ask first when Google cannot tell the region",
        "simpleValueType": True,
        "defaultValue": True,
        "help": "Google applies the default without a region when it cannot place the visitor. Ticked, that default denies analytics and advertising, and every known country outside the consent regions gets the granted default instead (the package's requireConsentWhenUnknown).",
    },
    {
        "type": "CHECKBOX",
        "name": "honourGpc",
        "checkboxText": "Deny the ad signals by default when the browser sends Global Privacy Control",
        "simpleValueType": True,
        "defaultValue": True,
        "help": "ad_storage, ad_user_data and ad_personalization default to denied everywhere when the signal below is true; analytics is unaffected. A stored choice still wins.",
    },
    {
        "type": "TEXT",
        "name": "gpcSignal",
        "displayName": "Global Privacy Control signal",
        "simpleValueType": True,
        "valueHint": "{{GPC}}",
        "enablingConditions": [{"paramName": "honourGpc", "paramValue": True, "type": "EQUALS"}],
        "help": "Select a JavaScript Variable reading navigator.globalPrivacyControl (Variables > New > JavaScript Variable, Global Variable Name: navigator.globalPrivacyControl). Templates cannot read it themselves.",
    },
    {
        "type": "TEXT",
        "name": "cookieName",
        "displayName": "Consent cookie name",
        "simpleValueType": True,
        "defaultValue": "",
        "help": "The cookie holding the visitor's choice, as geo-consent writes it: cookieNames(\"xy\") gives xy_consent. Its value is URI-encoded JSON {\"v\":1,\"analytics\":true,\"ads\":false,\"gpc\":false,\"ts\":...}. Leave empty to skip it.",
        "valueValidators": [{"type": "REGEX", "args": ["^[A-Za-z0-9_.-]*$"]}],
    },
    {
        "type": "TEXT",
        "name": "policyVersion",
        "displayName": "Consent policy version",
        "simpleValueType": True,
        "defaultValue": "",
        "help": "The same value as geo-consent's policyVersion (e.g. 2026-12). A stored choice made under another version keeps only its refusals, so the banner asks again where consent comes first. Leave empty if you don't set one.",
        "valueValidators": [{"type": "REGEX", "args": ["^[A-Za-z0-9._-]{0,32}$"]}],
    },
    {
        "type": "TEXT",
        "name": "geoCookieName",
        "displayName": "Location cookie name",
        "simpleValueType": True,
        "defaultValue": "",
        "help": "geo-consent's location cookie, set by your server (cookieNames(\"xy\") gives xy_geo; value IN or CA-QC). When it places the visitor where consent comes first, everything is denied by default whatever Google's own reading of the location is. Without the cookie, Google's reading decides. Leave empty to skip it.",
        "valueValidators": [{"type": "REGEX", "args": ["^[A-Za-z0-9_-]*$"]}],
    },
    {
        "type": "TEXT",
        "name": "waitForUpdate",
        "displayName": "Wait for update",
        "simpleValueType": True,
        "valueUnit": "milliseconds",
        "defaultValue": 500,
        "help": "How long Google tags wait for the banner's update before firing. 0 leaves wait_for_update out.",
        "valueValidators": [{"type": "NON_NEGATIVE_NUMBER"}],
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
                "simpleValueType": True,
                "defaultValue": False,
            },
            {
                "type": "CHECKBOX",
                "name": "urlPassthrough",
                "checkboxText": "Pass ad click information through URLs (url_passthrough)",
                "simpleValueType": True,
                "defaultValue": False,
            },
        ],
    },
]

permissions = [
    perm("access_consent", [{
        "key": "consentTypes",
        "value": {"type": 2, "listItem": [m([("consentType", s(t)), ("read", b(False)), ("write", b(True))]) for t in CONSENT_TYPES]},
    }]),
    perm("get_cookies", [{"key": "cookieAccess", "value": s("any")}]),
    perm("write_data_layer", [{"key": "keyPatterns", "value": {"type": 2, "listItem": [s("ads_data_redaction"), s("url_passthrough")]}}]),
]

tos = """By creating or modifying this file you agree to Google Tag Manager's Community
Template Gallery Developer Terms of Service available at
https://developers.google.com/tag-manager/gallery-tos (or such other URL as
Google may provide), as modified from time to time."""

sections = [
    ("___TERMS_OF_SERVICE___", tos),
    ("___INFO___", json.dumps(info, indent=2)),
    ("___TEMPLATE_PARAMETERS___", json.dumps(params, indent=2)),
    ("___SANDBOXED_JS_FOR_WEB_TEMPLATE___", (here / "code.js").read_text().rstrip()),
    ("___WEB_PERMISSIONS___", json.dumps(permissions, indent=2)),
    ("___TESTS___", (here / "tests.yaml").read_text().rstrip()),
    ("___NOTES___", "Generated from the geo-consent-gtm-template repository sources."),
]
out.write_text("\n\n\n".join(f"{name}\n\n{body}" for name, body in sections) + "\n\n\n")
