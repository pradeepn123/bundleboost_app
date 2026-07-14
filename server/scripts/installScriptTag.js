require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const mongoose = require("mongoose");
const { installScriptTag } = require("../controllers/scriptTag");
const Shop = require("../models/Shop");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected");

  const shops = await Shop.find({ isActive: true });
  if (!shops.length) {
    console.log("No active shops found in the database.");
    process.exit(0);
  }

  for (const shop of shops) {
    console.log(`Installing ScriptTag for ${shop.shopDomain}...`);
    await installScriptTag(shop.shopDomain, shop.accessToken, process.env.APP_URL);
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
