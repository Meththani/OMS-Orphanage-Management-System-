const express = require('express');
const { Donation, CashDonation, MealDonation } = require('../models/Donation');
const Donor = require('../models/Donor');
const Message = require('../models/Message');
const BankAccount = require('../models/BankAccount');
const Income = require('../models/Income');
const Child = require('../models/Child');
const InventoryItem = require('../models/InventoryItem');
const { sendSMS, buildMealSmsText, buildCashDonationSmsText } = require('../services/smsService');

const router = express.Router();

// Helper to generate IDs
const generateID = (prefix) => `${prefix}-${Date.now().toString().slice(-6)}`;

// POST /api/public/create-checkout-session
router.post('/create-checkout-session', async (req, res) => {
  try {
    const { amount, name, email, contactDetails, notes } = req.body;
    if (!amount || !name || !email) {
      return res.status(400).json({ status: 'fail', message: 'Missing required checkout fields.' });
    }

    const clientUrl = req.headers.origin || req.headers.referer?.replace(/\/$/, '') || process.env.CLIENT_URL || 'http://localhost:5173';
    const baseUrl = String(clientUrl).replace(/\/$/, '');

    if (!process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY === 'sk_test_placeholder_key_replace_me') {
      // Simulate successful checkout database recording (since webhook won't be called for sandbox demo)
      try {
        let donor = await Donor.findOne({ email: email.toLowerCase() });
        if (!donor) {
          donor = await Donor.create({
            donorID: generateID('DON'),
            name,
            email: email.toLowerCase(),
            contactDetails: contactDetails || 'N/A',
            type: 'individual',
            preference: 'cash',
            totalDonated: 0,
          });
        }

        const donation = await CashDonation.create({
          donationID: generateID('CSH'),
          donorID: donor._id,
          amount: Number(amount),
          paymentMethod: 'online',
          status: 'received',
          receiptRef: generateID('REC'),
          notes: notes || 'Submitted via Sandbox Mock Checkout (Stripe key not configured).',
        });

        donor.totalDonated += Number(amount);
        await donor.save();

        const defaultAccount = await BankAccount.findOne();
        if (defaultAccount) {
          await Income.create({
            category: 'Public Donation',
            amount: Number(amount),
            paymentMethod: 'online',
            donor: name,
            refReceipt: donation.receiptRef,
            bankAccount: defaultAccount._id,
          });

          defaultAccount.balance += Number(amount);
          await defaultAccount.save();
        }
      } catch (dbErr) {
        console.error('Mock DB update error:', dbErr.message);
      }

      return res.status(200).json({ 
        status: 'success', 
        url: `${baseUrl}/?status=success&amount=${amount}` 
      });
    }

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'lkr',
            product_data: {
              name: 'Orphanage Cash Donation',
              description: 'General Expenses Fund Donation - Hope Haven Orphanage',
            },
            unit_amount: Math.round(Number(amount) * 100), // Stripe expects amount in cents
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      customer_email: email.toLowerCase(),
      metadata: {
        donorName: name,
        donorEmail: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        notes: notes || '',
      },
      success_url: `${baseUrl}/?status=success&amount=${amount}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?status=cancel`,
    });

    res.status(200).json({ status: 'success', url: session.url });
  } catch (err) {
    console.error('Stripe Checkout session error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// POST /api/public/create-meal-checkout-session
router.post('/create-meal-checkout-session', async (req, res) => {
  try {
    const {
      name, email, contactDetails, mealDate, mealType, quantity, occasion,
      menuPackage, dietaryNotes, advanceAmount, totalAmount
    } = req.body;

    if (!name || !email || !mealDate || !mealType || !quantity || !advanceAmount) {
      return res.status(400).json({ status: 'fail', message: 'Missing required meal checkout fields.' });
    }

    // Check for double booking
    const targetDate = new Date(mealDate);
    const dateStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const dateEnd = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59, 999);

    const existingBooking = await MealDonation.findOne({
      mealDate: { $gte: dateStart, $lte: dateEnd },
      mealType,
      status: { $ne: 'cancelled' }
    });

    if (existingBooking) {
      return res.status(400).json({ status: 'fail', message: `The ${mealType} slot for this date is already booked.` });
    }

    const clientUrl = req.headers.origin || req.headers.referer?.replace(/\/$/, '') || process.env.CLIENT_URL || 'http://localhost:5173';
    const baseUrl = String(clientUrl).replace(/\/$/, '');

    if (!process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY === 'sk_test_placeholder_key_replace_me') {
      // Simulate successful checkout database recording (sandbox demo)
      let donor = await Donor.findOne({ email: email.toLowerCase() });
      if (!donor) {
        donor = await Donor.create({
          donorID: generateID('DON'),
          name,
          email: email.toLowerCase(),
          contactDetails: contactDetails || 'N/A',
          type: 'individual',
          preference: 'meal',
          totalDonated: 0,
        });
      } else if (contactDetails && contactDetails !== donor.contactDetails) {
        donor.contactDetails = contactDetails;
        await donor.save();
      }

      const receiptRef = generateID('REC');
      const donation = await MealDonation.create({
        donationID: generateID('MEL'),
        donorID: donor._id,
        mealDate: new Date(mealDate),
        mealType,
        quantity: Number(quantity),
        status: 'received',
        occasion,
        menuPackage: menuPackage || 'standard',
        dietaryNotes,
        advanceAmount: Number(advanceAmount),
        totalAmount: Number(totalAmount || advanceAmount),
        advancePaymentMethod: 'online',
        advanceStatus: 'received',
        receiptRef,
        notes: `Meal Sponsorship (${mealType}) with Advance Payment paid online. Occasion: ${occasion || 'N/A'}`,
      });

      donor.totalDonated += Number(advanceAmount);
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: 'Meal Advance Donation',
          amount: Number(advanceAmount),
          paymentMethod: 'online',
          donor: name,
          refReceipt: receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += Number(advanceAmount);
        await defaultAccount.save();
      }

      if (contactDetails && contactDetails !== 'N/A') {
        try {
          const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
          });
          const smsText = `CONFIRMATION: Dear ${name}, your ${mealType} reservation for ${quantity} kids on ${mealDateFormatted} is confirmed! Refundable confirmation deposit of LKR ${Number(advanceAmount).toLocaleString()} received (Ref: ${donation.donationID}). Note: This deposit is 100% refunded when you arrive and donate the meal. Thank you! - Hope Haven`;
          await sendSMS({ to: contactDetails, message: smsText });
        } catch (smsErr) {
          console.warn('Could not send meal advance SMS:', smsErr.message);
        }
      }

      return res.status(200).json({ 
        status: 'success', 
        url: `${baseUrl}/?status=meal_success&amount=${advanceAmount}&mealDate=${mealDate}&mealType=${mealType}` 
      });
    }

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'lkr',
            product_data: {
              name: `Refundable Confirmation Deposit (${mealType.toUpperCase()})`,
              description: `100% Refundable confirmation deposit for ${quantity} kids on ${mealDate}. Refunded on arrival.`,
            },
            unit_amount: Math.round(Number(advanceAmount) * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      customer_email: email.toLowerCase(),
      metadata: {
        type: 'meal',
        donorName: name,
        donorEmail: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        mealDate,
        mealType,
        quantity: String(quantity),
        occasion: occasion || '',
        menuPackage: menuPackage || 'standard',
        dietaryNotes: dietaryNotes || '',
        advanceAmount: String(advanceAmount),
        totalAmount: String(totalAmount || advanceAmount),
      },
      success_url: `${baseUrl}/?status=meal_success&amount=${advanceAmount}&mealDate=${mealDate}&mealType=${mealType}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?status=cancel`,
    });

    res.status(200).json({ status: 'success', url: session.url });
  } catch (err) {
    console.error('Stripe Meal Checkout error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// POST /api/public/confirm-checkout-session
router.post('/confirm-checkout-session', async (req, res) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ status: 'fail', message: 'Missing sessionId.' });
    }

    // Check if we have already recorded this session to prevent double recording
    const existingDonation = await Donation.findOne({ receiptRef: sessionId });
    if (existingDonation) {
      return res.status(200).json({ status: 'success', message: 'Donation already recorded.', data: existingDonation });
    }

    if (!process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY === 'sk_test_placeholder_key_replace_me') {
      return res.status(400).json({ status: 'fail', message: 'Stripe Secret Key is not configured.' });
    }

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== 'paid') {
      return res.status(400).json({ status: 'fail', message: 'Payment has not been completed.' });
    }

    const amount = session.amount_total / 100;
    const email = session.customer_email || session.metadata.donorEmail;
    const name = session.metadata.donorName || 'Anonymous Donor';
    const contactDetails = session.metadata.contactDetails || 'N/A';

    // Find or create donor profile
    let donor = await Donor.findOne({ email: email.toLowerCase() });
    if (!donor) {
      donor = await Donor.create({
        donorID: generateID('DON'),
        name,
        email: email.toLowerCase(),
        contactDetails,
        type: 'individual',
        preference: session.metadata.type === 'meal' ? 'meal' : 'cash',
        totalDonated: 0,
      });
    }

    if (session.metadata.type === 'meal') {
      const mealDate = new Date(session.metadata.mealDate);
      const mealType = session.metadata.mealType;
      const quantity = Number(session.metadata.quantity) || 50;
      const occasion = session.metadata.occasion || '';
      const menuPackage = session.metadata.menuPackage || 'standard';
      const dietaryNotes = session.metadata.dietaryNotes || '';
      const advanceAmount = amount;
      const totalAmount = Number(session.metadata.totalAmount) || advanceAmount;

      const donation = await MealDonation.create({
        donationID: generateID('MEL'),
        donorID: donor._id,
        mealDate,
        mealType,
        quantity,
        status: 'received',
        occasion,
        menuPackage,
        dietaryNotes,
        advanceAmount,
        totalAmount,
        advancePaymentMethod: 'online',
        advanceStatus: 'received',
        receiptRef: sessionId,
        notes: occasion ? `Sponsorship for occasion: ${occasion}. Advance paid online via Stripe.` : 'Meal sponsorship booked via online Stripe checkout.',
      });

      donor.totalDonated += amount;
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: 'Meal Advance Donation',
          amount,
          paymentMethod: 'online',
          donor: name,
          refReceipt: sessionId,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += amount;
        await defaultAccount.save();
      }

      if (contactDetails && contactDetails !== 'N/A') {
        try {
          const mealDateFormatted = mealDate.toLocaleDateString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
          });
          const smsText = `CONFIRMATION: Dear ${name}, your ${mealType} reservation for ${quantity} kids on ${mealDateFormatted} is confirmed! Refundable confirmation deposit of LKR ${Number(amount).toLocaleString()} received (Ref: ${donation.donationID}). Note: This deposit is 100% refunded when you arrive and donate the meal. Thank you! - Hope Haven`;
          await sendSMS({ to: contactDetails, message: smsText });
        } catch (smsErr) {
          console.warn('Could not send meal donation SMS:', smsErr.message);
        }
      }

      return res.status(200).json({ status: 'success', data: donation });
    }

    // Default: Cash Donation record
    const donation = await CashDonation.create({
      donationID: generateID('CSH'),
      donorID: donor._id,
      amount,
      paymentMethod: 'online',
      status: 'received',
      receiptRef: sessionId,
      notes: session.metadata.notes || 'Submitted and verified via Stripe Checkout session.',
    });

    // Update Donor total
    donor.totalDonated += amount;
    await donor.save();

    // Record Income in financials
    const defaultAccount = await BankAccount.findOne();
    if (defaultAccount) {
      await Income.create({
        category: 'Public Donation',
        amount,
        paymentMethod: 'online',
        donor: name,
        refReceipt: donation.receiptRef,
        bankAccount: defaultAccount._id,
      });

      defaultAccount.balance += amount;
      await defaultAccount.save();
    }

    // Send instant SMS receipt if phone number is provided
    if (contactDetails && contactDetails !== 'N/A') {
      try {
        const smsMsg = buildCashDonationSmsText({
          donorName: name,
          amount: amount,
          donationId: donation.donationID,
        });
        await sendSMS({ to: contactDetails, message: smsMsg });
      } catch (smsErr) {
        console.warn('Could not send cash donation SMS:', smsErr.message);
      }
    }

    res.status(200).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// POST /api/public/stripe-webhook
