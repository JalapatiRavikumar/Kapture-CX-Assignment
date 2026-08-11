# Kapture CX Assignment - Maya (Collections Intelligence Hub)

![Maya Dashboard](https://img.shields.io/badge/Status-Live-brightgreen)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-black?logo=vercel)
![React](https://img.shields.io/badge/Built_with-React_&_Vite-61DAFB?logo=react)

## 🚀 Live Demo

**View the live deployed application here:**  
👉 **[https://frontend-ten-alpha-67.vercel.app](https://frontend-ten-alpha-67.vercel.app)**

---

## 📖 Overview

Maya is a state-of-the-art Collections Intelligence Hub & Voicebot Simulator built for Kapture CX. It simulates real-time, interactive phone calls for debt collections while gracefully handling edge cases, compliance guardrails, and backend CRM webhooks.

This repository contains the complete assignment which demonstrates:
1. **Live Call Simulator:** Real-time AI chat simulation equipped with Text-to-Speech (TTS).
2. **Operations Dashboard:** A beautifully framed, dynamic dashboard that updates KPIs instantly as the call progresses.
3. **CRM Logs / Webhook Integration:** Live simulation of tool calls (e.g., `verify_customer`, `log_promise_to_pay`, `mark_disposition`).
4. **Compliance Testing:** Built-in test matrices and edge-case scenario simulations.

## ✨ Key Features

- **Premium Framed Aesthetics:** A sleek, modern dark-mode UI with floating panels, vibrant hover interactions, and micro-animations.
- **State Machine Architecture:** Enforces strict compliance (e.g., refusing to reveal debt amounts until PAN/DOB is verified).
- **Real-Time Data Visualization:** The dashboard reacts to local state in real-time, completely bypassing the need for a persistent database during simulation.
- **Bilingual Intent Mapping:** Designed to handle complex inputs in both English and Hinglish smoothly.

## 🛠️ Tech Stack

- **Frontend:** React 18, Vite, Vanilla CSS (Custom Keyframe Animations)
- **Voice / Audio:** Web Speech API (Native Browser TTS Integration)
- **Deployment:** Vercel

## ⚙️ Running Locally

If you wish to run the project locally instead of using the live link:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/JalapatiRavikumar/Kapture-CX-Assignment.git
   cd "Kapture-CX-Assignment"
   ```

2. **Run the Frontend UI:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   *The frontend will start at `http://localhost:5173`.*

3. **(Optional) Run the Mock Webhook Server:**
   ```bash
   cd mock-server
   npm install
   npm start
   ```
   *The backend will run on port `3000`.*

## 📂 Project Structure

```text
├── frontend/             # React & Vite SPA
│   ├── src/
│   │   ├── App.jsx       # Main Controller, UI Router, & State Machine
│   │   ├── index.css     # Global Styles
│   │   └── main.jsx
│   └── vite.config.js
├── mock-server/          # Express backend simulating Vapi Webhooks
│   ├── server.js         # Tool call handlers (verify_customer, etc.)
│   └── .env
└── README.md
```

## 🎯 Assumptions & Design Decisions

- **Single Page Application:** `App.jsx` handles all routing logically without `react-router-dom` to keep the dependency tree incredibly lightweight.
- **Local Webhook Mocking:** The dashboard reads directly from the simulator's local webhook logs to provide instant, real-time visualization without requiring the mock Node server to be running. 

---
*Developed for the Kapture CX Assignment.*
