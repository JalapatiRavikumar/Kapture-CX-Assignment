# High-Level Design (HLD) Document: Voice AI Collections Agent

## 1. Pipeline & Latency Budget

The system processes real-time audio streams from telephony networks into text, determines intent via LLM, and synthesizes audio responses. To ensure natural conversation, the end-to-end latency budget is capped at < 1.2 seconds.

### Component Flow
`Telephony (SIP/PSTN)` → `STT (Deepgram Nova-2)` → `LLM Orchestrator (GPT-4o)` → `TTS (Cartesia/ElevenLabs)` → `Telephony Output`

### Latency Budget
| Hop / Component | Estimated Latency |
| --- | --- |
| Telephony Network Overhead | ~200 ms |
| Speech-to-Text (Deepgram Streaming) | ~200 ms |
| LLM Time-to-First-Token (GPT-4o) | ~400 ms |
| Text-to-Speech First Byte (TTS) | ~300 ms |
| **Total Target Latency** | **< 1.1s - 1.2s** |

## 2. State Machine

The conversation is governed by a strict state machine to prevent premature debt disclosure.

- **STATE 0 (INIT):** Greeting & target party confirmation.
- **STATE 1 (AUTH_PENDING):** Requesting verification (PAN/DOB).
- **STATE 2 (AUTHENTICATED):** Verification successful. Debt is disclosed.
- **STATE 3 (NEGOTIATION):** Capturing user intent (Will Pay, Cannot Pay, Dispute).
- **STATE 4 (ACTION):** Firing tools based on intent.
- **STATE 5 (WRAP_UP / CALL_ENDED):** Logging disposition and hanging up.

> **CRITICAL RULE:** Transitions from `AUTH_PENDING` to `AUTHENTICATED` are strictly locked behind a successful `verify_customer` tool response. The LLM is instructed not to bypass this.

## 3. Intents & Entities Table

| Intent | Description | Extracted Entities |
| --- | --- | --- |
| `Confirm_Identity` | User provides verification details. | `Verification_Code` (String: 4 digits) |
| `Promise_To_Pay` | User agrees to pay. | `PTP_Date` (ISO-8601), `PTP_Amount` (Number) |
| `Already_Paid` | User claims payment is done. | `payment_method` (Optional string) |
| `Hardship_Claim` | User cannot pay due to issues. | `Hardship_Reason` (String) |
| `Dispute_Debt` | User denies the amount or loan. | None |
| `Request_DNC` | User demands no further calls. | None |
| `Wrong_Person` | Not the target customer. | None |

## 4. Tool / API Specifications

- **`verify_customer`**: Inputs: `account_id`, `verification_code`. Outputs: `{ verified: boolean }`.
- **`log_promise_to_pay`**: Inputs: `account_id`, `ptp_date`, `amount`. Outputs: `{ success: boolean, ptp_id: string }`.
- **`send_payment_link`**: Inputs: `account_id`, `channel` (SMS/WhatsApp). Outputs: `{ success: boolean }`.
- **`mark_disposition`**: Inputs: `account_id`, `status`, `notes`. Outputs: `{ success: boolean }`.
- **`escalate_to_agent`**: Inputs: `reason`. Outputs: `{ status: string }`.

## 5. Auth & Data Safety Protocols

- **Zero-Disclosure Rule:** System prompt strictly forbids mentioning "loan", "EMI", "amount", or "Kapture Finance debt" prior to `verified: true` status from the API.
- **Third-Party Answering:** If the target user is unavailable, the bot politely asks for a callback time and hangs up without leaving a message regarding debt.
- **Data Masking:** PII is masked in standard logs.

## 6. Compliance & Guardrails

- **Tone Guardrails:** Prompt forces a calm, respectful tone. The bot is instructed never to argue, threaten, or raise its voice, adhering strictly to RBI Fair Practices Code.
- **Calling Window:** Authorized calling restricted to 08:00 AM – 07:00 PM local time.
- **Hallucination Prevention:** Bot operates on zero-shot strict context. Temperature is set to 0.1.

## 7. Edge Cases Matrix

| Edge Case | Strategy | Outcome |
| --- | --- | --- |
| Abusive user | 1 polite warning | Soft hangup |
| Silent user / Voicemail | 2 re-prompts | Hangup with `NO_INPUT` disposition |
| Mid-call language switch | Detect language change | LLM replies in Hindi/Hinglish natively |
| Wrong Number | Log WRONG_PERSON | Terminate politely |
| Already Paid | Acknowledge & record note | Log ALREADY_PAID, advise 24-48 hr processing |

## 8. Observability Metrics

- **Containment Rate:** Percentage of calls ending without human agent escalation.
- **PTP Rate:** Percentage of valid authenticated calls resulting in `PTP_AGREED`.
- **First Call Resolution (FCR):** Percentage of calls ending with a defined disposition.
- **Auth Drop-off Rate:** Percentage of users who hang up during the verification stage.
- **Average Latency:** Turnaround time per API call and TTS generation time.

---

## Architecture Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Telephony as Telephony / SIP
    participant Vapi as Vapi Engine
    participant STT as Deepgram STT
    participant LLM as GPT-4o (Orchestrator)
    participant Server as Mock Webhook API
    participant TTS as ElevenLabs TTS

    Customer->>Telephony: Answers Call
    Telephony->>Vapi: Stream Audio
    Vapi->>STT: Real-time Audio Stream
    STT-->>Vapi: Transcribed Text Stream

    rect rgb(240, 240, 240)
        note over Vapi, LLM: Auth Phase (No Debt Disclosed)
        Vapi->>LLM: Send Conversation State + Transcript
        LLM-->>Vapi: Request Verification ("Provide last 4 digits of PAN")
        Vapi->>TTS: Synthesize Speech
        TTS-->>Customer: Play Audio
        Customer->>Vapi: Speaks ("1-2-3-4")
        Vapi->>LLM: Transcript ("1234")
        LLM->>Server: Tool Call: verify_customer(account_id, "1234")
        Server-->>LLM: Response: { verified: true, customer_name: "Rahul Sharma" }
    end

    rect rgb(220, 245, 220)
        note over Vapi, LLM: Collections Phase
        LLM-->>Vapi: Disclose Debt & Ask PTP
        Vapi->>TTS: Audio Output ("₹8,499 overdue by 12 days...")
        TTS-->>Customer: Play Audio
        Customer->>Vapi: "I will pay this Friday."
        LLM->>Server: Tool Call: log_promise_to_pay(date: "2026-08-14", amount: 8499)
        Server-->>LLM: Response: { status: "SUCCESS" }
        LLM->>Server: Tool Call: send_payment_link(channel: "SMS")
        Server-->>LLM: Response: { link_sent: true }
    end

    LLM-->>Vapi: Final Polite Goodbye
    Vapi->>Customer: End Call
```
