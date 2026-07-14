require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const mongoose = require("mongoose");
const axios = require("axios");
const Shop = require("../models/Shop");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);

  const shop = await Shop.findOne({ shopDomain: "whispo-demo.myshopify.com" });
  if (!shop) {
    console.log("Shop not found in DB");
    process.exit(1);
  }

  console.log("Shop found:", shop.shopDomain);
  console.log("Scope stored:", shop.scope);
  console.log("Token (first 10 chars):", shop.accessToken?.slice(0, 10));

  try {
    const res = await axios.get(
      `https://${shop.shopDomain}/admin/api/2024-01/script_tags.json`,
      { headers: { "X-Shopify-Access-Token": shop.accessToken } }
    );
    console.log("Existing script tags:", JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error("GET script_tags failed:");
    console.error("  Status:", err.response?.status);
    console.error("  Body:", JSON.stringify(err.response?.data, null, 2));
  }

  await mongoose.disconnect();
}

run().catch(console.error);
