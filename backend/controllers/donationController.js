/* [VIVA] Donation Controller
 * - createDonation(): logs cash/goods/meal; records Income for meal deposits when paid.
 * - updateDonationStatus(): approves/rejects donations, logs cash/meal Income, triggers SMS.
 * - confirmMealDeposit(): confirms pending bank-transfer meal payment -> creates Income.
 * - refundMealDeposit(): ONLY for 'bringyourown' meals -> creates Expense ('Meal Deposit Refund').
 */
const mongoose = require('mongoose');
const { Donation, CashDonation, GoodsDonation, MealDonation } = require('../models/Donation');
const Donor = require('../models/Donor');
const BankAccount = require('../models/BankAccount');
const Income = require('../models/Income');
const Expense = require('../models/Expense');
const { generateDonorID } = require('./donorController');
const { sendSMS, buildMealSmsText, buildDonationStatusSmsText } = require('../services/smsService');

const generateDonationID = () => `DON-${Date.now()}`;

// Helper: Resolve existing donor by ID or name, or automatically create a donor profile if entering a new donor name
const resolveOrCreateDonor = async ({ donorID, donorName, type }) => {
  let donor = null;
  if (donorID && mongoose.Types.ObjectId.isValid(donorID)) {
    donor = await Donor.findById(donorID);
  }
  const searchName = (donorName || (typeof donorID === 'string' && !mongoose.Types.ObjectId.isValid(donorID) ? donorID : '')).trim();
  if (!donor && searchName) {
    donor = await Donor.findOne({
      name: new RegExp('^' + searchName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')
    });
  }
  if (!donor && searchName) {
    const donorID = await generateDonorID();
    donor = await Donor.create({
      donorID,
      name: searchName,
      email: `${searchName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'donor'}@donor.orphanage.org`,
      contactDetails: 'N/A',
      type: 'individual',
      preference: type || 'cash',
      totalDonated: 0,
    });
  }
  return donor;
};

// POST /api/donations  (body.type = "cash" | "goods" | "meal")
// Admin/Staff/Accountant only — see donationRoutes.js. Donors never hit this
// endpoint directly; if you want public self-service donation submission,
// add a separate, status-locked endpoint rather than opening this one up.
exports.createDonation = async (req, res) => {
  try {
    const { type, donorID, donorName } = req.body;

    const donor = await resolveOrCreateDonor({ donorID, donorName, type });
    if (!donor) return res.status(400).json({ status: 'fail', message: 'Donor name is required.' });

    const payload = {
      ...req.body,
      donorID: donor._id,
      donationID: generateDonationID(),
      recordedBy: req.user._id,
    };

    let donation;
    switch (type) {
      case 'cash':
        donation = await CashDonation.create(payload);
        donor.totalDonated = (donor.totalDonated || 0) + (payload.amount || 0);
        await donor.save();
        break;
      case 'goods':
        donation = await GoodsDonation.create(payload);
        break;
      case 'meal': {
        const isBringYourOwn = payload.mealDonationType === 'bringyourown';
        const mealPayAmt = isBringYourOwn
          ? Number(payload.advanceAmount || 0)
          : Number(payload.totalAmount || payload.estimatedCost || 0);
        if (mealPayAmt > 0) {
          payload.totalAmount = mealPayAmt;
          if (!payload.advancePaymentMethod) payload.advancePaymentMethod = 'cash';
          if (!payload.receiptRef) payload.receiptRef = `REC-${Date.now().toString().slice(-6)}`;
        }
        donation = await MealDonation.create(payload);
        if (mealPayAmt > 0 && payload.advanceStatus !== 'pending') {
          await recordMealAdvanceIncome(donation);
        }
        if (donor && donor.contactDetails && donor.contactDetails !== 'N/A') {
          const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
          });
          const smsText = buildMealSmsText({
            donorName: donor.name,
            mealDateFormatted,
            mealType: donation.mealType,
            quantity: donation.quantity,
            isReminder: false,
          });
          const smsResult = await sendSMS({ to: donor.contactDetails, message: smsText });
          donation.smsSent = smsResult.success;
          donation.lastSmsSentAt = new Date();
          donation.smsLogs = [{
            sentAt: new Date(),
            type: 'booking_confirmation',
            phone: donor.contactDetails,
            message: smsText,
            provider: smsResult.provider,
            status: smsResult.success ? 'success' : 'failed',
            messageId: smsResult.messageId || null,
          }];
          await donation.save();
        }
        break;
      }
      default:
        return res.status(400).json({ status: 'fail', message: 'type must be cash, goods, or meal.' });
    }

    res.status(201).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// GET /api/donations?type=cash&status=pending
exports.getAllDonations = async (req, res) => {
  try {
    const filter = {};
    if (req.query.type) filter.type = req.query.type;
    if (req.query.status) filter.status = req.query.status;

    const donations = await Donation.find(filter)
      .populate('donorID', 'name email type')
      .sort('-date');

    res.status(200).json({ status: 'success', results: donations.length, data: donations });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// GET /api/donations/:id
exports.getDonation = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id).populate('donorID', 'name email type');
    if (!donation) return res.status(404).json({ status: 'fail', message: 'Donation not found.' });
    res.status(200).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// [VIVA] SMS Trigger on Approve ('received') or Reject ('cancelled'/'rejected')
// Helper: Send SMS notification when a donation is approved ('received') or rejected ('cancelled'/'rejected')
const notifyDonorOnStatusChange = async ({ donation, previousStatus, newStatus }) => {
  if (!donation || previousStatus === newStatus) return;
  if (!['received', 'cancelled', 'rejected'].includes(newStatus)) return;

  try {
    const donor = await Donor.findById(donation.donorID);
    if (!donor || !donor.contactDetails || donor.contactDetails === 'N/A') return;

    const smsText = buildDonationStatusSmsText({
      donorName: donor.name,
      donation,
      status: newStatus,
    });
    await sendSMS({ to: donor.contactDetails, message: smsText });
  } catch (smsErr) {
    console.warn('Could not send donation status SMS:', smsErr.message);
  }
};

// Helper: Record Meal Deposit / Sponsorship Payment as Income if not already logged
const recordMealAdvanceIncome = async (donation) => {
  if (!donation || donation.type !== 'meal') return;
  if (donation.advanceStatus === 'refunded') return;

  const isBringYourOwn = donation.mealDonationType === 'bringyourown';
  const amountToRecord = isBringYourOwn
    ? Number(donation.advanceAmount || 0)
    : Number(donation.totalAmount || donation.estimatedCost || donation.advanceAmount || 0);

  if (!amountToRecord || amountToRecord <= 0) return;

  const category = isBringYourOwn ? 'Meal Advance Donation' : 'Meal Sponsorship';
  const ref = donation.receiptRef || donation.donationID;
  const existingIncome = await Income.findOne({ refReceipt: ref, category: { $in: ['Meal Advance Donation', 'Meal Sponsorship'] } });
  if (!existingIncome) {
    const defaultAccount = await BankAccount.findOne();
    const donor = await Donor.findById(donation.donorID);
    if (defaultAccount) {
      await Income.create({
        category,
        amount: amountToRecord,
        paymentMethod: donation.advancePaymentMethod || 'bank_transfer',
        donor: donor ? donor.name : 'Anonymous',
        refReceipt: ref,
        bankAccount: defaultAccount._id,
      });
      defaultAccount.balance += amountToRecord;
      await defaultAccount.save();
    }
    if (donor) {
      donor.totalDonated = (donor.totalDonated || 0) + amountToRecord;
      await donor.save();
    }
  }

  if (donation.advanceStatus !== 'received') {
    donation.advanceStatus = 'received';
    await donation.save();
  }
};

// PATCH /api/donations/:id/status — Admin/Staff/Accountant only, never Donor
exports.updateDonationStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!['pending', 'received', 'cancelled', 'rejected'].includes(status)) {
      return res.status(400).json({ status: 'fail', message: 'Invalid status value.' });
    }

    const donation = await Donation.findById(req.params.id);
    if (!donation) return res.status(404).json({ status: 'fail', message: 'Donation not found.' });

    const previousStatus = donation.status;
    if (previousStatus === status) {
      return res.status(200).json({ status: 'success', data: donation });
    }

    // Auto-generate receipt reference if cash donation is approved and lacks one
    if (donation.type === 'cash' && status === 'received' && !donation.receiptRef) {
      donation.receiptRef = `REC-${Date.now().toString().slice(-6)}`;
    }

    donation.status = status;
    await donation.save();

    // If a cash donation is marked as received, record income in bank and update donor stats
    if (donation.type === 'cash' && status === 'received') {
      const existingIncome = await Income.findOne({ refReceipt: donation.receiptRef || donation.donationID });
      if (!existingIncome) {
        const defaultAccount = await BankAccount.findOne();
        if (defaultAccount) {
          const populatedDonation = await donation.populate('donorID');
          await Income.create({
            category: 'Public Donation',
            amount: donation.amount,
            paymentMethod: donation.paymentMethod || 'bank_transfer',
            donor: populatedDonation.donorID ? populatedDonation.donorID.name : 'Anonymous',
            refReceipt: donation.receiptRef || donation.donationID,
            bankAccount: defaultAccount._id,
          });
          defaultAccount.balance += donation.amount;
          await defaultAccount.save();
        }
      }

      // Update donor total
      const donor = await Donor.findById(donation.donorID);
      if (donor) {
        donor.totalDonated = (donor.totalDonated || 0) + donation.amount;
        await donor.save();
      }
    }

    // If a meal booking with pending bank-transfer payment/deposit is marked served, record its income
    if (
      donation.type === 'meal' &&
      status === 'received' &&
      donation.advanceStatus === 'pending' &&
      (donation.advanceAmount > 0 || donation.totalAmount > 0 || donation.estimatedCost > 0)
    ) {
      await recordMealAdvanceIncome(donation);
    }

    await notifyDonorOnStatusChange({ donation, previousStatus, newStatus: status });

    res.status(200).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// GET /api/donations/my — Donor role, read-only self-service
exports.getMyDonations = async (req, res) => {
  try {
    const donor = await Donor.findOne({ linkedUser: req.user._id });
    if (!donor) {
      return res.status(404).json({ status: 'fail', message: 'No donor profile linked to this account.' });
    }

    const donations = await Donation.find({ donorID: donor._id }).sort('-date');
    res.status(200).json({ status: 'success', results: donations.length, data: donations });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// PUT /api/donations/:id — Admin/Staff/Accountant only
exports.updateDonation = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ status: 'fail', message: 'Donation not found.' });
    }

    if (req.body.donorName || req.body.donorID) {
      const donor = await resolveOrCreateDonor({
        donorID: req.body.donorID,
        donorName: req.body.donorName,
        type: donation.type
      });
      if (donor) {
        donation.donorID = donor._id;
      }
    }

    const fieldsToUpdate = [
      'status', 'receiptRef', 'notes', 'mealDate', 'mealType',
      'quantity', 'occasion', 'menuPackage', 'dietaryNotes', 'amount',
      'paymentMethod', 'itemType',
      'mealDonationType', 'estimatedCost', 'advanceAmount', 'totalAmount', 'donorCooksMenu'
    ];

    const previousStatus = donation.status;

    fieldsToUpdate.forEach(field => {
      if (req.body[field] !== undefined) {
        if (field === 'mealDate' || field === 'date') {
          donation[field] = new Date(req.body[field]);
        } else {
          donation[field] = req.body[field];
        }
      }
    });

    await donation.save();
    if (
      donation.type === 'meal' &&
      donation.status === 'received' &&
      donation.advanceStatus === 'pending' &&
      (donation.advanceAmount > 0 || donation.totalAmount > 0 || donation.estimatedCost > 0)
    ) {
      await recordMealAdvanceIncome(donation);
    }
    await notifyDonorOnStatusChange({ donation, previousStatus, newStatus: donation.status });
    res.status(200).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// POST /api/donations/:id/send-sms — Trigger manual SMS reminder to meal donor
