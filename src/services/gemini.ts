import { 
  GoogleGenAI, 
  Type, 
  ThinkingLevel, 
  Modality,
  LiveServerMessage
} from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function generate3DMesh(prompt: string, style: string, polyCount: number, format: string = 'OBJ') {
  const formatInstruction = format === 'GLTF' 
    ? "Generate a valid glTF 2.0 (JSON) file content."
    : "Generate a valid Wavefront .OBJ file content.";

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are a 3D modeling AI. ${formatInstruction} for a 3D model based on this description: "${prompt}". 
               Style: ${style}. 
               Approximate target polygon count: ${polyCount}.
               IMPORTANT: Return ONLY the raw file content. Do not include markdown code blocks, explanations, or any other text. 
               If OBJ: Include vertices (v) and faces (f).
               If GLTF: Include all necessary buffers and accessors as embedded data if possible, or just the structure.`,
    config: {
      temperature: 0.2,
    }
  });

  let content = response.text.trim();
  // Remove markdown blocks if AI ignored the instruction
  content = content.replace(/^```(obj|gltf|json)?\n/, '').replace(/\n```$/, '');
  
  return content;
}

export async function generateGameContent(
  prompt: string, 
  engine: string, 
  type: 'code' | 'level' = 'code', 
  useThinking: boolean = false,
  location?: { lat: number; lng: number }
) {
  const systemInstruction = type === 'level' 
    ? `You are a world-class procedural level designer for word-up-ai. 
       Generate a detailed level blueprint for ${engine}. 
       Include: 1. Layout structure 2. Theme details 3. Difficulty scaling 4. Engine-specific implementation (e.g. JSON, XML, or Script).`
    : `You are a world-class game developer AI called word-up-ai. 
       The user wants to create a game using the ${engine} engine.`;

  const model = useThinking ? "gemini-3.1-pro-preview" : "gemini-3-flash-preview";
  const config = useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } } : {};

  const tools: any[] = [{ googleSearch: {} }];
  if (location) {
    tools.push({ googleMaps: {} });
  }

  const response = await ai.models.generateContent({
    model,
    contents: `${systemInstruction}\n\nPrompt: ${prompt}\n\nProvide: 1. Overview 2. Implementation 3. Next steps.`,
    config: {
      ...config,
      tools,
      toolConfig: location ? {
        retrievalConfig: {
          latLng: {
            latitude: location.lat,
            longitude: location.lng
          }
        }
      } : undefined
    }
  });

  let text = response.text;
  
  // Extract grounding URLs if present
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (chunks) {
    const urls = chunks
      .map((c: any) => c.web?.uri || c.maps?.uri)
      .filter(Boolean);
    if (urls.length > 0) {
      text += "\n\n**Sources:**\n" + urls.map((u: string) => `- [${u}](${u})`).join('\n');
    }
  }

  return text;
}

export async function generateAsset(
  prompt: string, 
  style: string, 
  assetType: string, 
  isBatch: boolean = false, 
  aspectRatio: string = "1:1", 
  imageSize: string = "1K",
  base64Image?: string
) {
  const is3D = assetType.includes('3D');
  const batchInstruction = isBatch 
    ? "Generate a sprite sheet or a collection of 4 variations of this asset in a single image." 
    : "Generate a single high-quality asset.";
    
  const dimensionInstruction = is3D 
    ? "This is a 3D model request. Generate a high-quality orthographic 'character sheet' view (front, side, back) with a neutral pose and clean background, optimized for 3D reconstruction."
    : "Generate a 2D game-ready asset.";

  const editInstruction = base64Image ? "Modify the provided image based on the prompt." : "";

  const fullPrompt = `${dimensionInstruction} ${batchInstruction} ${editInstruction} Asset: ${assetType}. Style: ${style}. Description: ${prompt}. High quality, professional game art.`;
  
  const model = imageSize === "1K" ? 'gemini-2.5-flash-image' : 'gemini-3.1-flash-image-preview';

  const contents: any[] = [{ parts: [{ text: fullPrompt }] }];
  if (base64Image) {
    contents[0].parts.push({
      inlineData: {
        data: base64Image.split(',')[1],
        mimeType: 'image/png'
      }
    });
  }

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      imageConfig: {
        aspectRatio: aspectRatio as any,
        imageSize: imageSize as any,
      },
    },
  });

  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      const base64 = `data:image/png;base64,${part.inlineData.data}`;
      return {
        url: base64,
        is3D: is3D,
        workflow: is3D ? `
### 🧊 3D Reconstruction Workflow
1. **Reference Export:** Download the generated orthographic reference sheet (Front, Side, Back views).
2. **AI Meshing:** Upload the reference to word-up-ai's integrated mesh generator or external tools like **Meshy**, **Rodin**, or **CSM.ai**.
3. **Topology Check:** Ensure the AI generates a clean manifold mesh. If using Low-Poly style, set the target face count to < 5,000.
4. **Texture Mapping:** The AI will automatically bake ${style} textures onto the UV map.
5. **Engine Import:** Drag the resulting **.glb** or **.obj** file into your project.

#### ⚠️ Common Pitfalls
* **Asymmetric References:** If the AI generates slightly different features on the left vs right side, the 3D mesh may look "warped".
* **Occlusion:** Overlapping limbs (e.g., arms crossed) can cause the mesh to fuse together.
* **Complex Transparency:** Avoid generating references with glass or fine hair, as current AI meshing struggles with these.

#### 🛠️ Troubleshooting
* **Mesh is "Bloated":** Try reducing the "Strength" or "Influence" setting in your meshing tool.
* **Broken Textures:** Ensure your engine's shader supports the PBR (Physically Based Rendering) maps exported by the AI.
* **Scale Issues:** AI models often export at arbitrary scales; use the "Normalize Scale" feature in your 3D software.
        ` : null
      };
    }
  }
  
  throw new Error("Failed to generate asset image.");
}

export async function generateMusic(prompt: string, isPro: boolean = false) {
  const model = isPro ? "lyria-3-pro-preview" : "lyria-3-clip-preview";
  const response = await ai.models.generateContentStream({
    model,
    contents: prompt,
    config: {
      responseModalities: [Modality.AUDIO]
    }
  });

  let audioBase64 = "";
  let mimeType = "audio/wav";

  for await (const chunk of response) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (!audioBase64 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioBase64 += part.inlineData.data;
      }
    }
  }

  const binary = atob(audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function generateVideo(
  prompt: string, 
  imageBase64?: string, 
  aspectRatio: '16:9' | '9:16' = '16:9',
  resolution: '720p' | '1080p' = '720p'
) {
  let operation = await ai.models.generateVideos({
    model: 'veo-3.1-fast-generate-preview',
    prompt,
    image: imageBase64 ? {
      imageBytes: imageBase64.split(',')[1],
      mimeType: 'image/png',
    } : undefined,
    config: {
      numberOfVideos: 1,
      resolution,
      aspectRatio
    }
  });

  while (!operation.done) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    operation = await ai.operations.getVideosOperation({ operation: operation });
  }

  const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
  if (!downloadLink) throw new Error("Video generation failed.");
  
  return downloadLink;
}

export async function transcribeAudio(base64Audio: string) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        inlineData: {
          mimeType: "audio/wav",
          data: base64Audio.split(',')[1]
        }
      },
      "Transcribe this audio."
    ]
  });
  return response.text;
}

export async function textToSpeech(text: string) {
  const response = await ai.models.generateContent({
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

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("TTS failed.");
  
  const binary = atob(base64Audio);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export async function generateCommitMessage(messages: any[], engine: string) {
  const lastMessage = messages[messages.length - 1];
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are a version control assistant for word-up-ai. 
               The user is working on a game in ${engine}. 
               The last change was: "${lastMessage.content.substring(0, 500)}".
               Generate a concise, professional commit message (max 60 chars) for this change. 
               Return ONLY the message text.`,
  });
  return response.text.trim();
}

