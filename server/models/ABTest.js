const mongoose = require("mongoose");

const abTestSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    bundleId:   { type: mongoose.Schema.Types.ObjectId, ref: "Bundle", required: true, index: true },
    status: {
      type: String,
      enum: ["running", "completed"],
      default: "running",
    },
    trafficSplitB: { type: Number, default: 50, min: 1, max: 99 },

    // Variant B overrides — only the fields the merchant chose to test are set.
    variant: {
      displayTitle:  { type: String, trim: true },
      discountType:  { type: String, enum: ["percentage", "fixed"] },
      discountValue: { type: Number },
    },

    winner: { type: String, enum: ["A", "B"] },
    startedAt: { type: Date, default: Date.now },
    endedAt:   { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ABTest", abTestSchema);
