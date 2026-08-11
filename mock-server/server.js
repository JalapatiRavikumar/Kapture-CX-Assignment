const express = require('express');
const app = express();
app.use(express.json());

// Main Webhook Endpoint for Vapi
app.post('/webhook', (req, res) => {
  const { message } = req.body;

  // Handle Tool Calls from Vapi
  if (message && message.type === 'tool-calls') {
    const toolCall = message.toolCalls[0];
    const { name, arguments: args } = toolCall.function;
    const callId = toolCall.id;

    console.log(`[Tool Call Received]: ${name}`, args);

    let result = {};

    switch (name) {
      case 'verify_customer':
        // Mock verification check (e.g., last 4 digits = '1234' or '1995')
        if (args.verification_code === '1234' || args.verification_code === '1995') {
          result = { verified: true, message: "Identity verified successfully." };
        } else {
          result = { verified: false, message: "Verification failed. Incorrect code." };
        }
        break;

      case 'log_promise_to_pay':
        result = {
          success: true,
          ptp_id: `PTP-${Math.floor(1000 + Math.random() * 9000)}`,
          confirmed_date: args.ptp_date,
          amount: args.amount
        };
        break;

      case 'send_payment_link':
        result = {
          success: true,
          message: `Payment link sent successfully via ${args.channel} to registered mobile number.`
        };
        break;

      case 'mark_disposition':
        result = {
          success: true,
          disposition_logged: args.status,
          timestamp: new Date().toISOString()
        };
        break;

      default:
        result = { success: false, message: "Unknown function call" };
    }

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Kapture Mock Collections Webhook Server running on port ${PORT}`);
});
