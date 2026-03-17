<div align="center">

# ARIA v2.5 Online
**Real-Time AI Voice Assistant**

*An advanced intelligence assistant with an immersive glassmorphic interface, real-time audio visualization, and voice interaction capabilities.*

</div>

## Overview

ARIA (Advanced Real-Time Intelligence Assistant) is a modern web application built with React and Vite. It offers seamless multimodal interaction (voice and text) powered by **Google's Gemini AI** for natural language understanding and **Murf TTS** for lifelike speech synthesis.

The project features a sleek, responsive design with dark/light themes, real-time waveform visualization for voice input, and automatic silence detection for hands-free conversations.

## ✨ Features

- **Multimodal Input:** Chat with ARIA via voice commands or text input.
- **Real-Time Visualization:** Interactive audio visualizer during recording and playback with dynamic multi-layered waves.
- **Smart Silence Detection:** Automatically detects when you stop speaking to seamlessly send your message.
- **Immersive UI:** Premium glassmorphic interface with a toggleable Dark / Light mode and smooth animations (via Framer Motion).
- **History Management:** View and clear recent chat interactions easily.
- **Playback Controls:** Pause, resume, or skip ARIA's spoken responses at any time.

## 🛠️ Technology Stack

- **Frontend Framework:** [React 19](https://react.dev/) + [Vite](https://vitejs.dev/) + TypeScript
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/)
- **Animations:** [Motion (Framer Motion)](https://motion.dev/)
- **Icons:** [Lucide React](https://lucide.dev/)
- **AI Brain:** [@google/genai](https://www.npmjs.com/package/@google/genai)
- **Voice Synthesis:** [Murf AI TTS](https://murf.ai/)
- **Backend / Proxy server:** Node.js + Express (handling TTS API requests to avoid CORS / expose API keys).

## 🚀 Getting Started

Follow these steps to run the application locally.

### Prerequisites
Make sure you have **Node.js** (v18+ recommended) installed on your machine.

### 1. Install Dependencies
Clone the project and install the necessary dependencies:
```bash
npm install
```

### 2. Configure Environment Variables
You need API keys for Google Gemini and Murf TTS. Create a `.env.local` file in the root directory and add the following keys:

```ini
# Required for Gemini AI API calls.
GEMINI_API_KEY="your_gemini_api_key_here"

# Required for Murf TTS API calls (Used by the Express proxy).
MURF_API_KEY="your_murf_api_key_here"

# Optional: The URL where this applet is hosted (e.g. your Cloud Run service URL).
APP_URL="http://localhost:3000"
```
*(You can use the provided `.env.example` as a template).*

### 3. Run the Development Server
Start both the Vite frontend and the Express backend proxy concurrently:
```bash
npm run dev
```

### 4. Access the App
Open your browser and navigate to:
**http://localhost:3000**

> **Note:** Microphone permissions are required to use the voice input functionality.

## 📦 Build for Production

To create an optimized production build:
```bash
npm run build
```
This will output the static assets to the `dist` directory. The Express server (`server.ts`) will automatically serve these static files when run in production mode (i.e. if `NODE_ENV=production`).
