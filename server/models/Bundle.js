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

// Mix & match is built from "sections": each one is a group of products the
// customer picks from, with how many they must take from that group. This is a
// different shape from volume's quantity tiers, which is why it has its own field.
const bundleSectionSchema = new mongoose.Schema(
  {
    name:     { type: String, default: '' },
    quantity: { type: Number, default: 1, min: 1 },
    products: [bundleProductSchema],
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
    // Mix & match only — the groups customers choose from.
    sections: [bundleSectionSchema],
    // Mix & match discount mode: one flat discount, or the tiered table.
    discountMode: { type: String, enum: ['single', 'tiered'], default: 'single' },
    isActive: { type: Boolean, default: true },
    cartPresentation: { type: String, enum: ['separate', 'bundle', 'single'], default: 'separate' },
    shopifyDiscountId: { type: String },
    discountCode: { type: String, trim: true, default: '' },

    // Customer-facing title/media (fixed & volume/mix bundles)
    displayTitle:   { type: String, trim: true, default: '' },
    heroProductId:  { type: String, default: '' },
    mediaProductIds: [{ type: String }],

    // Volume/mix bundles: whether the discount targets every product in the
    // shop or only the ones listed in `products`. Without this persisted, an
    // "All products" bundle saved an empty products array and then matched
    // nothing on the storefront.
    appliesToType: { type: String, enum: ['all', 'group', 'specific'], default: 'specific' },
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
    // How many reward (Y) items a customer may take. 'choose'/'required' are the
    // legacy names kept so existing bundles still validate; they're normalised to
    // single/multiple on read (see normaliseSelRule in the client and widget).
    bogoSelRule:       { type: String, enum: ['multiple', 'single', 'choose', 'required'], default: 'multiple' },
    // Which reward is pre-ticked for the shopper. Empty = none preselected.
    bogoPreselectedId: { type: String, default: '' },
    // How many of X must be bought, and how many of Y that earns. These drive
    // the Shopify price rule's prerequisite/entitled ratio, so "buy 2 get 1"
    // is enforced at checkout rather than only described in the widget.
    bogoBuyQty:        { type: Number, default: 1, min: 1 },
    bogoGetQty:        { type: Number, default: 1, min: 1 },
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
