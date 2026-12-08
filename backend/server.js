/* [VIVA] Backend Entry Point (server.js)
 * - Loads .env variables, connects to MongoDB, starts daily 8:00 AM SMS reminder cron.
 * - To add a new API module, mount its router under app.use('/api/your-route', yourRoutes) below.
 * - To change the server port, update PORT in backend/.env (default 5000).
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const staffRoutes = require('./routes/staffRoutes');
const childRoutes = require('./routes/childRoutes');
const donationRoutes = require('./routes/donationRoutes');
const publicRoutes = require('./routes/publicRoutes');
const financialRoutes = require('./routes/financialRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const stockMovementRoutes = require('./routes/stockMovementRoutes');
const messageRoutes = require('./routes/messageRoutes');
const donorRoutes = require('./routes/donorRoutes');

const { initReminderScheduler } = require('./services/reminderScheduler');

const app = express();
app.use(cors());
app.use(express.json({ 
  limit: '50mb',
  verify: (req, res, buf) => {
    if (req.originalUrl && req.originalUrl.startsWith('/api/public/stripe-webhook')) {
      req.rawBody = buf;
    }
  }
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

connectDB().then(() => {
  initReminderScheduler();
}).catch(() => {
  initReminderScheduler();
});

app.use('/api/auth', authRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/children', childRoutes);
app.use('/api/donations', donationRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/finances', financialRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/stock-movements', stockMovementRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/donors', donorRoutes);


// Centralized error handler — catches anything thrown that wasn't already
// caught and turned into a res.status().json() inside a controller.
app.use((err, req, res, next) => {
  res.status(err.statusCode || 500).json({ status: 'error', message: err.message });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`OMS server running on port ${PORT}`));
