/* [VIVA] Donation Schema (MongoDB collection: donations)
 * - Uses Mongoose discriminators for 'cash', 'goods', and 'meal'.
 * - MealDonation.mealDonationType: 'sponsor' (center-prepared) | 'bringyourown' (refundable deposit).
 * - MealDonation.advanceStatus: 'pending' -> 'received' (Income logged) -> 'refunded' (Expense logged).
 */
const mongoose = require('mongoose');
const { Schema } = mongoose;

// NOTE: Your Design Report uses a single `donations` collection with an enum
// `type` field plus conditional-required sibling fields (amount required if
// cash, itemType/quantity required if goods). Mongoose discriminators give
// you the same single-collection storage but with real schema-level
// validation per type instead of manual conditional logic in the
// controller. [Guessing] this is the better trade for you — if your team
// prefers to keep it as one flat schema matching the report exactly,
// say so and I'll rewrite it that way.

const baseOptions = {
  discriminatorKey: 'type',
  collection: 'donations',
  timestamps: true,
};

const donationSchema = new Schema(
  {
    donationID: { type: String, required: true, unique: true },
    donorID: { type: Schema.Types.ObjectId, ref: 'Donor', required: true },
    date: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: ['pending', 'received', 'cancelled', 'rejected'], default: 'pending' },
    receiptRef: { type: String },
    notes: { type: String },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' }, // staff/admin/accountant who logged it
    proofOfPayment: {
      fileData: { type: String }, // Base64 data URI
      fileName: { type: String },
      fileType: { type: String },
    },
  },
  baseOptions
);

const Donation = mongoose.model('Donation', donationSchema);

const CashDonation = Donation.discriminator(
  'cash',
  new Schema({
    amount: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: ['cash', 'cheque', 'bank_transfer', 'online'] },
  })
);

const GoodsDonation = Donation.discriminator(
  'goods',
  new Schema({
    itemType: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
  })
);

const MealDonation = Donation.discriminator(
  'meal',
  new Schema({
    mealDate: { type: Date, required: true },
    mealType: { type: String, enum: ['breakfast', 'lunch', 'dinner'], required: true },
    quantity: { type: Number, required: true, min: 1 },
    occasion: { type: String },
    // 'sponsor' = donor pays, orphanage cooks | 'bringyourown' = donor prepares meal themselves
    mealDonationType: { type: String, enum: ['sponsor', 'bringyourown'], default: 'sponsor' },
    menuPackage: { type: String, enum: ['standard', 'special', 'feast'], default: 'standard' },
    estimatedCost: { type: Number, min: 0 },      // used when mealDonationType = 'sponsor'
    donorCooksMenu: { type: String },              // used when mealDonationType = 'bringyourown'
    dietaryNotes: { type: String },
    advanceAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    advancePaymentMethod: { type: String, enum: ['online', 'bank_transfer', 'cash'], default: 'bank_transfer' },
    advanceStatus: { type: String, enum: ['pending', 'received', 'refunded'], default: 'pending' },
    refundedAt: { type: Date },
    refundExpenseRef: { type: String },
    refundExpenseId: { type: Schema.Types.ObjectId, ref: 'Expense' },
    smsSent: { type: Boolean, default: false },
    lastSmsSentAt: { type: Date },
    smsLogs: [
      {
        sentAt: { type: Date, default: Date.now },
        type: { type: String, enum: ['booking_confirmation', 'automated_reminder', 'manual_reminder'] },
        phone: String,
        message: String,
        provider: String,
        status: String,
        messageId: String,
        error: String,
      }
    ],
  })
);

module.exports = { Donation, CashDonation, GoodsDonation, MealDonation };
