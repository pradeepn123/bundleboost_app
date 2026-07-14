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
    customization: {
      type: Object,
      default: {
        bgType: 'transparent',
        bgColor: '#FFFFFF',
        borderColor: '#CBCBCB',
        borderWidth: 1,
        borderRadius: 8,
        buttonBgColor: '#262626',
        buttonTextColor: '#FFFFFF',
        textColor: '#191919',
        fontFamily: '',
        fontSize: 14,
        variantBgColor: '#fafafa',
        variantBorderColor: '#EBEBEB',
        badgeEnabled: false,
        badgeBgColor: '#008060',
        badgeTextColor: '#FFFFFF',
        customCss: '',
        customJs: '',
      },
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
