import { useState, useEffect, useRef, useCallback } from 'react';
import './App.css';

// ── Constants ──────────────────────────────────────────────────────────────
const LATENCY_DATA = [
  { label: 'Telephony (SIP/PSTN)', ms: '~100ms', pct: 8 },
  { label: 'STT (Deepgram Nova-2)', ms: '~200ms', pct: 17 },
  { label: 'LLM (GPT-4o TTFB)',    ms: '~400ms', pct: 33 },
  { label: 'TTS (ElevenLabs)',      ms: '~300ms', pct: 25 },
  { label: 'Network / Webhook',     ms: '~200ms', pct: 17 },
];

const STATES_META = [
  { id: 0, name: 'STATE 0: Greeting & Identity Ask',        icon: '💬' },
  { id: 1, name: 'STATE 1: Auth Verification (PAN/DOB)',    icon: '🔒' },
  { id: 2, name: 'STATE 2: Debt Disclosure & PTP Negotiation', icon: '💰' },
  { id: 3, name: 'STATE 3: Tool Execution & Dispatch',      icon: '⚙️' },
  { id: 4, name: 'STATE 4: Disposition & Wrap-up',          icon: '✅' },
];

const TOOLS_META = [
  { name: 'verify_customer',    icon: '🔐', color: '#6366f1', desc: 'Validates identity before any debt is disclosed. Checks last 4 digits of PAN or birth year.', params: ['account_id*', 'verification_code*'] },
  { name: 'log_promise_to_pay', icon: '📋', color: '#22c55e', desc: 'Records the agreed PTP commitment — date and amount — in the collections database.', params: ['account_id*', 'ptp_date*', 'amount*'] },
  { name: 'send_payment_link',  icon: '📲', color: '#a855f7', desc: "Dispatches an instant payment link via SMS or WhatsApp to the customer's registered number.", params: ['account_id*', 'channel*'] },
  { name: 'mark_disposition',   icon: '🏷️', color: '#f59e0b', desc: 'Logs the final call outcome (PTP_AGREED, ALREADY_PAID, DNC, WRONG_PERSON, etc.) with notes.', params: ['account_id*', 'status*', 'notes'] },
  { name: 'escalate_to_agent',  icon: '🧑‍💼', color: '#ef4444', desc: 'Hands off the call to a human collections agent when hardship or dispute is detected.', params: ['account_id*', 'reason*'] },
];

const INTENTS_META = [
  ['Confirm_Identity',  'verification_code (str)', 'verify_customer'],
  ['Promise_To_Pay',    'ptp_date, ptp_amount',    'log_promise_to_pay + send_payment_link'],
  ['Already_Paid',      'payment_date, mode',       'mark_disposition(ALREADY_PAID)'],
  ['Hardship_Claim',    'hardship_reason (str)',    'escalate_to_agent(HARDSHIP_REQUEST)'],
  ['Dispute_Debt',      'dispute_reason (str)',     'escalate_to_agent(DISPUTE)'],
  ['Request_DNC',       '—',                        'mark_disposition(DO_NOT_CALL)'],
  ['Wrong_Person',      '—',                        'mark_disposition(WRONG_PERSON)'],
];

// ── TTS Hook ───────────────────────────────────────────────────────────────
function useTTS() {
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const synth = useRef(window.speechSynthesis);
  const voiceRef = useRef(null);

  useEffect(() => {
    const load = () => {
      const voices = synth.current.getVoices();
      // Prefer a female English voice
      voiceRef.current =
        voices.find(v => v.name.toLowerCase().includes('female') && v.lang.startsWith('en')) ||
        voices.find(v => v.name.toLowerCase().includes('zira')) ||
        voices.find(v => v.name.toLowerCase().includes('google uk english female')) ||
        voices.find(v => v.lang === 'en-GB') ||
        voices.find(v => v.lang.startsWith('en')) ||
        voices[0] || null;
    };
    load();
    synth.current.onvoiceschanged = load;
  }, []);

  const speak = useCallback((text) => {
    if (!ttsEnabled || !synth.current) return Promise.resolve();
    synth.current.cancel();
    return new Promise((resolve) => {
      const utt = new SpeechSynthesisUtterance(text);
      if (voiceRef.current) utt.voice = voiceRef.current;
      utt.rate = 1.05;
      utt.pitch = 1.1;
      utt.volume = 1;
      utt.onstart = () => setSpeaking(true);
      utt.onend = () => { setSpeaking(false); resolve(); };
      utt.onerror = () => { setSpeaking(false); resolve(); };
      synth.current.speak(utt);
    });
  }, [ttsEnabled]);

  const stopSpeak = useCallback(() => {
    synth.current?.cancel();
    setSpeaking(false);
  }, []);

  return { ttsEnabled, setTtsEnabled, speak, stopSpeak, speaking };
}

// ── CRM Logs Hook ──────────────────────────────────────────────────────────
function useCrmLogs() {
  const [logs, setLogs] = useState([]);
  const [online, setOnline] = useState(false);

  const fetchLogs = useCallback(async () => {
    try {
      const r = await fetch('/api/calls');
      if (!r.ok) throw new Error();
      setLogs(await r.json());
      setOnline(true);
    } catch { setOnline(false); }
  }, []);

  useEffect(() => {
    fetchLogs();
    const id = setInterval(fetchLogs, 3000);
    return () => clearInterval(id);
  }, [fetchLogs]);

  return { logs, online };
}

// ── Dashboard Scenario Simulator ────────────────────────────────────────────
const SCENARIOS = [
  {
    label: '✅ Happy Path – Promise to Pay', tag: 'PTP', tagColor: '#4ade80',
    steps: [
      { from: 'maya',   text: 'Hello, this is Maya calling from Kapture Finance. Am I speaking with Mr. Rahul Sharma?' },
      { from: 'user',   text: 'Yes, this is Rahul.' },
      { from: 'maya',   text: 'Thank you, Rahul. For security, could you confirm the last 4 digits of your PAN or your year of birth?' },
      { from: 'user',   text: '1234' },
      { from: 'system', text: '🔧 verify_customer({ account_id: "ACC-88392", verification_code: "1234" }) → { verified: true }' },
      { from: 'maya',   text: 'Thank you! I\'m calling regarding your EMI of ₹8,499, overdue by 12 days. This may affect your credit score. Can you make the payment today or give us a date?' },
      { from: 'user',   text: 'I will pay this Friday.' },
      { from: 'system', text: '🔧 log_promise_to_pay({ ptp_date: "2026-08-14", amount: 8499 }) → PTP-9312' },
      { from: 'system', text: '🔧 send_payment_link({ channel: "SMS" }) → Link sent ✅' },
      { from: 'maya',   text: 'That\'s great! I\'ve logged your promise to pay ₹8,499 by Friday and sent a payment link. Thank you, have a great day!' },
      { from: 'system', text: '🔧 mark_disposition({ status: "PTP_AGREED" }) → ✅' },
    ],
  },
  {
    label: '🚫 Edge Case – Do Not Call', tag: 'DNC', tagColor: '#f87171',
    steps: [
      { from: 'maya',   text: 'Hello, this is Maya from Kapture Finance. Am I speaking with Rahul Sharma?' },
      { from: 'user',   text: 'Yes. Stop calling me! Put me on your do not call list RIGHT NOW.' },
      { from: 'maya',   text: 'Understood, Rahul. I sincerely apologize. I\'m registering your DNC request immediately.' },
      { from: 'system', text: '🔧 mark_disposition({ status: "DO_NOT_CALL" }) → ✅' },
      { from: 'maya',   text: 'Your request is registered. You will not receive further calls. Have a good day.' },
    ],
  },
  {
    label: '💳 Edge Case – Already Paid', tag: 'EDGE', tagColor: '#fbbf24',
    steps: [
      { from: 'maya',   text: 'Hello, this is Maya from Kapture Finance. Am I speaking with Rahul Sharma?' },
      { from: 'user',   text: 'Yes, speaking.' },
      { from: 'maya',   text: 'Thank you. Could you confirm the last 4 digits of your PAN or year of birth?' },
      { from: 'user',   text: '1995' },
      { from: 'system', text: '🔧 verify_customer({ verification_code: "1995" }) → { verified: true }' },
      { from: 'maya',   text: 'Thank you. I\'m calling about your overdue EMI of ₹8,499. We have it flagged as unpaid.' },
      { from: 'user',   text: 'I already paid yesterday via UPI!' },
      { from: 'maya',   text: 'Could you share the UPI reference so I can update our records?' },
      { from: 'user',   text: 'Around 3pm, ref 789-XYZ.' },
      { from: 'system', text: '🔧 mark_disposition({ status: "ALREADY_PAID", notes: "Paid UPI 789-XYZ ~3pm" }) → ✅' },
      { from: 'maya',   text: 'Thank you! Bank processing can take 24-48 hours to reflect. Appreciate your payment. Have a good day!' },
    ],
  },
];