router.post('/stripe-webhook', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
  let event;

  try {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (webhookSecret && webhookSecret !== 'whsec_placeholder_webhook_secret_replace_me') {
      event = stripe.webhooks.constructEvent(req.rawBody, sig, webhookSecret);
    } else {
      // Fallback if signature verification is not enabled / webhook secret is not set (useful for testing)
      event = req.body;
    }
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle checkout.session.completed event
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;

    try {
      const amount = session.amount_total / 100;
      const email = session.customer_email || session.metadata.donorEmail;
      const name = session.metadata.donorName || 'Anonymous Donor';
      const contactDetails = session.metadata.contactDetails || 'N/A';

      // Find or create donor profile
      let donor = await Donor.findOne({ email: email.toLowerCase() });
      if (!donor) {
        donor = await Donor.create({
          donorID: generateID('DON'),
          name,
          email: email.toLowerCase(),
          contactDetails,
          type: 'individual',
          preference: session.metadata.type === 'meal' ? 'meal' : 'cash',
          totalDonated: 0,
        });
      }

      if (session.metadata.type === 'meal') {
        const mealDate = new Date(session.metadata.mealDate);
        const mealType = session.metadata.mealType;
        const quantity = Number(session.metadata.quantity) || 50;
        const occasion = session.metadata.occasion || '';
        const menuPackage = session.metadata.menuPackage || 'standard';
        const dietaryNotes = session.metadata.dietaryNotes || '';
        const advanceAmount = amount;
        const totalAmount = Number(session.metadata.totalAmount) || advanceAmount;

        const donation = await MealDonation.create({
          donationID: generateID('MEL'),
          donorID: donor._id,
          mealDate,
          mealType,
          quantity,
          status: 'received',
          occasion,
          menuPackage,
          dietaryNotes,
          advanceAmount,
          totalAmount,
          advancePaymentMethod: 'online',
          advanceStatus: 'received',
          receiptRef: generateID('REC'),
          notes: occasion ? `Sponsorship for occasion: ${occasion}. Advance paid via Stripe webhook.` : 'Meal sponsorship booked via Stripe webhook.',
        });

        donor.totalDonated += amount;
        await donor.save();

        const defaultAccount = await BankAccount.findOne();
        if (defaultAccount) {
          await Income.create({
            category: 'Meal Advance Donation',
            amount,
            paymentMethod: 'online',
            donor: name,
            refReceipt: donation.receiptRef,
            bankAccount: defaultAccount._id,
          });

          defaultAccount.balance += amount;
          await defaultAccount.save();
        }

        console.log(`Successfully processed Stripe meal donation advance: LKR ${amount} from ${name}`);
        return res.json({ received: true });
      }

      // Create Cash Donation record
      const donation = await CashDonation.create({
        donationID: generateID('CSH'),
        donorID: donor._id,
        amount,
        paymentMethod: 'online',
        status: 'received',
        receiptRef: generateID('REC'),
        notes: session.metadata.notes || 'Submitted via Stripe Checkout.',
      });

      // Update Donor total
      donor.totalDonated += amount;
      await donor.save();

      // Record Income in financials
      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: 'Public Donation',
          amount,
          paymentMethod: 'online',
          donor: name,
          refReceipt: donation.receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += amount;
        await defaultAccount.save();
      }

      console.log(`Successfully processed Stripe donation: LKR ${amount} from ${name}`);
    } catch (dbErr) {
      console.error('Error processing Stripe donation in database:', dbErr.message);
      return res.status(500).json({ status: 'error', message: 'Failed to record donation' });
    }
  }

  res.json({ received: true });
});


