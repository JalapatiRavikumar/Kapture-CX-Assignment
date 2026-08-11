const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

// In-memory store for demo purposes
let callLogs = [];
let nextCallId = 1;

// Demo seed data — simulates a completed happy-path call
const SEED_DATA = [
  { action: 'verify_customer',    details: { verified: true,  message: 'Identity verified successfully.' } },
  { action: 'log_promise_to_pay', details: { success: true,  ptp_id: 'PTP-4821', confirmed_date: '2026-08-14', amount: 8499 } },
  { action: 'send_payment_link',  details: { success: true,  message: 'Payment link sent successfully via SMS to registered mobile number.' } },
  { action: 'mark_disposition',   details: { success: true,  disposition_logged: 'PTP_AGREED', timestamp: new Date().toISOString() } },
];

function seedLogs() {
  const base = new Date(Date.now() - 5 * 60 * 1000); // 5 min ago
  SEED_DATA.forEach((entry, i) => {
    callLogs.push({
      id: nextCallId++,
      timestamp: new Date(base.getTime() + i * 30000).toISOString(),
      action: entry.action,
      details: entry.details,
    });
  });
}

// Pre-populate on server start so dashboard is never empty
seedLogs();

// GET all call logs for the dashboard
app.get('/api/calls', (req, res) => {
  res.json(callLogs);
});

// POST /api/seed — inject a fresh demo call sequence
app.post('/api/seed', (req, res) => {
  seedLogs();
  res.json({ success: true, message: `Seeded ${SEED_DATA.length} demo entries. Total logs: ${callLogs.length}` });
});

// DELETE /api/reset — clear all logs
app.delete('/api/reset', (req, res) => {
  callLogs = [];
  nextCallId = 1;
  res.json({ success: true, message: 'All logs cleared.' });
});

// Main Webhook Endpoint for Vapi
app.post('/webhook', (req, res) => {
  const { message } = req.body;

  // Handle Tool Calls from Vapi
  if (message && message.type === 'tool-calls') {
    const toolCall = message.toolCalls[0];
    const { name, arguments: args } = toolCall.function;
    const callId = toolCall.id;

    console.log(`\n[Tool Call Received]: ${name}`);
    console.log('Arguments:', args);

    let result = {};

    switch (name) {
      case 'verify_customer':
        // Mock verification check (e.g., last 4 digits = '1234' or '1995')
        if (args.verification_code === '1234' || args.verification_code === '1995') {
          result = { verified: true, message: "Identity verified successfully." };
          console.log('  -> Customer Verified');
        } else {
          result = { verified: false, message: "Verification failed. Incorrect code." };
          console.log('  -> Verification Failed');
        }
        break;

      case 'log_promise_to_pay':
        result = {
          success: true,
          ptp_id: `PTP-${Math.floor(1000 + Math.random() * 9000)}`,
          confirmed_date: args.ptp_date,
          amount: args.amount
        };
        console.log(`  -> Logged PTP for ${args.amount} on ${args.ptp_date}`);
        break;

      case 'send_payment_link':
        result = {
          success: true,
          message: `Payment link sent successfully via ${args.channel} to registered mobile number.`
        };
        console.log(`  -> Sent payment link via ${args.channel}`);
        break;

      case 'mark_disposition':
        result = {
          success: true,
          disposition_logged: args.status,
          timestamp: new Date().toISOString()
        };
        console.log(`  -> Logged disposition: ${args.status}`);
        break;
        
      case 'escalate_to_agent':
        result = {
          success: true,
          handoff_ready: true,
          reason: args.reason
        };
        console.log(`  -> Escalated to agent: ${args.reason}`);
        break;

      default:
        result = { success: false, message: "Unknown function call" };
    }

    // Save to our in-memory store for the dashboard
    callLogs.push({
      id: nextCallId++,
      timestamp: new Date().toISOString(),
      action: name,
      details: result
    });

    // Return format required by Vapi Tool Call response
    return res.status(200).json({
      results: [
        {
          toolCallId: callId,
          result: JSON.stringify(result)
        }
      ]
    });
  }

  // Fallback response for other Vapi event notifications
  return res.status(200).json({ status: "acknowledged" });
});

const net = require('net');

function findFreePort(startPort) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(startPort, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', () => resolve(findFreePort(startPort + 1)));
  });
}

findFreePort(process.env.PORT || 3000).then((PORT) => {
  app.listen(PORT, () => {
    console.log(`\n✅ Kapture Mock Collections Webhook Server running on port ${PORT}`);
    console.log(`   Webhook URL : http://localhost:${PORT}/webhook`);
    console.log(`   Dashboard API: http://localhost:${PORT}/api/calls\n`);
    if (PORT !== 3000) {
      console.log(`⚠️  Port 3000 was busy — using port ${PORT} instead.`);
      console.log(`   Update vite.config.js proxy target to http://localhost:${PORT}`);
    }
  });
});
