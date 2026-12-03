"""unspsc.py - Map PhilGEPS procurement categories and item text to UNSPSC codes.

Maps PhilGEPS 'Procurement Category' names (which follow UNSPSC family titles)
and raw item names/descriptions/titles to standard UNSPSC Segments and Families.
"""
import re

SEGMENTS = {
    "26000000": "Power Generation and Distribution Machinery and Accessories",
    "32000000": "Electronic Components and Supplies",
    "39000000": "Electrical Systems and Lighting and Components and Accessories and Supplies",
    "43000000": "Information Technology Broadcasting and Telecommunications",
    "44000000": "Office Equipment and Accessories and Supplies",
    "45000000": "Printing and Photographic and Audio and Visual Equipment and Supplies",
    "46000000": "Defense and Law Enforcement and Security and Safety Equipment and Supplies",
    "52000000": "Domestic Appliances and Supplies and Consumer Electronic Products",
    "55000000": "Published Products",
    "81000000": "Engineering and Research and Technology Based Services",
    "83000000": "Public Utilities and Public Sector Related Services",
}

# Canonical PhilGEPS IT_CATS -> (unspsc_family_code, unspsc_family_title, unspsc_segment_code)
FAMILIES = {
    "communications devices and accessories": ("43190000", "Communications Devices and Accessories", "43000000"),
    "components for information technology or broadcasting or telecommunications": ("43200000", "Components for Information Technology or Broadcasting or Telecommunications", "43000000"),
    "computer equipment and accessories": ("43210000", "Computer Equipment and Accessories", "43000000"),
    "data voice or multimedia network equipment or platforms and accessories": ("43220000", "Data Voice or Multimedia Network Equipment or Platforms and Accessories", "43000000"),
    "software": ("43230000", "Software", "43000000"),
    "office machines and their supplies and accessories": ("44100000", "Office Machines and Their Supplies and Accessories", "44000000"),
    "printing and publishing equipment": ("45100000", "Printing and Publishing Equipment", "45000000"),
    "audio and visual presentation and composing equipment": ("45110000", "Audio and Visual Presentation and Composing Equipment", "45000000"),
    "photographic or filming or video equipment": ("45120000", "Photographic or Filming or Video Equipment", "45000000"),
    "photographic and recording media": ("45130000", "Photographic and Recording Media", "45000000"),
    "security surveillance and detection": ("46170000", "Security Surveillance and Detection", "46000000"),
    "consumer electronics": ("52160000", "Consumer Electronics", "52000000"),
    "electronic reference material": ("55110000", "Electronic Reference Material", "55000000"),
    "printed circuits and integrated circuits and microassemblies": ("32100000", "Printed Circuits and Integrated Circuits and Microassemblies", "32000000"),
    "electronic hardware and component parts and accessories": ("32130000", "Electronic Hardware and Component Parts and Accessories", "32000000"),
    "automation control devices and components and accessories": ("32150000", "Automation Control Devices and Components and Accessories", "32000000"),
    "batteries and generators and kinetic power transmission": ("26110000", "Batteries and Generators and Kinetic Power Transmission", "26000000"),
    "electrical wire and cable and harness": ("26120000", "Electrical Wire and Cable and Harness", "26000000"),
    "electrical wire management devices and accessories and supplies": ("39130000", "Electrical Wire Management Devices and Accessories and Supplies", "39000000"),
    "computer services": ("81110000", "Computer Services", "81000000"),
    "information technology service delivery": ("81160000", "Information Technology Service Delivery", "81000000"),
    "telecommunications media services": ("83110000", "Telecommunications Media Services", "83000000"),
    "information services": ("83120000", "Information Services", "83000000"),
}

CODE_TO_FAMILY = {code: (code, title, seg) for code, title, seg in FAMILIES.values()}