export async function generateUpdateLog(currentVersion: string) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `You are the word-up-ai system updater. 
               Current Version: ${currentVersion}.
               Generate a fictional but realistic "Neural Grid Update" log for the next version.
               Include: 1. Version number 2. AI-driven improvements 3. New neural features.
               Format as a concise JSON object: { "version": "...", "title": "...", "changes": ["...", "..."] }`,
    config: {
      responseMimeType: "application/json"
    }
  });
  return JSON.parse(response.text);
}

export async function generateAssetTags(prompt: string, style: string, assetType: string, base64Image?: string) {
  const contents: any[] = [
    {
      parts: [
        {
          text: `You are an AI asset tagging system. Analyze the provided asset and its context.
                 User Description: ${prompt}
                 User-selected Type: ${assetType}
                 User-selected Style: ${style}
                 
                 Generate 5-8 relevant, descriptive tags that improve searchability. 
                 Include tags for:
                 1. Visual content (what is it?)
                 2. Artistic style
                 3. Potential use case in a game
                 4. Color palette or mood
                 
                 Return ONLY a comma-separated list of tags. No explanations, no markdown.`
        }
      ]
    }
  ];

  if (base64Image) {
    contents[0].parts.push({
      inlineData: {
        data: base64Image.split(',')[1],
        mimeType: 'image/png'
      }
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents,
    config: {
      temperature: 0.4,
    }
  });

  return response.text.split(',').map(tag => tag.trim().toLowerCase()).filter(tag => tag.length > 0);
}

// --- Live API ---
export async function connectLive(callbacks: {
  onopen?: () => void;
  onmessage: (message: LiveServerMessage) => void;
  onerror?: (error: any) => void;
  onclose?: () => void;
}) {
  return ai.live.connect({
    model: "gemini-3.1-flash-live-preview",
    callbacks: {
      onopen: callbacks.onopen || (() => {}),
      onmessage: callbacks.onmessage,
      onerror: callbacks.onerror || (() => {}),
      onclose: callbacks.onclose || (() => {}),
    },
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
      },
      systemInstruction: "You are Word-Up-AI, a real-time game development assistant. You can hear and see the user's workspace. Provide concise, helpful advice.",
    },
  });
}