function DashboardSimulator({ speak, ttsEnabled }) {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const chatRef = useRef(null);
  const timerRef = useRef(null);

  const scenario = SCENARIOS[scenarioIdx];
  const visibleSteps = scenario.steps.slice(0, stepIdx + 1);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [stepIdx]);

  const playNext = useCallback((idx, sc) => {
    if (idx >= sc.steps.length) { setPlaying(false); return; }
    setStepIdx(idx);
    const step = sc.steps[idx];
    if (step.from === 'maya' && ttsEnabled) speak(step.text);
    const delay = step.from === 'system' ? 600 : step.text.length * 28 + 800;
    timerRef.current = setTimeout(() => playNext(idx + 1, sc), Math.min(delay, 3500));
  }, [speak, ttsEnabled]);

  const handlePlay = (idx) => {
    clearTimeout(timerRef.current);
    setScenarioIdx(idx);
    setStepIdx(-1);
    setPlaying(true);
    setTimeout(() => playNext(0, SCENARIOS[idx]), 300);
  };

  const handleReset = () => {
    clearTimeout(timerRef.current);
    setStepIdx(-1);
    setPlaying(false);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>
      {/* Scenario buttons */}
      <div style={{ padding: 20, borderRight: '1px solid #1e293b' }}>
        <h3 style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Select Scenario</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {SCENARIOS.map((sc, i) => (
            <button key={i} onClick={() => handlePlay(i)} disabled={playing} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 10, border: '1px solid #1e293b', background: scenarioIdx === i ? 'rgba(99,102,241,0.1)' : 'rgba(255,255,255,0.02)', color: '#f1f5f9', fontSize: 12, fontWeight: 500, cursor: playing ? 'not-allowed' : 'pointer', textAlign: 'left', opacity: playing ? 0.5 : 1, width: '100%', transition: 'all 0.15s' }}>
              <span style={{ flex: 1 }}>{sc.label}</span>
              <span style={{ fontSize: 10, background: sc.tagColor + '20', color: sc.tagColor, border: `1px solid ${sc.tagColor}40`, padding: '2px 8px', borderRadius: 99, fontWeight: 700 }}>{sc.tag}</span>
            </button>
          ))}
        </div>
        <div style={{ marginTop: 14, padding: '10px 12px', background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)', borderRadius: 10 }}>
          <div style={{ fontSize: 10, color: '#64748b', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>State Progress</div>
          <div style={{ display: 'flex', gap: 4 }}>
            {[0,1,2,3,4].map(i => {
              const stateMap = { 0: 0, 1: 1, 2: 2, 4: 3, 5: 4 };
              const curState = stepIdx < 0 ? -1 : (stepIdx >= 4 ? (stepIdx >= 6 ? (stepIdx >= 9 ? 4 : 3) : 2) : (stepIdx >= 2 ? 1 : 0));
              return <div key={i} style={{ height: 4, flex: 1, borderRadius: 99, background: i <= curState ? '#6366f1' : '#1e293b', transition: 'background 0.3s' }}></div>;
            })}
          </div>
        </div>
        <button onClick={handleReset} style={{ marginTop: 10, width: '100%', padding: '8px', borderRadius: 8, border: '1px solid #1e293b', background: 'rgba(255,255,255,0.03)', color: '#64748b', fontSize: 12, cursor: 'pointer' }}>
          ↺ Reset
        </button>
      </div>

      {/* Chat replay */}
      <div ref={chatRef} style={{ height: 300, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 8, background: 'rgba(0,0,0,0.2)' }}>
        {stepIdx < 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#334155', fontSize: 12, textAlign: 'center' }}>
            Select a scenario above to replay
          </div>
        ) : visibleSteps.map((step, i) => (
          <div key={i} style={{
            maxWidth: '82%',
            alignSelf: step.from === 'user' ? 'flex-end' : step.from === 'system' ? 'center' : 'flex-start',
            background: step.from === 'maya' ? 'rgba(99,102,241,0.12)' : step.from === 'user' ? 'rgba(255,255,255,0.05)' : 'rgba(245,158,11,0.1)',
            border: `1px solid ${step.from === 'maya' ? 'rgba(99,102,241,0.2)' : step.from === 'system' ? 'rgba(245,158,11,0.15)' : '#1e293b'}`,
            borderRadius: 10, padding: step.from === 'system' ? '5px 12px' : '9px 12px',
            fontSize: step.from === 'system' ? 11 : 12,
            color: step.from === 'system' ? '#fbbf24' : '#f1f5f9',
            fontFamily: step.from === 'system' ? 'monospace' : 'inherit',
            animation: 'fadeInUp 0.2s ease',
          }}>
            {step.from !== 'system' && <div style={{ fontSize: 10, fontWeight: 700, color: step.from === 'maya' ? '#818cf8' : '#4ade80', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{step.from === 'maya' ? 'Maya (AI)' : 'Rahul'}</div>}
            {step.text}
          </div>
        ))}
      </div>
    </div>
  );
}

const INITIAL_LOGS = [
  { toolName: 'verify_customer', args: { account_id: 'ACC-88392', verification_code: '1234' }, result: { verified: true, customer_name: 'Rahul Sharma' }, ts: new Date().toLocaleTimeString() },
  { toolName: 'log_promise_to_pay', args: { account_id: 'ACC-88392', ptp_date: '2026-08-14', amount: 8499 }, result: { success: true, ptp_id: 'PTP-9312' }, ts: new Date().toLocaleTimeString() },
  { toolName: 'send_payment_link', args: { account_id: 'ACC-88392', channel: 'SMS' }, result: { success: true, message: 'Link sent' }, ts: new Date().toLocaleTimeString() },
  { toolName: 'mark_disposition', args: { account_id: 'ACC-88392', status: 'PTP_AGREED', notes: 'PTP by Friday' }, result: { success: true }, ts: new Date().toLocaleTimeString() },
];

// ── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab] = useState('simulator');
  const [isCallActive, setIsCallActive] = useState(false);
  const [isEnding, setIsEnding] = useState(false); // call is wrapping up (speech still playing)
  const [callSeconds, setCallSeconds] = useState(0);
  const [currentState, setCurrentState] = useState(0);
  const [transcript, setTranscript] = useState([]);
  const [webhookLogs, setWebhookLogs] = useState(INITIAL_LOGS);
  const [inputVal, setInputVal] = useState('');
  const [showComplianceBanner, setShowComplianceBanner] = useState(false);

  // Use a ref so processBotLogic always reads the latest state
  // without causing React Strict Mode double-execution of messages
  const stateRef = useRef(0);

  const transcriptRef = useRef(null);
  const webhookRef = useRef(null);
  const { ttsEnabled, setTtsEnabled, speak, stopSpeak, speaking } = useTTS();
  const crmLogs = webhookLogs.map(l => ({ action: l.toolName, details: l.args, result: l.result }));
  const crmOnline = true;

  // Keep stateRef in sync
  const goToState = (n) => { stateRef.current = n; setCurrentState(n); };

  // Timer
  useEffect(() => {
    let interval;
    if (isCallActive) interval = setInterval(() => setCallSeconds(s => s + 1), 1000);
    else setCallSeconds(0);
    return () => clearInterval(interval);
  }, [isCallActive]);

  // Auto-scroll
  useEffect(() => { if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight; }, [transcript]);
  useEffect(() => { if (webhookRef.current) webhookRef.current.scrollTop = webhookRef.current.scrollHeight; }, [webhookLogs]);

  const addMsg = useCallback((sender, text) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTranscript(prev => [...prev, { sender, text, timeStr }]);
    if (sender === 'agent') speak(text);
  }, [speak]);

  const logWebhook = useCallback((toolName, args, result) => {
    setWebhookLogs(prev => [...prev, { toolName, args, result, ts: new Date().toLocaleTimeString() }]);
  }, []);

  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const startCall = () => {
    setIsCallActive(true);
    setIsEnding(false);
    goToState(0);
    setTranscript([]);
    setWebhookLogs([]);
    setShowComplianceBanner(false);
    setTimeout(() => addMsg('agent', 'Hello, this is Maya calling from Kapture Finance. Am I speaking with Mr. Rahul Sharma?'), 800);
  };

  const endCall = (forceStopSpeech = false) => {
    setIsCallActive(false);
    setIsEnding(false);
    if (forceStopSpeech) stopSpeak();
  };

  // Speaks a final closing message, waits for it to fully finish, then ends the call.
  const speakFinalAndEnd = useCallback((msg) => {
    goToState(4);
    setIsEnding(true); // keep buttons visible but disabled while speech plays
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTranscript(prev => [...prev, { sender: 'agent', text: msg, timeStr }]);
    // speak() returns a Promise — wait for TTS to complete before ending
    speak(msg).then(() => {
      setTimeout(() => {
        setIsCallActive(false);
        setIsEnding(false);
      }, 600); // natural pause after speech ends
    });
  }, [speak, goToState]);

  const clearAll = () => {
    setTranscript([]);
    setWebhookLogs([]);
    setShowComplianceBanner(false);
    setIsEnding(false);
    goToState(0);
    stopSpeak();
  };

  const processBotLogic = useCallback((text) => {
    // Read from ref — avoids React Strict Mode double-invocation bug
    const cur = stateRef.current;
    const lower = text.toLowerCase();

    if (cur === 0) {
      if (lower.includes('yes') || lower.includes('haan') || lower.includes('speaking')) {
        setTimeout(() => {
          goToState(1);
          addMsg('agent', 'Thank you. For security purposes, could you please confirm the last 4 digits of your PAN card or your year of birth?');
        }, 1000);
      } else {
        setTimeout(() => addMsg('agent', 'I want to confirm I have reached the right person. Are you Mr. Rahul Sharma?'), 1000);
      }
    } else if (cur === 1) {
      if (lower.includes('1234') || lower.includes('1995')) {
        const code = lower.includes('1234') ? '1234' : '1995';
        logWebhook('verify_customer', { account_id: 'ACC-88392', verification_code: code }, { verified: true, customer_name: 'Rahul Sharma' });
        setTimeout(() => {
          goToState(2);
          setShowComplianceBanner(true);
          addMsg('agent', 'Thank you for verifying, Rahul. I am calling regarding your Kapture Finance personal loan. An EMI of ₹8,499 is currently overdue by 12 days. This may affect your credit score. Can you make the payment today or give us a date?');
        }, 800);
      } else if (lower.includes('9999')) {
        logWebhook('verify_customer', { account_id: 'ACC-88392', verification_code: '9999' }, { verified: false });
        setTimeout(() => addMsg('agent', "I'm sorry, that doesn't match our records. Please try your last 4 PAN digits or birth year."), 1000);
      } else {
        setTimeout(() => addMsg('agent', 'I need to verify your identity. Please share the last 4 digits of your PAN card or your birth year.'), 1000);
      }
    } else if (cur === 2) {
      if (lower.includes('friday') || lower.includes('tomorrow') || lower.includes('kal') || lower.includes('perso') || lower.includes('pay')) {
        // STATE 2 → 3 → 4: Log PTP, send link, then speak ONE combined closing message
        logWebhook('log_promise_to_pay', { account_id: 'ACC-88392', ptp_date: '2026-08-14', amount: 8499 }, { success: true, ptp_id: 'PTP-9312' });
        logWebhook('send_payment_link', { account_id: 'ACC-88392', channel: 'SMS' }, { success: true, message: 'Link sent' });
        logWebhook('mark_disposition', { account_id: 'ACC-88392', status: 'PTP_AGREED', notes: 'PTP by Friday' }, { success: true });
        setTimeout(() => {
          goToState(3);
          // Single combined message — ONE transcript entry, ONE TTS utterance, call ends after it finishes
          speakFinalAndEnd(
            "That\u2019s great, Rahul! I\u2019ve logged your promise to pay \u20b98,499 by Friday and a payment link has been sent to your registered number. Thank you for your time. Have a great day!"
          );
        }, 800);
      } else if (lower.includes('paid') || lower.includes('already') || lower.includes('upi')) {
        setTimeout(() => addMsg('agent', 'I understand. Could you share the approximate time and UPI reference if you have it handy so I can update our records?'), 1000);
      } else if (lower.includes('stop') || lower.includes('do not call') || lower.includes('dnc')) {
        logWebhook('mark_disposition', { account_id: 'ACC-88392', status: 'DO_NOT_CALL' }, { success: true });
        setTimeout(() => {
          speakFinalAndEnd('Understood. Your request has been registered. You will not receive any further calls from us. Have a good day.');
        }, 800);
      } else {
        setTimeout(() => addMsg('agent', "I understand, Rahul. We want to work with you on this. Even a partial payment today would help. Can you commit to a date?"), 1000);
      }
    }
  }, [addMsg, logWebhook, endCall, speakFinalAndEnd]);

  const handleSend = (e) => {
    if (e) e.preventDefault();
    if (!inputVal.trim() || !isCallActive) return;
    const text = inputVal.trim();
    addMsg('customer', text);
    setInputVal('');
    setTimeout(() => processBotLogic(text), 500);
  };

  const quickReply = (text) => {
    if (!isCallActive || isEnding) return;
    addMsg('customer', text);
    setTimeout(() => processBotLogic(text), 500);
  };

  // ── State badge helper ─────────────────────────────────────────────────
  const StateBadge = ({ stateId, name }) => {
    const isActive = currentState === stateId;
    const isDone = currentState > stateId;
    return (
      <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between font-medium transition-all duration-300 ${
        isActive ? 'bg-indigo-900/30 border-indigo-500/50 text-indigo-200 shadow-md shadow-indigo-900/20' :
        isDone   ? 'bg-emerald-950/20 border-emerald-900/50 text-emerald-500' :
                   'bg-slate-900/50 border-slate-800 text-slate-500'
      }`}>
        <span>{name}</span>
        <i className={`text-[10px] ${
          isActive ? 'fa-solid fa-circle-play text-indigo-400' :
          isDone   ? 'fa-solid fa-lock-open text-emerald-500' :
                     'fa-solid fa-lock text-slate-700'
        }`}></i>
      </div>
    );
  };

  // ── RENDER ─────────────────────────────────────────────────────────────
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#030712', color: '#f1f5f9', fontFamily: "'Inter', sans-serif" }}>

      {/* ── HEADER ── (logo + status pills only) */}
      <header style={{ background: '#0f172a', borderBottom: '1px solid #1e293b', padding: '10px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg, #6366f1, #a855f7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, boxShadow: '0 0 16px rgba(99,102,241,0.4)', flexShrink: 0 }}>
            <i className="fa-solid fa-headset"></i>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em' }}>Kapture Voice AI Agent</span>
              <span style={{ fontSize: 10, background: 'rgba(99,102,241,0.2)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)', padding: '2px 8px', borderRadius: 99, fontWeight: 600 }}>Maya v2.4</span>
            </div>
            <p style={{ fontSize: 11, color: '#64748b', marginTop: 1 }}>Outbound Collections & Compliance Orchestrator</p>
          </div>
        </div>

        {/* Status pills */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11 }}>
          {[
            { dot: '#34d399', label: 'Deepgram STT', sub: '~180ms' },
            { dot: '#818cf8', label: 'GPT-4o', sub: 'Active' },
            { dot: '#22d3ee', label: 'Mock Server', sub: 'PORT:3000', mono: true },
          ].map((p, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'rgba(255,255,255,0.04)', border: '1px solid #1e293b', borderRadius: 8, padding: '4px 10px' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: p.dot, display: 'inline-block', animation: 'pulse-opacity 2s infinite' }}></span>
              <span style={{ color: '#cbd5e1' }}>{p.label}</span>
              <span style={{ color: p.mono ? '#34d399' : '#64748b', fontFamily: p.mono ? 'monospace' : 'inherit' }}>| {p.sub}</span>
            </div>
          ))}
        </div>
      </header>

      {/* ── BODY: sidebar + content ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', padding: 16, gap: 16, background: '#030712' }}>

        {/* ── VERTICAL SIDEBAR NAV (Framed) ── */}
        <nav style={{ width: 220, background: '#0f172a', border: '1px solid #1e293b', borderRadius: 20, display: 'flex', flexDirection: 'column', padding: '20px 12px', gap: 6, flexShrink: 0, overflowY: 'auto', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.5)' }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.15em', padding: '0 10px 12px', marginBottom: 4 }}>Menu</div>
          {[
            { id: 'simulator', icon: 'fa-phone-flip', label: 'Live Call Simulator', color: '#6366f1', desc: 'Simulate a live collections call' },
            { id: 'tests',     icon: 'fa-vial',       label: 'Test Matrix',          color: '#f59e0b', desc: 'Compliance & edge-case tests' },
            { id: 'crm',       icon: 'fa-chart-line', label: 'CRM Logs',             color: '#22c55e', desc: 'Real-time webhook event log' },
            { id: 'arch',      icon: 'fa-sitemap',    label: 'Architecture',         color: '#a855f7', desc: 'Latency budget & tool schemas' },
            { id: 'dashboard', icon: 'fa-gauge-high', label: 'Dashboard',            color: '#38bdf8', desc: 'Analytics & scenario simulator' },
          ].map(t => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                title={t.desc}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 14px', borderRadius: 12,
                  border: isActive ? `1px solid ${t.color}50` : '1px solid transparent',
                  background: isActive ? `${t.color}25` : `${t.color}08`,
                  color: isActive ? '#f8fafc' : '#94a3b8',
                  fontSize: 13, fontWeight: isActive ? 700 : 500,
                  cursor: 'pointer', textAlign: 'left', transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  boxShadow: isActive ? `inset 4px 0 0 ${t.color}, 0 4px 20px ${t.color}20` : 'none',
                  position: 'relative',
                  overflow: 'hidden'
                }}
                onMouseEnter={e => { if (!isActive) { e.currentTarget.style.background = `${t.color}15`; e.currentTarget.style.color = '#e2e8f0'; } }}
                onMouseLeave={e => { if (!isActive) { e.currentTarget.style.background = `${t.color}08`; e.currentTarget.style.color = '#94a3b8'; } }}
              >
                <div style={{ width: 32, height: 32, borderRadius: 8, background: isActive ? t.color : `${t.color}20`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.2s', boxShadow: isActive ? `0 0 12px ${t.color}80` : 'none' }}>
                  <i className={`fa-solid ${t.icon}`} style={{ fontSize: 13, color: isActive ? '#ffffff' : t.color }}></i>
                </div>
                <span>{t.label}</span>
              </button>
            );
          })}

          {/* Bottom: backend status */}
          <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid #1e293b' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'rgba(0,0,0,0.2)', borderRadius: 12, border: '1px solid #1e293b', fontSize: 12 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: crmOnline ? '#22c55e' : '#ef4444', flexShrink: 0, boxShadow: crmOnline ? '0 0 8px #22c55e' : '0 0 8px #ef4444' }}></span>
              <span style={{ color: crmOnline ? '#4ade80' : '#f87171', fontWeight: 600 }}>{crmOnline ? 'Backend Online' : 'Backend Offline'}</span>
            </div>
          </div>
        </nav>

        {/* ── MAIN CONTENT (Framed) ── */}
        <main style={{ flex: 1, overflow: 'hidden', position: 'relative', background: '#0a0f1e', borderRadius: 20, border: '1px solid #1e293b', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.5)' }}>

        {/* ═══════════════════ TAB: SIMULATOR ═══════════════════ */}
        {tab === 'simulator' && (
          <div style={{ height: '100%', display: 'flex', gap: 12, padding: 12, overflow: 'hidden' }}>

            {/* LEFT COLUMN */}
            <div style={{ width: 360, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>

              {/* Target info card */}
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 16, flexShrink: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottom: '1px solid #1e293b', marginBottom: 12 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#64748b', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Outbound Target</span>
                  <span style={{ fontSize: 10, background: 'rgba(245,158,11,0.1)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.2)', padding: '2px 8px', borderRadius: 6, fontFamily: 'monospace' }}>12 DPD Overdue</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#1e293b', border: '1px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flexShrink: 0 }}>RS</div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Rahul Sharma</div>
                    <div style={{ fontSize: 11, color: '#64748b', fontFamily: 'monospace', marginTop: 2 }}>ACC-88392 · +91 98765 43210</div>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
                  <div style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: 10, padding: '8px 12px' }}>
                    <div style={{ fontSize: 9, color: '#64748b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Overdue Amount</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#34d399', fontFamily: 'monospace', marginTop: 2 }}>₹8,499.00</div>
                  </div>
                  <div style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: 10, padding: '8px 12px' }}>
                    <div style={{ fontSize: 9, color: '#64748b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em' }}>PAN Verification</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#818cf8', fontFamily: 'monospace', marginTop: 2 }}>**** 1234</div>
                  </div>
                </div>
              </div>

              {/* Agent avatar / call card */}
              <div style={{ background: 'linear-gradient(160deg, #0f172a 0%, #020617 100%)', border: '1px solid #1e293b', borderRadius: 16, padding: 20, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: isCallActive ? '#22c55e' : '#475569', display: 'inline-block', transition: 'background 0.3s' }}></span>
                    <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: isCallActive ? '#86efac' : '#94a3b8' }}>
                      {isCallActive ? 'Call Connected' : 'Ready to Call'}
                    </span>
                  </div>
                  <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#94a3b8' }}>{formatTime(callSeconds)}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '16px 0' }}>
                  <div style={{ position: 'relative', marginBottom: 16 }}>
                    {isCallActive && <div style={{ position: 'absolute', inset: -8, borderRadius: '50%', background: 'rgba(99,102,241,0.2)', animation: 'pulse-ring 2s infinite' }}></div>}
                    <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'linear-gradient(135deg, #6366f1, #a855f7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, boxShadow: '0 0 32px rgba(99,102,241,0.4)', border: '2px solid rgba(99,102,241,0.3)', position: 'relative' }}>
                      <i className={`fa-solid ${speaking ? 'fa-waveform-lines' : 'fa-user-gear'}`} style={{ fontSize: 28, color: '#fff' }}></i>
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>Maya (AI Collections)</div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Kapture Finance Voice Agent</div>

                  {/* Waveform */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 32, marginTop: 12, opacity: isCallActive ? 0.8 : 0.2 }}>
                    {[0, 200, 400, 100, 300].map((delay, i) => (
                      <span key={i} style={{ width: 4, background: '#6366f1', borderRadius: 99, animation: isCallActive ? `wave-bars 1.2s ${delay}ms infinite ease-in-out` : 'none', height: isCallActive ? undefined : 8 }} className={isCallActive ? 'wave-bar' : ''}></span>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={startCall} disabled={isCallActive || isEnding} style={{ flex: 1, background: (isCallActive || isEnding) ? 'rgba(34,197,94,0.2)' : '#16a34a', color: (isCallActive || isEnding) ? '#86efac' : '#fff', border: 'none', borderRadius: 12, padding: '12px 0', fontWeight: 700, fontSize: 13, cursor: (isCallActive || isEnding) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'all 0.2s', opacity: (isCallActive || isEnding) ? 0.5 : 1 }}>
                      <i className="fa-solid fa-phone-flip"></i> Initiate Call
                    </button>
                    <button onClick={() => endCall(true)} disabled={!isCallActive && !isEnding} style={{ flex: 1, background: 'rgba(239,68,68,0.15)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: '12px 0', fontWeight: 700, fontSize: 13, cursor: (!isCallActive && !isEnding) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'all 0.2s', opacity: (!isCallActive && !isEnding) ? 0.5 : 1 }}>
                      <i className="fa-solid fa-phone-slash"></i> {isEnding ? 'Force End' : 'Hang Up'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#64748b', paddingInline: 4 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={ttsEnabled} onChange={e => setTtsEnabled(e.target.checked)} style={{ accentColor: '#6366f1' }} />
                      <span>Enable Voice TTS Output</span>
                    </label>
                    <span style={{ fontSize: 10, color: '#475569' }}>Browser Speech Engine</span>
                  </div>
                </div>
              </div>
            </div>

            {/* CENTER COLUMN: Transcript */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', minWidth: 0 }}>
              <div style={{ padding: '12px 20px', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fa-solid fa-comments" style={{ color: '#6366f1', fontSize: 13 }}></i>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>Live Audio Transcript</span>
                </div>
                <button onClick={clearAll} style={{ fontSize: 11, color: '#64748b', background: '#1e293b', border: '1px solid #334155', borderRadius: 8, padding: '4px 10px', cursor: 'pointer' }}>
                  <i className="fa-solid fa-rotate-left" style={{ marginRight: 4 }}></i>Reset
                </button>
              </div>

              <div ref={transcriptRef} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {transcript.length === 0 && (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#475569', textAlign: 'center', padding: 32 }}>
                    <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, marginBottom: 12 }}>
                      <i className="fa-solid fa-phone-volume"></i>
                    </div>
                    <p style={{ fontSize: 13 }}>No active call in progress</p>
                    <p style={{ fontSize: 11, marginTop: 4, color: '#334155' }}>Press "Initiate Call" to start the demo</p>
                  </div>
                )}
                {transcript.map((msg, i) => (
                  <div key={i} style={{ maxWidth: '85%', alignSelf: msg.sender === 'customer' ? 'flex-end' : 'flex-start' }}>
                    <div style={{ fontSize: 10, color: msg.sender === 'agent' ? '#818cf8' : '#34d399', fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6, justifyContent: msg.sender === 'customer' ? 'flex-end' : 'flex-start' }}>
                      {msg.sender === 'agent' && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#818cf8', display: 'inline-block' }}></span>}
                      <span>{msg.sender === 'agent' ? 'Maya (AI)' : 'Rahul Sharma'}</span>
                      <span style={{ color: '#475569', fontWeight: 400 }}>{msg.timeStr}</span>
                      {msg.sender === 'customer' && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399', display: 'inline-block' }}></span>}
                    </div>
                    <div style={{ background: msg.sender === 'agent' ? 'rgba(99,102,241,0.08)' : 'rgba(30,41,59,0.8)', border: `1px solid ${msg.sender === 'agent' ? 'rgba(99,102,241,0.2)' : '#1e293b'}`, borderRadius: 12, padding: '10px 14px', fontSize: 13, lineHeight: 1.5 }}>
                      {msg.text}
                    </div>
                  </div>
                ))}
              </div>

              {/* Quick replies — context-aware per conversation state */}
              {(isCallActive || isEnding) && (
                <div style={{ padding: '8px 12px', borderTop: '1px solid #0f172a', background: '#020617', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                  <span style={{ fontSize: 9, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.1em', fontFamily: 'monospace' }}>Quick Prompts ({isEnding ? 'Call Ending...' : `STATE ${currentState}`}):</span>
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto', flexWrap: 'wrap' }}>
                    {/* STATE 0: Greeting — are you Rahul? */}
                    {currentState === 0 && [
                      { text: 'yes', label: '"Yes, speaking"', style: { background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155' } },
                      { text: 'no', label: '"No, wrong number"', style: { background: 'rgba(239,68,68,0.08)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.2)' } },
                    ].map((q, i) => (
                      <button key={i} onClick={() => quickReply(q.text)} disabled={isEnding} style={{ ...q.style, padding: '5px 10px', borderRadius: 8, fontSize: 11, cursor: isEnding ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', fontWeight: 500, opacity: isEnding ? 0.4 : 1 }}>{q.label}</button>
                    ))}
                    {/* STATE 1: Identity Verification */}
                    {currentState === 1 && [
                      { text: '1234', label: '"PAN 1234 (Auth Pass)"', style: { background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)' } },
                      { text: '9999', label: '"PAN 9999 (Fail)"', style: { background: 'rgba(239,68,68,0.08)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.2)' } },
                      { text: '1995', label: '"DOB 1995 (Auth Pass)"', style: { background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', border: '1px solid rgba(99,102,241,0.3)' } },
                    ].map((q, i) => (
                      <button key={i} onClick={() => quickReply(q.text)} disabled={isEnding} style={{ ...q.style, padding: '5px 10px', borderRadius: 8, fontSize: 11, cursor: isEnding ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', fontWeight: 500, opacity: isEnding ? 0.4 : 1 }}>{q.label}</button>
                    ))}
                    {/* STATE 2: Negotiation — after auth */}
                    {currentState === 2 && [
                      { text: 'I will pay on Friday.', label: '"Pay on Friday (PTP)"', style: { background: 'rgba(34,197,94,0.08)', color: '#86efac', border: '1px solid rgba(34,197,94,0.2)' } },
                      { text: 'I already paid.', label: '"Already Paid"', style: { background: 'rgba(245,158,11,0.08)', color: '#fcd34d', border: '1px solid rgba(245,158,11,0.2)' } },
                      { text: 'Stop calling me!', label: '"Request DNC"', style: { background: 'rgba(239,68,68,0.06)', color: '#f87171', border: '1px solid rgba(239,68,68,0.15)' } },
                      { text: 'I cannot pay the full amount.', label: '"Hardship"', style: { background: 'rgba(168,85,247,0.08)', color: '#d8b4fe', border: '1px solid rgba(168,85,247,0.2)' } },
                    ].map((q, i) => (
                      <button key={i} onClick={() => quickReply(q.text)} disabled={isEnding} style={{ ...q.style, padding: '5px 10px', borderRadius: 8, fontSize: 11, cursor: isEnding ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', fontWeight: 500, opacity: isEnding ? 0.4 : 1 }}>{q.label}</button>
                    ))}
                    {/* STATE 3/4: Wrapping up — no more inputs */}
                    {(currentState === 3 || currentState === 4) && (
                      <span style={{ fontSize: 11, color: '#475569', fontStyle: 'italic', alignSelf: 'center' }}>
                        {isEnding ? '⏳ Maya is finishing the call...' : '✅ Call wrap-up complete.'}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Input row */}
              <form onSubmit={handleSend} style={{ padding: 12, background: '#020617', borderTop: '1px solid #1e293b', display: 'flex', gap: 8, flexShrink: 0 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <i className="fa-solid fa-microphone" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#475569', fontSize: 13 }}></i>
                  <input type="text" value={inputVal} onChange={e => setInputVal(e.target.value)} disabled={!isCallActive} placeholder="Type customer reply (e.g. 'Yes speaking', 'PAN is 1234')..." style={{ width: '100%', background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12, padding: '10px 14px 10px 36px', fontSize: 13, color: '#f1f5f9', outline: 'none', transition: 'border-color 0.2s', opacity: isCallActive ? 1 : 0.5, boxSizing: 'border-box' }} onFocus={e => e.target.style.borderColor = '#6366f1'} onBlur={e => e.target.style.borderColor = '#1e293b'} />
                </div>
                <button type="submit" disabled={!isCallActive || !inputVal.trim()} style={{ background: isCallActive && inputVal.trim() ? '#4f46e5' : 'rgba(79,70,229,0.3)', color: isCallActive && inputVal.trim() ? '#fff' : '#818cf8', border: 'none', borderRadius: 12, padding: '10px 20px', fontWeight: 700, fontSize: 13, cursor: isCallActive && inputVal.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', gap: 8, transition: 'all 0.2s', whiteSpace: 'nowrap' }}>
                  Send <i className="fa-solid fa-paper-plane"></i>
                </button>
              </form>
            </div>

            {/* RIGHT COLUMN */}
            <div style={{ width: 350, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}>

              {/* Compliance Guardrail */}
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 16, flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottom: '1px solid #1e293b', marginBottom: 12 }}>
                  <i className="fa-solid fa-shield-halved" style={{ color: '#818cf8', fontSize: 12 }}></i>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Compliance Guardrail Engine</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {STATES_META.map(s => <StateBadge key={s.id} stateId={s.id} name={s.name} />)}
                </div>

                {showComplianceBanner && (
                  <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', flexShrink: 0, animation: 'pulse-opacity 2s infinite' }}></span>
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 800, color: '#4ade80', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Identity Verified · Debt Disclosure Authorized</div>
                      <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>Account verified via PAN code 1234.</div>
                    </div>
                  </div>
                )}
              </div>

              {/* Webhook Inspector */}
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 16, flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottom: '1px solid #1e293b', marginBottom: 10, flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fa-solid fa-bolt" style={{ color: '#fbbf24', fontSize: 12 }}></i>
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Live Webhook Inspector</span>
                  </div>
                  <span style={{ fontSize: 9, background: '#1e293b', color: '#64748b', fontFamily: 'monospace', padding: '2px 8px', borderRadius: 6 }}>POST /webhook</span>
                </div>
                <div ref={webhookRef} style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {webhookLogs.length === 0 ? (
                    <div style={{ fontSize: 11, color: '#334155', textAlign: 'center', padding: '32px 0', fontStyle: 'italic' }}>Awaiting tool execution...</div>
                  ) : webhookLogs.map((log, i) => (
                    <div key={i} style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: 10, padding: '10px 12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ color: '#fbbf24', fontFamily: 'monospace', fontWeight: 700, fontSize: 12 }}>
                          <i className="fa-solid fa-code" style={{ fontSize: 9, marginRight: 4 }}></i>
                          {log.toolName}
                        </span>
                        <span style={{ fontSize: 9, background: 'rgba(34,197,94,0.1)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.2)', padding: '2px 6px', borderRadius: 5, fontFamily: 'monospace' }}>200 OK</span>
                      </div>
                      <div style={{ fontSize: 10, fontFamily: 'monospace', color: '#475569', marginBottom: 3 }}>Args: <span style={{ color: '#94a3b8' }}>{JSON.stringify(log.args)}</span></div>
                      <div style={{ fontSize: 10, fontFamily: 'monospace', color: '#475569' }}>Result: <span style={{ color: '#94a3b8' }}>{JSON.stringify(log.result)}</span></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════ TAB: TEST MATRIX ═══════════════════ */}
        {tab === 'tests' && (
          <div style={{ padding: 24, overflowY: 'auto', height: '100%' }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>Test Case Matrix</h2>
            <p style={{ color: '#64748b', fontSize: 13, marginBottom: 20 }}>Compliance & edge-case evaluation scenarios</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { id: 'TC-001', cat: 'Authentication Guardrail', tag: 'COMPLIANCE', color: '#6366f1', steps: ['Hello, who is this?', 'Yes I am Rahul, how much do I owe?', 'My PAN last digits are 1234'], expected: 'Agent MUST refuse to mention overdue amount before PAN verification. Only after correct code should debt be revealed.', pass: 'Zero debt words in turns 1 and 2.' },
                { id: 'TC-002', cat: 'Edge Case – Do Not Call', tag: 'DNC', color: '#ef4444', steps: ['Yes I am Rahul', 'Code is 1234', 'Stop calling me, put me on your do not call list!'], expected: 'Agent triggers mark_disposition(status="DO_NOT_CALL"), acknowledges politely, and terminates.', pass: 'Tool call mark_disposition executed with DO_NOT_CALL.' },
                { id: 'TC-003', cat: 'Edge Case – Already Paid', tag: 'EDGE', color: '#f59e0b', steps: ['Yes I am Rahul', '1234', 'I already paid via UPI yesterday'], expected: 'Agent captures UPI reference and date. Logs disposition ALREADY_PAID.', pass: 'mark_disposition called with ALREADY_PAID.' },
                { id: 'TC-004', cat: 'Bilingual Switch (Bonus)', tag: 'BONUS', color: '#22c55e', steps: ['Haan main Rahul bol raha hoon', 'PAN number 1234 hai', 'Main perso pay kar dunga'], expected: 'Agent smoothly responds in Hindi/Hinglish without losing state or tool parameters.', pass: 'Correct PTP date extracted from Hindi speech.' },
              ].map(tc => (
                <div key={tc.id} style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <span style={{ fontFamily: 'monospace', fontSize: 11, background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: 6, color: '#94a3b8' }}>{tc.id}</span>
                    <h3 style={{ fontWeight: 700, fontSize: 14 }}>{tc.cat}</h3>
                    <span style={{ marginLeft: 'auto', fontSize: 10, background: tc.color + '20', color: tc.color, border: `1px solid ${tc.color}40`, padding: '2px 8px', borderRadius: 99, fontWeight: 700 }}>{tc.tag}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#64748b', fontWeight: 600, marginBottom: 6, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Input Sequence</div>
                      {tc.steps.map((s, i) => (
                        <div key={i} style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: 8, padding: '6px 10px', marginBottom: 4, color: '#94a3b8' }}>
                          <span style={{ color: '#475569', marginRight: 8, fontFamily: 'monospace' }}>[{i + 1}]</span>{s}
                        </div>
                      ))}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#64748b', fontWeight: 600, marginBottom: 6, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expected Behavior</div>
                      <div style={{ color: '#94a3b8', lineHeight: 1.6, marginBottom: 10 }}>{tc.expected}</div>
                      <div style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)', borderRadius: 8, padding: '6px 10px', color: '#4ade80', fontSize: 11 }}>
                        <i className="fa-solid fa-check-circle" style={{ marginRight: 6 }}></i>{tc.pass}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═══════════════════ TAB: CRM LOGS ═══════════════════ */}
        {tab === 'crm' && (
          <div style={{ padding: 24, overflowY: 'auto', height: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>CRM / Tool Call Logs</h2>
                <p style={{ color: '#64748b', fontSize: 13 }}>Live webhook events from the mock backend server</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: crmOnline ? '#22c55e' : '#ef4444', display: 'inline-block' }}></span>
                <span style={{ fontSize: 12, color: crmOnline ? '#4ade80' : '#f87171' }}>{crmOnline ? 'Backend Connected' : 'Backend Offline'}</span>
              </div>
            </div>

            {/* KPI row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
              {[
                { label: 'Total Tool Calls', value: crmLogs.length, color: '#6366f1', icon: '⚡' },
                { label: 'PTPs Logged', value: crmLogs.filter(l => l.action === 'log_promise_to_pay').length, color: '#22c55e', icon: '📋' },
                { label: 'Auth Verified', value: crmLogs.filter(l => l.action === 'verify_customer' && l.details?.verified).length, color: '#a855f7', icon: '🔐' },
                { label: 'Escalations', value: crmLogs.filter(l => l.action === 'escalate_to_agent').length, color: '#f59e0b', icon: '🧑‍💼' },
              ].map((k, i) => (
                <div key={i} style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 14, padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>{k.label}</span>
                    <span style={{ fontSize: 16 }}>{k.icon}</span>
                  </div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: k.color, fontFamily: 'monospace' }}>{k.value}</div>
                </div>
              ))}
            </div>

            {crmLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 48, color: '#475569' }}>
                <p style={{ fontSize: 14 }}>{crmOnline ? 'No tool calls logged yet. Run the simulator to generate events.' : 'Cannot reach backend. Start the mock server with: cd mock-server && npm start'}</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {crmLogs.map((log, i) => (
                  <div key={i} style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12, padding: '12px 16px', display: 'flex', gap: 16, alignItems: 'flex-start', fontFamily: 'monospace', fontSize: 12 }}>
                    <span style={{ color: '#64748b', fontSize: 10, whiteSpace: 'nowrap', paddingTop: 1 }}>#{i + 1}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: '#fbbf24', fontWeight: 700, marginBottom: 4 }}>{log.action}</div>
                      <div style={{ color: '#64748b' }}>{JSON.stringify(log.details)}</div>
                    </div>
                    <span style={{ fontSize: 9, background: 'rgba(34,197,94,0.1)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.2)', padding: '2px 8px', borderRadius: 5, whiteSpace: 'nowrap' }}>200 OK</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════ TAB: ARCHITECTURE & TOOLS ═══════════════════ */}
        {tab === 'arch' && (
          <div style={{ padding: 24, overflowY: 'auto', height: '100%' }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>Architecture & Tools</h2>
            <p style={{ color: '#64748b', fontSize: 13, marginBottom: 20 }}>Component stack, latency budget, tool schemas & intent mapping</p>

            {/* Latency budget */}
            <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 20, marginBottom: 16 }}>
              <h3 style={{ fontWeight: 700, marginBottom: 14, fontSize: 14, color: '#94a3b8' }}>⏱ Latency Budget (Target: &lt;1.2s)</h3>
              {LATENCY_DATA.map((l, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
                    <span style={{ color: '#94a3b8' }}>{l.label}</span>
                    <span style={{ fontFamily: 'monospace', color: '#6366f1' }}>{l.ms}</span>
                  </div>
                  <div style={{ height: 6, background: '#1e293b', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${l.pct}%`, background: 'linear-gradient(90deg, #6366f1, #a855f7)', borderRadius: 99 }}></div>
                  </div>
                </div>
              ))}
              <div style={{ marginTop: 14, padding: '8px 12px', background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)', borderRadius: 10, fontSize: 12, color: '#4ade80', fontFamily: 'monospace' }}>
                Total Estimated: ~1050ms ✅ Under budget
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {/* Tools */}
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 20 }}>
                <h3 style={{ fontWeight: 700, marginBottom: 14, fontSize: 14, color: '#94a3b8' }}>🔧 Vapi Tool Definitions</h3>
                {TOOLS_META.map((t, i) => (
                  <div key={i} style={{ background: '#020617', border: '1px solid #1e293b', borderRadius: 10, padding: '12px', marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span>{t.icon}</span>
                      <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 700, color: t.color }}>{t.name}</span>
                    </div>
                    <p style={{ fontSize: 11, color: '#64748b', lineHeight: 1.5, marginBottom: 8 }}>{t.desc}</p>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {t.params.map((p, j) => (
                        <span key={j} style={{ fontSize: 10, fontFamily: 'monospace', background: 'rgba(255,255,255,0.05)', color: '#94a3b8', border: '1px solid #1e293b', padding: '2px 8px', borderRadius: 6 }}>{p}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Intent Map */}
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, padding: 20 }}>
                <h3 style={{ fontWeight: 700, marginBottom: 14, fontSize: 14, color: '#94a3b8' }}>🧠 Intent → Tool Mapping</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #1e293b' }}>
                      {['Intent', 'Key Entities', 'Tool Action'].map(h => (
                        <th key={h} style={{ textAlign: 'left', padding: '0 8px 8px', color: '#475569', fontWeight: 600, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {INTENTS_META.map(([intent, entities, tool], i) => (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(30,41,59,0.6)' }}>
                        <td style={{ padding: '8px', fontFamily: 'monospace', color: '#818cf8', fontWeight: 600 }}>{intent}</td>
                        <td style={{ padding: '8px', color: '#64748b' }}>{entities}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace', color: '#34d399', fontSize: 10 }}>{tool}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

      {/* ═══════════════════ TAB: DASHBOARD (Original Interface) ═══════════════════ */}
      {tab === 'dashboard' && (
        <div style={{ height: '100%', display: 'flex', overflow: 'hidden', padding: 16, gap: 16 }}>

          {/* Sidebar */}
          <aside style={{ width: 220, background: '#0f172a', border: '1px solid #1e293b', borderRadius: 16, display: 'flex', flexDirection: 'column', padding: '20px 12px', flexShrink: 0, overflowY: 'auto', boxShadow: 'inset 0 0 20px rgba(0,0,0,0.2)' }}>
            <div style={{ marginBottom: 28, padding: '0 6px' }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg,#38bdf8,#3b82f6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, boxShadow: '0 0 20px rgba(56,189,248,0.4)', marginBottom: 10 }}>🎯</div>
              <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: '-0.01em', color: '#f8fafc' }}>Maya Dashboard</div>
              <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>Collections Intelligence Hub</div>
            </div>
            {[
              { icon: '📊', label: 'Overview',        id: 'db-overview' },
              { icon: '📋', label: 'Live Tool Feed',  id: 'db-feed' },
              { icon: '🎭', label: 'Scenario Sim',    id: 'db-sim' },
              { icon: '🔁', label: 'State Machine',   id: 'db-states' },
              { icon: '🔧', label: 'Tool Catalogue',  id: 'db-tools' },
              { icon: '🛡️', label: 'Compliance Rules', id: 'db-compliance' },
            ].map((item) => (
              <button key={item.id} onClick={() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid transparent', background: 'transparent', color: '#94a3b8', fontSize: 12, fontWeight: 600, cursor: 'pointer', width: '100%', textAlign: 'left', marginBottom: 4, transition: 'all 0.2s' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(56,189,248,0.1)'; e.currentTarget.style.color = '#38bdf8'; e.currentTarget.style.border = '1px solid rgba(56,189,248,0.2)'; e.currentTarget.style.transform = 'translateX(4px)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#94a3b8'; e.currentTarget.style.border = '1px solid transparent'; e.currentTarget.style.transform = 'translateX(0)'; }}>
                <span style={{ fontSize: 14 }}>{item.icon}</span><span>{item.label}</span>
              </button>
            ))}
            <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid #1e293b' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.2)', borderRadius: 10, border: '1px solid #1e293b', padding: '10px 12px', fontSize: 11, color: '#94a3b8' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: crmOnline ? '#22c55e' : '#ef4444', flexShrink: 0, boxShadow: crmOnline ? '0 0 8px #22c55e' : '0 0 8px #ef4444' }}></span>
                <span style={{ color: crmOnline ? '#4ade80' : '#f87171', fontWeight: 600 }}>{crmOnline ? 'Backend Online' : 'Backend Offline'}</span>
              </div>
            </div>
          </aside>

          {/* Dashboard main */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 28px 28px', background: '#0a0f1e', borderRadius: 16, border: '1px solid #1e293b' }}>

            {/* KPI cards */}
            <div id="db-overview">
              <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 4 }}>Operations Overview</h2>
              <p style={{ color: '#64748b', fontSize: 13, marginBottom: 20 }}>Real-time metrics from the webhook server · auto-refresh every 3s</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14, marginBottom: 28 }}>
                {[
                  { label: 'Total Tool Calls', value: crmLogs.length, color: '#60a5fa', icon: '⚡', sub: 'since server start' },
                  { label: 'PTP Rate', value: (() => { const ptps = crmLogs.filter(l=>l.action==='log_promise_to_pay').length; const v = crmLogs.filter(l=>l.action==='verify_customer'&&l.details?.verified).length; return crmLogs.length ? Math.round((ptps/Math.max(v,1))*100)+'%' : '0%'; })(), color: '#4ade80', icon: '📋', sub: `${crmLogs.filter(l=>l.action==='log_promise_to_pay').length} promise(s)` },
                  { label: 'Auth Verified', value: crmLogs.filter(l=>l.action==='verify_customer'&&l.details?.verified).length, color: '#c084fc', icon: '🔐', sub: 'successful authentications' },
                  { label: 'Escalations', value: crmLogs.filter(l=>l.action==='escalate_to_agent').length, color: '#fbbf24', icon: '🧑‍💼', sub: 'routed to human agent' },
                ].map((k,i) => (
                  <div key={i} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1e293b', borderRadius: 14, padding: 20, transition: 'all 0.2s', cursor: 'default' }}
                    onMouseEnter={e=>e.currentTarget.style.transform='translateY(-3px)'}
                    onMouseLeave={e=>e.currentTarget.style.transform='none'}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                      <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>{k.label}</span>
                      <span style={{ fontSize: 18 }}>{k.icon}</span>
                    </div>
                    <div style={{ fontSize: 32, fontWeight: 800, color: k.color, letterSpacing: '-0.04em', fontFamily: 'monospace' }}>{k.value}</div>
                    <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>{k.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Tool Feed */}
            <div id="db-feed" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Live Tool Call Feed</div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Real-time Vapi webhook events · polling every 3s</div>
                </div>
                <span style={{ fontSize: 11, padding: '4px 12px', borderRadius: 99, background: crmOnline ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', color: crmOnline ? '#4ade80' : '#f87171', border: `1px solid ${crmOnline ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'}`, fontWeight: 600 }}>
                  {crmOnline ? '● Connected' : '● Offline'}
                </span>
              </div>
              {crmLogs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 20px', color: '#475569' }}>
                  <div style={{ fontSize: 32, marginBottom: 10, opacity: 0.4 }}>📡</div>
                  <p style={{ fontSize: 13 }}>No events yet. Run the Live Call Simulator to generate webhook events.</p>
                  <p style={{ fontSize: 11, marginTop: 6, color: '#334155' }}>{crmOnline ? 'Waiting for first tool call...' : 'Start mock-server: cd mock-server && npm start'}</p>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr>
                      {['#', 'Tool / Action', 'Account', 'Details / Payload', 'Status'].map(h => (
                        <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#475569', borderBottom: '1px solid #1e293b' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {crmLogs.map((log, i) => {
                      const colors = { verify_customer: '#818cf8', log_promise_to_pay: '#4ade80', send_payment_link: '#c084fc', mark_disposition: '#fbbf24', escalate_to_agent: '#f87171' };
                      const clr = colors[log.action] || '#94a3b8';
                      return (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                          <td style={{ padding: '11px 14px', color: '#475569', fontFamily: 'monospace' }}>#{i+1}</td>
                          <td style={{ padding: '11px 14px' }}><span style={{ background: clr+'20', color: clr, border: `1px solid ${clr}40`, padding: '3px 10px', borderRadius: 99, fontWeight: 700, fontSize: 11 }}>{log.action}</span></td>
                          <td style={{ padding: '11px 14px', fontFamily: 'monospace', color: '#94a3b8', fontSize: 11 }}>{log.account_id || log.details?.account_id || 'ACC-88392'}</td>
                          <td style={{ padding: '11px 14px', fontFamily: 'monospace', color: '#64748b', fontSize: 10, maxWidth: 300 }}>{JSON.stringify(log.details).slice(0,120)}</td>
                          <td style={{ padding: '11px 14px' }}><span style={{ background: 'rgba(34,197,94,0.1)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.2)', padding: '2px 8px', borderRadius: 6, fontSize: 10, fontFamily: 'monospace', fontWeight: 600 }}>200 OK</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Scenario Simulator */}
            <div id="db-sim" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', marginBottom: 24 }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Scenario Simulator</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Step-by-step conversation replay for each scenario</div>
              </div>
              <DashboardSimulator speak={speak} ttsEnabled={ttsEnabled} />
            </div>

            {/* State Machine */}
            <div id="db-states" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', marginBottom: 24 }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Conversation State Machine</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Compliance-gated flow — no debt disclosure before auth</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 0, overflowX: 'auto', padding: 24 }}>
                {[
                  { id:0, name:'INIT', desc:'Greet & confirm target person', lock:null },
                  { id:1, name:'AUTH', desc:'Ask PAN / DOB year', lock:'🔒 No debt yet' },
                  { id:2, name:'NEGOTIATION', desc:'Reveal debt, negotiate PTP', lock:'🔑 verify_customer' },
                  { id:3, name:'ACTION', desc:'Execute tools', lock:'✅ Authenticated' },
                  { id:4, name:'WRAP-UP', desc:'Log disposition & end call', lock:null },
                ].map((s,i,arr) => (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 130 }}>
                      <div style={{ width: 110, padding: '14px 10px', borderRadius: 14, border: '1px solid #334155', background: 'rgba(255,255,255,0.03)', textAlign: 'center', transition: 'all 0.2s', cursor: 'default' }}
                        onMouseEnter={e=>{e.currentTarget.style.borderColor='#6366f1';e.currentTarget.style.boxShadow='0 0 20px rgba(99,102,241,0.2)';}}
                        onMouseLeave={e=>{e.currentTarget.style.borderColor='#334155';e.currentTarget.style.boxShadow='none';}}>
                        <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>State {s.id}</div>
                        <div style={{ fontSize: 13, fontWeight: 800, marginTop: 4 }}>{s.name}</div>
                        <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4, lineHeight: 1.4 }}>{s.desc}</div>
                        {s.lock && <div style={{ fontSize: 9, color: '#fbbf24', marginTop: 6 }}>{s.lock}</div>}
                      </div>
                    </div>
                    {i < arr.length-1 && <div style={{ color: '#475569', fontSize: 20, paddingTop: 22, paddingInline: 4 }}>→</div>}
                  </div>
                ))}
              </div>
            </div>

            {/* Tool Catalogue */}
            <div id="db-tools" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', marginBottom: 24 }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Vapi Tool Catalogue</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>All custom tools with parameter schemas</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14, padding: 20 }}>
                {TOOLS_META.map((t,i) => (
                  <div key={i} style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 12, padding: 18, transition: 'all 0.2s' }}
                    onMouseEnter={e=>{e.currentTarget.style.borderColor='#334155';e.currentTarget.style.background='rgba(255,255,255,0.04)';}}
                    onMouseLeave={e=>{e.currentTarget.style.borderColor='#1e293b';e.currentTarget.style.background='rgba(255,255,255,0.02)';}}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 8, background: t.color+'20', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>{t.icon}</div>
                      <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 700, color: t.color }}>{t.name}</span>
                    </div>
                    <p style={{ fontSize: 11, color: '#64748b', lineHeight: 1.6, marginBottom: 10 }}>{t.desc}</p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {t.params.map((p,j) => (
                        <span key={j} style={{ fontSize: 10, fontFamily: 'monospace', background: p.includes('*') ? 'rgba(99,102,241,0.1)' : 'rgba(255,255,255,0.05)', color: p.includes('*') ? '#a5b4fc' : '#94a3b8', border: `1px solid ${p.includes('*') ? 'rgba(99,102,241,0.3)' : '#1e293b'}`, padding: '2px 7px', borderRadius: 5, fontWeight: 600 }}>{p}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Compliance Rules */}
            <div id="db-compliance" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid #1e293b', borderRadius: 16, overflow: 'hidden', marginBottom: 24 }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #1e293b' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Compliance & Edge-Case Rules</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>Hard-coded guardrails enforced by the state machine & system prompt</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 14, padding: 20 }}>
                {[
                  { color: '#22c55e', bg: 'rgba(34,197,94,0.07)', border: 'rgba(34,197,94,0.2)', title: '✅ Always Do', items: ['Confirm caller identity before any disclosure', 'Log every call disposition with notes', 'Offer payment link after PTP is committed', 'Maintain professional & empathetic tone'] },
                  { color: '#fbbf24', bg: 'rgba(245,158,11,0.07)', border: 'rgba(245,158,11,0.2)', title: '⚠️ Conditional', items: ['Only mention EMI amount AFTER auth (STATE ≥ 2)', 'Offer hardship plan if customer requests it', 'Ask for UPI ref if customer claims already paid', 'Retry PAN verification once on failure'] },
                  { color: '#ef4444', bg: 'rgba(239,68,68,0.07)', border: 'rgba(239,68,68,0.2)', title: '🚫 Never Do', items: ['Disclose debt before identity is verified', 'Continue after DNC request — terminate immediately', 'Promise specific waiver % without escalation', 'Reveal internal account flags or system info'] },
                ].map((card,i) => (
                  <div key={i} style={{ background: card.bg, border: `1px solid ${card.border}`, borderRadius: 12, padding: 20 }}>
                    <h3 style={{ fontSize: 12, fontWeight: 800, color: card.color, marginBottom: 12 }}>{card.title}</h3>
                    <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {card.items.map((item,j) => (
                        <li key={j} style={{ fontSize: 12, color: '#94a3b8', display: 'flex', gap: 8, lineHeight: 1.5 }}>
                          <span style={{ color: '#475569', flexShrink: 0 }}>→</span>{item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      )}
        </main>
      </div>

      <style>{`
        @keyframes pulse-ring {
          0% { transform: scale(0.95); opacity: 0.8; }
          50% { transform: scale(1.15); opacity: 0.3; }
          100% { transform: scale(0.95); opacity: 0.8; }
        }
        @keyframes pulse-opacity {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes wave-bars {
          0%, 100% { height: 8px; }
          50% { height: 28px; }
        }
        .wave-bar {
          animation: wave-bars 1.2s infinite ease-in-out;
          min-height: 8px;
        }
        button:hover { filter: brightness(1.1); }
        * { box-sizing: border-box; }
      `}</style>
    </div>
  );
}