# Keyword fallback rules when a raw CSV row has missing or non-standard category text.
_KEYWORD_RULES = [
    (re.compile(r"\b(?:antivirus|anti-virus|software|license|licence|microsoft|office\s*365|adobe|autocad|saas|subscription|operating\s+system)\b", re.I), "software"),
    (re.compile(r"\b(?:cctv|surveillance|biometric|access\s+control|nvr|dvr|security\s+camera)\b", re.I), "security surveillance and detection"),
    (re.compile(r"\b(?:printing\s+plate|offset\s+printing|commercial\s+printing|sign\s+and\s+label\s+printer|publishing\s+equipment)\b", re.I), "printing and publishing equipment"),
    (re.compile(r"\b(?:printer|photocopier|copier|scanner|toner|ink\s*(?:cartridge|tank|bottle|roll)|drum\s+unit|laminator|stapler)\b", re.I), "office machines and their supplies and accessories"),
    (re.compile(r"\b(?:router|switch|firewall|access\s+point|gateway|modem|wifi|wi-fi|patch\s+panel|network\s+equipment)\b", re.I), "data voice or multimedia network equipment or platforms and accessories"),
    (re.compile(r"\b(?:laptop|notebook|desktop|computer|workstation|tablet|server|monitor|keyboard|mouse|docking\s+station|minicomputer|pc)\b", re.I), "computer equipment and accessories"),
    (re.compile(r"\b(?:radio|walkie|cellphone|mobile\s+phone|smartphone|telephone|handset)\b", re.I), "communications devices and accessories"),
    (re.compile(r"\b(?:projector|microphone|speaker|amplifier|mixer|audio|visual\s+display|led\s+wall)\b", re.I), "audio and visual presentation and composing equipment"),
    (re.compile(r"\b(?:sd\s+card|memory\s+card|blank\s+cd|dvd|recording\s+media|photographic\s+film)\b", re.I), "photographic and recording media"),
    (re.compile(r"\b(?:camera|camcorder|drone|uav|aerial|tripod|lens)\b", re.I), "photographic or filming or video equipment"),
    (re.compile(r"\b(?:television|smart\s+tv|headphone|headset|earphone|consumer\s+electronics)\b", re.I), "consumer electronics"),
    (re.compile(r"\b(?:ups|uninterruptible|battery|batteries|generator|genset|power\s+supply)\b", re.I), "batteries and generators and kinetic power transmission"),
    (re.compile(r"\b(?:utp|lan\s+cable|ethernet|fiber\s+optic|coaxial|wire|cable\s+harness|patch\s+cord)\b", re.I), "electrical wire and cable and harness"),
    (re.compile(r"\b(?:conduit|raceway|molding|duct|wire\s+management)\b", re.I), "electrical wire management devices and accessories and supplies"),
    (re.compile(r"\b(?:integrated\s+circuit|microprocessor|microcontroller|printed\s+circuit|pcb)\b", re.I), "printed circuits and integrated circuits and microassemblies"),
    (re.compile(r"\b(?:automation\s+control|plc|sensor\s+module|relay\s+controller)\b", re.I), "automation control devices and components and accessories"),
    (re.compile(r"\b(?:electronic\s+hardware|resistor|capacitor|transistor|diode)\b", re.I), "electronic hardware and component parts and accessories"),
    (re.compile(r"\b(?:e-?book|electronic\s+reference|digital\s+library\s+database)\b", re.I), "electronic reference material"),
    (re.compile(r"\b(?:ssd|hdd|hard\s+drive|flash\s+drive|usb\s+drive|ram|memory|processor|cpu|motherboard)\b", re.I), "components for information technology or broadcasting or telecommunications"),
    (re.compile(r"\b(?:internet|isp|broadband|leased\s+line|fiber\s+internet|telecommunication)\b", re.I), "telecommunications media services"),
    (re.compile(r"\b(?:service\s+delivery|account\s+administration|application\s+administration|network\s+administration)\b", re.I), "information technology service delivery"),
    (re.compile(r"\b(?:information\s+retrieval|information\s+services|library\s+system)\b", re.I), "information services"),
    (re.compile(r"\b(?:cloud|hosting|web\s+development|it\s+service|maintenance\s+service|system\s+installation)\b", re.I), "computer services"),
]


def _norm_key(val):
    return re.sub(r"\s+", " ", str(val or "")).strip().lower()


def classify_unspsc(category="", item_name="", item_desc="", title=""):
    """Return dict with UNSPSC family and segment metadata for a procurement row."""
    cat_norm = _norm_key(category)
    hit = FAMILIES.get(cat_norm)
    if not hit and re.fullmatch(r"\d{8}", cat_norm):
        hit = CODE_TO_FAMILY.get(cat_norm)

    if not hit:
        combined = " ".join(
            str(x or "").strip() for x in (category, item_name, item_desc, title) if x
        )
        for pattern, fam_key in _KEYWORD_RULES:
            if pattern.search(combined):
                hit = FAMILIES[fam_key]
                break

    if not hit:
        hit = FAMILIES["computer equipment and accessories"]

    code, family_title, seg_code = hit
    seg_title = SEGMENTS.get(seg_code, "Other ICT & Office Equipment")
    return {
        "unspsc_code": code,
        "unspsc_family": family_title,
        "unspsc_segment_code": seg_code,
        "unspsc_segment": seg_title,
        "category_key": _norm_key(category) or _norm_key(family_title),
    }


def categories_for_segment(segment_code, available_categories):
    """Return raw category names from available_categories belonging to segment_code."""
    seg = str(segment_code or "").strip()
    matched = []
    for raw in available_categories:
        info = classify_unspsc(raw)
        if info["unspsc_segment_code"] == seg:
            matched.append(raw)
    return matched


def categories_for_code(unspsc_code, available_categories):
    """Return raw category names from available_categories matching unspsc_code."""
    code = str(unspsc_code or "").strip()
    matched = []
    for raw in available_categories:
        info = classify_unspsc(raw)
        if info["unspsc_code"] == code:
            matched.append(raw)
    return matched