exports.sendMealSmsReminder = async (req, res) => {
  try {
    const donation = await MealDonation.findById(req.params.id).populate('donorID');
    if (!donation) {
      return res.status(404).json({ status: 'fail', message: 'Meal donation record not found.' });
    }

    const donor = donation.donorID;
    if (!donor || !donor.contactDetails || donor.contactDetails === 'N/A') {
      return res.status(400).json({ status: 'fail', message: 'Donor phone number is missing or invalid.' });
    }

    const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const smsText = buildMealSmsText({
      donorName: donor.name || 'Valued Donor',
      mealDateFormatted,
      mealType: donation.mealType,
      quantity: donation.quantity,
      isReminder: true,
    });

    const result = await sendSMS({ to: donor.contactDetails, message: smsText });

    donation.smsSent = result.success;
    donation.lastSmsSentAt = new Date();
    if (!donation.smsLogs) donation.smsLogs = [];
    donation.smsLogs.push({
      sentAt: new Date(),
      type: 'manual_reminder',
      phone: donor.contactDetails,
      message: smsText,
      provider: result.provider,
      status: result.success ? 'success' : 'failed',
      messageId: result.messageId || null,
      error: result.error || null,
    });

    await donation.save();

    res.status(200).json({
      status: 'success',
      message: result.simulated
        ? `[Simulation Mode] SMS reminder logged to server console for ${donor.name} (${donor.contactDetails}).`
        : `SMS reminder sent successfully to ${donor.contactDetails}!`,
      data: donation,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// POST /api/donations/:id/confirm-deposit — Confirm pending meal payment/deposit & record Income
exports.confirmMealDeposit = async (req, res) => {
  try {
    const donation = await MealDonation.findById(req.params.id).populate('donorID');
    if (!donation) {
      return res.status(404).json({ status: 'fail', message: 'Meal donation record not found.' });
    }
    const isBringYourOwn = donation.mealDonationType === 'bringyourown';
    const paymentAmount = isBringYourOwn
      ? Number(donation.advanceAmount || 0)
      : Number(donation.totalAmount || donation.estimatedCost || donation.advanceAmount || 0);

    if (!paymentAmount || paymentAmount <= 0) {
      return res.status(400).json({ status: 'fail', message: 'No payment amount is recorded for this booking.' });
    }
    if (donation.advanceStatus === 'refunded') {
      return res.status(400).json({ status: 'fail', message: 'This deposit has already been refunded.' });
    }

    await recordMealAdvanceIncome(donation);
    const updated = await MealDonation.findById(donation._id).populate('donorID');

    res.status(200).json({
      status: 'success',
      message: `${isBringYourOwn ? 'Deposit' : 'Meal sponsorship payment'} of LKR ${paymentAmount.toLocaleString()} confirmed and recorded as income.`,
      data: updated,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// POST /api/donations/:id/refund-deposit — Refund Bring Your Own Meal deposit & record Expense
exports.refundMealDeposit = async (req, res) => {
  try {
    const donation = await MealDonation.findById(req.params.id).populate('donorID');
    if (!donation) {
      return res.status(404).json({ status: 'fail', message: 'Meal donation record not found.' });
    }
    if (donation.mealDonationType !== 'bringyourown') {
      return res.status(400).json({
        status: 'fail',
        message: "Only 'Bring Your Own Meal' bookings have a refundable deposit. Center-prepared meal sponsorships are non-refundable.",
      });
    }
    if (!donation.advanceAmount || donation.advanceAmount <= 0) {
      return res.status(400).json({ status: 'fail', message: 'No refundable deposit found for this meal booking.' });
    }
    if (donation.advanceStatus === 'refunded') {
      return res.status(400).json({ status: 'fail', message: 'Refundable deposit has already been refunded.' });
    }
    if (donation.advanceStatus !== 'received') {
      return res.status(400).json({ status: 'fail', message: 'Deposit must be confirmed as received (recorded in income) before refunding.' });
    }

    const bankAccount = req.body?.bankAccountId
      ? await BankAccount.findById(req.body.bankAccountId)
      : await BankAccount.findOne();

    if (req.body?.bankAccountId && !bankAccount) {
      return res.status(404).json({ status: 'fail', message: 'Selected bank account not found.' });
    }
    if (bankAccount && bankAccount.balance < donation.advanceAmount) {
      return res.status(400).json({ status: 'fail', message: 'Insufficient funds in bank account to refund this deposit.' });
    }

    const donor = donation.donorID;
    const donorName = donor?.name || 'Donor';
    const refundRef = `REF-${donation.donationID}`;

    const expense = await Expense.create({
      category: 'Meal Deposit Refund',
      staffName: req.user?.name || 'Admin',
      date: new Date(),
      referenceReceipt: refundRef,
      amount: donation.advanceAmount,
      description: `Refund of confirmation deposit for ${donation.mealType} meal booking (${donation.donationID}) to ${donorName}`,
      bankAccount: bankAccount ? bankAccount._id : null,
    });

    if (bankAccount) {
      bankAccount.balance -= donation.advanceAmount;
      await bankAccount.save();
    }

    if (donor && donor._id) {
      const donorDoc = await Donor.findById(donor._id);
      if (donorDoc) {
        donorDoc.totalDonated = Math.max(0, (donorDoc.totalDonated || 0) - donation.advanceAmount);
        await donorDoc.save();
      }
    }

    donation.advanceStatus = 'refunded';
    donation.refundedAt = new Date();
    donation.refundExpenseRef = refundRef;
    donation.refundExpenseId = expense._id;
    await donation.save();

    const updatedDonation = await MealDonation.findById(donation._id).populate('donorID');

    res.status(200).json({
      status: 'success',
      message: `Deposit of LKR ${Number(donation.advanceAmount).toLocaleString()} refunded and recorded as an expense (${refundRef}).`,
      data: {
        donation: updatedDonation,
        expense,
      },
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