// POST /api/public/donate-cash
router.post('/donate-cash', async (req, res) => {
  try {
    const { name, email, contactDetails, type, amount, paymentMethod, proof, notes } = req.body;
    if (!name || !email || !amount || !paymentMethod) {
      return res.status(400).json({ status: 'fail', message: 'Missing required donation fields.' });
    }

    // Find or create donor profile
    let donor = await Donor.findOne({ email: email.toLowerCase() });
    if (!donor) {
      donor = await Donor.create({
        donorID: generateID('DON'),
        name,
        email: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        type: type || 'individual',
        preference: 'cash',
        totalDonated: 0,
      });
    }

    const isOnline = paymentMethod === 'online';

    // Create Cash Donation record
    const donation = await CashDonation.create({
      donationID: generateID('CSH'),
      donorID: donor._id,
      amount: Number(amount),
      paymentMethod,
      status: isOnline ? 'received' : 'pending',
      receiptRef: isOnline ? generateID('REC') : undefined,
      notes: notes || (isOnline ? 'Submitted via public website donation portal (Stripe).' : 'Submitted via public website donation portal (Bank Transfer). Pending approval.'),
      proofOfPayment: proof || undefined,
    });

    if (isOnline) {
      // Update Donor total
      donor.totalDonated += Number(amount);
      await donor.save();

      // Dynamically record Income in financials
      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: 'Public Donation',
          amount: Number(amount),
          paymentMethod: 'online',
          donor: name,
          refReceipt: donation.receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += Number(amount);
        await defaultAccount.save();
      }
    }

    if (contactDetails && contactDetails !== 'N/A') {
      try {
        const smsMsg = isOnline
          ? buildCashDonationSmsText({ donorName: name, amount: Number(amount), donationId: donation.donationID })
          : `ACKNOWLEDGEMENT: Dear ${name}, we received your donation submission of LKR ${Number(amount).toLocaleString()} (Ref: ${donation.donationID}). Our team is verifying your receipt. Thank you! - Hope Haven Orphanage`;
        await sendSMS({ to: contactDetails, message: smsMsg });
      } catch (smsErr) {
        console.warn('Could not send donation SMS:', smsErr.message);
      }
    }

    res.status(201).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
});

