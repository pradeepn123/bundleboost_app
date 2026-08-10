const mongoose = require('mongoose');

const analyticsSchema = new mongoose.Schema({
  shop: { type: String, required: true, index: true },
  bundleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bundle' },
  bundleTitle: String,
  event: {
    type: String,
    enum: ['widget_view', 'tier_select', 'add_to_cart', 'purchase'],
    required: true,
  },
  quantity: { type: Number, default: 1 },
  revenue: { type: Number, default: 0 },
  discountSaved: { type: Number, default: 0 },
  variant: { type: String, enum: ['A', 'B'] },
  date: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Analytics', analyticsSchema);
