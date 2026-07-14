const mongoose = require('mongoose');

const nonceSchema = new mongoose.Schema({
  shop:      { type: String, required: true, unique: true },
  nonce:     { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 600 }, // auto-delete after 10 min
});

module.exports = mongoose.model('Nonce', nonceSchema);
