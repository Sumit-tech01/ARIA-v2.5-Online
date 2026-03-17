import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mic, Square, Loader2, Volume2, Trash2, Settings, Info, Play, Pause, SkipForward, Sun, Moon, Sparkles, User, Bot, History } from 'lucide-react';
import { AriaBrain, Message } from './services/ariaBrain';

export default function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [silenceProgress, setSilenceProgress] = useState(0); // 0 to 1
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [showHistory, setShowHistory] = useState(false);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState('Ready — tap mic to speak');
  const [error, setError] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const brainRef = useRef<AriaBrain | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const silenceStartRef = useRef<number | null>(null);
  const SILENCE_THRESHOLD = 15; // Slightly more sensitive
  const SILENCE_DURATION = 1500; // 1.5 seconds of silence (reduced from 3s for faster response)

  useEffect(() => {
    document.body.className = theme;
    
    // Initialize ARIA Brain with API Key
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && !brainRef.current) {
      brainRef.current = new AriaBrain(apiKey);
    }
  }, [theme]);

  useEffect(() => {
    // Scroll to bottom of chat
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const showError = (message: string) => {
    setError(message);
    setTimeout(() => setError(null), 5000);
  };

  const startVisualizer = (stream: MediaStream | AudioNode, isRecordingMode = false) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    
    const ctx = audioContextRef.current;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512; // Higher resolution
    analyser.smoothingTimeConstant = 0.8; // Smoother transitions
    analyserRef.current = analyser;

    let source: AudioNode;
    if (stream instanceof MediaStream) {
      source = ctx.createMediaStreamSource(stream);
    } else {
      source = stream;
    }
    
    source.connect(analyser);

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const timeDataArray = new Uint8Array(bufferLength);
    silenceStartRef.current = null;

    const draw = () => {
      if (!canvasRef.current) return;
      const canvas = canvasRef.current;
      const canvasCtx = canvas.getContext('2d');
      if (!canvasCtx) return;

      animationFrameRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);
      analyser.getByteTimeDomainData(timeDataArray);

      // Silence Detection Logic
      if (isRecordingMode) {
        const average = dataArray.reduce((a, b) => a + b, 0) / bufferLength;
        if (average < SILENCE_THRESHOLD) {
          if (!silenceStartRef.current) {
            silenceStartRef.current = Date.now();
            setSilenceProgress(0);
          } else {
            const elapsed = Date.now() - silenceStartRef.current;
            const progress = Math.min(elapsed / SILENCE_DURATION, 1);
            setSilenceProgress(progress);
            
            if (elapsed > SILENCE_DURATION) {
              stopRecording();
              return;
            }
          }
        } else {
          silenceStartRef.current = null;
          setSilenceProgress(0);
        }
      }

      // Refined Visualization Logic
      canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
      
      const width = canvas.width;
      const height = canvas.height;
      const centerY = height / 2;
      
      // Calculate overall volume (RMS) for dynamic scaling
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        const val = (timeDataArray[i] - 128) / 128;
        sum += val * val;
      }
      const rms = Math.sqrt(sum / bufferLength);
      const sensitivity = 1.5;
      const volumeScale = Math.min(rms * sensitivity, 1);

      // 1. Draw Background Glow
      const gradient = canvasCtx.createRadialGradient(width/2, centerY, 0, width/2, centerY, width/2);
      const glowColor = theme === 'dark' ? '212, 175, 55' : '184, 134, 11';
      gradient.addColorStop(0, `rgba(${glowColor}, ${0.1 * volumeScale})`);
      gradient.addColorStop(1, 'transparent');
      canvasCtx.fillStyle = gradient;
      canvasCtx.fillRect(0, 0, width, height);

      // 2. Draw Multi-layered Waves
      const drawWave = (data: Uint8Array, color: string, lineWidth: number, scale: number, opacity: number) => {
        canvasCtx.beginPath();
        canvasCtx.lineWidth = lineWidth;
        canvasCtx.strokeStyle = color;
        canvasCtx.globalAlpha = opacity;
        
        const sliceWidth = width / (bufferLength / 2);
        let x = 0;

        for (let i = 0; i < bufferLength / 2; i++) {
          // Mix time domain for shape and frequency for energy
          const timeVal = (data[i] - 128) / 128;
          const freqVal = dataArray[i] / 255;
          const v = (timeVal * 0.7 + freqVal * 0.3) * scale;
          const y = centerY + (v * height / 2);

          if (i === 0) {
            canvasCtx.moveTo(x, y);
          } else {
            const prevTimeVal = (data[i-1] - 128) / 128;
            const prevFreqVal = dataArray[i-1] / 255;
            const prevV = (prevTimeVal * 0.7 + prevFreqVal * 0.3) * scale;
            const prevY = centerY + (prevV * height / 2);
            const cpX = x - (sliceWidth / 2);
            canvasCtx.quadraticCurveTo(cpX, prevY, x, y);
          }
          x += sliceWidth;
        }
        canvasCtx.stroke();
      };

      const baseColor = theme === 'dark' ? 'rgba(212, 175, 55,' : 'rgba(184, 134, 11,';
      
      // Layer 1: Outer "Halo" (High sensitivity, low opacity)
      drawWave(timeDataArray, `${baseColor} 0.2)`, 1, 1.2, 0.3 + volumeScale * 0.4);
      
      // Layer 2: Main Wave (Medium sensitivity)
      canvasCtx.shadowBlur = 10 * volumeScale;
      canvasCtx.shadowColor = `rgba(${glowColor}, 0.5)`;
      drawWave(timeDataArray, `${baseColor} 0.8)`, 2, 0.8, 0.5 + volumeScale * 0.5);
      canvasCtx.shadowBlur = 0;

      // Layer 3: Core (Low sensitivity, high precision)
      drawWave(timeDataArray, theme === 'dark' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.2)', 1, 0.4, 0.8);

      // 3. Draw "Pulse" particles for speech peaks
      if (volumeScale > 0.4) {
        const particleCount = Math.floor(volumeScale * 5);
        for (let i = 0; i < particleCount; i++) {
          const px = Math.random() * width;
          const py = centerY + (Math.random() - 0.5) * height * volumeScale;
          const size = Math.random() * 2;
          canvasCtx.fillStyle = `rgba(${glowColor}, ${Math.random() * 0.5})`;
          canvasCtx.beginPath();
          canvasCtx.arc(px, py, size, 0, Math.PI * 2);
          canvasCtx.fill();
        }
      }

      canvasCtx.globalAlpha = 1.0;
    };

    draw();
  };

  const stopVisualizer = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    if (canvasRef.current) {
      const canvasCtx = canvasRef.current.getContext('2d');
      canvasCtx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        processAudio(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setStatus('Listening...');
      startVisualizer(stream, true);
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setStatus('Error');
      showError('Microphone access denied. Please check your browser permissions.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      setIsRecording(false);
      setIsProcessing(true);
      setSilenceProgress(0);
      setStatus('Thinking...');
      stopVisualizer();
    }
  };

  const processAudio = async (blob: Blob) => {
    if (!brainRef.current) return;

    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Audio = (reader.result as string).split(',')[1];
        const result = await brainRef.current!.processAudio(base64Audio, blob.type);
        
        setMessages(prev => [
          ...prev, 
          { role: 'user', text: result.userText },
          { role: 'aria', text: result.text }
        ]);
        setIsProcessing(false);
        playResponse(result.audio, result.audioType);
      };
    } catch (err) {
      console.error('Error processing audio:', err);
      setIsProcessing(false);
      setStatus('Error');
      showError(err instanceof Error ? err.message : 'Failed to process audio');
    }
  };

  const handleTextSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || isProcessing || !brainRef.current) return;

    const text = inputText.trim();
    setInputText('');
    setIsProcessing(true);
    setStatus('Thinking...');

    try {
      const result = await brainRef.current.processText(text);
      
      setMessages(prev => [
        ...prev, 
        { role: 'user', text: result.userText },
        { role: 'aria', text: result.text }
      ]);
      setIsProcessing(false);
      playResponse(result.audio, result.audioType);
    } catch (err) {
      console.error('Error processing text:', err);
      setIsProcessing(false);
      setStatus('Error');
      showError(err instanceof Error ? err.message : 'Failed to process text');
    }
  };

  const togglePause = async () => {
    if (!audioContextRef.current) return;
    
    if (audioContextRef.current.state === 'running') {
      await audioContextRef.current.suspend();
      setIsPaused(true);
      setStatus('ARIA is paused');
    } else if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
      setIsPaused(false);
      setStatus('ARIA is speaking...');
    }
  };

  const skipPlayback = () => {
    if (audioSourceRef.current) {
      audioSourceRef.current.stop();
      audioSourceRef.current = null;
      setIsPaused(false);
      setIsSpeaking(false);
      setStatus('Ready');
      stopVisualizer();
    }
  };

  const playResponse = async (base64Audio: string, audioType: 'mp3' | 'pcm') => {
    if (!base64Audio) {
      setStatus('Ready');
      return;
    }

    // Ensure context is resumed if it was suspended
    if (audioContextRef.current?.state === 'suspended') {
      await audioContextRef.current.resume();
    }
    setIsPaused(false);
    setIsSpeaking(true);
    setStatus('ARIA is speaking...');

    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }

      const binaryString = atob(base64Audio);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      let audioBuffer: AudioBuffer;

      try {
        if (audioType === 'pcm') {
          const int16Data = new Int16Array(bytes.buffer);
          const float32Data = new Float32Array(int16Data.length);
          for (let i = 0; i < int16Data.length; i++) {
            float32Data[i] = int16Data[i] / 32768.0;
          }
          audioBuffer = audioContextRef.current.createBuffer(1, float32Data.length, 24000);
          audioBuffer.getChannelData(0).set(float32Data);
        } else {
          audioBuffer = await audioContextRef.current.decodeAudioData(bytes.buffer);
        }
      } catch (decodeErr) {
        throw new Error("Failed to decode audio response.");
      }

      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current.destination);
      audioSourceRef.current = source;
      
      // Visualize playback
      startVisualizer(source);

      source.onended = () => {
        if (audioSourceRef.current === source) {
          setIsSpeaking(false);
          setIsPaused(false);
          setStatus('Ready — tap mic to speak');
          stopVisualizer();
          audioSourceRef.current = null;
        }
      };
      source.start();
    } catch (err) {
      console.error('Error playing audio:', err);
      setIsSpeaking(false);
      setIsPaused(false);
      setStatus('Error');
      showError(err instanceof Error ? err.message : 'Playback failed');
      stopVisualizer();
      audioSourceRef.current = null;
    }
  };

  const clearChat = () => {
    setMessages([]);
    setStatus('Chat cleared');
    setTimeout(() => setStatus('Ready — tap mic to speak'), 2000);
  };

  return (
    <div className={`flex h-screen w-full overflow-hidden font-sans transition-colors duration-500 ${theme === 'light' ? 'bg-white text-gray-900' : 'bg-ink text-white'}`}>
      {/* Sidebar - History */}
      <AnimatePresence>
        {showHistory && (
          <motion.div
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            className="fixed inset-y-0 left-0 z-50 w-72 glass-premium border-r border-white/10 p-6 flex flex-col"
          >
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-sm font-bold tracking-widest uppercase opacity-50">History</h2>
              <button onClick={() => setShowHistory(false)} className="p-2 hover:bg-white/5 rounded-full transition-colors">
                <History size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-hide space-y-4">
              {messages.length === 0 ? (
                <p className="text-xs opacity-30 italic">No recent interactions</p>
              ) : (
                messages.filter(m => m.role === 'user').map((m, i) => (
                  <div key={i} className="p-3 rounded-xl bg-white/5 border border-white/5 hover:border-white/10 cursor-pointer transition-all">
                    <p className="text-xs line-clamp-2 opacity-70">{m.text}</p>
                  </div>
                ))
              )}
            </div>
            <div className="mt-auto pt-6 border-t border-white/5">
              <button 
                onClick={() => setMessages([])}
                className="flex items-center space-x-2 text-xs opacity-50 hover:opacity-100 transition-opacity text-red-400"
              >
                <Trash2 size={14} />
                <span>Clear all history</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative">
        {/* Toast Notification */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -20, x: '-50%' }}
              animate={{ opacity: 1, y: 0, x: '-50%' }}
              exit={{ opacity: 0, y: -20, x: '-50%' }}
              className="fixed top-24 left-1/2 z-[100] px-4 py-2 rounded-lg bg-red-500/90 text-white text-xs font-medium shadow-lg backdrop-blur-md flex items-center space-x-2"
            >
              <Info size={14} />
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Header */}
        <header className="h-20 px-8 flex items-center justify-between z-40">
          <div className="flex items-center space-x-4">
            <button 
              onClick={() => setShowHistory(true)}
              className="p-2 hover:bg-white/5 rounded-full transition-colors opacity-60 hover:opacity-100"
            >
              <History size={20} />
            </button>
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-bold tracking-[0.3em] uppercase opacity-40">ARIA v2.5 Online</span>
            </div>
          </div>

          <div className="flex items-center space-x-6">
            <div className="flex items-center space-x-3">
              <div className="flex flex-col items-end">
                <span className="text-[10px] font-bold tracking-[0.2em] uppercase text-gold">Neural Core</span>
                <span className="text-[9px] opacity-40 uppercase tracking-widest">Multilingual Active</span>
              </div>
              <div className="w-8 h-8 rounded-full glass flex items-center justify-center relative">
                <div className="absolute inset-0 rounded-full bg-gold/20 animate-ping" />
                <div className="w-2 h-2 rounded-full bg-gold shadow-[0_0_10px_rgba(212,175,55,0.8)]" />
              </div>
            </div>
            <button 
              onClick={toggleTheme}
              className="p-2 hover:bg-white/5 rounded-full transition-colors opacity-60 hover:opacity-100"
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="p-2 hover:bg-white/5 rounded-full transition-colors opacity-60 hover:opacity-100">
              <Settings size={20} />
            </button>
          </div>
        </header>

        {/* Chat Area */}
        <div className="flex-1 overflow-y-auto scrollbar-hide px-8 pb-40 pt-4">
          <div className="max-w-3xl mx-auto space-y-12">
            {messages.length === 0 ? (
              <div className="h-[60vh] flex flex-col items-center justify-center text-center space-y-6">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="w-20 h-20 rounded-3xl glass-premium flex items-center justify-center shadow-2xl"
                >
                  <Sparkles size={40} className="text-gold" />
                </motion.div>
                <div className="space-y-2">
                  <h1 className="text-3xl font-light tracking-tight">How can I assist you today?</h1>
                  <p className="text-sm opacity-40 max-w-sm mx-auto leading-relaxed">
                    I'm ARIA, your advanced intelligence assistant. I can help with research, creative tasks, or just a friendly conversation.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 w-full max-w-md pt-8">
                  {['"What\'s the latest in AI?"', '"Write a poem about stars"', '"Explain quantum physics"', '"Plan a 3-day trip"'].map((suggestion, i) => (
                    <button 
                      key={i}
                      className="p-4 rounded-2xl glass hover:bg-white/5 text-left text-xs opacity-60 hover:opacity-100 transition-all border-white/5"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`flex space-x-4 max-w-[85%] ${msg.role === 'user' ? 'flex-row-reverse space-x-reverse' : 'flex-row'}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === 'user' ? 'bg-gold/10 text-gold' : 'glass-premium text-white'}`}>
                      {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                    </div>
                    <div className="space-y-2">
                      <div className={`p-5 rounded-3xl text-sm leading-relaxed ${
                        msg.role === 'user' 
                          ? 'bg-gold/5 border border-gold/10 text-gold-light' 
                          : 'glass border-white/5'
                      }`}>
                        {msg.text}
                      </div>
                      <div className="text-[10px] opacity-20 font-mono flex items-center space-x-2">
                        <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        {msg.role === 'assistant' && <span className="flex items-center space-x-1"><Sparkles size={8} /> <span>AI Generated</span></span>}
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Interaction Bar */}
        <div className={`absolute bottom-0 inset-x-0 h-48 bg-gradient-to-t ${theme === 'light' ? 'from-white via-white/80' : 'from-ink via-ink/80'} to-transparent pointer-events-none z-30`} />
        <div className="absolute bottom-10 inset-x-0 flex flex-col items-center z-40 pointer-events-none">
          <div className="w-full max-w-2xl px-8 pointer-events-auto">
            <div className="glass-premium rounded-[40px] p-2 flex flex-col items-center shadow-2xl border-white/10">
              {/* Visualizer Area */}
              <div className="w-full h-12 relative overflow-hidden rounded-t-[30px] mb-2">
                <canvas 
                  ref={canvasRef} 
                  className="w-full h-full opacity-40"
                  width={800}
                  height={100}
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <AnimatePresence mode="wait">
                    {isRecording && silenceProgress > 0.3 ? (
                      <motion.span 
                        key="silence"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="text-[10px] font-bold tracking-[0.4em] uppercase text-gold/60"
                      >
                        Silence detected...
                      </motion.span>
                    ) : (
                      <motion.span 
                        key="status"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="text-[10px] font-bold tracking-[0.4em] uppercase opacity-30"
                      >
                        {status}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Controls */}
              <div className="w-full flex items-center justify-between px-6 pb-4 space-x-4">
                <form onSubmit={handleTextSubmit} className="flex-1 relative group">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Type a message..."
                    disabled={isProcessing || isRecording}
                    className="w-full bg-white/[0.03] border border-white/10 rounded-full py-3 px-6 text-sm focus:outline-none focus:border-gold/40 focus:bg-white/[0.05] transition-all placeholder:opacity-20 disabled:opacity-50"
                  />
                  <AnimatePresence>
                    {inputText.trim() && !isProcessing && !isRecording && (
                      <motion.button
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        type="submit"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-gold/20 text-gold rounded-full hover:bg-gold/30 transition-colors"
                      >
                        <SkipForward size={16} className="rotate-[-90deg]" />
                      </motion.button>
                    )}
                  </AnimatePresence>
                </form>

                <div className="relative flex items-center justify-center shrink-0">
                  {/* Silence Ring */}
                  {isRecording && silenceProgress > 0 && (
                    <div className="absolute inset-[-8px] rounded-full pointer-events-none">
                      <svg className="w-full h-full rotate-[-90deg]" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(212, 175, 55, 0.05)" strokeWidth="2" />
                        <circle
                          cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="2"
                          strokeDasharray="289" strokeDashoffset={289 - (silenceProgress * 289)}
                          className="text-gold/40 transition-all duration-100"
                        />
                      </svg>
                    </div>
                  )}

                  {/* Playback Controls */}
                  <AnimatePresence>
                    {isSpeaking && (
                      <>
                        <motion.button
                          initial={{ opacity: 0, x: 20 }}
                          animate={{ opacity: 1, x: -60 }}
                          exit={{ opacity: 0, x: 0 }}
                          onClick={togglePause}
                          className="absolute p-2.5 rounded-full glass hover:bg-white/10 text-white/60 hover:text-white"
                        >
                          {isPaused ? <Play size={16} /> : <Pause size={16} />}
                        </motion.button>
                        <motion.button
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 60 }}
                          exit={{ opacity: 0, x: 0 }}
                          onClick={skipPlayback}
                          className="absolute p-2.5 rounded-full glass hover:bg-white/10 text-white/60 hover:text-white"
                        >
                          <SkipForward size={16} />
                        </motion.button>
                      </>
                    )}
                  </AnimatePresence>

                  <button
                    onClick={isRecording ? stopRecording : startRecording}
                    disabled={isProcessing}
                    className={`relative w-14 h-14 rounded-full flex items-center justify-center transition-all duration-700 border
                      ${isRecording ? 'bg-red-500/10 border-red-500/40 shadow-[0_0_30px_rgba(239,68,68,0.2)]' : 
                        isProcessing ? 'bg-gold/10 border-gold/40 animate-pulse' : 
                        isSpeaking ? 'bg-white/10 border-white/40 shadow-[0_0_30px_rgba(255,255,255,0.1)]' : 
                        'bg-white/[0.05] border-white/10 hover:border-gold/40 hover:bg-gold/5 active:scale-95'}`}
                  >
                    {isRecording ? <Square fill="currentColor" className="text-red-500" size={18} /> : 
                     isProcessing ? <Loader2 className="animate-spin text-gold" size={20} /> : 
                     isSpeaking ? <Volume2 className="text-white" size={20} /> : 
                     <Mic className="text-white/40" size={20} />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
