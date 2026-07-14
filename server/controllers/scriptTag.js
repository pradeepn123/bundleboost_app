const axios = require('axios');

async function installScriptTag(shop, accessToken, appUrl) {
  try {
    const scriptTagUrl = `${appUrl}/widget/bundle-widget.js`;

    // Check if already installed
    const existing = await axios.get(
      `https://${shop}/admin/api/2024-01/script_tags.json`,
      { headers: { 'X-Shopify-Access-Token': accessToken } }
    );

    const alreadyInstalled = existing.data.script_tags?.some(
      (tag) => tag.src === scriptTagUrl
    );

    if (alreadyInstalled) {
      console.log(`[ScriptTag] Already installed for ${shop}`);
      return;
    }

    // Install script tag
    await axios.post(
      `https://${shop}/admin/api/2024-01/script_tags.json`,
      {
        script_tag: {
          event: 'onload',
          src: scriptTagUrl,
        },
      },
      { headers: { 'X-Shopify-Access-Token': accessToken } }
    );

    console.log(`✅ ScriptTag installed for ${shop}`);
  } catch (err) {
    console.error('[ScriptTag] Install failed:', err.message);
  }
}

module.exports = { installScriptTag };