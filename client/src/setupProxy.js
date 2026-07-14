// Adds the required Shopify frame-ancestors CSP header to the dev server
// so Shopify admin can embed this app in an iframe during development.
module.exports = function (app) {
  app.use(function (req, res, next) {
    res.setHeader(
      'Content-Security-Policy',
      'frame-ancestors https://admin.shopify.com https://*.myshopify.com;'
    );
    res.removeHeader('X-Frame-Options');
    next();
  });
};
