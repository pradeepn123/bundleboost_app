// Shopify shop domains are the one piece of user input that gets interpolated
// straight into outbound URLs (OAuth redirects, Admin API calls). Without this
// check, `?shop=evil.com` would make the app redirect merchants to — or send
// their access token toward — an attacker-controlled host. Shopify's app review
// explicitly looks for this validation.
const SHOP_DOMAIN_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

function isValidShopDomain(shop) {
  return typeof shop === 'string' && shop.length <= 255 && SHOP_DOMAIN_RE.test(shop);
}

module.exports = { isValidShopDomain, SHOP_DOMAIN_RE };