// GET /api/public/booked-meals
router.get('/booked-meals', async (req, res) => {
  try {
    const bookings = await MealDonation.find(
      { status: { $ne: 'cancelled' } },
      'mealDate mealType quantity occasion menuPackage status'
    ).populate('donorID', 'name');

    const activeChildCount = await Child.countDocuments({ status: 'active' });

    res.status(200).json({
      status: 'success',
      data: {
        bookings: bookings.map(b => ({
          _id: b._id,
          mealDate: b.mealDate,
          mealType: b.mealType,
          quantity: b.quantity,
          occasion: b.occasion,
          menuPackage: b.menuPackage,
          donorName: b.donorID ? b.donorID.name : 'Generous Donor',
          status: b.status
        })),
        activeChildCount: activeChildCount || 0
      }
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// POST /api/public/book-meal
router.post('/book-meal', async (req, res) => {
  try {
    const { 
      name, email, contactDetails, mealDate, mealType, quantity, occasion, 
      menuPackage, dietaryNotes, advanceAmount, totalAmount, paymentMethod, proof 
    } = req.body;

    if (!name || !email || !mealDate || !mealType || !quantity) {
      return res.status(400).json({ status: 'fail', message: 'Missing required meal fields.' });
    }

    if (!advanceAmount || Number(advanceAmount) <= 0) {
      return res.status(400).json({ status: 'fail', message: 'An advance payment is required to book a meal slot.' });
    }

    const payMethod = paymentMethod || 'bank_transfer';
    if (payMethod === 'bank_transfer' && !proof) {
      return res.status(400).json({ status: 'fail', message: 'Please upload a bank deposit/transfer slip as proof of advance payment.' });
    }

    // Check for double booking
    const targetDate = new Date(mealDate);
    const dateStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const dateEnd = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 23, 59, 59, 999);

    const existingBooking = await MealDonation.findOne({
      mealDate: { $gte: dateStart, $lte: dateEnd },
      mealType,
      status: { $ne: 'cancelled' }
    });

    if (existingBooking) {
      return res.status(400).json({ status: 'fail', message: `The ${mealType} slot for this date is already booked.` });
    }

    // Find or create donor profile
    let donor = await Donor.findOne({ email: email.toLowerCase() });
    if (!donor) {
      donor = await Donor.create({
        donorID: generateID('DON'),
        name,
        email: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        type: 'individual',
        preference: 'meal',
        totalDonated: 0,
      });
    } else if (contactDetails && contactDetails !== donor.contactDetails) {
      donor.contactDetails = contactDetails;
      await donor.save();
    }

    const isOnline = payMethod === 'online';
    const receiptRef = generateID('REC');

    // Create Meal Donation record
    const donation = await MealDonation.create({
      donationID: generateID('MEL'),
      donorID: donor._id,
      mealDate: new Date(mealDate),
      mealType,
      quantity: Number(quantity),
      status: isOnline ? 'received' : 'pending',
      occasion,
      menuPackage: menuPackage || 'standard',
      dietaryNotes,
      advanceAmount: Number(advanceAmount),
      totalAmount: Number(totalAmount || advanceAmount),
      advancePaymentMethod: payMethod,
      advanceStatus: isOnline ? 'received' : 'pending',
      receiptRef,
      proofOfPayment: proof || undefined,
      notes: occasion 
        ? `Sponsorship for occasion: ${occasion}. Advance: LKR ${Number(advanceAmount).toLocaleString()} (${payMethod}).` 
        : `Booked via website meal portal. Advance: LKR ${Number(advanceAmount).toLocaleString()} (${payMethod}).`,
    });

    if (isOnline) {
      donor.totalDonated += Number(advanceAmount);
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: 'Meal Advance Donation',
          amount: Number(advanceAmount),
          paymentMethod: 'online',
          donor: name,
          refReceipt: donation.receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += Number(advanceAmount);
        await defaultAccount.save();
      }
    }

    // Send instant SMS confirmation to donor
    if (contactDetails && contactDetails !== 'N/A') {
      const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
      });
      const smsText = isOnline
        ? `CONFIRMATION: Dear ${name}, your ${mealType} booking for ${quantity} kids on ${mealDateFormatted} is confirmed! Refundable confirmation deposit of LKR ${Number(advanceAmount).toLocaleString()} received (Ref: ${donation.donationID}). Note: This deposit will be refunded to you when you arrive and donate the meal. Thank you! - Hope Haven`
        : `ACKNOWLEDGEMENT: Dear ${name}, we received your ${mealType} booking for ${mealDateFormatted} with refundable confirmation deposit of LKR ${Number(advanceAmount).toLocaleString()} (Ref: ${donation.donationID}). Note: This deposit will be refunded when you donate the meal. Thank you! - Hope Haven`;

      const smsResult = await sendSMS({ to: contactDetails, message: smsText });

      donation.smsSent = smsResult.success;
      donation.lastSmsSentAt = new Date();
      donation.smsLogs = [{
        sentAt: new Date(),
        type: 'booking_confirmation',
        phone: contactDetails,
        message: smsText,
        provider: smsResult.provider,
        status: smsResult.success ? 'success' : 'failed',
        messageId: smsResult.messageId || null,
      }];
      await donation.save();
    }

    res.status(201).json({ status: 'success', data: donation });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
});

// POST /api/public/contact
router.post('/contact', async (req, res) => {
  try {
    const { firstName, lastName, email, phone, message } = req.body;
    if (!firstName || !lastName || !email || !message) {
      return res.status(400).json({ status: 'fail', message: 'Missing required contact fields.' });
    }

    const newMessage = await Message.create({
      firstName,
      lastName,
      email,
      phone,
      message,
    });

    res.status(201).json({ status: 'success', data: newMessage });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
});

// GET /api/public/stock-needs (public, no auth)
router.get('/stock-needs', async (req, res) => {
  try {
    const items = await InventoryItem.find({ status: { $in: ['out-of-stock', 'low-stock'] } })
      .select('name category unit status')
      .sort({ status: 1, name: 1 });
    res.status(200).json({ status: 'success', data: items });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;
