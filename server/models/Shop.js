const mongoose = require("mongoose");

const shopSchema = new mongoose.Schema(
  {
    shopDomain: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    accessToken: {
      type: String,
      required: true,
    },
    refreshToken:    { type: String },
    tokenExpiresAt:  { type: Date },
    scope: {
      type: String,
    },
    plan: {
      type: String,
      enum: ["free", "starter", "growth"],
      default: "free",
    },
    billingChargeId: { type: String },
    currency: { type: String, default: 'USD' },
    // Widget appearance, keyed per bundle type: { fixed: {...}, volume: {...}, bogo: {...}, mix_match: {...} }
    // See server/utils/customization.js for the shape of each type's settings and defaults.
    customization: {
      type: Object,
      default: {},
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    installedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Shop", shopSchema);
