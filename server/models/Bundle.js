const mongoose = require("mongoose");

const discountTierSchema = new mongoose.Schema(
  {
    quantity:      { type: Number, required: true, min: 1 },
    discountType:  { type: String, enum: ["percentage", "fixed", "none"], default: "percentage" },
    discountValue: { type: Number, required: true, min: 0 },
    tierTitle:     { type: String, default: '' },
    tierLabel:     { type: String, default: '' },
    tierTag:       { type: String, default: '' },
    badge:         { type: String, default: '' },
    selectedByDefault: { type: Boolean, default: false },
    allowExtra:        { type: Boolean, default: false },
  },
  { _id: false }
);

const bundleProductSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    variantId: { type: String },
    title: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, default: 1 },
    image: { type: String },
    handle: { type: String, default: '' },
  },
  { _id: false }
);

const bundleSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    bundleType: {
      type: String,
      enum: ["fixed", "mix_match", "volume", "bogo"],
      default: "fixed",
    },
    description: { type: String, trim: true },
    products: [bundleProductSchema],
    discountTiers: [discountTierSchema],
    isActive: { type: Boolean, default: true },
    cartPresentation: { type: String, enum: ['separate', 'bundle', 'single'], default: 'separate' },
    shopifyDiscountId: { type: String },
    discountCode: { type: String, trim: true, default: '' },

    // Customer-facing title/media (fixed & volume/mix bundles)
    displayTitle:   { type: String, trim: true, default: '' },
    heroProductId:  { type: String, default: '' },
    mediaProductIds: [{ type: String }],
    // Locally-uploaded media images (no Shopify Files integration yet, so these
    // are stored inline as data URLs). Referenced from mediaProductIds as "upload:<id>".
    customMedia: [{ id: { type: String }, url: { type: String }, _id: false }],

    // Fixed bundle: where the discount is applied
    discountScope:      { type: String, enum: ['bundle', 'specific'], default: 'bundle' },
    discountProductIds: [{ type: String }],

    // Advanced settings
    variantsAllowed:    { type: Boolean, default: false },
    variantSelector:    { type: String, enum: ['dropdown', 'swatches'], default: 'dropdown' },
    discountLabel:       { type: String, trim: true, default: 'BUNDLE' },
    showPricePerItem:    { type: Boolean, default: false },
    hideCompareAtPrice:  { type: Boolean, default: false },
    startAt: { type: Date },
    endAt:   { type: Date },

    // BOGO-specific
    bogoTemplate:      { type: String, enum: ['addons', 'gift'], default: 'addons' },
    triggerType:       { type: String, enum: ['all', 'group', 'specific'], default: 'specific' },
    triggerProducts:   [bundleProductSchema],
    rewardProducts:    [bundleProductSchema],
    bogoDiscountType:  { type: String, enum: ['percentage', 'fixed', 'free'], default: 'free' },
    bogoDiscountValue: { type: Number, default: 0 },
    bogoSelRule:       { type: String, enum: ['choose', 'required'], default: 'choose' },
    bogoDisplayTitle:  { type: String, trim: true, default: 'Buy X Get Y' },
    bogoSubtitle:      { type: String, trim: true, default: '' },
    priceRules: [
      {
        tierIndex: { type: Number },
        priceRuleId: { type: String },
        discountCode: { type: String },
        _id: false,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Bundle", bundleSchema);
