// Widget appearance settings are stored per bundle type: { fixed: {...}, volume: {...}, bogo: {...}, mix_match: {...} }
const BUNDLE_TYPES = ["fixed", "volume", "bogo", "mix_match"];

const DEFAULT_TYPE_SETTINGS = {
  bgType: "transparent", bgColor: "#FFFFFF",
  borderColor: "#CBCBCB", borderWidth: 1, borderRadius: 8,
  buttonBgColor: "#262626", buttonTextColor: "#FFFFFF",
  textColor: "#191919", fontFamily: "", fontSize: 14,
  variantBgColor: "#fafafa", variantBorderColor: "#EBEBEB",
  badgeEnabled: false, badgeBgColor: "#008060", badgeTextColor: "#FFFFFF",
  customCss: "", customJs: "",
};

function defaultCustomizationMap() {
  const map = {};
  BUNDLE_TYPES.forEach((t) => { map[t] = { ...DEFAULT_TYPE_SETTINGS }; });
  return map;
}

// Resolves the settings for one bundle type, handling shops that never saved
// anything and shops still on the old flat (non-per-type) shape.
function resolveTypeSettings(stored, type) {
  if (!stored) return { ...DEFAULT_TYPE_SETTINGS };
  if (stored[type] && typeof stored[type] === "object") {
    return { ...DEFAULT_TYPE_SETTINGS, ...stored[type] };
  }
  // Old flat shape (has bgType directly on the root) — apply it to every type.
  if (stored.bgType) return { ...DEFAULT_TYPE_SETTINGS, ...stored };
  return { ...DEFAULT_TYPE_SETTINGS };
}

// Returns the full per-type map, migrating an old flat-shaped value if found.
function resolveFullMap(stored) {
  const map = defaultCustomizationMap();
  if (!stored) return map;
  if (stored.bgType) {
    // Old flat shape — apply the same saved settings to every type as a starting point.
    BUNDLE_TYPES.forEach((t) => { map[t] = { ...DEFAULT_TYPE_SETTINGS, ...stored }; });
    return map;
  }
  BUNDLE_TYPES.forEach((t) => {
    if (stored[t]) map[t] = { ...DEFAULT_TYPE_SETTINGS, ...stored[t] };
  });
  return map;
}

module.exports = { BUNDLE_TYPES, DEFAULT_TYPE_SETTINGS, defaultCustomizationMap, resolveTypeSettings, resolveFullMap };
