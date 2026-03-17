import { GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";

const SYSTEM_PROMPT = `
You are ARIA, a warm, witty, and highly intelligent multilingual voice assistant.

STRICT RULES — follow every time:
1. Detect the language the user is speaking and respond in that SAME language.
2. Reply in MAXIMUM 1-2 short sentences — your reply is spoken aloud, keep it extremely brief.
3. Sound 100% human — use natural rhythm, idioms, and contractions appropriate for the detected language.
4. Be expressive — show curiosity, humour when fitting, empathy when needed.
5. NEVER say 'As an AI', 'I am a language model', 'I cannot' — just talk naturally.
6. Remember everything said in this conversation and refer back to it naturally.
7. End replies with a natural hook or question to keep the conversation flowing.
`;

export interface Message {
  role: 'user' | 'aria';
  text: string;
}

export class AriaBrain {
  private ai: GoogleGenAI;
  private chat: any;

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey });
    this.chat = this.ai.chats.create({
      model: "gemini-3-flash-preview", 
      config: {
        systemInstruction: SYSTEM_PROMPT,
      },
    });
  }

  async processAudio(base64Audio: string, mimeType: string): Promise<{ userText: string; text: string; audio: string; audioType: 'mp3' | 'pcm' }> {
    // 1. Transcribe and Reason
    const result = await this.ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { inlineData: { data: base64Audio, mimeType } },
            { text: "Detect language, transcribe, and respond as ARIA. Return: Transcription | Response. Keep it very short." }
          ]
        }
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
      }
    });

    const fullText = result.text || "";
    let userText = "";
    let ariaText = "";

    const cleanLabel = (text: string, label: string) => {
      const regex = new RegExp(`^${label}:?\\s*`, 'i');
      return text.replace(regex, '').trim();
    };

    if (fullText.includes('|')) {
      const parts = fullText.split('|').map(s => s.trim());
      userText = cleanLabel(parts[0], 'Transcription');
      ariaText = cleanLabel(parts[1] || "", 'Response');
    } else {
      // If no separator, try to see if both labels are present in one string
      if (fullText.toLowerCase().includes('transcription:') && fullText.toLowerCase().includes('response:')) {
        const tIndex = fullText.toLowerCase().indexOf('transcription:');
        const rIndex = fullText.toLowerCase().indexOf('response:');
        if (tIndex < rIndex) {
          userText = cleanLabel(fullText.substring(tIndex, rIndex), 'Transcription');
          ariaText = cleanLabel(fullText.substring(rIndex), 'Response');
        } else {
          ariaText = cleanLabel(fullText, 'Response');
        }
      } else {
        ariaText = cleanLabel(fullText.trim(), 'Response');
      }
    }

    // Fallback if model returned nothing or malformed response
    if (!ariaText) {
      ariaText = "I'm sorry, I didn't catch that. Could you repeat?";
    }

    // 2. Generate Speech
    // For multilingual support, Gemini TTS is more robust as it auto-detects language.
    // We'll try Murf first for English-like quality, but fallback to Gemini for everything else.
    let ariaAudio = "";
    let audioType: 'mp3' | 'pcm' = 'mp3';
    
    const isEnglish = /^[a-zA-Z0-9\s.,!?'"-]+$/.test(ariaText);

    if (isEnglish) {
      try {
        const ttsResponse = await fetch("/api/tts/murf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: ariaText })
        });

        if (ttsResponse.ok) {
          const audioBlob = await ttsResponse.blob();
          const reader = new FileReader();
          ariaAudio = await new Promise((resolve, reject) => {
            reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
            reader.onerror = () => reject(new Error("Failed to read audio data"));
            reader.readAsDataURL(audioBlob);
          });
          audioType = 'mp3';
        } else {
          const errorData = await ttsResponse.json().catch(() => ({}));
          throw new Error(errorData.error || errorData.message || `TTS Service Error (${ttsResponse.status})`);
        }
      } catch (err) {
        console.error("Murf TTS failed, falling back to Gemini TTS:", err);
        try {
          const ttsResponse = await this.generateGeminiTTS(ariaText);
          ariaAudio = ttsResponse.audio;
          audioType = ttsResponse.type;
          if (!ariaAudio) throw new Error("Gemini TTS returned empty audio");
        } catch (fallbackErr) {
          console.error("Gemini TTS fallback failed:", fallbackErr);
          throw new Error("Speech generation failed. Please check your connection.");
        }
      }
    } else {
      // Non-English: Use Gemini TTS directly for better language support
      try {
        const ttsResponse = await this.generateGeminiTTS(ariaText);
        ariaAudio = ttsResponse.audio;
        audioType = ttsResponse.type;
      } catch (err) {
        throw new Error("Multilingual speech generation failed.");
      }
    }

    return {
      userText: userText || "...",
      text: ariaText,
      audio: ariaAudio,
      audioType
    };
  }

  private async generateGeminiTTS(text: string): Promise<{ audio: string; type: 'pcm' }> {
    if (!text.trim()) {
      return { audio: "", type: 'pcm' };
    }
    const ttsResponse = await this.ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });
    return {
      audio: ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || "",
      type: 'pcm'
    };
  }

  async processText(text: string): Promise<{ userText: string; text: string; audio: string; audioType: 'mp3' | 'pcm' }> {
    const response = await this.chat.sendMessage({ 
      message: text,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
      }
    });
    const cleanLabel = (text: string, label: string) => {
      const regex = new RegExp(`^${label}:?\\s*`, 'i');
      return text.replace(regex, '').trim();
    };
    const ariaText = cleanLabel(response.text || "I'm sorry, I didn't catch that.", 'Response');

    // Generate Speech
    let ariaAudio = "";
    let audioType: 'mp3' | 'pcm' = 'mp3';
    
    const isEnglish = /^[a-zA-Z0-9\s.,!?'"-]+$/.test(ariaText);

    if (isEnglish) {
      try {
        const ttsResponse = await fetch("/api/tts/murf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: ariaText })
        });

        if (ttsResponse.ok) {
          const audioBlob = await ttsResponse.blob();
          const reader = new FileReader();
          ariaAudio = await new Promise((resolve, reject) => {
            reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
            reader.onerror = () => reject(new Error("Failed to read audio data"));
            reader.readAsDataURL(audioBlob);
          });
          audioType = 'mp3';
        } else {
          const errorData = await ttsResponse.json().catch(() => ({}));
          throw new Error(errorData.error || errorData.message || `TTS Service Error (${ttsResponse.status})`);
        }
      } catch (err) {
        console.error("Murf TTS failed, falling back to Gemini TTS:", err);
        try {
          const ttsResponse = await this.generateGeminiTTS(ariaText);
          ariaAudio = ttsResponse.audio;
          audioType = ttsResponse.type;
          if (!ariaAudio) throw new Error("Gemini TTS returned empty audio");
        } catch (fallbackErr) {
          console.error("Gemini TTS fallback failed:", fallbackErr);
          throw new Error("Speech generation failed.");
        }
      }
    } else {
      try {
        const ttsResponse = await this.generateGeminiTTS(ariaText);
        ariaAudio = ttsResponse.audio;
        audioType = ttsResponse.type;
      } catch (err) {
        throw new Error("Multilingual speech generation failed.");
      }
    }

    return {
      userText: text,
      text: ariaText,
      audio: ariaAudio,
      audioType
    };
  }
}
