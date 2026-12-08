/* [VIVA] Public Website Routes (/api/public/* - No login required)
 * - Cash donations: POST /create-checkout-session (Stripe), /confirm-checkout-session, /donate-cash (bank slip).
 * - Meal bookings (Bring Your Own Meal): POST /create-meal-checkout-session (Stripe), /book-meal (bank slip).
 * - Public info: GET /booked-meals, GET /stock-needs, POST /contact.
 */
const express = require('express');
const { Donation, CashDonation, MealDonation } = require('../models/Donation');
const Donor = require('../models/Donor');
const Message = require('../models/Message');
const BankAccount = require('../models/BankAccount');
const Income = require('../models/Income');
const Child = require('../models/Child');
const InventoryItem = require('../models/InventoryItem');
const { generateDonorID } = require('../controllers/donorController');
const {
  ORPHANAGE_NAME,
  sendSMS,
  buildMealSmsText,
  buildCashDonationSmsText,
  buildBankSlipPendingSmsText,
} = require('../services/smsService');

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
            donorID: await generateDonorID(),
            name,
            email: email.toLowerCase(),
            contactDetails: contactDetails || 'N/A',
            type: 'individual',
            preference: 'cash',
            totalDonated: 0,
          });
        } else if (contactDetails && contactDetails !== 'N/A' && contactDetails !== donor.contactDetails) {
          donor.contactDetails = contactDetails;
          await donor.save();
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

        if (contactDetails && contactDetails !== 'N/A') {
          try {
            const smsMsg = buildCashDonationSmsText({
              donorName: name,
              amount: Number(amount),
              donationId: donation.donationID,
            });
            await sendSMS({ to: contactDetails, message: smsMsg });
          } catch (smsErr) {
            console.warn('Could not send mock cash donation SMS:', smsErr.message);
          }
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
              description: `General Expenses Fund Donation - ${ORPHANAGE_NAME}`,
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

// Helper to build meal booking confirmation / receipt SMS
const buildMealBookingConfirmationSms = ({
  name,
  mealType,
  quantity,
  mealDateFormatted,
  amount,
  donationId,
  isBringYourOwn,
  isOnline,
}) => {
  if (isBringYourOwn) {
    return isOnline
      ? `CONFIRMATION: Dear ${name}, your Bring Your Own ${mealType} booking for ${quantity} kids on ${mealDateFormatted} is confirmed! Refundable confirmation deposit of LKR ${Number(amount).toLocaleString()} received (Ref: ${donationId}). Note: This deposit is 100% refunded when you arrive and donate the meal. Thank you! - ${ORPHANAGE_NAME}`
      : `RECEIPT RECEIVED: Dear ${name}, we received your bank transfer slip for your Bring Your Own ${mealType} booking on ${mealDateFormatted} (Ref: ${donationId}). We are checking your receipt and will inform you later once verified. Thank you! - ${ORPHANAGE_NAME}`;
  }
  return isOnline
    ? `CONFIRMATION: Dear ${name}, your ${mealType} meal sponsorship for ${quantity} kids on ${mealDateFormatted} is confirmed! Full payment of LKR ${Number(amount).toLocaleString()} received (Ref: ${donationId}). Thank you for supporting our children! - ${ORPHANAGE_NAME}`
    : `RECEIPT RECEIVED: Dear ${name}, we received your bank transfer slip for your ${mealType} meal sponsorship on ${mealDateFormatted} (Ref: ${donationId}). We are checking your receipt and will inform you later once verified. Thank you! - ${ORPHANAGE_NAME}`;
};

// POST /api/public/create-meal-checkout-session
router.post('/create-meal-checkout-session', async (req, res) => {
  try {
    const {
      name, email, contactDetails, mealDate, mealType, quantity, occasion,
      menuPackage, dietaryNotes, mealDonationType, donorCooksMenu, estimatedCost, advanceAmount, totalAmount
    } = req.body;

    const isBringYourOwn = mealDonationType === 'bringyourown';
    const payAmount = isBringYourOwn ? Number(advanceAmount) : Number(totalAmount || estimatedCost || advanceAmount);

    if (!name || !email || !mealDate || !mealType || !quantity || !payAmount || payAmount <= 0) {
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
          donorID: await generateDonorID(),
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
        mealDonationType: isBringYourOwn ? 'bringyourown' : 'sponsor',
        menuPackage: menuPackage || 'standard',
        donorCooksMenu: isBringYourOwn ? (donorCooksMenu || '') : '',
        estimatedCost: isBringYourOwn ? 0 : payAmount,
        dietaryNotes,
        advanceAmount: isBringYourOwn ? payAmount : 0,
        totalAmount: payAmount,
        advancePaymentMethod: 'online',
        advanceStatus: 'received',
        receiptRef,
        notes: isBringYourOwn
          ? `Bring Your Own Meal (${mealType}) with refundable deposit paid online. Occasion: ${occasion || 'N/A'}`
          : `Center-Prepared Meal Sponsorship (${mealType}) paid in full online. Occasion: ${occasion || 'N/A'}`,
      });

      donor.totalDonated += payAmount;
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: isBringYourOwn ? 'Meal Advance Donation' : 'Meal Sponsorship',
          amount: payAmount,
          paymentMethod: 'online',
          donor: name,
          refReceipt: receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += payAmount;
        await defaultAccount.save();
      }

      if (contactDetails && contactDetails !== 'N/A') {
        try {
          const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
          });
          const smsText = buildMealBookingConfirmationSms({
            name,
            mealType,
            quantity,
            mealDateFormatted,
            amount: payAmount,
            donationId: donation.donationID,
            isBringYourOwn,
            isOnline: true,
          });
          await sendSMS({ to: contactDetails, message: smsText });
        } catch (smsErr) {
          console.warn('Could not send meal advance SMS:', smsErr.message);
        }
      }

      return res.status(200).json({ 
        status: 'success', 
        url: `${baseUrl}/?status=meal_success&amount=${payAmount}&mealDate=${mealDate}&mealType=${mealType}&mealDonationType=${isBringYourOwn ? 'bringyourown' : 'sponsor'}` 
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
              name: isBringYourOwn
                ? `Refundable Confirmation Deposit (${mealType.toUpperCase()})`
                : `Meal Sponsorship - Center Prepared (${mealType.toUpperCase()})`,
              description: isBringYourOwn
                ? `100% Refundable confirmation deposit for ${quantity} kids on ${mealDate}. Refunded on arrival.`
                : `Full estimated meal sponsorship for ${quantity} kids on ${mealDate}. Prepared by orphanage kitchen.`,
            },
            unit_amount: Math.round(payAmount * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      customer_email: email.toLowerCase(),
      metadata: {
        type: 'meal',
        mealDonationType: isBringYourOwn ? 'bringyourown' : 'sponsor',
        donorCooksMenu: isBringYourOwn ? (donorCooksMenu || '') : '',
        donorName: name,
        donorEmail: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        mealDate,
        mealType,
        quantity: String(quantity),
        occasion: occasion || '',
        menuPackage: menuPackage || 'standard',
        dietaryNotes: dietaryNotes || '',
        estimatedCost: String(isBringYourOwn ? 0 : payAmount),
        advanceAmount: String(isBringYourOwn ? payAmount : 0),
        totalAmount: String(payAmount),
      },
      success_url: `${baseUrl}/?status=meal_success&amount=${payAmount}&mealDate=${mealDate}&mealType=${mealType}&mealDonationType=${isBringYourOwn ? 'bringyourown' : 'sponsor'}&session_id={CHECKOUT_SESSION_ID}`,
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
        donorID: await generateDonorID(),
        name,
        email: email.toLowerCase(),
        contactDetails,
        type: 'individual',
        preference: session.metadata.type === 'meal' ? 'meal' : 'cash',
        totalDonated: 0,
      });
    } else if (contactDetails && contactDetails !== 'N/A' && contactDetails !== donor.contactDetails) {
      donor.contactDetails = contactDetails;
      await donor.save();
    }

    if (session.metadata.type === 'meal') {
      const mealDate = new Date(session.metadata.mealDate);
      const mealType = session.metadata.mealType;
      const quantity = Number(session.metadata.quantity) || 50;
      const occasion = session.metadata.occasion || '';
      const menuPackage = session.metadata.menuPackage || 'standard';
      const dietaryNotes = session.metadata.dietaryNotes || '';
      const mealDonationType = session.metadata.mealDonationType || 'bringyourown';
      const isBringYourOwn = mealDonationType === 'bringyourown';
      const donorCooksMenu = session.metadata.donorCooksMenu || '';
      const advanceAmount = isBringYourOwn ? amount : 0;
      const estimatedCost = isBringYourOwn ? 0 : amount;
      const totalAmount = amount;

      const donation = await MealDonation.create({
        donationID: generateID('MEL'),
        donorID: donor._id,
        mealDate,
        mealType,
        quantity,
        status: 'received',
        occasion,
        mealDonationType,
        menuPackage,
        donorCooksMenu: isBringYourOwn ? donorCooksMenu : '',
        estimatedCost,
        dietaryNotes,
        advanceAmount,
        totalAmount,
        advancePaymentMethod: 'online',
        advanceStatus: 'received',
        receiptRef: sessionId,
        notes: isBringYourOwn
          ? (occasion ? `Bring Your Own Meal for occasion: ${occasion}. Deposit paid online via Stripe.` : 'Bring Your Own Meal booked via online Stripe checkout.')
          : (occasion ? `Center-Prepared Meal Sponsorship for occasion: ${occasion}. Full payment via Stripe.` : 'Center-Prepared Meal Sponsorship paid via online Stripe checkout.'),
      });

      donor.totalDonated += amount;
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: isBringYourOwn ? 'Meal Advance Donation' : 'Meal Sponsorship',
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
          const smsText = buildMealBookingConfirmationSms({
            name,
            mealType,
            quantity,
            mealDateFormatted,
            amount,
            donationId: donation.donationID,
            isBringYourOwn,
            isOnline: true,
          });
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
      const existingDonation = await Donation.findOne({ receiptRef: session.id });
      if (existingDonation) {
        return res.json({ received: true });
      }

      const amount = session.amount_total / 100;
      const email = session.customer_email || session.metadata.donorEmail;
      const name = session.metadata.donorName || 'Anonymous Donor';
      const contactDetails = session.metadata.contactDetails || 'N/A';

      // Find or create donor profile
      let donor = await Donor.findOne({ email: email.toLowerCase() });
      if (!donor) {
        donor = await Donor.create({
          donorID: await generateDonorID(),
          name,
          email: email.toLowerCase(),
          contactDetails,
          type: 'individual',
          preference: session.metadata.type === 'meal' ? 'meal' : 'cash',
          totalDonated: 0,
        });
      } else if (contactDetails && contactDetails !== 'N/A' && contactDetails !== donor.contactDetails) {
        donor.contactDetails = contactDetails;
        await donor.save();
      }

      if (session.metadata.type === 'meal') {
        const mealDate = new Date(session.metadata.mealDate);
        const mealType = session.metadata.mealType;
        const quantity = Number(session.metadata.quantity) || 50;
        const occasion = session.metadata.occasion || '';
        const menuPackage = session.metadata.menuPackage || 'standard';
        const dietaryNotes = session.metadata.dietaryNotes || '';
        const mealDonationType = session.metadata.mealDonationType || 'bringyourown';
        const isBringYourOwn = mealDonationType === 'bringyourown';
        const donorCooksMenu = session.metadata.donorCooksMenu || '';
        const advanceAmount = isBringYourOwn ? amount : 0;
        const estimatedCost = isBringYourOwn ? 0 : amount;
        const totalAmount = amount;

        const donation = await MealDonation.create({
          donationID: generateID('MEL'),
          donorID: donor._id,
          mealDate,
          mealType,
          quantity,
          status: 'received',
          occasion,
          mealDonationType,
          menuPackage,
          donorCooksMenu: isBringYourOwn ? donorCooksMenu : '',
          estimatedCost,
          dietaryNotes,
          advanceAmount,
          totalAmount,
          advancePaymentMethod: 'online',
          advanceStatus: 'received',
          receiptRef: session.id,
          notes: isBringYourOwn
            ? (occasion ? `Bring Your Own Meal for occasion: ${occasion}. Deposit paid via Stripe webhook.` : 'Bring Your Own Meal booked via Stripe webhook.')
            : (occasion ? `Center-Prepared Meal Sponsorship for occasion: ${occasion}. Full payment via Stripe webhook.` : 'Center-Prepared Meal Sponsorship paid via Stripe webhook.'),
        });

        donor.totalDonated += amount;
        await donor.save();

        const defaultAccount = await BankAccount.findOne();
        if (defaultAccount) {
          await Income.create({
            category: isBringYourOwn ? 'Meal Advance Donation' : 'Meal Sponsorship',
            amount,
            paymentMethod: 'online',
            donor: name,
            refReceipt: donation.receiptRef,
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
            const smsText = buildMealBookingConfirmationSms({
              name,
              mealType,
              quantity,
              mealDateFormatted,
              amount,
              donationId: donation.donationID,
              isBringYourOwn,
              isOnline: true,
            });
            await sendSMS({ to: contactDetails, message: smsText });
          } catch (smsErr) {
            console.warn('Could not send Stripe webhook meal SMS:', smsErr.message);
          }
        }

        console.log(`Successfully processed Stripe meal booking: LKR ${amount} from ${name}`);
        return res.json({ received: true });
      }

      // Create Cash Donation record
      const donation = await CashDonation.create({
        donationID: generateID('CSH'),
        donorID: donor._id,
        amount,
        paymentMethod: 'online',
        status: 'received',
        receiptRef: session.id,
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

      if (contactDetails && contactDetails !== 'N/A') {
        try {
          const smsMsg = buildCashDonationSmsText({
            donorName: name,
            amount,
            donationId: donation.donationID,
          });
          await sendSMS({ to: contactDetails, message: smsMsg });
        } catch (smsErr) {
          console.warn('Could not send Stripe webhook cash donation SMS:', smsErr.message);
        }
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
        donorID: await generateDonorID(),
        name,
        email: email.toLowerCase(),
        contactDetails: contactDetails || 'N/A',
        type: type || 'individual',
        preference: 'cash',
        totalDonated: 0,
      });
    } else if (contactDetails && contactDetails !== 'N/A' && contactDetails !== donor.contactDetails) {
      donor.contactDetails = contactDetails;
      await donor.save();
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
          : buildBankSlipPendingSmsText({ donorName: name, amount: Number(amount), donationId: donation.donationID });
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
      menuPackage, dietaryNotes, mealDonationType, donorCooksMenu, estimatedCost,
      advanceAmount, totalAmount, paymentMethod, proof 
    } = req.body;

    if (!name || !email || !mealDate || !mealType || !quantity) {
      return res.status(400).json({ status: 'fail', message: 'Missing required meal fields.' });
    }

    const isBringYourOwn = mealDonationType === 'bringyourown';
    const payAmount = isBringYourOwn
      ? Number(advanceAmount)
      : Number(totalAmount || estimatedCost || advanceAmount);

    if (!payAmount || payAmount <= 0) {
      return res.status(400).json({
        status: 'fail',
        message: isBringYourOwn
          ? 'A refundable confirmation deposit is required to book a Bring Your Own Meal slot.'
          : 'Full estimated meal payment is required to reserve a Sponsor a Meal slot.'
      });
    }

    const payMethod = paymentMethod || 'bank_transfer';
    if (payMethod === 'bank_transfer' && !proof) {
      return res.status(400).json({ status: 'fail', message: 'Please upload a bank deposit/transfer slip as proof of payment.' });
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
        donorID: await generateDonorID(),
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
      mealDonationType: isBringYourOwn ? 'bringyourown' : 'sponsor',
      menuPackage: menuPackage || 'standard',
      donorCooksMenu: isBringYourOwn ? (donorCooksMenu || '') : '',
      estimatedCost: isBringYourOwn ? 0 : payAmount,
      dietaryNotes,
      advanceAmount: isBringYourOwn ? payAmount : 0,
      totalAmount: payAmount,
      advancePaymentMethod: payMethod,
      advanceStatus: isOnline ? 'received' : 'pending',
      receiptRef,
      proofOfPayment: proof || undefined,
      notes: isBringYourOwn
        ? (occasion
            ? `Bring Your Own Meal for occasion: ${occasion}. Refundable deposit: LKR ${payAmount.toLocaleString()} (${payMethod}).`
            : `Bring Your Own Meal booked via website. Refundable deposit: LKR ${payAmount.toLocaleString()} (${payMethod}).`)
        : (occasion
            ? `Center-Prepared Meal Sponsorship for occasion: ${occasion}. Full payment: LKR ${payAmount.toLocaleString()} (${payMethod}).`
            : `Center-Prepared Meal Sponsorship booked via website. Full payment: LKR ${payAmount.toLocaleString()} (${payMethod}).`),
    });

    if (isOnline) {
      donor.totalDonated += payAmount;
      await donor.save();

      const defaultAccount = await BankAccount.findOne();
      if (defaultAccount) {
        await Income.create({
          category: isBringYourOwn ? 'Meal Advance Donation' : 'Meal Sponsorship',
          amount: payAmount,
          paymentMethod: 'online',
          donor: name,
          refReceipt: donation.receiptRef,
          bankAccount: defaultAccount._id,
        });

        defaultAccount.balance += payAmount;
        await defaultAccount.save();
      }
    }

    // Send instant SMS confirmation to donor
    if (contactDetails && contactDetails !== 'N/A') {
      const mealDateFormatted = new Date(donation.mealDate).toLocaleDateString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
      });
      const smsText = buildMealBookingConfirmationSms({
        name,
        mealType,
        quantity,
        mealDateFormatted,
        amount: payAmount,
        donationId: donation.donationID,
        isBringYourOwn,
        isOnline,
      });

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
